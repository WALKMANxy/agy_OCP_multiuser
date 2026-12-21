import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { COMPACTION_NOTE, deriveTitleFromPrompt } from "../src/history-sanitizer.js"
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

function makeMockCtx() {
  const store = new Map<string, unknown>()
  return {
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
  } as any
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

const text = (parts: any[]) => parts.filter((p) => p.type === "text-delta").map((p) => p.delta).join("")
const user = (t: string) => ({ role: "user", content: [{ type: "text", text: t }] })

/** Prompts whose text starts with "block" stay pending until release() is called. */
function makeBridge() {
  const prompts: { sid: string; text: string }[] = []
  const modes: { sid: string; mode: string }[] = []
  let procs = 0
  let release: (() => void) | undefined
  let sessionSeq = 0
  const bridge = new SessionBridgeManager(makeMockCtx(), "/tmp/acp-test-dir", undefined, {
    discoverModels: async () => [],
    createProc: ({ onUpdate }: any) => {
      procs++
      return {
        isClosed: false,
        initialize: async () => ({}),
        authenticate: async () => ({}),
        newSession: async () => ({ sessionId: `acp-${++sessionSeq}` }),
        resumeSession: async (params: any) => ({ sessionId: params.sessionId }),
        setModel: async () => {},
        setMode: async (sid: string, mode: string) => {
          modes.push({ sid, mode })
        },
        setConfigOption: async () => {},
        closeSession: async () => {},
        notifyCancel: () => {},
        cancel: async () => {},
        prompt: async (sid: string, blocks: any[]) => {
          const promptText = blocks.map((b: any) => b.text ?? "").join("\n")
          prompts.push({ sid, text: promptText })
          if (promptText.includes("block")) {
            await new Promise<void>((resolve) => {
              release = resolve
            })
          }
          onUpdate?.(sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: `reply:${sid}` } })
          return { stopReason: "end_turn" }
        },
        dispose: async () => {},
      } as any
    },
  })
  return { bridge, prompts, modes, procCount: () => procs, release: () => release?.() }
}

describe("OpenCode request kinds", () => {
  test("compaction is answered locally with a digest marked as the profile's own", async () => {
    const { bridge, prompts } = makeBridge()
    const res = await bridge.createLanguageModel("gemini-4-neon").doStream({
      prompt: [
        user("Fix the parser"),
        { role: "assistant", content: [{ type: "text", text: "Fixed it." }] },
        user("Summarize the conversation so far."),
      ],
      headers: { "x-opencode-session-id": "ses-compact", "x-opencode-request-kind": "compaction" },
    } as any)
    const parts = await readAllParts(res.stream)
    expect(prompts).toHaveLength(0)
    const body = text(parts)
    expect(body.startsWith("## Objective\n- Fix the parser")).toBe(true)
    expect(body).toContain(COMPACTION_NOTE)
    expect(body).toContain("[User]: Fix the parser")
    expect(body).toContain("[Assistant]: Fixed it.")
    expect(body).not.toContain("Summarize the conversation")
    expect(parts.find((p) => p.type === "text-start").providerMetadata).toEqual({
      "antigravity-acp": { acp: true, compactionDigest: true },
    })
    await bridge.disposeAll()
  })

  test("title requests are answered locally", async () => {
    const { bridge, prompts } = makeBridge()
    const res = await bridge.createLanguageModel("gemini-4-neon").doStream({
      prompt: [user("Refactor the   ingestion pipeline")],
      headers: { "x-opencode-session-id": "ses-title", "x-opencode-request-kind": "title" },
    } as any)
    expect(text(await readAllParts(res.stream))).toBe("Refactor the ingestion pipeline")
    expect(prompts).toHaveLength(0)
    expect(deriveTitleFromPrompt([user("x".repeat(80))] as any)).toHaveLength(60)
    expect(deriveTitleFromPrompt([user("Here is the first message of the conversation:\n\n<message>\nShip the release\n</message>\n\nReply with only the title.")] as any)).toBe("Ship the release")
    expect(deriveTitleFromPrompt([user("Here is the first message of the conversation:\n\n<message>\n\n</message>\n\nReply with only the title.")] as any)).toBe("Attachment")
    await bridge.disposeAll()
  })

  test("generate runs in a throwaway session without interrupting the thread's active turn", async () => {
    const { bridge, prompts, modes, release } = makeBridge()
    const lm = bridge.createLanguageModel("gemini-4-neon")
    const main = await lm.doStream({
      prompt: [user("block until released")],
      headers: { "x-opencode-session-id": "ses-gen" },
    } as any)
    const mainParts = readAllParts(main.stream)
    for (let i = 0; i < 50 && prompts.length === 0; i++) await new Promise((r) => setTimeout(r, 10))
    expect(prompts).toHaveLength(1)

    const gen = await lm.doStream({
      prompt: [user("Write a one-line summary")],
      headers: { "x-opencode-session-id": "ses-gen", "x-opencode-request-kind": "generate" },
    } as any)
    const genText = text(await readAllParts(gen.stream))
    expect(prompts).toHaveLength(2)
    expect(prompts[1].sid).not.toBe(prompts[0].sid)
    expect(genText).toBe(`reply:${prompts[1].sid}`)
    expect(modes.filter((m) => m.sid === prompts[1].sid).map((m) => m.mode)).toEqual(["plan"])

    // The main turn is still running and finishes normally.
    release()
    const finished = await mainParts
    expect(text(finished)).toBe(`reply:${prompts[0].sid}`)
    expect(finished.at(-1).type).toBe("finish")

    // The throwaway session is gone; the thread keeps its own agy session.
    for (let i = 0; i < 50; i++) await new Promise((r) => setTimeout(r, 5))
    const ids = [...(bridge as any).sessions.keys()]
    expect(ids).toEqual(["ses-gen"])
    await bridge.disposeAll()
  })

  test("generate never runs when plan mode can't be set, and never writes storage", async () => {
    const prompts: string[] = []
    const writes: string[] = []
    const ctx = makeMockCtx()
    const originalSet = ctx.storage.set
    ctx.storage.set = (k: string, v: unknown) => {
      writes.push(k)
      return originalSet(k, v)
    }
    const makeProc = (rejectMode: boolean) =>
      ({
        isClosed: false,
        initialize: async () => ({}),
        authenticate: async () => ({}),
        newSession: async () => ({ sessionId: "acp-temp" }),
        resumeSession: async (params: any) => ({ sessionId: params.sessionId }),
        setModel: async () => {},
        setMode: async () => {
          if (rejectMode) throw new Error("mode not supported")
        },
        setConfigOption: async () => {},
        closeSession: async () => {},
        notifyCancel: () => {},
        cancel: async () => {},
        prompt: async () => {
          prompts.push("sent")
          return { stopReason: "end_turn" }
        },
        dispose: async () => {},
      }) as any
    for (const rejectMode of [true, false]) {
      const bridge = new SessionBridgeManager(ctx, "/tmp/acp-test-dir", undefined, {
        discoverModels: async () => [],
        createProc: () => makeProc(rejectMode),
      })
      try {
        const res = await bridge.createLanguageModel("gemini-4-neon").doStream({
          prompt: [user("Write a one-line summary")],
          headers: { "x-opencode-session-id": "ses-plan", "x-opencode-request-kind": "generate" },
        } as any)
        await readAllParts(res.stream)
      } catch {}
      for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 5))
      await bridge.disposeAll()
    }
    // Rejected plan mode: nothing sent. Accepted: one prompt.
    expect(prompts).toEqual(["sent"])
    expect(writes.filter((k) => k.includes("~agy-generate-"))).toEqual([])
  })

  test("generate uses the parent's directory and read-only plan mode, and cleans up when setup fails", async () => {
    const newSessionCwds: string[] = []
    const modes: string[] = []
    const abort = new AbortController()
    const ctx = makeMockCtx()
    ctx.session.get = ({ sessionID }: any) =>
      sessionID === "ses-parent"
        ? Effect.succeed({ location: { directory: "/projects/other" } })
        : Effect.fail(new Error("no such session"))
    const bridge = new SessionBridgeManager(ctx, "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
      createProc: () =>
        ({
          isClosed: false,
          initialize: async () => ({}),
          authenticate: async () => ({}),
          newSession: async (params: any) => {
            newSessionCwds.push(params.cwd)
            return { sessionId: "acp-temp" }
          },
          resumeSession: async (params: any) => ({ sessionId: params.sessionId }),
          setModel: async () => {
            // Setup fails before a stream exists (abort during model selection).
            abort.abort()
          },
          setMode: async (_sid: string, mode: string) => {
            modes.push(mode)
          },
          setConfigOption: async () => {},
          closeSession: async () => {},
          notifyCancel: () => {},
          cancel: async () => {},
          prompt: async () => ({ stopReason: "end_turn" }),
          dispose: async () => {},
        }) as any,
    })
    let failed = false
    try {
      const res = await bridge.createLanguageModel("gemini-4-neon").doStream({
        prompt: [user("Write a one-line summary")],
        headers: { "x-opencode-session-id": "ses-parent", "x-opencode-request-kind": "generate" },
        abortSignal: abort.signal,
      } as any)
      await readAllParts(res.stream)
    } catch {
      failed = true
    }
    expect(failed || abort.signal.aborted).toBe(true)
    expect(newSessionCwds).toEqual(["/projects/other"])
    expect([...(bridge as any).sessions.keys()].filter((k: string) => k.includes("~agy-generate-"))).toEqual([])
    await bridge.disposeAll()
  })
})
