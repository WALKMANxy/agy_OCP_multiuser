import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { Effect } from "effect"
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

const user = (t: string) => ({ role: "user", content: [{ type: "text", text: t }] })

function makeWslBridge(network: { host: string | null; reachable: boolean }) {
  const newSessionParams: any[] = []
  const probes: { host: string; port: number }[] = []
  const bridge = new SessionBridgeManager(makeMockCtx(), "/tmp/acp-test-dir", undefined, {
    profileId: WSL_ID,
    runner: { type: "wsl", distro: "Ubuntu" },
    discoverModels: async () => [],
    wslNetwork: {
      resolveHost: async () => network.host,
      probe: async (_distro, host, port) => {
        probes.push({ host, port })
        return network.reachable
      },
    },
    createProc: ({ onUpdate }: any) =>
      ({
        isClosed: false,
        initialize: async () => ({}),
        authenticate: async () => ({}),
        newSession: async (params: any) => {
          newSessionParams.push(params)
          return { sessionId: `acp-${newSessionParams.length}` }
        },
        resumeSession: async (params: any) => ({ sessionId: params.sessionId }),
        setModel: async () => {},
        setMode: async () => {},
        setConfigOption: async () => {},
        closeSession: async () => {},
        notifyCancel: () => {},
        cancel: async () => {},
        prompt: async (sid: string) => {
          onUpdate?.(sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "done" } })
          return { stopReason: "end_turn" }
        },
        dispose: async () => {},
      }) as any,
  })
  return { bridge, newSessionParams, probes }
}

describe("Code Mode on WSL profiles", () => {
  test("is on by default, with the relay on the WSL network address and checked once", async () => {
    // Loopback stands in for the WSL adapter address so the test binds a real local port.
    const { bridge, newSessionParams, probes } = makeWslBridge({ host: "127.0.0.1", reachable: true })
    expect(bridge.getState("ses-wsl").codeModeEnabled).toBe(true)
    const lm = bridge.createLanguageModel("gemini-4-neon")
    const headers = { "x-opencode-session-id": "ses-wsl" }
    await readAllParts((await lm.doStream({ prompt: [user("one")], headers } as any)).stream)
    await readAllParts((await lm.doStream({ prompt: [user("two")], headers } as any)).stream)

    const servers = newSessionParams[0].mcpServers
    expect(servers).toHaveLength(1)
    const url = new URL(servers[0].url)
    expect(url.hostname).toBe("127.0.0.1")
    expect(probes).toEqual([{ host: "127.0.0.1", port: Number(url.port) }])
    expect(bridge.getState("ses-wsl").codeModeEnabled).toBe(true)
    await bridge.disposeAll()
  })

  test("falls back to Pure ACP with a reason when the relay is unreachable from WSL", async () => {
    const { bridge, newSessionParams } = makeWslBridge({ host: "127.0.0.1", reachable: false })
    const res = await bridge.createLanguageModel("gemini-4-neon").doStream({
      prompt: [user("one")],
      headers: { "x-opencode-session-id": "ses-wsl-blocked" },
    } as any)
    const parts = await readAllParts(res.stream)
    expect(parts.filter((p) => p.type === "text-delta").map((p) => p.delta).join("")).toBe("done")
    expect(newSessionParams[0].mcpServers).toEqual([])
    const state = bridge.getState("ses-wsl-blocked")
    expect(state.codeModeEnabled).toBe(false)
    await bridge.disposeAll()
  })

  test("falls back when the WSL network address can't be determined", async () => {
    const { bridge, newSessionParams } = makeWslBridge({ host: null, reachable: true })
    await readAllParts(
      (
        await bridge.createLanguageModel("gemini-4-neon").doStream({
          prompt: [user("one")],
          headers: { "x-opencode-session-id": "ses-wsl-nohost" },
        } as any)
      ).stream,
    )
    expect(newSessionParams[0].mcpServers).toEqual([])
    expect(bridge.getState("ses-wsl-nohost").codeModeEnabled).toBe(false)
    await bridge.disposeAll()
  })
})
