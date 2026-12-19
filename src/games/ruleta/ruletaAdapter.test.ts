import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PublicApiError, publicApi } from '../../api/publicApi'
import { DEFAULT_RULETA_CONFIG, type RuletaResult } from './ruletaLogic'
import {
  createLocalRuletaPreviewAdapter,
  refreshRuletaPlayerState,
  requestRuletaSpin,
} from './ruletaAdapter'

vi.mock('../../api/publicApi', async () => {
  const actual = await vi.importActual<typeof import('../../api/publicApi')>('../../api/publicApi')
  return {
    ...actual,
    publicApi: {
      ...actual.publicApi,
      spinRuleta: vi.fn(),
      getPlayer: vi.fn(),
    },
  }
})

const confirmedResult: RuletaResult = {
  panel: DEFAULT_RULETA_CONFIG.panels[0],
  index: 0,
  configSnapshot: DEFAULT_RULETA_CONFIG,
  spunAt: '2026-04-01T12:00:00.000Z',
}

describe('ruletaAdapter', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
  })

  it('returns confirmed backend result on spin', async () => {
    vi.mocked(publicApi.spinRuleta).mockResolvedValueOnce(confirmedResult)
    const outcome = await requestRuletaSpin({ gameId: 'G1', playerToken: 'tok', language: 'es' })
    expect(outcome).toEqual({ ok: true, result: confirmedResult })
    expect(publicApi.spinRuleta).toHaveBeenCalledWith('G1', 'tok')
  })

  it('handles 409 NoPrizesAvailable without invoking player recovery or consuming attempt', async () => {
    vi.mocked(publicApi.spinRuleta).mockRejectedValueOnce(
      new PublicApiError('NoPrizesAvailable', 409, 'NoPrizesAvailable'),
    )
    const outcome = await requestRuletaSpin({ gameId: 'G1', playerToken: 'tok', language: 'es' })
    expect(outcome).toEqual({
      ok: false,
      code: 'NoPrizesAvailable',
      message: 'No hay premios disponibles en este momento.',
    })
    expect(publicApi.getPlayer).not.toHaveBeenCalled()
  })

  it('recovers already-persisted spin from server after transient network error', async () => {
    vi.mocked(publicApi.spinRuleta).mockRejectedValueOnce(new Error('Network timeout'))
    vi.mocked(publicApi.getPlayer).mockResolvedValueOnce({
      ok: true,
      gameId: 'G1',
      gameType: 'RULETA',
      playerToken: 'tok',
      assignment: {
        gameType: 'RULETA',
        playerId: 5,
        displayName: 'Alex',
        result: confirmedResult,
      },
      prizes: [],
      nativePrizes: [],
      prizeOutcome: 'lost',
    })

    const outcome = await requestRuletaSpin({ gameId: 'G1', playerToken: 'tok', language: 'es' })
    expect(outcome).toEqual({
      ok: true,
      result: confirmedResult,
      recoveredFromServer: true,
    })
    expect(publicApi.getPlayer).toHaveBeenCalledWith('tok', 'G1')
  })

  it('refreshes verifiable nativePrizes and prizeOutcome from /v2/public/events/{id}/me', async () => {
    vi.mocked(publicApi.getPlayer).mockResolvedValueOnce({
      ok: true,
      gameId: 'G1',
      gameType: 'RULETA',
      playerToken: 'tok',
      assignment: {
        gameType: 'RULETA',
        playerId: 5,
        displayName: 'Alex',
        result: confirmedResult,
      },
      prizes: [],
      nativePrizes: [{ id: 'award_1', name: 'Camiseta', state: 'available', token: 'qr-tok' }],
      prizeOutcome: 'won',
    })

    const refreshed = await refreshRuletaPlayerState({ gameId: 'G1', playerToken: 'tok' })
    expect(refreshed.prizeOutcome).toBe('won')
    expect(refreshed.nativePrizes).toHaveLength(1)
  })

  it('simulates shared prize reservations locally in preview adapter without calling publicApi', () => {
    const adapter = createLocalRuletaPreviewAdapter({
      panels: [
        { id: 'a', label: 'Gorra A', color: '#B91C1C', count: 1, sharedPrizeId: 'cap' },
        { id: 'b', label: 'Gorra B', color: '#111827', count: 1, sharedPrizeId: 'cap' },
      ],
      prizeReservations: { cap: 1 },
    }, () => 0.1)

    const first = adapter.spin('es')
    expect(first.ok).toBe(true)
    if (first.ok) {
      expect(first.wonPrizeId).toBe('cap')
      expect(first.prizeOutcome).toBe('won')
      expect(first.remainingByPrizeId).toEqual({ cap: 0 })
    }

    const second = adapter.spin('es')
    expect(second.ok).toBe(false)
    if (!second.ok) {
      expect(second.code).toBe('NoPrizesAvailable')
    }

    adapter.reset()
    expect(adapter.getRemaining()).toEqual({ cap: 1 })
    expect(publicApi.spinRuleta).not.toHaveBeenCalled()
    expect(publicApi.getPlayer).not.toHaveBeenCalled()
  })
})
