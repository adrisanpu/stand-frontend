import { beforeEach, describe, expect, it, vi } from 'vitest'
import { publicApi, type PlayerAssignment, type PlayerResponse } from '../../api/publicApi'
import {
  isImpostorAssignment,
  refreshImpostorPlayerState,
  shouldAcceptImpostorSync,
  toImpostorRoundView,
  toImpostorStageResult,
} from './impostorAdapter'

vi.mock('../../api/publicApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/publicApi')>()
  return {
    ...actual,
    publicApi: {
      ...actual.publicApi,
      getPlayer: vi.fn(),
    },
  }
})

describe('impostorAdapter', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('validates IMPOSTOR assignments and maps round state cleanly', () => {
    const validAssignment: PlayerAssignment = {
      playerId: 7,
      displayName: 'Bea',
      validationCode: 4321,
      validated: true,
      impostor: {
        phase: 'word_round',
        round: 2,
        inRound: true,
        role: 'crew',
        word: 'Brújula',
        currentTurn: { isMine: true, name: 'Bea' },
        winner: null,
        won: null,
      },
    }

    expect(isImpostorAssignment(validAssignment)).toBe(true)
    expect(isImpostorAssignment({
      playerId: 1,
      displayName: 'PairPlayer',
      characterId: 2,
      characterName: 'Sol',
      partnerCharacterName: 'Luna',
      validationCode: 1234,
      validated: false,
    })).toBe(false)

    const view = toImpostorRoundView(validAssignment)
    expect(view).toEqual({
      validated: true,
      phase: 'word_round',
      round: 2,
      inRound: true,
      role: 'crew',
      word: 'Brújula',
      currentTurn: { isMine: true, name: 'Bea' },
      winner: null,
      won: null,
    })
    expect(toImpostorStageResult(view)).toBeNull()
  })

  it('emits ImpostorStageResult only for participants inside a finished round', () => {
    const finishedCrew = toImpostorRoundView({
      playerId: 7,
      displayName: 'Bea',
      validated: true,
      impostor: {
        phase: 'result',
        round: 3,
        inRound: true,
        role: 'crew',
        word: 'Farola',
        currentTurn: null,
        winner: 'crew',
        won: true,
      },
    })
    expect(toImpostorStageResult(finishedCrew)).toEqual({
      round: 3,
      inRound: true,
      role: 'crew',
      winner: 'crew',
      won: true,
    })

    const waitingPlayer = toImpostorRoundView({
      playerId: 8,
      displayName: 'Leo',
      validated: true,
      impostor: {
        phase: 'result',
        round: 3,
        inRound: false,
        role: null,
        word: null,
        currentTurn: null,
        winner: 'crew',
        won: null,
      },
    })
    expect(toImpostorStageResult(waitingPlayer)).toBeNull()
  })

  it('enforces monotonic round and phase sync order while allowing lobby reset', () => {
    const round2Voting = toImpostorRoundView({
      playerId: 1,
      displayName: 'Bea',
      validated: true,
      impostor: {
        phase: 'voting', round: 2, inRound: true, role: 'crew', word: 'Llave',
        currentTurn: null, winner: null, won: null,
      },
    })
    const staleRound1 = toImpostorRoundView({
      playerId: 1,
      displayName: 'Bea',
      validated: true,
      impostor: {
        phase: 'word_round', round: 1, inRound: true, role: 'crew', word: 'Antigua',
        currentTurn: null, winner: null, won: null,
      },
    })
    const staleEarlierPhase = toImpostorRoundView({
      playerId: 1,
      displayName: 'Bea',
      validated: true,
      impostor: {
        phase: 'word_round', round: 2, inRound: true, role: 'crew', word: 'Llave',
        currentTurn: null, winner: null, won: null,
      },
    })
    const round2Result = toImpostorRoundView({
      playerId: 1,
      displayName: 'Bea',
      validated: true,
      impostor: {
        phase: 'result', round: 2, inRound: true, role: 'crew', word: 'Llave',
        currentTurn: null, winner: 'crew', won: true,
      },
    })
    const lobbyReset = toImpostorRoundView({
      playerId: 1,
      displayName: 'Bea',
      validated: true,
      impostor: {
        phase: 'lobby', round: 0, inRound: false, role: null, word: null,
        currentTurn: null, winner: null, won: null,
      },
    })

    expect(shouldAcceptImpostorSync(null, round2Voting)).toBe(true)
    expect(shouldAcceptImpostorSync(round2Voting, staleRound1)).toBe(false)
    expect(shouldAcceptImpostorSync(round2Voting, staleEarlierPhase)).toBe(false)
    expect(shouldAcceptImpostorSync(round2Voting, round2Result)).toBe(true)
    expect(shouldAcceptImpostorSync(round2Voting, lobbyReset)).toBe(true)
  })

  it('refreshes player state from backend and normalizes invalid payloads', async () => {
    const response: PlayerResponse = {
      ok: true,
      gameId: 'GAME1',
      gameType: 'IMPOSTOR',
      playerToken: 'tok-1',
      assignment: {
        playerId: 2,
        displayName: 'Ana',
        validationCode: 1111,
        validated: true,
        impostor: {
          phase: 'voting',
          round: 1,
          inRound: true,
          role: 'impostor',
          word: null,
          currentTurn: null,
          winner: null,
          won: null,
        },
      },
      prizes: [],
      prizeOutcome: 'pending',
    }
    vi.mocked(publicApi.getPlayer).mockResolvedValueOnce(response)

    const result = await refreshImpostorPlayerState({ gameId: 'GAME1', playerToken: 'tok-1' })
    expect(result.prizeOutcome).toBe('pending')
    expect(result.roundView.phase).toBe('voting')
    expect(result.roundView.role).toBe('impostor')
    expect(result.roundView.word).toBeNull()
  })
})
