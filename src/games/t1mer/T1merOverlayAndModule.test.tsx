import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { publicApi, type PublicGameResponse } from '../../api/publicApi'
import { GAME_MODULE_CONTRACT_VERSION, type PrizeOutcome } from '../../core/gameRuntime/contract'
import { getGameModule } from '../../core/gameRuntime/registry'
import ParticipantShell from '../../core/participant/ParticipantShell'
import { ParticipantLanguageProvider } from '../../core/participant/participantLanguage'
import { savePlayerSession } from '../../core/participant/playerSession'
import '../../games'
import { submitT1merAttempt } from './t1merAdapter'
import T1merBombStage from './T1merBombStage'

const BASE_THEME = {
  primary: '#EF4444',
  accent: '#3B82F6',
  background: '#0B0A12',
  surface: 'rgba(255,255,255,0.04)',
  textMain: '#EAEAF2',
  textSub: '#9AA0A6',
  mode: 'dark' as const,
}

function renderT1merParticipant() {
  return render(
    <MemoryRouter initialEntries={['/play/GAME1234']}>
      <ParticipantLanguageProvider>
        <Routes>
          <Route path="/play/:gameId" element={<ParticipantShell />} />
        </Routes>
      </ParticipantLanguageProvider>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  sessionStorage.clear()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
  sessionStorage.clear()
})

describe('T1MER decoupled module, adapter, and overlay flow', () => {
  it('registers T1MER in the decoupled module registry with contract v1.0', () => {
    const mod = getGameModule('T1MER')
    expect(mod).toBeDefined()
    expect(mod?.contractVersion).toBe(GAME_MODULE_CONTRACT_VERSION)
    expect(mod?.usesOverlayShell).toBe(true)
    expect(mod?.showValidationCodeInOverlay).toBe(true)
    expect(mod?.showRankingInOverlay).toBe(true)
  })

  it('recovers already-recorded server score in submitT1merAttempt if POST fails after server persisted', async () => {
    const score = vi.spyOn(publicApi, 'score').mockRejectedValue(new Error('Timeout'))
    const getPlayer = vi.spyOn(publicApi, 'getPlayer').mockResolvedValue({
      ok: true,
      gameId: 'GAME1234',
      gameType: 'T1MER',
      playerToken: 'tok',
      assignment: { playerId: 1, displayName: 'Ana', validationCode: 1234, validated: false, timer: 10.02, score: 20 },
      prizes: [],
    })

    const res = await submitT1merAttempt('GAME1234', 'tok', { time: 10.02, difference: 0.02, scoreMs: 20 })
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.result.time).toBe(10.02)
      expect(res.result.scoreMs).toBe(20)
    }
    expect(score).toHaveBeenCalledTimes(1)
    expect(getPlayer).toHaveBeenCalledTimes(1)
  })

  it('returns a retryable error when submitT1merAttempt fails transiently', async () => {
    vi.spyOn(publicApi, 'getPlayer').mockRejectedValue(new Error('offline'))
    vi.spyOn(publicApi, 'score').mockRejectedValue(new Error('Network down'))

    const res = await submitT1merAttempt('GAME1234', 'tok', { time: 9.8, difference: 0.2, scoreMs: 200 })
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.message).toBe('Network down')
  })

  it.each([
    ['won', 'Bomba desactivada'],
    ['lost', '¡BOOM! Sin premio'],
    ['pending', 'Resultado pendiente de cierre'],
    ['not_applicable', 'Tiempo registrado'],
  ] as [PrizeOutcome, string][])('renders verifiable outcome %s cleanly in T1merBombStage', (outcome, label) => {
    render(
      <ParticipantLanguageProvider>
        <T1merBombStage
          contractVersion={GAME_MODULE_CONTRACT_VERSION}
          phase="finished"
          paused={false}
          reducedMotion={true}
          theme={BASE_THEME}
          player={{ displayName: 'Ana', validationCode: 1234 }}
          config={{}}
          result={{ time: 10.01, difference: 0.01, scoreMs: 10 }}
          prizeOutcome={outcome}
          onComplete={vi.fn()}
        />
      </ParticipantLanguageProvider>,
    )
    expect(screen.getByRole('status')).toHaveTextContent(label)
  })

  it('starts the timer when Jugar dismisses the preplay overlay', async () => {
    const meta: PublicGameResponse = {
      ok: true,
      gameId: 'GAME1234',
      gameType: 'T1MER',
      isActive: true,
      playMode: 'mobile',
      joinChannel: 'web',
      playerCount: 3,
      validatedCount: 0,
      recentPairs: [],
      joinUrl: '',
      ranking: [
        { playerId: 1, username: 'Líder', score: 5, timer: 10.005, rank: 1 },
        { playerId: 2, username: 'Segundo', score: 25, timer: 9.975, rank: 2 },
      ],
    }
    vi.spyOn(publicApi, 'getGame').mockResolvedValue(meta)
    const timerAssignment = { playerId: 7, displayName: 'Ana', validationCode: 4321, validated: false }
    savePlayerSession('GAME1234', 'tok', timerAssignment)
    vi.spyOn(publicApi, 'getPlayer').mockResolvedValue({
      ok: true,
      gameId: 'GAME1234',
      gameType: 'T1MER',
      playerToken: 'tok',
      assignment: timerAssignment,
      prizes: [],
      prizeOutcome: 'pending',
    })

    const { container } = renderT1merParticipant()
    expect(await screen.findByText('4321')).toBeInTheDocument()
    expect(screen.getByText('Líder')).toBeInTheDocument()
    expect(container.querySelector('.overlay-game-host__stage')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'EMPEZAR' })).not.toBeInTheDocument()

    vi.useFakeTimers()
    fireEvent.click(screen.getByRole('button', { name: 'Jugar' }))
    act(() => vi.advanceTimersByTime(300))
    vi.useRealTimers()

    expect(screen.queryByRole('button', { name: 'EMPEZAR' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'DETENER' })).toBeInTheDocument()
    expect(screen.getByRole('timer')).toHaveTextContent('00:00.0')
  })

  it('recovers a closed T1MER event to result with verifiable prizeOutcome and scene toggle', async () => {
    const meta: PublicGameResponse = {
      ok: true,
      gameId: 'GAME1234',
      gameType: 'T1MER',
      isActive: false,
      lifecycleState: 'inactive',
      playMode: 'mobile',
      joinChannel: 'web',
      playerCount: 5,
      validatedCount: 0,
      recentPairs: [],
      joinUrl: '',
      prizeCatalog: { ranking: { name: 'Premio Top 1', limit: 1, topX: 1 } },
    }
    vi.spyOn(publicApi, 'getGame').mockResolvedValue(meta)
    const finishedAssignment = {
      playerId: 7,
      displayName: 'Ana',
      validationCode: 4321,
      validated: false,
      timer: 10.42,
      score: 420,
    }
    savePlayerSession('GAME1234', 'tok', finishedAssignment)
    vi.spyOn(publicApi, 'getPlayer').mockResolvedValue({
      ok: true,
      gameId: 'GAME1234',
      gameType: 'T1MER',
      playerToken: 'tok',
      assignment: finishedAssignment,
      prizes: [],
      nativePrizes: [],
      prizeOutcome: 'lost',
    })

    renderT1merParticipant()
    expect(await screen.findByText('¡BOOM! Sin premio')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ver escena' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ver resultado y premios' })).not.toBeInTheDocument()
    expect(screen.getByRole('timer')).not.toHaveTextContent('??:??.?')
    expect(screen.getByRole('timer')).toHaveTextContent(/^10:4/)
  })

  it('shows a centered ranking table around the current player at the end of the game', async () => {
    const meta: PublicGameResponse = {
      ok: true,
      gameId: 'GAME1234',
      gameType: 'T1MER',
      isActive: true,
      playMode: 'mobile',
      joinChannel: 'web',
      playerCount: 7,
      validatedCount: 0,
      recentPairs: [],
      joinUrl: '',
      ranking: [
        { playerId: 1, username: 'Primero', score: 2, timer: 10.002, rank: 1 },
        { playerId: 2, username: 'Segundo', score: 15, timer: 10.015, rank: 2 },
        { playerId: 3, username: 'Tercero', score: 40, timer: 9.96, rank: 3 },
        { playerId: 7, username: 'Ana', score: 120, timer: 10.12, rank: 4 },
        { playerId: 5, username: 'Quinto', score: 210, timer: 10.21, rank: 5 },
        { playerId: 6, username: 'Sexto', score: 350, timer: 10.35, rank: 6 },
        { playerId: 8, username: 'Séptimo', score: 500, timer: 10.5, rank: 7 },
      ],
    }
    vi.spyOn(publicApi, 'getGame').mockResolvedValue(meta)
    const finishedAssignment = {
      playerId: 7,
      displayName: 'Ana',
      validationCode: 4321,
      validated: false,
      timer: 10.12,
      score: 120,
    }
    savePlayerSession('GAME1234', 'tok', finishedAssignment)
    vi.spyOn(publicApi, 'getPlayer').mockResolvedValue({
      ok: true,
      gameId: 'GAME1234',
      gameType: 'T1MER',
      playerToken: 'tok',
      assignment: finishedAssignment,
      prizes: [],
      prizeOutcome: 'pending',
    })

    renderT1merParticipant()
    const table = await screen.findByRole('table')
    const rows = Array.from(table.querySelectorAll('tbody tr'))
    expect(rows).toHaveLength(5)
    expect(rows[0]).toHaveTextContent('#2')
    expect(rows[0]).toHaveTextContent('Segundo')
    expect(rows[1]).toHaveTextContent('#3')
    expect(rows[2]).toHaveAttribute('aria-current', 'true')
    expect(rows[2]).toHaveTextContent('Ana')
    expect(rows[3]).toHaveTextContent('#5')
    expect(rows[3]).toHaveTextContent('Quinto')
    expect(rows[4]).toHaveTextContent('#6')
    expect(table).not.toHaveTextContent('Primero')
    expect(table).not.toHaveTextContent('Séptimo')
  })
})
