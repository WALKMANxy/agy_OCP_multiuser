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

  test("the real client passes the reset's cancel signal to the resume request, which rejects with its reason", async () => {
    const proc = Object.create(AcpProcess.prototype) as AcpProcess
    // Just enough of a live process for request(): an open pipe that swallows the write.
    Object.assign(proc as any, {
      mapPath: (p: string) => p,
      closed: false,
      nextId: 1,
      pending: new Map(),
      write: () => true,
      proc: { stdin: { write: () => true } },
    })
    const abort = new AbortController()
    const resuming = proc.resumeSession({ sessionId: "acp-1", cwd: "/repo" }, abort.signal)
    const reason = new Error("stale start")
    abort.abort(reason)
    await expect(resuming).rejects.toBe(reason)
    expect((proc as any).pending.size).toBe(0)
  })
})
