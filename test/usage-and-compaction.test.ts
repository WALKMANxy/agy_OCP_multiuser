import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { Effect, Stream } from "effect"
import { DEFAULT_AGY_AUTO_COMPACT_WINDOW, agyAutoCompactThreshold, applyAutoCompactOverride } from "../src/acp-client.js"
import plugin from "../src/index.js"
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
  // Counters recorded from agy 1.5.24 (gemini-4-hydrogen-low): inputTokens is uncached.
  test("cold turn: all input uncached", async () => {
    const usage = await finishUsage(11_032, { inputTokens: 11_030, outputTokens: 2, totalTokens: 11_032 })
    expect(usage.inputTokens).toEqual({ total: 11_030, noCache: 11_030, cacheRead: undefined, cacheWrite: undefined })
    expect(usage.outputTokens.total).toBe(2)
    expect(usage.raw.contextUsed).toBe(11_032)
  })

  test("warm turn: agy's uncached and cached counters are kept as reported", async () => {
    const usage = await finishUsage(11_114, {
      inputTokens: 2_131,
      cachedReadTokens: 8_981,
      outputTokens: 2,
      totalTokens: 11_114,
    })
    expect(usage.inputTokens.total).toBe(11_112)
    expect(usage.inputTokens.noCache).toBe(2_131)
    expect(usage.inputTokens.cacheRead).toBe(8_981)
    expect(usage.raw.inputTokens).toBe(2_131)
    expect(usage.raw.contextUsed).toBe(11_114)
  })

  test("multi-round turn reports agy's context size, split in its cached:uncached ratio", async () => {
    const usage = await finishUsage(60_000, {
      inputTokens: 10_000,
      cachedReadTokens: 290_000,
      cachedWriteTokens: 5_000,
      outputTokens: 4_000,
      thoughtTokens: 1_000,
      totalTokens: 309_000,
    })
    // The summed 305k input would read as a context five times too large: OpenCode gets
    // the 60k context, scaled from agy's counters (integers summing to it). The output is in
    // those 60k, and OpenCode adds it to the input: the input is what is left.
    const { total, noCache, cacheRead, cacheWrite } = usage.inputTokens
    expect(total).toBe(56_000)
    expect(cacheRead).toBe(53_245)
    expect(cacheWrite).toBe(918)
    expect(noCache).toBe(1_837)
    expect(noCache + cacheRead + cacheWrite + usage.outputTokens.total).toBe(60_000)
    expect(usage.outputTokens.total).toBe(4_000)
    expect(usage.outputTokens.text).toBe(3_000)
    // The raw per-turn counters stay for reference.
    expect(usage.raw).toMatchObject({
      inputTokens: 10_000,
      cachedReadTokens: 290_000,
      cachedWriteTokens: 5_000,
      contextUsed: 60_000,
    })
  })

  test("a payload whose total only adds up with cache inside input is read that way", async () => {
    const usage = await finishUsage(1_200, { inputTokens: 1_000, cachedReadTokens: 300, outputTokens: 200, totalTokens: 1_200 })
    expect(usage.inputTokens.total).toBe(1_000)
    expect(usage.inputTokens.noCache).toBe(700)
    expect(usage.inputTokens.cacheRead).toBe(300)
  })
})

describe("agy auto-compaction threshold", () => {
  test("defaults to just above OpenCode's trigger for a 500k window, without touching WSLENV", () => {
    const env = applyAutoCompactOverride({ PATH: "x" }, { type: "native" })
    expect(DEFAULT_AGY_AUTO_COMPACT_WINDOW).toBe(500_000)
    // OpenCode compacts a 500k window at 425k (500k - 15%); agy only past that.
    expect(env.AGY_CLI_AUTO_COMPACT_OVERRIDE).toBe("450000")
    expect(env.WSLENV).toBeUndefined()
  })

  test("agy compacts between OpenCode's trigger and the window, for every window size", () => {
    for (const window of [20_000, 32_000, 100_000, 200_000, 500_000, 1_048_576]) {
      const trigger = window >= 32_000 ? window - Math.max(window * 0.15, 16_000) : window * 0.85
      const threshold = agyAutoCompactThreshold(window)
      expect(threshold).toBeGreaterThan(trigger)
      expect(threshold).toBeLessThanOrEqual(window)
    }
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
    ).toBe("270000")
  })

  test("models report the profile's window as their context limit", async () => {
    const models = [{ id: "gemini-4-neon", name: "Neon", family: "gemini", defaultAcpModelId: "gemini-4-neon", variants: [] }]
    const added = new Map<string, any[]>()
    const ctx = {
      options: { profiles: [
        { id: "antigravity-acp", runner: { type: "native" } },
        { id: "antigravity-acp-tight", runner: { type: "native" }, autoCompactWindow: 250_000 },
      ] },
      location: { directory: process.cwd() },
      storage: {
        get: (key: string) => Effect.succeed(key.endsWith(":model-catalog:v1") ? { updatedAt: Date.now(), models } : undefined),
        set: () => Effect.void,
      },
      provider: {
        transform: (fn: (editor: any) => void) => Effect.sync(() => fn({
          get: () => undefined, remove: () => {}, add: (entry: any) => added.set(entry.info.id, entry.models),
        })),
        reload: () => Effect.void,
      },
      aisdk: { hook: () => Effect.void },
      session: { get: () => Effect.succeed({}), hook: () => Effect.void },
      agent: { transform: () => Effect.void, reload: () => Effect.void },
      event: { subscribe: () => Stream.empty },
      rpc: { register: () => Effect.succeed({ events: { emit: () => Effect.void } }) },
    }
    const previousConfigDir = process.env.OPENCODE_CONFIG_DIR
    process.env.OPENCODE_CONFIG_DIR = path.join(os.tmpdir(), "agy-limit-test-missing")
    try {
      await Effect.runPromise(Effect.scoped(plugin.effect(ctx as any) as any))
    } finally {
      if (previousConfigDir === undefined) delete process.env.OPENCODE_CONFIG_DIR
      else process.env.OPENCODE_CONFIG_DIR = previousConfigDir
    }
    expect(added.get("antigravity-acp")?.[0]?.limit?.context).toBe(500_000)
    expect(added.get("antigravity-acp-tight")?.[0]?.limit?.context).toBe(250_000)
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

describe("context-size fallback", () => {
  test("cache-only usage with zero cache reads falls back to the context size", async () => {
    const usage = await finishUsage(5_000, { cachedReadTokens: 0, outputTokens: 10 })
    expect(usage.inputTokens).toEqual({ total: 4_990, noCache: 4_990, cacheRead: 0, cacheWrite: undefined })
    expect(usage.raw).toMatchObject({ cachedReadTokens: 0, contextUsed: 5_000 })
  })

  test("cache-only usage keeps the split within the context", async () => {
    const within = await finishUsage(5_000, { cachedReadTokens: 3_000, cachedWriteTokens: 500 })
    expect(within.inputTokens).toEqual({ total: 5_000, noCache: 1_500, cacheRead: 3_000, cacheWrite: 500 })
    // Summed cache reads beyond the context are bounded by it; raw keeps them.
    const beyond = await finishUsage(5_000, { cachedReadTokens: 40_000, cachedWriteTokens: 500 })
    expect(beyond.inputTokens).toEqual({ total: 5_000, noCache: 0, cacheRead: 5_000, cacheWrite: 0 })
    expect(beyond.raw.cachedReadTokens).toBe(40_000)
  })
})
