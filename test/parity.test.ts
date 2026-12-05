import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { TEXT_ONLY_HANDOFF_HEADER, buildTextOnlyHandoffPromptBlocks } from "../src/history-sanitizer.js"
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

function makeMockCtx(initialStorage?: Record<string, unknown>) {
  const store = new Map<string, unknown>(Object.entries(initialStorage ?? {}))
  return {
    store,
    ctx: {
      location: { directory: "/tmp/acp-test-dir" },
      storage: {
        get: (k: string) => Effect.succeed(store.get(k)),
        set: (k: string, v: unknown) => Effect.sync(() => void store.set(k, v)),
        remove: (k: string) => Effect.sync(() => void store.delete(k)),
      },
      session: {
        get: () => Effect.succeed({ location: { directory: "/tmp/acp-test-dir" } }),
        update: () => Effect.void,
      },
      permission: { assert: () => Effect.void },
    } as any,
  }
}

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

/** A recording fake `agy acp` process. */
function makeFakeAgy(opts?: { resumeFails?: boolean; reply?: (n: number) => string }) {
  const calls: { method: string; args: any[] }[] = []
  const prompts: any[][] = []
  let sessions = 0
  let spawns = 0
  const createProc = ({ onUpdate }: any) => {
    spawns++
    return {
      isClosed: false,
      initialize: async () => {
        calls.push({ method: "initialize", args: [] })
        return {}
      },
      authenticate: async () => {
        calls.push({ method: "authenticate", args: [] })
        return {}
      },
      newSession: async (params: any) => {
        calls.push({ method: "newSession", args: [params] })
        return { sessionId: `acp-${++sessions}` }
      },
      resumeSession: async (params: any) => {
        calls.push({ method: "resumeSession", args: [params] })
        if (opts?.resumeFails) throw new Error("resume not supported")
        return { sessionId: params.sessionId }
      },
      setModel: async (sid: string, model: string) => {
        calls.push({ method: "setModel", args: [sid, model] })
      },
      setMode: async (sid: string, mode: string) => {
        calls.push({ method: "setMode", args: [sid, mode] })
      },
      setConfigOption: async () => {},
      closeSession: async (sid: string) => {
        calls.push({ method: "closeSession", args: [sid] })
      },
      notifyCancel: () => {},
      cancel: async () => {},
      prompt: async (sid: string, blocks: any[]) => {
        calls.push({ method: "prompt", args: [sid] })
        prompts.push(blocks)
        const text = opts?.reply?.(prompts.length) ?? `reply ${prompts.length}`
        onUpdate?.(sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text } })
        return { stopReason: "end_turn" }
      },
      promptCapabilities: {},
      toAgyPath: (p: string) => p,
      dispose: async () => {
        calls.push({ method: "dispose", args: [] })
      },
    } as any
  }
  return {
    calls,
    prompts,
    createProc,
    count: (m: string) => calls.filter((c) => c.method === m).length,
    spawns: () => spawns,
  }
}

async function turn(bridge: SessionBridgeManager, model: string, sessionID: string, prompt: any[]) {
  const res = await bridge.createLanguageModel(model).doStream({
    prompt,
    headers: { "x-opencode-session-id": sessionID },
  } as any)
  const parts = await readAllParts(res.stream)
  return {
    parts,
    text: parts
      .filter((p) => p.type === "text-delta")
      .map((p) => p.delta)
      .join(""),
  }
}

const user = (text: string) => ({ role: "user", content: [{ type: "text", text }] })
/** How OpenCode replays an assistant turn made with another model id: no provider metadata. */
const bareAssistant = (text: string) => ({ role: "assistant", content: [{ type: "text", text }] })

describe("same-profile model switch", () => {
  test("applies set_model in place and treats the earlier turns as the profile's own", async () => {
    const agy = makeFakeAgy()
    const { ctx } = makeMockCtx()
    const bridge = new SessionBridgeManager(ctx, "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
      createProc: agy.createProc,
    })
    const sid = "ses-switch"
    await bridge.setCodeMode(sid, false)
    const first = await turn(bridge, "gemini-4-hydrogen", sid, [user("remember the word plum")])
    expect(first.text).toBe("reply 1")

    await turn(bridge, "gemini-4-neon", sid, [
      user("remember the word plum"),
      bareAssistant("reply 1"),
      user("what was the word?"),
    ])
    expect(agy.count("newSession")).toBe(1)
    expect(agy.count("closeSession")).toBe(0)
    expect(agy.spawns()).toBe(1)
    expect(agy.calls.filter((c) => c.method === "setModel").map((c) => c.args)).toEqual([
      ["acp-1", "gemini-4-hydrogen-high"],
      ["acp-1", "gemini-4-neon-high"],
    ])
    const second = agy.prompts[1].map((b: any) => b.text ?? "").join("\n")
    expect(second).not.toContain(TEXT_ONLY_HANDOFF_HEADER)
    expect(second).toBe("what was the word?")
    await bridge.disposeAll()
  })

  test("a genuinely foreign reply still hands off", async () => {
    const agy = makeFakeAgy()
    const { ctx } = makeMockCtx()
    const bridge = new SessionBridgeManager(ctx, "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
      createProc: agy.createProc,
    })
    const sid = "ses-foreign"
    await bridge.setCodeMode(sid, false)
    await turn(bridge, "gemini-4-hydrogen", sid, [user("hi")])
    await turn(bridge, "gemini-4-neon", sid, [
      user("hi"),
      bareAssistant("reply 1"),
      user("next"),
      bareAssistant("an answer from another provider"),
      user("back to agy"),
    ])
    const handoff = agy.prompts[1].map((b: any) => b.text ?? "").join("\n")
    expect(handoff).toContain(TEXT_ONLY_HANDOFF_HEADER)
    expect(handoff).toContain("an answer from another provider")
    await bridge.disposeAll()
  })
})

describe("Code Mode toggle keeps the agy conversation", () => {
  const tools = { mytool: { description: "r", input: { type: "object" } } }

  async function setup(opts?: { resumeFails?: boolean }) {
    const agy = makeFakeAgy(opts)
    const { ctx } = makeMockCtx()
    const bridge = new SessionBridgeManager(ctx, "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
      createProc: agy.createProc,
    })
    return { agy, bridge }
  }

  test("setting the same value does nothing", async () => {
    const { agy, bridge } = await setup()
    const sid = "ses-idem"
    bridge.updateContextSnapshot(sid, { systemText: "", agent: "build", tools })
    await turn(bridge, "gemini-4-neon", sid, [user("hi")])
    const before = agy.calls.length
    const generation = (bridge as any).getOrCreateSession(sid).codeModeGeneration
    const token = (bridge as any).mcpRelay.tokens.get(sid)
    await bridge.setCodeMode(sid, true)
    await bridge.setCodeMode(sid, true)
    expect(agy.calls.length).toBe(before)
    expect((bridge as any).getOrCreateSession(sid).codeModeGeneration).toBe(generation)
    expect((bridge as any).mcpRelay.tokens.get(sid)).toBe(token)
    expect(bridge.getState(sid).acpSessionId).toBe("acp-1")
    await bridge.disposeAll()
  })

  test("a toggle resumes the same id with the new MCP servers, without a handoff", async () => {
    const { agy, bridge } = await setup()
    const sid = "ses-toggle"
    bridge.updateContextSnapshot(sid, { systemText: "", agent: "build", tools })
    await turn(bridge, "gemini-4-neon", sid, [user("remember plum")])
    const firstServers = agy.calls.find((c) => c.method === "newSession")!.args[0].mcpServers
    expect(firstServers).toHaveLength(1)
    const oldToken = (bridge as any).mcpRelay.tokens.get(sid)
    expect(oldToken).toBeDefined()

    await bridge.setCodeMode(sid, false)
    // The old configuration's token is dead before agy is reconfigured.
    expect((bridge as any).mcpRelay.tokens.get(sid)).toBeUndefined()
    expect(bridge.getState(sid).acpSessionId).toBe("acp-1")

    await turn(bridge, "gemini-4-neon", sid, [user("remember plum"), bareAssistant("reply 1"), user("word?")])
    const resumes = agy.calls.filter((c) => c.method === "resumeSession")
    expect(resumes).toHaveLength(1)
    expect(resumes[0].args[0].sessionId).toBe("acp-1")
    expect(resumes[0].args[0].mcpServers).toEqual([])
    expect(agy.count("newSession")).toBe(1)
    expect(agy.spawns()).toBe(1)
    expect(agy.prompts[1].map((b: any) => b.text).join("\n")).toBe("word?")

    // And back on: same id again, with a freshly minted token.
    await bridge.setCodeMode(sid, true)
    await turn(bridge, "gemini-4-neon", sid, [
      user("remember plum"),
      bareAssistant("reply 1"),
      user("word?"),
      bareAssistant("reply 2"),
      user("again"),
    ])
    const last = agy.calls.filter((c) => c.method === "resumeSession").at(-1)!.args[0]
    expect(last.sessionId).toBe("acp-1")
    expect(last.mcpServers).toHaveLength(1)
    const newToken = (bridge as any).mcpRelay.tokens.get(sid)
    expect(newToken).toBeDefined()
    expect(newToken).not.toBe(oldToken)
    expect(agy.count("newSession")).toBe(1)
    expect(agy.prompts[2].map((b: any) => b.text).join("\n")).toBe("again")
    await bridge.disposeAll()
  })

  test("a failed resume falls back to a new session with the text handoff", async () => {
    const { agy, bridge } = await setup({ resumeFails: true })
    const sid = "ses-toggle-fallback"
    bridge.updateContextSnapshot(sid, { systemText: "", agent: "build", tools })
    await turn(bridge, "gemini-4-neon", sid, [user("remember plum")])
    await bridge.setCodeMode(sid, false)
    await turn(bridge, "gemini-4-neon", sid, [user("remember plum"), bareAssistant("reply 1"), user("word?")])
    expect(agy.count("newSession")).toBe(2)
    expect(bridge.getState(sid).acpSessionId).toBe("acp-2")
    const handoff = agy.prompts[1].map((b: any) => b.text ?? "").join("\n")
    expect(handoff).toContain(TEXT_ONLY_HANDOFF_HEADER)
    expect(handoff).toContain("reply 1")
    await bridge.disposeAll()
  })
})

test("a start that sees Code Mode toggled away and back retries with a live token", async () => {
  let release!: () => void
  const gate = new Promise<void>((r) => (release = r))
  const agy = makeFakeAgy()
  const { ctx } = makeMockCtx()
  let spawned = 0
  const bridge = new SessionBridgeManager(ctx, "/tmp/acp-test-dir", undefined, {
    discoverModels: async () => [],
    createProc: (o: any) => {
      const proc = agy.createProc(o)
      if (spawned++ === 0) {
        const auth = proc.authenticate
        proc.authenticate = async () => {
          await gate
          return auth()
        }
      }
      return proc
    },
  })
  const sid = "ses-flipflop"
  bridge.updateContextSnapshot(sid, { systemText: "", agent: "build", tools: { t: { description: "", input: {} } } })
  const s = (bridge as any).getOrCreateSession(sid)
  const start = (bridge as any).ensureAcpSession(s)
  await new Promise((r) => setTimeout(r, 20))
  await bridge.setCodeMode(sid, false)
  await bridge.setCodeMode(sid, true)
  release()
  await start
  expect(spawned).toBe(2)
  const servers = agy.calls.filter((c) => c.method === "newSession").at(-1)!.args[0].mcpServers
  const auth = servers[0].headers.find((h: any) => h.name === "Authorization").value
  expect(auth).toBe(`Bearer ${(bridge as any).mcpRelay.tokens.get(sid)}`)
  await bridge.disposeAll()
})

describe("speculative warming", () => {
  const waitFor = async (cond: () => boolean, ms = 3000) => {
    const t0 = Date.now()
    while (!cond()) {
      if (Date.now() - t0 > ms) throw new Error("timed out")
      await new Promise((r) => setTimeout(r, 5))
    }
  }

  test("a session warm starts and authenticates the process only", async () => {
    const agy = makeFakeAgy()
    const { ctx } = makeMockCtx({ "antigravity-acp:session:ses-warm": "acp-old" })
    const bridge = new SessionBridgeManager(ctx, "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
      createProc: agy.createProc,
    })
    await bridge.warmSession("ses-warm")
    await waitFor(() => !!(bridge as any).sessions.get("ses-warm")?.proc && !bridge.getState("ses-warm").starting)
    expect(agy.calls.map((c) => c.method)).toEqual(["initialize", "authenticate"])
    // The first turn resumes the stored conversation on the warm process, with its tools.
    bridge.updateContextSnapshot("ses-warm", { systemText: "", agent: "build", tools: { t: { description: "", input: {} } } })
    await turn(bridge, "gemini-4-neon", "ses-warm", [user("hi")])
    expect(agy.spawns()).toBe(1)
    expect(agy.count("newSession")).toBe(0)
    const resume = agy.calls.find((c) => c.method === "resumeSession")!.args[0]
    expect(resume.sessionId).toBe("acp-old")
    expect(resume.mcpServers).toHaveLength(1)
    await bridge.disposeAll()
  })

  test("an unused warm process and an unclaimed spare are released after the idle time", async () => {
    const agy = makeFakeAgy()
    const { ctx } = makeMockCtx()
    const bridge = new SessionBridgeManager(ctx, "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
      createProc: agy.createProc,
      warmIdleTtlMs: 30,
    })
    await bridge.warmSession("ses-idle")
    await waitFor(() => !!(bridge as any).sessions.get("ses-idle")?.proc)
    await waitFor(() => !(bridge as any).sessions.get("ses-idle")?.proc)
    if (process.platform !== "linux") {
      await bridge.warmSession("")
      await waitFor(() => !!(bridge as any).warmSpare)
      await waitFor(() => !(bridge as any).warmSpare)
    }
    expect(agy.count("dispose")).toBe(process.platform !== "linux" ? 2 : 1)
    await bridge.disposeAll()
  })
})

test("relayed tool calls dispatch within a short window that later calls never extend", async () => {
  let settle!: (value: any) => void
  const prompt = new Promise<any>((resolve) => (settle = resolve))
  const bridge = new SessionBridgeManager(makeMockCtx().ctx, "/tmp/acp-test-dir", undefined, {
    discoverModels: async () => [],
    createProc: () =>
      ({
        isClosed: false,
        initialize: async () => ({}),
        authenticate: async () => ({}),
        newSession: async () => ({ sessionId: "acp-relay" }),
        setModel: async () => {},
        setMode: async () => {},
        notifyCancel: () => {},
        dispose: async () => {},
        prompt: () => prompt,
      }) as any,
  })
  const sid = "ses-flush"
  bridge.updateContextSnapshot(sid, {
    systemText: "",
    agent: "build",
    tools: { execute: { description: "Run JS", input: { type: "object", properties: {} } } },
  })
  const res = await bridge.createLanguageModel("gemini-4-neon").doStream({
    prompt: [user("run")],
    headers: { "x-opencode-session-id": sid },
  } as any)
  const call = () => (bridge as any).handleIncomingMcpCall(sid, "execute", {}, new AbortController().signal)
  const t0 = performance.now()
  void call()
  void call()
  // A third call keeps arriving shortly after: it must not push the first dispatch back.
  setTimeout(() => void call(), 4)
  const parts = await readAllParts(res.stream)
  const elapsed = performance.now() - t0
  expect(parts.filter((p) => p.type === "tool-call").length).toBeGreaterThanOrEqual(2)
  expect(parts.at(-1).finishReason.unified).toBe("tool-calls")
  expect(elapsed).toBeLessThan(45)
  settle({ stopReason: "end_turn" })
  await bridge.disposeAll()
})

test("a capped handoff keeps the newest turns and a checkpoint far beyond the cap", () => {
  const checkpoint = {
    role: "user",
    content: [
      {
        type: "text",
        text: ["<conversation-checkpoint>", "The following is a summary and serialized record of earlier conversation.", "", "<summary>", "PINNED", "</summary>", "</conversation-checkpoint>"].join(String.fromCharCode(10)),
      },
    ],
  }
  const history: any[] = [user("before the checkpoint"), checkpoint]
  for (let i = 0; i < 3000; i++) history.push(i % 2 ? bareAssistant(`answer ${i} ${"x".repeat(90)}`) : user(`question ${i} ${"y".repeat(90)}`))
  history.push(user("latest"))
  const blocks = buildTextOnlyHandoffPromptBlocks(history as any, { maxChars: 4_000 })
  const head = (blocks[0] as any).text as string
  expect(head.length).toBeLessThanOrEqual(4_000 + 2)
  expect(head).toContain("PINNED")
  expect(head).not.toContain("before the checkpoint")
  expect(head).toContain("answer 2999")
  expect(head).not.toContain("question 10 ")
  expect((blocks.at(-1) as any).text).toBe("latest")
})

describe("tool fingerprints", () => {
  test("Pure ACP builds no descriptors or signature; Code Mode signs only what agy is offered", async () => {
    const { ctx } = makeMockCtx()
    const bridge = new SessionBridgeManager(ctx, "/tmp/acp-test-dir", undefined, { discoverModels: async () => [] })
    const sid = "ses-sig"
    const tools = (bashDesc: string) => ({
      execute: { description: "Run JS", input: { type: "object" } },
      bash: { description: bashDesc, input: { type: "object" } },
    })
    await bridge.setCodeMode(sid, false)
    bridge.updateContextSnapshot(sid, { systemText: "", agent: "build", tools: tools("a") })
    const pure = (bridge as any).sessions.get(sid).contextSnapshot
    expect(pure.toolSignature).toBe("")
    expect(pure.mcpDescriptors).toEqual([])
    expect(Object.keys(pure.tools)).toEqual(["execute", "bash"])

    await bridge.setCodeMode(sid, true)
    const code = (bridge as any).sessions.get(sid).contextSnapshot
    expect(code.mcpDescriptors.map((d: any) => d.name)).toEqual(["execute"])
    // A change to a tool agy is not offered (bash is native) leaves the signature alone.
    bridge.updateContextSnapshot(sid, { systemText: "", agent: "build", tools: tools("b") })
    const after = (bridge as any).sessions.get(sid).contextSnapshot
    expect(after.toolSignature).toBe(code.toolSignature)
    expect(after.tools.bash.description).toBe("b")
    await bridge.disposeAll()
  })
})
