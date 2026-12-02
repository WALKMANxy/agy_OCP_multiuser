# opencode-antigravity-acp (Personal Fork)

This is a personal fork of **[system1970/opencode-antigravity-acp](https://github.com/system1970/opencode-antigravity-acp)** for using Google Antigravity (`agy acp`) models natively inside OpenCode 2.

For full documentation, architecture notes, configuration options, and troubleshooting, see the upstream repository or the preserved copy in [`original_readme.md`](./original_readme.md).

---

## What's Tweaked in This Fork

### Windows Fixes
- **No console window popup:** Added `windowsHide: true` to `AcpProcess`'s `spawn()` call in `src/acp-client.ts` (with a unit test in `test/plugin.test.ts`), eliminating the stray `agy.exe` console window on Windows 11.
- **Windows debug log support:** Updated `src/debug-tools-log.ts` (and `test/debug-tools-log.test.ts`) so opt-in tool diagnostics (`ANTIGRAVITY_ACP_DEBUG_TOOLS=1`) work on `win32` instead of silently failing POSIX `uid`/`mode` checks.

### GUI Tweaks
- **Compact ACP composer pill:** Simplified the composer pill in `src/gui.tsx` (and rebuilt `dist/gui-experimental.cjs`) to show only the status-colored icon and active mode (`Auto`, `Accept edits`, `Ask`, `Plan`), with live connection status (`Connected`, `Running`, `Starting...`, `Cooldown`, `Error`, `Standby`) in the hover/accessible title and `order: 1000`.
  - *Tip:* To place the pill on the right edge above the chat composer, set **Background activity alignment → Right** in OpenCode Desktop Settings.
- **Live Quota & Resets card + `/agy-usage`:** Added `src/usage.ts` and the `getUsage` RPC (`agy --print /usage --output-format json` with `windowsHide: true` and 60s caching) to render a **Quota & resets** card inside the ACP popover with color-coded 5-hour and weekly progress bars, local reset times + countdowns, a manual refresh button, and a `/agy-usage` slash command.

### Integrated Upstream PRs
- **[system1970/opencode-antigravity-acp#6](https://github.com/system1970/opencode-antigravity-acp/pull/6):** Reject late and queued MCP relay calls after a prompt settles.
- **[system1970/opencode-antigravity-acp#7](https://github.com/system1970/opencode-antigravity-acp/pull/7):** Render native Antigravity tool cards, support an optional first-prompt preamble file, and add redacted opt-in tool diagnostics logging.
- **[system1970/opencode-antigravity-acp#8](https://github.com/system1970/opencode-antigravity-acp/pull/8):** Guard shared Linux ACP conversations with `flock` and publish the startup hold after acquiring the lock (safe no-op on Windows), preserving Windows `windowsHide` and PR #7 preamble storage locking.

---

## Using This Fork Locally in OpenCode 2

Point `~/.config/opencode/opencode.jsonc` at your local checkout:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    "file:///d:/coding/opencode_setup"
  ]
}
```

Then restart the OpenCode service (`opencode service restart`) and reopen OpenCode Desktop.

## Development & Verification

```bash
npm run typecheck   # tsc --noEmit
npm run build       # rebuild dist/gui-experimental.cjs
bun test            # run unit & integration tests
```
