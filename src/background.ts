import { formatActivityElapsed } from "./activity.js"

/** A shell command agy started (`run_command`), tracked per chat until agy reports its end. */
export interface RunningCommand {
  readonly id: string
  readonly command: string
  readonly startedAt: number
  /** agy started it as a daemon: it never holds a prompt open. */
  readonly daemon: boolean
  /** A daemon, started with no turn attached, still running when its turn ended, or moved (/bg). */
  background: boolean
  /** In the background because agy wrote again past `asyncAfterMs`: it made the command a task. */
  handedOff?: boolean
  /**
   * agy's `WaitMsBeforeAsync`: past it, agy turns a command it waits on into a task and waits with
   * a timer (probe 6). Its updates don't say when, so the plugin only knows it may have happened.
   */
  readonly asyncAfterMs?: number
  /** When the user last asked agy to stop it (Stop in Running now). */
  stopAskedAt?: number
}

function oneLine(text: string, limit: number): string {
  const flat = text.replace(/\s+/g, " ").trim()
  return flat.length > limit ? `${flat.slice(0, limit - 1)}…` : flat
}

/** The command line of an agy `run_command` call, else undefined (not a shell command). */
export function shellCommandOf(name: unknown, rawInput: unknown, title?: unknown): string | undefined {
  if (name !== "run_command") return undefined
  const input = rawInput as Record<string, unknown> | undefined
  const line = typeof input?.CommandLine === "string" ? input.CommandLine : typeof title === "string" ? title : ""
  return oneLine(line, 400) || "command"
}

/** agy started the command in the background (it never holds its prompt open). */
export function isDaemonCommand(rawInput: unknown): boolean {
  return (rawInput as Record<string, unknown> | undefined)?.IsDaemon === true
}

/** agy's `WaitMsBeforeAsync` for the command, else undefined. */
export function asyncAfterMsOf(rawInput: unknown): number | undefined {
  const value = (rawInput as Record<string, unknown> | undefined)?.WaitMsBeforeAsync
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined
}

/**
 * A command agy waits on that is past its `WaitMsBeforeAsync`: agy has probably turned it into a
 * task by now, and may or may not still need its result.
 */
export function mayBeTask(command: RunningCommand, now = Date.now()): boolean {
  return !command.background && !command.daemon && command.asyncAfterMs !== undefined && now - command.startedAt >= command.asyncAfterMs
}

/** A final status: agy reports nothing more for this call. */
export function isFinalToolStatus(status: unknown): boolean {
  return status === "completed" || status === "failed" || status === "error" || status === "cancelled"
}

/**
 * The question of a `/btw <question>` message (empty for a bare `/btw`), else null. Answered
 * beside the conversation on a fork of agy's session; never part of the conversation.
 */
export function parseSideQuestion(text: string): string | null {
  const match = /^\/btw(?:\s+([\s\S]*))?$/i.exec(text.trim())
  return match ? (match[1] ?? "").trim() : null
}

/** `/bg`: stop waiting for the command agy is waiting on (it keeps running). */
export function isMoveToBackground(text: string): boolean {
  return /^\/bg$/i.test(text.trim())
}

/** A message the plugin answers itself (/btw, /bg): never sent to agy's conversation. */
export function isLocalCommand(text: string): boolean {
  return parseSideQuestion(text) !== null || isMoveToBackground(text)
}

/** The queued message that wakes an idle chat to show what agy did on its own. */
export const WAKE_TEXT = "Antigravity reported on background work. Its follow-up is below."

/** A user message the plugin wrote (a wake-up) or answers itself (/btw, /bg): never agy's input. */
export function isPluginUserText(text: string): boolean {
  return text.trim() === WAKE_TEXT || isLocalCommand(text)
}

export const SIDE_USAGE_TEXT =
  "Ask with /btw followed by your question. It's answered beside the conversation, without interrupting Antigravity."
export const SIDE_NOT_RUNNING_TEXT =
  "Antigravity isn't running in this chat right now, so there's nothing to ask beside. Send your question as a normal message."
export const NOTHING_TO_MOVE_TEXT =
  "Antigravity isn't waiting on a command right now, so there's nothing to move to the background."
export const BG_RETRY_TEXT =
  "Antigravity was between steps when /bg came, so nothing was moved. Send /bg again with Send now."

function describe(commands: readonly RunningCommand[], now: number): string {
  return commands.map((c) => `\`${oneLine(c.command, 160)}\` (${formatActivityElapsed(now - c.startedAt)})`).join(", ")
}

/**
 * The prompt that stops agy's answer without `session/cancel`, which would kill every command
 * of the session, background ones included. agy ends the running prompt for it at once.
 */
export function stopPromptText(waitedOn: readonly RunningCommand[], background: readonly RunningCommand[], now = Date.now(), byUser = true): string {
  const kill = waitedOn.length
    ? ` Kill the command${waitedOn.length === 1 ? "" : "s"} this answer was waiting for with manage_task: ${describe(waitedOn, now)}.`
    : ""
  const keep = background.length
    ? ` Leave these background commands running, do not kill or check them: ${describe(background, now)}.`
    : ""
  const why = byUser ? "[OpenCode: the user pressed Stop.]" : "[OpenCode stopped this request.]"
  return (
    `${why} Stop working on the current request now.${kill}${keep} ` +
    "Do not call OpenCode's tools: they are unavailable until the user's next message. Then end your turn with one short sentence."
  )
}

/** The prompt that tells agy to stop waiting for commands the user moved to the background (/bg). */
export function backgroundPromptText(moved: readonly RunningCommand[], now = Date.now()): string {
  return (
    `[OpenCode: the user moved ${moved.length === 1 ? "this command" : "these commands"} to the background: ${describe(moved, now)}.] ` +
    "Do not wait for, check on or kill them: they keep running and you will be told when they end. " +
    "Carry on with anything that doesn't need their result, or end your turn with one short sentence."
  )
}

/** The note that ends OpenCode's turn after /bg. */
export function movedNotice(moved: readonly RunningCommand[], now = Date.now()): string {
  return (
    `Moved to the background: ${describe(moved, now)}. Antigravity no longer waits for ${moved.length === 1 ? "it" : "them"}; ` +
    "it keeps running, and Antigravity's follow-up shows here when it ends."
  )
}

/** The side question as the fork receives it: it can't see what runs right now, so it is told. */
export function sidePromptText(question: string, running: readonly RunningCommand[], silentMs: number | undefined, now = Date.now()): string {
  const state = running.length
    ? `Commands running right now: ${running.map((c) => `${describe([c], now)}${c.background ? " in the background" : ", the main conversation is waiting for it"}`).join("; ")}.`
    : "No shell command is running right now."
  const quiet = silentMs !== undefined && silentMs >= 60_000 ? ` The main conversation has produced no output for ${formatActivityElapsed(silentMs)}.` : ""
  return (
    "[OpenCode: a side question from the user, asked beside the main conversation while it keeps working. " +
    "Answer briefly from what you know. Do not run commands, edit files or start anything: this copy of the conversation is only for answering. " +
    `${state}${quiet}]\n\n${question}`
  )
}

/** The notice a reply gets when agy has been silent for long. Nothing is stopped. */
export function silenceNotice(running: readonly RunningCommand[], silentMs: number, now = Date.now()): string {
  const state = (c: RunningCommand) =>
    c.background ? " in the background" : mayBeTask(c, now) ? ", probably a background task of Antigravity's by now" : ""
  const what = running.length ? ` Running: ${running.map((c) => `${describe([c], now)}${state(c)}`).join(", ")}.` : ""
  const bg = running.some((c) => !c.background)
    ? running.some((c) => mayBeTask(c, now))
      ? " Antigravity may still be waiting for its result: to tell it not to (the command keeps running), send /bg with Send now."
      : " To stop waiting for the command (it keeps running), send /bg with Send now."
    : ""
  return (
    `No output from Antigravity for ${formatActivityElapsed(silentMs)}.${what} Nothing was stopped. ` +
    `To ask without interrupting, send /btw with your question with Send now.${bg} To end this answer, press Stop.`
  )
}

/**
 * The prompt for Stop on one command in Running now: agy has no ACP method to kill one command,
 * so it is asked to (manage_task). In a running turn agy carries on afterwards.
 */
export function stopCommandPromptText(target: RunningCommand, others: readonly RunningCommand[], inTurn: boolean, now = Date.now()): string {
  const keep = others.length ? ` Leave the other commands running, do not kill or check them: ${describe(others, now)}.` : ""
  const then = inTurn ? " Then carry on with the current request." : " Then end your turn with one short sentence."
  return `[OpenCode: the user pressed Stop on one command.] Kill only this command with manage_task: ${describe([target], now)}.${keep}${then}`
}

/** Why agy's commands were stopped, in the words of the notice the next reply gets. */
export type StopCause = "reset" | "codeMode" | "handoff" | "tools"

const STOP_CAUSES: Record<StopCause, string> = {
  reset: "the Antigravity session was reset",
  codeMode: "switching OpenCode tools starts a fresh Antigravity session",
  handoff: "this chat continues in a fresh Antigravity session after another model's turn",
  tools: "OpenCode's tools for this chat changed, which starts a fresh Antigravity session",
}

/** The notice a reply gets when a reset, a Code Mode switch or a handoff stopped agy's commands. */
export function stoppedCommandsNotice(commands: readonly string[], cause: StopCause): string {
  const list = commands.map((c) => `\`${oneLine(c, 160)}\``).join(", ")
  return `Stopped ${commands.length === 1 ? "a command" : `${commands.length} commands`} Antigravity was running, because ${STOP_CAUSES[cause]}: ${list}. Ask Antigravity to start ${commands.length === 1 ? "it" : "them"} again if needed.`
}

/** The note that ends a turn agy has left quiet for long while a command it may have made a task runs. */
export function taskQuietNotice(commands: readonly RunningCommand[], silentMs: number, now = Date.now()): string {
  return (
    `Antigravity has been quiet for ${formatActivityElapsed(silentMs)} while ${describe(commands, now)} runs, probably as a background task. ` +
    "This answer ends here so the chat is free; nothing was stopped, and Antigravity's follow-up shows here when it reports."
  )
}

/** What agy gets when it calls an OpenCode tool with no request running. Retrying can't help. */
export function noTurnToolText(afterStop: boolean): string {
  const why = afterStop ? "The user pressed Stop, so this answer has ended" : "No OpenCode request is running right now"
  return `${why}: OpenCode's tools are unavailable until the user's next message. Do not retry this call or other OpenCode tools; end your turn.`
}

/** A side question's answer as shown in the chat (with the question when it isn't right below it). */
export function sideAnswerText(question: string, answer: string, quote: boolean): string {
  return quote ? `/btw ${oneLine(question, 200)}\n\n${answer}` : answer
}
