import React from 'react'

export const GAME_MODULE_CONTRACT_VERSION = '1.0' as const

export type GameStagePhase =
  | 'overlay_locked'
  | 'ready'
  | 'playing'
  | 'submitting'
  | 'finished'

export type PrizeOutcome = 'pending' | 'won' | 'lost' | 'not_applicable'

export interface GameStageTheme {
  primary: string
  accent: string
  background: string
  surface: string
  textMain: string
  textSub: string
  mode: 'dark' | 'light'
  clientLogoUrl?: string | null
  gameName?: string
}

/**
 * Sanitized player info passed to decoupled game modules.
 * Deliberately excludes tokens, email, phone, and any CRM/PII fields.
 */
export interface GamePlayerSummary {
  displayName: string
  profilePicUrl?: string | null
  validationCode?: number | null
}

export interface GameStageProps<TConfig = Record<string, unknown>, TResult = unknown> {
  contractVersion: typeof GAME_MODULE_CONTRACT_VERSION
  phase: GameStagePhase
  paused: boolean
  reducedMotion: boolean
  theme: GameStageTheme
  player: GamePlayerSummary | null
  config: TConfig
  result: TResult | null
  prizeOutcome: PrizeOutcome
  submissionError?: string | null
  onReady?: () => void
  onStart?: () => void
  onComplete: (result: TResult) => void
  onRetrySubmit?: () => void
  onStageError?: (error: Error) => void
}

export interface StandaloneGameModule<TConfig = Record<string, unknown>, TResult = unknown> {
  contractVersion: typeof GAME_MODULE_CONTRACT_VERSION
  gameType: string
  StageComponent: React.ComponentType<GameStageProps<TConfig, TResult>>
  usesOverlayShell: true
  showValidationCodeInOverlay?: boolean
  showRankingInOverlay?: boolean
  /** Optional short instructions shown in the pre-play launch overlay. */
  overlayHint?: string
}
