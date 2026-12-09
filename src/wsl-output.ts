import { isUtf8 } from "node:buffer"
import { redactSecrets } from "./redact.js"

/** Ask wsl.exe to encode its own diagnostics as UTF-8. Linux output is unaffected. */
export function wslUtf8Env(source: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env = { ...source }
  for (const key of Object.keys(env)) {
    if (key.toUpperCase() === "WSL_UTF8") delete env[key]
  }
  env.WSL_UTF8 = "1"
  return env
}

function isWideAscii(bytes: Buffer, offset: number): boolean {
  const byte = bytes[offset]
  return bytes[offset + 1] === 0 && ((byte >= 32 && byte <= 126) || byte === 13 || byte === 10)
}

/**
 * Older wsl.exe can mix its UTF-16LE lines with UTF-8 from Linux on the same pipe.
 * Detect a BOM or consecutive wide ASCII characters, and decode that span through
 * its wide newline. Work on joined chunks so neither encoding's characters get split.
 */
export function decodeWslOutput(bytes: Buffer = Buffer.alloc(0)): string {
  if (!bytes.includes(0) && !bytes.includes(0xff)) return bytes.toString("utf8")

  const parts: string[] = []
  let utf8Start = 0
  let lineStart = 0
  for (let i = 0; i + 1 < bytes.length;) {
    const bom = bytes[i] === 0xff && bytes[i + 1] === 0xfe
    if (!bom && !(isWideAscii(bytes, i) && isWideAscii(bytes, i + 2))) {
      if (bytes[i] === 10) lineStart = i + 1
      i++
      continue
    }

    // A wide CRLF or an invalid UTF-8 prefix can identify a BOM-less wide
    // line whose first characters are non-ASCII. Keep a valid Linux prefix
    // when the wide text visibly starts mid-line.
    const wideCrLf = bytes[i] === 13 && bytes[i + 2] === 10
    const start = !bom && (i - lineStart) % 2 === 0 &&
      (wideCrLf || !isUtf8(bytes.subarray(lineStart, i))) ? lineStart : i
    parts.push(bytes.toString("utf8", utf8Start, start))
    const wideStart = bom ? start + 2 : start
    i = bom ? wideStart : i
    while (i + 1 < bytes.length) {
      i += 2
      if (bytes[i - 2] === 10 && bytes[i - 1] === 0) break
    }
    parts.push(bytes.toString("utf16le", wideStart, i))
    utf8Start = i
    lineStart = i
  }
  parts.push(bytes.toString("utf8", utf8Start))
  return parts.join("")
}

const WSL_ERROR_CODE = /(?<![\w\/\\.-])Wsl\/[A-Z]\w*(?:\/[\w-]+)*/
const WSL_STARTUP_DIAGNOSTIC =
  /^[ \t]*(?:Failed to attach disk\b|(?:There is )?no distribution with .+ name\b|(?:The )?(?:specified |WSL )?distribution\b[^\r\n]*\bnot registered\b)/im

export class WslStartupError extends Error {
  constructor(distro: string, diagnostic: string) {
    super(`WSL couldn't start the '${distro}' distro: ${redactSecrets(diagnostic.trim())}\nFix WSL (wsl -l -v) or switch this chat to another profile.`)
    this.name = "WslStartupError"
  }
}

export function wslStartupError(distro: string, ...output: string[]): WslStartupError | undefined {
  const diagnostic = output.find((text) => WSL_ERROR_CODE.test(text) || WSL_STARTUP_DIAGNOSTIC.test(text))
  return diagnostic ? new WslStartupError(distro, diagnostic) : undefined
}
