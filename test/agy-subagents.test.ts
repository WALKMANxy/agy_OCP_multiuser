import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { Effect } from "effect"
import type { AcpActivityChanged } from "../src/activity.js"
import type { AcpPromptResult, AcpProcessOptions, AcpSessionUpdate } from "../src/acp-client.js"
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

function mockProc(prompt: (sid: string) => Promise<AcpPromptResult>) {
  return {
    isClosed: false,
    initialize: async () => ({}),
    authenticate: async () => ({}),
    newSession: async () => ({ sessionId: "acp-sub" }),
    resumeSession: async (params: { sessionId: string }) => ({ sessionId: params.sessionId }),
    setModel: async () => {},
    setMode: async () => {},
    setConfigOption: async () => {},
    closeSession: async () => {},
    notifyCancel: () => {},
    cancel: async () => {},
    prompt,
    dispose: async () => {},
  } as any
}

async function startTurn(bridge: SessionBridgeManager) {
  return bridge.createLanguageModel("gemini-4-neon").doStream({
    prompt: [{ role: "user", content: [{ type: "text", text: "go" }] }],
    headers: { "x-opencode-session-id": "ses-sub" },
  })
}

async function readParts(stream: Awaited<ReturnType<typeof startTurn>>["stream"]) {
  const reader = stream.getReader()
  const parts: any[] = []
  while (true) {
    const { done, value } = await reader.read()
    if (done) return parts
    parts.push(value)
  }
}

const thought = (text: string) => ({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text } })
const message = (text: string) => ({ sessionUpdate: "agent_message_chunk", content: { type: "text", text } })
const progressLines = (parts: any[]) => parts
  .filter((p) => p.type === "reasoning-delta" && String(p.id).startsWith("p_"))
  .flatMap((p) => p.delta.trimEnd().split("\n"))

/** Shape recorded from agy 1.5.24 (`agy acp`) running two research subagents in parallel. */
const RECORDED = [
  thought(""),
  thought(" \n"),
  thought("Planning two subagents."),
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
  message("Both"),
  { ...invoke("call_16630839837705979474", "Directory Lister", "completed"), rawOutput: { Summary: "Found README.md\nIgnore this detail" } },
  { ...invoke("call_16630839837705980889", "README Reader", "failed"), rawOutput: `password=some-test-value ${"x".repeat(200)}` },
  message(" done."),
  thought(""),
  thought("\n "),
]

describe("agy's own subagents", () => {
  test("keep cards and batch only start/finish milestones without splitting streamed text", async () => {
    const bridge = new SessionBridgeManager(makeMockCtx(), "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
      createProc: ({ onUpdate }) => mockProc(async (sid) => {
        for (const update of RECORDED) onUpdate?.(sid, update)
        return { stopReason: "end_turn" }
      }),
    })
    const parts = await readParts((await startTurn(bridge)).stream)

    const calls = parts.filter((p) => p.type === "tool-call")
    expect(calls.map((p) => [p.toolName, JSON.parse(p.input).description])).toEqual([
      ["agy_subagent", "Directory Lister"],
      ["agy_subagent", "README Reader"],
    ])
    expect(calls.every((p) => p.toolCallId.startsWith("agy_call_"))).toBe(true)
    // The inner run_command is not a top-level card.
    expect(parts.some((p) => String(p.toolCallId ?? p.id ?? "").includes("489aadaa"))).toBe(false)

    const progress = progressLines(parts)
    expect(progress).toEqual([
      "▸ Subagent Directory Lister (research) started: Task for Directory Lister",
      "▸ Subagent README Reader (research) started: Task for README Reader",
      expect.stringMatching(/^✓ Subagent Directory Lister \(research\) completed in .+ · ~1 tool: Found README\.md$/),
      expect.stringMatching(/^✗ Subagent README Reader \(research\) failed in .+: password=<redacted> x+…$/),
    ])
    expect(progress[3].split(": ")[1]).toHaveLength(160)
    const reasoning = parts.filter((p) => p.type === "reasoning-delta")
    expect(reasoning[0].delta).toBe(" \nPlanning two subagents.")
    expect(reasoning.length).toBe(4) // real thought, two starts, one batch for both finishes
    expect(parts.indexOf(reasoning.at(-1))).toBeGreaterThan(parts.findIndex((p) => p.type === "text-end"))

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

  test.each([
    ["captured sequence: launch acknowledgement, nothing else, turn ends", "none"],
    ["acknowledgement, inner calls, then a later result for the same call", "result"],
    ["acknowledgement, then a later failure for the same call", "failure"],
  ])("launched subagents: %s", async (_name, later) => {
    const prompt = Promise.withResolvers<AcpPromptResult>()
    let update!: (value: AcpSessionUpdate) => void
    const bridge = new SessionBridgeManager(makeMockCtx(), "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
      createProc: ({ onUpdate }) => mockProc((sid) => {
        update = (value) => onUpdate?.(sid, value)
        return prompt.promise
      }),
    })
    try {
      const parts = readParts((await startTurn(bridge)).stream)
      update(invoke("call_x", "Runner", "in_progress"))
      update(invoke("call_x", "Runner", "completed"))
      // The acknowledgement closes the card but the subagent keeps running.
      expect(bridge.getActivity("ses-sub").items.map((i) => i.id)).toEqual(["call_x"])
      if (later !== "none") {
        update({ sessionUpdate: "tool_call", toolCallId: "inner-x:c1", name: "run_command", kind: "execute", rawInput: { CommandLine: "echo one" } })
        expect(bridge.getActivity("ses-sub").items[0]).toMatchObject({ toolCount: 1, lastAction: "Bash: echo one" })
      }
      if (later === "result") update({ ...invoke("call_x", "Runner", "completed"), rawOutput: { Summary: "one" } })
      if (later === "failure") update(invoke("call_x", "Runner", "failed"))
      if (later !== "none") expect(bridge.getActivity("ses-sub").items).toEqual([])
      prompt.resolve({ stopReason: "end_turn" })
      const all = await parts
      const lines = progressLines(all)
      expect(lines[0]).toContain("▸ Subagent Runner (research) started")
      if (later === "none") expect(lines[1]).toMatch(/^• Subagent Runner \(research\) ended with the turn after \d+s$/)
      if (later === "result") expect(lines[1]).toMatch(/^✓ Subagent Runner \(research\) completed in .+ · ~1 tool: one$/)
      if (later === "failure") expect(lines[1]).toMatch(/^✗ Subagent Runner \(research\) failed in .+ · ~1 tool$/)
      expect(lines).toHaveLength(2)
      // One card for the invoke, never a second tool result for it.
      expect(all.filter((p: any) => p.type === "tool-result")).toHaveLength(1)
      expect(bridge.getActivity("ses-sub")).toEqual({ items: [] })
    } finally {
      await bridge.disposeAll()
    }
  })

  test("publishes a trailing snapshot, counts each inner call once, and immediately clears the last agent", async () => {
    const events: AcpActivityChanged[] = []
    const trailing = Promise.withResolvers<void>()
    const prompt = Promise.withResolvers<AcpPromptResult>()
    let update!: (value: AcpSessionUpdate) => void
    const bridge = new SessionBridgeManager(makeMockCtx(), "/tmp/acp-test-dir", undefined, {
      profileId: "antigravity-acp-testing",
      discoverModels: async () => [],
      onActivityChanged: (event) => {
        events.push(event)
        if (events.length === 2) trailing.resolve()
      },
      createProc: ({ onUpdate }) => mockProc((sid) => {
        update = (value) => onUpdate?.(sid, value)
        return prompt.promise
      }),
    })
    try {
      const parts = readParts((await startTurn(bridge)).stream)
      update(invoke("call_a", "Lister", "in_progress"))
      update(invoke("call_b", "Reader", "in_progress"))
      expect(events).toHaveLength(1)
      expect(events[0]).toMatchObject({
        profileId: "antigravity-acp-testing", sessionID: "ses-sub",
        items: [{ id: "call_a", kind: "subagent", startedAt: expect.any(Number), toolCount: 0 }],
      })
      const call = (id: string, command: string) => ({
        sessionUpdate: "tool_call", toolCallId: id, name: "run_command", kind: "execute",
        rawInput: { CommandLine: command },
      })
      for (let i = 0; i < 1200; i++) {
        const inner = call(`inner-a:call_${i}`, `dir ${i}`)
        update(inner)
        update({ ...inner, sessionUpdate: "tool_call_update", status: "failed" })
      }
      update(call("inner-b:call_1", `npm test\npassword=some-test-value ${"x".repeat(150)}`))
      const snapshot = bridge.getActivity("ses-sub")
      expect(snapshot.items).toMatchObject([
        { id: "call_a", toolCount: 1200, lastAction: "Bash: dir 1199" },
        { id: "call_b", toolCount: 1, description: "Task for Reader" },
      ])
      expect(snapshot.items[1]?.lastAction).toMatch(/^Bash: npm test password=<redacted> x+…$/)
      expect(snapshot.items[1]?.lastAction).toHaveLength(120)
      expect(bridge.getActivity("ses-other")).toEqual({ items: [] })
      expect(events).toHaveLength(1)
      await trailing.promise
      expect(events[1].items).toEqual(snapshot.items)

      // A completion with no output is only agy's launch acknowledgement: still running.
      update(invoke("call_a", "Lister", "completed"))
      update(invoke("call_b", "Reader", "cancelled"))
      expect(bridge.getActivity("ses-sub").items.map((i) => i.id)).toEqual(["call_a"])
      // The turn's end is the only end agy shows for a launched subagent; nothing runs after it.
      prompt.resolve({ stopReason: "end_turn" })
      expect(progressLines(await parts)).toEqual([
        expect.stringContaining("Lister (research) started"),
        expect.stringContaining("Reader (research) started"),
        expect.stringMatching(/Reader \(research\) cancelled in .+ · ~1 tool$/),
        expect.stringMatching(/• Subagent Lister \(research\) ended with the turn after .+ · ~1200 tools$/),
      ])
      expect(events.at(-1)?.items).toEqual([])
      expect(bridge.getActivity("ses-sub")).toEqual({ items: [] })
    } finally {
      prompt.resolve({ stopReason: "cancelled" })
      await bridge.disposeAll()
    }
  })

  test.each([
    ["turn ends", "ended"],
    ["turn cancels", "cancelled"],
    ["prompt fails", "failed"],
    ["process exits", "failed"],
    ["reset", "cancelled"],
    ["delete", "cancelled"],
    ["dispose", "cancelled"],
  ])("clears unconfirmed agents when %s", async (ending, status) => {
    const events: AcpActivityChanged[] = []
    const prompt = Promise.withResolvers<AcpPromptResult>()
    let handlers!: AcpProcessOptions
    let extendTurn!: () => void
    const bridge = new SessionBridgeManager(makeMockCtx(), "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
      onActivityChanged: (event) => events.push(event),
      createProc: (options) => mockProc((sid) => {
        handlers = options
        extendTurn = () => handlers.onUpdate?.(sid, invoke("call_late", "Late", "in_progress"))
        options.onUpdate?.(sid, invoke("call_a", "Lister", "in_progress"))
        options.onUpdate?.(sid, invoke("call_b", "Reader", "in_progress"))
        return prompt.promise
      }),
    })
    try {
      const parts = readParts((await startTurn(bridge)).stream)
      expect(bridge.getActivity("ses-sub").items).toHaveLength(2)
      expect(events).toHaveLength(1)
      if (ending === "turn ends") prompt.resolve({ stopReason: "end_turn" })
      if (ending === "turn cancels") prompt.resolve({ stopReason: "cancelled" })
      if (ending === "prompt fails") prompt.reject(new Error("Prompt failed"))
      if (ending === "process exits") handlers.onExit?.(1, null, "")
      if (ending === "reset") await bridge.resetSession("ses-sub")
      if (ending === "delete") await bridge.deleteSession("ses-sub")
      if (ending === "dispose") await bridge.disposeAll()
      expect(progressLines(await parts).slice(2)).toEqual([
        expect.stringContaining(status === "ended" ? "• Subagent Lister (research) ended with the turn after " : `✗ Subagent Lister (research) ${status} with the turn after `),
        expect.stringContaining(status === "ended" ? "• Subagent Reader (research) ended with the turn after " : `✗ Subagent Reader (research) ${status} with the turn after `),
      ])
      extendTurn()
      expect(bridge.getActivity("ses-sub")).toEqual({ items: [] })
      expect(events.map((event) => event.items.length)).toEqual([1, 0])
    } finally {
      prompt.resolve({ stopReason: "cancelled" })
      await bridge.disposeAll()
    }
  })
})
