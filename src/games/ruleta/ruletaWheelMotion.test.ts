import { describe, expect, it } from 'vitest'
import {
  REDUCED_SPIN_DURATION,
  SPIN_DURATION,
  TAU,
  sampleBallPose,
  sampleWheelAngle,
  spinDurationMs,
  targetWheelAngle,
} from './ruletaWheelMotion'

describe('ruletaWheelMotion', () => {
  it('uses ~5s spin duration and short reduced-motion settle duration', () => {
    expect(SPIN_DURATION).toBe(5000)
    expect(spinDurationMs(false)).toBe(5000)
    expect(spinDurationMs(true)).toBe(REDUCED_SPIN_DURATION)
  })

  it('lands accurately on the center of the confirmed segment with progressive deceleration', () => {
    const target = targetWheelAngle(2, 8, false)
    expect(target).toBeCloseTo(6 * TAU - (2.5 * TAU) / 8, 6)
    const a1 = sampleWheelAngle(target, 1000, false)
    const a2 = sampleWheelAngle(target, 3000, false)
    const aEnd = sampleWheelAngle(target, SPIN_DURATION, false)
    expect(a1).toBeGreaterThan(0)
    expect(a2).toBeGreaterThan(a1)
    expect(aEnd).toBeCloseTo(target, 6)

    const reducedTarget = targetWheelAngle(2, 8, true)
    expect(sampleWheelAngle(reducedTarget, 0, true)).toBe(0)
    expect(sampleWheelAngle(reducedTarget, REDUCED_SPIN_DURATION, true)).toBeCloseTo(reducedTarget, 6)
  })

  it('moves the roulette ball from the outer track into the top pocket at rest', () => {
    const start = sampleBallPose(0, false)
    const mid = sampleBallPose(SPIN_DURATION * 0.72, false)
    const end = sampleBallPose(SPIN_DURATION, false)
    expect(start.radius).toBeGreaterThan(mid.radius)
    expect(mid.radius).toBeGreaterThan(end.radius)
    expect(end.angle).toBe(0)

    const reduced = sampleBallPose(0, true)
    expect(reduced.angle).toBe(0)
    expect(reduced.radius).toBeCloseTo(end.radius, 6)
  })
})
