import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { publicApi, type LetrasAssignment, type PlayerResponse } from '../../api/publicApi'
import { useLetrasController } from './useLetrasController'

function makeAssignment(overrides: Partial<LetrasAssignment> = {}): LetrasAssignment {
  return {
    gameType: 'LETRAS',
    playerId: 7,
    displayName: 'Alex',
    letter: 'S',
    validationCode: 1001,
    validated: false,
    play: {
      revision: 0,
      phase: 'idle',
      word: 'SOL',
      slots: [null, null, null],
    },
    ...overrides,
  }
}

function makeResponse(assignment: LetrasAssignment, overrides: Partial<PlayerResponse> = {}): PlayerResponse {
  return {
    ok: true,
    gameId: 'GAME-1',
    gameType: 'LETRAS',
    playerToken: 'tok-abc',
    assignment,
    prizes: [],
    nativePrizes: [],
    prizeUnavailable: [],
    prizeOutcome: 'pending',
    ...overrides,
  }
}

describe('useLetrasController', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    sessionStorage.clear()
    localStorage.clear()
  })

  it('resets ONLY incomplete word on WebGL recovery and clears slots on server', async () => {
    const collecting = makeAssignment({
      play: {
        revision: 2,
        phase: 'collecting',
        word: 'SOL',
        slots: ['S', 'O', null],
      },
    })
    const idleAfterReset = makeAssignment({
      play: {
        revision: 3,
        phase: 'idle',
        word: 'SOL',
        slots: [null, null, null],
      },
    })

    const getSpy = vi.spyOn(publicApi, 'getPlayer').mockResolvedValue(makeResponse(collecting))
    const playSpy = vi.spyOn(publicApi, 'play').mockResolvedValue(makeResponse(idleAfterReset))

    const { result } = renderHook(() =>
      useLetrasController({
        enabled: true,
        gameId: 'GAME-1',
        objectiveWord: 'SOL',
        playerToken: 'tok-abc',
        initialAssignment: collecting,
        language: 'es',
      }),
    )

    await waitFor(() => expect(getSpy).toHaveBeenCalled())

    let recoveryOutcome: Awaited<ReturnType<typeof result.current.handleWebglRecoveryReset>> | null = null
    await act(async () => {
      recoveryOutcome = await result.current.handleWebglRecoveryReset()
    })

    expect(recoveryOutcome).toEqual({ ok: true, preservedConfirmed: false })
    expect(playSpy).toHaveBeenCalledWith('GAME-1', 'tok-abc', 2, expect.any(String), { move: 'reset' })
    expect(result.current.play.phase).toBe('idle')
    expect(result.current.play.slots).toEqual([null, null, null])
  })

  it('NEVER resets a server-confirmed finished/validated result on WebGL recovery', async () => {
    const localIncomplete = makeAssignment({
      play: {
        revision: 2,
        phase: 'collecting',
        word: 'SOL',
        slots: ['S', 'O', null],
      },
    })
    const serverConfirmed = makeAssignment({
      validated: true,
      play: {
        revision: 3,
        phase: 'finished',
        word: 'SOL',
        slots: ['S', 'O', 'L'],
      },
    })

    vi.spyOn(publicApi, 'getPlayer')
      .mockResolvedValueOnce(makeResponse(localIncomplete))
      .mockResolvedValueOnce(makeResponse(serverConfirmed, { prizeOutcome: 'won' }))
    const playSpy = vi.spyOn(publicApi, 'play')
    const onValidated = vi.fn()

    const { result } = renderHook(() =>
      useLetrasController({
        enabled: true,
        gameId: 'GAME-1',
        objectiveWord: 'SOL',
        playerToken: 'tok-abc',
        initialAssignment: localIncomplete,
        language: 'es',
        onValidated,
      }),
    )

    await waitFor(() => expect(result.current.play.revision).toBe(2))

    let recoveryOutcome: Awaited<ReturnType<typeof result.current.handleWebglRecoveryReset>> | null = null
    await act(async () => {
      recoveryOutcome = await result.current.handleWebglRecoveryReset()
    })

    expect(recoveryOutcome).toEqual({ ok: true, preservedConfirmed: true })
    expect(playSpy).not.toHaveBeenCalled()
    expect(result.current.validated).toBe(true)
    expect(result.current.prizeOutcome).toBe('won')
    expect(onValidated).toHaveBeenCalled()
  })

  it('fails closed on WebGL recovery when server check or reset fails', async () => {
    const collecting = makeAssignment({
      play: {
        revision: 1,
        phase: 'collecting',
        word: 'SOL',
        slots: ['S', null, null],
      },
    })

    vi.spyOn(publicApi, 'getPlayer')
      .mockResolvedValueOnce(makeResponse(collecting))
      .mockRejectedValueOnce(new Error('Network error'))

    const { result } = renderHook(() =>
      useLetrasController({
        enabled: true,
        gameId: 'GAME-1',
        objectiveWord: 'SOL',
        playerToken: 'tok-abc',
        initialAssignment: collecting,
        language: 'es',
      }),
    )

    await waitFor(() => expect(result.current.play.slots[0]).toBe('S'))

    let recoveryOutcome: { ok: boolean; errorMessage?: string } | undefined
    await act(async () => {
      recoveryOutcome = await result.current.handleWebglRecoveryReset()
    })

    expect(recoveryOutcome?.ok).toBe(false)
    expect(recoveryOutcome?.errorMessage).toMatch(/servidor/i)

    // Also test when getPlayer succeeds with incomplete progress, but reset fails
    vi.spyOn(publicApi, 'getPlayer').mockResolvedValueOnce(makeResponse(collecting))
    vi.spyOn(publicApi, 'play').mockRejectedValueOnce(new Error('500'))

    await act(async () => {
      recoveryOutcome = await result.current.handleWebglRecoveryReset()
    })

    expect(recoveryOutcome?.ok).toBe(false)
    expect(recoveryOutcome?.errorMessage).toBeTruthy()
  })

  it('submits code and updates validated state when completing word', async () => {
    const almostDone = makeAssignment({
      play: {
        revision: 2,
        phase: 'collecting',
        word: 'SOL',
        slots: ['S', 'O', null],
      },
    })
    const finished = makeAssignment({
      validated: true,
      play: {
        revision: 3,
        phase: 'finished',
        word: 'SOL',
        slots: ['S', 'O', 'L'],
      },
    })

    vi.spyOn(publicApi, 'getPlayer')
      .mockResolvedValueOnce(makeResponse(almostDone))
      .mockResolvedValue(makeResponse(finished, { prizeOutcome: 'not_applicable' }))
    vi.spyOn(publicApi, 'play').mockResolvedValue(makeResponse(finished, { prizeOutcome: 'not_applicable' }))
    const onValidated = vi.fn()

    const { result } = renderHook(() =>
      useLetrasController({
        enabled: true,
        gameId: 'GAME-1',
        objectiveWord: 'SOL',
        playerToken: 'tok-abc',
        initialAssignment: almostDone,
        language: 'es',
        onValidated,
      }),
    )

    await waitFor(() => expect(result.current.play.revision).toBe(2))

    await act(async () => {
      await result.current.submitCode('1003')
    })

    expect(result.current.validated).toBe(true)
    expect(result.current.result).toEqual({
      validated: true,
      objectiveWord: 'SOL',
      slots: ['S', 'O', 'L'],
    })
    expect(result.current.prizeOutcome).toBe('not_applicable')
    expect(onValidated).toHaveBeenCalled()
  })
})
