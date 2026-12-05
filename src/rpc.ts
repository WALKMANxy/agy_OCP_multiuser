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
}

/**
 * Dedupes the GUI's warm requests per session: a warm counts as done while the session is
 * starting, warmed or connected, and is requested again only after it failed or the
 * process went away.
 */
export function createWarmGate() {
  const requested = new Set<string>()
  const settled = (s: AcpSessionState | undefined) => !!s && (s.starting || s.warmed || s.connected)
  return {
    /** True when a warm request should be sent now (and records it). */
    shouldRequest(key: string, current: AcpSessionState | undefined): boolean {
      if (requested.has(key) && settled(current)) return false
      requested.add(key)
      return true
    },
    /** A warm reply or state update: forget the request unless the warm holds. */
    update(key: string, next: AcpSessionState): void {
      if (!settled(next)) requested.delete(key)
    },
    fail(key: string): void {
      requested.delete(key)
    },
    clear(): void {
      requested.clear()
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

const sessionIdSchema = {
  type: "object",
  properties: {
    sessionID: { type: "string" },
    profileId: { type: "string" },
  },
  required: ["sessionID"],
  additionalProperties: false,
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
