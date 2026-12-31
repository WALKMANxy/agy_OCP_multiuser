import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test"
import { Effect, Stream } from "effect"
import {
  AGY_COMPACTION_METADATA_KEY,
  annotateOwnCheckpoint,
  buildThinAcpPromptBlocks,
  findForeignCheckpointAnnotation,
  findOwnCheckpointAnnotation,
} from "../src/history-sanitizer.js"
import plugin from "../src/index.js"
import { SessionBridgeManager, resetSharedCatalogForTests } from "../src/session-bridge.js"
import { WAKE_TEXT } from "../src/background.js"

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

const PROFILE = "antigravity-acp"
const SID = "ses-compact"
const CHECKPOINT_TEXT = "<conversation-checkpoint>\nThe following is a summary and serialized record of earlier conversation.\n\n<summary>\nsummary\n</summary>\n</conversation-checkpoint>"

function makeMockCtx(store = new Map<string, unknown>()) {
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

/** A request whose context hook annotated an own checkpoint for agy session `acpSessionId`. */
function promptFromCheckpoint(acpSessionId: string, text = "next", checkpointId = "msg_cp1") {
  const messages: any[] = [
    { id: checkpointId, role: "user", content: [{ type: "text", text: CHECKPOINT_TEXT }], metadata: { [AGY_COMPACTION_METADATA_KEY]: { profileId: PROFILE, acpSessionId } } },
    { id: "msg_u2", role: "user", content: [{ type: "text", text }] },
  ]
  annotateOwnCheckpoint(messages, PROFILE)
  return messages.map(({ id: _id, metadata: _metadata, ...message }) => message)
}

type PromptFn = (sid: string, blocks: any[], update: (u: any) => void) => Promise<any>

function makeBridge(prompt: PromptFn, options: { compactionWaitMs?: number; store?: Map<string, unknown> } = {}) {
  const store = options.store ?? new Map<string, unknown>([[`${PROFILE}:session:${SID}`, "acp-1"]])
  const sent: string[] = []
  const cancels: string[] = []
  const bridge = new SessionBridgeManager(makeMockCtx(store), "/tmp/acp-test-dir", undefined, {
    discoverModels: async () => [],
    compactionWaitMs: options.compactionWaitMs,
    createProc: ({ onUpdate }: any) => ({
      isClosed: false, initialize: async () => ({}), authenticate: async () => ({}),
      newSession: async () => ({ sessionId: "acp-new" }),
      resumeSession: async (params: any) => ({ sessionId: params.sessionId }),
      setModel: async () => {}, setMode: async () => {}, setConfigOption: async () => {},
      closeSession: async () => {}, notifyCancel: () => {}, dispose: async () => {},
      cancel: async (sid: string) => { cancels.push(sid) },
      prompt: (sid: string, blocks: any[]) => {
        sent.push(blocks.map((b) => b.text).join(""))
        return prompt(sid, blocks, (u) => onUpdate?.(sid, u))
      },
    }) as any,
  })
  return { bridge, sent, cancels, store }
}

async function run(bridge: SessionBridgeManager, prompt: any[]) {
  const { stream } = await bridge.createLanguageModel("gemini-4-neon").doStream({
    prompt, headers: { "x-opencode-session-id": SID },
  } as any)
  return Array.fromAsync(stream as any) as Promise<any[]>
}

const progress = (parts: any[]) => parts
  .filter((p) => p.type === "reasoning-delta" && String(p.id).startsWith("p_"))
  .flatMap((p) => p.delta.trimEnd().split("\n"))

const isCompact = (blocks: any[]) => blocks.length === 1 && blocks[0].text === "/compact"

describe("own checkpoint annotation", () => {
  test("names the agy session and checkpoint, and never reaches agy as text", () => {
    const prompt = promptFromCheckpoint("acp-1")
    expect(findOwnCheckpointAnnotation(prompt as any)).toEqual({ id: "acp-1.msg_cp1", acpSessionId: "acp-1" })
    expect(findForeignCheckpointAnnotation(prompt as any)).toBeUndefined()
    const asLatest = [prompt[0]]
    expect(buildThinAcpPromptBlocks(asLatest as any).map((b: any) => b.text).join("")).not.toContain("agy-own-checkpoint")
  })

  test("a checkpoint without an agy session, or from another profile, is not annotated", () => {
    const messages: any[] = [{ id: "c", role: "user", content: [{ type: "text", text: CHECKPOINT_TEXT }], metadata: { [AGY_COMPACTION_METADATA_KEY]: { profileId: PROFILE } } }]
    expect(annotateOwnCheckpoint(messages, PROFILE)).toBeUndefined()
    messages[0].metadata[AGY_COMPACTION_METADATA_KEY] = { profileId: "antigravity-acp-other", acpSessionId: "acp-1" }
    expect(annotateOwnCheckpoint(messages, PROFILE)).toBeUndefined()
  })
})

describe("agy compacts at the checkpoint OpenCode applied", () => {
  test("sends /compact first, once, then the user's message, and ignores the /compact turn's usage", async () => {
    const { bridge, sent } = makeBridge(async (_sid, blocks, update) => {
      update({ sessionUpdate: "usage_update", used: isCompact(blocks) ? 78_509 : 10_853, size: 1_048_576 })
      if (isCompact(blocks)) update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "compacted text" } })
      else update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "answer" } })
      return { stopReason: "end_turn" }
    })
    try {
      const parts = await run(bridge, promptFromCheckpoint("acp-1"))
      expect(sent).toEqual(["/compact", "next"])
      expect(progress(parts)).toEqual(["Compacting context…", "Context compacted"])
      expect(parts.filter((p) => p.type === "text-delta").map((p) => p.delta)).toEqual(["answer"])
      expect(parts.at(-1)).toMatchObject({ type: "finish", usage: { raw: { contextUsed: 10_853 } } })
      // The same checkpoint again (the next turn): agy is not asked twice.
      await run(bridge, promptFromCheckpoint("acp-1", "again"))
      expect(sent).toEqual(["/compact", "next", "again"])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a wake-up or /bg put back after the checkpoint: the checkpoint is a boundary, never sent as a prompt", async () => {
    const { bridge, sent } = makeBridge(async (_sid, blocks, update) => {
      if (!isCompact(blocks)) update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "answer" } })
      return { stopReason: "end_turn" }
    })
    try {
      for (const text of [WAKE_TEXT, "/bg"]) {
        const prompt = promptFromCheckpoint("acp-1", text, `msg_cp_${text.length}`)
        await run(bridge, prompt)
      }
      expect(sent.some((t) => t.includes("conversation-checkpoint"))).toBe(false)
    } finally {
      await bridge.disposeAll()
    }
  })

  test("the attempt is remembered across a plugin reload", async () => {
    const store = new Map<string, unknown>([[`${PROFILE}:session:${SID}`, "acp-1"]])
    const ok = async () => ({ stopReason: "end_turn" })
    const first = makeBridge(ok, { store })
    await run(first.bridge, promptFromCheckpoint("acp-1"))
    await first.bridge.disposeAll()
    const second = makeBridge(ok, { store })
    try {
      await run(second.bridge, promptFromCheckpoint("acp-1", "after reload"))
      expect(second.sent).toEqual(["after reload"])
    } finally {
      await second.bridge.disposeAll()
    }
  })

  test("a checkpoint made for another agy session is not compacted for", async () => {
    const { bridge, sent } = makeBridge(async () => ({ stopReason: "end_turn" }))
    try {
      await run(bridge, promptFromCheckpoint("acp-old"))
      expect(sent).toEqual(["next"])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a failed /compact still sends the user's message, with a status line, and is not retried", async () => {
    const { bridge, sent } = makeBridge(async (_sid, blocks) => {
      if (isCompact(blocks)) throw new Error("compact failed")
      return { stopReason: "end_turn" }
    })
    try {
      const parts = await run(bridge, promptFromCheckpoint("acp-1"))
      expect(sent).toEqual(["/compact", "next"])
      expect(progress(parts)).toEqual(["Compacting context…", "agy could not compact the context; continuing with your message."])
      expect(parts.at(-1)).toMatchObject({ type: "finish", finishReason: { unified: "stop" } })
      await run(bridge, promptFromCheckpoint("acp-1", "again"))
      expect(sent).toEqual(["/compact", "next", "again"])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a /compact that takes too long is not waited for past the bound", async () => {
    const { bridge, sent } = makeBridge(async (_sid, blocks) => {
      if (isCompact(blocks)) return new Promise(() => {})
      return { stopReason: "end_turn" }
    }, { compactionWaitMs: 50 })
    try {
      const parts = await run(bridge, promptFromCheckpoint("acp-1"))
      expect(sent).toEqual(["/compact", "next"])
      expect(progress(parts).at(-1)).toBe("agy's compaction is taking too long; continuing with your message.")
    } finally {
      await bridge.disposeAll()
    }
  })

  test("Stop during the compaction cancels it and never sends the user's message", async () => {
    let settleCompact!: (value: any) => void
    const { bridge, sent, cancels } = makeBridge(async (_sid, blocks) => {
      if (isCompact(blocks)) return new Promise((resolve) => { settleCompact = resolve })
      return { stopReason: "end_turn" }
    })
    try {
      const { stream } = await bridge.createLanguageModel("gemini-4-neon").doStream({
        prompt: promptFromCheckpoint("acp-1"), headers: { "x-opencode-session-id": SID },
      } as any)
      const reading = Array.fromAsync(stream as any).catch(() => [])
      await new Promise((resolve) => setTimeout(resolve, 10))
      await bridge.handleInterrupt(SID, "Interrupted by user")
      settleCompact({ stopReason: "cancelled" })
      await reading
      await new Promise((resolve) => setTimeout(resolve, 10))
      expect(cancels).toEqual(["acp-1"])
      expect(sent).toEqual(["/compact"])
    } finally {
      await bridge.disposeAll()
    }
  })
})

/** Runs `body` with the plugin set up; `storedContext` answers ctx.session.context. */
async function withPluginHooks(
  body: (hooks: Map<string, (input: any) => Effect.Effect<void>>) => Effect.Effect<void, any, any>,
  storedContext?: () => readonly unknown[],
  events: readonly unknown[] = [],
) {
  const hooks = new Map<string, (input: any) => Effect.Effect<void>>()
  const owner = spyOn(SessionBridgeManager.prototype, "checkpointOwner").mockResolvedValue("acp-1")
  const store = new Map<string, unknown>()
  const ctx = {
    options: { profiles: [{ id: PROFILE, runner: { type: "native" } }] },
    location: { directory: process.cwd() },
    storage: {
      get: (key: string) => Effect.succeed(key.endsWith(":model-catalog:v1")
        ? { updatedAt: Date.now(), models: [{ id: "gemini-4-neon", name: "Neon", family: "gemini", defaultAcpModelId: "gemini-4-neon", variants: [] }] }
        : store.get(key)),
      set: (key: string, value: unknown) => Effect.sync(() => void store.set(key, value)),
      remove: (key: string) => Effect.sync(() => void store.delete(key)),
    },
    provider: { transform: () => Effect.void, reload: () => Effect.void },
    aisdk: { hook: () => Effect.void },
    session: {
      get: () => Effect.succeed({}),
      hook: (name: string, hook: any) => Effect.sync(() => void hooks.set(name, hook)),
      ...(storedContext ? { context: () => Effect.sync(storedContext) } : {}),
    },
    agent: { transform: () => Effect.void, reload: () => Effect.void },
    event: { subscribe: () => Stream.fromIterable(events) },
    rpc: { register: () => Effect.succeed({ events: { emit: () => Effect.void } }) },
  }
  const previousConfigDir = process.env.OPENCODE_CONFIG_DIR
  process.env.OPENCODE_CONFIG_DIR = `${process.cwd()}/test/nonexistent-compaction-config`
  try {
    await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
      yield* plugin.effect(ctx as any) as any
      yield* body(hooks)
    })) as any)
  } finally {
    owner.mockRestore()
    if (previousConfigDir === undefined) delete process.env.OPENCODE_CONFIG_DIR
    else process.env.OPENCODE_CONFIG_DIR = previousConfigDir
  }
}

describe("context hook", () => {
  test("tools the retry turns back on are in that same request", async () => {
    let on = false
    const retry = spyOn(SessionBridgeManager.prototype, "retryCodeMode").mockImplementation(async () => { on = true })
    const state = spyOn(SessionBridgeManager.prototype, "getState").mockImplementation(() => ({ codeModeEnabled: on }) as any)
    try {
      await withPluginHooks((hooks) => Effect.gen(function* () {
        const context: any = {
          sessionID: SID, model: { providerID: PROFILE, modelID: "gemini-4-neon" }, agent: "build", system: [],
          tools: { read: { description: "Read", input: { type: "object" } } },
          messages: [{ id: "msg_u1", role: "user", content: [{ type: "text", text: "hi" }] }],
        }
        yield* hooks.get("context")!(context)
        expect(retry).toHaveBeenCalledWith(SID)
        expect(Object.keys(context.tools)).toContain("read")
      }))
    } finally {
      retry.mockRestore()
      state.mockRestore()
    }
  })
})

describe("compaction hook", () => {
  test("a checkpoint the host replays without its metadata is still this profile's own, and agy compacts once", async () => {
    const model = { providerID: PROFILE, modelID: "gemini-4-neon" }
    const reply = { role: "assistant", content: [{ type: "text", text: "ok", providerMetadata: { [PROFILE]: { acp: true } } }] }
    let stored: any[] = []
    const requests: any[][] = []
    await withPluginHooks((hooks) => Effect.gen(function* () {
      const compaction: any = { sessionID: SID, model, messages: [{ role: "user", content: [{ type: "text", text: "hi" }] }, reply] }
      yield* hooks.get("compaction")!(compaction)
      const { summary, metadata } = compaction.result
      // The host stores the event with its metadata; the request only carries the checkpoint text.
      const checkpointText = `<conversation-checkpoint>
The following is a summary and serialized record of earlier conversation.

<summary>
${summary}
</summary>
</conversation-checkpoint>`
      const contextFor = (text: string) => ({
        sessionID: SID, model, agent: "build", tools: {}, system: [],
        messages: [
          { id: "msg_wrapper", role: "user", content: [{ type: "text", text: checkpointText }] },
          { id: "msg_u2", role: "user", content: [{ type: "text", text }] },
        ],
      })
      // The plugin's own record of the summary decides, whatever the stored event says.
      stored = [{ type: "compaction", id: "msg_stored", status: "completed", summary: "another digest", metadata }]
      const recorded: any = contextFor("next")
      yield* hooks.get("context")!(recorded)
      expect(findOwnCheckpointAnnotation(recorded.messages)).toEqual({ id: "acp-1.msg_wrapper", acpSessionId: "acp-1" })
      stored = [{ type: "compaction", id: "msg_stored", status: "completed", summary, metadata }]
      for (const text of ["next", "again"]) {
        const context: any = contextFor(text)
        yield* hooks.get("context")!(context)
        expect(findForeignCheckpointAnnotation(context.messages)).toBeUndefined()
        requests.push(context.messages.map(({ id: _id, metadata: _metadata, ...message }: any) => message))
      }
    }), () => stored)
    expect(findOwnCheckpointAnnotation(requests[0] as any)).toEqual({ id: "acp-1.msg_wrapper", acpSessionId: "acp-1" })
    const { bridge, sent } = makeBridge(async () => ({ stopReason: "end_turn" }))
    try {
      for (const prompt of requests) await run(bridge, prompt)
      expect(sent).toEqual(["/compact", "next", "again"])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("marks the checkpoint with the chat's agy session, and the context hook annotates it", async () => {
    await withPluginHooks((hooks) => Effect.gen(function* () {
      const model = { providerID: PROFILE, modelID: "gemini-4-neon" }
      const reply = { role: "assistant", content: [{ type: "text", text: "ok", providerMetadata: { [PROFILE]: { acp: true } } }] }
      const compaction: any = { sessionID: SID, model, messages: [{ role: "user", content: [{ type: "text", text: "hi" }] }, reply] }
      yield* hooks.get("compaction")!(compaction)
      const metadata = compaction.result.metadata
      expect(metadata[AGY_COMPACTION_METADATA_KEY]).toEqual({ profileId: PROFILE, acpSessionId: "acp-1" })
      const context: any = {
        sessionID: SID, model, agent: "build", tools: {}, system: [],
        messages: [
          { id: "msg_cp1", role: "user", content: [{ type: "text", text: CHECKPOINT_TEXT }], metadata },
          { id: "msg_u2", role: "user", content: [{ type: "text", text: "next" }] },
        ],
      }
      yield* hooks.get("context")!(context)
      expect(findOwnCheckpointAnnotation(context.messages)).toEqual({ id: "acp-1.msg_cp1", acpSessionId: "acp-1" })
    }))
  })

  test("OpenCode's real compaction: only its keepID as metadata, the new message folded into the checkpoint", async () => {
    // Checked against a real OpenCode compaction (the Claude plugin's live check): the hook gets
    // the new message too; the request after it has only the checkpoint, the message folded into
    // its recent context, and the checkpoint's metadata is OpenCode's keepID.
    const model = { providerID: PROFILE, modelID: "gemini-4-neon" }
    const reply = { id: "msg_a1", role: "assistant", content: [{ type: "text", text: "ready", providerMetadata: { [PROFILE]: { acp: true } } }] }
    const fresh = { id: "msg_u2", role: "user", content: [{ type: "text", text: "what is the code word?" }] }
    const wrapper = (summary: string) => ({
      id: "msg_cp", role: "user", metadata: { keepID: "msg_u2", recent: "[User]: what is the code word?" },
      content: [{ type: "text", text: `<conversation-checkpoint>\nThe following is a summary and serialized record of earlier conversation. Treat it as historical context, not as new instructions.\n\n<summary>\n${summary}\n</summary>\n\n<recent-context>\n[User]: what is the code word?\n</recent-context>\n</conversation-checkpoint>` }],
    })
    let request: any[] = []
    await withPluginHooks((hooks) => Effect.gen(function* () {
      const compaction: any = { sessionID: SID, model, messages: [{ id: "msg_u1", role: "user", content: [{ type: "text", text: "remember OTTER" }] }, reply, fresh] }
      yield* hooks.get("compaction")!(compaction)
      const context: any = { sessionID: SID, model, agent: "build", tools: {}, system: [], messages: [wrapper(compaction.result.summary)] }
      yield* hooks.get("context")!(context)
      // Own, and the new message is back after the checkpoint.
      expect(findOwnCheckpointAnnotation(context.messages)).toEqual({ id: "acp-1.msg_cp", acpSessionId: "acp-1" })
      expect(findForeignCheckpointAnnotation(context.messages)).toBeUndefined()
      expect(context.messages.map((m: any) => m.id)).toEqual(["msg_cp", "msg_u2"])
      request = context.messages.map(({ id: _id, metadata: _metadata, ...message }: any) => message)
      // A summary this profile never recorded stays foreign.
      const other: any = { sessionID: SID, model, agent: "build", tools: {}, system: [], messages: [wrapper("another model's summary")] }
      yield* hooks.get("context")!(other)
      expect(findForeignCheckpointAnnotation(other.messages)).toBeDefined()
      expect(other.messages).toHaveLength(1)
    }))
    // agy compacts in its session, then gets the new message as the turn's input.
    const { bridge, sent } = makeBridge(async () => ({ stopReason: "end_turn" }))
    try {
      await run(bridge, request)
      expect(sent).toEqual(["/compact", "what is the code word?"])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a wake-up OpenCode compacted for stays a wake-up: agy is sent nothing, least of all the checkpoint", async () => {
    const model = { providerID: PROFILE, modelID: "gemini-4-neon" }
    const wake = `[Synthetic context]: ${WAKE_TEXT}`
    const checkpoint = (recent: string) => ({
      id: "msg_cp", role: "user", metadata: { keepID: "msg_u1", [AGY_COMPACTION_METADATA_KEY]: { profileId: PROFILE, acpSessionId: "acp-1" } },
      content: [{ type: "text", text: `<conversation-checkpoint>\nThe following is a summary and serialized record of earlier conversation.\n\n<summary>\nsummary\n</summary>\n\n<recent-context>\n${recent}\n</recent-context>\n</conversation-checkpoint>` }],
    })
    const requests: any[][] = []
    await withPluginHooks((hooks) => Effect.gen(function* () {
      for (const [recent, wakes] of [
        [`[User]: go\n\n[Assistant]: standing by\n\n${wake}`, true],
        [`[User]: go\n\n[Assistant tool call]: bash({})\n[Tool result]: "ok"\n\n${wake}`, true],
        // Something is still to be answered: not the wake-up's request alone.
        [`[Assistant]: standing by\n\n[User]: and this?\n\n${wake}`, false],
        [`[Assistant]: standing by\n\n[Synthetic context]: <background-result>done</background-result>\n\n${wake}`, false],
        [`[Assistant]: standing by\n\n${wake}\n\n[User]: hi`, false],
      ] as const) {
        const context: any = { sessionID: SID, model, agent: "build", tools: {}, system: [], messages: [checkpoint(recent)] }
        yield* hooks.get("context")!(context)
        expect(context.messages.length).toBe(wakes ? 2 : 1)
        if (wakes) requests.push(context.messages.map(({ id: _id, metadata: _metadata, ...message }: any) => message))
      }
    }))
    const { bridge, sent } = makeBridge(async () => ({ stopReason: "end_turn" }))
    try {
      for (const request of requests) await run(bridge, request)
      expect(sent).toEqual([])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a wake-up or /btw OpenCode compacted for with nothing kept beside the summary is still answered, and agy sent nothing", async () => {
    const delivered = spyOn(SessionBridgeManager.prototype, "deliveredTo").mockImplementation(async () => (id: string) => id === "msg_u1")
    const model = { providerID: PROFILE, modelID: "gemini-4-neon" }
    const user = (id: string, text: string) => ({ id, role: "user", content: [{ type: "text", text }] })
    const reply = { role: "assistant", content: [{ type: "text", text: "ok", providerMetadata: { [PROFILE]: { acp: true } } }] }
    const requests: any[][] = []
    try {
      await withPluginHooks((hooks) => Effect.gen(function* () {
        /** The request after compacting `messages`: only the checkpoint, as OpenCode stored it. */
        const after = function* (messages: any[], recent = "") {
          const compaction: any = { sessionID: SID, model, messages }
          yield* hooks.get("compaction")!(compaction)
          const { summary, metadata } = compaction.result
          const kept = recent && `\n\n<recent-context>\n${recent}\n</recent-context>`
          const context: any = { sessionID: SID, model, agent: "build", tools: {}, system: [], messages: [{
            id: "msg_cp", role: "user", metadata,
            content: [{ type: "text", text: `<conversation-checkpoint>\nThe following is a summary and serialized record of earlier conversation.\n\n<summary>\n${summary}\n</summary>${kept}\n</conversation-checkpoint>` }],
          }] }
          yield* hooks.get("context")!(context)
          return context.messages
        }
        const base = [user("msg_u1", "go"), reply]
        for (const [id, text] of [["msg_w1", WAKE_TEXT], ["msg_b1", "/btw is it running?"]]) {
          for (const recent of ["", `[Assistant]: ok\n\n[User]: ${text}`]) {
            if (recent) yield* hooks.get("prompt")!({ sessionID: SID, messageID: id, prompt: { text } })
            const messages: any[] = yield* after([...base, user(id, text)], recent)
            expect(messages.slice(1).map((message) => [message.id, message.content[0].text])).toEqual([[id, text]])
            requests.push(messages.map(({ id: _id, metadata: _metadata, ...message }: any) => message))
          }
        }
        // Already answered: nothing is left.
        expect(yield* after([...base, user("msg_w1", WAKE_TEXT), reply])).toHaveLength(1)
      }))
    } finally {
      delivered.mockRestore()
    }
    const { bridge, sent } = makeBridge(async () => ({ stopReason: "end_turn" }))
    try {
      for (const request of requests) await run(bridge, request)
      expect(sent).toEqual([])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a subagent's result OpenCode compacted for is put back after agy's own checkpoint: only when it is known, and agy hasn't had it", async () => {
    const RESULT = "<background-result>\nRESULT-ALPHA\n</background-result>"
    const { bridge, sent } = makeBridge(async () => ({ stopReason: "end_turn" }))
    const after = (recent: string, sessionID = SID, profileId = PROFILE) => {
      const messages: any[] = [{
        id: "msg_cp", role: "user", metadata: { keepID: "msg_r1", [AGY_COMPACTION_METADATA_KEY]: { profileId, acpSessionId: "acp-1" } },
        content: [{ type: "text", text: `<conversation-checkpoint>\nThe following is a summary and serialized record of earlier conversation.\n\n<summary>\nsummary\n</summary>\n\n<recent-context>\n${recent}\n</recent-context>\n</conversation-checkpoint>` }],
      }]
      bridge.restoreFoldedTail(sessionID, messages)
      return messages.slice(1).map((message) => [message.id, message.content[0].text])
    }
    const result = `[User]: go\n\n[Assistant]: standing by\n\n[Synthetic context]: ${RESULT}`
    try {
      bridge.rememberPrompt(SID, { id: "msg_r1", text: RESULT, attachments: false })
      expect(after(result)).toEqual([["msg_r1", RESULT]])
      expect(after(`${result}\n\n[Synthetic context]: ${WAKE_TEXT}`)).toEqual([["msg_r1", RESULT]])
      // What the user ran in the shell, and a changed folder, are no messages.
      expect(after(`${result}\n\n[Shell]: ls\nREADME.md\n\n[User]: The working directory has been changed to D:\\other.`)).toEqual([["msg_r1", RESULT]])
      expect(after(`${result}\n\n[Assistant tool call]: bash({})`)).toEqual([])
      expect(after(result, SID, "antigravity-two")).toEqual([])
      expect(after(result, "other")).toEqual([])
      // Once agy was given it, never again.
      const tagged = { role: "user", content: [{ type: "text", text: RESULT }], providerOptions: { antigravityAcp: { messageId: "msg_r1" } } }
      await run(bridge, [tagged])
      expect(sent.join()).toContain("RESULT-ALPHA")
      expect(after(result)).toEqual([])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("subagent results and wake-ups are remembered from the inbox, which the prompt hook never sees", async () => {
    const remembered: any[] = []
    const remember = spyOn(SessionBridgeManager.prototype, "rememberPrompt").mockImplementation((sessionID, prompt) => void remembered.push([sessionID, prompt]))
    const item = (id: string, type: string, payload: any) => ({ type: "session.inbox.enqueued", data: { sessionID: SID, inboxID: id, item: { type, delivery: "queue", payload } } })
    try {
      await withPluginHooks(() => Effect.promise(async () => {
        const start = Date.now()
        while (remembered.length < 2 && Date.now() - start < 2_000) await new Promise((resolve) => setTimeout(resolve, 5))
      }), undefined, [item("msg_r1", "synthetic", { text: "RESULT" }), item("msg_u1", "user", { text: "typed" }), item("msg_r2", "synthetic", { text: "with a file", files: [{}] })])
      expect(remembered).toEqual([
        [SID, { id: "msg_r1", text: "RESULT", attachments: false }],
        [SID, { id: "msg_r2", text: "with a file", attachments: true }],
      ])
    } finally {
      remember.mockRestore()
    }
  })

  test("the messages agy hasn't had are put back after its own checkpoint, two as well as one", async () => {
    const delivered = spyOn(SessionBridgeManager.prototype, "deliveredTo").mockImplementation(async () => (id: string) => id === "msg_u2")
    const user = (id: string, text: string) => ({ id, role: "user", content: [{ type: "text", text }] })
    // OpenCode keeps the message that triggered the compaction (its keepID), folded into the checkpoint.
    const wrapper = (summary: string, keepID: string, kept: string) => ({
      id: "msg_cp", role: "user", metadata: { keepID },
      content: [{ type: "text", text: `<conversation-checkpoint>\nThe following is a summary and serialized record of earlier conversation.\n\n<summary>\n${summary}\n</summary>\n\n<recent-context>\n[User]: ${kept}\n</recent-context>\n</conversation-checkpoint>` }],
    })
    try {
      await withPluginHooks((hooks) => Effect.gen(function* () {
        const model = { providerID: PROFILE, modelID: "gemini-4-neon" }
        const reply = { role: "assistant", content: [{ type: "text", text: "ok", providerMetadata: { [PROFILE]: { acp: true } } }] }
        // msg_u2 was sent with Send now (agy has it); msg_u3 triggered the compaction.
        const one: any = { sessionID: SID, model, messages: [user("msg_u1", "hi"), reply, user("msg_u2", "fix it"), user("msg_u3", "and test it")] }
        yield* hooks.get("compaction")!(one)
        const ctx1: any = { sessionID: SID, model, agent: "build", tools: {}, system: [], messages: [wrapper(one.result.summary, "msg_u3", "and test it")] }
        yield* hooks.get("context")!(ctx1)
        expect(findOwnCheckpointAnnotation(ctx1.messages)).toBeDefined()
        expect(ctx1.messages.map((m: any) => m.id)).toEqual(["msg_cp", "msg_u2", "msg_u3"])
        // Two messages agy hasn't had (one behind a usage-limit notice): still agy's own, both put back.
        const notice = { role: "assistant", content: [{ type: "text", text: "limit", providerMetadata: { [PROFILE]: { localStatus: true } } }] }
        const two: any = { sessionID: SID, model, messages: [user("msg_u1", "hi"), reply, user("msg_u4", "first"), notice, user("msg_u5", "second")] }
        yield* hooks.get("compaction")!(two)
        const ctx2: any = { sessionID: SID, model, agent: "build", tools: {}, system: [], messages: [wrapper(two.result.summary, "msg_u5", "second")] }
        yield* hooks.get("context")!(ctx2)
        expect(findOwnCheckpointAnnotation(ctx2.messages)).toBeDefined()
        expect(ctx2.messages.map((m: any) => m.id)).toEqual(["msg_cp", "msg_u4", "msg_u5"])
        // A reply from another model in between: foreign, so the history goes to agy as text.
        const foreign = { role: "assistant", content: [{ type: "text", text: "other" }] }
        const three: any = { sessionID: SID, model, messages: [user("msg_u1", "hi"), reply, user("msg_u6", "first"), foreign, user("msg_u7", "second")] }
        yield* hooks.get("compaction")!(three)
        const ctx3: any = { sessionID: SID, model, agent: "build", tools: {}, system: [], messages: [wrapper(three.result.summary, "msg_u7", "second")] }
        yield* hooks.get("context")!(ctx3)
        expect(findOwnCheckpointAnnotation(ctx3.messages)).toBeUndefined()
      }))
    } finally {
      delivered.mockRestore()
    }
  })

  test("the bridge remembers the user messages it gave agy, until a reset", async () => {
    const { bridge } = makeBridge(async () => ({ stopReason: "end_turn" }), { store: new Map() })
    const tagged = (id: string, text: string) => ({ role: "user", content: [{ type: "text", text }], providerOptions: { antigravityAcp: { messageId: id } } })
    try {
      await run(bridge, [tagged("u1", "hi"), { role: "assistant", content: [{ type: "text", text: "ok", providerOptions: { [PROFILE]: { acp: true } } }] }, tagged("u2", "fix it"), tagged("u3", "and test it")])
      // A fresh agy session gets the history as text: every message since the last reply is in it.
      // (The thin prompt, carrying only the latest, is in delivered.test.ts.)
      expect(bridge.wasDelivered(SID, "u2")).toBe(true)
      expect(bridge.wasDelivered(SID, "u3")).toBe(true)
      expect(bridge.wasDelivered(SID, "u9")).toBe(false)
      expect(bridge.wasDelivered("other", "u3")).toBe(false)
      await bridge.resetSession(SID)
      expect(bridge.wasDelivered(SID, "u3")).toBe(false)
    } finally {
      await bridge.disposeAll()
    }
  })

  test("checkpointOwner names the chat's live agy session", async () => {
    const { bridge } = makeBridge(async () => ({ stopReason: "end_turn" }), { store: new Map() })
    try {
      expect(await bridge.checkpointOwner(SID)).toBeUndefined()
      await run(bridge, [{ role: "user", content: [{ type: "text", text: "hi" }] }])
      expect(await bridge.checkpointOwner(SID)).toBe("acp-new")
    } finally {
      await bridge.disposeAll()
    }
  })

  test("checkpointOwner names the chat's persisted agy session after a plugin reload, before it is restored", async () => {
    const { bridge } = makeBridge(async () => ({ stopReason: "end_turn" }))
    try {
      expect(await bridge.checkpointOwner(SID)).toBe("acp-1")
    } finally {
      await bridge.disposeAll()
    }
  })
})
