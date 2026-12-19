// OpenCode 2.6 caps every model whose family starts with "claude" at 432k context (auto-compacting
// near 367.2k), whatever provider serves it, through its built-in
// `opencode.provider.claude-context-caps` plugin. Users can opt out (`"-opencode.provider.claude-context-caps"`
// in `plugins`), and OpenCode 2.5 and older have no such cap. So instead of guessing from a version
// number, ask OpenCode whether that plugin is active.

export const CLAUDE_CONTEXT_CAP = 432_000
export const CLAUDE_CONTEXT_CAPS_PLUGIN = "opencode.provider.claude-context-caps"

interface PluginListEntry {
  readonly id?: unknown
  readonly state?: { readonly status?: unknown } | null
}

/** The context cap OpenCode applies to Claude-family models, or `undefined` when it applies none. */
export function claudeContextCapFrom(list: unknown): number | undefined {
  const items: unknown = list && typeof list === "object" && "data" in list ? (list as { data: unknown }).data : list
  if (!Array.isArray(items)) return undefined
  const entry = (items as PluginListEntry[]).find((p) => p && p.id === CLAUDE_CONTEXT_CAPS_PLUGIN)
  if (!entry) return undefined
  const status = entry.state?.status
  // Listed without a state (older shapes) counts as active; anything but "active" doesn't.
  return status === undefined || status === "active" ? CLAUDE_CONTEXT_CAP : undefined
}

/** Asks OpenCode (`ctx.plugin.list()`) for the Claude context cap; `undefined` when none or unknown. */
export async function detectClaudeContextCap(list: (() => Promise<unknown>) | undefined): Promise<number | undefined> {
  if (typeof list !== "function") return undefined
  try {
    return claudeContextCapFrom(await list())
  } catch {
    return undefined
  }
}

/** Whether a model family is one OpenCode caps (mirrors the host's `family?.startsWith("claude")`). */
export const isClaudeFamily = (family: string | undefined): boolean => Boolean(family && family.startsWith("claude"))
