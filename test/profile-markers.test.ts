import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { Effect } from "effect"
import {
  ACP_PROVIDER_ID,
  hasUnseenNonAcpAssistantHistory,
  isLocalStatusMessage,
  sanitizeForAcpModel,
  sanitizeForNonAcpModel,
} from "../src/history-sanitizer.js"
import { SessionBridgeManager, resetSharedCatalogForTests } from "../src/session-bridge.js"

const WSL_ID = "antigravity-acp-antigravity-2-wsl"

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

const user = (text: string) => ({ role: "user", content: [{ type: "text", text }] })
const markedReply = (providerId: string, text: string) => ({
  role: "assistant",
  content: [{ type: "text", text, providerOptions: { [providerId]: { acp: true } } }],
})
const foreignReply = (text: string) => ({ role: "assistant", content: [{ type: "text", text }] })

function makeBridge(profileId: string) {
  let newSessions = 0
  const bridge = new SessionBridgeManager(makeMockCtx(), "/tmp/acp-test-dir", undefined, {
    profileId,
    runner: profileId === WSL_ID ? { type: "wsl", distro: "Ubuntu" } : { type: "native" },
    discoverModels: async () => [],
    createProc: ({ onUpdate }: any) =>
      ({
        isClosed: false,
        initialize: async () => ({}),
        authenticate: async () => ({}),
        newSession: async () => ({ sessionId: `acp-${++newSessions}` }),
        resumeSession: async (params: any) => ({ sessionId: params.sessionId }),
        setModel: async () => {},
        setMode: async () => {},
        setConfigOption: async () => {},
        closeSession: async () => {},
        notifyCancel: () => {},
        cancel: async () => {},
        prompt: async (sid: string) => {
          onUpdate?.(sid, { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "thinking" } })
          onUpdate?.(sid, {
            sessionUpdate: "tool_call",
            toolCallId: "call-1",
            name: "view_file",
            kind: "read",
            status: "completed",
            rawInput: { AbsolutePath: "/tmp/a.ts" },
            content: [{ type: "content", content: { type: "text", text: "file body" } }],
          })
          onUpdate?.(sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "done" } })
          return { stopReason: "end_turn" }
        },
        dispose: async () => {},
      }) as any,
  })
  return { bridge, newSessionCount: () => newSessions }
}

describe("per-profile turn markers", () => {
  test("every emitted part is marked under the profile's own provider ID", async () => {
    const { bridge } = makeBridge(WSL_ID)
    const res = await bridge.createLanguageModel("gemini-4-neon").doStream({
      prompt: [user("read a.ts")],
      headers: { "x-opencode-session-id": "ses-wsl-markers" },
    } as any)
    const parts = await readAllParts(res.stream)
    const marked = parts.filter((p) => p.providerMetadata)
    expect(marked.length).toBeGreaterThan(3)
    for (const part of marked) {
      expect(Object.keys(part.providerMetadata)).toEqual([WSL_ID])
    }
    expect(parts.some((p) => p.type === "tool-call" && p.providerMetadata?.[WSL_ID])).toBe(true)
    await bridge.disposeAll()
  })

  test("a profile's own previous turn never forces a handoff (session is reused)", async () => {
    const { bridge, newSessionCount } = makeBridge(WSL_ID)
    const lm = bridge.createLanguageModel("gemini-4-neon")
    const headers = { "x-opencode-session-id": "ses-wsl-reuse" }
    await readAllParts((await lm.doStream({ prompt: [user("one")], headers } as any)).stream)
    const sessionsAfterFirst = newSessionCount()
    await readAllParts(
      (await lm.doStream({ prompt: [user("one"), markedReply(WSL_ID, "done"), user("two")], headers } as any)).stream,
    )
    expect(newSessionCount()).toBe(sessionsAfterFirst)

    // Control: a reply marked by another profile does start a fresh session (handoff).
    await readAllParts(
      (
        await lm.doStream({
          prompt: [user("one"), markedReply(WSL_ID, "done"), user("two"), markedReply(ACP_PROVIDER_ID, "native"), user("three")],
          headers,
        } as any)
      ).stream,
    )
    expect(newSessionCount()).toBe(sessionsAfterFirst + 1)
    await bridge.disposeAll()
  })

  test("ownership is per profile: the other Antigravity profile counts as foreign", () => {
    const fromNative = [user("a"), markedReply(ACP_PROVIDER_ID, "native reply"), user("b")] as any
    expect(hasUnseenNonAcpAssistantHistory(fromNative, ACP_PROVIDER_ID)).toBe(false)
    expect(hasUnseenNonAcpAssistantHistory(fromNative, WSL_ID)).toBe(true)

    const fromWsl = [user("a"), markedReply(WSL_ID, "wsl reply"), user("b")] as any
    expect(hasUnseenNonAcpAssistantHistory(fromWsl, WSL_ID)).toBe(false)
    expect(hasUnseenNonAcpAssistantHistory(fromWsl, ACP_PROVIDER_ID)).toBe(true)
  })

  test("legacy native threads (marker under antigravity-acp) still resume on the native profile", () => {
    const legacy = [user("a"), markedReply("antigravity-acp", "old"), user("b")] as any
    expect(hasUnseenNonAcpAssistantHistory(legacy)).toBe(false)
    expect(hasUnseenNonAcpAssistantHistory([user("a"), foreignReply("gpt"), user("b")] as any)).toBe(true)
  })

  test("local status replies from any provider are never conversation", () => {
    const local = (id: string) => ({
      role: "assistant",
      content: [{ type: "text", text: "cooldown", providerMetadata: { [id]: { localStatus: true } } }],
    })
    expect(isLocalStatusMessage(local(WSL_ID) as any)).toBe(true)
    expect(isLocalStatusMessage(local("claude1") as any)).toBe(true)
    expect(hasUnseenNonAcpAssistantHistory([user("a"), markedReply(WSL_ID, "x"), local(WSL_ID), user("b")] as any, WSL_ID)).toBe(false)
  })
})

describe("history sanitizers with several profiles", () => {
  test("other models get every Antigravity profile's hosted tool parts as text", () => {
    const hosted = (id: string, callId: string) => ({
      role: "assistant",
      content: [
        { type: "tool-call", id: callId, name: "read", input: { filePath: "a" }, providerExecuted: true, providerMetadata: { [id]: { acp: true } } },
        { type: "tool-result", id: callId, name: "read", result: { type: "text", value: "body" }, providerExecuted: true, providerMetadata: { [id]: { acp: true } } },
      ],
    })
    const messages: any[] = [hosted(ACP_PROVIDER_ID, "c1"), hosted(WSL_ID, "c2")]
    sanitizeForNonAcpModel(messages, new Set([ACP_PROVIDER_ID, WSL_ID]))
    for (const msg of messages) {
      expect(msg.content.every((p: any) => p.type === "text")).toBe(true)
    }
  })

  test("a converted compaction part is marked as the profile's own and never forces a handoff", () => {
    const messages: any[] = [
      { role: "assistant", content: [{ type: "compaction", provider: "x", text: "summary" }] },
      user("next"),
    ]
    expect(hasUnseenNonAcpAssistantHistory(messages as any, WSL_ID)).toBe(true)
    sanitizeForAcpModel(messages, WSL_ID)
    expect(messages[0].content[0].text).toContain("summary")
    expect(hasUnseenNonAcpAssistantHistory(messages as any, WSL_ID)).toBe(false)
  })
})
