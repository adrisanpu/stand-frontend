import type {
  DriveLane,
  DriveObstacle,
  DriveObstacleKind,
  DriveStageConfig,
  DriveState,
  DriveSteerInput,
} from './driveTypes'

export const DRIVE_CONFIG_VERSION = '1'
export const DRIVE_MAX_DISTANCE = 1_000_000

export const DRIVE_DEFAULT_CONFIG: DriveStageConfig = {
  configVersion: DRIVE_CONFIG_VERSION,
  courseSeed: 202607,
  roadHalfWidth: 4.5,
  initialSpeed: 28,
  maxSpeed: 64,
  speedRampDistance: 2400,
  backdropUrl: '/games/drive/drive-backdrop.webp',
}

export const DRIVE_LANE_OFFSET = 3.0
export const DRIVE_CAR_HALF_WIDTH = 0.82
export const DRIVE_CAR_HALF_LENGTH = 1.85
export const DRIVE_OFFROAD_MARGIN = 0.52

const STEER_RESPONSE_RATE = 10.5
const STEER_RETURN_RATE = 12.0
const STEER_LATERAL_SPEED = 7.6
const CENTRIFUGAL_FACTOR = 0.14
const LOOKAHEAD_DISTANCE = 220
const DESPAWN_BEHIND = 24
const MIN_TRAFFIC_GAP = 22

const LANES: readonly DriveLane[] = [-1, 0, 1]

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.max(min, Math.min(max, value))
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Deterministic [0, 1) hash from integer seed and index. */
export function deterministicUnit(seed: number, index: number): number {
  let x = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul((index + 1) | 0, 0x85ebca6b)) >>> 0
  x ^= x >>> 16
  x = Math.imul(x, 0x7feb352d) >>> 0
  x ^= x >>> 15
  x = Math.imul(x, 0x846ca68b) >>> 0
  x ^= x >>> 16
  return (x >>> 0) / 4294967296
}

/** Smooth continuous speed ramp (m/s) with hard cap at config.maxSpeed. */
export function speedAtDistance(distance: number, config: DriveStageConfig = DRIVE_DEFAULT_CONFIG): number {
  const safeDist = Math.max(0, Number.isFinite(distance) ? distance : 0)
  const ramp = Math.max(1, config.speedRampDistance)
  const progress = clamp(safeDist / ramp, 0, 1)
  const eased = 1 - Math.pow(1 - progress, 1.55)
  return config.initialSpeed + (config.maxSpeed - config.initialSpeed) * eased
}

/** Sunset (0) to vibrant Barcelona neon night (1) progression. */
export function nightProgressAtDistance(distance: number): number {
  return smoothstep(140, 1640, Math.max(0, distance))
}

/**
 * Deterministic signed road curvature (rad/m) at longitudinal distance z.
 * Starts straight for the first ~100 m, then transitions into sweeping coastal curves.
 */
export function courseCurvatureAt(z: number, seed: number = DRIVE_DEFAULT_CONFIG.courseSeed): number {
  const safeZ = Math.max(0, z)
  const intro = smoothstep(45, 145, safeZ)
  if (intro <= 0) return 0
  const intensity = 0.65 + 0.35 * smoothstep(140, 1800, safeZ)
  const p1 = (seed % 97) * 0.061
  const p2 = ((seed >> 3) % 89) * 0.073
  const p3 = ((seed >> 6) % 79) * 0.089
  const wave =
    Math.sin(safeZ * 0.0085 + p1) * 0.58 +
    Math.sin(safeZ * 0.0172 + p2) * 0.30 +
    Math.cos(safeZ * 0.0041 + p3) * 0.12
  return wave * 0.0096 * intro * intensity
}

export function laneCenterX(lane: DriveLane): number {
  return lane * DRIVE_LANE_OFFSET
}

export function offroadHalfLimit(config: DriveStageConfig = DRIVE_DEFAULT_CONFIG): number {
  return Math.max(1.2, config.roadHalfWidth - DRIVE_OFFROAD_MARGIN)
}

export function confirmedDistanceMeters(distance: number): number {
  if (!Number.isFinite(distance) || distance <= 0) return 0
  return Math.min(DRIVE_MAX_DISTANCE, Math.floor(distance))
}

function obstacleSpec(kind: DriveObstacleKind): { width: number; length: number; baseSpeed: number } {
  switch (kind) {
    case 'traffic_car':
      return { width: 1.76, length: 3.9, baseSpeed: 12.5 }
    case 'roadworks':
      return { width: 2.15, length: 2.5, baseSpeed: 0 }
    case 'barrier':
      return { width: 2.25, length: 1.5, baseSpeed: 0 }
  }
}

function pickObstacleKind(u: number): DriveObstacleKind {
  if (u < 0.46) return 'traffic_car'
  if (u < 0.74) return 'roadworks'
  return 'barrier'
}

export function waveSpacingAtDistance(z: number): number {
  const tightness = smoothstep(140, 2200, Math.max(0, z))
  return 92 - 28 * tightness
}

export function spawnWavesUpTo(
  state: DriveState,
  targetZ: number,
  config: DriveStageConfig = DRIVE_DEFAULT_CONFIG
): DriveState {
  if (state.nextWaveZ > targetZ) return state

  const obstacles = state.obstacles.slice()
  let nextWaveZ = state.nextWaveZ
  let nextWaveIndex = state.nextWaveIndex
  let nextObstacleId = state.nextObstacleId
  let prevOpenLane = state.prevOpenLane

  while (nextWaveZ <= targetZ) {
    const uOpen = deterministicUnit(config.courseSeed, nextWaveIndex * 7 + 1)
    const uCount = deterministicUnit(config.courseSeed, nextWaveIndex * 7 + 2)
    const uKindA = deterministicUnit(config.courseSeed, nextWaveIndex * 7 + 3)
    const uKindB = deterministicUnit(config.courseSeed, nextWaveIndex * 7 + 4)
    const uColorA = deterministicUnit(config.courseSeed, nextWaveIndex * 7 + 5)
    const uColorB = deterministicUnit(config.courseSeed, nextWaveIndex * 7 + 6)

    // Guarantee at least one open lane reachable within 1 lane step of the previous wave's open lane.
    const reachableOpen = LANES.filter((lane) => Math.abs(lane - prevOpenLane) <= 1)
    const guaranteedOpen = reachableOpen[Math.floor(uOpen * reachableOpen.length) % reachableOpen.length]
    const blockedCandidates = LANES.filter((lane) => lane !== guaranteedOpen)

    const doubleChance = 0.22 + 0.36 * smoothstep(260, 1700, nextWaveZ)
    const obstacleCount = uCount < doubleChance ? 2 : 1
    const chosenLanes =
      obstacleCount === 2
        ? blockedCandidates
        : [blockedCandidates[Math.floor(uKindB * blockedCandidates.length) % blockedCandidates.length]]

    for (let i = 0; i < chosenLanes.length; i++) {
      const lane = chosenLanes[i]
      const kind = pickObstacleKind(i === 0 ? uKindA : uKindB)
      const spec = obstacleSpec(kind)
      const colorUnit = i === 0 ? uColorA : uColorB
      const zOffset = i === 1 ? 3.5 : 0
      const speedJitter = kind === 'traffic_car' ? (colorUnit - 0.5) * 4.0 : 0
      obstacles.push({
        id: nextObstacleId++,
        kind,
        lane,
        x: laneCenterX(lane),
        z: nextWaveZ + zOffset,
        width: spec.width,
        length: spec.length,
        speed: Math.max(0, spec.baseSpeed + speedJitter),
        colorVariant: Math.floor(colorUnit * 4) % 4,
      })
    }

    prevOpenLane = guaranteedOpen
    nextWaveZ += waveSpacingAtDistance(nextWaveZ)
    nextWaveIndex += 1
  }

  return {
    ...state,
    obstacles,
    nextWaveZ,
    nextWaveIndex,
    nextObstacleId,
    prevOpenLane,
  }
}

export function createInitialDriveState(config: DriveStageConfig = DRIVE_DEFAULT_CONFIG): DriveState {
  const base: DriveState = {
    distance: 0,
    speed: config.initialSpeed,
    carX: 0,
    carHeading: 0,
    wheelAngle: 0,
    roadCurvature: 0,
    nightProgress: 0,
    elapsedSeconds: 0,
    crashed: false,
    crashReason: null,
    crashTime: 0,
    crashSpinDir: 1,
    obstacles: [],
    nextWaveZ: 138,
    nextWaveIndex: 0,
    nextObstacleId: 1,
    prevOpenLane: 0,
  }
  return spawnWavesUpTo(base, LOOKAHEAD_DISTANCE, config)
}

export function checkObstacleCollision(
  carX: number,
  carZ: number,
  obstacle: DriveObstacle
): boolean {
  const halfW = DRIVE_CAR_HALF_WIDTH + obstacle.width * 0.45
  const halfL = DRIVE_CAR_HALF_LENGTH + obstacle.length * 0.45
  return Math.abs(carX - obstacle.x) < halfW && Math.abs(carZ - obstacle.z) < halfL
}

function advanceObstacles(obstacles: readonly DriveObstacle[], dt: number, playerZ: number): DriveObstacle[] {
  const next: DriveObstacle[] = []
  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i]
    if (obs.z < playerZ - DESPAWN_BEHIND) continue
    if (obs.speed <= 0) {
      next.push(obs)
      continue
    }

    let nextZ = obs.z + obs.speed * dt
    // Prevent moving traffic from overtaking into another obstacle wave and creating an impassable wall.
    for (let j = 0; j < obstacles.length; j++) {
      if (i === j) continue
      const other = obstacles[j]
      if (other.z > obs.z && other.z - nextZ < MIN_TRAFFIC_GAP) {
        nextZ = Math.max(obs.z, other.z - MIN_TRAFFIC_GAP)
      }
    }
    next.push({ ...obs, z: nextZ })
  }
  return next
}

export function stepDriveState(
  state: DriveState,
  rawDt: number,
  steerInput: DriveSteerInput,
  config: DriveStageConfig = DRIVE_DEFAULT_CONFIG
): DriveState {
  const dt = clamp(rawDt, 0, 0.05)
  if (dt <= 0) return state

  if (state.crashed) {
    return {
      ...state,
      speed: Math.max(0, state.speed - 42 * dt),
      crashTime: state.crashTime + dt,
    }
  }

  const speed = speedAtDistance(state.distance, config)
  const nextDistance = Math.min(DRIVE_MAX_DISTANCE, state.distance + speed * dt)
  const curvature = courseCurvatureAt(nextDistance, config.courseSeed)

  const targetWheel = steerInput
  const rate = targetWheel !== 0 ? STEER_RESPONSE_RATE : STEER_RETURN_RATE
  const blend = 1 - Math.exp(-rate * dt)
  const wheelAngle = clamp(state.wheelAngle + (targetWheel - state.wheelAngle) * blend, -1, 1)

  const centrifugalVelocity = -curvature * speed * speed * CENTRIFUGAL_FACTOR
  const steerVelocity = wheelAngle * STEER_LATERAL_SPEED
  const nextCarX = state.carX + (steerVelocity + centrifugalVelocity) * dt
  const nextHeading = clamp(wheelAngle * 0.24 + centrifugalVelocity * 0.018, -0.35, 0.35)

  const nextObstacles = advanceObstacles(state.obstacles, dt, nextDistance)
  const offroadLimit = offroadHalfLimit(config)

  if (Math.abs(nextCarX) > offroadLimit) {
    return {
      ...state,
      distance: nextDistance,
      speed,
      carX: clamp(nextCarX, -config.roadHalfWidth - 0.6, config.roadHalfWidth + 0.6),
      carHeading: nextHeading,
      wheelAngle,
      roadCurvature: curvature,
      nightProgress: nightProgressAtDistance(nextDistance),
      elapsedSeconds: state.elapsedSeconds + dt,
      crashed: true,
      crashReason: 'offroad',
      crashTime: 0,
      crashSpinDir: nextCarX >= 0 ? 1 : -1,
      obstacles: nextObstacles,
    }
  }

  for (let i = 0; i < nextObstacles.length; i++) {
    if (checkObstacleCollision(nextCarX, nextDistance, nextObstacles[i])) {
      return {
        ...state,
        distance: nextDistance,
        speed,
        carX: nextCarX,
        carHeading: nextHeading,
        wheelAngle,
        roadCurvature: curvature,
        nightProgress: nightProgressAtDistance(nextDistance),
        elapsedSeconds: state.elapsedSeconds + dt,
        crashed: true,
        crashReason: 'collision',
        crashTime: 0,
        crashSpinDir: nextCarX >= nextObstacles[i].x ? 1 : -1,
        obstacles: nextObstacles,
      }
    }
  }

  const stepped: DriveState = {
    ...state,
    distance: nextDistance,
    speed,
    carX: nextCarX,
    carHeading: nextHeading,
    wheelAngle,
    roadCurvature: curvature,
    nightProgress: nightProgressAtDistance(nextDistance),
    elapsedSeconds: state.elapsedSeconds + dt,
    obstacles: nextObstacles,
  }

  return spawnWavesUpTo(stepped, nextDistance + LOOKAHEAD_DISTANCE, config)
}
