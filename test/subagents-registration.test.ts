import { afterEach, beforeEach, expect, test } from "bun:test"
import { Effect, Stream } from "effect"
import plugin from "../src/index.js"
import { resetSharedCatalogForTests } from "../src/session-bridge.js"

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

async function withTools(existing: Map<string, any>, list: (query: any) => Effect.Effect<any, unknown>, body: () => Promise<void>) {
  const editor = { get: (id: string) => existing.get(id), add: (tool: any) => existing.set(tool.name, tool) }
  const ctx = {
    options: { profiles: [{ id: "antigravity-acp", runner: { type: "native" } }] },
    location: { directory: process.cwd() },
    storage: { get: () => Effect.succeed(undefined), set: () => Effect.void },
    provider: { transform: () => Effect.void, reload: () => Effect.void },
    tool: { transform: (fn: (editor: any) => void) => Effect.sync(() => fn(editor)) },
    aisdk: { hook: () => Effect.void },
    session: { get: () => Effect.succeed({}), list, hook: () => Effect.void },
    agent: { transform: () => Effect.void, reload: () => Effect.void },
    event: { subscribe: () => Stream.empty },
    rpc: { register: () => Effect.succeed({ events: { emit: () => Effect.void } }) },
  }
  const previousConfigDir = process.env.OPENCODE_CONFIG_DIR
  process.env.OPENCODE_CONFIG_DIR = `${process.cwd()}/test/nonexistent-subagents-config`
  try {
    await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
      yield* plugin.effect(ctx as any) as any
      yield* Effect.promise(body)
    })) as any)
  } finally {
    if (previousConfigDir === undefined) delete process.env.OPENCODE_CONFIG_DIR
    else process.env.OPENCODE_CONFIG_DIR = previousConfigDir
  }
}

test("registers the subagents tool, listing the calling chat's children", async () => {
  const tools = new Map<string, any>()
  const asked: any[] = []
  const list = (query: any) => Effect.sync(() => {
    asked.push(query)
    return { data: [{ id: "ses_child", title: "Review BMW", agent: "general", time: { created: Date.now() - 5000, busy: Date.now() - 5000 } }], cursor: {} }
  })
  await withTools(tools, list, async () => {
    const result = await Effect.runPromise(tools.get("subagents").execute({}, { sessionID: "ses_parent" }))
    expect(asked[0]).toMatchObject({ parentID: "ses_parent" })
    expect((result as any).content).toContain("[running] Review BMW")
  })
})

test("a failing session list is reported, and another plugin's subagents tool is kept", async () => {
  const theirs = { name: "subagents" }
  const tools = new Map<string, any>([["subagents", theirs]])
  await withTools(tools, () => Effect.fail(new Error("offline")), async () => {
    expect(tools.get("subagents")).toBe(theirs)
  })
  const mine = new Map<string, any>()
  await withTools(mine, () => Effect.fail(new Error("offline")), async () => {
    const result = await Effect.runPromise(mine.get("subagents").execute({}, { sessionID: "ses_parent" }))
    expect((result as any).content).toContain("Couldn't list this chat's subagents")
  })
})
