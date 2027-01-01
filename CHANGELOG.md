# Changelog

## 0.4.9 (2027-01-01)

### Changed
- A message with files or images sent while Antigravity works now reaches it during its turn, like a text message, instead of once the turn ends. So does a message sent while it compacts, right after.

### Fixed
- OpenCode 2.7 treats a reply step that showed nothing as an empty answer and asks for a visible one. With a message just sent, that stopped the running turn. Steps no longer end empty, and that request no longer stops a running turn.
- Chats could be compacted too early after long turns: the turn's output was added to a context size that already held it.
- When OpenCode compacted the chat in the middle of a turn, the answers of OpenCode tools that had just run (a subagent's result, your reply to a question) could be lost. They are now kept as soon as each tool ends.
- A switch to this plugin's models right after a compaction could lose the whole summary when the recent messages OpenCode keeps were long. The summary now keeps part of the room.
- A `/btw` answer that came after Antigravity's own could be lost when OpenCode had just handed over another message. The reply now waits for it, unless you press Stop.
- A long handoff to this plugin's models could drop the newest part of the summary, and an emoji cut in two could end up in it.

## 0.4.8 (2026-12-31)

### Fixed
- The first message to a WSL profile while its distro was stopped could turn OpenCode tools off for the chat, with "could not locate Windows PowerShell": the check allowed 10 seconds, boot included. It now allows 60, and says so when the distro doesn't answer.
- A chat that lost its OpenCode tools to a failed WSL check stayed without them until OpenCode restarted. The check now runs again with your next messages (at most once a minute), and the tools come back when it passes, unless you turned them off yourself. It waits while Antigravity still has commands running in the background.

## 0.4.7 (2026-12-31)

### Fixed
- Subagent results, or messages from you or another session, that arrived while Antigravity was compacting never reached it, so it could wait for finished subagents indefinitely. They now go to it as soon as the compaction ends; if you stop it first, they go with your next message.
- The same happened when OpenCode compacted the chat in the middle of a turn and folded that turn's own message into the checkpoint.
- When OpenCode compacted the chat because of a wake-up (background work ended), Antigravity compacted at once and was sent the whole checkpoint as if you had written it. The wake-up now only shows what Antigravity said, without a turn. A `/btw` or `/bg` that set off the compaction was lost the same way, and is now answered.
- When a subagent's result or another session's message set off the compaction, Antigravity got the whole checkpoint with it. It now gets just that message.

## 0.4.6 (2026-12-29)

### Added
- `session_send` can message sessions of other projects, by ID or title, not only the current project's. Sessions the chat isn't linked to still ask you first, and the prompt names the other project's folder. The receiving model is told the message comes from another project.
- `session_list` can list every project's sessions (`all_projects`) and search titles (`search`).
- `session_spawn` takes a reasoning effort with the model, as `provider/model#effort` (for example `codex-default/gpt-6.2-sol#high`). It used to fail with "Model unavailable".

### Changed
- Antigravity is told to use OpenCode's automations for reminders, wake-ups and recurring work, not its own `schedule` timers, which only fire while Antigravity runs. It is told once per Antigravity session, when the chat has OpenCode's `execute` tool.

### Fixed
- `session_send` by title could pick the wrong chat, or the calling chat itself, when a title only contained the name. An exact title now always wins, and the calling chat is never a partial match.
- The pill could miss what was running in a chat opened while the plugins were still loading: its first request failed and wasn't made again. It is now retried.
- With a command in the background and subagents at work, the answer could end after a few quiet seconds, and the subagents dropped out of the pill and Running now while they still worked. It now stays open for them (at most until 10 quiet minutes).
- With a subagent launched before a command that never ends, the answer never ended either. It now ends after 10 quiet minutes, as with such a command alone.
- The compaction digest kept only the last section of a summary another model had written, losing its decisions and work state. All of it now carries over, within the size limit.

## 0.4.5 (2026-12-27)

### Fixed
- A command Antigravity moved to the background still held the answer open until the command ended, or for 10 quiet minutes. Antigravity doesn't report the move, so the plugin now takes it from Antigravity writing again past the command's async threshold: the command's card closes, and once the reply is finished and Antigravity has been quiet for 15 seconds, the answer ends. The command keeps running and Antigravity's follow-up wakes the chat.
- The composer pill and the Running now card counted shell commands as agents ("1 agent" for one running command). They now say "1 command", "2 agents" or "3 running".

## 0.4.4 (2026-12-26)

### Fixed
- The popover's Quota & resets card could go blank, or show older figures than the pill, when a refresh failed or answers arrived out of order.
- OpenCode's plugin consent dialog showed an old version number for the plugin.
- A command agy waited on for longer than its async threshold kept showing as "Antigravity is waiting for it", though agy had probably made it a background task. Running now and the silence notice now say so, and the notice says agy may still be waiting for its result.
- An answer held open only by such a command never ended. Once agy has been quiet for 10 minutes, with no other tool, subagent or approval open, the answer ends with a note; the command keeps running and agy's follow-up wakes the chat. With `ANTIGRAVITY_ACP_DEBUG_TOOLS=1`, the debug log also records how commands are classified, when agy's prompt ends and what is still open.
- After Stop, agy calling OpenCode tools got "No active Antigravity turn" and kept retrying. The refusal now says the answer has ended and not to retry, and the Stop prompt tells agy up front.
- On OpenCode 2.6+, agy could answer twice: a step the plugin ends itself without showing anything (a message sent with Send now, one agy already had, a side question, agy finishing just after Send now) made OpenCode ask agy again for a "visible response". Such a step now ends the turn quietly.
- A crash or power cut while the plugin saved its profiles file could leave it blank, and then no profile change could be saved. The file is now flushed to disk before it replaces the old one, and a blank one is written afresh.
- On OpenCode 2.6+, the plugin couldn't tell which of a chat's messages agy already had: OpenCode 2.6 no longer passes a message's details on to the model. A message could be given to agy again, or left out. Each message's ID now travels in a hidden marker the plugin removes before agy sees the prompt.
- On OpenCode 2.6+, a subagent's result, or a message from another session, reached agy only once its whole answer had ended. It now arrives mid-answer, like a message sent with Send now.

## 0.4.3 (2026-12-22)

### Added
- `/agy-refresh-models`, and Refresh models in Manage: asks for every profile's model list now and shows the result per profile. It replaces `/agy-reload`, which asked only for the current profile. A profile that gives no answer keeps its list.

### Fixed
- Checking the quota of a signed-out profile says so right away, instead of waiting on agy's sign-in prompt.
- Quota reset times could show as ISO timestamps in UTC.
- The popover's Models button said the models were refreshed when agy had listed none.

## 0.4.2 (2026-12-21)

### Added
- Chats can start and message other OpenCode sessions of the same project, on any model (three tools shared with the Claude and Codex plugins, registered once). `session_spawn` starts a session, by default a child of the chat, so it shows under that chat and its reply comes back; asked for a separate session, it starts a top-level one in your session list, which answers you. `session_send` messages another session by ID or title, naming the sender: the chat's parent, children, siblings, the sessions it started and those that wrote to it need no approval, any other session asks you first. `session_list` lists the project's sessions. Only sessions of the same project can be reached (outside git, of the same folder), a fork gets none of the original's links, and a chat that takes in 20 messages from other sessions without you stops sending until you write. OpenCode's own session create and move calls are refused: new sessions go through `session_spawn`.
- In Antigravity chats, agy is told its OpenCode session and what "session" means there, once per agy session, after your preamble.

### Changed
- Profiles show their family in OpenCode's model picker: a profile named "work" now appears as "Antigravity · work", so profiles of the Antigravity, Claude and Codex plugins with the same name are told apart. A name that already says it is shown as it is. Only the displayed name changes: provider IDs, and so existing chats and settings, stay the same.

### Fixed
- Messages agy never got were lost. When the plugin answered a request itself (a cooldown notice, for example), the next turn sent agy only the newest message, so everything in between was dropped. The plugin now keeps a record of which messages it gave agy (kept across a restart) and every turn sends, before the new message and in order, each message since agy's last real reply that agy hasn't had, files included. A local notice, agy's output for a slash command and its report after a wake-up don't count as replies. A message counts as given only once it is written to agy; if that write fails, the next turn sends it. `/btw`, `/bg` and wake-ups are never sent again, and a slash command still runs on its own, with what waited sent next.
- An OpenCode compaction after a plugin or service restart started a new agy session from the plugin's digest instead of having agy compact its own, which has the whole conversation: the proof that the summary was agy's own was kept in memory. It is now kept with the plugin's record of the summary, with the messages agy hadn't been given, and agy compacts in place after a restart too.
- After an automatic compaction that kept several recent messages word for word, agy could get an old message it had already answered instead of your new one. The plugin now remembers each message as you send it and, when the kept stretch goes past what it recorded, gives agy the messages it hasn't had if they are exactly the kept stretch's last ones; otherwise the chat is handed over to a new agy session with the history, as before.
- A handoff that had to shorten a long checkpoint from another model cut its end, where OpenCode keeps the recent messages, your newest request among them. The summary is cut instead, and the recent messages are kept.
- agy's report after a wake-up counted as agy having seen the chat: another model's turn or checkpoint before it was never handed over, and a message a failed turn had taken was never sent again. The plugin marks that report and no longer counts it as a reply.
- The compaction digest (kept for other models, and given to a new agy session after a handoff) nested the previous digest in its objective, cut short, so after a few compactions it held a summary of a summary. It now carries the previous digest's objective forward and keeps the newest part of its context, ahead of what was said since.
- Regenerating a chat's title gave OpenCode's own instruction text ("Here is the conversation so far: ..."), and a chat whose first message was only an attachment got no title. A regenerated title now comes from your latest request, an attachment-only chat is titled "Attachment", and a title you set yourself is kept when nothing different is found.

## 0.4.1 (2026-12-20)

### Added
- A `subagents` tool, for any model in OpenCode: it lists the subagent sessions the chat started, newest first, with each one's state (running, succeeded, failed, interrupted), agent, description, session ID and when its latest run started and ended (`running_only` to see just the running ones). If another plugin (the Claude or Codex one) already registered it, that one is kept.

## 0.4.0 (2026-12-19)

### Added
- OpenCode Desktop 2.6+ support for the desktop GUI. 2.6 replaced Electron with Rune and no longer loads the `dist/gui-experimental.cjs` bundle (OpenCode logged "legacy Electron .cjs GUI bundle is no longer supported" and the ACP pill and popover were gone). `gui/` is the same pill, popover, dialogs and commands as a Psychoscript plugin (`gui/plugin.toml` + `gui/init.ts`, no build step).
- Both GUIs ship in one package and the plugin picks the one the running OpenCode loads. OpenCode reads a GUI from a single `./gui-experimental` export, and no target serves both versions, so the package ships the 2.6+ GUI and the server half asks the running OpenCode's own resolver which format it loads. On OpenCode 2.5 and older it points the export at the legacy bundle and, because OpenCode only re-reads that export when its server starts, restarts the background service (`opencode service restart`) once: only within a minute of the service starting, so no session is interrupted, and once per plugin version. Turn the restart off with `"guiAutoRestart": false` (then restart OpenCode yourself once), or the whole switch with `"guiAutoSwitch": false`. A git checkout used as a `file://` plugin switches too.
- Each profile in Manage has a Check usage fold that shows its quota & resets, so you can check the other profiles without switching to them.

### Changed
- On OpenCode 2.6+, agy's Claude models report at most 432k as their context window. OpenCode 2.6 caps every Claude model at 432k whatever we report, so a 500k profile showed a meter OpenCode never reached. The plugin asks OpenCode whether its `opencode.provider.claude-context-caps` plugin is on, so OpenCode 2.5 and older, and users who opted out, keep the profile's window. Gemini models are unchanged.

### Fixed
- When agy can't switch a chat to the picked model, no prompt is sent: the chat says it couldn't select the model and why, instead of running on the previous model. A quota error while switching now starts the quota cooldown like a quota error in a turn, and structured quota errors from agy are recognised wherever the text ones were.

## 0.3.6 (2026-12-15)

### Fixed
- A subagent run on Antigravity (an OpenCode subagent chat) counted as finished while agy still worked: agy ending its prompt with "waiting for the tests" ended the turn, which hands the parent a "completed" result, and each later report woke the subagent and handed the parent another one. In a subagent's chat the turn now stays open while the commands agy ran are working, agy's report on them comes in the same reply, and nothing wakes it afterwards (what agy says later opens the reply to the parent's next message). Daemons like dev servers don't hold it open.
- Stopping (or cancelling) a subagent run on Antigravity left its commands running; it now cancels them too.
- An agy error reported as the whole reply ("⚠ NOT_FOUND (code 404): ...", "⚠ agent executor error: ...") ended the turn as a success, so a subagent's parent took it as done, and agy could carry on working by itself. The turn now ends as an error with that message, and agy's prompt is cancelled (a normal chat's background commands are still spared).

## 0.3.5 (2026-12-15)

### Fixed
- When agy stopped while OpenCode was running one of its tools (agy exited, or the turn was ended), the tool's result started a new turn that sent agy your last message again, so it redid what you'd asked. The result now ends with a short note, and agy gets nothing until you send a message.
- Deleting a chat that wasn't open in the plugin (for example after a restart) left what the plugin keeps for it: the agy session it maps to, the preamble and compaction records, its provisional title and the files saved for agy. They are removed now, without starting agy. On Linux, if another OpenCode on the same profile has the chat open, its records are left to that one.
- One OpenCode event handler failing (Stop, steer, delete) ended event handling for the rest of the plugin's life, so later Stops and deletes were ignored. Each event is handled on its own now, and a failure is logged.
- If agy's input pipe failed while agy kept running, stopping it later did nothing, and the process could be left behind. It is stopped as usual now.

## 0.3.4 (2026-12-14)

### Fixed
- OpenCode's automatic compaction never counted as agy's own, so agy never compacted its session for it and, with nothing running, the chat moved to a fresh agy session. Checked against a real OpenCode compaction: the summary OpenCode asks for includes the new message that triggered it, which agy hasn't had yet, so the plugin never marked it as agy's own. And the request after the compaction has only the checkpoint, with that message folded into its recent context as text. The plugin now keeps its own record of the summaries it makes, with the messages since agy's last reply, and when the checkpoint comes back puts those back after it: agy compacts in its session, then gets your message. After a plugin reload between the compaction and the next request, the chat is handed over as before.
- New chats got the title "Here is the first message of the conversation: <message> ..." until agy suggested one. OpenCode's title request wraps the first message in its own words; the local title now comes from the message itself.
- A request to the relay over its 8 MB limit could end in a connection reset instead of a "too large" reply, mostly on Windows: the relay closed the connection while the request was still arriving. It now reads and drops the rest for up to 5 seconds before closing.

## 0.3.3 (2026-12-14)

### Added
- agy's commands belong to the chat, not the turn. Running now lists them next to subagents, and keeps background ones after the turn until agy reports their end. A background command's card closes at once ("Started in the background"), so it no longer holds up a message sent with Send now, relayed OpenCode tools, or the end of the turn.
- When agy reports on background work while the chat is idle, the chat is woken and shows agy's follow-up.
- `/btw <question>` asks agy a side question on a copy of its session, without touching the conversation. Sent with Send now during a turn, the answer joins the running reply at once.
- `/bg`, sent with Send now while agy waits on a command, moves that command to the background: the turn ends at once, the command keeps running, and agy's follow-up comes when it ends.
- A turn with no output from agy for 5 minutes gets a notice saying what runs and what you can do (`/btw`, `/bg`, Stop). Nothing is stopped.
- Running now has a Stop button for each command. agy has no way to stop a single command, so the plugin asks agy to stop just that one; the row says it was asked.
- A reset, the OpenCode tools switch or a change in OpenCode's tools for the chat still ends agy's commands, but now says so: the popover warns before the tools switch, the toast names the stopped commands, and the next reply opens with a note naming them.

### Fixed
- Stop no longer kills background commands. With background work running, the plugin asks agy to stop only what the answer was waiting for, instead of cancelling everything. Quota errors no longer cancel either.
- OpenCode's compaction ended agy's commands. OpenCode keeps the newest messages as they are and summarizes the older part, which then ends with the message the first kept reply answers, often a wake-up. The plugin read that as turns agy had never seen, and handed the chat to a fresh agy session. Messages the plugin already gave agy now count as seen, so agy compacts in its running session and its commands go on.
- Returning to agy after another model's turn, or after another model compacted the chat, no longer ends agy's commands. While commands run, agy's session gets what it missed as plain text, as a handoff would; with nothing running, a fresh session starts as before.

## 0.3.2 (2026-12-11)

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
- A chat no longer silently loses its agy conversation when resuming it fails: a new conversation starts only when the stored session is unknown or unreadable, and other failures (sign-in, quota, timeout, crash) end the turn with a message pointing at `/agy-reset`. An empty resume answer from agy now counts as success. (Upstream #13.)
- An agy answer without a model list no longer replaces the cached model catalog with the built-in fallback list. (Upstream #13.)
- Other models' compaction, generate and title requests get agy's tool calls as text, so Anthropic and OpenAI no longer reject that history. (Upstream #12.)
- agy's title suggestions now replace only OpenCode's placeholder title or the plugin's provisional title from your first message, never a title you set; a failed title update is retried. A chat whose first message is only an attachment gets a local "Attachment" title, and `data:` attachments with extra parameters are accepted. (Upstream #12.)
- A `write_to_file` call without its content keeps agy's own card instead of an empty OpenCode write card, bash cards always get a description, and the opt-in tool debug log keeps its hard-link check on Windows. (Upstream #7.)
- Requests to other models no longer lose OpenCode's reasoning-effort markers, which the Anthropic and OpenAI routes use to keep the prompt cache valid when you change effort mid-chat, and another provider's own (native) compaction is no longer replaced by a placeholder. Only agy's own parts are rewritten for other models.
- `session/resume` gets two minutes instead of 20 seconds, and `/agy-reset`, the OpenCode tools switch, model-switch handoffs and deleting the chat cut a slow resume short instead of waiting for it.
- agy's title can still replace the plugin's provisional title after a restart, or when another agy profile named the chat.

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
