import type { StackConfig, StackPlacement } from './stackLogic'

export type StackStageLabels = {
  blocksLabel?: string
  pauseLabel?: string
  resumeLabel?: string
  pausedLabel?: string
  placeLabel?: string
  placingLabel?: string
  tapHint?: string
  startLabel?: string
  retryLabel?: string
  perfectLabel?: string
  perfectSubLabel?: string
  sceneAriaLabel?: string
  loadingLabel?: string
  webglUnavailableTitle?: string
  webglLostTitle?: string
  webglNoticeBody?: string
  retry3dLabel?: string
  readyHint?: string
}

export type StackStageConfig = {
  /** Authoritative STACK configuration (or preview config). Defaults to DEFAULT_STACK_CONFIG. */
  stackConfig?: StackConfig
  /** Optional override for the decorative backdrop image URL. */
  backdropUrl?: string
  /** Action label for the start CTA when phase === 'ready'. */
  startLabel?: string
  /** Retry CTA label for submission/start errors. */
  retryLabel?: string
  /** Optional status message displayed on stage (submitting / error / blocked). */
  statusMessage?: string | null
  /** Optional non-fatal storage warning displayed subtly on stage. */
  warningMessage?: string | null
  /** Disable starting while controller is in a non-playable or locked state. */
  canStart?: boolean
  autoStart?: boolean
  /** Increment to reset stage state (used by isolated admin preview). */
  resetNonce?: number
  labels?: StackStageLabels
}

export type StackStageResult = {
  score: number
  placements: readonly StackPlacement[]
}

export type StackAttemptPhase =
  | 'ready'
  | 'starting'
  | 'playing'
  | 'submitting'
  | 'finished'
  | 'blocked'
  | 'excluded'
  | 'error'

export type StackAttemptView = {
  phase: StackAttemptPhase
  attemptId?: string
  activeConfig?: StackConfig
  score?: number
  rank?: number | null
  errorMessage?: string
  storageWarning?: string
  canRetryStart?: boolean
  canRetryFinish?: boolean
  needsBackendUpdate?: boolean
}
