import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { TEXT_ONLY_HANDOFF_HEADER, buildTextOnlyHandoffPromptBlocks } from "../src/history-sanitizer.js"
import { SessionBridgeManager, resetSharedCatalogForTests } from "../src/session-bridge.js"
import { createWarmGate } from "../src/rpc.js"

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
        if (opts?.resumeFails) throw Object.assign(new Error("resume not supported"), { acpCode: -32601 })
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
const ownAssistant = (text: string) => ({
  role: "assistant",
  content: [{ type: "text", text }],
  providerOptions: { "antigravity-acp": { acp: true } },
})
const bareAssistant = (text: string) => ({ role: "assistant", content: [{ type: "text", text }] })

describe("handoff provenance", () => {
  // OpenCode's request messages carry no provider id, and a reply replayed for another model
  // id arrives without provider metadata, so it cannot be told apart from a foreign reply:
  // it is handed off.
  test("an unmarked reply hands off even when its text equals one of agy's", async () => {
    const agy = makeFakeAgy({ reply: () => "OK" })
    const { ctx } = makeMockCtx()
    const bridge = new SessionBridgeManager(ctx, "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
      createProc: agy.createProc,
    })
    const sid = "ses-ok"
    await bridge.setCodeMode(sid, false)
    await turn(bridge, "gemini-4-hydrogen", sid, [user("say ok")])
    for (const foreign of ["OK", "  O K  "]) {
      await turn(bridge, "gemini-4-hydrogen", sid, [
        user("say ok"),
        { role: "assistant", content: [{ type: "text", text: "OK" }], providerOptions: { "antigravity-acp": { acp: true } } },
        user("ask the other model"),
        bareAssistant(foreign),
        user("back"),
      ])
      const sent = agy.prompts.at(-1)!.map((b: any) => b.text ?? "").join(" ")
      expect(sent).toContain(TEXT_ONLY_HANDOFF_HEADER)
      expect(sent).toContain("ask the other model")
    }
    await bridge.disposeAll()
  })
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

  // A blank leading part (as the full parser ignores it) must not hide the checkpoint.
  const blankLead = { ...checkpoint, content: [{ type: "text", text: "  " }, ...checkpoint.content] }
  const again = buildTextOnlyHandoffPromptBlocks([user("old"), blankLead, ...history.slice(2)] as any, { maxChars: 4_000 })
  expect((again[0] as any).text).toContain("PINNED")
  expect((again[0] as any).text).not.toContain("old")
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

test("an unidentified question bypasses open native tools alone; other relayed calls wait", async () => {
  let settle!: (v: any) => void
  const prompt = new Promise<any>((r) => (settle = r))
  const bridge = new SessionBridgeManager(makeMockCtx().ctx, "/tmp/acp-test-dir", undefined, {
    discoverModels: async () => [],
    createProc: () =>
      ({
        isClosed: false,
        initialize: async () => ({}),
        authenticate: async () => ({}),
        newSession: async () => ({ sessionId: "acp-gate" }),
        setModel: async () => {},
        setMode: async () => {},
        notifyCancel: () => {},
        dispose: async () => {},
        prompt: () => prompt,
      }) as any,
  })
  const sid = "ses-gate"
  await bridge.setCodeMode(sid, false)
  const res = await bridge.createLanguageModel("gemini-4-neon").doStream({
    prompt: [user("go")],
    headers: { "x-opencode-session-id": sid },
  } as any)
  const s = (bridge as any).sessions.get(sid)
  const turnState = s.activeTurn
  turnState.activeNativeTools.set("native-1", "Running a command")
  const mk = (id: string, extra: any) => ({
    toolCallId: id,
    mcpName: id,
    openCodeToolName: id,
    args: {},
    emittedToOpenCode: false,
    resolved: false,
    resolve: () => {},
    ...extra,
  })
  turnState.pendingMcpCalls.set("q", mk("q", { userQuestion: true, bypassNativeTools: true }))
  turnState.pendingMcpCalls.set("x", mk("x", {}))
  ;(bridge as any).tryFlushToolCalls(s, turnState)
  const parts = await readAllParts(res.stream)
  expect(parts.filter((p) => p.type === "tool-call").map((p) => p.toolCallId)).toEqual(["q"])
  expect(turnState.pendingMcpCalls.get("x").emittedToOpenCode).toBe(false)
  settle({ stopReason: "end_turn" })
  await bridge.disposeAll()
})

test("a reordered tool map (or schema keys) leaves the descriptor signature unchanged", async () => {
  const bridge = new SessionBridgeManager(makeMockCtx().ctx, "/tmp/acp-test-dir", undefined, { discoverModels: async () => [] })
  const sid = "ses-order"
  const a = { description: "A", input: { type: "object", properties: { x: { type: "string" } } } }
  const b = { description: "B", input: { properties: { y: { type: "number" } }, type: "object" } }
  bridge.updateContextSnapshot(sid, { systemText: "", agent: "build", tools: { a, b } })
  const first = (bridge as any).sessions.get(sid).contextSnapshot.toolSignature
  const bReordered = { description: "B", input: { type: "object", properties: { y: { type: "number" } } } }
  bridge.updateContextSnapshot(sid, { systemText: "", agent: "build", tools: { b: bReordered, a } })
  expect((bridge as any).sessions.get(sid).contextSnapshot.toolSignature).toBe(first)
  await bridge.disposeAll()
})

test("setting Code Mode to the value it already has does nothing", async () => {
  const agy = makeFakeAgy()
  const bridge = new SessionBridgeManager(makeMockCtx().ctx, "/tmp/acp-test-dir", undefined, {
    discoverModels: async () => [],
    createProc: agy.createProc,
  })
  const sid = "ses-idem"
  bridge.updateContextSnapshot(sid, { systemText: "", agent: "build", tools: { t: { description: "", input: {} } } })
  await turn(bridge, "gemini-4-neon", sid, [user("hi")])
  const before = agy.calls.length
  const s = (bridge as any).sessions.get(sid)
  const generation = s.codeModeGeneration
  const token = (bridge as any).mcpRelay.tokens.get(sid)
  await bridge.setCodeMode(sid, true)
  await bridge.setCodeMode(sid, true)
  expect(agy.calls.length).toBe(before)
  expect(s.codeModeGeneration).toBe(generation)
  expect((bridge as any).mcpRelay.tokens.get(sid)).toBe(token)
  expect(bridge.getState(sid).acpSessionId).toBe("acp-1")
  // A real change still takes dev's reset path.
  await bridge.setCodeMode(sid, false)
  expect(bridge.getState(sid).acpSessionId).toBeNull()
  expect(agy.count("dispose")).toBe(1)
  await bridge.disposeAll()
})

test("an idle mounted pill stops requesting warms once the process is warm", async () => {
  const agy = makeFakeAgy()
  const bridge = new SessionBridgeManager(makeMockCtx().ctx, "/tmp/acp-test-dir", undefined, {
    discoverModels: async () => [],
    createProc: agy.createProc,
  })
  const sid = "ses-pill"
  const gate = createWarmGate()
  let requests = 0
  let state: any
  // The pill re-renders (and asks to warm) many times while it sits idle.
  for (let i = 0; i < 30; i++) {
    if (gate.shouldRequest(sid, state)) {
      requests++
      state = await bridge.warmSession(sid)
      gate.reply(sid, state)
    }
    await new Promise((r) => setTimeout(r, 5))
    state = bridge.getState(sid)
    gate.update(sid, state)
  }
  expect(requests).toBe(1)
  expect(state.warmed).toBe(true)
  expect(state.connected).toBe(false)
  expect(agy.spawns()).toBe(1)
  // A warm that goes away (released, crashed) is requested again.
  ;(bridge as any).sessions.get(sid).proc = undefined
  state = bridge.getState(sid)
  gate.update(sid, state)
  expect(gate.shouldRequest(sid, state)).toBe(true)
  await bridge.disposeAll()
})

describe("warm gate", () => {
  const st = (over: Partial<Record<"starting" | "warmed" | "connected", boolean>>) =>
    ({ starting: false, warmed: false, connected: false, ...over }) as any

  test("renders while a warm RPC is in flight send one request", () => {
    const gate = createWarmGate()
    let requests = 0
    for (let i = 0; i < 10; i++) if (gate.shouldRequest("k", undefined)) requests++
    expect(requests).toBe(1)
    gate.reply("k", st({ warmed: true }))
    expect(gate.shouldRequest("k", st({ warmed: true }))).toBe(false)
  })

  test("unsettled replies and failures back off, doubling", () => {
    let t = 0
    const gate = createWarmGate({ now: () => t })
    const idle = st({})
    expect(gate.shouldRequest("k", idle)).toBe(true)
    gate.reply("k", idle) // e.g. cooldown: neither starting, warmed nor connected
    for (let i = 0; i < 5; i++) expect(gate.shouldRequest("k", idle)).toBe(false)
    t += 61_000
    expect(gate.shouldRequest("k", idle)).toBe(true)
    gate.fail("k")
    t += 61_000
    expect(gate.shouldRequest("k", idle)).toBe(false)
    t += 60_000
    expect(gate.shouldRequest("k", idle)).toBe(true)
    // Success clears the backoff.
    gate.reply("k", st({ warmed: true }))
    expect(gate.shouldRequest("k", st({ warmed: true }))).toBe(false)
  })

  test("a warmed state is trusted for a lease, then refreshed once", () => {
    let t = 0
    const gate = createWarmGate({ now: () => t })
    expect(gate.shouldRequest("k", undefined)).toBe(true)
    gate.reply("k", st({ warmed: true }))
    t += 4 * 60_000
    expect(gate.shouldRequest("k", st({ warmed: true }))).toBe(false)
    t += 2 * 60_000
    expect(gate.shouldRequest("k", st({ warmed: true }))).toBe(true)
    expect(gate.shouldRequest("k", st({ warmed: true }))).toBe(false)
    // Starting or connected sessions never need one.
    gate.reply("k", st({ connected: true }))
    t += 60 * 60_000
    expect(gate.shouldRequest("k", st({ connected: true }))).toBe(false)
  })
})

describe("descriptor routing identity", () => {
  const snap = (bridge: any, sid: string) => bridge.sessions.get(sid).contextSnapshot
  const tool = (d: string) => ({ description: d, input: { type: "object" } })

  test("colliding names get the same MCP names in any order", async () => {
    const bridge = new SessionBridgeManager(makeMockCtx().ctx, "/tmp/acp-test-dir", undefined, { discoverModels: async () => [] })
    // "a.b" and "a:b" both sanitize to "a_b".
    bridge.updateContextSnapshot("s1", { systemText: "", agent: "build", tools: { "a.b": tool("dot"), "a:b": tool("colon") } })
    bridge.updateContextSnapshot("s2", { systemText: "", agent: "build", tools: { "a:b": tool("colon"), "a.b": tool("dot") } })
    expect([...snap(bridge, "s1").mcpSafeToOriginal]).toEqual([...snap(bridge, "s2").mcpSafeToOriginal].sort())
    expect(snap(bridge, "s1").toolSignature).toBe(snap(bridge, "s2").toolSignature)
    await bridge.disposeAll()
  })

  test("replacing a colliding tool changes the signature even when the advertised names match", async () => {
    const bridge = new SessionBridgeManager(makeMockCtx().ctx, "/tmp/acp-test-dir", undefined, { discoverModels: async () => [] })
    bridge.updateContextSnapshot("s", { systemText: "", agent: "build", tools: { "a.b": tool("same") } })
    const before = snap(bridge, "s")
    bridge.updateContextSnapshot("s", { systemText: "", agent: "build", tools: { "a:b": tool("same") } })
    const after = snap(bridge, "s")
    expect(after.mcpDescriptors.map((d: any) => d.name)).toEqual(before.mcpDescriptors.map((d: any) => d.name))
    expect(after.toolSignature).not.toBe(before.toolSignature)
    expect(after.mcpSafeToOriginal.get("a_b")).toBe("a:b")
    await bridge.disposeAll()
  })
})
