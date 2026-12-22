import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  getOwner,
  onCleanup,
  runWithOwner,
  untrack,
  type Accessor,
  type JSX,
  type Setter,
} from "solid-js"
import {
  Command,
  ComposerPill,
  Plugin,
  Style,
  type ComposerPillMenuProps,
  type ComposerPillTone,
  type ComposerPillView,
  type DialogHandle,
} from "@opencode/plugin/gui"
import {
  AcpRpc,
  createWarmGate,
  type AcpDefaultsInfo,
  type AcpMode,
  type AcpProfileInfo,
  type AcpQuotaBucket,
  type AcpQuotaGroup,
  type AcpSessionState,
  type AcpUsageSummary,
} from "./rpc.js"
import {
  formatActivityElapsed,
  stoppedCommandsText,
  type AcpActivityChanged,
  type AcpActivitySnapshot,
} from "./activity.js"

const ACP_PROVIDER_ID = "antigravity-acp"
const ERROR_BACKOFF_MS = 10_000

const MODE_LABELS: Record<AcpMode, string> = {
  auto: "Auto",
  "accept-edits": "Accept edits",
  default: "Ask",
  plan: "Plan",
}

const MODE_OPTIONS: ReadonlyArray<{
  readonly id: AcpMode
  readonly label: string
  readonly detail: string
}> = [
  { id: "auto", label: "Auto", detail: "Approves edits and shell commands automatically." },
  {
    id: "accept-edits",
    label: "Accept edits",
    detail: "Approves file edits; prompts before shell commands.",
  },
  { id: "default", label: "Ask", detail: "Prompts before file edits and shell commands." },
  { id: "plan", label: "Plan", detail: "Creates a plan before executing changes." },
]

/** The popover switch's short hint. */
const OPENCODE_TOOLS_HINT = "Subagents, execute, MCP"

const OPENCODE_TOOLS_EXPLANATION =
  "The model also gets OpenCode's own tools, relayed over the plugin's local MCP relay: OpenCode subagents on any model, execute, OpenCode's web tools, and your MCP servers. " +
  "File and shell tools are not relayed: agy keeps using its own. Questions work either way (agy's question form is shown through OpenCode). " +
  "The tool list is added to the context once per chat (about 2,000 tokens with the usual tools, then read from cache). " +
  "Switching it mid-chat makes agy rebuild the conversation (a fresh session with a text handoff, a full-price context rebuild), so pick it before you start."

const DEFAULT_MODE_NOTE = "Ask and Accept edits stop unattended subagents at a permission prompt."

const REMEMBER_LAST_EXPLANATION =
  "When on, what you pick in the chat popover (OpenCode tools, approval mode) becomes the default for the next new chat. " +
  "When off, new chats always use the defaults above."

function fmtErr(e: unknown): string {
  if (e instanceof Error) return e.message
  if (typeof e === "string") return e
  if (e && typeof e === "object" && typeof (e as { message?: unknown }).message === "string") {
    return (e as { message: string }).message
  }
  try {
    const s = JSON.stringify(e)
    return s === undefined ? String(e) : s
  } catch {
    return String(e)
  }
}

function slugifyAgyProfileId(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
  if (!cleaned) return ""
  if (cleaned === ACP_PROVIDER_ID || cleaned.startsWith(`${ACP_PROVIDER_ID}-`)) {
    return cleaned.slice(0, 48).replace(/-+$/, "")
  }
  return `${ACP_PROVIDER_ID}-${cleaned}`.slice(0, 48).replace(/-+$/, "")
}

function fmtBucketWindow(window: string, fallback: string): string {
  if (window === "5h") return "5-hour"
  if (window === "weekly") return "Weekly"
  return fallback
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

function fmtResetLabel(resetTime: string | null, nowMs: number): string {
  if (!resetTime) return ""
  const target = Date.parse(resetTime)
  if (!Number.isFinite(target)) return ""
  const diffMs = target - nowMs
  const d = new Date(target)
  const sameDay =
    d.getFullYear() === new Date(nowMs).getFullYear() &&
    d.getMonth() === new Date(nowMs).getMonth() &&
    d.getDate() === new Date(nowMs).getDate()
  // Built by hand: OpenCode's GUI sandbox answers the locale methods (toLocaleTimeString...)
  // with ISO strings.
  const pad = (n: number) => String(n).padStart(2, "0")
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  const clock = sameDay ? time : `${MONTHS[d.getMonth()]} ${d.getDate()} ${time}`

  if (diffMs <= 0) return `resets ${clock}`
  const totalMins = Math.max(1, Math.round(diffMs / 60_000))
  const days = Math.floor(totalMins / (60 * 24))
  const hours = Math.floor((totalMins % (60 * 24)) / 60)
  const mins = totalMins % 60
  const rel =
    days > 0 ? `${days}d ${hours}h` : hours > 0 ? `${hours}h ${mins}m` : `${mins}m`
  return `resets ${clock} (${rel})`
}

/** Quota pill icons: a circle that fills with usage, in 5% steps (drawn in currentColor, so the pill's tone colors it). */
const QUOTA_STEP = 5
function quotaCircleSvg(percent: number, spinning = false): string {
  const outline = spinning
    ? `<circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="27 14" stroke-linecap="round"><animateTransform attributeName="transform" type="rotate" from="0 8 8" to="360 8 8" dur="0.9s" repeatCount="indefinite"/></circle>`
    : `<circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5"/>`
  if (percent <= 0) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${outline}</svg>`
  if (percent >= 100) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${outline}<circle cx="8" cy="8" r="4.75" fill="currentColor"/></svg>`
  }
  // A wedge from 12 o'clock, clockwise: a circle of radius r stroked 2r wide, dashed to the fraction.
  const r = 2.375
  const circumference = 2 * Math.PI * r
  const dash = ((percent / 100) * circumference).toFixed(3)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${outline}<circle cx="8" cy="8" r="${r}" fill="none" stroke="currentColor" stroke-width="${2 * r}" stroke-dasharray="${dash} ${circumference.toFixed(3)}" transform="rotate(-90 8 8)"/></svg>`
}
const PILL_ICONS: Readonly<Record<string, string>> = Object.fromEntries(
  Array.from({ length: 100 / QUOTA_STEP + 1 }, (_, i) => {
    const percent = i * QUOTA_STEP
    return [
      [`quota${percent}`, quotaCircleSvg(percent)],
      [`activity${percent}`, quotaCircleSvg(percent, true)],
    ]
  }).flat(),
)

/** Percent used of a bucket, rounded up (0.27 remaining -> 73% used). */
function bucketUsedPercent(b: AcpQuotaBucket): number {
  return Math.max(0, Math.min(100, Math.ceil((1 - b.remainingFraction) * 100 - 1e-9)))
}

/**
 * The quota group that the composer's model draws from: Gemini/Orchestrator models use the
 * Gemini group, Claude/GPT models theirs (agy lists each group's models in its description).
 */
function quotaGroupForModel(groups: readonly AcpQuotaGroup[], modelID: string | undefined): AcpQuotaGroup | undefined {
  const id = (modelID ?? "").toLowerCase()
  const pool = id.includes("claude") || id.includes("gpt") ? /claude|gpt/i : id.includes("gemini") || id.includes("orchestrator") ? /gemini|orchestrator/i : null
  if (!pool) return undefined
  return groups.find((g) => pool.test(g.name)) ?? groups.find((g) => pool.test(g.description))
}

/** Bar color by percent used, like the pill's circle: yellow from 75%, red from 90%. */
function usedBarTone(usedPercent: number): "ok" | "warn" | "low" {
  if (usedPercent >= 90) return "low"
  if (usedPercent >= 75) return "warn"
  return "ok"
}

interface RefreshedModels {
  readonly profileId: string
  readonly name: string
  /** False when there was no model list: the kept one stays. */
  readonly updated: boolean
  readonly modelCount: number
}

/** One line per profile: its model count, or that it gave no list (the kept one stays). */
function fmtModelsToastBody(profiles: readonly RefreshedModels[]): string {
  return profiles.map((p) => (p.updated ? `${p.name}: ${p.modelCount} models` : `${p.name}: no answer, list unchanged`)).join("\n") || "No Antigravity profiles configured."
}

function fmtUsageToastBody(summary: AcpUsageSummary, nowMs: number): string {
  if (summary.error) return summary.error
  return summary.groups
    .map((g) => {
      const parts = g.buckets.map((b: AcpQuotaBucket) => {
        const pct = bucketUsedPercent(b)
        const reset = fmtResetLabel(b.resetTime, nowMs)
        return `${fmtBucketWindow(b.window, b.name)} ${pct}% used${reset ? ` (${reset})` : ""}`
      })
      return `${g.name}: ${parts.join(" · ")}`
    })
    .join("\n")
}

const css = `
.agy-pop {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 2px 4px 4px;
  box-sizing: border-box;
  color: var(--v2-text-text-base, #fafafa);
  font-family: var(--v2-font-family-sans, ui-sans-serif, system-ui, -apple-system, sans-serif);
  font-size: 13px;
  line-height: 18px;
  letter-spacing: -0.04px;
  font-variant-numeric: tabular-nums;
}

.agy-status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 9px;
  border-radius: 7px;
  background: var(--v2-background-bg-base, #161616);
  border: 0.5px solid var(--v2-border-border-muted, rgba(255, 255, 255, 0.08));
}

.agy-status-main {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.agy-dot {
  width: 7px;
  height: 7px;
  flex-shrink: 0;
  border-radius: 999px;
  background: var(--v2-text-text-faint, #777777);
}
.agy-dot[data-state="connected"] { background: var(--v2-state-fg-success, #4ade80); }
.agy-dot[data-state="busy"] {
  background: var(--v2-state-fg-info, #60a5fa);
  animation: agy-pulse 1.5s ease-in-out infinite;
}
.agy-dot[data-state="cooldown"] { background: var(--v2-state-fg-warning, #f59e0b); }
.agy-dot[data-state="error"] { background: var(--v2-state-fg-danger, #f87171); }

@keyframes agy-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.42; }
}
:root[data-motion="reduce"] .agy-dot[data-state="busy"] { animation: none; }
@media (prefers-reduced-motion: reduce) {
  .agy-dot[data-state="busy"] { animation: none; }
}

.agy-status-text {
  font-size: 12.5px;
  font-weight: 530;
  color: var(--v2-text-text-base, #fafafa);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.agy-meta-chips {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.agy-chip {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--v2-background-bg-layer-02, #2e2e2e);
  color: var(--v2-text-text-muted, #aeaeae);
  font-size: 11px;
  font-weight: 500;
  line-height: 16px;
  white-space: nowrap;
}

.agy-alert {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 7px 9px;
  border-radius: 7px;
  font-size: 12px;
  line-height: 16px;
  word-break: break-word;
  border: 0.5px solid var(--v2-state-border-danger, rgba(248, 113, 113, 0.3));
  background: var(--v2-state-bg-danger, rgba(127, 29, 29, 0.35));
  color: var(--v2-state-fg-danger, #fca5a5);
}
.agy-alert[data-tone="warning"] {
  border-color: var(--v2-state-border-warning, rgba(245, 158, 11, 0.35));
  background: var(--v2-state-bg-warning, rgba(120, 53, 15, 0.35));
  color: var(--v2-state-fg-warning, #fcd34d);
}
.agy-alert-icon {
  flex-shrink: 0;
  margin-top: 1px;
}
.agy-alert-body {
  min-width: 0;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.agy-sec {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.agy-sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.agy-sec-toggle {
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: inherit;
  cursor: pointer;
  text-align: left;
}

.agy-sec-toggle:hover .agy-sec-title {
  color: var(--v2-text-text-weak, #a3a3a3);
}

.agy-caret {
  display: inline-block;
  transition: transform 0.12s ease;
}

.agy-caret[data-open="true"] {
  transform: rotate(90deg);
}

.agy-sec-title {
  font-size: 11px;
  font-weight: 530;
  line-height: 15px;
  color: var(--v2-text-text-faint, #888888);
  user-select: none;
}

.agy-sec-badge {
  font-size: 11px;
  font-weight: 500;
  line-height: 15px;
  color: var(--v2-text-text-muted, #aeaeae);
}

.agy-activity-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 2px 8px;
  font-size: 12px;
}

.agy-activity-label,
.agy-activity-action {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agy-activity-stats,
.agy-activity-action {
  color: var(--v2-text-text-muted, #aeaeae);
}

.agy-activity-action {
  grid-column: 1 / -1;
  font-family: var(--font-mono, monospace);
}

.agy-activity-stop {
  grid-column: 1 / -1;
  justify-self: end;
}

.agy-mode-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px;
}

.agy-seg-btn {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-block-size: 30px;
  padding: 5px 9px;
  border-radius: 6px;
  border: 0.5px solid var(--v2-border-border-muted, rgba(255, 255, 255, 0.08));
  background: var(--v2-background-bg-base, #161616);
  color: var(--v2-text-text-muted, #aeaeae);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 480;
  line-height: 16px;
  text-align: left;
  cursor: pointer;
  transition: background-color 100ms ease, border-color 100ms ease, color 100ms ease;
}
.agy-seg-btn:hover:not(:disabled, [aria-pressed="true"]) {
  background: var(--v2-overlay-simple-overlay-hover, rgba(255, 255, 255, 0.06));
  color: var(--v2-text-text-base, #fafafa);
}
.agy-seg-btn[aria-pressed="true"] {
  background: var(--v2-background-bg-layer-02, #2e2e2e);
  border-color: var(--v2-border-border-strong, rgba(255, 255, 255, 0.2));
  color: var(--v2-text-text-base, #fafafa);
  font-weight: 540;
}
.agy-seg-btn[aria-pressed="true"] .agy-check-icon {
  color: var(--v2-state-fg-success, #4ade80);
}
.agy-seg-btn:focus-visible {
  outline: 2px solid var(--v2-border-border-focus, #3b82f6);
  outline-offset: 1px;
}
.agy-seg-btn:disabled {
  opacity: 0.6;
  cursor: default;
}

.agy-hint {
  margin: 0;
  font-size: 11.5px;
  line-height: 15px;
  color: var(--v2-text-text-muted, #9a9a9a);
}

.agy-hint-warn {
  color: var(--v2-text-text-warning, #d9a13b);
}

.agy-switch-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.agy-switch-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.agy-switch-label {
  font-size: 12.5px;
  font-weight: 520;
  line-height: 16px;
  color: var(--v2-text-text-base, #fafafa);
}

.agy-switch-wrap {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.agy-switch {
  position: relative;
  flex-shrink: 0;
  inline-size: 30px;
  block-size: 18px;
  padding: 0;
  border-radius: 9px;
  border: 0.5px solid var(--v2-border-border-strong, rgba(255, 255, 255, 0.2));
  background: var(--v2-background-bg-layer-02, #2e2e2e);
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease;
}
.agy-switch[aria-checked="true"] {
  background: var(--v2-state-bg-success-strong, #16a34a);
  border-color: transparent;
}
.agy-switch-thumb {
  position: absolute;
  inset-block-start: 2px;
  inset-inline-start: 2px;
  inline-size: 13px;
  block-size: 13px;
  border-radius: 50%;
  background: var(--v2-text-text-base, #fafafa);
  transition: transform 120ms ease;
}
.agy-switch[aria-checked="true"] .agy-switch-thumb {
  transform: translateX(12px);
}
.agy-switch:focus-visible {
  outline: 2px solid var(--v2-border-border-focus, #3b82f6);
  outline-offset: 1px;
}
.agy-switch:disabled {
  opacity: 0.6;
  cursor: default;
}

.agy-mode-grid-4 {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.agy-settings {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-block-start: 10px;
  border-block-start: 0.5px solid var(--v2-border-border-muted, rgba(255, 255, 255, 0.08));
}

.agy-settings-title {
  font-size: 13px;
  font-weight: 560;
}

.agy-settings-group {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 10px 11px;
  border-radius: 7px;
  background: var(--v2-background-bg-base, #161616);
  border: 0.5px solid var(--v2-border-border-muted, rgba(255, 255, 255, 0.08));
}

.agy-settings-group-head {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.agy-actions {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
  padding-top: 8px;
  border-top: 0.5px solid var(--v2-border-border-muted, rgba(255, 255, 255, 0.08));
}

.agy-action-btn {
  width: 100%;
  min-width: 0;
  justify-content: center;
}

.agy-usage-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 9px;
  border-radius: 7px;
  background: var(--v2-background-bg-base, #161616);
  border: 0.5px solid var(--v2-border-border-muted, rgba(255, 255, 255, 0.08));
}

.agy-usage-refresh {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 6px;
  border-radius: 5px;
  border: 0.5px solid var(--v2-border-border-muted, rgba(255, 255, 255, 0.08));
  background: transparent;
  color: var(--v2-text-text-muted, #aeaeae);
  font-family: inherit;
  font-size: 11px;
  line-height: 15px;
  cursor: pointer;
}
.agy-usage-refresh:hover:not(:disabled) {
  background: var(--v2-overlay-simple-overlay-hover, rgba(255, 255, 255, 0.06));
  color: var(--v2-text-text-base, #fafafa);
}
.agy-usage-refresh:disabled {
  opacity: 0.6;
  cursor: default;
}

.agy-usage-group {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.agy-usage-group + .agy-usage-group {
  padding-top: 7px;
  border-top: 0.5px solid var(--v2-border-border-muted, rgba(255, 255, 255, 0.08));
}

.agy-usage-group-title {
  font-size: 11.5px;
  font-weight: 540;
  line-height: 15px;
  color: var(--v2-text-text-base, #fafafa);
}

.agy-usage-bucket {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.agy-usage-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  font-size: 11.5px;
  line-height: 15px;
}

.agy-usage-label {
  color: var(--v2-text-text-muted, #aeaeae);
  white-space: nowrap;
}
.agy-usage-pct {
  font-weight: 560;
  color: var(--v2-text-text-base, #fafafa);
  margin-left: 5px;
}
.agy-usage-reset {
  font-size: 11px;
  color: var(--v2-text-text-faint, #888888);
  text-align: right;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.agy-usage-track {
  width: 100%;
  height: 4px;
  border-radius: 999px;
  background: var(--v2-background-bg-layer-02, #2e2e2e);
  overflow: hidden;
}

.agy-usage-fill {
  height: 100%;
  border-radius: 999px;
  transition: width 160ms ease;
}
.agy-usage-fill[data-tone="ok"] { background: var(--v2-state-fg-success, #4ade80); }
.agy-usage-fill[data-tone="warn"] { background: var(--v2-state-fg-warning, #f59e0b); }
.agy-usage-fill[data-tone="low"] { background: var(--v2-state-fg-danger, #f87171); }

.agy-actions-row {
  display: flex;
  gap: 6px;
}

.agy-actions-row > * {
  flex: 1;
}

.agy-dialog-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 4px 0;
  font-family: var(--v2-font-family-sans, ui-sans-serif, system-ui, -apple-system, sans-serif);
  font-size: 13px;
  color: var(--v2-text-text-base, #fafafa);
}

.agy-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.agy-field-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--v2-text-text-base, #fafafa);
}

.agy-field-hint {
  font-size: 11px;
  color: var(--v2-text-text-muted, rgba(255, 255, 255, 0.55));
}

.agy-input {
  width: 100%;
  box-sizing: border-box;
  padding: 7px 9px;
  border-radius: 6px;
  border: 0.5px solid var(--v2-border-border-muted, rgba(255, 255, 255, 0.14));
  background: var(--v2-background-bg-base, #141414);
  color: var(--v2-text-text-base, #fafafa);
  font-size: 13px;
  font-family: inherit;
  outline: none;
}

.agy-input:focus {
  border-color: var(--v2-state-fg-info, #60a5fa);
}

.agy-distro-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.agy-distro-chip {
  padding: 4px 10px;
  border-radius: 6px;
  border: 0.5px solid var(--v2-border-border-muted, rgba(255, 255, 255, 0.14));
  background: var(--v2-background-bg-layer-01, #222);
  color: var(--v2-text-text-base, #fafafa);
  font-size: 12px;
  cursor: pointer;
}

.agy-distro-chip[aria-pressed="true"] {
  border-color: var(--v2-state-fg-info, #60a5fa);
  background: rgba(96, 165, 250, 0.16);
}

.agy-cmd-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 9px;
  border-radius: 6px;
  background: var(--v2-background-bg-base, #141414);
  border: 0.5px solid var(--v2-border-border-muted, rgba(255, 255, 255, 0.1));
  font-family: var(--v2-font-family-mono, ui-monospace, monospace);
  font-size: 11px;
  word-break: break-all;
}

.agy-profile-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.agy-profile-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 11px;
  border-radius: 7px;
  background: var(--v2-background-bg-base, #161616);
  border: 0.5px solid var(--v2-border-border-muted, rgba(255, 255, 255, 0.08));
}

.agy-profile-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.agy-profile-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 500;
}

.agy-profile-sub {
  font-size: 11px;
  color: var(--v2-text-text-muted, rgba(255, 255, 255, 0.55));
}

.agy-profile-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.agy-dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 4px;
}
`

interface RpcCallOptions {
  readonly location?: { readonly directory: string }
  readonly signal?: AbortSignal
}

interface ListProfilesOutput {
  readonly profiles: readonly AcpProfileInfo[]
  readonly platform: string
  readonly wslSupported: boolean
  readonly wslDistros: readonly string[]
}

interface CheckWslDistroOutput {
  readonly installed: boolean
  readonly resolvedPath: string | null
  readonly error: string | null
}

interface AddProfileOutput {
  readonly profile: AcpProfileInfo
  readonly profiles: readonly AcpProfileInfo[]
  readonly agyInstalled: boolean
  readonly agyPath: string | null
  readonly warning: string | null
}

interface RemoveProfileOutput {
  readonly removedId: string
  readonly profiles: readonly AcpProfileInfo[]
}

interface AcpRpcClient {
  getState(
    input: { readonly sessionID: string; readonly profileId?: string },
    options?: RpcCallOptions,
  ): Promise<AcpSessionState>
  setMode(
    input: { readonly sessionID: string; readonly profileId?: string; readonly mode: AcpMode },
    options?: RpcCallOptions,
  ): Promise<AcpSessionState>
  setCodeMode(
    input: {
      readonly sessionID: string
      readonly profileId?: string
      readonly codeModeEnabled: boolean
    },
    options?: RpcCallOptions,
  ): Promise<AcpSessionState>
  resetSession(
    input: { readonly sessionID: string; readonly profileId?: string },
    options?: RpcCallOptions,
  ): Promise<AcpSessionState>
  warmSession(
    input: { readonly sessionID?: string; readonly profileId?: string },
    options?: RpcCallOptions,
  ): Promise<AcpSessionState>
  refreshModels(input: Record<string, never>, options?: RpcCallOptions): Promise<{ readonly profiles: readonly RefreshedModels[] }>
  reloadModels(
    input: { readonly profileId?: string },
    options?: RpcCallOptions,
  ): Promise<{ readonly modelCount: number }>
  getUsage(
    input: { readonly force?: boolean; readonly profileId?: string },
    options?: RpcCallOptions,
  ): Promise<AcpUsageSummary>
  getActivity(
    input: { readonly sessionID: string; readonly profileId: string },
    options?: RpcCallOptions,
  ): Promise<AcpActivitySnapshot>
  stopCommand(
    input: { readonly sessionID: string; readonly profileId: string; readonly id: string },
    options?: RpcCallOptions,
  ): Promise<{ readonly asked: boolean }>
  listProfiles(
    input: Record<string, never>,
    options?: RpcCallOptions,
  ): Promise<ListProfilesOutput>
  checkWslDistro(
    input: { readonly distro: string; readonly binaryPath?: string },
    options?: RpcCallOptions,
  ): Promise<CheckWslDistroOutput>
  addProfile(
    input: {
      readonly name: string
      readonly id?: string
      readonly distro: string
      readonly binaryPath?: string
    },
    options?: RpcCallOptions,
  ): Promise<AddProfileOutput>
  removeProfile(
    input: { readonly profileId: string },
    options?: RpcCallOptions,
  ): Promise<RemoveProfileOutput>
  getDefaults(input: Record<string, never>, options?: RpcCallOptions): Promise<AcpDefaultsInfo>
  setDefaults(
    input: {
      readonly codeModeEnabled?: boolean
      readonly mode?: AcpMode
      readonly rememberLast?: boolean
    },
    options?: RpcCallOptions,
  ): Promise<AcpDefaultsInfo>
  readonly events?: {
    on(
      name: "usageChanged",
      handler: (event: { readonly data: { readonly profileId: string; readonly usage: AcpUsageSummary } }) => void | Promise<void>,
      options?: { readonly signal?: AbortSignal },
    ): () => void
    on(
      name: "activityChanged",
      handler: (event: { readonly data: AcpActivityChanged }) => void,
      options?: { readonly signal?: AbortSignal },
    ): () => void
  }
}

export default Plugin.define({
  icons: PILL_ICONS,
  setup(ctx) {
    ctx.add(Style, css)

    const pluginOwner = getOwner()
    const openDialog = (
      render: (handle: DialogHandle) => JSX.Element,
      options?: Parameters<typeof ctx.dialogs.open>[1],
    ): DialogHandle | undefined =>
      runWithOwner(pluginOwner, () => ctx.dialogs.open(render, options))

    const getRpc = () => ctx.client.rpc(AcpRpc) as unknown as AcpRpcClient
    const [profiles, setProfiles] = createSignal<readonly AcpProfileInfo[]>([
      {
        id: ACP_PROVIDER_ID,
        name: "Antigravity (ACP)",
        runnerType: "native",
        distro: null,
        binaryPath: null,
        source: "builtin",
        removable: false,
        modelCount: 9,
      },
    ])
    const [wslSupported, setWslSupported] = createSignal(true)
    const [wslDistros, setWslDistros] = createSignal<readonly string[]>([])

    const isAgyProvider = (providerID: string | undefined): boolean => {
      if (!providerID) return false
      if (providerID === ACP_PROVIDER_ID || providerID.startsWith(`${ACP_PROVIDER_ID}-`)) return true
      return profiles().some((p) => p.id === providerID)
    }

    const stateKey = (sessionID: string, profileId: string) => `${profileId}:${sessionID}`

    const signals = new Map<string, [Accessor<AcpSessionState | undefined>, Setter<AcpSessionState | undefined>]>()
    const loaded = new Set<string>()
    const inFlight = new Set<string>()
    const failedAt = new Map<string, number>()
    const warmGate = createWarmGate()
    const startingPollTimers = new Map<string, ReturnType<typeof setTimeout>>()
    const startingPollAttempts = new Map<string, number>()
    const requestGen = new Map<string, number>()
    const appliedGen = new Map<string, number>()
    const fetchStatePromises = new Map<string, Promise<void>>()

    const nextGen = (key: string): number => {
      const g = (requestGen.get(key) ?? 0) + 1
      requestGen.set(key, g)
      return g
    }

    const getSessionSignal = (key: string) => {
      let entry = signals.get(key)
      if (!entry) {
        entry = createSignal<AcpSessionState | undefined>(undefined)
        signals.set(key, entry)
      }
      return entry
    }

    const buildOpts = (directory?: string): RpcCallOptions => ({
      ...(directory ? { location: { directory } } : {}),
      signal: ctx.signal,
    })

    const activitySignals = new Map<string, [Accessor<AcpActivitySnapshot | undefined>, Setter<AcpActivitySnapshot | undefined>]>()
    const activityRequested = new Set<string>()
    const activityInFlight = new Set<string>()
    const getActivitySignal = (key: string) => {
      let entry = activitySignals.get(key)
      if (!entry) {
        entry = createSignal<AcpActivitySnapshot>()
        activitySignals.set(key, entry)
      }
      return entry
    }

    const refreshActivity = async (sessionID: string, profileId: string, directory?: string) => {
      const key = stateKey(sessionID, profileId)
      if (!sessionID || ctx.signal.aborted || activityInFlight.has(key)) return
      activityRequested.add(key)
      activityInFlight.add(key)
      const [read, set] = getActivitySignal(key)
      const before = read()
      try {
        const snapshot = await getRpc().getActivity({ sessionID, profileId }, buildOpts(directory))
        // A push received in flight is fresher than the requested snapshot.
        if (!ctx.signal.aborted && read() === before) set(snapshot)
      } catch {
        // The next popover open retries; live updates can still arrive from the server.
      } finally {
        activityInFlight.delete(key)
      }
    }

    const refreshProfiles = async (directory?: string): Promise<ListProfilesOutput | undefined> => {
      if (ctx.signal.aborted) return undefined
      try {
        const res = await getRpc().listProfiles({}, buildOpts(directory))
        if (!ctx.signal.aborted) {
          setProfiles(res.profiles)
          setWslSupported(res.wslSupported)
          setWslDistros(res.wslDistros)
        }
        return res
      } catch {
        return undefined
      }
    }

    void refreshProfiles()

    /**
     * Defaults for new chats, fetched once at setup and refreshed after a settings change or a
     * pick that may have been remembered. The fallback for a chat with no state yet (an unsaved
     * new tab, or before its first fetch).
     */
    const [pluginDefaults, setPluginDefaults] = createSignal<AcpDefaultsInfo>({
      codeModeEnabled: true,
      mode: "auto",
      rememberLast: false,
    })
    let defaultsRequest = 0
    const refreshPluginDefaults = async (directory?: string): Promise<void> => {
      if (ctx.signal.aborted) return
      const mine = ++defaultsRequest
      try {
        const d = await getRpc().getDefaults({}, buildOpts(directory))
        if (!ctx.signal.aborted && mine === defaultsRequest) setPluginDefaults(d)
      } catch {}
    }
    const applyPluginDefaults = (d: AcpDefaultsInfo) => {
      defaultsRequest++
      setPluginDefaults(d)
    }
    void refreshPluginDefaults()

    const updateSessionState = (
      sessionID: string,
      profileId: string,
      next: AcpSessionState,
      gen?: number,
    ) => {
      const key = stateKey(sessionID, profileId)
      if (gen !== undefined) {
        const applied = appliedGen.get(key) ?? 0
        if (gen < applied) return
        appliedGen.set(key, gen)
      } else {
        appliedGen.set(key, requestGen.get(key) ?? 0)
      }
      const [readState, setState] = getSessionSignal(key)
      const prev = untrack(readState)
      loaded.add(key)
      failedAt.delete(key)
      setState(next)
      warmGate.update(key, next)
      if (!next.starting) startingPollAttempts.delete(key)
      if (next.starting && !ctx.signal.aborted) {
        untrack(() => scheduleStartingPoll(sessionID, profileId, undefined))
      }
    }

    const fetchState = (
      sessionID: string,
      profileId: string,
      directory?: string,
      force = false,
    ): Promise<void> => {
      if (!sessionID || ctx.signal.aborted) return Promise.resolve()
      const key = stateKey(sessionID, profileId)
      if (!force) {
        if (loaded.has(key) || inFlight.has(key)) return Promise.resolve()
        const lastFail = failedAt.get(key)
        if (lastFail !== undefined && Date.now() - lastFail < ERROR_BACKOFF_MS)
          return Promise.resolve()
      }
      const gen = nextGen(key)
      inFlight.add(key)
      const p: Promise<void> = getRpc()
        .getState({ sessionID, profileId }, buildOpts(directory))
        .then((next: AcpSessionState) => {
          if (ctx.signal.aborted) return
          updateSessionState(sessionID, profileId, next, gen)
        })
        .catch(() => {
          failedAt.set(key, Date.now())
        })
        .finally(() => {
          inFlight.delete(key)
        })
      fetchStatePromises.set(key, p)
      void p.finally(() => {
        if (fetchStatePromises.get(key) === p) fetchStatePromises.delete(key)
      })
      return p
    }

    /** Quota per profile for the pill's circle (agy `/usage`, cached 60s by the server). */
    const pillUsageSignals = new Map<string, [Accessor<AcpUsageSummary | undefined>, Setter<AcpUsageSummary | undefined>]>()
    const pillUsageInFlight = new Set<string>()
    const pillUsageRequested = new Set<string>()
    /** Bumped when a profile's pill quota is cleared (removed); older responses are dropped. */
    const pillUsageGeneration = new Map<string, number>()
    const pillClearedAt = new Map<string, number>()
    const getPillUsageSignal = (profileId: string) => {
      let entry = pillUsageSignals.get(profileId)
      if (!entry) {
        entry = createSignal<AcpUsageSummary | undefined>(undefined)
        pillUsageSignals.set(profileId, entry)
      }
      return entry
    }
    const setPillUsage = (profileId: string, summary: AcpUsageSummary) => {
      if (summary.error || summary.groups.length === 0) return
      // Never data from before the profile was removed (a recreated profile is another account).
      if (summary.fetchedAt < (pillClearedAt.get(profileId) ?? 0)) return
      const [read, set] = getPillUsageSignal(profileId)
      if (!read() || summary.fetchedAt >= read()!.fetchedAt) set(summary)
    }
    /** Not forced: the server's 60s cache means at most one `agy /usage` run a minute. */
    const refreshPillUsage = (profileId: string, directory?: string) => {
      if (pillUsageInFlight.has(profileId) || ctx.signal.aborted) return
      pillUsageInFlight.add(profileId)
      const generation = pillUsageGeneration.get(profileId) ?? 0
      const current = () => (pillUsageGeneration.get(profileId) ?? 0) === generation
      queueMicrotask(() => {
        void getRpc()
          .getUsage({ force: false, profileId }, buildOpts(directory))
          .then((res: AcpUsageSummary) => {
            if (!ctx.signal.aborted && current()) setPillUsage(profileId, res)
          })
          .catch(() => {})
          .finally(() => {
            if (current()) pillUsageInFlight.delete(profileId)
          })
      })
    }

    // The server pushes fresh quota after each finished turn.
    const rpcEvents = getRpc().events
    if (rpcEvents?.on) {
      rpcEvents.on(
        "usageChanged",
        (evt) => {
          const data = evt?.data
          if (data?.profileId && data.usage) setPillUsage(data.profileId, data.usage)
        },
        { signal: ctx.signal },
      )
    }
    rpcEvents?.on(
      "activityChanged",
      ({ data }) => {
        getActivitySignal(stateKey(data.sessionID, data.profileId))[1]({ items: data.items })
      },
      { signal: ctx.signal },
    )
    const clearPillUsage = (profileId: string) => {
      pillUsageGeneration.set(profileId, (pillUsageGeneration.get(profileId) ?? 0) + 1)
      pillClearedAt.set(profileId, Date.now())
      pillUsageInFlight.delete(profileId)
      pillUsageSignals.get(profileId)?.[1](undefined)
      pillUsageRequested.delete(profileId)
    }

    const scheduleInitialFetch = (sessionID: string, profileId: string, directory?: string) => {
      const key = stateKey(sessionID, profileId)
      if (!sessionID || loaded.has(key) || inFlight.has(key)) return
      const lastFail = failedAt.get(key)
      if (lastFail !== undefined && Date.now() - lastFail < ERROR_BACKOFF_MS) return
      queueMicrotask(() => {
        untrack(() => fetchState(sessionID, profileId, directory, false))
      })
    }

    const warmAcpSession = (sessionID: string, profileId: string, directory?: string) => {
      if (!sessionID || ctx.signal.aborted) return
      const key = stateKey(sessionID, profileId)
      if (!warmGate.shouldRequest(key, untrack(() => getSessionSignal(key)[0]()))) return
      const gen = nextGen(key)
      void getRpc()
        .warmSession({ sessionID, profileId }, buildOpts(directory))
        .then((next: AcpSessionState) => {
          warmGate.reply(key, next)
          if (ctx.signal.aborted) return
          updateSessionState(sessionID, profileId, next, gen)
        })
        .catch(() => {
          warmGate.fail(key)
        })
    }

    const scheduleStartingPoll = (sessionID: string, profileId: string, directory?: string) => {
      const key = stateKey(sessionID, profileId)
      if (!sessionID || ctx.signal.aborted || startingPollTimers.has(key)) return
      const attempts = startingPollAttempts.get(key) ?? 0
      startingPollAttempts.set(key, attempts + 1)
      const delay = Math.min(1500 * Math.pow(2, attempts), 12000)
      startingPollTimers.set(
        key,
        setTimeout(() => {
          startingPollTimers.delete(key)
          if (ctx.signal.aborted) return
          const cur = untrack(() => getSessionSignal(key)[0]())
          if (!cur?.starting) {
            startingPollAttempts.delete(key)
            return
          }
          const run = () => fetchState(sessionID, profileId, directory, true)
          const inFlightPoll = fetchStatePromises.get(key)
          const after: Promise<void> = inFlightPoll
            ? inFlightPoll.then(run, run)
            : run()
          void after.finally(() => {
            if (ctx.signal.aborted) return
            const latest = untrack(() => getSessionSignal(key)[0]())
            if (latest?.starting) untrack(() => scheduleStartingPoll(sessionID, profileId, directory))
          })
        }, delay),
      )
    }

    const currentSessionTarget = () => {
      const cur = ctx.sessions.current()
      if (!cur) return undefined
      const directory = (cur as { readonly directory?: string }).directory ?? cur.location?.directory
      return { sessionID: cur.id, directory }
    }

    const selectProfileInComposer = (profileId: string): boolean => {
      const screen = ctx.screen.current()
      if (!screen?.composer?.setModel) return false
      const candidates = [
        "gemini-4-neon",
        "gemini-4-argon",
        "claude-sonnet-5-5",
        "claude-opus-5-5",
      ]
      for (const modelID of candidates) {
        if (screen.composer.setModel({ providerID: profileId, modelID })) {
          return true
        }
      }
      return false
    }

    const activeProfileIdFromComposer = (): string => {
      const screen = ctx.screen.current()
      const pid = screen?.composer?.model()?.providerID
      return isAgyProvider(pid) ? pid! : ACP_PROVIDER_ID
    }

    const openAddProfileDialog = (initialName?: string) => {
      const target = currentSessionTarget()
      void refreshProfiles(target?.directory)

      openDialog((handle) => {
        const defaultName = initialName?.trim() || "Antigravity 2 (WSL)"
        const [name, setName] = createSignal(defaultName)
        const [customId, setCustomId] = createSignal("")
        const [distro, setDistro] = createSignal(wslDistros()[0] ?? "Ubuntu")
        const [selectInComposer, setSelectInComposer] = createSignal(true)
        const [checking, setChecking] = createSignal(false)
        const [checkResult, setCheckResult] = createSignal<CheckWslDistroOutput | null>(null)
        const [saving, setSaving] = createSignal(false)
        const [error, setError] = createSignal<string | null>(null)
        const [copied, setCopied] = createSignal(false)

        createEffect(() => {
          const distros = wslDistros()
          if (distros.length > 0 && !distro().trim()) {
            setDistro(distros[0]!)
          }
        })

        const resolvedId = () => customId().trim() || slugifyAgyProfileId(name())
        // Only plain distro names go into the copy-paste command (same rule as the server).
        const setupCmd = () =>
          `wsl -d ${/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(distro().trim()) ? distro().trim() : "Ubuntu"} -- bash -lc "curl -fsSL https://antigravity.google/cli/install.sh | bash && agy acp --login"`

        const handleCheck = async () => {
          const d = distro().trim()
          if (!d || checking()) return
          setChecking(true)
          setError(null)
          try {
            const res = await getRpc().checkWslDistro({ distro: d }, buildOpts(target?.directory))
            setCheckResult(res)
          } catch (err) {
            setCheckResult({ installed: false, resolvedPath: null, error: fmtErr(err) })
          } finally {
            setChecking(false)
          }
        }

        const handleCopyCmd = async () => {
          try {
            await ctx.system.copy(setupCmd())
            setCopied(true)
            setTimeout(() => setCopied(false), 2000)
          } catch {}
        }

        const handleCreate = async () => {
          if (saving()) return
          setError(null)
          setSaving(true)
          try {
            const res = await getRpc().addProfile(
              {
                name: name().trim(),
                ...(customId().trim() ? { id: customId().trim() } : {}),
                distro: distro().trim(),
              },
              buildOpts(target?.directory),
            )
            setProfiles(res.profiles)
            if (selectInComposer()) {
              setTimeout(() => {
                selectProfileInComposer(res.profile.id)
              }, 150)
            }
            ctx.toast.show({
              title: `Added ${res.profile.name}`,
              description: res.warning
                ? res.warning
                : `WSL2 (${res.profile.distro}) profile ready and hot-reloaded.`,
              variant: res.warning ? "default" : "success",
              duration: res.warning ? 12_000 : 5_000,
            })
            handle.close()
          } catch (err) {
            setError(fmtErr(err))
          } finally {
            setSaving(false)
          }
        }

        return (
          <ctx.ui.Dialog
            title="Add Antigravity Profile (WSL2)"
            description="Run a second isolated Antigravity account concurrently inside WSL2 on Windows."
            size="normal"
          >
            <div class="agy-dialog-body">
              <Show when={!wslSupported()}>
                <div role="alert" class="agy-alert" data-tone="warning">
                  <span class="agy-alert-body">
                    Adding a WSL2 Antigravity profile is currently supported on Windows only.
                  </span>
                </div>
              </Show>

              <Show when={error()}>
                {(msg) => (
                  <div role="alert" class="agy-alert" data-tone="danger">
                    <span class="agy-alert-body">{msg()}</span>
                  </div>
                )}
              </Show>

              <label class="agy-field">
                <span class="agy-field-label">Display name</span>
                <input
                  type="text"
                  class="agy-input"
                  value={name()}
                  onInput={(e) => setName(e.currentTarget.value)}
                  placeholder="Antigravity 2 (WSL)"
                />
              </label>

              <label class="agy-field">
                <span class="agy-field-label">Profile ID</span>
                <input
                  type="text"
                  class="agy-input"
                  value={customId()}
                  onInput={(e) => setCustomId(e.currentTarget.value)}
                  placeholder={resolvedId() || "antigravity-acp-2"}
                />
                <span class="agy-field-hint">{`Provider ID: ${resolvedId() || "(enter a name)"}`}</span>
              </label>

              <Show when={wslDistros().length > 0}>
                <div class="agy-sec">
                  <span class="agy-sec-title">Detected WSL2 distributions</span>
                  <div class="agy-distro-chips">
                    <For each={wslDistros()}>
                      {(d) => (
                        <button
                          type="button"
                          class="agy-distro-chip"
                          aria-pressed={distro() === d}
                          onClick={() => {
                            setDistro(d)
                            setCheckResult(null)
                          }}
                        >
                          {d}
                        </button>
                      )}
                    </For>
                  </div>
                </div>
              </Show>

              <label class="agy-field">
                <span class="agy-field-label">WSL2 distribution</span>
                <input
                  type="text"
                  class="agy-input"
                  value={distro()}
                  onInput={(e) => {
                    setDistro(e.currentTarget.value)
                    setCheckResult(null)
                  }}
                  placeholder="Ubuntu"
                />
              </label>

              <div class="agy-actions-row">
                <ctx.ui.Button
                  size="small"
                  variant="neutral"
                  busy={checking()}
                  disabled={!wslSupported() || !distro().trim()}
                  onClick={() => void handleCheck()}
                >
                  Check WSL agy
                </ctx.ui.Button>
              </div>

              <Show when={checkResult()}>
                {(res) => (
                  <Show
                    when={res().installed}
                    fallback={
                      <div class="agy-sec">
                        <div role="alert" class="agy-alert" data-tone="warning">
                          <span class="agy-alert-body">
                            {res().error || "agy not found in this WSL2 distro. Install and sign in first:"}
                          </span>
                        </div>
                        <div class="agy-cmd-box">
                          <span>{setupCmd()}</span>
                          <ctx.ui.Button size="small" variant="ghost" onClick={() => void handleCopyCmd()}>
                            {copied() ? "Copied" : "Copy"}
                          </ctx.ui.Button>
                        </div>
                      </div>
                    }
                  >
                    <div class="agy-alert" data-tone="warning" style={{ background: "rgba(74, 222, 128, 0.12)", "border-color": "rgba(74, 222, 128, 0.3)", color: "#86efac" }}>
                      <span class="agy-alert-body">{`Found agy in WSL2: ${res().resolvedPath}`}</span>
                    </div>
                  </Show>
                )}
              </Show>

              <ctx.ui.Switch
                label="Select in current composer"
                description="Switch the active session's model selector to this profile after creating it."
                checked={selectInComposer()}
                onChange={setSelectInComposer}
              />

              <div class="agy-dialog-footer">
                <ctx.ui.Button size="small" variant="ghost" onClick={() => handle.close()}>
                  Cancel
                </ctx.ui.Button>
                <ctx.ui.Button
                  size="small"
                  variant="contrast"
                  busy={saving()}
                  disabled={!wslSupported() || !name().trim() || !distro().trim()}
                  onClick={() => void handleCreate()}
                >
                  Add profile
                </ctx.ui.Button>
              </div>
            </div>
          </ctx.ui.Dialog>
        )
      })
    }

    /** An on/off switch (role="switch"); a loader shows beside it while saving. */
    function AgySwitch(props: {
      readonly checked: boolean
      readonly busy?: boolean
      readonly disabled?: boolean
      readonly labelledBy: string
      readonly describedBy?: string
      readonly onToggle: () => void
    }) {
      return (
        <span class="agy-switch-wrap">
          <Show when={props.busy}>
            <ctx.ui.Loader size="small" />
          </Show>
          <button
            type="button"
            role="switch"
            class="agy-switch"
            aria-checked={props.checked}
            aria-labelledby={props.labelledBy}
            aria-describedby={props.describedBy}
            disabled={props.busy || props.disabled}
            onClick={() => props.onToggle()}
          >
            <span class="agy-switch-thumb" aria-hidden="true" />
          </button>
        </span>
      )
    }

    const openManageProfilesDialog = () => {
      const target = currentSessionTarget()
      void refreshProfiles(target?.directory)

      openDialog((handle) => {
        const [removingId, setRemovingId] = createSignal<string | null>(null)
        const [error, setError] = createSignal<string | null>(null)
        const [defaults, setDefaults] = createSignal<AcpDefaultsInfo | undefined>(undefined)
        const [defaultsError, setDefaultsError] = createSignal<string | null>(null)
        const [savingDefault, setSavingDefault] = createSignal<keyof AcpDefaultsInfo | null>(null)
        const uid = createUniqueId()
        const toolsLabelId = `${uid}-tools`
        const toolsHintId = `${uid}-tools-hint`
        const modeLabelId = `${uid}-mode`
        const modeHintId = `${uid}-mode-hint`
        const rememberLabelId = `${uid}-remember`
        const rememberHintId = `${uid}-remember-hint`

        const [defaultsLoading, setDefaultsLoading] = createSignal(false)
        const loadDefaults = async () => {
          if (defaultsLoading() || ctx.signal.aborted) return
          setDefaultsError(null)
          setDefaultsLoading(true)
          try {
            const d = await getRpc().getDefaults({}, buildOpts(target?.directory))
            if (ctx.signal.aborted) return
            setDefaults(d)
            applyPluginDefaults(d)
          } catch (err) {
            if (!ctx.signal.aborted) setDefaultsError(fmtErr(err))
          } finally {
            setDefaultsLoading(false)
          }
        }
        void loadDefaults()

        const saveDefault = async <K extends keyof AcpDefaultsInfo>(key: K, value: AcpDefaultsInfo[K]) => {
          const current = defaults()
          if (savingDefault() !== null || !current || current[key] === value) return
          setDefaultsError(null)
          setSavingDefault(() => key)
          try {
            const d = await getRpc().setDefaults({ [key]: value }, buildOpts(target?.directory))
            if (ctx.signal.aborted) return
            setDefaults(d)
            applyPluginDefaults(d)
            // An unused (warmed) chat follows the new defaults: refresh what the pill shows.
            const active = currentSessionTarget()
            if (active?.sessionID) {
              void fetchState(active.sessionID, activeProfileIdFromComposer(), active.directory, true)
            }
          } catch (err) {
            if (!ctx.signal.aborted) setDefaultsError(fmtErr(err))
          } finally {
            setSavingDefault(null)
          }
        }

        const handleRemove = async (profile: AcpProfileInfo) => {
          if (removingId()) return
          setError(null)
          setRemovingId(profile.id)
          try {
            const res = await getRpc().removeProfile(
              { profileId: profile.id },
              buildOpts(target?.directory),
            )
            setProfiles(res.profiles)
            clearPillUsage(profile.id)
            ctx.toast.show({
              title: `Removed ${profile.name}`,
              variant: "success",
            })
          } catch (err) {
            setError(fmtErr(err))
          } finally {
            setRemovingId(null)
          }
        }

        return (
          <ctx.ui.Dialog
            title="Manage Antigravity Profiles"
            description="Switch between or manage isolated Antigravity ACP profiles."
            size="normal"
          >
            <div class="agy-dialog-body">
              <Show when={error()}>
                {(msg) => (
                  <div role="alert" class="agy-alert" data-tone="danger">
                    <span class="agy-alert-body">{msg()}</span>
                  </div>
                )}
              </Show>

              <div class="agy-profile-list">
                <For each={profiles()}>
                  {(p) => (
                    <div class="agy-profile-row">
                      <div class="agy-profile-meta">
                        <div class="agy-profile-title">
                          <span>{p.name}</span>
                          <span class="agy-chip">
                            {p.runnerType === "wsl" ? `WSL2 · ${p.distro}` : "Native"}
                          </span>
                        </div>
                        <span class="agy-profile-sub">
                          {`${p.id} · ${p.modelCount} models`}
                        </span>
                      </div>
                      <div class="agy-profile-actions">
                        <ctx.ui.Button
                          size="small"
                          variant="neutral"
                          onClick={() => {
                            selectProfileInComposer(p.id)
                            handle.close()
                          }}
                        >
                          Use
                        </ctx.ui.Button>
                        <Show when={p.removable}>
                          <ctx.ui.Button
                            size="small"
                            variant="ghost"
                            busy={removingId() === p.id}
                            onClick={() => void handleRemove(p)}
                          >
                            Remove
                          </ctx.ui.Button>
                        </Show>
                      </div>
                    </div>
                  )}
                </For>
              </div>

              <div class="agy-settings">
                <span class="agy-settings-title">Settings</span>
                <Show when={defaultsError()}>
                  {(msg) => (
                    <div role="alert" class="agy-alert" data-tone="danger">
                      <span class="agy-alert-body">{msg()}</span>
                      <Show when={!defaults()}>
                        <ctx.ui.Button
                          size="small"
                          variant="neutral"
                          busy={defaultsLoading()}
                          onClick={() => void loadDefaults()}
                        >
                          Retry
                        </ctx.ui.Button>
                      </Show>
                    </div>
                  )}
                </Show>
                <Show
                  when={defaults()}
                  fallback={
                    <Show when={!defaultsError()}>
                      <ctx.ui.Loader size="small" />
                    </Show>
                  }
                >
                  {(d) => (
                    <>
                      <div class="agy-settings-group">
                        <div class="agy-settings-group-head">
                          <span class="agy-sec-title">Defaults for new chats</span>
                          <span class="agy-hint">All profiles. Existing chats keep their own settings.</span>
                        </div>
                        <div class="agy-switch-row">
                          <div class="agy-switch-text">
                            <span id={toolsLabelId} class="agy-switch-label">
                              OpenCode tools
                            </span>
                            <span id={toolsHintId} class="agy-hint">
                              {OPENCODE_TOOLS_EXPLANATION}
                            </span>
                          </div>
                          <AgySwitch
                            checked={d().codeModeEnabled}
                            busy={savingDefault() === "codeModeEnabled"}
                            disabled={savingDefault() !== null}
                            labelledBy={toolsLabelId}
                            describedBy={toolsHintId}
                            onToggle={() => void saveDefault("codeModeEnabled", !d().codeModeEnabled)}
                          />
                        </div>
                        <div class="agy-sec">
                          <span id={modeLabelId} class="agy-switch-label">
                            Approval mode
                          </span>
                          <div role="group" aria-labelledby={modeLabelId} class="agy-mode-grid agy-mode-grid-4">
                            <For each={MODE_OPTIONS}>
                              {(opt) => (
                                <button
                                  type="button"
                                  class="agy-seg-btn"
                                  aria-pressed={d().mode === opt.id}
                                  aria-describedby={modeHintId}
                                  title={opt.detail}
                                  disabled={savingDefault() !== null}
                                  onClick={() => void saveDefault("mode", opt.id)}
                                >
                                  <span>{opt.label}</span>
                                  <Show when={d().mode === opt.id}>
                                    <span class="agy-check-icon" aria-hidden="true">
                                      <ctx.ui.Icon name="check-small" size="small" />
                                    </span>
                                  </Show>
                                </button>
                              )}
                            </For>
                          </div>
                          <p id={modeHintId} class="agy-hint">
                            {DEFAULT_MODE_NOTE}
                          </p>
                        </div>
                      </div>
                      <div class="agy-switch-row">
                        <div class="agy-switch-text">
                          <span id={rememberLabelId} class="agy-switch-label">
                            Remember my last choice
                          </span>
                          <span id={rememberHintId} class="agy-hint">
                            {REMEMBER_LAST_EXPLANATION}
                          </span>
                        </div>
                        <AgySwitch
                          checked={d().rememberLast}
                          busy={savingDefault() === "rememberLast"}
                          disabled={savingDefault() !== null}
                          labelledBy={rememberLabelId}
                          describedBy={rememberHintId}
                          onToggle={() => void saveDefault("rememberLast", !d().rememberLast)}
                        />
                      </div>
                    </>
                  )}
                </Show>
              </div>

              <div class="agy-dialog-footer">
                <ctx.ui.Button
                  size="small"
                  variant="neutral"
                  onClick={() => {
                    handle.close()
                    openAddProfileDialog()
                  }}
                >
                  + Add profile
                </ctx.ui.Button>
                <ctx.ui.Button size="small" variant="contrast" onClick={() => handle.close()}>
                  Done
                </ctx.ui.Button>
              </div>
            </div>
          </ctx.ui.Dialog>
        )
      })
    }

    function AcpControlsPopover(input: ComposerPillMenuProps) {
      const uid = createUniqueId()
      const [modeSaving, setModeSaving] = createSignal<AcpMode | null>(null)
      const [codeModeSaving, setCodeModeSaving] = createSignal(false)
      const [reloading, setReloading] = createSignal(false)
      const [usage, setUsage] = createSignal<AcpUsageSummary | undefined>(undefined)
      const [usageLoading, setUsageLoading] = createSignal(false)
      const [actionError, setActionError] = createSignal<string | null>(null)
      const [now, setNow] = createSignal(Date.now())

      const sessionID = () => input.session.id
      const directory = () => input.session.directory
      const profileId = () => {
        const pid = input.screen.composer.model()?.providerID
        return isAgyProvider(pid) ? pid! : ACP_PROVIDER_ID
      }
      const profileInfo = () => profiles().find((p) => p.id === profileId())
      const state = () => getSessionSignal(stateKey(sessionID(), profileId()))[0]()
      const activityById = createMemo(() => {
        const items = getActivitySignal(stateKey(sessionID(), profileId()))[0]()?.items ?? []
        return new Map(items.map((item) => [item.id, item]))
      })
      const activityIds = () => [...activityById().keys()]
      const hasActivity = createMemo(() => activityById().size > 0)
      // agy's commands: switching OpenCode tools closes agy's session, which stops them all.
      const runningCommandCount = createMemo(() => [...activityById().values()].filter((i) => i.kind === "command").length)
      // Folded until opened; the elapsed clock ticks only while the open list shows anything.
      const [runningOpen, setRunningOpen] = createSignal(false)
      const ticking = createMemo(() => hasActivity() && runningOpen())
      const [activityNow, setActivityNow] = createSignal(Date.now())
      createEffect(() => {
        if (!ticking()) return
        setActivityNow(Date.now())
        const ticker = setInterval(() => setActivityNow(Date.now()), 1000)
        onCleanup(() => clearInterval(ticker))
      })

      /** The profile whose usage request is in flight (one per profile; a switch starts its own). */
      let loadingFor: string | undefined
      const loadUsage = async (force = false) => {
        // The profile this request is for: the composer may switch profiles before it returns.
        const requestedProfile = profileId()
        if (usageLoading() && loadingFor === requestedProfile) return
        loadingFor = requestedProfile
        setUsageLoading(true)
        try {
          const res = await getRpc().getUsage(
            { force, profileId: requestedProfile },
            buildOpts(directory()),
          )
          if (!ctx.signal.aborted) {
            setPillUsage(requestedProfile, res)
            if (profileId() !== requestedProfile) return
            setUsage(res)
            setNow(Date.now())
          }
        } catch (err) {
          if (!ctx.signal.aborted && profileId() === requestedProfile) {
            setUsage({ fetchedAt: Date.now(), groups: [], error: fmtErr(err) })
          }
        } finally {
          if (loadingFor === requestedProfile) {
            loadingFor = undefined
            setUsageLoading(false)
          }
        }
      }

      // Refresh live status & quota each time the popover opens or navigates to another session/profile
      createEffect(() => {
        const sid = sessionID()
        const pid = profileId()
        const dir = directory()
        untrack(() => {
          void fetchState(sid, pid, dir, true)
          void loadUsage(false)
          void refreshActivity(sid, pid, dir)
        })
      })

      // Live countdown ticker only while popover is open AND cooldown is active
      createEffect(() => {
        const until = state()?.cooldownUntil
        if (!until || until <= Date.now()) return
        setNow(Date.now())
        const id = setInterval(() => {
          const t = Date.now()
          setNow(t)
          if (t >= until) clearInterval(id)
        }, 1000)
        onCleanup(() => clearInterval(id))
      })

      const activeMode = (): AcpMode => state()?.mode ?? pluginDefaults().mode
      const codeModeEnabled = () => state()?.codeModeEnabled ?? pluginDefaults().codeModeEnabled
      /** A saved chat whose first state hasn't arrived: its controls wait for it. */
      const stateLoading = () => sessionID().length > 0 && state() === undefined
      const activeModeMeta = () => MODE_OPTIONS.find((m) => m.id === activeMode()) ?? MODE_OPTIONS[0]

      const cooldownSeconds = () => {
        const until = state()?.cooldownUntil
        if (!until) return 0
        const rem = until - now()
        return rem > 0 ? Math.ceil(rem / 1000) : 0
      }

      const dotState = () => {
        const st = state()
        if (st?.busy) return "busy"
        if (st?.starting) return "busy"
        if (cooldownSeconds() > 0) return "cooldown"
        if (st?.lastError) return "error"
        if (st?.connected) return "connected"
        return "idle"
      }

      const statusText = () => {
        const st = state()
        if (st?.busy) return "Running"
        if (st?.starting) return "Starting..."
        const secs = cooldownSeconds()
        if (secs > 0) return `Cooldown · ${secs}s`
        if (st?.lastError) return "Error"
        if (st?.connected) return "Connected"
        return "Standby"
      }

      const alertInfo = (): { readonly tone: "warning" | "danger"; readonly text: string } | undefined => {
        const localErr = actionError()
        if (localErr) return { tone: "danger", text: localErr }
        const secs = cooldownSeconds()
        const st = state()
        if (secs > 0) {
          return {
            tone: "warning",
            text: `Circuit breaker paused requests for ${secs}s after upstream API error${st?.lastError ? `: ${st.lastError}` : "."}`,
          }
        }
        if (st?.lastError) return { tone: "danger", text: st.lastError }
        return undefined
      }

      const bridgeBadgeText = () => {
        const st = state()
        if (!st) return pluginDefaults().codeModeEnabled ? "OpenCode tools" : "OpenCode tools off"
        if (st.codeModeEnabled) {
          return st.relayedToolCount > 0 ? `OpenCode tools (${st.relayedToolCount})` : "OpenCode tools"
        }
        return "OpenCode tools off"
      }

      const selectMode = async (mode: AcpMode) => {
        if (modeSaving() !== null || stateLoading() || activeMode() === mode) return
        const sid = sessionID()
        const pid = profileId()
        const dir = directory()
        setActionError(null)
        setModeSaving(mode)
        const gen = nextGen(stateKey(sid, pid))
        try {
          const next = await getRpc().setMode({ sessionID: sid, profileId: pid, mode }, buildOpts(dir))
          updateSessionState(sid, pid, next, gen)
          if (pluginDefaults().rememberLast) void refreshPluginDefaults(dir)
        } catch (err) {
          setActionError(fmtErr(err))
        } finally {
          setModeSaving(null)
        }
      }

      const selectCodeMode = async (nextCodeMode: boolean) => {
        if (codeModeSaving() || stateLoading() || codeModeEnabled() === nextCodeMode) return
        const sid = sessionID()
        const pid = profileId()
        const dir = directory()
        setActionError(null)
        setCodeModeSaving(true)
        const gen = nextGen(stateKey(sid, pid))
        try {
          const next = await getRpc().setCodeMode(
            { sessionID: sid, profileId: pid, codeModeEnabled: nextCodeMode },
            buildOpts(dir),
          )
          updateSessionState(sid, pid, next, gen)
          if (pluginDefaults().rememberLast) void refreshPluginDefaults(dir)
          const stopped = stoppedCommandsText(next.stoppedCommands)
          ctx.toast.show({
            title: nextCodeMode ? "OpenCode tools on" : "OpenCode tools off",
            description:
              (nextCodeMode
                ? "OpenCode subagents, execute, web tools and MCP are relayed to agy. This chat continues in a fresh agy session with a text handoff of the conversation."
                : "agy keeps only its own tools (questions still work). This chat continues in a fresh agy session with a text handoff of the conversation.") +
              (stopped ? ` ${stopped}` : ""),
            variant: stopped ? "default" : "success",
            ...(stopped ? { duration: 10_000 } : {}),
          })
        } catch (err) {
          setActionError(fmtErr(err))
        } finally {
          setCodeModeSaving(false)
        }
      }

      const handleStopCommand = async (id: string) => {
        setActionError(null)
        try {
          const res = await getRpc().stopCommand({ sessionID: sessionID(), profileId: profileId(), id }, buildOpts(directory()))
          ctx.toast.show(
            res.asked
              ? {
                  title: "Asked Antigravity to stop this command",
                  description: "Not guaranteed: agy stops it with its own task tool. The row goes away once the command ends.",
                  variant: "default",
                }
              : {
                  title: "Antigravity can't be asked right now",
                  description: "The command may have ended, or agy is between steps. Try again in a moment.",
                  variant: "error",
                },
          )
        } catch (err) {
          setActionError(fmtErr(err))
        }
      }

      const handleReloadModels = async () => {
        if (reloading()) return
        const sid = sessionID()
        const pid = profileId()
        const dir = directory()
        setActionError(null)
        setReloading(true)
        try {
          const res = await getRpc().reloadModels({ profileId: pid }, buildOpts(dir))
          void fetchState(sid, pid, dir, true)
          ctx.toast.show({
            title: "Antigravity models refreshed",
            description: `${res.modelCount} models available`,
            variant: "success",
          })
        } catch (err) {
          setActionError(fmtErr(err))
        } finally {
          setReloading(false)
        }
      }

      const modeHeadingId = `${uid}-mode`
      const modeHintId = `${uid}-mode-hint`
      const bridgeHeadingId = `${uid}-bridge`
      const bridgeHintId = `${uid}-bridge-hint`

      return (
        <div class="agy-pop">
          <div class="agy-status">
            <div class="agy-status-main">
              <span class="agy-dot" data-state={dotState()} aria-hidden="true" />
              <span class="agy-status-text">
                {profileInfo()?.runnerType === "wsl"
                  ? `${profileInfo()!.name} · ${statusText()}`
                  : statusText()}
              </span>
            </div>
            <div class="agy-meta-chips">
              <Show when={profileInfo()?.runnerType === "wsl"}>
                <span class="agy-chip">{`WSL2 · ${profileInfo()!.distro}`}</span>
              </Show>
              <span class="agy-chip">{bridgeBadgeText()}</span>
            </div>
          </div>

          <Show when={alertInfo()}>
            {(info) => (
              <div role="alert" class="agy-alert" data-tone={info().tone} title={info().text}>
                <span class="agy-alert-icon" aria-hidden="true">
                  <ctx.ui.Icon
                    name={info().tone === "warning" ? "warning" : "circle-exclamation"}
                    size="small"
                  />
                </span>
                <span class="agy-alert-body">{info().text}</span>
              </div>
            )}
          </Show>

          <Show when={hasActivity()}>
            <section class="agy-sec" aria-labelledby={`${uid}-running`}>
              <button
                type="button"
                class="agy-sec-head agy-sec-toggle"
                aria-expanded={runningOpen()}
                onClick={() => setRunningOpen(!runningOpen())}
              >
                <span id={`${uid}-running`} class="agy-sec-title">
                  <span class="agy-caret" data-open={runningOpen()} aria-hidden="true">▸</span> Running now
                </span>
                <span class="agy-sec-title">
                  {activityById().size} {activityById().size === 1 ? "agent" : "agents"}
                </span>
              </button>
              <Show when={runningOpen()}>
              <For each={activityIds()}>
                {(id) => {
                  const item = () => activityById().get(id)
                  return (
                    <div class="agy-activity-row">
                      <span class="agy-activity-label" title={item()?.description || item()?.label}>{item()?.label}</span>
                      <span class="agy-activity-stats">
                        {formatActivityElapsed(activityNow() - (item()?.startedAt ?? activityNow()))}
                        {/* Estimates: agy doesn't say which subagent an inner call belongs to (and may send none). */}
                        {(item()?.toolCount ?? 0) > 0 ? ` · ~${item()?.toolCount} ${item()?.toolCount === 1 ? "tool" : "tools"}` : ""}
                      </span>
                      <Show when={item()?.lastAction}>
                        {(action) => <span class="agy-activity-action" title={action()}>{action()}</span>}
                      </Show>
                      <Show when={item()?.kind === "command"}>
                        <button
                          type="button"
                          class="agy-usage-refresh agy-activity-stop"
                          title="Ask Antigravity to stop this command (not guaranteed); its other commands keep running"
                          onClick={() => void handleStopCommand(id)}
                        >
                          Stop
                        </button>
                      </Show>
                    </div>
                  )
                }}
              </For>
              </Show>
            </section>
          </Show>

          <div class="agy-sec">
            <div class="agy-sec-head">
              <span id={modeHeadingId} class="agy-sec-title">
                Approval mode
              </span>
            </div>
            <div role="group" aria-labelledby={modeHeadingId} class="agy-mode-grid">
              <For each={MODE_OPTIONS}>
                {(opt) => {
                  const selected = () => activeMode() === opt.id
                  const saving = () => modeSaving() === opt.id
                  return (
                    <button
                      type="button"
                      class="agy-seg-btn"
                      aria-pressed={selected()}
                      aria-describedby={modeHintId}
                      disabled={modeSaving() !== null || stateLoading()}
                      onClick={() => void selectMode(opt.id)}
                    >
                      <span>{opt.label}</span>
                      <Show
                        when={!saving()}
                        fallback={<ctx.ui.Loader size="small" />}
                      >
                        <Show when={selected()}>
                          <span class="agy-check-icon" aria-hidden="true">
                            <ctx.ui.Icon name="check-small" size="small" />
                          </span>
                        </Show>
                      </Show>
                    </button>
                  )
                }}
              </For>
            </div>
            <p id={modeHintId} class="agy-hint">
              {activeModeMeta().detail}
            </p>
          </div>

          <div class="agy-sec">
            <div class="agy-switch-row">
              <div class="agy-switch-text">
                <span id={bridgeHeadingId} class="agy-switch-label">
                  {codeModeEnabled() && (state()?.relayedToolCount ?? 0) > 0
                    ? `OpenCode tools (${state()!.relayedToolCount})`
                    : "OpenCode tools"}
                </span>
                <span id={bridgeHintId} class="agy-hint">
                  {OPENCODE_TOOLS_HINT}
                </span>
                <Show when={runningCommandCount() > 0}>
                  <span class="agy-hint agy-hint-warn" role="note">
                    {`Switching stops the ${runningCommandCount() === 1 ? "command" : `${runningCommandCount()} commands`} Antigravity is running (see Running now).`}
                  </span>
                </Show>
              </div>
              <AgySwitch
                checked={codeModeEnabled()}
                busy={codeModeSaving()}
                disabled={stateLoading()}
                labelledBy={bridgeHeadingId}
                describedBy={bridgeHintId}
                onToggle={() => void selectCodeMode(!codeModeEnabled())}
              />
            </div>
          </div>

          <div class="agy-sec">
            <div class="agy-sec-head">
              <span class="agy-sec-title">Quota &amp; resets</span>
              <button
                type="button"
                class="agy-usage-refresh"
                disabled={usageLoading()}
                onClick={() => void loadUsage(true)}
              >
                <Show when={usageLoading()} fallback={<ctx.ui.Icon name="refresh" size="small" />}>
                  <ctx.ui.Loader size="small" />
                </Show>
                <span>Refresh</span>
              </button>
            </div>
            <div class="agy-usage-card">
              <Show
                when={usage()}
                fallback={
                  <p class="agy-hint">
                    {usageLoading() ? "Loading quota..." : "Click Refresh to load quota."}
                  </p>
                }
              >
                {(u) => (
                  <Show
                    when={!u().error && u().groups.length > 0}
                    fallback={<p class="agy-hint">{u().error ?? "No quota data available."}</p>}
                  >
                    <For each={u().groups}>
                      {(group) => (
                        <div class="agy-usage-group">
                          <span class="agy-usage-group-title" title={group.description}>
                            {group.name}
                          </span>
                          <For each={group.buckets}>
                            {(bucket) => {
                              // Usage, like the pill's circle: the bar fills as the limit is used.
                              const pct = bucketUsedPercent(bucket)
                              const tone = usedBarTone(pct)
                              const resetText = () => fmtResetLabel(bucket.resetTime, now())
                              return (
                                <div class="agy-usage-bucket" title={bucket.description}>
                                  <div class="agy-usage-row">
                                    <span class="agy-usage-label">
                                      {fmtBucketWindow(bucket.window, bucket.name)}
                                      <span class="agy-usage-pct">{`${pct}% used`}</span>
                                    </span>
                                    <span class="agy-usage-reset">{resetText()}</span>
                                  </div>
                                  <div class="agy-usage-track">
                                    <div
                                      class="agy-usage-fill"
                                      data-tone={tone}
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                </div>
                              )
                            }}
                          </For>
                        </div>
                      )}
                    </For>
                  </Show>
                )}
              </Show>
            </div>
          </div>

          <div class="agy-actions">
            <ctx.ui.Button
              size="small"
              variant="neutral"
              icon="refresh"
              busy={reloading()}
              class="agy-action-btn"
              onClick={() => void handleReloadModels()}
            >
              {`Models (${state()?.modelCount ?? 9})`}
            </ctx.ui.Button>
          </div>

          <div class="agy-actions-row">
            <ctx.ui.Button
              size="small"
              variant="neutral"
              icon="plus"
              onClick={() => openAddProfileDialog()}
            >
              Add profile
            </ctx.ui.Button>
            <ctx.ui.Button
              size="small"
              variant="neutral"
              onClick={() => openManageProfilesDialog()}
            >
              Manage
            </ctx.ui.Button>
          </div>
        </div>
      )
    }

    ctx.add(ComposerPill, {
      id: "controls",
      order: 1000,
      show(input): ComposerPillView | undefined {
        const model = input.screen.composer.model()
        if (!isAgyProvider(model?.providerID)) return undefined

        const profileId = model!.providerID
        const sessionID = input.session.id
        const directory = input.session.directory
        const key = stateKey(sessionID, profileId)
        const [readState] = untrack(() => getSessionSignal(key))
        scheduleInitialFetch(sessionID, profileId, directory)
        untrack(() => warmAcpSession(sessionID, profileId, directory))

        const state = readState()
        const activeMode: AcpMode = state?.mode ?? pluginDefaults().mode
        const cooldownActive = Boolean(state?.cooldownUntil && state.cooldownUntil > Date.now())

        if (state?.starting) {
          untrack(() => scheduleStartingPoll(sessionID, profileId, directory))
        }

        const [readActivity] = untrack(() => getActivitySignal(key))
        if (sessionID && !activityRequested.has(key)) {
          untrack(() => void refreshActivity(sessionID, profileId, directory))
        }
        const count = readActivity()?.items.length ?? 0
        const label = count ? `${count} ${count === 1 ? "agent" : "agents"} · ${MODE_LABELS[activeMode]}` : MODE_LABELS[activeMode]
        const icons = ctx.icons as Readonly<Record<string, NonNullable<ComposerPillView["icon"]>>>
        let tone: ComposerPillTone | undefined
        let status = "Standby"
        if (state?.busy) {
          tone = "success"
          status = "Running"
        } else if (state?.starting) {
          status = "Starting..."
        } else if (cooldownActive) {
          tone = "warning"
          status = "Cooldown"
        } else if (state?.lastError) {
          tone = "danger"
          status = "Error"
        } else if (state?.connected) {
          tone = "success"
          status = "Connected"
        }

        const profileName =
          profiles().find((p) => p.id === profileId)?.name ?? "Antigravity ACP"
        const baseTitle = `${profileName} - ${status}${count ? ` · ${count} ${count === 1 ? "agent" : "agents"}` : ""}`

        // Quota: load once here; the server pushes fresh numbers after each finished turn.
        if (!pillUsageRequested.has(profileId)) {
          pillUsageRequested.add(profileId)
          untrack(() => refreshPillUsage(profileId, directory))
        }

        // Quota circle: the composer model's quota group, its most-used limit; yellow from 75%,
        // red from 90%, and the percent in the label from 75% ("82% · Auto").
        const [readUsage] = untrack(() => getPillUsageSignal(profileId))
        const usage = readUsage()
        const group = usage ? quotaGroupForModel(usage.groups, model?.modelID) : undefined
        const buckets = group ? group.buckets : (usage?.groups ?? []).flatMap((g) => g.buckets)
        if (buckets.length === 0) {
          return { icon: count ? icons.activity0 : "brain", label, title: baseTitle, tone }
        }
        const percent = Math.max(...buckets.map(bucketUsedPercent))
        const step = Math.min(100, Math.max(0, Math.round(percent / QUOTA_STEP) * QUOTA_STEP))
        const quotaTone: ComposerPillTone | undefined = percent >= 90 ? "danger" : percent >= 75 ? "warning" : undefined
        return {
          icon: icons[`${count ? "activity" : "quota"}${step}`] ?? "brain",
          label: percent >= 75 ? `${percent}% · ${label}` : label,
          title: `${baseTitle}${group ? ` (${group.name})` : ""}`,
          tone: quotaTone ?? tone,
        }
      },
      menu: (input) => AcpControlsPopover(input),
    })

    ctx.add(
      Command,
      (): Command => ({
        id: "add-profile",
        title: "Antigravity ACP: Add Profile",
        description: "Add a second isolated Antigravity account via WSL2 (Windows)",
        keywords: "antigravity agy profile wsl account add new setup",
        section: "model",
        slash: { name: "agy-add-profile", arguments: true },
        run: (input) => {
          const rawArg = typeof input === "string" ? input : undefined
          openAddProfileDialog(rawArg)
        },
      }),
    )

    ctx.add(
      Command,
      (): Command => ({
        id: "profiles",
        title: "Antigravity ACP: Manage Profiles",
        description: "View, switch, or remove Antigravity ACP profiles",
        keywords: "antigravity agy profiles accounts manage wsl remove",
        section: "model",
        slash: { name: "agy-profiles" },
        run: () => {
          openManageProfilesDialog()
        },
      }),
    )

    ctx.add(
      Command,
      (): Command => ({
        id: "reset",
        title: "Antigravity ACP: Reset Session",
        section: "session",
        slash: { name: "agy-reset" },
        run: async () => {
          const target = currentSessionTarget()
          if (!target) return
          const pid = activeProfileIdFromComposer()
          const gen = nextGen(stateKey(target.sessionID, pid))
          const next = await getRpc().resetSession(
            { sessionID: target.sessionID, profileId: pid },
            buildOpts(target.directory),
          )
          updateSessionState(target.sessionID, pid, next, gen)
          const stopped = stoppedCommandsText(next.stoppedCommands)
          ctx.toast.show(
            stopped
              ? { title: "Antigravity ACP session reset", description: stopped, variant: "default", duration: 10_000 }
              : { title: "Antigravity ACP session reset", variant: "success" },
          )
        },
      }),
    )

    ctx.add(
      Command,
      (): Command => ({
        id: "reload",
        title: "Antigravity ACP: Refresh Models",
        section: "model",
        slash: { name: "agy-refresh-models" },
        run: async () => {
          const target = currentSessionTarget()
          const pid = activeProfileIdFromComposer()
          const loadingToast = ctx.toast.show({ title: "Refreshing Antigravity models...", variant: "loading", persistent: true })
          try {
            const { profiles } = await getRpc().refreshModels({}, buildOpts(target?.directory))
            if (target) void fetchState(target.sessionID, pid, target.directory, true)
            ctx.toast.show({
              title: profiles.some((p) => !p.updated) ? "Some Antigravity models weren't refreshed" : "Antigravity models refreshed",
              description: fmtModelsToastBody(profiles),
              variant: "default",
              duration: 10_000,
            })
          } catch (err) {
            ctx.toast.show({ title: "Couldn't refresh the models", description: fmtErr(err), variant: "error" })
          } finally {
            loadingToast.dismiss()
          }
        },
      }),
    )

    ctx.add(
      Command,
      (): Command => ({
        id: "usage",
        title: "Antigravity ACP: Show Quota & Resets",
        section: "session",
        slash: { name: "agy-usage" },
        run: async () => {
          const target = currentSessionTarget()
          const pid = activeProfileIdFromComposer()
          const summary = await getRpc().getUsage(
            { force: true, profileId: pid },
            buildOpts(target?.directory),
          )
          ctx.toast.show({
            title: summary.error ? "Antigravity quota error" : "Antigravity Quota & Resets",
            description: fmtUsageToastBody(summary, Date.now()),
            variant: summary.error ? "error" : "default",
            duration: 10_000,
          })
        },
      }),
    )

    return () => {
      signals.clear()
      loaded.clear()
      inFlight.clear()
      failedAt.clear()
      warmGate.clear()
      requestGen.clear()
      appliedGen.clear()
      fetchStatePromises.clear()
      for (const t of startingPollTimers.values()) clearTimeout(t)
      startingPollTimers.clear()
      startingPollAttempts.clear()
    }
  },
})
