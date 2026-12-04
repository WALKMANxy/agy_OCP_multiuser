import { execFile } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { ACP_PROVIDER_ID } from "./history-sanitizer.js"

export type AcpRunnerConfig = (
  | { readonly type: "native"; readonly binaryPath?: string }
  | { readonly type: "wsl"; readonly distro: string; readonly binaryPath?: string }
) & {
  /**
   * Token count at which agy compacts its own conversation (AGY_CLI_AUTO_COMPACT_OVERRIDE).
   * Default 500,000. A value already set in the environment takes precedence.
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

export interface AcpProfilesFile {
  readonly version: 1
  readonly profiles: readonly AcpStoredProfile[]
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
    if (!distro) return null
    const binaryPath = typeof r.binaryPath === "string" && r.binaryPath.trim() ? r.binaryPath.trim() : undefined
    return binaryPath ? { type: "wsl", distro, binaryPath } : { type: "wsl", distro }
  }
  return null
}

export function readProfilesRegistry(registryPath: string): AcpProfilesFile {
  try {
    const raw = fs.readFileSync(registryPath, "utf8")
    const parsed = JSON.parse(raw) as { readonly profiles?: unknown }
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
    return { version: 1, profiles }
  } catch {
    return { version: 1, profiles: [] }
  }
}

export function writeProfilesRegistry(registryPath: string, data: AcpProfilesFile): void {
  const dir = path.dirname(registryPath)
  fs.mkdirSync(dir, { recursive: true })
  const tmpPath = `${registryPath}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmpPath, `${JSON.stringify(data, null, 2)}\n`, "utf8")
  fs.renameSync(tmpPath, registryPath)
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
      const baseRunner: AcpRunnerConfig = normalizeRunner(obj.runner) ?? { type: "native" }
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
): AcpStoredProfile {
  const name = input.name.trim()
  if (!name) throw new Error("Profile name is required.")
  const distro = input.distro.trim()
  if (!distro) throw new Error("WSL2 distribution name is required.")

  const reg = readProfilesRegistry(registryPath)
  const taken = new Set<string>(existingIds ?? [ACP_PROVIDER_ID, ...reg.profiles.map((p) => p.id)])
  const id = (input.id?.trim() ? input.id.trim().toLowerCase() : slugifyProfileId(name))
  const err = validateNewProfileId(id, taken)
  if (err) throw new Error(err)

  const binaryPath = input.binaryPath?.trim() || undefined
  const profile: AcpStoredProfile = {
    id,
    name,
    runner: binaryPath ? { type: "wsl", distro, binaryPath } : { type: "wsl", distro },
    createdAt: new Date().toISOString(),
  }

  writeProfilesRegistry(registryPath, {
    version: 1,
    profiles: [...reg.profiles, profile],
  })
  return profile
}

export function removeProfileFromRegistry(registryPath: string, profileId: string): boolean {
  const id = profileId.trim().toLowerCase()
  if (!id || id === ACP_PROVIDER_ID) {
    throw new Error(`Cannot remove built-in profile "${ACP_PROVIDER_ID}".`)
  }
  const reg = readProfilesRegistry(registryPath)
  const next = reg.profiles.filter((p) => p.id !== id)
  if (next.length === reg.profiles.length) return false
  writeProfilesRegistry(registryPath, { version: 1, profiles: next })
  return true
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
      { windowsHide: true, timeout: 5_000, encoding: "buffer" },
      (err, stdout) => {
        if (err || !stdout) {
          resolve([])
          return
        }
        // `wsl.exe -l -q` outputs UTF-16LE on Windows; strip NUL bytes safely.
        const decoded =
          stdout.includes(0) ? stdout.toString("utf16le") : stdout.toString("utf8")
        const distros = decoded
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

/** This machine's own IPv4 addresses with their interface names (to validate the WSL relay bind address). */
export function localIpv4Addresses(): ReadonlyArray<{ readonly name: string; readonly address: string }> {
  const out: { name: string; address: string }[] = []
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const addr of list ?? []) {
      if (addr.family === "IPv4") out.push({ name, address: addr.address })
    }
  }
  return out
}
/**
 * Windows-side address of the WSL virtual network, as seen from inside `distro` (its default
 * gateway). In NAT networking mode, WSL reaches Windows services only through this address;
 * Windows `127.0.0.1` is not reachable from inside WSL. Null when it can't be determined.
 */
export function resolveWslHostAddress(distro: string): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(
      "wsl.exe",
      ["-d", distro, "--", "ip", "-4", "route", "show", "default"],
      { windowsHide: true, timeout: 8_000, encoding: "utf8" },
      (err, stdout) => {
        const match = /default via (\d{1,3}(?:\.\d{1,3}){3})/.exec(stdout ?? "")
        resolve(!err && match ? match[1] : null)
      },
    )
  })
}

/** True when a TCP connection from inside `distro` to `host:port` succeeds (bash /dev/tcp, no curl needed). */
export function probeWslTcp(distro: string, host: string, port: number): Promise<boolean> {
  if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || !Number.isInteger(port) || port <= 0) {
    return Promise.resolve(false)
  }
  return new Promise((resolve) => {
    execFile(
      "wsl.exe",
      ["-d", distro, "--", "bash", "-c", `timeout 3 bash -c '</dev/tcp/${host}/${port}' && echo ok`],
      { windowsHide: true, timeout: 10_000, encoding: "utf8" },
      (err, stdout) => resolve(!err && (stdout ?? "").trim() === "ok"),
    )
  })
}

export function checkWslAgyBinary(
  distro: string,
  binaryPath?: string,
): Promise<{ readonly installed: boolean; readonly resolvedPath: string | null; readonly error: string | null }> {
  const target = binaryPath?.trim() || "agy"
  return new Promise((resolve) => {
    execFile(
      "wsl.exe",
      ["-d", distro, "--", "bash", "-lc", `command -v ${bashSingleQuote(target)}`],
      { windowsHide: true, timeout: 8_000, encoding: "utf8" },
      (err, stdout, stderr) => {
        const out = (stdout ?? "").trim()
        if (!err && out) {
          resolve({ installed: true, resolvedPath: out, error: null })
          return
        }
        resolve({
          installed: false,
          resolvedPath: null,
          error: (stderr ?? "").trim() || `Antigravity CLI ("${target}") was not found in WSL2 distro "${distro}".`,
        })
      },
    )
  })
}
