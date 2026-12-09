import { describe, expect, spyOn, test } from "bun:test"
import * as childProcess from "node:child_process"
import { EventEmitter } from "node:events"
import { PassThrough } from "node:stream"
import { AcpProcess } from "../src/acp-client.js"
import { checkWslAgyBinary, listWslDistros } from "../src/profiles.js"
import { createAgyUsageFetcher } from "../src/usage.js"
import { resolveWslPowershell } from "../src/wsl-stdio-bridge.js"

const runner = { type: "wsl", distro: "Ubuntu" } as const
const linuxLog = "agy: démarrage 🐧\n"
const windowsLog = "Failed to attach disk 'C:\\WSL\\ext4.vhdx': file not found.\r\n" +
  "Error code: Wsl/Service/CreateInstance/MountDisk/ERROR_FILE_NOT_FOUND"
const mixedLog = Buffer.concat([Buffer.from(linuxLog), Buffer.from(windowsLog, "utf16le")])

function fakeSpawn() {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    pid: 123,
    exitCode: null as number | null,
    signalCode: null,
  })
  const spawn = spyOn(childProcess, "spawn").mockReturnValue(child as any)
  return {
    child,
    spawn,
    exit(bytes: Buffer, code = 255) {
      child.exitCode = code
      child.emit("exit", code, null)
      // Node can emit exit before the last pipe data. Split at odd byte offsets
      // and across multibyte characters to exercise the real capture path.
      for (let i = 0; i < bytes.length; i += 3) child.stderr.write(bytes.subarray(i, i + 3))
      child.emit("close", code, null)
    },
  }
}

describe("WSL subprocess output", () => {
  test("ACP waits for WSL stderr and decodes mixed output in its exit error", async () => {
    const { spawn, exit } = fakeSpawn()
    try {
      let exitReports = 0
      const proc = new AcpProcess({ cwd: process.cwd(), runner, onExit: () => { exitReports++ } })
      const initialized = proc.initialize()
      exit(mixedLog)
      await expect(initialized).rejects.toThrow("Failed to attach disk")
      expect(exitReports).toBe(1)
      expect(spawn.mock.calls[0][2]?.env?.WSL_UTF8).toBe("1")
      await proc.dispose()
    } finally {
      spawn.mockRestore()
    }
  })

  test("quota preserves UTF-8 output on either side of older WSL diagnostics", async () => {
    const { spawn, exit } = fakeSpawn()
    try {
      const quota = createAgyUsageFetcher({ runnerConfig: runner })()
      exit(Buffer.concat([
        mixedLog, Buffer.from("\r\n", "utf16le"), Buffer.from("agy: café\n"),
      ]))
      const error = (await quota).error
      expect(error).toContain(linuxLog.trim())
      expect(error).toContain(windowsLog.split("\r\n")[0])
      expect(error).toContain("agy: café")
      expect(error).not.toContain("\0")
      expect(spawn.mock.calls[0][2]?.env?.WSL_UTF8).toBe("1")
    } finally {
      spawn.mockRestore()
    }
  })

  test("distro listing and binary probe request UTF-8 and accept UTF-16LE", async () => {
    const execFile = spyOn(childProcess, "execFile").mockImplementation((...args: any[]) => {
      const list = args[1][0] === "-l"
      const stdout = list ? "\ufeffUbuntu\r\ndocker-desktop\r\n" : "/home/user/bin/agy\n"
      const bytes = Buffer.from(stdout, "utf16le")
      args[3](null, args[2].encoding === "buffer" ? bytes : bytes.toString("utf8"), Buffer.alloc(0))
      return {} as any
    })
    try {
      expect(await listWslDistros("win32")).toEqual(["Ubuntu"])
      expect((await checkWslAgyBinary("Ubuntu")).resolvedPath).toBe("/home/user/bin/agy")
      for (const call of execFile.mock.calls) expect((call[2] as any).env?.WSL_UTF8).toBe("1")
    } finally {
      execFile.mockRestore()
    }
  })

  test("both interop checks request UTF-8 and accept UTF-16LE", async () => {
    const execFile = spyOn(childProcess, "execFile").mockImplementation((...args: any[]) => {
      const stdout = args[1][3] === "wslpath" ? "/mnt/c/Windows/powershell.exe\n" : "ok"
      const bytes = Buffer.from(stdout, "utf16le")
      args[3](null, args[2].encoding === "buffer" ? bytes : bytes.toString("utf8"), Buffer.alloc(0))
      return {} as any
    })
    try {
      expect(await resolveWslPowershell("Ubuntu", { wsl_utf8: "0" })).toEqual({ path: "/mnt/c/Windows/powershell.exe" })
      expect(execFile.mock.calls).toHaveLength(2)
      for (const call of execFile.mock.calls) {
        expect((call[2] as any).env).toEqual({ WSL_UTF8: "1" })
      }
    } finally {
      execFile.mockRestore()
    }
  })
})
