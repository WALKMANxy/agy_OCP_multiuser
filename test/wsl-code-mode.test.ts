import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { MAX_RELAY_BODY_BYTES, McpRelayServer } from "../src/mcp-relay.js"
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

function makeWslBridge(network: { host: string | null; reachable: boolean; local?: string[] }) {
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
      // Loopback stands in for the WSL adapter address so tests bind a real local port.
      localAddresses: () => network.local ?? ["127.0.0.1"],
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
  return { bridge, newSessionParams, probes, network }
}

const turn = async (bridge: SessionBridgeManager, sessionID: string, text = "one") =>
  readAllParts(
    (
      await bridge.createLanguageModel("gemini-4-neon").doStream({
        prompt: [user(text)],
        headers: { "x-opencode-session-id": sessionID },
      } as any)
    ).stream,
  )

describe("Code Mode on WSL profiles", () => {
  test("is on by default, with the relay on the WSL gateway address and checked once", async () => {
    const { bridge, newSessionParams, probes } = makeWslBridge({ host: "127.0.0.1", reachable: true })
    expect(bridge.getState("ses-wsl").codeModeEnabled).toBe(true)
    await turn(bridge, "ses-wsl", "one")
    await turn(bridge, "ses-wsl", "two")

    const servers = newSessionParams[0].mcpServers
    expect(servers).toHaveLength(1)
    const url = new URL(servers[0].url)
    expect(probes).toEqual([{ host: url.hostname, port: Number(url.port) }])
    expect(bridge.getState("ses-wsl").codeModeEnabled).toBe(true)
    await bridge.disposeAll()
  })

  test("a gateway that is not a local address (mirrored networking) uses loopback", async () => {
    const { bridge, newSessionParams } = makeWslBridge({ host: "192.168.1.1", reachable: true, local: ["127.0.0.1"] })
    await turn(bridge, "ses-mirrored")
    expect(new URL(newSessionParams[0].mcpServers[0].url).hostname).toBe("127.0.0.1")
    await bridge.disposeAll()
  })

  test("falls back to Pure ACP, keeping the reason visible, when the relay is unreachable", async () => {
    const { bridge, newSessionParams } = makeWslBridge({ host: "127.0.0.1", reachable: false })
    const parts = await turn(bridge, "ses-wsl-blocked")
    expect(parts.filter((p) => p.type === "text-delta").map((p) => p.delta).join("")).toBe("done")
    expect(newSessionParams[0].mcpServers).toEqual([])
    const state = bridge.getState("ses-wsl-blocked")
    expect(state.codeModeEnabled).toBe(false)
    // Still visible after a successful turn.
    expect(state.lastError).toContain("not reachable from WSL")
    // The unreachable listener was closed.
    expect((bridge as any).mcpRelay.boundPort).toBe(0)
    await bridge.disposeAll()
  })

  test("re-enabling Code Mode runs a fresh check", async () => {
    const env = makeWslBridge({ host: "127.0.0.1", reachable: false })
    await turn(env.bridge, "ses-retry")
    expect(env.bridge.getState("ses-retry").codeModeEnabled).toBe(false)
    env.network.reachable = true
    await env.bridge.setCodeMode("ses-retry", true)
    await turn(env.bridge, "ses-retry", "again")
    const state = env.bridge.getState("ses-retry")
    expect(state.codeModeEnabled).toBe(true)
    expect(state.lastError).toBeNull()
    expect(env.probes).toHaveLength(2)
    await env.bridge.disposeAll()
  })

  test("a relay start finishing after disposal leaves no listener", async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => {
      release = r
    })
    const bridge = new SessionBridgeManager(makeMockCtx(), "/tmp/acp-test-dir", undefined, {
      profileId: WSL_ID,
      runner: { type: "wsl", distro: "Ubuntu" },
      discoverModels: async () => [],
      wslNetwork: {
        resolveHost: async () => {
          await gate
          return "127.0.0.1"
        },
        probe: async () => true,
        localAddresses: () => ["127.0.0.1"],
      },
    })
    const check = bridge.ensureWslRelayReachable()
    await bridge.disposeAll()
    release()
    const result = await check
    expect(result.ok).toBe(false)
    expect((bridge as any).mcpRelay.boundPort).toBe(0)
  })
})

describe("relay tokens", () => {
  test("a token works only for its own session and stops working when revoked", async () => {
    const relay = new McpRelayServer({
      getTools: () => [],
      callTool: async () => ({ content: [{ type: "text", text: "ok" }] }),
    })
    await relay.start()
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} })
    const post = (session: string, auth: string, host?: string) =>
      fetch(relay.urlForSession(session), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: auth, ...(host ? { Host: host } : {}) },
        body,
      })
    const a = relay.authHeaders("A")[0].value
    relay.authHeaders("B")
    expect((await post("A", a)).status).toBe(200)
    expect((await post("B", a)).status).toBe(401)
    relay.revokeSession("A")
    expect((await post("A", a)).status).toBe(401)
    await relay.stop()
  })

  test("oversized bodies are rejected", async () => {
    const relay = new McpRelayServer({ getTools: () => [], callTool: async () => ({ content: [] }) })
    await relay.start()
    const res = await fetch(relay.urlForSession("A"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: relay.authHeaders("A")[0].value },
      body: "x".repeat(MAX_RELAY_BODY_BYTES + 10),
    })
    expect(res.status).toBe(413)
    await relay.stop()
  })
})