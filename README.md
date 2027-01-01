# agy_OCP_multiuser

An OpenCode 2 plugin for running Google Antigravity (`agy acp`) models in OpenCode, including multiple accounts side by side via WSL2 on Windows. It is a fork of [system1970/opencode-antigravity-acp](https://github.com/system1970/opencode-antigravity-acp) extended with Windows fixes and multi-profile support.

It lets you use several Google Antigravity accounts in OpenCode without signing in and out or switching apps, running isolated WSL2 profiles alongside your native Windows profile. Each profile keeps its own credentials, model catalog, session history, and cooldowns with no automatic fallback between accounts. Because the official `agy acp` binary handles sign-in, sessions, and compaction, you keep agy's own behavior while using OpenCode's approval modes, OpenCode tools such as subagents and MCP servers (including from WSL2 without firewall changes), and live Quota & Resets tracking in the composer pill and popover.

For full upstream documentation, architecture notes, compliance boundaries, configuration options, and troubleshooting, see the upstream repository or the preserved copy in [`original_readme.md`](./original_readme.md).

## Requirements

- OpenCode 2
- Official Google Antigravity CLI (`agy acp`)
- Windows with WSL2 (required for additional isolated profiles)

## Installation

### From npm or GitHub

```bash
opencode plugin add agy-opencode-multiuser
opencode service restart
```

You can also install directly from GitHub (`opencode plugin add github:WALKMANxy/agy_OCP_multiuser`).

### From a local checkout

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

Restart OpenCode's background service and reload (`Ctrl+R`) or reopen OpenCode Desktop:

```bash
# macOS / Linux
opencode service restart
```

```powershell
# Windows (using OpenCode Desktop's bundled CLI)
$oc = (Get-ChildItem "$env:APPDATA\ai.opencode.desktop\cli\*\*.exe" | Select-Object -First 1).FullName
& $oc service restart
```

The plugin carries two desktop GUIs: `gui/` (a Psychoscript plugin, `gui/plugin.toml` + `gui/init.ts`, no build step) for OpenCode 2.6 and newer, which `./gui-experimental` points at, and `dist/gui-experimental.cjs` (built from `src/gui.tsx`) for OpenCode 2.5 and older. On 2.5 and older the plugin points `./gui-experimental` at the bundle and restarts OpenCode's background service once (only within a minute of the service starting, once per plugin version; off with `"guiAutoRestart": false`, after which `opencode service restart` applies it). A checkout used as a `file://` plugin shows `package.json` as changed while it runs on 2.5 or older. Turn the switch off with `"guiAutoSwitch": false`.

## Profiles and Setup (Windows via WSL2)

Additional isolated Antigravity profiles can run concurrently alongside your native Windows `Antigravity (ACP)` profile by spawning an unmodified Linux `agy acp` binary inside WSL2. Each profile keeps its own isolated OS credentials, model catalog, session history, cooldowns, and Quota & resets tracker, with no automatic cross-account fallback. Multi-profile support is currently supported on Windows with WSL2 only.

### Adding a WSL2 profile

1. Open your WSL2 distribution (e.g. `Ubuntu`), install the official Linux Antigravity CLI, and sign in to your second account:
   ```bash
   curl -fsSL https://antigravity.google/cli/install.sh | bash
   agy acp --login
   ```
2. In OpenCode Desktop, run `/agy-add-profile` (or click Add profile inside the ACP composer popover).
3. Enter a display name, pick your WSL2 distribution (detected automatically via `wsl.exe -l -q`), optionally click Check WSL agy to verify the binary path, and click Add profile.
4. The new provider hot-reloads immediately into the model selector without a restart.

### Managing profiles

Run `/agy-add-profile [name]` to open the Add Antigravity Profile (WSL2) modal from any session, or `/agy-profiles` (or Manage in the ACP popover) to list all profiles with their runner badge (`Native` or `WSL2 · <distro>`), model count, and Use / Remove actions.

Each profile's models are asked for again after 6 hours. To ask now, for all profiles, run `/agy-refresh-models` or click Refresh models in Manage; the Models button in the popover does it for the current profile. A profile that gives no answer keeps its list.

Profiles are stored in `~/.config/opencode/antigravity-acp-profiles.json` (respecting `OPENCODE_CONFIG_DIR` and `XDG_CONFIG_HOME`). WSL2 profiles automatically translate Windows workspace paths (`D:\path`) to WSL paths (`/mnt/d/path`).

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

## Controls, Quota, and OpenCode Tools

When an Antigravity profile is active, the ACP composer pill (`order: 1000`) shows the status-colored icon and active approval mode (`Auto`, `Accept edits`, `Ask`, `Plan`), with live profile and connection status in the hover tooltip.

> Tip: Set Background activity alignment -> Right in OpenCode Desktop Settings to align the pill on the right edge above the composer.

Opening the ACP popover shows:

- A Quota & resets card (`agy --print /usage --output-format json`, 60s cache per profile) with 5-hour and weekly progress bars, local reset times and countdowns, and manual refresh (also available via `/agy-usage`).
- An OpenCode tools switch ("Subagents, execute, MCP") that gives the model OpenCode's own tools (OpenCode subagents on any model, `execute`, OpenCode's web tools, MCP servers) through the plugin's loopback MCP relay. File and shell tools are not relayed since agy uses its own. Questions work either way, with agy's own question form shown through OpenCode. The tool list adds about 2,000 tokens to the context once per chat (then read from cache). Switching it mid-chat makes agy rebuild the conversation as a fresh session with a text handoff, so pick it before you start.

WSL2 profiles get OpenCode tools by default, like the native profile. The relay listens only on Windows loopback; agy inside WSL reaches it through a small stdio bridge by starting Windows PowerShell through WSL interop as an MCP server and forwarding each request with the session's random bearer token. Nothing listens on the WSL virtual network, so no firewall rule or WSL network setting is needed (with mirrored networking WSL shares Windows loopback, where every request still needs the session's token). The token reaches the bridge through its environment, not its command line. The plugin checks once per session start (cached) that the distro can start Windows programs; if WSL interop is disabled, that session continues without OpenCode tools and the reason is shown. A stopped distro gets up to 60 seconds to boot, and a chat that lost its tools this way is checked again with your next messages.

Settings in Manage Antigravity Profiles (`/agy-profiles`) are shared across all profiles and stored as `defaults` in `antigravity-acp-profiles.json`:

- Defaults for new chats: OpenCode tools (default on) and approval mode (default Auto). Ask and Accept edits stop unattended subagents at a permission prompt. Only new chats use these defaults (a chat that was only warmed up still follows them until its first message or an explicit pick); existing chats keep their own settings.
- Remember my last choice (default off): when enabled, what you pick in the popover becomes the default for the next new chat.

## Sessions, Subagents, and Attachments

Each profile reports a 500k context window to OpenCode by default (set `autoCompactWindow` on a profile in `opencode.jsonc` to change it), so OpenCode's meter and its compaction trigger (425k for 500k) follow it. agy's own compaction (`AGY_CLI_AUTO_COMPACT_OVERRIDE`, forwarded into WSL through `WSLENV`) is set slightly above that trigger (450k for 500k), as a backstop for growth during a turn; set `AGY_CLI_AUTO_COMPACT_OVERRIDE` yourself to override it (your value wins). OpenCode's own compaction requests are answered locally with a summary in OpenCode's template without a model call, since agy keeps the full context in its own session; once OpenCode applies that checkpoint, the next turn first has agy compact its own session (`/compact`, shown as "Compacting context…"), once per checkpoint, then sends your message. Each turn reports agy's real context size (`usage_update`) to OpenCode rather than the sum of every model call in the turn. OpenCode 2.6 and newer cap Claude models at 432k (unless you opt out with `"-opencode.provider.claude-context-caps"` in `plugins`); the plugin asks OpenCode whether that cap is on and, if so, reports at most 432k for agy's Claude models (Gemini keeps the profile's window).

Send now: a text message you send while agy is working goes to agy at once (agy picks it up in the same turn, without stopping the work it is doing). The reply step ends at the next point with no tool running, so your message shows where agy read it, and agy's answer continues after it. A message with files, skills or agents goes to agy at that same point, when OpenCode hands it over.

agy's own subagents (`invoke_subagent`) appear as `agy_subagent` tool cards (role, type, and prompt) with a start and finish milestone in the chat. The composer pill shows the running count, and its Running now section shows elapsed time, observed tool count, and the last action for each subagent. For OpenCode child sessions (in OpenCode's subagent list, on any model), agy can use OpenCode's `subagent` tool when OpenCode tools is on.

Images are sent inline. Text-like files (text, JSON, CSV, Markdown, source, up to 1 MB) are embedded as ACP resources (agy advertises `embeddedContext`). Other files such as PDFs are saved under the temp folder (`agy-acp-attachments/<session>`) and passed by path (translated to `/mnt/...` for WSL), so agy can open them with its own tools.

## Other Sessions

Every model in OpenCode gets these session tools (shared by the Claude, Codex and Antigravity plugins and registered once). They are regular tools, so they work with OpenCode tools off too:

- `session_spawn` starts a session in the same project. By default it is a child of the chat that started it: it shows under that chat, and its reply comes back to it. Ask for a separate session to get a top-level one in your session list instead; it answers you, not the chat that started it.
- `session_send` sends a message to another session, in this project or any other, named by ID or title, saying which session it comes from. The chat's parent, its children, their siblings, sessions it started and sessions that wrote to it need no approval; any other session asks you first. After 20 messages from other sessions without one from you, a chat stops sending until you write.
- `session_list` lists the project's sessions, or every project's, and can search their titles.
- `subagents` lists the subagent sessions the chat started, with each one's state.

A title is looked up in the same project first (outside git, the same folder), then in all of them. A fork gets none of the original's links. OpenCode's own session create and move calls are refused: new sessions go through `session_spawn`.

In Antigravity chats, agy is told its OpenCode session and what "session" means there, once per agy session, after your preamble. It is also told to use OpenCode's automations for reminders and recurring work instead of its own `schedule` timers, which only fire while Antigravity runs.

## Authentication

`agy acp` signs in with `oauth-personal` (your own Google login) unless `ANTIGRAVITY_ACP_AUTH_METHOD` selects another method (`oauth-business`, `gemini-api-key`, `agent-platform`). An ambient `GEMINI_API_KEY` no longer switches to API-key auth by itself, and `GEMINI_API_KEY` / `GOOGLE_API_KEY` / `GOOGLE_APPLICATION_CREDENTIALS` are passed to `agy` only when `ANTIGRAVITY_ACP_AUTH_METHOD=gemini-api-key` or `agent-platform`.

## Windows Fixes and Upstream PRs

- Added `%LOCALAPPDATA%\agy\bin\agy.exe` to `resolveAgyBinary()` in `src/acp-client.ts` so Windows GUI launches find `agy.exe` even when `PATH` has not refreshed.
- Added `windowsHide: true` to `AcpProcess` and usage spawns so `agy.exe` and `wsl.exe` run without opening stray console windows.
- Updated `src/debug-tools-log.ts` so opt-in tool diagnostics (`ANTIGRAVITY_ACP_DEBUG_TOOLS=1`) work on `win32`.

Integrated upstream PRs:

- [system1970/opencode-antigravity-acp#6](https://github.com/system1970/opencode-antigravity-acp/pull/6): Reject late and queued MCP relay calls after a prompt settles.
- [system1970/opencode-antigravity-acp#7](https://github.com/system1970/opencode-antigravity-acp/pull/7): Render native Antigravity tool cards, support an optional first-prompt preamble file, and add redacted opt-in tool diagnostics logging.
- [system1970/opencode-antigravity-acp#8](https://github.com/system1970/opencode-antigravity-acp/pull/8): Guard shared Linux ACP conversations with `flock` and publish the startup hold after acquiring the lock.
- [system1970/opencode-antigravity-acp#11](https://github.com/system1970/opencode-antigravity-acp/pull/11): Hide the `agy acp` console window on Windows (already covered by the `windowsHide` change above).
- [system1970/opencode-antigravity-acp#12](https://github.com/system1970/opencode-antigravity-acp/pull/12): Rewrite agy's tool calls as text in other models' compaction, generate and title requests, keep titles the user set, give attachment-only first messages a local title, and accept `data:` URIs with extra parameters.
- [system1970/opencode-antigravity-acp#13](https://github.com/system1970/opencode-antigravity-acp/pull/13): Start a new agy conversation only when the stored session itself is unknown or unreadable, accept empty `session/resume` results, and keep the cached model catalog when agy answers without models.

## Development

```bash
npm run typecheck   # tsc --noEmit for src/ and, against the 2.6 GUI SDK (@opencode/plugin-psychoscript/gui-experimental), for gui/
npm run build       # rebuild dist/gui-experimental.cjs (the OpenCode <= 2.5 GUI); gui/ (2.6+) needs no build
bun test            # run unit & integration tests
```
