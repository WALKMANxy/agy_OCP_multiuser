# Handoff — `agy_OCP_multiuser` (`dev` branch)

## 1. Current State

Fork of **[system1970/opencode-antigravity-acp](https://github.com/system1970/opencode-antigravity-acp)** (upstream README preserved in [`original_readme.md`](./original_readme.md)) that runs Google Antigravity (`agy acp`) natively inside OpenCode 2, with concurrent profiles (native Windows plus WSL2), Windows fixes, live Quota & Resets, and parity with the Claude multiuser plugin for sessions, compaction, tools and subagents.

### Earlier fork work (on top of upstream `v0.2.2`)
- Windows: `windowsHide: true` for every spawn; `%LOCALAPPDATA%\agy\bin\agy.exe` fallback in `resolveAgyBinary`; opt-in tool diagnostics (`ANTIGRAVITY_ACP_DEBUG_TOOLS=1`) working on `win32`.
- Upstream PRs #6 (late/queued relay calls rejected after a prompt settles), #7 (native tool cards, preamble, redacted tool log), #8 (Linux `flock` conversation lock).
- Compact composer pill, live **Quota & resets** card and `/agy-usage`.
- Multi-profile support via WSL2 (`/agy-add-profile`, `/agy-profiles`), profiles in `~/.config/opencode/antigravity-acp-profiles.json`.

### Parity work (Dec 2026, see `PARITY_PLAN.md`)
- **Per-profile turn markers.** Each profile marks its turns under its own provider ID (OpenCode stores provider metadata only under the turn's provider ID). WSL turns used to be stored without a marker and forced a fresh agy session on every turn; now the live agy session is resumed. Switching between Antigravity profiles in one thread is a proper handoff.
- **OpenCode request kinds.** Compaction is answered in the `compaction` hook with a summary in OpenCode's required section template (no model call; agy keeps the full context in its own session). A checkpoint is marked as the profile's own only when agy had seen everything compacted; a foreign or unanswered checkpoint forces one text handoff, decided per request (annotation carried in the request's own prompt), retried until a real turn succeeds, with the checkpoint pinned in the handoff text. Titles are answered locally; `generate` runs in a throwaway read-only session (parent directory, `plan` mode, no storage) deleted afterwards.
- **Tool parts for other models.** agy's own tool cards use an `agy_` ID prefix so they can be recognised and flattened to text when another provider continues the thread (OpenCode strips provider metadata on a provider switch).
- **Code Mode on WSL by default, without network access.** The relay listens only on Windows loopback. WSL agy gets a stdio MCP server instead of a URL: Windows PowerShell started through WSL interop (`src/wsl-stdio-bridge.ts`), which forwards each JSON-RPC line to the relay (concurrently; `notifications/cancelled` aborts the request, and the relay then aborts the tool) and writes the reply back as one line. The token is passed in the environment (forwarded through `WSLENV`), never on a command line; ids are read with .NET's streaming JSON reader. Per-session revocable tokens (constant-time compare, re-checked before dispatch), dispatch only for advertised tools while in Code Mode, Host check, 8 MB body cap, timeouts. The readiness check runs the same PowerShell through interop (cached 10 minutes); if interop is unavailable the session falls back to Pure ACP and the reason stays visible. No firewall rule is needed.
- **Usage and compaction.** Each turn reports agy's real context size (`usage_update`), not the sum of every model call in the turn. agy compacts its own conversation at 500k tokens (`AGY_CLI_AUTO_COMPACT_OVERRIDE`, per-profile `autoCompactWindow`, forwarded into WSL through `WSLENV`; a value set by the user wins).
- **Attachments.** agy advertises `embeddedContext`: text-like files up to 1 MB are embedded as ACP resources; PDFs and other files are saved under `<temp>/agy-acp-attachments/<session>/` and passed by path (`/mnt/...` for WSL). Models declare `pdf` input so OpenCode passes PDFs through.
- **agy's own subagents.** `invoke_subagent` shows as an `agy_subagent` card plus progress lines (`▸ Subagent … started`, `[role] tool: …`, `✓ … completed`); tool calls inside a subagent (IDs `<conversation>:call_…`) become progress lines instead of top-level cards.
- **Quota circle.** The pill's icon is a circle (plugin-declared SVG icons in 5% steps) that fills with the composer model's quota group (Gemini, or Claude and GPT), its most-used limit: neutral below 75%, yellow from 75%, red from 90%, and the percent in the label from 75% (`82% · Auto`). After each finished turn the server refreshes `agy /usage` through its 60s cache and pushes it to the GUI (`usageChanged` RPC event); the popover's quota bars show percent used with the same colors.

### Verification (Windows 11, OpenCode 2.4.4, agy 1.5.24)
- `npx tsc --noEmit`: 0 errors. `bun test`: **188 pass, 9 skip (POSIX-only), 0 fail** across 13 files (including an end-to-end run of the PowerShell stdio bridge against a real relay).
- Live on the WSL profile: one agy session reused across turns and across a `/compact` (conversation count unchanged); compaction accepted without a model call; Code Mode relay reachable and `mcp_oc_subagent` creating a real OpenCode `explore` child session; `AGY_CLI_AUTO_COMPACT_OVERRIDE=500000` in every agy process inside WSL; embedded text file and PDF-by-path both read by agy; `agy_subagent` card and progress lines stored.
- Live after the stdio bridge (5 Dec 2026), with the old WSL firewall rule disabled: agy in Ubuntu called OpenCode's `execute` through the bridge (`return 6 * 7` -> `42`), Code Mode stayed on.
- Each step was reviewed adversarially (several rounds) before merging.

---

## 2. Notes and Known Limitations

- **No firewall rule for Code Mode on WSL.** Earlier builds bound the relay on the WSL adapter and needed an inbound Windows Firewall rule; the stdio bridge replaced that. A rule created for those builds ("OpenCode tool relay (WSL only)") can be removed.
- OpenCode does not give subagent sessions the `subagent` tool, so only top-level Antigravity sessions can start OpenCode subagents.
- Switching models within one profile is still treated as a handoff (OpenCode strips provider metadata when the model ID changes).
- agy's research subagents run sandboxed and may not reach `/mnt/...` paths; agy's sandbox can also make the first shell call fail and retry (two cards for one command).
- Pre-existing, unchanged: the Linux conversation lock is not scoped per profile; an RPC call with a removed profile's ID falls back to the native profile.

---

## 3. Install & Usage Instructions

### Prerequisites
- **OpenCode 2** (v2.4+)
- **Antigravity CLI** (`agy`) installed and authenticated (`agy auth login`); for WSL profiles also inside the distro (`agy acp --login`)
- **Node.js 20+** (for building) and **Bun** (for running `bun test`)

### Install Locally in OpenCode 2
1. Clone the fork and switch to `dev`:
   ```bash
   git clone -b dev https://github.com/WALKMANxy/agy_OCP_multiuser.git
   cd agy_OCP_multiuser
   npm install
   npm run build
   ```
2. Point `~/.config/opencode/opencode.jsonc` at your local checkout:
   ```jsonc
   {
     "$schema": "https://opencode.ai/config.json",
     "plugins": [
       "file:///path/to/agy_OCP_multiuser"
     ]
   }
   ```
   *(On Windows use a forward-slash file URL such as `"file:///C:/path/to/agy_OCP_multiuser"`.)*
3. Restart the OpenCode service and reopen OpenCode Desktop:
   ```powershell
   # Windows (bundled OpenCode Desktop CLI)
   $oc = (Get-ChildItem "$env:APPDATA\ai.opencode.desktop\cli\*\*.exe" | Select-Object -First 1).FullName
   & $oc service restart
   ```
   ```bash
   # macOS / Linux
   opencode service restart
   ```
4. Select an Antigravity model in OpenCode Desktop and click the `Auto` pill to inspect approval mode, Code Mode, and live **Quota & resets**.

OpenCode loads a `file://` plugin live: editing or rebuilding the checkout reloads it and ends running Antigravity turns, so develop in a separate worktree.

### Development Commands
```bash
npm run typecheck   # tsc --noEmit
npm run build       # rebuilds dist/gui-experimental.cjs
bun test            # 13 test files (188 pass on Windows; POSIX-only tests skip)
```
