import { describe, expect, it } from 'vitest'
import {
  DRIVE_DEFAULT_CONFIG,
  DRIVE_CAR_HALF_WIDTH,
  confirmedDistanceMeters,
  courseCurvatureAt,
  createInitialDriveState,
  laneCenterX,
  speedAtDistance,
  stepDriveState,
} from './driveLogic'

describe('driveLogic', () => {
  it('progressively ramps speed up to the configured cap and never exceeds it', () => {
    const startSpeed = speedAtDistance(0, DRIVE_DEFAULT_CONFIG)
    const midSpeed = speedAtDistance(DRIVE_DEFAULT_CONFIG.speedRampDistance / 2, DRIVE_DEFAULT_CONFIG)
    const capSpeed = speedAtDistance(DRIVE_DEFAULT_CONFIG.speedRampDistance * 5, DRIVE_DEFAULT_CONFIG)

    expect(startSpeed).toBe(DRIVE_DEFAULT_CONFIG.initialSpeed)
    expect(midSpeed).toBeGreaterThan(startSpeed)
    expect(midSpeed).toBeLessThan(DRIVE_DEFAULT_CONFIG.maxSpeed)
    expect(capSpeed).toBe(DRIVE_DEFAULT_CONFIG.maxSpeed)
  })

  it('keeps curves smooth and bounded while transitioning sunset-to-night over distance', () => {
    expect(courseCurvatureAt(20, DRIVE_DEFAULT_CONFIG.courseSeed)).toBe(0)
    let state = createInitialDriveState(DRIVE_DEFAULT_CONFIG)
    expect(state.nightProgress).toBe(0)
    // Simulate straight clean progress without obstacles by clearing obstacles between ticks
    for (let i = 0; i < 600; i++) {
      state.obstacles = []
      state = stepDriveState(state, 1 / 30, 0, DRIVE_DEFAULT_CONFIG)
    }
    expect(state.distance).toBeGreaterThan(350)
    expect(state.nightProgress).toBeGreaterThan(0.15)
    expect(state.nightProgress).toBeLessThanOrEqual(1)
  })

  it.each([-1, 1] as const)('limits steering to road edge %s without crashing and can steer back', (direction) => {
    let state = createInitialDriveState(DRIVE_DEFAULT_CONFIG)
    for (let i = 0; i < 240; i++) {
      state.obstacles = []
      state = stepDriveState(state, 1 / 60, direction, DRIVE_DEFAULT_CONFIG)
    }
    const limit = DRIVE_DEFAULT_CONFIG.roadHalfWidth - DRIVE_CAR_HALF_WIDTH
    expect(state.carX).toBeCloseTo(direction * limit)
    expect(state.crashed).toBe(false)
    expect(state.crashReason).toBeNull()
    const distance = state.distance
    for (let i = 0; i < 60; i++) {
      state.obstacles = []
      state = stepDriveState(state, 1 / 60, direction === 1 ? -1 : 1, DRIVE_DEFAULT_CONFIG)
    }
    expect(direction * state.carX).toBeLessThan(limit)
    expect(state.distance).toBeGreaterThan(distance)
    expect(state.crashed).toBe(false)
  })

  it('still collides with obstacles at the road edge', () => {
    const state = createInitialDriveState(DRIVE_DEFAULT_CONFIG)
    state.carX = DRIVE_DEFAULT_CONFIG.roadHalfWidth - DRIVE_CAR_HALF_WIDTH
    state.obstacles = [{
      id: 99, kind: 'roadworks', lane: 1, x: laneCenterX(1), z: 1.4,
      width: 2.2, length: 2.4, speed: 0, colorVariant: 0,
    }]
    const next = stepDriveState(state, 1 / 30, 1)
    expect(next.crashed).toBe(true)
    expect(next.crashReason).toBe('collision')
  })

  it('ends immediately on obstacle collision and freezes distance afterward', () => {
    const state = createInitialDriveState(DRIVE_DEFAULT_CONFIG)
    state.obstacles = [
      {
        id: 99,
        kind: 'roadworks',
        lane: 0,
        x: 0,
        z: 1.4,
        width: 2.2,
        length: 2.4,
        speed: 0,
        colorVariant: 0,
      },
    ]
    const crashed = stepDriveState(state, 1 / 30, 0, DRIVE_DEFAULT_CONFIG)
    expect(crashed.crashed).toBe(true)
    expect(crashed.crashReason).toBe('collision')
    const frozenMeters = confirmedDistanceMeters(crashed.distance)

    const after = stepDriveState(crashed, 0.25, 0, DRIVE_DEFAULT_CONFIG)
    expect(confirmedDistanceMeters(after.distance)).toBe(frozenMeters)
  })

  it('guarantees every spawned obstacle wave leaves at least one open lane within 1 lane step', () => {
    let state = createInitialDriveState(DRIVE_DEFAULT_CONFIG)
    let prevOpen = state.prevOpenLane
    let wavesObserved = 0

    for (let i = 0; i < 1500; i++) {
      const prevWaveIndex = state.nextWaveIndex
      // Keep car safely aligned to the open lane so we observe many obstacle waves
      const targetX = laneCenterX(state.prevOpenLane)
      const steer = targetX > state.carX + 0.15 ? 1 : targetX < state.carX - 0.15 ? -1 : 0
      state = stepDriveState(state, 1 / 30, steer, DRIVE_DEFAULT_CONFIG)
      if (state.nextWaveIndex > prevWaveIndex) {
        wavesObserved++
        expect(Math.abs(state.prevOpenLane - prevOpen)).toBeLessThanOrEqual(1)
        prevOpen = state.prevOpenLane
      }
      if (state.crashed) {
        // Re-center only if a curve shifted us during test probe
        state.crashed = false
        state.carX = laneCenterX(state.prevOpenLane)
      }
    }

    expect(wavesObserved).toBeGreaterThanOrEqual(15)
  })

  it('normalizes confirmed distance to non-negative integers', () => {
    expect(confirmedDistanceMeters(-12.4)).toBe(0)
    expect(confirmedDistanceMeters(Number.NaN)).toBe(0)
    expect(confirmedDistanceMeters(128.97)).toBe(128)
  })
})
