import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import http from "node:http"
import { Effect } from "effect"
import { MAX_RELAY_BODY_BYTES, McpRelayServer } from "../src/mcp-relay.js"
import { spawn } from "node:child_process"
import { SessionBridgeManager, resetSharedCatalogForTests } from "../src/session-bridge.js"
import { relayForwarderScript, windowsPowershellPath, wslRelayStdioServer } from "../src/wsl-stdio-bridge.js"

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

const PS_WSL_PATH = "/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe"

function fakeProc(newSessionParams: any[], onUpdate: any, text = "done") {
  return {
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
      onUpdate?.(sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text } })
      return { stopReason: "end_turn" }
    },
    dispose: async () => {},
  } as any
}

function makeWslBridge(interop: { ok: boolean }, resolvePowershell?: (distro: string) => Promise<any>) {
  const newSessionParams: any[] = []
  const checks: string[] = []
  const bridge = new SessionBridgeManager(makeMockCtx(), "/tmp/acp-test-dir", undefined, {
    profileId: WSL_ID,
    runner: { type: "wsl", distro: "Ubuntu" },
    discoverModels: async () => [],
    wslInterop: {
      resolvePowershell:
        resolvePowershell ??
        (async (distro) => {
          checks.push(distro)
          return interop.ok ? { path: PS_WSL_PATH } : { error: "Windows programs cannot be started from WSL distro \"Ubuntu\"" }
        }),
    },
    createProc: ({ onUpdate }: any) => fakeProc(newSessionParams, onUpdate),
  })
  return { bridge, newSessionParams, checks, interop }
}

/** The forwarder script inside a stdio server config. */
const decodeScript = (server: any) => Buffer.from(server.args[server.args.length - 1], "base64").toString("utf16le")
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
  test("is on by default: agy gets a stdio bridge to the loopback relay, checked once", async () => {
    const { bridge, newSessionParams, checks } = makeWslBridge({ ok: true })
    expect(bridge.getState("ses-wsl").codeModeEnabled).toBe(true)
    await turn(bridge, "ses-wsl", "one")
    await turn(bridge, "ses-wsl", "two")

    const servers = newSessionParams[0].mcpServers
    expect(servers).toHaveLength(1)
    expect(servers[0].type).toBeUndefined()
    expect(servers[0].name).toBe("oc")
    expect(servers[0].command).toBe(PS_WSL_PATH)
    expect(servers[0].args).toContain("-EncodedCommand")
    const script = decodeScript(servers[0])
    const port = (bridge as any).mcpRelay.boundPort
    expect(script).toContain(`'http://127.0.0.1:${port}/mcp/ses-wsl'`)
    // The token travels in the environment (forwarded through WSLENV), never in argv.
    const token = (bridge as any).mcpRelay.authHeaders("ses-wsl")[0].value
    expect(script).not.toContain(token)
    expect(servers[0].args.join(" ")).not.toContain(token)
    expect(servers[0].env).toEqual([
      { name: "AGY_OC_RELAY_AUTH", value: token },
      { name: "WSLENV", value: "AGY_OC_RELAY_AUTH" },
    ])
    expect(checks).toEqual(["Ubuntu"])
    expect(bridge.getState("ses-wsl").codeModeEnabled).toBe(true)
    await bridge.disposeAll()
  })

  test("an attached session's turns skip the interop probe even after its cache expires", async () => {
    const { bridge, checks } = makeWslBridge({ ok: true })
    await turn(bridge, "ses-wsl-hot", "one")
    expect(checks).toEqual(["Ubuntu"])
    ;(bridge as any).wslRelayCheck.at = 0
    await turn(bridge, "ses-wsl-hot", "two")
    expect(checks).toEqual(["Ubuntu"])
    // Re-attaching (the process went away) probes again.
    const s = (bridge as any).sessions.get("ses-wsl-hot")
    s.proc = undefined
    await turn(bridge, "ses-wsl-hot", "three")
    expect(checks).toEqual(["Ubuntu", "Ubuntu"])
    await bridge.disposeAll()
  })

  test("falls back to Pure ACP, keeping the reason visible, when interop is unavailable", async () => {
    const { bridge, newSessionParams } = makeWslBridge({ ok: false })
    const parts = await turn(bridge, "ses-wsl-blocked")
    expect(parts.filter((p) => p.type === "text-delta").map((p) => p.delta).join("")).toBe("done")
    expect(newSessionParams[0].mcpServers).toEqual([])
    const state = bridge.getState("ses-wsl-blocked")
    expect(state.codeModeEnabled).toBe(false)
    expect(state.lastError).toContain("cannot be started from WSL")
    expect((bridge as any).mcpRelay.boundPort).toBe(0)
    await bridge.disposeAll()
  })

  test("re-enabling Code Mode runs a fresh check", async () => {
    const env = makeWslBridge({ ok: false })
    await turn(env.bridge, "ses-retry")
    expect(env.bridge.getState("ses-retry").codeModeEnabled).toBe(false)
    env.interop.ok = true
    await env.bridge.setCodeMode("ses-retry", true)
    await turn(env.bridge, "ses-retry", "again")
    const state = env.bridge.getState("ses-retry")
    expect(state.codeModeEnabled).toBe(true)
    expect(state.lastError).toBeNull()
    expect(env.checks).toHaveLength(2)
    await env.bridge.disposeAll()
  })

  test("a chat that lost its tools to a failed check gets them back on a later message, with its history", async () => {
    const env = makeWslBridge({ ok: false })
    await turn(env.bridge, "ses-auto", "one")
    expect(env.bridge.getState("ses-auto").codeModeEnabled).toBe(false)
    env.interop.ok = true
    // Within a minute the failure is still cached: no new check, no tools yet.
    await env.bridge.retryCodeMode("ses-auto")
    await turn(env.bridge, "ses-auto", "two")
    expect(env.checks).toHaveLength(1)
    expect(env.newSessionParams).toHaveLength(1)
    ;(env.bridge as any).wslRelayCheck.at = 0
    await env.bridge.retryCodeMode("ses-auto")
    await turn(env.bridge, "ses-auto", "three")
    const state = env.bridge.getState("ses-auto")
    expect(state.codeModeEnabled).toBe(true)
    expect(state.lastError).toBeNull()
    expect(env.newSessionParams).toHaveLength(2)
    expect(env.newSessionParams[1].mcpServers[0].command).toBe(PS_WSL_PATH)
    // Back to normal: the next turn neither checks nor opens a session again.
    await env.bridge.retryCodeMode("ses-auto")
    await turn(env.bridge, "ses-auto", "four")
    expect(env.checks).toHaveLength(2)
    expect(env.newSessionParams).toHaveLength(2)
    await env.bridge.disposeAll()
  })

  test("the retry leaves alone a chat whose tools the user turned off, or that still runs commands", async () => {
    const env = makeWslBridge({ ok: false })
    await turn(env.bridge, "ses-off")
    await turn(env.bridge, "ses-cmd")
    env.interop.ok = true
    ;(env.bridge as any).wslRelayCheck.at = 0
    await env.bridge.setCodeMode("ses-off", false)
    expect(env.bridge.getState("ses-off").lastError).toBeNull()
    const s = (env.bridge as any).sessions.get("ses-cmd")
    s.commands = new Map([["c1", {}]])
    await env.bridge.retryCodeMode("ses-cmd")
    s.commands = undefined
    await env.bridge.retryCodeMode("ses-off")
    await turn(env.bridge, "ses-off", "two")
    expect(env.bridge.getState("ses-off").codeModeEnabled).toBe(false)
    expect(env.bridge.getState("ses-cmd").codeModeEnabled).toBe(false)
    expect(env.checks).toHaveLength(1)
    await env.bridge.disposeAll()
  })

  test("a check finishing after disposal leaves no listener", async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const { bridge } = makeWslBridge({ ok: true }, async () => {
      await gate
      return { path: PS_WSL_PATH }
    })
    const check = bridge.ensureWslRelayReachable()
    await bridge.disposeAll()
    release()
    expect((await check).ok).toBe(false)
    expect((bridge as any).mcpRelay.boundPort).toBe(0)
  })

  test("a stale check from before a toggle cannot turn Code Mode back off", async () => {
    let releaseFirst!: (r: any) => void
    let count = 0
    const { bridge } = makeWslBridge({ ok: true }, () => {
      count++
      if (count === 1) return new Promise((r) => (releaseFirst = r))
      return Promise.resolve({ path: PS_WSL_PATH })
    })
    const s = (bridge as any).getOrCreateSession("ses-toggle")
    const pending = (bridge as any).prepareCodeMode(s)
    for (let i = 0; i < 20 && count === 0; i++) await new Promise((r) => setTimeout(r, 5))
    await bridge.setCodeMode("ses-toggle", false)
    await bridge.setCodeMode("ses-toggle", true)
    releaseFirst({ error: "stale" })
    await pending
    expect(bridge.getState("ses-toggle").codeModeEnabled).toBe(true)
    expect((await bridge.ensureWslRelayReachable()).ok).toBe(true)
    expect(count).toBe(2)
    await bridge.disposeAll()
  })

  test("a successful check superseded by a toggle still gives its session the bridge", async () => {
    let releaseFirst!: (r: any) => void
    let count = 0
    const env = makeWslBridge({ ok: true }, () => {
      count++
      if (count === 1) return new Promise((r) => (releaseFirst = r))
      return Promise.resolve({ path: PS_WSL_PATH })
    })
    const first = turn(env.bridge, "ses-a")
    for (let i = 0; i < 40 && count === 0; i++) await new Promise((r) => setTimeout(r, 5))
    // Another session re-enables Code Mode while A's check runs (bumps the check generation).
    await env.bridge.setCodeMode("ses-b", false)
    await env.bridge.setCodeMode("ses-b", true)
    releaseFirst({ path: PS_WSL_PATH })
    await first
    expect(env.newSessionParams[0].mcpServers).toHaveLength(1)
    expect(env.newSessionParams[0].mcpServers[0].command).toBe(PS_WSL_PATH)
    expect(env.bridge.getState("ses-a").codeModeEnabled).toBe(true)
    await env.bridge.disposeAll()
  })

  test("the relay never listens beyond loopback", async () => {
    const { bridge } = makeWslBridge({ ok: true })
    await turn(bridge, "ses-loop")
    expect((bridge as any).mcpRelay.boundHost).toBe("127.0.0.1")
    await bridge.disposeAll()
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
describe("relay review fixes", () => {
  test("a token revoked while the request body is arriving is rejected before dispatch", async () => {
    let dispatched = 0
    const relay = new McpRelayServer({
      getTools: () => [],
      callTool: async () => {
        dispatched++
        return { content: [{ type: "text", text: "ok" }] }
      },
    })
    await relay.start()
    const url = new URL(relay.urlForSession("A"))
    const auth = relay.authHeaders("A")[0].value
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "x", arguments: {} } })
    const status = await new Promise<number>((resolve, reject) => {
      const req = http.request(
        {
          host: url.hostname,
          port: Number(url.port),
          path: url.pathname,
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: auth, "Content-Length": Buffer.byteLength(body) },
        },
        (res) => {
          res.resume()
          resolve(res.statusCode ?? 0)
        },
      )
      req.on("error", reject)
      req.write(body.slice(0, 10))
      setTimeout(() => {
        relay.revokeSession("A")
        req.end(body.slice(10))
      }, 50)
    })
    expect(status).toBe(401)
    expect(dispatched).toBe(0)
    await relay.stop()
  })
})

describe.skipIf(process.platform !== "win32")("stdio forwarder (Windows PowerShell, end to end)", () => {
  test("forwards requests concurrently, skips notifications, cancels, and reports relay errors", async () => {
    let releaseSlow!: () => void
    let slowAborted = false
    const relay = new McpRelayServer({
      getTools: () => [{ name: "echo", description: "Echo", inputSchema: { type: "object" } }],
      callTool: async (_sid, name, args: any, signal) => {
        if (name === "slow") {
          await new Promise<void>((resolve) => {
            releaseSlow = resolve
            signal.addEventListener("abort", () => {
              slowAborted = true
              resolve()
            })
          })
          return { content: [{ type: "text", text: "slow done" }] }
        }
        return { content: [{ type: "text", text: `echo ${args.text} ✓` }] }
      },
    })
    await relay.start()
    const server = wslRelayStdioServer("oc", "unused", relay.urlForSession("S"), relay.authHeaders("S")[0].value)
    const childEnv = { ...process.env, ...Object.fromEntries(server.env.map((e) => [e.name, e.value])) }
    const child = spawn(windowsPowershellPath(), [...server.args], { windowsHide: true, stdio: ["pipe", "pipe", "pipe"], env: childEnv })
    const lines: any[] = []
    let buf = ""
    let stderr = ""
    child.stderr.on("data", (d) => (stderr += d))
    const waiters: (() => void)[] = []
    child.stdout.setEncoding("utf8")
    child.stdout.on("data", (d: string) => {
      buf += d
      let i
      while ((i = buf.indexOf("\n")) >= 0) {
        lines.push(JSON.parse(buf.slice(0, i)))
        buf = buf.slice(i + 1)
        waiters.splice(0).forEach((w) => w())
      }
    })
    const waitFor = async (pred: () => boolean, ms = 20_000) => {
      const end = Date.now() + ms
      while (!pred()) {
        if (Date.now() > end) throw new Error(`timeout; got ${JSON.stringify(lines)} stderr=${stderr}`)
        await new Promise<void>((r) => {
          waiters.push(r)
          setTimeout(r, 200)
        })
      }
    }
    const send = (msg: unknown) => child.stdin.write(`${JSON.stringify(msg)}\n`)

    send({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "slow", arguments: {} } })
    send({ jsonrpc: "2.0", method: "notifications/initialized" })
    send({ jsonrpc: "2.0", id: "b", method: "tools/call", params: { name: "echo", arguments: { text: "héllo" } } })
    await waitFor(() => lines.some((l) => l.id === "b"))
    // The fast call answered while the slow one is still running.
    expect(lines.map((l) => l.id)).toEqual(["b"])
    expect(lines[0].result.content[0].text).toBe("echo héllo ✓")

    // Long params before the id, and a nested params.id: the top-level id is used.
    send({ params: { name: "echo", arguments: { text: "x".repeat(2000) }, id: "nested" }, jsonrpc: "2.0", method: "tools/call", id: 7 })
    await waitFor(() => lines.some((l) => l.id === 7))
    expect(lines.some((l) => l.id === "nested")).toBe(false)

    // Cancellation matches ids exactly ("A" does not cancel "a").
    send({ jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: "A" } })
    send({ jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: 1, reason: "user" } })
    await waitFor(() => slowAborted)
    // A revoked token comes back as a JSON-RPC error for that request.
    relay.revokeSession("S")
    send({ jsonrpc: "2.0", id: 3, method: "tools/list", params: {} })
    await waitFor(() => lines.some((l) => l.id === 3))
    expect(lines.find((l) => l.id === 3).error.message).toContain("HTTP 401")
    expect(lines.some((l) => l.id === 1)).toBe(false)

    // Relay gone: a request gets an error reply with its id; a notification gets nothing
    // (every line written so far parsed as JSON, or JSON.parse above would have thrown).
    await relay.stop()
    send({ jsonrpc: "2.0", method: "notifications/initialized" })
    send({ jsonrpc: "2.0", id: "after-stop", method: "tools/list" })
    await waitFor(() => lines.some((l) => l.id === "after-stop"))
    expect(lines.find((l) => l.id === "after-stop").error.code).toBe(-32603)
    expect(lines.every((l) => l.id !== undefined && l.id !== null)).toBe(true)

    child.stdin.end()
    const code = await new Promise<number | null>((r) => child.on("close", r))
    expect(code).toBe(0)
    releaseSlow?.()
  }, 60_000)

  test("escaped member names and canonically equal ids are told apart exactly", async () => {
    const aborted: string[] = []
    const relay = new McpRelayServer({
      getTools: () => [],
      callTool: async (_sid, _name, args: any, signal) => {
        await new Promise<void>((resolve) => {
          signal.addEventListener("abort", () => {
            aborted.push(args.tag)
            resolve()
          })
          setTimeout(resolve, 15_000)
        })
        return { content: [{ type: "text", text: "done" }] }
      },
    })
    await relay.start()
    const server = wslRelayStdioServer("oc", "unused", relay.urlForSession("S"), relay.authHeaders("S")[0].value)
    const env = { ...process.env, ...Object.fromEntries(server.env.map((e) => [e.name, e.value])) }
    const child = spawn(windowsPowershellPath(), [...server.args], { windowsHide: true, env })
    const lines: any[] = []
    let buf = ""
    child.stdout.setEncoding("utf8")
    child.stdout.on("data", (d: string) => {
      buf += d
      let i
      while ((i = buf.indexOf("\n")) >= 0) {
        lines.push(JSON.parse(buf.slice(0, i)))
        buf = buf.slice(i + 1)
      }
    })
    const until = async (pred: () => boolean) => {
      for (let i = 0; i < 100 && !pred(); i++) await new Promise((r) => setTimeout(r, 100))
      expect(pred()).toBe(true)
    }
    // An escaped "id" key is still the request id.
    child.stdin.write('{"jsonrpc":"2.0","\\u0069d":7,"method":"ping"}\n')
    await until(() => lines.some((l) => l.id === 7))

    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: "\u00e9", method: "tools/call", params: { name: "w", arguments: { tag: "composed" } } })}\n`)
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: "e\u0301", method: "tools/call", params: { name: "w", arguments: { tag: "decomposed" } } })}\n`)
    await new Promise((r) => setTimeout(r, 500))
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: "\u00e9" } })}\n`)
    await until(() => aborted.includes("composed"))
    await new Promise((r) => setTimeout(r, 500))
    expect(aborted).toEqual(["composed"])
    child.stdin.end()
    await new Promise((r) => child.on("close", r))
    await relay.stop()
  }, 60_000)

  test("the script quotes the URL safely and carries no token", () => {
    const script = relayForwarderScript("http://127.0.0.1:1/mcp/it's")
    expect(script).toContain("$url = 'http://127.0.0.1:1/mcp/it''s'")
    expect(script).not.toContain("Bearer")
  })
})