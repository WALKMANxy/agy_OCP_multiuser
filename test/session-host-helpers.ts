import { Effect } from "effect"
import { SessionBridgeManager } from "../src/session-bridge.js"

export const SID = "ses-host"
export const ACP = "acp-host"
export const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))

function makeMockCtx() {
  const store = new Map<string, unknown>()
  return {
    location: { directory: "/tmp/acp-test-dir" },
    storage: {
      get: (k: string) => Effect.succeed(store.get(k)),
      set: (k: string, v: unknown) => Effect.sync(() => void store.set(k, v)),
      remove: (k: string) => Effect.sync(() => void store.delete(k)),
    },
    session: { get: () => Effect.succeed({ location: { directory: "/tmp/acp-test-dir" } }), update: () => Effect.void },
    permission: { assert: () => Effect.void },
  } as any
}

interface SentPrompt {
  readonly sid: string
  readonly text: string
  readonly blocks: any[]
  readonly resolve: (value: any) => void
  readonly reject: (error: Error) => void
}

/**
 * `ctx` shares plugin storage with an earlier host (a restart); `written` decides whether a prompt
 * reaches agy's stdin (the client's onWritten), true by default; undefined: not heard yet.
 */
export function makeHost(allOptions: Record<string, unknown> & { ctx?: any; written?: (blocks: any[]) => boolean | undefined } = {}) {
  const { ctx: sharedCtx, written, ...options } = allOptions
  const ctx = sharedCtx ?? makeMockCtx()
  const prompts: SentPrompt[] = []
  const cancels: string[] = []
  const notifyCancels: string[] = []
  const closed: string[] = []
  const forks: string[] = []
  const modes: Array<[string, string]> = []
  const activity: any[] = []
  const wakes: string[] = []
  let onUpdate!: (sid: string, update: any) => void
  let onPermission!: (params: any) => Promise<any>
  let onElicitation!: (params: any) => Promise<any>
  let forkCount = 0
  const bridge = new SessionBridgeManager(ctx, "/tmp/acp-test-dir", undefined, {
    discoverModels: async () => [],
    onActivityChanged: (event: any) => activity.push(event),
    wakeSession: async (sessionID: string, text: string) => void wakes.push(`${sessionID}:${text}`),
    ...options,
    createProc: (opts: any) => {
      onUpdate = opts.onUpdate
      onPermission = opts.onPermissionRequest
      onElicitation = opts.onElicitation
      return {
        isClosed: false, initialize: async () => ({}), authenticate: async () => ({}),
        newSession: async () => ({ sessionId: ACP }),
        resumeSession: async (params: any) => ({ sessionId: params.sessionId }),
        forkSession: async (params: any) => {
          forks.push(params.sessionId)
          return { sessionId: `fork-${++forkCount}` }
        },
        setModel: async () => {}, setConfigOption: async () => {},
        setMode: async (sid: string, mode: string) => void modes.push([sid, mode]),
        closeSession: async (sid: string) => void closed.push(sid),
        notifyCancel: (sid: string) => void notifyCancels.push(sid), dispose: async () => {},
        toAgyPath: (p: string) => p,
        cancel: async (sid: string) => {
          cancels.push(sid)
          for (const p of prompts) if (p.sid === sid) p.resolve({ stopReason: "cancelled" })
        },
        prompt: (sid: string, blocks: any[], opts?: { timeoutMs?: number; onWritten?: (ok: boolean) => void }) => new Promise((resolve, reject) => {
          prompts.push({ sid, text: blocks.map((b) => b.text ?? "").join(""), blocks, resolve, reject })
          // Like the real client: whether the line was written is heard asynchronously.
          const ok = written ? written(blocks) : true
          if (ok !== undefined) queueMicrotask(() => opts?.onWritten?.(ok))
          // Like the real client: a request with a timeout rejects when it runs out.
          if (opts?.timeoutMs !== undefined && opts.timeoutMs < 60_000) {
            setTimeout(() => reject(new Error(`session/prompt timed out after ${opts.timeoutMs}ms`)), opts.timeoutMs)
          }
        }),
      } as any
    },
  } as any)
  const update = (u: any, sid = ACP) => onUpdate(sid, u)
  return {
    bridge, ctx, prompts, cancels, notifyCancels, closed, forks, modes, activity, wakes, update,
    permission: (params: any) => onPermission(params),
    elicitation: (params: any) => onElicitation(params),
  }
}

export const user = (text: string, id?: string) => ({
  role: "user",
  content: [{ type: "text", text }],
  ...(id ? { providerOptions: { antigravityAcp: { messageId: id } } } : {}),
})
/** An earlier reply of this profile (agy's own turn, not another model's). */
export const reply = (text: string) => ({ role: "assistant", content: [{ type: "text", text }], providerOptions: { "antigravity-acp": { acp: true } } })
export const chunk = (text: string) => ({ sessionUpdate: "agent_message_chunk", content: { type: "text", text } })
export const command = (id: string, line: string, extra: Record<string, unknown> = {}) => ({
  sessionUpdate: "tool_call", toolCallId: id, name: "run_command", kind: "execute", status: "in_progress", title: line,
  rawInput: { CommandLine: line, ...extra },
})
export const commandEnd = (id: string, line: string, status = "completed") => ({
  sessionUpdate: "tool_call_update", toolCallId: id, name: "run_command", kind: "execute", status, title: line,
  rawInput: { CommandLine: line }, rawOutput: { output: "Command exited with code 0." },
})

export function collect(stream: ReadableStream<any>) {
  const parts: any[] = []
  const reader = stream.getReader()
  const done = (async () => {
    while (true) {
      const { done, value } = await reader.read()
      if (done) return parts
      parts.push(value)
    }
  })()
  return { parts, done }
}

export async function step(bridge: SessionBridgeManager, prompt: any[], abortSignal?: AbortSignal) {
  const { stream } = await bridge.createLanguageModel("gemini-4-neon").doStream({
    prompt, headers: { "x-opencode-session-id": SID }, abortSignal,
  } as any)
  return collect(stream)
}

export const texts = (parts: any[]) => parts.filter((p) => p.type === "text-delta").map((p) => p.delta)
export const finishes = (parts: any[]) => parts.filter((p) => p.type === "finish").map((p) => p.finishReason.raw)
export const results = (parts: any[]) => parts.filter((p) => p.type === "tool-result").map((p) => p.result)
export const commandRows = (bridge: SessionBridgeManager) =>
  bridge.getActivity(SID).items.filter((i) => i.kind === "command").map((i) => `${i.label} | ${i.lastAction}`)

