// What the bridge counts as given to agy (OpenCode's compaction checks it): only messages a
// prompt to the chat's current agy session carried, and that agy didn't refuse.
import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { resetSharedCatalogForTests } from "../src/session-bridge.js"
import { SID, command, makeHost, reply, step, tick, user } from "./session-host-helpers.js"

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

describe("messages given to agy", () => {
  test("the thin prompt carries only the latest message: only that one counts", async () => {
    const { bridge, prompts } = makeHost()
    try {
      const first = await step(bridge, [user("hi", "msg_u1")])
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done
      // msg_u2 never got a reply (its turn failed before agy got it); msg_u3 follows.
      const next = await step(bridge, [user("hi", "msg_u1"), reply("hello"), user("lost", "msg_u2"), user("fix it", "msg_u3")])
      await tick()
      expect(prompts.at(-1)!.text).toBe("lost\n\nfix it")
      expect(prompts.at(-1)!.text).toContain("fix it")
      expect(bridge.wasDelivered(SID, "msg_u3")).toBe(true)
      expect(bridge.wasDelivered(SID, "msg_u2")).toBe(true)
      expect(bridge.wasDelivered(SID, "msg_u1")).toBe(true)
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await next.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a prompt agy refuses is not counted", async () => {
    const { bridge, prompts } = makeHost()
    try {
      const first = await step(bridge, [user("hi", "msg_u1")])
      prompts[0].reject(new Error("JSON-RPC error: refused"))
      await first.done
      await tick()
      expect(bridge.wasDelivered(SID, "msg_u1")).toBe(false)
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a message sent with Send now counts, unless agy refuses it", async () => {
    const { bridge, prompts, update } = makeHost()
    try {
      const first = await step(bridge, [user("go", "msg_u1")])
      update({ sessionUpdate: "tool_call", toolCallId: "run", name: "run_command", kind: "execute", status: "in_progress", rawInput: { CommandLine: "x" } })
      expect(bridge.steerSession(SID, "msg_s1", "also do X")).toBe(true)
      expect(bridge.wasDelivered(SID, "msg_s1")).toBe(true)
      prompts[1].reject(new Error("JSON-RPC error: prompt already in progress"))
      await tick(20)
      expect(bridge.wasDelivered(SID, "msg_s1")).toBe(false)
      expect(bridge.steerSession(SID, "msg_s2", "and Y")).toBe(true)
      expect(bridge.wasDelivered(SID, "msg_s2")).toBe(true)
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("only the current agy session's messages count: not after a reset or a fresh session", async () => {
    const { bridge, prompts } = makeHost()
    try {
      const first = await step(bridge, [user("hi", "msg_u1")])
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done
      expect(bridge.wasDelivered(SID, "msg_u1")).toBe(true)
      await bridge.resetSession(SID)
      expect(bridge.wasDelivered(SID, "msg_u1")).toBe(false)
      // A fresh session after another model's turn (nothing running): the earlier one's don't count.
      const second = await step(bridge, [user("hi", "msg_u1"), reply("hello"), user("again", "msg_u2")])
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await second.done
      expect(bridge.wasDelivered(SID, "msg_u2")).toBe(true)
      const other = { role: "assistant", content: [{ type: "text", text: "Another model answered." }] }
      const third = await step(bridge, [user("hi", "msg_u1"), reply("hello"), user("again", "msg_u2"), reply("ok"), user("q", "msg_u3"), other, user("back", "msg_u4")])
      await tick()
      ;(bridge as any).sessions.get(SID).acpSessionId = "acp-fresh"
      expect(bridge.wasDelivered(SID, "msg_u4")).toBe(false)
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await third.done
    } finally {
      await bridge.disposeAll()
    }
  })
})

describe("Stop on one command while agy waits on an OpenCode tool", () => {
  test("is not asked: a new prompt would abandon the tool call", async () => {
    const { bridge, prompts, update } = makeHost()
    try {
      const first = await step(bridge, [user("start the server", "msg_u1")])
      update(command("c1", "npm run dev", { IsDaemon: true }))
      await tick()
      const s = (bridge as any).sessions.get(SID)
      s.activeTurn.dispatchedCallIds.add("call_question")
      const row = bridge.getActivity(SID).items.find((i: any) => i.kind === "command")!
      const before = prompts.length
      expect(bridge.stopCommand(SID, row.id)).toBe(false)
      expect(prompts).toHaveLength(before)
      s.activeTurn.dispatchedCallIds.delete("call_question")
      expect(bridge.stopCommand(SID, row.id)).toBe(true)
      for (const p of prompts) p.resolve({ stopReason: "end_turn" })
      await first.done
    } finally {
      await bridge.disposeAll()
    }
  })
})
