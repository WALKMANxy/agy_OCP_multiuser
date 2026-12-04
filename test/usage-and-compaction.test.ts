import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { DEFAULT_AGY_AUTO_COMPACT_WINDOW, applyAutoCompactOverride } from "../src/acp-client.js"
import { resolveEffectiveProfiles } from "../src/profiles.js"
import { SessionBridgeManager, resetSharedCatalogForTests } from "../src/session-bridge.js"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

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

async function finishUsage(used: number, usage: Record<string, number>) {
  const bridge = new SessionBridgeManager(makeMockCtx(), "/tmp/acp-test-dir", undefined, {
    discoverModels: async () => [],
    createProc: ({ onUpdate }: any) =>
      ({
        isClosed: false,
        initialize: async () => ({}),
        authenticate: async () => ({}),
        newSession: async () => ({ sessionId: "acp-usage" }),
        resumeSession: async (params: any) => ({ sessionId: params.sessionId }),
        setModel: async () => {},
        setMode: async () => {},
        setConfigOption: async () => {},
        closeSession: async () => {},
        notifyCancel: () => {},
        cancel: async () => {},
        prompt: async (sid: string) => {
          onUpdate?.(sid, { sessionUpdate: "usage_update", used })
          return { stopReason: "end_turn", usage }
        },
        dispose: async () => {},
      }) as any,
  })
  const res = await bridge.createLanguageModel("gemini-4-neon").doStream({
    prompt: [{ role: "user", content: [{ type: "text", text: "go" }] }],
    headers: { "x-opencode-session-id": `ses-usage-${used}` },
  } as any)
  const reader = res.stream.getReader()
  let finish: any
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (value.type === "finish") finish = value
  }
  await bridge.disposeAll()
  return finish.usage
}

describe("turn usage", () => {
  test("a multi-call turn reports agy's context size, not the summed prompt input", async () => {
    // Five tool rounds over a ~60k context: the prompt usage sums all of them.
    const usage = await finishUsage(60_000, {
      inputTokens: 300_000,
      cachedReadTokens: 290_000,
      cachedWriteTokens: 5_000,
      outputTokens: 4_000,
      thoughtTokens: 1_000,
    })
    expect(usage.inputTokens.total).toBe(60_000)
    expect(usage.inputTokens.cacheRead).toBe(58_000)
    expect(usage.inputTokens.cacheWrite).toBe(1_000)
    expect(usage.inputTokens.noCache).toBe(1_000)
    // Output is real work done in the turn and stays as reported.
    expect(usage.outputTokens.total).toBe(4_000)
  })

  test("a single-call turn keeps the exact prompt usage", async () => {
    const usage = await finishUsage(1_200, { inputTokens: 1_000, cachedReadTokens: 300, outputTokens: 200 })
    expect(usage.inputTokens.total).toBe(1_000)
    expect(usage.inputTokens.cacheRead).toBe(300)
  })
})

describe("agy auto-compaction threshold", () => {
  test("defaults to 500k for native runners without touching WSLENV", () => {
    const env = applyAutoCompactOverride({ PATH: "x" }, { type: "native" })
    expect(env.AGY_CLI_AUTO_COMPACT_OVERRIDE).toBe(String(DEFAULT_AGY_AUTO_COMPACT_WINDOW))
    expect(DEFAULT_AGY_AUTO_COMPACT_WINDOW).toBe(500_000)
    expect(env.WSLENV).toBeUndefined()
  })

  test("is forwarded into WSL once, keeping existing WSLENV entries", () => {
    const env = applyAutoCompactOverride({ WSLENV: "USERPROFILE/p:FOO" }, { type: "wsl", distro: "Ubuntu" })
    expect(env.WSLENV).toBe("USERPROFILE/p:FOO:AGY_CLI_AUTO_COMPACT_OVERRIDE")
    const again = applyAutoCompactOverride({ ...env }, { type: "wsl", distro: "Ubuntu" })
    expect(again.WSLENV).toBe("USERPROFILE/p:FOO:AGY_CLI_AUTO_COMPACT_OVERRIDE")
  })

  test("a value set by the user wins; a per-profile value applies otherwise", () => {
    expect(applyAutoCompactOverride({ AGY_CLI_AUTO_COMPACT_OVERRIDE: "80%" }, { type: "native" }).AGY_CLI_AUTO_COMPACT_OVERRIDE).toBe("80%")
    expect(
      applyAutoCompactOverride({}, { type: "native", autoCompactWindow: 300_000 }).AGY_CLI_AUTO_COMPACT_OVERRIDE,
    ).toBe("300000")
  })

  test("opencode.jsonc profiles can set autoCompactWindow", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-profiles-"))
    try {
      const { profiles } = resolveEffectiveProfiles({
        registryPath: path.join(dir, "missing.json"),
        optionProfiles: [{ id: "antigravity-acp-tight", name: "Tight", runner: { type: "native" }, autoCompactWindow: 250_000 }],
      })
      expect(profiles.find((p) => p.id === "antigravity-acp-tight")?.runner.autoCompactWindow).toBe(250_000)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
