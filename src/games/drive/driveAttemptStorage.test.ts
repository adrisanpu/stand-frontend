import { beforeEach, describe, expect, it } from 'vitest'
import {
  clearStoredDriveAttempt,
  createDriveAttemptId,
  loadStoredDriveAttempt,
  saveStoredDriveAttempt,
} from './driveAttemptStorage'

describe('driveAttemptStorage', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('saves, updates, loads, and clears attempt progress per game and player', () => {
    const attemptId = createDriveAttemptId()
    expect(attemptId.length).toBeGreaterThanOrEqual(8)

    expect(
      saveStoredDriveAttempt({
        gameId: 'DRV123',
        playerId: 42,
        attemptId,
        phase: 'started',
        distance: 312.8,
      })
    ).toBe(true)

    const loaded = loadStoredDriveAttempt('DRV123', 42)
    expect(loaded).not.toBeNull()
    expect(loaded?.attemptId).toBe(attemptId)
    expect(loaded?.distance).toBe(312)
    expect(loaded?.phase).toBe('started')

    // Isolated per player
    expect(loadStoredDriveAttempt('DRV123', 99)).toBeNull()

    clearStoredDriveAttempt('DRV123', 42)
    expect(loadStoredDriveAttempt('DRV123', 42)).toBeNull()
  })

  it('returns null safely when stored payload is corrupted or schema-invalid', () => {
    localStorage.setItem('stand_drive_attempt_v1:DRV123:7', '{not valid json')
    expect(loadStoredDriveAttempt('DRV123', 7)).toBeNull()

    localStorage.setItem('stand_drive_attempt_v1:DRV123:7', JSON.stringify({ attemptId: 'x', distance: -5 }))
    expect(loadStoredDriveAttempt('DRV123', 7)).toBeNull()
  })
})
