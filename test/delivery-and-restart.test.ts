import { Effect } from "effect"
import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { AGY_COMPACTION_METADATA_KEY, buildTextOnlyHandoffPromptBlocks, findUnansweredForeignCheckpoint, hasUnseenNonAcpAssistantHistory, keptTailFromPrompts, promptSinceOwnReply, skipNonReply, titleFromRequest } from "../src/history-sanitizer.js"
import { WAKE_TEXT } from "../src/background.js"
import { SessionBridgeManager, resetSharedCatalogForTests } from "../src/session-bridge.js"
import { SID, makeHost, reply, step, tick, user } from "./session-host-helpers.js"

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

/** A 1x1 PNG, long enough to count as inline image data. */
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="

const localNotice = (text: string) => ({
  role: "assistant",
  content: [{ type: "text", text }],
  metadata: { opencode: { providerID: "antigravity-acp", localStatus: true } },
  providerOptions: { "antigravity-acp": { localStatus: true } },
})

describe("delivery walk and persistence", () => {
  test("2a: a local notice between messages carries the earlier undelivered message forward in order", async () => {
    const { bridge, prompts } = makeHost()
    try {
      const first = await step(bridge, [user("hi", "msg_u1")])
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done

      const next = await step(bridge, [
        user("hi", "msg_u1"),
        reply("hello"),
        user("second", "msg_u2"),
        localNotice("Antigravity ACP cooldown active (30s remaining)"),
        user("third", "msg_u3"),
      ])
      await tick()
      const sent = prompts.at(-1)!.text
      // As the user's own words, in order: not as history.
      expect(sent).toBe("second\n\nthird")
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await next.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("2b: agy's real reply stops the walk so earlier undelivered messages are not resent", async () => {
    const { bridge, prompts } = makeHost()
    try {
      const first = await step(bridge, [user("hi", "msg_u1")])
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done

      const next = await step(bridge, [
        user("hi", "msg_u1"),
        reply("hello"),
        user("unrecorded", "msg_u2"),
        reply("real reply"),
        user("newest", "msg_u3"),
      ])
      await tick()
      expect(prompts.at(-1)!.text).toBe("newest")
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await next.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("2c: after a restart, a message agy was given before it isn't sent again; one it wasn't given is", async () => {
    const before = makeHost()
    try {
      const first = await step(before.bridge, [user("hi", "msg_u1")])
      before.prompts[0].resolve({ stopReason: "end_turn" })
      await first.done
      // msg_u2 is written to agy; the plugin restarts before agy's reply reaches OpenCode.
      await step(before.bridge, [user("hi", "msg_u1"), reply("hello"), user("given", "msg_u2")])
      await tick()
    } finally {
      await before.bridge.disposeAll()
    }
    const after = makeHost({ ctx: before.ctx })
    try {
      const next = await step(after.bridge, [
        user("hi", "msg_u1"), reply("hello"), user("given", "msg_u2"), localNotice("Antigravity stopped"), user("ungiven", "msg_u3"), localNotice("limit"), user("newest", "msg_u4"),
      ])
      await tick()
      expect(after.prompts.at(-1)!.text).toBe("ungiven\n\nnewest")
      after.prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await next.done
    } finally {
      await after.bridge.disposeAll()
    }
  })

  test("2d: a prompt whose write fails isn't counted, on disk either, and goes with the next turn", async () => {
    const { bridge, ctx, prompts } = makeHost({ written: (blocks) => !blocks.some((b) => b.text === "will fail") })
    const stored = async () => ((await Effect.runPromise(ctx.storage.get(`antigravity-acp:delivered:${SID}`))) as any)?.ids ?? []
    try {
      const first = await step(bridge, [user("hi", "msg_u1")])
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done
      const failing = await step(bridge, [user("hi", "msg_u1"), reply("hello"), user("will fail", "msg_u2")])
      await tick(5)
      expect(bridge.wasDelivered(SID, "msg_u2")).toBe(false)
      expect(await stored()).toContain("msg_u1")
      expect(await stored()).not.toContain("msg_u2")
      prompts.at(-1)!.reject(new Error("Cannot write session/prompt: agy acp pipe is closed"))
      await failing.done.catch(() => {})
      const next = await step(bridge, [user("hi", "msg_u1"), reply("hello"), user("will fail", "msg_u2"), localNotice("error"), user("retry", "msg_u3")])
      await tick()
      expect(prompts.at(-1)!.text).toBe("will fail\n\nretry")
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await next.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("2e: an answered /btw, a wake-up and an earlier slash command are never sent as missed", async () => {
    const { bridge, prompts } = makeHost()
    try {
      const first = await step(bridge, [user("hi", "msg_u1")])
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done
      const next = await step(bridge, [
        user("hi", "msg_u1"),
        reply("hello"),
        user("/btw what is this", "msg_btw"),
        localNotice("side answer"),
        user(WAKE_TEXT, "msg_wake"),
        user("/compact", "msg_cmd"),
        localNotice("limit"),
        user("missed", "msg_u2"),
        localNotice("Antigravity ACP cooldown active (30s remaining)"),
        user("newest", "msg_u3"),
      ])
      await tick()
      expect(prompts.at(-1)!.text).toBe("missed\n\nnewest")
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await next.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("2f: a slash command runs alone; what waited goes with the next message, past the command's output", async () => {
    const { bridge, prompts } = makeHost()
    try {
      const first = await step(bridge, [user("hi", "msg_u1")])
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done
      const history = [user("hi", "msg_u1"), reply("hello"), user("waited", "msg_u2"), localNotice("limit")]
      const command = await step(bridge, [...history, user("/compact", "msg_cmd")])
      await tick()
      expect(prompts.at(-1)!.text).toBe("/compact")
      expect(bridge.wasDelivered(SID, "msg_u2")).toBe(false)
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await command.done
      const next = await step(bridge, [...history, user("/compact", "msg_cmd"), reply("Compacted."), user("newest", "msg_u3")])
      await tick()
      expect(prompts.at(-1)!.text).toBe("waited\n\nnewest")
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await next.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("2g: a missed message keeps its attachment", async () => {
    const { bridge, prompts } = makeHost()
    try {
      const first = await step(bridge, [user("hi", "msg_u1")])
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done
      const screenshot = {
        role: "user",
        content: [{ type: "file", mediaType: "image/png", data: PNG, filename: "shot.png" }],
        providerOptions: { antigravityAcp: { messageId: "msg_img" } },
      }
      const next = await step(bridge, [user("hi", "msg_u1"), reply("hello"), screenshot, localNotice("limit"), user("what is in it?", "msg_u3")])
      await tick()
      const blocks = prompts.at(-1)!.blocks
      expect(blocks.at(-1)).toEqual({ type: "text", text: "what is in it?" })
      expect(blocks[0]).toEqual({ type: "image", data: PNG, mimeType: "image/png" })
      expect(bridge.wasDelivered(SID, "msg_img")).toBe(true)
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await next.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("3: owned compaction tail survives a restart and restoreOwnedCheckpoint puts it back", async () => {
    const summaryText = "## Objective\n- Keep tail across restart"
    const checkpointMsg = {
      id: "cp_1",
      role: "user",
      content: [
        {
          type: "text",
          text: `<conversation-checkpoint>\nThe following is a summary and serialized record of earlier conversation.\n<summary>\n${summaryText}\n</summary>\n</conversation-checkpoint>`,
        },
      ],
    }
    const tailMsg = user("tail question", "msg_tail")

    const host1 = makeHost()
    const sharedCtx = (host1.bridge as any).ctx
    const bridge1 = host1.bridge
    try {
      await bridge1.rememberOwnedSummary(SID, summaryText, "acp-session-1", ["msg_tail"], [tailMsg])
    } finally {
      await bridge1.disposeAll()
    }

    const bridge2 = new SessionBridgeManager(sharedCtx, "/tmp/acp-test-dir")
    try {
      const messages: any[] = [checkpointMsg]
      await bridge2.restoreOwnedCheckpoint(SID, messages)
      expect(messages).toHaveLength(2)
      expect(messages[0].metadata?.[AGY_COMPACTION_METADATA_KEY]).toMatchObject({
        acpSessionId: "acp-session-1",
      })
      expect(messages[1]).toMatchObject({
        id: "msg_tail",
        role: "user",
        content: [{ type: "text", text: "tail question" }],
      })
    } finally {
      await bridge2.disposeAll()
    }
  })
  test("2h: a message counts as given on disk only once agy's stdin took it", async () => {
    let hear = false
    const { bridge, ctx, prompts } = makeHost({ written: () => (hear ? true : undefined) })
    const stored = async () => ((await Effect.runPromise(ctx.storage.get(`antigravity-acp:delivered:${SID}`))) as any)?.ids ?? []
    try {
      const first = await step(bridge, [user("hi", "msg_u1")])
      await tick(5)
      // Written but not confirmed: given in memory (a steer may follow), not yet on disk.
      expect(bridge.wasDelivered(SID, "msg_u1")).toBe(true)
      expect(await stored()).not.toContain("msg_u1")
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done
      hear = true
      const next = await step(bridge, [user("hi", "msg_u1"), reply("hello"), user("two", "msg_u2")])
      await tick(5)
      expect(await stored()).toContain("msg_u2")
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await next.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("2i: a new chat whose first turns hit a limit sends those messages as they were, files included", async () => {
    const { bridge, prompts } = makeHost()
    try {
      const screenshot = { role: "user", content: [{ type: "file", mediaType: "image/png", data: PNG, filename: "shot.png" }], providerOptions: { antigravityAcp: { messageId: "msg_img" } } }
      const next = await step(bridge, [screenshot, localNotice("Antigravity ACP cooldown active"), user("what is in it?", "msg_u2")])
      await tick()
      const blocks = prompts.at(-1)!.blocks
      expect(blocks[0]).toEqual({ type: "image", data: PNG, mimeType: "image/png" })
      expect(blocks.at(-1)).toEqual({ type: "text", text: "what is in it?" })
      expect(prompts.at(-1)!.text).not.toContain("Historical")
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await next.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("2j: agy's report after a wake-up doesn't strand a message that waited", async () => {
    const { bridge, prompts } = makeHost()
    try {
      const first = await step(bridge, [user("hi", "msg_u1")])
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done
      const next = await step(bridge, [
        user("hi", "msg_u1"), reply("hello"), user("waited", "msg_u2"), localNotice("limit"), user(WAKE_TEXT, "msg_wake"), reply("The tests passed."), user("newest", "msg_u3"),
      ])
      await tick()
      expect(prompts.at(-1)!.text).toBe("waited\n\nnewest")
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await next.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("3b: a notice right after an own compaction: the tail goes back after the checkpoint and it stays agy's", async () => {
    const summaryText = "## Objective\n- Notice after the checkpoint"
    const checkpointMsg = {
      id: "cp_2",
      role: "user",
      content: [{ type: "text", text: `<conversation-checkpoint>\nThe following is a summary and serialized record of earlier conversation.\n<summary>\n${summaryText}\n</summary>\n</conversation-checkpoint>` }],
    }
    const { bridge } = makeHost()
    try {
      await bridge.rememberOwnedSummary(SID, summaryText, "acp-session-1", ["msg_tail"], [user("tail question", "msg_tail")])
      const messages: any[] = [checkpointMsg, localNotice("limit"), user("newer", "msg_new")]
      await bridge.restoreOwnedCheckpoint(SID, messages)
      expect(messages[0].metadata?.[AGY_COMPACTION_METADATA_KEY]).toMatchObject({ acpSessionId: "acp-session-1" })
      expect(messages.map((m) => m.id ?? m.providerOptions?.antigravityAcp?.messageId ?? "notice")).toEqual(["cp_2", "msg_tail", "notice", "msg_new"])
      // Another model's reply after it: not put back, not agy's.
      const foreign: any[] = [{ ...checkpointMsg }, { role: "assistant", content: [{ type: "text", text: "other" }] }, user("newer", "msg_new")]
      await bridge.restoreOwnedCheckpoint(SID, foreign)
      expect(foreign).toHaveLength(3)
      expect(foreign[0].metadata?.[AGY_COMPACTION_METADATA_KEY]).toBeUndefined()
    } finally {
      await bridge.disposeAll()
    }
  })
  test("2k: confirming one prompt's write doesn't put another prompt's unconfirmed messages on disk", async () => {
    const { bridge, ctx, prompts } = makeHost()
    const stored = async () => ((await Effect.runPromise(ctx.storage.get(`antigravity-acp:delivered:${SID}`))) as any)?.ids ?? []
    try {
      const first = await step(bridge, [user("hi", "msg_u1")])
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done
      await tick(5)
      const s = (bridge as any).sessions.get(SID)
      bridge.noteDelivered(s, s.acpSessionId, ["msg_a"], false)
      bridge.noteDelivered(s, s.acpSessionId, ["msg_b"], false)
      bridge.confirmDelivered(s, ["msg_b"])
      await tick(5)
      expect(await stored()).toContain("msg_b")
      expect(await stored()).not.toContain("msg_a")
      expect(bridge.wasDelivered(SID, "msg_a")).toBe(true)
    } finally {
      await bridge.disposeAll()
    }
  })

  test("3c: restoring looks past agy's output for a slash command, and keeps the tail's order", async () => {
    const summaryText = "## Objective\n- Slash output after the checkpoint"
    const checkpointMsg = () => ({
      id: "cp_3",
      role: "user",
      content: [{ type: "text", text: `<conversation-checkpoint>\nThe following is a summary and serialized record of earlier conversation.\n<summary>\n${summaryText}\n</summary>\n</conversation-checkpoint>` }],
    })
    const ids = (messages: any[]) => messages.map((m) => m.id ?? m.providerOptions?.antigravityAcp?.messageId ?? m.role)
    const { bridge } = makeHost()
    try {
      await bridge.rememberOwnedSummary(SID, summaryText, "acp-session-1", ["msg_a", "msg_b"], [user("a", "msg_a"), user("b", "msg_b")])
      const afterCommand: any[] = [checkpointMsg(), user("/context", "msg_cmd"), reply("context: 10%"), user("c", "msg_c")]
      await bridge.restoreOwnedCheckpoint(SID, afterCommand)
      expect(ids(afterCommand)).toEqual(["cp_3", "msg_a", "msg_b", "msg_cmd", "assistant", "msg_c"])
      expect(afterCommand[0].metadata?.[AGY_COMPACTION_METADATA_KEY]).toBeDefined()
      const partly: any[] = [checkpointMsg(), user("a", "msg_a"), user("c", "msg_c")]
      await bridge.restoreOwnedCheckpoint(SID, partly)
      expect(ids(partly)).toEqual(["cp_3", "msg_a", "msg_b", "msg_c"])
    } finally {
      await bridge.disposeAll()
    }
  })
  test("2l: a retry of a message agy already had, whose write fails, keeps the earlier record", async () => {
    let failRetry = false
    const { bridge, ctx, prompts } = makeHost({ written: () => !failRetry })
    const stored = async () => ((await Effect.runPromise(ctx.storage.get(`antigravity-acp:delivered:${SID}`))) as any)?.ids ?? []
    try {
      const first = await step(bridge, [user("hi", "msg_u1")])
      await tick(5)
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done
      expect(await stored()).toContain("msg_u1")
      // OpenCode retries the same request; this time the write fails.
      failRetry = true
      const retry = await step(bridge, [user("hi", "msg_u1")])
      await tick(5)
      expect(bridge.wasDelivered(SID, "msg_u1")).toBe(true)
      expect(await stored()).toContain("msg_u1")
      prompts.at(-1)!.reject(new Error("Cannot write session/prompt: agy acp pipe is closed"))
      await retry.done.catch(() => {})
      await tick(5)
      expect(bridge.wasDelivered(SID, "msg_u1")).toBe(true)
    } finally {
      await bridge.disposeAll()
    }
  })
  test("4: the text handoff reports only what it carries whole: not a message cut for room, nor one with only a file", () => {
    const sent: string[] = []
    const old = user("yes", "msg_old")
    const big = user(`${"x".repeat(900)} yes`, "msg_big")
    const fileOnly = { role: "user", content: [{ type: "file", mediaType: "image/png", data: PNG }], providerOptions: { antigravityAcp: { messageId: "msg_file" } } }
    buildTextOnlyHandoffPromptBlocks([old, fileOnly, big, user("newest", "msg_new")] as any, {
      maxChars: 1_044, // the header (114) plus room for the big line only
      onSent: (m: any) => sent.push(m.providerOptions.antigravityAcp.messageId),
    })
    expect(sent).toEqual(["msg_big", "msg_new"])
  })
  test("5: after a compaction that kept recent messages, the new message goes back, never the old answered one", async () => {
    const summaryText = "## Objective\n- Kept stretch"
    // OpenCode kept agy's answer to "old" and the new message verbatim (from keepID), folded into
    // the checkpoint's recent context; the summary request ended with "old", already answered.
    const checkpointMsg = () => ({
      id: "cp_5",
      role: "user",
      metadata: { keepID: "msg_answer" },
      content: [{ type: "text", text: `<conversation-checkpoint>\nThe following is a summary and serialized record of earlier conversation.\n<summary>\n${summaryText}\n</summary>\n<recent-context>\n[Assistant]: Done, removed it.\n[User]: now rename the file\n</recent-context>\n</conversation-checkpoint>` }],
    })
    const ids = (messages: any[]) => messages.map((m) => m.id ?? m.providerOptions?.antigravityAcp?.messageId ?? m.role)
    const { bridge, prompts } = makeHost()
    try {
      const first = await step(bridge, [user("remove the phrase", "msg_old")])
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done
      bridge.rememberPrompt(SID, { id: "msg_old", text: "remove the phrase", attachments: false })
      bridge.rememberPrompt(SID, { id: "msg_new", text: "now rename the file", attachments: false })
      await bridge.rememberOwnedSummary(SID, summaryText, "acp-host", [], [user("remove the phrase", "msg_old")])
      const messages: any[] = [checkpointMsg()]
      await bridge.restoreOwnedCheckpoint(SID, messages)
      expect(ids(messages)).toEqual(["cp_5", "msg_new"])
      expect(messages[1].content).toEqual([{ type: "text", text: "now rename the file" }])
      expect(messages[0].metadata?.[AGY_COMPACTION_METADATA_KEY]).toBeDefined()
      // Without the new message on record (a restart): nothing goes back, it stays foreign.
      const fresh = makeHost({ ctx: (bridge as any).ctx })
      try {
        const after: any[] = [checkpointMsg()]
        await fresh.bridge.restoreOwnedCheckpoint(SID, after)
        expect(ids(after)).toEqual(["cp_5"])
        expect(after[0].metadata?.[AGY_COMPACTION_METADATA_KEY]).toBeUndefined()
      } finally {
        await fresh.bridge.disposeAll()
      }
    } finally {
      await bridge.disposeAll()
    }
  })

  test("5b: a notice right after such a compaction: the folded message goes back before the newer one", async () => {
    const summaryText = "## Objective\n- Kept stretch, then a notice"
    const checkpointMsg = {
      id: "cp_5b",
      role: "user",
      metadata: { keepID: "msg_answer" },
      content: [{ type: "text", text: `<conversation-checkpoint>\nThe following is a summary and serialized record of earlier conversation.\n<summary>\n${summaryText}\n</summary>\n<recent-context>\n[Assistant]: Done, removed it.\n[User]: now rename the file\n</recent-context>\n</conversation-checkpoint>` }],
    }
    const ids = (messages: any[]) => messages.map((m) => m.id ?? m.providerOptions?.antigravityAcp?.messageId ?? "notice")
    const { bridge, prompts } = makeHost()
    try {
      const first = await step(bridge, [user("remove the phrase", "msg_old")])
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done
      for (const [id, text] of [["msg_old", "remove the phrase"], ["msg_new", "now rename the file"], ["msg_b", "and the folder"]]) {
        bridge.rememberPrompt(SID, { id, text, attachments: false })
      }
      await bridge.rememberOwnedSummary(SID, summaryText, "acp-host", [], [user("remove the phrase", "msg_old")])
      // msg_new hit a cooldown; msg_b came after it.
      const messages: any[] = [checkpointMsg, localNotice("cooldown"), user("and the folder", "msg_b")]
      await bridge.restoreOwnedCheckpoint(SID, messages)
      expect(ids(messages)).toEqual(["cp_5b", "msg_new", "notice", "msg_b"])
      expect(messages[0].metadata?.[AGY_COMPACTION_METADATA_KEY]).toBeDefined()
    } finally {
      await bridge.disposeAll()
    }
  })

  test("5c: a kept entry matches only the prompt as sent: not a shorter or empty entry, and /btw is left out", () => {
    const p = (id: string, text: string) => ({ id, text, attachments: false })
    const none = () => false
    const ids = (tail: any[] | undefined) => tail?.map((m) => m.id)
    // A newer prompt whose text starts with the folded one's: not the folded message.
    expect(keptTailFromPrompts("[Assistant]: ok\n[User]: delete", [p("u1", "delete all files")], [], none)).toBeUndefined()
    expect(keptTailFromPrompts("[Assistant]: ok\n[User]: ", [p("u1", "delete")], [], none)).toBeUndefined()
    // More lines after the recorded text: another message, not this one.
    expect(keptTailFromPrompts("[Assistant]: ok\n[User]: delete\nonly the temporary files", [p("u1", "delete")], [], none)).toBeUndefined()
    // A /btw answered beside the chat, before and as the last entry: not in the way, not put back.
    expect(ids(keptTailFromPrompts("[Assistant]: ok\n[User]: go on\n[User]: /btw status?", [p("b1", "/btw old?"), p("u1", "go on"), p("b2", "/btw status?")], [], none))).toEqual(["u1"])
    // An older prompt agy wasn't given and isn't in the stretch: a handoff.
    expect(keptTailFromPrompts("[Assistant]: ok\n[User]: go on", [p("u0", "lost"), p("u1", "go on")], [], none)).toBeUndefined()
    // One agy missed before a slash command it ran alone, the command, its output, then B: a handoff,
    // never B alone (the missed one would be lost).
    const ran = (id: string) => id === "c1"
    expect(keptTailFromPrompts("[User]: fix A\n[User]: /context\n[Assistant]: context 10%\n[User]: B", [p("u1", "fix A"), p("c1", "/context"), p("u2", "B")], [], ran)).toBeUndefined()
    // Two folded messages with the same text behind a notice: which one is the entry can't be told, so a handoff.
    expect(keptTailFromPrompts("[Assistant]: ok\n[User]: continue\n[Assistant]: cooldown\n[User]: continue", [p("u1", "continue"), p("u2", "continue")], [], none)).toBeUndefined()
    // A message already after the checkpoint isn't a folded one (after a restart, one recorded with the same text).
    expect(keptTailFromPrompts("[Assistant]: ok\n[User]: continue", [p("u2", "continue")], [], none, new Set(["u2"]))).toBeUndefined()
  })

  test("4c: a handoff records what its text carried whole: earlier messages another model answered too", async () => {
    const { bridge, prompts } = makeHost()
    try {
      const first = await step(bridge, [user("hi", "msg_u1")])
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done
      for (const id of ["msg_folded", "msg_x", "msg_u2", "msg_later"]) bridge.rememberPrompt(SID, { id, text: id, attachments: false })
      const other = { role: "assistant", content: [{ type: "text", text: "from another model" }] }
      const next = await step(bridge, [user("hi", "msg_u1"), reply("hello"), user("for the other model", "msg_x"), other, user("back to agy", "msg_u2")])
      await tick(5)
      expect(prompts.at(-1)!.text).toContain("for the other model")
      expect(bridge.wasDelivered(SID, "msg_x")).toBe(true)
      expect(bridge.wasDelivered(SID, "msg_u2")).toBe(true)
      // Prompts recorded up to this turn's (folded ones too, which are no messages) are settled; a later one stays.
      expect((bridge as any).recordedPrompts.get(SID)?.map((p: any) => p.id)).toEqual(["msg_later"])
      // A turn whose latest message is a checkpoint: settled through the prompts sent before it (OpenCode's
      // IDs sort by creation), whatever their text; one queued since, a "continue" twin too, stays.
      ;(bridge as any).recordedPrompts.delete(SID)
      for (const [id, text] of [["msg_2990a0000001", "continue"], ["msg_2990b0000001", "continue"], ["msg_2990d0000001", "continue"]]) {
        bridge.rememberPrompt(SID, { id, text, attachments: false })
      }
      bridge.settlePrompts(SID, new Set(["msg_2990c0000001"]), "msg_2990c0000001")
      expect((bridge as any).recordedPrompts.get(SID)?.map((p: any) => p.id)).toEqual(["msg_2990d0000001"])
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await next.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("4d: an earlier message with a file isn't counted as given by a text handoff; agy's wake-up report doesn't answer a foreign checkpoint", () => {
    const sent: string[] = []
    const shot = { role: "user", content: [{ type: "text", text: "what is this?" }, { type: "file", mediaType: "image/png", data: PNG }], providerOptions: { antigravityAcp: { messageId: "msg_shot" } } }
    buildTextOnlyHandoffPromptBlocks([user("hi", "msg_u1"), shot, user("newest", "msg_new")] as any, {
      maxChars: 16_000,
      onSent: (m: any) => sent.push(m.providerOptions.antigravityAcp.messageId),
    })
    expect(sent).toEqual(["msg_u1", "msg_new"])
    const checkpoint = { id: "cp_f", role: "user", content: [{ type: "text", text: "<conversation-checkpoint>\nThe following is a summary and serialized record of earlier conversation.\n<summary>\nother\n</summary>\n</conversation-checkpoint>" }] }
    const report = { role: "assistant", content: [{ type: "text", text: "build finished" }], providerOptions: { "antigravity-acp": { acp: true } } }
    expect(findUnansweredForeignCheckpoint([checkpoint, user(WAKE_TEXT, "msg_w"), report, user("next", "msg_n")], "antigravity-acp")).toBe("cp_f")
    // A real reply of agy's after it still answers it.
    expect(findUnansweredForeignCheckpoint([checkpoint, user("go", "msg_g"), report, user("next", "msg_n")], "antigravity-acp")).toBeUndefined()
    // agy's reply to a message that came with a wake-up is a real reply: it answered the other model's turn's handoff.
    const otherTurn = { role: "assistant", content: [{ type: "text", text: "from another model" }] }
    expect(hasUnseenNonAcpAssistantHistory([reply("hello"), user("q", "msg_q"), otherTurn, user("back", "msg_b"), user(WAKE_TEXT, "msg_w"), report, user("next", "msg_n")] as any, "antigravity-acp")).toBe(false)
    // A message cut short by a notice, then a wake-up and its report: still a report (the notice ends A's turn).
    const notice = localNotice("cooldown")
    expect(findUnansweredForeignCheckpoint([checkpoint, user("A", "msg_a"), notice, user(WAKE_TEXT, "msg_w"), report, user("B", "msg_b")], "antigravity-acp")).toBe("cp_f")
    // The plugin's marked report: a report even after a message a failed turn took (it goes again).
    const marked = { role: "assistant", content: [{ type: "text", text: "build finished" }], providerOptions: { "antigravity-acp": { acp: true, wakeReport: true } } }
    expect(skipNonReply([user("A", "msg_a"), user(WAKE_TEXT, "msg_w"), marked], 2)).toBe(0)
    // The delivery walk's rule agrees: a reply to a message that came with a wake-up is a real reply.
    expect(skipNonReply([user("U", "msg_u"), user(WAKE_TEXT, "msg_w"), report], 2)).toBeUndefined()
    expect(skipNonReply([reply("x"), user(WAKE_TEXT, "msg_w"), report], 2)).toBe(0)
    // Nor does it hide another model's turn, or cut a catch-up short of the checkpoint.
    const other = { role: "assistant", content: [{ type: "text", text: "from another model" }] }
    expect(hasUnseenNonAcpAssistantHistory([reply("hello"), user("q", "msg_q"), other, user(WAKE_TEXT, "msg_w"), report, user("next", "msg_n")] as any, "antigravity-acp")).toBe(true)
    expect(promptSinceOwnReply([reply("hello"), checkpoint, user(WAKE_TEXT, "msg_w"), report, user("next", "msg_n")] as any, "antigravity-acp").map((m: any) => m.id ?? m.providerOptions?.antigravityAcp?.messageId ?? m.role))
      .toEqual(["cp_f", "msg_w", "assistant", "msg_n"])
  })

  test("4e: a wake-up with the user's message drops only the new wake-up: an earlier report still doesn't hide another model's turn", async () => {
    const { bridge, prompts } = makeHost()
    try {
      const first = await step(bridge, [user("hi", "msg_u1")])
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done
      const other = { role: "assistant", content: [{ type: "text", text: "from another model" }] }
      const next = await step(bridge, [
        user("hi", "msg_u1"), reply("hello"), user("for the other model", "msg_x"), other,
        user(WAKE_TEXT, "msg_w1"), reply("build finished"), user(WAKE_TEXT, "msg_w2"), user("back to agy", "msg_u2"),
      ])
      await tick(5)
      // A handoff: the other model's turn goes to agy as history.
      expect(prompts.at(-1)!.text).toContain("from another model")
      expect(prompts.at(-1)!.text).not.toContain(WAKE_TEXT)
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await next.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("4f: a handoff through a checkpoint settles the prompts sent before it, and keeps one queued since", async () => {
    const { bridge, prompts } = makeHost()
    try {
      const first = await step(bridge, [user("hi", "msg_2990a0000001")])
      prompts[0].resolve({ stopReason: "end_turn" })
      await first.done
      for (const id of ["msg_2990b0000001", "msg_2990b0000002", "msg_2990e0000001"]) bridge.rememberPrompt(SID, { id, text: id, attachments: false })
      const checkpoint = { role: "user", content: [{ type: "text", text: "<conversation-checkpoint>\nThe following is a summary and serialized record of earlier conversation.\n<summary>\nearlier\n</summary>\n</conversation-checkpoint>" }], providerOptions: { antigravityAcp: { messageId: "msg_2990c0000001" } } }
      const other = { role: "assistant", content: [{ type: "text", text: "from another model" }] }
      const next = await step(bridge, [checkpoint, other, user("back to agy", "msg_2990d0000001")])
      await tick(5)
      expect(prompts.at(-1)!.text).toContain("from another model")
      expect((bridge as any).recordedPrompts.get(SID)?.map((p: any) => p.id)).toEqual(["msg_2990e0000001"])
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await next.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("4b: a checkpoint too big for the handoff loses part of its summary, never its recent messages", () => {
    const checkpoint = { role: "user", content: [{ type: "text", text: `<conversation-checkpoint>\nThe following is a summary and serialized record of earlier conversation.\n<summary>\n${"old detail. ".repeat(3_000)}\n</summary>\n<recent-context>\n[Assistant]: done\n[User]: now rename the file\n</recent-context>\n</conversation-checkpoint>` }], providerOptions: { antigravityAcp: { messageId: "cp" } } }
    const blocks = buildTextOnlyHandoffPromptBlocks([checkpoint, user("newest", "msg_new")] as any, { maxChars: 4_000 })
    const text = blocks.map((b: any) => b.text ?? "").join("")
    expect(text).toContain("[User]: now rename the file")
    expect(text).toContain("<summary>")
    expect(text).toContain("[truncated]")
    expect(text.length).toBeLessThan(4_400)
    // Recent messages too long by themselves: their end stays, and the summary's start.
    const long = { ...checkpoint, content: [{ type: "text", text: checkpoint.content[0].text.replace("[Assistant]: done", `[Assistant]: ${"r".repeat(20_000)}`) }] }
    const both = buildTextOnlyHandoffPromptBlocks([long, user("newest", "msg_new")] as any, { maxChars: 4_000 }).map((b: any) => b.text ?? "").join("")
    expect(both).toContain("[User]: now rename the file")
    expect(both.match(/old detail\./g)!.length).toBeGreaterThan(80)
    expect(both.match(/r{9,}/)![0].length).toBeGreaterThan(1_500)
    expect(both.length).toBeLessThan(4_400)
  })

  test("title: the wrapper is the outer tag, even when the first message quotes the other one", () => {
    const request = "Generate a title for this conversation:\n<message>\nexplain <conversation>example</conversation> tags\n</message>"
    expect(titleFromRequest(request)).toBe("explain <conversation>example</conversation> tags")
    // A long current title, clipped among the candidates: still recognised, and given back whole.
    const long = "a".repeat(70)
    const regen = `Generate a title for this conversation:\n<conversation>\nOriginal request:\n${long}\n</conversation>\nCurrent title: ${long}\nReply with only a different title.`
    expect(titleFromRequest(regen)).toBe(long)
  })
})
