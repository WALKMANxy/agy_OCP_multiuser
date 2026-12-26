import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { Effect } from "effect"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import {
  BUILTIN_ACP_DEFAULTS,
  addWslProfileToRegistry,
  createLatestCallGate,
  normalizeAcpDefaults,
  readAcpDefaults,
  readProfilesRegistry,
  rememberAcpChoice,
  removeProfileFromRegistry,
  setRegistryLockTimingsForTests,
  updateAcpDefaults,
  validateAcpDefaultsPatch,
} from "../src/profiles.js"
import { AcpRpc } from "../src/rpc.js"
import { SessionBridgeManager, resetSharedCatalogForTests } from "../src/session-bridge.js"

let dir: string
let registryPath: string
let previousPreamble: string | undefined

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-defaults-"))
  registryPath = path.join(dir, "antigravity-acp-profiles.json")
  previousPreamble = process.env.ANTIGRAVITY_ACP_PREAMBLE
  process.env.ANTIGRAVITY_ACP_PREAMBLE = "off"
})

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true })
  if (previousPreamble === undefined) delete process.env.ANTIGRAVITY_ACP_PREAMBLE
  else process.env.ANTIGRAVITY_ACP_PREAMBLE = previousPreamble
  resetSharedCatalogForTests()
})

describe("defaults for new chats (registry)", () => {
  test("a missing file or a missing defaults object gives the built-in defaults", async () => {
    expect(readAcpDefaults(registryPath)).toEqual({ codeModeEnabled: true, mode: "auto", rememberLast: false })
    fs.writeFileSync(registryPath, JSON.stringify({ version: 1, profiles: [] }))
    expect(readAcpDefaults(registryPath)).toEqual(BUILTIN_ACP_DEFAULTS)
    expect(readProfilesRegistry(registryPath).defaults).toBeUndefined()
  })

  test("invalid stored fields fall back one by one", async () => {
    expect(normalizeAcpDefaults({ codeModeEnabled: "no", mode: "yolo", rememberLast: true })).toEqual({
      codeModeEnabled: true,
      mode: "auto",
      rememberLast: true,
    })
    expect(normalizeAcpDefaults(null)).toEqual(BUILTIN_ACP_DEFAULTS)
    expect(normalizeAcpDefaults([])).toEqual(BUILTIN_ACP_DEFAULTS)
  })

  test("updateAcpDefaults merges, writes, and keeps the profiles and unknown fields", async () => {
    const profile = await addWslProfileToRegistry(registryPath, { name: "Work", distro: "Ubuntu" })
    const raw = JSON.parse(fs.readFileSync(registryPath, "utf8"))
    fs.writeFileSync(registryPath, JSON.stringify({ ...raw, extra: 42 }))

    expect(await updateAcpDefaults(registryPath, { codeModeEnabled: false })).toEqual({
      codeModeEnabled: false,
      mode: "auto",
      rememberLast: false,
    })
    expect(await updateAcpDefaults(registryPath, { mode: "plan", rememberLast: true })).toEqual({
      codeModeEnabled: false,
      mode: "plan",
      rememberLast: true,
    })
    const stored = JSON.parse(fs.readFileSync(registryPath, "utf8"))
    expect(stored.extra).toBe(42)
    expect(stored.profiles.map((p: any) => p.id)).toEqual([profile.id])
    expect(readAcpDefaults(registryPath)).toEqual({ codeModeEnabled: false, mode: "plan", rememberLast: true })
    // No temp files left behind.
    expect(fs.readdirSync(dir)).toEqual(["antigravity-acp-profiles.json"])
  })

  test("updateAcpDefaults creates the file when it is missing", async () => {
    await updateAcpDefaults(registryPath, { mode: "accept-edits" })
    const stored = JSON.parse(fs.readFileSync(registryPath, "utf8"))
    expect(stored.version).toBe(1)
    expect(stored.profiles).toEqual([])
    expect(stored.defaults).toEqual({ codeModeEnabled: true, mode: "accept-edits", rememberLast: false })
  })

  test("invalid changes are rejected and nothing is written", async () => {
    expect(() => validateAcpDefaultsPatch({ mode: "yolo" })).toThrow()
    expect(() => validateAcpDefaultsPatch({ codeModeEnabled: "true" })).toThrow()
    expect(() => validateAcpDefaultsPatch({ rememberLast: 1 })).toThrow()
    expect(() => validateAcpDefaultsPatch({ other: true })).toThrow()
    expect(() => validateAcpDefaultsPatch(null)).toThrow()
    expect(() => validateAcpDefaultsPatch([])).toThrow()
    expect(() => updateAcpDefaults(registryPath, { mode: "yolo" })).toThrow()
    expect(fs.existsSync(registryPath)).toBe(false)
    expect(validateAcpDefaultsPatch({ mode: undefined, rememberLast: true })).toEqual({ rememberLast: true })
  })

  test("a corrupt registry is never overwritten by a settings change", async () => {
    fs.writeFileSync(registryPath, "{ not json")
    await expect(updateAcpDefaults(registryPath, { codeModeEnabled: false })).rejects.toThrow(/not valid JSON/)
    expect(fs.readFileSync(registryPath, "utf8")).toBe("{ not json")
    fs.writeFileSync(registryPath, "[1,2]")
    await expect(updateAcpDefaults(registryPath, { codeModeEnabled: false })).rejects.toThrow(/not a JSON object/)
    expect(fs.readFileSync(registryPath, "utf8")).toBe("[1,2]")
  })

  test("adding and removing profiles keeps the stored defaults", async () => {
    await updateAcpDefaults(registryPath, { codeModeEnabled: false, rememberLast: true })
    const p = await addWslProfileToRegistry(registryPath, { name: "Work", distro: "Ubuntu" })
    expect(readAcpDefaults(registryPath)).toEqual({ codeModeEnabled: false, mode: "auto", rememberLast: true })
    await removeProfileFromRegistry(registryPath, p.id)
    expect(readAcpDefaults(registryPath)).toEqual({ codeModeEnabled: false, mode: "auto", rememberLast: true })
  })

  test("a popover pick becomes the default only when Remember my last choice is on", async () => {
    await rememberAcpChoice(registryPath, { codeModeEnabled: false, mode: "plan" })
    expect(fs.existsSync(registryPath)).toBe(false)
    expect(readAcpDefaults(registryPath)).toEqual(BUILTIN_ACP_DEFAULTS)

    await updateAcpDefaults(registryPath, { rememberLast: true })
    expect(await rememberAcpChoice(registryPath, { codeModeEnabled: false })).toEqual({
      codeModeEnabled: false,
      mode: "auto",
      rememberLast: true,
    })
    expect(await rememberAcpChoice(registryPath, { mode: "default" })).toEqual({
      codeModeEnabled: false,
      mode: "default",
      rememberLast: true,
    })

    await updateAcpDefaults(registryPath, { rememberLast: false })
    await rememberAcpChoice(registryPath, { codeModeEnabled: true, mode: "auto" })
    expect(readAcpDefaults(registryPath)).toEqual({ codeModeEnabled: false, mode: "default", rememberLast: false })
  })

  test("the RPC validates its input", async () => {
    const methods = (AcpRpc as any).methods
    const input = methods.setDefaults.input
    expect(input.additionalProperties).toBe(false)
    expect(input.properties.mode.enum).toEqual(["auto", "accept-edits", "default", "plan"])
    expect(input.properties.codeModeEnabled.type).toBe("boolean")
    expect(input.properties.rememberLast.type).toBe("boolean")
    expect(methods.getDefaults.output.required).toEqual(["codeModeEnabled", "mode", "rememberLast"])
  })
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

const snapshot = { systemText: "", agent: "build", tools: {} }

describe("defaults for new chats (session bridge)", () => {
  test("a new thread starts with the stored defaults; existing threads keep their own", async () => {
    let defaults = { codeModeEnabled: false, mode: "accept-edits" as const }
    const bridge = new SessionBridgeManager(makeMockCtx(), "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
      readDefaults: () => defaults,
    })
    // Before the thread has any state, the popover shows what it will start with.
    expect(bridge.getState("ses-new").codeModeEnabled).toBe(false)
    expect(bridge.getState("ses-new").mode).toBe("accept-edits")

    bridge.updateContextSnapshot("ses-new", snapshot)
    expect(bridge.getState("ses-new").codeModeEnabled).toBe(false)
    expect(bridge.getState("ses-new").mode).toBe("accept-edits")

    defaults = { codeModeEnabled: true, mode: "plan" as any }
    expect(bridge.getState("ses-new").codeModeEnabled).toBe(false)
    expect(bridge.getState("ses-new").mode).toBe("accept-edits")

    bridge.updateContextSnapshot("ses-other", snapshot)
    expect(bridge.getState("ses-other").codeModeEnabled).toBe(true)
    expect(bridge.getState("ses-other").mode).toBe("plan")
  })

  test("without stored defaults, or when reading them fails, OpenCode tools are on and the mode is Auto", async () => {
    const plain = new SessionBridgeManager(makeMockCtx(), "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
    })
    plain.updateContextSnapshot("ses-a", snapshot)
    expect(plain.getState("ses-a")).toMatchObject({ codeModeEnabled: true, mode: "auto" })

    const failing = new SessionBridgeManager(makeMockCtx(), "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
      readDefaults: () => {
        throw new Error("disk gone")
      },
    })
    expect(failing.getState("ses-b")).toMatchObject({ codeModeEnabled: true, mode: "auto" })
    const bogus = new SessionBridgeManager(makeMockCtx(), "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
      readDefaults: () => ({ codeModeEnabled: "yes", mode: "yolo" }) as any,
    })
    expect(bogus.getState("ses-c")).toMatchObject({ codeModeEnabled: true, mode: "auto" })
  })

  test("setting the value a new thread already has from the defaults is a no-op", async () => {
    const bridge = new SessionBridgeManager(makeMockCtx(), "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
      readDefaults: () => ({ codeModeEnabled: false, mode: "auto" }),
    })
    const resets: string[] = []
    ;(bridge as any).resetSession = async (sid: string) => {
      resets.push(sid)
      return bridge.getState(sid)
    }
    await bridge.setCodeMode("ses-x", false)
    expect(resets).toEqual([])
    await bridge.setCodeMode("ses-x", true)
    expect(resets).toEqual(["ses-x"])
    expect(bridge.getState("ses-x").codeModeEnabled).toBe(true)
  })

  test("the bridge reads the registry file through the plugin's reader", async () => {
    await updateAcpDefaults(registryPath, { codeModeEnabled: false, mode: "default" })
    const bridge = new SessionBridgeManager(makeMockCtx(), "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
      readDefaults: () => readAcpDefaults(registryPath),
    })
    bridge.updateContextSnapshot("ses-r", snapshot)
    expect(bridge.getState("ses-r")).toMatchObject({ codeModeEnabled: false, mode: "default" })
  })
})

const mockProc = () =>
  ({
    isClosed: false,
    initialize: async () => ({}),
    authenticate: async () => ({}),
    newSession: async () => ({ sessionId: "acp-x" }),
    resumeSession: async (params: any) => ({ sessionId: params.sessionId }),
    setModel: async () => {},
    setMode: async () => {},
    setConfigOption: async () => {},
    closeSession: async () => {},
    notifyCancel: () => {},
    cancel: async () => {},
    prompt: async () => ({ stopReason: "end_turn" }),
    dispose: async () => {},
  }) as any

describe("unused chats follow the defaults until their settings are locked", () => {
  test("a warmed, unused chat takes a later defaults change; the first real use locks it", async () => {
    let defaults: { codeModeEnabled: boolean; mode: any } = { codeModeEnabled: true, mode: "auto" }
    const bridge = new SessionBridgeManager(makeMockCtx(), "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
      createProc: () => mockProc(),
      readDefaults: () => defaults,
      warmIdleTtlMs: 60_000,
    })
    await bridge.warmSession("ses-w")
    expect(bridge.hasSession("ses-w")).toBe(true)
    defaults = { codeModeEnabled: false, mode: "default" }
    expect(bridge.getState("ses-w")).toMatchObject({ codeModeEnabled: false, mode: "default" })

    // First real request: the thread starts with the current defaults and keeps them.
    bridge.updateContextSnapshot("ses-w", snapshot)
    expect((bridge as any).sessions.get("ses-w")).toMatchObject({
      codeModeEnabled: false,
      mode: "default",
      settingsLocked: true,
    })
    defaults = { codeModeEnabled: true, mode: "plan" }
    expect(bridge.getState("ses-w")).toMatchObject({ codeModeEnabled: false, mode: "default" })
    await bridge.disposeAll()
  })

  test("an explicit pick locks the chat; setCodeMode compares with the current defaults", async () => {
    let defaults: { codeModeEnabled: boolean; mode: any } = { codeModeEnabled: true, mode: "auto" }
    const bridge = new SessionBridgeManager(makeMockCtx(), "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
      readDefaults: () => defaults,
    })
    const resets: string[] = []
    ;(bridge as any).resetSession = async (sid: string) => {
      resets.push(sid)
      return bridge.getState(sid)
    }
    ;(bridge as any).getOrCreateSession("ses-a") // created (e.g. by a warm) under the old defaults
    defaults = { codeModeEnabled: false, mode: "auto" }
    await bridge.setCodeMode("ses-a", false) // already the effective value: no reset
    expect(resets).toEqual([])
    defaults = { codeModeEnabled: true, mode: "plan" }
    expect(bridge.getState("ses-a")).toMatchObject({ codeModeEnabled: false, mode: "auto" })

    ;(bridge as any).getOrCreateSession("ses-b")
    await bridge.setMode("ses-b", "accept-edits")
    defaults = { codeModeEnabled: false, mode: "default" }
    expect(bridge.getState("ses-b")).toMatchObject({ codeModeEnabled: true, mode: "accept-edits" })
  })

  test("one-off generation sessions never follow the defaults", async () => {
    const bridge = new SessionBridgeManager(makeMockCtx(), "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
      readDefaults: () => ({ codeModeEnabled: true, mode: "auto" }),
    })
    const temp = (bridge as any).getOrCreateSession("ses~agy-generate-1")
    expect(temp).toMatchObject({ codeModeEnabled: false, mode: "plan", settingsLocked: true })
    expect(bridge.getState("ses~agy-generate-1")).toMatchObject({ codeModeEnabled: false, mode: "plan" })
  })

  test("a mode name from Object.prototype is not a valid default", async () => {
    const bridge = new SessionBridgeManager(makeMockCtx(), "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
      readDefaults: () => ({ codeModeEnabled: false, mode: "toString" }) as any,
    })
    expect(bridge.getState("ses-p")).toMatchObject({ codeModeEnabled: true, mode: "auto" })
  })
})

describe("registry read-modify-write", () => {
  test("an empty patch writes nothing; null and non-objects are rejected", async () => {
    expect(await updateAcpDefaults(registryPath, {})).toEqual(BUILTIN_ACP_DEFAULTS)
    expect(fs.existsSync(registryPath)).toBe(false)
    expect(() => updateAcpDefaults(registryPath, null)).toThrow()
    expect(() => updateAcpDefaults(registryPath, "mode")).toThrow()
    expect(fs.existsSync(registryPath)).toBe(false)
  })

  test("adding or removing a profile never overwrites a corrupt registry", async () => {
    fs.writeFileSync(registryPath, "{ broken")
    await expect(addWslProfileToRegistry(registryPath, { name: "Work", distro: "Ubuntu" })).rejects.toThrow(/not valid JSON/)
    await expect(removeProfileFromRegistry(registryPath, "antigravity-acp-work")).rejects.toThrow(/not valid JSON/)
    expect(fs.readFileSync(registryPath, "utf8")).toBe("{ broken")
    fs.writeFileSync(registryPath, JSON.stringify({ version: 1, profiles: "nope" }))
    await expect(addWslProfileToRegistry(registryPath, { name: "Work", distro: "Ubuntu" })).rejects.toThrow(/profiles/)
  })

  test("a registry a crash left zeroed or blank is written afresh", async () => {
    fs.writeFileSync(registryPath, Buffer.alloc(256))
    await addWslProfileToRegistry(registryPath, { name: "Work", distro: "Ubuntu" })
    expect(JSON.parse(fs.readFileSync(registryPath, "utf8")).profiles.map((p: any) => p.name)).toEqual(["Work"])
    fs.writeFileSync(registryPath, " \n")
    expect(await updateAcpDefaults(registryPath, { codeModeEnabled: false })).toMatchObject({ codeModeEnabled: false })
    expect(fs.readdirSync(path.dirname(registryPath)).filter((f) => f.endsWith(".tmp"))).toEqual([])
  })

  test("profile changes keep unknown top-level keys, unknown profile fields and the defaults", async () => {
    fs.writeFileSync(
      registryPath,
      JSON.stringify({
        version: 1,
        future: { a: 1 },
        defaults: { codeModeEnabled: false, mode: "plan", rememberLast: true },
        profiles: [{ id: "antigravity-acp-old", name: "Old", runner: { type: "native" }, extra: "kept" }],
      }),
    )
    const added = await addWslProfileToRegistry(registryPath, { name: "Work", distro: "Ubuntu" })
    await expect(addWslProfileToRegistry(registryPath, { name: "Work", distro: "Ubuntu" })).rejects.toThrow(/already exists/)
    let stored = JSON.parse(fs.readFileSync(registryPath, "utf8"))
    expect(stored.future).toEqual({ a: 1 })
    expect(stored.profiles[0].extra).toBe("kept")
    expect(stored.profiles.map((p: any) => p.id)).toEqual(["antigravity-acp-old", added.id])
    expect(await removeProfileFromRegistry(registryPath, added.id)).toBe(true)
    expect(await removeProfileFromRegistry(registryPath, added.id)).toBe(false)
    stored = JSON.parse(fs.readFileSync(registryPath, "utf8"))
    expect(stored.future).toEqual({ a: 1 })
    expect(stored.defaults).toEqual({ codeModeEnabled: false, mode: "plan", rememberLast: true })
    expect(stored.profiles.map((p: any) => p.id)).toEqual(["antigravity-acp-old"])
    expect(fs.readdirSync(dir)).toEqual(["antigravity-acp-profiles.json"])
  })

  test("a stale lock left by a crashed process is taken over; the lock is released after each write", async () => {
    const lockPath = `${registryPath}.lock`
    fs.writeFileSync(lockPath, "99999")
    const old = new Date(Date.now() - 60_000)
    fs.utimesSync(lockPath, old, old)
    await updateAcpDefaults(registryPath, { mode: "plan" })
    expect(fs.existsSync(lockPath)).toBe(false)
    expect(readAcpDefaults(registryPath).mode).toBe("plan")
  })

  test("a lock held by another process makes the write wait without blocking, then fail without writing", async () => {
    const prev = setRegistryLockTimingsForTests({ waitMs: 120, retryMs: 10 })
    try {
      const lockPath = `${registryPath}.lock`
      fs.writeFileSync(lockPath, "12345")
      let ticks = 0
      const timer = setInterval(() => ticks++, 5)
      try {
        await expect(updateAcpDefaults(registryPath, { mode: "plan" })).rejects.toThrow(/busy/)
      } finally {
        clearInterval(timer)
      }
      // The event loop kept running while the write waited for the lock.
      expect(ticks).toBeGreaterThan(3)
      expect(fs.existsSync(registryPath)).toBe(false)
      expect(fs.existsSync(lockPath)).toBe(true)
    } finally {
      setRegistryLockTimingsForTests(prev)
    }
  })

  test("a lock released while waiting is then taken", async () => {
    const prev = setRegistryLockTimingsForTests({ waitMs: 1_000, retryMs: 10 })
    try {
      const lockPath = `${registryPath}.lock`
      fs.writeFileSync(lockPath, "12345")
      setTimeout(() => fs.rmSync(lockPath, { force: true }), 40)
      expect((await updateAcpDefaults(registryPath, { mode: "plan" })).mode).toBe("plan")
      expect(fs.existsSync(lockPath)).toBe(false)
    } finally {
      setRegistryLockTimingsForTests(prev)
    }
  })

  test("overlapping changes in one process run one after another; none is lost", async () => {
    const added = addWslProfileToRegistry(registryPath, { name: "Work", distro: "Ubuntu" })
    await Promise.all([
      updateAcpDefaults(registryPath, { mode: "plan" }),
      updateAcpDefaults(registryPath, { codeModeEnabled: false }),
      updateAcpDefaults(registryPath, { rememberLast: true }),
      added,
    ])
    expect(readAcpDefaults(registryPath)).toEqual({ codeModeEnabled: false, mode: "plan", rememberLast: true })
    expect(readProfilesRegistry(registryPath).profiles.map((p) => p.id)).toEqual([(await added).id])
    // A failed change doesn't stall the ones after it.
    await expect(addWslProfileToRegistry(registryPath, { name: "Work", distro: "Ubuntu" })).rejects.toThrow(/already exists/)
    expect((await updateAcpDefaults(registryPath, { mode: "auto" })).mode).toBe("auto")
  })

  test("only the latest of overlapping picks of one setting passes the gate", async () => {
    const gate = createLatestCallGate<"mode" | "codeModeEnabled">()
    const first = gate.begin("mode")
    const tools = gate.begin("codeModeEnabled")
    const second = gate.begin("mode")
    expect(first()).toBe(false)
    expect(second()).toBe(true)
    expect(tools()).toBe(true)
  })
})
