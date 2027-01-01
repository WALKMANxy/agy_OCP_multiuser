import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { QUIET_TEXT } from "../src/session-bridge.js"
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

const mainPrompts = (prompts: Array<{ sid: string; text: string }>) => prompts.filter((p) => p.sid === ACP).map((p) => p.text)

describe("/btw: ask without interrupting", () => {
  test("as a message: answered on a fork of agy's session as a local reply; agy's conversation gets nothing", async () => {
    const { bridge, prompts, update, forks, closed, modes } = makeHost()
    try {
      const turn = await step(bridge, [user("start the server", "msg_u1")])
      update(command("c1", "npm run dev", { IsDaemon: true }))
      prompts[0].resolve({ stopReason: "end_turn" })
      await turn.done
      const side = await step(bridge, [user("start the server", "msg_u1"), reply("started"), user("/btw is the server ok?", "msg_b1")])
      await tick()
      expect(forks).toEqual([ACP])
      const asked = prompts.find((p) => p.sid === "fork-1")!
      expect(asked.text).toContain("is the server ok?")
      expect(asked.text).toContain("`npm run dev`")
      expect(modes).toContainEqual(["fork-1", "default"])
      // The fork's own output never reaches the chat's turn handling.
      update(chunk("Yes, it is running."), "fork-1")
      asked.resolve({ stopReason: "end_turn" })
      await side.done
      expect(texts(side.parts)).toEqual(["Yes, it is running."])
      const finish = side.parts.find((p) => p.type === "finish")
      expect(finish.finishReason.raw).toBe("side_question")
      expect(finish.providerMetadata["antigravity-acp"]).toEqual({ localStatus: true })
      expect(mainPrompts(prompts)).toEqual(["start the server"])
      await tick()
      expect(closed).toContain("fork-1")
    } finally {
      await bridge.disposeAll()
    }
  })

  test("with Send now during a turn: asked at once, the answer joins the running reply, agy's turn is untouched", async () => {
    const { bridge, prompts, update } = makeHost()
    try {
      const turn = await step(bridge, [user("run the tests", "msg_u1")])
      update(chunk("Running them."))
      expect(bridge.steerSession(SID, "msg_b1", "/btw how long is left?")).toBe(true)
      await tick()
      const asked = prompts.find((p) => p.sid === "fork-1")!
      update(chunk("About a minute."), "fork-1")
      asked.resolve({ stopReason: "end_turn" })
      await tick()
      // Shown at the next block boundary (here: agy's next tool call).
      update(command("c1", "npm test"))
      update(commandEnd("c1", "npm test"))
      prompts[0].resolve({ stopReason: "end_turn" })
      await turn.done
      expect(texts(turn.parts)).toEqual(["Running them.", "/btw how long is left?\n\nAbout a minute."])
      expect(finishes(turn.parts)).toEqual(["end_turn"])
      expect(mainPrompts(prompts)).toEqual(["run the tests"])
      // OpenCode delivers the message later: nothing more is shown, nothing goes to agy.
      const delivered = await step(bridge, [user("run the tests", "msg_u1"), reply("Running them."), user("/btw how long is left?", "msg_b1")])
      await delivered.done
      expect(texts(delivered.parts)).toEqual([QUIET_TEXT])
      expect(finishes(delivered.parts)).toEqual(["side_question_shown"])
      expect(mainPrompts(prompts)).toEqual(["run the tests"])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("with Send now: an answer that comes after agy's own still shows, in the reply OpenCode's delivery goes on in", async () => {
    const { bridge, prompts, update } = makeHost()
    try {
      const turn = await step(bridge, [user("run the tests", "msg_u1")])
      bridge.requestDelivery(SID, "msg_f1")
      update(chunk("Running them."))
      await turn.done
      expect(bridge.steerSession(SID, "msg_b1", "/btw how long is left?")).toBe(true)
      await tick()
      const next = await step(bridge, [user("run the tests", "msg_u1"), reply("Running them."), user("and lint", "msg_f1"), user("/btw how long is left?", "msg_b1")])
      update(chunk("Done."))
      for (const prompt of prompts.filter((p) => p.sid === ACP)) prompt.resolve({ stopReason: "end_turn" })
      await tick(20)
      update(chunk("About a minute."), "fork-1")
      prompts.find((p) => p.sid === "fork-1")!.resolve({ stopReason: "end_turn" })
      await next.done
      expect(texts(next.parts)).toEqual(["Done.", "/btw how long is left?\n\nAbout a minute."])
      expect(finishes(next.parts)).toEqual(["end_turn"])
    } finally {
      await bridge.disposeAll()
    }
  })

  for (const how of ["Stop", "failure", "Stop while only the side answer is out"] as const) test(`with Send now: a reply that ends by ${how} doesn't wait for the side answer`, async () => {
    const { bridge, prompts, update } = makeHost()
    try {
      const turn = await step(bridge, [user("run the tests", "msg_u1")])
      bridge.requestDelivery(SID, "msg_f1")
      update(chunk("Running them."))
      await turn.done
      expect(bridge.steerSession(SID, "msg_b1", "/btw how long is left?")).toBe(true)
      await tick()
      const abort = new AbortController()
      const next = await step(bridge, [user("run the tests", "msg_u1"), reply("Running them."), user("and lint", "msg_f1"), user("/btw how long is left?", "msg_b1")], abort.signal)
      const main = prompts.filter((p) => p.sid === ACP)
      if (how === "Stop") await bridge.handleInterrupt(SID, "Interrupted by user")
      else if (how === "failure") for (const prompt of main) prompt.reject(new Error("the prompt failed"))
      else {
        for (const prompt of main) prompt.resolve({ stopReason: "end_turn" })
        await tick(20)
        abort.abort()
      }
      expect(await Promise.race([next.done.then(() => "ended"), tick(1_000).then(() => "waiting")])).toBe("ended")
      expect(texts(next.parts).join("")).not.toContain("/btw")
      expect(next.parts.at(-1).type).toBe(how === "failure" ? "error" : "finish")
    } finally {
      await bridge.disposeAll()
    }
  })

  test("the fork may not run or change anything: its approvals are refused, its questions declined", async () => {
    const { bridge, prompts, permission, elicitation } = makeHost()
    try {
      const turn = await step(bridge, [user("run the tests", "msg_u1")])
      expect(bridge.steerSession(SID, "msg_b1", "/btw check the log")).toBe(true)
      await tick()
      const options = [{ optionId: "allow", kind: "allow_once" }, { optionId: "reject", kind: "reject_once" }]
      const toolCall = { name: "run_command", kind: "execute", title: "rm -rf build" }
      expect(await permission({ sessionId: "fork-1", toolCall, options })).toEqual({ outcome: "selected", optionId: "reject" })
      expect(await elicitation({ sessionId: "fork-1", mode: "form", message: "Which?" })).toEqual({ action: "decline" })
      // The chat's own session (Auto mode) is approved as before.
      expect(await permission({ sessionId: ACP, toolCall, options })).toEqual({ outcome: "selected", optionId: "allow" })
      prompts.find((p) => p.sid === "fork-1")!.resolve({ stopReason: "end_turn" })
      prompts[0].resolve({ stopReason: "end_turn" })
      await turn.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("with no live agy: the reply says so and nothing is started", async () => {
    const { bridge, prompts, forks } = makeHost()
    try {
      const side = await step(bridge, [user("/btw anything running?", "msg_b1")])
      await side.done
      expect(texts(side.parts)).toEqual(["Antigravity isn't running in this chat right now, so there's nothing to ask beside. Send your question as a normal message."])
      expect(prompts).toEqual([])
      expect(forks).toEqual([])
    } finally {
      await bridge.disposeAll()
    }
  })

  test("queued with a real message: agy gets only the real one, the answer is added before the reply's end", async () => {
    const { bridge, prompts, update } = makeHost()
    try {
      const turn = await step(bridge, [user("start", "msg_u1")])
      prompts[0].resolve({ stopReason: "end_turn" })
      await turn.done
      const next = await step(bridge, [user("start", "msg_u1"), reply("ok"), user("/btw what did you change?", "msg_b1"), user("now deploy", "msg_u2")])
      await tick()
      expect(mainPrompts(prompts)).toEqual(["start", "now deploy"])
      const asked = prompts.find((p) => p.sid === "fork-1")!
      update(chunk("Only the README."), "fork-1")
      asked.resolve({ stopReason: "end_turn" })
      update(chunk("Deployed."))
      prompts.find((p) => p.text === "now deploy")!.resolve({ stopReason: "end_turn" })
      await next.done
      expect(texts(next.parts)).toEqual(["Deployed.", "/btw what did you change?\n\nOnly the README."])
      const note = next.parts.find((p) => p.type === "text-start" && p.id.startsWith("n_side"))
      expect(note.providerMetadata["antigravity-acp"]).toEqual({ acp: true, pluginNote: true })
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a side answer in an agy reply is left out of a handoff to another model", async () => {
    const { buildTextOnlyHandoffPromptBlocks } = await import("../src/history-sanitizer.js")
    const blocks = buildTextOnlyHandoffPromptBlocks([
      user("build it"),
      { role: "assistant", content: [
        { type: "text", text: "Built." },
        { type: "text", text: "/btw why?\n\nBecause.", providerOptions: { "antigravity-acp": { acp: true, pluginNote: true } } },
      ] },
      user("next"),
    ] as any)
    const text = blocks.map((b: any) => b.text).join("\n")
    expect(text).toContain("Built.")
    expect(text).not.toContain("Because.")
  })
})
