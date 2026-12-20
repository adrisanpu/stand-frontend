export type ImpostorPhase = 'lobby' | 'word_round' | 'voting' | 'result' | 'finished'

export type ImpostorRole = 'impostor' | 'crew'

export type ImpostorGraphicsStatus = 'loading' | 'ready' | 'lost' | 'unavailable'

export interface ImpostorTurnInfo {
  isMine: boolean
  name: string
}

/**
 * Sanitized per-player round state passed from the platform adapter to the visual Stage.
 * Deliberately excludes tokens, emails, global room state, or CRM/PII fields.
 */
export interface ImpostorRoundView {
  validated: boolean
  phase: ImpostorPhase
  round: number
  inRound: boolean
  role: ImpostorRole | null
  word: string | null
  currentTurn: ImpostorTurnInfo | null
  winner: ImpostorRole | null
  won: boolean | null
}

/**
 * Confirmed server round result reported when a round concludes.
 * Round victory is strictly separate from backend-verified prizeOutcome.
 */
export interface ImpostorStageResult {
  round: number
  inRound: boolean
  role: ImpostorRole | null
  winner: ImpostorRole
  won: boolean | null
}

export interface ImpostorStageConfig {
  /** Authoritative individual round state from adapter/preview. Null before registration/assignment. */
  roundState: ImpostorRoundView | null
  /** Whether the latest background sync failed while keeping the last confirmed state visible. */
  refreshFailed?: boolean
  /** True while a manual retry/recovery request is in flight. */
  recovering?: boolean
  /** Incremented by the host when the user clicks "Reintentar 3D" to reinitialize WebGL. */
  webglRetryKey?: number
  /** When true, the host renders the global WebGL blocker above all layers so Stage does not duplicate it. */
  hostHandlesWebglBlocker?: boolean
  /** Triggered by the user to retry synchronization with the backend after a network error. */
  onRetrySync?: () => void
  /** Reports WebGL lifecycle transitions (ready / lost / unavailable) to the host. */
  onWebglStatusChange?: (status: ImpostorGraphicsStatus, reason?: string) => void
}
