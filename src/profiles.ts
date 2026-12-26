import { execFile } from "node:child_process"
import crypto from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { ACP_PROVIDER_ID } from "./history-sanitizer.js"
import { decodeWslOutput, wslStartupError, wslUtf8Env } from "./wsl-output.js"

export type AcpRunnerConfig = (
  | { readonly type: "native"; readonly binaryPath?: string }
  | { readonly type: "wsl"; readonly distro: string; readonly binaryPath?: string }
) & {
  /**
   * Context window reported to OpenCode (its meter and compaction trigger); agy's own
   * compaction (AGY_CLI_AUTO_COMPACT_OVERRIDE) is set slightly above OpenCode's trigger for it.
   * Default 500,000. An AGY_CLI_AUTO_COMPACT_OVERRIDE already set in the environment wins.
   */
  readonly autoCompactWindow?: number
}

export interface AcpStoredProfile {
  readonly id: string
  readonly name: string
  readonly runner: AcpRunnerConfig
  readonly createdAt?: string
}

export interface AcpProfileConfig {
  readonly id: string
  readonly name: string
  readonly runner: AcpRunnerConfig
  readonly source: "builtin" | "option" | "registry"
  readonly removable: boolean
}

export type AcpDefaultMode = "auto" | "accept-edits" | "default" | "plan"

/**
 * Settings for new chats, one set per plugin (all profiles). They apply only to a thread with
 * no per-thread state yet; existing threads keep their own settings.
 */
export interface AcpDefaults {
  /** "OpenCode tools": relay OpenCode's own tools (subagents, question, execute, MCP) to agy. */
  readonly codeModeEnabled: boolean
  /** Approval mode. */
  readonly mode: AcpDefaultMode
  /** When on, a pick in the popover becomes the default for the next new chat. */
  readonly rememberLast: boolean
}

export const BUILTIN_ACP_DEFAULTS: AcpDefaults = Object.freeze({
  codeModeEnabled: true,
  mode: "auto",
  rememberLast: false,
})

const ACP_DEFAULT_MODES: ReadonlySet<string> = new Set(["auto", "accept-edits", "default", "plan"])

export function isAcpDefaultMode(value: unknown): value is AcpDefaultMode {
  return typeof value === "string" && ACP_DEFAULT_MODES.has(value)
}

/** Lenient read: each invalid or missing field falls back to its built-in value. */
export function normalizeAcpDefaults(raw: unknown): AcpDefaults {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
  return {
    codeModeEnabled:
      typeof r.codeModeEnabled === "boolean" ? r.codeModeEnabled : BUILTIN_ACP_DEFAULTS.codeModeEnabled,
    mode: isAcpDefaultMode(r.mode) ? r.mode : BUILTIN_ACP_DEFAULTS.mode,
    rememberLast: typeof r.rememberLast === "boolean" ? r.rememberLast : BUILTIN_ACP_DEFAULTS.rememberLast,
  }
}

/** Strict check of a change request: only known keys, each with a valid value. */
export function validateAcpDefaultsPatch(patch: unknown): Partial<AcpDefaults> {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
    throw new Error("Defaults must be an object.")
  }
  const out: { codeModeEnabled?: boolean; mode?: AcpDefaultMode; rememberLast?: boolean } = {}
  for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
    if (value === undefined) continue
    if (key === "codeModeEnabled" || key === "rememberLast") {
      if (typeof value !== "boolean") throw new Error(`Default "${key}" must be true or false.`)
      out[key] = value
    } else if (key === "mode") {
      if (!isAcpDefaultMode(value)) throw new Error(`Default approval mode must be auto, accept-edits, default or plan.`)
      out.mode = value
    } else {
      throw new Error(`Unknown default "${key}".`)
    }
  }
  return out
}

export interface AcpProfilesFile {
  readonly version: 1
  readonly profiles: readonly AcpStoredProfile[]
  readonly defaults?: AcpDefaults
}

const SLUG_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
const RESERVED_IDS = new Set([
  ACP_PROVIDER_ID,
  "openai",
  "anthropic",
  "google",
  "claude",
  "claude-agent",
  "copilot",
  "github-copilot",
  "openrouter",
  "opencode",
])

/** WSL distribution names this plugin accepts (they end up in wsl.exe arguments and shell hints). */
export const WSL_DISTRO_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

export function isValidWslDistroName(name: string): boolean {
  return WSL_DISTRO_NAME_RE.test(name)
}

/** Throws a clear error unless `name` is a plain WSL distribution name. */
export function assertValidWslDistroName(name: string): void {
  if (!isValidWslDistroName(name)) {
    throw new Error(
      `Invalid WSL2 distribution name ${JSON.stringify(name)}: start with a letter or digit and use only letters, digits, ".", "_" and "-".`,
    )
  }
}

export function resolveProfilesRegistryPath(options?: {
  readonly homeDir?: string
  readonly env?: NodeJS.ProcessEnv
  readonly registryPath?: string
}): string {
  if (options?.registryPath?.trim()) {
    return path.resolve(options.registryPath.trim())
  }
  const env = options?.env ?? (options?.homeDir ? {} : process.env)
  const home = options?.homeDir ?? env.HOME ?? env.USERPROFILE ?? os.homedir()
  const explicitDir = env.OPENCODE_CONFIG_DIR?.trim()
  if (explicitDir) {
    return path.join(path.resolve(explicitDir), "antigravity-acp-profiles.json")
  }
  const xdg = env.XDG_CONFIG_HOME?.trim()
  if (xdg && path.isAbsolute(xdg)) {
    return path.join(xdg, "opencode", "antigravity-acp-profiles.json")
  }
  return path.join(home, ".config", "opencode", "antigravity-acp-profiles.json")
}

export function slugifyProfileId(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
  if (!cleaned) return ""
  if (cleaned === ACP_PROVIDER_ID || cleaned.startsWith(`${ACP_PROVIDER_ID}-`)) {
    return cleaned.slice(0, 48).replace(/-+$/, "")
  }
  return `${ACP_PROVIDER_ID}-${cleaned}`.slice(0, 48).replace(/-+$/, "")
}

export function validateNewProfileId(id: string, existingIds: ReadonlySet<string>): string | null {
  const trimmed = id.trim().toLowerCase()
  if (!trimmed || trimmed.length < 2 || trimmed.length > 48) {
    return "Profile ID must be 2–48 lowercase alphanumeric characters or hyphens."
  }
  if (!SLUG_RE.test(trimmed)) {
    return "Profile ID must start with a letter and contain only lowercase letters, numbers, and single hyphens."
  }
  if (RESERVED_IDS.has(trimmed)) {
    return `"${trimmed}" is a reserved provider ID.`
  }
  if (existingIds.has(trimmed)) {
    return `Profile "${trimmed}" already exists.`
  }
  return null
}

function normalizeRunner(raw: unknown): AcpRunnerConfig | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  if (r.type === "native") {
    const binaryPath = typeof r.binaryPath === "string" && r.binaryPath.trim() ? r.binaryPath.trim() : undefined
    return binaryPath ? { type: "native", binaryPath } : { type: "native" }
  }
  if (r.type === "wsl") {
    const distro = typeof r.distro === "string" ? r.distro.trim() : ""
    if (!distro || !isValidWslDistroName(distro)) return null
    const binaryPath = typeof r.binaryPath === "string" && r.binaryPath.trim() ? r.binaryPath.trim() : undefined
    return binaryPath ? { type: "wsl", distro, binaryPath } : { type: "wsl", distro }
  }
  return null
}

export function readProfilesRegistry(registryPath: string): AcpProfilesFile {
  try {
    const raw = fs.readFileSync(registryPath, "utf8")
    const parsed = JSON.parse(raw) as { readonly profiles?: unknown; readonly defaults?: unknown }
    const list = Array.isArray(parsed?.profiles) ? parsed.profiles : []
    const profiles: AcpStoredProfile[] = []
    const seen = new Set<string>([ACP_PROVIDER_ID])
    for (const item of list) {
      if (!item || typeof item !== "object") continue
      const obj = item as Record<string, unknown>
      const id = typeof obj.id === "string" ? obj.id.trim().toLowerCase() : ""
      const name = typeof obj.name === "string" && obj.name.trim() ? obj.name.trim() : id
      const runner = normalizeRunner(obj.runner)
      if (!id || !SLUG_RE.test(id) || seen.has(id) || !runner) continue
      seen.add(id)
      profiles.push({
        id,
        name,
        runner,
        createdAt: typeof obj.createdAt === "string" ? obj.createdAt : undefined,
      })
    }
    const hasDefaults = parsed?.defaults !== undefined && parsed?.defaults !== null
    return hasDefaults
      ? { version: 1, profiles, defaults: normalizeAcpDefaults(parsed.defaults) }
      : { version: 1, profiles }
  } catch {
    return { version: 1, profiles: [] }
  }
}

/** The stored defaults for new chats; the built-in ones when the file or the object is missing. */
export function readAcpDefaults(registryPath: string): AcpDefaults {
  return readProfilesRegistry(registryPath).defaults ?? BUILTIN_ACP_DEFAULTS
}

const registryLockTimings = { staleMs: 10_000, waitMs: 3_000, retryMs: 25 }

/** Tests only: shorter lock timings. Returns the previous ones. */
export function setRegistryLockTimingsForTests(
  next: Partial<typeof registryLockTimings>,
): typeof registryLockTimings {
  const prev = { ...registryLockTimings }
  Object.assign(registryLockTimings, next)
  return prev
}

/** Pending registry mutations per file, so calls in this process run one after another. */
const registryQueues = new Map<string, Promise<unknown>>()

/**
 * Runs `fn` after every earlier mutation of the same registry in this process, holding the
 * registry's lock file (see withRegistryFileLock) for other processes.
 */
function withRegistryLock<T>(registryPath: string, fn: () => T): Promise<T> {
  const key = path.resolve(registryPath)
  const prev = registryQueues.get(key) ?? Promise.resolve()
  const run = prev.then(() => withRegistryFileLock(registryPath, fn))
  const tail = run.then(
    () => {},
    () => {},
  )
  registryQueues.set(key, tail)
  void tail.then(() => {
    if (registryQueues.get(key) === tail) registryQueues.delete(key)
  })
  return run
}

/**
 * Holds `${registryPath}.lock` (created exclusively, owner-only) around `fn`, so OpenCode
 * processes sharing the registry don't interleave their read-modify-writes. Waits between
 * attempts without blocking the event loop; gives up after waitMs. A lock left behind by a
 * crashed process is taken over once it is older than staleMs.
 */
async function withRegistryFileLock<T>(registryPath: string, fn: () => T): Promise<T> {
  const { staleMs, waitMs, retryMs } = registryLockTimings
  const lockPath = `${registryPath}.lock`
  await fs.promises.mkdir(path.dirname(registryPath), { recursive: true, mode: 0o700 })
  const deadline = Date.now() + waitMs
  let fd: number | undefined
  while (fd === undefined) {
    try {
      fd = fs.openSync(lockPath, "wx", 0o600)
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== "EEXIST") throw err
      try {
        if (Date.now() - fs.statSync(lockPath).mtimeMs > staleMs) {
          fs.rmSync(lockPath, { force: true })
          continue
        }
      } catch {
        continue // released meanwhile
      }
      if (Date.now() >= deadline) {
        throw new Error(`The profiles file ${registryPath} is busy (locked by another OpenCode process); try again.`)
      }
      await new Promise<void>((resolve) => setTimeout(resolve, retryMs))
    }
  }
  try {
    try {
      fs.writeFileSync(fd, String(process.pid))
    } catch {}
    // The strict read, the change and the safe write run without an await in between.
    return fn()
  } finally {
    try {
      fs.closeSync(fd)
    } catch {}
    try {
      fs.rmSync(lockPath, { force: true })
    } catch {}
  }
}

/**
 * Strict read for a mutation: a missing file is an empty registry; a file that can't be read or
 * isn't a JSON object throws, so it is never overwritten (the profiles in it would be lost).
 */
function readRegistryObjectStrict(registryPath: string): Record<string, unknown> {
  let text: string | undefined
  try {
    text = fs.readFileSync(registryPath, "utf8")
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") throw err
  }
  // Blank, or zeroed by a crash: nothing in it to keep.
  if (text === undefined || /^[\s\0]*$/.test(text)) return { version: 1, profiles: [] }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error(`The profiles file ${registryPath} is not valid JSON; nothing was saved.`)
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`The profiles file ${registryPath} is not a JSON object; nothing was saved.`)
  }
  const file = parsed as Record<string, unknown>
  if (file.profiles !== undefined && !Array.isArray(file.profiles)) {
    throw new Error(`The profiles file ${registryPath} has an invalid "profiles" entry; nothing was saved.`)
  }
  return file
}

/**
 * The one way the registry is changed: a strict read, `mutate`, and the safe write, all under
 * the registry lock (queued per file in this process, a lock file across processes). `mutate`
 * returns the next file object (unknown top-level keys are kept by spreading the current one)
 * or no `next` to write nothing.
 */
function mutateRegistry<T>(
  registryPath: string,
  mutate: (file: Record<string, unknown>) => { readonly next?: Record<string, unknown>; readonly result: T },
): Promise<T> {
  return withRegistryLock(registryPath, () => {
    const file = readRegistryObjectStrict(registryPath)
    const { next, result } = mutate(file)
    if (next) writePrivateJsonFile(registryPath, next)
    return result
  })
}

/**
 * Validates and merges `patch` into the stored defaults. Everything else in the file is kept.
 * An empty patch writes nothing and returns the stored defaults. Invalid input throws
 * synchronously; the write itself is asynchronous.
 */
export function updateAcpDefaults(registryPath: string, patch: unknown): Promise<AcpDefaults> {
  const changes = validateAcpDefaultsPatch(patch)
  if (Object.keys(changes).length === 0) return Promise.resolve(readAcpDefaults(registryPath))
  return mutateRegistry(registryPath, (file) => {
    const next: AcpDefaults = { ...normalizeAcpDefaults(file.defaults), ...changes }
    return { next: { ...file, defaults: next }, result: next }
  })
}

/**
 * Records a pick made in the popover as the new default when "Remember my last choice" is on
 * (checked inside the same locked read-modify-write). Returns the defaults now stored.
 */
export function rememberAcpChoice(
  registryPath: string,
  choice: { readonly codeModeEnabled?: boolean; readonly mode?: AcpDefaultMode },
): Promise<AcpDefaults> {
  const changes = validateAcpDefaultsPatch({ codeModeEnabled: choice.codeModeEnabled, mode: choice.mode })
  const current = readAcpDefaults(registryPath)
  if (!current.rememberLast) return Promise.resolve(current)
  return mutateRegistry(registryPath, (file) => {
    const stored = normalizeAcpDefaults(file.defaults)
    if (!stored.rememberLast) return { result: stored }
    const next: AcpDefaults = { ...stored, ...changes }
    if (next.codeModeEnabled === stored.codeModeEnabled && next.mode === stored.mode) return { result: stored }
    return { next: { ...file, defaults: next }, result: next }
  })
}

/**
 * Writes the registry atomically and privately: a unique, exclusively created temp file with
 * mode 0600 (directory 0700 when created, POSIX), then rename over the target.
 */
export function writeProfilesRegistry(registryPath: string, data: AcpProfilesFile): void {
  writePrivateJsonFile(registryPath, data)
}

function writePrivateJsonFile(registryPath: string, data: unknown): void {
  const dir = path.dirname(registryPath)
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const tmpPath = `${registryPath}.${process.pid}.${crypto.randomBytes(8).toString("hex")}.tmp`
  const fd = fs.openSync(tmpPath, "wx", 0o600)
  try {
    try {
      fs.writeFileSync(fd, `${JSON.stringify(data, null, 2)}\n`, "utf8")
      if (process.platform !== "win32") fs.fchmodSync(fd, 0o600)
      // Flushed before the rename: otherwise a crash or power cut can leave the file renamed but
      // its data never written (zero bytes nothing can read).
      fs.fsyncSync(fd)
    } finally {
      fs.closeSync(fd)
    }
    fs.renameSync(tmpPath, registryPath)
  } catch (err) {
    try {
      fs.rmSync(tmpPath, { force: true })
    } catch {}
    throw err
  }
}

export function resolveEffectiveProfiles(options?: {
  readonly registryPath?: string
  readonly homeDir?: string
  readonly env?: NodeJS.ProcessEnv
  readonly optionProfiles?: readonly unknown[]
}): {
  readonly registryPath: string
  readonly profiles: readonly AcpProfileConfig[]
} {
  const registryPath = resolveProfilesRegistryPath(options)
  const byId = new Map<string, AcpProfileConfig>()

  // Built-in default native profile is always present.
  byId.set(ACP_PROVIDER_ID, {
    id: ACP_PROVIDER_ID,
    name: "Antigravity (ACP)",
    runner: { type: "native" },
    source: "builtin",
    removable: false,
  })

  // Registry profiles (managed by GUI /agy-add-profile and /agy-profiles).
  const reg = readProfilesRegistry(registryPath)
  for (const p of reg.profiles) {
    byId.set(p.id, {
      id: p.id,
      name: p.name,
      runner: p.runner,
      source: "registry",
      removable: true,
    })
  }

  // Optional static overrides from opencode.jsonc options.profiles.
  if (Array.isArray(options?.optionProfiles)) {
    for (const raw of options.optionProfiles) {
      if (!raw || typeof raw !== "object") continue
      const obj = raw as Record<string, unknown>
      const id = typeof obj.id === "string" ? obj.id.trim().toLowerCase() : ""
      if (!id || !SLUG_RE.test(id)) continue
      const normalized = normalizeRunner(obj.runner)
      // A WSL runner that fails validation (e.g. a bad distro name) skips the profile rather
      // than silently running it natively.
      if (!normalized && (obj.runner as { type?: unknown } | undefined)?.type === "wsl") continue
      const baseRunner: AcpRunnerConfig = normalized ?? { type: "native" }
      const window = obj.autoCompactWindow
      const runner: AcpRunnerConfig =
        typeof window === "number" && Number.isFinite(window) && window > 0
          ? { ...baseRunner, autoCompactWindow: Math.round(window) }
          : baseRunner
      const name = typeof obj.name === "string" && obj.name.trim() ? obj.name.trim() : id
      byId.set(id, {
        id,
        name,
        runner,
        source: id === ACP_PROVIDER_ID ? "builtin" : "option",
        removable: false,
      })
    }
  }

  return {
    registryPath,
    profiles: [...byId.values()],
  }
}

export function addWslProfileToRegistry(
  registryPath: string,
  input: {
    readonly name: string
    readonly id?: string
    readonly distro: string
    readonly binaryPath?: string
  },
  existingIds?: ReadonlySet<string>,
): Promise<AcpStoredProfile> {
  const name = input.name.trim()
  if (!name) throw new Error("Profile name is required.")
  const distro = input.distro.trim()
  if (!distro) throw new Error("WSL2 distribution name is required.")
  assertValidWslDistroName(distro)
  const id = input.id?.trim() ? input.id.trim().toLowerCase() : slugifyProfileId(name)
  const binaryPath = input.binaryPath?.trim() || undefined

  return mutateRegistry(registryPath, (file) => {
    const list = Array.isArray(file.profiles) ? file.profiles : []
    const taken = new Set<string>([ACP_PROVIDER_ID, ...(existingIds ?? []), ...storedProfileIds(list)])
    const err = validateNewProfileId(id, taken)
    if (err) throw new Error(err)
    const profile: AcpStoredProfile = {
      id,
      name,
      runner: binaryPath ? { type: "wsl", distro, binaryPath } : { type: "wsl", distro },
      createdAt: new Date().toISOString(),
    }
    return { next: { ...file, version: 1, profiles: [...list, profile] }, result: profile }
  })
}

function storedProfileId(item: unknown): string {
  const raw = item && typeof item === "object" ? (item as Record<string, unknown>).id : undefined
  return typeof raw === "string" ? raw.trim().toLowerCase() : ""
}

function storedProfileIds(list: readonly unknown[]): string[] {
  return list.map(storedProfileId).filter((id) => id.length > 0)
}

export function removeProfileFromRegistry(registryPath: string, profileId: string): Promise<boolean> {
  const id = profileId.trim().toLowerCase()
  if (!id || id === ACP_PROVIDER_ID) {
    throw new Error(`Cannot remove built-in profile "${ACP_PROVIDER_ID}".`)
  }
  return mutateRegistry(registryPath, (file) => {
    const list = Array.isArray(file.profiles) ? file.profiles : []
    const next = list.filter((item) => storedProfileId(item) !== id)
    if (next.length === list.length) return { result: false }
    return { next: { ...file, profiles: next }, result: true }
  })
}

/**
 * Converts a Windows path (e.g. `D:\coding\proj` or `\\wsl$\Ubuntu\home\user`)
 * into a WSL Linux path (`/mnt/d/coding/proj` or `/home/user`).
 */
export function windowsPathToWslPath(winPath: string): string {
  const trimmed = winPath.trim()
  if (!trimmed) return "."
  if (trimmed.startsWith("/")) return trimmed

  // UNC WSL path: \\wsl$\Ubuntu\home\user or \\wsl.localhost\Ubuntu\home\user
  const uncMatch = trimmed.match(/^\\\\wsl(?:\$|\.localhost)\\[^\\]+(?:\\(.*))?$/i)
  if (uncMatch) {
    const rest = (uncMatch[1] ?? "").replace(/\\/g, "/")
    return `/${rest}`
  }

  // Drive path: C:\foo\bar or D:/foo/bar
  const driveMatch = trimmed.match(/^([a-zA-Z]):[\\/]?(.*)$/)
  if (driveMatch) {
    const drive = driveMatch[1]!.toLowerCase()
    const rest = driveMatch[2]!.replace(/\\/g, "/")
    return rest ? `/mnt/${drive}/${rest}` : `/mnt/${drive}`
  }

  return trimmed.replace(/\\/g, "/")
}

function bashSingleQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

export interface RunnerSpawnSpec {
  readonly command: string
  readonly args: readonly string[]
  readonly spawnCwd: string
  readonly acpCwd: string
  readonly isRemote: boolean
}

export function buildRunnerSpawnSpec(
  runner: AcpRunnerConfig,
  agyArgs: readonly string[],
  cwd: string,
  resolveNativeBinary: () => string,
): RunnerSpawnSpec {
  if (runner.type === "wsl") {
    assertValidWslDistroName(runner.distro)
    const agyCmd = runner.binaryPath?.trim()
      ? bashSingleQuote(runner.binaryPath.trim())
      : "agy"
    const wslCwd = windowsPathToWslPath(cwd)
    const quotedArgs = agyArgs.map(bashSingleQuote).join(" ")
    const commandLine = quotedArgs ? `exec ${agyCmd} ${quotedArgs}` : `exec ${agyCmd}`
    return {
      command: "wsl.exe",
      args: ["-d", runner.distro, "--", "bash", "-lc", commandLine],
      spawnCwd: cwd,
      acpCwd: wslCwd,
      isRemote: true,
    }
  }

  return {
    command: runner.binaryPath?.trim() || resolveNativeBinary(),
    args: [...agyArgs],
    spawnCwd: cwd,
    acpCwd: cwd,
    isRemote: false,
  }
}

export function listWslDistros(platform: NodeJS.Platform = process.platform): Promise<readonly string[]> {
  if (platform !== "win32") return Promise.resolve([])
  return new Promise((resolve) => {
    execFile(
      "wsl.exe",
      ["-l", "-q"],
      { windowsHide: true, timeout: 5_000, encoding: "buffer", env: wslUtf8Env() },
      (err, stdout) => {
        if (err || !stdout) {
          resolve([])
          return
        }
        const distros = decodeWslOutput(stdout)
          .split(/\r?\n/)
          .map((line) => line.replace(/^\uFEFF/, "").trim())
          .filter(
            (name) =>
              name.length > 0 &&
              !/^docker-desktop(-data)?$/i.test(name),
          )
        resolve(distros)
      },
    )
  })
}

export function checkWslAgyBinary(
  distro: string,
  binaryPath?: string,
): Promise<{ readonly installed: boolean; readonly resolvedPath: string | null; readonly error: string | null }> {
  const target = binaryPath?.trim() || "agy"
  if (!isValidWslDistroName(distro)) {
    return Promise.resolve({
      installed: false,
      resolvedPath: null,
      error: `Invalid WSL2 distribution name ${JSON.stringify(distro)}: start with a letter or digit and use only letters, digits, ".", "_" and "-".`,
    })
  }
  return new Promise((resolve) => {
    execFile(
      "wsl.exe",
      ["-d", distro, "--", "bash", "-lc", `command -v ${bashSingleQuote(target)}`],
      { windowsHide: true, timeout: 8_000, encoding: "buffer", env: wslUtf8Env() },
      (err, stdout, stderr) => {
        const out = decodeWslOutput(stdout).trim()
        if (!err && out) {
          resolve({ installed: true, resolvedPath: out, error: null })
          return
        }
        const diagnostic = decodeWslOutput(stderr).trim()
        resolve({
          installed: false,
          resolvedPath: null,
          error: wslStartupError(distro, diagnostic, out)?.message ??
            (diagnostic || `Antigravity CLI ("${target}") was not found in WSL2 distro "${distro}".`),
        })
      },
    )
  })
}

/**
 * Orders overlapping popover picks per setting: `begin(key)` marks a new call and returns a
 * check that is true only while no later call for the same key has begun. Only the latest
 * pick of each setting is remembered.
 */
export function createLatestCallGate<K extends string>() {
  const seq = new Map<K, number>()
  return {
    begin(key: K): () => boolean {
      const mine = (seq.get(key) ?? 0) + 1
      seq.set(key, mine)
      return () => seq.get(key) === mine
    },
  }
}

/**
 * The provider's name in OpenCode's model picker: the profile's name with the family in front
 * ("Antigravity · work"), so profiles of different plugins with the same name stay apart. A name
 * that already says the family ("antigravity-acp", "Work Antigravity") is shown as it is.
 */
export function providerDisplayName(family: string, profileName: string): string {
  const name = profileName.trim()
  if (!name) return family
  return new RegExp(`\\b${family}`, "i").test(name) ? name : `${family} · ${name}`
}
