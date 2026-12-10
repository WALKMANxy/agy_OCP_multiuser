import { describe, expect, spyOn, test } from "bun:test"
import { AcpProcess, RESUME_TIMEOUT_MS } from "../src/acp-client.js"

describe("session/resume time limit", () => {
  test("a resume gets two minutes, not twenty seconds", async () => {
    const request = spyOn(AcpProcess.prototype as any, "request").mockResolvedValue({})
    try {
      const proc = Object.create(AcpProcess.prototype) as AcpProcess
      ;(proc as any).mapPath = (p: string) => p
      await proc.resumeSession({ sessionId: "acp-1", cwd: "/repo" })
      expect(request).toHaveBeenCalledTimes(1)
      expect(request.mock.calls[0]?.[0]).toBe("session/resume")
      expect(request.mock.calls[0]?.[2]).toBe(RESUME_TIMEOUT_MS)
      expect(RESUME_TIMEOUT_MS).toBeGreaterThanOrEqual(120_000)
    } finally {
      request.mockRestore()
    }
  })
})
