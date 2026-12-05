import { describe, expect, test } from "bun:test"
import { AcpProcess } from "../src/acp-client.js"

describe("permission requests without a handler", () => {
  test("are cancelled, never auto-approved", async () => {
    const fallback = (AcpProcess.prototype as any).fallbackAutoSelect
    const outcome = await fallback.call({}, {
      sessionId: "s",
      options: [
        { optionId: "allow_once", kind: "allow_once", name: "Allow" },
        { optionId: "reject_once", kind: "reject_once", name: "Reject" },
      ],
    })
    expect(outcome).toEqual({ outcome: "cancelled" })
  })
})
