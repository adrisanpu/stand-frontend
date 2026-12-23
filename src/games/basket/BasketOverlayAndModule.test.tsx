import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../../games'
import { publicApi, type BasketAssignment, type PublicGameResponse, type PublicRankingEntry } from '../../api/publicApi'
import { GAME_MODULE_CONTRACT_VERSION } from '../../core/gameRuntime/contract'
import { getGameModule, hasOverlayGameModule } from '../../core/gameRuntime/registry'
import { ParticipantLanguageProvider } from '../../core/participant/participantLanguage'
import ParticipantShell from '../../core/participant/ParticipantShell'
import { savePlayerSession } from '../../core/participant/playerSession'
import { ThemeProvider } from '../../core/theme'
import { DEFAULT_BASKET_CONFIG } from './basketLogic'
import { basketAttemptStorageKey, persistBasketAttemptRecord } from './basketAttemptStorage'
import BasketStage from './BasketStage'
import { VisualScenarioContext } from '../visualScenario'
import BasketParticipantResult from './BasketParticipantResult'
import type { BasketStageConfig } from './basketTypes'
import basketStageSource from './BasketStage.tsx?raw'

vi.mock('../../api/publicApi', async () => {
  const actual = await vi.importActual<typeof import('../../api/publicApi')>('../../api/publicApi')
  return {
    ...actual,
    publicApi: {
      ...actual.publicApi,
      getGame: vi.fn(),
      getPlayer: vi.fn(),
      join: vi.fn(),
      requestEmailCode: vi.fn(),
      startBasketAttempt: vi.fn(),
      finishBasketAttempt: vi.fn(),
    },
  }
})

const sceneMock = vi.hoisted(() => ({
  failNext: false,
  instances: 0,
  dispose: vi.fn(),
  setElapsedMs: vi.fn(),
  setActiveShot: vi.fn(),
  clearShot: vi.fn(),
  setPaused: vi.fn(),
  setReducedMotion: vi.fn(),
  lastOptions: null as null | {
    reducedMotion?: boolean
    paused?: boolean
    transparentBackground?: boolean
    onScoreCelebration?: () => void
    onContextLost?: () => void
    onContextRestored?: () => void
  },
}))

vi.mock('./basketScene', () => ({
  BasketSceneController: class {
    constructor(_canvas: HTMLCanvasElement, options?: typeof sceneMock.lastOptions) {
      sceneMock.instances += 1
      sceneMock.lastOptions = options ?? null
      if (sceneMock.failNext) {
        sceneMock.failNext = false
        throw new Error('WebGL init failed')
      }
    }
    setElapsedMs(ms: number) { sceneMock.setElapsedMs(ms) }
    setActiveShot(shot: unknown, elapsed: number, scored?: boolean) { sceneMock.setActiveShot(shot, elapsed, scored) }
    clearShot() { sceneMock.clearShot() }
    setPaused(paused: boolean) { sceneMock.setPaused(paused) }
    setReducedMotion(reduced: boolean) { sceneMock.setReducedMotion(reduced) }
    dispose() { sceneMock.dispose() }
  },
}))

const DEFAULT_THEME = {
  primary: '#9CA3AF',
  accent: '#D1D5DB',
  background: '#0B0A12',
  surface: 'rgba(255,255,255,0.04)',
  textMain: '#EAEAF2',
  textSub: '#9AA0A6',
  mode: 'dark' as const,
}

const SAMPLE_RANKING: PublicRankingEntry[] = [
  { playerId: 1, rank: 1, username: 'Sofía', score: 9 },
  { playerId: 2, rank: 2, username: 'Marco', score: 7 },
  { playerId: 7, rank: 3, username: 'Ana', score: 5 },
  { playerId: 4, rank: 4, username: 'Luis', score: 4 },
  { playerId: 5, rank: 5, username: 'Nora', score: 2 },
]

function basketMeta(overrides: Partial<PublicGameResponse> = {}): PublicGameResponse {
  return {
    ok: true,
    gameId: 'BASK01',
    gameType: 'BASKET',
    gameName: 'Arena Basket',
    isActive: true,
    playMode: 'mobile',
    joinChannel: 'web',
    playerCount: 5,
    validatedCount: 5,
    recentPairs: [],
    joinUrl: '/play/BASK01',
    ranking: SAMPLE_RANKING,
    basketConfig: DEFAULT_BASKET_CONFIG,
    basketStartSnapshot: true,
    basketFinishSupported: true,
    rewardState: 'open',
    ...overrides,
  }
}

function renderBasketParticipant() {
  return render(
    <ThemeProvider game={null}>
      <MemoryRouter initialEntries={['/play/BASK01']}>
        <Routes>
          <Route path="/play/:gameId" element={<ParticipantShell />} />
        </Routes>
      </MemoryRouter>
    </ThemeProvider>,
  )
}

describe('BASKET decoupled module, stage and ParticipantShell integration', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
    sceneMock.failNext = false
    sceneMock.instances = 0
    sceneMock.lastOptions = null
  })

  afterEach(() => {
    cleanup()
    localStorage.clear()
    vi.useRealTimers()
  })

  it('registers basketGameModule in the runtime registry with contract v1.0', () => {
    expect(hasOverlayGameModule('BASKET')).toBe(true)
    const mod = getGameModule('BASKET')
    expect(mod).toBeDefined()
    expect(mod?.gameType).toBe('BASKET')
    expect(mod?.contractVersion).toBe(GAME_MODULE_CONTRACT_VERSION)
    expect(mod?.usesOverlayShell).toBe(true)
    expect(mod?.showValidationCodeInOverlay).toBe(true)
    expect(mod?.showRankingInOverlay).toBe(true)
  })

  it('keeps BasketStage isolated from publicApi, storage, tokens and CRM components', () => {
    expect(basketStageSource).not.toContain('publicApi')
    expect(basketStageSource).not.toContain('playerSession')
    expect(basketStageSource).not.toContain('basketAttemptStorage')
    expect(basketStageSource).not.toContain('JoinForm')
    expect(basketStageSource).not.toContain('ParticipantQuiz')
    expect(basketStageSource).not.toContain('NativePrizeClaims')
    expect(basketStageSource).not.toContain('localStorage')
  })

  it('keeps the custom scene background visible behind the 3D court', () => {
    render(<ParticipantLanguageProvider><VisualScenarioContext.Provider value={{ id: 'a'.repeat(32), url: 'https://example.test/a.png' }}>
      <BasketStage contractVersion={GAME_MODULE_CONTRACT_VERSION} phase="ready" paused={false} reducedMotion={false}
        theme={DEFAULT_THEME} player={null} config={{}} result={null} prizeOutcome="pending" onComplete={vi.fn()} />
    </VisualScenarioContext.Provider></ParticipantLanguageProvider>)
    expect(sceneMock.lastOptions?.transparentBackground).toBe(true)
  })

  it('handles WebGL initialization failure and Retry 3D while the clock keeps running, and respects reducedMotion', () => {
    sceneMock.failNext = true
    const onStageError = vi.fn()
    const onReady = vi.fn()
    const baseConfig: BasketStageConfig = {
      status: 'playing',
      canStart: true,
      prizeState: 'open',
      elapsedMs: 5_000,
      durationMs: 30_000,
      shots: [],
    }
    const { rerender, unmount } = render(
      <ParticipantLanguageProvider>
        <BasketStage
          contractVersion={GAME_MODULE_CONTRACT_VERSION}
          phase="playing"
          paused={false}
          reducedMotion={false}
          theme={DEFAULT_THEME}
          player={{ displayName: 'Ana' }}
          config={baseConfig}
          result={null}
          prizeOutcome="pending"
          onReady={onReady}
          onStageError={onStageError}
          onComplete={() => {}}
        />
      </ParticipantLanguageProvider>,
    )

    expect(screen.getByRole('alert')).toHaveTextContent('Escena 3D no disponible')
    expect(screen.getByTestId('basket-timer')).toHaveTextContent('25.0 s')
    expect(onStageError).toHaveBeenCalledTimes(1)

    // Clock advances independently even while 3D failed
    rerender(
      <ParticipantLanguageProvider>
        <BasketStage
          contractVersion={GAME_MODULE_CONTRACT_VERSION}
          phase="playing"
          paused={false}
          reducedMotion={true}
          theme={DEFAULT_THEME}
          player={{ displayName: 'Ana' }}
          config={{ ...baseConfig, elapsedMs: 12_500 }}
          result={null}
          prizeOutcome="pending"
          onReady={onReady}
          onStageError={onStageError}
          onComplete={() => {}}
        />
      </ParticipantLanguageProvider>,
    )
    expect(screen.getByTestId('basket-timer')).toHaveTextContent('17.5 s')
    expect(sceneMock.instances).toBe(1)

    // Clicking "Reintentar 3D" recreates the scene and clears the error
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar 3D' }))
    expect(screen.queryByText('Escena 3D no disponible')).not.toBeInTheDocument()
    expect(sceneMock.instances).toBe(2)
    expect(onReady).toHaveBeenCalled()

    // Under reducedMotion, celebration callback does not render +1 pop or celebrating class
    act(() => { sceneMock.lastOptions?.onScoreCelebration?.() })
    expect(screen.queryByText('+1')).not.toBeInTheDocument()

    unmount()
    expect(sceneMock.dispose).toHaveBeenCalled()
  })

  it('highlights the player row without a "Tú" label and shows neighboring rows in BasketParticipantResult', () => {
    render(
      <ParticipantLanguageProvider>
        <BasketParticipantResult
          displayName="Ana"
          score={5}
          rank={3}
          ranking={SAMPLE_RANKING}
        />
      </ParticipantLanguageProvider>,
    )

    expect(screen.getByTestId('basket-final-score')).toHaveTextContent('5')
    expect(screen.getByText('Sofía')).toBeInTheDocument()
    expect(screen.getByText('Marco')).toBeInTheDocument()
    expect(screen.getByText('Luis')).toBeInTheDocument()
    expect(screen.getByText('Nora')).toBeInTheDocument()
    const currentRow = screen.getAllByText('Ana').find((el) => el.closest('tr'))?.closest('tr')
    expect(currentRow).toHaveClass('overlay-game-host__ranking-current')
    expect(currentRow).not.toHaveTextContent('Tú')
    expect(screen.queryByText(/\bTú\b/)).not.toBeInTheDocument()
  })

  it('renders BASKET stage behind registration with light overlay theme, ignoring custom colors, and inherits English language', async () => {
    vi.mocked(publicApi.getGame).mockResolvedValue(
      basketMeta({
        appearance: { themeMode: 'light', colors: { primary: '#ff0000', accent: '#00ff00' } },
        formConfig: {
          defaultLanguage: 'en',
          registrationTitle: '',
          registrationDescription: '',
          quizTitle: '',
          quizDescription: '',
          logoKey: null,
          bannerKey: null,
          appearance: { themeMode: 'light', colors: { primary: '#ff0000', accent: '#00ff00' } },
          quizMoment: 'disabled',
        },
      }),
    )

    const { container } = renderBasketParticipant()
    expect(await screen.findByRole('button', { name: 'Continue' })).toBeInTheDocument()
    const host = container.querySelector('.overlay-game-host')
    expect(host).toHaveAttribute('data-overlay-theme', 'light')
    expect(container.querySelector('.basket-stage')).toHaveAttribute('data-stage-phase', 'overlay_locked')
    expect(document.documentElement.style.getPropertyValue('--color-primary')).toBe('#9CA3AF')
  })

  it('dismisses the preplay overlay on Play, runs the authoritative BASKET flow, and renders backend ranking and prizes', async () => {
    const player: BasketAssignment = { gameType: 'BASKET', playerId: 7, displayName: 'Ana', attempt: null }
    savePlayerSession('BASK01', 'tok-1', player)
    vi.mocked(publicApi.getGame).mockResolvedValue(basketMeta())
    vi.mocked(publicApi.getPlayer).mockResolvedValue({
      ok: true,
      gameId: 'BASK01',
      gameType: 'BASKET',
      playerToken: 'tok-1',
      assignment: player,
      prizes: [],
    })
    vi.mocked(publicApi.startBasketAttempt).mockImplementation(async ({ attemptId }) => ({
      ok: true,
      gameId: 'BASK01',
      playerId: 7,
      attemptId,
      status: 'started',
      startedAt: '2026-04-01T10:00:00.000Z',
      serverNow: '2026-04-01T10:00:00.000Z',
      expiresAt: '2026-04-01T10:00:30.000Z',
      configVersion: '1',
      configSnapshot: DEFAULT_BASKET_CONFIG,
    }))
    vi.mocked(publicApi.finishBasketAttempt).mockImplementation(async ({ attemptId }) => ({
      ok: true,
      gameId: 'BASK01',
      playerId: 7,
      attemptId,
      status: 'finished',
      configVersion: '1',
      score: 0,
      rank: 3,
      scoreUpdatedAt: '2026-04-01T10:00:30.000Z',
      finishedAt: '2026-04-01T10:00:30.000Z',
    }))

    const { container } = renderBasketParticipant()
    expect(await screen.findByText('Jugando como')).toBeInTheDocument()
    expect(container.querySelector('.overlay-game-host')).toHaveAttribute('data-overlay-theme', 'dark')

    vi.useFakeTimers()
    vi.spyOn(performance, 'now').mockImplementation(() => Date.now())
    fireEvent.click(screen.getByRole('button', { name: 'Jugar' }))
    await act(async () => { vi.advanceTimersByTime(320) })

    // Dismissing preplay starts the official attempt.
    expect(screen.queryByRole('button', { name: 'Jugar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'EMPEZAR' })).not.toBeInTheDocument()
    expect(publicApi.startBasketAttempt).toHaveBeenCalledTimes(1)

    // Backend returns updated prize on refresh after finish
    vi.mocked(publicApi.getPlayer).mockResolvedValue({
      ok: true,
      gameId: 'BASK01',
      gameType: 'BASKET',
      playerToken: 'tok-1',
      assignment: {
        ...player,
        score: 0,
        rank: 3,
        attempt: {
          attemptId: 'att-1',
          status: 'finished',
          startedAt: '2026-04-01T10:00:00.000Z',
          serverNow: '2026-04-01T10:00:30.000Z',
          expiresAt: '2026-04-01T10:00:30.000Z',
          finishedAt: '2026-04-01T10:00:30.000Z',
          configVersion: '1',
          configSnapshot: DEFAULT_BASKET_CONFIG,
        },
      },
      prizes: [],
      nativePrizes: [{ id: 'p1', name: 'Premio del ranking', state: 'available', token: 'prize-basket-7' }],
    })

    // Advance past 30s duration + 2s flight window (technicalEndMs = 32_000) so controller submits automatically
    await act(async () => { vi.advanceTimersByTime(32_200) })
    vi.useRealTimers()

    expect(publicApi.finishBasketAttempt).toHaveBeenCalledTimes(1)
    expect(publicApi.getPlayer).toHaveBeenCalledWith('tok-1', 'BASK01')
    expect(await screen.findByText('¡Fin de la partida!')).toBeInTheDocument()
    expect(screen.getByTestId('basket-final-score')).toHaveTextContent('0')
    const anaRow = screen.getAllByText('Ana').find((el) => el.closest('tr'))?.closest('tr')
    expect(anaRow).toHaveClass('overlay-game-host__ranking-current')
    expect(screen.queryByText(/\bTú\b/)).not.toBeInTheDocument()
    expect(await screen.findByRole('img', { name: 'QR Premio del ranking' })).toHaveAttribute(
      'src',
      expect.stringContaining('data=prize-basket-7'),
    )
  })

  it('recovers an active started attempt after reload without showing preplay overlay or creating a new attempt', async () => {
    const attemptId = 'existing-att'
    const key = basketAttemptStorageKey('BASK01', 7)
    persistBasketAttemptRecord(key, {
      schemaVersion: 1,
      gameId: 'BASK01',
      playerId: 7,
      attemptId,
      phase: 'started',
      startedAt: '2026-04-01T10:00:00.000Z',
      serverNow: '2026-04-01T10:00:10.000Z',
      expiresAt: '2026-04-01T10:00:30.000Z',
      configVersion: '1',
      shots: [],
    })
    const activePlayer: BasketAssignment = {
      gameType: 'BASKET',
      playerId: 7,
      displayName: 'Ana',
      attempt: {
        attemptId,
        status: 'started',
        startedAt: '2026-04-01T10:00:00.000Z',
        serverNow: '2026-04-01T10:00:10.000Z',
        expiresAt: '2026-04-01T10:00:30.000Z',
        configVersion: '1',
        configSnapshot: DEFAULT_BASKET_CONFIG,
      },
    }
    savePlayerSession('BASK01', 'tok-1', activePlayer)
    vi.mocked(publicApi.getGame).mockResolvedValue(basketMeta())
    vi.mocked(publicApi.getPlayer).mockResolvedValue({
      ok: true,
      gameId: 'BASK01',
      gameType: 'BASKET',
      playerToken: 'tok-1',
      assignment: activePlayer,
      prizes: [],
    })

    renderBasketParticipant()
    await waitFor(() => expect(screen.getByTestId('basket-timer')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Jugar' })).not.toBeInTheDocument()
    expect(publicApi.startBasketAttempt).not.toHaveBeenCalled()
  })

  it('renders an expired attempt cleanly without allowing a replacement attempt', async () => {
    const expiredPlayer: BasketAssignment = {
      gameType: 'BASKET',
      playerId: 7,
      displayName: 'Ana',
      attempt: {
        attemptId: 'expired-att',
        status: 'expired',
        startedAt: '2026-04-01T10:00:00.000Z',
        serverNow: '2026-04-01T10:00:45.000Z',
        expiresAt: '2026-04-01T10:00:40.000Z',
        configVersion: '1',
        configSnapshot: DEFAULT_BASKET_CONFIG,
      },
    }
    savePlayerSession('BASK01', 'tok-1', expiredPlayer)
    vi.mocked(publicApi.getGame).mockResolvedValue(basketMeta())
    vi.mocked(publicApi.getPlayer).mockResolvedValue({
      ok: true,
      gameId: 'BASK01',
      gameType: 'BASKET',
      playerToken: 'tok-1',
      assignment: expiredPlayer,
      prizes: [],
    })

    renderBasketParticipant()
    expect(await screen.findByText('Intento caducado')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'EMPEZAR' })).not.toBeInTheDocument()
    expect(publicApi.startBasketAttempt).not.toHaveBeenCalled()
  })
})
