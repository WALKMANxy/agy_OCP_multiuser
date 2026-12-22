import { execFile, spawn } from "node:child_process"
import { buildAgySpawnEnv, resolveAgyBinary } from "./acp-client.js"
import { buildRunnerSpawnSpec, type AcpRunnerConfig } from "./profiles.js"
import { redactSecrets } from "./redact.js"
import type { AcpQuotaBucket, AcpQuotaGroup, AcpUsageSummary } from "./rpc.js"
import { decodeWslOutput, wslStartupError, wslUtf8Env } from "./wsl-output.js"

const USAGE_CACHE_TTL_MS = 60_000
/** After a failed `agy /usage`, unforced refreshes wait 1 min, doubling up to 15 min. */
const USAGE_ERROR_BACKOFF_MS = 60_000
const USAGE_ERROR_BACKOFF_MAX_MS = 15 * 60_000
const USAGE_TIMEOUT_MS = 15_000

const WINDOW_ORDER: Record<string, number> = {
  "5h": 0,
  weekly: 1,
}

function clampFraction(value: unknown): number {
  const n = typeof value === "number" && Number.isFinite(value) ? value : 0
  return Math.max(0, Math.min(1, n))
}

export function parseAgyUsageOutput(stdout: string, fetchedAt = Date.now()): AcpUsageSummary {
  const trimmed = stdout.trim()
  if (!trimmed) {
    return { fetchedAt, groups: [], error: "Empty output from agy /usage" }
  }

  let parsed: any
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return { fetchedAt, groups: [], error: "Invalid JSON from agy /usage" }
  }

  if (parsed?.status && parsed.status !== "SUCCESS") {
    return {
      fetchedAt,
      groups: [],
      error: typeof parsed.response === "string" && parsed.response.trim()
        ? redactSecrets(parsed.response.trim())
        : `agy /usage returned status ${String(parsed.status)}`,
    }
  }

  const rawGroups: any[] = Array.isArray(parsed?.command?.data?.groups) ? parsed.command.data.groups : []
  const groups: AcpQuotaGroup[] = rawGroups
    .filter((g) => g && typeof g.name === "string")
    .map((g) => {
      const rawBuckets: any[] = Array.isArray(g.buckets) ? g.buckets : []
      const buckets: AcpQuotaBucket[] = rawBuckets
        .filter((b) => b && typeof b.id === "string")
        .map((b) => ({
          id: String(b.id),
          name: typeof b.name === "string" ? b.name : String(b.id),
          window: typeof b.window === "string" ? b.window : "unknown",
          remainingFraction: clampFraction(b.remaining_fraction),
          resetTime: typeof b.reset_time === "string" && b.reset_time.trim() ? b.reset_time.trim() : null,
          description: typeof b.description === "string" ? b.description : "",
        }))
        .sort((a, b) => (WINDOW_ORDER[a.window] ?? 99) - (WINDOW_ORDER[b.window] ?? 99))

      return {
        name: String(g.name),
        description: typeof g.description === "string" ? g.description : "",
        buckets,
      }
    })
    .filter((g) => g.buckets.length > 0)

  if (groups.length === 0) {
    return { fetchedAt, groups: [], error: "No quota groups returned by agy /usage" }
  }

  return { fetchedAt, groups, error: null }
}

export type UsageRunner = (cwd: string) => Promise<{ stdout: string; stderr: string; code: number | null }>

const SIGN_IN_PROMPT = /Authentication required|Waiting for authentication/i

/** What the quota shows for a signed-out profile. */
export function signInMessage(runnerConfig?: AcpRunnerConfig): string {
  const where = runnerConfig?.type === "wsl" ? ` in WSL (${runnerConfig.distro})` : ""
  return `Not signed in to Antigravity. Run \`agy acp --login\`${where} to sign in, then refresh.`
}

/** agy on Windows runs under a launcher: end the whole tree, or the real agy keeps waiting. */
function stopUsageChild(child: ReturnType<typeof spawn>): void {
  if (process.platform === "win32" && child.pid) {
    execFile("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true }, () => {})
    return
  }
  try {
    child.kill()
  } catch {}
}

function makeDefaultUsageRunner(runnerConfig?: AcpRunnerConfig): UsageRunner {
  return (cwd: string): Promise<{ stdout: string; stderr: string; code: number | null }> =>
    new Promise((resolve, reject) => {
      let spec
      try {
        spec = buildRunnerSpawnSpec(
          runnerConfig ?? { type: "native" },
          ["--print", "/usage", "--output-format", "json"],
          cwd,
          () => resolveAgyBinary(),
        )
      } catch (err) {
        reject(err)
        return
      }

      const env = buildAgySpawnEnv()
      const child = spawn(spec.command, [...spec.args], {
        cwd: spec.spawnCwd,
        env: spec.isRemote ? wslUtf8Env(env) : env,
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      })

      const stdout: Buffer[] = []
      const stderr: Buffer[] = []
      let settled = false

      const timer = setTimeout(() => {
        if (settled) return
        settled = true
        stopUsageChild(child)
        reject(new Error(`agy /usage timed out after ${USAGE_TIMEOUT_MS / 1000}s`))
      }, USAGE_TIMEOUT_MS)

      child.stdout?.on("data", (chunk: Buffer) => {
        stdout.push(chunk)
      })
      child.stderr?.on("data", (chunk: Buffer) => {
        stderr.push(chunk)
        // Signed out, agy prints a sign-in link and waits for a code instead of failing: stop it
        // and say so now, rather than after the timeout.
        const bytes = Buffer.concat(stderr)
        if (settled || !SIGN_IN_PROMPT.test(spec.isRemote ? decodeWslOutput(bytes) : bytes.toString("utf8"))) return
        settled = true
        clearTimeout(timer)
        stopUsageChild(child)
        reject(new Error(signInMessage(runnerConfig)))
      })
      child.on("error", (err) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        reject(err)
      })
      child.on("close", (code) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        const decode = (chunks: Buffer[]) => {
          const bytes = Buffer.concat(chunks)
          return spec.isRemote ? decodeWslOutput(bytes) : bytes.toString("utf8")
        }
        resolve({ stdout: decode(stdout), stderr: decode(stderr), code })
      })
    })
}

export function createAgyUsageFetcher(options?: {
  readonly cwd?: string
  readonly ttlMs?: number
  readonly runner?: UsageRunner
  readonly runnerConfig?: AcpRunnerConfig
  readonly now?: () => number
}) {
  const cwd = options?.cwd ?? process.cwd()
  const ttlMs = options?.ttlMs ?? USAGE_CACHE_TTL_MS
  const runner = options?.runner ?? makeDefaultUsageRunner(options?.runnerConfig)
  const now = options?.now ?? (() => Date.now())

  let cached: AcpUsageSummary | null = null
  let inFlight: Promise<AcpUsageSummary> | null = null
  // Failed fetches: unforced callers (the busy -> idle refresh, GUI mounts) get the last
  // failure back instead of spawning agy again until the backoff ends.
  let failure: { summary: AcpUsageSummary; until: number; count: number } | null = null

  return async function getUsage(force = false): Promise<AcpUsageSummary> {
    if (!force && cached && !cached.error && now() - cached.fetchedAt < ttlMs) {
      return cached
    }
    if (!force && failure && now() < failure.until) {
      return failure.summary
    }
    if (inFlight) {
      return inFlight
    }

    const fail = (error: string): AcpUsageSummary => {
      const summary = { fetchedAt: now(), groups: [], error }
      const count = (failure?.count ?? 0) + 1
      const backoff = Math.min(USAGE_ERROR_BACKOFF_MS * 2 ** (count - 1), USAGE_ERROR_BACKOFF_MAX_MS)
      failure = { summary, until: now() + backoff, count }
      return summary
    }
    const p = (async (): Promise<AcpUsageSummary> => {
      try {
        const { stdout, stderr, code } = await runner(cwd)
        if (code !== 0) {
          if (options?.runnerConfig?.type === "wsl") {
            const error = wslStartupError(options.runnerConfig.distro, stderr, stdout)
            if (error) return fail(error.message)
          }
          return fail(redactSecrets(stderr.trim() || stdout.trim() || `agy /usage exited with code ${code}`))
        }
        const summary = parseAgyUsageOutput(stdout, now())
        if (summary.error) return fail(summary.error)
        cached = summary
        failure = null
        return summary
      } catch (err) {
        return fail(redactSecrets(err instanceof Error ? err.message : String(err)))
      } finally {
        inFlight = null
      }
    })()

    inFlight = p
    return p
  }
}

/**
 * True when a quota snapshot should be pushed: not an error, and its numbers differ from
 * the last one pushed (a cached snapshot returned again is not news).
 */
export function createUsagePushFilter(): (usage: AcpUsageSummary) => boolean {
  let last: string | undefined
  return (usage) => {
    if (usage.error) return false
    const sig = JSON.stringify(usage.groups)
    if (sig === last) return false
    last = sig
    return true
  }
}
