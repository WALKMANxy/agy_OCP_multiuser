import { describe, expect, test } from "bun:test"
import { finishes, makeHost, SID, step, texts, tick, user } from "./session-host-helpers.js"

const TOOLS = { skill: { description: "", input: { type: "object", properties: {} } } }
const PROFILE = "antigravity-acp"

/** OpenCode's continuation: the turn so far, agy's call and its result (agy's call carries its marker). */
const continuation = (callId: string, after: any[] = []) => [
  user("go", "msg_u1"),
  { role: "assistant", content: [{ type: "tool-call", toolCallId: callId, toolName: "skill", input: {}, providerOptions: { [PROFILE]: { acp: true } } }] },
  { role: "tool", content: [{ type: "tool-result", toolCallId: callId, toolName: "skill", output: { type: "text", value: "loaded" } }] },
  ...after,
]

async function turnWithRelayedCall() {
  const host = makeHost()
  host.bridge.updateContextSnapshot(SID, { systemText: "", agent: "build", tools: TOOLS } as any)
  const first = await step(host.bridge, [user("go", "msg_u1")])
  const relayed = (host.bridge as any).handleIncomingMcpCall(SID, "skill", {}, new AbortController().signal)
  await first.done
  const call = first.parts.find((p: any) => p.type === "tool-call")
  expect(finishes(first.parts)).toEqual(["tool_calls"])
  return { ...host, relayed, callId: call.toolCallId as string }
}

describe("a tool result for a turn that has ended", () => {
  for (const how of ["agy exits", "the turn is ended"] as const) {
    test(`after ${how}, the result ends locally and agy doesn't get the old message again`, async () => {
      const { bridge, prompts, relayed, callId } = await turnWithRelayedCall()
      try {
        if (how === "agy exits") prompts[0].reject(new Error("agy acp exited unexpectedly"))
        else await bridge.handleInterrupt(SID, "Session execution failed", "failed")
        await relayed
        await tick(10)
        const late = await step(bridge, continuation(callId))
        await late.done
        expect(prompts.map((p) => p.text)).toEqual(["go"])
        expect(finishes(late.parts)).toEqual(["dead_turn_continuation"])
        expect(texts(late.parts).join("")).toContain("Send a message to continue")
      } finally {
        await bridge.disposeAll()
      }
    })
  }

  test("a message sent after the result still goes to agy", async () => {
    const { bridge, prompts, relayed, callId } = await turnWithRelayedCall()
    try {
      prompts[0].reject(new Error("agy acp exited unexpectedly"))
      await relayed
      await tick(10)
      const next = await step(bridge, continuation(callId, [user("try again", "msg_u2")]))
      await tick(10)
      expect(prompts.at(-1)?.text).toContain("try again")
      prompts.at(-1)!.resolve({ stopReason: "end_turn" })
      await next.done
    } finally {
      await bridge.disposeAll()
    }
  })

  test("a turn still waiting for the result gets it as before", async () => {
    const { bridge, prompts, relayed, callId, update } = await turnWithRelayedCall()
    try {
      const second = await step(bridge, continuation(callId))
      expect(await relayed).toMatchObject({ isError: false, content: [{ text: "loaded" }] })
      update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "done" } })
      prompts[0].resolve({ stopReason: "end_turn" })
      await second.done
      expect(texts(second.parts)).toEqual(["done"])
      expect(prompts.map((p) => p.text)).toEqual(["go"])
    } finally {
      await bridge.disposeAll()
    }
  })
})
