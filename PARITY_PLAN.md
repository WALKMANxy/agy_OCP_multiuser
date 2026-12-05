# Parity plan: native sessions, subagents and quota (agy ⇄ claude_OCP_multiuser)

Status (5 Dec 2026): steps 1 to 6 are **done**, merged on `dev` and verified live (see HANDOFF.md). Code Mode on WSL later moved from the WSL network to a stdio bridge (no firewall rule).

## Ground rules

- OpenCode loads this plugin live from this folder. Editing `src/`, `package.json` or rebuilding `dist/` reloads the plugin and tears down running Antigravity turns. Work in a separate worktree (for example `D:\coding\opencode-antigravity-acp_471-wt\parity`, branch `feat/parity` from `dev`). Merge into this checkout only when tests pass and no Antigravity sessions are running.
- Commits use the user's git identity, with no co-author or "Generated with" lines. Make one logical change per commit, and don't push without asking.
- Checks: `npx tsc --noEmit`, `npm run build`, `bun test`. If `bun` isn't on PATH, use a copy of `~\.bun\bin\bunx.exe` renamed to `bun.exe`. Nine tests are POSIX-only and skip on Windows; run the suite on WSL too.
- Each step lists how to verify it live. The live checks use a throwaway OpenCode subagent session per profile (native and WSL) and read the stored messages through `opencode-cli api get /api/session/<id>/message`.

## Evidence collected (4 Dec 2026, read-only)

| Finding | Evidence |
| --- | --- |
| The WSL profile loses its ownership marker | Stored messages: native profile parts carry `native={"acp":true}`; WSL profile (`antigravity-acp-antigravity-2-wsl`) messages and parts have `native=null`. Every profile writes metadata under the fixed key `ACP_PROVIDER_ID = "antigravity-acp"` (`src/history-sanitizer.ts:7`), and OpenCode keeps only the key that equals the turn's provider ID. |
| As a result, WSL resets the session every turn | `hasUnseenNonAcpAssistantHistory` (`src/history-sanitizer.ts:545`) treats an assistant turn without the marker as another model's turn, so `session-bridge.ts:2815` calls `softResetForHandoff` and opens a fresh agy session with a plain-text history. |
| No Code Mode on WSL | `session-bridge.ts:481`: `defaultCodeMode = runner.type !== "wsl"`. The `context` hook then gives WSL sessions only OpenCode's `question` tool, so they have no `subagent` or `execute`. The relay listens on Windows `127.0.0.1` (`src/mcp-relay.ts:95`, `:138`). |
| The context size is probably inflated | `buildUsage` (`session-bridge.ts:305`) prefers `promptResult.usage` over `usage_update.used`. Native-profile turns recorded 52k → 362k → 375k cache reads, which looks like a per-turn total of all model calls rather than the context size. |
| Request kinds are ignored | `src/index.ts:258` sets `x-opencode-request-kind`, and nothing reads it. |
| A compaction can force a handoff | `sanitizeForAcpModel` (`src/history-sanitizer.ts:145`) converts compaction parts to text without the ACP marker, so the next turn sees them as another model's turn and resets the session. |
| Non-image attachments become placeholders | `src/history-sanitizer.ts:437` (`[Attached file: …]`). `acp-client.ts` does not read the agent's `promptCapabilities`. |
| Unmapped tools show as raw cards | `src/native-tool-map.ts` falls back to `acp_<name>` with the raw input; nothing shows progress inside agy's own subagents. |

## Step 1: mark turns per profile (fixes WSL resets)

1. Make the marker key the runtime's provider ID. Pass `providerID` from `index.ts` into the bridge and the sanitizer, instead of importing the `ACP_PROVIDER_ID` constant. Covers:
   - every `providerMetadata: { [ACP_PROVIDER_ID]: … }` in `session-bridge.ts`
   - `hasAcpMarker`, `isLocalStatusMessage` and `hasUnseenNonAcpAssistantHistory`
   - the providerExecuted flattening in `history-sanitizer.ts`
   - `buildDescriptors` (`toolName === ACP_PROVIDER_ID`)
2. Ownership check for the current profile: only that profile's own key counts as "ours". The other Antigravity profile then counts as foreign, so switching between the native and WSL profiles in one thread triggers a correct handoff.
3. `sanitizeForNonAcpModel` (used for other models) must recognise all Antigravity profile IDs. Pass the set of runtime IDs, as the Claude plugin's `flattenClaudeToolPartsForForeignModel` does.
4. Backward compatibility: threads recorded before this fix carry the old `antigravity-acp` key on native-profile turns. The native profile's ID is `antigravity-acp`, so those still match. Old WSL turns have no marker at all and keep forcing one handoff; that's acceptable, and the fix applies from the next turn.
5. Tests:
   - per-profile marker on every emitted part
   - the WSL profile recognises its own turns (no handoff)
   - a native ⇄ WSL switch in one thread triggers a handoff
   - non-Antigravity flattening covers both profiles
   - legacy `antigravity-acp` markers are still recognised by the native profile
6. Live check: two follow-ups in one WSL session. Stored messages must carry `native={"acp":true}`, the agy session must not reset (no `softResetForHandoff`; the second turn remembers a detail from the first), and the cache reads should grow steadily.

## Step 2: Code Mode on by default for WSL (real OpenCode subagents)

1. Make the relay reachable from WSL:
   - With WSL2 mirrored networking, `127.0.0.1` from WSL reaches Windows. The multi-harness notes say Windows localhost ports are reachable from this distro.
   - With NAT networking it isn't. In that case bind the relay to the WSL virtual adapter's Windows address (or to `0.0.0.0` behind a per-session token check, which the relay URL already carries per session) and hand WSL the host IP from `/etc/resolv.conf` or `ip route`.
   - Decide this after the probe below.
2. Startup probe: when a WSL runtime starts, run `wsl.exe -d <distro> -- curl -s -m 3 <relayUrl>/health`, adding a `/health` route if needed. If it succeeds, the default is Code Mode on. If it fails, fall back to Pure ACP and show a one-line reason in the popover.
3. Change `defaultCodeMode` to `probeResult.ok`, regardless of runner type. Keep the per-session toggle.
4. Tests: default Code Mode is on for WSL when the probe succeeds and off with a reason when it fails; relay descriptors include `subagent` and `execute` for WSL.
5. Live check: a WSL session calls `subagent`, and a child session appears in OpenCode's subagent list. Also try `subagent` with `model: "openai/gpt-6.2-sol"`, which confirms the multi-harness note about Antigravity not reaching other models is out of date. Update that note afterwards.

## Step 3: real context size, and auto-compact at 500k

1. Context size: in `buildUsage`, use `usage_update.used` (`s.lastContextUsed`) as `inputTokens.total` whenever it is known.
   - Keep `promptResult.usage` for output and reasoning tokens, and for the cache split scaled to the context size.
   - Confirm first with one tool-heavy turn (`ANTIGRAVITY_ACP_DEBUG_TOOLS=1`, or a temporary log of both numbers): if `promptResult.usage.inputTokens` is much larger than `used`, it is a turn total.
2. Auto-compact at 500k:
   - **Investigate first:** does `agy acp` compact its own session, and is there a setting, environment variable or flag for the threshold? Check `agy --help`, the agy settings files and ACP `initialize` capabilities.
   - **If agy has a threshold setting:** set it to 500k per profile (the native environment and the WSL environment), and keep OpenCode's compaction from duplicating it (Step 4, compaction answered locally).
   - **If agy doesn't compact by itself:** compact in the plugin. When `used` reaches 500k at the end of a turn, mark the session `compactPending`. On the next turn:
     1. Ask the current agy session for a dense continuation summary: goals, decisions, files touched, open tasks.
     2. Start a fresh agy session on the same process, seeded with that summary plus the new user message, as a text handoff with a `[Compacted context]` header.
     3. Show a short progress line, for example "Context compacted at 500k".
   - In both cases, OpenCode's own compaction should not fire first. Keep the declared `limit.context` at 1M (`index.ts:54`) and report the real context size, so OpenCode only compacts near 1M, well after our 500k.
   - Make the threshold configurable per profile (`autoCompactWindow`, default 500_000), as in the Claude plugin's registry.
3. Tests: `buildUsage` prefers `used`; `compactPending` triggers summary then fresh session; the threshold is configurable.
4. Live check: OpenCode's recorded input for a tool-heavy turn is close to `used`. Force compaction with a lowered threshold in a test session and confirm the summary handoff and that the session continues correctly.

## Step 4: OpenCode request kinds, and keeping compaction from dropping the session

1. Read `x-opencode-request-kind` in `doStream`:
   - `compaction`: answer locally with a plain-text digest of recent turns (reuse `buildCreateWithHandoffBlocks`' history builder), marked as this profile's own (`{ [providerID]: { acp: true, compactionDigest: true } }`). Never send it to agy. Agy's context is managed by Step 3.
   - `title`: already derived locally by the `title` hook. If a request still arrives, return the derived title locally.
   - `generate`: run in a separate, non-persisted agy session (`session/new`, not stored, closed afterwards). It must never interrupt or enter the thread's session.
2. In `sanitizeForAcpModel`, mark converted compaction parts with this profile's marker so `hasUnseenNonAcpAssistantHistory` never treats them as foreign. This needs `providerID` from Step 1.
3. Tests: compaction answered locally with no ACP call; `generate` uses a separate session and leaves the thread's session and its active turn alone; a compaction part doesn't count as foreign history.
4. Live check: trigger `/compact` in an Antigravity thread. The agy session ID stays the same, and the next turn still remembers earlier details.

## Step 5: non-image attachments

1. At `initialize`, read the agent's `promptCapabilities` (`image`, `audio`, `embeddedContext`) and store them on the process.
2. If `embeddedContext` is supported, send text-like files (`text/*`, JSON, CSV, Markdown, source code) as ACP `resource` blocks (`{ type: "resource", resource: { uri, mimeType, text } }`) and binaries as `blob`.
3. Otherwise, or for large or binary files such as PDFs, save to `<tmpdir>/agy-acp-attachments/<session>/<sha256-12>-<name>` and add a text block with the path. For WSL runners, translate the path with the existing Windows-to-WSL helper in `profiles.ts` (`D:\…` → `/mnt/d/…`).
4. Keep images as `image` blocks (already working).
5. Tests: capability parsing; a resource block when supported; the path fallback, including WSL translation; the content-addressed file name.
6. Live check: attach a small text file and a PDF in both profiles and ask for their contents.

## Step 6: agy's own subagents and unmapped tools

1. Discovery run: set `ANTIGRAVITY_ACP_DEBUG_TOOLS=1` and ask agy to use its own subagent or browser-agent features. Record:
   - tool names and kinds
   - whether nested `tool_call` / `tool_call_update` updates arrive while a subagent runs, and how they reference it (for example a parent ID in `_meta`)
   - `title` and `content` updates
2. Based on the findings:
   - **Nested updates exist:** show them as short progress lines, as the Claude plugin does (`▸ Subagent … started`, `[name] Tool: summary`, `✓ … completed`), queued while a text block streams. Don't emit nested tool cards.
   - **Only the parent call is visible:** stream its `tool_call_update` `content` or `title` changes as progress lines, and map it to a readable card such as `agent: <description>` instead of `acp_<name>`.
3. Extend `native-tool-map.ts` for any agy tools seen in the run (browser actions, MCP calls) so they get readable cards.
4. Tests: fixture-based, from the recorded run (with secrets redacted).

## Order and size

1. Step 1, small to medium, highest value: it fixes WSL context loss on every turn.
2. Step 4, small.
3. Step 2, medium. The networking decision depends on the probe.
4. Step 3, medium. The investigation decides which branch.
5. Step 5, small to medium.
6. Step 6, investigation first.

Steps 1 and 4 can ship together; the others are independent.
