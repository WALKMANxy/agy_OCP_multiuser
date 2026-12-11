# Session host: an Antigravity chat that is always reachable

Goal: an Antigravity chat in OpenCode stays reachable while agy works. You can always type,
ask "is everything okay?" without interrupting, stop the current answer without losing
background work, and move a hung command out of the way. Nothing is refused or silently killed
while background work runs. This is Phase 5 of the Claude plugin's `SESSION_HOST.md`, on agy's
own API (ACP).

## 1. What agy gives us (probes, agy 1.5.29 native Windows, 12 Dec 2026)

Probed with a minimal ACP client on the native profile (`agy acp --stdio --process-per-session`,
`claude-sonnet-5-5-low`: the Gemini pool was out of quota), in a scratch directory, `auto` mode.
Commands were PowerShell loops appending to a tick file, so a command's life is visible from
outside. Scripts and logs: `D:\coding\wt\probes\agy` (not part of the repo).

| # | Probe | Result |
|---|---|---|
| 1 | `initialize` | `sessionCapabilities`: `resume`, `close`, `load`, `list`, `additionalDirectories`, **`fork`**. `_meta.antigravity`: `tier`, `systemPrompt.append`, `autoReview`. No extension method for steering, side questions or backgrounding. |
| 9 | Client offers `terminal: true` and `fs` | Never used: agy runs commands itself (`run_command`, kind `execute`) and reports them as `tool_call` / `tool_call_update`. The client cannot keep or background a terminal. |
| 2 | Second `session/prompt` during a foreground command | The first prompt resolves at once with `end_turn` (not `cancelled`). agy answers the new message **while the command keeps running** (6 s, command untouched), and when the command ends it carries on inside the new prompt ("done"). That prompt resolves only after the command ends. |
| 3, 4 | `session/cancel` during a waited command (3 s and 22 s in) | Prompt resolves `cancelled` at once; the command is killed (`failed`, "terminated by signal or canceled"), also after it turned into a task. |
| 5 | Background command (`run_command` with `IsDaemon: true`) | The prompt ends while it runs. Its card stays `in_progress` after the turn; its end arrives later as `tool_call_update completed` with **no prompt running**, and agy then **starts a turn by itself** to report it (`agent_message_chunk` with no prompt). |
| 5 | `session/cancel` with no prompt running, or during a later prompt | **Every** command of the session is killed, background daemons from earlier turns included. There is no "spare background" form. |
| 6, 4 | Waiting on a long command | After `WaitMsBeforeAsync` (10 s) the command becomes a task (`manage_task` `status` / `kill` / `send_input` / `list`); agy waits with a `schedule` timer. Task IDs are not in the client updates. |
| 8 | "Soft stop": a prompt telling agy the user pressed Stop, while a waited command and a daemon run | The running prompt ends at once (`end_turn`); agy answers "Stopped"; both commands keep running. The new prompt itself stays open until the waited command ends (non-daemon commands hold a prompt open; daemons don't). |
| 8 | `session/close` | Cancels the open prompt and kills every command of the session. |
| 6 | `session/fork` while a foreground command runs | New session ID in 1.5 s on the same process. A prompt on the fork is answered in 2.4 s from the shared history (it knew the code word from earlier). The main prompt, its command and its history are untouched: asked afterwards, the main conversation says no side question was asked. The fork sees the running command as cancelled (its own snapshot), so it does not know live state by itself. |

**Consequences**
- Send now already works natively and is better than Claude Code's: agy answers a message at
  once even in the middle of a command, without stopping it (probe 2). The plugin already sends
  steered messages as their own prompt; nothing to add but fixes around background commands.
- A plain `session/cancel` is the only cancel, and it kills background work (probe 5). Stop must
  not send it while background commands run. The native-feeling fallback is a prompt: agy ends
  the running prompt for it at once, and is told what to stop and what to leave (probe 8).
- `/btw` maps onto `session/fork`: same process, shared history, never part of the main
  conversation (probe 6). The plugin adds what the fork can't see: what runs right now.
- "Move a hung command out of the way": agy's commands already become tasks after 10 s; what
  blocks is agy waiting for them and the prompt staying open (probe 8). Telling agy not to wait,
  and ending OpenCode's turn without cancelling, frees the chat; the command lives on.
- Output agy produces on its own (a background command ended, probe 5) arrives with no request
  attached. Today the plugin drops it; it has to wake the chat instead.

## 2. What the plugin did before (0.3.2)

- Send now (inbox `steer`): a text-only message goes to agy at once as a prompt of its own; the
  OpenCode step ends at a safe boundary and the next request continues the same turn.
- Stop, Esc, an execution failure, "OpenCode finished without continuing", a step whose
  continuation never came, or a new request superseding a running turn: all `session/cancel`,
  so all of them killed background commands too.
- A background command kept its card open in the turn: the step for a steered message could not
  end (`handOver` waits for open native tools), relayed Code Mode calls waited up to 60 s for it,
  and at the turn's end the card turned into an error ("ACP did not report a final status").
- Updates arriving with no turn (agy's own report when a background command ended) were dropped.
- Running now listed agy's subagents only, and only during the turn.
- No watchdog: a silent turn was never killed, but also never explained.
- Reset, deleting the chat, switching Code Mode (new ACP session) and a handoff from another
  model end the agy session, killing its commands (explicit actions, unchanged here).

## 3. Design

### 3.1 Commands are the chat's, not the turn's
Every `run_command` agy starts is tracked per chat (`BridgeSession.commands`) from its
`tool_call` to its final `tool_call_update`, whether or not a turn is attached. A command is
**background** when agy started it as a daemon (`IsDaemon`), when it was still running as its
turn ended, or when the user moved it (`/bg`). Running now lists commands next to subagents and
keeps background ones after the turn, until agy reports their end.

A background command's card closes at once ("Started in the background"): it no longer holds
the step for a steered message, relayed OpenCode calls, or the turn's end.

### 3.2 Stop never kills background work
- No background command running: `session/cancel`, as before (it ends the answer and the
  command the answer was waiting for).
- Background commands running: no cancel. The plugin sends agy a prompt that ends the running
  one at once: the user pressed Stop; kill (`manage_task`) only what this answer was waiting
  for; leave the named background commands running; end the turn in one sentence. OpenCode's
  turn ends at once ("Interrupted by user"). That prompt's own reply is not shown.
- A new request superseding a running turn sends nothing extra when background work runs: its
  own prompt supersedes the old one natively. The 2-second "settle" wait (which could end in
  killing the process) is skipped, since nothing was cancelled.
- "OpenCode finished without continuing" and the steer-continuation bound use the same rule.

### 3.3 Wake-ups
Output agy produces while no turn is attached is collected per chat. After a short quiet
spell the chat is woken with a queued synthetic message (`ctx.session.synthetic`, as the
Claude plugin does); the woken turn shows the output and sends nothing to agy. If the user's
own message comes first, the output opens that reply instead. Output of the plugin's own Stop
prompt is dropped, until a background command ends.

### 3.4 `/btw <question>`: ask without interrupting
- Answered on a fork of the live agy session (`session/fork`, same process, no MCP servers,
  same model, `default` mode; every approval or question from the fork is refused), with the
  live state the fork can't see (the commands running, for how long, quiet for how long). The
  fork is closed afterwards. The main conversation never sees the question or the answer.
- Sent with **Send now** during a turn: asked at once; the answer is added to the running reply
  between blocks as soon as it comes. As a normal message (idle, or queued): answered as a local
  reply. The `/btw` message never reaches agy's main conversation, and side answers and notices
  are left out of handoffs to other models.
- No live agy process: nothing runs, so the reply says so (no process is started for it).

### 3.5 `/bg`: move a hung command out of the way
Sent with **Send now** while agy waits on a command: the commands the turn waits on become
background, agy gets a prompt saying not to wait for them (carry on or end the turn; it will be
told when they end), and OpenCode's turn ends at once with a note naming them. agy's follow-up
when they end comes as a wake-up. Otherwise the reply says there is nothing to move.

### 3.6 Watchdog notice
A turn with no output from agy for 5 minutes (not waiting on an approval or on OpenCode) gets
one notice in the reply: what runs and for how long, that nothing was stopped, and what to do
(`/btw`, `/bg`, Stop). Nothing is killed. Another notice comes only after agy spoke again.

## 4. Phases

Each phase: its own commits on `feat/session-host`, tests that fail on the old code where
behaviour changes, a fresh reviewer before merging into `dev`.

0. **Probes and this doc.**
1. **Commands per chat**: routing by ACP session ID, command tracking, background cards close
   at once, Running now lists commands.
2. **Stop spares background work** (3.2).
3. **Wake-ups** for output with no turn (3.3).
4. **`/btw`** on a fork (3.4).
5. **`/bg`** and the **watchdog notice** (3.5, 3.6).

## 5. Known limits and open questions
- **Explicit restarts still kill.** Reset, deleting the chat, switching Code Mode (a new ACP
  session: `session/close` kills every command, probe 8), a handoff after another model's turn,
  a plugin reload. The Claude plugin asks first before a settings change stops background work;
  here that needs a decision (the Code Mode switch is a GUI action with no chat turn to ask in).
- **Killing one command** has no ACP method. Stop with background work asks agy to do it with
  `manage_task`: model-mediated, so not guaranteed. A per-command Stop in Running now would be
  the same request; left out.
- **OpenCode tools while idle**: a self-started agy turn calling OpenCode's tools (Code Mode)
  gets an error, as before (no request to run them in).
- **Fork sessions** stay in agy's own conversation list (ACP has no delete).
- `/btw` and `/bg` are typed commands; Running now has no buttons for them (the GUI is built into
  `dist`, which is not rebuilt here).
- Measured on native Windows only. WSL runs the same agy over a pipe; not probed separately.
