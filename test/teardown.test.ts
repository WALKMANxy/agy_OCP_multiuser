import { describe, expect, mock, spyOn, test } from "bun:test"
import * as childProcess from "node:child_process"
import { EventEmitter } from "node:events"
import { PassThrough } from "node:stream"
import { AcpProcess } from "../src/acp-client.js"

/** A live child whose stdin fails: it only exits when signalled. */
function liveChild() {
  const child: any = new EventEmitter()
  child.stdin = new PassThrough()
  child.stdout = new PassThrough()
  child.stderr = new PassThrough()
  child.pid = 424242
  child.exitCode = null
  child.signalCode = null
  const signals: string[] = []
  const exitOn = (sig: string) => {
    signals.push(sig)
    if (child.exitCode !== null || child.signalCode !== null) return
    child.signalCode = sig
    queueMicrotask(() => {
      child.emit("exit", null, sig)
      child.emit("close", null, sig)
    })
  }
  child.kill = mock((sig: string) => (exitOn(sig), true))
  return { child, signals, exitOn }
}

function withLiveChild(run: (fake: ReturnType<typeof liveChild>, proc: AcpProcess) => Promise<void>) {
  return async () => {
    const fake = liveChild()
    const spawn = spyOn(childProcess, "spawn").mockReturnValue(fake.child)
    // POSIX signals the process group through process.kill: route it to the fake, never a real pid.
    const kill = spyOn(process, "kill").mockImplementation(((_pid: number, sig: string) => (fake.exitOn(sig), true)) as any)
    try {
      await run(fake, new AcpProcess({ cwd: process.cwd(), binaryPath: "mock-agy" }))
    } finally {
      spawn.mockRestore()
      kill.mockRestore()
    }
  }
}

describe("teardown after a stdin failure", () => {
  test("a pending request fails at once when stdin errors", withLiveChild(async ({ child }, proc) => {
    const request = proc.request("initialize", {}, 0)
    child.stdin.emit("error", Object.assign(new Error("write EPIPE"), { code: "EPIPE" }))
    await expect(request).rejects.toThrow("EPIPE")
    expect(proc.isClosed).toBe(true)
  }))

  test("dispose still stops a child that is running after its stdin failed", withLiveChild(async ({ child, signals }, proc) => {
    child.stdin.emit("error", Object.assign(new Error("write EPIPE"), { code: "EPIPE" }))
    await proc.dispose()
    expect(signals[0]).toBe("SIGTERM")
    expect(child.signalCode).toBe("SIGTERM")
  }))

  test("killImmediate still stops a child that is running after its stdin failed", withLiveChild(async ({ child, signals }, proc) => {
    child.stdin.emit("error", Object.assign(new Error("write EPIPE"), { code: "EPIPE" }))
    proc.killImmediate()
    expect(signals[0]).toBe("SIGTERM")
    await new Promise((r) => setTimeout(r, 0))
    expect(child.signalCode).toBe("SIGTERM")
  }))

  test("a second teardown does not signal again", withLiveChild(async ({ signals }, proc) => {
    proc.killImmediate()
    await proc.dispose()
    expect(signals).toEqual(["SIGTERM"])
  }))

  test("a child that never started is not signalled and dispose returns at once", async () => {
    const fake = liveChild()
    fake.child.pid = undefined
    const spawn = spyOn(childProcess, "spawn").mockReturnValue(fake.child)
    try {
      const proc = new AcpProcess({ cwd: process.cwd(), binaryPath: "mock-agy" })
      fake.child.emit("error", Object.assign(new Error("spawn mock-agy ENOENT"), { code: "ENOENT" }))
      const started = Date.now()
      await proc.dispose()
      expect(Date.now() - started).toBeLessThan(500)
      expect(fake.signals).toEqual([])
    } finally {
      spawn.mockRestore()
    }
  })
})
