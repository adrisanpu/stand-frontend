import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PublicApiError, publicApi } from '../../api/publicApi'
import { finishDriveAttemptViaAdapter, startDriveAttemptViaAdapter } from './driveAdapter'

vi.mock('../../api/publicApi', async () => {
  const actual = await vi.importActual<typeof import('../../api/publicApi')>('../../api/publicApi')
  return {
    ...actual,
    publicApi: {
      ...actual.publicApi,
      startDriveAttempt: vi.fn(),
      finishDriveAttempt: vi.fn(),
      getPlayer: vi.fn(),
    },
  }
})

describe('driveAdapter', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns started outcome when backend accepts startDriveAttempt', async () => {
    vi.mocked(publicApi.startDriveAttempt).mockResolvedValueOnce({
      ok: true,
      gameId: 'DRV123',
      playerId: 5,
      status: 'started',
      configVersion: '1',
      configSnapshot: { configVersion: '1' },
      attemptId: 'att-1',
      startedAt: '2026-07-01T10:00:00Z',
    })

    const res = await startDriveAttemptViaAdapter({
      gameId: 'DRV123',
      playerToken: 'tok',
      attemptId: 'att-1',
    })
    expect(res.kind).toBe('started')
  })

  it('recovers authoritative player assignment on 409 AttemptAlreadyExists', async () => {
    vi.mocked(publicApi.startDriveAttempt).mockRejectedValueOnce(
      new PublicApiError('Already started', 409, 'AttemptAlreadyExists')
    )
    vi.mocked(publicApi.getPlayer).mockResolvedValueOnce({
      ok: true,
      gameId: 'DRV123',
      gameType: 'DRIVE',
      playerToken: 'tok',
      assignment: {
        gameType: 'DRIVE',
        playerId: 5,
        displayName: 'Alex',
        score: 410,
        rank: 2,
        attempt: {
          attemptId: 'att-0',
          status: 'finished',
          startedAt: '2026-07-01T10:00:00Z',
          finishedAt: '2026-07-01T10:01:00Z',
          configVersion: '1',
        },
      },
      prizes: [],
    })

    const res = await startDriveAttemptViaAdapter({
      gameId: 'DRV123',
      playerToken: 'tok',
      attemptId: 'att-new',
    })
    expect(res.kind).toBe('recovered_player')
    if (res.kind === 'recovered_player') {
      expect(res.assignment.score).toBe(410)
    }
  })

  it('marks network/5xx finish errors as retryable while flooring integer distance', async () => {
    vi.mocked(publicApi.finishDriveAttempt).mockRejectedValueOnce(
      new PublicApiError('Temporary outage', 503, 'ServiceUnavailable')
    )
    vi.mocked(publicApi.getPlayer).mockRejectedValueOnce(new Error('offline'))

    const res = await finishDriveAttemptViaAdapter({
      gameId: 'DRV123',
      playerToken: 'tok',
      attemptId: 'att-1',
      distance: 678.9,
      reason: 'collision',
    })
    expect(publicApi.finishDriveAttempt).toHaveBeenCalledWith({
      gameId: 'DRV123',
      playerToken: 'tok',
      attemptId: 'att-1',
      distance: 678,
      reason: 'collision',
    })
    expect(res.kind).toBe('error')
    if (res.kind === 'error') {
      expect(res.retryable).toBe(true)
    }
  })
})
