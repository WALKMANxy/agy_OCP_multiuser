import { removeSessionAttachments, saveSessionAttachment } from "./attachment-store.js"
import { formatActivityElapsed, type AcpActivityChanged, type AcpActivityItem, type AcpActivitySnapshot } from "./activity.js"
import {
  asyncAfterMsOf,
  isDaemonCommand,
  mayBeTask,
  noTurnToolText,
  taskQuietNotice,
  isFinalToolStatus,
  shellCommandOf,
  backgroundPromptText,
  BG_RETRY_TEXT,
  isLocalCommand,
  isMoveToBackground,
  isPluginUserText,
  movedNotice,
  parseSideQuestion,
  silenceNotice,
  NOTHING_TO_MOVE_TEXT,
  SIDE_NOT_RUNNING_TEXT,
  SIDE_USAGE_TEXT,
  sideAnswerText,
  sidePromptText,
  stopCommandPromptText,
  stoppedCommandsNotice,
  stopPromptText,
  WAKE_TEXT,
  type RunningCommand,
  type StopCause,
} from "./background.js"
import { redactedErrorMessage, redactErrorInPlace, redactSecrets } from "./redact.js"
import { createHash, randomUUID } from "node:crypto"
import type {
  LanguageModelV3,
  LanguageModelV3CallOptions,
  LanguageModelV3FinishReason,
  LanguageModelV3StreamPart,
  LanguageModelV3Usage,
} from "@ai-sdk/provider"
import type { Plugin } from "@opencode/plugin/effect"
import { Effect } from "effect"
import {
  AcpProcess,
  AgyNotFoundError,
  FALLBACK_MODELS,
  buildModelCatalog,
  discoverAcpModels,
  hasLiveModelCatalog,
  isStructuredQuotaError,
  resolveAcpModelTarget,
  type AcpDiscoveredModel,
  type AcpElicitationRequestParams,
  type AcpMcpServer,
  type AcpElicitationResponse,
  type AcpPermissionOutcome,
  type AcpPermissionRequestParams,
  type AcpProcessOptions,
  type AcpPromptResult,
  type AcpSessionUpdate,
} from "./acp-client.js"
import { logNativeTool, logTurnEvent } from "./debug-tools-log.js"
import {
  ACP_PROVIDER_ID,
  agyErrorNotice,
  API_ERROR_ABORT_PATTERN,
  buildTextOnlyHandoffPromptBlocks,
  buildThinAcpPromptBlocks,
  endsWithOwnToolResults,
  extractToolResultsFromPrompt,
  hasUnseenNonAcpAssistantHistory,
  promptSinceOwnReply,
  isSyntheticRestartAfterError,
  buildCompactionSummary,
  deriveTitleFromPrompt,
  findForeignCheckpointAnnotation,
  findOwnCheckpointAnnotation,
  isCheckpointMessage,
  checkpointSummaryText,
  hasAcpMarkerFor,
  isLocalStatusMessage,
  isSlashCommand,
  skipNonReply,
  checkpointRecent,
  foldedPluginMessages,
  keptTailFromPrompts,
  type RecordedPrompt,
  messageIdOf,
  restoreMessageIds,
  AGY_COMPACTION_METADATA_KEY,
  plainMessageText,
  type AttachmentOptions,
} from "./history-sanitizer.js"
import { McpRelayServer, type McpCallToolResult, type McpToolDescriptor } from "./mcp-relay.js"
import { acquireConversationLock, closeLockFd, LockHold } from "./conversation-lock.js"
import { mapNativeTool } from "./native-tool-map.js"
import { readAcpPreamble, TIMER_NOTE } from "./preamble.js"
import { SESSION_SPAWN_TOOL, sessionLinkNote } from "./session-link.js"
import { type AcpRunnerConfig } from "./profiles.js"
import { resolveWslPowershell, wslRelayStdioServer } from "./wsl-stdio-bridge.js"
import { WslStartupError } from "./wsl-output.js"
import {
  elicitationToQuestions,
  parseQuestionToolAnswers,
  type OpenCodeQuestion,
} from "./question-bridge.js"

/** OpenCode's built-in tool that asks the user questions. */
const OPENCODE_QUESTION_TOOL = "question"
/**
 * Prefix for agy's own (provider-executed) tool cards. OpenCode strips provider metadata when
 * another provider continues the thread, so other models recognise these parts by ID.
 */
export const NATIVE_TOOL_ID_PREFIX = "agy_"
const nativeToolPartId = (callId: string) => `${NATIVE_TOOL_ID_PREFIX}${callId}`
/** Marks throwaway sessions created for OpenCode `generate` requests. */
const EPHEMERAL_SESSION_MARK = "~agy-generate-"
const isEphemeralSession = (sessionID: string) => sessionID.includes(EPHEMERAL_SESSION_MARK)

export type AcpMode = "auto" | "accept-edits" | "default" | "plan"

class PluginDisposedError extends Error {
  constructor() {
    super("Antigravity ACP plugin instance was disposed")
    this.name = "PluginDisposedError"
  }
}

class ConversationLockError extends Error {
  constructor(readonly busy: boolean) { super(busy ? "Conversation is in use" : "Conversation lock is unavailable") }
}

const BUSY_TEXT = "Another Antigravity process is still using this conversation. Nothing was sent. Send a new message after it has stopped."
const LOCK_UNAVAILABLE_TEXT = "Antigravity could not take the single-writer lock, so nothing was started."
const RESET_BUSY_TEXT = "Another Antigravity process is still using this conversation, so it was not reset."

const MODE_LABELS: Record<AcpMode, string> = {
  auto: "Auto",
  "accept-edits": "Accept edits",
  default: "Ask",
  plan: "Plan (read-only)",
}

/** Bound on set_mode retries before a prompt when the target keeps changing. */
const MAX_MODE_SYNC_ATTEMPTS = 3

/** How restrictive a mode is: a higher rank lets agy do less without asking. */
const MODE_RANK: Record<AcpMode, number> = { auto: 0, "accept-edits": 1, default: 2, plan: 3 }

/**
 * A mode switch failed while agy may be running a more permissive mode: the turn must not
 * run (e.g. Plan or Ask requested, but agy could still be in Auto).
 */
class ModeNotAppliedError extends Error {
  constructor(mode: AcpMode, cause: unknown) {
    const why = redactedErrorMessage(cause)
    super(`Could not switch Antigravity to ${MODE_LABELS[mode] ?? mode} mode, so this turn was not run: ${why}`)
    this.name = "ModeNotAppliedError"
  }
}

/**
 * Thrown when an in-flight `ensureAcpSession` start is invalidated by a
 * concurrent `setCodeMode()` / `resetSession()` (mode flip or generation bump).
 * The stale proc is disposed without being installed; the caller retries once
 * with the current mode.
 */
/** The plugin's provisional title for a chat, shared by all profiles (not profile-prefixed). */
export function localTitleKey(sessionID: string): string {
  return `antigravity-acp:local-title:${sessionID}`
}

/** OpenCode's placeholder title: absent, or exactly "New session - <ISO time>" / "Child session - <ISO time>". */
const DEFAULT_SESSION_TITLE_RE = /^(New session|Child session) - \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

function isDefaultSessionTitle(title: unknown): boolean {
  return title === undefined || (typeof title === "string" && DEFAULT_SESSION_TITLE_RE.test(title))
}

class StaleAcpStartError extends Error {
  constructor() {
    super("ACP session start superseded by a mode change; retrying")
    this.name = "StaleAcpStartError"
  }
}

/**
 * `session/resume` may fall back to `session/new` only when the stored session itself is the
 * problem: unknown session (-32002) or unsupported method (-32601) per the ACP error codes, or the
 * -32603 "Failed to read session" agy answers for a stored session it cannot read. Sign-in (-32000),
 * quota, timeouts, process exits and other errors say nothing about the stored session, and a new
 * conversation would silently lose the chat's agy context.
 */
function mayFallBackToNewSession(err: unknown): boolean {
  if (isStructuredQuotaError(err)) return false
  const e = err as { acpCode?: unknown; message?: unknown } | null | undefined
  if (e?.acpCode === -32002 || e?.acpCode === -32601) return true
  return e?.acpCode === -32603 && typeof e.message === "string" && /failed to read session/i.test(e.message)
}

/**
 * `session/resume` failed for a reason that is not about the stored session. Answered with a local
 * status message rather than a failed stream, which OpenCode would retry.
 */
class AcpResumeFailedError extends Error {
  /** agy wants a new sign-in (-32000): /agy-reset wouldn't help. */
  readonly signInRequired: boolean
  constructor(cause: unknown) {
    super(redactedErrorMessage(cause))
    this.name = "AcpResumeFailedError"
    this.signInRequired = (cause as { acpCode?: unknown } | null | undefined)?.acpCode === -32000
  }
}

const NATIVE_SHADOWED_TOOLS = new Set([
  "read",
  "write",
  "edit",
  "multiedit",
  "apply_patch",
  "bash",
  "shell",
  "grep",
  "glob",
  "ls",
  "list",
  // agy's own ask_question is bridged to this tool, so don't offer it twice.
  OPENCODE_QUESTION_TOOL,
])

export interface SessionContextSnapshot {
  readonly systemText: string
  readonly agent: string
  readonly toolSignature: string
  tools: Record<string, { readonly description: string; readonly input: any }>
  readonly mcpSafeToOriginal: Map<string, string>
  readonly mcpDescriptors: McpToolDescriptor[]
}

export interface SessionPublicState {
  readonly sessionID: string
  readonly mode: AcpMode
  readonly codeModeEnabled: boolean
  readonly starting: boolean
  readonly acpSessionId: string | null
  readonly connected: boolean
  readonly warmed: boolean
  readonly busy: boolean
  readonly modelCount: number
  readonly relayedToolCount: number
  readonly lastError: string | null
  readonly cooldownUntil: number | null
  /** Only from a reset or a Code Mode switch: the commands of agy's it stopped (shown as a warning). */
  readonly stoppedCommands?: readonly string[]
}

interface PendingMcpCall {
  readonly toolCallId: string
  readonly mcpName: string
  readonly openCodeToolName: string
  readonly args: unknown
  emittedToOpenCode: boolean
  resolved: boolean
  readonly resolve: (res: McpCallToolResult) => void
  abortCleanup?: () => void
  readonly userQuestion?: boolean
  /** agy's own pending ask_question call, closed when the question is shown. */
  readonly nativeToolCallId?: string
  /**
   * Question relayed to OpenCode while agy's own ask_question call could not
   * be identified: flush even if other native tools are still open, so the
   * user is actually asked instead of the turn hanging.
   */
  readonly bypassNativeTools?: boolean
}

interface ActiveTurn {
  controller?: ReadableStreamDefaultController<LanguageModelV3StreamPart>
  controllerCleanup?: () => void
  readonly bufferedParts: LanguageModelV3StreamPart[]
  /** Whether the current step (or the output buffered for the next) showed anything: OpenCode 2.6 nudges an empty "stop" step. */
  stepShown?: boolean
  /** Whether the current step is the one OpenCode attached after a hand-over (Send now). */
  stepAfterSteer?: boolean
  /** Tries the due hand-over again: called at visible output, since it waits for some (and for a compaction's end). */
  retryHandOver?: () => void
  openTextId?: string
  /** The start of agy's reply text in this turn (up to ~4 KB). */
  replyText?: string
  /** A subagent's turn agy ended while its commands ran: held open for them (see holdForCommands). */
  awaitingCommands?: boolean
  commandsTimer?: ReturnType<typeof setTimeout>
  openReasoningId?: string
  pendingReasoningWhitespace?: string
  partSeq: number
  readonly activeNativeTools: Map<string, string>
  /** Searchable title/name/input of native tool calls, to find agy's ask_question call. */
  nativeToolText?: Map<string, string>
  /** Open MCP-call cards that name no server: one may be agy's wrapper of a relayed call. */
  unnamedMcpCalls?: Set<string>
  /** When relayed calls started waiting for agy's own open tools (bounded by RELAY_NATIVE_WAIT_MS). */
  relayWaitSince?: number
  /** null after the ACP turn has ended; late updates cannot resurrect its activity. */
  subagents?: Map<string, AcpActivityItem> | null
  finishedSubagents?: Set<string>
  /** invoke_subagent calls whose inner conversation has not been seen yet, oldest first. */
  unmatchedSubagents?: string[]
  /** Inner conversation prefix -> invoke_subagent call ID (null when unassigned). */
  subagentPrefixes?: Map<string, string | null>
  /** Inner subagent tool calls already counted. */
  subagentInnerSeen?: Set<string>
  activityTimer?: ReturnType<typeof setTimeout>
  /** Progress lines waiting for the current text/reasoning block to close. */
  progressQueue?: string[]
  /** The plugin's own notes (side answers) waiting for a block boundary, with what to do once shown. */
  notes?: Array<{ readonly text: string; readonly shown?: () => void }>
  /** Checks whether agy has gone silent (see armWatchdog). */
  watchdog?: ReturnType<typeof setTimeout>
  /** The silence the last notice was about (agy's last output then): one notice per silence. */
  noticedSilence?: number
  /** Checks whether the turn is held open only by a command in the background (see armHeldCheck). */
  heldTimer?: ReturnType<typeof setTimeout>
  /** Checks whether the turn is held open only by commands agy probably made tasks (see armTaskCheck). */
  taskTimer?: ReturnType<typeof setTimeout>
  /** agy's latest output is its own text ("text"), then that response's usage ("done"). */
  replyState?: "text" | "done"
  readonly relayedUpdateIds: Set<string>
  readonly pendingMcpCalls: Map<string, PendingMcpCall>
  readonly dispatchedCallIds: Set<string>
  /** Results of dispatched calls as they ended: a compaction can hide them from the next request. */
  readonly endedCalls: Map<string, { text: string; isError: boolean }>
  flushTimer?: ReturnType<typeof setTimeout>
  promptSettled: boolean
  /** agy is compacting before this turn's prompt: its output and usage are not the turn's. */
  compacting?: boolean
  /** The turn's first prompt went to agy (steered messages can follow it). */
  promptSent?: boolean
  /** OpenCode's ID of the user message that started the turn. */
  userMessageId?: string
  /** Bumped for each prompt sent in this turn: only the latest one's result ends the turn. */
  promptSeq?: number
  /** Sends a further prompt's result into this turn (see doStream's watchPrompt). */
  /** `restorable`: agy may refuse this extra prompt and go on in the earlier one (a steer, a Stop on one command). */
  watchPrompt?: (pending: Promise<AcpPromptResult>, steerId?: string, restorable?: boolean) => void
  /** Steered messages agy has that OpenCode hasn't delivered in a request yet (inbox IDs). */
  awaitingDelivery?: Set<string>
  /** Side answers a request of this turn delivered that aren't shown yet: its last step waits for them (see appendNotes). */
  sideDue?: SideAnswer[]
  /**
   * Messages agy has that a request of this turn delivered (steered, or sent with a step): never
   * sent again within the turn. Not remembered past it, so a retry of the turn sends them again.
   */
  deliveredSteers?: Set<string>
  /** Of those, the ones the current step still ends for, at its first safe boundary. */
  handOverDue?: Set<string>
  /** The latest request that brought new messages while agy compacted: they go to agy right after. */
  heldRequest?: LanguageModelV3CallOptions
  /** The step ended for a steered message: OpenCode's next request continues this turn. */
  detachedForSteer?: boolean
  steerAttachTimer?: ReturnType<typeof setTimeout>
  abortedOnApiError?: boolean
  promptResult?: AcpPromptResult
  promptError?: Error
}

/**
 * An installed agy session, with the start generation it was installed under. Callers compare
 * against this generation, never a later sample, so a reset that began during the install's
 * trailing awaits is still detected.
 */
interface EnsuredSession {
  proc: AcpProcess
  acpSessionId: string
  freshSession: boolean
  generation: number
}

interface BridgeSession {
  hold?: LockHold
  readonly sessionID: string
  cwd: string
  mode: AcpMode
  codeModeEnabled: boolean
  /** Why Code Mode was switched off automatically (shown as the session's error). */
  codeModeFallbackReason?: string
  /** Bumped on every explicit Code Mode toggle; stale relay checks are ignored. */
  codeModeGeneration?: number
  /**
   * The thread's OpenCode tools / approval mode are its own: set explicitly, or fixed by the
   * first real use (context snapshot or turn). Until then (e.g. a chat that was only warmed)
   * they follow the current defaults for new chats.
   */
  settingsLocked?: boolean
  acpSessionId?: string
  proc?: AcpProcess
  lastModelId?: string
  lastModeApplied?: AcpMode
  lastError: string | null
  lastTitleSent?: string
  /** A title lookup/update is running: later suggestions are dropped so they cannot race it. */
  titleUpdating?: boolean
  /** The plugin's own provisional title (from the first message), which agy's suggestion may replace. */
  localTitle?: string
  contextSnapshot?: SessionContextSnapshot
  activeTurn?: ActiveTurn
  activitySentAt?: number
  startLock?: Promise<void>
  /** Aborts the in-flight start's slow requests when a reset invalidates it. */
  startAbort?: AbortController
  /** Bumped by resetSession to invalidate in-flight ensureAcpSession starts. */
  startGeneration: number
  /**
   * Settles when the latest resetSession cleanup (including runStorageRemove)
   * finishes. Joiners and stale-start retries await it before reading storage
   * or spawning, so a replacement session never resumes a half-torn-down id.
   */
  resetLock?: Promise<void>
  /**
   * Set when a fresh `agy acp` session is installed while the OpenCode thread
   * already has prior turns (e.g. resume failed during a background warm).
   * Consumed by the next real turn, which restores context via text handoff.
   */
  pendingFreshHandoff?: boolean
  /** Warming can create a session before its first prompt is dispatched. */
  pendingPreambleSessionId?: string
  /**
   * Settles when the latest `proc.prompt()` so a follow-up turn can wait for a
   * cancelled prompt to settle server-side before sending a new prompt on
   * the same live proc. Never rejects; cleared on settle.
   */
  settlingPrompt?: Promise<void>
  /** Foreground reservations held by live doStream turns (excluded from idle LRU). */
  foregroundCount?: number
  lastContextUsed?: number
  /**
   * Signature of the MCP tool set actually served to `acpSessionId` at
   * session/new time (`agy acp` fetches `tools/list` once and caches it).
   * Compared against the live snapshot in `ensureAcpSession` so a warmed
   * empty-list session (or a mid-session tool change) forces a fresh ACP
   * session instead of reusing a stale 0-tool id.
   */
  acpToolsSignature?: string
  /** The own checkpoint agy was last asked to compact for (cached from storage). */
  compactedCheckpoint?: string
  /** Inbox IDs of messages steered into agy (bounded): a request for one never re-sends it. */
  steeredMessages?: Set<string>
  /**
   * Messages OpenCode delivered while agy compacted. Behind a tool step, the next turn wouldn't look
   * for them (missedUserMessages): those agy never got (Stop, or agy's exit, came first) go with it.
   */
  heldInput?: Set<string>
  /**
   * agy's shell commands still running, by tool call ID. They belong to the chat, not to a turn:
   * a background one outlives the turn that started it, until agy reports its end.
   */
  commands?: Map<string, RunningCommand>
  /** The plugin's own prompt to agy (Stop or /bg without cancelling), while it runs. */
  quiet?: { readonly releaseOn: ReadonlySet<string>; released: boolean }
  /**
   * What agy said while no turn was attached (it reports a background command's end on its own):
   * shown by the turn that wakes the chat for it, or at the top of the next reply.
   */
  idleOutput?: { text: string; wakeRequested: boolean; timer?: ReturnType<typeof setTimeout> }
  /** The commands a reset, Code Mode switch or handoff stopped: noted at the top of the next reply. */
  stoppedNotice?: string
  /** Forks of agy's session answering side questions (/btw), by their ACP session ID: the answer so far. */
  sideSessions?: Map<string, { text: string }>
  /** /btw (and /bg) messages the plugin took with "send now", by inbox ID, until OpenCode delivers them. */
  sideAnswers?: Map<string, SideAnswer>
  /** When agy's session last reported anything (side questions say how long it has been quiet). */
  lastOutputAt?: number
  /** Approval prompts waiting for the user: a turn waiting on one is not silent. */
  approvalsWaiting?: number
  /** OpenCode IDs of user messages a turn was started for (bounded): a wake-up never re-sends them. */
  answeredMessages?: Set<string>
  /** A subagent's chat (see lookupSubagent); undefined until OpenCode has said. */
  subagent?: boolean
  /** User messages (OpenCode IDs) sent to agy session `acpSessionId`, newest last; bounded. */
  deliveredUsers?: { readonly acpSessionId: string; readonly ids: Set<string> }
  /** The persisted record of deliveredUsers, read once per process (retried after a failed read). */
  deliveredLoad?: Promise<boolean>
  /** Writes of the persisted record, chained so they land in order. */
  deliveredWrites?: Promise<void>
  /** The persisted record was read (until then nothing is written, so it can't be overwritten). */
  deliveredLoadOk?: boolean
  /** Messages in deliveredUsers whose write agy's stdin hasn't confirmed yet: kept off the disk. */
  unconfirmedDelivered?: Set<string>
}

interface WarmSpare {
  proc: AcpProcess
  cwd: string
  holder: { owner?: BridgeSession }
}

const STORAGE_KEY_PREFIX = "antigravity-acp:session:"
const PREAMBLE_STORAGE_KEY_PREFIX = "antigravity-acp:preamble:"
const COOLDOWN_STORAGE_KEY = "antigravity-acp:cooldown"
const MODEL_CATALOG_STORAGE_KEY = "antigravity-acp:model-catalog:v1"
const MODEL_CATALOG_TTL_MS = 6 * 60 * 60 * 1000

/**
 * Upper bound on idle pre-warmed sessions. Clicking across many sessions must
 * not accumulate unbounded `agy acp` children; the LRU victim is torn down via
 * resetSession (never a session with an active turn or an in-flight start).
 */
const MAX_IDLE_WARMED_SESSIONS = 2

/** How long a warmed process may wait for its first turn before it is released. */
const WARM_IDLE_TTL_MS = 10 * 60_000

export type QuotaBucket = "claude-gpt" | "gemini" | "other"

type CooldownBucket = QuotaBucket | "global"

const COOLDOWN_BUCKETS: readonly CooldownBucket[] = ["global", "claude-gpt", "gemini", "other"]

/**
 * Upper bound for waiting on a previously cancelled ACP prompt to settle
 * server-side before a follow-up turn sends a new prompt on the same live
 * proc. If it hangs, the proc is torn down so the replacement starts clean.
 */
const SETTLING_PROMPT_TIMEOUT_MS = 2000

/** How long a step ended for a steered message waits for OpenCode's next request. */
const STEER_ATTACH_MS = 15_000
/** Steered message IDs remembered per chat. */
const MAX_STEER_IDS = 64
/** User messages remembered per chat as given to agy (see wasDelivered). */
const MAX_DELIVERED_USERS = 500
/** Summaries recorded per chat as agy's own, user messages per summary, and tails kept in memory. */
const MAX_OWNED_SUMMARIES = 20
const MAX_OWNED_TAIL = 20
const MAX_SUMMARY_TAILS = 50

interface OwnedSummary {
  readonly hash: string
  readonly acpSessionId: string
  readonly pending?: string[]
  readonly tail?: string[]
  readonly tailMessages?: { readonly id: string; readonly role: "user"; readonly text: string }[]
}

function ownedSummaryHash(summary: string): string {
  return createHash("sha256").update(summary.trim()).digest("hex").slice(0, 32)
}
/** How long agy's own output (with no turn attached) must be quiet before the chat is woken for it. */
const WAKE_DELAY_MS = 1500
/** How long a side question (/btw) may take before the chat stops waiting for it. */
const SIDE_QUESTION_MS = 180_000
/** Stop on the same command again within this is not sent again (agy is still on it). */
const STOP_REASK_MS = 15_000
/** How long a reply's end waits for side answers added to it before saying they're late. */
const SIDE_APPEND_WAIT_MS = 20_000
/** A side answer for a reply. `side`: one taken with "send now", which the running turn may show first. */
type SideNote = { readonly question: string; readonly answer: Promise<string>; readonly side?: SideAnswer }
/** How long a turn may go without output from agy before the reply gets a notice (nothing is stopped). */
const SILENCE_NOTICE_MS = 5 * 60_000
/** How long agy must be quiet before a turn held open only by a background command ends. */
const HELD_QUIET_MS = 15_000
/**
 * How long agy must be quiet before a turn held open only by commands it has probably made tasks
 * ends for OpenCode. Long: agy may be waiting on a timer for a result it needs (probe 6).
 */
const TASK_QUIET_MS = 10 * 60_000

/** A side question (/btw) sent with "send now": asked at once, shown once. */
interface SideAnswer {
  readonly question: string
  readonly answer: Promise<string>
  shown: boolean
}

/** A CLI slash command such as `/compact` (not a path like `/src/x.ts`). */
const isWakeMessage = (m: LanguageModelV3CallOptions["prompt"][number]) => m.role === "user" && plainMessageText(m).trim() === WAKE_TEXT

/**
 * The plugin's wake-up message in the request's new messages: `only` when they are nothing but
 * wake-ups (the request is the wake-up's own), `mixed` when the user's own message came with one.
 */
function wakeTail(
  prompt: LanguageModelV3CallOptions["prompt"],
  answered: ReadonlySet<string> | undefined,
): "only" | "mixed" | undefined {
  const boundary = prompt.findLastIndex((m) => m.role === "assistant" || m.role === "tool" || isCheckpointMessage(m))
  const tail = prompt.slice(boundary + 1).filter((m) => m.role !== "system")
  if (!tail.some(isWakeMessage)) return undefined
  // A message an earlier turn already took (one cut short may have left no reply) is not new.
  const fresh = tail.filter((m) => {
    if (isWakeMessage(m)) return false
    const id = (m.providerOptions as any)?.antigravityAcp?.messageId
    return typeof id !== "string" || !answered?.has(id)
  })
  return fresh.length === 0 ? "only" : "mixed"
}

/** A reset's state, with the commands it stopped when there were any (the GUI warns with them). */
function withStopped(state: SessionPublicState, stopped: readonly string[]): SessionPublicState {
  return stopped.length ? { ...state, stoppedCommands: [...stopped] } : state
}


/**
 * The user messages before the newest one that agy missed: since agy's last real reply, those
 * `given` doesn't know, oldest first. A plugin notice isn't a reply, nor is what agy printed for a
 * slash command or reported after a wake-up (skipNonReply), so what waited behind them is found. /btw, /bg,
 * wake-ups and slash commands are never among them, and none when the newest message is itself a
 * slash command (agy runs it on its own). Stops at a checkpoint, a tool step, or a message without
 * an ID (whether agy has it can't be told).
 */
export function missedUserMessages(
  prompt: LanguageModelV3CallOptions["prompt"],
  given: (messageId: string) => boolean,
): LanguageModelV3CallOptions["prompt"] {
  const latest = prompt.findLastIndex((m) => m.role === "user")
  if (latest < 0 || isSlashCommand(plainMessageText(prompt[latest]))) return []
  const missed: LanguageModelV3CallOptions["prompt"] = []
  for (let i = latest - 1; i >= 0; i--) {
    const m = prompt[i]
    if (m.role === "system") continue
    if (m.role === "tool") break
    if (m.role === "assistant") {
      // A notice, or what a slash command printed / a wake-up reported, with the message it answered.
      const next = skipNonReply(prompt, i)
      if (next === undefined) break
      i = next + 1
      continue
    }
    if (isCheckpointMessage(m)) break
    const text = plainMessageText(m)
    if (isPluginUserText(text) || isSlashCommand(text)) continue
    const id = messageIdOf(m)
    if (id === undefined) break
    if (!given(id)) missed.unshift(m)
  }
  return missed
}

/** OpenCode's IDs for the request's user messages (tagged by the context hook), plus the request's own. */
function userMessageIds(options: LanguageModelV3CallOptions): string[] {
  const ids: string[] = []
  for (const message of options.prompt) {
    const id = message.role === "user" ? (message.providerOptions as any)?.antigravityAcp?.messageId : undefined
    if (typeof id === "string") ids.push(id)
  }
  const header = options.headers?.["x-opencode-user-message-id"]
  if (typeof header === "string" && header && !ids.includes(header)) ids.push(header)
  return ids
}

function latestUserMessage(prompt: LanguageModelV3CallOptions["prompt"]): LanguageModelV3CallOptions["prompt"][number] | undefined {
  return prompt.findLast((message) => message.role === "user")
}

/** The ID of the request's latest user message, if known. */
function latestUserMessageId(options: LanguageModelV3CallOptions): string | undefined {
  const last = options.prompt.findLast((message) => message.role === "user")
  const id = (last?.providerOptions as any)?.antigravityAcp?.messageId
  return typeof id === "string" ? id : (options.headers?.["x-opencode-user-message-id"] || undefined)
}

/** How long a turn waits for agy's `/compact` before sending the user's message anyway. */
const COMPACTION_WAIT_MS = 5 * 60_000

/**
 * Maps a model ID to its upstream quota pool. Claude & GPT models share one
 * pool, Gemini & Orchestrator models share another, everything else is "other".
 */
export function quotaBucketForModel(modelID: string): QuotaBucket {
  const id = (modelID ?? "").toLowerCase()
  if (id.includes("claude") || id.includes("gpt")) return "claude-gpt"
  if (id.includes("gemini") || id.includes("orchestrator")) return "gemini"
  return "other"
}

/**
 * Fatal/auth-level errors trip the "global" cooldown (all models blocked).
 * Everything else reaching the breaker is pool quota exhaustion.
 */
function isGlobalBreakerError(message: string): boolean {
  return /\(code 403\)|PERMISSION_DENIED/i.test(message)
}

interface SharedCatalogSlot {
  catalog?: readonly AcpDiscoveredModel[]
  updatedAt: number
  discoveryPromise?: Promise<readonly AcpDiscoveredModel[]>
}

const sharedCatalogByProfile = new Map<string, SharedCatalogSlot>()

function getSharedCatalogSlot(profileId: string): SharedCatalogSlot {
  let slot = sharedCatalogByProfile.get(profileId)
  if (!slot) {
    slot = { updatedAt: 0 }
    sharedCatalogByProfile.set(profileId, slot)
  }
  return slot
}

export function resetSharedCatalogForTests(): void {
  sharedCatalogByProfile.clear()
}

function isValidCatalog(raw: unknown): raw is readonly AcpDiscoveredModel[] {
  if (!Array.isArray(raw) || raw.length === 0) return false
  return raw.every(
    (item) =>
      item &&
      typeof item === "object" &&
      typeof (item as any).id === "string" &&
      typeof (item as any).name === "string" &&
      typeof (item as any).defaultAcpModelId === "string" &&
      Array.isArray((item as any).variants),
  )
}

function normalizeCatalog(models: readonly AcpDiscoveredModel[]): readonly AcpDiscoveredModel[] {
  return models.map((m) => ({
    ...m,
    family: m.family || m.id,
  }))
}

function catalogSignature(models: readonly AcpDiscoveredModel[]): string {
  return JSON.stringify(models.map((m) => [m.id, m.name, m.family, m.defaultAcpModelId, m.variants]))
}

/** Whether OpenCode counts this part as visible output of its step (reasoning doesn't). */
export function isVisiblePart(part: LanguageModelV3StreamPart): boolean {
  return (part.type === "text-delta" && part.delta.trim().length > 0) ||
    part.type === "tool-input-start" || part.type === "tool-call"
}

/** Text that shows as nothing, though OpenCode counts it as visible output (see {@link stepEnd}). */
export const QUIET_TEXT = "\u200B"

/**
 * The end of a step the plugin closes itself (a hand-over, a delivery agy already has). OpenCode
 * answers a step that showed nothing with "Your previous response had no visible output" and asks
 * the model again (a duplicate reply); 2.7 does so for "tool-calls" without calls too, and fails the
 * run at the third in a row. So a step with nothing to show gets an invisible text first, marked as
 * the plugin's own: never part of the conversation.
 */
export function stepEnd(
  shown: boolean,
  raw: string,
  rest: Pick<Extract<LanguageModelV3StreamPart, { type: "finish" }>, "usage" | "providerMetadata">,
  profileId: string,
): LanguageModelV3StreamPart[] {
  const finish: LanguageModelV3StreamPart = { type: "finish", finishReason: { unified: "stop", raw }, ...rest }
  if (shown) return [finish]
  const id = `t_quiet_${randomUUID()}`
  const providerMetadata = { [profileId]: { localStatus: true } }
  return [
    { type: "text-start", id, providerMetadata },
    { type: "text-delta", id, delta: QUIET_TEXT, providerMetadata },
    { type: "text-end", id, providerMetadata },
    finish,
  ]
}

/** OpenCode's own message after a step that showed nothing (see {@link stepEnd}): it tells a working agy nothing. Only its exact words: a user may quote them. */
function isEmptyStepNudge(message: LanguageModelV3CallOptions["prompt"][number]): boolean {
  return plainMessageText(message).trim() === "Your previous response had no visible output. Continue and produce a visible response." &&
    !(Array.isArray(message.content) && message.content.some((part) => part.type === "file"))
}

function buildUsage(
  raw?: AcpPromptResult["usage"],
  activeContextUsed?: number,
): LanguageModelV3Usage {
  const r = raw as (NonNullable<AcpPromptResult["usage"]> & Record<string, unknown>) | undefined
  const asNum = (v: unknown): number | undefined =>
    typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined
  const rawInput = asNum(r?.inputTokens) ?? asNum(r?.input_tokens)
  const rawOutput = asNum(r?.outputTokens) ?? asNum(r?.output_tokens)
  const rawTotal = asNum(r?.totalTokens) ?? asNum(r?.total_tokens)
  const cacheRead = asNum(r?.cachedReadTokens) ?? asNum(r?.cached_read_tokens)
  const cacheWrite = asNum(r?.cachedWriteTokens) ?? asNum(r?.cached_write_tokens)
  const reasoning = asNum(r?.thoughtTokens) ?? asNum(r?.thought_tokens)
  const contextUsed =
    activeContextUsed !== undefined && asNum(activeContextUsed) && activeContextUsed > 0
      ? activeContextUsed
      : undefined
  // OpenCode adds the output to the input for the context size; agy's `used` has it in already.
  const inputUsed = contextUsed === undefined ? undefined : Math.max(1, contextUsed - (rawOutput ?? 0))
  const cached = (cacheRead ?? 0) + (cacheWrite ?? 0)
  // agy's counters are the turn's raw spend, summed over every model call in it. Measured
  // (agy 1.5.24): inputTokens is the uncached part, so a warm turn reads
  // input 2,131 + cachedRead 8,981 + output 2 = total 11,114. A payload whose total only
  // adds up with the cache inside input is the older shape and is read that way.
  let total: number | undefined
  let noCache: number | undefined
  if (rawInput !== undefined) {
    const includesCache =
      cached > 0 &&
      rawTotal !== undefined &&
      rawOutput !== undefined &&
      Math.abs(rawInput + rawOutput - rawTotal) < Math.abs(rawInput + cached + rawOutput - rawTotal)
    total = includesCache ? rawInput : rawInput + cached
    noCache = includesCache ? Math.max(0, rawInput - cached) : rawInput
  } else if (rawTotal !== undefined && rawOutput !== undefined) {
    total = Math.max(0, rawTotal - rawOutput)
    noCache = Math.max(0, total - cached)
  } else if (inputUsed !== undefined) {
    // Input cannot be derived from the prompt counters (missing, or cache counters only):
    // the context size is the only input figure there is.
    total = inputUsed
  }
  // OpenCode reads inputTokens.total as the context size (context % and its compaction
  // trigger); the subscription is not billed through it. A multi-round turn's counters sum
  // every model call, so when they exceed agy's reported context, the context size is
  // reported instead, split in agy's cached:uncached ratio. The raw counters stay in `raw`.
  let outCacheRead = cacheRead
  let outCacheWrite = cacheWrite
  if (rawInput === undefined && (rawTotal === undefined || rawOutput === undefined) && total !== undefined) {
    // Context-size fallback: any cache counters shown are bounded by that context.
    outCacheRead = cacheRead === undefined ? undefined : Math.min(cacheRead, total)
    outCacheWrite = cacheWrite === undefined ? undefined : Math.min(cacheWrite, total - (outCacheRead ?? 0))
    noCache = total - (outCacheRead ?? 0) - (outCacheWrite ?? 0)
  } else if (total !== undefined && inputUsed !== undefined && total > inputUsed) {
    const scale = inputUsed / total
    outCacheRead = cacheRead === undefined ? undefined : Math.floor(cacheRead * scale)
    outCacheWrite = cacheWrite === undefined ? undefined : Math.floor(cacheWrite * scale)
    total = inputUsed
    noCache = inputUsed - (outCacheRead ?? 0) - (outCacheWrite ?? 0)
  }
  const text =
    rawOutput !== undefined ? Math.max(0, rawOutput - (reasoning ?? 0)) : undefined
  const rawJson: Record<string, number> = {}
  if (r) {
    for (const [k, v] of Object.entries(r)) if (asNum(v) !== undefined) rawJson[k] = v as number
  }
  // agy's usage_update `used` is the context size, not spend: kept beside the counters.
  if (contextUsed !== undefined) rawJson.contextUsed = contextUsed
  return {
    inputTokens: { total, noCache, cacheRead: outCacheRead, cacheWrite: outCacheWrite },
    outputTokens: { total: rawOutput, text, reasoning },
    ...(Object.keys(rawJson).length ? { raw: rawJson } : {}),
  }
}

function sanitizeMcpToolName(name: string, used: Set<string>): string {
  let base = name.replace(/[^a-zA-Z0-9_-]/g, "_")
  if (!base) base = "tool"
  let candidate = base
  let n = 2
  while (used.has(candidate)) {
    candidate = `${base}_${n++}`
  }
  used.add(candidate)
  return candidate
}

function enrichMcpToolDescription(toolName: string, rawDescription: string): string {
  const base = rawDescription.trim() || `OpenCode tool: ${toolName}`
  if (toolName === "subagent") {
    return `${base}\n\nOpenCode agents include "explore" (read-only search/review), "general", "build", and "plan". Optional \`model\` uses "<provider>/<modelID>" (run \`opencode models\` only if you need to look up an exact model ID).`
  }
  if (toolName === "execute") {
    return `${base}\n\nOpenCode Code Mode JavaScript runtime: call \`await tools.<namespace>.<tool>(...)\` or \`await search({ query })\` to inspect hidden MCP and workspace tool namespaces.`
  }
  return base
}

/**
 * Descriptors served to agy and their signature: names, descriptions and schemas exactly
 * as advertised, so only a change agy would see refreshes its session. Pure ACP has none.
 */
function relayedTools(
  tools: Record<string, { readonly description: string; readonly input: any }>,
  codeModeEnabled: boolean,
  profileId: string,
): Pick<SessionContextSnapshot, "mcpDescriptors" | "mcpSafeToOriginal" | "toolSignature"> {
  if (!codeModeEnabled) return { mcpDescriptors: [], mcpSafeToOriginal: new Map(), toolSignature: "" }
  const { mcpDescriptors, mcpSafeToOriginal } = buildDescriptors(tools, false, profileId)
  // Canonical: sorted by name, schema keys sorted, so a reordered tool map is no change. The
  // advertised -> original name mapping is part of it: it decides where a call is routed.
  let toolSignature: string
  try {
    toolSignature = canonicalJson(
      [...mcpDescriptors]
        .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
        .map((d) => [d.name, mcpSafeToOriginal.get(d.name) ?? d.name, d.description, d.inputSchema ?? null]),
    )
  } catch {
    toolSignature = mcpDescriptors
      .map((d) => `${d.name}\0${mcpSafeToOriginal.get(d.name)}\0${d.description}\0${typeof d.inputSchema}`)
      .sort()
      .join("\0")
  }
  return { mcpDescriptors, mcpSafeToOriginal, toolSignature }
}

/** JSON with object keys sorted at every level. */
function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, (v as Record<string, unknown>)[k]]))
      : v,
  )
}

function buildDescriptors(
  tools: Record<string, { readonly description: string; readonly input: any }>,
  includeNativeShadowed: boolean,
  profileId: string = ACP_PROVIDER_ID,
): { mcpDescriptors: McpToolDescriptor[]; mcpSafeToOriginal: Map<string, string> } {
  const used = new Set<string>()
  const mcpSafeToOriginal = new Map<string, string>()
  const mcpDescriptors: McpToolDescriptor[] = []

  // Sorted, so names that sanitize alike get the same suffixes whatever the map's order.
  const entries = Object.entries(tools).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  for (const [toolName, info] of entries) {
    if (toolName === ACP_PROVIDER_ID || toolName === profileId) continue
    if (!includeNativeShadowed && NATIVE_SHADOWED_TOOLS.has(toolName)) continue
    const safeName = sanitizeMcpToolName(toolName, used)
    mcpSafeToOriginal.set(safeName, toolName)
    mcpDescriptors.push({
      name: safeName,
      description: enrichMcpToolDescription(toolName, info.description || ""),
      inputSchema: info.input,
    })
  }
  return { mcpDescriptors, mcpSafeToOriginal }
}

/**
 * Signature of the MCP tool set that `agy acp` actually sees for a session
 * (`tools/list` is fetched once at session/new and cached per acpSessionId).
 * Pure ACP is a constant; Code Mode fingerprints the live snapshot so a
 * mid-session tool change is detectable.
 */
function acpToolsSignatureFor(s: BridgeSession, relayEndpoint = ""): string {
  if (!s.codeModeEnabled) return "pure"
  const snap = s.contextSnapshot
  if (!snap) return "code:__missing__"
  // The relay endpoint is part of the signature: if the relay restarts on another port,
  // agy sessions configured with the old URL are refreshed.
  return `code:${snap.toolSignature}@${relayEndpoint}`
}

function extractToolContentText(update: AcpSessionUpdate): unknown {
  if (update.rawOutput !== undefined) return update.rawOutput
  if (Array.isArray(update.content)) {
    const texts: string[] = []
    for (const block of update.content as any[]) {
      if (block?.type === "text" && typeof block.text === "string") texts.push(block.text)
      else if (block?.content?.type === "text" && typeof block.content.text === "string") {
        texts.push(block.content.text)
      } else {
        texts.push(JSON.stringify(block))
      }
    }
    if (texts.length > 0) return texts.join("\n")
  }
  return { status: update.status ?? "completed", title: update.title }
}

/** The MCP server an agy MCP-call tool names in its input ("" when it names none). */
function mcpServerOf(rawInput: unknown): string {
  if (!rawInput || typeof rawInput !== "object") return ""
  const server = Object.entries(rawInput).find(([key]) => /server/i.test(key))?.[1]
  return typeof server === "string" ? server : ""
}

/**
 * agy's own call of an OpenCode tool through the relay (`oc` MCP server): `mcp_oc_<tool>`, or
 * agy's lazy `call_mcp_tool` naming the server. The relay shows it as OpenCode's own tool part.
 */
function isRelayMcpCall(name: string, rawInput: unknown): boolean {
  return name.startsWith("mcp_oc_") || (/mcp/i.test(name) && mcpServerOf(rawInput) === "oc")
}

/** How long relayed OpenCode tool calls wait for agy's own open tools before the step ends anyway. */
const RELAY_NATIVE_WAIT_MS = 60_000

function redactNullable(text: string | null): string | null {
  return text === null ? null : redactSecrets(text)
}

function activityLine(text: string, limit: number): string {
  const line = redactSecrets(text).replace(/\s+/g, " ").trim()
  return line.length > limit ? `${line.slice(0, limit - 1)}…` : line
}

/** Whether a tool update carries any output at all (a summary may still be empty). */
function hasToolOutput(update: AcpSessionUpdate): boolean {
  const output = update.rawOutput
  if (output !== undefined && output !== null && !(typeof output === "string" && !output.trim())) return true
  return Array.isArray(update.content) && update.content.length > 0
}

function subagentSummary(update: AcpSessionUpdate): string {
  const output = update.rawOutput
  let text = typeof output === "string" ? output : ""
  if (!text && output && typeof output === "object") {
    const fields = Object.entries(output)
    for (const key of ["summary", "result", "response", "output", "message", "text"]) {
      const field = fields.find(([name]) => name.toLowerCase() === key)?.[1]
      if (typeof field === "string" && field.trim()) {
        text = field
        break
      }
    }
  }
  if (!text.trim() && Array.isArray(update.content)) {
    for (const block of update.content as { type?: string; text?: string; content?: { type?: string; text?: string } }[]) {
      const part = block?.type === "text" ? block : block?.content
      if (part?.type === "text" && typeof part.text === "string" && part.text.trim()) {
        text = part.text
        break
      }
    }
  }
  return activityLine(text.trim().split(/\r\n?|\n/, 1)[0] ?? "", 160)
}

export class SessionBridgeManager {
  readonly mcpRelay: McpRelayServer
  private sessions = new Map<string, BridgeSession>()
  private catalog: readonly AcpDiscoveredModel[] = FALLBACK_MODELS
  private onStateChanged?: (sessionID: string) => void
  private readonly onActivityChanged?: (event: AcpActivityChanged) => void
  private onCatalogChanged?: () => void
  private discoverModelsFn: (cwd: string) => Promise<readonly AcpDiscoveredModel[]>
  private createProcFn: (options: AcpProcessOptions) => AcpProcess
  private cooldownsByBucket = new Map<CooldownBucket, { until: number; reason: string }>()
  private cooldownLoadPromise?: Promise<void> | null
  private disposed = false
  private activeProcs = new Set<AcpProcess>()
  private intentionallyDisposed = new WeakSet<AcpProcess>()
  private warmSpare?: WarmSpare
  private warmSpareLock?: Promise<void>
  /**
   * OpenCode session IDs whose proc was installed by a background warm and
   * which have not run a real turn yet (LRU order, oldest first). Bounded by
   * MAX_IDLE_WARMED_SESSIONS so clicking across sessions can't accumulate
   * unbounded idle `agy acp` children.
   */
  private warmedIdleSessions: string[] = []
  private readonly readPreamble: typeof readAcpPreamble
  private readonly warmIdleTtlMs: number
  private readonly relayNativeWaitMs: number
  private readonly compactionWaitMs: number
  private readonly steerAttachMs: number
  private readonly wakeDelayMs: number
  private readonly sideQuestionMs: number
  private readonly silenceNoticeMs: number
  private readonly heldQuietMs: number
  private readonly taskQuietMs: number
  /** Queues a message that starts a turn in an idle chat (OpenCode's synthetic input). */
  private readonly wakeSession?: (sessionID: string, text: string) => Promise<void>
  private readonly profileId: string
  private readonly wslInterop: {
    readonly resolvePowershell: (distro: string) => Promise<{ readonly path: string } | { readonly error: string }>
  }
  /** WSL path of Windows PowerShell, which agy starts as the stdio bridge to the relay. */
  private wslPowershellPath?: string
  /** Cached result of the WSL relay reachability check (see ensureWslRelayReachable). */
  private wslRelayCheck?: { readonly ok: boolean; readonly reason?: string; readonly at: number; readonly endpoint: string }
  private wslRelayCheckInFlight?: Promise<{ readonly ok: boolean; readonly reason?: string }>
  /** Bumped when Code Mode is re-enabled; results of older checks are not cached. */
  private wslRelayCheckGeneration = 0
  /** Foreign compaction checkpoints already handed off successfully, per OpenCode session. */
  private readonly handledCheckpoints = new Map<string, Set<string>>()
  private readonly runner: AcpRunnerConfig
  /** Defaults for a new thread (OpenCode tools, approval mode); built-in fallback: on, auto. */
  private readonly readDefaults: () => { readonly codeModeEnabled: boolean; readonly mode: AcpMode }
  private readonly storageKeyPrefix: string
  private readonly preambleStorageKeyPrefix: string
  private readonly compactedStorageKeyPrefix: string
  /** Summaries this profile made as agy's own, settled when their checkpoint comes back. */
  private readonly ownedStorageKeyPrefix: string
  private readonly deliveredStorageKeyPrefix: string
  /** A chat's latest prompts as OpenCode received them (the `prompt` hook), by chat. */
  private readonly recordedPrompts = new Map<string, RecordedPrompt[]>()
  /** The user messages after agy's last reply in a summary it made, by chat and summary hash. */
  private readonly summaryTails = new Map<string, any[]>()
  private readonly cooldownStorageKey: string
  private readonly modelCatalogStorageKey: string

  constructor(
    private readonly ctx: Plugin.Context,
    private readonly defaultCwd: string,
    onStateChanged?: (sessionID: string) => void,
    options?: {
      readonly profileId?: string
      readonly runner?: AcpRunnerConfig
      readonly onCatalogChanged?: () => void
      readonly onActivityChanged?: (event: AcpActivityChanged) => void
      readonly discoverModels?: (cwd: string) => Promise<readonly AcpDiscoveredModel[]>
      /** Injectable proc factory for tests; defaults to real `AcpProcess`. */
      readonly createProc?: (options: AcpProcessOptions) => AcpProcess
      readonly readPreamble?: typeof readAcpPreamble
      /** How long a warmed, unused process is kept (tests shorten it). */
      readonly warmIdleTtlMs?: number
      /** How long relayed calls wait for agy's own open tools (tests shorten it). */
      readonly relayNativeWaitMs?: number
      /** How long a turn waits for agy's `/compact` (tests shorten it). */
      readonly compactionWaitMs?: number
      /** How long a step ended for a steered message waits for OpenCode's next request (tests). */
      readonly steerAttachMs?: number
      /** Wakes an idle chat with a queued message, to show what agy did on its own. */
      readonly wakeSession?: (sessionID: string, text: string) => Promise<void>
      /** How long agy's own output must be quiet before the chat is woken (tests). */
      readonly wakeDelayMs?: number
      /** How long a side question (/btw) may take (tests). */
      readonly sideQuestionMs?: number
      /** How long a silent turn goes before its reply gets a notice (tests). */
      readonly silenceNoticeMs?: number
      /** How long agy must be quiet before a turn held open by a background command ends (tests). */
      readonly heldQuietMs?: number
      /** How long agy must be quiet before a turn held open by commands it made tasks ends (tests). */
      readonly taskQuietMs?: number
      /** Injectable WSL interop check for tests; defaults to the real wsl.exe-based one. */
      readonly wslInterop?: {
        readonly resolvePowershell: (distro: string) => Promise<{ readonly path: string } | { readonly error: string }>
      }
      /** Stored defaults for new threads (the Manage window's settings). */
      readonly readDefaults?: () => { readonly codeModeEnabled: boolean; readonly mode: AcpMode }
    },
  ) {
    this.wslInterop = {
      resolvePowershell: options?.wslInterop?.resolvePowershell ?? ((distro) => resolveWslPowershell(distro)),
    }
    this.profileId = options?.profileId || ACP_PROVIDER_ID
    this.onActivityChanged = options?.onActivityChanged
    this.runner = options?.runner ?? { type: "native" }
    // Code Mode ("OpenCode tools", including real OpenCode subagents) is on by default for
    // every runner; the stored defaults can turn it off for new threads. WSL profiles reach
    // the loopback relay through a stdio bridge (Windows PowerShell via WSL interop); if
    // interop is unavailable the session falls back to Pure ACP with a reason (see
    // ensureWslRelayReachable).
    const readDefaults = options?.readDefaults
    this.readDefaults = () => {
      try {
        const d = readDefaults?.()
        if (d && typeof d.codeModeEnabled === "boolean" && Object.hasOwn(MODE_RANK, d.mode)) {
          return { codeModeEnabled: d.codeModeEnabled, mode: d.mode }
        }
      } catch {}
      return { codeModeEnabled: true, mode: "auto" }
    }
    this.storageKeyPrefix = `${this.profileId}:session:`
    this.preambleStorageKeyPrefix = `${this.profileId}:preamble:`
    this.compactedStorageKeyPrefix = `${this.profileId}:compacted:`
    this.ownedStorageKeyPrefix = `${this.profileId}:owned:`
    this.deliveredStorageKeyPrefix = `${this.profileId}:delivered:`
    this.cooldownStorageKey = `${this.profileId}:cooldown`
    this.modelCatalogStorageKey = `${this.profileId}:model-catalog:v1`
    this.onStateChanged = onStateChanged
    this.onCatalogChanged = options?.onCatalogChanged
    this.discoverModelsFn =
      options?.discoverModels ?? ((cwd) => discoverAcpModels(cwd, { runner: this.runner }))
    this.createProcFn = options?.createProc
      ? (opts) => {
          const release = opts.lockHold?.ref()
          try {
            const proc = options.createProc!({
              ...opts,
              runner: opts.runner ?? this.runner,
              onExit: (...args) => {
                release?.()
                opts.onExit?.(...args)
              },
            })
            const dispose = proc.dispose.bind(proc)
            proc.dispose = async () => {
              try {
                await dispose()
              } finally {
                release?.()
              }
            }
            return proc
          } catch (err) {
            release?.()
            throw err
          }
        }
      : (opts) => new AcpProcess({ ...opts, runner: opts.runner ?? this.runner })
    this.readPreamble = options?.readPreamble ?? readAcpPreamble
    this.warmIdleTtlMs = options?.warmIdleTtlMs ?? WARM_IDLE_TTL_MS
    this.relayNativeWaitMs = options?.relayNativeWaitMs ?? RELAY_NATIVE_WAIT_MS
    this.compactionWaitMs = options?.compactionWaitMs ?? COMPACTION_WAIT_MS
    this.steerAttachMs = options?.steerAttachMs ?? STEER_ATTACH_MS
    this.wakeDelayMs = options?.wakeDelayMs ?? WAKE_DELAY_MS
    this.sideQuestionMs = options?.sideQuestionMs ?? SIDE_QUESTION_MS
    this.silenceNoticeMs = options?.silenceNoticeMs ?? SILENCE_NOTICE_MS
    this.heldQuietMs = options?.heldQuietMs ?? HELD_QUIET_MS
    this.taskQuietMs = options?.taskQuietMs ?? TASK_QUIET_MS
    this.wakeSession = options?.wakeSession
    const slot = getSharedCatalogSlot(this.profileId)
    if (slot.catalog && slot.catalog.length > 0) {
      this.catalog = slot.catalog
    }
    this.mcpRelay = new McpRelayServer({
      getTools: (sessionID) => {
        const s = this.sessions.get(sessionID)
        return s?.contextSnapshot?.mcpDescriptors ?? []
      },
      callTool: (sessionID, toolName, args, signal) =>
        this.handleIncomingMcpCall(sessionID, toolName, args, signal),
    })
  }

  async start(): Promise<void> {
    // Lazy: only start the relay when at least one session has
    // Code Mode enabled. Pure ACP opt-out sessions never need it.
    for (const s of this.sessions.values()) {
      if (s.codeModeEnabled) {
        await this.startRelayForSession().catch(() => {})
        return
      }
    }
  }

  /**
   * Starts the OpenCode tool relay. It always listens on loopback: WSL sessions reach it
   * through their stdio bridge (a Windows process), never over the network.
   */
  private async bindRelay(): Promise<void> {
    await this.mcpRelay.start()
    if (this.disposed) {
      await this.mcpRelay.stop()
      throw new PluginDisposedError()
    }
  }
  /**
   * Starts the relay for an agy session and returns the endpoint to configure. For WSL
   * runners only an endpoint that passed the reachability check is used (binding and moving
   * happen only inside ensureWslRelayReachable).
   */
  private async startRelayForSession(): Promise<string> {
    if (this.runner.type !== "wsl") {
      await this.mcpRelay.start()
      return this.relayEndpoint()
    }
    const ready = await this.ensureWslRelayReachable()
    if (!ready.ok) throw new Error(ready.reason ?? "OpenCode's tool relay is not reachable from WSL")
    if (!this.wslPowershellPath) throw new Error("the WSL stdio bridge is not ready")
    return this.relayEndpoint()
  }

  /**
   * The single `oc` MCP server for a Code Mode session: the relay URL for native agy, the
   * stdio bridge to it for WSL agy.
   */
  private relayMcpServers(sessionID: string, relayUrl: string): AcpMcpServer[] {
    const headers = this.mcpRelay.authHeaders(sessionID)
    if (this.runner.type === "wsl") {
      if (!this.wslPowershellPath || !relayUrl) throw new Error("the WSL stdio bridge is not ready")
      const auth = headers.find((h) => h.name.toLowerCase() === "authorization")?.value ?? ""
      return [wslRelayStdioServer("oc", this.wslPowershellPath, relayUrl, auth)]
    }
    return [{ type: "http", name: "oc", url: relayUrl, headers }]
  }

  /** Relay endpoint agy sessions were configured with ("" while stopped). */
  private relayEndpoint(): string {
    return this.mcpRelay.boundPort > 0 ? `${this.mcpRelay.boundHost}:${this.mcpRelay.boundPort}` : ""
  }

  /**
   * For WSL runners: starts the relay and checks that the distro can start the stdio bridge
   * (Windows PowerShell through WSL interop). Success is cached for 10 minutes per endpoint,
   * failure for 1 minute. Native runners always pass.
   */
  async ensureWslRelayReachable(): Promise<{ readonly ok: boolean; readonly reason?: string }> {
    if (this.runner.type !== "wsl") return { ok: true }
    const distro = this.runner.distro
    const cached = this.wslRelayCheck
    const now = Date.now()
    if (cached && now - cached.at < (cached.ok ? 10 * 60_000 : 60_000)) {
      if (!cached.ok || cached.endpoint === this.relayEndpoint()) return cached
    }
    if (this.wslRelayCheckInFlight) return this.wslRelayCheckInFlight
    const generation = this.wslRelayCheckGeneration
    const inFlight = (async () => {
      let result: { ok: boolean; reason?: string }
      try {
        const interop = await this.wslInterop.resolvePowershell(distro)
        if (this.disposed) throw new PluginDisposedError()
        if ("path" in interop) {
          // The path belongs to the distro, not to this check: record it even if a newer
          // check superseded this one (its caller may still start a session on this result).
          this.wslPowershellPath = interop.path
          await this.bindRelay()
          result = { ok: true }
        } else {
          result = { ok: false, reason: interop.error }
        }
      } catch (err) {
        if (err instanceof WslStartupError) throw err
        result = { ok: false, reason: redactedErrorMessage(err) }
      }
      if (generation === this.wslRelayCheckGeneration) {
        this.wslRelayCheck = { ...result, at: Date.now(), endpoint: this.relayEndpoint() }
      }
      return result
    })().finally(() => {
      if (this.wslRelayCheckInFlight === inFlight) this.wslRelayCheckInFlight = undefined
    })
    this.wslRelayCheckInFlight = inFlight
    return inFlight
  }

  /** Switches a session to Pure ACP after a failed relay check, keeping the reason visible. */
  private applyCodeModeFallback(s: BridgeSession, reason: string): void {
    s.codeModeEnabled = false
    s.codeModeFallbackReason = `OpenCode tools are off for this session: ${redactSecrets(reason)}.`
    if (s.contextSnapshot) {
      s.contextSnapshot = { ...s.contextSnapshot, ...relayedTools(s.contextSnapshot.tools, false, this.profileId) }
    }
    this.mcpRelay.revokeSession(s.sessionID)
    console.warn(`[${this.profileId}:${s.sessionID}] ${s.codeModeFallbackReason}`)
    this.notifyChanged(s.sessionID)
  }

  /** Runs the WSL relay check for a session about to start, falling back to Pure ACP. */
  private async prepareCodeMode(s: BridgeSession): Promise<void> {
    if (this.runner.type !== "wsl" || !s.codeModeEnabled) return
    // Already attached with this exact relay configuration: the turn reuses it as is, so
    // the probe only runs on attach, relay or tool changes (and after failures, which
    // detach the session).
    if (
      s.proc &&
      !s.proc.isClosed &&
      s.acpSessionId &&
      s.acpToolsSignature === acpToolsSignatureFor(s, this.relayEndpoint())
    ) {
      return
    }
    const generation = s.codeModeGeneration ?? 0
    const relay = await this.ensureWslRelayReachable()
    // A toggle made while the check was running wins over its (now stale) result.
    if ((s.codeModeGeneration ?? 0) !== generation) return
    if (!relay.ok && s.codeModeEnabled) this.applyCodeModeFallback(s, relay.reason ?? "relay unavailable")
  }

  /**
   * Undoes an automatic fallback (never the user's own choice) once the relay check passes.
   * Called from the context hook, before it picks the request's tools: OpenCode runs agy's
   * calls with those, so they must match what agy is given. Never throws.
   */
  async retryCodeMode(sessionID: string): Promise<void> {
    const s = this.sessions.get(sessionID)
    if (!s || this.runner.type !== "wsl") return
    // New tools need a new agy session, which would stop the commands this one still runs.
    const eligible = () =>
      !s.codeModeEnabled && s.codeModeFallbackReason !== undefined && !s.activeTurn && !s.commands?.size
    if (!eligible()) return
    const generation = s.codeModeGeneration ?? 0
    // A distro that cannot start is reported by the turn itself.
    const relay = await this.ensureWslRelayReachable().catch(() => ({ ok: false }))
    if (!relay.ok || (s.codeModeGeneration ?? 0) !== generation || !eligible()) return
    s.codeModeEnabled = true
    s.codeModeFallbackReason = undefined
    if (s.contextSnapshot) {
      s.contextSnapshot = { ...s.contextSnapshot, ...relayedTools(s.contextSnapshot.tools, true, this.profileId) }
    }
    // ensureAcpSession sees the changed tool set and opens a session with it, history included.
    this.notifyChanged(s.sessionID)
  }

  getModels(): readonly AcpDiscoveredModel[] {
    return this.catalog
  }

  async loadCachedModels(): Promise<{ readonly stale: boolean; readonly changed: boolean }> {
    const slot = getSharedCatalogSlot(this.profileId)
    if (slot.catalog && slot.catalog.length > 0) {
      const prevSig = catalogSignature(this.catalog)
      this.catalog = slot.catalog
      return {
        stale: Date.now() - slot.updatedAt > MODEL_CATALOG_TTL_MS,
        changed: prevSig !== catalogSignature(slot.catalog),
      }
    }

    try {
      const raw = (await Effect.runPromise(
        this.ctx.storage.get(this.modelCatalogStorageKey),
      )) as { readonly updatedAt?: unknown; readonly models?: unknown } | undefined
      if (raw && typeof raw === "object" && isValidCatalog(raw.models)) {
        const normalized = normalizeCatalog(raw.models)
        const updatedAt = typeof raw.updatedAt === "number" ? raw.updatedAt : 0
        const prevSig = catalogSignature(this.catalog)
        slot.catalog = normalized
        slot.updatedAt = updatedAt
        this.catalog = normalized
        return {
          stale: Date.now() - updatedAt > MODEL_CATALOG_TTL_MS,
          changed: prevSig !== catalogSignature(normalized),
        }
      }
    } catch {}

    return { stale: true, changed: false }
  }

  private async persistCatalog(
    models: readonly AcpDiscoveredModel[],
    updatedAt: number,
  ): Promise<void> {
    try {
      await Effect.runPromise(
        this.ctx.storage.set(this.modelCatalogStorageKey, {
          version: 1,
          updatedAt,
          models: models as unknown as any,
        }),
      )
    } catch {}
  }

  async refreshModels(options?: {
    readonly force?: boolean
  }): Promise<{
    readonly models: readonly AcpDiscoveredModel[]
    readonly changed: boolean
    /** False when agy listed no models: the kept list stays. */
    readonly refreshed: boolean
  }> {
    const slot = getSharedCatalogSlot(this.profileId)
    if (
      !options?.force &&
      slot.catalog &&
      slot.catalog.length > 0 &&
      Date.now() - slot.updatedAt <= MODEL_CATALOG_TTL_MS
    ) {
      const changed = catalogSignature(this.catalog) !== catalogSignature(slot.catalog)
      this.catalog = slot.catalog
      return { models: this.catalog, changed, refreshed: true }
    }

    if (!slot.discoveryPromise) {
      slot.discoveryPromise = (async () => {
        const discovered = await this.discoverModelsFn(this.defaultCwd)
        const normalized = normalizeCatalog(discovered)
        if (normalized.length > 0) {
          const updatedAt = Date.now()
          slot.catalog = normalized
          slot.updatedAt = updatedAt
          await this.persistCatalog(normalized, updatedAt)
        }
        return normalized
      })().finally(() => {
        slot.discoveryPromise = undefined
      })
    }

    const normalized = await slot.discoveryPromise
    if (normalized.length === 0) {
      return { models: this.catalog, changed: false, refreshed: false }
    }

    const prevSig = catalogSignature(this.catalog)
    this.catalog = normalized
    const changed = prevSig !== catalogSignature(normalized)
    return { models: normalized, changed, refreshed: true }
  }

  async refreshModelsInBackground(): Promise<boolean> {
    try {
      const { changed } = await this.refreshModels({ force: false })
      if (!this.disposed && changed) {
        this.onCatalogChanged?.()
      }
      return changed
    } catch {
      return false
    }
  }

  hasSession(sessionID: string): boolean {
    return this.sessions.has(sessionID)
  }

  /**
   * Loads persisted per-bucket cooldowns once and shares the in-flight read:
   * concurrent callers await the same promise, so nobody proceeds on a
   * half-hydrated map and the storage read happens exactly once.
   */
  private loadPersistedCooldown(): Promise<void> {
    if (!this.cooldownLoadPromise) {
      this.cooldownLoadPromise = (async () => {
        const read = async (key: string): Promise<unknown> => {
          try {
            return await Effect.runPromise(this.ctx.storage.get(key))
          } catch {
            return undefined
          }
        }
        const applyRecord = (bucket: CooldownBucket, val: unknown) => {
          if (val && typeof val === "object") {
            const { until, reason } = val as { readonly until?: unknown; readonly reason?: unknown }
            if (typeof until === "number" && until > Date.now()) {
              const cur = this.cooldownsByBucket.get(bucket)
              if (!cur || until > cur.until) {
                this.cooldownsByBucket.set(bucket, {
                  until,
                  reason: typeof reason === "string" ? redactSecrets(reason) : "upstream error",
                })
              }
            }
          }
        }
        // Legacy single-key shape (pre-bucket) migrates into the global bucket.
        applyRecord("global", await read(this.cooldownStorageKey))
        for (const bucket of COOLDOWN_BUCKETS) {
          applyRecord(bucket, await read(`${this.cooldownStorageKey}:${bucket}`))
        }
      })()
    }
    return this.cooldownLoadPromise
  }

  private persistCooldownForBucket(bucket: CooldownBucket, until: number, reason: string): void {
    try {
      Effect.runFork(
        this.ctx.storage
          .set(`${this.cooldownStorageKey}:${bucket}`, { until, reason })
          .pipe(Effect.catch(() => Effect.void)),
      )
    } catch {}
  }

  private tripCircuitBreaker(
    reason: string,
    bucket: CooldownBucket = "global",
  ): { until: number; reason: string } {
    const until = Date.now() + 60_000
    // Persisted and shown in the UI: redact before trimming so no partial secret survives.
    const trimmed = redactSecrets(reason.trim()).slice(0, 180)
    this.cooldownsByBucket.set(bucket, { until, reason: trimmed })
    this.persistCooldownForBucket(bucket, until, trimmed)
    return { until, reason: trimmed }
  }

  /** Effective cooldown for a model: the global breaker wins, else its quota pool. */
  private cooldownForModel(modelID: string): { until: number; reason: string } | undefined {
    const now = Date.now()
    const g = this.cooldownsByBucket.get("global")
    if (g && g.until > now) return g
    const b = this.cooldownsByBucket.get(quotaBucketForModel(modelID))
    if (b && b.until > now) return b
    return undefined
  }

  private activeCooldownForSession(s: BridgeSession | undefined): { until: number; reason: string } | undefined {
    const now = Date.now()
    const g = this.cooldownsByBucket.get("global")
    if (g && g.until > now) return g
    const bucket = s?.lastModelId ? quotaBucketForModel(s.lastModelId) : undefined
    if (bucket) {
      const b = this.cooldownsByBucket.get(bucket)
      if (b && b.until > now) return b
    }
    return undefined
  }

  /**
   * The thread's session state, created on first use. With `lock`, its settings stop following
   * the defaults for new chats (see BridgeSession.settingsLocked).
   */
  private getOrCreateSession(sessionID: string, lock = false): BridgeSession {
    let s = this.sessions.get(sessionID)
    if (!s) {
      // A new thread takes the stored defaults; one-off generation sessions set their own.
      const ephemeral = isEphemeralSession(sessionID)
      const defaults = ephemeral ? { codeModeEnabled: false, mode: "plan" as AcpMode } : this.readDefaults()
      s = {
        sessionID,
        cwd: this.defaultCwd,
        mode: defaults.mode,
        codeModeEnabled: defaults.codeModeEnabled,
        lastError: null,
        startGeneration: 0,
        settingsLocked: ephemeral,
      }
      this.sessions.set(sessionID, s)
    } else {
      this.followDefaults(s)
    }
    if (lock) s.settingsLocked = true
    return s
  }

  /** An unlocked thread takes the current defaults for new chats. */
  private followDefaults(s: BridgeSession): void {
    if (s.settingsLocked) return
    const d = this.readDefaults()
    s.mode = d.mode
    if (s.codeModeEnabled !== d.codeModeEnabled) {
      s.codeModeEnabled = d.codeModeEnabled
      s.codeModeFallbackReason = undefined
      // A warm start begun under the old value is stale (it compares codeModeEnabled).
      s.codeModeGeneration = (s.codeModeGeneration ?? 0) + 1
      if (!d.codeModeEnabled) this.mcpRelay.revokeSession(s.sessionID)
    }
  }

  updateContextSnapshot(
    sessionID: string,
    input: {
      readonly systemText: string
      readonly agent: string
      readonly tools: Record<string, { readonly description: string; readonly input: any }>
    },
  ): void {
    // A real request on the thread: its settings are now its own.
    const s = this.getOrCreateSession(sessionID, true)
    // The full tool map is kept (Code Mode may be switched on later); descriptors and their
    // signature exist only in Code Mode, built from what agy is actually offered.
    const relayed = relayedTools(input.tools, s.codeModeEnabled, this.profileId)
    const prev = s.contextSnapshot
    if (
      prev &&
      prev.systemText === input.systemText &&
      prev.agent === input.agent &&
      prev.toolSignature === relayed.toolSignature
    ) {
      // Nothing agy sees changed: keep the descriptors in use, refresh the full map.
      prev.tools = input.tools
      return
    }
    s.contextSnapshot = { systemText: input.systemText, agent: input.agent, tools: input.tools, ...relayed }
  }

  isCircuitOpen(): boolean {
    const now = Date.now()
    for (const rec of this.cooldownsByBucket.values()) {
      if (rec.until > now) return true
    }
    return false
  }

  /**
   * Pre-warm `agy acp` in the background so the first real turn doesn't pay
   * a cold spawn. Only the process is warmed (spawn, initialize, authenticate):
   * the conversation is created or resumed by the first real turn, once its
   * tool snapshot is known, so no throwaway session is opened. With a real
   * session ID the process is installed on that session (deduplicated via
   * `s.startLock`); with an empty ID (unsaved new tab) on non-Linux platforms a
   * spare is parked for the first real `ses_...` session to claim. Never
   * throws — the foreground turn surfaces and retries any failure itself.
   */
  async warmSession(sessionID?: string): Promise<SessionPublicState> {
    if (this.disposed) return this.getState(sessionID ?? "")
    try {
      await this.loadPersistedCooldown()
    } catch {}
    if (this.isCircuitOpen()) return this.getState(sessionID ?? "")
    if (sessionID && sessionID.length > 0) {
      const s = this.getOrCreateSession(sessionID)
      if (!s.proc && !s.startLock) {
        // Pre-warm in the background; a real turn joins via startLock or reuses the install.
        // No retry on stale: if a reset invalidates this warm, it stays torn
        // down (the foreground turn re-warms on demand) instead of eagerly
        // reinstalling behind the reset. Only the process is warmed: the first
        // turn creates or resumes the conversation (and hands off if resume fails).
        void this.ensureAcpSession(s, { retryOnStale: false, processOnly: true })
          .then(() => {
            this.expireUnusedWarm(s)
            return this.trackWarmedIdle(sessionID)
          })
          .catch(() => {})
      }
      return this.getState(sessionID)
    }
    if (process.platform !== "linux") void this.ensureWarmSpare().catch(() => {})
    return this.getState("")
  }

  private ensureWarmSpare(): Promise<void> {
    if (this.disposed) return Promise.resolve()
    const existing = this.warmSpare
    if (existing && !existing.proc.isClosed) return Promise.resolve()
    if (existing) this.warmSpare = undefined
    if (this.warmSpareLock) return this.warmSpareLock
    const p = (async () => {
      const holder: { owner?: BridgeSession } = {}
      const proc = this.createProcFn({
        cwd: this.defaultCwd,
        dangerouslySkipPermissions: false,
        onUpdate: (sid, update) => {
          if (holder.owner) this.handleAcpUpdate(holder.owner, update, sid)
        },
        onPermissionRequest: (params) =>
          holder.owner
            ? this.handlePermissionRequest(holder.owner, params)
            : Promise.resolve({ outcome: "cancelled" as const }),
        onElicitation: (params) =>
          holder.owner
            ? this.handleElicitation(holder.owner, params)
            : Promise.resolve({ action: "decline" as const }),
        onExit: (code, signal, tail, error) => {
          this.activeProcs.delete(proc)
          const owner = holder.owner
          if (owner && owner.proc === proc) {
            // Claimed and installed: standard session cleanup. Otherwise the
            // spare was superseded before install — just drop the slot.
            this.handleProcExit(owner, proc, code, signal, tail, error)
          } else if (this.warmSpare?.proc === proc) {
            this.warmSpare = undefined
          }
        },
      })
      this.activeProcs.add(proc)
      try {
        await proc.initialize()
        if (this.disposed) throw new PluginDisposedError()
        try {
          await proc.authenticate()
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err)
          if (!/already (authenticated|logged in|signed in)/i.test(msg)) throw err
        }
        if (this.disposed) throw new PluginDisposedError()
        if (proc.isClosed) throw new Error("warmed agy acp closed before use")
        this.warmSpare = { proc, cwd: this.defaultCwd, holder }
        // An unclaimed spare is released after a while instead of idling for the runtime's life.
        const timer = setTimeout(() => {
          if (this.disposed || holder.owner || this.warmSpare?.proc !== proc) return
          this.warmSpare = undefined
          this.activeProcs.delete(proc)
          void proc.dispose().catch(() => {})
        }, this.warmIdleTtlMs)
        timer.unref?.()
      } catch {
        this.activeProcs.delete(proc)
        try {
          await proc.dispose()
        } catch {}
        if (this.warmSpare?.proc === proc) this.warmSpare = undefined
      }
    })()
    this.warmSpareLock = p.finally(() => {
      this.warmSpareLock = undefined
    })
    return this.warmSpareLock
  }

  private async trackWarmedIdle(sessionID: string): Promise<void> {
    if (this.disposed) return
    const s = this.sessions.get(sessionID)
    // Only genuinely idle warmed sessions count: an in-flight start, a live
    // turn, a foreground reservation, a dead proc, or a torn-down session
    // means there's nothing to bound.
    if (!s || (s.foregroundCount ?? 0) > 0 || !s.proc || s.proc.isClosed || s.activeTurn || s.startLock) return
    this.untrackWarmedIdle(sessionID)
    this.warmedIdleSessions.push(sessionID)
    while (this.warmedIdleSessions.length > MAX_IDLE_WARMED_SESSIONS) {
      const victimID = this.warmedIdleSessions.find((id) => {
        const v = this.sessions.get(id)
        return (
          !!v &&
          !v.activeTurn &&
          !v.startLock &&
          !(v.foregroundCount && v.foregroundCount > 0) &&
          v.proc &&
          !v.proc.isClosed
        )
      })
      if (!victimID) break
      // Re-verify immediately before teardown so a turn that just started is
      // never interrupted by eviction.
      const victim = this.sessions.get(victimID)
      if (!victim || victim.activeTurn || victim.startLock || (victim.foregroundCount && victim.foregroundCount > 0)) break
      this.untrackWarmedIdle(victimID)
      await this.disposeIdleProc(victim)
    }
  }

  /**
   * Disposes ONLY an idle session's in-memory proc and clears s.proc. It must NOT call
   * resetSession / runStorageRemove, which would erase the persisted acpSessionId needed
   * for a later resume.
   */
  private async disposeIdleProc(s: BridgeSession): Promise<void> {
    const proc = s.proc
    if (!proc) return
    this.intentionallyDisposed.add(proc)
    this.activeProcs.delete(proc)
    s.proc = undefined
    // Nothing uses the session's relay token once its proc is gone; a resume mints a new one.
    this.mcpRelay.revokeSession(s.sessionID)
    if (!proc.isClosed) {
      try {
        await proc.dispose()
      } catch {}
    }
  }

  /** A warmed process no turn has used within WARM_IDLE_TTL_MS is released. */
  private expireUnusedWarm(s: BridgeSession): void {
    const proc = s.proc
    if (!proc) return
    const timer = setTimeout(() => {
      if (this.disposed || s.proc !== proc || s.acpSessionId || s.activeTurn || s.startLock) return
      if ((s.foregroundCount ?? 0) > 0) return
      this.untrackWarmedIdle(s.sessionID)
      void this.disposeIdleProc(s)
    }, this.warmIdleTtlMs)
    timer.unref?.()
  }

  private untrackWarmedIdle(sessionID: string): void {
    const idx = this.warmedIdleSessions.indexOf(sessionID)
    if (idx !== -1) this.warmedIdleSessions.splice(idx, 1)
  }

  /** Records the provisional title the plugin gave a chat, which agy's own suggestion may replace. */
  noteLocalTitle(sessionID: string, title: string): void {
    this.getOrCreateSession(sessionID).localTitle = title
    if (isEphemeralSession(sessionID)) return
    // Shared by every profile (one storage per plugin) and kept across restarts.
    Effect.runFork(this.ctx.storage.set(localTitleKey(sessionID), title).pipe(Effect.catchCause(() => Effect.void)))
  }

  getState(sessionID: string): SessionPublicState {
    const s = this.sessions.get(sessionID)
    // A thread with no state yet shows what it will start with: the stored defaults.
    // A thread not yet locked shows what it will start with: the current defaults.
    const fresh = s?.settingsLocked ? undefined : this.readDefaults()
    return {
      sessionID,
      mode: fresh?.mode ?? s!.mode,
      codeModeEnabled: fresh?.codeModeEnabled ?? s!.codeModeEnabled,
      starting: Boolean(s?.startLock),
      acpSessionId: s?.acpSessionId ?? null,
      connected: Boolean(s?.proc && !s.proc.isClosed && s.acpSessionId),
      warmed: Boolean(s?.proc && !s.proc.isClosed && !s.acpSessionId && !s.startLock),
      busy: Boolean(s?.activeTurn),
      modelCount: this.catalog.length,
      relayedToolCount: s?.contextSnapshot?.mcpDescriptors.length ?? 0,
      lastError: redactNullable(s?.lastError ?? s?.codeModeFallbackReason ?? null),
      cooldownUntil: this.activeCooldownForSession(s)?.until ?? null,
    }
  }

  /**
   * Applies s.mode to agy's ACP session `acpSessionId` on `proc`. `knownBefore` is the mode agy
   * is known to be in beforehand (undefined: unknown, assume the most permissive).
   *
   * lastModeApplied is only recorded when the call succeeded and the session and target are
   * unchanged across the await; any other outcome on that session leaves it undefined (unknown).
   * With `failClosed`, a failed switch throws ModeNotAppliedError whenever the target is more
   * restrictive than what agy may still be running (always for one-off generate sessions).
   */
  private async applySessionMode(
    proc: AcpProcess,
    s: BridgeSession,
    acpSessionId: string,
    knownBefore: AcpMode | undefined,
    failClosed: boolean,
  ): Promise<void> {
    const mode = s.mode
    const sameSession = () => s.acpSessionId === acpSessionId && (s.proc === undefined || s.proc === proc)
    // While the switch is in flight agy's mode is unknown: a turn starting meanwhile must not
    // trust the previous value (it applies the mode itself and fails closed if needed).
    if (sameSession()) s.lastModeApplied = undefined
    try {
      await proc.setMode(acpSessionId, mode)
      if (sameSession()) s.lastModeApplied = s.mode === mode ? mode : undefined
    } catch (err) {
      if (sameSession()) s.lastModeApplied = undefined
      if (!failClosed) throw err
      if (isEphemeralSession(s.sessionID) || MODE_RANK[mode] > MODE_RANK[knownBefore ?? "auto"]) {
        throw new ModeNotAppliedError(mode, err)
      }
    }
  }

  async setMode(sessionID: string, mode: AcpMode): Promise<SessionPublicState> {
    const s = this.getOrCreateSession(sessionID, true)
    s.mode = mode
    const proc = s.proc
    const acpSessionId = s.acpSessionId
    if (proc && !proc.isClosed && acpSessionId) {
      try {
        await this.applySessionMode(proc, s, acpSessionId, s.lastModeApplied, false)
      } catch (err) {
        // lastModeApplied is now unknown: the next turn retries and fails closed if needed.
        s.lastError = redactedErrorMessage(err)
      }
    }
    this.notifyChanged(sessionID)
    return this.getState(sessionID)
  }

  async setCodeMode(sessionID: string, codeModeEnabled: boolean): Promise<SessionPublicState> {
    // Compared against the effective value (current defaults if unlocked), then locked.
    const s = this.getOrCreateSession(sessionID, true)
    // Setting the value it already has changes nothing: no reset, no rebuild.
    if (s.codeModeEnabled === codeModeEnabled) {
      // Off by choice now, not by a failed check: the next turn must not turn it back on.
      if (!codeModeEnabled && s.codeModeFallbackReason !== undefined) {
        s.codeModeFallbackReason = undefined
        s.codeModeGeneration = (s.codeModeGeneration ?? 0) + 1
        this.notifyChanged(sessionID)
      }
      return this.getState(sessionID)
    }
    s.codeModeEnabled = codeModeEnabled
    s.codeModeFallbackReason = undefined
    s.codeModeGeneration = (s.codeModeGeneration ?? 0) + 1
    if (codeModeEnabled) {
      // Forget cached and in-flight results: the next turn runs a fresh check.
      this.wslRelayCheckGeneration++
      this.wslRelayCheck = undefined
      this.wslRelayCheckInFlight = undefined
    } else {
      this.mcpRelay.revokeSession(sessionID)
    }
    if (s.contextSnapshot) {
      s.contextSnapshot = {
        ...s.contextSnapshot,
        ...relayedTools(s.contextSnapshot.tools, codeModeEnabled, this.profileId),
      }
    }
    // Reset ACP session so agy re-fetches MCP tools/list cleanly on next turn
    const reset = await this.resetSession(sessionID, "codeMode")
    return withStopped(this.getState(sessionID), reset.stoppedCommands ?? [])
  }

  private async claimReset(s: BridgeSession): Promise<(() => void) | undefined> {
    const first = await acquireConversationLock("session", s.sessionID)
    if (first.kind === "unguarded") return undefined
    if (first.kind !== "held") throw new ConversationLockError(first.kind === "busy")
    const hold = new LockHold([first.fd])
    const release = hold.ref()!
    try {
      const value = await Effect.runPromise(this.ctx.storage.get(`${this.storageKeyPrefix}${s.sessionID}`))
      if (typeof value === "string" && value.length > 0) {
        const second = await acquireConversationLock("native", value)
        if (second.kind !== "held") throw new ConversationLockError(second.kind === "busy")
        hold.add(second.fd)
      }
      s.hold = hold
      return release
    } catch (err) {
      release()
      if (err instanceof ConversationLockError) throw err
      throw new ConversationLockError(false)
    }
  }

  async resetSession(sessionID: string, cause: StopCause = "reset"): Promise<SessionPublicState> {
    // The replaced agy session must not keep calling OpenCode tools with its token.
    this.mcpRelay.revokeSession(sessionID)
    const s = this.sessions.get(sessionID)
    let stopped: string[] = []
    if (s) {
      if (s.activeTurn) this.endSubagentActivity(s, s.activeTurn, "cancelled")
      let claim = s.hold?.ref()
      // Publish a completion barrier BEFORE doing anything async: joiners in
      // ensureAcpSession (and its stale-start retry) await this lock, so a
      // replacement session never reads storage or spawns until our cleanup —
      // including runStorageRemove below — has fully finished.
      let releaseReset!: () => void
      const resetGate = new Promise<void>((r) => {
        releaseReset = r
      })
      const prevReset = s.resetLock
      s.resetLock = resetGate
      // A torn-down session is idle-warmed no longer; drop it so stale
      // entries can't inflate the cap or get evicted later.
      this.untrackWarmedIdle(sessionID)
      try {
        if (prevReset) {
          try {
            await prevReset
          } catch {}
        }
        // Invalidate any in-flight ensureAcpSession start, then wait for it to
        // settle so it cannot install a stale proc after we clean up.
        // Note: a foreground turn already awaiting ensureAcpSession transparently
        // retries after this reset and installs with the current mode (seamless
        // setCodeMode handoff) — that post-reset install is by design. Background
        // warms never retry, so a user reset during a pure warm stays torn down.
        s.startGeneration++
        // Don't wait out a slow session/resume (up to RESUME_TIMEOUT_MS): cut it short. It
        // rejects as a stale start, which a waiting foreground turn retries after this reset.
        s.startAbort?.abort(new StaleAcpStartError())
        const inFlight = s.startLock
        if (inFlight) {
          try {
            await inFlight
          } catch {}
        }
        claim ??= s.hold?.ref()
        if (!claim) {
          try { claim = await this.claimReset(s) } catch (err) {
            s.lastError = err instanceof ConversationLockError && err.busy ? RESET_BUSY_TEXT : LOCK_UNAVAILABLE_TEXT
            this.notifyChanged(sessionID)
            return this.getState(sessionID)
          }
        }
        stopped = this.noteStoppedCommands(s, cause)
        await this.handleInterrupt(sessionID, "Session reset by user", "cancelled", "force")
        if (s.proc) {
          const proc = s.proc
          const acpSid = s.acpSessionId
          this.intentionallyDisposed.add(proc)
          s.proc = undefined
          s.acpSessionId = undefined
          if (acpSid) await proc.closeSession(acpSid)
          await proc.dispose()
          this.activeProcs.delete(proc)
        }
        this.dropCommands(s)
        // A start that was in flight when the reset began (and so skipped its own revoke once
        // the generation moved on) may have minted a token since the revoke above.
        this.mcpRelay.revokeSession(sessionID)
        s.acpSessionId = undefined
        s.acpToolsSignature = undefined
        s.lastModelId = undefined
        s.lastModeApplied = undefined
        s.lastTitleSent = undefined
        s.titleUpdating = undefined
        s.lastError = null
        s.pendingFreshHandoff = undefined
        s.pendingPreambleSessionId = undefined
        s.settlingPrompt = undefined
        s.lastContextUsed = undefined
        // The next agy session never got them, nor made those summaries.
        s.deliveredUsers = undefined
        for (const key of [...this.summaryTails.keys()]) if (key.startsWith(`${sessionID}\u0000`)) this.summaryTails.delete(key)
        this.untrackWarmedIdle(sessionID)
        await this.runStorageRemove(sessionID)
      } finally {
        claim?.()
        if (s.resetLock === resetGate) s.resetLock = undefined
        releaseReset()
      }
    }
    this.notifyChanged(sessionID)
    return withStopped(this.getState(sessionID), stopped)
  }

  /**
   * Closing agy's session ends every command it runs (probe 8). Records them so the next reply
   * says so (and returns them for the GUI's warning).
   */
  private noteStoppedCommands(s: BridgeSession, cause: StopCause): string[] {
    const names = [...(s.commands?.values() ?? [])].map((c) => c.command)
    if (names.length) s.stoppedNotice = stoppedCommandsNotice(names, cause)
    return names
  }

  async deleteSession(sessionID: string): Promise<void> {
    if (!this.sessions.has(sessionID)) return this.deleteColdSession(sessionID)
    this.handledCheckpoints.delete(sessionID)
    try {
      await this.resetSession(sessionID)
    } finally {
      // The session is gone: so are the files saved for agy to open, and its provisional title.
      removeSessionAttachments(sessionID)
      await Effect.runPromise(this.ctx.storage.remove(localTitleKey(sessionID))).catch(() => {})
    }
    const s = this.sessions.get(sessionID)
    if (s && !s.activeTurn && !s.startLock) {
      this.sessions.delete(sessionID)
    }
    this.notifyChanged(sessionID)
  }

  /**
   * A deleted chat that isn't open in this process (e.g. deleted after a restart): what the plugin
   * keeps for it goes too, without starting agy. On Linux another OpenCode on this profile may hold
   * the chat: then its stored keys are left to that one.
   */
  private async deleteColdSession(sessionID: string): Promise<void> {
    this.handledCheckpoints.delete(sessionID)
    this.mcpRelay.revokeSession(sessionID)
    for (const key of [...this.summaryTails.keys()]) if (key.startsWith(`${sessionID}\u0000`)) this.summaryTails.delete(key)
    removeSessionAttachments(sessionID)
    await Effect.runPromise(this.ctx.storage.remove(localTitleKey(sessionID))).catch(() => {})
    const lock = await acquireConversationLock("session", sessionID)
    if (lock.kind === "busy" || lock.kind === "unavailable") return
    try {
      await this.removeStoredKeys(sessionID)
    } finally {
      if (lock.kind === "held") closeLockFd(lock.fd)
    }
  }

  /**
   * Soft reset for model-switch handoffs: closes the old ACP session
   * server-side but KEEPS the live `agy` proc (no respawn, no re-auth).
   * The next turn creates a fresh ACP session on the same proc with the
   * current tools and restores history via the plain-text handoff.
   * Full `resetSession` (proc dispose) remains for user resets, mode flips,
   * and error recovery.
   */
  async softResetForHandoff(sessionID: string): Promise<SessionPublicState> {
    // The closed agy session must not keep calling OpenCode tools with its token; the fresh
    // session gets a new one.
    this.mcpRelay.revokeSession(sessionID)
    const s = this.sessions.get(sessionID)
    if (s) {
      let claim = s.hold?.ref()
      let releaseReset!: () => void
      const resetGate = new Promise<void>((r) => {
        releaseReset = r
      })
      const prevReset = s.resetLock
      s.resetLock = resetGate
      this.untrackWarmedIdle(sessionID)
      try {
        if (prevReset) {
          try {
            await prevReset
          } catch {}
        }
        s.startGeneration++
        // Don't wait out a slow session/resume (up to RESUME_TIMEOUT_MS): cut it short. It
        // rejects as a stale start, which a waiting foreground turn retries after this reset.
        s.startAbort?.abort(new StaleAcpStartError())
        const inFlight = s.startLock
        if (inFlight) {
          try {
            await inFlight
          } catch {}
        }
        claim ??= s.hold?.ref()
        if (!claim) {
          try { claim = await this.claimReset(s) } catch (err) {
            s.lastError = err instanceof ConversationLockError && err.busy ? RESET_BUSY_TEXT : LOCK_UNAVAILABLE_TEXT
            this.notifyChanged(sessionID)
            throw err
          }
        }
        this.noteStoppedCommands(s, "handoff")
        await this.handleInterrupt(sessionID, "Session reset for handoff", "cancelled", "force")
        const settling = s.settlingPrompt
        if (settling) {
          let settleTimer: ReturnType<typeof setTimeout> | undefined
          const hung = await Promise.race([
            settling.then(
              () => false,
              () => false,
            ),
            new Promise<true>((resolve) => {
              settleTimer = setTimeout(() => resolve(true), SETTLING_PROMPT_TIMEOUT_MS)
            }),
          ])
          if (settleTimer) clearTimeout(settleTimer)
          if (hung) {
            const wedged = s.proc
            if (wedged && !wedged.isClosed) {
              this.intentionallyDisposed.add(wedged)
              this.activeProcs.delete(wedged)
              try {
                await wedged.dispose()
              } catch {}
            } else if (wedged) {
              this.activeProcs.delete(wedged)
            }
            s.proc = undefined
            s.acpSessionId = undefined
            if (s.settlingPrompt === settling) s.settlingPrompt = undefined
          }
        }
        if (s.proc && !s.proc.isClosed && s.acpSessionId) {
          try {
            await s.proc.closeSession(s.acpSessionId)
          } catch {}
        }
        // Closing agy's session ended every command it ran.
        this.dropCommands(s)
        // A start that was in flight when the reset began may have minted a token since the
        // revoke above: revoke again so the next session never shares it.
        this.mcpRelay.revokeSession(sessionID)
        s.acpSessionId = undefined
        s.acpToolsSignature = undefined
        s.lastModelId = undefined
        s.lastModeApplied = undefined
        s.lastTitleSent = undefined
        s.titleUpdating = undefined
        s.lastError = null
        s.pendingFreshHandoff = undefined
        s.pendingPreambleSessionId = undefined
        s.settlingPrompt = undefined
        s.lastContextUsed = undefined
        this.untrackWarmedIdle(sessionID)
        await this.runStorageRemove(sessionID)
      } finally {
        claim?.()
        if (s.resetLock === resetGate) s.resetLock = undefined
        releaseReset!()
      }
    }
    this.notifyChanged(sessionID)
    return this.getState(sessionID)
  }

  /**
   * Ends the chat's running turn. agy has one cancel, `session/cancel`, and it kills every command
   * of the session, background ones too. So while background commands run, a turn is never
   * cancelled: `stop` sends agy a prompt instead (it ends the running prompt at once) saying what
   * to stop and what to leave; `supersede` sends nothing (the caller's own prompt supersedes it).
   * `force` cancels regardless (reset, handoff: the session is closed anyway).
   */
  async handleInterrupt(
    sessionID: string,
    reason = "Cancelled",
    subagentStatus: "cancelled" | "failed" = "cancelled",
    mode: "stop" | "supersede" | "force" = "stop",
  ): Promise<void> {
    const s = this.sessions.get(sessionID)
    if (!s?.activeTurn) {
      // A cancelled subagent with no turn running: what it left running (a daemon) goes too.
      if (s?.subagent && mode !== "supersede" && s.commands?.size && s.proc && !s.proc.isClosed && s.acpSessionId) {
        s.proc.notifyCancel(s.acpSessionId)
      }
      return
    }
    const turn = s.activeTurn
    const commands = [...(s.commands?.values() ?? [])]
    // Only what this answer waits on is the answer's; everything else runs on its own.
    const waitedOn = commands.filter((c) => !c.background && turn.activeNativeTools.has(c.id))
    const background = commands.filter((c) => !waitedOn.includes(c))
    // A stopped subagent is stopped with its commands (its parent cancelled it).
    const spare = mode !== "force" && background.length > 0 && !s.subagent
    this.endSubagentActivity(s, turn, subagentStatus)
    // Cut short: steered messages OpenCode hasn't delivered yet stay marked as sent. agy has them
    // in its history (the cancelled prompt carried them), so OpenCode's later delivery sends nothing.
    clearTimeout(turn.steerAttachTimer)
    if (turn.flushTimer) {
      clearTimeout(turn.flushTimer)
      turn.flushTimer = undefined
    }
    // NOTE: do NOT detach the controller here — finishControllerWithError
    // detaches it itself after enqueueing the error + close. Detaching first
    // would orphan the stream: the error would sit in bufferedParts and any
    // reader would hang forever on a never-closing stream.
    for (const call of turn.pendingMcpCalls.values()) {
      if (!call.resolved) {
        call.resolved = true
        try {
          call.abortCleanup?.()
        } catch {}
        call.abortCleanup = undefined
        call.resolve({
          content: [{ type: "text", text: reason }],
          isError: true,
        })
      } else {
        try {
          call.abortCleanup?.()
        } catch {}
        call.abortCleanup = undefined
      }
    }
    turn.pendingMcpCalls.clear()
    turn.dispatchedCallIds.clear()

    if (s.proc && !s.proc.isClosed && s.acpSessionId) {
      if (!spare) {
        try {
          await s.proc.cancel(s.acpSessionId)
        } catch {}
      } else {
        // Nothing was cancelled: agy takes the next prompt at once, so no follow-up waits for
        // this one to settle (a wait that would end in replacing the process).
        s.settlingPrompt = undefined
        if (mode === "stop") {
          const byUser = /^(Interrupted by user|Aborted|Stream cancelled)$/.test(reason)
          this.sendQuietPrompt(s, stopPromptText(waitedOn, background, Date.now(), byUser), background.map((c) => c.id))
        }
      }
    }
    this.clearTurnTimers(turn)
    this.finishControllerWithError(turn, new Error(reason))
    if (s.activeTurn === turn) s.activeTurn = undefined
    this.releaseTurnCommands(s)
    this.notifyChanged(sessionID)
  }

  private finishTurnCleanStop(
    s: BridgeSession,
    turn: ActiveTurn,
    text: string,
    rawFinish: string,
    local: boolean | "note" = false,
  ): void {
    this.clearTurnTimers(turn)
    this.endSubagentActivity(s, turn, rawFinish === "plugin_unloaded" || rawFinish === "background" ? "cancelled" : "failed")
    if (turn.flushTimer) {
      clearTimeout(turn.flushTimer)
      turn.flushTimer = undefined
    }
    for (const call of turn.pendingMcpCalls.values()) {
      if (!call.resolved) {
        call.resolved = true
        try {
          call.abortCleanup?.()
        } catch {}
        call.abortCleanup = undefined
        call.resolve({
          content: [{ type: "text", text }],
          isError: true,
        })
      } else {
        try {
          call.abortCleanup?.()
        } catch {}
        call.abortCleanup = undefined
      }
    }
    turn.pendingMcpCalls.clear()
    turn.dispatchedCallIds.clear()

    this.closeOpenBlocks(turn)
    this.finishUnconfirmedNativeTools(s, turn)
    const textId = `t_${++turn.partSeq}`
    const meta = local === "note"
      ? { providerMetadata: { [this.profileId]: { acp: true, pluginNote: true } } }
      : local
        ? { providerMetadata: { [this.profileId]: { localStatus: true } } }
        : { providerMetadata: { [this.profileId]: { acp: true } } }
    this.emitPart(turn, {
      type: "text-start",
      id: textId,
      ...meta,
    })
    this.emitPart(turn, {
      type: "text-delta",
      id: textId,
      delta: text,
    })
    this.emitPart(turn, {
      type: "text-end",
      id: textId,
      ...meta,
    })
    this.emitPart(turn, {
      type: "finish",
      finishReason: { unified: "stop", raw: rawFinish },
      usage: buildUsage(turn.promptResult?.usage, s.lastContextUsed),
      ...meta,
    })
    const ctrl = this.detachController(turn)
    try {
      ctrl?.close()
    } catch {}
    if (s.activeTurn === turn) {
      s.activeTurn = undefined
    }
  }

  async disposeAll(): Promise<void> {
    this.disposed = true
    for (const s of this.sessions.values()) {
      if (s.activeTurn) this.endSubagentActivity(s, s.activeTurn, "cancelled")
    }
    // Let an in-flight spare warm settle, then dispose it so zero orphan procs leak.
    const warmLock = this.warmSpareLock
    if (warmLock) {
      try {
        await warmLock
      } catch {}
    }
    const spare = this.warmSpare
    if (spare) {
      this.warmSpare = undefined
      this.intentionallyDisposed.add(spare.proc)
      this.activeProcs.delete(spare.proc)
      try {
        await spare.proc.dispose()
      } catch {}
    }
    const snapshot = [...this.sessions.values()]
    for (const s of snapshot) {
      // Every agy process goes below, and with it every command it ran.
      this.dropCommands(s)
      if (s.activeTurn) {
        this.finishTurnCleanStop(
          s,
          s.activeTurn,
          "Plugin reloaded (e.g. file saved during development) — agy sessions were torn down. Send a new message to continue; history restores via text handoff.",
          "plugin_unloaded",
          true,
        )
      }
    }
    const disposeJobs: Promise<void>[] = []
    for (const s of snapshot) {
      if (s.proc) {
        const proc = s.proc
        const acpSid = s.acpSessionId
        this.intentionallyDisposed.add(proc)
        s.proc = undefined
        s.acpSessionId = undefined
        if (!proc.isClosed && acpSid) {
          try {
            proc.notifyCancel(acpSid)
          } catch {}
        }
        this.activeProcs.delete(proc)
        disposeJobs.push(
          (async () => {
            try {
              await proc.dispose()
            } catch {}
          })(),
        )
      }
    }
    await Promise.allSettled(disposeJobs)
    const remaining = [...this.activeProcs]
    await Promise.allSettled(
      remaining.map(async (proc) => {
        this.intentionallyDisposed.add(proc)
        try {
          await proc.dispose()
        } catch {}
      }),
    )
    this.activeProcs.clear()
    this.sessions.clear()
    this.warmedIdleSessions.length = 0
    try {
      await this.mcpRelay.stop()
    } catch {}
  }

  private notifyChanged(sessionID: string): void {
    try {
      this.onStateChanged?.(sessionID)
    } catch {}
  }

  private async runStorageGet(sessionID: string): Promise<string | undefined> {
    if (isEphemeralSession(sessionID)) return undefined
    try {
      const val = await Effect.runPromise(this.ctx.storage.get(`${this.storageKeyPrefix}${sessionID}`))
      return typeof val === "string" && val.length > 0 ? val : undefined
    } catch {
      return undefined
    }
  }

  private async runStorageSet(sessionID: string, acpSessionId: string): Promise<void> {
    if (isEphemeralSession(sessionID)) return
    const claim = this.sessions.get(sessionID)?.hold?.ref()
    if (process.platform === "linux" && !claim) return
    try {
      await Effect.runPromise(
        this.ctx.storage.set(`${this.storageKeyPrefix}${sessionID}`, acpSessionId),
      )
    } catch {} finally { claim?.() }
  }

  private async runStorageRemove(sessionID: string): Promise<void> {
    const claim = this.sessions.get(sessionID)?.hold?.ref()
    if (process.platform === "linux" && !claim) return
    try {
      await this.removeStoredKeys(sessionID)
    } finally {
      claim?.()
    }
  }

  /** Everything stored for one chat; each removal is tried even if another fails. */
  private async removeStoredKeys(sessionID: string): Promise<void> {
    // A record write still on its way would put the key back after the removal.
    await this.sessions.get(sessionID)?.deliveredWrites
    for (const prefix of [this.storageKeyPrefix, this.preambleStorageKeyPrefix, this.compactedStorageKeyPrefix, this.ownedStorageKeyPrefix, this.deliveredStorageKeyPrefix]) {
      try {
        await Effect.runPromise(this.ctx.storage.remove(`${prefix}${sessionID}`))
      } catch {}
    }
  }

  private async runPreambleDeliveredGet(sessionID: string): Promise<string | undefined> {
    try {
      const val = await Effect.runPromise(
        this.ctx.storage.get(`${this.preambleStorageKeyPrefix}${sessionID}`),
      )
      return typeof val === "string" && val.length > 0 ? val : undefined
    } catch {
      return undefined
    }
  }

  private async runPreambleDeliveredSet(sessionID: string, acpSessionId: string): Promise<void> {
    // A late write here must never recreate a key for a throwaway session after cleanup.
    if (isEphemeralSession(sessionID)) return
    const claim = this.sessions.get(sessionID)?.hold?.ref()
    if (process.platform === "linux" && !claim) return
    try {
      await Effect.runPromise(
        this.ctx.storage.set(`${this.preambleStorageKeyPrefix}${sessionID}`, acpSessionId),
      )
    } catch {} finally {
      claim?.()
    }
  }

  /**
   * `agy acp` caches `tools/list` per acpSessionId: when the live snapshot serves a different
   * tool set than the session was created with (a mid-session tool/agent change), open a new
   * ACP session on the SAME proc (no extra spawn) with the correct tools. freshSession=true
   * arms the plain-text handoff so history is preserved. Called under the start lock.
   *
   * Returns undefined to make the caller re-evaluate: superseded, or failed (ids cleared, so
   * the full start path runs).
   */
  private async refreshAcpTools(
    s: BridgeSession,
  ): Promise<EnsuredSession | undefined> {
    const proc = s.proc!
    const staleId = s.acpSessionId!
    let relayUrl = ""
    let relayEndpointUsed = ""
    const codeModeGeneration = s.codeModeGeneration ?? 0
    const refreshGeneration = s.startGeneration
    // Superseded while this refresh waited (Code Mode was toggled, a reset began, the proc
    // went away): leave the newer state alone and re-evaluate. Checked after every await.
    const superseded = () =>
      this.disposed ||
      s.proc !== proc ||
      proc.isClosed ||
      (s.codeModeGeneration ?? 0) !== codeModeGeneration ||
      s.startGeneration !== refreshGeneration ||
      s.resetLock !== undefined
    if (s.codeModeEnabled) {
      try {
        await this.startRelayForSession()
      } catch (err) {
        // Never a Code Mode session without its tools: switch to Pure ACP, visibly. A toggle
        // made meanwhile wins over this (stale) failure.
        if (!superseded() && s.acpSessionId === staleId && s.codeModeEnabled) {
          this.applyCodeModeFallback(s, err instanceof Error ? err.message : String(err))
        }
      }
    }
    if (superseded() || s.acpSessionId !== staleId) return undefined
    // The old conversation goes first, and its bearer with it: the new session never shares a
    // token with one created for a different tool set.
    s.acpSessionId = undefined
    s.acpToolsSignature = undefined
    s.lastModelId = undefined
    s.lastModeApplied = undefined
    this.noteStoppedCommands(s, "tools")
    await proc.closeSession(staleId).catch(() => {})
    this.dropCommands(s)
    this.mcpRelay.revokeSession(s.sessionID)
    if (superseded()) return undefined
    try {
      let mcpServers: AcpMcpServer[] = []
      if (s.codeModeEnabled) {
        // URL and recorded endpoint are taken together, right before minting (no await in
        // between). Throws when the relay is not ready: the full start path then runs its own
        // check and fallback.
        relayUrl = this.mcpRelay.urlForSession(s.sessionID)
        relayEndpointUsed = this.relayEndpoint()
        mcpServers = this.relayMcpServers(s.sessionID, relayUrl)
      }
      const res = await proc.newSession({ cwd: s.cwd, mcpServers })
      if (!res?.sessionId) throw new Error("empty sessionId from refreshed ACP session")
      if (superseded()) {
        await proc.closeSession(String(res.sessionId)).catch(() => {})
        return undefined
      }
      s.acpSessionId = String(res.sessionId)
      s.pendingPreambleSessionId = s.acpSessionId
      s.acpToolsSignature = acpToolsSignatureFor(s, relayEndpointUsed)
      // A brand-new agy session starts in its default (Ask) mode.
      s.lastModeApplied = "default"
      s.lastError = null
      const installedId = s.acpSessionId
      if (s.mode !== "default") await this.applySessionMode(proc, s, installedId, "default", true)
      if (superseded() || s.acpSessionId !== installedId) return undefined
      await this.runStorageSet(s.sessionID, installedId)
      if (superseded() || s.acpSessionId !== installedId) return undefined
      this.notifyChanged(s.sessionID)
      return { proc, acpSessionId: installedId, freshSession: true, generation: refreshGeneration }
    } catch {
      if (superseded()) return undefined
      // Refresh failed: the stale id is already dropped, so the full start path spawns cleanly
      // instead of reusing a broken session. A token minted for the failed attempt goes too.
      s.acpSessionId = undefined
      s.acpToolsSignature = undefined
      s.lastModeApplied = undefined
      this.mcpRelay.revokeSession(s.sessionID)
      return undefined
    }
  }

  private async ensureAcpSession(
    s: BridgeSession,
    opts?: {
      readonly retryOnStale?: boolean
      /**
       * Warm only: spawn, initialize and authenticate, and install the process without a
       * conversation. The first real turn creates or resumes it with the right tools.
       */
      readonly processOnly?: boolean
    },
  ): Promise<EnsuredSession> {
    if (this.disposed) throw new PluginDisposedError()
    // Join in-flight work instead of fanning out: every waiter that survives a
    // superseded lock re-reads state, so only one spawner ever exists and no
    // orphan procs are left behind. Each continue follows a settled await, so
    // the loop always terminates (return or single-spawner break).
    for (;;) {
      if (this.disposed) throw new PluginDisposedError()
      // A reset in progress tears down proc + storage; wait for its completion
      // barrier before reading storage or spawning a replacement.
      const reset = s.resetLock
      if (reset) {
        try {
          await reset
        } catch {}
        continue
      }
      const lock = s.startLock
      if (lock) {
        try {
          await lock
        } catch (err) {
          if (!(err instanceof StaleAcpStartError)) throw err
        }
        continue
      }
      if (s.proc && !s.proc.isClosed && s.acpSessionId) {
        // The live tool set differs from the one this session was created with: refresh it.
        if (s.acpToolsSignature !== undefined && s.acpToolsSignature !== acpToolsSignatureFor(s, this.relayEndpoint())) {
          // Runs under the start lock (taken with no await since the checks above), so resets,
          // toggles and other starts wait for it like for a full start.
          let releaseRefresh!: () => void
          const refreshLock = new Promise<void>((r) => (releaseRefresh = r))
          s.startLock = refreshLock
          let refreshed: EnsuredSession | undefined
          try {
            refreshed = await this.refreshAcpTools(s)
          } finally {
            if (s.startLock === refreshLock) s.startLock = undefined
            releaseRefresh()
          }
          if (refreshed) return refreshed
          continue
        } else {
          return { proc: s.proc, acpSessionId: s.acpSessionId, freshSession: false, generation: s.startGeneration }
        }
      }
      break
    }
    if (this.disposed) throw new PluginDisposedError()

    // Capture the mode/generation up front: a concurrent setCodeMode() /
    // resetSession() invalidates this start before it installs s.proc.
    const startCodeMode = s.codeModeEnabled
    const startGeneration = s.startGeneration
    // Re-checked after every await below: an invalidation landing mid-start
    // must abort before any further side effects (spawn, storage read, resume,
    // session/new), not just before install.
    const throwIfStale = () => {
      if (s.startGeneration !== startGeneration || s.codeModeEnabled !== startCodeMode) {
        throw new StaleAcpStartError()
      }
    }
    let freshSession = false
    // Boxed so the adoption below survives analysis: assignments made inside
    // the start closure are invisible to outer control-flow narrowing, which
    // would otherwise shrink a plain `let` to its `undefined` initializer.
    const adoption: { winner?: { proc: AcpProcess; acpSessionId: string } } = {}
    let releaseStart: (() => void) | undefined
    // A reset aborts this start's slow requests (session/resume may take minutes) instead of
    // waiting for them, so /agy-reset and the tools switch act at once.
    const startAbort = new AbortController()
    s.startAbort = startAbort
    const startPromise = (async () => {
      try {
        const info = await Effect.runPromise(
          this.ctx.session.get({ sessionID: s.sessionID as any }),
        )
        const dir = (info as any)?.location?.directory ?? (info as any)?.directory
        if (typeof dir === "string" && dir.length > 0) {
          s.cwd = dir
        }
      } catch {}

      if (this.disposed) throw new PluginDisposedError()
      const codeModeEnabled = s.codeModeEnabled
      let relayUrl = ""
      let relayEndpointUsed = ""
      if (codeModeEnabled && !opts?.processOnly) {
        await this.startRelayForSession()
        if (this.disposed) throw new PluginDisposedError()
        // URL and recorded endpoint are taken together (no await in between).
        relayUrl = this.mcpRelay.urlForSession(s.sessionID)
        relayEndpointUsed = this.relayEndpoint()
      }
      if (this.disposed) throw new PluginDisposedError()
      throwIfStale()

      let hold = s.hold
      releaseStart = hold?.ref()
      let newHold = false
      if (!releaseStart) {
        const result = await acquireConversationLock("session", s.sessionID)
        if (result.kind === "busy") throw new ConversationLockError(true)
        if (result.kind === "unavailable") throw new ConversationLockError(false)
        if (result.kind === "held") {
          hold = new LockHold([result.fd])
          releaseStart = hold.ref()
          newHold = true
        } else hold = undefined
      }
      throwIfStale()
      let storedId: string | undefined
      if (hold) {
        try {
          const value = await Effect.runPromise(this.ctx.storage.get(`${this.storageKeyPrefix}${s.sessionID}`))
          storedId = typeof value === "string" && value.length > 0 ? value : undefined
        } catch { throw new ConversationLockError(false) }
        throwIfStale()
        if (newHold && storedId) {
          const result = await acquireConversationLock("native", storedId)
          if (result.kind === "busy") throw new ConversationLockError(true)
          if (result.kind !== "held") throw new ConversationLockError(false)
          hold.add(result.fd)
          throwIfStale()
        }
      }
      if (newHold) s.hold = hold

      let disposedByBridge = false
      // Reuse the session's live proc when it survived a soft handoff reset
      // (no respawn/re-auth: MCP servers attach per session/new). Otherwise
      // claim a pre-warmed spare when it matches this session's cwd (already
      // initialize()d + authenticate()d, mode-agnostic). Otherwise spawn fresh.
      let proc: AcpProcess
      let claimedSpare = false
      let reusedLiveProc = false
      const spare = this.warmSpare
      if (s.proc && !s.proc.isClosed) {
        proc = s.proc
        reusedLiveProc = true
      } else if (!hold && spare && !spare.proc.isClosed && spare.cwd === s.cwd && !spare.holder.owner) {
        this.warmSpare = undefined
        spare.holder.owner = s
        proc = spare.proc
        claimedSpare = true
      } else {
        proc = this.createProcFn({
          cwd: s.cwd,
          lockHold: hold,
          dangerouslySkipPermissions: false,
          onUpdate: (sid, update) => this.handleAcpUpdate(s, update, sid),
          onPermissionRequest: (params) => this.handlePermissionRequest(s, params),
          onElicitation: (params) => this.handleElicitation(s, params),
          onExit: (code, signal, tail, error) => {
            this.handleProcExit(s, proc, code, signal, tail, error, disposedByBridge)
          },
        })
      }
      this.activeProcs.add(proc)

      try {
        if (!claimedSpare && !reusedLiveProc) {
          await proc.initialize()
          if (this.disposed) throw new PluginDisposedError()
          // Explicit ACP auth: the ANTIGRAVITY_ACP_AUTH_METHOD override, else oauth-personal.
          // Benign already-authenticated errors are ignored so cached/env auth works.
          try {
            await proc.authenticate()
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err)
            if (!/already (authenticated|logged in|signed in)/i.test(msg)) throw err
          }
        }
        if (this.disposed) throw new PluginDisposedError()
        // Unbounded waits above (initialize/authenticate, possibly gated for a
        // long time): re-check before touching storage or the ACP session.
        throwIfStale()
        if (opts?.processOnly) {
          if (s.proc && s.proc !== proc && !s.proc.isClosed) {
            disposedByBridge = true
            this.activeProcs.delete(proc)
            await proc.dispose()
          } else {
            s.proc = proc
          }
          return
        }
        // Code Mode by default: attaches only the single 'oc' Code Mode MCP server.
        // Pure ACP opt-out uses zero bridged MCPs, 100% native agy acp.
        const mcpServers = codeModeEnabled ? this.relayMcpServers(s.sessionID, relayUrl) : []

        if (!hold) storedId = s.acpSessionId ?? (await this.runStorageGet(s.sessionID))
        if (s.startGeneration !== startGeneration) throw new StaleAcpStartError()
        if (this.disposed) throw new PluginDisposedError()
        let res: any
        let resumedSessionId: string | undefined
        if (storedId) {
          try {
            res = await proc.resumeSession({
              sessionId: storedId,
              cwd: s.cwd,
              mcpServers,
            }, startAbort.signal)
            // ACP lets session/resume succeed with `{}`, without echoing the session ID.
            if (res && typeof res === "object" && !Array.isArray(res)) {
              resumedSessionId =
                typeof res.sessionId === "string" && res.sessionId.length > 0 ? res.sessionId : storedId
            }
          } catch (err) {
            if (err instanceof WslStartupError) throw err
            // A start superseded meanwhile (reset, mode flip) retries instead of reporting this error.
            throwIfStale()
            if (!this.disposed && !mayFallBackToNewSession(err)) throw new AcpResumeFailedError(err)
            res = undefined
          }
          throwIfStale()
        }

        if (this.disposed) throw new PluginDisposedError()
        if (!resumedSessionId) {
          freshSession = true
          res = await proc.newSession({
            cwd: s.cwd,
            mcpServers,
          })
        }

        const deliveredPreambleId = freshSession
          ? undefined
          : await this.runPreambleDeliveredGet(s.sessionID)
        if (this.disposed) throw new PluginDisposedError()
        // Mode flipped (or session reset) while this start was in flight:
        // let the catch block dispose the stale proc without installing it.
        throwIfStale()
        if (s.proc && !s.proc.isClosed && s.acpSessionId) {
          // Lost a concurrent-start race after the entry check (defense in
          // depth — the join loop above normally prevents this): dispose our
          // just-created proc and adopt the winner instead of orphaning it.
          // The relay token is per session and shared with the winner: not revoked here
          // (the disposed loser can no longer use it).
          disposedByBridge = true
          this.activeProcs.delete(proc)
          await proc.dispose()
          adoption.winner = { proc: s.proc, acpSessionId: s.acpSessionId }
          return
        }
        s.proc = proc
        s.acpSessionId = resumedSessionId ?? String(res.sessionId)
        s.pendingPreambleSessionId =
          freshSession || deliveredPreambleId !== s.acpSessionId ? s.acpSessionId : undefined
        s.acpToolsSignature = acpToolsSignatureFor(s, relayEndpointUsed)
        s.lastError = null
        await this.runStorageSet(s.sessionID, s.acpSessionId)
        throwIfStale()

        if (hasLiveModelCatalog(res)) {
          const live = normalizeCatalog(buildModelCatalog(res))
          if (live.length > 0 && catalogSignature(live) !== catalogSignature(this.catalog)) {
            const updatedAt = Date.now()
            this.catalog = live
            const slot = getSharedCatalogSlot(this.profileId)
            slot.catalog = live
            slot.updatedAt = updatedAt
            void this.persistCatalog(live, updatedAt)
            if (!this.disposed) {
              this.onCatalogChanged?.()
            }
          }
        }

        // A brand-new agy session starts in its default (Ask) mode; a resumed one may keep
        // whatever mode it had, so it is set explicitly.
        const startMode: AcpMode | undefined = freshSession ? "default" : undefined
        s.lastModeApplied = startMode
        if (s.mode !== startMode) await this.applySessionMode(proc, s, s.acpSessionId, startMode, true)
        if (this.disposed) throw new PluginDisposedError()
        throwIfStale()
      } catch (err) {
        disposedByBridge = true
        this.activeProcs.delete(proc)
        this.intentionallyDisposed.add(proc)
        if (s.proc === proc) {
          s.proc = undefined
          s.acpSessionId = undefined
          s.acpToolsSignature = undefined
        }
        // The failed start may have handed agy this session's relay token. Revoke it unless
        // another live proc (or a newer start, which mints its own after a reset) uses it.
        if (!s.proc && s.startGeneration === startGeneration) this.mcpRelay.revokeSession(s.sessionID)
        await proc.dispose()
        throw err
      }
    })()

    s.startLock = startPromise.finally(() => {
      releaseStart?.()
      s.startLock = undefined
      if (s.startAbort === startAbort) s.startAbort = undefined
    })
    try {
      await s.startLock
    } catch (err) {
      // Our own start was superseded mid-flight (mode flip / reset): the stale
      // proc was already disposed without being installed. Foreground turns
      // retry once with the current mode (each retry needs a fresh
      // invalidation, so no loop); background warms stay quiet so a reset
      // really tears down instead of eagerly reinstalling behind it.
      if (err instanceof StaleAcpStartError && !this.disposed) {
        if (opts?.retryOnStale === false) throw err
        return this.ensureAcpSession(s, opts)
      }
      throw err
    }
    if (opts?.processOnly) {
      if (this.disposed || !s.proc) throw new PluginDisposedError()
      this.notifyChanged(s.sessionID)
      return { proc: s.proc, acpSessionId: s.acpSessionId ?? "", freshSession: false, generation: startGeneration }
    }
    // Adopted a concurrent winner that installed while we were in flight
    // (defense-in-depth; the join loop above normally prevents this).
    const winner = adoption.winner
    if (winner) {
      if (this.disposed) throw new PluginDisposedError()
      this.notifyChanged(s.sessionID)
      return { proc: winner.proc, acpSessionId: winner.acpSessionId, freshSession: false, generation: startGeneration }
    }
    if (this.disposed || !s.proc || !s.acpSessionId) {
      throw new PluginDisposedError()
    }
    this.notifyChanged(s.sessionID)
    return { proc: s.proc, acpSessionId: s.acpSessionId, freshSession, generation: startGeneration }
  }

  private handleProcExit(
    s: BridgeSession,
    proc: AcpProcess,
    code: number | null,
    signal: NodeJS.Signals | null,
    tail: string,
    error?: Error,
    disposedByBridge = false,
  ): void {
    this.activeProcs.delete(proc)
    this.untrackWarmedIdle(s.sessionID)
    if (
      disposedByBridge ||
      this.disposed ||
      this.intentionallyDisposed.has(proc) ||
      (s.proc && s.proc !== proc)
    ) {
      return
    }
    this.mcpRelay.revokeSession(s.sessionID)
    const lastLine = tail.trimEnd().split("\n").at(-1)?.trim()
    s.lastError = error instanceof WslStartupError
      ? error.message
      : `agy acp exited (code=${code}, signal=${signal})${lastLine ? `: ${lastLine}` : ""}`
    s.acpSessionId = undefined
    s.acpToolsSignature = undefined
    s.lastModelId = undefined
    s.lastModeApplied = undefined
    s.settlingPrompt = undefined
    s.pendingFreshHandoff = undefined
    this.dropCommands(s)
    if (s.activeTurn) {
      const turn = s.activeTurn
      this.endSubagentActivity(s, turn, "failed")
      if (turn.flushTimer) {
        clearTimeout(turn.flushTimer)
        turn.flushTimer = undefined
      }
      this.finishControllerWithError(
        turn,
        new Error(s.lastError),
      )
      for (const c of turn.pendingMcpCalls.values()) {
        if (!c.resolved) {
          c.resolved = true
          try {
            c.abortCleanup?.()
          } catch {}
          c.abortCleanup = undefined
          c.resolve({ content: [{ type: "text", text: "ACP process exited" }], isError: true })
        } else {
          try {
            c.abortCleanup?.()
          } catch {}
          c.abortCleanup = undefined
        }
      }
      turn.pendingMcpCalls.clear()
      turn.dispatchedCallIds.clear()
      turn.bufferedParts.length = 0
      s.activeTurn = undefined
    }
    if (s.proc === proc) s.proc = undefined
    this.notifyChanged(s.sessionID)
  }

  private async handlePermissionRequest(
    s: BridgeSession,
    params: AcpPermissionRequestParams,
  ): Promise<AcpPermissionOutcome> {
    const opts = params.options ?? []
    const allowOpt =
      opts.find(
        (o) =>
          o.kind === "allow_once" ||
          o.kind === "allow_always" ||
          o.optionId.includes("allow"),
      ) ?? opts[0]
    const denyOpt = opts.find(
      (o) => o.kind === "reject_once" || o.kind === "reject_always" || o.optionId.includes("deny"),
    )

    // A fork answering a side question (/btw) is only there to answer: it never runs or changes anything.
    if (params.sessionId && (s.sideSessions?.has(params.sessionId) || (s.acpSessionId && params.sessionId !== s.acpSessionId))) {
      return denyOpt ? { outcome: "selected", optionId: denyOpt.optionId } : { outcome: "cancelled" }
    }

    const toolName = String(params.toolCall?.name ?? params.toolCall?.kind ?? "unknown")
    // Always allow the internal MCP relay inside ACP: OpenCode itself enforces real permissions when running the tool!
    if (isRelayMcpCall(toolName, params.toolCall?.rawInput)) {
      return allowOpt
        ? { outcome: "selected", optionId: allowOpt.optionId }
        : { outcome: "cancelled" }
    }

    if (s.mode === "auto") {
      return allowOpt
        ? { outcome: "selected", optionId: allowOpt.optionId }
        : { outcome: "cancelled" }
    }

    const title = String(params.toolCall?.title ?? toolName)
    const resources: string[] = []
    if (Array.isArray(params.toolCall?.locations)) {
      for (const loc of params.toolCall.locations) {
        if (loc?.path) resources.push(loc.path)
      }
    }
    // Saved "Always" patterns are OpenCode wildcards with no escaping: save only real paths
    // without `*` or `?`, never the generic title fallback (it would cover every call so named).
    const save = resources.filter((r) => r && !/[*?]/.test(r))
    if (resources.length === 0) resources.push(title)
    const approvalId = randomUUID()

    s.approvalsWaiting = (s.approvalsWaiting ?? 0) + 1
    try {
      await Effect.runPromise(
        this.ctx.permission.assert({
          sessionID: s.sessionID as any,
          agent: (s.contextSnapshot?.agent ?? "build") as any,
          action: `antigravity.${params.toolCall?.kind ?? toolName}`,
          resources,
          // "Always" saves these (OpenCode saves nothing without save patterns).
          ...(save.length > 0 ? { save } : {}),
          // Its own source: OpenCode rejects every pending request sharing a source when one
          // is rejected.
          source: { type: "tool", messageID: `antigravity-approval-${approvalId}`, id: approvalId },
          metadata: {
            tool: toolName,
            title,
            rawInput: params.toolCall?.rawInput,
          },
        }),
      )
      return allowOpt
        ? { outcome: "selected", optionId: allowOpt.optionId }
        : { outcome: "cancelled" }
    } catch {
      return denyOpt
        ? { outcome: "selected", optionId: denyOpt.optionId }
        : { outcome: "cancelled" }
    } finally {
      s.approvalsWaiting = Math.max(0, (s.approvalsWaiting ?? 1) - 1)
    }
  }

  private async handleElicitation(
    s: BridgeSession,
    params: AcpElicitationRequestParams,
  ): Promise<AcpElicitationResponse> {
    if (params.sessionId && (s.sideSessions?.has(params.sessionId) || (s.acpSessionId && params.sessionId !== s.acpSessionId))) {
      return { action: "decline" }
    }
    let bridged
    try {
      bridged = elicitationToQuestions(params)
    } catch (err) {
      this.diag(s, "question bridge: failed to translate elicitation", err)
      return { action: "cancel" }
    }
    if (!bridged) {
      this.diag(s, "question bridge: declined unsupported elicitation form", undefined, {
        mode: params.mode,
      })
      return { action: "decline" }
    }
    const answers = await this.askOpenCodeQuestions(s, bridged.questions, params.toolCallId)
    if (!answers) {
      this.diag(s, "question bridge: question cancelled or unavailable")
      return { action: "cancel" }
    }
    const content = bridged.respond(answers)
    if (!content) {
      this.diag(s, "question bridge: no answers, cancelling elicitation")
      return { action: "cancel" }
    }
    return { action: "accept", content }
  }

  /** Non-fatal diagnostic for the question bridge; never surfaces as an error. */
  private diag(
    s: BridgeSession,
    message: string,
    err?: unknown,
    meta?: Record<string, unknown>,
  ): void {
    const detail = err instanceof Error ? err.message : err === undefined ? undefined : String(err)
    try {
      console.warn(
        `[antigravity-acp:${s.sessionID}] ${message}${detail ? ` (${detail})` : ""}`,
        meta ?? "",
      )
    } catch {}
  }

  /**
   * Asks through OpenCode's native `question` tool by emitting a tool call in
   * the active turn, like a relayed MCP call. Resolves with one answer list per
   * question, or `undefined` when the question is unavailable or dismissed.
   */
  private async askOpenCodeQuestions(
    s: BridgeSession,
    questions: readonly OpenCodeQuestion[],
    toolCallIdHint?: string,
  ): Promise<Array<string[] | undefined> | undefined> {
    const turn = s.activeTurn
    if (!turn || !s.contextSnapshot?.tools[OPENCODE_QUESTION_TOOL]) {
      this.diag(s, "question bridge: OpenCode question tool unavailable")
      return undefined
    }
    const nativeToolCallId = this.findNativeQuestionCall(turn, questions, toolCallIdHint)
    if (!nativeToolCallId) {
      this.diag(s, "question bridge: could not identify agy's ask_question call", undefined, {
        openNativeTools: [...turn.activeNativeTools.keys()].length,
      })
    }

    const toolCallId = `oc_question_${++turn.partSeq}_${Math.random().toString(36).slice(2, 8)}`
    const result = await new Promise<McpCallToolResult>((resolve) => {
      turn.pendingMcpCalls.set(toolCallId, {
        toolCallId,
        mcpName: OPENCODE_QUESTION_TOOL,
        openCodeToolName: OPENCODE_QUESTION_TOOL,
        args: { questions },
        emittedToOpenCode: false,
        resolved: false,
        resolve,
        userQuestion: true,
        nativeToolCallId,
        bypassNativeTools: nativeToolCallId === undefined,
      })
      this.scheduleFlushToolCalls(s, turn)
    })
    if (result.isError) return undefined
    const parsed = parseQuestionToolAnswers(result.content.map((c) => c.text).join("\n"), questions)
    if (!parsed) this.diag(s, "question bridge: could not parse OpenCode answers")
    return parsed
  }

  /**
   * Identifies agy's open ask_question call: the ACP-provided tool call ID,
   * else the open call whose title/name/input names the question or the
   * ask_question tool. Never guesses an unrelated tool: settling the wrong
   * call would fabricate its result and drop its real output.
   */
  private findNativeQuestionCall(
    turn: ActiveTurn,
    questions: readonly OpenCodeQuestion[],
    hint?: string,
  ): string | undefined {
    if (hint && turn.activeNativeTools.has(hint)) return hint
    const open = [...turn.activeNativeTools.keys()]
    const firstQuestion = questions[0]?.question
    if (firstQuestion) {
      const byText = open.find((id) => turn.nativeToolText?.get(id)?.includes(firstQuestion))
      if (byText) return byText
    }
    return open.find((id) => /ask_question/i.test(turn.nativeToolText?.get(id) ?? ""))
  }

  private async handleIncomingMcpCall(
    sessionID: string,
    mcpToolName: string,
    args: unknown,
    signal: AbortSignal,
  ): Promise<McpCallToolResult> {
    const s = this.sessions.get(sessionID)
    const turn = s?.activeTurn
    if (!s || !turn || turn.promptSettled) {
      // Refused on purpose (after Stop, agy's clean-up must not run tools); said so agy stops retrying.
      logTurnEvent("mcp-refused", { tool: mcpToolName, afterStop: Boolean(s?.quiet), turn: Boolean(turn), promptSettled: turn?.promptSettled ?? null })
      return {
        content: [{ type: "text", text: noTurnToolText(Boolean(s?.quiet)) }],
        isError: true,
      }
    }
    // Only tools this session advertised, and only while it is in Code Mode.
    if (!s.codeModeEnabled || !s.contextSnapshot?.mcpSafeToOriginal.has(mcpToolName)) {
      return {
        content: [{ type: "text", text: `OpenCode tool "${mcpToolName}" is not available in this session.` }],
        isError: true,
      }
    }

    const openCodeToolName = s.contextSnapshot?.mcpSafeToOriginal.get(mcpToolName) ?? mcpToolName
    const toolCallId = `oc_relay_${++turn.partSeq}_${Math.random().toString(36).slice(2, 8)}`

    return new Promise<McpCallToolResult>((resolve) => {
      const entry: PendingMcpCall = {
        toolCallId,
        mcpName: mcpToolName,
        openCodeToolName,
        args,
        emittedToOpenCode: false,
        resolved: false,
        resolve,
      }
      turn.pendingMcpCalls.set(toolCallId, entry)

      const onAbort = () => {
        if (!entry.resolved) {
          entry.resolved = true
          entry.abortCleanup = undefined
          turn.pendingMcpCalls.delete(toolCallId)
          resolve({
            content: [{ type: "text", text: "MCP tool call aborted by ACP host." }],
            isError: true,
          })
        }
      }
      signal.addEventListener("abort", onAbort, { once: true })
      entry.abortCleanup = () => signal.removeEventListener("abort", onAbort)

      // agy's own card for this very call (an MCP call that named no server) stays open until
      // the relay answers: settle it now, or it would hold back the call it is waiting for. The
      // one naming this tool, or the only one open; with several and none named, none is guessed
      // (the bounded wait settles them).
      const wrappers = [...(turn.unnamedMcpCalls ?? [])]
      const wrapper = wrappers.find((id) => turn.nativeToolText?.get(id)?.includes(mcpToolName)) ??
        (wrappers.length === 1 ? wrappers[0] : undefined)
      if (wrapper) this.settleNativeTool(turn, wrapper, { status: "relayed", message: `Run as OpenCode's ${openCodeToolName} tool.` })

      this.scheduleFlushToolCalls(s, turn)
    })
  }

  private scheduleFlushToolCalls(s: BridgeSession, turn: ActiveTurn): void {
    if (turn.flushTimer) clearTimeout(turn.flushTimer)
    turn.flushTimer = setTimeout(() => {
      turn.flushTimer = undefined
      this.tryFlushToolCalls(s, turn)
    }, 60)
  }

  private tryFlushToolCalls(s: BridgeSession, turn: ActiveTurn): void {
    if (!turn.controller) return
    const unsent = [...turn.pendingMcpCalls.values()].filter(
      (c) => !c.emittedToOpenCode && (!turn.promptSettled || c.userQuestion),
    )
    if (unsent.length === 0) return

    // agy's own ask_question call stays open until it is answered, so close
    // just that call here (only when it was positively identified); its later
    // updates are ignored. Text blocks close before the tool-result, matching
    // the rest of this file's ordering.
    const settleIds = new Set<string>()
    for (const call of unsent) {
      if (call.nativeToolCallId) settleIds.add(call.nativeToolCallId)
    }
    if (settleIds.size > 0) {
      this.closeOpenBlocks(turn)
      for (const id of settleIds) this.settleNativeToolForUserInput(turn, id)
    }
    // Remaining open native tools block the normal flush, call by call: only a question
    // with no identifiable native call goes ahead (it may still ask the user); every other
    // call waits for those tools to settle, for a bounded time (one of them may be waiting on
    // the relayed call itself). Past it, their cards are settled here and agy keeps their results.
    if (turn.activeNativeTools.size > 0 && unsent.some((c) => !c.bypassNativeTools)) {
      const since = (turn.relayWaitSince ??= Date.now())
      const left = since + this.relayNativeWaitMs - Date.now()
      if (left <= 0) {
        this.closeOpenBlocks(turn)
        for (const id of [...turn.activeNativeTools.keys()]) {
          this.settleNativeTool(turn, id, { status: "running", message: "Still running when agy called an OpenCode tool; its result went to agy directly." })
        }
      } else if (!turn.flushTimer) {
        turn.flushTimer = setTimeout(() => {
          turn.flushTimer = undefined
          this.tryFlushToolCalls(s, turn)
        }, left)
      }
    }
    const ready = turn.activeNativeTools.size > 0 ? unsent.filter((c) => c.bypassNativeTools) : unsent
    if (ready.length === 0) return
    // Only bypass calls going ahead: the calls still waiting keep their clock.
    if (ready.length === unsent.length) turn.relayWaitSince = undefined
    if (settleIds.size === 0) this.closeOpenBlocks(turn)

    for (const call of ready) {
      call.emittedToOpenCode = true
      turn.dispatchedCallIds.add(call.toolCallId)
      const jsonInput = JSON.stringify(call.args ?? {})
      this.emitPart(turn, {
        type: "tool-input-start",
        id: call.toolCallId,
        toolName: call.openCodeToolName,
        providerExecuted: false,
      })
      this.emitPart(turn, {
        type: "tool-input-delta",
        id: call.toolCallId,
        delta: jsonInput,
      })
      this.emitPart(turn, {
        type: "tool-input-end",
        id: call.toolCallId,
      })
      this.emitPart(turn, {
        type: "tool-call",
        toolCallId: call.toolCallId,
        toolName: call.openCodeToolName,
        input: jsonInput,
        providerExecuted: false,
        providerMetadata: { [this.profileId]: { acp: true } },
      })
    }

    const finishReason: LanguageModelV3FinishReason = {
      unified: "tool-calls",
      raw: "tool_calls",
    }
    this.emitPart(turn, {
      type: "finish",
      finishReason,
      usage: buildUsage(),
      providerMetadata: { [this.profileId]: { acp: true } },
    })
    const ctrl = this.detachController(turn)
    try {
      ctrl?.close()
    } catch {}
  }

  private detachController(turn: ActiveTurn): ReadableStreamDefaultController<LanguageModelV3StreamPart> | undefined {
    const ctrl = turn.controller
    turn.controller = undefined
    turn.stepShown = false
    turn.stepAfterSteer = false
    const cleanup = turn.controllerCleanup
    turn.controllerCleanup = undefined
    cleanup?.()
    return ctrl
  }

  private createBoundStream(
    s: BridgeSession,
    turn: ActiveTurn,
    abortSignal: AbortSignal | undefined,
    onStart: (controller: ReadableStreamDefaultController<LanguageModelV3StreamPart>) => void,
  ): ReadableStream<LanguageModelV3StreamPart> {
    let stepController: ReadableStreamDefaultController<LanguageModelV3StreamPart> | undefined
    return new ReadableStream<LanguageModelV3StreamPart>({
      start: (controller) => {
        stepController = controller
        turn.controller = controller
        if (abortSignal) {
          const onAbort = () => {
            if (turn.controller === stepController) {
              void this.handleInterrupt(s.sessionID, "Aborted")
            }
          }
          if (abortSignal.aborted) {
            onAbort()
          } else {
            abortSignal.addEventListener("abort", onAbort, { once: true })
            turn.controllerCleanup = () => abortSignal.removeEventListener("abort", onAbort)
          }
        }
        controller.enqueue({ type: "stream-start", warnings: [] })
        onStart(controller)
      },
      cancel: () => {
        if (turn.controller === stepController) {
          void this.handleInterrupt(s.sessionID, "Stream cancelled")
        }
      },
    })
  }

  private emitPart(turn: ActiveTurn, part: LanguageModelV3StreamPart): void {
    // Buffered output shows in the step that attaches next.
    if (isVisiblePart(part)) {
      turn.stepShown = true
      // Once what is being shown now is out.
      if (turn.handOverDue?.size && turn.retryHandOver) queueMicrotask(turn.retryHandOver)
    }
    if (turn.controller) {
      try {
        turn.controller.enqueue(part)
        return
      } catch {}
    }
    turn.bufferedParts.push(part)
  }

  /**
   * Short progress line (agy subagent activity), emitted as its own reasoning block. While
   * a text or reasoning block is streaming it waits, so replies are never split.
   */
  private emitProgress(turn: ActiveTurn, line: string): void {
    ;(turn.progressQueue ??= []).push(line)
    if (!turn.openTextId && !turn.openReasoningId) this.flushProgress(turn)
  }

  private flushProgress(turn: ActiveTurn): void {
    const lines = turn.progressQueue
    if (!lines || lines.length === 0) return
    turn.progressQueue = []
    const id = `p_${++turn.partSeq}`
    const meta = { providerMetadata: { [this.profileId]: { acp: true } } }
    this.emitPart(turn, { type: "reasoning-start", id, ...meta })
    this.emitPart(turn, { type: "reasoning-delta", id, delta: `${lines.join("\n")}\n` })
    this.emitPart(turn, { type: "reasoning-end", id, ...meta })
  }

  getActivity(sessionID: string): AcpActivitySnapshot {
    if (isEphemeralSession(sessionID)) return { items: [] }
    const s = this.sessions.get(sessionID)
    const items: AcpActivityItem[] = [...(s?.activeTurn?.subagents?.values() ?? [])]
    for (const command of s?.commands?.values() ?? []) {
      items.push({
        id: `cmd:${command.id}`,
        kind: "command",
        label: activityLine(`$ ${command.command}`, 100),
        description: activityLine(command.command, 160),
        startedAt: command.startedAt,
        toolCount: 0,
        lastAction:
          command.stopAskedAt !== undefined
            ? "Asked Antigravity to stop it"
            : command.background
              ? "Running in the background"
              : mayBeTask(command)
                ? "Probably a background task now; Antigravity may still wait for it"
                : "Antigravity is waiting for it",
      })
    }
    return { items }
  }

  private publishActivity(s: BridgeSession, turn: ActiveTurn): void {
    if (!this.onActivityChanged || isEphemeralSession(s.sessionID)) return
    // A turn that is no longer the chat's current one may still say "nothing running" (so the
    // GUI never keeps stale rows), but only while the current turn has nothing of its own.
    const mayPublish = () => s.activeTurn === turn || (!turn.subagents?.size && !s.activeTurn?.subagents?.size)
    if (!mayPublish()) return
    const send = () => {
      if (turn.activityTimer) clearTimeout(turn.activityTimer)
      turn.activityTimer = undefined
      if (!mayPublish()) return
      if (turn.subagents?.size) s.activitySentAt = performance.now()
      try {
        this.onActivityChanged?.({
          profileId: this.profileId,
          sessionID: s.sessionID,
          ...this.getActivity(s.sessionID),
        })
      } catch {}
    }
    const remaining = s.activitySentAt === undefined ? 0 : 1000 - (performance.now() - s.activitySentAt)
    if (!turn.subagents?.size || remaining <= 0) send()
    else turn.activityTimer ??= setTimeout(send, Math.ceil(remaining))
  }

  private startSubagent(s: BridgeSession, turn: ActiveTurn, callId: string, rawInput: unknown): void {
    if (turn.subagents === null || turn.finishedSubagents?.has(callId)) return
    const args = rawInput as Record<string, unknown> | undefined
    const role = typeof args?.Role === "string" ? activityLine(args.Role, 100) : ""
    const type = typeof args?.TypeName === "string" ? activityLine(args.TypeName, 50) : ""
    const label = `${role || "subagent"}${type ? ` (${type})` : ""}`
    const description = typeof args?.Prompt === "string" ? activityLine(args.Prompt, 160) : ""
    ;(turn.subagents ??= new Map()).set(callId, {
      id: callId, kind: "subagent", label, description, startedAt: Date.now(), toolCount: 0,
    })
    ;(turn.unmatchedSubagents ??= []).push(callId)
    this.emitProgress(turn, `▸ Subagent ${label} started${description ? `: ${description}` : ""}`)
    this.publishActivity(s, turn)
  }

  /**
   * `atTurnEnd`: the subagent's own end isn't visible (see launchedOnly), so the time is an
   * upper bound ("finished within 27s").
   */
  private emitSubagentFinish(turn: ActiveTurn, item: AcpActivityItem, status: string, summary = "", atTurnEnd = false): void {
    const elapsed = formatActivityElapsed(Date.now() - item.startedAt)
    if (atTurnEnd) {
      // agy didn't report this subagent's own result: say only what is known (and tool counts
      // are estimates, since agy doesn't say which subagent an inner call belongs to).
      const tools = item.toolCount ? ` · ~${item.toolCount} ${item.toolCount === 1 ? "tool" : "tools"}` : ""
      const ok = status === "completed"
      this.emitProgress(turn, `${ok ? "•" : "✗"} Subagent ${item.label} ${ok ? "ended with the turn" : `${status} with the turn`} after ${elapsed}${tools}`)
      return
    }
    const tools = item.toolCount ? ` · ~${item.toolCount} ${item.toolCount === 1 ? "tool" : "tools"}` : ""
    this.emitProgress(turn, `${status === "completed" ? "✓" : "✗"} Subagent ${item.label} ${status} in ${elapsed}${tools}${summary ? `: ${summary}` : ""}`)
  }

  /** A launched subagent's later update: a result, failure or cancellation ends it. */
  private settleLaunchedSubagent(s: BridgeSession, turn: ActiveTurn, update: AcpSessionUpdate, callId: string): void {
    const status = String(update.status ?? "")
    if (status !== "completed" && status !== "failed" && status !== "error" && status !== "cancelled") return
    if (status === "completed" && !hasToolOutput(update)) return
    const item = turn.subagents?.get(callId)
    if (!item) return
    turn.subagents?.delete(callId)
    ;(turn.finishedSubagents ??= new Set()).add(callId)
    const left = turn.unmatchedSubagents?.indexOf(callId) ?? -1
    if (left >= 0) turn.unmatchedSubagents?.splice(left, 1)
    this.emitSubagentFinish(turn, item, status === "error" ? "failed" : status, subagentSummary(update))
    this.publishActivity(s, turn)
  }

  private endSubagentActivity(s: BridgeSession, turn: ActiveTurn, status: string): void {
    const subagents = turn.subagents
    turn.subagents = null
    turn.unmatchedSubagents = undefined
    turn.subagentPrefixes = undefined
    turn.subagentInnerSeen = undefined
    turn.finishedSubagents = undefined
    if (!subagents?.size) return
    for (const item of subagents.values()) this.emitSubagentFinish(turn, item, status, "", true)
    this.publishActivity(s, turn)
  }

  /** agy sends inner calls as `<conversation>:<call>`, without their parent invoke ID. */
  private handleSubagentInnerCall(s: BridgeSession, turn: ActiveTurn, update: AcpSessionUpdate, callId: string): void {
    if (!turn.subagents?.size) return
    const prefix = callId.slice(0, callId.indexOf(":"))
    let invokeId = turn.subagentPrefixes?.get(prefix)
    if (invokeId === undefined) {
      invokeId = turn.unmatchedSubagents?.shift() ?? null
      ;(turn.subagentPrefixes ??= new Map()).set(prefix, invokeId)
    }
    const item = invokeId ? turn.subagents.get(invokeId) : undefined
    if (!item) return
    const seen = (turn.subagentInnerSeen ??= new Set())
    if (seen.has(callId)) return
    seen.add(callId)
    const name = String(update.name ?? update.kind ?? "tool")
    const rawInput = update.rawInput ?? update.args ?? {}
    const { toolName, input } = mapNativeTool(name, update.kind, rawInput)
    const args = (input ?? {}) as Record<string, unknown>
    const detail = ["command", "filePath", "pattern", "path", "url", "query"]
      .map((key) => args[key])
      .find((value) => typeof value === "string" && value.trim())
    const tool = toolName.replace(/^acp_/, "")
    const title = String(detail ?? update.title ?? "").trim()
    const lastAction = activityLine(`${tool.charAt(0).toUpperCase()}${tool.slice(1)}${title ? `: ${title}` : ""}`, 120)
    turn.subagents.set(item.id, { ...item, toolCount: item.toolCount + 1, lastAction })
    this.publishActivity(s, turn)
  }

  private closeOpenBlocks(turn: ActiveTurn): void {
    turn.pendingReasoningWhitespace = undefined
    if (turn.openReasoningId) {
      const id = turn.openReasoningId
      turn.openReasoningId = undefined
      this.emitPart(turn, {
        type: "reasoning-end",
        id,
        providerMetadata: { [this.profileId]: { acp: true } },
      })
    }
    if (turn.openTextId) {
      const id = turn.openTextId
      turn.openTextId = undefined
      this.emitPart(turn, {
        type: "text-end",
        id,
        providerMetadata: { [this.profileId]: { acp: true } },
      })
    }
    this.flushProgress(turn)
    this.flushNotes(turn)
  }

  /** Adds the plugin's own note (a side answer) to the reply at the next block boundary. */
  private addNote(turn: ActiveTurn, text: string, shown?: () => void): void {
    ;(turn.notes ??= []).push({ text, shown })
    if (!turn.openTextId && !turn.openReasoningId) this.flushNotes(turn)
  }

  /**
   * Notes go only to a reply someone reads (a detached step keeps them for the next one). Marked
   * so a handoff to another model leaves them out: they are not part of the conversation.
   */
  private flushNotes(turn: ActiveTurn): void {
    if (!turn.notes?.length || !turn.controller || turn.openTextId || turn.openReasoningId) return
    const meta = { providerMetadata: { [this.profileId]: { acp: true, pluginNote: true } } }
    for (const note of turn.notes.splice(0)) {
      const id = `n_${++turn.partSeq}`
      this.emitPart(turn, { type: "text-start", id, ...meta })
      this.emitPart(turn, { type: "text-delta", id, delta: note.text })
      this.emitPart(turn, { type: "text-end", id, ...meta })
      note.shown?.()
    }
  }

  private finishControllerWithError(turn: ActiveTurn, error: Error): void {
    redactErrorInPlace(error)
    if (turn.progressQueue?.length) this.closeOpenBlocks(turn)
    const ctrl = this.detachController(turn)
    if (!ctrl) {
      turn.bufferedParts.push({ type: "error", error })
      return
    }
    try {
      ctrl.enqueue({ type: "error", error })
      ctrl.close()
    } catch {}
  }

  /**
   * A prompt that steers agy without cancelling (Stop or /bg while background work runs): agy
   * ends the running prompt for it at once. Its own reply is not shown, until one of `releaseOn`
   * (commands that were left running) ends: agy's report on that is the user's to see.
   */
  private sendQuietPrompt(s: BridgeSession, text: string, releaseOn: readonly string[], quietReply = true): Promise<AcpPromptResult> | undefined {
    const proc = s.proc
    const acpSessionId = s.acpSessionId
    if (!proc || proc.isClosed || !acpSessionId) return undefined
    let pending: Promise<AcpPromptResult>
    try {
      pending = proc.prompt(acpSessionId, [{ type: "text", text }])
    } catch {
      return undefined
    }
    const quiet = { releaseOn: new Set(releaseOn), released: !quietReply }
    s.quiet = quiet
    const done = () => {
      if (s.quiet === quiet) s.quiet = undefined
    }
    pending.then(done, done)
    return pending
  }

  /**
   * Stop on one command in Running now. ACP can't kill a single command (session/cancel kills
   * them all), so agy is asked to, as Stop does: best effort. With no turn running, in a prompt
   * of its own whose reply isn't shown; in a running turn, the turn carries on in that prompt
   * (agy ends the running one for it, probe 2). False when agy can't be asked now.
   */
  stopCommand(sessionID: string, entryId: string): boolean {
    const s = this.sessions.get(sessionID)
    const target = s?.commands?.get(entryId.startsWith("cmd:") ? entryId.slice(4) : entryId)
    if (!s || !target || isEphemeralSession(sessionID) || s.resetLock) return false
    const proc = s.proc
    const acpSessionId = s.acpSessionId
    if (!proc || proc.isClosed || !acpSessionId) return false
    const now = Date.now()
    if (target.stopAskedAt !== undefined && now - target.stopAskedAt < STOP_REASK_MS) return true
    const others = [...s.commands!.values()].filter((c) => c !== target)
    const turn = s.activeTurn
    let pending: Promise<AcpPromptResult> | undefined
    if (turn) {
      if (!turn.promptSent || turn.promptSettled || turn.compacting || turn.abortedOnApiError || !turn.watchPrompt) return false
      // agy waits on an OpenCode tool: a new prompt would end that prompt and abandon the call.
      if (turn.dispatchedCallIds.size > 0 || turn.pendingMcpCalls.size > 0) return false
      try {
        pending = proc.prompt(acpSessionId, [{ type: "text", text: stopCommandPromptText(target, others, true, now) }])
      } catch {
        return false
      }
      // agy is on it: a turn held open only by background commands doesn't end before it answers.
      s.lastOutputAt = now
      // Refused (an RPC error): the turn goes on in its earlier prompt.
      turn.watchPrompt(pending, undefined, true)
    } else {
      // A cancelled prompt still settling: the next prompt waits for it, so does this one.
      if (s.settlingPrompt) return false
      pending = this.sendQuietPrompt(s, stopCommandPromptText(target, others, false, now), others.map((c) => c.id))
      if (!pending) return false
    }
    target.stopAskedAt = now
    // A refused ask can be made again at once, and the row stops saying it was asked.
    pending.catch(() => {
      if (target.stopAskedAt !== now) return
      target.stopAskedAt = undefined
      if (s.commands?.get(target.id) === target) this.publishCommands(s)
    })
    this.publishCommands(s)
    return true
  }

  /** `session/cancel`, unless background commands run: it would kill them too (the prompt ends anyway). */
  private cancelSparing(s: BridgeSession, proc: AcpProcess, acpSessionId: string): void {
    if (!s.subagent && [...(s.commands?.values() ?? [])].some((c) => c.background)) return
    proc.notifyCancel(acpSessionId)
  }

  private clearTurnTimers(turn: ActiveTurn): void {
    clearTimeout(turn.watchdog)
    turn.watchdog = undefined
    clearTimeout(turn.heldTimer)
    turn.heldTimer = undefined
    clearTimeout(turn.taskTimer)
    turn.taskTimer = undefined
    clearTimeout(turn.commandsTimer)
    turn.commandsTimer = undefined
  }

  /**
   * A subagent's parent takes the end of its turn as its result. agy ending its prompt while a
   * command it ran still works ("waiting for the tests") isn't the end: the turn stays open, agy's
   * report on the command streams into it, and it ends once no such command runs and agy is quiet.
   * Daemons never end, so they don't hold it. False when the turn ends now.
   */
  private holdForCommands(s: BridgeSession, turn: ActiveTurn): boolean {
    if (!s.subagent || turn.promptError || turn.abortedOnApiError || turn.promptResult?.stopReason !== "end_turn") return false
    if (agyErrorNotice(turn.replyText) || !this.subagentWorkRunning(s)) return false
    turn.awaitingCommands = true
    this.armCommandsSettle(s, turn)
    return true
  }

  private subagentWorkRunning(s: BridgeSession): boolean {
    return [...(s.commands?.values() ?? [])].some((c) => !c.daemon)
  }

  /** Ends a held subagent turn once its commands are done and agy has been quiet for a moment. */
  private armCommandsSettle(s: BridgeSession, turn: ActiveTurn): void {
    clearTimeout(turn.commandsTimer)
    turn.commandsTimer = setTimeout(() => {
      turn.commandsTimer = undefined
      if (s.activeTurn !== turn || !turn.awaitingCommands || this.disposed) return
      if (this.subagentWorkRunning(s)) return
      turn.awaitingCommands = false
      this.finalizeTurnStop(s, turn)
    }, this.wakeDelayMs)
    turn.commandsTimer.unref?.()
  }

  /** A command agy didn't start as a daemon keeps its prompt open while it lives (probes 2, 8). */
  private holdsPromptOpen(s: BridgeSession): boolean {
    return [...(s.commands?.values() ?? [])].some((c) => c.background && !c.daemon)
  }

  /**
   * After /bg (or a Stop that left a command running), agy's next prompts stay open until that
   * command ends. A turn held open only by such a command, with nothing of its own open and agy
   * quiet for `heldQuietMs`, ends for OpenCode; whatever agy says later comes as a wake-up.
   */
  private armHeldCheck(s: BridgeSession, turn: ActiveTurn, delay = this.heldQuietMs): void {
    // A subagent's turn stays open while its commands run: its parent takes the end as the result.
    if (s.subagent || !this.holdsPromptOpen(s)) return
    clearTimeout(turn.heldTimer)
    turn.heldTimer = setTimeout(() => this.checkHeld(s, turn), Math.max(1, delay))
    turn.heldTimer.unref?.()
  }

  private checkHeld(s: BridgeSession, turn: ActiveTurn): void {
    turn.heldTimer = undefined
    if (s.activeTurn !== turn || !turn.promptSent || turn.promptSettled || turn.compacting || turn.abortedOnApiError || this.disposed) return
    if (!this.holdsPromptOpen(s)) return
    const quietMs = Date.now() - (s.lastOutputAt ?? 0)
    if (quietMs < this.heldQuietMs) return this.armHeldCheck(s, turn, this.heldQuietMs - quietMs)
    const holding = [...(s.commands?.values() ?? [])].filter((c) => c.background && !c.daemon)
    // Tasks agy made of its own accord: it may still be writing its next step (a long tool call
    // sends nothing until it is whole), so only a finished reply ends the turn before the long quiet.
    const unfinished = holding.every((c) => c.handedOff) && turn.replyState !== "done"
    // Subagents too: agy's prompt stays open for them, and ending the turn would drop them from the
    // live status while they work. agy doesn't report each one's end, so only the long quiet settles it.
    if ((unfinished || turn.subagents?.size) && quietMs < this.taskQuietMs) return this.armHeldCheck(s, turn)
    if (
      !turn.controller || turn.activeNativeTools.size || turn.pendingMcpCalls.size || turn.dispatchedCallIds.size ||
      turn.awaitingDelivery?.size || turn.notes?.length || (s.approvalsWaiting ?? 0) > 0
    ) return this.armHeldCheck(s, turn)
    // The prompt goes on without a turn; nothing was cancelled, so nothing waits for it to settle.
    logTurnEvent("held-end", { sessionID: s.sessionID, quietMs, commands: this.commandsForLog(s) })
    if (unfinished) {
      this.closeOpenBlocks(turn)
      this.addNote(turn, taskQuietNotice(holding, quietMs))
    }
    s.settlingPrompt = undefined
    this.finalizeTurnStop(s, turn)
  }

  /**
   * agy makes a command it waits on past `WaitMsBeforeAsync` a background task and says nothing
   * about it: its prompt and the tool call stay open until the command ends. agy writing again is
   * the proof, as it can only do so with the call's result in hand. The command's card closes,
   * and a turn held open only by it ends as after /bg (see checkHeld).
   */
  private noteReply(s: BridgeSession, turn: ActiveTurn, update: AcpSessionUpdate): void {
    const kind = update.sessionUpdate
    if (kind === "usage_update") {
      if (turn.replyState === "text") turn.replyState = "done"
      return
    }
    if (kind === "tool_call" || kind === "tool_call_update") turn.replyState = undefined
    if (kind !== "agent_message_chunk" && kind !== "agent_thought_chunk") return
    turn.replyState = kind === "agent_message_chunk" ? "text" : undefined
    if (s.subagent || turn.compacting || turn.abortedOnApiError || turn.subagents?.size) return
    const now = Date.now()
    const tasks = [...(s.commands?.values() ?? [])].filter((c) => mayBeTask(c, now))
    if (!tasks.length) return
    for (const command of tasks) {
      command.background = true
      command.handedOff = true
      logTurnEvent("command-is-task", { id: command.id, afterMs: now - command.startedAt })
      this.settleNativeTool(turn, command.id, { status: "background", message: "Still running in the background. It shows in Running now until it ends." })
    }
    this.publishCommands(s)
    this.handOver(s, turn)
  }

  /** The commands agy waits on (not daemons, not in the background), if any. */
  private waitedOnCommands(s: BridgeSession): RunningCommand[] {
    return [...(s.commands?.values() ?? [])].filter((c) => !c.background && !c.daemon)
  }

  private commandsForLog(s: BridgeSession): unknown[] {
    const now = Date.now()
    return [...(s.commands?.values() ?? [])].map((c) => ({
      id: c.id, command: c.command, daemon: c.daemon, background: c.background, mayBeTask: mayBeTask(c, now), ageMs: now - c.startedAt,
    }))
  }

  /**
   * A command agy waits on past its `WaitMsBeforeAsync` is probably a task: agy waits on a timer
   * and keeps its prompt open until the command ends, and may never end it (a grep that runs on).
   * A turn held open only by such commands, with nothing else open (no tool, no subagent still
   * launching, no relayed call or approval) and agy quiet for `taskQuietMs`, ends for OpenCode with a note; the command
   * runs on in the background and whatever agy says later comes as a wake-up. The wait is long,
   * after the silence notice, so a command agy really waits for isn't cut off.
   */
  private armTaskCheck(s: BridgeSession, turn: ActiveTurn, delay = this.taskQuietMs): void {
    if (s.subagent || this.waitedOnCommands(s).length === 0) return
    clearTimeout(turn.taskTimer)
    turn.taskTimer = setTimeout(() => this.checkTask(s, turn), Math.max(1, delay))
    turn.taskTimer.unref?.()
  }

  private checkTask(s: BridgeSession, turn: ActiveTurn): void {
    turn.taskTimer = undefined
    if (s.activeTurn !== turn || !turn.promptSent || turn.promptSettled || turn.compacting || turn.abortedOnApiError || this.disposed) return
    const waited = this.waitedOnCommands(s)
    if (waited.length === 0) return
    const now = Date.now()
    // Every command agy waits on must be past its WaitMsBeforeAsync.
    const pending = waited.filter((c) => !mayBeTask(c, now))
    if (pending.length) {
      const due = Math.min(...pending.map((c) => (c.asyncAfterMs === undefined ? Infinity : c.startedAt + c.asyncAfterMs - now)))
      return Number.isFinite(due) ? this.armTaskCheck(s, turn, Math.max(due, this.taskQuietMs - (now - (s.lastOutputAt ?? now)))) : undefined
    }
    const quietMs = now - (s.lastOutputAt ?? 0)
    if (quietMs < this.taskQuietMs) return this.armTaskCheck(s, turn, this.taskQuietMs - quietMs)
    const waitedIds = new Set(waited.map((c) => c.id))
    // A subagent agy only launched has no open call, and agy never reports its end: like a command in
    // the background (see checkHeld), it doesn't hold the turn past the long quiet.
    const otherTools = [...turn.activeNativeTools.keys()].filter((id) => !waitedIds.has(id))
    if (
      !turn.controller || otherTools.length || turn.pendingMcpCalls.size || turn.dispatchedCallIds.size ||
      turn.awaitingDelivery?.size || (s.approvalsWaiting ?? 0) > 0
    ) {
      logTurnEvent("task-hold-kept", { sessionID: s.sessionID, quietMs, otherTools, subagents: turn.subagents?.size ?? 0, pendingMcp: turn.pendingMcpCalls.size })
      return this.armTaskCheck(s, turn)
    }
    logTurnEvent("task-end", { sessionID: s.sessionID, quietMs, commands: this.commandsForLog(s) })
    this.closeOpenBlocks(turn)
    this.addNote(turn, taskQuietNotice(waited, quietMs, now))
    // The prompt goes on without a turn; nothing was cancelled, so nothing waits for it to settle.
    s.settlingPrompt = undefined
    this.finalizeTurnStop(s, turn)
    this.releaseTurnCommands(s)
  }

  /**
   * agy's shell commands, tracked per chat whether or not a turn is attached: a background one
   * outlives its turn, and agy reports its end with no prompt running. Commands inside agy's
   * subagents (`<conversation>:<call>`) are the subagent's, not tracked here.
   */
  private trackCommand(s: BridgeSession, update: AcpSessionUpdate): void {
    const kind = update.sessionUpdate
    if (kind !== "tool_call" && kind !== "tool_call_update") return
    const callId = String(update.toolCallId ?? "")
    if (!callId || callId.includes(":")) return
    const known = s.commands?.get(callId)
    if (isFinalToolStatus(update.status)) {
      if (s.quiet?.releaseOn.has(callId)) s.quiet.released = true
      if (known) {
        s.commands!.delete(callId)
        this.publishCommands(s)
      }
      return
    }
    if (known || kind !== "tool_call") return
    const rawInput = update.rawInput ?? update.args
    const command = shellCommandOf(update.name, rawInput, update.title)
    if (command === undefined) return
    // A daemon never holds a prompt; a command agy starts with no turn attached is nobody's to wait for.
    const daemon = isDaemonCommand(rawInput)
    const tracked: RunningCommand = {
      id: callId,
      command,
      startedAt: Date.now(),
      daemon,
      background: daemon || !s.activeTurn,
      asyncAfterMs: asyncAfterMsOf(rawInput),
    }
    ;(s.commands ??= new Map()).set(callId, tracked)
    logTurnEvent("command", { id: callId, command, daemon, background: tracked.background, asyncAfterMs: tracked.asyncAfterMs ?? null })
    this.publishCommands(s)
    // agy's updates don't say when it makes the command a task: Running now says it may have, on time.
    if (!tracked.background && tracked.asyncAfterMs !== undefined) {
      setTimeout(() => {
        if (s.commands?.get(callId) !== tracked || !mayBeTask(tracked)) return
        logTurnEvent("command-may-be-task", { id: callId, afterMs: Date.now() - tracked.startedAt })
        this.publishCommands(s)
      }, tracked.asyncAfterMs + 50).unref?.()
    }
  }

  /** Commands still running are nobody's to wait for once their turn ends: they run in the background. */
  private releaseTurnCommands(s: BridgeSession): void {
    let changed = false
    for (const command of s.commands?.values() ?? []) {
      if (command.background) continue
      command.background = true
      changed = true
    }
    if (changed) this.publishCommands(s)
  }

  /** agy's session (and with it every command it ran) is gone. */
  private dropCommands(s: BridgeSession): void {
    // Nothing agy said in that session is waiting to be shown any more.
    clearTimeout(s.idleOutput?.timer)
    s.idleOutput = undefined
    s.quiet = undefined
    if (!s.commands?.size) return
    s.commands.clear()
    this.publishCommands(s)
  }

  /**
   * agy speaks with no turn attached: it reports a background command's end on its own. The text
   * is kept and, once agy is quiet, the chat is woken to show it. The reply to the plugin's own
   * Stop prompt is not kept (until a command it left running ends).
   */
  private collectIdleOutput(s: BridgeSession, update: AcpSessionUpdate): void {
    if (update.sessionUpdate !== "agent_message_chunk" || isEphemeralSession(s.sessionID) || this.disposed) return
    const text = (update.content as { text?: unknown } | undefined)?.text
    if (typeof text !== "string" || text.length === 0) return
    if (s.quiet && !s.quiet.released) return
    const idle = (s.idleOutput ??= { text: "", wakeRequested: false })
    idle.text += text
    clearTimeout(idle.timer)
    idle.timer = setTimeout(() => this.requestWake(s), this.wakeDelayMs)
    idle.timer.unref?.()
  }

  private requestWake(s: BridgeSession): void {
    const idle = s.idleOutput
    // A subagent's chat isn't woken: its parent already has its result, and each wake would hand
    // it another. What agy said opens the reply to the parent's next message instead.
    if (!idle || idle.wakeRequested || !idle.text.trim() || s.activeTurn || s.subagent || this.disposed || !this.wakeSession) return
    idle.wakeRequested = true
    // A wake that failed is asked for again on agy's next output.
    this.wakeSession(s.sessionID, WAKE_TEXT).catch(() => {
      if (s.idleOutput === idle) idle.wakeRequested = false
    })
  }

  /** Takes what agy said while no turn was attached (once). */
  private takeIdleOutput(s: BridgeSession): string {
    const idle = s.idleOutput
    if (!idle) return ""
    clearTimeout(idle.timer)
    s.idleOutput = undefined
    return idle.text.trim()
  }

  private publishCommands(s: BridgeSession): void {
    if (!this.onActivityChanged || isEphemeralSession(s.sessionID)) return
    try {
      this.onActivityChanged({ profileId: this.profileId, sessionID: s.sessionID, ...this.getActivity(s.sessionID) })
    } catch {}
  }

  private handleAcpUpdate(s: BridgeSession, update: AcpSessionUpdate, acpSessionId?: string): void {
    // A fork answering a side question: only its answer is kept; the chat never sees the rest.
    const side = acpSessionId ? s.sideSessions?.get(acpSessionId) : undefined
    if (side) {
      const text = update.sessionUpdate === "agent_message_chunk" ? (update.content as { text?: unknown } | undefined)?.text : undefined
      if (typeof text === "string") side.text += text
      return
    }
    // Another session on this process (a fork whose question timed out, a session being replaced):
    // never the chat's.
    if (acpSessionId && s.acpSessionId && acpSessionId !== s.acpSessionId) return
    s.lastOutputAt = Date.now()
    this.trackCommand(s, update)
    if (s.activeTurn) this.noteReply(s, s.activeTurn, update)
    if (s.activeTurn && !s.activeTurn.heldTimer) this.armHeldCheck(s, s.activeTurn)
    if (s.activeTurn && !s.activeTurn.taskTimer) this.armTaskCheck(s, s.activeTurn)
    // A held subagent turn: any word from agy (a command's end, its report) restarts the quiet wait.
    if (s.activeTurn?.awaitingCommands) this.armCommandsSettle(s, s.activeTurn)
    const kind = update.sessionUpdate
    if (kind === "session_info_update" && typeof update.title === "string" && update.title.trim()) {
      const title = update.title.trim()
      if (s.lastTitleSent !== title && !s.titleUpdating) {
        // Only replace OpenCode's placeholder title, never one the user set, and remember the
        // suggestion only once the update succeeded so a failed update can be retried.
        // (Ported from upstream system1970/opencode-antigravity-acp#12.)
        s.titleUpdating = true
        Effect.runFork(
          Effect.suspend(() => this.ctx.session.get({ sessionID: s.sessionID as any })).pipe(
            Effect.flatMap((info) => {
              const current: unknown = info && typeof info === "object" ? (info as any).title : null
              if (isDefaultSessionTitle(current) || s.localTitle !== undefined) {
                return Effect.succeed({ current, local: s.localTitle })
              }
              // Remembered in storage too: after a restart, or when another profile named the chat.
              return this.ctx.storage.get(localTitleKey(s.sessionID)).pipe(
                Effect.map((stored: unknown) => ({ current, local: typeof stored === "string" ? stored : undefined })),
                Effect.catchCause(() => Effect.succeed({ current, local: undefined as string | undefined })),
              )
            }),
            Effect.flatMap(({ current, local }) => {
              const replaceable = isDefaultSessionTitle(current) || (local !== undefined && current === local)
              if (!replaceable) return Effect.void
              return this.ctx.session.update({ sessionID: s.sessionID as any, title }).pipe(
                Effect.tap(() => Effect.sync(() => { s.lastTitleSent = title })),
              )
            }),
            Effect.catchCause(() => Effect.void),
            Effect.ensuring(Effect.sync(() => { s.titleUpdating = false })),
          ),
        )
      }
      return
    }

    if (kind === "usage_update") {
      // The size reported for agy's `/compact` is the one from before it compacted.
      if (s.activeTurn?.compacting) return
      if (typeof update.used === "number" && Number.isFinite(update.used) && update.used >= 0) {
        s.lastContextUsed = update.used
      }
      return
    }

    const turn = s.activeTurn
    if (!turn) {
      this.collectIdleOutput(s, update)
      return
    }
    if (turn.abortedOnApiError || turn.compacting) return

    if (kind === "agent_thought_chunk") {
      const text = (update.content as any)?.text
      if (typeof text !== "string" || text.length === 0) return
      if (!turn.openReasoningId && !text.trim()) {
        turn.pendingReasoningWhitespace = (turn.pendingReasoningWhitespace ?? "") + text
        return
      }
      if (turn.openTextId) {
        const tid = turn.openTextId
        turn.openTextId = undefined
        this.emitPart(turn, {
          type: "text-end",
          id: tid,
          providerMetadata: { [this.profileId]: { acp: true } },
        })
      }
      if (!turn.openReasoningId) {
        turn.openReasoningId = `r_${++turn.partSeq}`
        this.emitPart(turn, {
          type: "reasoning-start",
          id: turn.openReasoningId,
          providerMetadata: { [this.profileId]: { acp: true } },
        })
      }
      this.emitPart(turn, {
        type: "reasoning-delta",
        id: turn.openReasoningId,
        delta: (turn.pendingReasoningWhitespace ?? "") + text,
      })
      turn.pendingReasoningWhitespace = undefined
      return
    }

    if (kind === "agent_message_chunk") {
      const text = (update.content as any)?.text
      if (typeof text !== "string" || text.length === 0) return
      turn.pendingReasoningWhitespace = undefined
      // Enough of the reply to tell an agy error notice standing as the whole reply (see agyErrorNotice).
      if ((turn.replyText?.length ?? 0) < 4096) turn.replyText = (turn.replyText ?? "") + text

      if (API_ERROR_ABORT_PATTERN.test(text)) {
        turn.abortedOnApiError = true
        if (isGlobalBreakerError(text)) {
          // Fatal/auth-level: trip the global breaker and tear the session down.
          const rec = this.tripCircuitBreaker(text, "global")
          s.lastError = rec.reason
          void this.runStorageRemove(s.sessionID)

          const proc = s.proc
          const sid = s.acpSessionId
          s.proc = undefined
          s.acpSessionId = undefined
          // Killed intentionally, so handleProcExit skips cleanup: revoke here.
          this.mcpRelay.revokeSession(s.sessionID)
          s.lastModelId = undefined
          s.lastModeApplied = undefined
          s.settlingPrompt = undefined
          if (proc) {
            this.intentionallyDisposed.add(proc)
            this.activeProcs.delete(proc)
            if (!proc.isClosed) {
              if (sid) proc.notifyCancel(sid)
              proc.killImmediate()
            }
          }
          this.dropCommands(s)

          this.finishTurnCleanStop(
            s,
            turn,
            `Antigravity ACP halted immediately after 1st upstream error to prevent retry loops:\n${redactSecrets(text.trim())}`,
            "api_error_halted",
          )
        } else {
          // Model-pool quota: trip only this model's bucket and keep the live
          // session intact (proc, acpSessionId, and storage all preserved) so
          // switching to a healthy model in another pool resumes seamlessly.
          const bucket = quotaBucketForModel(s.lastModelId ?? "")
          const rec = this.tripCircuitBreaker(text, bucket)
          s.lastError = rec.reason
          if (s.proc && !s.proc.isClosed && s.acpSessionId) this.cancelSparing(s, s.proc, s.acpSessionId)

          this.finishTurnCleanStop(
            s,
            turn,
            `Antigravity ACP halted this turn on a ${bucket} quota error (60s cooldown for ${bucket} models — other model pools are unaffected, switch models to continue immediately):\n${redactSecrets(text.trim())}`,
            "quota_cooldown",
          )
        }
        this.notifyChanged(s.sessionID)
        return
      }

      if (turn.openReasoningId) {
        const rid = turn.openReasoningId
        turn.openReasoningId = undefined
        this.emitPart(turn, {
          type: "reasoning-end",
          id: rid,
          providerMetadata: { [this.profileId]: { acp: true } },
        })
      }
      if (!turn.openTextId) {
        turn.openTextId = `t_${++turn.partSeq}`
        this.emitPart(turn, {
          type: "text-start",
          id: turn.openTextId,
          providerMetadata: { [this.profileId]: { acp: true } },
        })
      }
      this.emitPart(turn, {
        type: "text-delta",
        id: turn.openTextId,
        delta: text,
      })
      return
    }

    if (kind === "tool_call" || kind === "tool_call_update") {
      const callId = String(update.toolCallId ?? "")
      if (!callId || turn.relayedUpdateIds.has(callId)) return

      // Calls inside agy's own subagents only update their live status.
      if (callId.includes(":") && !turn.activeNativeTools.has(callId)) {
        this.handleSubagentInnerCall(s, turn, update, callId)
        return
      }

      const status = String(update.status ?? "")
      // OpenCode requires the result to use the name emitted on the call.
      let displayName = turn.activeNativeTools.get(callId)
      if (displayName === undefined) {
        const name = String(update.name ?? update.kind ?? "tool")
        // Relayed MCP calls already have their own OpenCode tool parts.
        if (isRelayMcpCall(name, update.rawInput ?? update.args)) {
          turn.relayedUpdateIds.add(callId)
          return
        }
        if (kind !== "tool_call") {
          // A later update for a subagent whose launch was already acknowledged (its card is
          // closed): only its live status and finish line change.
          if (turn.subagents?.has(callId)) this.settleLaunchedSubagent(s, turn, update, callId)
          return
        }

        this.closeOpenBlocks(turn)
        const rawInput = update.rawInput ?? update.args ?? {}
        const { toolName, input } = mapNativeTool(name, update.kind, rawInput)
        displayName = toolName
        turn.activeNativeTools.set(callId, displayName)
        logNativeTool(name, update.kind, rawInput, displayName)
        const jsonInput = JSON.stringify(
          // agy's announced title wins over the command-excerpt description mapNativeTool falls back to.
          toolName === "bash" && typeof update.title === "string" && update.title.trim()
            ? { ...(input as Record<string, unknown>), description: update.title }
            : input,
        )
        ;(turn.nativeToolText ??= new Map()).set(callId, `${name}\n${update.title ?? ""}\n${JSON.stringify(rawInput)}`)
        if (/mcp/i.test(name) && !mcpServerOf(rawInput)) (turn.unnamedMcpCalls ??= new Set()).add(callId)
        if (name === "invoke_subagent") this.startSubagent(s, turn, callId, rawInput)
        this.emitPart(turn, {
          type: "tool-input-start",
          id: nativeToolPartId(callId),
          toolName: displayName,
          providerExecuted: true,
          providerMetadata: { [this.profileId]: { acp: true } },
        })
        this.emitPart(turn, {
          type: "tool-input-delta",
          id: nativeToolPartId(callId),
          delta: jsonInput,
        })
        this.emitPart(turn, {
          type: "tool-input-end",
          id: nativeToolPartId(callId),
        })
        this.emitPart(turn, {
          type: "tool-call",
          toolCallId: nativeToolPartId(callId),
          toolName: displayName,
          input: jsonInput,
          providerExecuted: true,
          providerMetadata: { [this.profileId]: { acp: true } },
        })
        // A background command never holds the turn (a steered message's hand-over, relayed
        // calls, the turn's end): its card closes now, and Running now follows it until it ends.
        if (s.commands?.get(callId)?.background && !isFinalToolStatus(status)) {
          this.settleNativeTool(turn, callId, { status: "background", message: "Started in the background. It shows in Running now until it ends." })
          this.handOver(s, turn)
          return
        }
      }

      if (status === "completed" || status === "failed" || status === "error" || status === "cancelled") {
        turn.activeNativeTools.delete(callId)
        turn.unnamedMcpCalls?.delete(callId)
        const subagent = turn.subagents?.get(callId)
        const subagentResult = subagent ? subagentSummary(update) : ""
        // agy answers invoke_subagent at launch, with no output, while the subagent keeps working
        // out of sight: it stays running until it reports or the turn ends (endSubagentActivity).
        const launchedOnly = status === "completed" && !hasToolOutput(update)
        if (subagent && !launchedOnly) {
          turn.subagents?.delete(callId)
          ;(turn.finishedSubagents ??= new Set()).add(callId)
          const left = turn.unmatchedSubagents?.indexOf(callId) ?? -1
          if (left >= 0) turn.unmatchedSubagents?.splice(left, 1)
          this.emitSubagentFinish(turn, subagent, status === "error" ? "failed" : status, subagentResult)
          this.publishActivity(s, turn)
        }
        const isError = status !== "completed"
        const resultPayload = extractToolContentText(update)
        this.emitPart(turn, {
          type: "tool-result",
          toolCallId: nativeToolPartId(callId),
          toolName: displayName,
          result: (resultPayload ?? { status }) as any,
          isError,
          providerMetadata: { [this.profileId]: { acp: true } },
        })

        // If any relayed OpenCode tool calls were waiting for this native tool to settle, flush them now!
        if (turn.pendingMcpCalls.size > 0) {
          this.tryFlushToolCalls(s, turn)
        }
        this.handOver(s, turn)
      }
    }
  }

  /** Closes agy's ask_question call; the OpenCode question part shows the answer. */
  private settleNativeToolForUserInput(turn: ActiveTurn, toolCallId: string): void {
    this.settleNativeTool(turn, toolCallId, { status: "asked", message: "Asked the user with OpenCode's question tool." })
  }

  /** Closes an open native card with `result` now; agy's later updates for it are ignored. */
  private settleNativeTool(turn: ActiveTurn, toolCallId: string, result: { status: string; message: string }, isError = false): void {
    const toolName = turn.activeNativeTools.get(toolCallId)
    if (toolName === undefined) return
    turn.activeNativeTools.delete(toolCallId)
    turn.unnamedMcpCalls?.delete(toolCallId)
    turn.relayedUpdateIds.add(toolCallId)
    this.emitPart(turn, {
      type: "tool-result",
      toolCallId: nativeToolPartId(toolCallId),
      toolName,
      result,
      isError,
      providerMetadata: { [this.profileId]: { acp: true } },
    })
  }

  private finishUnconfirmedNativeTools(s: BridgeSession, turn: ActiveTurn): void {
    for (const [toolCallId, toolName] of turn.activeNativeTools) {
      // A command agy still runs as its turn ends is not lost: it carries on in the background.
      if (s.commands?.has(toolCallId)) {
        this.emitPart(turn, {
          type: "tool-result",
          toolCallId: nativeToolPartId(toolCallId),
          toolName,
          result: { status: "background", message: "Still running in the background. It shows in Running now until it ends." },
          isError: false,
          providerMetadata: { [this.profileId]: { acp: true } },
        })
        continue
      }
      this.emitPart(turn, {
        type: "tool-result",
        toolCallId: nativeToolPartId(toolCallId),
        toolName,
        result: {
          status: "unknown",
          message: "ACP did not report a final status for this tool call.",
        },
        isError: true,
        providerMetadata: { [this.profileId]: { acp: true } },
      })
    }
    turn.activeNativeTools.clear()
    this.releaseTurnCommands(s)
  }

  private finalizeTurnStop(s: BridgeSession, turn: ActiveTurn): void {
    if (this.holdForCommands(s, turn)) return
    this.clearTurnTimers(turn)
    if (turn.flushTimer) {
      clearTimeout(turn.flushTimer)
      turn.flushTimer = undefined
    }
    for (const call of turn.pendingMcpCalls.values()) {
      if (!call.resolved) {
        call.resolved = true
        try {
          call.abortCleanup?.()
        } catch {}
        call.abortCleanup = undefined
        call.resolve({
          content: [{ type: "text", text: "Turn ended before OpenCode tool dispatch." }],
          isError: true,
        })
      } else {
        try {
          call.abortCleanup?.()
        } catch {}
        call.abortCleanup = undefined
      }
    }
    turn.pendingMcpCalls.clear()
    turn.dispatchedCallIds.clear()

    this.closeOpenBlocks(turn)
    this.finishUnconfirmedNativeTools(s, turn)

    // agy reported an error as its whole reply ("⚠ NOT_FOUND ...", "⚠ agent executor error: ..."):
    // the turn failed, not answered (a subagent's parent would count it done). agy may still be at
    // work on it, so its prompt is cancelled too (sparing a normal chat's background commands).
    const failure = agyErrorNotice(turn.replyText)
    if (failure) {
      if (s.proc && !s.proc.isClosed && s.acpSessionId) this.cancelSparing(s, s.proc, s.acpSessionId)
      this.endSubagentActivity(s, turn, "failed")
      this.finishControllerWithError(turn, new Error(failure))
      if (s.activeTurn === turn) s.activeTurn = undefined
      this.releaseTurnCommands(s)
      this.notifyChanged(s.sessionID)
      return
    }

    const stopReason = turn.promptResult?.stopReason
    // A step attached after a hand-over can hold only the turn's end: agy already finished.
    // (An answer that is empty on its own still gets OpenCode's nudge.)
    const rest = {
      usage: buildUsage(turn.promptResult?.usage, s.lastContextUsed),
      providerMetadata: { [this.profileId]: { acp: true } },
    }
    const ending: LanguageModelV3StreamPart[] = stopReason === "max_tokens"
      ? [{ type: "finish", finishReason: { unified: "length", raw: stopReason }, ...rest }]
      : stepEnd(turn.stepShown === true || turn.stepAfterSteer !== true, stopReason ?? "end_turn", rest, this.profileId)
    for (const part of ending) this.emitPart(turn, part)

    const ctrl = this.detachController(turn)
    try {
      ctrl?.close()
    } catch {}
    if (s.activeTurn === turn) {
      s.activeTurn = undefined
    }
    this.notifyChanged(s.sessionID)
  }

  /** A step with no output: the request's message was already answered in an earlier turn. */
  private createEmptyStream(rawFinish: string): ReadableStream<LanguageModelV3StreamPart> {
    return new ReadableStream<LanguageModelV3StreamPart>({
      start: (controller) => {
        controller.enqueue({ type: "stream-start", warnings: [] })
        const rest = { usage: buildUsage(), providerMetadata: { [this.profileId]: { localStatus: true } } }
        for (const part of stepEnd(false, rawFinish, rest, this.profileId)) controller.enqueue(part)
        controller.close()
      },
    })
  }

  /**
   * A step attached to a running turn (tool results or a steered message delivered): finish the
   * turn if agy already ended it, else go on (pending relayed calls, steers still due).
   */
  private continueAttachedStep(s: BridgeSession, turn: ActiveTurn): void {
    this.flushNotes(turn)
    if (turn.promptSettled) {
      if (turn.promptError) {
        this.finishControllerWithError(turn, turn.promptError)
        if (s.activeTurn === turn) s.activeTurn = undefined
        this.notifyChanged(s.sessionID)
      } else {
        this.finalizeTurnStop(s, turn)
      }
      return
    }
    if (!turn.flushTimer && turn.pendingMcpCalls.size > 0) this.scheduleFlushToolCalls(s, turn)
    this.handOver(s, turn)
  }

  private createImmediateTextStream(
    text: string,
    rawFinish: string,
    kind: "local" | "digest" | "agy" | "report" = "local",
  ): ReadableStream<LanguageModelV3StreamPart> {
    // Local harness statuses (cooldown blocks, restarts, missing CLI), not
    // turns that ran through `agy acp`. Tagged with a localStatus marker so
    // hasUnseenNonAcpAssistantHistory skips them: they are neither a completed
    // ACP handoff checkpoint nor a foreign model turn.
    // A compaction digest is this profile's own content (kept in handoffs), so it
    // carries the normal marker instead.
    const id = "t_1"
    const localMeta = {
      providerMetadata: {
        [this.profileId]:
          kind === "digest" ? { acp: true, compactionDigest: true }
          : kind === "agy" ? { acp: true }
          // agy's own words, shown on a wake-up with nothing sent to it: marked so it isn't a reply.
          : kind === "report" ? { acp: true, wakeReport: true }
          : { localStatus: true },
      },
    } as const
    return new ReadableStream<LanguageModelV3StreamPart>({
      start: (controller) => {
        controller.enqueue({ type: "stream-start", warnings: [] })
        controller.enqueue({
          type: "text-start",
          id,
          ...localMeta,
        })
        controller.enqueue({ type: "text-delta", id, delta: text })
        controller.enqueue({
          type: "text-end",
          id,
          ...localMeta,
        })
        controller.enqueue({
          type: "finish",
          finishReason: { unified: "stop", raw: rawFinish },
          usage: buildUsage(),
          ...localMeta,
        })
        controller.close()
      },
    })
  }

  /**
   * Send now: a text message the user sent while this chat's turn runs goes to agy at once, as a
   * prompt of its own (agy ends the running prompt and carries on in the new one, with the same
   * work). The OpenCode step then ends at its first safe boundary, so the message shows in place,
   * and OpenCode's next request (the message's own) continues this same turn. False when agy
   * can't take it now: OpenCode then delivers it as usual.
   */
  steerSession(sessionID: string, id: string, text: string): boolean {
    const s = this.sessions.get(sessionID)
    const turn = s?.activeTurn
    if (!s || !turn || isEphemeralSession(sessionID) || !text.trim()) return false
    // /btw: asked at once beside the running turn, which carries on untouched.
    const side = parseSideQuestion(text)
    if (side !== null) return this.steerSideQuestion(s, turn, id, side)
    // /bg: stop waiting for the commands agy waits on (they keep running).
    if (isMoveToBackground(text)) return this.moveToBackground(s, turn, id)
    // A slash command (e.g. /compact) is a turn of its own for agy, never part of the running one.
    if (isSlashCommand(text)) return false
    if (turn.compacting && id !== turn.userMessageId) {
      this.requestDelivery(sessionID, id)
      return false
    }
    if (!turn.promptSent || turn.promptSettled || turn.compacting || turn.abortedOnApiError || !turn.watchPrompt) return false
    // OpenCode admits every message through its inbox, the one that started this turn too, and
    // its event can arrive after the turn started: agy already has that one.
    if (id === turn.userMessageId) return true
    const steered = (s.steeredMessages ??= new Set())
    if (steered.has(id)) return true
    const proc = s.proc
    const acpSessionId = s.acpSessionId
    if (!proc || proc.isClosed || !acpSessionId) return false
    let pending: Promise<AcpPromptResult>
    // Given once written: a write that fails, or a prompt agy refuses ("prompt already in
    // progress", an unknown session), is sent again with the next turn.
    let written: boolean | undefined
    let added: string[] = []
    try {
      pending = proc.prompt(acpSessionId, [{ type: "text", text }], {
        onWritten: (ok) => {
          written = ok
          if (ok) this.confirmDelivered(s, added)
          else this.forgetDelivered(s, acpSessionId, added)
        },
      })
    } catch {
      return false
    }
    steered.add(id)
    if (steered.size > MAX_STEER_IDS) steered.delete(steered.values().next().value!)
    if (written !== false) added = this.noteDelivered(s, acpSessionId, [id], written === true)
    pending.catch(() => this.forgetDelivered(s, acpSessionId, added))
    ;(turn.awaitingDelivery ??= new Set()).add(id)
    ;(turn.handOverDue ??= new Set()).add(id)
    turn.watchPrompt(pending, id)
    this.handOver(s, turn)
    return true
  }

  /**
   * /btw sent with "send now": asked at once on a fork; the answer joins the running reply between
   * blocks as soon as it comes. If the turn ends first, OpenCode's delivery of the message shows it.
   */
  private steerSideQuestion(s: BridgeSession, turn: ActiveTurn, id: string, question: string): boolean {
    if (s.sideAnswers?.has(id)) return true
    if (!s.proc || s.proc.isClosed || !s.acpSessionId) return false
    const entry: SideAnswer = {
      question,
      answer: question ? this.askSide(s, question) : Promise.resolve(SIDE_USAGE_TEXT),
      shown: false,
    }
    const answers = (s.sideAnswers ??= new Map())
    answers.set(id, entry)
    if (answers.size > MAX_STEER_IDS) answers.delete(answers.keys().next().value!)
    void entry.answer.then((answer) => {
      if (entry.shown || s.activeTurn !== turn) return
      this.addNote(turn, sideAnswerText(question, answer, true), () => {
        entry.shown = true
      })
    })
    return true
  }

  /**
   * /bg with "send now": the commands agy waits on keep running, but nothing waits for them any
   * more. agy is told so in a prompt (it ends the running one at once; probed), their cards close,
   * and OpenCode's turn ends now with a note. agy's follow-up when they end comes as a wake-up.
   */
  private moveToBackground(s: BridgeSession, turn: ActiveTurn, id: string): boolean {
    if (s.sideAnswers?.has(id)) return true
    const answers = (s.sideAnswers ??= new Map())
    const remember = (entry: SideAnswer) => {
      answers.set(id, entry)
      if (answers.size > MAX_STEER_IDS) answers.delete(answers.keys().next().value!)
    }
    // A step waiting on OpenCode (a relayed tool, a steered message's delivery): ending the turn now
    // would lose the note and the step. OpenCode delivers the message as usual instead.
    if (!turn.controller) return false
    const waited = [...(s.commands?.values() ?? [])].filter((c) => !c.background && turn.activeNativeTools.has(c.id))
    const proc = s.proc
    if (!waited.length || !turn.promptSent || turn.promptSettled || turn.compacting || !proc || proc.isClosed || !s.acpSessionId) {
      const entry: SideAnswer = { question: "", answer: Promise.resolve(NOTHING_TO_MOVE_TEXT), shown: false }
      remember(entry)
      this.addNote(turn, NOTHING_TO_MOVE_TEXT, () => {
        entry.shown = true
      })
      return true
    }
    for (const command of waited) command.background = true
    this.publishCommands(s)
    // agy takes the prompt at once; nothing was cancelled, so nothing needs to settle first.
    s.settlingPrompt = undefined
    // Not quiet: agy is free now, and whatever it says or does next is the user's to see (a wake-up).
    this.sendQuietPrompt(s, backgroundPromptText(waited), waited.map((c) => c.id), false)
    const note = movedNotice(waited)
    remember({ question: "", answer: Promise.resolve(note), shown: true })
    clearTimeout(turn.steerAttachTimer)
    this.closeOpenBlocks(turn)
    for (const command of waited) {
      this.settleNativeTool(turn, command.id, { status: "background", message: "Moved to the background. It shows in Running now until it ends." })
    }
    // What agy was waiting with (a schedule timer, a status check) is no longer this turn's.
    for (const toolCallId of [...turn.activeNativeTools.keys()]) {
      this.settleNativeTool(turn, toolCallId, { status: "left", message: "Antigravity stopped waiting here: the command moved to the background." })
    }
    this.finishTurnCleanStop(s, turn, note, "background", "note")
    this.notifyChanged(s.sessionID)
    return true
  }

  /**
   * Watches a running turn for silence: after `silenceNoticeMs` without output from agy (and not
   * waiting on the user or on OpenCode), the reply gets one notice saying what runs and what the
   * user can do. Nothing is stopped. The next notice needs agy to have spoken since.
   */
  private armWatchdog(s: BridgeSession, turn: ActiveTurn, delay = this.silenceNoticeMs): void {
    clearTimeout(turn.watchdog)
    turn.watchdog = setTimeout(() => this.checkSilence(s, turn), Math.max(1, delay))
    turn.watchdog.unref?.()
  }

  private checkSilence(s: BridgeSession, turn: ActiveTurn): void {
    turn.watchdog = undefined
    if (s.activeTurn !== turn || turn.promptSettled || turn.abortedOnApiError || this.disposed) return
    const last = s.lastOutputAt ?? Date.now()
    const silentMs = Date.now() - last
    if (silentMs < this.silenceNoticeMs) return this.armWatchdog(s, turn, this.silenceNoticeMs - silentMs)
    const waitingOnUser = (s.approvalsWaiting ?? 0) > 0 || turn.dispatchedCallIds.size > 0 ||
      [...turn.pendingMcpCalls.values()].some((c) => c.userQuestion || c.emittedToOpenCode)
    if (!waitingOnUser && turn.noticedSilence !== last) {
      turn.noticedSilence = last
      // Shown now: a block agy left open would hold it back for as long as agy stays silent.
      this.closeOpenBlocks(turn)
      this.addNote(turn, silenceNotice([...(s.commands?.values() ?? [])], silentMs))
    }
    this.armWatchdog(s, turn)
  }

  /**
   * A side question (/btw) answered on a fork of the chat's live agy session: same process, the
   * shared history, and the main session, its prompt and its commands untouched (probed). The fork
   * is told what it can't see (what runs right now), refused every approval, and closed after.
   */
  private async askSide(s: BridgeSession, question: string): Promise<string> {
    const proc = s.proc
    const main = s.acpSessionId
    if (!proc || proc.isClosed || !main || s.resetLock) return SIDE_NOT_RUNNING_TEXT
    const running = [...(s.commands?.values() ?? [])]
    const silentMs = s.activeTurn && s.lastOutputAt !== undefined ? Date.now() - s.lastOutputAt : undefined
    const collected = { text: "" }
    let fork: string | undefined
    try {
      const res = await proc.forkSession({ sessionId: main, cwd: s.cwd })
      if (!res?.sessionId) throw new Error("agy returned no forked session")
      fork = String(res.sessionId)
      ;(s.sideSessions ??= new Map()).set(fork, collected)
      // The fork may inherit Auto mode: in Ask mode it asks before any command or edit, and the
      // plugin refuses whatever a fork asks.
      await proc.setMode(fork, "default")
      if (s.lastModelId) await proc.setModel(fork, s.lastModelId).catch(() => {})
      await proc.prompt(fork, [{ type: "text", text: sidePromptText(question, running, silentMs) }], { timeoutMs: this.sideQuestionMs })
      return collected.text.trim() || "Antigravity gave no answer."
    } catch (err) {
      return collected.text.trim() || `Couldn't ask Antigravity: ${redactedErrorMessage(err)}`
    } finally {
      if (fork !== undefined) {
        const closing = fork
        // Still the fork's until agy has closed it: its late output and requests stay out of the chat.
        void proc.closeSession(closing).catch(() => {}).finally(() => s.sideSessions?.delete(closing))
      }
    }
  }

  /**
   * /btw and /bg in a request: the plugin answers them, agy never gets them. Undefined when the
   * request has none; else the request without them, the answers to show, and whether nothing
   * else is in it (then the answers are the whole reply and agy's turn is not involved).
   */
  private takeLocalCommands(
    s: BridgeSession,
    options: LanguageModelV3CallOptions,
  ): { readonly prompt: LanguageModelV3CallOptions["prompt"]; readonly answers: SideNote[]; readonly only: boolean } | undefined {
    const prompt = options.prompt
    const isLocal = (m: (typeof prompt)[number]) => m.role === "user" && isLocalCommand(plainMessageText(m))
    const boundary = prompt.findLastIndex((m) => m.role === "assistant" || m.role === "tool" || isCheckpointMessage(m))
    const tail = prompt.slice(boundary + 1)
    const turn = s.activeTurn
    // Side answers a step of this turn was asked for and didn't get to show (see appendNotes).
    const due = turn?.sideDue?.splice(0) ?? []
    if (!tail.some(isLocal) && !due.length) return undefined
    const cleaned = prompt.filter((m, i) => i <= boundary || !isLocal(m))
    // A step of a running turn (tool results, a steered message's delivery) goes on either way.
    const continuation = !!turn && !turn.controller &&
      (extractToolResultsFromPrompt(cleaned, turn.dispatchedCallIds).size > 0 || this.toolCallsEnded(turn) || this.continuesSteeredTurn(turn, { ...options, prompt: cleaned }))
    const answers: SideNote[] = due.map((side) => ({ question: side.question, answer: side.answer, side }))
    for (const message of tail) {
      if (!isLocal(message)) continue
      const id = (message.providerOptions as any)?.antigravityAcp?.messageId
      const taken = typeof id === "string" ? s.sideAnswers?.get(id) : undefined
      if (taken) {
        // Taken with "send now": the running turn shows it as soon as it comes, or its reply's end
        // waits for it; otherwise here, unless it was shown.
        if (continuation) {
          if (!taken.shown) answers.push({ question: taken.question, answer: taken.answer, side: taken })
          continue
        }
        s.sideAnswers!.delete(id)
        if (taken.shown) continue
        taken.shown = true
        answers.push({ question: taken.question, answer: taken.answer })
        continue
      }
      const question = parseSideQuestion(plainMessageText(message))
      if (question === null) {
        const waiting = !!turn && [...(s.commands?.values() ?? [])].some((c) => !c.background && turn.activeNativeTools.has(c.id))
        answers.push({ question: "", answer: Promise.resolve(waiting ? BG_RETRY_TEXT : NOTHING_TO_MOVE_TEXT) })
      }
      else answers.push({ question, answer: question ? this.askSide(s, question) : Promise.resolve(SIDE_USAGE_TEXT) })
    }
    const others = tail.filter((m) => m.role === "user" && !isLocal(m))
    return { prompt: cleaned, answers, only: tail.some(isLocal) && others.length === 0 && !continuation }
  }

  /** The plugin's own reply (side answers): not part of the conversation, never seen by agy. */
  private createSideReplyStream(answers: ReadonlyArray<{ readonly question: string; readonly answer: Promise<string> }>): ReadableStream<LanguageModelV3StreamPart> {
    const meta = { providerMetadata: { [this.profileId]: { localStatus: true } } }
    return new ReadableStream<LanguageModelV3StreamPart>({
      start: async (controller) => {
        controller.enqueue({ type: "stream-start", warnings: [] })
        const quote = answers.length > 1
        const texts = await Promise.all(answers.map(async (a) => sideAnswerText(a.question, await a.answer, quote && a.question !== "")))
        try {
          if (texts.length > 0) {
            controller.enqueue({ type: "text-start", id: "t_side", ...meta })
            controller.enqueue({ type: "text-delta", id: "t_side", delta: texts.join("\n\n") })
            controller.enqueue({ type: "text-end", id: "t_side", ...meta })
          }
          for (const part of stepEnd(texts.length > 0, texts.length ? "side_question" : "side_question_shown", { usage: buildUsage(), ...meta }, this.profileId)) controller.enqueue(part)
          controller.close()
        } catch {
          // Cancelled while waiting: nobody reads it any more.
        }
      },
    })
  }

  /**
   * Adds side answers to a reply, before its finish (one still out after a bound says so instead of
   * holding the reply). One the running turn shows itself waits for the turn's end, not for a step's.
   * A reply that was stopped or failed waits for none: only an answer already there is shown.
   */
  private appendNotes(
    s: BridgeSession,
    source: ReadableStream<LanguageModelV3StreamPart>,
    answers: SideNote[],
    signal?: AbortSignal,
  ): ReadableStream<LanguageModelV3StreamPart> {
    const reader = source.getReader()
    const turn = s.activeTurn
    const meta = { providerMetadata: { [this.profileId]: { acp: true, pluginNote: true } } }
    let n = 0
    return new ReadableStream<LanguageModelV3StreamPart>({
      pull: async (controller) => {
        const { done, value } = await reader.read()
        // Before the reply's end, however it ends (a finish, an error, or none).
        if (done || value.type === "finish" || value.type === "error") {
          for (const a of answers.splice(0)) {
            if (a.side?.shown) continue
            if (a.side && turn && s.activeTurn === turn) {
              ;(turn.sideDue ??= []).push(a.side)
              continue
            }
            const ended = signal?.aborted || value?.type === "error" || (value?.type === "finish" && value.finishReason.raw === "cancelled")
            let late: ReturnType<typeof setTimeout> | undefined
            let stop: (() => void) | undefined
            const text = await Promise.race([
              a.answer,
              new Promise<string | undefined>((resolve) => {
                stop = () => resolve(undefined)
                signal?.addEventListener("abort", stop, { once: true })
                late = ended
                  ? setTimeout(stop, 0)
                  : setTimeout(() => resolve("Antigravity hasn't answered this side question yet. Ask again in a moment."), SIDE_APPEND_WAIT_MS)
              }),
            ])
            clearTimeout(late)
            if (stop) signal?.removeEventListener("abort", stop)
            if (text === undefined) continue
            if (a.side) a.side.shown = true
            const id = `n_side_${++n}`
            controller.enqueue({ type: "text-start", id, ...meta })
            controller.enqueue({ type: "text-delta", id, delta: sideAnswerText(a.question, text, a.question !== "") })
            controller.enqueue({ type: "text-end", id, ...meta })
          }
        }
        if (done) controller.close()
        else controller.enqueue(value)
      },
      cancel: (reason) => reader.cancel(reason),
    })
  }

  /**
   * OpenCode's run finished: a turn it left detached (after a tool-call or hand-over step) gets no
   * further request, so agy is stopped rather than left running unseen. Not while a steered
   * message agy has is still to be delivered (e.g. switched to "queue"): that request continues
   * the turn, and the attach bound still applies.
   */
  async endDetachedTurn(sessionID: string): Promise<void> {
    const turn = this.sessions.get(sessionID)?.activeTurn
    if (!turn || turn.controller || turn.awaitingDelivery?.size) return
    await this.handleInterrupt(sessionID, "OpenCode finished without continuing the Antigravity turn.")
  }

  /**
   * A message sent into the running turn that only OpenCode can hand over (it has files, or agy is
   * compacting): the step ends at its next good moment, and OpenCode's next request brings it
   * (see admitNewInput).
   */
  requestDelivery(sessionID: string, id: string): void {
    const s = this.sessions.get(sessionID)
    const turn = s?.activeTurn
    if (!s || !turn || !id || isEphemeralSession(sessionID) || turn.promptSettled || turn.abortedOnApiError) return
    // This turn's own message, or one OpenCode delivered already (its event came late).
    if (id === turn.userMessageId || s.steeredMessages?.has(id) || turn.deliveredSteers?.has(id)) return
    ;(turn.awaitingDelivery ??= new Set()).add(id)
    ;(turn.handOverDue ??= new Set()).add(id)
    this.handOver(s, turn)
  }

  /** The steered message was taken out of OpenCode's inbox: it won't be delivered (agy keeps it). */
  cancelSteer(sessionID: string, id: string): void {
    const turn = this.sessions.get(sessionID)?.activeTurn
    turn?.awaitingDelivery?.delete(id)
    turn?.handOverDue?.delete(id)
  }

  /**
   * The steered message's delivery changed. Queued, OpenCode delivers it after this run (that
   * request continues the turn if it still runs), so no step ends for it; agy keeps it either way.
   */
  steerDeliveryChanged(sessionID: string, id: string, delivery: string): void {
    const s = this.sessions.get(sessionID)
    const turn = s?.activeTurn
    if (!s || !turn) return
    if (!turn.awaitingDelivery?.has(id)) {
      if (delivery === "steer") this.requestDelivery(sessionID, id)
      return
    }
    if (delivery === "queue") {
      turn.handOverDue?.delete(id)
      // Not with agy yet (see requestDelivery): it gets its own turn.
      if (!s.steeredMessages?.has(id)) turn.awaitingDelivery.delete(id)
    } else if (delivery === "steer") {
      ;(turn.handOverDue ??= new Set()).add(id)
      this.handOver(s, turn)
    }
  }

  /**
   * Ends the current step for steered messages at its first safe boundary: no tool call open in
   * it (never between a tool's call and its result), no relayed call about to end it anyway. No
   * deadline: the turn's end delivers the message otherwise (agy has one without files already).
   */
  private handOver(s: BridgeSession, turn: ActiveTurn): void {
    if (!turn.handOverDue?.size || s.activeTurn !== turn) return
    turn.retryHandOver ??= () => this.handOver(s, turn)
    if (!turn.controller) return
    if (turn.compacting || turn.promptSettled || turn.abortedOnApiError) return
    if (turn.activeNativeTools.size || turn.pendingMcpCalls.size || turn.dispatchedCallIds.size) return
    // A step that showed nothing yet isn't ended: it would leave an empty reply (see stepEnd).
    if (!turn.stepShown) return
    turn.handOverDue.clear()
    this.closeOpenBlocks(turn)
    const rest = { usage: buildUsage(), providerMetadata: { [this.profileId]: { acp: true } } }
    for (const part of stepEnd(true, "steer", rest, this.profileId)) this.emitPart(turn, part)
    turn.detachedForSteer = true
    const ctrl = this.detachController(turn)
    turn.stepAfterSteer = true
    try {
      ctrl?.close()
    } catch {}
    // OpenCode delivers the message and continues at once; a request that never comes (the
    // message was taken back) must not leave agy running unseen.
    clearTimeout(turn.steerAttachTimer)
    turn.steerAttachTimer = setTimeout(() => {
      if (s.activeTurn === turn && !turn.controller && turn.detachedForSteer) {
        void this.handleInterrupt(s.sessionID, "OpenCode did not continue the Antigravity turn in time.")
      }
    }, this.steerAttachMs)
    turn.steerAttachTimer.unref?.()
  }

  /**
   * Steered messages this request delivers: no longer awaited, and no step ends for them. They are
   * now part of this turn's request, so a retry of the turn (after an error) sends them again.
   */
  private markSteersDelivered(s: BridgeSession, turn: ActiveTurn, options: LanguageModelV3CallOptions): void {
    for (const id of userMessageIds(options)) {
      turn.awaitingDelivery?.delete(id)
      turn.handOverDue?.delete(id)
      if (s.steeredMessages?.delete(id)) (turn.deliveredSteers ??= new Set()).add(id)
    }
  }

  /**
   * Messages OpenCode delivered with a step of a running turn that agy doesn't have (sent while it
   * worked but not steered: with files, or refused): sent to agy now, in the same turn, told
   * apart by their IDs. A turn agy already ended continues with them in the same reply. While agy
   * compacts they are held: OpenCode delivers them only once, and nothing else would send them.
   */
  private admitNewInput(s: BridgeSession, turn: ActiveTurn, options: LanguageModelV3CallOptions): void {
    if (!turn.watchPrompt || turn.promptError || turn.abortedOnApiError) return
    const proc = s.proc
    const acpSessionId = s.acpSessionId
    if (!proc || proc.isClosed || !acpSessionId || s.activeTurn !== turn) return
    const prompt = options.prompt
    const tagged = (message: (typeof prompt)[number]) => {
      const id = message.role === "user" ? (message.providerOptions as any)?.antigravityAcp?.messageId : undefined
      return typeof id === "string" ? id : undefined
    }
    const own = turn.userMessageId ? prompt.findIndex((message) => tagged(message) === turn.userMessageId) : -1
    // Without the turn's own message (OpenCode folded it into a checkpoint meanwhile), what is new
    // is what follows the checkpoint, or else the last output, and agy wasn't given.
    const checkpoint = own < 0 ? prompt.findLastIndex(isCheckpointMessage) : -1
    const start = own >= 0 ? own : checkpoint >= 0 ? checkpoint : prompt.findLastIndex((m) => m.role === "assistant" || m.role === "tool")
    const fresh = prompt.slice(start + 1).filter((message) => {
      const id = tagged(message)
      return id !== undefined && (own >= 0 || !this.wasDelivered(s.sessionID, id)) && !s.steeredMessages?.has(id) && !turn.deliveredSteers?.has(id) && !isCheckpointMessage(message) &&
        !isPluginUserText(plainMessageText(message)) && !isEmptyStepNudge(message)
    })
    // OpenCode's nudge took the place of the messages the step was handed over for: they still need a boundary.
    if (turn.awaitingDelivery?.size && prompt.slice(start + 1).some((message) => message.role === "user" && isEmptyStepNudge(message))) {
      for (const id of turn.awaitingDelivery) (turn.handOverDue ??= new Set()).add(id)
      this.handOver(s, turn)
    }
    logTurnEvent("admit", { sessionID: s.sessionID, fresh: fresh.map((message) => tagged(message)!), after: prompt.length - start - 1, own: own >= 0, held: Boolean(turn.compacting) })
    if (fresh.length === 0) return
    if (turn.compacting) {
      turn.heldRequest = options
      s.heldInput = new Set(fresh.map((message) => tagged(message)!))
      return
    }
    const attachments = this.attachmentOptions(s.sessionID, proc)
    const blocks = fresh.flatMap((message) => buildThinAcpPromptBlocks([message], attachments))
    let pending: Promise<AcpPromptResult>
    const freshIds = fresh.map((message) => tagged(message)!)
    let written: boolean | undefined
    let added: string[] = []
    try {
      pending = proc.prompt(acpSessionId, blocks, {
        onWritten: (ok) => {
          written = ok
          if (ok) this.confirmDelivered(s, added)
          else this.forgetDelivered(s, acpSessionId, added)
        },
      })
    } catch {
      return
    }
    // Delivered by this request: agy has them for the rest of the turn.
    const delivered = (turn.deliveredSteers ??= new Set())
    for (const message of fresh) delivered.add(tagged(message)!)
    if (written !== false) added = this.noteDelivered(s, acpSessionId, freshIds, written === true)
    pending.catch(() => this.forgetDelivered(s, acpSessionId, added))
    if (turn.promptSettled) {
      turn.promptSettled = false
      turn.promptResult = undefined
      turn.subagents = undefined
    }
    turn.watchPrompt(pending, tagged(fresh[fresh.length - 1]))
  }

  /** OpenCode's tools this turn waits for have all ended: a request without their results (a compaction hid them) continues it. */
  private toolCallsEnded(turn: ActiveTurn): boolean {
    return turn.dispatchedCallIds.size > 0 && [...turn.dispatchedCallIds].every((id) => turn.endedCalls.has(id))
  }

  /**
   * A request delivering a message the running turn waits for continues that turn. So does whatever
   * else OpenCode asks after a hand-over (its "no visible output" message): agy is still at work.
   */
  private continuesSteeredTurn(turn: ActiveTurn, options: LanguageModelV3CallOptions): boolean {
    if (turn.controller) return false
    if (turn.detachedForSteer) return true
    if (!turn.awaitingDelivery?.size) return false
    return userMessageIds(options).some((id) => turn.awaitingDelivery!.has(id))
  }

  /** An OpenCode tool call just ended (the `execute.after` hook): kept for the turn that waits for it. */
  captureToolResult(sessionID: string, event: any): void {
    const turn = this.sessions.get(sessionID)?.activeTurn
    if (!turn?.dispatchedCallIds.has(event?.id)) return
    const { content, output } = event.result ?? {}
    const value = content ?? output
    turn.endedCalls.set(event.id, event.status === "completed"
      ? {
        isError: false,
        text: Array.isArray(content)
          ? content.map((part: any) => part?.type === "text" ? String(part.text) : part?.type === "file" && typeof part.uri === "string" ? `[Attachment URL: ${part.uri}]` : "[Attachment]").join("\n")
          : typeof value === "string" ? value : value === undefined ? "" : JSON.stringify(value),
      }
      : { text: event.error?.message || "The OpenCode tool failed.", isError: true })
  }

  /** Remembers a prompt sent in a chat (the latest few): a compaction may keep it only as text. */
  rememberPrompt(sessionID: string, prompt: RecordedPrompt): void {
    if (isEphemeralSession(sessionID)) return
    const list = (this.recordedPrompts.get(sessionID) ?? []).filter((x) => x.id !== prompt.id)
    list.push(prompt)
    this.recordedPrompts.delete(sessionID)
    this.recordedPrompts.set(sessionID, list.slice(-MAX_OWNED_TAIL))
    while (this.recordedPrompts.size > MAX_SUMMARY_TAILS) this.recordedPrompts.delete(this.recordedPrompts.keys().next().value!)
  }

  /**
   * After a handoff or catch-up carried a request: drops the chat's recorded prompts up to the last
   * one the request has as a message (`ids`), or sent before its latest checkpoint (`checkpointId`:
   * OpenCode's message IDs sort by creation, and a prompt from before the compaction is summarised
   * or folded into it). Those recorded later (queued) stay. Safe either way: a restore still needs
   * the prompts agy wasn't given to be exactly the kept entries, and `pending` to be covered.
   */
  settlePrompts(sessionID: string, ids: ReadonlySet<string>, checkpointId: string | undefined): void {
    const list = this.recordedPrompts.get(sessionID)
    if (!list) return
    const before = (id: string) => checkpointId !== undefined && id.length === checkpointId.length && id <= checkpointId
    const at = list.findLastIndex((prompt) => ids.has(prompt.id) || before(prompt.id))
    if (at >= 0) this.recordedPrompts.set(sessionID, list.slice(at + 1))
  }

  /**
   * For the compaction hook: whether agy session `owner` was given a message, with the record
   * persisted before a restart read in (the chat may not be open in this process yet).
   */
  async deliveredTo(sessionID: string, owner: string | undefined): Promise<(messageId: string) => boolean> {
    if (!owner) return () => false
    const s = this.sessions.get(sessionID)
    let record: { acpSessionId?: unknown; ids?: unknown } | undefined
    if (s) {
      await this.loadDelivered(s)
      record = s.deliveredUsers ? { acpSessionId: s.deliveredUsers.acpSessionId, ids: s.deliveredUsers.ids } : undefined
    } else if (!isEphemeralSession(sessionID)) {
      try {
        record = (await Effect.runPromise(this.ctx.storage.get(`${this.deliveredStorageKeyPrefix}${sessionID}`))) as typeof record
      } catch {}
    }
    if (!record || record.acpSessionId !== owner) return () => false
    const ids = record.ids instanceof Set ? record.ids : new Set(Array.isArray(record.ids) ? record.ids : [])
    return (messageId) => ids.has(messageId)
  }

  /**
   * The plugin gave this user message (by OpenCode message ID) to the chat's current agy session:
   * sent in a prompt agy didn't refuse. Messages another (earlier) agy session got don't count.
   */
  wasDelivered(sessionID: string, messageId: string): boolean {
    const s = this.sessions.get(sessionID)
    const delivered = s?.deliveredUsers
    return Boolean(delivered && s.acpSessionId === delivered.acpSessionId && delivered.ids.has(messageId))
  }

  /**
   * The record of messages given to agy, as persisted before a restart: merged under what this
   * process recorded since. Read once; a failed read is tried again on the next turn.
   */
  async loadDelivered(s: BridgeSession): Promise<void> {
    if (isEphemeralSession(s.sessionID)) return
    s.deliveredLoad ??= (async () => {
      let value: { acpSessionId?: unknown; ids?: unknown } | undefined
      try {
        value = (await Effect.runPromise(this.ctx.storage.get(`${this.deliveredStorageKeyPrefix}${s.sessionID}`))) as typeof value
      } catch {
        return false
      }
      s.deliveredLoadOk = true
      if (!value || typeof value.acpSessionId !== "string" || !Array.isArray(value.ids)) return true
      const acpSessionId = value.acpSessionId
      const persisted = value.ids.filter((id): id is string => typeof id === "string")
      if (!persisted.length) return true
      if (s.deliveredUsers && s.deliveredUsers.acpSessionId !== acpSessionId) return true
      const merged = new Set(persisted)
      for (const id of s.deliveredUsers?.ids ?? []) {
        merged.delete(id)
        merged.add(id)
      }
      while (merged.size > MAX_DELIVERED_USERS) merged.delete(merged.values().next().value!)
      s.deliveredUsers = { acpSessionId, ids: merged }
      return true
    })()
    if (!(await s.deliveredLoad)) s.deliveredLoad = undefined
  }

  /**
   * Persists the record (chained, so a note and the forget after it land in that order). On Linux
   * only the process holding the chat writes, as for the chat's other keys.
   */
  persistDelivered(s: BridgeSession): void {
    if (!s.deliveredUsers || isEphemeralSession(s.sessionID) || !s.deliveredLoadOk || this.sessions.get(s.sessionID) !== s) return
    const unconfirmed = s.unconfirmedDelivered
    const snapshot = { acpSessionId: s.deliveredUsers.acpSessionId, ids: [...s.deliveredUsers.ids].filter((id) => !unconfirmed?.has(id)) }
    const claim = s.hold?.ref()
    if (process.platform === "linux" && !claim) return
    const key = `${this.deliveredStorageKeyPrefix}${s.sessionID}`
    s.deliveredWrites = (s.deliveredWrites ?? Promise.resolve())
      .then(() => Effect.runPromise(this.ctx.storage.set(key, snapshot as any)))
      .catch(() => {})
      .finally(() => claim?.())
  }

  /** Records user messages as sent to agy session `acpSessionId` (see wasDelivered). */
  /**
   * Returns the IDs this call newly recorded: a prompt confirms or forgets only those, so a retry
   * of a message agy already had can't undo the earlier record.
   */
  noteDelivered(s: BridgeSession, acpSessionId: string, ids: Iterable<string>, persist = true): string[] {
    if (s.deliveredUsers?.acpSessionId !== acpSessionId) {
      s.deliveredUsers = { acpSessionId, ids: new Set() }
      s.unconfirmedDelivered = undefined
    }
    const set = s.deliveredUsers.ids
    const added: string[] = []
    for (const id of ids) {
      if (!set.has(id)) added.push(id)
      set.delete(id)
      set.add(id)
    }
    while (set.size > MAX_DELIVERED_USERS) set.delete(set.values().next().value!)
    if (persist) this.persistDelivered(s)
    else for (const id of added) (s.unconfirmedDelivered ??= new Set()).add(id)
    return added
  }

  /** A prompt agy refused, or that failed: its messages were not received after all. */
  private forgetDelivered(s: BridgeSession, acpSessionId: string, ids: Iterable<string>): void {
    // A later agy session may have been sent the same messages since: its record stays.
    if (s.deliveredUsers?.acpSessionId !== acpSessionId) return
    for (const id of ids) {
      s.deliveredUsers.ids.delete(id)
      s.unconfirmedDelivered?.delete(id)
    }
    this.persistDelivered(s)
  }

  /** agy's stdin took the prompt carrying `ids`: they go on the disk too. */
  confirmDelivered(s: BridgeSession, ids: Iterable<string>): void {
    for (const id of ids) s.unconfirmedDelivered?.delete(id)
    this.persistDelivered(s)
  }

  /**
   * Compaction hook: records a summary this profile made as agy's own, for agy session
   * `acpSessionId`, with the user messages since agy's last reply (`tail`, kept in memory only: the
   * request after a compaction comes at once) and those agy wasn't given (`pending`). Whether the
   * checkpoint is agy's own is settled when it comes back (restoreOwnedCheckpoint). Harmless for
   * summaries OpenCode precomputes and never applies.
   */
  async rememberOwnedSummary(sessionID: string, summary: string, acpSessionId: string, pending: readonly string[], tail: readonly any[]): Promise<void> {
    if (isEphemeralSession(sessionID) || tail.length > MAX_OWNED_TAIL || pending.length > MAX_OWNED_TAIL) return
    const hash = ownedSummaryHash(summary)
    const key = `${sessionID}\u0000${hash}`
    this.summaryTails.delete(key)
    if (tail.length) this.summaryTails.set(key, tail.map((message) => ({ ...message })))
    while (this.summaryTails.size > MAX_SUMMARY_TAILS) this.summaryTails.delete(this.summaryTails.keys().next().value!)
    const records = (await this.ownedSummaries(sessionID)).filter((record) => record.hash !== hash)
    const persistedTail: { id: string; role: "user"; text: string }[] = []
    let tailChars = 0
    let canPersistTail = tail.length > 0
    for (const m of tail) {
      const id = messageIdOf(m)
      const parts = Array.isArray(m?.content) ? m.content : []
      const hasAttachment = parts.some((p: any) => p && p.type !== "text")
      if (!id || m?.role !== "user" || hasAttachment) {
        canPersistTail = false
        break
      }
      const text = parts.map((p: any) => (typeof p?.text === "string" ? p.text : "")).join("")
      tailChars += text.length
      if (tailChars > 16_000) {
        canPersistTail = false
        break
      }
      persistedTail.push({ id: String(id), role: "user", text })
    }
    records.push({
      hash,
      acpSessionId,
      ...(pending.length ? { pending: [...pending] } : {}),
      ...(tail.length ? { tail: tail.map((m) => String(messageIdOf(m))) } : {}),
      ...(canPersistTail ? { tailMessages: persistedTail } : {}),
    })
    try {
      await Effect.runPromise(this.ctx.storage.set(`${this.ownedStorageKeyPrefix}${sessionID}`, records.slice(-MAX_OWNED_SUMMARIES) as any))
    } catch {}
  }

  private async ownedSummaries(sessionID: string): Promise<OwnedSummary[]> {
    try {
      const value = await Effect.runPromise(this.ctx.storage.get(`${this.ownedStorageKeyPrefix}${sessionID}`))
      if (!Array.isArray(value)) return []
      return value.flatMap((x: any) => x && typeof x.hash === "string" && typeof x.acpSessionId === "string" && x.acpSessionId
        ? [{
            hash: x.hash,
            acpSessionId: x.acpSessionId,
            ...(Array.isArray(x.pending) ? { pending: x.pending.filter((id: unknown) => typeof id === "string") } : {}),
            ...(Array.isArray(x.tail) ? { tail: x.tail.filter((id: unknown) => typeof id === "string") } : {}),
            ...(Array.isArray(x.tailMessages)
              ? {
                  tailMessages: x.tailMessages.flatMap((m: any) =>
                    m && typeof m.id === "string" && m.role === "user" && typeof m.text === "string"
                      ? [{ id: m.id, role: "user" as const, text: m.text }]
                      : [],
                  ),
                }
              : {}),
          }]
        : [])
    } catch {
      return []
    }
  }

  /**
   * Context hook: the latest checkpoint carries no ownership of this plugin, but this profile
   * recorded its summary as agy's own: give it that ownership. The user messages since agy's last
   * reply, which OpenCode folded into the checkpoint as text, are put back after it, so the turn
   * gives agy what it hasn't had, as without the compaction. When some of them are neither after
   * the checkpoint nor known (a plugin reload in between), it stays foreign: a handoff.
   */
  async restoreOwnedCheckpoint(sessionID: string, messages: any[]): Promise<void> {
    const index = messages.findLastIndex(isCheckpointMessage)
    if (index < 0) return
    const checkpoint = messages[index]
    if (checkpoint.metadata?.[AGY_COMPACTION_METADATA_KEY]) return
    const summary = checkpointSummaryText(checkpoint)
    const hash = ownedSummaryHash(summary)
    const record = (await this.ownedSummaries(sessionID)).findLast((x) => x.hash === hash)
    if (!record) return
    const rest = messages.slice(index + 1).filter((message) => message?.role === "user" || message?.role === "assistant")
    const tailIds = record.tail ?? []
    const kept =
      this.summaryTails.get(`${sessionID}\u0000${hash}`) ??
      record.tailMessages?.map((m) => ({
        id: m.id,
        role: m.role,
        content: [{ type: "text", text: m.text }],
      }))
    // A real reply of agy's after the checkpoint (not a notice, nor its output for a slash command
    // or a wake-up: skipNonReply, the delivery walk's rule).
    const agyAnswered = messages.some((message, i) =>
      i > index && message?.role === "assistant" && hasAcpMarkerFor(message, this.profileId) && skipNonReply(messages, i) === undefined)
    // OpenCode kept recent messages verbatim from keepID, which the summary request never had: the
    // recorded tail is stale (an old message already answered there). What is still to be answered
    // is the prompts agy wasn't given, checked against the kept stretch's text; else a handoff.
    const keepID = typeof checkpoint.metadata?.keepID === "string" ? checkpoint.metadata.keepID : undefined
    if (!agyAnswered && keepID !== undefined && !tailIds.includes(keepID)) {
      const after = new Set(rest.map(messageIdOf).filter((id): id is string => id !== undefined))
      const tail = keptTailFromPrompts(checkpointRecent(checkpoint), this.recordedPrompts.get(sessionID) ?? [], record.pending ?? [], (id) => this.wasDelivered(sessionID, id), after)
      if (!tail) return
      // The folded messages come before anything sent since the compaction.
      messages.splice(index + 1, 0, ...tail)
      messages[index] = {
        ...checkpoint,
        metadata: {
          ...checkpoint.metadata,
          [AGY_COMPACTION_METADATA_KEY]: { profileId: this.profileId, acpSessionId: record.acpSessionId, checkpointId: checkpoint.id ?? `summary-${hash}` },
        },
      }
      return
    }
    const missing = tailIds.filter((id) => !rest.some((message) => messageIdOf(message) === id))
    if (!agyAnswered && missing.length > 0) {
      // Right after the compaction, or with only the plugin's notices and newer messages after it
      // (a usage-limit notice, say): the tail goes back right after the checkpoint, and the turn
      // gives agy what it hasn't had. Not without the tail's messages (a plugin reload with a tail
      // that couldn't be kept): then it stays foreign, a handoff.
      if (kept?.length !== tailIds.length) return
      // Another model answered after the checkpoint: not agy's to continue.
      if (rest.some((message) => message.role === "assistant" && !isLocalStatusMessage(message) && !hasAcpMarkerFor(message, this.profileId))) return
      // The whole tail, in its order, right after the checkpoint: a tail message that is still
      // there moves along (as OpenCode has it), a folded one comes back from the record.
      const inTail = new Set(tailIds)
      const present = new Map<string, any>()
      for (let i = messages.length - 1; i > index; i--) {
        const id = messageIdOf(messages[i])
        if (messages[i]?.role === "user" && id !== undefined && inTail.has(id)) {
          present.set(id, messages[i])
          messages.splice(i, 1)
        }
      }
      messages.splice(index + 1, 0, ...kept.map((message) => present.get(String(messageIdOf(message))) ?? { ...message }))
    }
    messages[index] = {
      ...checkpoint,
      metadata: {
        ...checkpoint.metadata,
        [AGY_COMPACTION_METADATA_KEY]: { profileId: this.profileId, acpSessionId: record.acpSessionId, checkpointId: checkpoint.id ?? `summary-${hash}` },
      },
    }
  }

  /**
   * What OpenCode compacted the chat for (a wake-up, a subagent's result) is folded into the
   * checkpoint, and agy was then sent the whole checkpoint as its message. Put back after it, agy gets
   * just that. A wake-up or /btw alone is that request again: the plugin answers it and sends agy
   * nothing (agy compacts with the next message). Messages only when they are known for certain.
   */
  restoreFoldedTail(sessionID: string, messages: any[]): void {
    const checkpoint = messages.findLast((message) => message?.role !== "system")
    if (!checkpoint || !isCheckpointMessage(checkpoint)) return
    const prompts = this.recordedPrompts.get(sessionID) ?? []
    const plugin = foldedPluginMessages(checkpoint, prompts)
    if (plugin.length) return void messages.push(...plugin.map(({ id, text }) => ({ ...(id === undefined ? {} : { id }), role: "user", content: [{ type: "text", text }] })))
    if (checkpoint.metadata?.[AGY_COMPACTION_METADATA_KEY]?.profileId !== this.profileId) return
    messages.push(...keptTailFromPrompts(checkpointRecent(checkpoint), prompts, [], (id) => this.wasDelivered(sessionID, id)) ?? [])
  }

  /**
   * The agy session a checkpoint made now belongs to (read only: the compaction hook has no side
   * effects). After a plugin reload the chat's session is not restored yet: its persisted mapping
   * names it.
   */
  async checkpointOwner(sessionID: string): Promise<string | undefined> {
    return this.sessions.get(sessionID)?.acpSessionId ?? (await this.runStorageGet(sessionID))
  }

  /** The own checkpoint agy was last asked to compact for in this chat. */
  private async compactedCheckpoint(s: BridgeSession): Promise<string | undefined> {
    if (s.compactedCheckpoint === undefined) {
      try {
        const value = await Effect.runPromise(this.ctx.storage.get(`${this.compactedStorageKeyPrefix}${s.sessionID}`))
        s.compactedCheckpoint ??= typeof value === "string" ? value : ""
      } catch {
        return undefined
      }
    }
    return s.compactedCheckpoint
  }

  /**
   * OpenCode applied a checkpoint this profile made for the turn's agy session: agy compacts
   * with its own `/compact`, as a prompt of its own before the user's (agy is idle here). Asked
   * once per checkpoint, whatever the outcome (no paid retries); bounded, after which the user's
   * message goes anyway. Stop and Reset end the turn, and with it the wait.
   */
  private async compactForCheckpoint(s: BridgeSession, turn: ActiveTurn, proc: AcpProcess, acpSessionId: string, checkpoint: string): Promise<void> {
    s.compactedCheckpoint = checkpoint
    const claim = s.hold?.ref()
    if (process.platform !== "linux" || claim) {
      void Effect.runPromise(this.ctx.storage.set(`${this.compactedStorageKeyPrefix}${s.sessionID}`, checkpoint))
        .catch(() => {})
        .finally(() => claim?.())
    }
    turn.compacting = true
    this.emitProgress(turn, "Compacting context…")
    const pending = proc.prompt(acpSessionId, [{ type: "text", text: "/compact" }])
    const tracked: Promise<void> = pending.then(
      () => { if (s.settlingPrompt === tracked) s.settlingPrompt = undefined },
      () => { if (s.settlingPrompt === tracked) s.settlingPrompt = undefined },
    )
    s.settlingPrompt = tracked
    let timer: ReturnType<typeof setTimeout> | undefined
    const outcome = await Promise.race([
      pending.then((res) => (res?.stopReason === "end_turn" ? "compacted" : "failed"), () => "failed"),
      new Promise<"timeout">((resolve) => {
        timer = setTimeout(() => resolve("timeout"), this.compactionWaitMs)
        timer.unref?.()
      }),
    ])
    clearTimeout(timer)
    turn.compacting = false
    if (s.activeTurn !== turn) return
    this.emitProgress(turn, outcome === "compacted"
      ? "Context compacted"
      : outcome === "timeout"
        ? "agy's compaction is taking too long; continuing with your message."
        : "agy could not compact the context; continuing with your message.")
  }

  /** Recorded only once the handoff turn's prompt succeeded, so a failed handoff retries. */
  private markCheckpointHandled(sessionID: string, checkpointId: string): void {
    let seen = this.handledCheckpoints.get(sessionID)
    if (!seen) {
      seen = new Set()
      this.handledCheckpoints.set(sessionID, seen)
    }
    seen.add(checkpointId)
  }

  /** The foreign checkpoint this request must hand off for (annotated by its context hook). */
  private checkpointNeedingHandoff(sessionID: string, prompt: LanguageModelV3CallOptions["prompt"]): string | undefined {
    const id = findForeignCheckpointAnnotation(prompt)
    return id !== undefined && !this.handledCheckpoints.get(sessionID)?.has(id) ? id : undefined
  }

  /**
   * How attachments reach agy: embedded text resources when agy supports them, otherwise
   * files saved under the temp folder (content-addressed) and referenced by agy's path.
   */
  attachmentOptions(sessionID: string, proc: AcpProcess): AttachmentOptions {
    return {
      embeddedContext: proc.promptCapabilities?.embeddedContext === true,
      save: (bytes, _mediaType, filename) => proc.toAgyPath(saveSessionAttachment(sessionID, bytes, filename)),
    }
  }

  /** Directory of an OpenCode session, or the plugin's default when it can't be read. */
  /**
   * Whether the chat is a subagent's (OpenCode gave it a parent). Its parent counts it finished
   * when a turn ends: such a turn stays open while agy's commands run, nothing wakes it later, and
   * Stop ends its commands too. Undefined when OpenCode couldn't say.
   */
  async lookupSubagent(sessionID: string): Promise<boolean | undefined> {
    try {
      const info = await Effect.runPromise(this.ctx.session.get({ sessionID: sessionID as any }))
      const parent = (info as any)?.parentID
      return typeof parent === "string" && parent.length > 0
    } catch {
      return undefined
    }
  }

  async resolveSessionDirectory(sessionID: string): Promise<string> {
    const existing = this.sessions.get(sessionID)
    try {
      const info = await Effect.runPromise(this.ctx.session.get({ sessionID: sessionID as any }))
      const dir = (info as any)?.location?.directory ?? (info as any)?.directory
      if (typeof dir === "string" && dir.length > 0) return dir
    } catch {}
    return existing?.cwd ?? this.defaultCwd
  }

  /** Runs `cleanup` once the wrapped stream ends, errors or is cancelled. */
  private cleanupAfterStream(
    stream: ReadableStream<LanguageModelV3StreamPart>,
    cleanup: () => Promise<void> | void,
  ): ReadableStream<LanguageModelV3StreamPart> {
    let ran = false
    const run = () => {
      if (ran) return
      ran = true
      void Promise.resolve()
        .then(cleanup)
        .catch(() => {})
    }
    const reader = stream.getReader()
    return new ReadableStream<LanguageModelV3StreamPart>({
      async pull(controller) {
        try {
          const { done, value } = await reader.read()
          if (done) {
            controller.close()
            run()
            return
          }
          controller.enqueue(value)
        } catch (err) {
          controller.error(err)
          run()
        }
      },
      cancel(reason) {
        run()
        return reader.cancel(reason)
      },
    })
  }

  createLanguageModel(modelID: string): LanguageModelV3 {
    const bridge = this
    const model: LanguageModelV3 = {
      specificationVersion: "v3",
      provider: bridge.profileId,
      modelId: modelID,
      supportedUrls: {},
      async doGenerate(options: LanguageModelV3CallOptions) {
        const { stream } = await this.doStream(options)
        const reader = stream.getReader()
        const texts: string[] = []
        const reasonings: string[] = []
        let finishReason: LanguageModelV3FinishReason = { unified: "stop", raw: "stop" }
        let usage: LanguageModelV3Usage = buildUsage()

        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          if (value.type === "text-delta") texts.push(value.delta)
          else if (value.type === "reasoning-delta") reasonings.push(value.delta)
          else if (value.type === "finish") {
            finishReason = value.finishReason
            usage = value.usage
          } else if (value.type === "error") {
            throw value.error
          }
        }
        const content: any[] = []
        if (reasonings.length > 0) content.push({ type: "reasoning", text: reasonings.join("") })
        if (texts.length > 0) content.push({ type: "text", text: texts.join("") })
        return {
          content,
          finishReason,
          usage,
          warnings: [],
        }
      },
      async doStream(options: LanguageModelV3CallOptions) {
        options.abortSignal?.throwIfAborted()
        if (bridge.disposed) {
          return {
            stream: bridge.createImmediateTextStream(
              "Antigravity ACP plugin was disabled or reloaded. Send a new message to continue.",
              "plugin_disposed",
            ),
          }
        }
        const hdrs = options.headers ?? {}
        const sessionID = String(hdrs["x-opencode-session-id"] ?? "__default__")
        const variant = String(hdrs["x-opencode-variant"] ?? "") || undefined
        const requestKind = String(hdrs["x-opencode-request-kind"] ?? "") || "primary"

        // OpenCode's own housekeeping requests never run inside (or interrupt) the
        // thread's agy session.
        if (requestKind === "compaction") {
          // Normally answered by the `compaction` hook in index.ts; this is the fallback.
          // agy keeps the full context in its own session; a model call here would
          // only re-read it. Answer with a template-shaped digest (OpenCode validates
          // the section headings) that other models can use after a handoff.
          return {
            stream: bridge.createImmediateTextStream(
              buildCompactionSummary(options.prompt as any[], { dropLastUser: true }),
              "compaction_local",
              "digest",
            ),
          }
        }
        if (requestKind === "title") {
          return { stream: bridge.createImmediateTextStream(deriveTitleFromPrompt(options.prompt), "title_local") }
        }
        if (requestKind === "generate" && !sessionID.includes(EPHEMERAL_SESSION_MARK)) {
          // One-off generation: a throwaway agy session (no OpenCode tools), deleted
          // when its stream ends.
          // Random suffix: a stale temp key left by an interrupted cleanup is never reused.
          const tempId = `${sessionID}${EPHEMERAL_SESSION_MARK}${randomUUID()}`
          const temp = bridge.getOrCreateSession(tempId)
          temp.codeModeEnabled = false
          // Read-only: a one-off generation must not edit files or auto-approve tools.
          temp.mode = "plan"
          // The temp ID has no OpenCode session record, so take the parent's directory.
          temp.cwd = await bridge.resolveSessionDirectory(sessionID)
          let res: Awaited<ReturnType<typeof this.doStream>>
          try {
            res = await this.doStream({
              ...options,
              headers: { ...hdrs, "x-opencode-session-id": tempId },
            })
          } catch (err) {
            await bridge.deleteSession(tempId).catch(() => {})
            throw err
          }
          return { ...res, stream: bridge.cleanupAfterStream(res.stream, () => bridge.deleteSession(tempId)) }
        }

        const s = bridge.getOrCreateSession(sessionID, true)
        // Asked once per chat (a session's parent never changes); unanswered, asked again next time.
        if (s.subagent === undefined && !isEphemeralSession(sessionID)) s.subagent = await bridge.lookupSubagent(sessionID)

        // A wake-up that came with the user's own message: that message is the turn (agy's report
        // opens its reply); the wake-up text is never agy's input.
        // Only the wake-ups after the last reply: earlier ones mark agy's reports in the history as
        // reports (isWakeReport), not replies.
        if (wakeTail(options.prompt, s.answeredMessages) === "mixed") {
          const boundary = options.prompt.findLastIndex((m) => m.role === "assistant" || m.role === "tool" || isCheckpointMessage(m))
          options = { ...options, prompt: options.prompt.filter((m, i) => i <= boundary || !isWakeMessage(m)) }
        }

        // /btw and /bg are answered by the plugin and never reach agy's conversation.
        const local = bridge.takeLocalCommands(s, options)
        if (local) {
          if (local.only) return { stream: bridge.createSideReplyStream(local.answers) }
          const inner = await this.doStream({ ...options, prompt: local.prompt })
          return local.answers.length > 0 ? { ...inner, stream: bridge.appendNotes(s, inner.stream, local.answers, options.abortSignal) } : inner
        }

        // Check if this is an OpenCode tool-result continuation step for an active ACP turn
        const existingTurn = s.activeTurn
        logTurnEvent("request", {
          sessionID,
          tail: options.prompt.slice(-6).map((m) => m.role === "user" ? `user:${messageIdOf(m) ?? "?"}` : m.role),
          turn: existingTurn ? { own: existingTurn.userMessageId ?? null, settled: existingTurn.promptSettled, calls: existingTurn.dispatchedCallIds.size } : null,
        })
        if (existingTurn && existingTurn.dispatchedCallIds.size > 0) {
          const matchedResults = extractToolResultsFromPrompt(
            options.prompt,
            existingTurn.dispatchedCallIds,
          )
          // OpenCode asks only once every call of the step ended: results a compaction hid from this
          // request are the ones kept as they ended.
          if (matchedResults.size > 0 || bridge.toolCallsEnded(existingTurn)) {
            for (const [id, result] of existingTurn.endedCalls) if (!matchedResults.has(id)) matchedResults.set(id, result)
            existingTurn.endedCalls.clear()
            const stream = bridge.createBoundStream(s, existingTurn, options.abortSignal, (controller) => {
              while (existingTurn.bufferedParts.length > 0) {
                controller.enqueue(existingTurn.bufferedParts.shift()!)
              }

              // Feed OpenCode's tool results back into the waiting HTTP MCP calls
              for (const callId of [...existingTurn.dispatchedCallIds]) {
                existingTurn.dispatchedCallIds.delete(callId)
                const pending = existingTurn.pendingMcpCalls.get(callId)
                if (!pending) continue
                existingTurn.pendingMcpCalls.delete(callId)
                if (!pending.resolved) {
                  pending.resolved = true
                  try {
                    pending.abortCleanup?.()
                  } catch {}
                  pending.abortCleanup = undefined
                  const res = matchedResults.get(callId) ?? {
                    text: "Tool result missing for " + callId,
                    isError: true,
                  }
                  pending.resolve({
                    content: [{ type: "text", text: res.text }],
                    isError: res.isError,
                  })
                } else {
                  try {
                    pending.abortCleanup?.()
                  } catch {}
                  pending.abortCleanup = undefined
                }
              }

              bridge.markSteersDelivered(s, existingTurn, options)
              bridge.admitNewInput(s, existingTurn, options)
              bridge.continueAttachedStep(s, existingTurn)
            })
            return { stream }
          }
        }
        // The request delivering a message steered into agy: it continues the running turn
        // (output agy produced meanwhile was kept for it), never a new prompt.
        if (existingTurn && existingTurn === s.activeTurn && bridge.continuesSteeredTurn(existingTurn, options)) {
          const stream = bridge.createBoundStream(s, existingTurn, options.abortSignal, (controller) => {
            clearTimeout(existingTurn.steerAttachTimer)
            existingTurn.detachedForSteer = false
            while (existingTurn.bufferedParts.length > 0) {
              controller.enqueue(existingTurn.bufferedParts.shift()!)
            }
            bridge.markSteersDelivered(s, existingTurn, options)
            bridge.admitNewInput(s, existingTurn, options)
            bridge.continueAttachedStep(s, existingTurn)
          })
          return { stream }
        }
        // The chat woken to show what agy said on its own: shown as agy's turn, nothing is sent.
        if (wakeTail(options.prompt, s.answeredMessages) === "only") {
          const said = bridge.takeIdleOutput(s)
          return { stream: said ? bridge.createImmediateTextStream(said, "background_report", "report") : bridge.createEmptyStream("background_report") }
        }
        // Results of tools agy called in a turn that has since ended (agy stopped while OpenCode ran
        // them): no turn waits for them, and a new one would send agy the message it already had.
        if (endsWithOwnToolResults(options.prompt, bridge.profileId)) {
          return {
            stream: bridge.createImmediateTextStream(
              "Antigravity's turn ended while OpenCode was running its tool, so the result wasn't passed on. Send a message to continue.",
              "dead_turn_continuation",
            ),
          }
        }
        if (existingTurn) {
          // Mismatched turn (user interrupted & sent new prompt): tear down stale activeTurn
          await bridge.handleInterrupt(sessionID, "Superseded by new prompt", "cancelled", "supersede")
        }
        // A message already steered into agy and answered in its turn (e.g. switched to "queue",
        // so OpenCode delivers it only after that turn): nothing to send again.
        const latestUser = latestUserMessageId(options)
        if (latestUser && s.steeredMessages?.has(latestUser)) {
          s.steeredMessages.delete(latestUser)
          return { stream: bridge.createEmptyStream("already_steered") }
        }

        if (isSyntheticRestartAfterError(options.prompt)) {
          return {
            stream: bridge.createImmediateTextStream(
              "Skipped auto-resume after server restart because the previous Antigravity turn halted on an API error. Send a new message when ready.",
              "restart_skipped",
            ),
          }
        }

        await bridge.loadPersistedCooldown()

        // Per-pool breaker: the global cooldown blocks everything, otherwise
        // only the current turn's quota pool is gated — switching pools works
        // with zero lockout.
        const activeCooldown = bridge.cooldownForModel(modelID)
        if (activeCooldown) {
          const secs = Math.ceil((activeCooldown.until - Date.now()) / 1000)
          return {
            stream: bridge.createImmediateTextStream(
              `Antigravity ACP cooldown active (${secs}s remaining) after upstream API error (${activeCooldown.reason}) to protect your account from retry loops.`,
              "circuit_open",
            ),
          }
        }

        // A real turn is starting on this session: it is no longer an idle
        // warmed session, so drop it from the LRU pool (eviction only bounds
        // sessions that never ran a turn).
        bridge.untrackWarmedIdle(sessionID)

        // Foreground reservation: protects `s.proc` from idle-LRU eviction
        // while ensureAcpSession / setModel await. Released once s.activeTurn
        // is installed (which then protects the session) or on early exit.
        s.foregroundCount = (s.foregroundCount ?? 0) + 1
        try {
          // A quota-cancelled prompt resolves asynchronously server-side; don't
        // fire a new prompt on the same live proc until the previous one has
        // settled. `s.settlingPrompt` stays installed as the shared recovery
        // barrier until the cancelled prompt settles OR the wedged proc is
        // replaced (including storage cleanup) — it is never cleared before
        // awaiting, so concurrent follow-ups all join the same barrier instead
        // of racing past it. Bounded wait — a wedged proc is torn down instead.
        // The wait is tied to the exact proc + startGeneration that owned the
        // prompt: only that owner is disposed, and only if still current.
        const settling = s.settlingPrompt
        const settlingProc = s.proc
        const settlingGeneration = s.startGeneration
        if (settling) {
          let settleTimer: ReturnType<typeof setTimeout> | undefined
          const hung = await Promise.race([
            settling.then(
              () => false,
              () => false,
            ),
            new Promise<true>((resolve) => {
              settleTimer = setTimeout(() => resolve(true), SETTLING_PROMPT_TIMEOUT_MS)
            }),
          ])
          if (settleTimer) clearTimeout(settleTimer)
          if (hung) {
            if (
              settlingProc &&
              !settlingProc.isClosed &&
              s.proc === settlingProc &&
              s.startGeneration === settlingGeneration &&
              s.settlingPrompt === settling
            ) {
              bridge.intentionallyDisposed.add(settlingProc)
              bridge.activeProcs.delete(settlingProc)
              s.proc = undefined
              s.acpSessionId = undefined
              // Revoke before the replacement starts (it mints a fresh token).
              bridge.mcpRelay.revokeSession(sessionID)
              // Drop cached model/mode targets so the replacement proc below
              // is (re)configured instead of inheriting the wedged state.
              s.lastModelId = undefined
              s.lastModeApplied = undefined
              s.lastError =
                "Previous Antigravity prompt did not settle in time; started a fresh session."
              // Await the removal so the replacement session below never
              // resumes the wedged id, even if storage is slow.
              await bridge.runStorageRemove(sessionID)
              try {
                await settlingProc.dispose()
              } catch {}
              // Replaced (including storage cleanup): release the barrier.
              if (s.settlingPrompt === settling) s.settlingPrompt = undefined
            }
          }
          // Settled path: the tracked prompt clears `s.settlingPrompt` itself
          // on settle; the barrier stays until it does, so a concurrent
          // follow-up still joins it rather than racing past.
        }

        // The settling prompt may have tripped a pool breaker while we waited:
        // recheck AFTER the barrier (and before ensureAcpSession) so the
        // follow-up is blocked for that pool while unrelated pools proceed.
        {
          const postSettleCooldown = bridge.cooldownForModel(modelID)
          if (postSettleCooldown) {
            const secs = Math.ceil((postSettleCooldown.until - Date.now()) / 1000)
            return {
              stream: bridge.createImmediateTextStream(
                `Antigravity ACP cooldown active (${secs}s remaining) after upstream API error (${postSettleCooldown.reason}) to protect your account from retry loops.`,
                "circuit_open",
              ),
            }
          }
        }

        // T3-Code-style create_with_handoff (v0.2.0): never hit a thread lock.
        // Normal ACP-to-ACP flow (no unseen non-ACP turns) uses the raw thin
        // prompt; switching back after normal-model turns starts a fresh agy
        // session on the SAME live proc (no respawn/re-auth) and sends a
        // plain-text-only handoff (no tool/reasoning replay).
        const handoffCheckpoint = bridge.checkpointNeedingHandoff(sessionID, options.prompt)
        const missedTurns =
          handoffCheckpoint !== undefined || hasUnseenNonAcpAssistantHistory(options.prompt, bridge.profileId)
        // A handoff closes agy's session, and with it every command that session runs. While
        // commands run, the session is caught up in place instead: what it missed, as the same
        // plain text a handoff sends, and nothing is stopped.
        const catchUp = missedTurns && Boolean(s.commands?.size) && Boolean(s.proc && !s.proc.isClosed && s.acpSessionId)
        const needsHandoff = missedTurns && !catchUp
        const lockFailure = (err: ConversationLockError) => {
          const text = err.busy ? BUSY_TEXT : LOCK_UNAVAILABLE_TEXT
          s.lastError = text
          bridge.notifyChanged(sessionID)
          return { stream: bridge.createImmediateTextStream(text, err.busy ? "agy_session_busy" : "agy_lock_unavailable") }
        }
        const modeFailure = (err: ModeNotAppliedError) => {
          s.lastError = err.message
          bridge.notifyChanged(sessionID)
          return { stream: bridge.createImmediateTextStream(err.message, "agy_mode_failed") }
        }
        const unavailable = (err: unknown, finish: string) => {
          const message = redactedErrorMessage(err)
          if (s.lastError !== message) {
            s.lastError = message
            bridge.notifyChanged(sessionID)
          }
          return { stream: bridge.createImmediateTextStream(message, finish) }
        }
        // A failed resume ends the turn with a status message: OpenCode would retry a failed stream.
        const resumeFailure = (err: AcpResumeFailedError) => {
          const text = err.signInRequired
            ? `Could not resume the Antigravity session: ${err.message}. Sign in to Antigravity again for this profile, then send another message.`
            : `Could not resume the Antigravity session: ${err.message}. Send another message to try again, or run /agy-reset to start a fresh session.`
          s.lastError = text
          bridge.notifyChanged(sessionID)
          return { stream: bridge.createImmediateTextStream(text, "resume_failed") }
        }
        let ensured: EnsuredSession
        try {
          if (!s.activeTurn) await bridge.prepareCodeMode(s)
          if (needsHandoff) await bridge.softResetForHandoff(sessionID)
          ensured = await bridge.ensureAcpSession(s)
        } catch (err) {
          if (err instanceof ConversationLockError) return lockFailure(err)
          if (err instanceof ModeNotAppliedError) return modeFailure(err)
          if (err instanceof PluginDisposedError || bridge.disposed) {
            return {
              stream: bridge.createImmediateTextStream(
                "Antigravity ACP plugin was disabled or reloaded. Send a new message to continue.",
                "plugin_disposed",
              ),
            }
          }
          if (err instanceof AgyNotFoundError || (err as NodeJS.ErrnoException)?.code === "ENOENT") {
            return unavailable(err, "agy_unavailable")
          }
          if (err instanceof WslStartupError) return unavailable(err, "agy_wsl_unavailable")
          if (err instanceof AcpResumeFailedError) return resumeFailure(err)
          throw err
        }
        let { proc, acpSessionId, freshSession } = ensured
        if (freshSession) s.pendingFreshHandoff = true
        // The generation the session was installed under, not a fresh sample: a reset that began
        // during the install's last awaits has already bumped it.
        let ensuredGeneration = ensured.generation ?? s.startGeneration

        // Apply model + thinking level target
        const target = resolveAcpModelTarget(bridge.catalog, modelID, variant)
        const applyModelTarget = async () => {
          if (s.lastModelId === target.acpModelId) return
          // The fallback can change the base model before the thought level fails.
          // Invalidate the old selection until the whole change has succeeded.
          s.lastModelId = undefined
          try {
            try {
              await proc.setModel(acpSessionId, target.acpModelId)
            } catch (err) {
              if (isStructuredQuotaError(err) || API_ERROR_ABORT_PATTERN.test(redactedErrorMessage(err))) throw err
              await proc.setConfigOption(acpSessionId, "model", target.baseModelId)
              if (target.thoughtLevel) {
                await proc.setConfigOption(acpSessionId, "thought_level", target.thoughtLevel)
              }
            }
            if (!isStaleInstall()) s.lastModelId = target.acpModelId
          } catch (err) {
            if (isStaleInstall()) return
            const reason = redactedErrorMessage(err)
            const quota = isStructuredQuotaError(err) || API_ERROR_ABORT_PATTERN.test(reason)
            if (quota) bridge.tripCircuitBreaker(reason, isGlobalBreakerError(reason) ? "global" : quotaBucketForModel(target.acpModelId))
            return unavailable(new Error(`Could not select ${target.acpModelId}. No prompt was sent. ${reason}`),
              quota ? "quota_cooldown" : "agy_model_failed")
          }
        }

        // A resetSession landing during setModel disposes `proc` and clears the
        // session: revalidate BEFORE installing s.activeTurn or calling
        // proc.prompt. If the session moved on, retry setup with the current
        // session rather than prompting a disposed process. Empty session
        // slots (test-injected ensure stubs that return without installing)
        // are not stale — only a generation bump or a *different* installed
        // proc/id indicates a reset raced us.
        const isStaleInstall = (): boolean =>
          s.startGeneration !== ensuredGeneration ||
          (s.proc !== undefined && s.proc !== proc) ||
          (s.acpSessionId !== undefined && s.acpSessionId !== acpSessionId)
        const failure = await applyModelTarget()
        if (failure) return failure
        if (isStaleInstall()) {
          let retry: EnsuredSession
          try { retry = await bridge.ensureAcpSession(s) } catch (err) {
            if (err instanceof ConversationLockError) return lockFailure(err)
            if (err instanceof ModeNotAppliedError) return modeFailure(err)
            if (err instanceof WslStartupError) return unavailable(err, "agy_wsl_unavailable")
            if (err instanceof AcpResumeFailedError) return resumeFailure(err)
            throw err
          }
          proc = retry.proc
          acpSessionId = retry.acpSessionId
          freshSession = freshSession || retry.freshSession
          if (retry.freshSession) s.pendingFreshHandoff = true
          ensuredGeneration = retry.generation ?? s.startGeneration
          const retryFailure = await applyModelTarget()
          if (retryFailure) return retryFailure
          if (isStaleInstall()) {
            throw new StaleAcpStartError()
          }
        }

        // T3-Code-style create_with_handoff: plain-text-only history when
        // switching back after normal-model turns, else raw thin prompt.
        // Zero outer system prompt, zero tool schemas, zero tool/reasoning replay.
        // Fallback: if session/resume failed on an existing ACP thread, the fresh
        // session/new owns no history — hand off prior turns as plain text so the
        // earlier conversation isn't silently lost. Brand-new conversations (a
        // single user turn, nothing prior) stay on the raw thin prompt.
        // pendingFreshHandoff covers a fresh install from an earlier, cancelled setup:
        // this turn consumes the flag to restore history.
        const nonSystemTurnCount = options.prompt.filter((m) => m.role !== "system").length
        const hadPendingFresh = s.pendingFreshHandoff === true
        // A cancelled setup can leave a fresh session installed without its
        // first prompt. On retry pendingFreshHandoff still triggers the handoff.
        const hadFreshStart = freshSession || hadPendingFresh

        // OpenCode applied a checkpoint this profile made for this very agy session, and agy has
        // not been asked to compact for it yet: it compacts before this turn's prompt.
        const ownCheckpoint = missedTurns || hadFreshStart ? undefined : findOwnCheckpointAnnotation(options.prompt)
        const compactFor =
          ownCheckpoint &&
          ownCheckpoint.acpSessionId === acpSessionId.replace(/[^A-Za-z0-9_-]/g, "_") &&
          (await bridge.compactedCheckpoint(s)) !== ownCheckpoint.id
            ? ownCheckpoint.id
            : undefined

        // What agy was given before a restart (the walk below reads it). Before the mode sync and
        // the final check: nothing may wait between those and proc.prompt.
        await bridge.loadDelivered(s)

        // The mode agy runs in must match the session's before prompting. A switch that failed
        // or raced (setMode RPC, warm session) leaves lastModeApplied unset: retry, also when
        // the target changes while set_mode is in flight, and refuse the turn if agy might run
        // more permissively than requested.
        for (let attempt = 0; s.lastModeApplied !== s.mode; attempt++) {
          if (attempt >= MAX_MODE_SYNC_ATTEMPTS) {
            if (MODE_RANK[s.mode] > MODE_RANK[s.lastModeApplied ?? "auto"]) {
              return modeFailure(new ModeNotAppliedError(s.mode, new Error("the mode kept changing while it was being applied")))
            }
            break
          }
          const target = s.mode
          try {
            await bridge.applySessionMode(proc, s, acpSessionId, s.lastModeApplied, true)
          } catch (err) {
            if (err instanceof ModeNotAppliedError) return modeFailure(err)
            throw err
          }
          // A reset landing during set_mode disposed `proc`: never prompt it.
          if (isStaleInstall()) throw new StaleAcpStartError()
          // Same target and still not applied: a tolerated failure (agy is at least as
          // restrictive as requested). The next turn retries.
          if (s.mode === target && s.lastModeApplied !== target) break
        }
        // Final check, with no await between it and proc.prompt (the stream starts synchronously):
        // strict, as a pending reset is about to close this session and a cleared or replaced
        // proc/session is never the one to prompt.
        if (
          isStaleInstall() ||
          s.resetLock !== undefined ||
          s.proc !== proc ||
          proc.isClosed ||
          s.acpSessionId !== acpSessionId
        ) {
          throw new StaleAcpStartError()
        }
        options.abortSignal?.throwIfAborted()
        const attachments = bridge.attachmentOptions(sessionID, ensured.proc)
        // Messages agy missed (a turn the plugin answered itself, a usage-limit notice, a turn that
        // failed before agy got it): every user message since agy's last real reply that agy
        // wasn't given, in order, as the user's own words ahead of the new one. A plugin notice
        // isn't a reply, nor is what a slash command printed. /btw, /bg, wake-ups and slash
        // commands are never sent again; a slash command runs alone and what waited goes next.
        // A new agy session gets the earlier conversation as text, unless all that came before
        // was the user's messages and the plugin's notices (the first turns hit a usage limit):
        // then those messages are simply what agy missed, files included.
        const onlyNotices = !options.prompt.some((m) => m.role === "tool" || (m.role === "assistant" && !isLocalStatusMessage(m as any)) || isCheckpointMessage(m))
        const freshHandoff = hadFreshStart && nonSystemTurnCount > 1 && !onlyNotices
        const missed = !needsHandoff && !freshHandoff && !catchUp
          ? missedUserMessages(options.prompt, (id) => bridge.wasDelivered(sessionID, id))
          : []
        const heldInput = s.heldInput
        const newest = latestUserMessage(options.prompt)
        if (heldInput && !(newest && isSlashCommand(plainMessageText(newest)))) {
          s.heldInput = undefined
          // A handoff or catch-up carries them as text.
          if (!needsHandoff && !freshHandoff && !catchUp) {
            missed.unshift(...options.prompt.filter((m) => {
              const id = m.role === "user" && m !== newest ? messageIdOf(m) : undefined
              return id !== undefined && heldInput.has(id) && !bridge.wasDelivered(sessionID, id) && !missed.includes(m)
            }))
          }
        }
        const thinBlocks = needsHandoff || freshHandoff || catchUp
          ? undefined
          : buildThinAcpPromptBlocks(options.prompt, attachments, missed)
        // Catch-up into the running session: what agy was already given isn't repeated.
        /** What a handoff's or catch-up's text carries whole (the builder reports it): only those count as sent. */
        const catchUpCarried: typeof options.prompt[number][] = []
        const catchUpMessages = catchUp
          ? promptSinceOwnReply(options.prompt, bridge.profileId).filter((m) => {
              const id = m.role === "user" ? messageIdOf(m) : undefined
              // The newest message stays, given or not: it is the request.
              return id === undefined || id === latestUserMessageId(options) || !bridge.wasDelivered(sessionID, id)
            })
          : []
        const promptBlocks =
          thinBlocks ??
          (needsHandoff || freshHandoff
            ? buildTextOnlyHandoffPromptBlocks(options.prompt, { maxChars: 16_000, onSent: (m) => catchUpCarried.push(m) }, attachments)
            : buildTextOnlyHandoffPromptBlocks(catchUpMessages, { maxChars: 16_000, onSent: (m) => catchUpCarried.push(m) }, attachments))

        // The catch-up is text with a size budget: a message counts as sent only when the builder
        // carried it whole (one with only a file, or cut for room, goes again with the next turn);
        // the newest goes with its files, so it always counts.
        const catchUpSentIds = () => [...new Set(catchUpCarried.flatMap((m) => (m.role === "user" ? messageIdOf(m) ?? [] : [])))]
        const turn: ActiveTurn = {
          bufferedParts: [],
          partSeq: 0,
           activeNativeTools: new Map(),
          relayedUpdateIds: new Set(),
          pendingMcpCalls: new Map(),
          dispatchedCallIds: new Set(),
          endedCalls: new Map(),
          promptSettled: false,
          userMessageId: latestUserMessageId(options),
        }
        s.lastContextUsed = undefined
        s.activeTurn = turn
        const replied = options.prompt.findLastIndex((m) => m.role === "assistant" || m.role === "tool")
        for (const id of userMessageIds({ ...options, prompt: options.prompt.slice(replied + 1) })) {
          const answered = (s.answeredMessages ??= new Set())
          answered.add(id)
          if (answered.size > MAX_STEER_IDS) answered.delete(answered.values().next().value!)
        }
        // The messages this turn's prompt carries: the missed ones and the latest on the thin path;
        // on a handoff or catch-up, each its text carries whole (earlier ones another model
        // answered too: the new agy session has them now). Recorded as sent to this agy session
        // once the prompt goes out, and forgotten if agy refuses it.
        const latestId = latestUserMessageId(options)
        /** The request's latest checkpoint's message ID, when it has one. */
        const checkpointIdOf = () => {
          const checkpoint = options.prompt.findLast(isCheckpointMessage)
          return checkpoint ? messageIdOf(checkpoint) : undefined
        }
        const sentIds = promptBlocks === thinBlocks
          ? [...missed.flatMap((m) => messageIdOf(m) ?? []), ...(latestId ? [latestId] : [])]
          : catchUpSentIds()
        bridge.notifyChanged(sessionID)

        const sendPrompt = () => {
          if (s.pendingPreambleSessionId === acpSessionId) {
            s.pendingPreambleSessionId = undefined
            // The owner's preamble, the chat's OpenCode session when it has the session tools, and
            // whose timers to use when it has OpenCode's.
            const relayed = s.codeModeEnabled ? [...(s.contextSnapshot?.mcpSafeToOriginal.values() ?? [])] : []
            const sessionNote = relayed.includes(SESSION_SPAWN_TOOL) ? sessionLinkNote(s.sessionID) : undefined
            const timerNote = relayed.includes("execute") ? TIMER_NOTE : undefined
            const preamble = [bridge.readPreamble(s.sessionID, s.cwd), sessionNote, timerNote].filter((part) => part !== undefined).join("\n\n")
            if (preamble) promptBlocks.unshift({ type: "text", text: preamble })
            void bridge.runPreambleDeliveredSet(s.sessionID, acpSessionId)
          }
          turn.promptSent = true
          s.lastOutputAt = Date.now()
          bridge.armWatchdog(s, turn)
          bridge.armHeldCheck(s, turn)
          // Given once written: a write that fails, or a prompt agy refuses, is sent again with
          // the next turn.
          let written: boolean | undefined
          let added: string[] = []
          const pending = proc.prompt(acpSessionId, promptBlocks, {
            onWritten: (ok) => {
              written = ok
              if (ok) bridge.confirmDelivered(s, added)
              else bridge.forgetDelivered(s, acpSessionId, added)
              // A handoff gave the new agy session the whole chat as text, and a catch-up what it
              // missed, prompts folded into a checkpoint too (they are no messages, so not among
              // sentIds): none of the prompts recorded up to this turn's is still to be given.
              if (ok && (needsHandoff || freshHandoff || catchUp)) bridge.settlePrompts(sessionID, new Set(userMessageIds(options)), checkpointIdOf())
            },
          })
          if (written !== false) added = bridge.noteDelivered(s, acpSessionId, sentIds, written === true)
          pending.catch(() => bridge.forgetDelivered(s, acpSessionId, added))
          watchPrompt(pending)
        }
        /**
         * Follows a prompt of this turn: the first, or one sent for a steered message (`steerId`).
         * agy ends a running prompt when the next one arrives and carries on in that one, so only
         * the latest prompt's result ends the turn.
         */
        /** Prompt seq -> the latest prompt before it; seq -> that prompt's result, once in. */
        const priorPrompt = new Map<number, number>()
        const settledPrompts = new Map<number, AcpPromptResult>()
        const failedPrompts = new Set<number>()
        const watchPrompt = (pending: Promise<AcpPromptResult>, steerId?: string, restorable = steerId !== undefined) => {
          const prior = turn.promptSeq
          const seq = (turn.promptSeq = (turn.promptSeq ?? 0) + 1)
          if (prior !== undefined) priorPrompt.set(seq, prior)
          // Track the in-flight prompt so a follow-up turn waits for a
          // cancelled prompt to settle server-side before sending a new one
          // on the same live proc. Never rejects; clears itself on settle.
          const tracked: Promise<void> = pending.then(
            () => {
              if (s.settlingPrompt === tracked) s.settlingPrompt = undefined
            },
            () => {
              if (s.settlingPrompt === tracked) s.settlingPrompt = undefined
            },
          )
          s.settlingPrompt = tracked
          /** The latest prompt's result ends the turn. */
          const endWith = (res: AcpPromptResult) => {
              if (turn.abortedOnApiError || bridge.disposed) return
              bridge.endSubagentActivity(s, turn, res?.stopReason === "cancelled" ? "cancelled" : "completed")
              logTurnEvent("prompt-end", {
                sessionID: s.sessionID,
                stopReason: res?.stopReason ?? null,
                openTools: [...turn.activeNativeTools.keys()],
                subagents: turn.subagents?.size ?? 0,
                commands: bridge.commandsForLog(s),
              })
              turn.promptSettled = true
              turn.promptResult = res
              s.lastError = null
              if (turn.flushTimer) {
                clearTimeout(turn.flushTimer)
                turn.flushTimer = undefined
              }
              for (const [id, call] of turn.pendingMcpCalls) {
                if (call.emittedToOpenCode || call.userQuestion) continue
                turn.pendingMcpCalls.delete(id)
                try { call.abortCleanup?.() } catch {}
                call.abortCleanup = undefined
                if (!call.resolved) {
                  call.resolved = true
                  call.resolve({
                    content: [{ type: "text", text: "Turn ended before OpenCode tool dispatch." }],
                    isError: true,
                  })
                }
              }
              // Wait if any OpenCode tool call is still mid-roundtrip (shouldn't happen before HTTP reply, unless aborted)
              if (turn.dispatchedCallIds.size === 0 && turn.controller) {
                bridge.finalizeTurnStop(s, turn)
              }
          }
          pending
            .then((res) => {
              // Only a turn that really ran counts (a cancelled one retries the handoff).
              if (seq === 1 && handoffCheckpoint !== undefined && (res as any)?.stopReason !== "cancelled") {
                bridge.markCheckpointHandled(sessionID, handoffCheckpoint)
              }
              settledPrompts.set(seq, res)
              if (seq !== turn.promptSeq) return
              endWith(res)
            })
            .catch((err) => {
              failedPrompts.add(seq)
              logTurnEvent("prompt-failed", { sessionID: s.sessionID, seq, latest: turn.promptSeq ?? null, steerId: steerId ?? null, error: err instanceof Error ? err.message : String(err) })
              // A steered message agy never answered: a later request sends it again.
              if (steerId !== undefined) {
                s.steeredMessages?.delete(steerId)
                turn.deliveredSteers?.delete(steerId)
              }
              if (seq !== turn.promptSeq) return
              // agy refused the steered message's (or a Stop's) prompt (an RPC error) rather than
              // ending the one before it: that prompt is still the turn's, and a message is left to
              // OpenCode's normal delivery. Not for a crash or an upstream API error, which end the turn.
              const before = priorPrompt.get(seq)
              const message = err instanceof Error ? err.message : String(err)
              if (
                restorable && before !== undefined && !failedPrompts.has(before) &&
                !proc.isClosed && !isStructuredQuotaError(err) && !API_ERROR_ABORT_PATTERN.test(message)
              ) {
                turn.promptSeq = before
                if (steerId !== undefined) turn.handOverDue?.delete(steerId)
                const earlier = settledPrompts.get(before)
                if (earlier) {
                  try {
                    endWith(earlier)
                  } catch {}
                }
                return
              }
              if (turn.abortedOnApiError || bridge.disposed) return
              const exitHandled = proc.isClosed && s.activeTurn !== turn
              // Everything below surfaces this message (UI, RPC state, storage, tool results to agy).
              const error = redactErrorInPlace(err instanceof Error ? err : new Error(String(err)))
              if (!exitHandled) {
                bridge.endSubagentActivity(s, turn, "failed")
                turn.promptSettled = true
                turn.promptError = error
              }

              if (isStructuredQuotaError(err) || API_ERROR_ABORT_PATTERN.test(error.message)) {
                const global = isGlobalBreakerError(error.message)
                const rec = bridge.tripCircuitBreaker(
                  error.message,
                  global ? "global" : quotaBucketForModel(target.acpModelId),
                )
                if (global && (!exitHandled || !s.proc)) void bridge.runStorageRemove(sessionID)
                // The full stderr can trip the breaker even when the exit handler already
                // finished the turn with a shorter error.
                if (exitHandled) {
                  bridge.notifyChanged(sessionID)
                  return
                }
                turn.abortedOnApiError = true
                s.lastError = rec.reason
                if (global) {
                  // Fatal/auth-level: tear the session down.
                  bridge.intentionallyDisposed.add(proc)
                  bridge.activeProcs.delete(proc)
                  if (s.proc === proc) {
                    s.proc = undefined
                    s.acpSessionId = undefined
                    bridge.mcpRelay.revokeSession(sessionID)
                  }
                  s.lastModelId = undefined
                  s.lastModeApplied = undefined
                  s.settlingPrompt = undefined
                  proc.killImmediate()
                  bridge.dropCommands(s)
                  bridge.finishTurnCleanStop(
                    s,
                    turn,
                    `Antigravity ACP halted immediately after upstream API error to prevent retry loops:\n${error.message}`,
                    "api_error_halted",
                  )
                } else {
                  // Model-pool quota: trip only this turn's bucket; keep the
                  // live proc, session id, and storage so a healthy pool
                  // resumes the same session seamlessly.
                  if (!proc.isClosed) bridge.cancelSparing(s, proc, acpSessionId)
                  bridge.finishTurnCleanStop(
                    s,
                    turn,
                    `Antigravity ACP halted this turn on a quota error (60s cooldown for this model pool — other pools are unaffected, switch models to continue immediately):\n${error.message}`,
                    "quota_cooldown",
                  )
                }
                bridge.notifyChanged(sessionID)
                return
              }

              if (exitHandled) return
              if (turn.flushTimer) {
                clearTimeout(turn.flushTimer)
                turn.flushTimer = undefined
              }
              for (const c of turn.pendingMcpCalls.values()) {
                if (!c.resolved) {
                  c.resolved = true
                  try {
                    c.abortCleanup?.()
                  } catch {}
                  c.abortCleanup = undefined
                  c.resolve({ content: [{ type: "text", text: error.message }], isError: true })
                } else {
                  try {
                    c.abortCleanup?.()
                  } catch {}
                  c.abortCleanup = undefined
                }
              }
              turn.pendingMcpCalls.clear()
              turn.dispatchedCallIds.clear()

              s.lastError = error.message
              bridge.finishControllerWithError(turn, error)
              if (s.activeTurn === turn) {
                s.activeTurn = undefined
                bridge.releaseTurnCommands(s)
              }
              bridge.notifyChanged(sessionID)
            })
        }
        turn.watchPrompt = watchPrompt

        const stream = bridge.createBoundStream(s, turn, options.abortSignal, () => {
          if (options.abortSignal?.aborted) return
          // Commands a reset, Code Mode switch or handoff stopped: said first, as the plugin's note.
          const stoppedNotice = s.stoppedNotice
          s.stoppedNotice = undefined
          if (stoppedNotice) bridge.addNote(turn, stoppedNotice)
          // What agy said on its own since the last turn opens this reply (the wake-up didn't come first).
          const said = bridge.takeIdleOutput(s)
          if (said) {
            const id = `t_${++turn.partSeq}`
            bridge.emitPart(turn, { type: "text-start", id, providerMetadata: { [bridge.profileId]: { acp: true } } })
            bridge.emitPart(turn, { type: "text-delta", id, delta: said })
            bridge.emitPart(turn, { type: "text-end", id, providerMetadata: { [bridge.profileId]: { acp: true } } })
          }
          s.pendingFreshHandoff = undefined
          if (compactFor === undefined) return sendPrompt()
          void bridge.compactForCheckpoint(s, turn, proc, acpSessionId, compactFor).then(() => {
            if (s.activeTurn === turn && !bridge.disposed && s.proc === proc && !proc.isClosed && s.acpSessionId === acpSessionId) {
              sendPrompt()
              const held = turn.heldRequest
              turn.heldRequest = undefined
              if (held) bridge.admitNewInput(s, turn, held)
            }
          })
        })

        return { stream }
        } finally {
          s.foregroundCount = Math.max(0, (s.foregroundCount ?? 1) - 1)
        }
      },
    }
    // Errors thrown out of a turn reach OpenCode's UI: redact them (agy's messages can echo
    // tokens, emails and local paths).
    const doStream = model.doStream.bind(model)
    return {
      ...model,
      async doStream(options: LanguageModelV3CallOptions) {
        try {
          // The context hook's ID markers, back as tags on their messages before anything reads them.
          const prompt = restoreMessageIds(options.prompt)
          return await doStream(prompt === options.prompt ? options : { ...options, prompt })
        } catch (err) {
          throw err instanceof Error ? redactErrorInPlace(err) : new Error(redactSecrets(String(err)))
        }
      },
    }
  }
}
