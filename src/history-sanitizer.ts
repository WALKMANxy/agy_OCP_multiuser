import { WAKE_TEXT, isLocalCommand, isPluginUserText } from "./background.js"
import type {
  LanguageModelV3Prompt,
  LanguageModelV3ToolResultOutput,
} from "@ai-sdk/provider"
import type { AcpContentBlock } from "./acp-client.js"

/** Provider ID of the built-in (native) Antigravity profile. */
export const ACP_PROVIDER_ID = "antigravity-acp"

/**
 * True when provider metadata/options carry this profile's marker. OpenCode stores a
 * part's provider metadata under the turn's provider ID only, so each profile must
 * mark (and recognise) its turns under its own ID.
 */
function hasProviderKey(holder: any, providerId: string): boolean {
  return !!holder && typeof holder === "object" && providerId in holder
}

export const UNSAFE_INTERNAL_SIGNATURE = /\bsession_move\b|tools\.opencode\./i

/**
 * agy reports a failed turn as plain reply text: a single "⚠ ..." line ("⚠ NOT_FOUND (code 404):
 * ...", "⚠ agent executor error: ..."). That line, standing as the whole reply, is the error's
 * message; anything else (a real answer, even one quoting such a line) is not.
 */
export function agyErrorNotice(reply: string | undefined): string | undefined {
  const text = reply?.trim()
  if (!text || text.includes("\n")) return undefined
  const match = /^⚠️?\s*(\S.*)$/.exec(text)
  return match ? `Antigravity: ${match[1]}` : undefined
}

export const API_ERROR_ABORT_PATTERN =
  /API error \(attempt \d+\)|RESOURCE_EXHAUSTED|Individual quota reached|\(code 429\)|\(code 403\)|PERMISSION_DENIED/i

const ALLOWED_INSTRUCTION_KEYS = new Set([
  "core/instructions",
  "core/skill-guidance",
  "core/mcp-guidance",
  "core/codemode",
])

function truncateText(text: string, maxLen = 6000): string {
  if (text.length <= maxLen) return text
  return `${text.slice(0, maxLen)}\n... [truncated ${text.length - maxLen} chars]`
}

function stringifyCompact(value: unknown, maxLen = 2000): string {
  if (typeof value === "string") return truncateText(value, maxLen)
  try {
    return truncateText(JSON.stringify(value), maxLen)
  } catch {
    return truncateText(String(value), maxLen)
  }
}

function summarizeToolResultValue(result: any): string {
  if (!result || typeof result !== "object") return stringifyCompact(result)
  if (result.type === "content" && Array.isArray(result.value)) {
    return result.value
      .map((item: any) =>
        item?.type === "text"
          ? String(item.text ?? "")
          : `[file ${item?.mime ?? ""} ${item?.name ?? ""}]`,
      )
      .join("\n")
  }
  if ("value" in result) return stringifyCompact(result.value, 6000)
  return stringifyCompact(result, 6000)
}

/**
 * True for the ID of an agy-hosted tool card. OpenCode drops provider metadata when another
 * provider continues the thread, so the ID is the reliable signal: new cards carry the
 * `agy_` prefix; older ones keep agy's raw `call_<digits>` form (OpenAI's own call IDs are
 * alphanumeric, not long digit runs).
 */
function isAgyNativeToolId(id: unknown): boolean {
  if (typeof id !== "string") return false
  return id.startsWith("agy_") || /^call_\d{15,}$/.test(id)
}

/**
 * Rewrites Antigravity providerExecuted (hosted) tool calls/results into plain text blocks
 * when a non-Antigravity model runs next, preventing Anthropic/OpenAI protocol serializers
 * from rejecting unfamiliar server-executed tool names.
 */
/**
 * True when the history holds agy's own parts that sanitizeForNonAcpModel rewrites for another
 * model: an agy-hosted tool call or result, or a compaction part an agy profile produced.
 */
export function hasAcpHostedParts(
  messages: readonly any[],
  acpProviderIds: ReadonlySet<string> = new Set([ACP_PROVIDER_ID]),
): boolean {
  return messages.some((msg) => Array.isArray(msg?.content) && msg.content.some((part: any) => {
    if (part?.type === "compaction") return acpProviderIds.has(String(part.provider ?? ""))
    if (msg.role !== "assistant") return false
    if (!part || (part.type !== "tool-call" && part.type !== "tool-result") || part.providerExecuted !== true) return false
    for (const id of acpProviderIds) if (part.providerMetadata?.[id] || part.providerOptions?.[id]?.acp === true) return true
    return String(part.name ?? part.toolName ?? "").startsWith("acp_") || isAgyNativeToolId(part.id ?? part.toolCallId)
  }))
}

export function sanitizeForNonAcpModel(
  messages: any[],
  acpProviderIds: ReadonlySet<string> = new Set([ACP_PROVIDER_ID]),
): void {
  const isAcpMarked = (part: any): boolean => {
    for (const id of acpProviderIds) {
      if (part.providerMetadata?.[id] || part.providerOptions?.[id]?.acp === true) return true
    }
    return false
  }
  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i]
    if (!msg || !Array.isArray(msg.content)) continue

    let changed = false
    const nextContent: any[] = []
    for (const part of msg.content) {
      if (!part || typeof part !== "object") {
        nextContent.push(part)
        continue
      }

      // Only agy's own compaction parts: another provider's (e.g. OpenAI's native, encrypted
      // checkpoint) belongs to that provider, and a placeholder would lose everything it covered.
      // Effort markers are OpenCode's own and stay: its Anthropic and OpenAI routes use them to
      // keep a chat's reasoning effort, and with it the prompt cache, stable across effort changes.
      if (part.type === "compaction" && acpProviderIds.has(String(part.provider ?? ""))) {
        changed = true
        nextContent.push({
          type: "text",
          text: part.text
            ? `[Prior conversation summary]\n${String(part.text)}`
            : "[Prior conversation checkpoint]",
        })
        continue
      }

      if (msg.role === "assistant") {
        const toolName = String(part.name ?? part.toolName ?? "")
        const isAcpHosted =
          (part.type === "tool-call" || part.type === "tool-result") &&
          part.providerExecuted === true &&
          (isAcpMarked(part) || toolName.startsWith("acp_") || isAgyNativeToolId(part.id ?? part.toolCallId))

        if (isAcpHosted) {
          changed = true
          if (part.type === "tool-call") {
            nextContent.push({
              type: "text",
              text: `[Antigravity tool call \`${toolName}\`: ${stringifyCompact(part.input, 1200)}]`,
            })
          } else {
            nextContent.push({
              type: "text",
              text: `[Antigravity tool \`${toolName}\` result: ${summarizeToolResultValue(part.result)}]`,
            })
          }
          continue
        }
      }

      nextContent.push(part)
    }

    if (changed) {
      const merged = mergeAdjacentTextParts(nextContent)
      messages[i] =
        merged.length > 0
          ? { ...msg, content: merged }
          : {
              ...msg,
              content: [{
                type: "text",
                text: msg.role === "assistant" ? "[Antigravity turn completed]" : "[Checkpoint]",
              }],
            }
    }
  }
}

/**
 * Rewrites native compaction parts, effort parts, and provider media refs before
 * OpenCode's AI SDK adapter serializes history into LanguageModelV3Prompt.
 */
export function sanitizeForAcpModel(messages: any[]): void {
  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i]
    if (!msg || !Array.isArray(msg.content)) continue

    let changed = false
    const nextContent: any[] = []
    for (const part of msg.content) {
      if (!part || typeof part !== "object") {
        nextContent.push(part)
        continue
      }
      if (part.type === "compaction") {
        changed = true
        nextContent.push({
          type: "text",
          text: part.text
            ? `[Prior conversation summary]\n${String(part.text)}`
            : "[Prior conversation checkpoint]",
        })
        continue
      }
      if (part.type === "effort") {
        changed = true
        continue
      }
      if (part.type === "media" && part.media?.source?.type === "ref") {
        changed = true
        nextContent.push({
          type: "text",
          text: `[Provider media ref ${String(part.media.source.provider ?? "")}:${String(part.media.source.id ?? "")}]`,
        })
        continue
      }
      nextContent.push(part)
    }

    if (changed) {
      const merged = mergeAdjacentTextParts(nextContent)
      messages[i] =
        msg.role === "assistant" && merged.length === 0
          ? { ...msg, content: [{ type: "text", text: "[Prior assistant step]" }] }
          : { ...msg, content: merged }
    }
  }
}

function mergeAdjacentTextParts(parts: any[]): any[] {
  const out: any[] = []
  for (const part of parts) {
    const prev = out[out.length - 1]
    if (
      part?.type === "text" &&
      prev?.type === "text" &&
      !part.providerMetadata &&
      !prev.providerMetadata &&
      !part.providerOptions &&
      !prev.providerOptions
    ) {
      out[out.length - 1] = {
        ...prev,
        text: `${prev.text}\n${part.text}`,
      }
    } else {
      out.push(part)
    }
  }
  return out
}

export function extractToolResultsFromPrompt(
  prompt: LanguageModelV3Prompt,
  expectedCallIds: ReadonlySet<string>,
): Map<string, { text: string; isError: boolean }> {
  const results = new Map<string, { text: string; isError: boolean }>()
  for (let i = prompt.length - 1; i >= 0; i--) {
    const msg = prompt[i]
    if (msg.role !== "tool" && msg.role !== "assistant") continue
    for (const part of msg.content) {
      if (part.type !== "tool-result") continue
      if (!expectedCallIds.has(part.toolCallId) || results.has(part.toolCallId)) continue
      results.set(part.toolCallId, formatToolResultOutput(part.output))
    }
    if (results.size >= expectedCallIds.size) break
  }
  return results
}

function formatToolResultOutput(output: LanguageModelV3ToolResultOutput): {
  text: string
  isError: boolean
} {
  switch (output.type) {
    case "text":
      return { text: output.value, isError: false }
    case "json":
      return { text: JSON.stringify(output.value), isError: false }
    case "error-text":
      return { text: output.value, isError: true }
    case "error-json":
      return { text: JSON.stringify(output.value), isError: true }
    case "execution-denied":
      return {
        text: output.reason ? `Tool execution denied: ${output.reason}` : "Tool execution denied",
        isError: true,
      }
    case "content": {
      const text = output.value
        .map((c) => {
          if (c.type === "text") return c.text
          if (c.type === "file-data" || c.type === "image-data") {
            const fname = "filename" in c ? c.filename : undefined
            return `[Attachment ${c.mediaType}${fname ? `: ${fname}` : ""}]`
          }
          if (c.type === "file-url" || c.type === "image-url") {
            return `[Attachment URL: ${c.url}]`
          }
          return "[Attachment]"
        })
        .join("\n")
      return { text, isError: false }
    }
    default:
      return { text: stringifyCompact(output), isError: false }
  }
}

function hasAcpMarker(msg: LanguageModelV3Prompt[number], providerId: string = ACP_PROVIDER_ID): boolean {
  if (msg.role !== "assistant") return false
  if (hasProviderKey((msg as any).providerOptions, providerId)) return true
  if (hasProviderKey((msg as any).providerMetadata, providerId)) return true
  return (msg.content as any[]).some((part) => {
    if (!part || typeof part !== "object") return false
    return (
      hasProviderKey((part as any).providerOptions, providerId) ||
      hasProviderKey((part as any).providerMetadata, providerId)
    )
  })
}

function formatMessageForCatchUp(msg: LanguageModelV3Prompt[number]): string {
  if (msg.role === "system") return ""
  const chunks: string[] = []
  for (const part of msg.content) {
    if (part.type === "text") {
      if (part.text.trim()) chunks.push(part.text)
    } else if (part.type === "file") {
      chunks.push(`[file ${part.mediaType}${part.filename ? ` ${part.filename}` : ""}]`)
    } else if (part.type === "tool-call") {
      chunks.push(`[tool-call ${part.toolName}(${stringifyCompact(part.input, 800)})]`)
    } else if (part.type === "tool-result") {
      const formatted = formatToolResultOutput(part.output)
      chunks.push(
        `[tool-result ${part.toolName}${formatted.isError ? " ERROR" : ""}: ${truncateText(formatted.text, 2000)}]`,
      )
    }
  }
  if (chunks.length === 0) return ""
  return `[${msg.role.toUpperCase()}]: ${chunks.join("\n")}`
}

/** How the latest user message's attachments are passed to agy. */
export interface AttachmentOptions {
  /** agy advertised `promptCapabilities.embeddedContext` (embedded `resource` blocks). */
  readonly embeddedContext?: boolean
  /** Saves bytes where agy can read them and returns that path (as agy sees it), or null. */
  readonly save?: (bytes: Uint8Array, mediaType: string, filename?: string) => string | null
}

/** Largest text file sent inline as an embedded resource; bigger ones go by path. */
export const MAX_EMBEDDED_TEXT_BYTES = 1024 * 1024

const TEXT_LIKE_MEDIA = /^(text\/|application\/(json|xml|yaml|x-yaml|toml|javascript|typescript|x-sh|sql|csv|x-ndjson)\b|image\/svg\+xml)/i

/**
 * ACP blocks for one attached file: images inline; text-like files as an embedded
 * `resource` when agy supports it (and the text is small); anything else saved to disk and
 * referenced by path, so agy can open it with its own tools.
 */
function attachmentBlocks(
  part: { readonly data: Uint8Array | string | URL; readonly mediaType: string; readonly filename?: string },
  attachments?: AttachmentOptions,
): AcpContentBlock[] {
  const name = part.filename ?? "file"
  const b64 = fileDataToBase64(part.data)
  if (part.mediaType.startsWith("image/") && !/svg/i.test(part.mediaType) && b64) {
    return [{ type: "image", data: b64, mimeType: part.mediaType }]
  }
  const bytes = b64 ? new Uint8Array(Buffer.from(b64, "base64")) : undefined
  if (bytes && attachments?.embeddedContext && TEXT_LIKE_MEDIA.test(part.mediaType) && bytes.byteLength <= MAX_EMBEDDED_TEXT_BYTES) {
    return [
      {
        type: "resource",
        resource: {
          uri: `file:///attachments/${encodeURIComponent(name)}`,
          mimeType: part.mediaType,
          text: Buffer.from(bytes).toString("utf8"),
        },
      },
    ]
  }
  if (bytes && attachments?.save) {
    let saved: string | null = null
    try {
      saved = attachments.save(bytes, part.mediaType, part.filename)
    } catch {
      saved = null
    }
    if (saved) {
      return [{ type: "text", text: `[Attached file: ${name} (${part.mediaType}) saved at ${saved}. Open it from there.]` }]
    }
  }
  return [{ type: "text", text: `[Attached file: ${name} (${part.mediaType}); its content could not be passed to Antigravity]` }]
}

function fileDataToBase64(data: Uint8Array | string | URL): string | undefined {
  if (data instanceof Uint8Array) {
    return Buffer.from(data).toString("base64")
  }
  if (typeof data === "string") {
    // data: URIs carry inline base64 after the marker. The wrapper regex alone
    // is not trusted: the captured payload must itself be valid non-empty
    // base64 (no whitespace, padded length, base64 alphabet only).
    if (data.startsWith("data:")) {
      const match = /^data:[^,]*;base64,(.*)$/s.exec(data)
      if (!match) return undefined
      const payload = match[1]
      if (!payload || payload.length === 0) return undefined
      if (/\s/.test(payload)) return undefined
      if (payload.length % 4 !== 0) return undefined
      if (!/^[A-Za-z0-9+/]*={0,2}$/.test(payload)) return undefined
      return payload
    }
    // Raw inline base64 is also accepted (no URL/path/whitespace, valid
    // alphabet, padded length). Anything else — URLs, filesystem paths,
    // plain strings, refs — falls back to an "[Attached file]" placeholder
    // and is never sent as image bytes.
    if (isInlineBase64(data)) return data
    return undefined
  }
  return undefined
}

/**
 * Conservative inline-base64 test: standard alphabet only, padded length, a
 * minimum size so short ids/tokens never masquerade as images, and no URL,
 * scheme, or whitespace markers anywhere in the string.
 *
 * Real base64-encoded JPEGs start with `/9j/` — a leading `/` alone must NOT
 * reject them. Only known filesystem path prefixes (`/tmp/`, `/var/`,
 * `/home/`, `/Users/`, `/etc/`, `/usr/`, `/opt/`, `./`, `../`, `~/`) plus
 * backslashes still reject; everything else starting with `/` that matches
 * the base64 alphabet is accepted as inline image bytes.
 */
const KNOWN_PATH_PREFIXES = [
  "/tmp/",
  "/var/",
  "/home/",
  "/Users/",
  "/etc/",
  "/usr/",
  "/opt/",
  "./",
  "../",
  "~/",
] as const

function isInlineBase64(data: string): boolean {
  if (data.length < 32 || data.length % 4 !== 0) return false
  if (/\s/.test(data)) return false
  if (data.includes("://")) return false
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(data)) return false
  if (data.includes("\\")) return false
  for (const prefix of KNOWN_PATH_PREFIXES) {
    if (data.startsWith(prefix)) return false
  }
  // Unix-path-shaped strings like `/workspace/assets/screenshots/abcdef` use
  // only path-safe chars and slashes but are not image bytes. A leading `/`
  // with 2+ path-like segments (`[A-Za-z0-9_.-]+`) and no base64-only markers
  // (`=` padding or `+`) is rejected — except real JPEG base64, which starts
  // with `/9j/` and must keep working.
  if (data.startsWith("/") && !data.startsWith("/9j/")) {
    const rest = data.slice(1)
    if (rest.includes("/")) {
      const segments = data.split("/").filter(Boolean)
      if (
        segments.length >= 2 &&
        segments.every((seg) => /^[A-Za-z0-9_.\-]+$/.test(seg)) &&
        !/[+=]/.test(data)
      ) {
        return false
      }
    }
  }
  return /^[A-Za-z0-9+/]*={0,2}$/.test(data)
}

/**
 * Legacy cross-model catch-up builder (pre-Thin mode).
 * @deprecated Strict Thin ACP Mode must use {@link buildThinAcpPromptBlocks} —
 * non-ACP turns are never replayed upstream (see `hasNonAcpAssistantHistory`).
 * Kept only for backward compatibility; not used by the bridge.
 */
export function buildAcpPromptBlocks(
  prompt: LanguageModelV3Prompt,
  options?: { readonly forceFullHistory?: boolean },
  attachments?: AttachmentOptions,
): AcpContentBlock[] {
  const nonSystem = prompt.filter((m) => m.role !== "system")
  if (nonSystem.length === 0) {
    return [{ type: "text", text: "Continue." }]
  }

  let lastAcpIdx = -1
  if (!options?.forceFullHistory) {
    for (let i = nonSystem.length - 1; i >= 0; i--) {
      if (hasAcpMarker(nonSystem[i])) {
        lastAcpIdx = i
        break
      }
    }
  }

  const unseen = nonSystem.slice(lastAcpIdx + 1)
  if (unseen.length === 0) {
    const tail = nonSystem[nonSystem.length - 1]
    const fallback = formatMessageForCatchUp(tail)
    return [{ type: "text", text: fallback || "Continue." }]
  }

  // Last user message is the active turn trigger; everything in `unseen` before it came from other models
  let lastUserIdx = unseen.length - 1
  while (lastUserIdx >= 0 && unseen[lastUserIdx].role !== "user") {
    lastUserIdx--
  }

  const priorMsgs = lastUserIdx > 0 ? unseen.slice(0, lastUserIdx) : lastUserIdx < 0 ? unseen : []
  const currentUserMsg = lastUserIdx >= 0 ? unseen[lastUserIdx] : undefined

  const blocks: AcpContentBlock[] = []
  const catchUpLines = priorMsgs.map(formatMessageForCatchUp).filter(Boolean)
  if (catchUpLines.length > 0) {
    blocks.push({
      type: "text",
      text: `<conversation_context_from_other_models>\n${catchUpLines.join("\n\n")}\n</conversation_context_from_other_models>\n`,
    })
  }

  if (currentUserMsg && currentUserMsg.role === "user") {
    for (const part of currentUserMsg.content) {
      if (part.type === "text") {
        if (stripCheckpointAnnotations(part.text).length > 0) {
          blocks.push({ type: "text", text: stripCheckpointAnnotations(part.text) })
        }
      } else if (part.type === "file") {
        blocks.push(...attachmentBlocks(part as any, attachments))
      }
    }
  }

  if (blocks.length === 0) {
    blocks.push({ type: "text", text: "Continue." })
  }
  return blocks
}

/**
 * Thin-client prompt builder (ToS-compliant).
 * Sends ONLY the raw latest human prompt to `agy acp` with zero injected
 * OpenCode system prompt, zero `<workspace_tools_bridge>` preamble, and zero
 * OpenCode tool/skill serialization. Antigravity owns its own session history
 * via `session/new` / `session/resume` — never replay non-ACP turns.
 */
export function buildThinAcpPromptBlocks(
  prompt: LanguageModelV3Prompt,
  attachments?: AttachmentOptions,
  /** User messages agy missed, sent first as the user's own, files included (see missedUserMessages). */
  missed: LanguageModelV3Prompt = [],
): AcpContentBlock[] {
  const earlier: AcpContentBlock[] = []
  for (const message of missed) {
    if (message.role !== "user") continue
    const blocks = userMessageBlocks(message, attachments)
    if (blocks.length === 0) continue
    if (earlier.length > 0) earlier.push({ type: "text", text: "\n\n" })
    earlier.push(...blocks)
  }
  const current = buildLatestUserBlocks(prompt, attachments)
  return earlier.length > 0 ? [...earlier, { type: "text", text: "\n\n" }, ...current] : current
}

function userMessageBlocks(message: LanguageModelV3Prompt[number] & { role: "user" }, attachments?: AttachmentOptions): AcpContentBlock[] {
  const blocks: AcpContentBlock[] = []
  for (const part of message.content) {
    if (part.type === "text") {
      if (stripCheckpointAnnotations(part.text).length > 0) blocks.push({ type: "text", text: stripCheckpointAnnotations(part.text) })
    } else if (part.type === "file") {
      blocks.push(...attachmentBlocks(part as any, attachments))
    }
  }
  return blocks
}

function buildLatestUserBlocks(prompt: LanguageModelV3Prompt, attachments?: AttachmentOptions): AcpContentBlock[] {
  const nonSystem = prompt.filter((m) => m.role !== "system")
  if (nonSystem.length === 0) {
    return [{ type: "text", text: "Continue." }]
  }
  // Latest human user message is the only turn trigger.
  let lastUserIdx = nonSystem.length - 1
  while (lastUserIdx >= 0 && nonSystem[lastUserIdx].role !== "user") {
    lastUserIdx--
  }
  const currentUserMsg = lastUserIdx >= 0 ? nonSystem[lastUserIdx] : undefined
  const blocks: AcpContentBlock[] = []
  if (currentUserMsg && currentUserMsg.role === "user") {
    for (const part of currentUserMsg.content) {
      if (part.type === "text") {
        if (stripCheckpointAnnotations(part.text).length > 0) {
          blocks.push({ type: "text", text: stripCheckpointAnnotations(part.text) })
        }
      } else if (part.type === "file") {
        blocks.push(...attachmentBlocks(part as any, attachments))
      }
    }
  }
  if (blocks.length === 0) {
    blocks.push({ type: "text", text: "Continue." })
  }
  return blocks
}

/**
 * Detects OpenCode session history produced by non-ACP models.
 * In Thin ACP Mode Antigravity owns its own session history, so a thread that
 * already contains non-ACP assistant turns must not be replayed into `agy acp`
 * — the user should start a fresh session or run `/agy-reset`.
 */
export function hasNonAcpAssistantHistory(
  prompt: LanguageModelV3Prompt,
  providerId: string = ACP_PROVIDER_ID,
): boolean {
  for (const msg of prompt) {
    if (msg.role !== "assistant" || !Array.isArray(msg.content)) continue
    if (msg.content.length === 0) continue
    if (!hasAcpMarker(msg, providerId)) return true
  }
  return false
}

/**
 * Local plugin status/cooldown replies (circuit-open, restart-skip, missing
 * CLI) are emitted by `createImmediateTextStream` with a
 * `{ [profileId]: { localStatus: true } }` marker. They are neither ACP
 * turns nor foreign model turns and must be skipped when scanning history.
 * Any provider key counts (every Antigravity profile, and other plugins using the
 * same convention): a local status reply is never conversation.
 */
export function isLocalStatusMessage(msg: LanguageModelV3Prompt[number]): boolean {
  const isLocalMeta = (meta: unknown): boolean =>
    !!meta && typeof meta === "object" && (meta as any).localStatus === true
  const check = (holder: any): boolean => {
    if (!holder || typeof holder !== "object") return false
    for (const key of ["providerMetadata", "providerOptions"]) {
      const byProvider = holder[key]
      if (!byProvider || typeof byProvider !== "object") continue
      for (const meta of Object.values(byProvider)) {
        if (isLocalMeta(meta)) return true
      }
    }
    return false
  }
  if (check(msg)) return true
  if (check((msg as any).providerOptions)) return true
  if (check((msg as any).providerMetadata)) return true
  const content = (msg as any).content
  if (Array.isArray(content)) {
    for (const part of content) {
      if (!part || typeof part !== "object") continue
      if (check(part)) return true
    }
  }
  return false
}

/**
 * T3-Code-style `create_with_handoff` detector.
 * Returns true only when there are UNSEEN non-ACP assistant turns since the
 * last ACP turn (i.e. the user switched to a normal model and back).
 * Normal ACP-to-ACP flow (only ACP assistant turns + latest user) returns false.
 *
 * Local plugin status replies (`localStatus: true`) are skipped entirely:
 * they are neither a completed ACP handoff checkpoint nor a foreign model turn.
 */
export function hasUnseenNonAcpAssistantHistory(
  prompt: LanguageModelV3Prompt,
  providerId: string = ACP_PROVIDER_ID,
): boolean {
  const nonSystem = prompt.filter((m) => m.role !== "system")
  if (nonSystem.length === 0) return false
  let lastAcpIdx = -1
  for (let i = nonSystem.length - 1; i >= 0; i--) {
    const msg = nonSystem[i] as any
    if (isLocalStatusMessage(msg)) continue
    // agy's report on a wake-up: nothing was sent to agy for it, so it saw nothing new there.
    if (msg.role === "assistant" && isWakeReport(nonSystem, i)) continue
    if (hasAcpMarker(nonSystem[i], providerId)) {
      lastAcpIdx = i
      break
    }
  }
  const unseen = nonSystem.slice(lastAcpIdx + 1)
  for (const msg of unseen) {
    if (isLocalStatusMessage(msg as any)) continue
    if (msg.role !== "assistant" || !Array.isArray(msg.content)) continue
    if (msg.content.length === 0) continue
    if (!hasAcpMarker(msg, providerId)) return true
  }
  return false
}

/**
 * The part of a request agy's current session missed: everything after this profile's latest
 * reply (system messages kept). Used to catch a session up in place instead of handing off.
 */
export function promptSinceOwnReply(prompt: LanguageModelV3Prompt, providerId: string = ACP_PROVIDER_ID): LanguageModelV3Prompt {
  let last = -1
  for (let i = prompt.length - 1; i >= 0; i--) {
    if (isLocalStatusMessage(prompt[i])) continue
    // agy's report on a wake-up isn't where it last saw the chat: nothing was sent for it.
    if (prompt[i].role === "assistant" && isWakeReport(prompt, i)) continue
    if (hasAcpMarker(prompt[i], providerId)) {
      last = i
      break
    }
  }
  return [...prompt.slice(0, last + 1).filter((m) => m.role === "system"), ...prompt.slice(last + 1)]
}

/** Metadata key on a compaction checkpoint produced by this plugin (see index.ts compaction hook). */
export const AGY_COMPACTION_METADATA_KEY = "antigravityAcpCompaction"

export const COMPACTION_NOTE =
  "Antigravity (agy) keeps this conversation's full context in its own session, so no model call was made for this compaction. The sections below are a plain-text digest of the conversation for other models."

const CHECKPOINT_PREFIX = "<conversation-checkpoint>"
const CHECKPOINT_SUFFIX = "</conversation-checkpoint>"

const CHECKPOINT_PREAMBLE = "The following is a summary and serialized record of earlier conversation."

/** OpenCode's replayed checkpoint wrapper, not just user text that mentions the tag. */
function isCheckpointText(text: string): boolean {
  const body = text.trim()
  return (
    body.startsWith(CHECKPOINT_PREFIX) &&
    body.endsWith(CHECKPOINT_SUFFIX) &&
    body.includes(CHECKPOINT_PREAMBLE) &&
    body.includes("<summary>") &&
    body.includes("</summary>")
  )
}

export function isCheckpointMessage(msg: any): boolean {
  return msg?.role === "user" && isCheckpointText(plainMessageText(msg))
}

/**
 * The annotation is always its own text part with exactly this shape (see annotateForeignCheckpoint
 * and annotateOwnCheckpoint).
 */
const ANNOTATION_PART_RE = /^\n<!-- agy-(foreign|own)-checkpoint:([A-Za-z0-9_.-]+) -->$/

/** True for the separate text part the context hook appended; user text never matches as a whole part. */
function annotationId(part: any, kind: "foreign" | "own" | "any" = "any"): string | undefined {
  if (part?.type !== "text" || typeof part.text !== "string") return undefined
  const match = ANNOTATION_PART_RE.exec(part.text)
  return match && (kind === "any" || match[1] === kind) ? match[2] : undefined
}

/** Drops the plugin's annotation part (a whole part, never text inside other parts). */
export function stripCheckpointAnnotations(text: string): string {
  return ANNOTATION_PART_RE.test(text) ? "" : text
}

/**
 * Context hook: when the latest checkpoint was made by another model or profile and this
 * profile has not answered since, append an annotation to that checkpoint message. It
 * travels with this request's prompt into doStream, which hands off for it (the decision
 * is per request, never shared across requests). Returns the annotated checkpoint's ID.
 */
export function annotateForeignCheckpoint(messages: any[], providerId: string): string | undefined {
  const id = findUnansweredForeignCheckpoint(messages, providerId)
  if (!id) return undefined
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i]
    if (!isCheckpointMessage(msg)) continue
    const content = Array.isArray(msg.content) ? msg.content : [{ type: "text", text: String(msg.content ?? "") }]
    const safeId = id.replace(/[^A-Za-z0-9_-]/g, "_")
    messages[i] = { ...msg, content: [...content, { type: "text", text: `\n<!-- agy-foreign-checkpoint:${safeId} -->` }] }
    return safeId
    break
  }
  return id
}

/**
 * True when the most recent conversation message (ignoring local status replies) is an
 * answer from this profile, i.e. no user turn is waiting that agy has not received yet.
 */
export function lastTurnIsOwnReply(messages: readonly any[], providerId: string): boolean {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i]
    if (msg?.role !== "user" && msg?.role !== "assistant") continue
    if (isLocalStatusMessage(msg)) continue
    return msg.role === "assistant" && hasAcpMarker(msg, providerId)
  }
  return false
}

/**
 * Compaction hook: agy has seen everything OpenCode is summarizing. OpenCode keeps the newest
 * messages verbatim and summarizes the older part, which then ends with the message the first
 * kept reply answers, not with a reply. So after this profile's last reply, a user message counts
 * as seen when the plugin gave it to agy (`delivered`, by OpenCode message ID), and a wake-up, a
 * /btw or a /bg always does. Anything else, or another model's reply, is unseen.
 */
export function summarySeenByAgy(
  messages: readonly any[],
  providerId: string,
  delivered: (messageId: string) => boolean,
): boolean {
  return summaryTailForAgy(messages, providerId, delivered)?.pending.length === 0
}

/** A slash command (e.g. /compact): a turn of its own for agy. */
export function isSlashCommand(text: string): boolean {
  return /^\/[A-Za-z][\w:.-]*(?:\s|$)/.test(text.trim())
}

function hasFilePart(message: any): boolean {
  return Array.isArray(message?.content) && message.content.some((part: any) => part?.type === "file")
}

/** The plugin's marker on the report it shows for a wake-up (any provider key, message or part). */
function hasWakeReportMarker(msg: any): boolean {
  if (msg?.role !== "assistant") return false
  const marked = (holder: any) =>
    ["providerOptions", "providerMetadata"].some((key) => {
      const byProvider = holder?.[key]
      return !!byProvider && typeof byProvider === "object" && Object.values(byProvider).some((meta: any) => meta?.wakeReport === true)
    })
  return marked(msg) || (Array.isArray(msg.content) && msg.content.some(marked))
}

/**
 * An assistant message answering only the plugin's wake-up: every user message since the previous
 * reply (local notices skipped) is the wake-up. One that came with the user's own message is a
 * real reply to that message.
 */
function isWakeReport(messages: readonly any[], index: number): boolean {
  // The plugin marks the report it shows on a wake-up; a turn that took a message and failed may
  // leave that message before the wake-up, so the marker decides when present.
  if (hasWakeReportMarker(messages[index])) return true
  // Reports from before the marker: by position.
  let wake = false
  for (let i = index - 1; i >= 0; i--) {
    const msg = messages[i]
    // Notices right before the report are skipped; one before the wake-up ends its turn (as wakeTail).
    if (msg?.role === "assistant" && isLocalStatusMessage(msg)) {
      if (wake) break
      continue
    }
    if (msg?.role !== "user" || isCheckpointMessage(msg)) break
    if (plainMessageText(msg) !== WAKE_TEXT) return false
    wake = true
  }
  return wake
}

/**
 * Whether the assistant message at `index` leaves open what agy still has to get, and where to
 * look on: a plugin notice, or what agy printed for a slash command or reported on background
 * work after a wake-up, which answer that message and not the ones waiting. Returns the index to
 * go on from (before the message it answered), or undefined for a real reply. The delivery walk
 * and the compaction record use this one rule.
 */
export function skipNonReply(messages: readonly any[], index: number): number | undefined {
  if (isLocalStatusMessage(messages[index])) return index - 1
  let before = index - 1
  while (before >= 0 && messages[before]?.role === "assistant" && isLocalStatusMessage(messages[before])) before--
  if (before >= 0 && messages[before]?.role === "user") {
    const text = plainMessageText(messages[before])
    // /btw and /bg look like slash commands but the plugin answers them: never agy's output.
    if (isSlashCommand(text) && !isLocalCommand(text)) return before - 1
    // A report on a wake-up alone (not a reply to a message that came with it).
    if (text === WAKE_TEXT && isWakeReport(messages, index)) return before - 1
  }
  return undefined
}

/** At most this many messages agy hasn't had are carried past a compaction as its own. */
const MAX_PENDING_AFTER_COMPACTION = 20

/**
 * Compaction hook: the user messages after this profile's last reply in what OpenCode compacts
 * (`tail`, oldest first, plugin messages included) and the IDs of those agy wasn't given
 * (`pending`). OpenCode passes the new message that triggered the compaction too, then folds the
 * messages it keeps into the checkpoint's recent context as text, so the request after it has no
 * message after the checkpoint: the plugin puts the tail back (SessionBridgeManager
 * restoreOwnedCheckpoint). Undefined when another model's reply, a message without an ID, an
 * earlier checkpoint with no reply of agy's after it, or nothing agy saw at all is in the way.
 */
export function summaryTailForAgy(
  messages: readonly any[],
  providerId: string,
  delivered: (messageId: string) => boolean,
): { tail: any[]; pending: string[] } | undefined {
  // The request still to be answered: the user messages after agy's last real reply (a plugin
  // notice, or agy's output for a slash command or a wake-up, isn't one; see skipNonReply). /btw,
  // /bg, wake-ups and answered slash commands are left out, so none is run again.
  let lastReply = -1
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]?.role !== "assistant") continue
    const next = skipNonReply(messages, i)
    if (next === undefined) {
      lastReply = i
      break
    }
    i = next + 1
  }
  const tail = messages.slice(lastReply + 1).filter((msg, i, all) => {
    if (msg?.role !== "user") return false
    const text = plainMessageText(msg)
    return !isPluginUserText(text) && (!isSlashCommand(text) || i === all.length - 1)
  })
  const tailIds = new Set<string>()
  for (const msg of tail) {
    const id = messageIdOf(msg)
    if (id === undefined || isCheckpointMessage(msg)) return undefined
    tailIds.add(id)
  }
  const pending: string[] = []
  let deliveredUsers = false
  // Each message agy hasn't had is put back after the checkpoint, and the turn sends them all.
  const done = () => pending.length <= MAX_PENDING_AFTER_COMPACTION && pending.every((id) => tailIds.has(id)) ? { tail, pending: pending.reverse() } : undefined
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i]
    if (msg?.role !== "user" && msg?.role !== "assistant") continue
    if (msg.role === "assistant") {
      const next = skipNonReply(messages, i)
      if (next !== undefined) {
        i = next + 1
        continue
      }
      return hasAcpMarker(msg, providerId) ? done() : undefined
    }
    // An earlier checkpoint with no reply of agy's after it: conservatively unseen (a handoff).
    if (isCheckpointMessage(msg)) return undefined
    const id = messageIdOf(msg)
    if (id === undefined) return undefined
    if (isPluginUserText(plainMessageText(msg))) continue
    if (isSlashCommand(plainMessageText(msg)) && i !== messages.length - 1) continue
    if (delivered(id)) deliveredUsers = true
    else pending.push(id)
  }
  return deliveredUsers ? done() : undefined
}

/** A user prompt as OpenCode received it (the `prompt` hook): what a kept stretch can't carry. */
export interface RecordedPrompt {
  readonly id: string
  readonly text: string
  readonly attachments: boolean
}

/**
 * The checkpoint's kept stretch, as OpenCode folds it in: `[User]: ...` / `[Assistant]: ...` entries,
 * whole. Subagent results, other sessions' messages and the plugin's wake-ups are `[Synthetic
 * context]`: input like the user's. Tool calls and results count as the model's output; what the user
 * ran in the shell, and a changed folder, are neither.
 */
export function recentEntries(recent: string): { role: "user" | "assistant"; text: string }[] {
  const parts = recent.split(/^\[(User|Assistant|Assistant tool call|Tool result|Tool error|Synthetic context|Shell)\]: ?/m).slice(1)
  const entries: { role: "user" | "assistant"; text: string }[] = []
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const text = parts[i + 1].trim()
    if (parts[i] === "Shell" || (parts[i] === "User" && /^The working directory has been changed to [^\n]*\.$/.test(text))) continue
    entries.push({ role: parts[i] === "User" || parts[i] === "Synthetic context" ? "user" : "assistant", text })
  }
  return entries
}

/** A wake-up, /btw or /bg a compaction left unanswered, as the plugin puts it back. */
export interface PluginMessage {
  readonly id?: string
  readonly text: string
}

/** Compaction hook: the plugin's own messages after the last reply, still to be answered. */
export function unansweredPluginMessages(messages: readonly any[]): PluginMessage[] {
  return messages.slice(messages.findLastIndex((message) => message?.role === "assistant" || message?.role === "tool") + 1).flatMap((message) => {
    const text = plainMessageText(message)
    const id = messageIdOf(message)
    return message?.role === "user" && isPluginUserText(text) ? [{ ...(id === undefined ? {} : { id }), text }] : []
  })
}

/**
 * The same from the checkpoint: its kept stretch's text (IDs from the recorded prompts), or, when
 * OpenCode kept nothing, what the compaction hook noted on it (`left`).
 */
export function foldedPluginMessages(checkpoint: any, prompts: readonly RecordedPrompt[]): PluginMessage[] {
  const entries = recentEntries(checkpointRecent(checkpoint) ?? "")
  if (entries.length === 0) {
    const left = checkpoint?.metadata?.[AGY_COMPACTION_METADATA_KEY]?.left
    return Array.isArray(left) ? left.filter((message) => typeof message?.text === "string" && isPluginUserText(message.text)) : []
  }
  const trailing = entries.slice(entries.findLastIndex((entry) => entry.role === "assistant") + 1)
  if (!trailing.every((entry) => isPluginUserText(entry.text))) return []
  return trailing.map(({ text }) => {
    const id = prompts.findLast((prompt) => keptAs(prompt.text, text))?.id
    return { ...(id === undefined ? {} : { id }), text }
  })
}

/**
 * Where the recent context OpenCode appends to a checkpoint starts, or -1. Only its own trailing
 * block counts: right after the summary (the messages in it may hold the tag too).
 */
function recentStart(text: string): number {
  if (!/<\/recent-context>\s*<\/conversation-checkpoint>\s*$/.test(text)) return -1
  const joint = /<\/summary>\s*<recent-context>/.exec(text)
  return joint ? joint.index + joint[0].length - "<recent-context>".length : text.lastIndexOf("<recent-context>")
}

/** The kept stretch of a checkpoint: its metadata's `recent`, else the `<recent-context>` in its text. */
export function checkpointRecent(checkpoint: any): string | undefined {
  if (typeof checkpoint?.metadata?.recent === "string") return checkpoint.metadata.recent
  const text = plainMessageText(checkpoint)
  const start = recentStart(text)
  return start < 0 ? undefined : text.slice(start + "<recent-context>".length, text.lastIndexOf("</recent-context>")).replace(/^\n|\n$/g, "")
}

// OpenCode folds a user message in whole: its text, then only lines for attachments (never put
// back). So the entry is exactly the prompt as sent.
const keptAs = (prompt: string, entry: string) => {
  const norm = (value: string) => value.replace(/\r\n?/g, "\n").trim()
  return norm(prompt).length > 0 && norm(prompt) === norm(entry)
}

/**
 * After a compaction that kept a stretch of recent messages verbatim (from OpenCode's `keepID`),
 * the summary request ended before them, so the messages recorded with the summary are stale (an
 * old message whose answer is in the stretch). OpenCode sends the stretch only as text (`recent`):
 * the messages still to be answered are the prompts agy wasn't given, provided they are exactly the
 * stretch's last user entries, after its last reply. Undefined (a handoff) otherwise: another
 * turn in the stretch the plugin can't match, a message it didn't see (a restart), attachments, or
 * a message agy wasn't given that would be left out. As the Claude and Codex plugins do.
 */
export function keptTailFromPrompts(
  recent: string | undefined,
  prompts: readonly RecordedPrompt[],
  pending: readonly string[],
  delivered: (messageId: string) => boolean,
  present: ReadonlySet<string> = new Set(),
): any[] | undefined {
  if (!recent) return undefined
  const entries = recentEntries(recent)
  const lastReply = entries.findLastIndex((entry) => entry.role === "assistant")
  // /btw and /bg are answered beside the chat and never given to agy: not to put back.
  const trailing = entries.slice(lastReply + 1).filter((entry) => !isPluginUserText(entry.text))
  // Every prompt agy wasn't given (one another model answered, too: a handoff then, never a message
  // lost), other than the plugin's own and those already after the checkpoint (not folded, then).
  const unseen = prompts.filter((prompt) => !delivered(prompt.id) && !present.has(prompt.id) && !isPluginUserText(prompt.text))
  // Exactly the folded entries, as many and in order: one more (a second "continue" behind a
  // notice, or one queued) can't be told apart, so a handoff.
  if (!trailing.length || unseen.length !== trailing.length) return undefined
  const folded = unseen
  if (folded.some((prompt, i) => prompt.attachments || !keptAs(prompt.text, trailing[i].text))) return undefined
  const ids = new Set(folded.map((prompt) => prompt.id))
  if (!pending.every((id) => ids.has(id) || delivered(id))) return undefined
  return folded.map((prompt) => ({ id: prompt.id, role: "user", content: [{ type: "text", text: prompt.text }] }))
}

/** Claude Code's own summary in a checkpoint of the Claude plugin's, and the heading of the digest after it. */
const CLAUDE_SUMMARY_START = "# Claude Code's own summary\n"
const CLAUDE_SUMMARY_END = "\n\n# Digest\n"

/**
 * The part of a checkpoint up to the end of its summary, cut to `room` characters (plus the marker).
 * With Claude Code's own summary in it, each of the two gets at least half: that one keeps its start
 * (the request), the digest its end (the newest part).
 */
function clipSummary(text: string, room: number): string {
  const at = text.includes(CLAUDE_SUMMARY_START) ? text.indexOf(CLAUDE_SUMMARY_END) : -1
  const body = room - CLAUDE_SUMMARY_END.length
  if (text.length <= room || at < 0 || body <= 0) return `${text.slice(0, room)}${HANDOFF_TRUNCATION_MARKER}`
  const digest = text.slice(at + CLAUDE_SUMMARY_END.length)
  const forDigest = Math.min(digest.length, Math.max(body - at, Math.floor(body / 2)))
  return `${text.slice(0, body - forDigest)}${HANDOFF_TRUNCATION_MARKER}${CLAUDE_SUMMARY_END}${digest.slice(digest.length - forDigest)}`
}

/**
 * A checkpoint line cut to `room` characters (plus the marker). OpenCode's trailing recent context
 * is the newest part, the request still to be answered at its end: it is kept and the summary before
 * it cut instead, down to 40% of the room. Then the recent context loses its start.
 */
function clipCheckpointLine(line: string, room: number): string {
  const at = recentStart(line)
  if (at < 0) return clipSummary(line, room)
  const recent = line.slice(at)
  const forSummary = Math.min(at, Math.max(room - recent.length, Math.floor(room * 0.4)))
  const summary = clipSummary(line.slice(0, at), forSummary)
  if (recent.length <= room - forSummary) return `${summary}${recent}`
  // One marker is on top of the room; this is the second.
  const forRecent = Math.max(0, room - forSummary - 1)
  return `${summary}\n${recent.slice(recent.length - forRecent)}`
}

/**
 * A title from OpenCode's title request, without a model. The request wraps the chat's first
 * message (`<message>`) or, to regenerate, the conversation (`<conversation>`, "Original request:"
 * then "Recent conversation:" with `User:` / `Assistant:` turns) and the current title, which the
 * answer must differ from. Empty when the request has no usable text (an attachment-only first
 * message). A plain message (no wrapper) gives its own first line.
 */
export function titleFromRequest(text: string): string {
  const clip = (value: string) => {
    const line = value.replace(/\s+/g, " ").trim()
    return line.length > 60 ? `${line.slice(0, 57)}...` : line
  }
  const lines = (value: string) => value.split(/\r?\n/).map(clip).filter(Boolean)
  // Only OpenCode's own closing line counts: a "Current title:" line in the user's message doesn't.
  const current = /\nCurrent title: ([^\n]*)\nReply with only a different title\.\s*$/.exec(text)?.[1]?.trim()
  // From the first opening tag to the last closing one: the user's text may contain the tags.
  const between = (tag: string) => {
    const start = text.indexOf(`<${tag}>`)
    const end = text.lastIndexOf(`</${tag}>`)
    return start >= 0 && end > start ? text.slice(start + tag.length + 2, end).replace(/^\n/, "").replace(/\n$/, "") : undefined
  }
  // The wrapper is whichever tag opens first: the user's own text may quote the other one.
  const opens = (tag: string) => {
    const at = text.indexOf(`<${tag}>`)
    return at < 0 ? Infinity : at
  }
  const outer = opens("conversation") < opens("message") ? "conversation" : "message"
  const message = outer === "message" ? between("message") : undefined
  const conversation = outer === "conversation" ? between("conversation") : undefined
  const candidates: string[] = []
  if (conversation !== undefined) {
    const [original, recent = ""] = conversation.replace(/^Original request:\n/, "").split("\n\nRecent conversation:\n")
    // The latest request first: a regenerated title should say where the chat is now.
    const users = recent.split(/\n\n(?=User: |Assistant: )/).filter((turn) => turn.startsWith("User: "))
    for (const turn of users.reverse()) candidates.push(clip(turn.slice("User: ".length)))
    candidates.push(clip(original), ...lines(original).slice(1))
  } else if (message !== undefined) {
    candidates.push(clip(message), ...lines(message))
  } else {
    candidates.push(clip(text))
  }
  const usable = candidates.filter(Boolean)
  // Candidates are clipped: so is the current title they're compared with. When none differs, the
  // current title comes back whole, so the caller sees it unchanged.
  const same = current === undefined ? undefined : clip(current)
  const different = usable.find((title) => title !== same)
  if (different !== undefined) return different
  return current && usable[0] === same ? current : usable[0] ?? ""
}

/** OpenCode's title request for an attachment-only first message: its `<message>` is empty. */
function isEmptyTitleRequest(text: string): boolean {
  return /<message>\s*<\/message>/.test(text)
}

/** A local title from the title request's first user message ("Attachment" for files only). */
export function summarizeTitleFromMessages(messages: readonly any[]): string | undefined {
  let hasNonTextUserPart = false
  for (const msg of messages) {
    if (msg?.role !== "user" || !Array.isArray(msg.content)) continue
    const text = msg.content
      .filter((p: any) => p?.type === "text" && typeof p.text === "string")
      .map((p: any) => p.text)
      .join("\n")
    const title = titleFromRequest(text)
    if (title) return title
    if (isEmptyTitleRequest(text) || msg.content.some((p: any) => p?.type !== "text")) hasNonTextUserPart = true
  }
  // An image- or file-only first message still gets a local title instead of an agy turn.
  return hasNonTextUserPart ? "Attachment" : undefined
}

/** A reply this profile's agy gave (its marker), for callers outside this module. */
/**
 * The request ends with results of OpenCode tools this profile's agy called, with nothing after
 * them: a turn's continuation (a new message from the user would follow the results).
 */
export function endsWithOwnToolResults(prompt: LanguageModelV3Prompt, providerId: string): boolean {
  const messages = prompt.filter((m) => m.role !== "system")
  if (messages.at(-1)?.role !== "tool") return false
  for (let i = messages.length - 2; i >= 0; i--) {
    const msg = messages[i]
    if (msg.role === "tool") continue
    return msg.role === "assistant" && hasAcpMarker(msg, providerId) &&
      (msg.content as any[]).some((part) => part?.type === "tool-call")
  }
  return false
}

export function hasAcpMarkerFor(msg: any, providerId: string): boolean {
  return hasAcpMarker(msg, providerId)
}

/**
 * OpenCode 2.6 passes only a user message's text and files on to the model (no metadata, no ID
 * header), so the context hook carries each message's ID in a last text part of its own, and the
 * request takes it back out (restoreMessageIds) before anything reads the prompt.
 */
const MESSAGE_ID_MARKER = /^\u2063antigravity-acp-message-id:([A-Za-z0-9_-]{1,128})\u2063$/

/** True for the context hook's ID marker part. */
function isMessageIdMarker(part: any): boolean {
  return part?.type === "text" && typeof part.text === "string" && MESSAGE_ID_MARKER.test(part.text)
}

/** A user message from the context hook, with its OpenCode ID carried in a marker text part. */
export function withMessageIdMarker<T extends { id?: unknown; content?: unknown }>(message: T): T {
  if (typeof message.id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(message.id)) return message
  const marker = { type: "text", text: `\u2063antigravity-acp-message-id:${message.id}\u2063` }
  const content = typeof message.content === "string"
    ? [{ type: "text", text: message.content }, marker]
    : Array.isArray(message.content) ? [...message.content, marker] : undefined
  return content ? { ...message, content } : message
}

/** The prompt with each message's marker part (the last one: earlier ones are text the user pasted) removed and its ID tagged on the message (as before OpenCode 2.6). */
export function restoreMessageIds(prompt: LanguageModelV3Prompt): LanguageModelV3Prompt {
  if (!prompt.some((m) => m.role === "user" && m.content.some((part) => part.type === "text" && MESSAGE_ID_MARKER.test(part.text)))) return prompt
  return prompt.map((m) => {
    if (m.role !== "user") return m
    const at = m.content.findLastIndex((part) => part.type === "text" && MESSAGE_ID_MARKER.test(part.text))
    if (at < 0) return m
    const id = MESSAGE_ID_MARKER.exec((m.content[at] as { text: string }).text)![1]
    const content = m.content.filter((_, i) => i !== at)
    return { ...m, content, providerOptions: { ...m.providerOptions, antigravityAcp: { ...(m.providerOptions as any)?.antigravityAcp, messageId: id } } }
  })
}

/** A user message's OpenCode ID: its own, or the one the context hook tagged it with. */
export function messageIdOf(msg: any): string | undefined {
  const id = typeof msg?.id === "string" ? msg.id : (msg?.providerOptions ?? msg?.providerMetadata)?.antigravityAcp?.messageId
  return typeof id === "string" ? id : undefined
}

/**
 * The text inside a checkpoint's `<summary>` tags, as the compaction hook returned it. OpenCode
 * appends the recent context after the summary, and that is the user's own text, which may
 * contain the tags: the summary ends at the last `</summary>` before it.
 */
export function checkpointSummaryText(msg: any): string {
  const text = plainMessageText(msg)
  const start = text.indexOf("<summary>")
  // Only OpenCode's own trailing block counts: the checkpoint ends with it.
  const trailing = recentStart(text)
  let end = trailing >= 0 ? text.lastIndexOf("</summary>", trailing) : -1
  if (end <= start) end = text.lastIndexOf("</summary>")
  return text.slice(start + "<summary>".length, end).trim()
}

/** doStream: the foreign checkpoint annotated by this request's context hook, if any. */
export function findForeignCheckpointAnnotation(prompt: LanguageModelV3Prompt): string | undefined {
  for (let i = prompt.length - 1; i >= 0; i--) {
    const msg = prompt[i] as any
    if (msg.role !== "user") continue
    if (!isCheckpointText(plainMessageText(msg))) continue
    // Only the last part, and only as a whole part: quoted text inside the summary never counts.
    const parts = Array.isArray(msg.content) ? msg.content : []
    return annotationId(parts.findLast((part: any) => !isMessageIdMarker(part)), "foreign")
  }
  return undefined
}

const safeAnnotationPart = (value: string) => value.replace(/[^A-Za-z0-9_-]/g, "_")

/**
 * Context hook: when the latest checkpoint was made by this profile for a known agy session,
 * append `<agy session>.<checkpoint>` to it, so doStream can have that session compact once for
 * it. Only the checkpoint OpenCode applied is in a request: one it precomputed and never applied
 * is not.
 */
export function annotateOwnCheckpoint(messages: any[], providerId: string): string | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i]
    if (!isCheckpointMessage(msg)) continue
    const owner = msg.metadata?.[AGY_COMPACTION_METADATA_KEY]
    if (owner?.profileId !== providerId || typeof owner.acpSessionId !== "string" || !owner.acpSessionId) return undefined
    const checkpointId = owner.checkpointId ?? msg.id ?? `checkpoint-${plainMessageText(msg).length}`
    const id = `${safeAnnotationPart(owner.acpSessionId)}.${safeAnnotationPart(String(checkpointId))}`
    const content = Array.isArray(msg.content) ? msg.content : [{ type: "text", text: String(msg.content ?? "") }]
    messages[i] = { ...msg, content: [...content, { type: "text", text: `
<!-- agy-own-checkpoint:${id} -->` }] }
    return id
  }
  return undefined
}

/** The latest checkpoint in a request, when it carries no ownership metadata of this plugin. */
export function checkpointWithoutOwnership(messages: readonly any[]): boolean {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (isCheckpointMessage(messages[i])) return !messages[i].metadata?.[AGY_COMPACTION_METADATA_KEY]
  }
  return false
}

/**
 * Some hosts replay only the checkpoint's text into the context hook; its ownership is on the
 * stored compaction event. When the latest completed compaction in the chat's stored context has
 * the summary this checkpoint shows, give the checkpoint that event's ownership metadata and ID
 * (as `checkpointId`), so the foreign/own checks see what the compaction hook recorded.
 */
export function restoreCheckpointOwnership(messages: any[], stored: readonly unknown[] | undefined): void {
  if (!Array.isArray(stored)) return
  for (let i = messages.length - 1; i >= 0; i--) {
    const checkpoint = messages[i]
    if (!isCheckpointMessage(checkpoint)) continue
    if (checkpoint.metadata?.[AGY_COMPACTION_METADATA_KEY]) return
    const text = plainMessageText(checkpoint)
    const summary = text.slice(text.indexOf("<summary>") + "<summary>".length, text.lastIndexOf("</summary>")).trim()
    let applied: any
    for (let j = stored.length - 1; j >= 0 && !applied; j--) {
      const event = stored[j] as any
      if (event?.type === "compaction" && event.status === "completed") applied = event
    }
    const owner = applied?.metadata?.[AGY_COMPACTION_METADATA_KEY]
    if (!owner || typeof owner !== "object" || !applied.id || typeof applied.summary !== "string") return
    if (applied.summary.trim() !== summary) return
    messages[i] = {
      ...checkpoint,
      metadata: { ...checkpoint.metadata, [AGY_COMPACTION_METADATA_KEY]: { ...owner, checkpointId: String(applied.id) } },
    }
    return
  }
}

/** doStream: this profile's own checkpoint annotated by the request's context hook, if any. */
export function findOwnCheckpointAnnotation(prompt: LanguageModelV3Prompt): { readonly id: string; readonly acpSessionId: string } | undefined {
  for (let i = prompt.length - 1; i >= 0; i--) {
    const msg = prompt[i] as any
    if (msg.role !== "user" || !isCheckpointText(plainMessageText(msg))) continue
    const parts = Array.isArray(msg.content) ? msg.content : []
    const id = annotationId(parts.findLast((part: any) => !isMessageIdMarker(part)), "own")
    return id ? { id, acpSessionId: id.slice(0, id.indexOf(".")) } : undefined
  }
  return undefined
}

/**
 * OpenCode replays a compaction checkpoint as a user message starting with
 * `<conversation-checkpoint>`, carrying the stored message metadata. Returns the ID of the
 * latest checkpoint when another model or profile produced it and this profile has not
 * answered since (no assistant turn marked with `providerId` after it), else undefined.
 */
export function findUnansweredForeignCheckpoint(messages: readonly any[], providerId: string): string | undefined {
  let idx = -1
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i]
    if (isCheckpointMessage(msg)) {
      idx = i
      break
    }
  }
  if (idx < 0) return undefined
  const checkpoint = messages[idx]
  if (checkpoint?.metadata?.[AGY_COMPACTION_METADATA_KEY]?.profileId === providerId) return undefined
  for (let i = idx + 1; i < messages.length; i++) {
    // A local status reply (cooldown, missing CLI) is not an answer from agy.
    if (isLocalStatusMessage(messages[i])) continue
    // agy's report shown on a wake-up: nothing was sent to agy for it (no handoff either).
    if (messages[i]?.role === "assistant" && isWakeReport(messages, i)) continue
    if (hasAcpMarker(messages[i], providerId)) return undefined
  }
  return String(checkpoint?.id ?? `checkpoint-${plainMessageText(checkpoint).length}`)
}

/** Plain text of a message in either OpenCode's or the AI SDK's shape (text parts only). */
export function plainMessageText(msg: any): string {
  if (typeof msg?.content === "string") return msg.content.trim()
  if (!Array.isArray(msg?.content)) return ""
  return msg.content
    .filter((p: any) => p?.type === "text" && typeof p.text === "string" && p.text.trim() && annotationId(p) === undefined && !isMessageIdMarker(p))
    .map((p: any) => p.text.trim())
    .join("\n")
    .trim()
}

function oneLine(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

/**
 * Compaction summary built locally, in the section template OpenCode requires
 * (`## Objective`, `## Requirements`, ...). The last user message is OpenCode's
 * compaction instruction when called from doStream; pass `dropLastUser` then.
 */
export function buildCompactionSummary(
  messages: readonly any[],
  options?: { readonly maxChars?: number; readonly dropLastUser?: boolean },
): string {
  const maxChars = options?.maxChars ?? 12_000
  const nonSystem = messages.filter((m) => m?.role === "user" || m?.role === "assistant")
  let history = nonSystem
  if (options?.dropLastUser) {
    let lastUserIdx = nonSystem.length - 1
    while (lastUserIdx >= 0 && nonSystem[lastUserIdx].role !== "user") lastUserIdx--
    if (lastUserIdx >= 0) history = nonSystem.slice(0, lastUserIdx)
  }
  // An earlier checkpoint is the summary of what came before it, not a user message: its
  // objective carries over and the newest part of its context is kept (no summary inside a summary).
  const previous = previousDigest(history.findLast((m) => isCheckpointMessage(m as any)))
  const turns = history
    // Plugin notices, /btw, /bg and wake-ups are no part of the conversation.
    .filter((m) => !isLocalStatusMessage(m as any) && !isCheckpointMessage(m as any) && !(m.role === "user" && isPluginUserText(plainMessageText(m))))
    // The plugin's notes in agy's replies (side answers, notices) are no part of it either.
    .map((m) => ({ role: m.role as string, text: plainMessageText({ content: Array.isArray(m.content) ? m.content.filter((part: any) => !isPluginNotePart(part)) : m.content }) }))
    .filter((t) => t.text)
  const users = turns.filter((t) => t.role === "user")
  const objective = previous?.objective ?? (users[0] ? oneLine(users[0].text, 300) : "(none)")
  const latest = users.length > 0 ? oneLine(users[users.length - 1].text, 300) : (previous?.active ?? "(none)")

  const lines = turns.map((t) => `${t.role === "user" ? "[User]" : "[Assistant]"}: ${t.text}`)
  // At most a quarter of the room for the earlier summary: the new turns come first.
  const earlierRoom = previous?.context ? Math.floor(maxChars / 4) : 0
  const kept: string[] = []
  let total = 0
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].length > maxChars ? `${lines[i].slice(0, maxChars)}${HANDOFF_TRUNCATION_MARKER}` : lines[i]
    if (kept.length > 0 && total + line.length + 2 > maxChars - earlierRoom) break
    kept.unshift(line)
    total += line.length + 2
  }
  const earlierBudget = Math.max(0, maxChars - total - 64)
  const earlier = previous?.context && earlierBudget > 200
    ? previous.context.length > earlierBudget
      ? `[...]${previous.context.slice(previous.context.length - earlierBudget)}`
      : previous.context
    : undefined

  // OpenCode's recent context starts at the first such pair of tags: not at one the conversation talks about.
  return [
    "## Objective",
    `- ${objective}`,
    "",
    "## Requirements",
    "- (see Important Context)",
    "",
    "## Decisions",
    "- (see Important Context)",
    "",
    "## Work State",
    "### Completed",
    "- (see Important Context)",
    "",
    "### Active",
    `- ${latest}`,
    "",
    "### Blocked",
    "- (none)",
    "",
    "## Next Move",
    "1. Continue from the latest user request.",
    "",
    "## Relevant Files",
    "- (none)",
    "",
    "## Important Context",
    `- ${COMPACTION_NOTE}`,
    ...(earlier ? ["", "### Earlier (from the previous summary)", earlier] : []),
    ...(kept.length > 0 ? ["", ...(earlier ? ["### Since the previous summary"] : []), ...kept] : []),
  ].join("\n").replace(/(<\/summary>\s*)<recent-context>/g, "$1[recent-context]")
}

/**
 * The parts of an earlier checkpoint's digest that carry over into the next one: its objective
 * (unless it is itself a nested checkpoint), its active request and the context after the note.
 * Undefined for no checkpoint or one another model wrote in another form.
 */
function previousDigest(checkpoint: any): { objective?: string; active?: string; context?: string } | undefined {
  if (!checkpoint) return undefined
  const text = plainMessageText(checkpoint)
  const summary = text.includes("<summary>") ? checkpointSummaryText(checkpoint) : text
  const section = (name: string) => new RegExp(`^${name}\\n- (.*)$`, "m").exec(summary)?.[1]?.trim()
  const usable = (value: string | undefined) =>
    value && value !== "(none)" && !value.includes("<conversation-checkpoint>") && !value.startsWith("(see ") ? value : undefined
  const noteAt = summary.indexOf(COMPACTION_NOTE)
  // A summary a model wrote is kept whole: its decisions and work state are in its other sections.
  const context = (noteAt >= 0 ? summary.slice(noteAt + COMPACTION_NOTE.length) : summary)
    .replace(/^### (Earlier \(from the previous summary\)|Since the previous summary)$/gm, "")
    .trim()
  return { objective: usable(section("## Objective")), active: usable(section("### Active")), context: context || undefined }
}
/** Title for a title request answered locally: the first user message, shortened. */
export function deriveTitleFromPrompt(prompt: LanguageModelV3Prompt): string {
  for (const msg of prompt) {
    if (msg.role !== "user") continue
    const text = extractHistoryText(msg)
    const title = titleFromRequest(text)
    if (title) return title
    if (isEmptyTitleRequest(text)) return "Attachment"
  }
  return "Antigravity session"
}

export const TEXT_ONLY_HANDOFF_HEADER =
  "Historical conversation context (plain text only; not a new request; native tool/reasoning state is not replayed):"

/** Appended when a single over-budget history line must be cut to fit. */
const HANDOFF_TRUNCATION_MARKER = "\n... [truncated]"

/**
 * Cheap pre-check for isCheckpointText(extractHistoryText(msg)): the text extractHistoryText
 * would start with is the first text part that is nonempty once annotations are stripped.
 */
function startsLikeCheckpoint(msg: LanguageModelV3Prompt[number]): boolean {
  if (msg.role !== "user" || !Array.isArray(msg.content)) return false
  for (const part of msg.content as any[]) {
    if (part?.type !== "text" || typeof part.text !== "string") continue
    const text = stripCheckpointAnnotations(part.text).trim()
    if (text) return text.startsWith(CHECKPOINT_PREFIX)
  }
  return false
}

/** The plugin's own note in an agy reply (a side answer, a watchdog notice): not conversation. */
function isPluginNotePart(part: any): boolean {
  for (const key of ["providerOptions", "providerMetadata"]) {
    const byProvider = part?.[key]
    if (!byProvider || typeof byProvider !== "object") continue
    for (const meta of Object.values(byProvider)) {
      if (meta && typeof meta === "object" && (meta as any).pluginNote === true) return true
    }
  }
  return false
}

function extractHistoryText(msg: LanguageModelV3Prompt[number]): string {
  const chunks: string[] = []
  for (const part of msg.content) {
    if (!part || typeof part !== "object") continue
    if (isPluginNotePart(part)) continue
    if (part.type === "text" && typeof (part as any).text === "string") {
      const text = stripCheckpointAnnotations((part as any).text).trim()
      if (text) chunks.push(text)
    }
    // Deliberately dropped: file, image, tool-call, tool-result, reasoning,
    // and any other non-text parts (no tool/reasoning replay, no attachments).
  }
  return chunks.join("\n").trim()
}

/**
 * T3-Code-style `create_with_handoff` prompt builder (v0.2.0).
 * Plain-text-only handoff: ONLY `[Historical user]` / `[Historical assistant]`
 * text turns (capped at `maxChars`, default 16,000), dropping all reasoning,
 * tool calls, tool results, schemas, todos, and approvals — followed by the
 * latest raw user prompt + attachments. Zero `<workspace_tools_bridge>`,
 * zero OpenCode system prompt, zero tool schema injection.
 */
export function buildTextOnlyHandoffPromptBlocks(
  prompt: LanguageModelV3Prompt,
  options?: {
    readonly maxChars?: number
    /** Hears each message that goes out whole: the earlier ones kept within the budget, and the newest. */
    readonly onSent?: (message: LanguageModelV3Prompt[number]) => void
  },
  attachments?: AttachmentOptions,
): AcpContentBlock[] {
  const maxChars = options?.maxChars ?? 16_000
  const nonSystem = prompt.filter((m) => m.role !== "system")
  if (nonSystem.length === 0) {
    return [{ type: "text", text: "Continue." }]
  }
  let lastUserIdx = nonSystem.length - 1
  while (lastUserIdx >= 0 && nonSystem[lastUserIdx].role !== "user") {
    lastUserIdx--
  }
  const currentUserMsg = lastUserIdx >= 0 ? nonSystem[lastUserIdx] : undefined
  const priorMsgs = lastUserIdx > 0 ? nonSystem.slice(0, lastUserIdx) : []

  const framingOverhead = TEXT_ONLY_HANDOFF_HEADER.length
  let budget = Math.max(0, maxChars - framingOverhead)
  // Newest first, back to the latest compaction checkpoint, which stands for everything
  // before it and is always kept. Lines beyond the budget would be dropped below, so they
  // are not built; past it only user messages are looked at, to find that checkpoint.
  const newestFirst: string[] = []
  const newestFirstMessages: LanguageModelV3Prompt[number][] = []
  let collected = 0
  let pinned: string | undefined
  for (let i = priorMsgs.length - 1; i >= 0; i--) {
    const msg = priorMsgs[i]
    if (msg.role !== "user" && msg.role !== "assistant") continue
    // Local plugin status/cooldown notices are harness output, not conversation
    // history — never send them upstream as `[Historical assistant]` lines.
    if (isLocalStatusMessage(msg as any)) continue
    // Nor the plugin's own messages (a wake-up) or ones it answers itself (/btw, /bg).
    if (msg.role === "user" && isPluginUserText(plainMessageText(msg))) continue
    const collecting = collected <= budget
    if (!collecting && !startsLikeCheckpoint(msg)) continue
    const text = extractHistoryText(msg)
    if (!text) continue
    const line = msg.role === "user" ? `[Historical user]: ${text}` : `[Historical assistant]: ${text}`
    if (msg.role === "user" && isCheckpointText(text)) {
      pinned = line
      break
    }
    if (!collecting) continue
    newestFirst.push(line)
    newestFirstMessages.push(msg)
    collected += line.length + 2
  }
  const lines = newestFirst.reverse()
  const lineMessages = newestFirstMessages.reverse()

  // Newest-first budget: drop oldest lines first so the most recent context survives.
  // The header line is framing overhead reserved up front (the "\n\n"
  // separators and trailing newline are already counted by the +2 per line
  // below), so the entire historical block (excluding the latest user prompt)
  // never exceeds maxChars. The truncation marker length is reserved too.
  // A pinned checkpoint is never dropped. It is kept whole when everything fits; when it
  // must share the budget with recent turns it gets at least 60% of it (more if the
  // recent turns need less).
  if (pinned !== undefined) {
    const othersTotal = lines.reduce((sum, l) => sum + l.length + 2, 0)
    const cap = Math.max(Math.floor(budget * 0.6), budget - othersTotal)
    if (pinned.length + 2 > cap) pinned = clipCheckpointLine(pinned, Math.max(0, cap - HANDOFF_TRUNCATION_MARKER.length - 2))
    budget = Math.max(0, budget - pinned.length - 2)
  }
  let total = lines.reduce((sum, l) => sum + l.length + 2, 0)
  while (lines.length > 1 && total > budget) {
    const dropped = lines.shift()!
    lineMessages.shift()
    total -= dropped.length + 2
  }
  if (lines.length === 1 && lines[0].length + 2 > budget) {
    if (budget <= HANDOFF_TRUNCATION_MARKER.length + 2) {
      lines.length = 0
    } else {
      lines[0] = `${lines[0].slice(0, budget - HANDOFF_TRUNCATION_MARKER.length - 2)}${HANDOFF_TRUNCATION_MARKER}`
    }
    lineMessages.length = 0
  }
  if (options?.onSent) {
    // An earlier message's files don't go (text only): it isn't given whole, it goes again.
    for (const message of lineMessages) if (!hasFilePart(message)) options.onSent(message)
    if (currentUserMsg) options.onSent(currentUserMsg)
  }

  if (pinned !== undefined) lines.unshift(pinned)
  const blocks: AcpContentBlock[] = []
  if (lines.length > 0) {
    blocks.push({
      type: "text",
      // Without halves of a character (an emoji cut in two), which make a request invalid.
      text: `${TEXT_ONLY_HANDOFF_HEADER}\n${lines.join("\n\n")}\n`.replace(/\p{Cs}/gu, ""),
    })
  }

  if (currentUserMsg && currentUserMsg.role === "user") {
    for (const part of currentUserMsg.content) {
      if (part.type === "text") {
        if (stripCheckpointAnnotations(part.text).length > 0) {
          blocks.push({ type: "text", text: stripCheckpointAnnotations(part.text) })
        }
      } else if (part.type === "file") {
        blocks.push(...attachmentBlocks(part as any, attachments))
      }
    }
  }

  if (blocks.length === 0) {
    blocks.push({ type: "text", text: "Continue." })
  }
  return blocks
}

/**
 * Removes any line matching internal OpenCode signatures from arbitrary text (prompts or tool metadata).
 */
export function stripUnsafeInternalLines(text: string): string {
  return text
    .split(/\r?\n/)
    .filter((line) => !UNSAFE_INTERNAL_SIGNATURE.test(line))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

/**
 * Strips OpenCode's internal `opencode` Code Mode namespace (`session_move`, worktrees, etc.)
 * without modifying or obfuscating strings.
 */
export function stripInternalOpencodeNamespace(codemodeText: string): string {
  const lines = codemodeText.split(/\r?\n/)
  const kept: string[] = []
  let skippingNamespace = false

  for (const line of lines) {
    if (skippingNamespace) {
      if (line.startsWith("  ") || line.startsWith("\t")) {
        continue
      }
      skippingNamespace = false
    }

    if (/^- opencode(?:\b|[(:])/.test(line)) {
      skippingNamespace = true
      continue
    }

    if (UNSAFE_INTERNAL_SIGNATURE.test(line)) {
      continue
    }

    kept.push(line)
  }

  return kept
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

/**
 * Extracts only user-owned workspace context (`AGENTS.md`, skills, MCP guidance, and
 * non-internal Code Mode tool namespaces) from OpenCode's `system` parts.
 */
export function extractSafeAcpContext(systemParts: ReadonlyArray<any>): string {
  const sections: string[] = []

  for (const part of systemParts) {
    const entries = part?.metadata?.experimental?.instructions
    if (!Array.isArray(entries)) continue

    for (const entry of entries) {
      const key = typeof entry?.key === "string" ? entry.key : ""
      if (!ALLOWED_INSTRUCTION_KEYS.has(key)) continue
      const rawText = typeof entry?.text === "string" ? entry.text : ""
      if (!rawText.trim()) continue

      const sectionText =
        key === "core/codemode" ? stripInternalOpencodeNamespace(rawText) : rawText.trim()
      if (sectionText) {
        sections.push(sectionText)
      }
    }
  }

  if (sections.length === 0) return ""

  return stripUnsafeInternalLines(sections.join("\n\n"))
}

/**
 * Detects an OpenCode synthetic auto-resume prompt following a halted API error turn so the
 * bridge does not automatically replay an erroring request on server restart.
 */
export function isSyntheticRestartAfterError(prompt: LanguageModelV3Prompt): boolean {
  const nonSystem = prompt.filter((m) => m.role !== "system")
  if (nonSystem.length === 0) return false

  const last = nonSystem[nonSystem.length - 1]
  if (last.role !== "user") return false

  const lastText = last.content
    .filter(
      (p): p is { type: "text"; text: string } =>
        p.type === "text" && typeof p.text === "string",
    )
    .map((p) => p.text)
    .join("\n")

  if (!lastText.includes("The server restarted while you were working.")) return false

  for (let i = nonSystem.length - 2; i >= 0; i--) {
    const msg = nonSystem[i]
    if (msg.role !== "assistant") continue
    const assistantText = msg.content
      .filter(
        (p): p is { type: "text"; text: string } =>
          p.type === "text" && typeof p.text === "string",
      )
      .map((p) => p.text)
      .join("\n")
    return (
      assistantText.includes("Antigravity ACP halted") ||
      API_ERROR_ABORT_PATTERN.test(assistantText)
    )
  }

  return false
}

/** agy's approval actions, which OpenCode should ask about unless the user's rules say otherwise. */
export const ANTIGRAVITY_APPROVAL_ACTIONS = "antigravity.*"

/**
 * Agent transform helper: inserts `<action> -> ask` right after the agent's catch-all
 * `* -> allow`, so it overrides only that default (later agent and user rules still win, and
 * saved "Always" approvals settle the ask). Agents without the catch-all are left alone.
 */
export function insertDefaultAsk(
  permissions: { action: string; resource: string; effect: "allow" | "deny" | "ask" }[],
  action: string,
): boolean {
  // Only the user's own catch-all for these actions replaces the default; narrower rules keep it.
  if (permissions.some((r) => r.action === action && r.resource === "*")) return false
  const catchAll = permissions.findIndex((r) => r.action === "*" && r.resource === "*" && r.effect === "allow")
  if (catchAll < 0) return false
  permissions.splice(catchAll + 1, 0, { action, resource: "*", effect: "ask" })
  return true
}
