# Handoff — `opencode-antigravity-acp` Fork (`dev` branch)

## 1. Current Work Completed

This repository is a personal fork of **[system1970/opencode-antigravity-acp](https://github.com/system1970/opencode-antigravity-acp)** (upstream README preserved in [`original_readme.md`](./original_readme.md)) with Windows fixes, upstream PRs #6/#7/#8 integrated, a simplified composer pill, and a live **Quota & Resets** card.

### Summary of Changes (on top of upstream `v0.2.2`)
- **Windows Console Popup Fix (`36c2a2f`):** Added `windowsHide: true` to `AcpProcess`'s `spawn()` call in `src/acp-client.ts` + unit test in `test/plugin.test.ts` so `agy.exe` no longer opens a visible console window on Windows 11.
- **Compact ACP Composer Pill (`72f8e9c`):** Simplified `src/gui.tsx` (rebuilt `dist/gui-experimental.cjs`) to display only the status-colored icon and title-case mode (`Auto`, `Accept edits`, `Ask`, `Plan`) with `order: 1000` and live connection status in the hover/accessible title (`Antigravity ACP — Connected`, `Running`, `Cooldown`, `Error`, `Starting...`, `Standby`).
- **Integrated Upstream PRs:**
  - **[PR #6](https://github.com/system1970/opencode-antigravity-acp/pull/6) (`5ddea8b`):** Reject late and queued MCP relay calls after a prompt settles.
  - **[PR #7](https://github.com/system1970/opencode-antigravity-acp/pull/7) (`4379a51`):** Native Antigravity tool cards (`src/native-tool-map.ts`), optional first-prompt preamble (`src/preamble.ts`), and redacted opt-in tool diagnostics log (`src/debug-tools-log.ts`).
  - **[PR #8](https://github.com/system1970/opencode-antigravity-acp/pull/8) (`0e81d64`):** Linux `flock` conversation lock (`src/conversation-lock.ts`) and startup hold fix (verified no-op on Windows), preserving `windowsHide: true` and PR #7 preamble storage lock guards.
- **Windows Debug Log Fix (`7ba1fa5`):** Updated `src/debug-tools-log.ts` and `test/debug-tools-log.test.ts` so opt-in tool diagnostics (`ANTIGRAVITY_ACP_DEBUG_TOOLS=1`) work on `win32` without failing POSIX `process.getuid()` / `0o077` mode checks.
- **Live Quota & Resets Card + `/agy-usage` (`5ac2e86`):**
  - Added `src/usage.ts` (`agy --print /usage --output-format json`, `windowsHide: true`, 60s TTL cache + in-flight dedup + `force` refresh) and `getUsage` RPC in `src/rpc.ts` / `src/index.ts`.
  - Rendered color-coded 5-hour and weekly progress bars with exact local reset times + relative countdowns inside `AcpControlsPopover` (`src/gui.tsx`), plus a manual **Refresh** button and `/agy-usage` slash command.
  - Added unit tests in `test/usage.test.ts` and rebuilt `dist/gui-experimental.cjs`.

### Automated Verification Status (Windows 11)
- `npm run typecheck` (`tsc --noEmit`): **0 errors**
- `npm run build` (`vite build`): **Passed** (`dist/gui-experimental.cjs` 25.71 kB)
- `bun test` (Bun v1.4.4): **135 pass, 9 skip (Linux/POSIX-only), 0 fail** (620 assertions across 6 test files: `debug-tools-log`, `native-tool-map`, `native-tool-map.fixtures`, `plugin`, `preamble`, `usage`)

---

## 2. Needed Manual & Integration Testing

### A. Windows 11 Live Desktop Checks
- [ ] Confirm **zero `agy.exe` console window popups** across cold starts, session switches, model refreshes, and `/agy-usage` calls.
- [ ] Verify the **Quota & resets** card inside the `Auto` popover renders **Gemini Models** and **Claude and GPT models** (5-hour + weekly bars, local reset times, countdowns) and that **Refresh** updates cleanly.
- [ ] Test `/agy-usage` slash command and verify toast output matches live `agy --print /usage --output-format json`.
- [ ] Test PR #7 **native tool cards** (`read`, `edit`, `bash`, `grep`, `glob`) during a real `agy` coding turn and confirm clean rendering in OpenCode Desktop.
- [ ] Test PR #6 **late/queued relay rejection** by interrupting/canceling a turn mid-tool-call and verifying the session stays responsive on the next turn.
- [ ] Set OpenCode Desktop **Settings → Background activity alignment → Right** to verify right-edge placement of the compact `Auto` pill.

### B. Linux / macOS & Future Work
- [ ] **Linux:** Run `bun test` on Linux so the 9 skipped tests (7 `flock` conversation-lock tests from PR #8 + 2 POSIX symlink/mode tests from PR #7) execute and pass.
- [ ] **Remote / Android (Phase 2):** Verify `opencode service` + Tailscale Serve exposes both `antigravity-acp` and `claude-multiuser` cleanly to OpenCode Mobile.
- [ ] **Future `agy1` multi-account support:** Evaluate `aisw` profile switching or isolated `USERPROFILE` / `HOME` per spawned `agy acp` process.

---

## 3. Install & Usage Instructions

### Prerequisites
- **OpenCode 2** (v2.4+)
- **Antigravity CLI** (`agy`) installed and authenticated (`agy auth login`)
- **Node.js 20+** (for building) and **Bun** (for running `bun test`)

### Install Locally in OpenCode 2
1. Clone the fork and switch to `dev`:
   ```bash
   git clone -b dev https://github.com/WALKMANxy/opencode-antigravity-acp_471.git
   cd opencode-antigravity-acp_471
   npm install
   npm run build
   ```
2. Point `~/.config/opencode/opencode.jsonc` at your local checkout:
   ```jsonc
   {
     "$schema": "https://opencode.ai/config.json",
     "plugins": [
       "file:///d:/coding/opencode_setup"
     ]
   }
   ```
   *(Replace path with your checkout location; on macOS/Linux use `"file:///path/to/opencode-antigravity-acp_471"`.)*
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
4. Select **Antigravity (ACP) → Gemini 4 Neon → Medium** in OpenCode Desktop and click the `Auto` pill to inspect approval mode, ACP mode, and live **Quota & resets**.

### Development Commands
```bash
npm run typecheck   # tsc --noEmit
npm run build       # rebuilds dist/gui-experimental.cjs
bun test            # runs all 6 test suites (135 pass on Windows, 144 on Linux)
```
