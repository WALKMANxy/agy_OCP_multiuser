# Changelog

## Unreleased

### Added
- Send now: a text message sent while agy is working goes to agy at once, and agy picks it up in the same turn without stopping its work. The message shows in the chat where agy read it. Slash commands and messages with files, skills or agents wait for OpenCode's usual delivery.
- agy compacts its own session where OpenCode compacted: once OpenCode applies its checkpoint, the next turn first runs agy's `/compact` (shown as "Compacting context…"), once per checkpoint.

### Changed
- Each profile reports its compaction window (`autoCompactWindow`, 500k by default) as the model's context, so OpenCode's meter and compaction trigger follow it. agy's own compaction is set slightly above that trigger (450k for 500k) as a backstop.

### Fixed
- OpenCode's `skill` tool (and other relayed calls that agy wraps in its own `call_mcp_tool` card) no longer deadlocks and times out after 3 minutes.
- WSL errors are readable: startup errors from Windows in other languages are recognised, a crash prints one line instead of a flood, turns stop being retried when a distro can't start, and a broken WSL profile doesn't affect the Windows profile.
- API cooldowns are respected after a crash.
- A message sent during a turn is no longer sent twice (from its late inbox event, or after Stop during the hand-over), a refused one doesn't end the turn, and a retried turn sends it again.
- A turn left running after OpenCode's run had finished is now stopped.

## 0.3.1 (2026-12-05)

### Changed
- Subagent output in chat is limited to one start line and one finish line per subagent, with no per-action lines. Live progress stays unsaved in the pill (`2 agents · Auto`) and the popover's Running now list (folded by default), showing elapsed time, an estimated tool count (`~N`, since agy does not say which subagent an inner call belongs to), and latest action.
- Because agy acknowledges a subagent launch immediately and reports nothing while it works, a launched subagent stays listed until its result or failure arrives; one still unconfirmed when the turn ends gets a line noting that it ended with the turn.

## 0.3.0 (2026-12-05)

### Added
- Settings in Manage Antigravity Profiles: defaults for new chats (OpenCode tools, default on; approval mode, default Auto) and "Remember my last choice" (default off), shared across all profiles and stored as `defaults` in `antigravity-acp-profiles.json`. Only new chats use them; existing chats keep their own settings. Added `getDefaults` / `setDefaults` RPCs with validated input.

### Changed
- Renamed "Code Mode / Pure ACP" to OpenCode tools in the UI: a single switch in the popover ("Subagents, execute, MCP") showing the relayed tool count. Questions are bridged from agy's own form either way.
- Profile registry updates (profiles and settings) now use a single locked read-modify-write that preserves unknown keys and refuses to overwrite an unparseable file.

## 0.2.0 (2026-12-05)

### Added
- WSL Code Mode without a firewall rule: WSL profiles reach OpenCode's tool relay through a small PowerShell stdio bridge started via WSL interop. Code Mode is on by default for WSL profiles.
- Approvals through OpenCode: `antigravity.*` actions ask by default (inserted right after an agent's catch-all allow so your own rules still win), "Always" is saved for the exact command or path, and each request has its own source.
- Quota UI: a circle on the Antigravity pill fills with usage (yellow from 75%, red from 90%, with the percentage shown), refreshed from agy after every turn and following the composer model's quota group; the popover shows "% used" bars per profile.
- Local handling for OpenCode compaction, title, and generate requests; agy's real context size is reported and agy compacts at 500k.
- agy's own subagents appear as cards and progress lines; text attachments are embedded and other files are passed by path (PDF input declared).

### Security
- Permission requests are cancelled, never auto-approved, when no handler is wired.
- Modes fail closed: a turn is refused if a more restrictive mode (Plan, or Ask/Accept edits after Auto) cannot be applied, and the applied mode is tracked across every await, with no extra mode calls when nothing changed.
- Authentication defaults to your Google sign-in; `GEMINI_API_KEY` / `GOOGLE_API_KEY` / `GOOGLE_APPLICATION_CREDENTIALS` are only used when `ANTIGRAVITY_ACP_AUTH_METHOD` selects an API-key method.
- Relay requests with an `Origin` header are rejected; a session's token is revoked on reset, handoff, idle eviction, process exit, every intentional teardown, and relay stop.
- Changing the tool set closes the old agy conversation and revokes its relay token before issuing a new one under the start lock; a reset during setup never lets a prompt reach a session being closed.
- Attachments go to a private per-user store (hashed session folders, exclusive 0600 files) and are deleted with the session.
- The profile registry is written through a unique owner-only temp file; WSL distro names are validated before reaching `wsl.exe` or the setup hint.
- Error text shown in the UI, stored, or sent to the model masks tokens, keys, JWTs, emails, and your home path.

### Speed and cost
- Measured against agy directly: a stable thread sends one prompt per turn and reads earlier conversation from cache, like the CLI.
- OpenCode now receives agy's real cached and uncached input; multi-round turns report the context size so OpenCode's context meter and compaction stay accurate.
- Warm-up starts and signs in the agy process only, opening the conversation on the first turn with its tools (no throwaway conversation); the pill requests a warm-up once and backs off after a failure, and unused warm processes are released after 10 minutes.
- Failed `/usage` checks back off (1 to 15 minutes), unchanged quota is not re-pushed, and the WSL interop check no longer runs on every turn.
- Setting Code Mode to the value it already has is a no-op.

### Fixed
- Compaction checkpoints are decided per request and only count real turns; failed handoffs are retried.
- Generate requests run in the parent's directory, read-only, with cleanup on setup failure.
- Fixed several WSL relay refresh races so superseded refreshes no longer tear down newer sessions.
