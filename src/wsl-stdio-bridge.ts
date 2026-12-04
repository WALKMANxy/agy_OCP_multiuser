import { execFile } from "node:child_process"
import path from "node:path"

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

/**
 * The forwarder: reads JSON-RPC lines from stdin, POSTs each to the relay (concurrently, so
 * long tool calls don't block others), writes JSON replies as single lines. Notifications get
 * no reply; `notifications/cancelled` aborts the matching request (the relay then aborts the
 * tool). Exits when stdin closes, which drops any request still in flight.
 */
export function relayForwarderScript(url: string, authorization: string): string {
  return `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Net.Http
$url = ${psSingleQuote(url)}
$handler = New-Object System.Net.Http.HttpClientHandler
$handler.UseProxy = $false
$client = New-Object System.Net.Http.HttpClient($handler)
$client.Timeout = [System.Threading.Timeout]::InfiniteTimeSpan
$client.DefaultRequestHeaders.ExpectContinue = $false
$client.DefaultRequestHeaders.TryAddWithoutValidation('Authorization', ${psSingleQuote(authorization)}) | Out-Null
$utf8 = New-Object System.Text.UTF8Encoding($false)
$in = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), $utf8)
$out = New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), $utf8)
$out.AutoFlush = $true
$out.NewLine = [string][char]10
$idRe = [regex]'"id"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*"|-?\\d+)'
$cancelRe = [regex]'"requestId"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*"|-?\\d+)'
function Get-Id([string]$line, $re) {
  $m = $re.Match($line)
  if ($m.Success) { return $m.Groups[1].Value }
  return $null
}
function Write-Error-Reply([string]$id, [string]$message) {
  if ($null -eq $id) { return }
  $text = ($message -replace '\\\\', '\\\\' -replace '"', '\\"' -replace '[\\r\\n]+', ' ')
  $out.WriteLine('{"jsonrpc":"2.0","id":' + $id + ',"error":{"code":-32603,"message":"OpenCode tool relay: ' + $text + '"}}')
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
    $head = if ($line.Length -gt 512) { $line.Substring(0, 512) } else { $line }
    $isNotification = $head -match '"method"\\s*:\\s*"notifications/'
    $id = if ($isNotification) { $null } else { Get-Id $head $idRe }
    if ($head -match '"method"\\s*:\\s*"notifications/cancelled"') {
      $target = Get-Id $line $cancelRe
      foreach ($entry in @($pending.Values)) { if ($null -ne $target -and $entry.id -eq $target) { $entry.cts.Cancel() } }
    }
    $cts = New-Object System.Threading.CancellationTokenSource
    $content = New-Object System.Net.Http.StringContent($line, $utf8, 'application/json')
    $pending[$client.PostAsync($url, $content, $cts.Token)] = @{ id = $id; cts = $cts; stage = 'send' }
    continue
  }
  $info = $pending[$t]
  $pending.Remove($t)
  if ($t.IsCanceled) { continue }
  if ($t.IsFaulted) { Write-Error-Reply $info.id ($t.Exception.GetBaseException().Message); continue }
  if ($info.stage -eq 'send') {
    $resp = $t.Result
    $status = [int]$resp.StatusCode
    if ($null -eq $info.id -or $status -eq 202) { $resp.Dispose(); continue }
    $pending[$resp.Content.ReadAsStringAsync()] = @{ id = $info.id; cts = $info.cts; stage = 'read'; status = $status }
    continue
  }
  $body = [string]$t.Result
  if ($info.status -eq 200 -and $body.TrimStart().StartsWith('{')) {
    $out.WriteLine(($body -replace '[\\r\\n]+', ' '))
  } else {
    Write-Error-Reply $info.id ('HTTP ' + $info.status)
  }
}
foreach ($entry in @($pending.Values)) { $entry.cts.Cancel() }
`
}

/** The stdio MCP server agy starts inside WSL to reach the relay. */
export function wslRelayStdioServer(
  name: string,
  wslPowershellPath: string,
  url: string,
  authorization: string,
): AcpMcpServerStdio {
  return {
    name,
    command: wslPowershellPath,
    args: [...PS_FLAGS, encodePowershell(relayForwarderScript(url, authorization))],
    env: [],
  }
}

const PROBE_SCRIPT = "Add-Type -AssemblyName System.Net.Http; [Console]::Out.Write('ok')"

/**
 * Resolves Windows PowerShell's path inside `distro` and checks it runs through interop with
 * what the forwarder needs. Returns the WSL path, or an error reason.
 */
export function resolveWslPowershell(
  distro: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ readonly path: string } | { readonly error: string }> {
  const run = (args: string[], timeout: number) =>
    new Promise<{ ok: boolean; stdout: string }>((resolve) => {
      execFile("wsl.exe", ["-d", distro, "--exec", ...args], { windowsHide: true, timeout, encoding: "utf8" }, (err, stdout) =>
        resolve({ ok: !err, stdout: String(stdout ?? "").trim() }),
      )
    })
  return (async () => {
    const located = await run(["wslpath", "-u", windowsPowershellPath(env)], 10_000)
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
