import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { SessionBridgeManager, resetSharedCatalogForTests } from "../src/session-bridge.js"

let previousPreamble: string | undefined
beforeEach(() => {
  previousPreamble = process.env.ANTIGRAVITY_ACP_PREAMBLE
  process.env.ANTIGRAVITY_ACP_PREAMBLE = "off"
})
afterEach(() => {
  if (previousPreamble === undefined) delete process.env.ANTIGRAVITY_ACP_PREAMBLE
  else process.env.ANTIGRAVITY_ACP_PREAMBLE = previousPreamble
  resetSharedCatalogForTests()
})

const SID = "ses-host"
const ACP = "acp-host"
const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))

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
  readonly resolve: (value: any) => void
  readonly reject: (error: Error) => void
}

export function makeHost(options: Record<string, unknown> = {}) {
  const prompts: SentPrompt[] = []
  const cancels: string[] = []
  const closed: string[] = []
  const forks: string[] = []
  const modes: Array<[string, string]> = []
  const activity: any[] = []
  const wakes: string[] = []
  let onUpdate!: (sid: string, update: any) => void
  let onPermission!: (params: any) => Promise<any>
  let onElicitation!: (params: any) => Promise<any>
  let forkCount = 0
  const bridge = new SessionBridgeManager(makeMockCtx(), "/tmp/acp-test-dir", undefined, {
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
        notifyCancel: () => {}, dispose: async () => {},
        toAgyPath: (p: string) => p,
        cancel: async (sid: string) => {
          cancels.push(sid)
          for (const p of prompts) if (p.sid === sid) p.resolve({ stopReason: "cancelled" })
        },
        prompt: (sid: string, blocks: any[]) => new Promise((resolve, reject) => {
          prompts.push({ sid, text: blocks.map((b) => b.text).join(""), resolve, reject })
        }),
      } as any
    },
  } as any)
  const update = (u: any, sid = ACP) => onUpdate(sid, u)
  return {
    bridge, prompts, cancels, closed, forks, modes, activity, wakes, update,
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
const results = (parts: any[]) => parts.filter((p) => p.type === "tool-result").map((p) => p.result)
const commandRows = (bridge: SessionBridgeManager) =>
  bridge.getActivity(SID).items.filter((i) => i.kind === "command").map((i) => `${i.label} | ${i.lastAction}`)

describe("commands belong to the chat", () => {
  test("a background command's card closes at once, so it doesn't hold a steered message's hand-over", async () => {
    const { bridge, prompts, update } = makeHost()
    try {
      const first = await step(bridge, [user("start the server", "msg_u1")])
      update(command("c1", "npm run dev", { IsDaemon: true, WaitMsBeforeAsync: 500 }))
      update(chunk("started"))
      expect(bridge.steerSession(SID, "msg_s1", "also run lint")).toBe(true)
      await first.done
      expect(prompts.map((p) => p.text)).toEqual(["start the server", "also run lint"])
      expect(finishes(first.parts)).toEqual(["steer"])
      expect(results(first.parts)).toEqual([{ status: "background", message: "Started in the background. It shows in Running now until it ends." }])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("Running now lists agy's commands and keeps a background one after the turn, until agy reports its end", async () => {
    const { bridge, prompts, update, activity } = makeHost()
    try {
      const turn = await step(bridge, [user("start the server", "msg_u1")])
      update(command("c1", "npm run dev", { IsDaemon: true }))
      update(command("c2", "npm test"))
      expect(commandRows(bridge)).toEqual([
        "$ npm run dev | Running in the background",
        "$ npm test | Antigravity is waiting for it",
      ])
      update(commandEnd("c2", "npm test"))
      prompts[0].resolve({ stopReason: "end_turn" })
      await turn.done
      expect(commandRows(bridge)).toEqual(["$ npm run dev | Running in the background"])
      // agy reports the end with no prompt running.
      update(commandEnd("c1", "npm run dev"))
      expect(commandRows(bridge)).toEqual([])
      expect(activity.at(-1)?.items).toEqual([])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a command still running as the turn ends carries on in the background instead of failing its card", async () => {
    const { bridge, prompts, update } = makeHost()
    try {
      const turn = await step(bridge, [user("build", "msg_u1")])
      update(command("c1", "make all"))
      prompts[0].resolve({ stopReason: "end_turn" })
      await turn.done
      const result = turn.parts.find((p) => p.type === "tool-result")
      expect(result?.isError).toBe(false)
      expect(result?.result?.status).toBe("background")
      expect(commandRows(bridge)).toEqual(["$ make all | Running in the background"])
    } finally {
      await bridge.disposeAll()
    }
  })
})

describe("Stop spares background work", () => {
  test("Stop while a background command runs: no session/cancel, agy is told what to stop and what to leave", async () => {
    const { bridge, prompts, cancels, update } = makeHost()
    try {
      const first = await step(bridge, [user("start the server", "msg_u1")])
      update(command("c1", "npm run dev", { IsDaemon: true }))
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done
      const second = await step(bridge, [user("start the server", "msg_u1"), reply("started"), user("now run the tests", "msg_u2")])
      update(command("c2", "npm test"))
      await bridge.handleInterrupt(SID, "Interrupted by user", "cancelled")
      await second.done
      expect(cancels).toEqual([])
      expect(second.parts.some((p) => p.type === "error" && /Interrupted by user/.test(p.error.message))).toBe(true)
      expect(prompts).toHaveLength(3)
      expect(prompts[2].text).toContain("the user pressed Stop")
      expect(prompts[2].text).toContain("`npm test`")
      expect(prompts[2].text).toContain("Leave these background commands running")
      expect(prompts[2].text).toContain("`npm run dev`")
      expect(bridge.getActivity(SID).items.map((i) => i.label)).toEqual(["$ npm run dev", "$ npm test"])
      // Nothing was cancelled, so the next message goes to agy at once (no settle wait, no new process).
      const started = Date.now()
      const third = await step(bridge, [user("start the server", "msg_u1"), reply("started"), user("now run the tests", "msg_u2"), user("status?", "msg_u3")])
      await tick()
      expect(Date.now() - started).toBeLessThan(1000)
      expect(prompts.map((p) => p.text).at(-1)).toBe("status?")
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await third.done
      expect(finishes(third.parts)).toEqual(["end_turn"])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("Stop with nothing in the background cancels as before", async () => {
    const { bridge, prompts, cancels, update } = makeHost()
    try {
      const turn = await step(bridge, [user("run the tests", "msg_u1")])
      update(command("c1", "npm test"))
      await bridge.handleInterrupt(SID, "Interrupted by user", "cancelled")
      await turn.done
      expect(cancels).toEqual([ACP])
      expect(prompts).toHaveLength(1)
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a request superseding the turn while background work runs sends its prompt without cancelling", async () => {
    const { bridge, prompts, cancels, update } = makeHost()
    try {
      const first = await step(bridge, [user("start the server", "msg_u1")])
      update(command("c1", "npm run dev", { IsDaemon: true }))
      // A new request that doesn't continue this turn.
      const second = await step(bridge, [user("something else", "msg_u9")])
      await first.done
      await tick()
      expect(cancels).toEqual([])
      expect(prompts.map((p) => p.text)).toEqual(["start the server", "something else"])
      prompts[1].resolve({ stopReason: "end_turn" })
      await second.done
      expect(bridge.getActivity(SID).items.map((i) => i.label)).toEqual(["$ npm run dev"])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("Stop through the request's abort signal spares background work too", async () => {
    const { bridge, prompts, cancels, update } = makeHost()
    try {
      const controller = new AbortController()
      const turn = await step(bridge, [user("start the server", "msg_u1")], controller.signal)
      update(command("c1", "npm run dev", { IsDaemon: true }))
      controller.abort()
      await turn.done
      await tick()
      expect(cancels).toEqual([])
      expect(prompts.at(-1)?.text).toContain("the user pressed Stop")
    } finally {
      await bridge.disposeAll()
    }
  })
})
