// Antigravity ACP Multiuser: OpenCode Desktop GUI (Psychoscript, contract 1.22).
// The composer pill + Antigravity controls popover, the profile manager (with the settings for
// new chats) and the WSL2 add-profile dialog, and the palette/slash commands. Everything talks to
// the server half over the `antigravity-acp` RPC (src/rpc.ts) and its `rpc.antigravity-acp.*` events.
import plugin from "@opencode/plugin"
import ui from "@opencode/ui"

// ---------------------------------------------------------------------------------------------
// RPC shapes (mirrors src/rpc.ts and src/activity.ts; the GUI folder is loaded on its own, so it
// cannot import them)
// ---------------------------------------------------------------------------------------------

type AcpMode = "auto" | "accept-edits" | "default" | "plan"

interface AcpSessionState {
  sessionID: string
  mode: AcpMode
  codeModeEnabled: boolean
  starting: boolean
  acpSessionId: string | null
  connected: boolean
  /** The process is warm (started, authenticated) and waits for the first turn's conversation. */
  warmed: boolean
  busy: boolean
  modelCount: number
  relayedToolCount: number
  lastError: string | null
  cooldownUntil: number | null
  /** Only from resetSession / setCodeMode: agy's commands that closing its session stopped. */
  stoppedCommands?: string[]
}

interface AcpProfileInfo {
  id: string
  name: string
  runnerType: "native" | "wsl"
  distro: string | null
  binaryPath: string | null
  source: "builtin" | "option" | "registry"
  removable: boolean
  modelCount: number
}

interface AcpDefaultsInfo {
  codeModeEnabled: boolean
  mode: AcpMode
  rememberLast: boolean
}

interface AcpQuotaBucket {
  id: string
  name: string
  window: string
  remainingFraction: number
  resetTime: string | null
  description: string
}
interface AcpQuotaGroup {
  name: string
  description: string
  buckets: AcpQuotaBucket[]
}
interface AcpUsageSummary {
  fetchedAt: number
  groups: AcpQuotaGroup[]
  error: string | null
}

interface AcpActivityItem {
  id: string
  /** An agy subagent, or a shell command agy started (shown until agy reports its end). */
  kind: "subagent" | "command"
  label: string
  description: string
  startedAt: number
  toolCount: number
  lastAction?: string
}

interface ListProfilesOutput {
  profiles: AcpProfileInfo[]
  platform: string
  wslSupported: boolean
  wslDistros: string[]
}
interface CheckWslDistroOutput {
  installed: boolean
  resolvedPath: string | null
  error: string | null
}
interface AddProfileOutput {
  profile: AcpProfileInfo
  profiles: AcpProfileInfo[]
  agyInstalled: boolean
  agyPath: string | null
  warning: string | null
}
interface RemoveProfileOutput {
  removedId: string
  profiles: AcpProfileInfo[]
}

const RPC_ID = "antigravity-acp"
const ACP_PROVIDER_ID = "antigravity-acp"
const ERROR_BACKOFF_MS = 10_000
/** When a chat's first live-status request failed (plugins still loading): how soon it is tried again. */
const ACTIVITY_RETRY_MS = [1_500, 5_000, 15_000]
const QUOTA_STEP = 5

const BUILTIN_PROFILE: AcpProfileInfo = {
  id: ACP_PROVIDER_ID,
  name: "Antigravity (ACP)",
  runnerType: "native",
  distro: null,
  binaryPath: null,
  source: "builtin",
  removable: false,
  modelCount: 9,
}

/** Models tried, in order, when switching the composer to a profile (before any listed model). */
const PREFERRED_MODELS = ["gemini-4-neon", "gemini-4-argon", "claude-sonnet-5-5", "claude-opus-5-5"]

const MODE_LABELS: Record<AcpMode, string> = { auto: "Auto", "accept-edits": "Accept edits", default: "Ask", plan: "Plan" }
const MODE_OPTIONS: { id: AcpMode; label: string; detail: string }[] = [
  { id: "auto", label: "Auto", detail: "Approves edits and shell commands automatically." },
  { id: "accept-edits", label: "Accept edits", detail: "Approves file edits; prompts before shell commands." },
  { id: "default", label: "Ask", detail: "Prompts before file edits and shell commands." },
  { id: "plan", label: "Plan", detail: "Creates a plan before executing changes." },
]

const OPENCODE_TOOLS_EXPLANATION =
  "The model also gets OpenCode's own tools, relayed over the plugin's local MCP relay: OpenCode subagents on any model, execute, OpenCode's web tools, and your MCP servers. " +
  "File and shell tools are not relayed: agy keeps using its own. Questions work either way (agy's question form is shown through OpenCode). " +
  "The tool list is added to the context once per chat (about 2,000 tokens with the usual tools, then read from cache). " +
  "Switching it mid-chat makes agy rebuild the conversation (a fresh session with a text handoff, a full-price context rebuild), so pick it before you start."

const DEFAULT_MODE_NOTE = "Ask and Accept edits stop unattended subagents at a permission prompt."

const REMEMBER_LAST_EXPLANATION =
  "When on, what you pick in the chat popover (OpenCode tools, approval mode) becomes the default for the next new chat. " +
  "When off, new chats always use the defaults above."

// ---------------------------------------------------------------------------------------------
// Formatting helpers (ported from src/gui.tsx / src/activity.ts)
// ---------------------------------------------------------------------------------------------

function fmtErr(e: unknown): string {
  if (e instanceof Error) return e.message
  if (typeof e === "string") return e
  if (e && typeof e === "object" && typeof (e as { message?: unknown }).message === "string") {
    return (e as { message: string }).message
  }
  try {
    return JSON.stringify(e) ?? String(e)
  } catch {
    return String(e)
  }
}

function slugifyAgyProfileId(raw: string): string {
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

function fmtBucketWindow(window: string, fallback: string): string {
  if (window === "5h") return "5-hour"
  if (window === "weekly") return "Weekly"
  return fallback
}

function fmtResetLabel(resetTime: string | null, nowMs: number): string {
  // Drop a trailing timezone in parentheses, e.g. "... (Europe/Rome)": the clock below is local anyway.
  const raw = (resetTime ?? "").trim().replace(/\s*\([^()]*\)\s*$/, "").trim()
  if (!raw) return ""
  const target = Date.parse(raw)
  if (!Number.isFinite(target)) return ""
  const diffMs = target - nowMs
  const d = new Date(target)
  const n = new Date(nowMs)
  const sameDay = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate()
  // Built by hand: OpenCode's GUI sandbox can answer the locale methods with ISO strings.
  const pad = (n: number) => String(n).padStart(2, "0")
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
  const clock = sameDay ? time : `${months[d.getMonth()]} ${d.getDate()} ${time}`
  if (diffMs <= 0) return `resets ${clock}`
  const totalMins = Math.max(1, Math.round(diffMs / 60_000))
  const days = Math.floor(totalMins / (60 * 24))
  const hours = Math.floor((totalMins % (60 * 24)) / 60)
  const mins = totalMins % 60
  const rel = days > 0 ? `${days}d ${hours}h` : hours > 0 ? `${hours}h ${mins}m` : `${mins}m`
  return `resets ${clock} (${rel})`
}

/** Percent used of a bucket, rounded up (0.27 remaining -> 73% used). */
function bucketUsedPercent(b: AcpQuotaBucket): number {
  return Math.max(0, Math.min(100, Math.ceil((1 - b.remainingFraction) * 100 - 1e-9)))
}

/**
 * The quota group that the composer's model draws from: Gemini/Orchestrator models use the
 * Gemini group, Claude/GPT models theirs (agy lists each group's models in its description).
 */
function quotaGroupForModel(groups: AcpQuotaGroup[], modelID: string | undefined): AcpQuotaGroup | undefined {
  const id = (modelID ?? "").toLowerCase()
  const pool = id.includes("claude") || id.includes("gpt") ? /claude|gpt/i : id.includes("gemini") || id.includes("orchestrator") ? /gemini|orchestrator/i : null
  if (!pool) return undefined
  return groups.find((g) => pool.test(g.name)) ?? groups.find((g) => pool.test(g.description))
}

/** Bar color by percent used, like the pill's circle: yellow from 75%, red from 90%. */
const barTone = (used: number): "success" | "warning" | "danger" => (used >= 90 ? "danger" : used >= 75 ? "warning" : "success")

interface RefreshedModels {
  readonly profileId: string
  readonly name: string
  /** False when there was no model list: the kept one stays. */
  readonly updated: boolean
  readonly modelCount: number
}

/** One line per profile: its model count, or that it gave no list (the kept one stays). */
function fmtModelsToastBody(profiles: readonly RefreshedModels[]): string {
  return profiles.map((p) => (p.updated ? `${p.name}: ${p.modelCount} models` : `${p.name}: no answer, list unchanged`)).join("\n") || "No Antigravity profiles configured."
}

function fmtUsageToastBody(summary: AcpUsageSummary, nowMs: number): string {
  if (summary.error) return summary.error
  if (summary.groups.length === 0) return "No quota data available."
  return summary.groups
    .map((g) => {
      const parts = g.buckets.map((b) => {
        const reset = fmtResetLabel(b.resetTime, nowMs)
        return `${fmtBucketWindow(b.window, b.name)} ${bucketUsedPercent(b)}% used${reset ? ` (${reset})` : ""}`
      })
      return `${g.name}: ${parts.join(" · ")}`
    })
    .join("\n")
}

function formatActivityElapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(seconds / 60)
  return minutes ? `${minutes}m ${seconds % 60}s` : `${seconds}s`
}

/** The warning a reset or Code Mode switch shows when closing agy's session stopped its commands. */
function stoppedCommandsText(stopped: string[] | undefined): string {
  if (!stopped?.length) return ""
  const list = stopped.slice(0, 3).map((c) => (c.length > 80 ? `${c.slice(0, 79)}…` : c)).join(", ")
  const more = stopped.length > 3 ? ` and ${stopped.length - 3} more` : ""
  return `Stopped ${stopped.length === 1 ? "the command" : `${stopped.length} commands`} Antigravity was running: ${list}${more}.`
}

/** "1 command", "2 agents", "3 running" (both kinds): what Running now counts. */
function runningText(items: AcpActivityItem[]): string {
  const commands = items.filter((i) => i.kind === "command").length
  const n = items.length
  const noun = commands === n ? "command" : commands === 0 ? "agent" : ""
  return noun ? `${n} ${noun}${n === 1 ? "" : "s"}` : `${n} running`
}

/**
 * Dedupes the pill's warm requests per session (a copy of createWarmGate in src/rpc.ts).
 * - One request at a time.
 * - A session that is starting or connected needs no warm. A warmed one is trusted for a lease,
 *   after which one cheap request refreshes it.
 * - A warm that failed or came back unsettled is retried after a backoff that starts at a minute
 *   and doubles to fifteen.
 */
function createWarmGate() {
  const leaseMs = 5 * 60_000
  const baseBackoff = 60_000
  const maxBackoff = 15 * 60_000
  const inFlight = new Set<string>()
  const lease = new Map<string, number>()
  const backoff = new Map<string, { until: number; ms: number }>()
  const settled = (s: AcpSessionState | undefined) => !!s && (s.starting || s.warmed || s.connected)
  const block = (key: string) => {
    const ms = Math.min((backoff.get(key)?.ms ?? baseBackoff / 2) * 2, maxBackoff)
    backoff.set(key, { until: Date.now() + ms, ms })
    lease.delete(key)
  }
  return {
    shouldRequest(key: string, current: AcpSessionState | undefined): boolean {
      if (inFlight.has(key)) return false
      if (current?.starting || current?.connected) return false
      const t = Date.now()
      if (current?.warmed && (lease.get(key) ?? 0) > t) return false
      if ((backoff.get(key)?.until ?? 0) > t) return false
      inFlight.add(key)
      return true
    },
    reply(key: string, next: AcpSessionState): void {
      inFlight.delete(key)
      if (!settled(next)) return block(key)
      backoff.delete(key)
      lease.set(key, Date.now() + leaseMs)
    },
    fail(key: string): void {
      inFlight.delete(key)
      block(key)
    },
    update(key: string, next: AcpSessionState): void {
      if (!settled(next)) lease.delete(key)
    },
    clear(): void {
      inFlight.clear()
      lease.clear()
      backoff.clear()
    },
  }
}

// ---------------------------------------------------------------------------------------------
// Window half
// ---------------------------------------------------------------------------------------------

export default plugin.defineWindow((ctx) => {
  const Server = ctx.GetService("Server")
  const Toast = ctx.GetService("Toast")
  const Dialog = ctx.GetService("Dialog")
  const Popover = ctx.GetService("Popover")
  const Composer = ctx.GetService("Composer")
  const Sessions = ctx.GetService("Sessions")
  const Models = ctx.GetService("Models")
  const System = ctx.GetService("System")

  // One signal drives every redraw: state changes Fire() it, and the pill is refreshed.
  const changed = ctx.CreateSignal()
  let pill: Contribution | undefined
  let disposed = false
  const bump = () => {
    if (disposed) return
    changed.Fire()
    pill?.Refresh()
  }

  // -------------------------------------------------------------------------- RPC
  // `POST /api/rpc/<id>/<method>` takes `{ input }` and answers `{ output }` (sometimes under
  // `data`). RpcAsync wraps the input itself; if a host build doesn't (a 400 from the schema),
  // retry once with an explicit `{ input }` body.
  let rawRequestFallback = false
  async function rpc<T>(method: string, input: Record<string, unknown>, directory?: string): Promise<T> {
    const opts = directory ? { directory } : undefined
    const direct = () => {
      const q = directory ? `?location%5Bdirectory%5D=${Server.EncodeUri(directory)}` : ""
      return Server.RequestAsync<any>("POST", `/api/rpc/${RPC_ID}/${method}${q}`, { input })
    }
    let res = rawRequestFallback ? await direct() : await Server.RpcAsync<any>(RPC_ID, method, input, opts)
    if (!res.ok && res.status === 400 && !rawRequestFallback) {
      const retry = await direct()
      if (retry.ok) rawRequestFallback = true
      res = retry
    }
    const body = res.json as any
    if (!res.ok) {
      const msg = body?.message ?? body?.error?.message ?? body?.data?.message ?? (typeof body?.error === "string" ? body.error : undefined) ?? res.error ?? res.text
      throw new Error(typeof msg === "string" && msg ? msg : `RPC ${method} failed (${res.status})`)
    }
    if (body && typeof body === "object") {
      if ("output" in body) return body.output as T
      if (body.data && typeof body.data === "object" && "output" in body.data) return body.data.output as T
    }
    return body as T
  }

  // -------------------------------------------------------------------------- state
  let profiles: AcpProfileInfo[] = [BUILTIN_PROFILE]
  let wslSupported = true
  let wslDistros: string[] = []
  /** Defaults for new chats: the fallback for a chat with no state yet. */
  let defaults: AcpDefaultsInfo = { codeModeEnabled: true, mode: "auto", rememberLast: false }
  let defaultsLoaded = false
  let defaultsRequest = 0

  const stateKey = (sid: string, pid: string) => `${pid}:${sid}`
  const states = new Map<string, AcpSessionState>()
  const loaded = new Set<string>()
  const inFlight = new Set<string>()
  const failedAt = new Map<string, number>()
  const requestGen = new Map<string, number>()
  const appliedGen = new Map<string, number>()
  const warmGate = createWarmGate()
  const startingPollTimers = new Map<string, ReturnType<typeof setTimeout>>()
  const startingPollAttempts = new Map<string, number>()

  const activity = new Map<string, AcpActivityItem[]>()
  const activityRequested = new Set<string>()
  const activityInFlight = new Set<string>()

  /** Quota per profile (agy `/usage`, cached 60s by the server): the pill's circle and the popover. */
  const usage = new Map<string, AcpUsageSummary>()
  /** The popover's last result per profile, errors included (the pill keeps only good data). */
  const usageShown = new Map<string, AcpUsageSummary>()
  const usageLoading = new Set<string>()
  const pillUsageRequested = new Set<string>()
  const usageGeneration = new Map<string, number>()
  const clearedAt = new Map<string, number>()

  const isAgyProvider = (pid: string | undefined): pid is string => {
    if (!pid) return false
    if (pid === ACP_PROVIDER_ID || pid.startsWith(`${ACP_PROVIDER_ID}-`)) return true
    return profiles.some((p) => p.id === pid)
  }
  const currentSessionId = () => Sessions.Routed()?.id
  const currentDirectory = () => Sessions.Routed()?.directory || Composer.Directory() || undefined
  const activeProfileId = (): string => {
    const pid = Composer.Model()?.providerId
    return isAgyProvider(pid) ? pid : ACP_PROVIDER_ID
  }
  const profileInfo = (pid: string) => profiles.find((p) => p.id === pid)

  const nextGen = (k: string): number => {
    const g = (requestGen.get(k) ?? 0) + 1
    requestGen.set(k, g)
    return g
  }

  const refreshProfiles = async (directory?: string): Promise<void> => {
    try {
      const res = await rpc<ListProfilesOutput>("listProfiles", {}, directory)
      profiles = res.profiles
      wslSupported = res.wslSupported
      wslDistros = res.wslDistros
      bump()
    } catch {}
  }

  const refreshDefaults = async (directory?: string): Promise<void> => {
    const mine = ++defaultsRequest
    try {
      const d = await rpc<AcpDefaultsInfo>("getDefaults", {}, directory)
      if (mine !== defaultsRequest) return
      defaults = d
      defaultsLoaded = true
      bump()
    } catch {}
  }
  const applyDefaults = (d: AcpDefaultsInfo) => {
    defaultsRequest++
    defaults = d
    defaultsLoaded = true
  }

  const updateSessionState = (sid: string, pid: string, next: AcpSessionState, gen?: number) => {
    const k = stateKey(sid, pid)
    if (gen !== undefined) {
      if (gen < (appliedGen.get(k) ?? 0)) return
      appliedGen.set(k, gen)
    } else {
      appliedGen.set(k, requestGen.get(k) ?? 0)
    }
    loaded.add(k)
    failedAt.delete(k)
    states.set(k, next)
    warmGate.update(k, next)
    if (!next.starting) startingPollAttempts.delete(k)
    else scheduleStartingPoll(sid, pid, currentDirectory())
    bump()
  }

  const fetchState = async (sid: string, pid: string, directory?: string, force = false): Promise<void> => {
    if (!sid || disposed) return
    const k = stateKey(sid, pid)
    if (!force) {
      if (loaded.has(k) || inFlight.has(k)) return
      if (Date.now() - (failedAt.get(k) ?? 0) < ERROR_BACKOFF_MS) return
    }
    const gen = nextGen(k)
    inFlight.add(k)
    try {
      const next = await rpc<AcpSessionState>("getState", { sessionID: sid, profileId: pid }, directory)
      updateSessionState(sid, pid, next, gen)
    } catch {
      failedAt.set(k, Date.now())
    } finally {
      inFlight.delete(k)
    }
  }

  const warmSession = (sid: string, pid: string, directory?: string) => {
    if (!sid || disposed) return
    const k = stateKey(sid, pid)
    if (!warmGate.shouldRequest(k, states.get(k))) return
    const gen = nextGen(k)
    rpc<AcpSessionState>("warmSession", { sessionID: sid, profileId: pid }, directory)
      .then((next) => {
        warmGate.reply(k, next)
        updateSessionState(sid, pid, next, gen)
      })
      .catch(() => warmGate.fail(k))
  }

  /** While agy starts, poll its state with a backoff (1.5s doubling to 12s). */
  function scheduleStartingPoll(sid: string, pid: string, directory?: string) {
    const k = stateKey(sid, pid)
    if (!sid || disposed || startingPollTimers.has(k)) return
    const attempts = startingPollAttempts.get(k) ?? 0
    startingPollAttempts.set(k, attempts + 1)
    const delay = Math.min(1500 * Math.pow(2, attempts), 12_000)
    startingPollTimers.set(
      k,
      setTimeout(() => {
        startingPollTimers.delete(k)
        if (disposed) return
        if (!states.get(k)?.starting) {
          startingPollAttempts.delete(k)
          return
        }
        void fetchState(sid, pid, directory, true)
      }, delay),
    )
  }

  const refreshActivity = async (sid: string, pid: string, directory?: string, attempt = 0) => {
    const k = stateKey(sid, pid)
    if (!sid || disposed || activityInFlight.has(k)) return
    activityRequested.add(k)
    activityInFlight.add(k)
    const before = activity.get(k)
    try {
      const out = await rpc<{ items: AcpActivityItem[] }>("getActivity", { sessionID: sid, profileId: pid }, directory)
      // A push received in flight is fresher than the requested snapshot.
      if (activity.get(k) === before) {
        activity.set(k, out.items)
        bump()
      }
    } catch {
      const delay = ACTIVITY_RETRY_MS[attempt]
      if (delay !== undefined && !activity.has(k)) setTimeout(() => {
        if (!activity.has(k)) void refreshActivity(sid, pid, directory, attempt + 1)
      }, delay)
    } finally {
      activityInFlight.delete(k)
    }
  }

  const setPillUsage = (pid: string, summary: AcpUsageSummary) => {
    if (summary.error || summary.groups.length === 0) return
    // Never data from before the profile was removed (a recreated profile is another account).
    if (summary.fetchedAt < (clearedAt.get(pid) ?? 0)) return
    const prev = usage.get(pid)
    if (!prev || summary.fetchedAt >= prev.fetchedAt) usage.set(pid, summary)
  }

  const clearUsage = (pid: string) => {
    usageGeneration.set(pid, (usageGeneration.get(pid) ?? 0) + 1)
    clearedAt.set(pid, Date.now())
    usage.delete(pid)
    usageShown.delete(pid)
    usageLoading.delete(pid)
    pillUsageRequested.delete(pid)
  }

  /** Not forced: the server's 60s cache means at most one `agy /usage` run a minute. */
  const loadUsage = async (pid: string, directory?: string, force = false): Promise<AcpUsageSummary | undefined> => {
    if (usageLoading.has(pid)) return usageShown.get(pid)
    const generation = usageGeneration.get(pid) ?? 0
    const current = () => (usageGeneration.get(pid) ?? 0) === generation
    usageLoading.add(pid)
    bump()
    try {
      const res = await rpc<AcpUsageSummary>("getUsage", { force, profileId: pid }, directory)
      if (!current()) return res
      setPillUsage(pid, res)
      usageShown.set(pid, res)
      return res
    } catch (err) {
      const failed: AcpUsageSummary = { fetchedAt: Date.now(), groups: [], error: fmtErr(err) }
      if (current()) usageShown.set(pid, failed)
      return failed
    } finally {
      if (current()) usageLoading.delete(pid)
      bump()
    }
  }

  // -------------------------------------------------------------------------- events
  const payload = (evt: ServerEvent<any>): any => {
    const d = evt.data
    return d && typeof d === "object" && "data" in d && !("profileId" in d) ? d.data : d
  }
  Server.OnEvent<any>(`rpc.${RPC_ID}.`).Connect((evt) => {
    const name = evt.type.slice(`rpc.${RPC_ID}.`.length)
    const data = payload(evt)
    if (!data || typeof data.profileId !== "string") return
    switch (name) {
      case "usageChanged": {
        // The server pushes fresh quota after each finished turn.
        if (data.usage) {
          setPillUsage(data.profileId, data.usage)
          if (!data.usage.error) usageShown.set(data.profileId, data.usage)
          bump()
        }
        break
      }
      case "activityChanged": {
        activity.set(stateKey(data.sessionID, data.profileId), data.items ?? [])
        bump()
        break
      }
    }
  })

  // -------------------------------------------------------------------------- composer
  const selectProfileInComposer = (pid: string): boolean => {
    const current = Composer.Model()
    const listed = Models.List()
      .filter((m) => m.providerId === pid)
      .map((m) => m.modelId)
    const candidates: string[] = []
    if (current && listed.includes(current.modelId)) candidates.push(current.modelId)
    for (const m of PREFERRED_MODELS) if (listed.length === 0 || listed.includes(m)) candidates.push(m)
    for (const m of listed) if (!candidates.includes(m)) candidates.push(m)
    for (const modelId of candidates) {
      try {
        Composer.SetModel(pid, modelId)
        return true
      } catch {}
    }
    return false
  }

  // -------------------------------------------------------------------------- actions
  const pop = {
    modeSaving: null as AcpMode | null,
    reloading: false,
    error: null as string | null,
    runningOpen: false,
    lastRenderAt: 0,
    lastKey: "",
  }

  async function selectMode(sid: string, pid: string, dir: string, mode: AcpMode) {
    const k = stateKey(sid, pid)
    if (pop.modeSaving || (sid && !states.has(k)) || (states.get(k)?.mode ?? defaults.mode) === mode) return
    pop.error = null
    pop.modeSaving = mode
    bump()
    const gen = nextGen(k)
    try {
      const next = await rpc<AcpSessionState>("setMode", { sessionID: sid, profileId: pid, mode }, dir)
      updateSessionState(sid, pid, next, gen)
      if (defaults.rememberLast) void refreshDefaults(dir)
    } catch (err) {
      pop.error = fmtErr(err)
    } finally {
      pop.modeSaving = null
      bump()
    }
  }

  async function stopCommand(sid: string, pid: string, dir: string, id: string) {
    pop.error = null
    try {
      const res = await rpc<{ asked: boolean }>("stopCommand", { sessionID: sid, profileId: pid, id }, dir)
      if (res.asked) {
        Toast.Show({
          title: "Asked Antigravity to stop this command",
          description: "Not guaranteed: agy stops it with its own task tool. The row goes away once the command ends.",
        })
      } else {
        Toast.Error("Antigravity can't be asked right now", "The command may have ended, or agy is between steps. Try again in a moment.")
      }
    } catch (err) {
      pop.error = fmtErr(err)
      bump()
    }
  }

  async function reloadModels(pid: string, sid: string | undefined, dir: string | undefined, fromPopover: boolean) {
    if (fromPopover) {
      if (pop.reloading) return
      pop.error = null
      pop.reloading = true
      bump()
    }
    try {
      const res = await rpc<{ modelCount: number }>("reloadModels", { profileId: pid }, dir)
      if (sid) void fetchState(sid, pid, dir, true)
      Toast.Success("Antigravity models refreshed", `${res.modelCount} models available`)
    } catch (err) {
      if (fromPopover) pop.error = fmtErr(err)
      else Toast.Error("Failed to reload Antigravity models", fmtErr(err))
    } finally {
      if (fromPopover) pop.reloading = false
      bump()
    }
  }

  let refreshingModels = false
  /** Asks every profile for its models now, whatever the age of the kept lists. */
  async function refreshModels() {
    if (refreshingModels) return
    refreshingModels = true
    bump()
    const loading = Toast.Show({ title: "Refreshing Antigravity models...", variant: "loading", persistent: true })
    try {
      const { profiles: done } = await rpc<{ profiles: RefreshedModels[] }>("refreshModels", {}, currentDirectory())
      void refreshProfiles(currentDirectory())
      const failed = done.some((p) => !p.updated)
      Toast.Show({ title: failed ? "Some Antigravity models weren't refreshed" : "Antigravity models refreshed", description: fmtModelsToastBody(done), variant: "default", duration: 10 })
    } catch (err) {
      Toast.Show({ title: "Couldn't refresh the models", description: fmtErr(err), variant: "error" })
    } finally {
      loading.Dismiss()
      refreshingModels = false
      bump()
    }
  }

  async function resetSession() {
    const sid = currentSessionId()
    if (!sid) return void Toast.Info("No active session to reset")
    const dir = currentDirectory()
    const pid = activeProfileId()
    const gen = nextGen(stateKey(sid, pid))
    try {
      const next = await rpc<AcpSessionState>("resetSession", { sessionID: sid, profileId: pid }, dir)
      updateSessionState(sid, pid, next, gen)
      const stopped = stoppedCommandsText(next.stoppedCommands)
      if (stopped) Toast.Show({ title: "Antigravity ACP session reset", description: stopped, duration: 10 })
      else Toast.Success("Antigravity ACP session reset")
    } catch (err) {
      Toast.Error("Failed to reset Antigravity session", fmtErr(err))
    }
  }

  // Elapsed times and the cooldown countdown tick once a second while the popover shows them.
  let clockTimer: ReturnType<typeof setInterval> | undefined
  const ensureClock = () => {
    if (clockTimer !== undefined) return
    clockTimer = setInterval(() => {
      if (disposed || System.Now() - pop.lastRenderAt > 2_500) {
        clearInterval(clockTimer)
        clockTimer = undefined
        return
      }
      changed.Fire()
    }, 1_000)
  }

  // -------------------------------------------------------------------------- shared look
  // The legacy GUI's CSS (src/gui.tsx, `agy-*` classes), as Psychoscript props: cards on `bg-base`
  // with a hairline border, 11px section titles, muted 11.5px hints, small grey chips.
  const sectionTitle = (text: string, hoverable = false) =>
    ui.text(text, { size: 11, weight: 530, lineHeight: 15, color: "text-weaker", hoverGroupColor: hoverable ? "text-weak" : undefined })
  const hint = (text: string, color: Color = "text-weak") => ui.text(text, { size: 11.5, lineHeight: 15, color, wrap: true })
  /** `agy-usage-card` / `agy-settings-group` / `agy-profile-row`. */
  const card = (props: UiBoxProps, children: (UiNode | null)[]) =>
    ui.col({ gap: 8, px: 9, py: 8, radius: 7, fill: "bg-base", border: "border-weak", borderWidth: 0.5, ...props }, children)
  /** `agy-chip`. */
  const chip = (text: string) =>
    ui.box({ px: 6, py: 1, radius: 5, fill: "surface-2" }, [ui.text(text, { size: 11, weight: 500, lineHeight: 16, color: "text-weak", noWrap: true })])
  /** `agy-switch-label`. */
  const switchLabel = (text: string) => ui.text(text, { size: 12.5, weight: 520, lineHeight: 16, color: "text-strong" })
  /** `agy-field-label` / `agy-field-hint`. */
  const fieldLabel = (text: string) => ui.text(text, { size: 12, weight: 500, color: "text-base" })
  const fieldHint = (text: string) => ui.text(text, { size: 11, color: "text-weak", wrap: true })

  type AlertTone = "danger" | "warning" | "success"
  const ALERT_FILL: Record<AlertTone, Color> = { danger: "status-danger-bg", warning: "status-warning-bg", success: "status-success-bg" }
  const ALERT_INK: Record<AlertTone, Color> = { danger: "status-danger", warning: "status-warning", success: "status-success" }
  /** `agy-alert`: the popover's carries an icon and a tooltip; the dialogs' are text only. Clamped to 3 lines. */
  const alert = (text: string, tone: AlertTone, opts: { icon?: boolean; help?: boolean; action?: UiNode | null } = {}) =>
    ui.row(
      {
        gap: 7,
        px: 9,
        py: 7,
        radius: 7,
        align: "start",
        fill: ALERT_FILL[tone],
        border: ALERT_INK[tone],
        borderWidth: 0.5,
        role: tone === "success" ? undefined : "alert",
        help: opts.help ? text : undefined,
      },
      [
        opts.icon ? ui.icon(tone === "warning" ? "warning" : "circle-exclamation", { size: 14, color: ALERT_INK[tone], mt: 1 }) : null,
        ui.text(text, { size: 12, lineHeight: 16, wrap: true, maxLines: 3, grow: 1, shrink: true, color: ALERT_INK[tone] }),
        opts.action ?? null,
      ],
    )
  /** `agy-usage-refresh`: the small bordered text button (Refresh, Stop). */
  const smallButton = (text: string, opts: { icon?: IconName; loading?: boolean; disabled?: boolean; help?: string; onPress: () => void }) =>
    ui.row(
      {
        gap: 4,
        px: 6,
        py: 1,
        radius: 5,
        align: "center",
        border: "border-weak",
        borderWidth: 0.5,
        hover: "surface-hover",
        cursor: "pointer",
        role: "button",
        label: text,
        disabled: opts.disabled || opts.loading,
        opacity: opts.disabled || opts.loading ? 0.6 : 1,
        help: opts.help,
        onPress: opts.onPress,
      },
      [
        opts.loading ? ui.loader({ size: 12 }) : opts.icon ? ui.icon(opts.icon, { size: 12, color: "text-weak" }) : null,
        ui.text(text, { size: 11, lineHeight: 15, color: "text-weak" }),
      ],
    )
  /**
   * `agy-mode-grid` of `agy-seg-btn`s: 2 columns in the popover, 4 in Manage. The picked mode has a
   * stronger fill and border and a green check; the one being saved shows a loader.
   */
  const modeGrid = (
    active: AcpMode,
    saving: AcpMode | null,
    disabled: boolean,
    onPick: (m: AcpMode) => void,
    opts: { cols: number; withHelp?: boolean },
  ) =>
    ui.col(
      { gap: 5, cols: opts.cols },
      MODE_OPTIONS.map((opt) => {
        const selected = active === opt.id
        return ui.row(
          {
            key: `mode-${opt.id}`,
            gap: 6,
            px: 9,
            py: 5,
            minH: 30,
            radius: 6,
            align: "center",
            justify: "between",
            fill: selected ? "surface-2" : "bg-base",
            border: selected ? "border-strong" : "border-weak",
            borderWidth: 0.5,
            hover: selected || disabled ? undefined : "surface-hover",
            cursor: "pointer",
            role: "button",
            label: opt.label,
            help: opts.withHelp ? opt.detail : undefined,
            disabled,
            opacity: disabled ? 0.6 : 1,
            onPress: () => onPick(opt.id),
          },
          [
            ui.text(opt.label, { size: 12.5, lineHeight: 16, weight: selected ? 540 : 480, color: selected ? "text-strong" : "text-weak", truncate: true, shrink: true }),
            saving === opt.id ? ui.loader({ size: 12 }) : selected ? ui.icon("check-small", { size: 14, color: "status-success" }) : null,
          ],
        )
      }),
    )
  /** `AgySwitch`: a 30x18 track, green when on; a loader shows beside it while saving. */
  const agySwitch = (checked: boolean, opts: { busy?: boolean; disabled?: boolean; label: string; onToggle: () => void }) => {
    const off = Boolean(opts.busy || opts.disabled)
    return ui.row({ gap: 6, align: "center" }, [
      opts.busy ? ui.loader({ size: 12 }) : null,
      ui.row(
        {
          w: 30,
          h: 18,
          px: 2,
          radius: 9,
          align: "center",
          justify: checked ? "end" : "start",
          fill: checked ? "status-success" : "surface-2",
          border: checked ? "status-success" : "border-strong",
          borderWidth: 0.5,
          cursor: "pointer",
          role: "switch",
          label: `${opts.label}: ${checked ? "on" : "off"}`,
          disabled: off,
          opacity: off ? 0.6 : 1,
          onPress: opts.onToggle,
        },
        [ui.box({ w: 13, h: 13, radius: 7, fill: "text-base" })],
      ),
    ])
  }
  /** `agy-switch-row`: the label and its hint on the left, the switch on the right. */
  const switchRow = (label: string, detail: string, checked: boolean, opts: { busy?: boolean; disabled?: boolean; onToggle: () => void }) =>
    ui.row({ gap: 12, align: "start", justify: "between" }, [
      ui.col({ gap: 2, grow: 1, shrink: true, minW: 0 }, [switchLabel(label), hint(detail)]),
      agySwitch(checked, { ...opts, label }),
    ])
  /** The host's `ui.Switch` (label + description), as the legacy dialog drew it. */
  const hostSwitch = (label: string, description: string, checked: boolean, onChange: (v: boolean) => void) =>
    ui.row({ gap: 12, align: "center" }, [
      ui.col({ gap: 2, grow: 1, shrink: true }, [ui.text(label, { size: 13, weight: 540, color: "text-strong" }), fieldHint(description)]),
      ui.switch({ checked, label, onChange: (e) => onChange(Boolean(e.checked)) }),
    ])

  // -------------------------------------------------------------------------- popover UI
  function renderRunning(items: AcpActivityItem[], sid: string, pid: string, dir: string, now: number): UiNode | null {
    if (items.length === 0) return null
    // Folded until opened; the elapsed clock ticks only while the open list shows anything.
    if (pop.runningOpen) ensureClock()
    return ui.col({ gap: 6 }, [
      ui.row(
        {
          gap: 8,
          align: "center",
          justify: "between",
          cursor: "pointer",
          role: "button",
          label: "Running now",
          hoverGroup: true,
          onPress: () => {
            pop.runningOpen = !pop.runningOpen
            bump()
          },
        },
        [
          ui.row({ gap: 4, align: "center" }, [
            ui.box({ rotate: pop.runningOpen ? 90 : 0 }, [sectionTitle("▸", true)]),
            sectionTitle("Running now", true),
          ]),
          sectionTitle(runningText(items), true),
        ],
      ),
      ...(pop.runningOpen
        ? items.map((item) =>
            ui.col({ key: `act-${item.id}`, gap: 2 }, [
              ui.row({ gap: 8, align: "center" }, [
                ui.text(item.label, { size: 12, truncate: true, grow: 1, shrink: true, help: item.description || item.label }),
                // Estimates: agy doesn't say which subagent an inner call belongs to (and may send none).
                ui.text(
                  `${formatActivityElapsed(now - item.startedAt)}${item.toolCount > 0 ? ` · ~${item.toolCount} ${item.toolCount === 1 ? "tool" : "tools"}` : ""}`,
                  { size: 12, color: "text-weak", tabular: true, noWrap: true },
                ),
              ]),
              item.lastAction ? ui.text(item.lastAction, { size: 12, mono: true, color: "text-weak", truncate: true, help: item.lastAction }) : null,
              item.kind === "command"
                ? ui.row({ justify: "end" }, [
                    smallButton("Stop", {
                      help: "Ask Antigravity to stop this command (not guaranteed); its other commands keep running",
                      onPress: () => void stopCommand(sid, pid, dir, item.id),
                    }),
                  ])
                : null,
            ]),
          )
        : []),
    ])
  }

  function renderUsage(pid: string, dir: string | undefined, now: number): UiNode {
    // The figures are the pill's (the newest valid ones, so a late or failed answer can't blank or
    // roll them back); the last answer only adds its error, or says why there are none.
    const last = usageShown.get(pid)
    const shown = usage.get(pid)
    const loading = usageLoading.has(pid)
    let body: (UiNode | null)[]
    if (!shown) {
      body = [hint(last ? (last.error ?? "No quota data available.") : loading ? "Loading quota..." : "Click Refresh to load quota.")]
    } else {
      body = shown.groups.map((group, gi) => {
        const groupNode = ui.col({ gap: 5 }, [
          ui.text(group.name, { size: 11.5, lineHeight: 15, weight: 540, color: "text-base", truncate: true, help: group.description }),
          ...group.buckets.map((b) => {
            // Usage, like the pill's circle: the bar fills as the limit is used.
            const used = bucketUsedPercent(b)
            const reset = fmtResetLabel(b.resetTime, now)
            return ui.col({ key: `bucket-${b.id}`, gap: 3, help: b.description }, [
              // Label and percent on the left, the reset on the right; the reset wraps below when it doesn't fit.
              ui.row({ gap: 8, align: "end", justify: "between", wrap: true }, [
                ui.row({ gap: 5, align: "end", shrink: true }, [
                  ui.text(fmtBucketWindow(b.window, b.name), { size: 11.5, lineHeight: 15, color: "text-weak", wrap: true, shrink: true }),
                  ui.text(`${used}% used`, { size: 11.5, lineHeight: 15, weight: 560, color: "text-strong", noWrap: true, tabular: true }),
                ]),
                reset ? ui.text(reset, { size: 11, lineHeight: 15, color: "text-weaker", noWrap: true }) : null,
              ]),
              ui.progressBar({ value: used, max: 100, tone: barTone(used), height: 4 }),
            ])
          }),
        ])
        // Groups after the first sit under a hairline.
        return gi === 0 ? ui.col({ key: `group-${gi}-${group.name}` }, [groupNode]) : ui.col({ key: `group-${gi}-${group.name}`, gap: 7 }, [ui.divider(), groupNode])
      })
      if (last?.error) body.push(hint(last.error))
    }
    return ui.col({ gap: 6 }, [
      ui.row({ gap: 8, align: "center", justify: "between" }, [
        sectionTitle("Quota & resets"),
        smallButton("Refresh", { icon: "refresh", loading, onPress: () => void loadUsage(pid, dir, true) }),
      ]),
      card({}, body),
    ])
  }

  function renderControls(props: ComposerPillProps): UiNode | null {
    void changed.Version()
    const sid = props.sessionId
    const dir = props.directory
    const pid = activeProfileId()
    const now = System.Now()
    const target = stateKey(sid, pid)

    // Refresh live status, quota and activity each time the popover opens or changes target.
    // (The menu only renders while open; a gap since the last render means it was reopened.)
    if (pop.lastKey !== target || now - pop.lastRenderAt > 3_000) {
      pop.lastKey = target
      pop.error = null
      void fetchState(sid, pid, dir, true)
      void loadUsage(pid, dir, false)
      void refreshActivity(sid, pid, dir)
    }
    pop.lastRenderAt = now

    const st = states.get(target)
    const info = profileInfo(pid)
    const items = activity.get(target) ?? []
    const activeMode: AcpMode = st?.mode ?? defaults.mode
    /** A saved chat whose first state hasn't arrived: its controls wait for it. */
    const stateLoading = sid.length > 0 && st === undefined
    const modeMeta = MODE_OPTIONS.find((m) => m.id === activeMode) ?? MODE_OPTIONS[0]

    const cooldownSecs = st?.cooldownUntil && st.cooldownUntil > now ? Math.ceil((st.cooldownUntil - now) / 1000) : 0
    if (cooldownSecs > 0) ensureClock()

    let statusText = "Standby"
    let dot: Color = "text-weaker"
    if (st?.busy) [statusText, dot] = ["Running", "status-info"]
    else if (st?.starting) [statusText, dot] = ["Starting...", "status-info"]
    else if (cooldownSecs > 0) [statusText, dot] = [`Cooldown · ${cooldownSecs}s`, "status-warning"]
    else if (st?.lastError) [statusText, dot] = ["Error", "status-danger"]
    else if (st?.connected) [statusText, dot] = ["Connected", "status-success"]
    const pulsing = Boolean(st?.busy || st?.starting)

    let alertNode: UiNode | null = null
    if (pop.error) alertNode = alert(pop.error, "danger", { icon: true, help: true })
    else if (cooldownSecs > 0)
      alertNode = alert(`Circuit breaker paused requests for ${cooldownSecs}s after upstream API error${st?.lastError ? `: ${st.lastError}` : "."}`, "warning", {
        icon: true,
        help: true,
      })
    else if (st?.lastError) alertNode = alert(st.lastError, "danger", { icon: true, help: true })

    const bridgeBadge = !st
      ? defaults.codeModeEnabled ? "OpenCode tools" : "OpenCode tools off"
      : st.codeModeEnabled
        ? st.relayedToolCount > 0 ? `OpenCode tools (${st.relayedToolCount})` : "OpenCode tools"
        : "OpenCode tools off"
    const isWsl = info?.runnerType === "wsl"

    // The OpenCode tools switch lives in Manage (defaults for new chats) only; the chip shows this chat's state.
    return ui.col({ key: "agy-panel", w: "full", pt: 2, px: 4, pb: 4, gap: 10 }, [
      // Status: the state dot and text, the WSL and OpenCode tools chips.
      ui.row({ gap: 8, px: 9, py: 7, radius: 7, align: "center", justify: "between", fill: "bg-base", border: "border-weak", borderWidth: 0.5 }, [
        ui.row({ gap: 7, align: "center", shrink: true, minW: 0 }, [
          ui.box({ w: 7, h: 7, radius: 4, fill: dot, loop: pulsing ? "blink:1.5:0.42" : undefined }),
          ui.text(isWsl ? `${info!.name} · ${statusText}` : statusText, { size: 12.5, weight: 530, color: "text-strong", truncate: true, shrink: true }),
        ]),
        ui.row({ gap: 4, align: "center" }, [isWsl ? chip(`WSL2 · ${info!.distro}`) : null, chip(bridgeBadge)]),
      ]),

      alertNode,
      renderRunning(items, sid, pid, dir, now),

      // Approval mode
      ui.col({ gap: 6 }, [
        sectionTitle("Approval mode"),
        modeGrid(activeMode, pop.modeSaving, pop.modeSaving !== null || stateLoading, (m) => void selectMode(sid, pid, dir, m), { cols: 2 }),
        hint(modeMeta.detail),
      ]),

      renderUsage(pid, dir, now),

      // Models, under a hairline.
      ui.col({ gap: 8 }, [
        ui.divider(),
        ui.button({
          text: `Models (${st?.modelCount ?? 9})`,
          icon: "refresh",
          size: "small",
          variant: "neutral",
          w: "full",
          loading: pop.reloading,
          onPress: () => void reloadModels(pid, sid, dir, true),
        }),
      ]),

      ui.row({ gap: 6, cols: 2 }, [
        ui.button({
          text: "Add profile",
          icon: "plus",
          size: "small",
          variant: "neutral",
          w: "full",
          onPress: () => {
            Popover.Close()
            openAddProfile()
          },
        }),
        ui.button({
          text: "Manage",
          size: "small",
          variant: "neutral",
          w: "full",
          onPress: () => {
            Popover.Close()
            openManage()
          },
        }),
      ]),
    ])
  }

  // -------------------------------------------------------------------------- composer pill
  pill = ctx.AddComposerPill({
    id: "controls",
    order: 1000,
    show(props) {
      const model = Composer.Model()
      const pid = model?.providerId
      if (!isAgyProvider(pid)) return null
      const sid = props.sessionId
      const dir = props.directory
      const k = stateKey(sid, pid)
      void fetchState(sid, pid, dir, false)
      warmSession(sid, pid, dir)
      if (sid && !activityRequested.has(k)) void refreshActivity(sid, pid, dir)
      // Quota: load once here; the server pushes fresh numbers after each finished turn.
      if (!pillUsageRequested.has(pid)) {
        pillUsageRequested.add(pid)
        void loadUsage(pid, dir, false)
      }

      const st = states.get(k)
      const activeMode: AcpMode = st?.mode ?? defaults.mode
      const cooldownActive = Boolean(st?.cooldownUntil && st.cooldownUntil > Date.now())
      const running = activity.get(k) ?? []
      const count = running.length
      const label = count ? `${runningText(running)} · ${MODE_LABELS[activeMode]}` : MODE_LABELS[activeMode]

      let tone: Tone | undefined
      let status = "Standby"
      if (st?.busy) [tone, status] = ["success", "Running"]
      else if (st?.starting) status = "Starting..."
      else if (cooldownActive) [tone, status] = ["warning", "Cooldown"]
      else if (st?.lastError) [tone, status] = ["danger", "Error"]
      else if (st?.connected) [tone, status] = ["success", "Connected"]

      const name = profileInfo(pid)?.name ?? "Antigravity ACP"
      const baseTitle = `${name} - ${status}${count ? ` · ${runningText(running)}` : ""}`

      // Quota circle: the composer model's quota group, its most-used limit; yellow from 75%,
      // red from 90%, and the percent in the label from 75% ("82% · Auto").
      const u = usage.get(pid)
      const group = u ? quotaGroupForModel(u.groups, model?.modelId) : undefined
      const buckets = group ? group.buckets : (u?.groups ?? []).flatMap((g) => g.buckets)
      if (buckets.length === 0) return { icon: count ? "activity0" : "brain", label, title: baseTitle, tone }
      const percent = Math.max(...buckets.map(bucketUsedPercent))
      const step = Math.min(100, Math.max(0, Math.round(percent / QUOTA_STEP) * QUOTA_STEP))
      const quotaTone: Tone | undefined = percent >= 90 ? "danger" : percent >= 75 ? "warning" : undefined
      const lines = buckets.map((b) => {
        const reset = fmtResetLabel(b.resetTime, Date.now())
        return `${fmtBucketWindow(b.window, b.name)}: ${bucketUsedPercent(b)}% used${reset ? `, ${reset}` : ""}`
      })
      return {
        icon: `${count ? "activity" : "quota"}${step}`,
        label: percent >= 75 ? `${percent}% · ${label}` : label,
        title: `${baseTitle}${group ? ` (${group.name})` : ""}\n${lines.join("\n")}`,
        tone: quotaTone ?? tone,
      }
    },
    renderMenu: (_view, props) => renderControls(props),
  })

  // -------------------------------------------------------------------------- manage dialog
  const manage = {
    removingId: null as string | null,
    error: null as string | null,
    defaultsError: null as string | null,
    defaultsLoading: false,
    savingDefault: null as keyof AcpDefaultsInfo | null,
    usageOpen: new Set<string>(),
  }

  // Manage's "Check usage": the cached figures first, then a live fetch when there are none.
  async function openProfileUsage(pid: string) {
    const dir = currentDirectory()
    const cached = usageShown.get(pid) ?? (await loadUsage(pid, dir, false))
    if (!cached || (!cached.error && cached.groups.length === 0)) await loadUsage(pid, dir, true)
  }

  function renderUsageToggle(p: { id: string; name: string }): UiNode {
    const open = manage.usageOpen.has(p.id)
    return ui.col({ gap: 6 }, [
      ui.row(
        {
          gap: 4,
          align: "center",
          cursor: "pointer",
          role: "button",
          label: `Check usage for ${p.name}`,
          hoverGroup: true,
          onPress: () => {
            if (open) manage.usageOpen.delete(p.id)
            else {
              manage.usageOpen.add(p.id)
              void openProfileUsage(p.id)
            }
            bump()
          },
        },
        [ui.box({ rotate: open ? 90 : 0 }, [sectionTitle("▸", true)]), sectionTitle("Check usage", true)],
      ),
      open ? renderUsage(p.id, currentDirectory(), Date.now()) : null,
    ])
  }

  async function loadManageDefaults() {
    if (manage.defaultsLoading) return
    manage.defaultsError = null
    manage.defaultsLoading = true
    bump()
    try {
      applyDefaults(await rpc<AcpDefaultsInfo>("getDefaults", {}, currentDirectory()))
    } catch (err) {
      manage.defaultsError = fmtErr(err)
    } finally {
      manage.defaultsLoading = false
      bump()
    }
  }

  function openManage() {
    manage.error = null
    manage.defaultsError = null
    defaultsLoaded = false
    void refreshProfiles(currentDirectory())
    void loadManageDefaults()
    Dialog.Open("manage")
  }

  async function saveDefault<K extends keyof AcpDefaultsInfo>(key: K, value: AcpDefaultsInfo[K]) {
    if (manage.savingDefault !== null || !defaultsLoaded || defaults[key] === value) return
    manage.defaultsError = null
    manage.savingDefault = key
    bump()
    try {
      const dir = currentDirectory()
      applyDefaults(await rpc<AcpDefaultsInfo>("setDefaults", { [key]: value }, dir))
      // An unused (warmed) chat follows the new defaults: refresh what the pill shows.
      const sid = currentSessionId()
      if (sid) void fetchState(sid, activeProfileId(), dir, true)
    } catch (err) {
      manage.defaultsError = fmtErr(err)
    } finally {
      manage.savingDefault = null
      bump()
    }
  }

  async function removeProfile(p: AcpProfileInfo) {
    if (manage.removingId) return
    manage.error = null
    manage.removingId = p.id
    bump()
    try {
      const res = await rpc<RemoveProfileOutput>("removeProfile", { profileId: p.id }, currentDirectory())
      profiles = res.profiles
      clearUsage(p.id)
      Toast.Success(`Removed ${p.name}`)
    } catch (err) {
      manage.error = fmtErr(err)
    } finally {
      manage.removingId = null
      bump()
    }
  }

  ctx.AddDialog({
    id: "manage",
    title: "Manage Antigravity Profiles",
    size: "normal",
    render: () => {
      void changed.Version()
      const rows = profiles.map((p) =>
        ui.col({ key: `p-${p.id}`, gap: 8, px: 11, py: 9, radius: 7, fill: "bg-base", border: "border-weak", borderWidth: 0.5 }, [
        ui.row(
          { gap: 10, align: "center", justify: "between" },
          [
            ui.col({ gap: 2, grow: 1, shrink: true, minW: 0 }, [
              ui.row({ gap: 6, align: "center" }, [
                ui.text(p.name, { size: 13, weight: 500, color: "text-strong", truncate: true, shrink: true }),
                chip(p.runnerType === "wsl" ? `WSL2 · ${p.distro}` : "Native"),
              ]),
              ui.text(`${p.id} · ${p.modelCount} models`, { size: 11, color: "text-weak", truncate: true }),
            ]),
            ui.row({ gap: 6, align: "center" }, [
              ui.button({
                text: "Use",
                size: "small",
                variant: "neutral",
                onPress: () => {
                  selectProfileInComposer(p.id)
                  Dialog.Close()
                },
              }),
              p.removable
                ? ui.button({ text: "Remove", size: "small", variant: "ghost", loading: manage.removingId === p.id, onPress: () => void removeProfile(p) })
                : null,
            ]),
          ],
        ),
        renderUsageToggle(p),
        ]),
      )

      const saving = manage.savingDefault
      const settings: (UiNode | null)[] = [
        ui.text("Settings", { size: 13, weight: 560 }),
        manage.defaultsError
          ? alert(manage.defaultsError, "danger", {
              action: !defaultsLoaded
                ? ui.button({ text: "Retry", size: "small", variant: "neutral", loading: manage.defaultsLoading, onPress: () => void loadManageDefaults() })
                : null,
            })
          : null,
      ]
      if (defaultsLoaded) {
        settings.push(
          card({ gap: 10, px: 11, py: 10 }, [
            ui.col({ gap: 2 }, [sectionTitle("Defaults for new chats"), hint("All profiles. Existing chats keep their own settings.")]),
            switchRow("OpenCode tools", OPENCODE_TOOLS_EXPLANATION, defaults.codeModeEnabled, {
              busy: saving === "codeModeEnabled",
              disabled: saving !== null,
              onToggle: () => void saveDefault("codeModeEnabled", !defaults.codeModeEnabled),
            }),
            ui.col({ gap: 6 }, [
              switchLabel("Approval mode"),
              modeGrid(defaults.mode, null, saving !== null, (m) => void saveDefault("mode", m), { cols: 4, withHelp: true }),
              hint(DEFAULT_MODE_NOTE),
            ]),
          ]),
          switchRow("Remember my last choice", REMEMBER_LAST_EXPLANATION, defaults.rememberLast, {
            busy: saving === "rememberLast",
            disabled: saving !== null,
            onToggle: () => void saveDefault("rememberLast", !defaults.rememberLast),
          }),
        )
      } else if (!manage.defaultsError) {
        settings.push(ui.loader({ size: 14 }))
      }

      return ui.frame({ direction: "col", gap: 12, pad: 16, focusReturn: "manage-done" }, [
        ui.dialogHeader({ title: "Manage Antigravity Profiles", description: "Switch between or manage isolated Antigravity ACP profiles." }),
        manage.error ? alert(manage.error, "danger") : null,
        ui.col({ gap: 8 }, rows),
        // Settings, under a hairline.
        ui.col({ gap: 10 }, [ui.divider(), ...settings]),
        ui.row({ gap: 8, justify: "end", mt: 4 }, [
          ui.button({ text: "Refresh models", icon: "refresh", size: "small", variant: "neutral", loading: refreshingModels, onPress: () => void refreshModels() }),
          ui.button({
            text: "+ Add profile",
            size: "small",
            variant: "neutral",
            onPress: () => {
              Dialog.Close()
              openAddProfile()
            },
          }),
          ui.button({ key: "manage-done", text: "Done", size: "small", variant: "contrast", onPress: () => Dialog.Close() }),
        ]),
      ])
    },
  })

  // -------------------------------------------------------------------------- add-profile dialog
  const nameEditor = ctx.CreateEditor("")
  const idEditor = ctx.CreateEditor("")
  const distroEditor = ctx.CreateEditor("")
  const add = {
    selectInComposer: true,
    checking: false,
    checkResult: null as CheckWslDistroOutput | null,
    saving: false,
    error: null as string | null,
    copied: false,
    attempt: 0,
  }

  nameEditor.Changed.Connect(() => bump())
  idEditor.Changed.Connect(() => bump())
  distroEditor.Changed.Connect(() => {
    add.checkResult = null
    bump()
  })

  const resolvedId = () => idEditor.Text().trim() || slugifyAgyProfileId(nameEditor.Text())
  // Only plain distro names go into the copy-paste command (same rule as the server).
  const setupCmd = () => {
    const d = distroEditor.Text().trim()
    return `wsl -d ${/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(d) ? d : "Ubuntu"} -- bash -lc "curl -fsSL https://antigravity.google/cli/install.sh | bash && agy acp --login"`
  }

  function openAddProfile(initialName?: string) {
    add.attempt++
    add.selectInComposer = true
    add.checking = false
    add.checkResult = null
    add.saving = false
    add.error = null
    add.copied = false
    nameEditor.SetText(initialName?.trim() || "Antigravity 2 (WSL)")
    idEditor.SetText("")
    distroEditor.SetText(wslDistros[0] ?? "Ubuntu")
    add.checkResult = null
    // Fill in the first detected distro once listProfiles answers (if the field is still empty).
    void refreshProfiles(currentDirectory()).then(() => {
      if (!distroEditor.Text().trim() && wslDistros[0]) distroEditor.SetText(wslDistros[0])
    })
    Dialog.Open("add-profile")
    setTimeout(() => nameEditor.Focus(), 50)
  }

  async function checkDistro() {
    const d = distroEditor.Text().trim()
    if (!d || add.checking) return
    const attempt = add.attempt
    add.checking = true
    add.error = null
    bump()
    try {
      const res = await rpc<CheckWslDistroOutput>("checkWslDistro", { distro: d }, currentDirectory())
      if (attempt === add.attempt) add.checkResult = res
    } catch (err) {
      if (attempt === add.attempt) add.checkResult = { installed: false, resolvedPath: null, error: fmtErr(err) }
    } finally {
      if (attempt === add.attempt) add.checking = false
      bump()
    }
  }

  function copySetupCmd() {
    try {
      System.CopyText(setupCmd())
      add.copied = true
      bump()
      setTimeout(() => {
        add.copied = false
        bump()
      }, 2000)
    } catch {}
  }

  async function submitAddProfile() {
    const name = nameEditor.Text().trim()
    const customId = idEditor.Text().trim()
    const distro = distroEditor.Text().trim()
    if (add.saving || !wslSupported || !name || !distro) return
    const attempt = add.attempt
    add.error = null
    add.saving = true
    bump()
    try {
      const res = await rpc<AddProfileOutput>("addProfile", { name, ...(customId ? { id: customId } : {}), distro }, currentDirectory())
      if (attempt !== add.attempt) return
      profiles = res.profiles
      if (add.selectInComposer) setTimeout(() => selectProfileInComposer(res.profile.id), 150)
      Toast.Show({
        title: `Added ${res.profile.name}`,
        description: res.warning ? res.warning : `WSL2 (${res.profile.distro}) profile ready and hot-reloaded.`,
        variant: res.warning ? "default" : "success",
        duration: res.warning ? 12 : 5,
      })
      Dialog.Close()
    } catch (err) {
      if (attempt === add.attempt) add.error = fmtErr(err)
    } finally {
      if (attempt === add.attempt) add.saving = false
      bump()
    }
  }

  ctx.AddDialog({
    id: "add-profile",
    title: "Add Antigravity Profile (WSL2)",
    size: "normal",
    render: () => {
      void changed.Version()
      void nameEditor.Version()
      void idEditor.Version()
      void distroEditor.Version()
      const distro = distroEditor.Text().trim()
      const rid = resolvedId()
      const check = add.checkResult
      let checkNode: UiNode | null = null
      if (check) {
        checkNode = check.installed
          ? alert(`Found agy in WSL2: ${check.resolvedPath}`, "success")
          : ui.col({ gap: 6 }, [
              alert(check.error || "agy not found in this WSL2 distro. Install and sign in first:", "warning"),
              // `agy-cmd-box`
              ui.row({ gap: 8, px: 9, py: 7, radius: 6, align: "center", justify: "between", fill: "bg-base", border: "border-weak", borderWidth: 0.5 }, [
                ui.text(setupCmd(), { size: 11, mono: true, wrap: true, selectable: true, grow: 1, shrink: true }),
                ui.button({ text: add.copied ? "Copied" : "Copy", size: "small", variant: "ghost", onPress: () => copySetupCmd() }),
              ]),
            ])
      }
      return ui.frame({ direction: "col", gap: 12, pad: 16, focusReturn: "add-name" }, [
        ui.dialogHeader({ title: "Add Antigravity Profile (WSL2)", description: "Run a second isolated Antigravity account concurrently inside WSL2 on Windows." }),
        !wslSupported ? alert("Adding a WSL2 Antigravity profile is currently supported on Windows only.", "warning") : null,
        add.error ? alert(add.error, "danger") : null,
        ui.col({ gap: 4 }, [
          fieldLabel("Display name"),
          ui.field({ key: "add-name", editor: nameEditor, label: "Display name", placeholder: "Antigravity 2 (WSL)" }),
        ]),
        ui.col({ gap: 4 }, [
          fieldLabel("Profile ID"),
          ui.field({ editor: idEditor, label: "Profile ID", placeholder: rid || "antigravity-acp-2" }),
          fieldHint(`Provider ID: ${rid || "(enter a name)"}`),
        ]),
        wslDistros.length > 0
          ? ui.col({ gap: 6 }, [
              sectionTitle("Detected WSL2 distributions"),
              ui.row(
                { gap: 6, wrap: true },
                // `agy-distro-chip`: the picked one has a blue border and tint.
                wslDistros.map((d) =>
                  ui.box(
                    {
                      key: `distro-${d}`,
                      px: 10,
                      py: 4,
                      radius: 6,
                      fill: distro === d ? "status-info-bg" : "surface-1",
                      border: distro === d ? "status-info" : "border-weak",
                      borderWidth: 0.5,
                      cursor: "pointer",
                      role: "button",
                      label: d,
                      onPress: () => {
                        distroEditor.SetText(d)
                        add.checkResult = null
                        bump()
                      },
                    },
                    [ui.text(d, { size: 12, color: "text-base" })],
                  ),
                ),
              ),
            ])
          : null,
        ui.col({ gap: 4 }, [
          fieldLabel("WSL2 distribution"),
          ui.field({ editor: distroEditor, label: "WSL2 distribution", placeholder: "Ubuntu" }),
        ]),
        ui.row({ gap: 6, cols: 1 }, [
          ui.button({
            text: "Check WSL agy",
            size: "small",
            variant: "neutral",
            w: "full",
            loading: add.checking,
            disabled: !wslSupported || !distro,
            onPress: () => void checkDistro(),
          }),
        ]),
        checkNode,
        hostSwitch("Select in current composer", "Switch the active session's model selector to this profile after creating it.", add.selectInComposer, (v) => {
          add.selectInComposer = v
          bump()
        }),
        ui.row({ gap: 8, justify: "end", mt: 4 }, [
          ui.button({ text: "Cancel", size: "small", variant: "ghost", onPress: () => Dialog.Close() }),
          ui.button({
            text: "Add profile",
            size: "small",
            variant: "contrast",
            loading: add.saving,
            disabled: !wslSupported || !nameEditor.Text().trim() || !distro,
            onPress: () => void submitAddProfile(),
          }),
        ]),
      ])
    },
  })

  // -------------------------------------------------------------------------- commands
  ctx.AddCommand({
    id: "add-profile",
    title: "Antigravity ACP: Add Profile",
    description: "Add a second isolated Antigravity account via WSL2 (Windows)",
    keywords: "antigravity agy profile wsl account add new setup",
    section: "model",
    slash: { name: "agy-add-profile", arguments: true },
    run: (input) => openAddProfile(typeof input === "string" && input.trim() ? input.trim() : undefined),
  })

  ctx.AddCommand({
    id: "profiles",
    title: "Antigravity ACP: Manage Profiles",
    description: "View, switch, or remove Antigravity ACP profiles",
    keywords: "antigravity agy profiles accounts manage wsl remove",
    section: "model",
    slash: { name: "agy-profiles" },
    run: () => openManage(),
  })

  ctx.AddCommand({
    id: "reset",
    title: "Antigravity ACP: Reset Session",
    section: "session",
    slash: { name: "agy-reset" },
    run: () => resetSession(),
  })

  ctx.AddCommand({
    id: "reload",
    title: "Antigravity ACP: Refresh Models",
    description: "Ask agy for every profile's model list now",
    keywords: "antigravity agy models refresh reload list update new",
    section: "model",
    slash: { name: "agy-refresh-models" },
    run: () => refreshModels(),
  })

  ctx.AddCommand({
    id: "usage",
    title: "Antigravity ACP: Show Quota & Resets",
    section: "session",
    slash: { name: "agy-usage" },
    run: async () => {
      const pid = activeProfileId()
      const loading = Toast.Show({ title: "Fetching Antigravity quota...", variant: "loading", persistent: true })
      try {
        const summary = await loadUsage(pid, currentDirectory(), true)
        if (!summary) return
        Toast.Show({
          title: summary.error ? "Antigravity quota error" : "Antigravity Quota & Resets",
          description: fmtUsageToastBody(summary, Date.now()),
          variant: summary.error ? "error" : "default",
          duration: 10,
        })
      } finally {
        loading.Dismiss()
      }
    },
  })

  // The model picker / composer can switch to an Antigravity profile at any time: redraw the pill.
  Models.Changed.Connect(() => bump())
  Sessions.RoutedChanged.Connect(() => bump())
  void refreshProfiles(currentDirectory())
  void refreshDefaults(currentDirectory())

  ctx.Disposing.Connect(() => {
    disposed = true
    if (clockTimer !== undefined) clearInterval(clockTimer)
    for (const t of startingPollTimers.values()) clearTimeout(t)
    startingPollTimers.clear()
    warmGate.clear()
  })
})
