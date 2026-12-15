import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { publicApi, type MobileAssignment, type MobileGameType, type PlayerResponse } from '../../api/publicApi'
import SemaforoParticipantPlay from '../../games/semaforo/ParticipantPlay'
import CupidoParticipantPlay from '../../games/cupido/ParticipantPlay'
import { ParticipantLanguageProvider } from './participantLanguage'

vi.mock('../../api/publicApi', async importOriginal => ({
  ...await importOriginal<typeof import('../../api/publicApi')>(),
  publicApi: { getPlayer: vi.fn(), play: vi.fn() },
}))

function assignment(gameType: MobileGameType = 'SEMAFORO'): MobileAssignment {
  return {
    gameType, playerId: 1, displayName: 'Alex', validationCode: 1234, validated: false, letter: 'A',
    play: { revision: 0, phase: 'idle' },
  }
}
function response(next: MobileAssignment): PlayerResponse {
  return { ok: true, gameId: 'ABC123', gameType: next.gameType, assignment: next, playerToken: 'token', prizes: [] }
}
function mount(Component: typeof SemaforoParticipantPlay, initialAssignment = assignment()) {
  return render(<ParticipantLanguageProvider><Component gameId="ABC123" playerToken="token" initialAssignment={initialAssignment} /></ParticipantLanguageProvider>)
}
beforeEach(() => {
  vi.resetAllMocks()
  sessionStorage.clear()
  localStorage.clear()
  vi.mocked(publicApi.getPlayer).mockResolvedValue(response(assignment()))
})
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('Pair mobile games', () => {
  it.each([
    ['SEMAFORO', SemaforoParticipantPlay],
    ['CUPIDO', CupidoParticipantPlay],
  ] as const)('validates %s on one phone without submitting another player identity', async (kind, Component) => {
    const initial = assignment(kind)
    vi.mocked(publicApi.getPlayer).mockResolvedValue(response(initial))
    vi.mocked(publicApi.play).mockResolvedValue(response({
      ...initial, validated: true, play: { revision: 1, phase: 'finished', result: 'won', participants: ['Alex', 'Sam'] },
    }))
    mount(Component, initial)
    fireEvent.change(screen.getByLabelText('Código de tu pareja'), { target: { value: '5678' } })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Validar pareja' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Validar pareja' }))
    expect(await screen.findByText('¡Pareja validada!')).toBeInTheDocument()
    expect(publicApi.play).toHaveBeenCalledWith('ABC123', 'token', 0, expect.any(String), { move: 'pair', code: '5678' })
    if (kind === 'CUPIDO') expect(screen.getByText('En desarrollo')).toBeInTheDocument()
  })

  it('recovers an alternating quiz and asks the server to evaluate the selected option', async () => {
    const initial = assignment('SEMAFORO')
    initial.play = { revision: 5, phase: 'quiz', roundIndex: 1, strikes: 1,
      turn: { guesser: 'Sam', target: 'Alex', ready: true, question: {
        id: 'q2', text: '¿Café?', options: [{ title: 'Sí', payload: 'yes' }, { title: 'No', payload: 'no' }],
      } }, expiresAt: Date.now() + 5000 }
    vi.mocked(publicApi.getPlayer).mockResolvedValue(response(initial))
    vi.mocked(publicApi.play).mockResolvedValue(response({
      ...initial, play: { ...initial.play, revision: 6, phase: 'finished', result: 'won' },
    }))
    mount(SemaforoParticipantPlay, initial)
    expect(await screen.findByText('Turno de Sam')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sí' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Sí' }))
    expect(await screen.findByText('¡Pareja validada!')).toBeInTheDocument()
    expect(publicApi.play).toHaveBeenCalledWith('ABC123', 'token', 5, expect.any(String), { move: 'answer', answer: 'yes' })
  })

  it('submits one timeout action after the recovered server deadline', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(100000)
    const initial = assignment('SEMAFORO')
    initial.play = { revision: 2, phase: 'quiz', serverNow: 100000, expiresAt: 105000,
      turn: { guesser: 'Alex', target: 'Sam', ready: true, question: {
        id: 'q2', text: '¿Café?', options: [{ title: 'Sí', payload: 'yes' }],
      } } }
    vi.mocked(publicApi.getPlayer).mockResolvedValue(response(initial))
    vi.mocked(publicApi.play).mockResolvedValue(response({
      ...initial, play: { revision: 3, phase: 'quiz', strikes: 1, turn: { guesser: 'Sam', target: 'Alex', ready: false } },
    }))
    await act(async () => { mount(SemaforoParticipantPlay, initial) })
    await act(async () => { vi.advanceTimersByTime(5100) })
    expect(publicApi.play).toHaveBeenCalledTimes(1)
    expect(publicApi.play).toHaveBeenCalledWith('ABC123', 'token', 2, expect.any(String), { move: 'answer', answer: null })
    expect(screen.getByRole('button', { name: 'Estoy listo: empezar turno' })).toBeInTheDocument()
  })

  it('resumes an already expired turn without getting stuck during the initial refresh', async () => {
    const initial = assignment('SEMAFORO')
    initial.play = { revision: 2, phase: 'quiz', expiresAt: Date.now() - 1000,
      turn: { guesser: 'Alex', target: 'Sam', ready: true, question: {
        id: 'q2', text: '¿Café?', options: [{ title: 'Sí', payload: 'yes' }],
      } } }
    vi.mocked(publicApi.getPlayer).mockResolvedValue(response(initial))
    vi.mocked(publicApi.play).mockResolvedValue(response({
      ...initial, play: { revision: 3, phase: 'quiz', strikes: 1, turn: { guesser: 'Sam', target: 'Alex', ready: false } },
    }))
    mount(SemaforoParticipantPlay, initial)
    expect(await screen.findByRole('button', { name: 'Estoy listo: empezar turno' })).toBeInTheDocument()
    expect(publicApi.play).toHaveBeenCalledTimes(1)
  })
})
