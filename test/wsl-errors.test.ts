import { describe, expect, spyOn, test } from "bun:test"
import * as childProcess from "node:child_process"
import { EventEmitter } from "node:events"
import { PassThrough } from "node:stream"
import { Effect, Stream } from "effect"
import { AcpProcess } from "../src/acp-client.js"
import plugin from "../src/index.js"
import { checkWslAgyBinary, listWslDistros, type AcpRunnerConfig } from "../src/profiles.js"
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

function makeBridge(codeModeEnabled: boolean, bridgeRunner: AcpRunnerConfig = runner) {
  const cwd = process.cwd()
  return new SessionBridgeManager({
    storage: { get: () => Effect.succeed(undefined), set: () => Effect.void },
    session: { get: () => Effect.succeed({ directory: cwd }) },
  } as any, cwd, undefined, {
    profileId: "test-wsl-startup",
    runner: bridgeRunner,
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

function fakeChild() {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    exitCode: null as number | null,
    signalCode: null,
    kill: () => { queueMicrotask(() => exit(Buffer.alloc(0), 0)); return true },
  })
  function exit(bytes: Buffer, code = 255) {
    child.exitCode = code
    child.emit("exit", code, null)
    // Node can emit exit before the last pipe data. Split at odd byte offsets
    // and across multibyte characters to exercise the real capture path.
    for (let i = 0; i < bytes.length; i += 3) child.stderr.write(bytes.subarray(i, i + 3))
    child.emit("close", code, null)
  }
  return { child, exit }
}

function fakeSpawn() {
  const fake = fakeChild()
  return { ...fake, spawn: spyOn(childProcess, "spawn").mockReturnValue(fake.child as any) }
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

  test("ACP reports WSL exit even if stdio stays open", async () => {
    const { child, spawn } = fakeSpawn()
    let exitReports = 0
    const proc = new AcpProcess({ cwd: process.cwd(), runner, onExit: () => { exitReports++ } })
    try {
      const request = proc.request("initialize", {}, 3500)
      child.exitCode = 255
      child.emit("exit", 255, null)
      child.stderr.write(Buffer.from(windowsLog, "utf16le"))

      await expect(request).rejects.toThrow(startupMessage)
      expect(exitReports).toBe(1)
      expect(child.stderr.destroyed).toBe(true)
      child.emit("close", 255, null)
      expect(exitReports).toBe(1)
    } finally {
      await proc.dispose()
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

  test("distro listing preserves BOM-less UTF-16LE names that do not start with ASCII", async () => {
    const execFile = spyOn(childProcess, "execFile").mockImplementation((...args: any[]) => {
      args[3](null, Buffer.from("Ubuntu\r\n中文\r\nÉclair\r\n", "utf16le"), Buffer.alloc(0))
      return {} as any
    })
    try {
      expect(await listWslDistros("win32")).toEqual(["Ubuntu", "中文", "Éclair"])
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

describe("WSL cold start", () => {
  test("the interop check gives a stopped distro time to boot, and says so when it never answers", async () => {
    const execFile = spyOn(childProcess, "execFile").mockImplementation((...args: any[]) => {
      args[3](Object.assign(new Error("timed out"), { killed: true, signal: "SIGTERM" }), Buffer.alloc(0), Buffer.alloc(0))
      return {} as any
    })
    try {
      expect(await resolveWslPowershell("Ubuntu", {})).toEqual({
        error: 'WSL distro "Ubuntu" did not answer within 60 seconds',
      })
      expect((execFile.mock.calls[0]![2] as any).timeout).toBe(60_000)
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

  for (const prefix of ["Codice errore", "Код ошибки", "エラー コード"]) {
    for (const encoding of ["utf8", "utf16le"] as const) {
      test(`quota recognizes a WSL error after "${prefix}" (${encoding})`, async () => {
        const { spawn, exit } = fakeSpawn()
        try {
          const diagnostic = `${prefix}: Wsl/Service/CreateInstance/MountDisk/ERROR_FILE_NOT_FOUND`
          const output = encoding === "utf16le" ? `\ufeff${diagnostic}\r\n` : `${diagnostic}\r\n`
          const quota = createAgyUsageFetcher({ runnerConfig: runner })()
          exit(Buffer.from(output, encoding))
          expect((await quota).error).toBe(`${startupMessage} ${diagnostic}\n${repairHint}`)
        } finally {
          spawn.mockRestore()
        }
      })
    }
  }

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

  for (const path of [
    "/usr/lib/wsl/lib/libd3d12.so",
    "/mnt/wsl/agy.lock",
    "/home/me/wsl/agy/dist/main.js",
    "https://learn.microsoft.com/windows/wsl/troubleshooting",
    "/home/me/Wsl/Service/agent",
    "Wsl/lib/agent",
  ]) {
    test(`a startup crash mentioning ${path} remains an agy error`, async () => {
      const { spawn, exit } = fakeSpawn()
      try {
        const proc = new AcpProcess({ cwd: process.cwd(), runner })
        const init = proc.initialize()
        const diagnostic = `error while loading shared libraries: ${path}`
        exit(Buffer.from(diagnostic))
        await expect(init).rejects.toThrow("agy acp exited unexpectedly (code=255, signal=null)")
      } finally {
        spawn.mockRestore()
      }
    })
  }
})

for (const { crashRunner, denied } of [
  { crashRunner: runner, denied: false },
  { crashRunner: { type: "native", binaryPath: "mock-agy" }, denied: false },
  { crashRunner: runner, denied: true },
] as const) {
  const name = denied
    ? "PERMISSION_DENIED in an agy crash opens the breaker without expanding the crash notice"
    : `an active ${crashRunner.type} crash reports only the last stderr line`
  test(name, async () => {
    const bridge = makeBridge(false, crashRunner)
    const { child, spawn, exit } = fakeSpawn()
    child.stdin.on("data", (chunk: Buffer) => {
      const { id, method } = JSON.parse(chunk.toString("utf8"))
      if (method === "session/prompt") return
      const result = method === "session/new" ? { sessionId: "acp-crash-session" } : {}
      child.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n")
    })
    try {
      const sessionID = "ses-acp-crash"
      const options = {
        headers: { "x-opencode-session-id": sessionID },
        prompt: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
      } as any
      const { stream } = await bridge.createLanguageModel("gemini-4-neon").doStream(options)
      const earlierLine = denied ? "API error: PERMISSION_DENIED" : "earlier trace"
      child.stderr.write(`${earlierLine}\nfatal: connection lost\n \r\n`)
      exit(Buffer.alloc(0), 1)

      const parts = await Array.fromAsync(stream)
      const message = "agy acp exited (code=1, signal=null): fatal: connection lost"
      expect(parts.filter((p) => p.type === "error").map((p) => (p.error as Error).message)).toEqual([message])
      expect(bridge.getState(sessionID).lastError).toBe(message)
      if (denied) {
        expect(bridge.getState(sessionID).cooldownUntil ?? 0).toBeGreaterThan(Date.now())
        const retry = await bridge.createLanguageModel("claude-sonnet-4-6").doStream(options)
        expect((await Array.fromAsync(retry.stream)).at(-1)).toMatchObject({
          type: "finish",
          finishReason: { unified: "stop", raw: "circuit_open" },
        })
        expect(spawn).toHaveBeenCalledTimes(1)
      }
    } finally {
      await bridge.disposeAll()
      spawn.mockRestore()
    }
  })
}

test("plugin startup, native chat and native quota are independent of WSL refreshes", async () => {
  const nativeId = "antigravity-acp"
  const wslId = "antigravity-acp-test-broken"
  const wslCatalog = Promise.withResolvers<ReturnType<typeof fakeChild>>()
  const spawn = spyOn(childProcess, "spawn").mockImplementation((command, args) => {
    const fake = fakeChild()
    const isQuota = (args as string[]).some((arg) => arg.includes("/usage"))
    if (command === "wsl.exe") {
      if (isQuota) queueMicrotask(() => fake.exit(mixedLog))
      else wslCatalog.resolve(fake)
    } else if (isQuota) {
      queueMicrotask(() => {
        fake.child.stdout.write(JSON.stringify({
          status: "SUCCESS",
          command: { data: { groups: [{ name: "Gemini", buckets: [{ id: "gemini", remaining_fraction: 0.75 }] }] } },
        }))
        fake.exit(Buffer.alloc(0), 0)
      })
    } else {
      fake.child.stdin.on("data", (chunk: Buffer) => {
        const { id, method } = JSON.parse(chunk.toString("utf8"))
        const result = method === "session/new" ? { sessionId: "native-acp-session" }
          : method === "session/prompt" ? { stopReason: "end_turn" }
          : {}
        fake.child.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n")
      })
    }
    return fake.child as any
  })

  const cwd = process.cwd()
  let languageHook: (input: any) => Effect.Effect<void>
  let rpc: Record<string, (input: any) => Effect.Effect<any>>
  const ctx = {
    options: { profiles: [{ id: nativeId, runner: { type: "native", binaryPath: "mock-agy" } }, { id: wslId, runner }] },
    location: { directory: cwd },
    storage: { get: () => Effect.succeed(undefined), set: () => Effect.void },
    provider: { transform: () => Effect.void, reload: () => Effect.void },
    aisdk: {
      hook: (name: string, hook: typeof languageHook) => Effect.sync(() => {
        if (name === "language") languageHook = hook
      }),
    },
    session: {
      get: () => Effect.succeed({ directory: cwd }),
      hook: () => Effect.void,
    },
    agent: { transform: () => Effect.void, reload: () => Effect.void },
    event: { subscribe: () => Stream.empty },
    rpc: {
      register: (_: unknown, handlers: typeof rpc) => Effect.sync(() => {
        rpc = handlers
        return { events: { emit: () => Effect.void } }
      }),
    },
  }
  const previousConfigDir = process.env.OPENCODE_CONFIG_DIR
  process.env.OPENCODE_CONFIG_DIR = `${cwd}/test/nonexistent-wsl-test-config`
  try {
    await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
      yield* plugin.effect(ctx as any)
      const catalog = yield* Effect.promise(() => wslCatalog.promise)
      const input: any = { model: { providerID: nativeId, modelID: "gemini-4-neon" } }
      yield* languageHook(input)
      const prompt = () => Effect.promise(async () => {
        const { stream } = await input.language.doStream({
          headers: { "x-opencode-session-id": "ses-native-with-broken-wsl" },
          prompt: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
        })
        expect((await Array.fromAsync(stream)).at(-1)).toMatchObject({
          type: "finish",
          finishReason: { unified: "stop" },
        })
      })
      yield* prompt()
      expect(catalog.child.exitCode).toBeNull()
      catalog.exit(mixedLog)
      const wslUsage = yield* rpc.getUsage({ profileId: wslId, force: true })
      expect(wslUsage.error).toContain(startupMessage)
      const nativeUsage = yield* rpc.getUsage({ profileId: nativeId, force: true })
      expect(nativeUsage.error).toBeNull()
      expect(nativeUsage.groups[0].buckets[0].remainingFraction).toBe(0.75)
      yield* prompt()
    })))
  } finally {
    spawn.mockRestore()
    if (previousConfigDir === undefined) delete process.env.OPENCODE_CONFIG_DIR
    else process.env.OPENCODE_CONFIG_DIR = previousConfigDir
  }
})
