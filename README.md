# agy_OCP_multiuser

Fork of [system1970/opencode-antigravity-acp](https://github.com/system1970/opencode-antigravity-acp) for running Google Antigravity (`agy acp`) models natively inside OpenCode 2, extended with concurrent multi-profile support via WSL2 (Windows), live Quota & Resets cards, and Windows fixes.

For full upstream documentation, architecture notes, compliance boundaries, configuration options, and troubleshooting, see the upstream repository or the preserved copy in [`original_readme.md`](./original_readme.md).

---

## Multi-Profile Support (Windows via WSL2)

Additional isolated Antigravity profiles can run concurrently alongside your native Windows `Antigravity (ACP)` profile by spawning an unmodified Linux `agy acp` binary inside WSL2. Each profile keeps its own isolated OS credentials, model catalog, session history, cooldowns, and Quota & resets tracker with zero automatic cross-account fallback.

Currently supported on Windows with WSL2 only.

### Setup a Second Profile in WSL2

1. Open your WSL2 distribution (e.g. `Ubuntu`), install the official Linux Antigravity CLI, and sign in to your second account:
   ```bash
   curl -fsSL https://antigravity.google/cli/install.sh | bash
   agy acp --login
   ```
2. In OpenCode Desktop, run `/agy-add-profile` (or click Add profile inside the ACP composer popover).
3. Enter a display name, pick your WSL2 distribution (detected automatically via `wsl.exe -l -q`), optionally click Check WSL agy to verify the binary path, and click Add profile.
4. The new provider hot-reloads immediately into the model selector with zero restart.

### Managing Profiles

- `/agy-add-profile [name]` opens the Add Antigravity Profile (WSL2) modal from any session.
- `/agy-profiles` (or Manage in the ACP popover) lists all profiles with their runner badge (`Native` or `WSL2 · <distro>`), model count, and Use / Remove actions.
- Profiles are stored in `~/.config/opencode/antigravity-acp-profiles.json` (respecting `OPENCODE_CONFIG_DIR` and `XDG_CONFIG_HOME`).
- agy compacts its own conversation at **500k tokens** by default (`AGY_CLI_AUTO_COMPACT_OVERRIDE`, forwarded into WSL through `WSLENV`). Set `autoCompactWindow` on a profile in `opencode.jsonc` to change it, or set `AGY_CLI_AUTO_COMPACT_OVERRIDE` yourself (your value wins). OpenCode's own compaction requests are answered locally with a summary in OpenCode's template, without a model call, since agy keeps the full context in its own session.
- **agy's own subagents** (`invoke_subagent`) appear as `agy_subagent` tool cards (role, type and prompt), plus short progress lines while they run (`▸ Subagent Directory Lister (research) started`, `[Directory Lister] bash: …`, `✓ … completed`). Tool calls made inside those subagents become progress lines instead of top-level cards. For real OpenCode child sessions (in OpenCode's subagent list, on any model), agy can use OpenCode's `subagent` tool when **OpenCode tools** is on.
- **Attachments**: images are sent inline; text-like files (text, JSON, CSV, Markdown, source, up to 1 MB) are embedded as ACP resources (agy advertises `embeddedContext`); other files such as PDFs are saved under the temp folder (`agy-acp-attachments/<session>`) and passed by path (translated to `/mnt/...` for WSL), so agy can open them with its own tools.
- Each turn reports agy's real context size (`usage_update`) to OpenCode, not the sum of every model call in the turn.
- WSL2 profiles automatically translate Windows workspace paths (`D:\path`) to WSL paths (`/mnt/d/path`).
- WSL2 profiles get OpenCode tools by default, like the native profile: OpenCode's tools (including `subagent` for real OpenCode subagents on any model, and `execute`) reach agy through the tool relay. The relay listens only on Windows loopback; agy inside WSL reaches it through a small stdio bridge: agy starts Windows PowerShell through WSL interop as an MCP server, and it forwards each request to the relay with the session's random bearer token. Nothing listens on the WSL virtual network, so no firewall rule or WSL network setting is needed (with mirrored networking WSL shares Windows loopback, where every request still needs the session's token). The token reaches the bridge through its environment, not its command line. The plugin checks once per session start (cached) that the distro can start Windows programs; if WSL interop is disabled, that session continues without OpenCode tools and the reason is shown.

<details>
<summary>Optional static profile configuration in opencode.jsonc</summary>

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    {
      "package": "file:///path/to/agy_OCP_multiuser",
      "options": {
        "profiles": [
          { "id": "antigravity-acp", "name": "Antigravity (ACP)", "runner": { "type": "native" } },
          { "id": "antigravity-acp-wsl", "name": "Antigravity 2 (WSL)", "runner": { "type": "wsl", "distro": "Ubuntu" } }
        ]
      }
    }
  ]
}
```

</details>

---

## Additional Fork Improvements

### Windows Fixes
- Added `%LOCALAPPDATA%\agy\bin\agy.exe` to `resolveAgyBinary()` in `src/acp-client.ts` so Windows GUI launches find `agy.exe` even when `PATH` has not refreshed.
- Added `windowsHide: true` to `AcpProcess` and usage spawns so `agy.exe` and `wsl.exe` run without opening stray console windows.
- Updated `src/debug-tools-log.ts` so opt-in tool diagnostics (`ANTIGRAVITY_ACP_DEBUG_TOOLS=1`) work on `win32`.

### Authentication
- `agy acp` signs in with `oauth-personal` (your own Google login) unless `ANTIGRAVITY_ACP_AUTH_METHOD` selects another method (`oauth-business`, `gemini-api-key`, `agent-platform`). An ambient `GEMINI_API_KEY` no longer switches to API-key auth by itself, and `GEMINI_API_KEY` / `GOOGLE_API_KEY` / `GOOGLE_APPLICATION_CREDENTIALS` are passed to `agy` only when `ANTIGRAVITY_ACP_AUTH_METHOD=gemini-api-key` or `agent-platform`.

### GUI & Quota Tracking
- Compact ACP composer pill (`order: 1000`) showing the status-colored icon and active approval mode (`Auto`, `Accept edits`, `Ask`, `Plan`), with live profile and connection status in the hover tooltip.
- Live Quota & resets card inside the ACP popover (`agy --print /usage --output-format json`, 60s cache per profile) with 5-hour and weekly progress bars, local reset times + countdowns, manual refresh, and `/agy-usage` slash command.
- **OpenCode tools** switch in the ACP popover ("Subagents, execute, MCP"): the model also gets OpenCode's own tools (OpenCode subagents on any model, `execute`, OpenCode's web tools, MCP servers) through the plugin's loopback MCP relay. File and shell tools are not relayed (agy uses its own). Questions work either way: agy's own question form is shown through OpenCode. The tool list adds about 2,000 tokens to the context once per chat (then read from cache). Switching it mid-chat makes agy rebuild the conversation (a fresh session with a text handoff), so pick it before you start.
- **Settings** in Manage Antigravity Profiles (`/agy-profiles`), one set for all profiles, stored as `defaults` in `antigravity-acp-profiles.json`:
  - *Defaults for new chats*: OpenCode tools (default on) and approval mode (default Auto). Ask and Accept edits stop unattended subagents at a permission prompt. Only new chats use them (a chat that was only warmed up still follows them until its first message or an explicit pick); existing chats keep their own settings.
  - *Remember my last choice* (default off): when on, what you pick in the popover becomes the default for the next new chat.
- Tip: Set Background activity alignment -> Right in OpenCode Desktop Settings to align the pill on the right edge above the composer.

### Integrated Upstream PRs
- [system1970/opencode-antigravity-acp#6](https://github.com/system1970/opencode-antigravity-acp/pull/6): Reject late and queued MCP relay calls after a prompt settles.
- [system1970/opencode-antigravity-acp#7](https://github.com/system1970/opencode-antigravity-acp/pull/7): Render native Antigravity tool cards, support an optional first-prompt preamble file, and add redacted opt-in tool diagnostics logging.
- [system1970/opencode-antigravity-acp#8](https://github.com/system1970/opencode-antigravity-acp/pull/8): Guard shared Linux ACP conversations with `flock` and publish the startup hold after acquiring the lock.

---

## Installation

### Option A: Quick Install from npm (OpenCode CLI)

```bash
opencode plugin add agy-opencode-multiuser
opencode service restart
```

You can also install directly from GitHub (`opencode plugin add github:WALKMANxy/agy_OCP_multiuser`).

### Option B: Local Checkout (`opencode.jsonc`)

Clone the repository, install dependencies, and build:

```bash
npm install
npm run build
```

Point `~/.config/opencode/opencode.jsonc` at your local checkout:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    "file:///path/to/agy_OCP_multiuser"
  ]
}
```

On Windows, use a forward-slash file URL such as `"file:///C:/path/to/agy_OCP_multiuser"`.

Then restart OpenCode's background service and reload (`Ctrl+R`) or reopen OpenCode Desktop:

```bash
# macOS / Linux
opencode service restart
```

```powershell
# Windows (using OpenCode Desktop's bundled CLI)
$oc = (Get-ChildItem "$env:APPDATA\ai.opencode.desktop\cli\*\*.exe" | Select-Object -First 1).FullName
& $oc service restart
```

## Development & Verification

```bash
npm run typecheck   # tsc --noEmit
npm run build       # rebuild dist/gui-experimental.cjs
bun test            # run unit & integration tests
```
