import type { BasketShot } from './basketLogic'

export type BasketStageStatus =
  | 'idle'
  | 'ready'
  | 'starting'
  | 'start-retry'
  | 'playing'
  | 'sending'
  | 'finish-error'
  | 'finished'
  | 'expired'
  | 'blocked'

export type BasketShotGestureInput = {
  startX: number
  startY: number
  endX: number
  endY: number
  durationMs: number
  viewportWidth: number
  viewportHeight: number
}

export type BasketShotOutcome = {
  accepted: boolean
  shot?: BasketShot
  feedback?: string
}

export type BasketStageConfig = {
  status?: BasketStageStatus
  canStart?: boolean
  autoStart?: boolean
  prizeState?: 'open' | 'closing' | 'closed'
  elapsedMs?: number
  durationMs?: number
  shots?: BasketShot[]
  statusMessage?: string | null
  errorMessage?: string | null
  onShoot?: (input: BasketShotGestureInput) => BasketShotOutcome
  onResetPreview?: () => void
  previewMode?: boolean
}

export type BasketStageResult = {
  score: number
  rank: number | null
  shots: BasketShot[]
  expired?: boolean
}
