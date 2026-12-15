import { DIFFICULTY_CURVE, GAMEPLAY_CONFIG } from './gameConfig'

export type MoveDirection = 'up' | 'down' | 'left' | 'right'

export type RowKind = 'sidewalk' | 'road' | 'bike_lane'

export type VehicleKind = 'taxi' | 'bus' | 'car_blue' | 'car_green' | 'car_red' | 'car_purple' | 'van' | 'moped' | 'cyclist'

export type PropKind = 'tree' | 'bench' | 'planter' | 'hedge' | 'bollard' | 'kiosk' | 'bicing'

export type TrafficLightPhase = 'red' | 'amber' | 'green'

export interface RowProp {
  col: number
  kind: PropKind
  blocking: boolean
}

export interface LaneVehicle {
  id: string
  kind: VehicleKind
  /** World X center along the lane */
  x: number
  /** Previous tick world X center (for swept collision check) */
  prevX: number
  /** Footprint length along X in grid cells */
  length: number
  /** Variant seed for cyclist hat color, etc. */
  variant: number
}

export interface TrafficSignalState {
  phase: TrafficLightPhase
  /** Elapsed time inside current cycle (seconds) */
  cycleClock: number
  /** X coordinate where the lead car waits on red/amber */
  stopLineX: number
  /** Side of screen where the signal post stands (-5.5 or +5.5) */
  postX: number
}

export interface WorldRow {
  row: number
  kind: RowKind
  /** Optional crosswalk column for visual readability on roads */
  crosswalkCol: number | null
  props: RowProp[]
  /** Traffic lane configuration (only for road / bike_lane) */
  dir: 1 | -1
  speed: number
  wrapHalfSpan: number
  vehicles: LaneVehicle[]
  signal: TrafficSignalState | null
}

export type FinishReason = 'vehicle' | 'lag'

export interface ImpactDetails {
  reason: FinishReason
  /** Direction vector of knockback (+1 or -1 along X, or 0 for lag) */
  knockDirX: number
  vehicleKind?: VehicleKind
  tick: number
}

export interface PlayerSimState {
  /** Logical integer cell when idle, or destination cell during step */
  col: number
  row: number
  /** Origin cell of active step */
  fromCol: number
  fromRow: number
  /** Continuous ground-plane position for collision & rendering */
  x: number
  zRow: number
  /** Visual jump arc height h = 4*H*u*(1-u) */
  jumpHeight: number
  /** Squash/stretch visual scales (do not affect logical collision) */
  scaleX: number
  scaleY: number
  scaleZ: number
  /** Facing direction for subtle yaw */
  facing: MoveDirection
  /** Active step progress in simulation ticks (0..stepTicks) */
  stepping: boolean
  stepTick: number
  /** Landing recovery bounce timer (ticks) */
  landBounceTick: number
  /** Single buffered input accepted while mid-step */
  queuedDirection: MoveDirection | null
}

export interface SimulationSnapshot {
  tick: number
  seed: string
  status: 'ready' | 'playing' | 'paused' | 'impact' | 'finished'
  bestRow: number
  distanceMeters: number
  hasMovedOnce: boolean
  inactivitySec: number
  inactivityWarning: boolean
  lagBackRow: number
  cameraLeadRow: number
  player: PlayerSimState
  impact: ImpactDetails | null
  activeRowCount: number
}

const VEHICLE_LENGTHS: Record<VehicleKind, number> = {
  taxi: 2.05,
  bus: 3.05,
  car_blue: 1.55,
  car_green: 1.55,
  car_red: 1.55,
  car_purple: 1.55,
  van: 2.0,
  moped: 0.95,
  cyclist: 0.85,
}

const CAR_KINDS: readonly VehicleKind[] = ['car_blue', 'car_green', 'car_red', 'car_purple', 'van']

/** Deterministic string hash -> 32-bit unsigned seed */
export function hashSeed(seed: string): number {
  let h = 2166136261 >>> 0
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0 || 1
}

/** Deterministic Mulberry32 PRNG */
export function createPrng(seed: string): () => number {
  let a = hashSeed(seed)
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Classifies a touch/pointer delta into a tap ('up') or cardinal swipe.
 * Spec section 03:
 * - 20 CSS px threshold distinguishes tap vs swipe.
 * - Exact axis tie prioritizes vertical.
 */
export function classifyPointerGesture(
  dx: number,
  dy: number,
  thresholdPx = GAMEPLAY_CONFIG.swipeThresholdPx,
): MoveDirection {
  const absX = Math.abs(dx)
  const absY = Math.abs(dy)
  if (Math.hypot(dx, dy) < thresholdPx) {
    return 'up'
  }
  if (absY >= absX) {
    return dy <= 0 ? 'up' : 'down'
  }
  return dx > 0 ? 'right' : 'left'
}

/**
 * Validates that a candidate traffic lane provides a genuinely traversable safe window
 * with at least `minReactionMarginMs` plus one full step duration + vehicle footprint clearance.
 */
export function isLaneWindowFair(
  speed: number,
  vehicleLength: number,
  gapClearCells: number,
): boolean {
  if (speed <= 0) return true
  const requiredTimeSec =
    (GAMEPLAY_CONFIG.stepDurationMs + GAMEPLAY_CONFIG.minReactionMarginMs) / 1000
  const playerFootSpan = GAMEPLAY_CONFIG.playerHitHalfWidth * 2
  const requiredClearCells = Math.max(
    DIFFICULTY_CURVE.minSafeGapCells,
    speed * requiredTimeSec + playerFootSpan + 0.5,
  )
  // Also ensure total cycle spacing isn't absurdly cramped for long vehicles like buses
  return gapClearCells >= requiredClearCells && vehicleLength > 0
}

/**
 * Pure deterministic 60 Hz simulation engine for «SUDORÍN · Cruces de Barcelona».
 * Completely decoupled from Three.js/React so it can be unit-tested at 30/60 FPS
 * and guarantees identical physics across all 5 characters.
 */
export class SudorinSimulation {
  readonly seed: string
  private readonly rand: () => number
  private rows = new Map<number, WorldRow>()
  private generatedUpToRow = -1
  private nextVehicleId = 1

  tick = 0
  status: SimulationSnapshot['status'] = 'ready'
  bestRow = 0
  hasMovedOnce = false
  inactivitySec = 0
  lagBackRow = -4.5
  cameraLeadRow = 0
  impact: ImpactDetails | null = null

  player: PlayerSimState

  private presentedBusOnce = false
  private presentedBikeOnce = false
  private presentedSignalOnce = false
  private moduleToggle = 0

  constructor(seed?: string) {
    this.seed = seed && seed.trim().length > 0 ? seed.trim() : `bcn-${Date.now()}`
    this.rand = createPrng(this.seed)
    this.player = this.createInitialPlayer()
    this.bootstrapWorld()
  }

  private createInitialPlayer(): PlayerSimState {
    return {
      col: 0,
      row: 0,
      fromCol: 0,
      fromRow: 0,
      x: 0,
      zRow: 0,
      jumpHeight: 0,
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1,
      facing: 'up',
      stepping: false,
      stepTick: 0,
      landBounceTick: 0,
      queuedDirection: null,
    }
  }

  private bootstrapWorld(): void {
    this.rows.clear()
    this.generatedUpToRow = -5
    // Backdrop sidewalks behind row 0 so the screen starts full of panot/streets
    for (let r = -4; r <= 0; r++) {
      this.rows.set(r, this.createSidewalkRow(r, r === 0))
    }
    this.generatedUpToRow = 0

    if (this.seed === GAMEPLAY_CONFIG.testCrossingSeed) {
      this.generateFixedTestCrossingSeed()
    }
    this.ensureRowsGeneratedAhead()
  }

  /**
   * Builds the deterministic test track from Section 04 ("Prueba de la sensación de cruce"):
   * - Row 0: clear starting sidewalk.
   * - Row 1: single slow Barcelona taxi lane (enter right after taxi -> safely reach Row 2 median;
   *   linger on Row 1 -> struck by the following taxi).
   * - Row 2: safe panot median.
   * - Rows 3-4: 2 opposing lanes (requires checking the second lane before crossing).
   * - Row 5: safe panot median.
   */
  private generateFixedTestCrossingSeed(): void {
    const wrapHalf = 11
    // Row 1: single slow taxi heading +X, first taxi passes col 0 right around t=0.9s, second around t=3.9s
    const row1: WorldRow = {
      row: 1,
      kind: 'road',
      crosswalkCol: 0,
      props: [],
      dir: 1,
      speed: 2.2,
      wrapHalfSpan: wrapHalf,
      signal: null,
      vehicles: [
        this.makeVehicle('taxi', -2.0, 0),
        this.makeVehicle('taxi', -9.2, 1),
        this.makeVehicle('taxi', 5.2, 2),
      ],
    }
    this.rows.set(1, row1)

    // Row 2: wide panot median (center cols -2..+2 kept clear)
    this.rows.set(2, this.createSidewalkRow(2, true))

    // Row 3: first lane of dual crossing (slow green car heading +X)
    this.rows.set(3, {
      row: 3,
      kind: 'road',
      crosswalkCol: 0,
      props: [],
      dir: 1,
      speed: 2.5,
      wrapHalfSpan: wrapHalf,
      signal: null,
      vehicles: [
        this.makeVehicle('car_green', -4.5, 0),
        this.makeVehicle('car_blue', 3.5, 1),
      ],
    })

    // Row 4: second lane opposing (taxi heading -X)
    this.rows.set(4, {
      row: 4,
      kind: 'road',
      crosswalkCol: 0,
      props: [],
      dir: -1,
      speed: 2.8,
      wrapHalfSpan: wrapHalf,
      signal: null,
      vehicles: [
        this.makeVehicle('taxi', 1.8, 0),
        this.makeVehicle('car_red', -6.8, 1),
      ],
    })

    // Row 5: safe panot median
    this.rows.set(5, this.createSidewalkRow(5, true))
    this.generatedUpToRow = 5
  }

  private makeVehicle(kind: VehicleKind, x: number, variant = 0): LaneVehicle {
    return {
      id: `v-${this.nextVehicleId++}`,
      kind,
      x,
      prevX: x,
      length: VEHICLE_LENGTHS[kind],
      variant,
    }
  }

  private createSidewalkRow(row: number, keepCenterClear: boolean): WorldRow {
    const props: RowProp[] = []
    if (row >= 0) {
      // Place tasteful Barcelona street props while always guaranteeing multiple open columns
      const usedCols = new Set<number>()
      const propBudget = keepCenterClear ? 2 : 2 + Math.floor(this.rand() * 2)
      let attempts = 0
      while (props.length < propBudget && attempts < 14) {
        attempts++
        const col = Math.floor(this.rand() * GAMEPLAY_CONFIG.columns) + GAMEPLAY_CONFIG.minCol
        if (usedCols.has(col)) continue
        if (keepCenterClear && Math.abs(col) <= 2) continue
        // Never block column 0 and column +/-1 all at once
        if (col === 0 && (usedCols.has(-1) || usedCols.has(1))) continue
        usedCols.add(col)

        const r = this.rand()
        let kind: PropKind = 'tree'
        if (r < 0.28) kind = 'tree'
        else if (r < 0.5) kind = 'bench'
        else if (r < 0.68) kind = 'planter'
        else if (r < 0.84) kind = 'hedge'
        else if (r < 0.94) kind = 'bollard'
        else kind = Math.abs(col) >= 4 ? 'kiosk' : 'bicing'

        props.push({ col, kind, blocking: true })
      }
    }

    return {
      row,
      kind: 'sidewalk',
      crosswalkCol: null,
      props,
      dir: 1,
      speed: 0,
      wrapHalfSpan: 11,
      vehicles: [],
      signal: null,
    }
  }

  private createTrafficLane(
    row: number,
    kind: 'road' | 'bike_lane',
    dir: 1 | -1,
    speed: number,
    vehicleKinds: VehicleKind[],
    gapCells: number,
    options?: { bikePairs?: boolean; withSignal?: boolean; crosswalkCol?: number | null },
  ): WorldRow {
    const cappedSpeed = Math.min(speed, DIFFICULTY_CURVE.maxVehicleSpeed)
    const maxLen = Math.max(...vehicleKinds.map((k) => VEHICLE_LENGTHS[k]))
    let safeGap = gapCells

    // Fair crossing validator: reject impossible combinations and guarantee safe gap >= 350ms + step
    if (!isLaneWindowFair(cappedSpeed, maxLen, safeGap)) {
      const requiredTimeSec =
        (GAMEPLAY_CONFIG.stepDurationMs + GAMEPLAY_CONFIG.minReactionMarginMs) / 1000
      safeGap = Math.max(
        DIFFICULTY_CURVE.minSafeGapCells + 0.4,
        cappedSpeed * requiredTimeSec + GAMEPLAY_CONFIG.playerHitHalfWidth * 2 + 0.8,
      )
    }

    const wrapHalf = 12
    const totalSpan = wrapHalf * 2
    const vehicles: LaneVehicle[] = []

    if (options?.bikePairs) {
      // Groups of 2 cyclists with shorter intra-pair spacing and wider safe gap after each pair
      const pairSpacing = 1.65
      const pairFootprint = VEHICLE_LENGTHS.cyclist + pairSpacing
      const groupStep = Math.max(pairFootprint + safeGap, 7.6)
      const count = Math.max(1, Math.floor(totalSpan / groupStep))
      const phaseOffset = this.rand() * groupStep
      for (let i = 0; i < count; i++) {
        const baseX = -wrapHalf + phaseOffset + i * groupStep
        const x1 = this.wrapX(baseX, wrapHalf)
        const x2 = this.wrapX(baseX - dir * pairSpacing, wrapHalf)
        vehicles.push(this.makeVehicle('cyclist', x1, i % 2))
        vehicles.push(this.makeVehicle('cyclist', x2, (i + 1) % 2))
      }
    } else {
      const pitch = maxLen + safeGap
      const count = Math.max(2, Math.floor(totalSpan / pitch))
      const actualPitch = totalSpan / count
      const phaseOffset = this.rand() * actualPitch
      for (let i = 0; i < count; i++) {
        const vk = vehicleKinds[i % vehicleKinds.length]
        const x = this.wrapX(-wrapHalf + phaseOffset + i * actualPitch, wrapHalf)
        vehicles.push(this.makeVehicle(vk, x, i))
      }
    }

    const signal: TrafficSignalState | null = options?.withSignal
      ? {
          phase: 'red',
          cycleClock: this.rand() * 2.0,
          stopLineX: dir === 1 ? -5.8 : 5.8,
          postX: dir === 1 ? -5.6 : 5.6,
        }
      : null

    return {
      row,
      kind,
      crosswalkCol: options?.crosswalkCol ?? null,
      props: [],
      dir,
      speed: cappedSpeed,
      wrapHalfSpan: wrapHalf,
      vehicles,
      signal,
    }
  }

  private wrapX(x: number, halfSpan: number): number {
    const span = halfSpan * 2
    let v = x
    while (v > halfSpan) v -= span
    while (v < -halfSpan) v += span
    return v
  }

  /**
   * Generates progressive Barcelona crossing modules according to Section 04:
   * - 1-8 m: single lane at a time, slow taxis & wide 2-row refuges
   * - 9-24 m: 2 opposing lanes between refuges
   * - 25-49 m: presents long bus lane & red bike lane (2-cyclist pairs) separately first, then alternates/combines
   * - 50-79 m: introduces lateral traffic-light start-signal lane
   * - 80+ m: combines learned patterns up to 3 lanes between refuges, alternating intense crossings with breathers
   */
  private generateNextModule(): void {
    const startRow = this.generatedUpToRow + 1
    const crosswalkCol = Math.floor(this.rand() * 5) - 2 // cols -2..+2
    this.moduleToggle++

    if (startRow <= 8) {
      // 1-8 m: single lane + wide 2-row panot refuge
      const dir: 1 | -1 = this.moduleToggle % 2 === 0 ? 1 : -1
      const speed = 1.9 + this.rand() * 0.65
      const kind: VehicleKind = this.rand() < 0.65 ? 'taxi' : CAR_KINDS[Math.floor(this.rand() * CAR_KINDS.length)]
      this.rows.set(
        startRow,
        this.createTrafficLane(startRow, 'road', dir, speed, [kind, 'taxi'], 5.2, { crosswalkCol }),
      )
      this.rows.set(startRow + 1, this.createSidewalkRow(startRow + 1, true))
      this.rows.set(startRow + 2, this.createSidewalkRow(startRow + 2, false))
      this.generatedUpToRow = startRow + 2
      return
    }

    if (startRow <= 24) {
      // 9-24 m: 2 opposing lanes + refuge
      const dir1: 1 | -1 = this.rand() < 0.5 ? 1 : -1
      const dir2: 1 | -1 = (dir1 * -1) as 1 | -1
      const speed1 = 2.2 + this.rand() * 0.8
      const speed2 = 2.4 + this.rand() * 0.85
      this.rows.set(
        startRow,
        this.createTrafficLane(startRow, 'road', dir1, speed1, ['taxi', 'car_blue', 'car_green'], 4.8, {
          crosswalkCol,
        }),
      )
      this.rows.set(
        startRow + 1,
        this.createTrafficLane(startRow + 1, 'road', dir2, speed2, ['car_red', 'taxi', 'van'], 4.9, {
          crosswalkCol,
        }),
      )
      this.rows.set(startRow + 2, this.createSidewalkRow(startRow + 2, false))
      if (startRow <= 16) {
        this.rows.set(startRow + 3, this.createSidewalkRow(startRow + 3, false))
        this.generatedUpToRow = startRow + 3
      } else {
        this.generatedUpToRow = startRow + 2
      }
      return
    }

    if (startRow <= 49) {
      // 25-49 m: introduce long bus lane alone first, then bike lane with 2-cyclist pairs alone, then mix
      if (!this.presentedBusOnce) {
        this.presentedBusOnce = true
        this.rows.set(
          startRow,
          this.createTrafficLane(startRow, 'road', 1, 2.35, ['bus', 'bus'], 5.4, { crosswalkCol }),
        )
        this.rows.set(startRow + 1, this.createSidewalkRow(startRow + 1, true))
        this.rows.set(startRow + 2, this.createSidewalkRow(startRow + 2, false))
        this.generatedUpToRow = startRow + 2
        return
      }
      if (!this.presentedBikeOnce) {
        this.presentedBikeOnce = true
        this.rows.set(
          startRow,
          this.createTrafficLane(startRow, 'bike_lane', -1, 3.1, ['cyclist'], 5.0, {
            bikePairs: true,
          }),
        )
        this.rows.set(startRow + 1, this.createSidewalkRow(startRow + 1, true))
        this.rows.set(startRow + 2, this.createSidewalkRow(startRow + 2, false))
        this.generatedUpToRow = startRow + 2
        return
      }

      const dir1: 1 | -1 = this.moduleToggle % 2 === 0 ? 1 : -1
      const dir2: 1 | -1 = (dir1 * -1) as 1 | -1
      if (this.moduleToggle % 3 === 0) {
        // Bike lane + bus lane separated by refuge or paired
        this.rows.set(
          startRow,
          this.createTrafficLane(startRow, 'bike_lane', dir1, 3.25, ['cyclist'], 4.8, {
            bikePairs: true,
          }),
        )
        this.rows.set(
          startRow + 1,
          this.createTrafficLane(startRow + 1, 'road', dir2, 2.6, ['bus', 'taxi'], 5.2, {
            crosswalkCol,
          }),
        )
        this.rows.set(startRow + 2, this.createSidewalkRow(startRow + 2, false))
        this.generatedUpToRow = startRow + 2
      } else {
        this.rows.set(
          startRow,
          this.createTrafficLane(startRow, 'road', dir1, 2.75, ['bus', 'car_green'], 5.0, {
            crosswalkCol,
          }),
        )
        this.rows.set(
          startRow + 1,
          this.createTrafficLane(startRow + 1, 'road', dir2, 3.1, ['taxi', 'moped', 'car_blue'], 4.6, {
            crosswalkCol,
          }),
        )
        this.rows.set(startRow + 2, this.createSidewalkRow(startRow + 2, false))
        this.generatedUpToRow = startRow + 2
      }
      return
    }

    if (startRow <= 79) {
      // 50-79 m: introduce lateral traffic-light start-signal lane first with space to read it
      if (!this.presentedSignalOnce || this.moduleToggle % 2 === 0) {
        this.presentedSignalOnce = true
        const dir: 1 | -1 = this.moduleToggle % 4 === 0 ? -1 : 1
        this.rows.set(
          startRow,
          this.createTrafficLane(startRow, 'road', dir, 3.8, ['taxi', 'car_red', 'car_blue'], 4.4, {
            crosswalkCol,
            withSignal: true,
          }),
        )
        this.rows.set(startRow + 1, this.createSidewalkRow(startRow + 1, true))
        this.generatedUpToRow = startRow + 1
        return
      }
      // Mix with bike lane or dual road
      const dir: 1 | -1 = this.rand() < 0.5 ? 1 : -1
      this.rows.set(
        startRow,
        this.createTrafficLane(startRow, 'road', dir, 3.3, ['taxi', 'van', 'car_purple'], 4.5, {
          crosswalkCol,
        }),
      )
      this.rows.set(
        startRow + 1,
        this.createTrafficLane(startRow + 1, 'bike_lane', (dir * -1) as 1 | -1, 3.6, ['cyclist'], 4.5, {
          bikePairs: true,
        }),
      )
      this.rows.set(startRow + 2, this.createSidewalkRow(startRow + 2, false))
      this.generatedUpToRow = startRow + 2
      return
    }

    // 80+ m: alternate demanding up-to-3-lane crossings with breathers, capped at maxVehicleSpeed
    const difficultyBoost = Math.min(1.4, (startRow - 80) * 0.012)
    const isBreather = this.moduleToggle % 3 === 0

    if (isBreather) {
      const dir: 1 | -1 = this.rand() < 0.5 ? 1 : -1
      this.rows.set(
        startRow,
        this.createTrafficLane(startRow, 'road', dir, 3.1 + difficultyBoost * 0.5, ['taxi', 'car_green'], 4.8, {
          crosswalkCol,
        }),
      )
      this.rows.set(startRow + 1, this.createSidewalkRow(startRow + 1, false))
      this.rows.set(startRow + 2, this.createSidewalkRow(startRow + 2, false))
      this.generatedUpToRow = startRow + 2
      return
    }

    // Demanding 3-lane module with varied speeds/patterns + capped velocity
    const dir1: 1 | -1 = this.rand() < 0.5 ? 1 : -1
    const dir2: 1 | -1 = (dir1 * -1) as 1 | -1
    const useSignal = this.moduleToggle % 2 === 1
    const useBikeMiddle = this.rand() < 0.45

    this.rows.set(
      startRow,
      this.createTrafficLane(startRow, 'road', dir1, 3.3 + difficultyBoost, ['taxi', 'car_blue', 'van'], 4.4, {
        crosswalkCol,
        withSignal: useSignal,
      }),
    )
    if (useBikeMiddle) {
      this.rows.set(
        startRow + 1,
        this.createTrafficLane(startRow + 1, 'bike_lane', dir2, 3.7 + difficultyBoost * 0.8, ['cyclist'], 4.5, {
          bikePairs: true,
        }),
      )
    } else {
      this.rows.set(
        startRow + 1,
        this.createTrafficLane(startRow + 1, 'road', dir2, 2.9 + difficultyBoost * 0.7, ['bus', 'taxi'], 5.0, {
          crosswalkCol,
        }),
      )
    }
    this.rows.set(
      startRow + 2,
      this.createTrafficLane(startRow + 2, 'road', dir1, 3.8 + difficultyBoost, ['moped', 'car_red', 'taxi'], 4.4, {
        crosswalkCol,
      }),
    )
    this.rows.set(startRow + 3, this.createSidewalkRow(startRow + 3, false))
    this.generatedUpToRow = startRow + 3
  }

  private ensureRowsGeneratedAhead(): void {
    const targetRow = Math.max(this.bestRow, this.player.row) + GAMEPLAY_CONFIG.generateAheadRows
    while (this.generatedUpToRow < targetRow) {
      this.generateNextModule()
    }

    // Recycle rows strictly below backtrack limit so memory & active objects remain bounded
    const minKeepRow = Math.floor(Math.min(this.lagBackRow, this.cameraLeadRow - GAMEPLAY_CONFIG.recycleBehindRows)) - 4
    for (const r of this.rows.keys()) {
      if (r < minKeepRow) {
        this.rows.delete(r)
      }
    }
  }

  getRows(): WorldRow[] {
    return Array.from(this.rows.values()).sort((a, b) => a.row - b.row)
  }

  getRow(row: number): WorldRow | undefined {
    return this.rows.get(row)
  }

  private isCellBlocked(col: number, row: number): boolean {
    if (col < GAMEPLAY_CONFIG.minCol || col > GAMEPLAY_CONFIG.maxCol) return true
    if (row < Math.ceil(this.lagBackRow)) return true
    if (row < 0) return true
    const worldRow = this.rows.get(row)
    if (!worldRow) return false
    return worldRow.props.some((p) => p.blocking && p.col === col)
  }

  /**
   * Accepts a cardinal move input from tap/swipe/keyboard.
   * - If idle, immediately initiates the step on the next/current simulation tick.
   * - If already stepping, keeps at most ONE buffered valid order (the first one).
   */
  requestMove(dir: MoveDirection): boolean {
    if (this.status === 'paused' || this.status === 'impact' || this.status === 'finished') {
      return false
    }

    if (this.player.stepping) {
      if (this.player.queuedDirection === null) {
        this.player.queuedDirection = dir
        return true
      }
      return false
    }

    return this.tryStartStep(dir)
  }

  private tryStartStep(dir: MoveDirection): boolean {
    const dCol = dir === 'left' ? -1 : dir === 'right' ? 1 : 0
    const dRow = dir === 'up' ? 1 : dir === 'down' ? -1 : 0
    const targetCol = this.player.col + dCol
    const targetRow = this.player.row + dRow

    this.player.facing = dir

    if (this.isCellBlocked(targetCol, targetRow)) {
      return false
    }

    if (this.status === 'ready') {
      this.status = 'playing'
    }
    this.hasMovedOnce = true

    this.player.fromCol = this.player.col
    this.player.fromRow = this.player.row
    this.player.col = targetCol
    this.player.row = targetRow
    this.player.stepping = true
    this.player.stepTick = 0
    this.player.landBounceTick = 0

    // Immediate takeoff squash on the accepting tick
    this.player.scaleX = 1.16
    this.player.scaleY = 0.82
    this.player.scaleZ = 1.16

    this.ensureRowsGeneratedAhead()
    return true
  }

  setPaused(paused: boolean): void {
    if (this.status === 'impact' || this.status === 'finished') return
    if (paused) {
      this.status = 'paused'
      this.player.queuedDirection = null
    } else if (this.status === 'paused') {
      this.status = this.hasMovedOnce ? 'playing' : 'ready'
    }
  }

  /**
   * Advances the deterministic simulation by exactly ONE fixed 60 Hz tick (1/60 s).
   */
  stepFixedTick(): void {
    if (this.status === 'paused' || this.status === 'finished') {
      return
    }

    this.tick++
    const dt = GAMEPLAY_CONFIG.fixedDtSec

    // 1. Advance traffic & lateral traffic lights (even when player is standing still!)
    this.updateTraffic(dt)

    if (this.status === 'impact') {
      return
    }

    // 2. Capture player start ground position before stepping
    const prevX = this.player.x
    const prevZRow = this.player.zRow
    let landedThisTick = false

    if (this.player.stepping) {
      this.player.stepTick++
      const u = Math.min(1, this.player.stepTick / GAMEPLAY_CONFIG.stepTicks)
      this.player.x = this.player.fromCol + (this.player.col - this.player.fromCol) * u
      this.player.zRow = this.player.fromRow + (this.player.row - this.player.fromRow) * u
      // Parabolic jump arc: h = 4 * H * u * (1 - u)
      this.player.jumpHeight = 4 * GAMEPLAY_CONFIG.jumpApexCells * u * (1 - u)

      // Smooth mid-air stretch -> landing squash
      if (u < 0.25) {
        this.player.scaleX = 1.12 - u * 0.6
        this.player.scaleY = 0.86 + u * 0.9
        this.player.scaleZ = this.player.scaleX
      } else if (u < 0.85) {
        this.player.scaleX = 0.94
        this.player.scaleY = 1.12
        this.player.scaleZ = 0.94
      } else {
        this.player.scaleX = 1.15
        this.player.scaleY = 0.84
        this.player.scaleZ = 1.15
      }

      if (this.player.stepTick >= GAMEPLAY_CONFIG.stepTicks) {
        this.player.stepping = false
        this.player.x = this.player.col
        this.player.zRow = this.player.row
        this.player.jumpHeight = 0
        this.player.landBounceTick = 6
        landedThisTick = true
      }
    } else if (this.player.landBounceTick > 0) {
      this.player.landBounceTick--
      const k = this.player.landBounceTick / 6
      this.player.scaleX = 1 + 0.14 * k
      this.player.scaleY = 1 - 0.16 * k
      this.player.scaleZ = 1 + 0.14 * k
    } else {
      this.player.scaleX = 1
      this.player.scaleY = 1
      this.player.scaleZ = 1
    }

    // 3. Swept relative vehicle collision check BEFORE awarding landing score!
    // Spec section 03: "Si el mismo instante parece producir aterrizaje y choque,
    // resuelve primero el choque y conserva la última distancia alcanzada a salvo."
    const hit = this.checkSweptVehicleCollision(prevX, prevZRow, this.player.x, this.player.zRow)
    if (hit) {
      this.triggerImpact(hit)
      return
    }

    // 4. Safe landing: award score ONLY for newly surpassed rows
    if (landedThisTick) {
      if (this.player.row > this.bestRow) {
        this.bestRow = this.player.row
        this.inactivitySec = 0
        this.cameraLeadRow = Math.max(this.cameraLeadRow, this.bestRow)
        this.lagBackRow = Math.max(this.lagBackRow, this.cameraLeadRow - GAMEPLAY_CONFIG.maxBacktrackRows)
        this.ensureRowsGeneratedAhead()
      }

      // Execute single queued input right upon landing (non-blocking rapid cadence!)
      const nextDir = this.player.queuedDirection
      this.player.queuedDirection = null
      if (nextDir) {
        this.tryStartStep(nextDir)
      }
    }

    // 5. Inactivity pressure (only starts AFTER the first accepted step!)
    if (this.hasMovedOnce) {
      this.inactivitySec += dt
      if (this.inactivitySec >= GAMEPLAY_CONFIG.inactivityPushStartSec) {
        this.lagBackRow += GAMEPLAY_CONFIG.inactivityPushRowsPerSec * dt
        this.cameraLeadRow = Math.max(
          this.cameraLeadRow,
          this.lagBackRow + GAMEPLAY_CONFIG.maxBacktrackRows * 0.72,
        )
        if (this.lagBackRow >= this.player.zRow - 0.12) {
          this.triggerImpact({
            reason: 'lag',
            knockDirX: 0,
            tick: this.tick,
          })
          return
        }
      }
    }
  }

  private updateTraffic(dt: number): void {
    const totalCycle =
      DIFFICULTY_CURVE.signalRedSec +
      DIFFICULTY_CURVE.signalAmberSec +
      DIFFICULTY_CURVE.signalGreenSec

    for (const row of this.rows.values()) {
      if (row.kind === 'sidewalk' || row.vehicles.length === 0) continue

      let signalAllowsMovement = true
      if (row.signal) {
        row.signal.cycleClock = (row.signal.cycleClock + dt) % totalCycle
        if (row.signal.cycleClock < DIFFICULTY_CURVE.signalRedSec) {
          row.signal.phase = 'red'
          signalAllowsMovement = false
        } else if (
          row.signal.cycleClock <
          DIFFICULTY_CURVE.signalRedSec + DIFFICULTY_CURVE.signalAmberSec
        ) {
          row.signal.phase = 'amber'
          signalAllowsMovement = false
        } else {
          row.signal.phase = 'green'
          signalAllowsMovement = true
        }
      }

      const delta = row.dir * row.speed * dt
      for (const v of row.vehicles) {
        v.prevX = v.x

        // For signal lanes: vehicles already past the stop line keep clearing the road,
        // while approaching vehicles hold visibly behind stopLineX on red/amber.
        if (row.signal && !signalAllowsMovement) {
          const distToStop = (row.signal.stopLineX - v.x) * row.dir
          if (distToStop > 0 && distToStop < 4.5) {
            continue
          }
        }

        const nextX = v.x + delta
        if (nextX > row.wrapHalfSpan) {
          v.x = nextX - row.wrapHalfSpan * 2
          v.prevX = v.x
        } else if (nextX < -row.wrapHalfSpan) {
          v.x = nextX + row.wrapHalfSpan * 2
          v.prevX = v.x
        } else {
          v.x = nextX
        }
      }
    }
  }

  /**
   * Swept ground-plane collision test between player feet and every vehicle in overlapping rows.
   */
  private checkSweptVehicleCollision(
    px0: number,
    pz0: number,
    px1: number,
    pz1: number,
  ): ImpactDetails | null {
    const minRow = Math.floor(Math.min(pz0, pz1) - GAMEPLAY_CONFIG.playerHitHalfDepth)
    const maxRow = Math.ceil(Math.max(pz0, pz1) + GAMEPLAY_CONFIG.playerHitHalfDepth)
    const zMin = Math.min(pz0, pz1) - GAMEPLAY_CONFIG.playerHitHalfDepth
    const zMax = Math.max(pz0, pz1) + GAMEPLAY_CONFIG.playerHitHalfDepth
    const laneHalfDepth = 0.36

    for (let r = minRow; r <= maxRow; r++) {
      const worldRow = this.rows.get(r)
      if (!worldRow || worldRow.kind === 'sidewalk') continue
      if (zMax < r - laneHalfDepth || zMin > r + laneHalfDepth) continue

      for (const v of worldRow.vehicles) {
        // Guard against wraparound jumps (already reset prevX on wrap)
        const halfSumX = v.length * 0.5 + GAMEPLAY_CONFIG.playerHitHalfWidth
        const rel0 = px0 - v.prevX
        const rel1 = px1 - v.x
        const relMin = Math.min(rel0, rel1)
        const relMax = Math.max(rel0, rel1)
        if (relMax >= -halfSumX && relMin <= halfSumX) {
          return {
            reason: 'vehicle',
            knockDirX: worldRow.dir,
            vehicleKind: v.kind,
            tick: this.tick,
          }
        }
      }
    }
    return null
  }

  private triggerImpact(details: ImpactDetails): void {
    if (this.impact) return
    this.impact = details
    this.status = 'impact'
    this.player.stepping = false
    this.player.queuedDirection = null
  }

  markFinished(): void {
    this.status = 'finished'
  }

  getSnapshot(): SimulationSnapshot {
    return {
      tick: this.tick,
      seed: this.seed,
      status: this.status,
      bestRow: this.bestRow,
      distanceMeters: this.bestRow * GAMEPLAY_CONFIG.metersPerRow,
      hasMovedOnce: this.hasMovedOnce,
      inactivitySec: this.inactivitySec,
      inactivityWarning:
        this.hasMovedOnce && this.inactivitySec >= GAMEPLAY_CONFIG.inactivityWarnSec,
      lagBackRow: this.lagBackRow,
      cameraLeadRow: this.cameraLeadRow,
      player: { ...this.player },
      impact: this.impact ? { ...this.impact } : null,
      activeRowCount: this.rows.size,
    }
  }
}
