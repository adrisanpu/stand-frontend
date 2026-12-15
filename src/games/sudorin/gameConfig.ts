/**
 * Centralized, editable gameplay, movement, difficulty, and prize parameters
 * for «SUDORÍN · Cruces de Barcelona».
 *
 * Adjust these starting values directly during mobile field testing.
 */

export const GAMEPLAY_CONFIG = {
  /** Number of playable columns (col = -5..+5, start at 0) */
  columns: 11,
  minCol: -5,
  maxCol: 5,
  /** Meters awarded per newly reached forward row */
  metersPerRow: 1,
  /** Fixed simulation frequency (60 Hz -> 9 ticks per 150 ms step) */
  fixedStepHz: 60,
  fixedDtSec: 1 / 60,
  /** Duration of one grid hop in ms (9 simulation ticks at 60 Hz) */
  stepDurationMs: 150,
  stepTicks: 9,
  /** Visual jump arc apex height in grid cells: h(u) = 4 * H * u * (1 - u) */
  jumpApexCells: 0.25,
  /** CSS pixel distance threshold to distinguish tap vs swipe */
  swipeThresholdPx: 20,
  /** Seconds without advancing best row before showing bottom lag warning */
  inactivityWarnSec: 8,
  /** Seconds without advancing best row before bottom edge starts pushing forward */
  inactivityPushStartSec: 10,
  /** Speed of bottom camera push once inactivity pressure starts (rows/sec) */
  inactivityPushRowsPerSec: 1.0,
  /** Minimum reaction margin (ms) enforced by the fair crossing validator */
  minReactionMarginMs: 350,
  /** Rows generated ahead of current max row */
  generateAheadRows: 30,
  /** Rows kept behind the camera back boundary before recycling */
  recycleBehindRows: 10,
  /** Maximum backstep rows behind camera lead */
  maxBacktrackRows: 6,
  /** Collision half-width/depth of player feet on the ground plane (shared by all 5 avatars) */
  playerHitHalfWidth: 0.28,
  playerHitHalfDepth: 0.26,
  /** Brief impact pause before entering the gachapon machine (ms) */
  impactDelayMs: 320,
  /** Default fixed test seed for validating crossing feel (taxi + median + dual lanes) */
  testCrossingSeed: 'prueba-taxi',
} as const

export const DIFFICULTY_CURVE = {
  /** Speed cap (cells/sec) once difficulty reaches upper plateau */
  maxVehicleSpeed: 5.2,
  /** Minimum traversable gap (in cells) between vehicles on the same lane */
  minSafeGapCells: 3.2,
  /** Traffic light cycle durations for 50-79 m lateral-start lanes (seconds) */
  signalRedSec: 2.2,
  signalAmberSec: 0.7,
  signalGreenSec: 3.1,
} as const

export type PrizeCategoryId = 'descuento' | 'chupito' | 'agua' | 'nada' | 'reto'

export interface PrizeCategoryConfig {
  id: PrizeCategoryId
  label: string
  headline: string
  instruction: string
  redeemable: boolean
  /** Relative draw weight (must be > 0 to be eligible) */
  weight: number
  /** Initial stock (null = unlimited / informational) */
  initialStock: number | null
  /** Accent color for prize card badge */
  accentHex: string
  /** Optional terms or details (editable by the event organizer) */
  details?: string
}

/**
 * Editable stand prize catalog, weights, stock, discount terms, taunts, and challenge copy.
 */
export const PRIZE_CATALOG_CONFIG: Record<PrizeCategoryId, PrizeCategoryConfig> = {
  descuento: {
    id: 'descuento',
    label: 'Descuento',
    headline: '¡Te ha tocado un 15 % de descuento!',
    instruction: 'Enseña este QR en el stand',
    redeemable: true,
    weight: 18,
    initialStock: 40,
    accentHex: '#F9C014',
    details: 'Válido hoy en barra y tienda del stand. Un uso por persona.',
  },
  chupito: {
    id: 'chupito',
    label: 'Chupito',
    headline: '¡Te ha tocado un chupito!',
    instruction: 'Enseña este QR en la barra del stand',
    redeemable: true,
    weight: 16,
    initialStock: 35,
    accentHex: '#F22E65',
    details: 'Recógelo directamente en la barra principal enseñando el código.',
  },
  agua: {
    id: 'agua',
    label: 'Agua',
    headline: '¡Te ha tocado un agua!',
    instruction: 'Enseña este QR en el stand',
    redeemable: true,
    weight: 26,
    initialStock: 60,
    accentHex: '#4FA3F7',
    details: 'Botella fría en el punto de entrega del stand.',
  },
  nada: {
    id: 'nada',
    label: 'Nada',
    headline: 'Hoy no ha tocado',
    instruction: 'Puedes volver a cruzar cuando quieras',
    redeemable: false,
    weight: 25,
    initialStock: null,
    accentHex: '#9C6B8E',
  },
  reto: {
    id: 'reto',
    label: 'Reto',
    headline: '¡Te ha tocado un reto!',
    instruction: 'Enséñale esta pantalla al equipo del stand: ellos te dirán tu reto',
    redeemable: false,
    weight: 15,
    initialStock: null,
    accentHex: '#FF7B47',
    details: '',
  },
}

/**
 * Editable list of humorous "Nada" taunts displayed on non-winning cards.
 */
export const NADA_TAUNTS: readonly string[] = [
  '¡Pedazo de cono! Hoy el premio se lo lleva la mediana.',
  'Ni el taxi frenó para saludarte. ¡Prueba otra vez!',
  'Te ha faltado un panot para la gloria.',
  'El carril bici te ha visto venir desde Diagonal.',
  'Hoy te llevas la experiencia... y un golpe de parachoques.',
]

/**
 * Editable literal challenge text configured by the organization.
 * Leave empty string ('') to display the official fallback:
 * "Enséñale esta pantalla al equipo del stand: ellos te dirán tu reto".
 */
export const CONFIGURED_CHALLENGE_TEXT = ''
