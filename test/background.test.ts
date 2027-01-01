import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { QUIET_TEXT } from "../src/session-bridge.js"
import { resetSharedCatalogForTests } from "../src/session-bridge.js"
const WAKE = "Antigravity reported on background work. Its follow-up is below."

import { ACP, SID, chunk, command, commandEnd, commandRows, finishes, makeHost, reply, step, texts, tick, user } from "./session-host-helpers.js"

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

describe("/bg: move a hung command out of the way", () => {
  test("agy stops waiting for the command, which keeps running; the turn ends at once; agy's follow-up wakes the chat", async () => {
    const { bridge, prompts, cancels, update, wakes } = makeHost({ wakeDelayMs: 5 })
    try {
      const turn = await step(bridge, [user("run the tests", "msg_u1")])
      update(chunk("Running the tests."))
      update(command("c1", "npm test"))
      // agy waits for it with a timer of its own.
      update({ sessionUpdate: "tool_call", toolCallId: "t1", name: "schedule", kind: "other", status: "in_progress", rawInput: { DurationSeconds: 60 } })
      expect(bridge.steerSession(SID, "msg_g1", "/bg")).toBe(true)
      await turn.done
      expect(turn.parts.filter((p) => p.type === "tool-result").map((p) => [p.result.status, p.isError])).toEqual([["background", false], ["left", false]])
      expect(cancels).toEqual([])
      expect(prompts.map((p) => p.text)[1]).toContain("moved this command to the background: `npm test`")
      expect(finishes(turn.parts)).toEqual(["background"])
      expect(texts(turn.parts).at(-1)).toMatch(/^Moved to the background: `npm test` \(\d+s\)\. Antigravity no longer waits for it/)
      const card = turn.parts.find((p) => p.type === "tool-result")
      expect(card?.result?.status).toBe("background")
      expect(commandRows(bridge)).toEqual(["$ npm test | Running in the background"])
      expect(bridge.getState(SID).busy).toBe(false)
      // agy is free now: what it says next (its acknowledgement, its own follow-up work) is shown.
      update(chunk("OK, not waiting."))
      await tick(20)
      expect(wakes).toHaveLength(1)
      const woken = await step(bridge, [user("run the tests", "msg_u1"), reply("Running the tests."), user(WAKE, "msg_w1")])
      await woken.done
      expect(texts(woken.parts)).toEqual(["OK, not waiting."])
      update(commandEnd("c1", "npm test"))
      update(chunk("The tests passed."))
      await tick(20)
      expect(wakes).toHaveLength(2)
      // OpenCode delivers the /bg message afterwards: nothing more to show, nothing for agy.
      const delivered = await step(bridge, [user("run the tests", "msg_u1"), reply("Running the tests."), user("/bg", "msg_g1")])
      await delivered.done
      expect(texts(delivered.parts)).toEqual([QUIET_TEXT])
      expect(prompts).toHaveLength(2)
    } finally {
      await bridge.disposeAll()
    }
  })

  test("nothing waited on: the reply says so and the turn goes on", async () => {
    const { bridge, prompts, update } = makeHost()
    try {
      const turn = await step(bridge, [user("think", "msg_u1")])
      expect(bridge.steerSession(SID, "msg_g1", "/bg")).toBe(true)
      update(chunk("Done thinking."))
      prompts[0].resolve({ stopReason: "end_turn" })
      await turn.done
      expect(prompts).toHaveLength(1)
      expect(texts(turn.parts)).toEqual([
        "Antigravity isn't waiting on a command right now, so there's nothing to move to the background.",
        "Done thinking.",
      ])
      expect(finishes(turn.parts)).toEqual(["end_turn"])
    } finally {
      await bridge.disposeAll()
    }
  })
})

describe("watchdog", () => {
  test("a silent turn gets one notice naming what runs; nothing is stopped; agy speaking again allows the next", async () => {
    const { bridge, prompts, cancels, update } = makeHost({ silenceNoticeMs: 40 })
    try {
      const turn = await step(bridge, [user("run the tests", "msg_u1")])
      update(chunk("Running."))
      update(command("c1", "npm test"))
      await tick(120)
      const notices = () => texts(turn.parts).filter((t) => t.startsWith("No output from Antigravity"))
      expect(notices()).toHaveLength(1)
      expect(notices()[0]).toContain("`npm test`")
      expect(notices()[0]).toContain("Nothing was stopped.")
      expect(notices()[0]).toContain("/btw")
      expect(notices()[0]).toContain("/bg")
      expect(cancels).toEqual([])
      expect(bridge.getState(SID).busy).toBe(true)
      update(chunk("Still going."))
      await tick(120)
      expect(notices()).toHaveLength(2)
      prompts[0].resolve({ stopReason: "end_turn" })
      await turn.done
      expect(finishes(turn.parts)).toEqual(["end_turn"])
      const note = turn.parts.find((p) => p.type === "text-start" && p.providerMetadata?.["antigravity-acp"]?.pluginNote)
      expect(note).toBeDefined()
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a turn waiting on an approval is not silent", async () => {
    let approve!: () => void
    const { bridge, prompts, permission } = makeHost({ silenceNoticeMs: 30 })
    try {
      // Ask mode: the approval goes to OpenCode and waits for the user.
      await bridge.setMode(SID, "default")
      const { Effect } = await import("effect")
      ;(bridge as any).ctx.permission.assert = () => Effect.promise(() => new Promise<void>((resolve) => (approve = resolve)))
      const turn = await step(bridge, [user("delete build", "msg_u1")])
      const asked = permission({ sessionId: ACP, toolCall: { name: "run_command", kind: "execute", title: "rm -rf build" }, options: [{ optionId: "allow", kind: "allow_once" }] })
      await tick(100)
      expect(texts(turn.parts).filter((t) => t.startsWith("No output from Antigravity"))).toEqual([])
      approve()
      await asked
      prompts[0].resolve({ stopReason: "end_turn" })
      await turn.done
    } finally {
      await bridge.disposeAll()
    }
  })
})
