import { appendFileSync, closeSync, constants as fsConstants, fstatSync, openSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { redactSecrets } from "./redact.js"

const seenNativeToolPairs = new Set<string>()
let warnedDebugLog = false

const BARE_TOKEN_RE = /[A-Za-z0-9_-]{32,}/g

function redactString(value: string): string {
  return redactSecrets(value).replace(BARE_TOKEN_RE, "<redacted>")
}

/** Recursively redact sensitive strings (home paths, emails, tokens) in a debug value. */
export function redactDebugValue(value: unknown): unknown {
  if (typeof value === "string") return redactString(value)
  if (Array.isArray(value)) return value.map((item) => redactDebugValue(item))
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value)) {
      out[key] = redactDebugValue(item)
    }
    return out
  }
  return value
}

/** Append one redacted tool-shape diagnostic line when ANTIGRAVITY_ACP_DEBUG_TOOLS=1. */
export function logNativeTool(name: string, kind: string | undefined, rawInput: unknown, mappedTo: string): void {
  if (process.env.ANTIGRAVITY_ACP_DEBUG_TOOLS !== "1") return
  const key = JSON.stringify([name, kind])
  if (seenNativeToolPairs.has(key)) return
  seenNativeToolPairs.add(key)
  try {
    const redacted = redactDebugValue({ name, kind: kind ?? null, rawInput, mappedTo })
    const entry = JSON.stringify(redacted,
      (_key, value) => typeof value === "string" ? value.slice(0, 300) : value)
    const file = process.env.ANTIGRAVITY_ACP_DEBUG_TOOLS_FILE || join(tmpdir(), "antigravity-acp-toolcalls.jsonl")
    const fd = openSync(file,
      fsConstants.O_WRONLY | fsConstants.O_APPEND | fsConstants.O_CREAT |
        fsConstants.O_NOFOLLOW | fsConstants.O_NONBLOCK, 0o600)
    try {
      const stat = fstatSync(fd)
      // process.getuid() is undefined on win32, so the uid/mode checks would always fail there:
      // skip them on Windows, but keep isFile and the hard-link check everywhere.
      const isOwnerOnly =
        process.platform === "win32" || (stat.uid === process.getuid?.() && (stat.mode & 0o077) === 0)
      if (stat.isFile() && isOwnerOnly && stat.nlink === 1) {
        if (!warnedDebugLog) {
          warnedDebugLog = true
          console.warn(`antigravity-acp: tool debug log enabled -> ${file}; it may contain command and file snippets`)
        }
        appendFileSync(fd, `${entry}\n`)
      }
    } finally {
      closeSync(fd)
    }
  } catch {
    // Diagnostics must not interrupt the tool stream.
  }
}
