import { Rpc } from "@opencode/plugin/rpc"

export type AcpMode = "auto" | "accept-edits" | "default" | "plan"

export interface AcpSessionState {
  readonly sessionID: string
  readonly mode: AcpMode
  readonly codeModeEnabled: boolean
  readonly starting: boolean
  readonly acpSessionId: string | null
  readonly connected: boolean
  /** The process is warm (started, authenticated) and waits for the first turn's conversation. */
  readonly warmed: boolean
  readonly busy: boolean
  readonly modelCount: number
  readonly relayedToolCount: number
  readonly lastError: string | null
  readonly cooldownUntil: number | null
  /** Only from resetSession / setCodeMode: agy's commands that closing its session stopped. */
  readonly stoppedCommands?: readonly string[]
}

/**
 * Dedupes the GUI's warm requests per session.
 * - One request at a time: renders while a warm RPC is in flight send nothing.
 * - A session that is starting or connected needs no warm. A warmed one is trusted for a
 *   lease (the server releases unused warm processes, and the pill does not poll), after
 *   which one cheap request refreshes it.
 * - A warm that failed or came back unsettled (cooldown, error) is retried after a backoff
 *   that starts at a minute and doubles to fifteen.
 */
export function createWarmGate(options?: {
  readonly now?: () => number
  readonly leaseMs?: number
  readonly backoffMs?: number
  readonly maxBackoffMs?: number
}) {
  const now = options?.now ?? (() => Date.now())
  const leaseMs = options?.leaseMs ?? 5 * 60_000
  const baseBackoff = options?.backoffMs ?? 60_000
  const maxBackoff = options?.maxBackoffMs ?? 15 * 60_000
  const inFlight = new Set<string>()
  const lease = new Map<string, number>()
  const backoff = new Map<string, { until: number; ms: number }>()
  const settled = (s: AcpSessionState | undefined) => !!s && (s.starting || s.warmed || s.connected)
  const block = (key: string) => {
    const ms = Math.min((backoff.get(key)?.ms ?? baseBackoff / 2) * 2, maxBackoff)
    backoff.set(key, { until: now() + ms, ms })
    lease.delete(key)
  }
  return {
    /** True when a warm request should be sent now (and marks it in flight). */
    shouldRequest(key: string, current: AcpSessionState | undefined): boolean {
      if (inFlight.has(key)) return false
      if (current?.starting || current?.connected) return false
      const t = now()
      if (current?.warmed && (lease.get(key) ?? 0) > t) return false
      if ((backoff.get(key)?.until ?? 0) > t) return false
      inFlight.add(key)
      return true
    },
    /** The warm RPC's reply. */
    reply(key: string, next: AcpSessionState): void {
      inFlight.delete(key)
      if (!settled(next)) return block(key)
      backoff.delete(key)
      lease.set(key, now() + leaseMs)
    },
    /** The warm RPC failed. */
    fail(key: string): void {
      inFlight.delete(key)
      block(key)
    },
    /** A state update from elsewhere: a warm that went away is no longer trusted. */
    update(key: string, next: AcpSessionState): void {
      if (!settled(next)) lease.delete(key)
    },
    clear(): void {
      inFlight.clear()
      lease.clear()
      backoff.clear()
    },
  }
}

export interface AcpProfileInfo {
  readonly id: string
  readonly name: string
  readonly runnerType: "native" | "wsl"
  readonly distro: string | null
  readonly binaryPath: string | null
  readonly source: "builtin" | "option" | "registry"
  readonly removable: boolean
  readonly modelCount: number
}

/** Settings for new chats (one set for all profiles); see AcpDefaults in profiles.ts. */
export interface AcpDefaultsInfo {
  readonly codeModeEnabled: boolean
  readonly mode: AcpMode
  readonly rememberLast: boolean
}

const modeEnum = ["auto", "accept-edits", "default", "plan"] as const

const defaultsSchema = {
  type: "object",
  properties: {
    codeModeEnabled: { type: "boolean" },
    mode: { type: "string", enum: modeEnum },
    rememberLast: { type: "boolean" },
  },
  required: ["codeModeEnabled", "mode", "rememberLast"],
  additionalProperties: false,
} as const

const sessionIdSchema = {
  type: "object",
  properties: {
    sessionID: { type: "string" },
    profileId: { type: "string" },
  },
  required: ["sessionID"],
  additionalProperties: false,
} as const

const activityItemsSchema = {
  type: "array",
  items: {
    type: "object",
    properties: {
      id: { type: "string" },
      kind: { type: "string", enum: ["subagent", "command"] },
      label: { type: "string" },
      description: { type: "string" },
      startedAt: { type: "number" },
      toolCount: { type: "integer", minimum: 0 },
      lastAction: { type: "string" },
    },
    required: ["id", "kind", "label", "description", "startedAt", "toolCount"],
    additionalProperties: false,
  },
} as const

const stateSchema = {
  type: "object",
  properties: {
    sessionID: { type: "string" },
    mode: { type: "string", enum: ["auto", "accept-edits", "default", "plan"] },
    codeModeEnabled: { type: "boolean" },
    starting: { type: "boolean" },
    acpSessionId: { anyOf: [{ type: "string" }, { type: "null" }] },
    connected: { type: "boolean" },
    warmed: { type: "boolean" },
    busy: { type: "boolean" },
    modelCount: { type: "number" },
    relayedToolCount: { type: "number" },
    lastError: { anyOf: [{ type: "string" }, { type: "null" }] },
    cooldownUntil: { anyOf: [{ type: "number" }, { type: "null" }] },
    stoppedCommands: { type: "array", items: { type: "string" } },
  },
  required: [
    "sessionID",
    "mode",
    "codeModeEnabled",
    "starting",
    "acpSessionId",
    "connected",
    "warmed",
    "busy",
    "modelCount",
    "relayedToolCount",
    "lastError",
    "cooldownUntil",
  ],
  additionalProperties: false,
} as const

const profileInfoSchema = {
  type: "object",
  properties: {
    id: { type: "string" },
    name: { type: "string" },
    runnerType: { type: "string", enum: ["native", "wsl"] },
    distro: { anyOf: [{ type: "string" }, { type: "null" }] },
    binaryPath: { anyOf: [{ type: "string" }, { type: "null" }] },
    source: { type: "string", enum: ["builtin", "option", "registry"] },
    removable: { type: "boolean" },
    modelCount: { type: "number" },
  },
  required: ["id", "name", "runnerType", "distro", "binaryPath", "source", "removable", "modelCount"],
  additionalProperties: false,
} as const

export interface AcpQuotaBucket {
  readonly id: string
  readonly name: string
  readonly window: string
  readonly remainingFraction: number
  readonly resetTime: string | null
  readonly description: string
}

export interface AcpQuotaGroup {
  readonly name: string
  readonly description: string
  readonly buckets: readonly AcpQuotaBucket[]
}

export interface AcpUsageSummary {
  readonly fetchedAt: number
  readonly groups: readonly AcpQuotaGroup[]
  readonly error: string | null
}

const usageSchema = {
  type: "object",
  properties: {
    fetchedAt: { type: "number" },
    groups: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          description: { type: "string" },
          buckets: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                name: { type: "string" },
                window: { type: "string" },
                remainingFraction: { type: "number" },
                resetTime: { anyOf: [{ type: "string" }, { type: "null" }] },
                description: { type: "string" },
              },
              required: ["id", "name", "window", "remainingFraction", "resetTime", "description"],
              additionalProperties: false,
            },
          },
        },
        required: ["name", "description", "buckets"],
        additionalProperties: false,
      },
    },
    error: { anyOf: [{ type: "string" }, { type: "null" }] },
  },
  required: ["fetchedAt", "groups", "error"],
  additionalProperties: false,
} as const

export const AcpRpc = Rpc.define({
  id: "antigravity-acp",
  methods: {
    getState: {
      input: sessionIdSchema,
      output: stateSchema,
    },
    setMode: {
      input: {
        type: "object",
        properties: {
          sessionID: { type: "string" },
          profileId: { type: "string" },
          mode: { type: "string", enum: ["auto", "accept-edits", "default", "plan"] },
        },
        required: ["sessionID", "mode"],
        additionalProperties: false,
      },
      output: stateSchema,
    },
    setCodeMode: {
      input: {
        type: "object",
        properties: {
          sessionID: { type: "string" },
          profileId: { type: "string" },
          codeModeEnabled: { type: "boolean" },
        },
        required: ["sessionID", "codeModeEnabled"],
        additionalProperties: false,
      },
      output: stateSchema,
    },
    resetSession: {
      input: sessionIdSchema,
      output: stateSchema,
    },
    warmSession: {
      input: {
        type: "object",
        properties: {
          sessionID: { type: "string" },
          profileId: { type: "string" },
        },
        additionalProperties: false,
      },
      output: stateSchema,
    },
    /** Asks every profile's agy for its models now; `updated` is false when it gave no list. */
    refreshModels: {
      input: { type: "object", properties: {}, additionalProperties: false },
      output: {
        type: "object",
        properties: {
          profiles: {
            type: "array",
            items: {
              type: "object",
              properties: {
                profileId: { type: "string" },
                name: { type: "string" },
                updated: { type: "boolean" },
                modelCount: { type: "number" },
              },
              required: ["profileId", "name", "updated", "modelCount"],
              additionalProperties: false,
            },
          },
        },
        required: ["profiles"],
        additionalProperties: false,
      },
    },
    reloadModels: {
      input: {
        type: "object",
        properties: {
          profileId: { type: "string" },
        },
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          modelCount: { type: "number" },
        },
        required: ["modelCount"],
        additionalProperties: false,
      },
    },
    getUsage: {
      input: {
        type: "object",
        properties: {
          force: { type: "boolean" },
          profileId: { type: "string" },
        },
        additionalProperties: false,
      },
      output: usageSchema,
    },
    stopCommand: {
      input: {
        type: "object",
        properties: { sessionID: { type: "string" }, profileId: { type: "string" }, id: { type: "string" } },
        required: ["sessionID", "profileId", "id"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: { asked: { type: "boolean" } },
        required: ["asked"],
        additionalProperties: false,
      },
    },
    getActivity: {
      input: { ...sessionIdSchema, required: ["sessionID", "profileId"] },
      output: {
        type: "object",
        properties: { items: activityItemsSchema },
        required: ["items"],
        additionalProperties: false,
      },
    },
    listProfiles: {
      input: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          profiles: { type: "array", items: profileInfoSchema },
          platform: { type: "string" },
          wslSupported: { type: "boolean" },
          wslDistros: { type: "array", items: { type: "string" } },
        },
        required: ["profiles", "platform", "wslSupported", "wslDistros"],
        additionalProperties: false,
      },
    },
    checkWslDistro: {
      input: {
        type: "object",
        properties: {
          distro: { type: "string" },
          binaryPath: { type: "string" },
        },
        required: ["distro"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          installed: { type: "boolean" },
          resolvedPath: { anyOf: [{ type: "string" }, { type: "null" }] },
          error: { anyOf: [{ type: "string" }, { type: "null" }] },
        },
        required: ["installed", "resolvedPath", "error"],
        additionalProperties: false,
      },
    },
    addProfile: {
      input: {
        type: "object",
        properties: {
          name: { type: "string" },
          id: { type: "string" },
          distro: { type: "string" },
          binaryPath: { type: "string" },
        },
        required: ["name", "distro"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          profile: profileInfoSchema,
          profiles: { type: "array", items: profileInfoSchema },
          agyInstalled: { type: "boolean" },
          agyPath: { anyOf: [{ type: "string" }, { type: "null" }] },
          warning: { anyOf: [{ type: "string" }, { type: "null" }] },
        },
        required: ["profile", "profiles", "agyInstalled", "agyPath", "warning"],
        additionalProperties: false,
      },
    },
    getDefaults: {
      input: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      output: defaultsSchema,
    },
    setDefaults: {
      input: {
        type: "object",
        properties: {
          codeModeEnabled: { type: "boolean" },
          mode: { type: "string", enum: modeEnum },
          rememberLast: { type: "boolean" },
        },
        additionalProperties: false,
      },
      output: defaultsSchema,
    },
    removeProfile: {
      input: {
        type: "object",
        properties: {
          profileId: { type: "string" },
        },
        required: ["profileId"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          removedId: { type: "string" },
          profiles: { type: "array", items: profileInfoSchema },
        },
        required: ["removedId", "profiles"],
        additionalProperties: false,
      },
    },
  },
  events: {
    activityChanged: {
      schema: {
        type: "object",
        properties: {
          profileId: { type: "string" },
          sessionID: { type: "string" },
          items: activityItemsSchema,
        },
        required: ["profileId", "sessionID", "items"],
        additionalProperties: false,
      } as const,
    },
    /** Fresh quota after a finished turn (agy /usage through the 60s cache); drives the pill's circle. */
    usageChanged: {
      schema: {
        type: "object",
        properties: {
          profileId: { type: "string" },
          usage: usageSchema,
        },
        required: ["profileId", "usage"],
        additionalProperties: false,
      } as const,
    },
  },
})
