import { homedir } from "node:os"

/**
 * Redaction for text that leaves the plugin: error strings surfaced over RPC, shown to the
 * user, persisted in plugin storage, or sent to a model. agy's stderr/stdout can echo
 * tokens, keys, account emails and local paths; none of that should travel further.
 */

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
const AUTHORIZATION_RE = /\b(authorization["']?\s*[:=]\s*["']?)(?:(?:bearer|basic|token)\s+)?[^\s"',;]+/gi
const BEARER_RE = /\bBearer\s+[^\s"',;]+/gi
const SK_TOKEN_RE = /\bsk-[A-Za-z0-9_-]{16,}/g
const GH_TOKEN_RE = /\bgh[pousr]_[A-Za-z0-9]{20,}/g
const GITHUB_PAT_RE = /\bgithub_pat_[A-Za-z0-9_]{20,}/g
const AIZA_TOKEN_RE = /\bAIza[0-9A-Za-z_-]{20,}/g
const YA29_TOKEN_RE = /\bya29\.[0-9A-Za-z_.-]+/g
const GOOGLE_REFRESH_RE = /\b1\/\/0[0-9A-Za-z_-]{20,}/g
/**
 * `token=...`, `api_key: ...`, `"client_secret": "..."`, `AGY_OC_RELAY_AUTH=...`,
 * `proxy_auth: Basic <b64>` and similar (an auth scheme before the value is consumed too).
 */
const KEY_VALUE_RE =
  /\b((?:[A-Za-z0-9]+[_-])*(?:access[_-]?token|refresh[_-]?token|id[_-]?token|token|api[_-]?key|apikey|client[_-]?secret|secret|password|passwd|auth)["']?\s*[=:]\s*["']?)(?:(?:bearer|basic|token)\s+)?[^\s"'&,;)}\]]+/gi
/** A bare JWT (header.payload.signature, base64url, header and payload starting `eyJ`). */
const JWT_RE = /\beyJ[A-Za-z0-9_-]{5,}\.eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g
/** Other users' home folders in paths (POSIX, macOS, Windows, and Windows drives seen from WSL). */
const HOME_PATH_RES: readonly RegExp[] = [
  /(?<![\w.-])\/home\/[^/\s"'`:;]+/g,
  /(?<![\w.-])\/Users\/[^/\s"'`:;]+/g,
  /\/mnt\/[a-z]\/Users\/[^/\s"'`:;]+/gi,
  /\b[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"'`:;]+/gi,
]

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function homeVariants(home: string): string[] {
  if (!home || home === "/" || home.length < 3) return []
  // Raw, forward-slashed, and JSON-escaped (backslashes doubled, as in serialized errors).
  const variants = new Set<string>([home, home.replace(/\\/g, "/"), home.replace(/\\/g, "\\\\")])
  const drive = /^([A-Za-z]):[\\/](.*)$/.exec(home)
  if (drive) variants.add(`/mnt/${drive[1]!.toLowerCase()}/${drive[2]!.replace(/\\/g, "/")}`)
  return [...variants].sort((a, b) => b.length - a.length)
}

/** Replaces the user's home directory (and other home-folder paths) with `~`. */
export function redactHomePaths(text: string, home: string = homedir()): string {
  let out = text
  for (const variant of homeVariants(home)) {
    out = out.replace(new RegExp(escapeRegExp(variant), process.platform === "win32" ? "gi" : "g"), "~")
  }
  for (const re of HOME_PATH_RES) out = out.replace(re, "~")
  return out
}

/** Redacts tokens, keys, credentials, emails and home-directory paths from `text`. */
export function redactSecrets(text: string, home?: string): string {
  if (!text) return text
  return redactHomePaths(text, home)
    .replace(AUTHORIZATION_RE, "$1<redacted>")
    .replace(BEARER_RE, "<redacted>")
    .replace(JWT_RE, "<redacted>")
    .replace(KEY_VALUE_RE, "$1<redacted>")
    .replace(SK_TOKEN_RE, "<redacted>")
    .replace(GH_TOKEN_RE, "<redacted>")
    .replace(GITHUB_PAT_RE, "<redacted>")
    .replace(AIZA_TOKEN_RE, "<redacted>")
    .replace(YA29_TOKEN_RE, "<redacted>")
    .replace(GOOGLE_REFRESH_RE, "<redacted>")
    .replace(EMAIL_RE, "<email>")
}

/** Message of an unknown thrown value, redacted. */
export function redactedErrorMessage(err: unknown): string {
  return redactSecrets(err instanceof Error ? err.message : String(err))
}

/** Redacts an Error's message and stack in place (keeping its class) and returns it. */
export function redactErrorInPlace<E extends Error>(err: E): E {
  try {
    err.message = redactSecrets(err.message)
    if (typeof err.stack === "string") err.stack = redactSecrets(err.stack)
  } catch {}
  return err
}
