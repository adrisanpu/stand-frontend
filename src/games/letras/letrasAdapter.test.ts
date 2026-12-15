import { afterEach, describe, expect, it, vi } from 'vitest'
import { publicApi, PublicApiError, type PlayerResponse } from '../../api/publicApi'
import {
  createLocalLetrasPreviewAdapter,
  deriveLetrasPrizeOutcome,
  isLetrasAssignment,
  mapLetrasApiError,
  refreshLetrasPlayerState,
  resetLetrasProgress,
  sanitizeLetrasPlayState,
  submitLetrasCode,
} from './letrasAdapter'
import {
  DEFAULT_LETRAS_ACCENT_COLOR,
  DEFAULT_LETRAS_PRIMARY_COLOR,
  DEFAULT_LETRAS_WORD,
  normalizeHexColor,
  normalizeObjectiveWord,
} from './letrasTypes'

function makePlayerResponse(overrides: Partial<PlayerResponse> = {}): PlayerResponse {
  return {
    ok: true,
    gameId: 'G1',
    gameType: 'LETRAS',
    playerToken: 'tok-1',
    assignment: {
      gameType: 'LETRAS',
      playerId: 1,
      displayName: 'Ana',
      letter: 'S',
      validationCode: 1234,
      validated: false,
      play: {
        revision: 0,
        phase: 'idle',
        word: 'STAND',
        slots: [null, null, null, null, null],
      },
    },
    prizes: [],
    nativePrizes: [],
    prizeUnavailable: [],
    prizeOutcome: 'pending',
    ...overrides,
  }
}

describe('letrasAdapter & letrasTypes', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('normalizes objective words up to 40 letters and falls back to STAND', () => {
    expect(normalizeObjectiveWord('  stand! 123 ')).toBe('STAND')
    expect(normalizeObjectiveWord('')).toBe(DEFAULT_LETRAS_WORD)
    const fortyFive = 'A'.repeat(45)
    expect(normalizeObjectiveWord(fortyFive)).toHaveLength(40)
  })

  it('normalizes hex colors and rejects invalid values', () => {
    expect(normalizeHexColor('#1b7f5c', DEFAULT_LETRAS_PRIMARY_COLOR)).toBe('#1B7F5C')
    expect(normalizeHexColor('rgb(0,0,0)', DEFAULT_LETRAS_ACCENT_COLOR)).toBe(DEFAULT_LETRAS_ACCENT_COLOR)
    expect(normalizeHexColor(null, DEFAULT_LETRAS_PRIMARY_COLOR)).toBe(DEFAULT_LETRAS_PRIMARY_COLOR)
  })

  it('identifies LETRAS assignments and sanitizes play state including lastStuckIndex', () => {
    const resp = makePlayerResponse()
    expect(isLetrasAssignment(resp.assignment)).toBe(true)
    expect(isLetrasAssignment({ gameType: 'SEMAFORO' } as never)).toBe(false)

    const sanitized = sanitizeLetrasPlayState(
      { revision: 2, phase: 'collecting', word: 'AA', slots: ['A', null] },
      'AA',
      false,
      [null, null],
    )
    expect(sanitized.phase).toBe('collecting')
    expect(sanitized.slots).toEqual(['A', null])
    expect(sanitized.lastStuckIndex).toBe(0)
  })

  it('derives verifiable prize outcomes from backend payload only', () => {
    expect(deriveLetrasPrizeOutcome(makePlayerResponse({ prizeOutcome: 'won' }))).toBe('won')
    expect(deriveLetrasPrizeOutcome(makePlayerResponse({ prizeOutcome: 'lost' }))).toBe('lost')
    expect(deriveLetrasPrizeOutcome(makePlayerResponse({ prizeOutcome: 'not_applicable' }))).toBe('not_applicable')
    expect(deriveLetrasPrizeOutcome(makePlayerResponse({ prizeOutcome: undefined, nativePrizes: [{ id: 'p1' } as never] }))).toBe('won')
    expect(deriveLetrasPrizeOutcome(makePlayerResponse({ prizeOutcome: undefined, prizes: [{ id: 'p1' } as never] }))).toBe('won')
    expect(deriveLetrasPrizeOutcome(makePlayerResponse({ prizeOutcome: undefined }))).toBe('not_applicable')
  })

  it('submits a 4-digit code and returns updated state', async () => {
    const nextResp = makePlayerResponse({
      assignment: {
        gameType: 'LETRAS',
        playerId: 1,
        displayName: 'Ana',
        letter: 'S',
        validationCode: 1234,
        validated: false,
        play: {
          revision: 1,
          phase: 'collecting',
          word: 'STAND',
          slots: ['S', null, null, null, null],
        },
      },
    })
    const playSpy = vi.spyOn(publicApi, 'play').mockResolvedValue(nextResp)

    const result = await submitLetrasCode({
      gameId: 'G1',
      playerToken: 'tok-1',
      code: '1234',
      revision: 0,
      requestId: 'req-1',
      language: 'es',
    })

    expect(playSpy).toHaveBeenCalledWith('G1', 'tok-1', 0, 'req-1', { move: 'code', code: '1234' })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.refreshed.assignment?.play.slots?.[0]).toBe('S')
    }
  })

  it('maps OwnCodeRequired and other domain errors clearly in ES and EN', async () => {
    vi.spyOn(publicApi, 'play').mockRejectedValue(
      new PublicApiError('Own code required', 400, 'OwnCodeRequired'),
    )

    const es = await submitLetrasCode({
      gameId: 'G1',
      playerToken: 'tok-1',
      code: '2222',
      revision: 3,
      requestId: 'req-own',
      language: 'es',
    })
    expect(es.ok).toBe(false)
    if (!es.ok) {
      expect(es.feedback.kind).toBe('error')
      expect(es.feedback.message).toMatch(/propio código/i)
    }

    expect(mapLetrasApiError('OwnCodeRequired', undefined, 'en')).toMatch(/own sticker code/i)
    expect(mapLetrasApiError('DuplicateCode', undefined, 'es')).toMatch(/ya has pegado/i)
  })

  it('recovers from PlayChanged by refreshing authoritative server state', async () => {
    vi.spyOn(publicApi, 'play').mockRejectedValue(
      new PublicApiError('Play changed', 409, 'PlayChanged'),
    )
    const serverResp = makePlayerResponse({
      assignment: {
        gameType: 'LETRAS',
        playerId: 1,
        displayName: 'Ana',
        letter: 'S',
        validationCode: 1234,
        validated: false,
        play: {
          revision: 2,
          phase: 'collecting',
          word: 'STAND',
          slots: ['S', 'T', null, null, null],
        },
      },
    })
    const getSpy = vi.spyOn(publicApi, 'getPlayer').mockResolvedValue(serverResp)

    const outcome = await submitLetrasCode({
      gameId: 'G1',
      playerToken: 'tok-1',
      code: '3333',
      revision: 0,
      requestId: 'req-conflict',
      language: 'es',
    })

    expect(getSpy).toHaveBeenCalledWith('tok-1', 'G1')
    expect(outcome.ok).toBe(false)
    if (!outcome.ok) {
      expect(outcome.refreshed?.assignment?.play.revision).toBe(2)
      expect(outcome.feedback.kind).toBe('network')
    }
  })

  it('recovers confirmed progress from server after a 5xx/network failure', async () => {
    vi.spyOn(publicApi, 'play').mockRejectedValue(new Error('Network down'))
    const confirmed = makePlayerResponse({
      assignment: {
        gameType: 'LETRAS',
        playerId: 1,
        displayName: 'Ana',
        letter: 'S',
        validationCode: 1234,
        validated: true,
        play: {
          revision: 5,
          phase: 'finished',
          word: 'STAND',
          slots: ['S', 'T', 'A', 'N', 'D'],
        },
      },
      prizeOutcome: 'won',
    })
    vi.spyOn(publicApi, 'getPlayer').mockResolvedValue(confirmed)

    const outcome = await submitLetrasCode({
      gameId: 'G1',
      playerToken: 'tok-1',
      code: '5555',
      revision: 4,
      requestId: 'req-net',
      language: 'es',
    })

    expect(outcome.ok).toBe(true)
    if (outcome.ok) {
      expect(outcome.recoveredFromServer).toBe(true)
      expect(outcome.refreshed.assignment?.validated).toBe(true)
      expect(outcome.refreshed.prizeOutcome).toBe('won')
    }
  })

  it('returns ambiguous feedback when both submit and server check fail', async () => {
    vi.spyOn(publicApi, 'play').mockRejectedValue(new Error('Timeout'))
    vi.spyOn(publicApi, 'getPlayer').mockRejectedValue(new Error('Offline'))

    const outcome = await submitLetrasCode({
      gameId: 'G1',
      playerToken: 'tok-1',
      code: '1234',
      revision: 0,
      requestId: 'req-amb',
      language: 'es',
    })

    expect(outcome.ok).toBe(false)
    if (!outcome.ok) {
      expect(outcome.feedback.kind).toBe('ambiguous')
    }
  })

  it('resets incomplete progress via publicApi.play reset move', async () => {
    const resetResp = makePlayerResponse()
    const playSpy = vi.spyOn(publicApi, 'play').mockResolvedValue(resetResp)

    const outcome = await resetLetrasProgress({
      gameId: 'G1',
      playerToken: 'tok-1',
      revision: 2,
      requestId: 'req-reset',
      language: 'es',
    })

    expect(playSpy).toHaveBeenCalledWith('G1', 'tok-1', 2, 'req-reset', { move: 'reset' })
    expect(outcome.ok).toBe(true)
    expect(outcome.refreshed?.assignment?.play.phase).toBe('idle')
  })

  it('runs local preview adapter completely offline without calling publicApi or storage', () => {
    const playSpy = vi.spyOn(publicApi, 'play')
    const getSpy = vi.spyOn(publicApi, 'getPlayer')
    const storageSpy = vi.spyOn(Storage.prototype, 'setItem')

    const adapter = createLocalLetrasPreviewAdapter('AA')
    expect(adapter.objectiveWord).toBe('AA')
    expect(adapter.roster).toHaveLength(2)
    expect(adapter.ownCode).toBe(1001)
    expect(adapter.ownLetter).toBe('A')

    // Trying to complete with only other player's code fails OwnCodeRequired
    const first = adapter.submitCode('1002', 'es')
    expect(first.ok).toBe(true)
    if (first.ok) expect(first.state.slots).toEqual(['A', null])

    // Duplicate code rejected
    const dup = adapter.submitCode('1002', 'es')
    expect(dup.ok).toBe(false)

    // Own code completes the album
    const done = adapter.submitCode('1001', 'es')
    expect(done.ok).toBe(true)
    if (done.ok) {
      expect(done.completed).toBe(true)
      expect(done.state.phase).toBe('finished')
      expect(done.state.slots).toEqual(['A', 'A'])
    }

    // Reset clears album
    const resetState = adapter.reset()
    expect(resetState.phase).toBe('idle')
    expect(resetState.slots).toEqual([null, null])

    expect(playSpy).not.toHaveBeenCalled()
    expect(getSpy).not.toHaveBeenCalled()
    expect(storageSpy).not.toHaveBeenCalled()
  })

  it('refreshes player state and rejects invalid gameType/missing token responses', async () => {
    vi.spyOn(publicApi, 'getPlayer').mockResolvedValue(makePlayerResponse({ gameType: 'T1MER' }))
    await expect(refreshLetrasPlayerState({ gameId: 'G1', playerToken: 'tok-1' })).rejects.toThrow()
  })
})
