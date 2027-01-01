import { afterEach, beforeEach, expect, spyOn, test } from "bun:test"
import { Cause, Effect, Exit, Stream } from "effect"
import plugin from "../src/index.js"
import { resetSharedCatalogForTests, SessionBridgeManager } from "../src/session-bridge.js"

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

const DIR = "D:\\project"
const sessions: Record<string, any> = {
  ses_a: { id: "ses_a", title: "Caller", location: { directory: DIR } },
  ses_x: { id: "ses_x", title: "Unrelated", location: { directory: DIR } },
}

async function withPlugin(body: (tools: Map<string, any>, before: (event: any) => Effect.Effect<void, any>, delivered: any[], after: (event: any) => Effect.Effect<void>) => Promise<void>) {
  const tools = new Map<string, any>()
  const delivered: any[] = []
  let before: ((event: any) => Effect.Effect<void, any>) | undefined
  let after: ((event: any) => Effect.Effect<void>) | undefined
  const editor = { get: (id: string) => tools.get(id), add: (tool: any) => tools.set(tool.name, tool) }
  const ctx = {
    options: { profiles: [{ id: "antigravity-acp", runner: { type: "native" } }] },
    location: { directory: process.cwd() },
    storage: { get: () => Effect.succeed(undefined), set: () => Effect.void },
    provider: { transform: () => Effect.void, reload: () => Effect.void },
    tool: {
      transform: (fn: (editor: any) => void) => Effect.sync(() => fn(editor)),
      hook: (name: string, fn: any) => Effect.sync(() => {
        if (name === "execute.before") before = fn
        if (name === "execute.after") after = fn
        return { dispose: () => Effect.void }
      }),
    },
    aisdk: { hook: () => Effect.void },
    session: {
      get: ({ sessionID }: any) => sessions[sessionID] ? Effect.succeed(sessions[sessionID]) : Effect.fail(new Error("not found")),
      list: () => Effect.succeed({ data: Object.values(sessions) }),
      create: (input: any) => Effect.succeed({ id: "ses_new", title: input.title, location: { directory: DIR } }),
      synthetic: (input: any) => Effect.sync(() => { delivered.push(input) }),
      context: () => Effect.succeed([]),
      hook: () => Effect.void,
    },
    permission: { assert: () => Effect.fail(new Error("The user rejected permission")) },
    agent: { transform: () => Effect.void, reload: () => Effect.void },
    event: { subscribe: () => Stream.empty },
    rpc: { register: () => Effect.succeed({ events: { emit: () => Effect.void } }) },
  }
  const previousConfigDir = process.env.OPENCODE_CONFIG_DIR
  process.env.OPENCODE_CONFIG_DIR = `${process.cwd()}/test/nonexistent-session-link-config`
  try {
    await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
      yield* plugin.effect(ctx as any) as any
      yield* Effect.promise(() => body(tools, before!, delivered, after!))
    })) as any)
  } finally {
    if (previousConfigDir === undefined) delete process.env.OPENCODE_CONFIG_DIR
    else process.env.OPENCODE_CONFIG_DIR = previousConfigDir
  }
}

test("the session tools run through the Effect API, and a refusal is the call's error, not a defect", async () => {
  await withPlugin(async (tools, _before, delivered) => {
    const spawned = await Effect.runPromise(tools.get("session_spawn").execute({ title: "Docs", prompt: "Write them." }, { sessionID: "ses_a" }))
    expect((spawned as any).content).toContain("as your child")
    expect(delivered[0].sessionID).toBe("ses_new")
    const declined = await Effect.runPromiseExit(tools.get("session_send").execute({ to: "ses_x", text: "Hi." }, { sessionID: "ses_a" }))
    expect(Exit.isFailure(declined)).toBe(true)
    if (Exit.isFailure(declined)) {
      expect(Cause.hasDies(declined.cause)).toBe(false)
      expect(String((Cause.squash(declined.cause) as any)?.message)).toContain("rejected")
    }
    expect(delivered).toHaveLength(1)
  })
})

test("OpenCode's own session create is refused with a tool error; other tools run", async () => {
  await withPlugin(async (_tools, before) => {
    const refused = await Effect.runPromiseExit(before({ tool: "opencode_session_create", codemode: true, input: {} }))
    expect(Exit.isFailure(refused)).toBe(true)
    if (Exit.isFailure(refused)) expect(String((Cause.squash(refused.cause) as any)?.message)).toContain("session_spawn")
    expect(Exit.isSuccess(await Effect.runPromiseExit(before({ tool: "read", codemode: false, input: {} })))).toBe(true)
  })
})

test("a tool's answer is kept when it ends: a compaction can hide it from the next request", async () => {
  const kept = spyOn(SessionBridgeManager.prototype, "captureToolResult")
  try {
    await withPlugin(async (_tools, _before, _delivered, after) => {
      const event = { tool: "question", sessionID: "ses_a", id: "call-1", status: "completed", result: { output: "yes" } }
      await Effect.runPromise(after(event))
      expect(kept.mock.calls).toEqual([["ses_a", event]])
    })
  } finally {
    kept.mockRestore()
  }
})
