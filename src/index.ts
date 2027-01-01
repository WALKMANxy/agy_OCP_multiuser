import { Plugin, Tool } from "@opencode/plugin/effect"
import { Cause, Effect, Option, Stream } from "effect"
import { agyContextWindow, type AcpDiscoveredModel } from "./acp-client.js"
import {
  ACP_PROVIDER_ID,
  AGY_COMPACTION_METADATA_KEY,
  buildCompactionSummary,
  checkpointWithoutOwnership,
  restoreCheckpointOwnership,
  annotateForeignCheckpoint,
  annotateOwnCheckpoint,
  findUnansweredForeignCheckpoint,
  hasUnseenNonAcpAssistantHistory,
  summaryTailForAgy,
  unansweredPluginMessages,
  summarizeTitleFromMessages,
  sanitizeForAcpModel,
  hasAcpHostedParts,
  sanitizeForNonAcpModel,
  ANTIGRAVITY_APPROVAL_ACTIONS,
  insertDefaultAsk,
  withMessageIdMarker,
} from "./history-sanitizer.js"
import {
  addWslProfileToRegistry,
  checkWslAgyBinary,
  createLatestCallGate,
  listWslDistros,
  readAcpDefaults,
  rememberAcpChoice,
  removeProfileFromRegistry,
  updateAcpDefaults,
  resolveEffectiveProfiles,
  providerDisplayName,
  type AcpProfileConfig,
} from "./profiles.js"
import { AcpRpc, type AcpProfileInfo, type AcpUsageSummary } from "./rpc.js"
import type { AcpActivityChanged } from "./activity.js"
import { SessionBridgeManager } from "./session-bridge.js"
import { redactedErrorMessage } from "./redact.js"
import { createAgyUsageFetcher, createUsagePushFilter } from "./usage.js"
import { ensureGuiExport } from "./gui-compat.js"
import { SUBAGENTS_TOOL_DESCRIPTION, SUBAGENTS_TOOL_INPUT, SUBAGENTS_TOOL_NAME, formatSubagents, listSubagents } from "./subagents-tool.js"
import { blockedSessionTool, insertSessionLinkAsk, sessionLinkTools } from "./session-link.js"
import { detectClaudeContextCap, isClaudeFamily } from "./context-caps.js"

const PACKAGE_ID = "aisdk:antigravity-acp"

/** Bound on reading a chat's stored context from the context hook. */
const HISTORY_READ_MS = 2_000

function buildModelEntries(
  providerID: string,
  models: readonly AcpDiscoveredModel[],
  bridgeGeneration: string,
  contextWindow: number,
  claudeContextCap?: number,
): any[] {
  return models.map((m) => ({
    id: m.id,
    modelID: m.id,
    providerID,
    type: "chat",
    family: m.family ?? m.id,
    name: m.name,
    package: PACKAGE_ID,
    // Per-bridge-generation marker. OpenCode caches LanguageModelV3 objects
    // keyed by {providerID, id, modelID, package, settings, headers, body,
    // limit} and never evicts on plugin reload, so a reloaded plugin would
    // otherwise keep resolving to the disposed bridge's stale LM. Bumping this
    // inert settings field forces a cache miss so turns resolve to the live
    // bridge. Ignored semantically (our sdk/language hooks override everything).
    settings: { antigravityBridgeGeneration: bridgeGeneration },
    capabilities: {
      tools: true,
      // "pdf": OpenCode only passes PDF attachments to models that declare it; the bridge
      // saves them where agy can open them (see attachmentBlocks).
      input: ["text", "image", "pdf"],
      output: ["text"],
    },
    variants: m.variants.map((v) => ({ id: v.id })),
    time: { released: 0 },
    cost: [],
    status: "active",
    enabled: true,
    // The profile's compaction window, not agy's full 1M: OpenCode's meter and its compaction
    // trigger follow where agy compacts (see agyAutoCompactThreshold).
    // OpenCode 2.6+ caps Claude-family models at 432k (unless the user opted out): report that
    // for agy's Claude models, so the meter and compaction trigger match what OpenCode applies.
    limit: {
      context: claudeContextCap && isClaudeFamily(m.family ?? m.id) ? Math.min(contextWindow, claudeContextCap) : contextWindow,
      output: 65536,
    },
  }))
}


interface ProfileRuntime {
  profile: AcpProfileConfig
  readonly bridge: SessionBridgeManager
  readonly getUsage: ReturnType<typeof createAgyUsageFetcher>
  generation: string
}

function toProfileInfo(rt: ProfileRuntime): AcpProfileInfo {
  const { profile, bridge } = rt
  return {
    id: profile.id,
    name: profile.name,
    runnerType: profile.runner.type,
    distro: profile.runner.type === "wsl" ? profile.runner.distro : null,
    binaryPath: profile.runner.binaryPath ?? null,
    source: profile.source,
    removable: profile.removable,
    modelCount: bridge.getModels().length,
  }
}

export default Plugin.define({
  id: ACP_PROVIDER_ID,
  effect: (ctx) =>
    Effect.gen(function* () {
      const rawOptions = (ctx.options ?? {}) as Record<string, unknown>
      // Desktop GUI: point ./gui-experimental at the format this OpenCode loads (Psychoscript plugin.toml
      // from 2.6, the default; legacy .cjs before, applied with one automatic service restart, off with
      // `guiAutoRestart: false`). Off entirely with `guiAutoSwitch: false`, and under tests.
      if (rawOptions.guiAutoSwitch !== false && process.env.NODE_ENV !== "test") {
        void ensureGuiExport("agy-opencode-multiuser", { autoRestart: rawOptions.guiAutoRestart !== false })
      }
      const optionProfiles = Array.isArray(rawOptions.profiles) ? rawOptions.profiles : undefined
      const initial = resolveEffectiveProfiles({ optionProfiles })
      const registryPath = initial.registryPath

      const generationSalt = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
      let generationSeq = 0
      const nextGeneration = () => `${generationSalt}-${++generationSeq}`

      const runtimes = new Map<string, ProfileRuntime>()
      const managedProviderIds = new Set<string>()

      /** Set once the RPC is registered; used to push fresh quota to the GUI. */
      let emitUsageChanged: ((profileId: string, usage: AcpUsageSummary) => void) | undefined
      let emitActivityChanged: ((event: AcpActivityChanged) => void) | undefined

      const createProfileRuntime = (profile: AcpProfileConfig): ProfileRuntime => {
        // After each finished turn (busy -> idle), refresh quota through the 60s cache and push
        // it to the GUI, so the pill's circle follows usage without polling.
        const lastBusy = new Map<string, boolean>()
        const shouldPush = createUsagePushFilter()
        const onStateChanged = (sessionID: string) => {
          let busy = false
          try {
            busy = Boolean(bridge.getState(sessionID).busy)
          } catch {}
          const wasBusy = lastBusy.get(sessionID)
          if (busy) lastBusy.set(sessionID, true)
          else lastBusy.delete(sessionID)
          if (!wasBusy || busy) return
          void getUsage(false)
            .then((usage) => {
              if (shouldPush(usage)) emitUsageChanged?.(profile.id, usage)
            })
            .catch(() => {})
        }
        const bridge = new SessionBridgeManager(ctx, ctx.location.directory, onStateChanged, {
          profileId: profile.id,
          onActivityChanged: (event) => emitActivityChanged?.(event),
          runner: profile.runner,
          readDefaults: () => readAcpDefaults(registryPath),
          // agy reported on background work with no turn attached: a queued message starts a turn
          // that shows it (OpenCode's synthetic input, delivered once the chat is free).
          wakeSession: typeof ctx.session?.synthetic === "function"
            ? (sessionID, text) =>
                Effect.runPromise(
                  ctx.session.synthetic({ sessionID, text, delivery: "queue", resume: true } as any) as Effect.Effect<unknown, unknown>,
                ).then(() => undefined)
            : undefined,
          onCatalogChanged: () => {
            Effect.runFork(ctx.provider.reload().pipe(Effect.catch(() => Effect.void)))
          },
        })
        const getUsage = createAgyUsageFetcher({
          cwd: ctx.location.directory,
          runnerConfig: profile.runner,
        })
        return {
          profile,
          bridge,
          getUsage,
          generation: nextGeneration(),
        }
      }

      const ensureRuntimeLoadedSync = (providerID: string, isOurPackage: boolean): ProfileRuntime | undefined => {
        const existing = runtimes.get(providerID)
        if (existing) return existing
        if (!isOurPackage) return undefined
        try {
          const latest = resolveEffectiveProfiles({ registryPath, optionProfiles })
          const found = latest.profiles.find((p) => p.id === providerID)
          if (found) {
            const rt = createProfileRuntime(found)
            runtimes.set(found.id, rt)
            return rt
          }
        } catch {}
        return undefined
      }

      const resolveRuntime = (profileId?: string): ProfileRuntime => {
        const targetId = profileId?.trim() || ACP_PROVIDER_ID
        const rt = runtimes.get(targetId) ?? runtimes.get(ACP_PROVIDER_ID)
        if (!rt) {
          throw new Error(`Unknown Antigravity profile: ${targetId}`)
        }
        return rt
      }

      const listProfileInfos = (): AcpProfileInfo[] =>
        [...runtimes.values()].map(toProfileInfo)

      for (const profile of initial.profiles) {
        runtimes.set(profile.id, createProfileRuntime(profile))
      }

      yield* Effect.addFinalizer(() =>
        Effect.promise(async () => {
          await Promise.allSettled([...runtimes.values()].map((rt) => rt.bridge.disposeAll()))
        }),
      )

      const staleRuntimes: ProfileRuntime[] = []
      for (const rt of runtimes.values()) {
        const cacheStatus = yield* Effect.promise(() => rt.bridge.loadCachedModels())
        if (cacheStatus.stale) staleRuntimes.push(rt)
      }

      // Asked after setup (forked, never awaited here), so plugin loading can't wait on itself.
      let claudeContextCap: number | undefined
      yield* Effect.forkScoped(
        Effect.promise(() =>
          detectClaudeContextCap(
            typeof ctx.plugin?.list === "function"
              ? () => Effect.runPromise(ctx.plugin.list() as Effect.Effect<unknown, unknown>)
              : undefined,
          ),
        ).pipe(
          Effect.flatMap((cap) => {
            if (cap === claudeContextCap) return Effect.void
            claudeContextCap = cap
            return ctx.provider.reload().pipe(Effect.catch(() => Effect.void))
          }),
        ),
      )

      yield* ctx.provider.transform((editor) => {
        for (const oldId of managedProviderIds) {
          if (!runtimes.has(oldId) && editor.get(oldId as any)) {
            editor.remove(oldId as any)
          }
        }
        managedProviderIds.clear()

        for (const rt of runtimes.values()) {
          managedProviderIds.add(rt.profile.id)
          if (editor.get(rt.profile.id as any)) {
            editor.remove(rt.profile.id as any)
          }
          editor.add({
            info: {
              id: rt.profile.id as any,
              name: providerDisplayName("Antigravity", rt.profile.name),
              activation: "enabled",
              package: PACKAGE_ID,
            } as any,
            models: buildModelEntries(rt.profile.id, rt.bridge.getModels(), rt.generation, agyContextWindow(rt.profile.runner), claudeContextCap) as any,
          })
        }
      })

      // `subagents`: the chat's subagent sessions and their state, for any model. The Claude and
      // Codex plugins may register the same tool: the first one registered is kept.
      const toolDomain = (ctx as any).tool
      if (typeof toolDomain?.transform === "function" && typeof ctx.session?.list === "function") {
        yield* toolDomain.transform((editor: any) => {
          if (editor.get(SUBAGENTS_TOOL_NAME)) return
          editor.add({
            name: SUBAGENTS_TOOL_NAME,
            description: SUBAGENTS_TOOL_DESCRIPTION,
            input: SUBAGENTS_TOOL_INPUT,
            execute: (input: any, context: any) =>
              Effect.promise(async () => {
                try {
                  const { entries, truncated } = await listSubagents(
                    (query) => Effect.runPromise(ctx.session.list(query as any) as Effect.Effect<any, unknown, never>),
                    String(context.sessionID),
                  )
                  return { content: formatSubagents(entries, Date.now(), Boolean(input?.running_only), truncated) }
                } catch (err) {
                  return { content: `Couldn't list this chat's subagents: ${redactedErrorMessage(err)}` }
                }
              }),
          })
        }).pipe(Effect.catch(() => Effect.void)) as Effect.Effect<void>
      }

      // Session linking (session_spawn, session_send, session_list): for any model. The Claude and
      // Codex plugins register the same tools: the first one registered is kept.
      const session = ctx.session as any
      if (typeof toolDomain?.transform === "function" && typeof session?.create === "function" && typeof session?.synthetic === "function") {
        const run = <A>(effect: unknown) => Effect.runPromise(effect as Effect.Effect<A, unknown, never>)
        const linkTools = sessionLinkTools({
          get: (sessionID) => run(session.get({ sessionID })),
          list: (query) => run(session.list(query)),
          create: (input) => run(session.create(input)),
          synthetic: (input) => run(session.synthetic(input)),
          context: (sessionID) => run(session.context({ sessionID })),
          assert: (input) => run((ctx as any).permission.assert(input)),
        })
        yield* toolDomain.transform((editor: any) => {
          for (const tool of linkTools) {
            if (editor.get(tool.name)) continue
            editor.add({
              name: tool.name,
              description: tool.description,
              input: tool.input,
              options: tool.options,
              // A refusal (unknown session, declined approval) is the call's error, not a defect.
              execute: (input: any, context: any) =>
                Effect.tryPromise({
                  try: () => tool.execute(input, context),
                  catch: (err) => new Tool.Error({ message: err instanceof Error ? err.message : String(err) }),
                }),
            })
          }
        }).pipe(Effect.catch(() => Effect.void)) as Effect.Effect<void>
      }
      // OpenCode's own session create and move, refused when called (also from Code Mode): a new
      // session goes through session_spawn, which links it to the chat.
      if (typeof toolDomain?.hook === "function") {
        yield* toolDomain.hook("execute.before", (event: any) => {
          const reason = blockedSessionTool(String(event?.tool ?? ""))
          return reason ? Effect.fail(new Tool.Error({ message: reason })) : Effect.void
        }).pipe(Effect.catch(() => Effect.void)) as Effect.Effect<void>
        yield* toolDomain.hook("execute.after", (event: any) => Effect.sync(() => {
          for (const rt of runtimes.values()) rt.bridge.captureToolResult(String(event?.sessionID), event)
        })).pipe(Effect.catch(() => Effect.void)) as Effect.Effect<void>
      }

      // Register unscoped AISDK hooks once during setup so dynamically added profiles
      // resolve immediately without falling back to npm-installing the virtual package ID.
      yield* ctx.aisdk.hook("sdk", (input) =>
        Effect.sync(() => {
          const providerID = input.model?.providerID
          if (!providerID) return
          const isOurPackage =
            input.package === PACKAGE_ID || input.model?.package === PACKAGE_ID
          const rt = ensureRuntimeLoadedSync(providerID, isOurPackage)
          if (!rt) return
          input.sdk = {
            languageModel: (id: string) => rt.bridge.createLanguageModel(id),
          }
        }),
      )

      yield* ctx.aisdk.hook("language", (input) =>
        Effect.sync(() => {
          const providerID = input.model?.providerID
          if (!providerID) return
          const isOurPackage = input.model?.package === PACKAGE_ID
          const rt = ensureRuntimeLoadedSync(providerID, isOurPackage)
          if (!rt) return
          const id = String(input.model.modelID ?? input.model.id)
          input.language = rt.bridge.createLanguageModel(id)
        }),
      )

      // Thin ACP: zero outer-harness prompt injection. Snapshot the live tool
      // catalog for the Code Mode MCP relay (default on native), then always clear
      // outer system instructions.
      // agy's approval requests use antigravity.* actions. OpenCode's agents start from a
      // catch-all `* -> allow`, so they would never prompt: insert `antigravity.* -> ask` right
      // after that catch-all (agent and user rules after it still win; deny-all agents untouched).
      yield* ctx.agent
        .transform((editor) => {
          for (const agent of editor.list()) {
            editor.update(agent.id, (a) => {
              insertDefaultAsk(a.permissions as any, ANTIGRAVITY_APPROVAL_ACTIONS)
              // Messaging a session the chat isn't linked to asks first (session_send).
              insertSessionLinkAsk(a.permissions as any)
            })
          }
        })
        .pipe(Effect.catch(() => Effect.void))
      yield* Effect.forkScoped(ctx.agent.reload().pipe(Effect.catch(() => Effect.void)))

      /** The chat's stored context (bounded; undefined when it cannot be read in time). */
      const readStoredContext = (sessionID: string) =>
        Effect.suspend(() => ctx.session.context({ sessionID } as any)).pipe(
          Effect.timeoutOption(HISTORY_READ_MS),
          Effect.map((stored) => Option.getOrUndefined(stored as Option.Option<readonly unknown[]>)),
          Effect.catchCause(() => Effect.succeed(undefined)),
        )

      // Each prompt as OpenCode receives it: after a compaction that keeps recent messages verbatim,
      // the new message reaches the plugin only as text, and this is where its ID and text are known.
      yield* ctx.session.hook("prompt", (input) =>
        Effect.sync(() => {
          const prompt = input.prompt as any
          if (typeof input.sessionID !== "string" || typeof input.messageID !== "string" || typeof prompt?.text !== "string") return
          const record = {
            id: input.messageID,
            text: prompt.text,
            attachments: Boolean(prompt.files?.length || prompt.agents?.length || prompt.skills?.length),
          }
          // The chat may run on any profile: each keeps its own record.
          for (const rt of runtimes.values()) rt.bridge.rememberPrompt(input.sessionID, record)
        }),
      )
      yield* ctx.session.hook("context", (input) =>
        Effect.gen(function* () {
          const rt = runtimes.get(input.model.providerID)
          if (rt) {
            // The compaction hook can't mark a checkpoint as agy's own while the new message is still
            // to come: the plugin's record of the summaries it made restores the ownership (and puts
            // back the messages OpenCode folded into the checkpoint).
            if (checkpointWithoutOwnership(input.messages as any[])) {
              yield* Effect.promise(() => rt.bridge.restoreOwnedCheckpoint(input.sessionID, input.messages as any[]).catch(() => undefined))
            }
            // The host may replay a checkpoint without its stored metadata: recover its ownership
            // first, or this profile's own checkpoint would look foreign and never be compacted for.
            if (checkpointWithoutOwnership(input.messages as any[])) {
              restoreCheckpointOwnership(input.messages as any[], yield* readStoredContext(input.sessionID))
            }
            rt.bridge.restoreFoldedTail(input.sessionID, input.messages as any[])
            sanitizeForAcpModel(input.messages as any[])
            // Marks an unanswered foreign checkpoint inside this request's own prompt, so
            // doStream decides the handoff for exactly this request.
            annotateForeignCheckpoint(input.messages as any[], input.model.providerID)
            // This profile's own checkpoint for a known agy session: agy compacts once for it.
            annotateOwnCheckpoint(input.messages as any[], input.model.providerID)
            // User messages carry their OpenCode IDs, so doStream tells a steered message agy
            // already has (and new input) apart by ID, not by position. In a marker text part:
            // OpenCode 2.6 drops a message's metadata on the way to the model.
            input.messages = input.messages.map((message: any) =>
              message.role === "user" ? withMessageIdMarker(message) : message,
            ) as any
            // Tools a failed WSL check turned off come back here, before the tools are picked below.
            yield* Effect.promise(() => rt.bridge.retryCodeMode(input.sessionID))
            rt.bridge.updateContextSnapshot(input.sessionID, {
              systemText: "",
              agent: input.agent,
              tools: input.tools,
            })
            input.system = []
            if (!rt.bridge.getState(input.sessionID).codeModeEnabled) {
              const question = input.tools.question
              input.tools = question ? { question } : {}
            }
          } else {
            sanitizeForNonAcpModel(input.messages as any[], new Set(runtimes.keys()))
          }
        }),
      )

      // agy keeps the full context in its own session, so answer OpenCode's compaction locally:
      // a template-shaped digest (kept for other models) without a model call. The metadata
      // marks the checkpoint as this profile's own, for the agy session that saw it: once
      // OpenCode applies it, the next turn has that session compact (see doStream). No side
      // effects here: OpenCode also precomputes summaries it may never apply.
      // Compaction, generate and title requests don't run the `context` hook: their message list
      // goes to their own hook. For another provider, agy's tool calls would otherwise stay tool
      // calls in the history it receives, which Anthropic Messages and OpenAI Chat can reject.
      // (Ported from upstream system1970/opencode-antigravity-acp#12.)
      // Only histories that hold agy's own parts (a shortcut: the sanitizer touches nothing else).
      const sanitizeForOtherModel = (input: { readonly model: { readonly providerID: string }; messages: unknown[] }) => {
        if (runtimes.has(input.model.providerID)) return
        const ids = new Set(runtimes.keys())
        if (hasAcpHostedParts(input.messages as any[], ids)) sanitizeForNonAcpModel(input.messages as any[], ids)
      }
      yield* ctx.session.hook("generate", (input) => Effect.sync(() => sanitizeForOtherModel(input as any)))

      yield* ctx.session.hook("compaction", (input) =>
        Effect.gen(function* () {
          const rt = runtimes.get(input.model.providerID)
          if (!rt) {
            sanitizeForOtherModel(input as any)
            return
          }
          if (input.result) return
          const providerId = input.model.providerID
          const messages = input.messages as any[]
          // "Own" only when the live agy session has already seen everything being
          // compacted. Otherwise the checkpoint would hide turns it never saw, so leave it
          // unmarked: the next turn then treats it as foreign and hands off (a fresh agy
          // session, which ends the commands the current one runs).
          // An earlier checkpoint in what is compacted again: agy's own when the plugin recorded it
          // so (and agy answered after it), as the context hook sees it.
          yield* Effect.promise(() => rt.bridge.restoreOwnedCheckpoint(input.sessionID, messages).catch(() => undefined))
          // OpenCode passes the new message that triggered the compaction too, and keeps it (folded
          // into the checkpoint): agy not having it yet doesn't make the summary foreign.
          const owner = yield* Effect.promise(() => rt.bridge.checkpointOwner(input.sessionID).catch(() => undefined))
          // Given to that agy session, the record from before a restart included.
          const given = yield* Effect.promise(() => rt.bridge.deliveredTo(input.sessionID, owner).catch(() => () => false))
          const seen =
            !hasUnseenNonAcpAssistantHistory(messages as any, providerId) &&
            !findUnansweredForeignCheckpoint(messages, providerId)
              ? summaryTailForAgy(messages, providerId, given)
              : undefined
          const summary = buildCompactionSummary(messages)
          // Whether the summary is agy's own is settled when the checkpoint comes back (the new
          // message must follow it): the plugin keeps a record, found again by the summary's text.
          if (seen && owner) {
            yield* Effect.promise(() => rt.bridge.rememberOwnedSummary(input.sessionID, summary, owner, seen.pending, seen.tail).catch(() => undefined))
          }
          // A wake-up or /btw is no message of agy's: noted, or nothing would follow the checkpoint.
          const left = unansweredPluginMessages(messages)
          input.result = {
            summary,
            // Marked here only with no messages to put back: the restore puts them back otherwise.
            ...(seen && seen.tail.length === 0
              ? { metadata: { [AGY_COMPACTION_METADATA_KEY]: { profileId: providerId, ...(owner ? { acpSessionId: owner } : {}), ...(left.length ? { left } : {}) } } }
              : {}),
          }
        }),
      )

      // Pass exact sessionID, request kind, and selected variant into LanguageModelV3.doStream via headers
      yield* ctx.session.hook("model.request", (input) =>
        Effect.sync(() => {
          if (!runtimes.has(input.model.providerID)) return
          input.headers["x-opencode-session-id"] = input.sessionID
          input.headers["x-opencode-request-kind"] = input.kind
          input.headers["x-opencode-agent"] = input.agent
          input.headers["x-opencode-variant"] = input.model.variant ?? ""
        }),
      )

      // Avoid burning an ACP session/turn just to auto-title new threads
      yield* ctx.session.hook("title", (input) =>
        Effect.sync(() => {
          if (!runtimes.has(input.model.providerID)) {
            sanitizeForOtherModel(input as any)
            return
          }
          if (input.result) return
          const derived = summarizeTitleFromMessages(input.messages as any[])
          if (derived) {
            input.result = derived
            // A regenerate that found nothing different leaves the title as it is (it may be the
            // user's own): not provisional then.
            const unchanged = (input.messages as any[]).some((m) => Array.isArray(m?.content) &&
              m.content.some((p: any) => typeof p?.text === "string" && p.text.includes(`\nCurrent title: ${derived}\n`)))
            // Provisional: agy's own title suggestion may still replace it (a title the user set may not).
            if (!unchanged) runtimes.get(input.model.providerID)?.bridge.noteLocalTitle(input.sessionID, derived)
          }
        }),
      )

      /** Overlapping picks of one setting: only the latest is remembered. */
      const choiceGate = createLatestCallGate<"mode" | "codeModeEnabled">()
      /** "Remember my last choice": a pick in the popover becomes the next new chat's default. */
      const rememberChoice = async (choice: Parameters<typeof rememberAcpChoice>[1]): Promise<void> => {
        try {
          // Within the same locked read-modify-write, rememberLast is checked again.
          await rememberAcpChoice(registryPath, choice)
        } catch (err) {
          console.warn(`[${ACP_PROVIDER_ID}] could not remember the last choice: ${err instanceof Error ? err.message : String(err)}`)
        }
      }

      const rpcReg = yield* ctx.rpc.register(AcpRpc, {
        getState: (input) => {
          const { sessionID, profileId } = input as { sessionID: string; profileId?: string }
          return Effect.sync(() => resolveRuntime(profileId).bridge.getState(sessionID))
        },
        setMode: (input) => {
          const { sessionID, profileId, mode } = input as {
            sessionID: string
            profileId?: string
            mode: "auto" | "accept-edits" | "default" | "plan"
          }
          const isLatest = choiceGate.begin("mode")
          return Effect.promise(async () => {
            const state = await resolveRuntime(profileId).bridge.setMode(sessionID, mode)
            // Only the latest pick, and only when the thread confirms it.
            if (isLatest() && state.mode === mode) await rememberChoice({ mode })
            return state
          })
        },
        setCodeMode: (input) => {
          const { sessionID, profileId, codeModeEnabled } = input as {
            sessionID: string
            profileId?: string
            codeModeEnabled: boolean
          }
          const isLatest = choiceGate.begin("codeModeEnabled")
          return Effect.promise(async () => {
            const state = await resolveRuntime(profileId).bridge.setCodeMode(sessionID, codeModeEnabled)
            if (isLatest() && state.codeModeEnabled === codeModeEnabled) await rememberChoice({ codeModeEnabled })
            return state
          })
        },
        resetSession: (input) => {
          const { sessionID, profileId } = input as { sessionID: string; profileId?: string }
          return Effect.promise(() => resolveRuntime(profileId).bridge.resetSession(sessionID))
        },
        warmSession: (input) => {
          const { sessionID, profileId } = input as { sessionID?: string; profileId?: string }
          return Effect.promise(() => resolveRuntime(profileId).bridge.warmSession(sessionID))
        },
        reloadModels: (input) => {
          const { profileId } = (input ?? {}) as { profileId?: string }
          return Effect.gen(function* () {
            const rt = resolveRuntime(profileId)
            const { models, refreshed } = yield* Effect.promise(() => rt.bridge.refreshModels({ force: true }))
            if (!refreshed) return yield* Effect.die(new Error("agy gave no models; the list is unchanged."))
            rt.generation = nextGeneration()
            yield* ctx.provider.reload()
            return { modelCount: models.length }
          }).pipe(Effect.orDie)
        },
        refreshModels: () =>
          Effect.gen(function* () {
            const results = yield* Effect.promise(() => Promise.all([...runtimes.values()].map(async (rt) => {
              const { refreshed, changed } = await rt.bridge.refreshModels({ force: true }).catch(() => ({ refreshed: false, changed: false }))
              if (changed) rt.generation = nextGeneration()
              return { changed, info: { profileId: rt.profile.id, name: rt.profile.name, updated: refreshed, modelCount: rt.bridge.getModels().length } }
            })))
            if (results.some((result) => result.changed)) yield* ctx.provider.reload()
            return { profiles: results.map((result) => result.info) }
          }).pipe(Effect.orDie),
        getUsage: (input) => {
          const { force, profileId } = (input ?? {}) as { force?: boolean; profileId?: string }
          return Effect.promise(() => resolveRuntime(profileId).getUsage(Boolean(force)))
        },
        stopCommand: (input) => {
          const { sessionID, profileId, id } = input as { sessionID: string; profileId: string; id: string }
          return Effect.sync(() => ({ asked: runtimes.get(profileId)?.bridge.stopCommand(sessionID, id) ?? false }))
        },
        getActivity: (input) => {
          const { sessionID, profileId } = input as { sessionID: string; profileId: string }
          return Effect.sync(() => runtimes.get(profileId)?.bridge.getActivity(sessionID) ?? { items: [] })
        },
        listProfiles: () =>
          Effect.promise(async () => {
            const wslDistros = await listWslDistros()
            return {
              profiles: listProfileInfos(),
              platform: process.platform,
              wslSupported: process.platform === "win32",
              wslDistros: [...wslDistros],
            }
          }),
        checkWslDistro: (input) => {
          const { distro, binaryPath } = input as { distro: string; binaryPath?: string }
          return Effect.promise(() => checkWslAgyBinary(distro, binaryPath))
        },
        addProfile: (input) => {
          const { name, id, distro, binaryPath } = input as {
            name: string
            id?: string
            distro: string
            binaryPath?: string
          }
          return Effect.gen(function* () {
            if (process.platform !== "win32") {
              return yield* Effect.fail(
                new Error("Adding WSL2 Antigravity profiles is currently supported on Windows only."),
              )
            }
            const stored = yield* Effect.tryPromise({
              try: () => addWslProfileToRegistry(registryPath, { name, id, distro, binaryPath }, new Set(runtimes.keys())),
              catch: (err) => err,
            })
            const profile: AcpProfileConfig = {
              id: stored.id,
              name: stored.name,
              runner: stored.runner,
              source: "registry",
              removable: true,
            }
            const rt = createProfileRuntime(profile)
            runtimes.set(profile.id, rt)
            yield* Effect.promise(() => rt.bridge.loadCachedModels())
            const safeDistro = stored.runner.type === "wsl" ? stored.runner.distro : distro.trim()
            const check = yield* Effect.promise(() => checkWslAgyBinary(safeDistro, binaryPath))
            yield* ctx.provider.reload()
            if (check.installed) {
              Effect.runFork(
                Effect.promise(() => rt.bridge.refreshModelsInBackground()).pipe(
                  Effect.catch(() => Effect.void),
                ),
              )
            }
            // safeDistro passed assertValidWslDistroName in addWslProfileToRegistry.
            const warning = check.installed
              ? null
              : `agy was not found in WSL2 distro "${safeDistro}". Run: wsl -d ${safeDistro} -- bash -lc "curl -fsSL https://antigravity.google/cli/install.sh | bash && agy acp --login"`
            return {
              profile: toProfileInfo(rt),
              profiles: listProfileInfos(),
              agyInstalled: check.installed,
              agyPath: check.resolvedPath,
              warning,
            }
          }).pipe(Effect.orDie)
        },
        getDefaults: () => Effect.sync(() => readAcpDefaults(registryPath)),
        // Validation rejects null, non-objects and unknown keys; an empty patch writes nothing.
        setDefaults: (input) =>
          Effect.tryPromise({ try: () => updateAcpDefaults(registryPath, input), catch: (err) => err }).pipe(Effect.orDie),
        removeProfile: (input) => {
          const { profileId } = input as { profileId: string }
          return Effect.gen(function* () {
            const id = profileId.trim().toLowerCase()
            const rt = runtimes.get(id)
            if (!rt || !rt.profile.removable) {
              return yield* Effect.fail(new Error(`Profile "${id}" cannot be removed.`))
            }
            yield* Effect.tryPromise({ try: () => removeProfileFromRegistry(registryPath, id), catch: (err) => err })
            runtimes.delete(id)
            yield* Effect.promise(() => rt.bridge.disposeAll())
            yield* ctx.provider.reload()
            return {
              removedId: id,
              profiles: listProfileInfos(),
            }
          }).pipe(Effect.orDie)
        },
      })
      emitUsageChanged = (profileId, usage) => {
        Effect.runFork(rpcReg.events.emit("usageChanged", { profileId, usage } as any).pipe(Effect.catch(() => Effect.void)))
      }
      emitActivityChanged = (event) => {
        Effect.runFork(rpcReg.events.emit("activityChanged", { ...event }).pipe(Effect.catch(() => Effect.void)))
      }

      for (const rt of staleRuntimes) {
        yield* Effect.forkScoped(
          Effect.promise(() => rt.bridge.refreshModelsInBackground()).pipe(
            Effect.catch(() => Effect.void),
          ),
        )
      }

      // Ensure Stop / Esc / failures / session deletion interrupt or dispose `agy acp` cleanly
      yield* Effect.forkScoped(
        ctx.event
          .subscribe({
            types: [
              "session.execution.interrupted",
              "session.execution.failed",
              "session.execution.succeeded",
              "session.deleted",
              "session.inbox.enqueued",
              "session.inbox.cancelled",
              "session.inbox.delivery.changed",
            ],
          })
          .pipe(
            // Each event on its own: a handler that throws or fails is logged, and the next events
            // are still handled (one failure must not end the subscription for the plugin's life).
            Stream.runForEach((evt: any) => Effect.suspend(() => {
              const sid = evt?.data?.sessionID
              if (typeof sid !== "string" || sid.length === 0) {
                return Effect.void
              }
              // These never pass the `prompt` hook (see there): remembered from here.
              const queued = evt.type === "session.inbox.enqueued" && evt.data.item?.type === "synthetic" ? evt.data.item.payload : undefined
              if (typeof queued?.text === "string" && typeof evt.data.inboxID === "string") {
                for (const rt of runtimes.values()) rt.bridge.rememberPrompt(sid, { id: evt.data.inboxID, text: queued.text, attachments: Boolean(queued.files?.length) })
              }
              // A deleted chat reaches every profile, open here or not: its stored data goes too.
              const targets = [...runtimes.values()].filter((rt) => evt.type === "session.deleted" || rt.bridge.hasSession(sid))
              if (targets.length === 0) return Effect.void
              // Send now: a text-only message sent while a turn runs goes to agy at once. With files,
              // skills or agents only OpenCode can hand it over: the turn's step ends soon for it.
              const inboxID = evt.data.inboxID
              if (evt.type === "session.inbox.enqueued") {
                const item = evt.data.item
                const payload = item?.payload
                // A subagent's result or another session's message (synthetic) too: agy gets it
                // mid-answer, as Claude Code would, not only once its whole answer ends.
                if ((item?.type === "user" || item?.type === "synthetic") && item.delivery === "steer" && typeof payload?.text === "string") {
                  if (payload.files?.length || payload.skills?.length || payload.agents?.length) {
                    return Effect.sync(() => targets.forEach((rt) => rt.bridge.requestDelivery(sid, inboxID)))
                  }
                  return Effect.sync(() => void targets.some((rt) => rt.bridge.steerSession(sid, inboxID, payload.text)))
                }
                return Effect.void
              }
              if (evt.type === "session.inbox.cancelled") {
                return Effect.sync(() => targets.forEach((rt) => rt.bridge.cancelSteer(sid, inboxID)))
              }
              if (evt.type === "session.inbox.delivery.changed") {
                return Effect.sync(() => targets.forEach((rt) => rt.bridge.steerDeliveryChanged(sid, inboxID, evt.data.delivery)))
              }
              if (evt.type === "session.execution.succeeded") {
                return Effect.promise(() => Promise.allSettled(targets.map((rt) => rt.bridge.endDetachedTurn(sid))))
              }
              return Effect.promise(async () => {
                await Promise.allSettled(
                  targets.map((rt) =>
                    evt.type === "session.deleted"
                      ? rt.bridge.deleteSession(sid)
                      : rt.bridge.handleInterrupt(
                          sid,
                          evt.type === "session.execution.interrupted"
                            ? "Interrupted by user"
                            : "Session execution failed",
                          evt.type === "session.execution.interrupted" ? "cancelled" : "failed",
                        ),
                  ),
                )
              })
            }).pipe(
              Effect.catchCause((cause) =>
                Effect.logWarning("Antigravity ACP: an OpenCode event handler failed", {
                  eventType: evt?.type,
                  error: redactedErrorMessage(Cause.squash(cause)),
                }),
              ),
            )),
            Effect.catch(() => Effect.void),
          ),
      )

      yield* Effect.logInfo("Antigravity ACP plugin loaded", {
        directory: ctx.location.directory,
        profiles: [...runtimes.keys()],
      })
    }).pipe(Effect.orDie),
})
