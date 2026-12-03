import { afterEach, describe, expect, it, vi } from 'vitest'
import { publicApi, type BasketFinishResponse, type BasketStartResponse } from '../../api/publicApi'
import { finishBasketAttempt, startBasketAttempt } from './basketAdapter'
import { DEFAULT_BASKET_CONFIG } from './basketLogic'

const identity = { gameId: 'game', playerToken: 'token', playerId: 7, attemptId: 'attempt' }
const startedAt = '2026-01-01T10:00:00.000Z'
const endedAt = '2026-01-01T10:00:30.000Z'
const startResponse: BasketStartResponse = {
  ok: true, gameId: 'game', playerId: 7, attemptId: 'attempt', status: 'started',
  configVersion: '1', startedAt, serverNow: startedAt, expiresAt: endedAt,
  configSnapshot: DEFAULT_BASKET_CONFIG,
}
const finishResponse: BasketFinishResponse = {
  ok: true, gameId: 'game', playerId: 7, attemptId: 'attempt', status: 'finished',
  configVersion: '1', score: 0, rank: 1, scoreUpdatedAt: endedAt, finishedAt: endedAt,
}

afterEach(() => { vi.restoreAllMocks() })

describe('Basket platform adapter', () => {
  it('accepts a matching server start and sends only request fields', async () => {
    const request = vi.spyOn(publicApi, 'startBasketAttempt').mockResolvedValue(startResponse)
    await expect(startBasketAttempt(identity, 'invalid')).resolves.toEqual(startResponse)
    expect(request).toHaveBeenCalledWith({ gameId: 'game', playerToken: 'token', attemptId: 'attempt' })
  })

  it.each([
    { ...startResponse, playerId: 8 },
    { ...startResponse, attemptId: 'other' },
    { ...startResponse, expiresAt: '2026-01-01T10:00:31.000Z' },
  ])('rejects a mismatched start response', async response => {
    vi.spyOn(publicApi, 'startBasketAttempt').mockResolvedValue(response)
    await expect(startBasketAttempt(identity, 'invalid start')).rejects.toThrow('invalid start')
  })

  it('accepts a confirmed finish and rejects a score exceeding submitted shots', async () => {
    const request = vi.spyOn(publicApi, 'finishBasketAttempt').mockResolvedValue(finishResponse)
    await expect(finishBasketAttempt(identity, [], 'invalid finish')).resolves.toEqual(finishResponse)
    expect(request).toHaveBeenCalledWith({ gameId: 'game', playerToken: 'token', attemptId: 'attempt', shots: [] })
    request.mockResolvedValue({ ...finishResponse, score: 1 })
    await expect(finishBasketAttempt(identity, [], 'invalid finish')).rejects.toThrow('invalid finish')
  })

  it('propagates network errors for the caller to handle', async () => {
    vi.spyOn(publicApi, 'finishBasketAttempt').mockRejectedValue(new Error('offline'))
    await expect(finishBasketAttempt(identity, [], 'invalid finish')).rejects.toThrow('offline')
  })
})
