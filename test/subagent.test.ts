import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { agyErrorNotice } from "../src/history-sanitizer.js"
import { resetSharedCatalogForTests } from "../src/session-bridge.js"
import { ACP, SID, chunk, command, commandEnd, finishes, makeHost, reply, step, texts, tick, user } from "./session-host-helpers.js"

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

/** A host whose chat OpenCode reports as a subagent's (it has a parent session). */
function subagentHost(options: Record<string, unknown> = {}) {
  const host = makeHost({ wakeDelayMs: 10, ...options })
  const ctx = (host.bridge as any).ctx
  ctx.session = { ...ctx.session, get: () => Effect.succeed({ parentID: "ses-parent", location: { directory: "/tmp/acp-test-dir" } }) }
  return host
}

const errors = (parts: any[]) => parts.filter((p) => p.type === "error").map((p) => p.error.message)

describe("a subagent's chat (OpenCode gave it a parent)", () => {
  test("agy ending its prompt while its tests run doesn't end the turn: the report comes in the same reply", async () => {
    const { bridge, prompts, update, wakes } = subagentHost()
    try {
      const turn = await step(bridge, [user("run the suite", "msg_u1")])
      update(command("c1", "bash test.sh fe"))
      update(chunk("Waiting for the suite to finish."))
      prompts[0].resolve({ stopReason: "end_turn" })
      await tick(40)
      // Ended here, the parent would take the subagent as finished while its tests still run.
      expect(finishes(turn.parts)).toEqual([])
      expect(bridge.getState(SID).busy).toBe(true)
      update(commandEnd("c1", "bash test.sh fe"))
      update(chunk(" All 325 suites passed."))
      await turn.done
      expect(texts(turn.parts).join("")).toContain("All 325 suites passed.")
      expect(finishes(turn.parts)).toEqual(["end_turn"])
      await tick(40)
      expect(wakes).toEqual([])
      expect(prompts).toHaveLength(1)
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a daemon it started doesn't hold the turn open", async () => {
    const { bridge, prompts, update } = subagentHost()
    try {
      const turn = await step(bridge, [user("start the server", "msg_u1")])
      update(command("c1", "npm run dev", { IsDaemon: true }))
      prompts[0].resolve({ stopReason: "end_turn" })
      await turn.done
      expect(finishes(turn.parts)).toEqual(["end_turn"])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("Stop cancels agy's work, commands included, instead of sparing them", async () => {
    const { bridge, prompts, cancels, update } = subagentHost()
    try {
      const first = await step(bridge, [user("start the server", "msg_u1")])
      update(command("c1", "npm run dev", { IsDaemon: true }))
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done
      const second = await step(bridge, [user("start the server", "msg_u1"), reply("started"), user("now run the tests", "msg_u2")])
      update(command("c2", "npm test"))
      await bridge.handleInterrupt(SID, "Interrupted by user", "cancelled")
      await second.done
      expect(cancels).toEqual([ACP])
      // No quiet "the user pressed Stop" prompt asking agy to leave commands running.
      expect(prompts).toHaveLength(2)
    } finally {
      await bridge.disposeAll()
    }
  })

  test("Stop during a held turn cancels the commands it waits for", async () => {
    const { bridge, prompts, cancels, update } = subagentHost()
    try {
      const turn = await step(bridge, [user("run the suite", "msg_u1")])
      update(command("c1", "bash test.sh fe"))
      prompts[0].resolve({ stopReason: "end_turn" })
      await tick(40)
      await bridge.handleInterrupt(SID, "Interrupted by user", "cancelled")
      await turn.done
      expect(cancels).toEqual([ACP])
      expect(errors(turn.parts)).toEqual(["Interrupted by user"])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("agy speaking after the turn ended doesn't wake it; it opens the reply to the parent's next message", async () => {
    const { bridge, prompts, update, wakes } = subagentHost()
    try {
      const turn = await step(bridge, [user("start the server", "msg_u1")])
      update(command("c1", "npm run dev", { IsDaemon: true }))
      prompts[0].resolve({ stopReason: "end_turn" })
      await turn.done
      update(commandEnd("c1", "npm run dev"))
      update(chunk("The dev server exited."))
      await tick(60)
      expect(wakes).toEqual([])
      const next = await step(bridge, [user("start the server", "msg_u1"), reply("started"), user("status?", "msg_u2")])
      update(chunk("It stopped."))
      prompts[1].resolve({ stopReason: "end_turn" })
      await next.done
      expect(texts(next.parts)).toEqual(["The dev server exited.", "It stopped."])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a chat with no parent still ends its turn at once and is woken later, as before", async () => {
    const { bridge, prompts, update, wakes } = makeHost({ wakeDelayMs: 10 })
    try {
      const turn = await step(bridge, [user("run the suite", "msg_u1")])
      update(command("c1", "bash test.sh fe"))
      prompts[0].resolve({ stopReason: "end_turn" })
      await turn.done
      expect(finishes(turn.parts)).toEqual(["end_turn"])
      update(commandEnd("c1", "bash test.sh fe"))
      update(chunk("All passed."))
      await tick(40)
      expect(wakes).toHaveLength(1)
    } finally {
      await bridge.disposeAll()
    }
  })
})

describe("an agy error notice as the whole reply", () => {
  for (const subagent of [true, false]) {
    test(`ends the turn as an error, and agy's prompt is cancelled (${subagent ? "subagent" : "normal chat"})`, async () => {
      const { bridge, prompts, notifyCancels, update } = subagent ? subagentHost() : makeHost()
      try {
        const turn = await step(bridge, [user("go", "msg_u1")])
        update(chunk("\n⚠ agent executor error: generating and executing: unknown model key MODEL_PLACEHOLDER_M533: model not found\n"))
        prompts[0].resolve({ stopReason: "end_turn" })
        await turn.done
        expect(errors(turn.parts)).toEqual(["Antigravity: agent executor error: generating and executing: unknown model key MODEL_PLACEHOLDER_M533: model not found"])
        expect(finishes(turn.parts)).toEqual([])
        expect(notifyCancels).toEqual([ACP])
      } finally {
        await bridge.disposeAll()
      }
    })
  }

  test("only a single ⚠ line standing as the whole reply counts", () => {
    expect(agyErrorNotice("\n⚠ NOT_FOUND (code 404): Requested entity was not found.\n")).toBe("Antigravity: NOT_FOUND (code 404): Requested entity was not found.")
    expect(agyErrorNotice("Done. The log said:\n⚠ NOT_FOUND (code 404)")).toBeUndefined()
    expect(agyErrorNotice("All good ⚠ none")).toBeUndefined()
    expect(agyErrorNotice(undefined)).toBeUndefined()
  })
})
