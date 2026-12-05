import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { AcpProcess } from "../src/acp-client.js"
import { McpRelayServer } from "../src/mcp-relay.js"
import {
  addWslProfileToRegistry,
  buildRunnerSpawnSpec,
  checkWslAgyBinary,
  isValidWslDistroName,
  readProfilesRegistry,
  resolveEffectiveProfiles,
  writeProfilesRegistry,
} from "../src/profiles.js"
import { resolveWslPowershell } from "../src/wsl-stdio-bridge.js"
import { redactHomePaths, redactSecrets } from "../src/redact.js"
import { createAgyUsageFetcher } from "../src/usage.js"
import { attachmentsBaseDir, removeSessionAttachments, saveSessionAttachment, sessionAttachmentsDir } from "../src/attachment-store.js"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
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

const bytes = (s: string) => new TextEncoder().encode(s)
const userText = (text: string) => [{ role: "user", content: [{ type: "text", text }] }]

/** A bridge over a fake agy process; `overrides` replace fake proc methods. */
export function makeBridge(overrides: Record<string, any> = {}) {
  const store = new Map<string, unknown>()
  const hooks: { beforeSet?: (key: string) => Promise<void> } = {}
  const calls: { prompts: any[][]; setMode: string[]; disposed: number } = { prompts: [], setMode: [], disposed: 0 }
  const ctx = {
    location: { directory: "/tmp/acp-test-dir" },
    storage: {
      get: (k: string) => Effect.succeed(store.get(k)),
      set: (k: string, v: unknown) =>
        hooks.beforeSet
          ? Effect.promise(() => hooks.beforeSet!(k).then(() => void store.set(k, v)))
          : Effect.sync(() => void store.set(k, v)),
      remove: (k: string) => Effect.sync(() => void store.delete(k)),
    },
    session: { get: () => Effect.succeed({ location: { directory: "/tmp/acp-test-dir" } }), update: () => Effect.void },
    permission: { assert: () => Effect.void },
  } as any
  let n = 0
  const bridge = new SessionBridgeManager(ctx, "/tmp/acp-test-dir", undefined, {
    discoverModels: async () => [],
    createProc: (opts: any) => {
      const proc: any = {
        isClosed: false,
        opts,
        initialize: async () => {
          proc.promptCapabilities = { image: true, embeddedContext: true }
          return {}
        },
        toAgyPath: (p: string) => p,
        authenticate: async () => ({}),
        newSession: async () => ({ sessionId: `acp-${++n}` }),
        resumeSession: async (params: any) => ({ sessionId: params.sessionId }),
        setModel: async () => {},
        setMode: async (_sid: string, mode: string) => {
          calls.setMode.push(mode)
        },
        setConfigOption: async () => {},
        closeSession: async () => {},
        notifyCancel: () => {},
        cancel: async () => {},
        prompt: async (_sid: string, blocks: any[]) => {
          calls.prompts.push(blocks)
          return { stopReason: "end_turn" }
        },
        dispose: async () => {
          calls.disposed++
          proc.isClosed = true
        },
        ...overrides,
      }
      return proc
    },
  })
  return { bridge, store, calls, hooks }
}

export async function runTurn(bridge: SessionBridgeManager, sessionID: string, prompt: any[] = userText("hi")) {
  const res = await bridge.createLanguageModel("gemini-4-neon").doStream({
    prompt,
    headers: { "x-opencode-session-id": sessionID },
  } as any)
  const reader = res.stream.getReader()
  const parts: any[] = []
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
  }
  return parts
}

export const textOf = (parts: any[]) => parts.filter((p) => p.type === "text-delta").map((p) => p.delta ?? p.textDelta ?? "").join("")
export { bytes, userText }

describe("permission requests without a handler", () => {
  test("are cancelled, never auto-approved", async () => {
    const fallback = (AcpProcess.prototype as any).fallbackAutoSelect
    const outcome = await fallback.call({}, {
      sessionId: "s",
      options: [
        { optionId: "allow_once", kind: "allow_once", name: "Allow" },
        { optionId: "reject_once", kind: "reject_once", name: "Reject" },
      ],
    })
    expect(outcome).toEqual({ outcome: "cancelled" })
  })
})

describe("mode switches fail closed", () => {
  test("Plan mode that agy refuses does not run the turn", async () => {
    const { bridge, calls } = makeBridge({
      setMode: async () => {
        throw new Error("set_mode rejected")
      },
    })
    await bridge.setMode("ses-plan", "plan")
    const parts = await runTurn(bridge, "ses-plan")
    expect(calls.prompts.length).toBe(0)
    expect(textOf(parts)).toContain("Plan (read-only)")
    expect(bridge.getState("ses-plan").lastError).toContain("set_mode rejected")
    await bridge.disposeAll()
  })

  test("Plan mode set on a live session that fails is retried before the next turn", async () => {
    let fail = false
    const modes: string[] = []
    const { bridge, calls } = makeBridge({
      setMode: async (_sid: string, mode: string) => {
        modes.push(mode)
        if (fail) throw new Error("busy")
      },
    })
    await runTurn(bridge, "ses-live")
    expect(calls.prompts.length).toBe(1)
    fail = true
    await bridge.setMode("ses-live", "plan")
    const parts = await runTurn(bridge, "ses-live")
    expect(calls.prompts.length).toBe(1)
    expect(textOf(parts)).toContain("not run")
    fail = false
    await runTurn(bridge, "ses-live")
    expect(calls.prompts.length).toBe(2)
    expect(modes.filter((m) => m === "plan").length).toBeGreaterThanOrEqual(3)
    await bridge.disposeAll()
  })

  test("a failed non-plan mode switch still runs the turn", async () => {
    const { bridge, calls } = makeBridge({
      setMode: async () => {
        throw new Error("nope")
      },
    })
    await runTurn(bridge, "ses-auto")
    expect(calls.prompts.length).toBe(1)
    await bridge.disposeAll()
  })
})

describe("MCP relay", () => {
  test("rejects any request carrying an Origin header, even with a valid token", async () => {
    const relay = new McpRelayServer({ getTools: () => [], callTool: async () => ({ content: [] }) })
    await relay.start()
    try {
      const url = relay.urlForSession("s1")
      const headers = { "Content-Type": "application/json", Authorization: relay.authHeaders("s1")[0].value }
      const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} })
      const withOrigin = await fetch(url, { method: "POST", headers: { ...headers, Origin: "http://evil.example" }, body })
      expect(withOrigin.status).toBe(403)
      const nullOrigin = await fetch(url, { method: "POST", headers: { ...headers, Origin: "null" }, body })
      expect(nullOrigin.status).toBe(403)
      const ok = await fetch(url, { method: "POST", headers, body })
      expect(ok.status).toBe(200)
    } finally {
      await relay.stop()
    }
  })
})

describe("relay token revocation", () => {
  const spyRevokes = (bridge: SessionBridgeManager) => {
    const revoked: string[] = []
    const relay = (bridge as any).mcpRelay
    const orig = relay.revokeSession.bind(relay)
    relay.revokeSession = (id: string) => {
      revoked.push(id)
      orig(id)
    }
    return revoked
  }

  test("a handoff soft reset revokes the session's token", async () => {
    const { bridge } = makeBridge()
    await runTurn(bridge, "ses-soft")
    const revoked = spyRevokes(bridge)
    await bridge.softResetForHandoff("ses-soft")
    expect(revoked).toContain("ses-soft")
    await bridge.disposeAll()
  })

  test("idle eviction of a session's proc revokes its token", async () => {
    const { bridge } = makeBridge()
    const revoked = spyRevokes(bridge)
    for (const id of ["ses-e1", "ses-e2", "ses-e3"]) {
      await runTurn(bridge, id)
      await (bridge as any).trackWarmedIdle(id)
    }
    expect(revoked).toContain("ses-e1")
    expect(revoked).not.toContain("ses-e3")
    await bridge.disposeAll()
  })

  test("an unexpected exit of the session's proc revokes its token", async () => {
    const { bridge } = makeBridge()
    await runTurn(bridge, "ses-exit")
    const revoked = spyRevokes(bridge)
    const s = (bridge as any).sessions.get("ses-exit")
    ;(bridge as any).handleProcExit(s, s.proc, 1, null, "")
    expect(revoked).toContain("ses-exit")
    await bridge.disposeAll()
  })
})

describe("WSL distro names", () => {
  const bad = ["Ubuntu; calc", "a b", "x\"y", "$(id)", "-d", "Ub`untu", "", "Ubuntu\n"]

  test("only plain names are accepted", () => {
    for (const name of ["Ubuntu", "Ubuntu-24.04", "my_distro", "Debian.12"]) expect(isValidWslDistroName(name)).toBe(true)
    for (const name of [...bad, ".hidden", "_x"]) expect(isValidWslDistroName(name)).toBe(false)
  })

  test("adding a profile with an unsafe distro fails with a clear error and writes nothing", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-sec-"))
    const reg = path.join(dir, "profiles.json")
    try {
      expect(() => addWslProfileToRegistry(reg, { name: "Work", distro: "Ubuntu & calc" })).toThrow(/Invalid WSL2 distribution name/)
      expect(fs.existsSync(reg)).toBe(false)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  test("registry and option profiles with unsafe distros are ignored; spawn specs refuse them", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-sec-"))
    const reg = path.join(dir, "profiles.json")
    try {
      fs.writeFileSync(reg, JSON.stringify({
        version: 1,
        profiles: [
          { id: "antigravity-acp-bad", name: "Bad", runner: { type: "wsl", distro: "x\" & calc & \"" } },
          { id: "antigravity-acp-ok", name: "Ok", runner: { type: "wsl", distro: "Ubuntu" } },
        ],
      }))
      expect(readProfilesRegistry(reg).profiles.map((p) => p.id)).toEqual(["antigravity-acp-ok"])
      const eff = resolveEffectiveProfiles({
        registryPath: reg,
        optionProfiles: [{ id: "antigravity-acp-opt", runner: { type: "wsl", distro: "a b" } }],
      })
      expect(eff.profiles.some((p) => p.id === "antigravity-acp-opt")).toBe(false)
      expect(() => buildRunnerSpawnSpec({ type: "wsl", distro: "a;b" }, ["acp"], "C:/x",() => "agy")).toThrow(/Invalid WSL2/)
      const check = await checkWslAgyBinary("a;b")
      expect(check.installed).toBe(false)
      expect(check.error).toMatch(/Invalid WSL2/)
      expect("error" in (await resolveWslPowershell("a;b"))).toBe(true)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe("profiles registry file", () => {
  test("is written through a unique temp file with owner-only mode and no leftovers", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-sec-"))
    const sub = path.join(dir, "cfg")
    const reg = path.join(sub, "antigravity-acp-profiles.json")
    try {
      // A planted file at the old predictable temp name is neither followed nor reused.
      fs.mkdirSync(sub)
      fs.writeFileSync(`${reg}.tmp`, "planted")
      writeProfilesRegistry(reg, { version: 1, profiles: [] })
      writeProfilesRegistry(reg, { version: 1, profiles: [{ id: "antigravity-acp-a", name: "A", runner: { type: "native" } }] })
      expect(readProfilesRegistry(reg).profiles.map((p) => p.id)).toEqual(["antigravity-acp-a"])
      expect(fs.readFileSync(`${reg}.tmp`, "utf8")).toBe("planted")
      expect(fs.readdirSync(sub).sort()).toEqual(["antigravity-acp-profiles.json", "antigravity-acp-profiles.json.tmp"])
      if (process.platform !== "win32") {
        expect(fs.statSync(reg).mode & 0o777).toBe(0o600)
        const fresh = path.join(dir, "new-dir", "p.json")
        writeProfilesRegistry(fresh, { version: 1, profiles: [] })
        expect(fs.statSync(path.dirname(fresh)).mode & 0o777).toBe(0o700)
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe("attachment store", () => {
  test("session dirs are hashed (no traversal), private, and files are exclusive 0600", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "agy-sec-att-"))
    try {
      const base = attachmentsBaseDir(root)
      const p1 = saveSessionAttachment("..", bytes("%PDF"), "../../evil.pdf", root)
      expect(path.dirname(path.dirname(p1))).toBe(base)
      expect(path.basename(path.dirname(p1))).toMatch(/^[0-9a-f]{32}$/)
      expect(path.basename(p1)).toMatch(/^[0-9a-f]{12}-evil\.pdf$/)
      expect(fs.readFileSync(p1, "utf8")).toBe("%PDF")
      // Same content and name: the file is reused.
      expect(saveSessionAttachment("..", bytes("%PDF"), "evil.pdf", root)).toBe(p1)
      const p2 = saveSessionAttachment("../other", bytes("x"), undefined, root)
      expect(path.dirname(p2)).not.toBe(path.dirname(p1))
      expect(path.dirname(p2)).toBe(sessionAttachmentsDir("../other", root))
      if (process.platform !== "win32") {
        expect(fs.statSync(base).mode & 0o777).toBe(0o700)
        expect(fs.statSync(path.dirname(p1)).mode & 0o777).toBe(0o700)
        expect(fs.statSync(p1).mode & 0o777).toBe(0o600)
      }
      removeSessionAttachments("..", root)
      expect(fs.existsSync(path.dirname(p1))).toBe(false)
      expect(fs.existsSync(p2)).toBe(true)
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  })

  test.skipIf(process.platform === "win32")("a symlinked session directory is refused", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "agy-sec-att-"))
    const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), "agy-sec-target-"))
    try {
      fs.mkdirSync(attachmentsBaseDir(root), { mode: 0o700 })
      fs.symlinkSync(elsewhere, sessionAttachmentsDir("ses", root))
      expect(() => saveSessionAttachment("ses", bytes("x"), "a.bin", root)).toThrow(/not a plain directory/)
      expect(fs.readdirSync(elsewhere)).toEqual([])
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
      fs.rmSync(elsewhere, { recursive: true, force: true })
    }
  })

  test("deleting a session removes its attachments", async () => {
    const { bridge, calls } = makeBridge()
    const prompt = [{ role: "user", content: [{ type: "text", text: "see" }, { type: "file", data: bytes("%PDF-9"), mediaType: "application/pdf", filename: "d.pdf" }] }]
    await runTurn(bridge, "ses-del-att", prompt)
    const line = calls.prompts[0].find((b: any) => b.type === "text" && b.text.includes("d.pdf"))?.text as string
    const saved = /saved at (.+?)\. Open it from there\./.exec(line)?.[1]
    expect(saved && fs.existsSync(saved)).toBe(true)
    expect(path.dirname(saved!)).toBe(sessionAttachmentsDir("ses-del-att"))
    await bridge.deleteSession("ses-del-att")
    expect(fs.existsSync(path.dirname(saved!))).toBe(false)
    await bridge.disposeAll()
  })
})

describe("secret redaction", () => {
  const home = process.platform === "win32" ? String.raw`C:\Users\alice` : "/home/alice"

  test("redactSecrets removes tokens, keys, credentials, emails and home paths", () => {
    const fakeGh = "ghp_" + "a".repeat(36)
    const fakeAiza = "AIza" + "B".repeat(35)
    const fakeSk = "sk-" + "c".repeat(40)
    const raw = [
      "Authorization: Bearer abc.def.ghi",
      `token=${"t".repeat(10)} api_key: shhh123 "client_secret": "xyz"`,
      `AGY_OC_RELAY_AUTH=deadbeef`,
      `gh ${fakeGh} key ${fakeAiza} openai ${fakeSk}`,
      "ya29.a0AfH6SMC_token-value refresh 1//0gABCDEFGHIJKLMNOPQRSTUVWX",
      "account alice.smith@example.com",
      `${home}${process.platform === "win32" ? "\\" : "/"}.config/agy/creds.json`,
      "/mnt/c/Users/bob/AppData/x /home/carol/.gemini /Users/dave/x",
    ].join("\n")
    const out = redactSecrets(raw, home)
    for (const secret of ["abc.def.ghi", "t".repeat(10), "shhh123", "xyz", "deadbeef", fakeGh, fakeAiza, fakeSk,
      "ya29.a0AfH6SMC", "1//0gABCDEF", "alice.smith@example.com", "alice", "bob", "carol", "dave"]) {
      expect(out).not.toContain(secret)
    }
    expect(out).toContain("Authorization: <redacted>")
    expect(out).toContain("<email>")
    expect(out).toContain("~")
    // Ordinary messages stay readable.
    expect(redactSecrets("agy acp exited (code=1, signal=null): connection reset")).toBe(
      "agy acp exited (code=1, signal=null): connection reset",
    )
  })

  test("the user's own home directory is replaced in every form", () => {
    const winHome = String.raw`C:\Users\Zed Q`
    const out = redactHomePaths(String.raw`C:\Users\Zed Q\proj` + ` and C:/Users/Zed Q/proj and /mnt/c/Users/Zed Q/proj`, winHome)
    expect(out).not.toContain("Zed")
  })

  test("JSON-escaped home paths, Basic credentials after a key and bare JWTs are redacted", () => {
    const home = String.raw`D:\homes\zed q`
    const json = JSON.stringify({ path: String.raw`D:\homes\zed q\.config\agy\creds.json` })
    expect(json).toContain(String.raw`D:\\homes`)
    expect(redactHomePaths(json, home)).not.toContain("zed q")
    const b64 = Buffer.from("user:hunter2").toString("base64")
    const out = redactSecrets(`proxy_auth: Basic ${b64} and api_key = Bearer abc123def`)
    expect(out).not.toContain(b64)
    expect(out).not.toContain("abc123def")
    const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U"
    expect(redactSecrets(`id ${jwt} end`)).toBe("id <redacted> end")
  })

  test("errors surfaced from a failed turn, RPC state and persisted cooldowns are redacted", async () => {
    const leak = "Bearer sekret-token-value for alice.smith@example.com"
    const { bridge, store } = makeBridge({
      prompt: async () => {
        throw new Error(`boom: ${leak}`)
      },
    })
    const parts = await runTurn(bridge, "ses-redact")
    const errors = parts.filter((p) => p.type === "error").map((p) => String(p.error?.message ?? p.error))
    expect(errors.length).toBeGreaterThan(0)
    for (const e of errors) {
      expect(e).not.toContain("sekret-token-value")
      expect(e).not.toContain("alice.smith@example.com")
    }
    const state = bridge.getState("ses-redact")
    expect(state.lastError ?? "").not.toContain("sekret-token-value")

    // A quota error goes into the cooldown record persisted in plugin storage.
    const { bridge: b2, store: store2 } = makeBridge({
      prompt: async () => {
        throw new Error(`RESOURCE_EXHAUSTED quota exceeded; token=abcdef123456 user bob@example.com`)
      },
    })
    const quotaParts = await runTurn(b2, "ses-quota")
    await new Promise((r) => setTimeout(r, 10))
    const persisted = JSON.stringify([...store2.entries()])
    expect(persisted).not.toContain("abcdef123456")
    expect(persisted).not.toContain("bob@example.com")
    expect(JSON.stringify(quotaParts)).not.toContain("abcdef123456")
    expect(b2.getState("ses-quota").lastError ?? "").not.toContain("abcdef123456")
    void store
    await bridge.disposeAll()
    await b2.disposeAll()
  })

  test("usage errors are redacted", async () => {
    const getUsage = createAgyUsageFetcher({
      runner: async () => ({ stdout: "", stderr: "auth failed for carol@example.com token=zzz999", code: 1 }),
    })
    const res = await getUsage(true)
    expect(res.error).not.toContain("carol@example.com")
    expect(res.error).not.toContain("zzz999")
  })
})

describe("mode state across awaits and downgrades", () => {
  const sess = (bridge: SessionBridgeManager, id: string) => (bridge as any).sessions.get(id)

  test("a failed switch leaves the applied mode unknown, so a later failed Plan switch still refuses the turn", async () => {
    let fail = false
    const { bridge, calls } = makeBridge({
      setMode: async (_sid: string, mode: string) => {
        calls.setMode.push(mode)
        if (fail) throw new Error("timeout")
      },
    })
    await bridge.setMode("ses-stale", "plan")
    await runTurn(bridge, "ses-stale")
    expect(sess(bridge, "ses-stale").lastModeApplied).toBe("plan")
    fail = true
    await bridge.setMode("ses-stale", "auto") // agy may have applied it before the local timeout
    expect(sess(bridge, "ses-stale").lastModeApplied).toBeUndefined()
    await bridge.setMode("ses-stale", "plan")
    const parts = await runTurn(bridge, "ses-stale")
    expect(calls.prompts.length).toBe(1)
    expect(textOf(parts)).toContain("Plan (read-only)")
    await bridge.disposeAll()
  })

  test("a slow switch resolving after a newer one does not record the stale mode", async () => {
    const pending: Array<{ mode: string; resolve: () => void }> = []
    let hold = false
    const { bridge, calls } = makeBridge({
      setMode: (_sid: string, mode: string) => {
        calls.setMode.push(mode)
        if (!hold) return Promise.resolve()
        return new Promise<void>((resolve) => pending.push({ mode, resolve }))
      },
    })
    await runTurn(bridge, "ses-race")
    hold = true
    const toPlan = bridge.setMode("ses-race", "plan")
    const toAuto = bridge.setMode("ses-race", "auto")
    pending.find((p) => p.mode === "auto")!.resolve()
    await toAuto
    expect(sess(bridge, "ses-race").lastModeApplied).toBe("auto")
    pending.find((p) => p.mode === "plan")!.resolve()
    await toPlan
    // agy's final mode is unknown (plan landed last): never recorded as plan.
    expect(sess(bridge, "ses-race").lastModeApplied).toBeUndefined()
    hold = false
    calls.setMode.length = 0
    await runTurn(bridge, "ses-race")
    expect(calls.setMode).toEqual(["auto"])
    expect(sess(bridge, "ses-race").lastModeApplied).toBe("auto")
    await bridge.disposeAll()
  })

  test("a slow switch resolving after the session was reset does not touch the new session", async () => {
    let release!: () => void
    let hold = false
    const { bridge } = makeBridge({
      setMode: (_sid: string, _mode: string) =>
        hold ? new Promise<void>((resolve) => (release = resolve)) : Promise.resolve(),
    })
    await runTurn(bridge, "ses-reset")
    hold = true
    const toPlan = bridge.setMode("ses-reset", "plan")
    await bridge.resetSession("ses-reset")
    hold = false
    await bridge.setMode("ses-reset", "auto")
    await runTurn(bridge, "ses-reset")
    expect(sess(bridge, "ses-reset").lastModeApplied).toBe("auto")
    release()
    await toPlan
    expect(sess(bridge, "ses-reset").lastModeApplied).toBe("auto")
    await bridge.disposeAll()
  })

  for (const target of ["default", "accept-edits"] as const) {
    test(`a failed downgrade from Auto to ${target} is retried and refuses the turn`, async () => {
      let fail = false
      const { bridge, calls } = makeBridge({
        setMode: async (_sid: string, mode: string) => {
          calls.setMode.push(mode)
          if (fail) throw new Error("busy")
        },
      })
      await runTurn(bridge, `ses-down-${target}`)
      fail = true
      await bridge.setMode(`ses-down-${target}`, target)
      const parts = await runTurn(bridge, `ses-down-${target}`)
      expect(calls.prompts.length).toBe(1)
      expect(textOf(parts)).toContain("not run")
      fail = false
      await runTurn(bridge, `ses-down-${target}`)
      expect(calls.prompts.length).toBe(2)
      expect(sess(bridge, `ses-down-${target}`).lastModeApplied).toBe(target)
      await bridge.disposeAll()
    })
  }

  test("a failed switch to a more permissive mode still runs the turn", async () => {
    let fail = false
    const { bridge, calls } = makeBridge({
      setMode: async (_sid: string, mode: string) => {
        calls.setMode.push(mode)
        if (fail) throw new Error("busy")
      },
    })
    await bridge.setMode("ses-up", "default")
    await runTurn(bridge, "ses-up")
    fail = true
    await bridge.setMode("ses-up", "auto")
    await runTurn(bridge, "ses-up")
    expect(calls.prompts.length).toBe(2)
    await bridge.disposeAll()
  })

  test("no extra set_mode call when the applied mode already matches", async () => {
    const { bridge, calls } = makeBridge()
    await runTurn(bridge, "ses-cheap")
    await runTurn(bridge, "ses-cheap")
    await runTurn(bridge, "ses-cheap")
    expect(calls.setMode).toEqual(["auto"])
    await bridge.disposeAll()
  })
})

describe("relay token revocation on intentional teardown", () => {
  const spy = (bridge: SessionBridgeManager) => {
    const revoked: string[] = []
    const relay = (bridge as any).mcpRelay
    const orig = relay.revokeSession.bind(relay)
    relay.revokeSession = (id: string) => {
      revoked.push(id)
      orig(id)
    }
    return revoked
  }

  test("a 403 from the prompt (global breaker kill) revokes the token", async () => {
    let first = true
    const { bridge } = makeBridge({
      killImmediate: () => {},
      prompt: async () => {
        if (first) {
          first = false
          return { stopReason: "end_turn" }
        }
        throw new Error("API error (attempt 1) (code 403) PERMISSION_DENIED")
      },
    })
    await runTurn(bridge, "ses-403")
    const revoked = spy(bridge)
    await runTurn(bridge, "ses-403")
    expect(revoked).toContain("ses-403")
    await bridge.disposeAll()
  })

  test("a PERMISSION_DENIED message chunk (global breaker kill) revokes the token", async () => {
    let revoked: string[] = []
    const { bridge } = makeBridge({
      killImmediate: () => {},
      notifyCancel: () => {},
      prompt: async function (this: any, sid: string) {
        revoked = spy(bridge)
        this.opts.onUpdate(sid, {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "API error (attempt 1): PERMISSION_DENIED" },
        })
        return { stopReason: "end_turn" }
      },
    })
    await runTurn(bridge, "ses-chunk")
    expect(revoked).toContain("ses-chunk")
    await bridge.disposeAll()
  })

  test("a failed session start revokes the token it handed out", async () => {
    const { bridge } = makeBridge({
      newSession: async () => {
        throw new Error("session/new failed")
      },
    })
    const revoked = spy(bridge)
    await runTurn(bridge, "ses-start").catch(() => {})
    expect(revoked).toContain("ses-start")
    await bridge.disposeAll()
  })

  test("stopping the relay drops every token", async () => {
    const relay = new McpRelayServer({ getTools: () => [], callTool: async () => ({ content: [] }) })
    await relay.start()
    const first = relay.authHeaders("s1")[0].value
    await relay.stop()
    expect((relay as any).tokens.size).toBe(0)
    await relay.start()
    expect(relay.authHeaders("s1")[0].value).not.toBe(first)
    await relay.stop()
  })
})

describe("races across awaits", () => {
  test("a reset during the pre-prompt set_mode never prompts the disposed proc", async () => {
    let release: (() => void) | undefined
    let hold = false
    const { bridge, calls } = makeBridge({
      setMode: (_sid: string, mode: string) => {
        calls.setMode.push(mode)
        return hold ? new Promise<void>((resolve) => (release = resolve)) : Promise.resolve()
      },
    })
    await runTurn(bridge, "ses-mid")
    ;(bridge as any).sessions.get("ses-mid").lastModeApplied = undefined
    hold = true
    const turn = runTurn(bridge, "ses-mid").catch((e) => e)
    for (let i = 0; i < 50 && !release; i++) await new Promise((r) => setTimeout(r, 2))
    expect(release).toBeDefined()
    const reset = bridge.resetSession("ses-mid")
    await new Promise((r) => setTimeout(r, 5))
    hold = false
    release!()
    await reset
    await turn
    expect(calls.prompts.length).toBe(1)
    await bridge.disposeAll()
  })

  test("a handoff soft reset revokes again after waiting for in-flight work", async () => {
    const { bridge } = makeBridge()
    await runTurn(bridge, "ses-soft2")
    const relay = (bridge as any).mcpRelay
    let n = 0
    const orig = relay.revokeSession.bind(relay)
    relay.revokeSession = (id: string) => {
      if (id === "ses-soft2") n++
      orig(id)
    }
    await bridge.softResetForHandoff("ses-soft2")
    expect(n).toBeGreaterThanOrEqual(2)
    await bridge.disposeAll()
  })
})

describe("pre-prompt mode window", () => {
  const waitFor = async (cond: () => boolean) => {
    for (let i = 0; i < 100 && !cond(); i++) await new Promise((r) => setTimeout(r, 2))
    expect(cond()).toBe(true)
  }

  test("a switch to Plan while the turn applies Auto is applied (or refused) before prompting", async () => {
    let releaseAuto: (() => void) | undefined
    let holdAuto = false
    const { bridge, calls } = makeBridge({
      setMode: (_sid: string, mode: string) => {
        calls.setMode.push(mode)
        if (mode === "plan") return Promise.reject(new Error("plan refused"))
        if (mode === "auto" && holdAuto) return new Promise<void>((r) => (releaseAuto = r))
        return Promise.resolve()
      },
    })
    await runTurn(bridge, "ses-win")
    ;(bridge as any).sessions.get("ses-win").lastModeApplied = undefined
    holdAuto = true
    const turn = runTurn(bridge, "ses-win")
    await waitFor(() => !!releaseAuto)
    await bridge.setMode("ses-win", "plan")
    holdAuto = false
    releaseAuto!()
    const parts = await turn
    expect(calls.prompts.length).toBe(1)
    expect(textOf(parts)).toContain("Plan (read-only)")
    await bridge.disposeAll()
  })

  test("a mode switch that fails in the stale-install retry is reported, not thrown", async () => {
    let n = 0
    const { bridge, calls } = makeBridge({
      setModel: async function (this: any) {
        // The first setModel of the second turn races a reset into Plan whose set_mode fails.
        if (++n === 2) {
          await bridge.setMode("ses-retry", "plan")
          await bridge.resetSession("ses-retry")
        }
      },
      setMode: (_sid: string, mode: string) => {
        calls.setMode.push(mode)
        return mode === "plan" ? Promise.reject(new Error("plan refused")) : Promise.resolve()
      },
    })
    await runTurn(bridge, "ses-retry")
    ;(bridge as any).sessions.get("ses-retry").lastModelId = undefined
    const parts = await runTurn(bridge, "ses-retry")
    expect(calls.prompts.length).toBe(1)
    expect(textOf(parts)).toContain("Plan (read-only)")
    await bridge.disposeAll()
  })
})

describe("reset and tool-refresh token races", () => {
  test("a token minted while a reset is in progress does not survive it", async () => {
    let bridgeRef: SessionBridgeManager | undefined
    const { bridge } = makeBridge({
      closeSession: async () => {
        // Something reaching relayMcpServers() mid-reset (after the entry revoke) mints a token.
        ;(bridgeRef as any).mcpRelay.authHeaders("ses-mid-reset")
      },
    })
    bridgeRef = bridge
    await runTurn(bridge, "ses-mid-reset")
    await bridge.resetSession("ses-mid-reset")
    expect((bridge as any).mcpRelay.tokens.has("ses-mid-reset")).toBe(false)
    await bridge.disposeAll()
  })

  test("a reset during a tool refresh's relay start stops the refresh before it mints a token", async () => {
    const { bridge, calls } = makeBridge()
    await runTurn(bridge, "ses-refresh")
    const s = (bridge as any).sessions.get("ses-refresh")
    expect(s.codeModeEnabled).toBe(true)
    s.acpToolsSignature = "stale-signature"
    const oldProc = s.proc
    let oldProcNewSessions = 0
    const origNew = oldProc.newSession
    oldProc.newSession = async (...args: any[]) => {
      oldProcNewSessions++
      return origNew(...args)
    }
    const realStart = (bridge as any).startRelayForSession.bind(bridge)
    let releaseRelay: (() => void) | undefined
    const relayUrl = await realStart()
    ;(bridge as any).startRelayForSession = async () => {
      await new Promise<void>((r) => (releaseRelay = r))
      return relayUrl
    }
    const mintedFor: string[] = []
    const relay = (bridge as any).mcpRelay
    const origAuth = relay.authHeaders.bind(relay)
    relay.authHeaders = (id: string) => {
      // A mint during the reset or for the proc being torn down would survive it.
      if (s.resetLock !== undefined || s.proc === oldProc) mintedFor.push(id)
      return origAuth(id)
    }
    const ensure = (bridge as any).ensureAcpSession(s).catch((e: unknown) => e)
    for (let i = 0; i < 100 && !releaseRelay; i++) await new Promise((r) => setTimeout(r, 2))
    expect(releaseRelay).toBeDefined()
    const reset = bridge.resetSession("ses-refresh")
    ;(bridge as any).startRelayForSession = realStart
    releaseRelay!()
    await reset
    await ensure
    // The superseded refresh re-evaluated instead of minting a token and opening a session on
    // the proc the reset is tearing down.
    expect(oldProcNewSessions).toBe(0)
    expect(mintedFor.length).toBe(0)
    expect(calls.prompts.length).toBe(1)
    await bridge.disposeAll()
  })

  test("a tool refresh closes the old session and revokes its token before minting, under the start lock", async () => {
    const events: string[] = []
    let bridgeRef: SessionBridgeManager | undefined
    const { bridge } = makeBridge({
      closeSession: async (id: string) => {
        events.push(`close:${id}:locked=${Boolean((bridgeRef as any).sessions.get("ses-rotate").startLock)}`)
      },
      newSession: async () => {
        events.push("new")
        return { sessionId: `acp-new-${events.length}` }
      },
    })
    bridgeRef = bridge
    await runTurn(bridge, "ses-rotate")
    const s = (bridge as any).sessions.get("ses-rotate")
    const relay = (bridge as any).mcpRelay
    const oldToken = relay.tokens.get("ses-rotate")
    expect(typeof oldToken).toBe("string")
    const staleId = s.acpSessionId
    const proc = s.proc
    s.acpToolsSignature = "stale-signature"
    const origRevoke = relay.revokeSession.bind(relay)
    relay.revokeSession = (id: string) => {
      events.push("revoke")
      origRevoke(id)
    }
    const origAuth = relay.authHeaders.bind(relay)
    relay.authHeaders = (id: string) => {
      events.push(`mint:locked=${Boolean(s.startLock)}`)
      return origAuth(id)
    }
    events.length = 0
    const res = await (bridge as any).ensureAcpSession(s)
    expect(res.freshSession).toBe(true)
    expect(res.proc).toBe(proc)
    expect(res.acpSessionId).not.toBe(staleId)
    expect(events.slice(0, 4)).toEqual([`close:${staleId}:locked=true`, "revoke", "mint:locked=true", "new"])
    const newToken = relay.tokens.get("ses-rotate")
    expect(typeof newToken).toBe("string")
    expect(newToken).not.toBe(oldToken)
    expect(s.startLock).toBeUndefined()
    await bridge.disposeAll()
  })

  test("a reset during a tool refresh's mode application never prompts the replacement session", async () => {
    let holdMode = false
    let releaseMode: (() => void) | undefined
    let closeStarted = false
    let releaseClose: (() => void) | undefined
    let replacementId: string | undefined
    const prompted: string[] = []
    let n = 0
    const { bridge } = makeBridge({
      newSession: async () => {
        const id = `acp-r${++n}`
        if (n === 2) replacementId = id
        return { sessionId: id }
      },
      setMode: (_sid: string, _mode: string) => {
        if (!holdMode) return Promise.resolve()
        holdMode = false
        return new Promise<void>((r) => (releaseMode = r))
      },
      closeSession: (id: string) => {
        if (id !== replacementId) return Promise.resolve()
        closeStarted = true
        return new Promise<void>((r) => (releaseClose = r))
      },
      prompt: async (sid: string) => {
        prompted.push(sid)
        return { stopReason: "end_turn" }
      },
    })
    await runTurn(bridge, "ses-reset-refresh")
    const s = (bridge as any).sessions.get("ses-reset-refresh")
    expect(s.mode).not.toBe("default")
    s.acpToolsSignature = "stale-signature"
    prompted.length = 0
    holdMode = true
    const turn = runTurn(bridge, "ses-reset-refresh").catch((e) => e)
    for (let i = 0; i < 200 && !releaseMode; i++) await new Promise((r) => setTimeout(r, 2))
    expect(releaseMode).toBeDefined()
    expect(replacementId).toBe("acp-r2")
    const reset = bridge.resetSession("ses-reset-refresh")
    await new Promise((r) => setTimeout(r, 5))
    releaseMode!()
    // The reset tears the replacement down; its session/close stays open meanwhile.
    for (let i = 0; i < 200 && !closeStarted; i++) await new Promise((r) => setTimeout(r, 2))
    expect(closeStarted).toBe(true)
    for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 2))
    expect(prompted).not.toContain(replacementId)
    releaseClose!()
    await reset
    await turn
    expect(prompted).not.toContain(replacementId)
    await bridge.disposeAll()
  })
})
