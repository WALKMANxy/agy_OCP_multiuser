import { execFile } from "node:child_process"
import path from "node:path"
import { isValidWslDistroName } from "./profiles.js"
import { decodeWslOutput, wslStartupError, wslUtf8Env } from "./wsl-output.js"

/**
 * Code Mode for WSL profiles without any network path from WSL to Windows.
 *
 * agy (inside WSL) starts a stdio MCP server; through WSL interop that server is Windows
 * PowerShell, which forwards each JSON-RPC line to OpenCode's tool relay on Windows loopback
 * and writes the reply back as one line. Interop runs over process pipes, so no listening
 * port is reachable from WSL and no firewall rule is needed.
 */

export interface AcpMcpServerStdio {
  readonly name: string
  readonly command: string
  readonly args: readonly string[]
  readonly env: ReadonlyArray<{ readonly name: string; readonly value: string }>
}

/** Windows path of Windows PowerShell 5.1 (present on every supported Windows). */
export function windowsPowershellPath(env: NodeJS.ProcessEnv = process.env): string {
  const root = env.SystemRoot || env.SYSTEMROOT || env.windir || "C:\\Windows"
  return path.win32.join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
}

const PS_FLAGS = ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand"] as const

function encodePowershell(script: string): string {
  return Buffer.from(script, "utf16le").toString("base64")
}

function psSingleQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`
}

/** Environment variable carrying the relay's Authorization value into the bridge (never argv). */
export const RELAY_AUTH_ENV = "AGY_OC_RELAY_AUTH"

/**
 * The forwarder: reads JSON-RPC lines from stdin, POSTs each to the relay (concurrently, so
 * long tool calls don't block others), writes JSON replies as single lines. The top-level
 * `id`, `method` and `params.requestId` are read with .NET's streaming JSON reader (any key
 * order or nesting, 8 MB lines). Notifications never get a reply; `notifications/cancelled`
 * aborts the matching request (the relay then aborts the tool). The Authorization value comes
 * from the environment, so it is not in any process's command line. Exits when stdin closes,
 * which drops any request still in flight.
 */
export function relayForwarderScript(url: string): string {
  return String.raw`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Net.Http
Add-Type -AssemblyName System.Runtime.Serialization
$url = ${psSingleQuote(url)}
$auth = [Environment]::GetEnvironmentVariable('${RELAY_AUTH_ENV}')
if (-not $auth) { [Console]::Error.WriteLine('${RELAY_AUTH_ENV} is not set'); exit 2 }
[Environment]::SetEnvironmentVariable('${RELAY_AUTH_ENV}', $null)
$handler = New-Object System.Net.Http.HttpClientHandler
$handler.UseProxy = $false
$client = New-Object System.Net.Http.HttpClient($handler)
$client.Timeout = [System.Threading.Timeout]::InfiniteTimeSpan
$client.DefaultRequestHeaders.ExpectContinue = $false
$client.DefaultRequestHeaders.TryAddWithoutValidation('Authorization', $auth) | Out-Null
$auth = $null
$utf8 = New-Object System.Text.UTF8Encoding($false)
$quotas = [System.Xml.XmlDictionaryReaderQuotas]::Max
$in = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), $utf8)
$out = New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), $utf8)
$out.AutoFlush = $true
$out.NewLine = [string][char]10
function ConvertTo-JsonText([string]$s) {
  $sb = New-Object System.Text.StringBuilder
  [void]$sb.Append([char]34)
  foreach ($ch in $s.ToCharArray()) {
    $code = [int]$ch
    if ($code -eq 34) { [void]$sb.Append('\"') }
    elseif ($code -eq 92) { [void]$sb.Append('\\') }
    elseif ($code -lt 32) { [void]$sb.Append('\u' + $code.ToString('x4')) }
    else { [void]$sb.Append($ch) }
  }
  [void]$sb.Append([char]34)
  return $sb.ToString()
}
function Get-Key($reader) {
  # Member names that are not valid XML names (escaped or special characters) are mapped to
  # <item item="name">; the decoded name is in that attribute.
  if ($reader.LocalName -ceq 'item') {
    $mapped = $reader.GetAttribute('item')
    if ($null -ne $mapped) { return $mapped }
  }
  return $reader.LocalName
}
function Test-SameId($a, $b) {
  return ($null -ne $a) -and ($null -ne $b) -and [string]::Equals([string]$a, [string]$b, [System.StringComparison]::Ordinal)
}
function Read-Scalar($reader) {
  $type = $reader.GetAttribute('type')
  if ($type -eq 'string') { return (ConvertTo-JsonText $reader.ReadElementContentAsString()) }
  if ($type -eq 'number') { return $reader.ReadElementContentAsString().Trim() }
  $reader.Skip()
  return $null
}
function Get-Envelope([string]$line) {
  $info = @{ id = $null; method = $null; requestId = $null }
  $reader = $null
  try {
    $reader = [System.Runtime.Serialization.Json.JsonReaderWriterFactory]::CreateJsonReader($utf8.GetBytes($line), $quotas)
    [void]$reader.MoveToContent()
    if ($reader.GetAttribute('type') -ne 'object' -or $reader.IsEmptyElement) { return $info }
    [void]$reader.Read()
    while ($reader.NodeType -eq [System.Xml.XmlNodeType]::Element) {
      $name = Get-Key $reader
      if (Test-SameId $name 'id') { $info.id = Read-Scalar $reader }
      elseif ((Test-SameId $name 'method') -and $reader.GetAttribute('type') -eq 'string') { $info.method = $reader.ReadElementContentAsString() }
      elseif ((Test-SameId $name 'params') -and $reader.GetAttribute('type') -eq 'object' -and -not $reader.IsEmptyElement) {
        [void]$reader.Read()
        while ($reader.NodeType -eq [System.Xml.XmlNodeType]::Element) {
          if (Test-SameId (Get-Key $reader) 'requestId') { $info.requestId = Read-Scalar $reader } else { $reader.Skip() }
        }
        $reader.ReadEndElement()
      }
      else { $reader.Skip() }
    }
  } catch {
  } finally {
    if ($reader) { $reader.Close() }
  }
  return $info
}
function Write-ErrorReply($id, [string]$message) {
  if ([string]::IsNullOrEmpty($id)) { return }
  $text = ConvertTo-JsonText ('OpenCode tool relay: ' + $message)
  $out.WriteLine('{"jsonrpc":"2.0","id":' + $id + ',"error":{"code":-32603,"message":' + $text + '}}')
}
$pending = @{}
$read = $in.ReadLineAsync()
while ($true) {
  $tasks = New-Object 'System.Collections.Generic.List[System.Threading.Tasks.Task]'
  $tasks.Add($read)
  foreach ($k in $pending.Keys) { $tasks.Add($k) }
  $i = [System.Threading.Tasks.Task]::WaitAny($tasks.ToArray())
  $t = $tasks[$i]
  if ($t -eq $read) {
    if ($read.IsFaulted) { break }
    $line = $read.Result
    if ($null -eq $line) { break }
    $read = $in.ReadLineAsync()
    if ($line.Trim().Length -eq 0) { continue }
    $envelope = Get-Envelope $line
    if ((Test-SameId $envelope.method 'notifications/cancelled') -and $null -ne $envelope.requestId) {
      foreach ($entry in @($pending.Values)) { if (Test-SameId $entry.id $envelope.requestId) { $entry.cts.Cancel() } }
    }
    $cts = New-Object System.Threading.CancellationTokenSource
    $content = New-Object System.Net.Http.StringContent($line, $utf8, 'application/json')
    $pending[$client.PostAsync($url, $content, $cts.Token)] = @{ id = $envelope.id; cts = $cts; stage = 'send' }
    continue
  }
  $info = $pending[$t]
  $pending.Remove($t)
  if ($t.IsCanceled) { continue }
  if ($t.IsFaulted) { Write-ErrorReply $info.id ($t.Exception.GetBaseException().Message); continue }
  if ($info.stage -eq 'send') {
    $resp = $t.Result
    $status = [int]$resp.StatusCode
    if ($null -eq $info.id -or $status -eq 202) { $resp.Dispose(); continue }
    $pending[$resp.Content.ReadAsStringAsync()] = @{ id = $info.id; cts = $info.cts; stage = 'read'; status = $status }
    continue
  }
  $body = [string]$t.Result
  if ($info.status -eq 200 -and $body.TrimStart().StartsWith('{')) {
    $out.WriteLine(($body -replace '[\r\n]+', ' '))
  } else {
    Write-ErrorReply $info.id ('HTTP ' + $info.status)
  }
}
foreach ($entry in @($pending.Values)) { $entry.cts.Cancel() }
`
}

/**
 * The stdio MCP server agy starts inside WSL to reach the relay. The Authorization value is
 * passed in the environment (owner-readable only), forwarded to the Windows process through
 * WSLENV, never on a command line.
 */
export function wslRelayStdioServer(
  name: string,
  wslPowershellPath: string,
  url: string,
  authorization: string,
): AcpMcpServerStdio {
  return {
    name,
    command: wslPowershellPath,
    args: [...PS_FLAGS, encodePowershell(relayForwarderScript(url))],
    env: [
      { name: RELAY_AUTH_ENV, value: authorization },
      { name: "WSLENV", value: RELAY_AUTH_ENV },
    ],
  }
}

/** The first command may have to boot the WSL VM and the distro, which can take well over 10 seconds. */
const WSL_BOOT_TIMEOUT_MS = 60_000

const PROBE_SCRIPT = "Add-Type -AssemblyName System.Net.Http; [Console]::Out.Write('ok')"

/**
 * Resolves Windows PowerShell's path inside `distro` and checks it runs through interop with
 * what the forwarder needs. Returns the WSL path or an interop error reason.
 * Rejects with WslStartupError when the distro itself cannot start.
 */
export function resolveWslPowershell(
  distro: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ readonly path: string } | { readonly error: string }> {
  if (!isValidWslDistroName(distro)) return Promise.resolve({ error: `invalid WSL distro name ${JSON.stringify(distro)}` })
  const run = (args: string[], timeout: number) =>
    new Promise<{ ok: boolean; timedOut: boolean; stdout: string }>((resolve, reject) => {
      execFile(
        "wsl.exe", ["-d", distro, "--exec", ...args],
        { windowsHide: true, timeout, encoding: "buffer", env: wslUtf8Env(env) },
        (err, stdout, stderr) => {
          const out = decodeWslOutput(stdout).trim()
          const startupError = err && wslStartupError(distro, decodeWslOutput(stderr), out)
          if (startupError) reject(startupError)
          else resolve({ ok: !err, timedOut: err?.killed === true, stdout: out })
        },
      )
    })
  return (async () => {
    const located = await run(["wslpath", "-u", windowsPowershellPath(env)], WSL_BOOT_TIMEOUT_MS)
    if (located.timedOut) {
      return { error: `WSL distro "${distro}" did not answer within ${WSL_BOOT_TIMEOUT_MS / 1000} seconds` }
    }
    if (!located.ok || !located.stdout.startsWith("/")) {
      return { error: `could not locate Windows PowerShell from WSL distro "${distro}"` }
    }
    const probe = await run([located.stdout, ...PS_FLAGS, encodePowershell(PROBE_SCRIPT)], 20_000)
    if (!probe.ok || probe.stdout !== "ok") {
      return { error: `Windows programs cannot be started from WSL distro "${distro}" (WSL interop is needed to reach OpenCode's tools)` }
    }
    return { path: located.stdout }
  })()
}
