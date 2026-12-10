import { afterEach, describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { hasLiveModelCatalog, type AcpDiscoveredModel } from "../src/acp-client.js"
import { SessionBridgeManager, resetSharedCatalogForTests } from "../src/session-bridge.js"

// Ported from upstream system1970/opencode-antigravity-acp#13: session/resume results and errors,
// and a cached model catalog kept when agy answers without a model list.

const SID = "ses-resume"
const KEY = `antigravity-acp:session:${SID}`
const acpError = (code: number, data?: unknown, message = `acp error ${code}`) =>
  Object.assign(new Error(message), { acpCode: code, acpData: data })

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

function makeResumeBridge(
  resume: (call: number, signal?: AbortSignal) => Promise<any>,
  extra?: {
    onCatalogChanged?: () => void
    onSetModel?: (bridge: SessionBridgeManager) => Promise<void>
    removeFails?: boolean
  },
) {
  const holder: { bridge?: SessionBridgeManager } = {}
  const store = new Map<string, unknown>([[KEY, "acp-stored"]])
  const ctx: any = {
    location: { directory: "/tmp/acp-test-dir" },
    storage: {
      get: (k: string) => Effect.succeed(store.get(k)),
      set: (k: string, v: unknown) => Effect.sync(() => void store.set(k, v)),
      remove: (k: string) =>
        extra?.removeFails ? Effect.fail(new Error("remove failed")) : Effect.sync(() => void store.delete(k)),
    },
    session: {
      get: () => Effect.succeed({ location: { directory: "/tmp/acp-test-dir" } }),
      update: () => Effect.void,
    },
    permission: { assert: () => Effect.void },
  }
  const calls = { resume: 0, newSession: 0, prompts: [] as string[] }
  const bridge = new SessionBridgeManager(ctx, "/tmp/acp-test-dir", undefined, {
    onCatalogChanged: extra?.onCatalogChanged,
    createProc: () =>
      ({
        isClosed: false,
        initialize: async () => ({}),
        authenticate: async () => ({}),
        newSession: async () => {
          calls.newSession++
          return { sessionId: "acp-fresh" }
        },
        resumeSession: async (_params: unknown, signal?: AbortSignal) => resume(++calls.resume, signal),
        setModel: async () => {
          await extra?.onSetModel?.(holder.bridge!)
        },
        setMode: async () => {},
        setConfigOption: async () => {},
        closeSession: async () => {},
        notifyCancel: () => {},
        cancel: async () => {},
        prompt: async (sid: string) => {
          calls.prompts.push(sid)
          return { stopReason: "end_turn" }
        },
        dispose: async () => {},
      }) as any,
  })
  holder.bridge = bridge
  const turn = async () => {
    const lm = bridge.createLanguageModel("gemini-4-neon")
    const res = await lm.doStream({
      prompt: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
      headers: { "x-opencode-session-id": SID },
    } as any)
    return readAllParts(res.stream)
  }
  return { bridge, store, calls, turn }
}

const finishOf = (parts: any[]) => parts.find((p) => p.type === "finish")?.finishReason
const textOf = (parts: any[]) => parts.filter((p) => p.type === "text-delta").map((p) => p.delta).join("")

describe("session/resume results and errors", () => {
  afterEach(() => resetSharedCatalogForTests())

  test("a reset cuts a hung resume short instead of waiting for it, and the turn goes on", async () => {
    const made = makeResumeBridge((_call, signal) => new Promise((_resolve, reject) => {
      // Like a resume agy never answers: only the abort ends it.
      signal?.addEventListener("abort", () => reject(signal.reason), { once: true })
    }))
    const turn = made.turn()
    const start = Date.now()
    while (made.calls.resume === 0) {
      if (Date.now() - start > 5000) throw new Error("resume never started")
      await new Promise((r) => setTimeout(r, 5))
    }
    const resetStarted = Date.now()
    await made.bridge.resetSession(SID)
    expect(Date.now() - resetStarted).toBeLessThan(2000)
    const parts = await turn
    // The waiting turn retried after the reset: the stored session is gone, so it starts fresh.
    expect(textOf(parts)).not.toContain("Could not resume")
    expect(made.calls.resume).toBe(1)
    expect(made.calls.prompts).toEqual(["acp-fresh"])
    await made.bridge.disposeAll()
  })

  test("a resume that fails after the OpenCode tools switch changed retries as a stale start", async () => {
    const holder: { bridge?: SessionBridgeManager } = {}
    const made = makeResumeBridge(async (call) => {
      if (call === 1) {
        // Flipping the switch resets the session without bumping the start generation here.
        const s = (holder.bridge as any).getOrCreateSession(SID, true)
        s.codeModeEnabled = !s.codeModeEnabled
        throw acpError(-32603, undefined, "Internal error (ACP code -32603)")
      }
      return {}
    })
    holder.bridge = made.bridge
    const parts = await made.turn()
    expect(textOf(parts)).not.toContain("Could not resume")
    expect(made.calls.resume).toBe(2)
    expect(made.calls.prompts).toEqual(["acp-stored"])
    await made.bridge.disposeAll()
  })

  test("an empty session/resume result keeps the stored session", async () => {
    for (const result of [{}, { sessionId: "" }, { sessionId: undefined }]) {
      const { bridge, store, calls, turn } = makeResumeBridge(async () => result)
      const parts = await turn()
      expect(finishOf(parts)?.unified).toBe("stop")
      expect(calls.newSession).toBe(0)
      expect(calls.prompts).toEqual(["acp-stored"])
      expect(store.get(KEY)).toBe("acp-stored")
      await bridge.disposeAll()
    }
  })

  test("a resume result that names a session ID uses that ID", async () => {
    const { bridge, store, calls, turn } = makeResumeBridge(async () => ({ sessionId: "acp-renamed" }))
    await turn()
    expect(calls.newSession).toBe(0)
    expect(calls.prompts).toEqual(["acp-renamed"])
    expect(store.get(KEY)).toBe("acp-renamed")
    await bridge.disposeAll()
  })

  for (const [code, message] of [
    [-32002, "Resource not found"],
    [-32601, "Method not found"],
    [-32603, "Failed to read session acp-stored; retry, or load it with session/load"],
  ] as const) {
    test(`resume error ${code} (${message.slice(0, 22)}...) falls back to session/new`, async () => {
      const { bridge, store, calls, turn } = makeResumeBridge(async () => {
        throw acpError(code, undefined, `${message} (ACP code ${code})`)
      })
      const parts = await turn()
      expect(finishOf(parts)?.unified).toBe("stop")
      expect(calls.newSession).toBe(1)
      expect(calls.prompts).toEqual(["acp-fresh"])
      expect(store.get(KEY)).toBe("acp-fresh")
      await bridge.disposeAll()
    })
  }

  const finalErrors: Array<[string, () => Error]> = [
    ["sign-in required (-32000)", () => acpError(-32000)],
    ["an unrelated internal error (-32603)", () => acpError(-32603, undefined, "Internal error (ACP code -32603)")],
    ["a structured quota error", () => acpError(-32603, { status: "RESOURCE_EXHAUSTED" }, "Failed to read session")],
    ["a request timeout (no ACP code)", () => new Error("ACP request session/resume timed out")],
  ]
  for (const [label, makeErr] of finalErrors) {
    test(`a resume failure with ${label} doesn't start a new conversation`, async () => {
      const { bridge, store, calls, turn } = makeResumeBridge(async () => {
        throw makeErr()
      })
      // A failed stream would make OpenCode retry the call, so the failure is a local status message.
      const parts = await turn()
      expect(textOf(parts)).toContain("Could not resume the Antigravity session")
      // /agy-reset wouldn't fix a sign-in problem, so that one asks for a new sign-in instead.
      if (label.includes("-32000")) {
        expect(textOf(parts)).toContain("Sign in to Antigravity again")
        expect(textOf(parts)).not.toContain("/agy-reset")
      } else {
        expect(textOf(parts)).toContain("/agy-reset")
      }
      expect(finishOf(parts)?.raw).toBe("resume_failed")
      expect(calls.resume).toBe(1)
      expect(calls.newSession).toBe(0)
      expect(calls.prompts).toEqual([])
      expect(store.get(KEY)).toBe("acp-stored") // kept for the next attempt
      await bridge.disposeAll()
    })
  }

  test("the status message doesn't leak secrets from the error", async () => {
    const { bridge, turn } = makeResumeBridge(async () => {
      throw acpError(-32000, undefined, "auth failed for someone@example.com with Bearer abcdefghijklmnop")
    })
    const text = textOf(await turn())
    expect(text).toContain("Could not resume the Antigravity session")
    expect(text).not.toContain("someone@example.com")
    expect(text).not.toContain("abcdefghijklmnop")
    await bridge.disposeAll()
  })

  test("a resume failure on the stale-install retry also ends the turn with a status message", async () => {
    let reset = false
    const { bridge, store, calls, turn } = makeResumeBridge(
      async (call) => {
        if (call === 1) return {}
        throw acpError(-32000)
      },
      {
        // A reset during setModel makes the first install stale; its storage removal fails, so the stored ID stays.
        removeFails: true,
        onSetModel: async (b) => {
          if (reset) return
          reset = true
          await b.resetSession(SID)
        },
      },
    )
    const parts = await turn()
    expect(finishOf(parts)?.raw).toBe("resume_failed")
    expect(calls.resume).toBe(2)
    expect(calls.prompts).toEqual([])
    expect(store.get(KEY)).toBe("acp-stored")
    await bridge.disposeAll()
  })
})

describe("cached model catalog", () => {
  afterEach(() => resetSharedCatalogForTests())

  test("hasLiveModelCatalog is true only for an advertised model list", () => {
    expect(hasLiveModelCatalog(undefined)).toBe(false)
    expect(hasLiveModelCatalog({})).toBe(false)
    expect(hasLiveModelCatalog({ models: { availableModels: [] } })).toBe(false)
    expect(hasLiveModelCatalog({ configOptions: [{ id: "mode", options: [{ value: "x" }] }] })).toBe(false)
    expect(hasLiveModelCatalog({ configOptions: [{ id: "model", options: [] }] })).toBe(false)
    expect(hasLiveModelCatalog({ models: { availableModels: [{ modelId: "m1" }] } })).toBe(true)
    expect(hasLiveModelCatalog({ configOptions: [{ id: "model", options: [{ value: "m1" }] }] })).toBe(true)
  })

  test("a resume result without a model list doesn't replace the catalog with the fallback list", async () => {
    let changed = 0
    const { bridge, turn } = makeResumeBridge(
      async () => ({ sessionId: "acp-stored", configOptions: [{ id: "mode", options: [{ value: "default" }] }] }),
      { onCatalogChanged: () => void changed++ },
    )
    const live: AcpDiscoveredModel[] = [
      { id: "gemini-4-neon", name: "Gemini 4 Neon", family: "gemini-4-neon", defaultAcpModelId: "gemini-4-neon", variants: [] } as any,
    ]
    ;(bridge as any).catalog = live
    await turn()
    expect(changed).toBe(0)
    expect(bridge.getModels()).toBe(live)
    await bridge.disposeAll()
  })
})
