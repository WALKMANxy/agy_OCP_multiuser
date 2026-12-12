import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { resetSharedCatalogForTests } from "../src/session-bridge.js"
import { ACP, SID, chunk, command, commandEnd, commandRows, finishes, makeHost, reply, step, texts, tick, user } from "./session-host-helpers.js"

const WAKE = "Antigravity reported on background work. Its follow-up is below."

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

/** Resolves with the turn's parts, or "hung" if it doesn't end within `ms`. */
const within = (turn: { done: Promise<any[]> }, ms: number) =>
  Promise.race([turn.done, new Promise<"hung">((resolve) => setTimeout(() => resolve("hung"), ms))])

describe("commands agy starts with no turn attached", () => {
  test("run in the background: Stop in a later turn neither cancels nor asks agy to kill them", async () => {
    const { bridge, prompts, cancels, update } = makeHost({ wakeDelayMs: 10_000 })
    try {
      const first = await step(bridge, [user("start", "msg_u1")])
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done
      // agy's own run (no turn) starts a watcher.
      update(command("c9", "npm run watch"))
      expect(commandRows(bridge)).toEqual(["$ npm run watch | Running in the background"])
      const second = await step(bridge, [user("start", "msg_u1"), reply("ok"), user("run the tests", "msg_u2")])
      update(command("c2", "npm test"))
      await bridge.handleInterrupt(SID, "Interrupted by user", "cancelled")
      await second.done
      expect(cancels).toEqual([])
      const stop = prompts.at(-1)!.text
      expect(stop).toContain("Kill the command this answer was waiting for with manage_task: `npm test`")
      expect(stop).toContain("Leave these background commands running, do not kill or check them: `npm run watch`")
    } finally {
      await bridge.disposeAll()
    }
  })
})

describe("wake-ups with other messages", () => {
  test("the user's message queued with the wake-up is the turn; agy's report opens its reply", async () => {
    const { bridge, prompts, update } = makeHost({ wakeDelayMs: 10_000 })
    try {
      const first = await step(bridge, [user("start", "msg_u1")])
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done
      update(chunk("The build finished."))
      const next = await step(bridge, [user("start", "msg_u1"), reply("ok"), user("now fix it", "msg_u2"), user(WAKE, "msg_w1")])
      await tick()
      expect(prompts.map((p) => p.text)).toEqual(["start", "now fix it"])
      update(chunk("Fixed."))
      prompts[1].resolve({ stopReason: "end_turn" })
      await next.done
      expect(texts(next.parts)).toEqual(["The build finished.", "Fixed."])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a message a turn already took (cut short, no reply) is not sent again with the wake-up", async () => {
    const { bridge, prompts, update } = makeHost({ wakeDelayMs: 10_000 })
    try {
      const first = await step(bridge, [user("start", "msg_u1")])
      update(command("c1", "npm run dev", { IsDaemon: true }))
      await bridge.handleInterrupt(SID, "Interrupted by user", "cancelled")
      await first.done
      update(commandEnd("c1", "npm run dev"))
      update(chunk("The dev server exited."))
      const woken = await step(bridge, [user("start", "msg_u1"), user(WAKE, "msg_w1")])
      await woken.done
      expect(texts(woken.parts)).toEqual(["The dev server exited."])
      expect(prompts.map((p) => p.text).filter((t) => t === "start")).toHaveLength(1)
    } finally {
      await bridge.disposeAll()
    }
  })
})

describe("a side question's fork after it timed out", () => {
  test("its late output stays out of the chat and its approvals are refused", async () => {
    const { bridge, prompts, update, permission } = makeHost({ sideQuestionMs: 20, wakeDelayMs: 5 })
    try {
      const turn = await step(bridge, [user("run the tests", "msg_u1")])
      expect(bridge.steerSession(SID, "msg_b1", "/btw status?")).toBe(true)
      await tick(80)
      // The fork never answered in time; it is closed, but agy may still send for it.
      update(chunk("late fork text"), "fork-1")
      const options = [{ optionId: "allow", kind: "allow_once" }, { optionId: "reject", kind: "reject_once" }]
      expect(await permission({ sessionId: "fork-1", toolCall: { name: "run_command", kind: "execute" }, options })).toEqual({ outcome: "selected", optionId: "reject" })
      update(command("c1", "npm test"))
      update(commandEnd("c1", "npm test"))
      prompts[0].resolve({ stopReason: "end_turn" })
      await turn.done
      expect(texts(turn.parts).join("")).not.toContain("late fork text")
      expect(texts(turn.parts).join("")).toContain("Couldn't ask Antigravity")
    } finally {
      await bridge.disposeAll()
    }
  })
})

describe("after /bg", () => {
  test("the next turn ends once agy is done, though the moved command still holds agy's prompt open", async () => {
    const { bridge, prompts, update } = makeHost({ heldQuietMs: 30, wakeDelayMs: 10_000 })
    try {
      const first = await step(bridge, [user("run the tests", "msg_u1")])
      update(command("c1", "npm test"))
      expect(bridge.steerSession(SID, "msg_g1", "/bg")).toBe(true)
      await first.done
      // agy keeps that prompt (and the next one) open while npm test lives (probes 2, 8).
      const next = await step(bridge, [user("run the tests", "msg_u1"), reply("moved"), user("/bg", "msg_g1"), reply(""), user("what else?", "msg_u2")])
      update(chunk("Lint is clean."))
      const parts = await within(next, 1000)
      expect(parts).not.toBe("hung")
      expect(texts(next.parts)).toEqual(["Lint is clean."])
      expect(finishes(next.parts)).toEqual(["end_turn"])
      expect(bridge.getState(SID).busy).toBe(false)
      expect(prompts.map((p) => p.text).at(-1)).toBe("what else?")
      // Nothing waits for the open prompt: the following message goes at once, on the same process.
      const third = await step(bridge, [user("what else?", "msg_u2"), reply("Lint is clean."), user("thanks", "msg_u3")])
      await tick()
      expect(prompts.map((p) => p.text).at(-1)).toBe("thanks")
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await third.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a turn agy is still working in is not ended early", async () => {
    const { bridge, prompts, update } = makeHost({ heldQuietMs: 30 })
    try {
      const first = await step(bridge, [user("run the tests", "msg_u1")])
      update(command("c1", "npm test"))
      bridge.steerSession(SID, "msg_g1", "/bg")
      await first.done
      const next = await step(bridge, [user("run the tests", "msg_u1"), reply("moved"), user("next", "msg_u2")])
      update(command("c2", "npm run lint"))
      expect(await within(next, 120)).toBe("hung")
      update(commandEnd("c2", "npm run lint"))
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await next.done
    } finally {
      await bridge.disposeAll()
    }
  })
})

describe("quota errors", () => {
  test("a quota error with background work running ends the turn without session/cancel", async () => {
    const { bridge, prompts, notifyCancels, cancels, update } = makeHost()
    try {
      const turn = await step(bridge, [user("start the server", "msg_u1")])
      update(command("c1", "npm run dev", { IsDaemon: true }))
      update(chunk("\n⚠ Individual quota reached. Resets in 2h.\n"))
      await turn.done
      expect(finishes(turn.parts)).toEqual(["quota_cooldown"])
      expect(notifyCancels).toEqual([])
      expect(cancels).toEqual([])
      expect(commandRows(bridge)).toEqual(["$ npm run dev | Running in the background"])
      void prompts
    } finally {
      await bridge.disposeAll()
    }
  })
})
