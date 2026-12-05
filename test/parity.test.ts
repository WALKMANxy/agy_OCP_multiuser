import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { TEXT_ONLY_HANDOFF_HEADER } from "../src/history-sanitizer.js"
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
