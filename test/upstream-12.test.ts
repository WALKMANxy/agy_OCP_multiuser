import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { Effect, Stream } from "effect"
import { buildThinAcpPromptBlocks } from "../src/history-sanitizer.js"
import plugin from "../src/index.js"
import { SessionBridgeManager, localTitleKey, resetSharedCatalogForTests } from "../src/session-bridge.js"

// Ported from upstream system1970/opencode-antigravity-acp#12: other models' compaction, generate and
// title requests get agy's tool calls as text, agy's title suggestions keep a title the user set,
// attachment-only first messages get a local title, and parameterized data: URIs are accepted.

const PROFILE = "antigravity-acp"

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

async function readAllParts(stream: ReadableStream<any>) {
  const reader = stream.getReader()
  const parts: any[] = []
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
  }
  return parts
}

async function waitFor(cond: () => boolean, ms = 5000): Promise<void> {
  const start = Date.now()
  while (!cond()) {
    if (Date.now() - start > ms) throw new Error("waitFor timed out")
    await new Promise((r) => setTimeout(r, 5))
  }
}

/** Keys the plugin stored through ctx.storage.set in withPluginHooks. */
const storedKeys: string[] = []
async function withPluginHooks(body: (hooks: Map<string, (input: any) => Effect.Effect<void>>) => Promise<void>) {
  const hooks = new Map<string, (input: any) => Effect.Effect<void>>()
  const ctx = {
    options: { profiles: [{ id: PROFILE, runner: { type: "native" } }] },
    location: { directory: process.cwd() },
    storage: {
      get: (key: string) => Effect.succeed(key.endsWith(":model-catalog:v1")
        ? { updatedAt: Date.now(), models: [{ id: "gemini-4-neon", name: "Neon", family: "gemini", defaultAcpModelId: "gemini-4-neon", variants: [] }] }
        : undefined),
      set: (key: string) => Effect.sync(() => void storedKeys.push(key)),
    },
    provider: { transform: () => Effect.void, reload: () => Effect.void },
    aisdk: { hook: () => Effect.void },
    session: {
      get: () => Effect.succeed({}),
      hook: (name: string, hook: any) => Effect.sync(() => void hooks.set(name, hook)),
    },
    agent: { transform: () => Effect.void, reload: () => Effect.void },
    event: { subscribe: () => Stream.empty },
    rpc: { register: () => Effect.succeed({ events: { emit: () => Effect.void } }) },
  }
  const previousConfigDir = process.env.OPENCODE_CONFIG_DIR
  process.env.OPENCODE_CONFIG_DIR = `${process.cwd()}/test/nonexistent-upstream-12-config`
  try {
    await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
      yield* plugin.effect(ctx as any) as any
      yield* Effect.promise(() => body(hooks))
    })) as any)
  } finally {
    if (previousConfigDir === undefined) delete process.env.OPENCODE_CONFIG_DIR
    else process.env.OPENCODE_CONFIG_DIR = previousConfigDir
  }
}

const agyTurn = () => ({
  role: "assistant",
  content: [
    { type: "text", text: "LEAD" },
    { type: "tool-call", id: "c1", name: "acp_run_command", input: { CommandLine: "echo CMD" }, providerExecuted: true },
    { type: "tool-result", id: "c1", name: "acp_run_command", result: { type: "text", value: "OUT" }, providerExecuted: true },
  ],
})

describe("other models' auxiliary requests", () => {
  for (const hook of ["compaction", "generate", "title"] as const) {
    test(`${hook}: agy's tool calls are rewritten as text for another model only`, async () => {
      await withPluginHooks(async (hooks) => {
        const run = (input: any) => Effect.runPromise(hooks.get(hook)!(input))
        const other: any = { sessionID: "ses-aux", model: { providerID: "anthropic" }, messages: [{ role: "user", content: [{ type: "text", text: "U" }] }, agyTurn()] }
        await run(other)
        expect(other.messages[1].content).toHaveLength(1)
        expect(other.messages[1].content[0].type).toBe("text")
        expect(other.messages[1].content[0].text).toContain("[Antigravity tool call `acp_run_command`")
        expect(other.messages[1].content[0].text).toContain("[Antigravity tool `acp_run_command` result: OUT]")
        // Another model's compaction is left to that model: this plugin gives no digest.
        expect(other.result).toBeUndefined()

        const own: any = { sessionID: "ses-aux", model: { providerID: PROFILE }, messages: [agyTurn()] }
        await run(own)
        expect(own.messages[0].content).toHaveLength(3)
        expect(own.messages[0].content[1].type).toBe("tool-call")
      })
    })
  }
})

describe("other models' auxiliary requests without agy history", () => {
  test("another provider's own compaction parts stay untouched when agy never ran in the chat", async () => {
    await withPluginHooks(async (hooks) => {
      for (const hook of ["compaction", "generate", "title"] as const) {
        const native = { type: "compaction", provider: "openai", encrypted: "opaque-blob" }
        const input: any = {
          sessionID: "ses-native",
          model: { providerID: "openai" },
          messages: [{ role: "assistant", content: [native] }, { role: "user", content: [{ type: "text", text: "go on" }] }],
        }
        await Effect.runPromise(hooks.get(hook)!(input))
        expect(input.messages[0].content).toEqual([native])
      }
    })
  })
})

describe("other models' auxiliary requests after agy compacted without tools", () => {
  test("agy's own compaction part is turned into text for another model", async () => {
    await withPluginHooks(async (hooks) => {
      for (const hook of ["compaction", "generate", "title"] as const) {
        const input: any = {
          sessionID: "ses-agy-compacted",
          model: { providerID: "anthropic" },
          messages: [
            { role: "assistant", content: [{ type: "compaction", provider: PROFILE, text: "agy summary" }] },
            { role: "assistant", content: [{ type: "text", text: "plain reply" }] },
            { role: "user", content: [{ type: "text", text: "go on" }] },
          ],
        }
        await Effect.runPromise(hooks.get(hook)!(input))
        expect(input.messages[0].content).toEqual([{ type: "text", text: "[Prior conversation summary]\nagy summary" }])
      }
    })
  })
})

describe("context hook for other models", () => {
  test("keeps OpenCode's effort markers and other providers' compaction, rewrites only agy's", async () => {
    await withPluginHooks(async (hooks) => {
      const effort = { role: "system", content: [{ type: "effort", effort: "high", previous: "low" }] }
      const native = { type: "compaction", provider: "openai", encrypted: "opaque-blob" }
      const input: any = {
        sessionID: "ses-ctx",
        model: { providerID: "openai" },
        agent: "build",
        system: [],
        tools: {},
        messages: [
          { role: "assistant", content: [native] },
          { role: "assistant", content: [{ type: "compaction", provider: PROFILE, text: "agy summary" }] },
          effort,
          agyTurn(),
          { role: "user", content: [{ type: "text", text: "go on" }] },
        ],
      }
      await Effect.runPromise(hooks.get("context")!(input))
      expect(input.messages[0].content).toEqual([native])
      expect(input.messages[1].content).toEqual([{ type: "text", text: "[Prior conversation summary]\nagy summary" }])
      expect(input.messages[2]).toEqual(effort)
      expect(input.messages[3].content.every((p: any) => p.type === "text")).toBe(true)
    })
  })
})

describe("local titles", () => {
  test("an image- or file-only first user message gets a local 'Attachment' title", async () => {
    await withPluginHooks(async (hooks) => {
      const title = (messages: any[]) => {
        const input: any = { sessionID: "ses-t", model: { providerID: PROFILE }, messages }
        Effect.runSync(hooks.get("title")!(input) as any)
        return input.result
      }
      expect(title([{ role: "user", content: [{ type: "text", text: "  Hello   world " }] }])).toBe("Hello world")
      expect(title([{ role: "user", content: [{ type: "file", mediaType: "image/png", data: "QUFBQQ==" }] }])).toBe("Attachment")
      expect(title([{ role: "user", content: [] }])).toBeUndefined()
      expect(title([{ role: "user", content: [{ type: "text", text: "   " }] }])).toBeUndefined()
      expect(title([{ role: "user", content: [{ type: "file", mediaType: "image/png", data: "QUFBQQ==" }, { type: "text", text: "describe it" }] }])).toBe("describe it")
    })
  })

  test("OpenCode's title request: the title comes from the wrapped message, not the wrapper", async () => {
    await withPluginHooks(async (hooks) => {
      const input: any = {
        sessionID: "ses-t2", model: { providerID: PROFILE },
        messages: [{ role: "user", content: [{ type: "text", text: "Here is the first message of the conversation: <message>What is a git worktree?</message>" }] }],
      }
      Effect.runSync(hooks.get("title")!(input) as any)
      expect(input.result).toBe("What is a git worktree?")
    })
  })

  test("a regenerated title, an attachment-only first message, and a title that stays the user's", async () => {
    await withPluginHooks(async (hooks) => {
      const title = (text: string, sessionID = "ses-t3") => {
        const input: any = { sessionID, model: { providerID: PROFILE }, messages: [{ role: "user", content: [{ type: "text", text }] }] }
        Effect.runSync(hooks.get("title")!(input) as any)
        return input.result
      }
      const wrap = (message: string) => `Here is the first message of the conversation:\n\n<message>\n${message}\n</message>\n\nReply with only the title.`
      expect(title(wrap("Refactor the ingestion pipeline"))).toBe("Refactor the ingestion pipeline")
      // An attachment-only first message: OpenCode's request carries an empty message.
      expect(title(wrap(""))).toBe("Attachment")
      // Regenerate: the latest request, different from the current title.
      const regen = "Here is the conversation so far:\n\n<conversation>\nOriginal request:\nFix the login page\n\nRecent conversation:\nUser: Now add dark mode\n\nAssistant: Added.\n</conversation>\n\nCurrent title: Fix the login page\nReply with only a different title."
      expect(title(regen)).toBe("Now add dark mode")
      // A "Current title:" line in the user's own message isn't OpenCode's.
      expect(title(wrap("Current title: draft\nShip it"))).toBe("Current title: draft Ship it")
      // A regenerate that finds nothing different keeps the title and doesn't make it provisional.
      storedKeys.length = 0
      const same = "Here is the first message of the conversation:\n\n<message>\nShip it\n</message>\n\nCurrent title: Ship it\nReply with only a different title."
      expect(title(same, "ses-t4")).toBe("Ship it")
      await new Promise((resolve) => setTimeout(resolve, 10))
      expect(storedKeys.filter((key) => key.includes("local-title"))).toEqual([])
      expect(title(wrap("Ship it"), "ses-t4")).toBe("Ship it")
      await new Promise((resolve) => setTimeout(resolve, 10))
      expect(storedKeys.filter((key) => key.includes("local-title"))).toHaveLength(1)
    })
  })
})

test("data: URIs with several parameters are decoded; non-base64 and remote data stay placeholders", () => {
  const prompt: any = [
    {
      role: "user",
      content: [
        { type: "file", mediaType: "image/png", filename: "param.png", data: "data:image/png;charset=utf-8;base64,QUFBQQ==" },
        { type: "file", mediaType: "image/png", filename: "plain.png", data: "data:image/png;base64,QUFBQQ==" },
        { type: "file", mediaType: "image/svg+xml", filename: "inline.svg", data: "data:image/svg+xml,<svg/>" },
        { type: "file", mediaType: "image/png", filename: "remote.png", data: "https://example.com/remote.png" },
      ],
    },
  ]
  expect(buildThinAcpPromptBlocks(prompt)).toEqual([
    { type: "image", data: "QUFBQQ==", mimeType: "image/png" },
    { type: "image", data: "QUFBQQ==", mimeType: "image/png" },
    { type: "text", text: "[Attached file: inline.svg (image/svg+xml); its content could not be passed to Antigravity]" },
    { type: "text", text: "[Attached file: remote.png (image/png); its content could not be passed to Antigravity]" },
  ])
})

describe("session_info_update titles", () => {
  const DEFAULT_TITLE = "New session - 2026-01-02T03:04:05.678Z"

  function makeTitleBridge(opts: {
    currentTitle: () => string | undefined
    updates: Array<string | string[]>
    updateImpl?: (title: string) => Effect.Effect<void, Error>
    stored?: Record<string, unknown>
  }) {
    const applied: string[] = []
    const attempts: string[] = []
    const store = new Map<string, unknown>(Object.entries(opts.stored ?? {}))
    const ctx: any = {
      location: { directory: "/tmp/acp-test-dir" },
      storage: {
        get: (k: string) => Effect.succeed(store.get(k)),
        set: (k: string, v: unknown) => Effect.sync(() => void store.set(k, v)),
        remove: (k: string) => Effect.sync(() => void store.delete(k)),
      },
      session: {
        get: () => Effect.succeed({ title: opts.currentTitle(), location: { directory: "/tmp/acp-test-dir" } }),
        update: ({ title }: { title: string }) =>
          Effect.suspend(() => {
            attempts.push(title)
            return opts.updateImpl?.(title) ?? Effect.void
          }).pipe(Effect.tap(() => Effect.sync(() => void applied.push(title)))),
      },
      permission: { assert: () => Effect.void },
    }
    let turn = 0
    const bridge = new SessionBridgeManager(ctx, "/tmp/acp-test-dir", undefined, {
      createProc: ({ onUpdate }: any) =>
        ({
          isClosed: false,
          initialize: async () => ({}),
          authenticate: async () => ({}),
          newSession: async () => ({ sessionId: "acp-title-1" }),
          resumeSession: async (params: any) => ({ sessionId: params.sessionId }),
          setModel: async () => {},
          setMode: async () => {},
          setConfigOption: async () => {},
          closeSession: async () => {},
          notifyCancel: () => {},
          cancel: async () => {},
          prompt: async (sid: string) => {
            const titles = [opts.updates[turn++] ?? []].flat()
            for (const title of titles) onUpdate?.(sid, { sessionUpdate: "session_info_update", title })
            return { stopReason: "end_turn" }
          },
          dispose: async () => {},
        }) as any,
    } as any)
    const runTurn = async (sessionID: string) => {
      const lm = bridge.createLanguageModel("gemini-4-neon")
      const res = await lm.doStream({
        prompt: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
        headers: { "x-opencode-session-id": sessionID },
      } as any)
      await readAllParts(res.stream)
    }
    // titleUpdating is set before the prompt settles, so this waits for exactly the pending lookup/update.
    const settled = (sessionID: string) => waitFor(() => !(bridge as any).sessions.get(sessionID)?.titleUpdating)
    return { bridge, applied, attempts, runTurn, settled, store }
  }

  test("replaces the placeholder title but never a title the user set", async () => {
    for (const [current, expected] of [
      [DEFAULT_TITLE, ["Agy Title"]],
      [undefined, ["Agy Title"]],
      ["My renamed session", []],
      [`  ${DEFAULT_TITLE}`, []],
    ] as const) {
      const { bridge, applied, runTurn, settled } = makeTitleBridge({ currentTitle: () => current, updates: ["Agy Title"] })
      await runTurn("ses-title-a")
      await settled("ses-title-a")
      expect(applied).toEqual([...expected])
      await bridge.disposeAll()
    }
  })

  test("replaces the plugin's own provisional title, but not once the user renamed the chat", async () => {
    for (const [current, expected] of [
      ["hello", ["Agy Title"]],
      ["My renamed session", []],
    ] as const) {
      const { bridge, applied, runTurn, settled } = makeTitleBridge({ currentTitle: () => current, updates: ["Agy Title"] })
      // The title hook named the chat "hello" from its first message.
      bridge.noteLocalTitle("ses-title-local", "hello")
      await runTurn("ses-title-local")
      await settled("ses-title-local")
      expect(applied).toEqual([...expected])
      await bridge.disposeAll()
    }
  })

  test("the provisional title is remembered across a restart and for another profile, and dropped with the chat", async () => {
    // A bridge that never saw noteLocalTitle (restarted, or another profile named the chat).
    const fresh = makeTitleBridge({
      currentTitle: () => "hello",
      updates: ["Agy Title"],
      stored: { [localTitleKey("ses-title-restart")]: "hello" },
    })
    await fresh.runTurn("ses-title-restart")
    await fresh.settled("ses-title-restart")
    expect(fresh.applied).toEqual(["Agy Title"])
    await fresh.bridge.disposeAll()

    // Recording the title stores it; deleting the chat removes it.
    const { bridge, store } = makeTitleBridge({ currentTitle: () => undefined, updates: [] })
    bridge.noteLocalTitle("ses-title-store", "hello")
    await waitFor(() => store.get(localTitleKey("ses-title-store")) === "hello")
    await bridge.deleteSession("ses-title-store")
    expect(store.has(localTitleKey("ses-title-store"))).toBe(false)
    await bridge.disposeAll()
  })

  test("a failed title update is retried by the next identical suggestion", async () => {
    let fail = true
    const { bridge, applied, attempts, runTurn, settled } = makeTitleBridge({
      currentTitle: () => DEFAULT_TITLE,
      updates: ["Same Title", "Same Title", "Same Title"],
      updateImpl: () => (fail ? Effect.fail(new Error("update failed")) : Effect.void),
    })
    await runTurn("ses-title-b")
    await settled("ses-title-b")
    expect(attempts).toEqual(["Same Title"])
    expect(applied).toEqual([])
    fail = false
    await runTurn("ses-title-b")
    await settled("ses-title-b")
    expect(attempts).toEqual(["Same Title", "Same Title"])
    expect(applied).toEqual(["Same Title"])
    // Once applied, a third identical suggestion is deduplicated.
    await runTurn("ses-title-b")
    await settled("ses-title-b")
    expect(attempts).toHaveLength(2)
    await bridge.disposeAll()
  })

  test("resetSession lets the same suggestion apply again", async () => {
    const { bridge, applied, runTurn, settled } = makeTitleBridge({
      currentTitle: () => DEFAULT_TITLE,
      updates: ["Reset Title", "Reset Title"],
    })
    await runTurn("ses-title-c")
    await settled("ses-title-c")
    expect(applied).toEqual(["Reset Title"])
    await bridge.resetSession("ses-title-c")
    await runTurn("ses-title-c")
    await settled("ses-title-c")
    expect(applied).toEqual(["Reset Title", "Reset Title"])
    await bridge.disposeAll()
  })

  test("suggestions that arrive while an update is running are dropped, so an older title can't overwrite a newer one", async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const { bridge, applied, attempts, runTurn, settled } = makeTitleBridge({
      currentTitle: () => DEFAULT_TITLE,
      updates: [["First Title", "First Title", "Second Title"]],
      updateImpl: () => Effect.promise(() => gate),
    })
    await runTurn("ses-title-d")
    expect(attempts).toEqual(["First Title"])
    release()
    await settled("ses-title-d")
    expect(applied).toEqual(["First Title"])
    await bridge.disposeAll()
  })

  test("resetSession clears a stuck title update so new suggestions apply again", async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    let calls = 0
    const { bridge, applied, attempts, runTurn, settled } = makeTitleBridge({
      currentTitle: () => DEFAULT_TITLE,
      updates: ["Stuck Title", "Fresh Title"],
      updateImpl: () => (calls++ === 0 ? Effect.promise(() => gate) : Effect.void),
    })
    await runTurn("ses-title-e")
    expect(attempts).toEqual(["Stuck Title"])
    // The first update hangs with the flag set; a reset must not leave the session muted forever.
    await bridge.resetSession("ses-title-e")
    await runTurn("ses-title-e")
    await settled("ses-title-e")
    expect(attempts).toEqual(["Stuck Title", "Fresh Title"])
    expect(applied).toEqual(["Fresh Title"])
    release()
    await bridge.disposeAll()
  })
})
