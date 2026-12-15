export const DEFAULT_LETRAS_WORD = 'STAND'
export const DEFAULT_LETRAS_PRIMARY_COLOR = '#1B7F5C'
export const DEFAULT_LETRAS_ACCENT_COLOR = '#D4A037'

export type LetrasGraphicsStatus = 'loading' | 'ready' | 'lost' | 'unavailable'

export type LetrasPlayPhase = 'idle' | 'collecting' | 'finished'

export interface LetrasStageColors {
  primaryColor: string
  accentColor: string
}

export interface LetrasPlayState {
  revision: number
  phase: LetrasPlayPhase
  slots: Array<string | null>
  /** True when the player's own sticker has been stuck in the album (or word is finished). */
  ownStickerStuck?: boolean
  /** Optional index of the most recently stuck slot to highlight/animate. */
  lastStuckIndex?: number | null
}

export interface LetrasFeedback {
  kind: 'added' | 'error' | 'network' | 'ambiguous' | 'reset' | 'finished'
  message: string
}

export interface LetrasStageConfig {
  objectiveWord: string
  stageColors?: Partial<LetrasStageColors>
  /** Assigned letter for the current player (null before registration/assignment). */
  ownLetter: string | null
  /** Current sanitized album progress from backend or local preview adapter. */
  play: LetrasPlayState
  /** Inline feedback message from the controller or preview adapter. */
  feedback?: LetrasFeedback | null
  submitting?: boolean
  recovering?: boolean
  /** Whether to show the bottom code input & reset dock during play. */
  showPlayDock?: boolean
  /** External retry counter controlled by OverlayGameHost when recovering WebGL. */
  webglRetryKey?: number
  /** When true, the host renders the full-screen WebGL blocker above all overlays. */
  hostHandlesWebglBlocker?: boolean
  onWebglStatusChange?: (status: LetrasGraphicsStatus, reason?: string) => void
  onSubmitCode?: (code: string) => void
  onResetWord?: () => void
  onRecoverStatus?: () => void
}

export interface LetrasStageResult {
  validated: true
  objectiveWord: string
  slots: string[]
}

export function normalizeObjectiveWord(raw?: string | null): string {
  const letters = (raw || '')
    .trim()
    .replace(/[^\p{L}]/gu, '')
    .toUpperCase()
    .slice(0, 40)
  return letters.length > 0 ? letters : DEFAULT_LETRAS_WORD
}

export function normalizeHexColor(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback
  const trimmed = raw.trim()
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toUpperCase() : fallback
}

export function normalizeLetrasHex(raw: unknown, fallback: string): string {
  return normalizeHexColor(raw, fallback)
}

export function emptySlotsForWord(word: string): Array<string | null> {
  return Array.from(normalizeObjectiveWord(word), () => null)
}
