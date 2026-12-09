import { describe, expect, spyOn, test } from "bun:test"
import * as childProcess from "node:child_process"
import { EventEmitter } from "node:events"
import { PassThrough } from "node:stream"
import { Effect } from "effect"
import { AcpProcess } from "../src/acp-client.js"
import { checkWslAgyBinary, listWslDistros } from "../src/profiles.js"
import { SessionBridgeManager } from "../src/session-bridge.js"
import { createAgyUsageFetcher } from "../src/usage.js"
import { resolveWslPowershell } from "../src/wsl-stdio-bridge.js"

const runner = { type: "wsl", distro: "Ubuntu" } as const
const linuxLog = "agy: démarrage 🐧\n"
const windowsLog = "Failed to attach disk 'C:\\WSL\\ext4.vhdx': file not found.\r\n" +
  "Error code: Wsl/Service/CreateInstance/MountDisk/ERROR_FILE_NOT_FOUND"
const mixedLog = Buffer.concat([Buffer.from(linuxLog), Buffer.from(windowsLog, "utf16le")])
const missingDistro = "There is no distribution with the supplied name."
const repairHint = "Fix WSL (wsl -l -v) or switch this chat to another profile."
const startupMessage = "WSL couldn't start the 'Ubuntu' distro:"

function makeBridge(codeModeEnabled: boolean) {
  const cwd = process.cwd()
  return new SessionBridgeManager({
    storage: { get: () => Effect.succeed(undefined), set: () => Effect.void },
    session: { get: () => Effect.succeed({ directory: cwd }) },
  } as any, cwd, undefined, {
    profileId: "test-wsl-startup",
    runner,
    readDefaults: () => ({ codeModeEnabled, mode: "auto" }),
  })
}

async function sendTurn(bridge: SessionBridgeManager) {
  const { stream } = await bridge.createLanguageModel("gemini-4-neon").doStream({
    headers: { "x-opencode-session-id": "ses-wsl-startup" },
    prompt: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
  } as any)
  const parts = await Array.fromAsync(stream)
  expect(parts.filter((p) => p.type === "text-delta")).toHaveLength(1)
  expect(parts.at(-1)).toMatchObject({ type: "finish", finishReason: { unified: "stop", raw: "agy_wsl_unavailable" } })
  expect(parts.some((p) => p.type === "error")).toBe(false)
  const text = parts.find((p) => p.type === "text-delta")?.delta
  expect(text).toContain(startupMessage)
  expect(text).toContain(repairHint)
  expect(bridge.getState("ses-wsl-startup").lastError).toBe(text!)
  return text
}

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

describe("WSL startup failure", () => {
  test("Pure ACP reports a startup error from stdout once and lets a later turn try again", async () => {
    const bridge = makeBridge(false)
    try {
      for (const diagnostic of [missingDistro, windowsLog]) {
        const { child, spawn, exit } = fakeSpawn()
        spawn.mockImplementation(() => {
          queueMicrotask(() => {
            child.stdin.emit("error", Object.assign(new Error("broken pipe"), { code: "EPIPE" }))
            child.stdout.write(Buffer.from(diagnostic, "utf16le"))
            exit(Buffer.alloc(0))
          })
          return child as any
        })
        try {
          expect(await sendTurn(bridge)).toContain(diagnostic)
          expect(spawn).toHaveBeenCalledTimes(1)
        } finally {
          spawn.mockRestore()
        }
      }
    } finally {
      await bridge.disposeAll()
    }
  })

  test("the Code Mode probe stops a broken-distro turn without spawning ACP or disabling Code Mode", async () => {
    const bridge = makeBridge(true)
    const { child, spawn, exit } = fakeSpawn()
    spawn.mockImplementation(() => {
      queueMicrotask(() => exit(mixedLog))
      return child as any
    })
    const execFile = spyOn(childProcess, "execFile").mockImplementation((...args: any[]) => {
      const bytes = Buffer.from(windowsLog, "utf16le")
      args[3](new Error("process exited"), Buffer.alloc(0), bytes)
      return {} as any
    })
    try {
      expect(await sendTurn(bridge)).toContain("Failed to attach disk")
      expect(execFile).toHaveBeenCalledTimes(1)
      expect(spawn).not.toHaveBeenCalled()
      expect(bridge.getState("ses-wsl-startup").codeModeEnabled).toBe(true)
    } finally {
      await bridge.disposeAll()
      execFile.mockRestore()
      spawn.mockRestore()
    }
  })

  test("quota surfaces a WSL error on stdout even when Linux writes to stderr", async () => {
    const { child, spawn, exit } = fakeSpawn()
    try {
      const quota = createAgyUsageFetcher({ runnerConfig: runner })()
      child.stdout.write("The specified distribution is not registered.")
      exit(Buffer.from(linuxLog))
      expect((await quota).error).toContain(`${startupMessage} The specified distribution is not registered.`)
      expect((await quota).error).toContain(repairHint)
    } finally {
      spawn.mockRestore()
    }
  })

  test("the binary probe reports startup diagnostics rather than a missing CLI", async () => {
    const execFile = spyOn(childProcess, "execFile").mockImplementation((...args: any[]) => {
      args[3](new Error("process exited"), Buffer.from("Error code: Wsl/Service/WSL_E_DISTRO_NOT_FOUND"), Buffer.alloc(0))
      return {} as any
    })
    try {
      expect(await checkWslAgyBinary("Ubuntu")).toMatchObject({
        installed: false,
        error: expect.stringContaining(startupMessage),
      })
    } finally {
      execFile.mockRestore()
    }
  })

  test("a real agy crash through WSL keeps the generic exit error and decoded tail", async () => {
    const { spawn, exit } = fakeSpawn()
    try {
      const proc = new AcpProcess({ cwd: process.cwd(), runner })
      const init = proc.initialize()
      exit(Buffer.from(linuxLog))
      await expect(init).rejects.toThrow(`agy acp exited unexpectedly (code=255, signal=null)\n${linuxLog.trim()}`)
    } finally {
      spawn.mockRestore()
    }
  })
})
