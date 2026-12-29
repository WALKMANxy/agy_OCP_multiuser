// Commands agy waits on past WaitMsBeforeAsync: agy has probably made them tasks (probe 6), and its
// updates don't say so. Running now, the silence notice and the turn's end take that into account.
import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mayBeTask, stopPromptText, type RunningCommand } from "../src/background.js"
import { resetSharedCatalogForTests } from "../src/session-bridge.js"
import { SID, chunk, command, commandEnd, commandRows, finishes, makeHost, step, texts, tick, user } from "./session-host-helpers.js"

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

const within = (turn: { done: Promise<any[]> }, ms: number) =>
  Promise.race([turn.done, new Promise<"hung">((resolve) => setTimeout(() => resolve("hung"), ms))])

const subagent = (id: string, status: string) => ({
  sessionUpdate: status === "in_progress" ? "tool_call" : "tool_call_update",
  toolCallId: id, name: "invoke_subagent", kind: "other", title: "Run invoke_subagent", status,
  rawInput: { Prompt: "Look around", Role: "scout", TypeName: "research" },
})

describe("mayBeTask", () => {
  const base: RunningCommand = { id: "c", command: "grep -r x .", startedAt: 1_000, daemon: false, background: false, asyncAfterMs: 10_000 }
  test("only a waited-on command past its WaitMsBeforeAsync", () => {
    expect(mayBeTask(base, 10_999)).toBe(false)
    expect(mayBeTask(base, 11_000)).toBe(true)
    expect(mayBeTask({ ...base, background: true }, 20_000)).toBe(false)
    expect(mayBeTask({ ...base, daemon: true }, 20_000)).toBe(false)
    expect(mayBeTask({ ...base, asyncAfterMs: undefined }, 99_000)).toBe(false)
  })
})

describe("a command agy may have made a task", () => {
  test("Running now says so once WaitMsBeforeAsync has passed, and the GUI hears it", async () => {
    const { bridge, prompts, update, activity } = makeHost()
    try {
      const turn = await step(bridge, [user("find it", "msg_u1")])
      update(command("c1", "grep -r needle .", { WaitMsBeforeAsync: 30 }))
      expect(commandRows(bridge)).toEqual(["$ grep -r needle . | Antigravity is waiting for it"])
      await tick(120)
      expect(commandRows(bridge)).toEqual(["$ grep -r needle . | Probably a background task now; Antigravity may still wait for it"])
      expect(activity.at(-1)?.items.at(-1)?.lastAction).toContain("Probably a background task")
      update(commandEnd("c1", "grep -r needle ."))
      prompts[0].resolve({ stopReason: "end_turn" })
      await turn.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("the silence notice says agy may still be waiting for it", async () => {
    const { bridge, prompts, update } = makeHost({ silenceNoticeMs: 60 })
    try {
      const turn = await step(bridge, [user("find it", "msg_u1")])
      update(command("c1", "grep -r needle .", { WaitMsBeforeAsync: 10 }))
      await tick(150)
      const notice = texts(turn.parts).find((t) => t.startsWith("No output from Antigravity"))!
      expect(notice).toContain("`grep -r needle .`")
      expect(notice).toContain("probably a background task of Antigravity's by now")
      expect(notice).toContain("Antigravity may still be waiting for its result")
      expect(notice).toContain("/bg")
      prompts[0].resolve({ stopReason: "end_turn" })
      await turn.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a turn held open only by it ends after the long quiet; the command runs on and agy's report wakes the chat", async () => {
    const { bridge, prompts, update, cancels, notifyCancels, wakes } = makeHost({ taskQuietMs: 80, wakeDelayMs: 20 })
    try {
      const turn = await step(bridge, [user("find it", "msg_u1")])
      update(chunk("Searching."))
      update(command("c1", "grep -r needle .", { WaitMsBeforeAsync: 10 }))
      const parts = await within(turn, 1000)
      expect(parts).not.toBe("hung")
      expect(finishes(turn.parts)).toEqual(["end_turn"])
      expect(texts(turn.parts).at(-1)).toContain("This answer ends here so the chat is free; nothing was stopped")
      expect(cancels).toEqual([])
      expect(notifyCancels).toEqual([])
      expect(bridge.getState(SID).busy).toBe(false)
      expect(commandRows(bridge)).toEqual(["$ grep -r needle . | Running in the background"])
      // agy's prompt is still open; what it says when the command ends comes as a wake-up.
      update(commandEnd("c1", "grep -r needle ."))
      update(chunk("Found it in src/a.ts."))
      prompts[0].resolve({ stopReason: "end_turn" })
      await tick(80)
      expect(wakes).toHaveLength(1)
    } finally {
      await bridge.disposeAll()
    }
  })

  const usage = { sessionUpdate: "usage_update", used: 100, size: 1000 }

  test("agy writing again past WaitMsBeforeAsync closes the card; its finished reply ends the turn", async () => {
    const { bridge, prompts, update, cancels, notifyCancels, wakes } = makeHost({ heldQuietMs: 40, wakeDelayMs: 20 })
    try {
      const turn = await step(bridge, [user("build it", "msg_u1")])
      update(command("c1", "make", { WaitMsBeforeAsync: 10 }))
      await tick(40)
      update(chunk("Building in the background."))
      update(usage)
      const parts = await within(turn, 1000)
      expect(parts).not.toBe("hung")
      expect(finishes(turn.parts)).toEqual(["end_turn"])
      expect(texts(turn.parts)).toEqual(["Building in the background."])
      const result = turn.parts.find((p) => p.type === "tool-result")
      expect(result.result.status).toBe("background")
      expect(cancels).toEqual([])
      expect(notifyCancels).toEqual([])
      expect(commandRows(bridge)).toEqual(["$ make | Running in the background"])
      update(commandEnd("c1", "make"))
      update(chunk("Build passed."))
      await tick(80)
      expect(wakes).toHaveLength(1)
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a reply agy hasn't finished keeps such a turn open until the long quiet, then says why it ends", async () => {
    const { bridge, update } = makeHost({ heldQuietMs: 30, taskQuietMs: 250 })
    try {
      const turn = await step(bridge, [user("build it", "msg_u1")])
      update(command("c1", "make", { WaitMsBeforeAsync: 10 }))
      await tick(40)
      update(chunk("Now I'll write the config."))
      expect(await within(turn, 120)).toBe("hung")
      expect(await within(turn, 1000)).not.toBe("hung")
      expect(texts(turn.parts).at(-1)).toContain("This answer ends here so the chat is free")
    } finally {
      await bridge.disposeAll()
    }
  })

  test("subagents still at work keep the turn, and themselves in the live status", async () => {
    const { bridge, prompts, update } = makeHost({ heldQuietMs: 30, taskQuietMs: 5_000 })
    try {
      const turn = await step(bridge, [user("build it", "msg_u1")])
      update(command("c1", "make", { WaitMsBeforeAsync: 10 }))
      await tick(40)
      update(chunk("Building in the background."))
      // Launched after the command moved: the turn is held by the command, the subagent works on.
      update(subagent("s1", "in_progress"))
      update(chunk("A scout looks around."))
      update(usage)
      expect(await within(turn, 200)).toBe("hung")
      expect(bridge.getActivity(SID).items.some((row) => row.kind === "subagent")).toBe(true)
      prompts[0].resolve({ stopReason: "end_turn" })
      await turn.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test.each(["before", "after"])("a subagent agy launched %s the command holds the turn past the short quiet, not past the long one", async (order) => {
    const { bridge, update } = makeHost({ heldQuietMs: 30, taskQuietMs: 300 })
    try {
      const turn = await step(bridge, [user("build it", "msg_u1")])
      // agy acknowledges the launch at once, and never reports the subagent's end.
      const launch = () => {
        update(subagent("s1", "in_progress"))
        update(subagent("s1", "completed"))
      }
      if (order === "before") launch()
      update(command("c1", "make", { WaitMsBeforeAsync: 10 }))
      await tick(40)
      update(chunk("Building in the background."))
      if (order === "after") launch()
      update(chunk("A scout looks around."))
      update(usage)
      expect(await within(turn, 150)).toBe("hung")
      expect(bridge.getActivity(SID).items.some((row) => row.kind === "subagent")).toBe(true)
      expect(await within(turn, 1_500)).not.toBe("hung")
    } finally {
      await bridge.disposeAll()
    }
  })

  test("text before WaitMsBeforeAsync is no proof", async () => {
    const { bridge, prompts, update } = makeHost({ heldQuietMs: 30 })
    try {
      const turn = await step(bridge, [user("build", "msg_u1")])
      update(command("c1", "make", { WaitMsBeforeAsync: 5_000 }))
      update(chunk("Building."))
      update(usage)
      expect(await within(turn, 150)).toBe("hung")
      expect(commandRows(bridge)).toEqual(["$ make | Antigravity is waiting for it"])
      update(commandEnd("c1", "make"))
      prompts[0].resolve({ stopReason: "end_turn" })
      await turn.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("not before WaitMsBeforeAsync, nor without one", async () => {
    const { bridge, prompts, update } = makeHost({ taskQuietMs: 30 })
    try {
      const turn = await step(bridge, [user("build", "msg_u1")])
      update(command("c1", "make", { WaitMsBeforeAsync: 400 }))
      update(command("c2", "make docs"))
      expect(await within(turn, 200)).toBe("hung")
      update(commandEnd("c1", "make"))
      expect(await within(turn, 150)).toBe("hung")
      update(commandEnd("c2", "make docs"))
      prompts[0].resolve({ stopReason: "end_turn" })
      await turn.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("not while a subagent of the turn runs", async () => {
    const { bridge, prompts, update } = makeHost({ taskQuietMs: 30 })
    try {
      const turn = await step(bridge, [user("find it", "msg_u1")])
      update(subagent("s1", "in_progress"))
      update(command("c1", "grep -r needle .", { WaitMsBeforeAsync: 5 }))
      expect(await within(turn, 200)).toBe("hung")
      update(commandEnd("c1", "grep -r needle ."))
      prompts[0].resolve({ stopReason: "end_turn" })
      await turn.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("agy speaking restarts the quiet wait", async () => {
    const { bridge, prompts, update } = makeHost({ taskQuietMs: 120 })
    try {
      const turn = await step(bridge, [user("find it", "msg_u1")])
      update(command("c1", "grep -r needle .", { WaitMsBeforeAsync: 5 }))
      for (let i = 0; i < 4; i++) {
        await tick(60)
        update(chunk("."))
      }
      expect(await within(turn, 40)).toBe("hung")
      update(commandEnd("c1", "grep -r needle ."))
      prompts[0].resolve({ stopReason: "end_turn" })
      await turn.done
    } finally {
      await bridge.disposeAll()
    }
  })
})

describe("OpenCode tools after Stop", () => {
  test("refused with a message that says why and not to retry; the Stop prompt says so up front", async () => {
    const { bridge, prompts, update } = makeHost({ wakeDelayMs: 10_000 })
    try {
      const turn = await step(bridge, [user("start", "msg_u1")])
      update(command("c1", "npm run dev", { IsDaemon: true }))
      update(command("c2", "npm test"))
      await bridge.handleInterrupt(SID, "Interrupted by user", "cancelled")
      await turn.done
      expect(prompts.at(-1)!.text).toContain("Do not call OpenCode's tools: they are unavailable until the user's next message.")
      const out = await (bridge as any).handleIncomingMcpCall(SID, "read", {}, new AbortController().signal)
      expect(out.isError).toBe(true)
      expect(out.content[0].text).toBe(
        "The user pressed Stop, so this answer has ended: OpenCode's tools are unavailable until the user's next message. Do not retry this call or other OpenCode tools; end your turn.",
      )
    } finally {
      await bridge.disposeAll()
    }
  })

  test("with no request at all, the message says so", async () => {
    const { bridge } = makeHost()
    try {
      const out = await (bridge as any).handleIncomingMcpCall(SID, "read", {}, new AbortController().signal)
      expect(out.content[0].text).toStartWith("No OpenCode request is running right now:")
    } finally {
      await bridge.disposeAll()
    }
  })

  test("stopPromptText keeps its order: stop, kill, keep, no tools, end", () => {
    const text = stopPromptText([], [], 0)
    expect(text).toBe(
      "[OpenCode: the user pressed Stop.] Stop working on the current request now. Do not call OpenCode's tools: they are unavailable until the user's next message. Then end your turn with one short sentence.",
    )
  })
})
