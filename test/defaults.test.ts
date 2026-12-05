import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { Effect } from "effect"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import {
  BUILTIN_ACP_DEFAULTS,
  addWslProfileToRegistry,
  normalizeAcpDefaults,
  readAcpDefaults,
  readProfilesRegistry,
  rememberAcpChoice,
  removeProfileFromRegistry,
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
  test("a missing file or a missing defaults object gives the built-in defaults", () => {
    expect(readAcpDefaults(registryPath)).toEqual({ codeModeEnabled: true, mode: "auto", rememberLast: false })
    fs.writeFileSync(registryPath, JSON.stringify({ version: 1, profiles: [] }))
    expect(readAcpDefaults(registryPath)).toEqual(BUILTIN_ACP_DEFAULTS)
    expect(readProfilesRegistry(registryPath).defaults).toBeUndefined()
  })

  test("invalid stored fields fall back one by one", () => {
    expect(normalizeAcpDefaults({ codeModeEnabled: "no", mode: "yolo", rememberLast: true })).toEqual({
      codeModeEnabled: true,
      mode: "auto",
      rememberLast: true,
    })
    expect(normalizeAcpDefaults(null)).toEqual(BUILTIN_ACP_DEFAULTS)
    expect(normalizeAcpDefaults([])).toEqual(BUILTIN_ACP_DEFAULTS)
  })

  test("updateAcpDefaults merges, writes, and keeps the profiles and unknown fields", () => {
    const profile = addWslProfileToRegistry(registryPath, { name: "Work", distro: "Ubuntu" })
    const raw = JSON.parse(fs.readFileSync(registryPath, "utf8"))
    fs.writeFileSync(registryPath, JSON.stringify({ ...raw, extra: 42 }))

    expect(updateAcpDefaults(registryPath, { codeModeEnabled: false })).toEqual({
      codeModeEnabled: false,
      mode: "auto",
      rememberLast: false,
    })
    expect(updateAcpDefaults(registryPath, { mode: "plan", rememberLast: true })).toEqual({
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

  test("updateAcpDefaults creates the file when it is missing", () => {
    updateAcpDefaults(registryPath, { mode: "accept-edits" })
    const stored = JSON.parse(fs.readFileSync(registryPath, "utf8"))
    expect(stored.version).toBe(1)
    expect(stored.profiles).toEqual([])
    expect(stored.defaults).toEqual({ codeModeEnabled: true, mode: "accept-edits", rememberLast: false })
  })

  test("invalid changes are rejected and nothing is written", () => {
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

  test("a corrupt registry is never overwritten by a settings change", () => {
    fs.writeFileSync(registryPath, "{ not json")
    expect(() => updateAcpDefaults(registryPath, { codeModeEnabled: false })).toThrow(/not valid JSON/)
    expect(fs.readFileSync(registryPath, "utf8")).toBe("{ not json")
    fs.writeFileSync(registryPath, "[1,2]")
    expect(() => updateAcpDefaults(registryPath, { codeModeEnabled: false })).toThrow(/not a JSON object/)
    expect(fs.readFileSync(registryPath, "utf8")).toBe("[1,2]")
  })

  test("adding and removing profiles keeps the stored defaults", () => {
    updateAcpDefaults(registryPath, { codeModeEnabled: false, rememberLast: true })
    const p = addWslProfileToRegistry(registryPath, { name: "Work", distro: "Ubuntu" })
    expect(readAcpDefaults(registryPath)).toEqual({ codeModeEnabled: false, mode: "auto", rememberLast: true })
    removeProfileFromRegistry(registryPath, p.id)
    expect(readAcpDefaults(registryPath)).toEqual({ codeModeEnabled: false, mode: "auto", rememberLast: true })
  })

  test("a popover pick becomes the default only when Remember my last choice is on", () => {
    rememberAcpChoice(registryPath, { codeModeEnabled: false, mode: "plan" })
    expect(fs.existsSync(registryPath)).toBe(false)
    expect(readAcpDefaults(registryPath)).toEqual(BUILTIN_ACP_DEFAULTS)

    updateAcpDefaults(registryPath, { rememberLast: true })
    expect(rememberAcpChoice(registryPath, { codeModeEnabled: false })).toEqual({
      codeModeEnabled: false,
      mode: "auto",
      rememberLast: true,
    })
    expect(rememberAcpChoice(registryPath, { mode: "default" })).toEqual({
      codeModeEnabled: false,
      mode: "default",
      rememberLast: true,
    })

    updateAcpDefaults(registryPath, { rememberLast: false })
    rememberAcpChoice(registryPath, { codeModeEnabled: true, mode: "auto" })
    expect(readAcpDefaults(registryPath)).toEqual({ codeModeEnabled: false, mode: "default", rememberLast: false })
  })

  test("the RPC validates its input", () => {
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
  test("a new thread starts with the stored defaults; existing threads keep their own", () => {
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

  test("without stored defaults, or when reading them fails, OpenCode tools are on and the mode is Auto", () => {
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

  test("the bridge reads the registry file through the plugin's reader", () => {
    updateAcpDefaults(registryPath, { codeModeEnabled: false, mode: "default" })
    const bridge = new SessionBridgeManager(makeMockCtx(), "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
      readDefaults: () => readAcpDefaults(registryPath),
    })
    bridge.updateContextSnapshot("ses-r", snapshot)
    expect(bridge.getState("ses-r")).toMatchObject({ codeModeEnabled: false, mode: "default" })
  })
})
