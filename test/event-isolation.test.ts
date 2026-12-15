import { describe, expect, spyOn, test } from "bun:test"
import { Effect, Stream } from "effect"
import plugin from "../src/index.js"
import { SessionBridgeManager } from "../src/session-bridge.js"

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms))

function memoryStorage(initial: Record<string, unknown> = {}) {
  const data = new Map(Object.entries(initial))
  const removed: string[] = []
  return {
    data,
    removed,
    storage: {
      get: (key: string) => Effect.sync(() => data.get(key)),
      set: (key: string, value: unknown) => Effect.sync(() => void data.set(key, value)),
      remove: (key: string) => Effect.sync(() => {
        removed.push(key)
        data.delete(key)
      }),
    },
  }
}

function bridgeWith(storage: any, profileId = "agy-test") {
  const cwd = process.cwd()
  return new SessionBridgeManager({ storage, session: { get: () => Effect.succeed({ directory: cwd }) } } as any, cwd, undefined, {
    profileId,
    runner: { type: "native", binaryPath: "mock-agy" },
  })
}

describe("deleting a chat that isn't open", () => {
  test("its stored keys and provisional title go, without starting agy", async () => {
    const sid = "ses-cold"
    const keys = ["session", "preamble", "compacted", "owned"].map((k) => `agy-test:${k}:${sid}`)
    const mem = memoryStorage({
      ...Object.fromEntries(keys.map((k) => [k, "acp-1"])),
      [`antigravity-acp:local-title:${sid}`]: "A title",
      "agy-test:session:ses-other": "acp-2",
    })
    const bridge = bridgeWith(mem.storage)
    try {
      expect(bridge.hasSession(sid)).toBe(false)
      await bridge.deleteSession(sid)
      // On Linux the chat's lock is taken first; elsewhere there is none.
      for (const key of keys) expect(mem.data.has(key)).toBe(false)
      expect(mem.data.has(`antigravity-acp:local-title:${sid}`)).toBe(false)
      expect(mem.data.get("agy-test:session:ses-other")).toBe("acp-2")
      // Still nothing in memory: no session entry was created, so no agy was started.
      expect(bridge.hasSession(sid)).toBe(false)
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a failing removal doesn't stop the others", async () => {
    const sid = "ses-cold-2"
    const mem = memoryStorage()
    const storage = {
      ...mem.storage,
      remove: (key: string) => key.includes(":session:") ? Effect.fail(new Error("disk full")) : mem.storage.remove(key),
    }
    const bridge = bridgeWith(storage)
    try {
      await bridge.deleteSession(sid)
      expect(mem.removed).toEqual(expect.arrayContaining([
        `agy-test:preamble:${sid}`, `agy-test:compacted:${sid}`, `agy-test:owned:${sid}`, `antigravity-acp:local-title:${sid}`,
      ]))
    } finally {
      await bridge.disposeAll()
    }
  })
})

describe("OpenCode events", () => {
  test("a handler that throws doesn't stop the next events, and a deleted chat reaches profiles that don't have it open", async () => {
    const hooks = new Map<string, (input: any) => Effect.Effect<void>>()
    const has = spyOn(SessionBridgeManager.prototype, "hasSession").mockImplementation((sid: string) => sid === "ses-open")
    const cancel = spyOn(SessionBridgeManager.prototype, "cancelSteer").mockImplementation(() => {
      throw new Error("boom")
    })
    const deleted: string[] = []
    const del = spyOn(SessionBridgeManager.prototype, "deleteSession").mockImplementation(async (sid: string) => void deleted.push(sid))
    const warnings: string[] = []
    const events = [
      { type: "session.inbox.cancelled", data: { sessionID: "ses-open", inboxID: "msg_a" } },
      { type: "session.deleted", data: { sessionID: "ses-cold" } },
      { type: "session.deleted", data: { sessionID: "ses-open" } },
    ]
    const ctx = {
      options: { profiles: [{ id: "antigravity-acp", runner: { type: "native" } }] },
      location: { directory: process.cwd() },
      storage: {
        get: (key: string) => Effect.succeed(key.endsWith(":model-catalog:v1")
          ? { updatedAt: Date.now(), models: [{ id: "gemini-4-neon", name: "Neon", family: "gemini", defaultAcpModelId: "gemini-4-neon", variants: [] }] }
          : undefined),
        set: () => Effect.void,
        remove: () => Effect.void,
      },
      provider: { transform: () => Effect.void, reload: () => Effect.void },
      aisdk: { hook: () => Effect.void },
      session: { get: () => Effect.succeed({}), hook: (name: string, hook: any) => Effect.sync(() => void hooks.set(name, hook)) },
      agent: { transform: () => Effect.void, reload: () => Effect.void },
      event: { subscribe: () => Stream.fromIterable(events) },
      rpc: { register: () => Effect.succeed({ events: { emit: () => Effect.void } }) },
    }
    const previousConfigDir = process.env.OPENCODE_CONFIG_DIR
    process.env.OPENCODE_CONFIG_DIR = `${process.cwd()}/test/nonexistent-events-config`
    const warn = spyOn(console, "warn").mockImplementation((...args: any[]) => void warnings.push(args.map(String).join(" ")))
    try {
      await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
        yield* plugin.effect(ctx as any) as any
        yield* Effect.promise(() => tick(30))
      })))
      expect(cancel).toHaveBeenCalledTimes(1)
      expect(deleted).toEqual(["ses-cold", "ses-open"])
    } finally {
      has.mockRestore()
      cancel.mockRestore()
      del.mockRestore()
      warn.mockRestore()
      if (previousConfigDir === undefined) delete process.env.OPENCODE_CONFIG_DIR
      else process.env.OPENCODE_CONFIG_DIR = previousConfigDir
    }
  })
})
