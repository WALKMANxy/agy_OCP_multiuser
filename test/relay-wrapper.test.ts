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

function makeMockCtx(asserted: unknown[] = []) {
  const store = new Map<string, unknown>()
  return {
    location: { directory: "/tmp/acp-test-dir" },
    storage: {
      get: (k: string) => Effect.succeed(store.get(k)),
      set: (k: string, v: unknown) => Effect.sync(() => void store.set(k, v)),
      remove: (k: string) => Effect.sync(() => void store.delete(k)),
    },
    session: { get: () => Effect.succeed({ location: { directory: "/tmp/acp-test-dir" } }), update: () => Effect.void },
    permission: { assert: (input: unknown) => Effect.sync(() => void asserted.push(input)) },
  } as any
}

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))

async function startRelayTurn(options: { relayNativeWaitMs?: number; asserted?: unknown[] } = {}) {
  let onUpdate: ((sid: string, update: any) => void) | undefined
  let onPermission: ((params: any) => Promise<any>) | undefined
  let settle!: (value: any) => void
  const bridge = new SessionBridgeManager(makeMockCtx(options.asserted), "/tmp/acp-test-dir", undefined, {
    discoverModels: async () => [],
    relayNativeWaitMs: options.relayNativeWaitMs,
    createProc: (opts: any) => {
      onUpdate = opts.onUpdate
      onPermission = opts.onPermissionRequest
      return {
        isClosed: false, initialize: async () => ({}), authenticate: async () => ({}),
        newSession: async () => ({ sessionId: "acp-relay" }), setModel: async () => {}, setMode: async () => {},
        setConfigOption: async () => {}, closeSession: async () => {}, cancel: async () => {},
        notifyCancel: () => {}, dispose: async () => {},
        prompt: () => new Promise((resolve) => { settle = resolve }),
      } as any
    },
  })
  bridge.updateContextSnapshot("ses-relay", {
    systemText: "", agent: "build",
    tools: { skill: { description: "Load a skill", input: { type: "object", properties: { id: { type: "string" } } } } },
  })
  const { stream } = await bridge.createLanguageModel("gemini-4-neon").doStream({
    prompt: [{ role: "user", content: [{ type: "text", text: "use the skill" }] }],
    headers: { "x-opencode-session-id": "ses-relay" },
  } as any)
  const parts: any[] = []
  const reader = stream.getReader()
  const done = (async () => {
    while (true) {
      const { done, value } = await reader.read()
      if (done) return
      parts.push(value)
    }
  })()
  const update = (u: any) => onUpdate!("acp-relay", u)
  const call = () => (bridge as any).handleIncomingMcpCall("ses-relay", "skill", { id: "x" }, new AbortController().signal)
  return { bridge, parts, done, update, call, settle: (v: any) => settle(v), permission: (p: any) => onPermission!(p) }
}

describe("OpenCode tools called through agy's call_mcp_tool", () => {
  test("a call_mcp_tool naming the oc server shows only as OpenCode's tool and reaches OpenCode at once", async () => {
    const t = await startRelayTurn()
    try {
      t.update({ sessionUpdate: "tool_call", toolCallId: "wrap", name: "call_mcp_tool", kind: "other", status: "pending", rawInput: { ServerName: "oc", ToolName: "skill" } })
      void t.call()
      await Promise.race([t.done, tick(1_000)])
      expect(t.parts.filter((p) => p.type === "tool-call").map((p) => p.toolName)).toEqual(["skill"])
      expect(t.parts.at(-1)).toMatchObject({ type: "finish", finishReason: { unified: "tool-calls" } })
    } finally {
      await t.bridge.disposeAll()
    }
  })

  test("agy's card for the call is settled when the relay call arrives, so it can't hold it back", async () => {
    const t = await startRelayTurn()
    try {
      t.update({ sessionUpdate: "tool_call", toolCallId: "wrap", name: "call_mcp_tool", kind: "other", status: "pending", rawInput: { ToolName: "skill" } })
      void t.call()
      await Promise.race([t.done, tick(1_000)])
      const results = t.parts.filter((p) => p.type === "tool-result")
      expect(results.map((p) => [p.toolCallId, p.result.status])).toEqual([["agy_wrap", "relayed"]])
      expect(t.parts.filter((p) => p.type === "tool-call").map((p) => p.toolName)).toEqual(["acp_call_mcp_tool", "skill"])
      expect(t.parts.at(-1)).toMatchObject({ type: "finish", finishReason: { unified: "tool-calls" } })
    } finally {
      await t.bridge.disposeAll()
    }
  })

  test("with several unnamed call_mcp_tool cards open, only the one naming the tool is settled, and none is guessed", async () => {
    const named = await startRelayTurn({ relayNativeWaitMs: 50 })
    try {
      named.update({ sessionUpdate: "tool_call", toolCallId: "other", name: "call_mcp_tool", kind: "other", status: "pending", rawInput: { ToolName: "read_page" } })
      named.update({ sessionUpdate: "tool_call", toolCallId: "wrap", name: "call_mcp_tool", kind: "other", status: "pending", rawInput: { ToolName: "skill" } })
      void named.call()
      await Promise.race([named.done, tick(1_000)])
      const relayed = named.parts.filter((p) => p.type === "tool-result" && p.result.status === "relayed")
      expect(relayed.map((p) => p.toolCallId)).toEqual(["agy_wrap"])
    } finally {
      await named.bridge.disposeAll()
    }
    const unnamed = await startRelayTurn({ relayNativeWaitMs: 50 })
    try {
      unnamed.update({ sessionUpdate: "tool_call", toolCallId: "a", name: "call_mcp_tool", kind: "other", status: "pending", rawInput: {} })
      unnamed.update({ sessionUpdate: "tool_call", toolCallId: "b", name: "call_mcp_tool", kind: "other", status: "pending", rawInput: {} })
      void unnamed.call()
      await Promise.race([unnamed.done, tick(1_000)])
      expect(unnamed.parts.some((p) => p.type === "tool-result" && p.result.status === "relayed")).toBe(false)
      expect(unnamed.parts.some((p) => p.type === "tool-call" && p.toolName === "skill")).toBe(true)
    } finally {
      await unnamed.bridge.disposeAll()
    }
  })

  test("a relayed call waits for agy's own open tools only for a bounded time", async () => {
    const t = await startRelayTurn({ relayNativeWaitMs: 150 })
    try {
      t.update({ sessionUpdate: "tool_call", toolCallId: "long", name: "run_command", kind: "execute", status: "in_progress", rawInput: { CommandLine: "sleep 600" } })
      void t.call()
      await tick(80)
      expect(t.parts.some((p) => p.type === "tool-call" && p.toolName === "skill")).toBe(false)
      await Promise.race([t.done, tick(1_000)])
      expect(t.parts.find((p) => p.type === "tool-result")).toMatchObject({ toolCallId: "agy_long", result: { status: "running" } })
      expect(t.parts.some((p) => p.type === "tool-call" && p.toolName === "skill")).toBe(true)
      expect(t.parts.at(-1)).toMatchObject({ type: "finish", finishReason: { unified: "tool-calls" } })
    } finally {
      await t.bridge.disposeAll()
    }
  })

  test("a question going ahead doesn't restart the bounded wait of the calls still waiting", async () => {
    const t = await startRelayTurn({ relayNativeWaitMs: 10_000 })
    try {
      const s = (t.bridge as any).sessions.get("ses-relay")
      s.contextSnapshot.tools.question = { description: "Ask", input: { type: "object", properties: {} } }
      t.update({ sessionUpdate: "tool_call", toolCallId: "long", name: "run_command", kind: "execute", status: "in_progress", rawInput: { CommandLine: "sleep 600" } })
      void t.call()
      await tick(100)
      const since = s.activeTurn.relayWaitSince
      expect(typeof since).toBe("number")
      void (t.bridge as any).askOpenCodeQuestions(s, [{ question: "Which one?", header: "Pick", options: [{ label: "A" }] }])
      await Promise.race([t.done, tick(1_000)])
      expect(t.parts.filter((p) => p.type === "tool-call").map((p) => p.toolName)).toEqual(["bash", "question"])
      expect(s.activeTurn.relayWaitSince).toBe(since)
    } finally {
      await t.bridge.disposeAll()
    }
  })

  test("agy's permission request for a call_mcp_tool of the oc server is allowed without asking twice", async () => {
    const asserted: unknown[] = []
    const t = await startRelayTurn({ asserted })
    try {
      await t.bridge.setMode("ses-relay", "default")
      const outcome = await t.permission({
        toolCall: { name: "call_mcp_tool", kind: "other", rawInput: { ServerName: "oc", ToolName: "skill" } },
        options: [{ optionId: "allow", kind: "allow_once" }, { optionId: "deny", kind: "reject_once" }],
      })
      expect(outcome).toEqual({ outcome: "selected", optionId: "allow" })
      expect(asserted).toEqual([])
    } finally {
      await t.bridge.disposeAll()
    }
  })
})
