/**
 * Centralized gameplay, movement and difficulty parameters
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
  /** Collision half-width/depth of player feet on the ground plane (shared by all avatars) */
  playerHitHalfWidth: 0.28,
  playerHitHalfDepth: 0.26,
  /** Brief impact pause before completion (ms) */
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
