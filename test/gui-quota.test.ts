// The 2.6 GUI (gui/init.ts) run against a fake OpenCode host: the popover's "Quota & resets"
// card must never blank or roll back the figures the pill shows.
import { beforeEach, describe, expect, mock, test } from "bun:test"

type Call = { method: string; input: Record<string, any> }
type Handler = (input: Record<string, any>) => unknown | Promise<unknown>

// Any property is a function that returns another such proxy: covers host APIs the test doesn't model.
const anything = (): any =>
  new Proxy(function () {}, {
    get: (_t, prop) => (prop === "then" ? undefined : anything()),
    apply: () => anything(),
  })

// ui.text(...) keeps its string; every other ui call keeps its children so the tree can be searched.
const uiProxy = new Proxy(
  {},
  {
    get: (_t, name: string) =>
      (...args: any[]) =>
        name === "text" ? { t: "text", text: String(args[0]) } : { t: name, args },
  },
)
mock.module("@opencode/ui", () => ({ default: uiProxy }))
mock.module("@opencode/plugin", () => ({ default: { defineWindow: (fn: any) => fn } }))

const texts = (node: any, out: string[] = []): string[] => {
  if (Array.isArray(node)) for (const n of node) texts(n, out)
  else if (node && typeof node === "object") {
    if (node.t === "text") out.push(node.text)
    else if (node.args) texts(node.args, out)
  }
  return out
}

const PID = "antigravity-acp"
const SID = "ses_1"
const DIR = "D:/proj"

interface Host {
  calls: Call[]
  handlers: Record<string, Handler>
  emit(name: string, data: unknown): void
  now: number
  renderMenu(): string[]
  menuTree(): any
  pillTitle(): string | undefined
}

async function boot(handlers: Record<string, Handler>): Promise<Host> {
  const calls: Call[] = []
  const listeners: ((evt: any) => void)[] = []
  let pill: any
  const host: Host = {
    calls,
    handlers,
    now: 1_000_000,
    emit: (name, data) => listeners.forEach((l) => l({ type: `rpc.antigravity-acp.${name}`, data })),
    renderMenu: () => texts(pill.renderMenu({}, { sessionId: SID, directory: DIR })),
    menuTree: () => pill.renderMenu({}, { sessionId: SID, directory: DIR }),
    pillTitle: () => pill.show({ sessionId: SID, directory: DIR })?.title,
  }
  const services: Record<string, any> = {
    Server: {
      RpcAsync: async (_id: string, method: string, input: Record<string, any>) => {
        calls.push({ method, input })
        const h = handlers[method]
        if (!h) return { ok: false, status: 500, json: { message: `no ${method}` } }
        try {
          return { ok: true, status: 200, json: { output: await h(input) } }
        } catch (err) {
          return { ok: false, status: 500, json: { message: String(err) } }
        }
      },
      RequestAsync: async () => ({ ok: false, status: 500, json: {} }),
      EncodeUri: encodeURIComponent,
      OnEvent: () => ({ Connect: (cb: any) => listeners.push(cb) }),
    },
    Composer: { Model: () => ({ providerId: PID, modelId: "sonnet" }), Directory: () => DIR, SetModel: () => {} },
    Sessions: { Routed: () => ({ id: SID, directory: DIR }), RoutedChanged: { Connect: () => {} } },
    Models: { Changed: { Connect: () => {} } },
    System: { Now: () => host.now },
  }
  const ctx = new Proxy(
    {
      GetService: (name: string) => services[name] ?? anything(),
      CreateSignal: () => {
        let v = 0
        return { Fire: () => v++, Version: () => v }
      },
      AddComposerPill: (opts: any) => {
        pill = opts
        return { Refresh: () => {} }
      },
      Disposing: { Connect: () => {} },
    } as Record<string, any>,
    { get: (t, p: string) => (p in t ? t[p] : anything()) },
  )
  const mod = await import(`../gui/init.ts?boot=${Math.random()}`)
  mod.default(ctx)
  await settle()
  return host
}

const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0))
}

const usage = (fetchedAt: number, remaining: number, error: string | null = null) => ({
  fetchedAt,
  error,
  groups: error
    ? []
    : [{ name: "Gemini", description: "", buckets: [{ id: "g", name: "Gemini", window: "5h", remainingFraction: remaining, resetTime: null, description: "" }] }],
})

const baseHandlers = (): Record<string, Handler> => ({
  listProfiles: () => ({ profiles: [] }),
  getState: () => ({ sessionID: SID, profileId: PID, mode: "default", busy: false }),
  getActivity: () => ({ items: [] }),
  getDefaults: () => ({ mode: "default" }),
  warmSession: () => ({}),
})

const findRefresh = (node: any): any => {
  if (Array.isArray(node)) {
    for (const x of node) {
      const hit = findRefresh(x)
      if (hit) return hit
    }
    return undefined
  }
  if (!node || typeof node !== "object" || !node.args) return undefined
  const opts = node.args.find((a: any) => a && typeof a === "object" && !Array.isArray(a) && typeof a.onPress === "function")
  if (opts && JSON.stringify(texts(node.args)) === JSON.stringify(["Refresh"])) return opts
  return findRefresh(node.args)
}

describe("2.6 GUI quota card", () => {
  let handlers: Record<string, Handler>
  beforeEach(() => {
    handlers = baseHandlers()
  })

  test("a failed Refresh keeps the figures and adds the error", async () => {
    let fail = false
    handlers.getUsage = () => {
      if (fail) throw new Error("usage exploded")
      return usage(10, 0.6)
    }
    const h = await boot(handlers)
    h.renderMenu()
    await settle()
    expect(h.renderMenu()).toContain("40% used")

    fail = true
    findRefresh(h.menuTree()).onPress()
    await settle()
    const shown = h.renderMenu().join("\n")
    expect(shown).toContain("40% used")
    expect(shown).toContain("usage exploded")
  })

  test("an older answer never replaces newer figures in the card", async () => {
    let release!: () => void
    handlers.getUsage = () => new Promise((r) => (release = () => r(usage(10, 0.9))))
    const h = await boot(handlers)
    h.renderMenu()
    await settle()
    h.emit("usageChanged", { profileId: PID, usage: usage(20, 0.3) })
    release()
    await settle()
    const shown = h.renderMenu()
    expect(shown).toContain("70% used")
    expect(shown).not.toContain("10% used")
  })

  test("an empty answer doesn't blank figures already shown", async () => {
    let empty = false
    handlers.getUsage = () => (empty ? { fetchedAt: 30, groups: [], error: null } : usage(10, 0.6))
    const h = await boot(handlers)
    h.renderMenu()
    await settle()
    empty = true
    findRefresh(h.menuTree()).onPress()
    await settle()
    expect(h.renderMenu()).toContain("40% used")
  })
})

describe("running agents and commands on the pill", () => {
  const item = (id: string, kind: string, label = "x") => ({ id, kind, label, startedAt: 1, tools: 0 })

  test("a first request that failed (plugins still loading) is made again", async () => {
    const handlers = baseHandlers()
    let asked = 0
    handlers.getActivity = () => {
      if (++asked === 1) throw new Error("not loaded yet")
      return { items: [item("a", "subagent"), item("b", "subagent")] }
    }
    const h = await boot(handlers)
    h.pillTitle()
    await settle()
    expect(h.pillTitle()).not.toContain("agents")
    await new Promise((r) => setTimeout(r, 1_600))
    await settle()
    expect(asked).toBe(2)
    expect(h.pillTitle()).toContain("2 agents")
  })
})
