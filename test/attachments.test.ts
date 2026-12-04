import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { Effect } from "effect"
import fs from "node:fs"
import { buildTextOnlyHandoffPromptBlocks, buildThinAcpPromptBlocks } from "../src/history-sanitizer.js"
import { SessionBridgeManager, resetSharedCatalogForTests } from "../src/session-bridge.js"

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

const bytes = (s: string) => new TextEncoder().encode(s)
const file = (data: Uint8Array, mediaType: string, filename: string) => ({ type: "file", data, mediaType, filename })
const userWith = (...files: any[]) => [{ role: "user", content: [{ type: "text", text: "Look at these" }, ...files] }]

describe("attachment blocks", () => {
  const saved: { name?: string; size: number }[] = []
  const attachments = {
    embeddedContext: true,
    save: (b: Uint8Array, _m: string, name?: string) => {
      saved.push({ name, size: b.byteLength })
      return `/mnt/c/tmp/agy/${name}`
    },
  }

  test("text files are embedded, images stay inline, binaries go by path", () => {
    saved.length = 0
    const blocks = buildThinAcpPromptBlocks(
      userWith(
        file(bytes('{"a":1}'), "application/json", "data.json"),
        file(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), "image/png", "shot.png"),
        file(bytes("%PDF-1.7 binary"), "application/pdf", "spec.pdf"),
      ) as any,
      attachments,
    ) as any[]
    expect(blocks[0]).toEqual({ type: "text", text: "Look at these" })
    expect(blocks[1]).toEqual({
      type: "resource",
      resource: { uri: "file:///attachments/data.json", mimeType: "application/json", text: '{"a":1}' },
    })
    expect(blocks[2].type).toBe("image")
    expect(blocks[3].text).toBe("[Attached file: spec.pdf (application/pdf) saved at /mnt/c/tmp/agy/spec.pdf. Open it from there.]")
    expect(saved).toEqual([{ name: "spec.pdf", size: 15 }])
  })

  test("without embeddedContext, text files go by path; without a saver they are named only", () => {
    const viaPath = buildThinAcpPromptBlocks(userWith(file(bytes("hello"), "text/plain", "a.txt")) as any, {
      embeddedContext: false,
      save: () => "/tmp/a.txt",
    }) as any[]
    expect(viaPath[1].text).toContain("saved at /tmp/a.txt")
    const none = buildThinAcpPromptBlocks(userWith(file(bytes("%PDF"), "application/pdf", "x.pdf")) as any) as any[]
    expect(none[1].text).toContain("could not be passed to Antigravity")
  })

  test("text over the inline limit goes by path", () => {
    const big = new Uint8Array(1024 * 1024 + 1).fill(97)
    const blocks = buildTextOnlyHandoffPromptBlocks(userWith(file(big, "text/plain", "big.txt")) as any, undefined, attachments) as any[]
    expect(blocks.some((b) => b.type === "text" && b.text.includes("big.txt") && b.text.includes("saved at"))).toBe(true)
  })
})

describe("attachments through the bridge", () => {
  test("uses agy's advertised embeddedContext and saves binaries for it to open", async () => {
    let sent: any[] = []
    const store = new Map<string, unknown>()
    const ctx = {
      location: { directory: "/tmp/acp-test-dir" },
      storage: {
        get: (k: string) => Effect.succeed(store.get(k)),
        set: (k: string, v: unknown) => Effect.sync(() => void store.set(k, v)),
        remove: (k: string) => Effect.sync(() => void store.delete(k)),
      },
      session: { get: () => Effect.succeed({ location: { directory: "/tmp/acp-test-dir" } }), update: () => Effect.void },
      permission: { assert: () => Effect.void },
    } as any
    const bridge = new SessionBridgeManager(ctx, "/tmp/acp-test-dir", undefined, {
      discoverModels: async () => [],
      createProc: () => {
        const proc: any = {
          isClosed: false,
          initialize: async () => {
            proc.promptCapabilities = { image: true, embeddedContext: true }
            return {}
          },
          toAgyPath: (p: string) => p,
          authenticate: async () => ({}),
          newSession: async () => ({ sessionId: "acp-att" }),
          resumeSession: async (params: any) => ({ sessionId: params.sessionId }),
          setModel: async () => {},
          setMode: async () => {},
          setConfigOption: async () => {},
          closeSession: async () => {},
          notifyCancel: () => {},
          cancel: async () => {},
          prompt: async (_sid: string, blocks: any[]) => {
            sent = blocks
            return { stopReason: "end_turn" }
          },
          dispose: async () => {},
        }
        return proc
      },
    })
    const res = await bridge.createLanguageModel("gemini-4-neon").doStream({
      prompt: userWith(file(bytes("notes"), "text/markdown", "notes.md"), file(bytes("%PDF-1.7"), "application/pdf", "doc.pdf")),
      headers: { "x-opencode-session-id": "ses-att" },
    } as any)
    const reader = res.stream.getReader()
    while (!(await reader.read()).done) {}
    expect(sent.find((b) => b.type === "resource")?.resource.text).toBe("notes")
    const pdfLine = sent.find((b) => b.type === "text" && b.text.includes("doc.pdf"))?.text as string
    const savedPath = /saved at (.+?)\. Open it from there\./.exec(pdfLine)?.[1]
    expect(savedPath && fs.existsSync(savedPath)).toBe(true)
    expect(fs.readFileSync(savedPath!, "utf8")).toBe("%PDF-1.7")
    fs.rmSync(savedPath!, { force: true })
    await bridge.disposeAll()
  })
})
