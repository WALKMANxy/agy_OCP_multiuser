import { createHash } from "node:crypto"
import { closeSync, constants as fsConstants, lstatSync, mkdirSync, openSync, rmSync, chmodSync, writeSync } from "node:fs"
import { tmpdir, userInfo } from "node:os"
import { basename, join } from "node:path"

/**
 * Private, per-user store for attachments agy has to open from disk.
 *
 * Layout: `<tmpdir>/agy-acp-attachments[-<uid>]/<sha256(sessionID)>/<contentHash>-<name>`.
 * tmpdir keeps the path translatable for agy running in WSL (`/mnt/c/...`). The base and
 * session directories are 0700 and must be real directories owned by us (POSIX); files are
 * created exclusively with mode 0600, so a planted file or symlink is never written through.
 */

function currentUid(): number | undefined {
  return typeof process.getuid === "function" ? process.getuid() : undefined
}

/** Base directory for this OS user (tmpdir is shared on POSIX, so the uid is part of the name). */
export function attachmentsBaseDir(root: string = tmpdir()): string {
  const uid = currentUid()
  if (uid !== undefined) return join(root, `agy-acp-attachments-${uid}`)
  let user = ""
  try {
    user = userInfo().username.replace(/[^\w.-]+/g, "_")
  } catch {}
  return join(root, user ? `agy-acp-attachments-${user}` : "agy-acp-attachments")
}

/** Directory of one session's attachments: named by a hash, never by the raw session id. */
export function sessionAttachmentsDir(sessionID: string, root?: string): string {
  const hashed = createHash("sha256").update(sessionID, "utf8").digest("hex").slice(0, 32)
  return join(attachmentsBaseDir(root), hashed)
}

/** Creates `dir` (0700) if needed and refuses symlinks, non-directories and foreign owners. */
function ensurePrivateDir(dir: string): void {
  try {
    mkdirSync(dir, { mode: 0o700 })
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== "EEXIST") throw err
  }
  const st = lstatSync(dir)
  if (st.isSymbolicLink() || !st.isDirectory()) {
    throw new Error(`attachment directory is not a plain directory: ${dir}`)
  }
  const uid = currentUid()
  if (uid !== undefined) {
    if (st.uid !== uid) throw new Error(`attachment directory is not owned by the current user: ${dir}`)
    if ((st.mode & 0o077) !== 0) chmodSync(dir, 0o700)
  }
}

/**
 * Saves `bytes` for a session and returns the local path. Same content and name map to the
 * same file, which is reused (only we can create files in the private directory).
 */
export function saveSessionAttachment(
  sessionID: string,
  bytes: Uint8Array,
  filename: string | undefined,
  root?: string,
): string {
  const base = attachmentsBaseDir(root)
  const dir = sessionAttachmentsDir(sessionID, root)
  ensurePrivateDir(base)
  ensurePrivateDir(dir)
  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 12)
  const safeName = (filename ? basename(filename) : "attachment").replace(/[^\w.-]+/g, "_").slice(-80) || "attachment"
  const filePath = join(dir, `${hash}-${safeName}`)
  const flags =
    fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | (fsConstants.O_NOFOLLOW ?? 0)
  let fd: number
  try {
    fd = openSync(filePath, flags, 0o600)
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== "EEXIST") throw err
    const st = lstatSync(filePath)
    if (!st.isFile() || st.isSymbolicLink()) throw new Error(`attachment path is not a regular file: ${filePath}`)
    return filePath
  }
  try {
    let off = 0
    while (off < bytes.byteLength) off += writeSync(fd, bytes, off, bytes.byteLength - off)
  } catch (err) {
    closeSync(fd)
    rmSync(filePath, { force: true })
    throw err
  }
  closeSync(fd)
  return filePath
}

/** Deletes a session's attachments (best effort). */
export function removeSessionAttachments(sessionID: string, root?: string): void {
  try {
    rmSync(sessionAttachmentsDir(sessionID, root), { recursive: true, force: true })
  } catch {}
}
