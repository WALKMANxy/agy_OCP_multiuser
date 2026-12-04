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

const invoke = (id: string, role: string, status: string) => ({
  sessionUpdate: status === "in_progress" ? "tool_call" : "tool_call_update",
  toolCallId: id,
  name: "invoke_subagent",
  kind: "other",
  title: "Run invoke_subagent",
  status,
  rawInput: { Prompt: `Task for ${role}`, Role: role, TypeName: "research" },
})

/** Shape recorded from agy 1.5.24 (`agy acp`) running two research subagents in parallel. */
const RECORDED = [
  { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "Planning two subagents." } },
  invoke("call_16630839837705979474", "Directory Lister", "in_progress"),
  invoke("call_16630839837705980889", "README Reader", "in_progress"),
  {
    sessionUpdate: "tool_call",
    toolCallId: "489aadaa-9b46-4e4d-a06b-1423f9fafcfe:call_13589081362448667017",
    name: "run_command",
    kind: "execute",
    status: "pending",
    title: "Get-ChildItem -Force -LiteralPath 'D:\\repo'",
    rawInput: { CommandLine: "Get-ChildItem -Force -LiteralPath 'D:\\repo'", toolSummary: "List workspace root entries" },
  },
  {
    sessionUpdate: "tool_call_update",
    toolCallId: "489aadaa-9b46-4e4d-a06b-1423f9fafcfe:call_13589081362448667017",
    name: "run_command",
    kind: "execute",
    status: "completed",
    rawInput: { CommandLine: "Get-ChildItem -Force -LiteralPath 'D:\\repo'" },
    rawOutput: { output: "README.md" },
  },
  invoke("call_16630839837705979474", "Directory Lister", "completed"),
  invoke("call_16630839837705980889", "README Reader", "completed"),
  { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Both done." } },
]

describe("agy's own subagents", () => {
  test("show as agy_subagent cards plus progress lines; inner calls never become top-level cards", async () => {
    const bridge = new SessionBridgeManager(makeMockCtx(), "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
      createProc: ({ onUpdate }: any) =>
        ({
          isClosed: false,
          initialize: async () => ({}),
          authenticate: async () => ({}),
          newSession: async () => ({ sessionId: "acp-sub" }),
          resumeSession: async (params: any) => ({ sessionId: params.sessionId }),
          setModel: async () => {},
          setMode: async () => {},
          setConfigOption: async () => {},
          closeSession: async () => {},
          notifyCancel: () => {},
          cancel: async () => {},
          prompt: async (sid: string) => {
            for (const update of RECORDED) onUpdate?.(sid, update)
            return { stopReason: "end_turn" }
          },
          dispose: async () => {},
        }) as any,
    })
    const res = await bridge.createLanguageModel("gemini-4-neon").doStream({
      prompt: [{ role: "user", content: [{ type: "text", text: "go" }] }],
      headers: { "x-opencode-session-id": "ses-sub" },
    } as any)
    const reader = res.stream.getReader()
    const parts: any[] = []
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      parts.push(value)
    }

    const calls = parts.filter((p) => p.type === "tool-call")
    expect(calls.map((p) => [p.toolName, JSON.parse(p.input).description])).toEqual([
      ["agy_subagent", "Directory Lister"],
      ["agy_subagent", "README Reader"],
    ])
    expect(calls.every((p) => p.toolCallId.startsWith("agy_call_"))).toBe(true)
    // The inner run_command is not a top-level card.
    expect(parts.some((p) => String(p.toolCallId ?? p.id ?? "").includes("489aadaa"))).toBe(false)

    const progress = parts
      .filter((p) => p.type === "reasoning-delta" && String(p.id).startsWith("p_"))
      .map((p) => p.delta)
      .join("")
    expect(progress).toContain("▸ Subagent Directory Lister (research) started")
    expect(progress).toContain("▸ Subagent README Reader (research) started")
    expect(progress).toContain("[Directory Lister] bash: Get-ChildItem -Force -LiteralPath 'D:\\repo'")
    expect(progress).toContain("✓ Subagent Directory Lister (research) completed")
    expect(progress).toContain("✓ Subagent README Reader (research) completed")

    // Well-formed: no text or reasoning delta outside its open block, every start ended.
    const open = new Set<string>()
    for (const p of parts) {
      if (p.type === "text-start" || p.type === "reasoning-start") open.add(p.id)
      if (p.type === "text-delta" || p.type === "reasoning-delta") expect(open.has(p.id)).toBe(true)
      if (p.type === "text-end" || p.type === "reasoning-end") open.delete(p.id)
    }
    expect([...open]).toEqual([])
    expect(parts.filter((p) => p.type === "text-delta").map((p) => p.delta).join("")).toBe("Both done.")
    await bridge.disposeAll()
  })
})
