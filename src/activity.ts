export interface AcpActivityItem {
  readonly id: string
  /** An agy subagent, or a shell command agy started (shown until agy reports its end). */
  readonly kind: "subagent" | "command"
  readonly label: string
  readonly description: string
  readonly startedAt: number
  readonly toolCount: number
  readonly lastAction?: string
}

export interface AcpActivitySnapshot {
  readonly items: readonly AcpActivityItem[]
}

export interface AcpActivityChanged extends AcpActivitySnapshot {
  readonly profileId: string
  readonly sessionID: string
}

export function formatActivityElapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(seconds / 60)
  return minutes ? `${minutes}m ${seconds % 60}s` : `${seconds}s`
}
