import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { resetSharedCatalogForTests } from "../src/session-bridge.js"
import { stoppedCommandsText } from "../src/activity.js"
import { SID, chunk, command, commandRows, finishes, makeHost, reply, step, texts, tick, user } from "./session-host-helpers.js"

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

/** A finished first turn that left `npm run dev` running in the background. */
async function withBackgroundServer(options: Record<string, unknown> = {}) {
  const host = makeHost({ wakeDelayMs: 10_000, ...options })
  const first = await step(host.bridge, [user("start the server", "msg_u1")])
  host.update(command("c1", "npm run dev", { IsDaemon: true }))
  host.prompts[0].resolve({ stopReason: "end_turn" })
  await first.done
  return host
}

const noteTexts = (parts: any[]) => {
  const noteIds = new Set(parts.filter((p) => p.type === "text-start" && p.providerMetadata?.["antigravity-acp"]?.pluginNote).map((p) => p.id))
  return parts.filter((p) => p.type === "text-delta" && noteIds.has(p.id)).map((p) => p.delta)
}

describe("warning when a reset, Code Mode switch or handoff stops agy's commands", () => {
  test("reset: the result names the stopped commands and the next reply says so first", async () => {
    const { bridge, prompts, update } = await withBackgroundServer()
    try {
      const state = await bridge.resetSession(SID)
      expect(state.stoppedCommands).toEqual(["npm run dev"])
      expect(commandRows(bridge)).toEqual([])
      const next = await step(bridge, [user("start the server", "msg_u1"), reply("started"), user("is it up?", "msg_u2")])
      await tick()
      update(chunk("Not running."))
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await next.done
      const notes = noteTexts(next.parts)
      expect(notes).toHaveLength(1)
      expect(notes[0]).toContain("`npm run dev`")
      expect(notes[0]).toContain("the Antigravity session was reset")
      expect(texts(next.parts).at(-1)).toBe("Not running.")
      // Said once.
      const after = await step(bridge, [user("ok", "msg_u3")])
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await after.done
      expect(noteTexts(after.parts)).toEqual([])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("reset with nothing running: no warning", async () => {
    const { bridge, prompts } = makeHost()
    try {
      const first = await step(bridge, [user("hi", "msg_u1")])
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done
      expect((await bridge.resetSession(SID)).stoppedCommands).toBeUndefined()
      const next = await step(bridge, [user("hi", "msg_u1"), reply("hello"), user("again", "msg_u2")])
      await tick()
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await next.done
      expect(noteTexts(next.parts)).toEqual([])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("Code Mode switch: the result names the stopped commands and the next reply says why", async () => {
    const { bridge, prompts } = await withBackgroundServer()
    try {
      const state = await bridge.setCodeMode(SID, !bridge.getState(SID).codeModeEnabled)
      expect(state.stoppedCommands).toEqual(["npm run dev"])
      const next = await step(bridge, [user("start the server", "msg_u1"), reply("started"), user("go on", "msg_u2")])
      await tick()
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await next.done
      const notes = noteTexts(next.parts)
      expect(notes).toHaveLength(1)
      expect(notes[0]).toContain("switching OpenCode tools")
      expect(notes[0]).toContain("`npm run dev`")
    } finally {
      await bridge.disposeAll()
    }
  })

  test("handoff after another model's turn: the handoff reply names the stopped commands", async () => {
    const { bridge, prompts, closed } = await withBackgroundServer()
    try {
      const other = { role: "assistant", content: [{ type: "text", text: "Another model answered." }] }
      const next = await step(bridge, [user("start the server", "msg_u1"), reply("started"), user("check", "msg_u2"), other, user("back to agy", "msg_u3")])
      await tick()
      expect(closed.length).toBeGreaterThan(0)
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await next.done
      const notes = noteTexts(next.parts)
      expect(notes).toHaveLength(1)
      expect(notes[0]).toContain("another model's turn")
      expect(notes[0]).toContain("`npm run dev`")
    } finally {
      await bridge.disposeAll()
    }
  })

  test("the GUI's warning text lists a few commands", () => {
    expect(stoppedCommandsText(undefined)).toBe("")
    expect(stoppedCommandsText([])).toBe("")
    expect(stoppedCommandsText(["npm run dev"])).toBe("Stopped the command Antigravity was running: npm run dev.")
    expect(stoppedCommandsText(["a", "b", "c", "d", "e"])).toBe("Stopped 5 commands Antigravity was running: a, b, c and 2 more.")
  })
})

describe("Stop on one command in Running now", () => {
  test("idle: agy is asked to kill only that command; no cancel; its reply isn't shown", async () => {
    const { bridge, prompts, cancels, notifyCancels, update, wakes } = await withBackgroundServer({ wakeDelayMs: 5 })
    try {
      update(command("c2", "npm run watch", { IsDaemon: true }))
      expect(bridge.stopCommand(SID, "cmd:c2")).toBe(true)
      const sent = prompts.at(-1)!.text
      expect(sent).toContain("Kill only this command with manage_task: `npm run watch`")
      expect(sent).toContain("Leave the other commands running, do not kill or check them: `npm run dev`")
      expect(cancels).toEqual([])
      expect(notifyCancels).toEqual([])
      expect(commandRows(bridge)).toEqual([
        "$ npm run dev | Running in the background",
        "$ npm run watch | Asked Antigravity to stop it",
      ])
      // Asked again at once: not sent twice.
      const count = prompts.length
      expect(bridge.stopCommand(SID, "cmd:c2")).toBe(true)
      expect(prompts.length).toBe(count)
      update(chunk("Stopped npm run watch."))
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await tick(30)
      expect(wakes).toEqual([])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("in a running turn: the turn carries on in the stop prompt and ends with it", async () => {
    const { bridge, prompts, cancels, update } = makeHost()
    try {
      const turn = await step(bridge, [user("run the tests", "msg_u1")])
      update(command("c1", "npm run dev", { IsDaemon: true }))
      update(command("c2", "npm test"))
      expect(bridge.stopCommand(SID, "cmd:c2")).toBe(true)
      expect(prompts.at(-1)!.text).toContain("Then carry on with the current request.")
      // agy ends the running prompt for the new one (probe 2): the turn goes on.
      prompts[0].resolve({ stopReason: "end_turn" })
      await tick(20)
      expect(bridge.getState(SID).busy).toBe(true)
      update(chunk("Stopped the tests; the server keeps running."))
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await turn.done
      expect(texts(turn.parts).join("")).toContain("Stopped the tests")
      expect(finishes(turn.parts)).toEqual(["end_turn"])
      expect(cancels).toEqual([])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("an unknown command, or no agy process: not asked", async () => {
    const { bridge } = await withBackgroundServer()
    try {
      expect(bridge.stopCommand(SID, "cmd:nope")).toBe(false)
      expect(bridge.stopCommand("ses-other", "cmd:c1")).toBe(false)
    } finally {
      await bridge.disposeAll()
    }
  })
})
