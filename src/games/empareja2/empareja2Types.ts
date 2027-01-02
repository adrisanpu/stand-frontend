export type Empareja2CardSide = 'self' | 'partner'

export type Empareja2GraphicsStatus = 'loading' | 'ready' | 'lost' | 'unavailable'

export interface Empareja2CharacterCard {
  name: string
  imageUrl?: string | null
  illustrated?: boolean
  fallbackUrl?: string | null
  sceneUrl?: string
  portraitFrame?: [scale: number, x?: number, y?: number]
}

export interface Empareja2CatalogPair {
  characters: [Empareja2CharacterCard, Empareja2CharacterCard]
}

export interface Empareja2AssignmentState {
  yourCharacter: Empareja2CharacterCard
  partnerCharacter: Empareja2CharacterCard
  validated?: boolean
}

export interface Empareja2StageResult {
  validated: boolean
  yourCharacterName: string
  partnerCharacterName: string
}

export type Empareja2ValidationFeedbackKind =
  | 'idle'
  | 'wrong_pair'
  | 'network'
  | 'ambiguous'
  | 'already_validated'
  | 'validated'

export interface Empareja2ValidationFeedback {
  kind: Empareja2ValidationFeedbackKind
  message?: string | null
}

export interface Empareja2StageConfig {
  storybook?: boolean
  /** Confirmed server/preview character assignment. Null before assignment (triggers pre-assignment catalog rotation). */
  assignment: Empareja2AssignmentState | null
  /** While present, the reel must land on this player's confirmed assignment. */
  onRevealComplete?: () => void
  onPreviewEncounter?: () => void
  /** Sanitized real event catalog pairs (or local sample pairs in admin preview) for pre-assignment animation. */
  catalogPairs?: readonly Empareja2CatalogPair[]
  catalogStatus?: 'idle' | 'loading' | 'ready' | 'error'
  /** Validation feedback reported by the host/controller (never inferred by Stage). */
  validationFeedback?: Empareja2ValidationFeedback | null
  submittingValidation?: boolean
  recoveringStatus?: boolean
  /** Incremented by the host when user clicks "Reintentar 3D" to reinitialize the WebGL scene. */
  webglRetryKey?: number
  /** When true, the host renders the global WebGL-blocked layer above all overlays so Stage skips a duplicate blocker. */
  hostHandlesWebglBlocker?: boolean
  /** Controls visibility of the two-code validation dock during active play. Defaults to true. */
  showValidationDock?: boolean
  onSubmitPartnerCode?: (partnerCode: string) => void
  onRecoverStatus?: () => void
  onWebglStatusChange?: (status: Empareja2GraphicsStatus, reason?: string) => void
  onFocusCardChange?: (side: Empareja2CardSide | null) => void
  onAssetsReady?: () => void
}

export const EMPAREJA2_PREVIEW_SAMPLE_PAIRS: readonly Empareja2CatalogPair[] = [
  {
    characters: [
      { name: 'Sol', imageUrl: null },
      { name: 'Luna', imageUrl: null },
    ],
  },
  {
    characters: [
      { name: 'Sherlock', imageUrl: null },
      { name: 'Watson', imageUrl: null },
    ],
  },
  {
    characters: [
      { name: 'Don Quijote', imageUrl: null },
      { name: 'Sancho', imageUrl: null },
    ],
  },
  {
    characters: [
      { name: 'Romeo', imageUrl: null },
      { name: 'Julieta', imageUrl: null },
    ],
  },
]
