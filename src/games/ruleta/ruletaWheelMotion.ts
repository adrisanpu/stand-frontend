export const TAU = Math.PI * 2
/** Total spin animation duration (ms): ~7.2 seconds with extended ball orbit and smooth deceleration. */
export const SPIN_DURATION = 7200
/** Short gentle settle duration (ms) when prefers-reduced-motion is active. */
export const REDUCED_SPIN_DURATION = 320

export type BallPose = {
  /** Clockwise angle from 12 o'clock (top) in radians. */
  angle: number
  /** Radial distance from wheel center in world units. */
  radius: number
  /** Elevation above the wheel face in world units. */
  z: number
}

export function spinDurationMs(reducedMotion = false): number {
  return reducedMotion ? REDUCED_SPIN_DURATION : SPIN_DURATION
}

export function targetWheelAngle(index: number, count: number, reducedMotion = false): number {
  if (!Number.isSafeInteger(count) || count < 1 || !Number.isSafeInteger(index) || index < 0 || index >= count) {
    throw new Error('Invalid roulette segment')
  }
  return (reducedMotion ? 0 : 6 * TAU) - (index + 0.5) * TAU / count
}

export function sampleWheelAngle(target: number, elapsed: number, reducedMotion = false): number {
  const duration = spinDurationMs(reducedMotion)
  const progress = Math.max(0, Math.min(1, elapsed / duration))
  if (reducedMotion) return progress === 1 ? target : 0
  return target * (1 - (1 - progress) ** 3.4)
}

const TRACK_RADIUS = 0.96
const POCKET_RADIUS = 0.72
const TRACK_Z = 0.085
const POCKET_Z = 0.042

/**
 * Computes the counter-rotating casino roulette ball trajectory.
 * Orbits along the mahogany outer track for an extended deceleration phase, drops inward
 * into the pocket ring with a subtle realistic bounce, and settles cleanly at the top
 * (angle 0) aligned with the confirmed winning segment.
 */
export function sampleBallPose(elapsed: number, reducedMotion = false): BallPose {
  const duration = spinDurationMs(reducedMotion)
  const p = Math.max(0, Math.min(1, elapsed / duration))
  if (reducedMotion || p >= 1) {
    return { angle: 0, radius: POCKET_RADIUS, z: POCKET_Z }
  }
  const totalBallTurns = 13 * TAU
  const angleRemaining = totalBallTurns * (1 - p) ** 2.1
  const angle = -angleRemaining

  if (p < 0.68) {
    return { angle, radius: TRACK_RADIUS, z: TRACK_Z }
  }
  const dropT = Math.min(1, (p - 0.68) / 0.24)
  const smoothDrop = 1 - (1 - dropT) ** 2.2
  const bouncePhase = Math.max(0, Math.min(1, (p - 0.88) / 0.12))
  const bounce = Math.sin(bouncePhase * Math.PI * 2) * Math.exp(-bouncePhase * 3.2) * 0.035

  const radius = TRACK_RADIUS + (POCKET_RADIUS - TRACK_RADIUS) * smoothDrop + bounce * 0.45
  const z = TRACK_Z + (POCKET_Z - TRACK_Z) * smoothDrop + Math.abs(bounce)
  return { angle, radius, z }
}
