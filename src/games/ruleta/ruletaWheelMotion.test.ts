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
  it('uses ~7.2s spin duration for extended ball orbit and short reduced-motion settle duration', () => {
    expect(SPIN_DURATION).toBe(7200)
    expect(spinDurationMs(false)).toBe(7200)
    expect(spinDurationMs(true)).toBe(REDUCED_SPIN_DURATION)
  })

  it('lands accurately on the center of the confirmed segment with progressive deceleration', () => {
    const target = targetWheelAngle(2, 8, false)
    expect(target).toBeCloseTo(6 * TAU - (2.5 * TAU) / 8, 6)
    const a1 = sampleWheelAngle(target, 1500, false)
    const a2 = sampleWheelAngle(target, 4500, false)
    const aEnd = sampleWheelAngle(target, SPIN_DURATION, false)
    expect(a1).toBeGreaterThan(0)
    expect(a2).toBeGreaterThan(a1)
    expect(aEnd).toBeCloseTo(target, 6)

    const reducedTarget = targetWheelAngle(2, 8, true)
    expect(sampleWheelAngle(reducedTarget, 0, true)).toBe(0)
    expect(sampleWheelAngle(reducedTarget, REDUCED_SPIN_DURATION, true)).toBeCloseTo(reducedTarget, 6)
  })

  it('keeps the roulette ball orbiting on the outer track longer before dropping into the top pocket', () => {
    const start = sampleBallPose(0, false)
    const stillOrbiting = sampleBallPose(SPIN_DURATION * 0.62, false)
    const dropping = sampleBallPose(SPIN_DURATION * 0.8, false)
    const end = sampleBallPose(SPIN_DURATION, false)
    expect(stillOrbiting.radius).toBeCloseTo(start.radius, 6)
    expect(stillOrbiting.angle).not.toBe(0)
    expect(start.radius).toBeGreaterThan(dropping.radius)
    expect(dropping.radius).toBeGreaterThan(end.radius)
    expect(end.angle).toBe(0)

    const reduced = sampleBallPose(0, true)
    expect(reduced.angle).toBe(0)
    expect(reduced.radius).toBeCloseTo(end.radius, 6)
  })
})
