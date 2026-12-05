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
    // Detached at once (closed, process kept); the stored id stays for the resume.
    expect(bridge.getState(sid).acpSessionId).toBeNull()
    expect(agy.calls.filter((c) => c.method === "closeSession").map((c) => c.args[0])).toEqual(["acp-1"])
    expect(agy.count("dispose")).toBe(0)

    await turn(bridge, "gemini-4-neon", sid, [user("remember plum"), ownAssistant("reply 1"), user("word?")])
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
      ownAssistant("reply 1"),
      user("word?"),
      ownAssistant("reply 2"),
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
    await turn(bridge, "gemini-4-neon", sid, [user("remember plum"), ownAssistant("reply 1"), user("word?")])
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
  // Both toggles land while the start is parked (each detach waits for that start).
  const toggles = [bridge.setCodeMode(sid, false), bridge.setCodeMode(sid, true)]
  release()
  await start
  await Promise.all(toggles)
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

describe("attachment lease", () => {
  const tools = { mytool: { description: "r", input: { type: "object" } } }
  const listWith = async (bridge: any, sid: string, token: string) =>
    (
      await fetch(bridge.mcpRelay.urlForSession(sid), {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
      })
    ).status

  test("an idle off->on toggle reattaches with a new token; the old one stays rejected", async () => {
    const agy = makeFakeAgy()
    const bridge = new SessionBridgeManager(makeMockCtx().ctx, "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
      createProc: agy.createProc,
    })
    const sid = "ses-offon"
    bridge.updateContextSnapshot(sid, { systemText: "", agent: "build", tools })
    await turn(bridge, "gemini-4-neon", sid, [user("one")])
    const oldToken = (bridge as any).mcpRelay.tokens.get(sid)
    expect(await listWith(bridge, sid, oldToken)).toBe(200)
    await bridge.setCodeMode(sid, false)
    await bridge.setCodeMode(sid, true)
    expect(await listWith(bridge, sid, oldToken)).toBe(401)
    await turn(bridge, "gemini-4-neon", sid, [user("one"), ownAssistant("reply 1"), user("two")])
    const resume = agy.calls.filter((c) => c.method === "resumeSession").at(-1)!.args[0]
    expect(resume.sessionId).toBe("acp-1")
    const bearer = resume.mcpServers[0].headers[0].value
    expect(bearer).not.toBe(`Bearer ${oldToken}`)
    expect(await listWith(bridge, sid, bearer.slice(7))).toBe(200)
    expect(await listWith(bridge, sid, oldToken)).toBe(401)
    // The prompt went to the reattached session, after that resume.
    const order = agy.calls.map((c) => c.method)
    expect(order.lastIndexOf("prompt")).toBeGreaterThan(order.lastIndexOf("resumeSession"))
    await bridge.disposeAll()
  })

  for (const rpc of ["setModel", "setMode"] as const) {
    test(`a toggle while ${rpc} is pending never prompts the old attachment`, async () => {
      const agy = makeFakeAgy()
      let armed = false
      let releaseRpc: (() => void) | undefined
      let reached!: () => void
      const reachedP = new Promise<void>((r) => (reached = r))
      const bridge = new SessionBridgeManager(makeMockCtx().ctx, "/tmp/acp-test-dir", undefined, {
        discoverModels: async () => [],
        createProc: (o: any) => {
          const proc = agy.createProc(o)
          const orig = proc[rpc]
          proc[rpc] = async (...args: any[]) => {
            if (armed) {
              armed = false
              reached()
              await new Promise<void>((r) => (releaseRpc = r))
            }
            return orig(...args)
          }
          return proc
        },
      })
      const sid = `ses-lease-${rpc}`
      bridge.updateContextSnapshot(sid, { systemText: "", agent: "build", tools })
      await turn(bridge, "gemini-4-neon", sid, [user("one")])
      const s = (bridge as any).sessions.get(sid)
      if (rpc === "setModel") s.lastModelId = undefined
      else s.lastModeApplied = undefined
      armed = true
      const pending = turn(bridge, "gemini-4-neon", sid, [user("one"), ownAssistant("reply 1"), user("two")]).catch(
        () => undefined,
      )
      await reachedP
      await bridge.setCodeMode(sid, false)
      const toggledAt = agy.calls.length
      releaseRpc!()
      await pending
      for (let i = toggledAt; i < agy.calls.length; i++) {
        if (agy.calls[i].method !== "prompt") continue
        const attach = agy.calls
          .slice(0, i)
          .reverse()
          .find((c) => c.method === "resumeSession" || c.method === "newSession")
        expect(attach!.args[0].mcpServers).toEqual([])
      }
      // The old attachment got exactly one prompt: the first turn's.
      expect(agy.calls.slice(0, toggledAt).filter((c) => c.method === "prompt")).toHaveLength(1)
      await bridge.disposeAll()
    })
  }
})

describe("fresh replacement keeps its handoff pending", () => {
  const prior = [user("remember plum"), ownAssistant("reply 1"), user("word?")]

  test("a resume answering with another id is a fresh session and hands off", async () => {
    const agy = makeFakeAgy()
    const { ctx, store } = makeMockCtx({ "antigravity-acp:session:ses-wrongid": "acp-stored" })
    const bridge = new SessionBridgeManager(ctx, "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
      createProc: (o: any) => {
        const proc = agy.createProc(o)
        proc.resumeSession = async () => ({ sessionId: "acp-other" })
        return proc
      },
    })
    await bridge.setCodeMode("ses-wrongid", false)
    await turn(bridge, "gemini-4-neon", "ses-wrongid", prior)
    expect(agy.calls.filter((c) => c.method === "closeSession").map((c) => c.args[0])).toContain("acp-other")
    expect(bridge.getState("ses-wrongid").acpSessionId).toBe("acp-1")
    expect(agy.prompts[0].map((b: any) => b.text ?? "").join(" ")).toContain(TEXT_ONLY_HANDOFF_HEADER)
    // Delivered: the replacement is now the stored conversation.
    await new Promise((r) => setTimeout(r, 0))
    expect(store.get("antigravity-acp:session:ses-wrongid")).toBe("acp-1")
    await bridge.disposeAll()
  })

  test("a failed Plan apply on the replacement keeps the handoff for the retry", async () => {
    const agy = makeFakeAgy({ resumeFails: true })
    let refuse = true
    const { ctx, store } = makeMockCtx({ "antigravity-acp:session:ses-plan": "acp-stored" })
    const bridge = new SessionBridgeManager(ctx, "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
      createProc: (o: any) => {
        const proc = agy.createProc(o)
        const setMode = proc.setMode
        proc.setMode = async (sid: string, mode: string) => {
          if (mode === "plan" && refuse) throw new Error("plan refused")
          return setMode(sid, mode)
        }
        return proc
      },
    })
    const sid = "ses-plan"
    await bridge.setCodeMode(sid, false)
    await bridge.setMode(sid, "plan")
    const refused = await turn(bridge, "gemini-4-neon", sid, prior)
    expect(refused.text).toContain("Plan (read-only)")
    expect(agy.prompts).toHaveLength(0)
    // The mapping still names the old conversation; the handoff is still owed.
    expect(store.get("antigravity-acp:session:ses-plan")).toBe("acp-stored")
    refuse = false
    await turn(bridge, "gemini-4-neon", sid, prior)
    expect(agy.prompts).toHaveLength(1)
    const sent = agy.prompts[0].map((b: any) => b.text ?? "").join(" ")
    expect(sent).toContain(TEXT_ONLY_HANDOFF_HEADER)
    expect(sent).toContain("reply 1")
    await bridge.disposeAll()
  })
})

test("a tool-set change revokes the idle attachment's token and reattaches the same id", async () => {
  const agy = makeFakeAgy()
  const bridge = new SessionBridgeManager(makeMockCtx().ctx, "/tmp/acp-test-dir", undefined, {
    discoverModels: async () => [],
    createProc: agy.createProc,
  })
  const sid = "ses-catalog"
  const t = (d: string) => ({ mytool: { description: d, input: { type: "object" } } })
  bridge.updateContextSnapshot(sid, { systemText: "", agent: "build", tools: t("a") })
  await turn(bridge, "gemini-4-neon", sid, [user("one")])
  const oldToken = (bridge as any).mcpRelay.tokens.get(sid)
  bridge.updateContextSnapshot(sid, { systemText: "", agent: "build", tools: t("b") })
  expect((bridge as any).mcpRelay.tokens.get(sid)).toBeUndefined()
  await turn(bridge, "gemini-4-neon", sid, [user("one"), ownAssistant("reply 1"), user("two")])
  const order = agy.calls.map((c) => c.method)
  // Closed before the resume, and the new token was minted for the resume.
  expect(order.lastIndexOf("closeSession")).toBeLessThan(order.lastIndexOf("resumeSession"))
  const resume = agy.calls.filter((c) => c.method === "resumeSession").at(-1)!.args[0]
  expect(resume.sessionId).toBe("acp-1")
  expect(resume.mcpServers[0].headers[0].value).toBe(`Bearer ${(bridge as any).mcpRelay.tokens.get(sid)}`)
  expect((bridge as any).mcpRelay.tokens.get(sid)).not.toBe(oldToken)
  expect(agy.prompts[1].map((b: any) => b.text).join(" ")).toBe("two")
  await bridge.disposeAll()
})

test("a reset landing during the reattach resume is not overridden", async () => {
  const agy = makeFakeAgy()
  let holdResume: (() => void) | undefined
  let reached!: () => void
  const reachedP = new Promise<void>((r) => (reached = r))
  let armed = false
  const bridge = new SessionBridgeManager(makeMockCtx().ctx, "/tmp/acp-test-dir", undefined, {
    discoverModels: async () => [],
    createProc: (o: any) => {
      const proc = agy.createProc(o)
      const resume = proc.resumeSession
      proc.resumeSession = async (p: any) => {
        if (armed) {
          armed = false
          reached()
          await new Promise<void>((r) => (holdResume = r))
        }
        return resume(p)
      }
      return proc
    },
  })
  const sid = "ses-reset-race"
  bridge.updateContextSnapshot(sid, { systemText: "", agent: "build", tools: { a: { description: "", input: {} } } })
  await turn(bridge, "gemini-4-neon", sid, [user("one")])
  await bridge.setCodeMode(sid, false)
  armed = true
  const pending = turn(bridge, "gemini-4-neon", sid, [user("one"), ownAssistant("reply 1"), user("two")]).catch(() => undefined)
  await reachedP
  const reset = bridge.resetSession(sid)
  holdResume!()
  await reset
  await pending
  // The reset's teardown stands: no token outlives it unless a later start minted one for a
  // session that is actually installed.
  const s = (bridge as any).sessions.get(sid)
  if (!s.acpSessionId) expect((bridge as any).mcpRelay.tokens.get(sid)).toBeUndefined()
  await bridge.disposeAll()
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
