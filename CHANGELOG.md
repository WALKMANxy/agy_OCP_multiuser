# Changelog

## 0.3.1 (2026-12-05)

### Changed
- **Subagents, kept lean:** the chat gets one start line and one finish line per subagent, and no per-action lines. What a subagent is doing shows live and unsaved: the pill counts running agents (`2 agents · Auto`) and the popover's **Running now** list, folded by default, shows each one's elapsed time, an estimated tool count (`~N`; agy doesn't say which subagent an inner call belongs to) and latest action.
- **Subagent endings:** agy acknowledges a subagent launch at once and reports nothing while it works, so a launched subagent stays listed until its result or failure arrives; one still unconfirmed when the turn ends gets a line saying it ended with the turn.

## 0.3.0 (2026-12-05)

### Added
- **Settings** in Manage Antigravity Profiles: defaults for new chats (OpenCode tools, default on; approval mode, default Auto) and "Remember my last choice" (default off), one set for all profiles, stored as `defaults` in `antigravity-acp-profiles.json`. Only new chats use them; existing chats keep their own settings. New `getDefaults` / `setDefaults` RPCs with validated input.

### Changed
- "Code Mode / Pure ACP" is now called **OpenCode tools** in the UI: one switch in the popover ("Subagents, execute, MCP"), with the relayed tool count. Questions are bridged from agy's own form either way.
- Profile registry changes (profiles and settings) go through one locked read-modify-write that keeps unknown keys and never overwrites a file it can't parse.

## 0.2.0 (2026-12-05)

### Added
- **WSL Code Mode without a firewall rule:** WSL profiles reach OpenCode's tool relay through a small PowerShell stdio bridge started via WSL interop. Code Mode is on by default for WSL profiles.
- **Approvals through OpenCode:** `antigravity.*` actions ask by default (inserted right after an agent's catch-all allow, so your own rules still win), "Always" is saved for the exact command or path, and each request has its own source.
- **Quota UI:** a circle on the Antigravity pill fills with usage (yellow from 75%, red from 90%, with the percent shown), refreshed from agy after every turn and following the composer model's quota group; the popover shows "% used" bars per profile.
- OpenCode compaction, title and generate requests are handled; agy's real context size is reported and agy compacts at 500k.
- agy's own subagents show as cards and progress lines; text attachments are embedded and other files passed by path (PDF input declared).

### Security
- Permission requests are cancelled, never auto-approved, when no handler is wired.
- Modes fail closed: a turn is refused if a more restrictive mode (Plan, or Ask/Accept edits after Auto) can't be applied, and the applied mode is tracked across every await; no extra mode calls when nothing changed.
- Authentication defaults to your Google sign-in; `GEMINI_API_KEY` / `GOOGLE_API_KEY` / `GOOGLE_APPLICATION_CREDENTIALS` are only used when `ANTIGRAVITY_ACP_AUTH_METHOD` selects an API-key method.
- Relay: requests with an `Origin` header are rejected; a session's token is revoked on reset, handoff, idle eviction, proc exit, every intentional teardown and relay stop.
- Attachments go to a private per-user store (hashed session folders, exclusive 0600 files) and are deleted with the session.
- The profile registry is written through a unique owner-only temp file; WSL distro names are validated before reaching `wsl.exe` or the setup hint.
- Error text shown in the UI, stored, or sent to the model masks tokens, keys, JWTs, emails and your home path.

### Speed and cost
- Measured against agy directly: a stable thread sends one prompt per turn and reads the earlier conversation from cache, like the CLI.
- OpenCode now gets agy's real cached and uncached input; multi-round turns report the context size so OpenCode's context meter and compaction stay accurate.
- Warm-up starts and signs in the agy process only, opening the conversation at the first turn with its tools (no throwaway conversation); the pill requests a warm-up once and backs off after a failure; unused warm processes are released after 10 minutes.
- Failed `/usage` checks back off (1 to 15 minutes); unchanged quota is not re-pushed; the WSL interop check no longer runs on every turn.
- Setting Code Mode to the value it already has does nothing.

### Security (continued)
- A tool-set change closes the old agy conversation and revokes its relay token before a new one is issued, under the start lock; a reset during setup never lets a prompt reach a session being closed.

### Fixed
- Compaction checkpoints are decided per request and only count real turns; failed handoffs are retried.
- Generate requests run in the parent's directory, read-only, with cleanup on setup failure.
- Several WSL relay refresh races (superseded refreshes no longer tear down newer sessions).
