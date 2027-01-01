import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test"
import { Effect, Stream } from "effect"
import plugin from "../src/index.js"
import { QUIET_TEXT, SessionBridgeManager, resetSharedCatalogForTests } from "../src/session-bridge.js"
import { AGY_COMPACTION_METADATA_KEY, annotateOwnCheckpoint, restoreMessageIds, withMessageIdMarker } from "../src/history-sanitizer.js"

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

const SID = "ses-steer"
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
  readonly text: string
  readonly resolve: (value: any) => void
  readonly reject: (error: Error) => void
}

function makeBridge(options: { steerAttachMs?: number } = {}) {
  const prompts: SentPrompt[] = []
  const cancels: string[] = []
  let onUpdate!: (sid: string, update: any) => void
  let onExit!: (code: number | null, signal: null, tail: string) => void
  const bridge = new SessionBridgeManager(makeMockCtx(), "/tmp/acp-test-dir", undefined, {
    discoverModels: async () => [],
    steerAttachMs: options.steerAttachMs,
    createProc: (opts: any) => {
      onUpdate = opts.onUpdate
      onExit = opts.onExit
      return {
        isClosed: false, initialize: async () => ({}), authenticate: async () => ({}),
        newSession: async () => ({ sessionId: "acp-steer" }),
        resumeSession: async (params: any) => ({ sessionId: params.sessionId }),
        setModel: async () => {}, setMode: async () => {}, setConfigOption: async () => {},
        closeSession: async () => {}, notifyCancel: () => {}, dispose: async () => {},
        cancel: async (sid: string) => {
          cancels.push(sid)
          for (const p of prompts) p.resolve({ stopReason: "cancelled" })
        },
        prompt: (_sid: string, blocks: any[]) => new Promise((resolve, reject) => {
          prompts.push({ text: blocks.map((b) => b.text).join(""), resolve, reject })
        }),
      } as any
    },
  })
  const update = (u: any) => onUpdate("acp-steer", u)
  const exit = () => onExit(1, null, "crashed")
  return { bridge, prompts, cancels, update, exit }
}

const user = (text: string, id?: string) => ({
  role: "user",
  content: [{ type: "text", text }],
  ...(id ? { providerOptions: { antigravityAcp: { messageId: id } } } : {}),
})
/** A user message as OpenCode 2.6 hands it to the model: the hook's ID marker, nothing else. */
const user26 = (text: string, id: string) => {
  const { id: _id, ...message } = withMessageIdMarker({ id, role: "user", content: [{ type: "text", text }] })
  return message
}
const reply = (text: string) => ({ role: "assistant", content: [{ type: "text", text }] })
const chunk = (text: string) => ({ sessionUpdate: "agent_message_chunk", content: { type: "text", text } })

/** Reads a stream in the background; `parts` fills as they arrive. */
function collect(stream: ReadableStream<any>) {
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

async function step(bridge: SessionBridgeManager, prompt: any[]) {
  const { stream } = await bridge.createLanguageModel("gemini-4-neon").doStream({
    prompt, headers: { "x-opencode-session-id": SID },
  } as any)
  return collect(stream)
}

const texts = (parts: any[]) => parts.filter((p) => p.type === "text-delta").map((p) => p.delta)
const finishes = (parts: any[]) => parts.filter((p) => p.type === "finish").map((p) => p.finishReason.raw)
const unified = (parts: any[]) => parts.filter((p) => p.type === "finish").map((p) => p.finishReason.unified)

describe("Send now", () => {
  test("a steered message goes to agy at once; the step ends and the next request continues the same agy turn", async () => {
    const { bridge, prompts, update } = makeBridge()
    try {
      const first = await step(bridge, [user("go", "msg_u1")])
      update(chunk("working"))
      expect(bridge.steerSession(SID, "msg_s1", "also do X")).toBe(true)
      await first.done
      expect(prompts.map((p) => p.text)).toEqual(["go", "also do X"])
      expect(texts(first.parts)).toEqual(["working"])
      expect(finishes(first.parts)).toEqual(["steer"])
      // agy ends the first prompt for the second one: not the end of the turn.
      prompts[0].resolve({ stopReason: "end_turn" })
      await tick()
      update(chunk("did X too"))
      const second = await step(bridge, [user("go", "msg_u1"), reply("working"), user("also do X", "msg_s1")])
      await tick()
      prompts[1].resolve({ stopReason: "end_turn" })
      await second.done
      expect(prompts).toHaveLength(2)
      expect(texts(second.parts)).toEqual(["did X too"])
      expect(finishes(second.parts)).toEqual(["end_turn"])
      expect(bridge.getState(SID).busy).toBe(false)
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a retry after the continued turn failed sends the steered message again", async () => {
    const { bridge, prompts, exit, update } = makeBridge()
    try {
      const first = await step(bridge, [user("go", "msg_u1")])
      update(chunk("working"))
      bridge.steerSession(SID, "msg_s1", "also do X")
      await first.done
      const continued = [user("go", "msg_u1"), user("also do X", "msg_s1")]
      const second = await step(bridge, continued)
      await tick()
      exit()
      await second.done
      expect(second.parts.some((p) => p.type === "error")).toBe(true)
      const retry = await step(bridge, continued)
      await tick(20)
      expect(prompts.map((p) => p.text)).toEqual(["go", "also do X", "also do X"])
      prompts[2].resolve({ stopReason: "end_turn" })
      await retry.done
      expect(finishes(retry.parts)).toEqual(["end_turn"])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("agy refusing the steered message's prompt doesn't end the turn; OpenCode delivers the message as usual", async () => {
    const { bridge, prompts, update } = makeBridge()
    try {
      const first = await step(bridge, [user("go", "msg_u1")])
      update({ sessionUpdate: "tool_call", toolCallId: "run", name: "run_command", kind: "execute", status: "in_progress", rawInput: { CommandLine: "x" } })
      expect(bridge.steerSession(SID, "msg_s1", "also do X")).toBe(true)
      prompts[1].reject(new Error("JSON-RPC error: prompt already in progress"))
      await tick(20)
      expect(first.parts.some((p) => p.type === "error" || p.type === "finish")).toBe(false)
      update({ sessionUpdate: "tool_call_update", toolCallId: "run", status: "completed", rawOutput: "ok" })
      update(chunk("still on it"))
      await tick(20)
      expect(finishes(first.parts)).toEqual([])
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done
      expect(texts(first.parts)).toEqual(["still on it"])
      expect(finishes(first.parts)).toEqual(["end_turn"])
      const next = await step(bridge, [user("go", "msg_u1"), reply("still on it"), user("also do X", "msg_s1")])
      await tick(20)
      // A new turn, as for any message agy doesn't have (its history is replayed to it here).
      expect(prompts).toHaveLength(3)
      expect(prompts[2].text.endsWith("also do X")).toBe(true)
      prompts[2].resolve({ stopReason: "end_turn" })
      await next.done
      expect(finishes(next.parts)).toEqual(["end_turn"])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a steered prompt refused after the earlier one ended: that one ends the turn", async () => {
    const { bridge, prompts, update } = makeBridge()
    try {
      const first = await step(bridge, [user("go", "msg_u1")])
      update({ sessionUpdate: "tool_call", toolCallId: "run", name: "run_command", kind: "execute", status: "in_progress", rawInput: { CommandLine: "x" } })
      bridge.steerSession(SID, "msg_s1", "also do X")
      bridge.steerDeliveryChanged(SID, "msg_s1", "queue")
      update({ sessionUpdate: "tool_call_update", toolCallId: "run", status: "completed", rawOutput: "ok" })
      prompts[0].resolve({ stopReason: "end_turn" })
      await tick(20)
      expect(finishes(first.parts)).toEqual([])
      prompts[1].reject(new Error("JSON-RPC error: refused"))
      await first.done
      expect(finishes(first.parts)).toEqual(["end_turn"])
      expect(bridge.getState(SID).busy).toBe(false)
    } finally {
      await bridge.disposeAll()
    }
  })

  test("the inbox event of the message that started the turn, arriving late, sends nothing", async () => {
    const { bridge, prompts } = makeBridge()
    try {
      const first = await step(bridge, [user("go", "msg_u1")])
      expect(bridge.steerSession(SID, "msg_u1", "go")).toBe(true)
      await tick(20)
      expect(prompts.map((p) => p.text)).toEqual(["go"])
      expect(finishes(first.parts)).toEqual([])
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done
      expect(finishes(first.parts)).toEqual(["end_turn"])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("the step never ends between a native tool's call and its result", async () => {
    const { bridge, prompts, update } = makeBridge()
    try {
      const first = await step(bridge, [user("go", "msg_u1")])
      update({ sessionUpdate: "tool_call", toolCallId: "run", name: "run_command", kind: "execute", status: "in_progress", rawInput: { CommandLine: "sleep 5" } })
      expect(bridge.steerSession(SID, "msg_s1", "still there?")).toBe(true)
      await tick(20)
      expect(finishes(first.parts)).toEqual([])
      update({ sessionUpdate: "tool_call_update", toolCallId: "run", status: "completed", rawOutput: "slept" })
      await first.done
      const order = first.parts.map((p) => p.type).filter((t) => t === "tool-call" || t === "tool-result" || t === "finish")
      expect(order).toEqual(["tool-call", "tool-result", "finish"])
      expect(finishes(first.parts)).toEqual(["steer"])
      expect(prompts.map((p) => p.text)).toEqual(["go", "still there?"])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a slash command is left to OpenCode's normal delivery; a path is not a command", async () => {
    const { bridge, prompts, update } = makeBridge()
    try {
      const first = await step(bridge, [user("go", "msg_u1")])
      update(chunk("working"))
      expect(bridge.steerSession(SID, "msg_s1", "/compact")).toBe(false)
      expect(bridge.steerSession(SID, "msg_s2", "  /review now")).toBe(false)
      expect(prompts.map((p) => p.text)).toEqual(["go"])
      expect(bridge.steerSession(SID, "msg_s3", "/src/index.ts is wrong")).toBe(true)
      expect(prompts.map((p) => p.text)).toEqual(["go", "/src/index.ts is wrong"])
      await first.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a message sent as the turn finishes is left to OpenCode (a follow-up turn)", async () => {
    const { bridge, prompts } = makeBridge()
    try {
      const first = await step(bridge, [user("go", "msg_u1")])
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done
      expect(bridge.steerSession(SID, "msg_s1", "late")).toBe(false)
      expect(prompts).toHaveLength(1)
    } finally {
      await bridge.disposeAll()
    }
  })

  test("several steered messages: one hand-over, one continuation", async () => {
    const { bridge, prompts, update } = makeBridge()
    try {
      const first = await step(bridge, [user("go", "msg_u1")])
      update(chunk("working"))
      expect(bridge.steerSession(SID, "msg_s1", "one")).toBe(true)
      expect(bridge.steerSession(SID, "msg_s2", "two")).toBe(true)
      expect(bridge.steerSession(SID, "msg_s1", "one")).toBe(true)
      await first.done
      expect(prompts.map((p) => p.text)).toEqual(["go", "one", "two"])
      prompts[0].resolve({ stopReason: "end_turn" })
      prompts[1].resolve({ stopReason: "end_turn" })
      update(chunk("both"))
      const second = await step(bridge, [user("go", "msg_u1"), user("one", "msg_s1"), user("two", "msg_s2")])
      await tick()
      prompts[2].resolve({ stopReason: "end_turn" })
      await second.done
      expect(texts(second.parts)).toEqual(["both"])
      expect(finishes(second.parts)).toEqual(["end_turn"])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a message switched to queue isn't handed over, and isn't sent again when OpenCode delivers it", async () => {
    const { bridge, prompts, update } = makeBridge()
    try {
      const first = await step(bridge, [user("go", "msg_u1")])
      update({ sessionUpdate: "tool_call", toolCallId: "run", name: "run_command", kind: "execute", status: "in_progress", rawInput: { CommandLine: "x" } })
      expect(bridge.steerSession(SID, "msg_s1", "queued")).toBe(true)
      bridge.steerDeliveryChanged(SID, "msg_s1", "queue")
      update({ sessionUpdate: "tool_call_update", toolCallId: "run", status: "completed", rawOutput: "ok" })
      prompts[0].resolve({ stopReason: "end_turn" })
      await tick()
      update(chunk("answered"))
      prompts[1].resolve({ stopReason: "end_turn" })
      await first.done
      expect(finishes(first.parts)).toEqual(["end_turn"])
      expect(texts(first.parts)).toEqual(["answered"])
      const later = await step(bridge, [user("go", "msg_u1"), reply("answered"), user("queued", "msg_s1")])
      await later.done
      expect(prompts).toHaveLength(2)
      expect(finishes(later.parts)).toEqual(["already_steered"])
      // Nothing to show: an invisible text, or OpenCode would ask agy again.
      expect(texts(later.parts)).toEqual([QUIET_TEXT])
      expect(unified(later.parts)).toEqual(["stop"])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a queued message delivered after the hand-over continues the turn", async () => {
    const { bridge, prompts, update } = makeBridge()
    try {
      const first = await step(bridge, [user("go", "msg_u1")])
      update(chunk("working"))
      bridge.steerSession(SID, "msg_s1", "queued later")
      await first.done
      bridge.steerDeliveryChanged(SID, "msg_s1", "queue")
      const second = await step(bridge, [user("go", "msg_u1"), user("queued later", "msg_s1")])
      prompts[1].resolve({ stopReason: "end_turn" })
      await second.done
      expect(prompts).toHaveLength(2)
      expect(finishes(second.parts)).toEqual(["end_turn"])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a steered message taken back before the boundary doesn't end the step", async () => {
    const { bridge, prompts, update } = makeBridge()
    try {
      const first = await step(bridge, [user("go", "msg_u1")])
      update({ sessionUpdate: "tool_call", toolCallId: "run", name: "run_command", kind: "execute", status: "in_progress", rawInput: { CommandLine: "x" } })
      bridge.steerSession(SID, "msg_s1", "never mind")
      bridge.cancelSteer(SID, "msg_s1")
      update({ sessionUpdate: "tool_call_update", toolCallId: "run", status: "completed", rawOutput: "ok" })
      await tick(20)
      expect(finishes(first.parts)).toEqual([])
      prompts[1].resolve({ stopReason: "end_turn" })
      await first.done
      expect(finishes(first.parts)).toEqual(["end_turn"])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("Stop during the hand-over cancels agy; the message isn't sent again when OpenCode delivers it later", async () => {
    const { bridge, prompts, cancels, update } = makeBridge()
    try {
      const first = await step(bridge, [user("go", "msg_u1")])
      update(chunk("working"))
      bridge.steerSession(SID, "msg_s1", "again")
      await first.done
      await bridge.handleInterrupt(SID, "Interrupted by user")
      expect(cancels).toEqual(["acp-steer"])
      expect(bridge.getState(SID).busy).toBe(false)
      const next = await step(bridge, [user("go", "msg_u1"), user("again", "msg_s1")])
      await next.done
      expect(prompts.map((p) => p.text)).toEqual(["go", "again"])
      expect(finishes(next.parts)).toEqual(["already_steered"])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("no next request after the hand-over: the turn is stopped after a bound", async () => {
    const { bridge, cancels, update } = makeBridge({ steerAttachMs: 40 })
    try {
      const first = await step(bridge, [user("go", "msg_u1")])
      update(chunk("working"))
      bridge.steerSession(SID, "msg_s1", "x")
      await first.done
      expect(bridge.getState(SID).busy).toBe(true)
      await tick(80)
      expect(cancels).toEqual(["acp-steer"])
      expect(bridge.getState(SID).busy).toBe(false)
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a continuation that holds only the turn's end shows nothing, and isn't an empty step for OpenCode", async () => {
    const { bridge, prompts, update } = makeBridge()
    try {
      const first = await step(bridge, [user("go", "msg_u1")])
      update(chunk("working"))
      bridge.steerSession(SID, "msg_s1", "x")
      await first.done
      // The step showed text: a normal "stop" (its footer shows).
      expect(unified(first.parts)).toEqual(["stop"])
      // agy ends its turn with nothing more to say before OpenCode attaches.
      prompts[0].resolve({ stopReason: "end_turn" })
      prompts[1].resolve({ stopReason: "end_turn" })
      await tick()
      const second = await step(bridge, [user("go", "msg_u1"), reply("working"), user("x", "msg_s1")])
      await second.done
      expect(texts(second.parts)).toEqual([QUIET_TEXT])
      expect(finishes(second.parts)).toEqual(["end_turn"])
      expect(unified(second.parts)).toEqual(["stop"])
      expect(bridge.getState(SID).busy).toBe(false)
    } finally {
      await bridge.disposeAll()
    }
  })

  test("the turn ending while handed over finishes in the continuation", async () => {
    const { bridge, prompts, update } = makeBridge()
    try {
      const first = await step(bridge, [user("go", "msg_u1")])
      update(chunk("working"))
      bridge.steerSession(SID, "msg_s1", "x")
      await first.done
      expect(unified(first.parts)).toEqual(["stop"])
      prompts[0].resolve({ stopReason: "end_turn" })
      update(chunk("final"))
      prompts[1].resolve({ stopReason: "end_turn" })
      await tick()
      const second = await step(bridge, [user("go", "msg_u1"), user("x", "msg_s1")])
      await second.done
      expect(texts(second.parts)).toEqual(["final"])
      expect(finishes(second.parts)).toEqual(["end_turn"])
      expect(unified(second.parts)).toEqual(["stop"])
      expect(bridge.getState(SID).busy).toBe(false)
    } finally {
      await bridge.disposeAll()
    }
  })
})

describe("OpenCode's run finished", () => {
  test("a turn left detached after a tool-call step is stopped", async () => {
    const { bridge, cancels } = makeBridge()
    try {
      bridge.updateContextSnapshot(SID, { systemText: "", agent: "build", tools: { skill: { description: "", input: { type: "object", properties: {} } } } })
      const first = await step(bridge, [user("go", "msg_u1")])
      const relayed = (bridge as any).handleIncomingMcpCall(SID, "skill", {}, new AbortController().signal)
      await first.done
      expect(finishes(first.parts)).toEqual(["tool_calls"])
      await bridge.endDetachedTurn(SID)
      expect(cancels).toEqual(["acp-steer"])
      expect(bridge.getState(SID).busy).toBe(false)
      expect(await relayed).toMatchObject({ isError: true })
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a turn waiting for a steered message's delivery, or still streaming, is left running", async () => {
    const { bridge, prompts, cancels, update } = makeBridge()
    try {
      const first = await step(bridge, [user("go", "msg_u1")])
      update(chunk("working"))
      await bridge.endDetachedTurn(SID)
      expect(bridge.getState(SID).busy).toBe(true)
      bridge.steerSession(SID, "msg_s1", "x")
      await first.done
      await bridge.endDetachedTurn(SID)
      expect(cancels).toEqual([])
      expect(bridge.getState(SID).busy).toBe(true)
      const second = await step(bridge, [user("go", "msg_u1"), user("x", "msg_s1")])
      prompts[1].resolve({ stopReason: "end_turn" })
      await second.done
      expect(finishes(second.parts)).toEqual(["end_turn"])
    } finally {
      await bridge.disposeAll()
    }
  })
})

describe("messages delivered with a step agy doesn't have", () => {
  test("a message OpenCode delivers with relayed tool results goes to agy in the same turn", async () => {
    const { bridge, prompts, update } = makeBridge()
    try {
      bridge.updateContextSnapshot(SID, { systemText: "", agent: "build", tools: { skill: { description: "", input: { type: "object", properties: {} } } } })
      const first = await step(bridge, [user("go", "msg_u1")])
      const relayed = (bridge as any).handleIncomingMcpCall(SID, "skill", {}, new AbortController().signal)
      await first.done
      const call = first.parts.find((p) => p.type === "tool-call")
      expect(finishes(first.parts)).toEqual(["tool_calls"])
      const second = await step(bridge, [
        user("go", "msg_u1"),
        { role: "assistant", content: [{ type: "tool-call", toolCallId: call.toolCallId, toolName: "skill", input: {} }] },
        { role: "tool", content: [{ type: "tool-result", toolCallId: call.toolCallId, toolName: "skill", output: { type: "text", value: "loaded" } }] },
        user("with a file", "msg_f1"),
      ])
      expect(await relayed).toMatchObject({ isError: false, content: [{ text: "loaded" }] })
      expect(prompts.map((p) => p.text)).toEqual(["go", "with a file"])
      prompts[0].resolve({ stopReason: "end_turn" })
      update(chunk("got both"))
      prompts[1].resolve({ stopReason: "end_turn" })
      await second.done
      expect(texts(second.parts)).toEqual(["got both"])
      expect(finishes(second.parts)).toEqual(["end_turn"])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a turn agy ended while handed over continues with a message agy doesn't have", async () => {
    const { bridge, prompts, update } = makeBridge()
    try {
      const first = await step(bridge, [user("go", "msg_u1")])
      update(chunk("working"))
      bridge.steerSession(SID, "msg_s1", "x")
      await first.done
      prompts[0].resolve({ stopReason: "end_turn" })
      prompts[1].resolve({ stopReason: "end_turn" })
      await tick()
      const second = await step(bridge, [user("go", "msg_u1"), user("x", "msg_s1"), user("and this file", "msg_f1")])
      await tick()
      expect(prompts.map((p) => p.text)).toEqual(["go", "x", "and this file"])
      update(chunk("file read"))
      prompts[2].resolve({ stopReason: "end_turn" })
      await second.done
      expect(texts(second.parts)).toEqual(["file read"])
      expect(finishes(second.parts)).toEqual(["end_turn"])
    } finally {
      await bridge.disposeAll()
    }
  })
  test("OpenCode 2.6 (IDs only in the hook's markers): a message agy doesn't have still reaches it, without the marker", async () => {
    const { bridge, prompts, update } = makeBridge()
    try {
      const first = await step(bridge, [user26("go", "msg_u1")])
      update(chunk("working"))
      bridge.steerSession(SID, "msg_s1", "x")
      await first.done
      prompts[0].resolve({ stopReason: "end_turn" })
      prompts[1].resolve({ stopReason: "end_turn" })
      await tick()
      // A subagent's result OpenCode delivered with the steered message (not sent at once).
      const second = await step(bridge, [user26("go", "msg_u1"), user26("x", "msg_s1"), user26("<subagent result>", "msg_r1")])
      await tick()
      expect(prompts.map((p) => p.text)).toEqual(["go", "x", "<subagent result>"])
      update(chunk("got it"))
      prompts[2].resolve({ stopReason: "end_turn" })
      await second.done
      expect(texts(second.parts)).toEqual(["got it"])
    } finally {
      await bridge.disposeAll()
    }
  })
})

describe("a message only OpenCode can hand over (it has files), and OpenCode's own nudge", () => {
  const FILE = { type: "file", data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", mediaType: "image/png", filename: "filter.png" }
  const withFile = (text: string, id: string) => {
    const message: any = user(text, id)
    message.content.push(FILE)
    return message
  }
  const NUDGE = "Your previous response had no visible output. Continue and produce a visible response."

  test("the step ends once it showed something, and the message reaches agy in the same turn", async () => {
    const { bridge, prompts, cancels, update } = makeBridge()
    try {
      const first = await step(bridge, [user("go", "msg_u1")])
      bridge.requestDelivery(SID, "msg_f1")
      await tick(20)
      // Nothing shown yet: ending the step now would leave OpenCode an empty reply.
      expect(finishes(first.parts)).toEqual([])
      update(chunk("working"))
      await first.done
      expect(texts(first.parts)).toEqual(["working"])
      expect(finishes(first.parts)).toEqual(["steer"])
      expect(prompts.map((p) => p.text)).toEqual(["go"])
      const second = await step(bridge, [user("go", "msg_u1"), reply("working"), withFile("Your previous response had no visible output. Please redesign the filter", "msg_f1")])
      await tick()
      expect(prompts).toHaveLength(2)
      expect(prompts[1].text).toContain("redesign the filter")
      prompts[0].resolve({ stopReason: "end_turn" })
      update(chunk("redesigned"))
      prompts[1].resolve({ stopReason: "end_turn" })
      await second.done
      expect(texts(second.parts)).toEqual(["redesigned"])
      expect(cancels).toEqual([])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("switched to the queue, or this turn's own: the step goes on; switched to \"send now\": it ends", async () => {
    const { bridge, prompts, update } = makeBridge()
    try {
      const first = await step(bridge, [user("go", "msg_u1")])
      bridge.requestDelivery(SID, "msg_u1")
      bridge.requestDelivery(SID, "msg_f1")
      bridge.steerDeliveryChanged(SID, "msg_f1", "queue")
      update(chunk("working"))
      await tick(20)
      expect(finishes(first.parts)).toEqual([])
      bridge.steerDeliveryChanged(SID, "msg_f1", "steer")
      await first.done
      expect(finishes(first.parts)).toEqual(["steer"])
      prompts[0].resolve({ stopReason: "end_turn" })
    } finally {
      await bridge.disposeAll()
    }
  })

  test("queued while OpenCode runs a tool: a turn OpenCode then leaves is still stopped", async () => {
    const { bridge, cancels } = makeBridge()
    try {
      bridge.updateContextSnapshot(SID, { systemText: "", agent: "build", tools: { skill: { description: "", input: { type: "object", properties: {} } } } })
      const first = await step(bridge, [user("go", "msg_u1")])
      void (bridge as any).handleIncomingMcpCall(SID, "skill", {}, new AbortController().signal)
      await first.done
      bridge.requestDelivery(SID, "msg_f1")
      bridge.steerDeliveryChanged(SID, "msg_f1", "queue")
      await bridge.endDetachedTurn(SID)
      expect(cancels).toEqual(["acp-steer"])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("OpenCode's \"no visible output\" message after a hand-over neither stops agy nor reaches it, and the message still gets its boundary", async () => {
    const { bridge, prompts, cancels, update } = makeBridge()
    try {
      const first = await step(bridge, [user("go", "msg_u1")])
      update(chunk("working"))
      bridge.requestDelivery(SID, "msg_f1")
      await first.done
      const nudged = await step(bridge, [user("go", "msg_u1"), reply("working"), user(NUDGE, "msg_n1")])
      await tick(20)
      expect(cancels).toEqual([])
      expect(prompts.map((p) => p.text)).toEqual(["go"])
      update(chunk("more"))
      await nudged.done
      expect(finishes(nudged.parts)).toEqual(["steer"])
      const third = await step(bridge, [user("go", "msg_u1"), reply("working"), user(NUDGE, "msg_n1"), reply("more"), withFile("look", "msg_f1")])
      await tick()
      expect(prompts).toHaveLength(2)
      expect(prompts[1].text).toContain("look")
      prompts[0].resolve({ stopReason: "end_turn" })
      prompts[1].resolve({ stopReason: "end_turn" })
      await third.done
    } finally {
      await bridge.disposeAll()
    }
  })
})

describe("messages delivered with a tool step around a compaction", () => {
  const CHECKPOINT = "<conversation-checkpoint>\nThe following is a summary and serialized record of earlier conversation.\n\n<summary>\nsummary\n</summary>\n</conversation-checkpoint>"
  const ownCheckpoint = () => {
    const messages: any[] = [{ ...user(CHECKPOINT, "msg_cp"), id: "msg_cp", metadata: { [AGY_COMPACTION_METADATA_KEY]: { profileId: "antigravity-acp", acpSessionId: "acp-steer" } } }]
    annotateOwnCheckpoint(messages, "antigravity-acp")
    const { id: _id, metadata: _metadata, ...checkpoint } = messages[0]
    return checkpoint
  }
  const toolStep = (id: string) => [
    { role: "assistant", content: [{ type: "tool-call", toolCallId: id, toolName: "skill", input: {} }] },
    { role: "tool", content: [{ type: "tool-result", toolCallId: id, toolName: "skill", output: { type: "text", value: "loaded" } }] },
  ]
  const answer = (text: string) => ({ role: "assistant", content: [{ type: "text", text, providerOptions: { "antigravity-acp": { acp: true } } }] })
  const end = { stopReason: "end_turn" }
  /** A chat whose agy compacts for a checkpoint and, still at it, calls an OpenCode tool. */
  async function compactingChat() {
    const host = makeBridge()
    const { bridge, prompts } = host
    bridge.updateContextSnapshot(SID, { systemText: "", agent: "build", tools: { skill: { description: "", input: { type: "object", properties: {} } } } })
    const hello = await step(bridge, [user("hello", "msg_u0")])
    prompts[0].resolve(end)
    await hello.done
    const base = [ownCheckpoint(), user("go", "msg_u1")]
    const first = await step(bridge, base)
    await tick(5)
    expect(prompts.map((p) => p.text)).toEqual(["hello", "/compact"])
    const relayed = (bridge as any).handleIncomingMcpCall(SID, "skill", {}, new AbortController().signal)
    await first.done
    const history = [...base, ...toolStep(first.parts.find((p) => p.type === "tool-call").toolCallId), user("<result 1>", "msg_r1"), user("<result 2>", "msg_r2")]
    const second = await step(bridge, history)
    await relayed
    await tick(5)
    expect(prompts).toHaveLength(2)
    return { ...host, history, second }
  }

  test("subagent results that come while agy compacts reach it right after, once", async () => {
    const { bridge, prompts, update, history, second } = await compactingChat()
    try {
      prompts[1].resolve(end)
      await tick(5)
      expect(prompts.slice(2).map((p) => p.text)).toEqual(["go", "<result 1><result 2>"])
      prompts[2].resolve(end)
      update(chunk("both in"))
      prompts[3].resolve(end)
      await second.done
      expect(texts(second.parts)).toEqual(["both in"])
      expect(finishes(second.parts)).toEqual(["end_turn"])
      const third = await step(bridge, [...history, answer("both in"), user("next", "msg_u2")])
      await tick(5)
      expect(prompts.slice(4).map((p) => p.text)).toEqual(["next"])
      prompts[4].resolve(end)
      await third.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a message sent while agy compacts is refused, then delivered and sent after the compaction", async () => {
    const { bridge, prompts, update, history, second } = await compactingChat()
    try {
      expect(bridge.steerSession(SID, "msg_late", "D, please")).toBe(false)
      prompts[1].resolve(end)
      await tick(5)
      update(chunk("first this"))
      await second.done
      expect(finishes(second.parts)).toEqual(["steer"])
      const third = await step(bridge, [...history, answer("first this"), user("D, please", "msg_late")])
      await tick(5)
      expect(prompts.at(-1)!.text).toBe("D, please")
      for (const p of prompts) p.resolve(end)
      await third.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("stopped before the compaction ended, they go with the next message", async () => {
    const { bridge, prompts, history, second } = await compactingChat()
    try {
      await bridge.handleInterrupt(SID, "Stopped")
      await second.done.catch(() => {})
      const third = await step(bridge, [...history, answer("partial"), user("continue", "msg_u2")])
      await tick(5)
      expect(prompts.at(-1)!.text).toBe("<result 1>\n\n<result 2>\n\ncontinue")
      prompts.at(-1)!.resolve(end)
      await third.done
      const sent = prompts.length
      const fourth = await step(bridge, [...history, answer("partial"), user("continue", "msg_u2"), answer("ok"), user("last", "msg_u3")])
      await tick(5)
      expect(prompts.slice(sent).map((p) => p.text)).toEqual(["last"])
      prompts.at(-1)!.resolve(end)
      await fourth.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("OpenCode folding the turn's own message into a checkpoint mid-turn doesn't lose a new one, nor repeat an old one", async () => {
    const { bridge, prompts, update } = makeBridge()
    try {
      bridge.updateContextSnapshot(SID, { systemText: "", agent: "build", tools: { skill: { description: "", input: { type: "object", properties: {} } } } })
      const hello = await step(bridge, [user("hello", "msg_u0")])
      prompts[0].resolve(end)
      await hello.done
      const first = await step(bridge, [user("hello", "msg_u0"), answer("hi"), user("go", "msg_u1")])
      const relayed = (bridge as any).handleIncomingMcpCall(SID, "skill", {}, new AbortController().signal)
      await first.done
      const second = await step(bridge, [ownCheckpoint(), user("hello", "msg_u0"), ...toolStep(first.parts.find((p) => p.type === "tool-call").toolCallId), user("<result 1>", "msg_r1")])
      await relayed
      await tick(5)
      expect(prompts.map((p) => p.text)).toEqual(["hello", "go", "<result 1>"])
      prompts[1].resolve(end)
      update(chunk("got it"))
      prompts[2].resolve(end)
      await second.done
      expect(texts(second.parts)).toEqual(["got it"])
    } finally {
      await bridge.disposeAll()
    }
  })
})

describe("Send now wiring", () => {
  test("text-only steer items (a subagent's result too) reach the bridge, others don't; user messages are tagged with their IDs", async () => {
    const hooks = new Map<string, (input: any) => Effect.Effect<void>>()
    const has = spyOn(SessionBridgeManager.prototype, "hasSession").mockReturnValue(true)
    const steered: unknown[][] = []
    const steer = spyOn(SessionBridgeManager.prototype, "steerSession").mockImplementation((...args: any[]) => {
      steered.push(args)
      return true
    })
    const cancelled: unknown[][] = []
    const cancel = spyOn(SessionBridgeManager.prototype, "cancelSteer").mockImplementation((...args: any[]) => void cancelled.push(args))
    const requested: unknown[][] = []
    const request = spyOn(SessionBridgeManager.prototype, "requestDelivery").mockImplementation((...args: any[]) => void requested.push(args))
    const changed: unknown[][] = []
    const change = spyOn(SessionBridgeManager.prototype, "steerDeliveryChanged").mockImplementation((...args: any[]) => void changed.push(args))
    const ended: unknown[][] = []
    const end = spyOn(SessionBridgeManager.prototype, "endDetachedTurn").mockImplementation(async (...args: any[]) => void ended.push(args))
    const event = (type: string, data: any) => ({ type, data: { sessionID: SID, ...data } })
    const events = [
      event("session.inbox.enqueued", { inboxID: "msg_a", item: { type: "user", delivery: "steer", payload: { text: "now" } } }),
      event("session.inbox.enqueued", { inboxID: "msg_b", item: { type: "user", delivery: "steer", payload: { text: "file", files: [{}] } } }),
      event("session.inbox.enqueued", { inboxID: "msg_c", item: { type: "user", delivery: "queue", payload: { text: "later" } } }),
      event("session.inbox.enqueued", { inboxID: "msg_r", item: { type: "synthetic", delivery: "steer", payload: { text: "<subagent result>", metadata: { source: "subagent" } } } }),
      event("session.inbox.enqueued", { inboxID: "msg_w", item: { type: "synthetic", delivery: "queue", payload: { text: "wake" } } }),
      event("session.inbox.cancelled", { inboxID: "msg_a" }),
      event("session.inbox.delivery.changed", { inboxID: "msg_a", delivery: "queue" }),
      event("session.execution.succeeded", {}),
    ]
    const ctx = {
      options: { profiles: [{ id: "antigravity-acp", runner: { type: "native" } }] },
      location: { directory: process.cwd() },
      storage: {
        get: (key: string) => Effect.succeed(key.endsWith(":model-catalog:v1")
          ? { updatedAt: Date.now(), models: [{ id: "gemini-4-neon", name: "Neon", family: "gemini", defaultAcpModelId: "gemini-4-neon", variants: [] }] }
          : undefined),
        set: () => Effect.void,
      },
      provider: { transform: () => Effect.void, reload: () => Effect.void },
      aisdk: { hook: () => Effect.void },
      session: { get: () => Effect.succeed({}), hook: (name: string, hook: any) => Effect.sync(() => void hooks.set(name, hook)) },
      agent: { transform: () => Effect.void, reload: () => Effect.void },
      event: { subscribe: () => Stream.fromIterable(events) },
      rpc: { register: () => Effect.succeed({ events: { emit: () => Effect.void } }) },
    }
    const previousConfigDir = process.env.OPENCODE_CONFIG_DIR
    process.env.OPENCODE_CONFIG_DIR = `${process.cwd()}/test/nonexistent-steer-config`
    try {
      await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
        yield* plugin.effect(ctx as any) as any
        yield* Effect.promise(() => tick(20))
        const context: any = {
          sessionID: SID, model: { providerID: "antigravity-acp", modelID: "gemini-4-neon" }, agent: "build", tools: {}, system: [],
          messages: [{ id: "msg_u1", role: "user", content: [{ type: "text", text: "hi" }] }],
        }
        yield* hooks.get("context")!(context)
        // OpenCode 2.6 passes on only the parts: the ID travels in a marker part, restored on the request.
        const parts = context.messages[0].content
        expect(parts).toHaveLength(2)
        expect(restoreMessageIds([{ role: "user", content: parts }] as any)).toEqual([
          { role: "user", content: [{ type: "text", text: "hi" }], providerOptions: { antigravityAcp: { messageId: "msg_u1" } } },
        ] as any)
      })))
      expect(steered).toEqual([[SID, "msg_a", "now"], [SID, "msg_r", "<subagent result>"]])
      expect(requested).toEqual([[SID, "msg_b"]])
      expect(cancelled).toEqual([[SID, "msg_a"]])
      expect(changed).toEqual([[SID, "msg_a", "queue"]])
      expect(ended).toEqual([[SID]])
    } finally {
      has.mockRestore()
      steer.mockRestore()
      cancel.mockRestore()
      change.mockRestore()
      request.mockRestore()
      end.mockRestore()
      if (previousConfigDir === undefined) delete process.env.OPENCODE_CONFIG_DIR
      else process.env.OPENCODE_CONFIG_DIR = previousConfigDir
    }
  })
})
