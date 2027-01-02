import { within, act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PublicApiError, publicApi, type MobileAssignment, type StackAssignment, type PublicGameResponse, type PlayerResponse, type PlayerAssignment } from '../../api/publicApi'
import { DEFAULT_STACK_CONFIG } from '../../games/stack/stackLogic'
import { DEFAULT_BASKET_CONFIG } from '../../games/basket/basketLogic'
import { DEFAULT_CROSS_CONFIG, type CrossResult, type CrossStageConfig } from '../../games/cross/crossTypes'
import type { GameStageProps } from '../gameRuntime/contract'
import { saveStoredDriveAttempt } from '../../games/drive/driveAttemptStorage'
import { DEFAULT_RULETA_CONFIG } from '../../games/ruleta/ruletaLogic'
import { StrictMode, useEffect, useRef } from 'react'
import ParticipantShell from './ParticipantShell'
import { loadAssignment, loadPlayerToken, savePlayerSession } from './playerSession'
import { STORAGE_KEY_COLORS, STORAGE_KEY_THEME_MODE } from '../storageKeys'

vi.mock('../../api/publicApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/publicApi')>()
  return {
    ...actual,
    publicApi: { getGame: vi.fn(), getEmpareja2Catalog: vi.fn(), getPlayer: vi.fn(), join: vi.fn(), play: vi.fn(), requestEmailCode: vi.fn(), resumeEmailRegistration: vi.fn(), uploadParticipantPhoto: vi.fn(), validate: vi.fn(), spinRuleta: vi.fn(), startDriveAttempt: vi.fn(), finishDriveAttempt: vi.fn(),
      createInstagramLink: vi.fn(),
      walletPassUrl: vi.fn((token: string, platform: string) => `/wallet/${platform}?token=${token}`),
    },
  }
})
const { createEmpareja2SceneMock, createLetrasSceneMock, createImpostorSceneMock } = vi.hoisted(() => ({
  createEmpareja2SceneMock: vi.fn((options: {
    onStatus?: (status: 'ready' | 'lost' | 'unavailable', reason?: string) => void
    onAssetsReady?: () => void
  }) => {
    options.onStatus?.('ready')
    options.onAssetsReady?.()
    return {
      updateState: vi.fn(),
      dispose: vi.fn(),
    }
  }),
  createLetrasSceneMock: vi.fn((options: {
    onStatus?: (status: 'ready' | 'lost' | 'unavailable', reason?: string) => void
  }) => {
    options.onStatus?.('ready')
    return {
      updateState: vi.fn(),
      dispose: vi.fn(),
    }
  }),
  createImpostorSceneMock: vi.fn((options: {
    onStatus?: (status: 'ready' | 'lost' | 'unavailable', reason?: string) => void
  }): { updateState: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn> } | null => {
    options.onStatus?.('ready')
    return {
      updateState: vi.fn(),
      dispose: vi.fn(),
    }
  }),
}))
vi.mock('../../games/empareja2/empareja2Scene', () => ({
  createEmpareja2Scene: createEmpareja2SceneMock,
}))
vi.mock('../../games/letras/letrasScene', () => ({
  createLetrasScene: createLetrasSceneMock,
}))
vi.mock('../../games/impostor/impostorScene', () => ({
  createImpostorScene: createImpostorSceneMock,
}))
vi.mock('../../games/ruleta/ruletaScene', () => ({
  createRuletaScene: (_canvas: HTMLCanvasElement, options: {
    onStatus?: (status: 'ready' | 'lost') => void
    onComplete?: () => void
  }) => {
    options.onStatus?.('ready')
    return {
      spin: vi.fn(() => {
        options.onComplete?.()
      }),
      showResult: vi.fn(),
      setDragOffset: vi.fn(),
      reset: vi.fn(),
      dispose: vi.fn(),
    }
  },
}))
vi.mock('../../games/cross/CrossStage', () => ({
  default: function MockCrossStage({ phase, config, onStart, onComplete, player, paused }: GameStageProps<CrossStageConfig, CrossResult>) {
    const started = useRef(false)
    useEffect(() => {
      if (config.autoStart && config.canStart && phase === 'ready' && !paused && !started.current) {
        started.current = true
        onStart?.()
      }
    }, [config.autoStart, config.canStart, phase, paused, onStart])
    return <div data-testid="cross-stage" data-phase={phase} data-scene={config.scenario} data-character={config.character}>
      {JSON.stringify(player)}
      {phase === 'ready' && !config.autoStart && config.canStart && <button onClick={onStart}>Start CROSS</button>}
      {phase === 'playing' && <button onClick={() => onComplete({ distance: 13, finishReason: 'lag', durationSeconds: 8 })}>Finish CROSS</button>}
    </div>
  },
}))
vi.mock('../../games/drive/DriveStage', () => ({
  default: ({ phase, onStart, onComplete }: {
    phase: string
    onStart?: () => void
    onComplete: (result: { distance: number; finishReason: 'collision'; durationSeconds: number }) => void
  }) => <div data-testid="drive-test-stage">
    {phase === 'ready' && <button onClick={onStart}>Start DRIVE test</button>}
    {phase === 'playing' && <button onClick={() => onComplete({ distance: 125, finishReason: 'collision', durationSeconds: 10 })}>Finish DRIVE test</button>}
  </div>,
}))
vi.mock('../../games/stack/stackScene', () => ({
  createStackScene: (_canvas: HTMLCanvasElement, options: {
    session?: { engine: { snapshot: unknown; start: () => void; place: () => void } }
    onUpdate: (value: unknown) => void
  }) => ({
    start: () => {
      options.session?.engine.start()
      if (options.session) options.onUpdate(options.session.engine.snapshot)
    },
    place: () => {
      options.session?.engine.place()
      if (options.session) options.onUpdate(options.session.engine.snapshot)
    },
    setPaused: vi.fn(),
    dispose: vi.fn(),
  }),
}))

beforeEach(() => {
  vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true)
  vi.mocked(publicApi.getEmpareja2Catalog).mockResolvedValue({
    ok: true,
    pairs: [
      { characters: [{ name: 'Sol', imageUrl: null }, { name: 'Luna', imageUrl: null }] },
    ],
    total: 1,
    offset: 0,
    limit: 6,
    hasMore: false,
    expiresIn: 120,
  })
  vi.mocked(publicApi.resumeEmailRegistration).mockResolvedValue({
    ok: true, detailsRequired: true, existingPlayer: false,
    fields: { username: true, phone: true, consent: true, loyaltyConsent: false },
  })
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = vi.fn(() => 'blob:profile-preview')
    static revokeObjectURL = vi.fn()
  })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

const assignment: StackAssignment = { gameType: 'STACK', playerId: 1, displayName: 'Jugador', attempt: null }

function renderParticipant(strict = false, gameId = 'GAME1234') {
  const participant = (
    <MemoryRouter initialEntries={[`/play/${gameId}`]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes><Route path="/play/:gameId" element={<ParticipantShell />} /></Routes>
    </MemoryRouter>
  )
  return render(strict ? <StrictMode>{participant}</StrictMode> : participant)
}

async function spinReel(english = false) {
  fireEvent.click(screen.getByRole('button', { name: english ? 'Spin reel' : 'Girar ruleta' }))
  await act(async () => { vi.advanceTimersByTime(5000) })
  await act(async () => { vi.advanceTimersByTime(1550) })
  await act(async () => { vi.advanceTimersByTime(850) })
  fireEvent.click(screen.getByRole('button', { name: english ? 'Start searching →' : 'Empezar búsqueda →' }))
}

async function revealEmpareja2Assignment() {
  const play = await screen.findByRole('button', { name: 'Jugar' })
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  try {
    fireEvent.click(play)
    await act(async () => { vi.advanceTimersByTime(260) })
    await spinReel()
  } finally {
    vi.useRealTimers()
  }
}

async function advanceToParticipantDetails(email = 'player@example.test') {
  fireEvent.change(await screen.findByLabelText(/Email/), { target: { value: email } })
  await act(async () => { fireEvent.click(await screen.findByRole('button', { name: 'Continuar' })) })
}

it('shows only neutral loading until the game configuration is available', async () => {
  localStorage.clear()
  let resolveGame!: (game: PublicGameResponse) => void
  vi.mocked(publicApi.getGame).mockImplementationOnce(() => new Promise(resolve => { resolveGame = resolve }))
  const { container } = renderParticipant()
  expect(screen.getByRole('status')).toHaveTextContent('Cargando...')
  expect(container.querySelector('.play-card')).not.toBeInTheDocument()
  expect(screen.queryByRole('combobox', { name: 'Idioma' })).not.toBeInTheDocument()
  expect(screen.queryByTestId('prize-spotlight-carousel')).not.toBeInTheDocument()
  await act(async () => { resolveGame({
    ok: true, gameId: 'GAME1234', gameType: 'CROSS', isActive: true, playMode: 'mobile', joinChannel: 'web',
    playerCount: 0, validatedCount: 0, recentPairs: [], joinUrl: '', crossConfig: DEFAULT_CROSS_CONFIG,
  }) })
  expect(await screen.findByLabelText(/Email/)).toBeInTheDocument()
  expect(screen.queryByText('Cargando...')).not.toBeInTheDocument()
  expect(container.querySelector('.overlay-game-host')).toBeInTheDocument()
})

describe('CROSS participant flow', () => {
  const cross = { gameType: 'CROSS' as const, playerId: 14, displayName: 'Luz', validationCode: 1234, attempt: null }
  const player = { ok: true, gameId: 'GAME1234', gameType: 'CROSS', playerToken: 'private-token', assignment: cross, prizes: [] }
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation((...args) => {
      throw new Error(`Unexpected React error in CROSS: ${args.join(' ')}`)
    })
    vi.clearAllMocks()
    localStorage.clear()
    savePlayerSession('GAME1234', 'private-token', cross)
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'CROSS', isActive: true, playMode: 'mobile', joinChannel: 'web',
      playerCount: 3, validatedCount: 0, recentPairs: [], joinUrl: '', crossConfig: DEFAULT_CROSS_CONFIG,
      ranking: [{ playerId: 7, username: 'Anna', rank: 1, score: 20 }, { playerId: 14, username: 'Luz', rank: 2, score: 13 }],
    })
    vi.mocked(publicApi.finishDriveAttempt).mockImplementation(async ({ attemptId, distance }) => ({
      ok: true, gameId: player.gameId, playerId: 14, attemptId, status: 'finished', configVersion: '1',
      score: distance, rank: 2, finishedAt: '2026-01-01T00:00:10Z', scoreUpdatedAt: '2026-01-01T00:00:10Z',
    }))
  })
  afterEach(() => {
    vi.restoreAllMocks()
    sessionStorage.clear()
    localStorage.clear()
  })

  it('does not request Instagram before playing even when a prize requires it', async () => {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'CROSS', isActive: true, playMode: 'mobile', joinChannel: 'web',
      playerCount: 1, validatedCount: 0, recentPairs: [], joinUrl: '', crossConfig: DEFAULT_CROSS_CONFIG,
      instagram: { required: true, username: 'marca' },
      rewardRules: [{ condition: 'completed', names: ['Copa'], requireInstagramFollow: true }],
    })
    vi.mocked(publicApi.getPlayer).mockResolvedValue(player)
    renderParticipant()
    expect(await screen.findByRole('button', { name: 'Jugar' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Verificación de Instagram')).not.toBeInTheDocument()
    expect(screen.queryByText(/Seguir en Instagram/)).not.toBeInTheDocument()
  })

  it('keeps CROSS locked until play, uses the start snapshot and reveals only verified awards', async () => {
    vi.mocked(publicApi.getPlayer).mockResolvedValueOnce(player).mockResolvedValue({
      ...player, prizeOutcome: 'won', rewardSummary: {
        awards: [{ source: 'stand', id: 'cup', name: 'Copa', condition: 'completed', state: 'available', token: 'reward-token' }],
        state: 'open', finalPrizesPending: false, walletUrl: null,
      },
    })
    vi.mocked(publicApi.startDriveAttempt).mockImplementation(async ({ attemptId }) => ({
      ok: true, gameId: player.gameId, playerId: 14, attemptId, status: 'started', configVersion: '1',
      startedAt: '2026-01-01T00:00:00Z', configSnapshot: { configVersion: '1', character: 'blue-cube', scenario: 'salamandra' },
    }))
    renderParticipant()
    const stage = await screen.findByTestId('cross-stage')
    expect(stage).toHaveAttribute('data-phase', 'overlay_locked')
    expect(stage).not.toHaveTextContent('private-token')
    expect(screen.getByText('1234')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Jugar' }))
    const finish = await screen.findByRole('button', { name: 'Finish CROSS' })
    expect(screen.queryByRole('button', { name: 'Start CROSS' })).not.toBeInTheDocument()
    expect(stage).toHaveAttribute('data-scene', 'salamandra')
    expect(stage).toHaveAttribute('data-character', 'blue-cube')
    await act(async () => { fireEvent.click(finish) })
    const reveal = await screen.findByRole('button', { name: 'Ver premios' })
    expect(screen.queryByText('Copa')).toBeNull()
    expect(publicApi.finishDriveAttempt).toHaveBeenCalledWith(expect.objectContaining({ distance: 13, reason: 'lag' }))
    expect(screen.getByRole('row', { current: true })).toHaveTextContent('Luz')
    expect(screen.getByText('Anna')).toBeInTheDocument()
    expect(screen.queryByText('Tú')).toBeNull()
    fireEvent.click(reveal)
    expect(screen.getByText('Copa')).toBeInTheDocument()
    expect(stage).not.toHaveTextContent('reward-token')
    expect(publicApi.startDriveAttempt).toHaveBeenCalledOnce()
  })

  it('reconciles an interrupted attempt once instead of granting another start', async () => {
    vi.mocked(publicApi.getPlayer).mockResolvedValue({ ...player, assignment: {
      ...cross, attempt: { attemptId: 'saved', status: 'started', startedAt: '2026-01-01T00:00:00Z', configVersion: '1' },
    } })
    saveStoredDriveAttempt({ gameId: player.gameId, playerId: 14, attemptId: 'saved', phase: 'started', distance: 37 })
    renderParticipant(true)
    expect(await screen.findByTestId('drive-final-score')).toHaveTextContent('37 m')
    expect(publicApi.finishDriveAttempt).toHaveBeenCalledOnce()
    expect(publicApi.finishDriveAttempt).toHaveBeenCalledWith(expect.objectContaining({ attemptId: 'saved', distance: 37, reason: 'interrupted' }))
    expect(publicApi.startDriveAttempt).not.toHaveBeenCalled()
  })
})

describe('ParticipantShell STACK integration', () => {
  it('shows one personalized PREMIO prompt instead of the web follow check for a reserved BASKET prize', async () => {
    const basket = {
      gameType: 'BASKET' as const, playerId: 1, score: 3, rank: 1,
      attempt: {
        attemptId: 'a1', status: 'finished' as const, configVersion: '1' as const, configSnapshot: DEFAULT_BASKET_CONFIG,
        startedAt: '2026-01-01T00:00:00Z', expiresAt: '2026-01-01T00:01:00Z', serverNow: '2026-01-01T00:00:31Z',
      },
    }
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'BASKET', isActive: true, playMode: 'mobile', joinChannel: 'web',
      playerCount: 1, validatedCount: 0, recentPairs: [], joinUrl: '', basketConfig: DEFAULT_BASKET_CONFIG,
      rewardRules: [{ condition: 'top_finish', topX: 3, names: ['Copa'], requireInstagramFollow: true }],
      instagram: { required: true, username: 'marca' },
    })
    savePlayerSession('GAME1234', 'token', basket)
    vi.mocked(publicApi.getPlayer).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'BASKET', playerToken: 'token', assignment: basket, prizes: [],
      rewardSummary: {
        state: 'open', walletUrl: null, finalPrizesPending: false, instagramDm: true, instagramUsername: 'marca',
        awards: [{ id: 'cup', source: 'stand', condition: 'top_finish', name: 'Copa', state: 'instagram_required' }],
      },
    })
    vi.mocked(publicApi.createInstagramLink).mockResolvedValue({
      required: true, username: 'marca', linked: false, status: 'not_linked', isFollowing: false,
      igUsername: null, chatUrl: 'https://ig.me/m/marca?ref=opaque', verifiedAt: null, checkedAt: null,
    })
    renderParticipant()
    expect(await screen.findByRole('link', { name: 'Reclamar premio' })).toHaveAttribute('href', 'https://ig.me/m/marca?ref=opaque')
    expect(screen.getByText(/envía PREMIO|Envía PREMIO/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Comprobar/ })).not.toBeInTheDocument()
  })

  it('starts and finishes DRIVE once and shows the confirmed result', async () => {
    const drive = { gameType: 'DRIVE' as const, playerId: 1, displayName: 'Alex', attempt: null }
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'DRIVE', isActive: true, playMode: 'mobile',
      joinChannel: 'web', playerCount: 1, validatedCount: 0, recentPairs: [], joinUrl: '',
    })
    vi.mocked(publicApi.getPlayer).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'DRIVE', playerToken: 'token', assignment: drive, prizes: [],
    })
    vi.mocked(publicApi.startDriveAttempt).mockImplementation(async ({ attemptId }) => ({
      ok: true, gameId: 'GAME1234', playerId: 1, attemptId, status: 'started',
      configVersion: '1', startedAt: '2026-01-01T00:00:00Z',
      configSnapshot: { configVersion: '1' },
    }))
    vi.mocked(publicApi.finishDriveAttempt).mockImplementation(async ({ attemptId }) => ({
      ok: true, gameId: 'GAME1234', playerId: 1, attemptId, status: 'finished',
      configVersion: '1', score: 125, rank: 1, finishedAt: '2026-01-01T00:00:10Z', scoreUpdatedAt: '2026-01-01T00:00:10Z',
    }))
    savePlayerSession('GAME1234', 'token', drive)
    renderParticipant()
    fireEvent.click(await screen.findByRole('button', { name: 'Jugar' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Start DRIVE test' }))
    const finish = await screen.findByRole('button', { name: 'Finish DRIVE test' })
    await act(async () => { fireEvent.click(finish) })
    expect(await screen.findByTestId('drive-final-score')).toHaveTextContent('125 m')
    expect(publicApi.finishDriveAttempt).toHaveBeenCalledOnce()
  })

  it('updates the top-final countdown and shows closing, then confirmed closed, without resetting play', async () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(1_800_000_000_000)
      const meta: PublicGameResponse = {
        ok: true, gameId: 'GAME1234', gameType: 'STACK', isActive: true, playMode: 'mobile', joinChannel: 'web',
        playerCount: 1, validatedCount: 0, recentPairs: [], joinUrl: '', rewardState: 'open',
        autoCloseAt: 1_800_000_002, rewardRules: [{ condition: 'top_final', topX: 3, names: ['Copa'] }],
      }
      vi.mocked(publicApi.getGame).mockClear().mockResolvedValue(meta)
      savePlayerSession('GAME1234', 'token', assignment)
      vi.mocked(publicApi.getPlayer).mockResolvedValue({
        ok: true, gameType: 'STACK', gameId: 'GAME1234', playerToken: 'token', assignment, prizes: [],
      })
      renderParticipant()
      await act(async () => {})
      const scene = screen.getByTestId('stack-stage')
      expect(screen.getByRole('button', { name: 'Jugar' })).toBeInTheDocument()
      expect(screen.getByText('Top 3 al cerrar')).toBeInTheDocument()
      expect(screen.getByRole('timer')).toHaveTextContent('Cierra en 00:00:02')
      await act(async () => { vi.advanceTimersByTime(1000) })
      expect(screen.getByRole('timer')).toHaveTextContent('Cierra en 00:00:01')
      expect(publicApi.getGame).toHaveBeenCalledTimes(1)
      await act(async () => { vi.advanceTimersByTime(1000) })
      expect(screen.queryByRole('timer')).not.toBeInTheDocument()
      expect(screen.getByText('Cerrando')).toBeInTheDocument()
      vi.mocked(publicApi.getGame).mockResolvedValue({ ...meta, autoCloseAt: undefined, isActive: false, rewardState: 'closed' })
      await act(async () => { vi.advanceTimersByTime(10000) })
      expect(screen.getByText('Cerrado')).toBeInTheDocument()
      expect(screen.getByTestId('stack-stage')).toBe(scene)
    } finally {
      vi.useRealTimers()
    }
  })

  it.each(['EMPAREJA2', 'STACK'] as const)('renders cutover native awards for legacy %s without lifecycle metadata or legacy prizes', async gameType => {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType, isActive: true,
      playMode: 'mobile', joinChannel: 'web', playerCount: 1, validatedCount: 0,
      recentPairs: [], joinUrl: '', ...(gameType === 'STACK' ? { stackConfig: DEFAULT_STACK_CONFIG } : {}),
    })
    const restored = gameType === 'STACK' ? assignment
      : { playerId: 7, characterId: 1, characterName: 'Sol', partnerCharacterName: 'Luna', validationCode: 5678, validated: false }
    savePlayerSession('GAME1234', 'token', restored)
    vi.mocked(publicApi.getPlayer).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType, playerToken: 'token', assignment: restored, prizes: [],
      nativePrizes: [{ id: 'original-award', name: 'Legacy medal', state: 'available', token: 'original-kind-v-token' }],
    })
    renderParticipant()
    expect(await screen.findByText('Legacy medal')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'QR Legacy medal' })).toHaveAttribute('src', expect.stringContaining('data=original-kind-v-token'))
    expect(screen.queryByRole('link', { name: /Wallet/ })).not.toBeInTheDocument()
    if (gameType === 'STACK') {
      expect(screen.getByTestId('stack-stage')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Jugar' })).toBeInTheDocument()
    } else {
      await revealEmpareja2Assignment()
      expect(await screen.findByRole('button', { name: 'Validar pareja' })).toBeEnabled()
    }
  })
  it('passes unavailable native prize reasons through restored sessions without blocking gameplay', async () => {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'EMPAREJA2', isActive: true,
      playMode: 'mobile', joinChannel: 'web', playerCount: 1, validatedCount: 0,
      recentPairs: [], joinUrl: '',
    })
    const pair = { playerId: 7, characterId: 1, characterName: 'Sol', partnerCharacterName: 'Luna', validationCode: 5678, validated: false }
    savePlayerSession('GAME1234', 'token', pair)
    vi.mocked(publicApi.getPlayer).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'EMPAREJA2', playerToken: 'token', assignment: pair, prizes: [],
      prizeUnavailable: [{ condition: 'validation', reason: 'global_stock_exhausted' }],
    })
    renderParticipant()
    expect(await screen.findByText('Se ha agotado el stock compartido del premio.')).toBeInTheDocument()
    await revealEmpareja2Assignment()
    expect(await screen.findByRole('button', { name: 'Validar pareja' })).toBeEnabled()
    expect(screen.getByText('Sol')).toBeInTheDocument()
  })
  it('shows the raffle after a collected prize even before the game result', async () => {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'EMPAREJA2', isActive: true,
      playMode: 'mobile', joinChannel: 'web', playerCount: 1, validatedCount: 0,
      recentPairs: [], joinUrl: '', raffleEntry: { mode: 'automatic', prizeName: 'Camiseta' },
    })
    const pair = { playerId: 7, characterId: 1, characterName: 'Sol', partnerCharacterName: 'Luna', validationCode: 5678, validated: false }
    savePlayerSession('GAME1234', 'token', pair)
    vi.mocked(publicApi.getPlayer).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'EMPAREJA2', playerToken: 'token', assignment: pair, prizes: [],
      nativePrizes: [{ id: 'collected', name: 'SHOT', state: 'delivered', token: null }],
    })
    renderParticipant()
    expect(await screen.findByRole('heading', { name: 'Camiseta' })).toBeInTheDocument()
    expect(screen.getByText(/si cumples las condiciones/)).toBeInTheDocument()
  })
  it('restores an existing STACK session after definitive closure even when paused', async () => {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'STACK', isActive: false,
      playMode: 'mobile', joinChannel: 'web', playerCount: 1, validatedCount: 0,
      recentPairs: [], joinUrl: '', stackConfig: DEFAULT_STACK_CONFIG,
      rewardState: 'closed', rewardRules: [],
    })
    savePlayerSession('GAME1234', 'token', assignment)
    vi.mocked(publicApi.getPlayer).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'STACK', playerToken: 'token',
      assignment, prizes: [],
    })
    renderParticipant()
    expect(await screen.findByTestId('stack-stage')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Jugar' })).toBeInTheDocument()
    expect(publicApi.getPlayer).toHaveBeenCalledWith('token', 'GAME1234')
  })
  it('restores a RULETA session inside OverlayGameHost and shows the server result instead of the generic registered screen', async () => {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'RULETA', isActive: true,
      playMode: 'mobile', joinChannel: 'web', playerCount: 1, validatedCount: 0,
      recentPairs: [], joinUrl: '', ruletaConfig: DEFAULT_RULETA_CONFIG,
    })
    const roulettePlayer = {
      gameType: 'RULETA' as const, playerId: 1, displayName: 'Ana',
      result: {
        panel: DEFAULT_RULETA_CONFIG.panels[2], index: 8, configSnapshot: DEFAULT_RULETA_CONFIG,
        spunAt: '2026-10-26T12:00:00Z',
      },
    }
    savePlayerSession('GAME1234', 'token', roulettePlayer)
    vi.mocked(publicApi.getPlayer).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'RULETA', playerToken: 'token',
      assignment: roulettePlayer, prizes: [], prizeOutcome: 'won',
    })
    renderParticipant()
    expect(await screen.findByText('Verde')).toBeInTheDocument()
    expect(screen.getByText('¡Premio confirmado! Consulta abajo cómo recogerlo.')).toBeInTheDocument()
    expect(screen.queryByText('¡Ya estás dentro!')).not.toBeInTheDocument()
  })

  it('spins RULETA via the decoupled adapter and surfaces NoPrizesAvailable without consuming the attempt', async () => {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'RULETA', isActive: true,
      playMode: 'mobile', joinChannel: 'web', playerCount: 1, validatedCount: 0,
      recentPairs: [], joinUrl: '', ruletaConfig: DEFAULT_RULETA_CONFIG,
    })
    const unspunPlayer = {
      gameType: 'RULETA' as const, playerId: 1, displayName: 'Ana', result: null,
    }
    savePlayerSession('GAME1234', 'token', unspunPlayer)
    vi.mocked(publicApi.getPlayer).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'RULETA', playerToken: 'token',
      assignment: unspunPlayer, prizes: [],
    })
    vi.mocked(publicApi.spinRuleta).mockRejectedValue(
      new PublicApiError('No hay premios disponibles en este momento.', 409, 'NoPrizesAvailable'),
    )
    renderParticipant()
    const playBtn = await screen.findByRole('button', { name: 'Jugar' })
    fireEvent.click(playBtn)
    const spinBtn = await screen.findByRole('button', { name: 'Girar ruleta' })
    fireEvent.click(spinBtn)
    expect(await screen.findByRole('alert')).toHaveTextContent('No hay premios disponibles en este momento.')
    expect(screen.getByRole('button', { name: 'Girar ruleta' })).toBeEnabled()
  })
  it('keeps the validation prize visible while the participant prepares to find their partner', async () => {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'EMPAREJA2', isActive: true,
      playMode: 'mobile', joinChannel: 'web', playerCount: 1, validatedCount: 0,
      recentPairs: [], joinUrl: '', prizeCatalog: {
        validation: { name: 'Mochila', limit: 10, modelId: 'camiseta', imageUrl: '/backpack.png' },
        raffle: { name: 'Sorteo', limit: 1, modelId: 'chupito', imageUrl: '/raffle.png' },
      },
    })
    const pair = { playerId: 7, characterId: 1, characterName: 'Sol', partnerCharacterName: 'Luna', validationCode: 5678, validated: false }
    savePlayerSession('GAME1234', 'token', pair)
    vi.mocked(publicApi.getPlayer).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'EMPAREJA2', playerToken: 'token', assignment: pair, prizes: [],
    })
    renderParticipant()
    expect(await screen.findByRole('img', { name: 'Mochila' })).toHaveAttribute('src', '/prizes/previews/camiseta.png')
    await revealEmpareja2Assignment()
    expect(await screen.findByText('Luna')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Validar pareja' })).toBeInTheDocument()
  })

  it('restores an IMPOSTOR session into the decoupled overlay stage with a closed dossier by default', async () => {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'IMPOSTOR', isActive: true,
      playMode: 'mobile', joinChannel: 'web', playerCount: 3, validatedCount: 3,
      recentPairs: [], joinUrl: '', formLogoUrl: 'https://cdn.example/client.png',
    })
    const impostorPlayer = {
      playerId: 2, displayName: 'Bea', validationCode: 2222, validated: true,
      impostor: {
        phase: 'word_round' as const, round: 1, inRound: true, role: 'crew' as const, word: 'playa',
        currentTurn: { isMine: false, name: 'Ana' }, winner: null, won: null,
      },
    }
    savePlayerSession('GAME1234', 'token', impostorPlayer)
    vi.mocked(publicApi.getPlayer).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'IMPOSTOR', playerToken: 'token', assignment: impostorPlayer, prizes: [],
    })
    renderParticipant()
    expect(await screen.findByRole('button', { name: 'Jugar' })).toBeInTheDocument()
    expect(document.querySelector('img[src="https://cdn.example/client.png"]')).toBeInTheDocument()
    expect(screen.queryByText('playa')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Jugar' }))
    expect(await screen.findByText('Turno de Ana')).toBeInTheDocument()
    expect(screen.queryByText('playa')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir expediente' }))
    expect(screen.getByText('playa')).toBeInTheDocument()
  })

  it('shows IMPOSTOR result sheet separating round win from prizeOutcome and auto-continues on next round', async () => {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'IMPOSTOR', isActive: true,
      playMode: 'mobile', joinChannel: 'web', playerCount: 4, validatedCount: 4,
      recentPairs: [], joinUrl: '',
    })
    const round1Active = {
      playerId: 2, displayName: 'Bea', validationCode: 2222, validated: true,
      impostor: {
        phase: 'word_round' as const, round: 1, inRound: true, role: 'crew' as const, word: 'playa',
        currentTurn: { isMine: false, name: 'Ana' }, winner: null, won: null,
      },
    }
    const round1Result = {
      playerId: 2, displayName: 'Bea', validationCode: 2222, validated: true,
      impostor: {
        phase: 'result' as const, round: 1, inRound: true, role: 'crew' as const, word: 'playa',
        currentTurn: null, winner: 'crew' as const, won: true,
      },
    }
    const round2Active = {
      playerId: 2, displayName: 'Bea', validationCode: 2222, validated: true,
      impostor: {
        phase: 'word_round' as const, round: 2, inRound: true, role: 'impostor' as const, word: null,
        currentTurn: { isMine: true, name: 'Bea' }, winner: null, won: null,
      },
    }
    savePlayerSession('GAME1234', 'token', round1Active)
    vi.mocked(publicApi.getPlayer)
      .mockResolvedValueOnce({
        ok: true, gameId: 'GAME1234', gameType: 'IMPOSTOR', playerToken: 'token', assignment: round1Active, prizes: [], prizeOutcome: 'pending',
      })
      .mockResolvedValueOnce({
        ok: true, gameId: 'GAME1234', gameType: 'IMPOSTOR', playerToken: 'token', assignment: round1Active, prizes: [], prizeOutcome: 'pending',
      })
      .mockResolvedValueOnce({
        ok: true, gameId: 'GAME1234', gameType: 'IMPOSTOR', playerToken: 'token', assignment: round1Result, prizes: [], prizeOutcome: 'pending',
      })
      .mockResolvedValue({
        ok: true, gameId: 'GAME1234', gameType: 'IMPOSTOR', playerToken: 'token', assignment: round2Active, prizes: [], prizeOutcome: 'pending',
      })

    renderParticipant()
    fireEvent.click(await screen.findByRole('button', { name: 'Jugar' }))
    expect(await screen.findByText('Turno de Ana')).toBeInTheDocument()

    // Trigger resync -> round 1 finishes and opens minimizable result sheet
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(await screen.findByText(/Ganar una ronda no garantiza premio/)).toBeInTheDocument()
    expect(screen.getAllByText('Ganan los jugadores').length).toBeGreaterThanOrEqual(1)

    // Trigger resync -> round 2 begins -> auto-closes result sheet and continues automatically
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(await screen.findByText('¡Te toca! Di una palabra en voz alta.')).toBeInTheDocument()
    expect(screen.queryByText(/Ganar una ronda no garantiza premio/)).not.toBeInTheDocument()
    expect(screen.queryByText('Eres el impostor')).not.toBeInTheDocument()
  })

  it('blocks IMPOSTOR globally when WebGL fails and resyncs on Retry 3D', async () => {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'IMPOSTOR', isActive: true,
      playMode: 'mobile', joinChannel: 'web', playerCount: 1, validatedCount: 0,
      recentPairs: [], joinUrl: '',
    })
    createImpostorSceneMock.mockImplementationOnce((options: {
      onStatus?: (status: 'ready' | 'lost' | 'unavailable', reason?: string) => void
    }) => {
      options.onStatus?.('unavailable', 'WebGL unavailable')
      return null
    })
    renderParticipant()
    expect(await screen.findByText('Vista 3D no disponible')).toBeInTheDocument()
    const retryBtn = screen.getByRole('button', { name: 'Reintentar 3D' })
    fireEvent.click(retryBtn)
    await waitFor(() => {
      expect(screen.queryByText('Vista 3D no disponible')).not.toBeInTheDocument()
    })
  })

  it('continues to play with an initial avatar and a warning when photo upload fails', async () => {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'T1MER', isActive: true,
      playMode: 'mobile', joinChannel: 'web', playerCount: 0, validatedCount: 0,
      recentPairs: [], joinUrl: '',
      participantFields: { email: { required: false }, phone: { enabled: true, required: true }, profilePhoto: { enabled: true } },
    })
    vi.mocked(publicApi.join).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'T1MER', playerToken: 'player-token',
      assignment: { playerId: 1, displayName: '@ana', validated: false },
    })
    vi.mocked(publicApi.uploadParticipantPhoto).mockRejectedValueOnce(new Error('offline'))
    const { container } = renderParticipant()
    await advanceToParticipantDetails('ana@club.test')
    const photo = new File([new Uint8Array([1, 2, 3])], 'profile.png', { type: 'image/png' })
    fireEvent.change(await screen.findByLabelText('Foto de perfil (opcional)'), { target: { files: [photo] } })
    fireEvent.change(screen.getByLabelText(/Nombre completo/), { target: { value: 'Ana' } })
    fireEvent.change(screen.getByLabelText('Teléfono *'), { target: { value: '+34 612345678' } })
    vi.mocked(publicApi.requestEmailCode).mockResolvedValueOnce({
      ok: true, challengeId: 'photo-challenge', emailMasked: 'a***@club.test',
      expiresAt: new Date(Date.now() + 600000).toISOString(),
      resendAvailableAt: new Date(Date.now() + 60000).toISOString(),
    })
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'Enviar código' }))
    fireEvent.change(await screen.findByLabelText('Código de verificación'), { target: { value: '012345' } })
    fireEvent.click(screen.getByRole('button', { name: 'Verificar y empezar' }))

    expect(await screen.findByText(/No se pudo guardar la foto/)).toBeInTheDocument()
    expect(screen.getByText('Jugando como')).toBeInTheDocument()
    expect(container.querySelector('.rounded-full')).toHaveTextContent('A')
    expect(publicApi.uploadParticipantPhoto).toHaveBeenCalledWith(photo, 'player-token')
  })

  it('refreshes prize models without resetting the registration draft', async () => {
    vi.useFakeTimers()
    try {
      const meta: PublicGameResponse = {
        ok: true, gameId: 'GAME1234', gameType: 'T1MER', isActive: true,
        playMode: 'mobile', joinChannel: 'web', playerCount: 0, validatedCount: 0,
        recentPairs: [], joinUrl: '', prizeCatalog: {
          ranking: { name: 'Auriculares', limit: null, topX: 3, modelId: 'chupito' },
        },
      }
      vi.mocked(publicApi.getGame).mockResolvedValue(meta)
      renderParticipant()
      await act(async () => {})
      const promo = screen.getByLabelText('Premios en juego')
      const card = screen.getByLabelText(/Email/).closest('.card')
      expect(promo.parentElement?.nextElementSibling).toBe(card?.parentElement)
      expect(card).not.toContainElement(promo)
      expect(screen.getAllByRole('img', { name: 'Auriculares' })).toHaveLength(1)
      fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'draft@example.com' } })
      vi.mocked(publicApi.getGame).mockResolvedValue({
        ...meta, prizeCatalog: { ranking: { ...meta.prizeCatalog!.ranking!, modelId: 'entrada' } },
      })
      await act(async () => { vi.advanceTimersByTime(30 * 60 * 1000) })
      expect(screen.getByRole('img', { name: 'Auriculares' })).toHaveAttribute('src', '/prizes/previews/entrada.png')
      expect(screen.getByLabelText(/Email/)).toHaveValue('draft@example.com')
      expect(publicApi.getGame).toHaveBeenCalledTimes(2)
      expect(publicApi.join).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('reports a prize refresh failure without discarding the form, then allows retry', async () => {
    vi.useFakeTimers()
    try {
      const meta: PublicGameResponse = {
        ok: true, gameId: 'GAME1234', gameType: 'T1MER', isActive: true,
        playMode: 'mobile', joinChannel: 'web', playerCount: 0, validatedCount: 0,
        recentPairs: [], joinUrl: '', prizeCatalog: {
          ranking: { name: 'Auriculares', limit: null, topX: 3, imageUrl: '/first.png' },
        },
      }
      vi.mocked(publicApi.getGame).mockResolvedValue(meta)
      renderParticipant()
      await act(async () => {})
      fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'draft@example.com' } })
      vi.mocked(publicApi.getGame).mockRejectedValueOnce(new Error('Offline'))
      await act(async () => { vi.advanceTimersByTime(30 * 60 * 1000) })
      expect(screen.getByRole('alert')).toHaveTextContent('No se pudieron actualizar los premios.')
      expect(screen.getByLabelText(/Email/)).toHaveValue('draft@example.com')
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reintentar actualización de premios' })) })
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.getByLabelText(/Email/)).toHaveValue('draft@example.com')
      expect(publicApi.join).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
    localStorage.clear()
    window.history.replaceState(null, '', '/')
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'STACK', isActive: true,
      playerCount: 1, validatedCount: 0, recentPairs: [], joinUrl: '/play/GAME1234', stackConfig: DEFAULT_STACK_CONFIG,
      participantFields: { phone: { enabled: true, required: true } },
    })
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    window.history.replaceState(null, '', '/')
  })

  it('adapts to keyboard viewport changes without overriding manual pinch zoom and cleans up listeners', async () => {
    const viewport = Object.assign(new EventTarget(), { height: 720, scale: 1 })
    const remove = vi.spyOn(viewport, 'removeEventListener')
    vi.stubGlobal('visualViewport', viewport)
    const { container, unmount } = renderParticipant()
    const input = await screen.findByLabelText(/Email/)
    const shell = container.querySelector<HTMLElement>('.play-shell')!
    expect(shell.style.getPropertyValue('--play-viewport-height')).toBe('720px')
    const scroll = vi.fn()
    input.scrollIntoView = scroll
    fireEvent.focusIn(input)
    input.focus()
    viewport.height = 320
    act(() => { viewport.dispatchEvent(new Event('resize')) })
    expect(shell.style.getPropertyValue('--play-viewport-height')).toBe('320px')
    expect(shell.dataset.keyboard).toBe('true')
    await waitFor(() => expect(scroll).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' }))
    viewport.scale = 2
    viewport.height = 160
    act(() => { viewport.dispatchEvent(new Event('resize')) })
    expect(shell.style.getPropertyValue('--play-viewport-height')).toBe('320px')
    viewport.scale = 1
    viewport.height = 720
    act(() => { viewport.dispatchEvent(new Event('resize')) })
    expect(shell.dataset.keyboard).toBe('false')
    unmount()
    expect(remove).toHaveBeenCalledWith('resize', expect.any(Function))
  })

  it('uses the existing registration form for a new player', async () => {
    renderParticipant()
    expect(await screen.findByRole('button', { name: 'Continuar' })).toBeInTheDocument()
    expect(screen.queryByText('Regístrate para jugar desde tu móvil')).not.toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Paso de registro' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continuar' })).toHaveClass('text-primary', 'bg-[rgba(var(--color-primary-rgb),0.25)]')
    expect(screen.getByLabelText(/Email/)).toBeInTheDocument()
    expect(publicApi.getPlayer).not.toHaveBeenCalled()
  })

  it('refreshes consumed attempt state from the server instead of trusting local assignment', async () => {
    savePlayerSession('GAME1234', 'token', assignment)
    const consumed: StackAssignment = {
      ...assignment,
      attempt: { attemptId: 'a1', status: 'started', startedAt: '2026-10-16T10:00:00Z', configVersion: '1' },
    }
    vi.mocked(publicApi.getPlayer).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'STACK', playerToken: 'token', assignment: consumed, prizes: [],
    })
    renderParticipant()
    expect(await screen.findByText('Intento ya utilizado')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Jugar' })).not.toBeInTheDocument()
    expect(publicApi.getPlayer).toHaveBeenCalledWith('token', 'GAME1234')
    expect(loadAssignment('GAME1234')).toEqual(consumed)
  })

  it('does not fall back to a fresh attempt when state recovery fails', async () => {
    savePlayerSession('GAME1234', 'token', assignment)
    vi.mocked(publicApi.getPlayer).mockRejectedValue(new Error('Sin conexión al servidor'))
    renderParticipant()
    expect(await screen.findByText('Sin conexión al servidor')).toBeInTheDocument()
    expect(screen.queryByTestId('stack-stage')).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/Email/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reintentar carga' })).toBeInTheDocument()
    const consumed: StackAssignment = {
      ...assignment,
      attempt: { attemptId: 'a1', status: 'started', startedAt: '2026-10-16T10:00:00Z', configVersion: '1' },
    }
    vi.mocked(publicApi.getPlayer).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'STACK', playerToken: 'token', assignment: consumed, prizes: [],
    })
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar carga' }))
    expect(await screen.findByText('Intento ya utilizado')).toBeInTheDocument()
    expect(publicApi.getPlayer).toHaveBeenCalledTimes(2)
    expect(loadAssignment('GAME1234')).toEqual(consumed)
  })

  it.each(['InvalidPlayerToken', 'PlayerNotFound', 'KivlyMembershipRequired', 'KivlyConsentRequired'])('clears a rejected saved session (%s) and requires a new verified join', async (code) => {
    savePlayerSession('GAME1234', 'expired-token', assignment)
    savePlayerSession('OTHERGAME', 'other-token', assignment)
    vi.mocked(publicApi.getPlayer).mockRejectedValueOnce(new PublicApiError(code, 403, code))
    vi.mocked(publicApi.requestEmailCode).mockResolvedValueOnce({
      ok: true, challengeId: 'new-challenge', emailMasked: 'p***@example.com',
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
      resendAvailableAt: new Date(Date.now() + 60_000).toISOString(),
    })
    vi.mocked(publicApi.join).mockResolvedValueOnce({
      ok: true, gameId: 'GAME1234', gameType: 'STACK', playerToken: 'new-token', assignment,
    })
    renderParticipant()
    expect(await screen.findByRole('button', { name: 'Continuar' })).toBeInTheDocument()
    expect(loadPlayerToken('GAME1234')).toBeNull()
    expect(loadAssignment('GAME1234')).toBeNull()
    expect(loadPlayerToken('OTHERGAME')).toBe('other-token')
    expect(screen.queryByRole('button', { name: 'Jugar' })).not.toBeInTheDocument()
    await advanceToParticipantDetails('player@example.com')
    fireEvent.change(screen.getByLabelText(/Nombre completo/), { target: { value: 'Player' } })
    fireEvent.change(screen.getByLabelText('Teléfono *'), { target: { value: '+34 612345678' } })
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'Enviar código' }))
    const input = await screen.findByLabelText('Código de verificación')
    expect(publicApi.join).not.toHaveBeenCalled()
    expect(loadPlayerToken('GAME1234')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Jugar' })).not.toBeInTheDocument()
    fireEvent.change(input, { target: { value: '012345' } })
    fireEvent.click(screen.getByRole('button', { name: 'Verificar y empezar' }))
    expect(await screen.findByRole('button', { name: 'Jugar' })).toBeInTheDocument()
    expect(screen.getByTestId('stack-stage')).toBeInTheDocument()
    expect(publicApi.join).toHaveBeenCalledWith({ gameId: 'GAME1234', challengeId: 'new-challenge', code: '012345' })
    expect(loadPlayerToken('GAME1234')).toBe('new-token')
  })

  it('returns rejected legacy Instagram sessions to Web registration', async () => {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'STACK', isActive: true,
      playMode: 'master', joinChannel: 'instagram', participantFields: { email: { required: true } },
      playerCount: 0, validatedCount: 0, recentPairs: [], joinUrl: '',
    })
    savePlayerSession('GAME1234', 'expired-token', assignment)
    vi.mocked(publicApi.getPlayer).mockRejectedValueOnce(new PublicApiError('InvalidPlayerToken', 403, 'InvalidPlayerToken'))
    renderParticipant()
    expect(await screen.findByLabelText('Email *')).toBeInTheDocument()
    expect(loadPlayerToken('GAME1234')).toBeNull()
    expect(loadAssignment('GAME1234')).toBeNull()
    expect(publicApi.join).not.toHaveBeenCalled()
    expect(publicApi.requestEmailCode).not.toHaveBeenCalled()
  })

  it.each([
    new Error('Network failure'),
    new PublicApiError('Server failure', 500, 'InvalidPlayerToken'),
    new PublicApiError('Rate limited', 429, 'InvalidPlayerToken'),
    new PublicApiError('Forbidden', 403, 'Forbidden'),
    new PublicApiError('Unknown rejection', 403),
  ])('preserves saved sessions and existing error handling for other recovery failures: %s', async (error) => {
    savePlayerSession('GAME1234', 'saved-token', assignment)
    vi.mocked(publicApi.getPlayer).mockRejectedValueOnce(error)
    renderParticipant()
    expect(await screen.findByText(error.message)).toBeInTheDocument()
    expect(loadPlayerToken('GAME1234')).toBe('saved-token')
    expect(loadAssignment('GAME1234')).toEqual(assignment)
    expect(screen.queryByLabelText('Email *')).not.toBeInTheDocument()
    expect(screen.queryByTestId('stack-stage')).not.toBeInTheDocument()
    const retryable = !(error instanceof PublicApiError) || error.status >= 500 || error.status === 429
    expect(!!screen.queryByRole('button', { name: 'Reintentar carga' })).toBe(retryable)
  })

  it.each([
    { ok: false },
    { gameId: 'OTHERGAME' },
    { isActive: false },
    { gameType: 'UNSUPPORTED' },
  ])('does not clear saved sessions or offer registration for invalid metadata: %o', async (override) => {
    const meta = await publicApi.getGame('GAME1234')
    vi.mocked(publicApi.getGame).mockResolvedValue({ ...meta, ...override })
    savePlayerSession('GAME1234', 'saved-token', assignment)
    renderParticipant()
    expect(await screen.findByText('Juego no disponible')).toBeInTheDocument()
    expect(loadPlayerToken('GAME1234')).toBe('saved-token')
    expect(loadAssignment('GAME1234')).toEqual(assignment)
    expect(publicApi.getPlayer).not.toHaveBeenCalled()
    expect(screen.queryByLabelText('Email *')).not.toBeInTheDocument()
  })

  it('preserves saved sessions when game metadata fails with a participant-token error', async () => {
    savePlayerSession('GAME1234', 'saved-token', assignment)
    vi.mocked(publicApi.getGame).mockRejectedValueOnce(new PublicApiError('InvalidPlayerToken', 403, 'InvalidPlayerToken'))
    renderParticipant()
    expect(await screen.findByText('Juego no disponible')).toBeInTheDocument()
    expect(loadPlayerToken('GAME1234')).toBe('saved-token')
    expect(publicApi.getPlayer).not.toHaveBeenCalled()
    expect(screen.queryByLabelText('Email *')).not.toBeInTheDocument()
    expect(loadAssignment('GAME1234')).toEqual(assignment)
  })

  it.each([true, false])('shows the registration logo instead of the event name (client logo: %s)', async (custom) => {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'EMPAREJA2', gameName: 'TEST',
      isActive: true, playMode: 'mobile', clientLogoUrl: custom ? 'https://images.test/client.png' : null,
      playerCount: 0, validatedCount: 0, recentPairs: [], joinUrl: '',
    })
    renderParticipant()
    const logo = await screen.findByRole('img', { name: 'EMPAREJA2' })
    expect(logo).toHaveAttribute('src', '/images/empareja2-logo.svg')
    expect(logo).toHaveClass('mx-auto')
    expect(logo.parentElement).toHaveClass('card', 'relative')
    expect(logo.nextElementSibling?.tagName).toBe('FORM')
    expect(screen.queryByText('TEST')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeInTheDocument()
  })

  it('uses the event logo only once in the registration overlay instead of the account or game logo', async () => {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'T1MER', isActive: true, playMode: 'mobile',
      clientLogoUrl: '/account-logo.png', formLogoUrl: '/event-logo.png',
      formConfig: { registrationTitle: '', registrationDescription: '', quizTitle: '', quizDescription: '',
        logoKey: 'users/owner/logos/event.png', bannerKey: null, appearance: null, quizMoment: 'disabled' },
      playerCount: 0, validatedCount: 0, recentPairs: [], joinUrl: '',
    })
    renderParticipant()
    await screen.findByRole('button', { name: 'Continuar' })
    expect(document.querySelectorAll('.overlay-game-host__layer img[src="/event-logo.png"]')).toHaveLength(1)
    expect(document.querySelector('.overlay-game-host__layer img[src="/account-logo.png"]')).toBeNull()
    expect(document.querySelector('.overlay-game-host__layer img[src="/images/t1mer-logo.png"]')).toBeNull()
  })

  it.each([
    ['EMPAREJA2', 'join'], ['EMPAREJA2', 'play'], ['EMPAREJA2', 'result'],
    ['EMPAREJA2', 'load-error'],
    ['T1MER', 'join'], ['T1MER', 'play'], ['T1MER', 'result'],
    ['STACK', 'join'], ['STACK', 'play'],
  ])('keeps the shared branding and panel format without a language selector for %s %s', async (type, panel) => {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: type, gameName: 'TEST',
      clientLogoUrl: 'https://images.test/client.png', isActive: true,
      playMode: panel === 'master' ? 'master' : 'mobile',
      joinChannel: panel === 'instagram' ? 'instagram' : 'web',
      playerCount: 1, validatedCount: 0, recentPairs: [], joinUrl: '',
      prizeCatalog: type === 'EMPAREJA2'
        ? { validation: { name: 'Mochila', limit: 10, modelId: 'camiseta', imageUrl: '/backpack.png' } }
        : { ranking: { name: 'Auriculares', limit: null, topX: 3, modelId: 'entrada', imageUrl: '/headphones.png' } },
    })
    const needsSession = panel !== 'join'
    const player = type === 'EMPAREJA2'
      ? { playerId: 7, characterId: 1, characterName: 'Sol', partnerCharacterName: 'Luna', validationCode: 5678, validated: panel === 'result' }
      : type === 'T1MER'
        ? { playerId: 7, displayName: 'Ana', validationCode: 1234, validated: false, ...(panel === 'result' ? { timer: 10, score: 0 } : {}) }
        : assignment
    if (needsSession) savePlayerSession('GAME1234', 'token', player)
    vi.mocked(publicApi.getPlayer).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: type, playerToken: 'token', assignment: player, prizes: [],
    })
    if (panel === 'load-error') vi.mocked(publicApi.getPlayer).mockRejectedValueOnce(new Error('Sin conexión'))
    renderParticipant()
    await waitFor(() => expect(screen.queryByText('Cargando...')).not.toBeInTheDocument())
    if (type === 'EMPAREJA2' && panel === 'result') {
      // The stage behind the prize panel already shows the logo.
      expect(document.querySelector('img.play-logo')).toBeNull()
      expect(screen.queryByLabelText('Premios en juego')).not.toBeInTheDocument()
      return
    }
    const logo = document.querySelector('img.play-logo')!
    expect(logo).toHaveAttribute('alt', type)
    expect(logo).toHaveAttribute('src', `/images/${type.toLowerCase()}-logo.${type === 'EMPAREJA2' ? 'svg' : 'png'}`)
    expect(document.querySelectorAll('img.play-logo')).toHaveLength(1)
    expect(screen.queryByRole('combobox', { name: 'Idioma' })).not.toBeInTheDocument()
    expect(logo.parentElement).toHaveClass('card', 'relative', 'play-card')
    expect(logo).toHaveClass('play-logo')
    const promo = screen.getByLabelText('Premios en juego')
    if (panel === 'load-error') {
      expect(promo.parentElement).toBe(logo.parentElement?.parentElement?.parentElement)
      expect(promo.nextElementSibling).toBe(logo.parentElement?.parentElement)
    } else {
      expect(promo.parentElement).toHaveClass('overlay-game-host__prizes')
      expect(promo.parentElement?.nextElementSibling).toBe(logo.parentElement?.parentElement)
    }
    expect(screen.getAllByRole('img', { name: type === 'EMPAREJA2' ? 'Mochila' : 'Auriculares' })).toHaveLength(1)
    expect(screen.queryByText('TEST')).not.toBeInTheDocument()
    expect(document.querySelector('img.play-logo')).toHaveAttribute('src', `/images/${type.toLowerCase()}-logo.${type === 'EMPAREJA2' ? 'svg' : 'png'}`)
  })

  it.each([true, false])('waits for branding before rendering any logo (client logo: %s)', async (custom) => {
    let finish!: (meta: PublicGameResponse) => void
    vi.mocked(publicApi.getGame).mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
    renderParticipant()
    expect(screen.getByText('Cargando...')).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    finish({
      ok: true, gameId: 'GAME1234', gameType: 'STACK', isActive: true,
      clientLogoUrl: custom ? 'https://images.test/client.png' : null,
      playerCount: 0, validatedCount: 0, recentPairs: [], joinUrl: '',
    })
    const logo = await screen.findByRole('img', { name: 'STACK' })
    expect(logo).toHaveAttribute('src', '/images/stack-logo.png')
    expect(screen.queryByRole('img', { name: 'EMPAREJA2' })).not.toBeInTheDocument()
  })

  it('does not offer a network retry after a definitive API rejection', async () => {
    vi.mocked(publicApi.getGame).mockRejectedValue(new PublicApiError('GameNotFound', 404))
    renderParticipant()
    expect(await screen.findByText('Juego no disponible')).toBeInTheDocument()
    expect(screen.getByText('GameNotFound')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reintentar carga' })).not.toBeInTheDocument()
  })

  it('continues to accept T1MER registration', async () => {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'T1MER', isActive: true,
      playerCount: 0, validatedCount: 0, recentPairs: [], joinUrl: '/play/GAME1234',
    })

    renderParticipant()
    expect(await screen.findByRole('button', { name: 'Continuar' })).toBeInTheDocument()
  })

  it('opens registration in the configured language without a local override', async () => {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'T1MER', isActive: true,
      playerCount: 0, validatedCount: 0, recentPairs: [], joinUrl: '/play/GAME1234',
      formConfig: { defaultLanguage: 'en', registrationTitle: '', registrationDescription: '', quizTitle: '',
        quizDescription: '', logoKey: null, bannerKey: null, appearance: null, quizMoment: 'disabled' },
    })
    renderParticipant()
    expect(await screen.findByRole('button', { name: 'Continue' })).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Language' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'ana@example.test' } })
    expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument()
    expect(screen.getByLabelText(/Email/)).toHaveValue('ana@example.test')
    expect(publicApi.getGame).toHaveBeenCalledTimes(1)
  })

  it('keeps the configured language throughout registration', async () => {
      renderParticipant()
      expect(await screen.findByRole('button', { name: 'Continuar' })).toBeInTheDocument()
      await advanceToParticipantDetails('ana@example.test')
      fireEvent.click(screen.getByRole('checkbox'))
      expect(screen.queryByRole('combobox', { name: 'Idioma' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Enviar código' })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Volver' }))
      expect(screen.getByLabelText(/Email/)).toHaveValue('ana@example.test')
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Continuar' })) })
      expect(screen.getByRole('checkbox')).toBeChecked()
      expect(screen.getByRole('button', { name: 'Enviar código' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Política de privacidad' })).toHaveAttribute('href', '/pages/privacy-es.html')
      expect(publicApi.getGame).toHaveBeenCalledTimes(1)
      expect(publicApi.join).not.toHaveBeenCalled()
    })

    it('uses the configured language for assignment, validation and results', async () => {
      vi.mocked(publicApi.getGame).mockResolvedValue({
        ok: true, gameId: 'GAME1234', gameType: 'EMPAREJA2', playMode: 'mobile',
        isActive: true, playerCount: 1, validatedCount: 0, recentPairs: [], joinUrl: '',
        participantFields: { profilePhoto: { enabled: true } },
        formConfig: { defaultLanguage: 'en', registrationTitle: '', registrationDescription: '', quizTitle: '',
          quizDescription: '', logoKey: null, bannerKey: null, appearance: null, quizMoment: 'disabled' },
      })
      const pair = {
        participantName: '@ana', profilePicUrl: '/ana.png',
        playerId: 7, characterId: 1, characterName: 'Filemón', partnerCharacterName: 'Mortadelo',
        validationCode: 5678, validated: false,
      }
      savePlayerSession('GAME1234', 'token', pair)
      vi.mocked(publicApi.getPlayer).mockResolvedValue({
        ok: true, gameId: 'GAME1234', gameType: 'EMPAREJA2', playerToken: 'token', assignment: pair, prizes: [],
      })
      const { container } = renderParticipant()
      expect(await screen.findByText('@ana')).toBeInTheDocument()
      expect(container.querySelector('img[src="/ana.png"]')).toBeInTheDocument()
      expect(screen.getByText('5678')).toBeInTheDocument()
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      try {
        fireEvent.click(screen.getByRole('button', { name: 'Play' }))
        await act(async () => { vi.advanceTimersByTime(260) })
        await spinReel(true)
      } finally {
        vi.useRealTimers()
      }
      expect(await screen.findByText('Mortadelo')).toBeInTheDocument()
      expect(screen.getByText('Filemón')).toBeInTheDocument()
      expect(screen.getByText('You are')).toBeInTheDocument()
      expect(screen.getByText('Find')).toBeInTheDocument()
      fireEvent.change(screen.getByLabelText('Partner code'), { target: { value: '1234' } })
      vi.mocked(publicApi.validate).mockResolvedValueOnce({ valid: false, gameId: 'GAME1234', message: 'You are not the right pair.' })
      fireEvent.click(screen.getByRole('button', { name: 'Validate pair' }))
      expect(await screen.findByText('You are not the right pair.')).toBeInTheDocument()
      expect(screen.getByLabelText('Partner code')).toHaveValue('1234')
      vi.mocked(publicApi.getPlayer).mockResolvedValue({
        ok: true, gameId: 'GAME1234', gameType: 'EMPAREJA2', playerToken: 'token',
        assignment: { ...pair, validated: true },
        prizes: [{ kind: 'validation', token: 'prize-token', delivered: false }],
      })
      vi.mocked(publicApi.validate).mockResolvedValueOnce({ valid: true, gameId: 'GAME1234' })
      fireEvent.click(screen.getByRole('button', { name: 'Validate pair' }))
      expect(await screen.findByText('It’s a match!')).toBeInTheDocument()
      const ticket = screen.getByLabelText('Scratch card')
      expect(ticket).toHaveAttribute('data-turning', 'true')
      expect(screen.queryByRole('img', { name: 'QR Pair prize' })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: /Skip animation/ }))
      expect(ticket).toHaveAttribute('data-turning', 'false')
      fireEvent.click(await screen.findByRole('button', { name: 'Reveal without scratching' }))
      expect(screen.getByLabelText('Scratch card')).toBe(ticket)
      expect(await screen.findByText('Pair validated!')).toBeInTheDocument()
      expect(await screen.findByRole('img', { name: 'QR Pair prize' })).toHaveAttribute('src', expect.stringMatching(/^data:image\//))
      expect(screen.queryByRole('link', { name: /Wallet/ })).not.toBeInTheDocument()
      expect(screen.queryByRole('combobox', { name: 'Language' })).not.toBeInTheDocument()
      expect(screen.queryByRole('link', { name: /Wallet/ })).not.toBeInTheDocument()
      expect(publicApi.getGame).toHaveBeenCalledTimes(1)
      expect(publicApi.join).not.toHaveBeenCalled()
  })

  it.each(['master', 'mobile'] as const)('normalizes legacy T1MER %s access to mobile gameplay', async (mode) => {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'T1MER', playMode: mode, isActive: true,
      playerCount: 1, validatedCount: 0, recentPairs: [], joinUrl: '',
    })
    const timer = { playerId: 7, displayName: 'Ana', validationCode: 1234, validated: false }
    savePlayerSession('GAME1234', 'token', timer)
    vi.mocked(publicApi.getPlayer).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'T1MER', playerToken: 'token', assignment: timer, prizes: [],
    })
    renderParticipant()
    await screen.findByText('Jugando como')
    expect(screen.getByText('Ana')).toBeInTheDocument()
    expect(screen.getByText('1234')).toBeInTheDocument()
    vi.useFakeTimers()
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Jugar' }))
      act(() => vi.advanceTimersByTime(300))
    } finally {
      vi.useRealTimers()
    }
    expect(screen.queryByRole('button', { name: 'START' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'DETENER' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'EMPEZAR' })).not.toBeInTheDocument()
    expect(publicApi.getPlayer).toHaveBeenCalledTimes(1)
    expect(publicApi.join).not.toHaveBeenCalled()
  })

  it('recovers the finalized score from the server rather than a stale local started attempt', async () => {
    savePlayerSession('GAME1234', 'token', assignment)
    const finished: StackAssignment = {
      ...assignment, score: 7, rank: 2,
      attempt: { attemptId: 'a1', status: 'finished', startedAt: '2026-10-16T10:00:00Z', finishedAt: '2026-10-16T10:01:00Z', configVersion: '1' },
    }
    vi.mocked(publicApi.getPlayer).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'STACK', playerToken: 'token', assignment: finished, prizes: [],
    })
    renderParticipant()
    expect(await screen.findByTestId('stack-final-score')).toHaveTextContent('7')
    expect(loadAssignment('GAME1234')).toEqual(finished)
    expect(screen.queryByLabelText(/Email/)).not.toBeInTheDocument()
  })

  const timerAssignment = { playerId: 7, displayName: 'Ana', validationCode: 1234, validated: false }
  const pairAssignment = {
    playerId: 7, characterId: 1, characterName: 'Sol', partnerCharacterName: 'Luna',
    validationCode: 5678, validated: false,
  }

  function mockGame(gameType: string, playMode: 'master' | 'mobile', joinChannel: 'instagram' | 'web') {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType, playMode, joinChannel, isActive: true,
      playerCount: 1, validatedCount: 0, recentPairs: [], joinUrl: '/play/GAME1234',
      participantFields: { phone: { enabled: true, required: true }, profilePhoto: { enabled: true } },
    })
  }

  it('hides the participant avatar when the game does not ask for profile photos', async () => {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'EMPAREJA2', playMode: 'mobile', joinChannel: 'web', isActive: true,
      playerCount: 1, validatedCount: 0, recentPairs: [], joinUrl: '/play/GAME1234',
    })
    const pair = { ...pairAssignment, participantName: '@ana', profilePicUrl: 'https://images.test/ana.png' }
    savePlayerSession('GAME1234', 'token', pair)
    vi.mocked(publicApi.getPlayer).mockResolvedValue(playerResponse('EMPAREJA2', pair))
    const { container } = renderParticipant()
    expect(await screen.findByText('@ana')).toBeInTheDocument()
    expect(container.querySelector('img[src="https://images.test/ana.png"]')).toBeNull()
    expect(screen.getByText('@ana').parentElement?.querySelector('.rounded-full')).toBeNull()
  })

  function playerResponse(gameType: string, playerAssignment: PlayerAssignment): PlayerResponse {
    return {
      ok: true, gameId: 'GAME1234', gameType, playerToken: 'personal-session',
      assignment: playerAssignment, prizes: [],
    }
  }

  it.each(['EMPAREJA2', 'T1MER'])('registers %s for mobile Web play despite legacy master access', async (gameType) => {
    mockGame(gameType, 'master', 'web')
    vi.mocked(publicApi.requestEmailCode).mockResolvedValue({
      ok: true, challengeId: 'email-challenge', emailMasked: 'a***@example.test',
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
      resendAvailableAt: new Date(Date.now() + 60_000).toISOString(),
    })
    vi.mocked(publicApi.join).mockResolvedValue({
      ...playerResponse(gameType, gameType === 'T1MER' ? timerAssignment : pairAssignment),
      assignment: gameType === 'T1MER' ? timerAssignment : pairAssignment,
    })
    renderParticipant()
    expect(await screen.findByRole('button', { name: 'Continuar' })).toBeInTheDocument()
    await advanceToParticipantDetails('ana@example.test')
    fireEvent.change(screen.getByLabelText(/Nombre completo/), { target: { value: 'Ana' } })
    fireEvent.change(screen.getByLabelText('Teléfono *'), { target: { value: '+34 612345678' } })
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'Enviar código' }))
    const code = await screen.findByLabelText('Código de verificación')
    expect(publicApi.join).not.toHaveBeenCalled()
    fireEvent.change(code, { target: { value: '012345' } })
    fireEvent.click(screen.getByRole('button', { name: 'Verificar y empezar' }))
    if (gameType === 'T1MER') {
      expect(await screen.findByText('Jugando como')).toBeInTheDocument()
      expect(screen.getByText('Ana')).toBeInTheDocument()
      expect(screen.getByText('1234')).toBeInTheDocument()
    } else {
      expect(await screen.findByText('Jugando como')).toBeInTheDocument()
      expect(screen.getByText('5678')).toBeInTheDocument()
      await revealEmpareja2Assignment()
      expect(await screen.findByText('Sol')).toBeInTheDocument()
      expect(screen.getByText('Luna')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Validar pareja' })).toBeInTheDocument()
    }
    if (gameType === 'T1MER') expect(screen.getByText(/Detén el cronómetro/)).toBeInTheDocument()
  })

  it.each([
    ['EMPAREJA2', 'master', 'instagram'],
    ['EMPAREJA2', 'mobile', 'instagram'],
    ['EMPAREJA2', 'master', 'web'],
    ['EMPAREJA2', 'mobile', 'web'],
    ['T1MER', 'master', 'instagram'],
    ['T1MER', 'mobile', 'instagram'],
    ['T1MER', 'master', 'web'],
    ['T1MER', 'mobile', 'web'],
  ] as const)('restores %s %s with %s independently from access channel', async (gameType, mode, channel) => {
    mockGame(gameType, mode, channel)
    const authoritative = gameType === 'T1MER' ? timerAssignment : pairAssignment
    savePlayerSession('GAME1234', 'token', assignment)
    vi.mocked(publicApi.getPlayer).mockResolvedValue(playerResponse(gameType, authoritative))
    renderParticipant()
    if (gameType === 'EMPAREJA2') {
      expect(await screen.findByText('Jugando como')).toBeInTheDocument()
      expect(screen.getByText('5678')).toBeInTheDocument()
      await revealEmpareja2Assignment()
      expect(await screen.findByText('Sol')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Validar pareja' })).toBeInTheDocument()
    } else {
      expect(await screen.findByText(/Detén el cronómetro/)).toBeInTheDocument()
    }
    expect(loadAssignment('GAME1234')).toEqual(authoritative)
    expect(publicApi.join).not.toHaveBeenCalled()
  })

  it('spins on first play and restores the assignment after starting the search', async () => {
    mockGame('EMPAREJA2', 'mobile', 'web')
    savePlayerSession('GAME1234', 'token', pairAssignment)
    vi.mocked(publicApi.getPlayer).mockResolvedValue(playerResponse('EMPAREJA2', pairAssignment))
    const { container, unmount } = renderParticipant()
    const play = await screen.findByRole('button', { name: 'Jugar' })
    await waitFor(() => expect(publicApi.getEmpareja2Catalog).toHaveBeenCalled())
    const stage = container.querySelector('.empareja2-stage')
    expect(stage).toHaveAttribute('data-assignment-state', 'cycling')
    expect(screen.queryByRole('button', { name: 'Ampliar Sol' })).not.toBeInTheDocument()

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      fireEvent.click(play)
      await act(async () => { vi.advanceTimersByTime(260) })
      await act(async () => { vi.advanceTimersByTime(6000) })
      expect(stage).toHaveAttribute('data-assignment-state', 'reel')
      expect(screen.queryByRole('button', { name: 'Validar pareja' })).not.toBeInTheDocument()
      await spinReel()
      expect(stage).toHaveAttribute('data-assignment-state', 'assigned')
      expect(screen.getByRole('button', { name: 'Ampliar Sol' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Validar pareja' })).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
    unmount()
    renderParticipant()
    expect(await screen.findByRole('button', { name: 'Ampliar Sol' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Validar pareja' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Jugar' })).not.toBeInTheDocument()
    expect(publicApi.join).not.toHaveBeenCalled()
    expect(publicApi.validate).not.toHaveBeenCalled()
  })

  it.each([false, true])('keeps the reveal available before completing it, pressed play: %s', async (pressedPlay) => {
    mockGame('EMPAREJA2', 'mobile', 'web')
    savePlayerSession('GAME1234', 'token', pairAssignment)
    vi.mocked(publicApi.getPlayer).mockResolvedValue(playerResponse('EMPAREJA2', pairAssignment))
    const first = renderParticipant()
    const play = await screen.findByRole('button', { name: 'Jugar' })
    if (pressedPlay) fireEvent.click(play)
    first.unmount()

    const restored = renderParticipant()
    expect(await screen.findByRole('button', { name: 'Jugar' })).toBeInTheDocument()
    expect(restored.container.querySelector('.empareja2-stage')).toHaveAttribute('data-assignment-state', 'cycling')
  })

  it.each(['player', 'game'])('does not skip the first EMPAREJA2 intro for a different %s', async (scope) => {
    mockGame('EMPAREJA2', 'mobile', 'web')
    savePlayerSession('GAME1234', 'token', pairAssignment)
    vi.mocked(publicApi.getPlayer).mockResolvedValue(playerResponse('EMPAREJA2', pairAssignment))
    const first = renderParticipant()
    await revealEmpareja2Assignment()
    first.unmount()

    const nextGameId = scope === 'game' ? 'OTHER123' : 'GAME1234'
    const nextAssignment = { ...pairAssignment, playerId: scope === 'player' ? 8 : pairAssignment.playerId }
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: nextGameId, gameType: 'EMPAREJA2', playMode: 'mobile', joinChannel: 'web',
      isActive: true, playerCount: 1, validatedCount: 0, recentPairs: [], joinUrl: `/play/${nextGameId}`,
    })
    savePlayerSession(nextGameId, 'token', nextAssignment)
    vi.mocked(publicApi.getPlayer).mockResolvedValue({ ...playerResponse('EMPAREJA2', nextAssignment), gameId: nextGameId })
    const next = renderParticipant(false, nextGameId)
    expect(await screen.findByRole('button', { name: 'Jugar' })).toBeInTheDocument()
    expect(next.container.querySelector('.empareja2-stage')).toHaveAttribute('data-assignment-state', 'cycling')
  })

  it.each(['master', 'mobile'] as const)('shows EMPAREJA2 branding and interactive 3D cards in %s mode', async (mode) => {
    mockGame('EMPAREJA2', mode, 'web')
    const illustrated = {
      ...pairAssignment, characterImageUrl: 'https://images.test/sol.png',
      partnerCharacterImageUrl: 'https://images.test/luna.png',
      participantName: '@ana', profilePicUrl: 'https://images.test/ana.png',
    }
    savePlayerSession('GAME1234', 'token', illustrated)
    vi.mocked(publicApi.getPlayer).mockResolvedValue(playerResponse('EMPAREJA2', illustrated))
    renderParticipant()
    expect(await screen.findByText('@ana')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'EMPAREJA2' })).toHaveAttribute('src', '/images/empareja2-logo.svg')
    expect(screen.getByText('5678')).toBeInTheDocument()
    await revealEmpareja2Assignment()
    expect(await screen.findByRole('button', { name: 'Ampliar Sol' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ampliar Luna' })).toBeInTheDocument()
    expect(screen.getByLabelText('Tu código')).toHaveTextContent('5678')
    expect(screen.getAllByRole('textbox')).toHaveLength(1)
    expect(screen.getByLabelText('Código de tu pareja')).toBe(screen.getByRole('textbox'))
    expect(publicApi.validate).not.toHaveBeenCalled()
  })

  it('uses the game logo in the overlay when no event logo is configured', async () => {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'EMPAREJA2', isActive: true,
      playMode: 'mobile', joinChannel: 'web', clientLogoUrl: 'https://images.test/client.png',
      playerCount: 1, validatedCount: 0, recentPairs: [], joinUrl: '/play/GAME1234',
    })

    savePlayerSession('GAME1234', 'token', pairAssignment)
    vi.mocked(publicApi.getPlayer).mockResolvedValue(playerResponse('EMPAREJA2', {
      ...pairAssignment, characterImageUrl: 'https://images.test/sol.png',
    }))
    renderParticipant()
    const logo = await screen.findByRole('img', { name: 'EMPAREJA2' })
    expect(logo).toHaveAttribute('src', '/images/empareja2-logo.svg')
  })

  it.each([true, false])('enforces the fixed Stand palette and ignores custom and browser colors (custom: %s)', async (custom) => {
      const previousColors = localStorage.getItem(STORAGE_KEY_COLORS)
      const previousMode = localStorage.getItem(STORAGE_KEY_THEME_MODE)
      localStorage.setItem(STORAGE_KEY_COLORS, JSON.stringify({
        primary: '#111111', accent: '#222222', background: '#000000',
        surface: '#000000', textMain: '#ffffff', textSub: '#aaaaaa',
      }))
      localStorage.setItem(STORAGE_KEY_THEME_MODE, 'dark')
      try {
        vi.mocked(publicApi.getGame).mockResolvedValue({
          ok: true, gameId: 'GAME1234', gameType: 'EMPAREJA2', isActive: true,
          playMode: 'mobile', joinChannel: 'web', clientLogoUrl: 'https://images.test/client.png',
          appearance: { colors: custom ? { primary: '#ff0000', accent: '#00ff00' } : null, themeMode: 'light' },
          playerCount: 1, validatedCount: 0, recentPairs: [], joinUrl: '/play/GAME1234',
        })

        savePlayerSession('GAME1234', 'token', pairAssignment)
        vi.mocked(publicApi.getPlayer).mockResolvedValue(playerResponse('EMPAREJA2', pairAssignment))
        renderParticipant()
        expect(await screen.findByRole('button', { name: 'Jugar' })).toBeInTheDocument()
        expect(screen.getByRole('img', { name: 'EMPAREJA2' })).toBeInTheDocument()
        expect(document.documentElement.style.getPropertyValue('--color-accent')).toBe('#D1D5DB')
        expect(document.documentElement.style.getPropertyValue('--color-primary')).toBe('#9CA3AF')
        expect(document.documentElement.style.getPropertyValue('--color-accent-rgb')).toBe('209,213,219')
        await revealEmpareja2Assignment()
        expect(await screen.findByRole('button', { name: 'Validar pareja' })).toBeInTheDocument()
      } finally {
        if (previousColors === null) localStorage.removeItem(STORAGE_KEY_COLORS)
        else localStorage.setItem(STORAGE_KEY_COLORS, previousColors)
        if (previousMode === null) localStorage.removeItem(STORAGE_KEY_THEME_MODE)
        else localStorage.setItem(STORAGE_KEY_THEME_MODE, previousMode)
      }
  })

  it('keeps the event logo and banner during gameplay and validation while ignoring legacy custom colors', async () => {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'EMPAREJA2', isActive: true,
      playMode: 'mobile', joinChannel: 'web', clientLogoUrl: '/account-logo.png',
      appearance: { colors: null, themeMode: 'dark' },
      formConfig: { registrationTitle: '', registrationDescription: '', quizTitle: '', quizDescription: '',
        logoKey: 'logo', bannerKey: 'banner', quizMoment: 'disabled',
        appearance: { colors: { primary: '#123456', accent: '#654321' }, themeMode: 'light' } },
      formLogoUrl: '/event-logo.png', formBannerUrl: '/event-banner.png',
      playerCount: 1, validatedCount: 0, recentPairs: [], joinUrl: '/play/GAME1234',
    })
    savePlayerSession('GAME1234', 'token', pairAssignment)
    vi.mocked(publicApi.getPlayer).mockResolvedValue(playerResponse('EMPAREJA2', pairAssignment))
    renderParticipant()
    expect(await screen.findByRole('img', { name: 'Logo del cliente' })).toHaveAttribute('src', '/event-logo.png')
    expect(document.querySelector('img[src="/event-banner.png"]')).toBeInTheDocument()
    expect(document.documentElement.style.getPropertyValue('--color-primary')).toBe('#9CA3AF')
    await revealEmpareja2Assignment()
    expect(await screen.findByRole('button', { name: 'Validar pareja' })).toBeInTheDocument()
  })

  it('validates the immutable own code together with the entered partner code and preserves errors', async () => {
    mockGame('EMPAREJA2', 'mobile', 'web')
    savePlayerSession('GAME1234', 'token', pairAssignment)
    vi.mocked(publicApi.getPlayer).mockResolvedValue(playerResponse('EMPAREJA2', pairAssignment))
    renderParticipant()
    await revealEmpareja2Assignment()
    fireEvent.click(await screen.findByRole('button', { name: 'Validar pareja' }))
    expect(screen.getByText('Introduce los dos códigos de la pareja.')).toBeInTheDocument()
    expect(publicApi.validate).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Código de tu pareja'), { target: { value: '12a34' } })
    expect(screen.getByLabelText('Código de tu pareja')).toHaveValue('1234')
    vi.mocked(publicApi.validate).mockResolvedValueOnce({ valid: false, gameId: 'GAME1234', message: 'No sois la pareja correcta.' })
    fireEvent.click(screen.getByRole('button', { name: 'Validar pareja' }))
    expect(await screen.findByText('No sois la pareja correcta.')).toBeInTheDocument()
    expect(publicApi.validate).toHaveBeenLastCalledWith({ gameId: 'GAME1234', playerToken: 'personal-session', codes: ['5678', '1234'] })
    vi.mocked(publicApi.validate).mockRejectedValueOnce(new Error('Sin conexión'))
    fireEvent.click(screen.getByRole('button', { name: 'Validar pareja' }))
    expect(await screen.findByText('Error de conexión al validar. Inténtalo de nuevo.')).toBeInTheDocument()
    vi.mocked(publicApi.validate).mockResolvedValueOnce({ valid: true, gameId: 'GAME1234' })
    fireEvent.click(screen.getByRole('button', { name: 'Validar pareja' }))
    expect(await screen.findByText('¡Pareja encontrada!')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(await screen.findByText('¡Pareja válida!')).toBeInTheDocument()
    expect(loadAssignment('GAME1234')).toMatchObject({ ...pairAssignment, validated: true })
  })

  it.each([false, true])('shows the assigned portraits and validated encounter with reduced motion = %s', async (reduced) => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: reduced && query === '(prefers-reduced-motion: reduce)',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
    mockGame('EMPAREJA2', 'mobile', 'web')
    const pair = { ...pairAssignment, characterName: 'Julieta', partnerCharacterName: 'Romeo' }
    savePlayerSession('GAME1234', 'token', pair)
    vi.mocked(publicApi.getPlayer).mockResolvedValue(playerResponse('EMPAREJA2', pair))
    renderParticipant()
    await revealEmpareja2Assignment()
    const scenes = createEmpareja2SceneMock.mock.results
    const scene = scenes[scenes.length - 1].value
    expect(scene.updateState).toHaveBeenCalledWith(expect.objectContaining({
      assignment: expect.objectContaining({
        yourCharacter: expect.objectContaining({ name: 'Julieta', imageUrl: '/games/empareja2/portraits/hd-50.webp' }),
        partnerCharacter: expect.objectContaining({ name: 'Romeo', imageUrl: '/games/empareja2/portraits/hd-49.webp' }),
      }),
    }))
    fireEvent.change(screen.getByLabelText('Código de tu pareja'), { target: { value: '1234' } })
    vi.mocked(publicApi.validate).mockResolvedValueOnce({ valid: false, gameId: 'GAME1234', message: 'No sois la pareja correcta.' })
    fireEvent.click(screen.getByRole('button', { name: 'Validar pareja' }))
    expect(await screen.findByText('No sois la pareja correcta.')).toBeInTheDocument()
    expect(document.querySelector('video')).toBeNull()
    vi.mocked(publicApi.getPlayer).mockResolvedValue({
      ...playerResponse('EMPAREJA2', { ...pair, validated: true }),
      prizes: [{ kind: 'validation', token: 'test-award', delivered: false }],
    })
    vi.mocked(publicApi.validate).mockResolvedValueOnce({ valid: true, gameId: 'GAME1234' })
    fireEvent.click(screen.getByRole('button', { name: 'Validar pareja' }))
    if (!reduced) {
      const video = await screen.findByLabelText('Encuentro de Julieta y Romeo')
      expect(video).toHaveAttribute('src', '/games/empareja2/verona.mp4')
      expect(document.querySelector('.match-opening')).toHaveAttribute('data-card', 'Julieta')
      await waitFor(() => expect(video).toHaveAttribute('autoplay'))
      expect(screen.queryByRole('img', { name: 'QR Premio por pareja' })).toBeNull()
      fireEvent.ended(video)
    }
    const reveal = await screen.findByRole('button', { name: 'Ver resultado sin rascar' })
    expect(document.querySelector('video')).toBeNull()
    expect(screen.queryByRole('img', { name: 'QR Premio por pareja' })).toBeNull()
    fireEvent.click(reveal)
    const prize = await screen.findByRole('img', { name: 'QR Premio por pareja' })
    fireEvent.click(screen.getByRole('button', { name: 'Ver encuentro' }))
    fireEvent.error(screen.getByLabelText('Encuentro de Julieta y Romeo'))
    expect(screen.getByText('No se pudo cargar el vídeo')).toBeInTheDocument()
    expect(prize).toBeInTheDocument()
    expect(loadAssignment('GAME1234')).toMatchObject({ ...pair, validated: true })
  })

  it('plays the encounter on the other phone when the server confirms the match and keeps its native award concealed', async () => {
    mockGame('EMPAREJA2', 'mobile', 'web')
    const pair = { ...pairAssignment, characterName: 'Romeo', partnerCharacterName: 'Julieta' }
    savePlayerSession('GAME1234', 'token', pair)
    vi.mocked(publicApi.getPlayer).mockResolvedValue(playerResponse('EMPAREJA2', pair))
    renderParticipant()
    await revealEmpareja2Assignment()
    vi.mocked(publicApi.getPlayer).mockResolvedValue({
      ...playerResponse('EMPAREJA2', { ...pair, validated: true }),
      nativePrizes: [{ id: 'native', name: 'Gorra', state: 'available', token: 'native-test' }],
    })
    // The second participant never submits a code or changes tabs.
    const encounter = await screen.findByLabelText('Encuentro de Romeo y Julieta', {}, { timeout: 3500 })
    expect(document.querySelector('.match-opening')).toHaveAttribute('data-card', 'Romeo')
    await waitFor(() => expect(encounter).toHaveAttribute('autoplay'))
    expect(publicApi.validate).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Saltar vídeo' }))
    expect(screen.queryByRole('img', { name: 'QR Gorra' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Ver resultado sin rascar' }))
    expect(await screen.findByRole('img', { name: 'QR Gorra' })).toBeInTheDocument()
    fireEvent(document, new Event('visibilitychange'))
    await act(async () => {})
    expect(screen.getByLabelText('Rasca de premios')).toContainElement(screen.getByRole('img', { name: 'QR Gorra' }))
    expect(screen.queryByRole('button', { name: 'Ver resultado sin rascar' })).toBeNull()
    expect(document.querySelector('video')).toBeNull()
  })

  it('restores a confirmed validation QR on the same revealed ticket without replaying the encounter', async () => {
    mockGame('EMPAREJA2', 'mobile', 'web')
    const pair = { ...pairAssignment, validated: true }
    savePlayerSession('GAME1234', 'token', pair)
    vi.mocked(publicApi.getPlayer).mockResolvedValue({
      ...playerResponse('EMPAREJA2', pair),
      nativePrizes: [{ id: 'native', name: 'Gorra', state: 'available', token: 'native-restore' }],
    })
    renderParticipant()
    const ticket = await screen.findByLabelText('Rasca de premios')
    expect(ticket).toContainElement(screen.getByRole('img', { name: 'QR Gorra' }))
    expect(screen.queryByRole('button', { name: 'Ver resultado sin rascar' })).toBeNull()
    expect(document.querySelector('video')).toBeNull()
  })

  it('offers a manual replay for an already confirmed encounter', async () => {
    mockGame('EMPAREJA2', 'mobile', 'web')
    const pair = { ...pairAssignment, characterName: 'Sancho Panza', partnerCharacterName: 'Don Quijote', validated: true }
    savePlayerSession('GAME1234', 'token', pair)
    vi.mocked(publicApi.getPlayer).mockResolvedValue(playerResponse('EMPAREJA2', pair))
    renderParticipant()
    const replay = await screen.findByRole('button', { name: 'Ver encuentro' })
    expect(document.querySelector('video')).toBeNull()
    fireEvent.click(replay)
    expect(screen.getByLabelText('Encuentro de Sancho Panza y Don Quijote')).toHaveAttribute('src', '/games/empareja2/mancha.mp4')
  })

  it('offers Web registration when stored access is Instagram-only', async () => {
    mockGame('T1MER', 'mobile', 'instagram')
    renderParticipant()
    expect(await screen.findByLabelText('Email *')).toBeInTheDocument()
    expect(screen.queryByText('Participa desde Instagram')).not.toBeInTheDocument()
  })

  it('recovers a token-only session rather than registering a duplicate participant', async () => {
    savePlayerSession('GAME1234', 'token-only', assignment)
    sessionStorage.removeItem('stand_player_assignment_GAME1234')
    vi.mocked(publicApi.getPlayer).mockResolvedValue(playerResponse('STACK', assignment))
    renderParticipant()
    expect(await screen.findByTestId('stack-stage')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Jugar' })).toBeInTheDocument()
    expect(publicApi.getPlayer).toHaveBeenCalledWith('token-only', 'GAME1234')
    expect(publicApi.join).not.toHaveBeenCalled()
  })

  it.each(['master', 'mobile'] as const)('keeps restored validated %s results and prizes without an internal exit', async (mode) => {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'EMPAREJA2', playMode: mode, joinChannel: 'web',
      isActive: true, playerCount: 1, validatedCount: 1, recentPairs: [], joinUrl: '/play/GAME1234',
      prizeCatalog: { validation: { name: 'SHOT', limit: 50 }, raffle: { name: 'CAMISETA', limit: 1 } },
    })
    savePlayerSession('GAME1234', 'token', pairAssignment)
    vi.mocked(publicApi.getPlayer).mockResolvedValue({
      ...playerResponse('EMPAREJA2', { ...pairAssignment, validated: true }),
      prizes: [{ kind: 'raffle', token: 'prize-token', delivered: false }],
    })
    renderParticipant()
    expect(await screen.findByText('¡Pareja válida!')).toBeInTheDocument()
    expect(await screen.findByText('Premio del sorteo')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'QR Premio del sorteo' })).toHaveAttribute('src', expect.stringContaining('data=prize-token'))
    expect(screen.queryByTestId('prize-spotlight-carousel')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Salir|Cerrar sesión/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Wallet/ })).not.toBeInTheDocument()
  })

  it('keeps the Instagram prize claim available after validation without the prize carousel', async () => {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'EMPAREJA2', playMode: 'mobile', joinChannel: 'web',
      isActive: true, playerCount: 1, validatedCount: 1, recentPairs: [], joinUrl: '/play/GAME1234',
      prizeCatalog: { validation: { name: 'SHOT', limit: 50 }, raffle: { name: 'CAMISETA', limit: 1 } },
    })
    savePlayerSession('GAME1234', 'token', pairAssignment)
    vi.mocked(publicApi.getPlayer).mockResolvedValue({
      ...playerResponse('EMPAREJA2', { ...pairAssignment, validated: true }),
      prizeOutcome: 'won',
      nativePrizes: [{ id: 'shot-award', name: 'SHOT', state: 'instagram_required', deliveryChannels: { play: false, email: false, instagram: true } }],
      instagramDm: true,
      instagram: {
        required: true, username: 'playstand', status: 'not_linked', isFollowing: false,
        linked: false, igUsername: null, chatUrl: 'https://ig.me/m/playstand?ref=test-claim',
        verifiedAt: null, checkedAt: null,
      },
    })
    renderParticipant()
    expect(await screen.findByRole('heading', { name: '¡Pareja válida!' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Reclamar premio' })).toHaveAttribute('href', 'https://ig.me/m/playstand?ref=test-claim')
    expect(screen.getByRole('heading', { name: 'SHOT' })).toBeInTheDocument()
    expect(screen.queryByTestId('prize-spotlight-carousel')).not.toBeInTheDocument()
  })

  it.each(['EMPAREJA2', 'T1MER'])('normalizes legacy Instagram %s sessions to mobile gameplay', async (gameType) => {
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType, isActive: true, joinChannel: 'instagram',
      playerCount: 1, validatedCount: 0, recentPairs: [], joinUrl: '',
    } satisfies PublicGameResponse)
    savePlayerSession('GAME1234', 'token', assignment)
    vi.mocked(publicApi.getPlayer).mockResolvedValue(playerResponse(gameType, gameType === 'T1MER' ? timerAssignment : pairAssignment))
    renderParticipant()
    await screen.findByText('Jugando como')
    if (gameType === 'EMPAREJA2') {
      expect(screen.getByText('5678')).toBeInTheDocument()
      await revealEmpareja2Assignment()
      expect(await screen.findByText('Sol')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Validar pareja' })).toBeInTheDocument()
      expect(publicApi.validate).not.toHaveBeenCalled()
    } else {
      expect(screen.queryByRole('button', { name: 'Validar pareja' })).not.toBeInTheDocument()
      expect(screen.getByText('Jugando como')).toBeInTheDocument()
    }
  })

  it.each(['EMPAREJA2', 'T1MER', 'STACK', 'LETRAS', 'RULETA', 'IMPOSTOR'])(
    'routes %s legacy or missing access metadata to Web registration',
    async (gameType) => {
      vi.mocked(publicApi.getGame).mockResolvedValue({
        ok: true, gameId: 'GAME1234', gameType, isActive: true,
        playMode: 'master', joinChannel: 'instagram',
        playerCount: 0, validatedCount: 0, recentPairs: [], joinUrl: '',
      })
      renderParticipant()
      expect(await screen.findByLabelText('Email *')).toBeInTheDocument()
      await advanceToParticipantDetails()
      expect(screen.getByLabelText('Nombre completo *')).toBeInTheDocument()
      expect(screen.queryByText('Participa desde Instagram')).not.toBeInTheDocument()
      expect(screen.queryByText('Juego no disponible')).not.toBeInTheDocument()
    },
  )

  it('blocks the entire EMPAREJA2 experience on WebGL failure and recovers without losing session on retry', async () => {
    mockGame('EMPAREJA2', 'mobile', 'web')
    savePlayerSession('GAME1234', 'token', pairAssignment)
    vi.mocked(publicApi.getPlayer).mockResolvedValue(playerResponse('EMPAREJA2', pairAssignment))
    createEmpareja2SceneMock.mockImplementationOnce((options: {
      onStatus?: (status: 'ready' | 'lost' | 'unavailable', reason?: string) => void
    }) => {
      options.onStatus?.('unavailable', 'WebGL unavailable')
      return { updateState: vi.fn(), dispose: vi.fn() }
    })

    renderParticipant()
    const blocker = await screen.findByRole('alertdialog')
    expect(blocker).toHaveTextContent('Vista 3D no disponible')
    expect(screen.queryByRole('button', { name: 'Jugar' })).not.toBeInTheDocument()
    const callsBeforeRetry = vi.mocked(publicApi.getPlayer).mock.calls.length

    const retryBtn = within(blocker).getByRole('button', { name: 'Reintentar 3D' })
    fireEvent.click(retryBtn)

    expect(await screen.findByRole('button', { name: 'Jugar' })).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await waitFor(() => {
      expect(vi.mocked(publicApi.getPlayer).mock.calls.length).toBeGreaterThan(callsBeforeRetry)
    })
  })

  it('blocks LETRAS on WebGL failure and resets only incomplete progress on retry', async () => {
    const collectingLetras: MobileAssignment = {
      gameType: 'LETRAS',
      playerId: 9,
      displayName: 'Alex',
      letter: 'S',
      validationCode: 1001,
      validated: false,
      play: { revision: 2, phase: 'collecting', word: 'SOL', slots: ['S', null, null] },
    }
    const resetLetras: MobileAssignment = {
      ...collectingLetras,
      play: { revision: 3, phase: 'idle', word: 'SOL', slots: [null, null, null] },
    }
    vi.mocked(publicApi.getGame).mockResolvedValue({
      ok: true, gameId: 'GAME1234', gameType: 'LETRAS', isActive: true,
      playMode: 'mobile', joinChannel: 'web', playerCount: 1, validatedCount: 0,
      recentPairs: [], joinUrl: '',
      letrasConfig: { objectiveWord: 'SOL', primaryColor: '#1B7F5C', accentColor: '#D4A037' },
    })
    savePlayerSession('GAME1234', 'token', collectingLetras)
    vi.mocked(publicApi.getPlayer).mockResolvedValue(playerResponse('LETRAS', collectingLetras))
    vi.mocked(publicApi.play).mockResolvedValue(playerResponse('LETRAS', resetLetras))
    createLetrasSceneMock.mockImplementationOnce((options: {
      onStatus?: (status: 'ready' | 'lost' | 'unavailable', reason?: string) => void
    }) => {
      options.onStatus?.('unavailable', 'WebGL unavailable')
      return { updateState: vi.fn(), dispose: vi.fn() }
    })

    renderParticipant()
    const blocker = await screen.findByRole('alertdialog')
    expect(blocker).toHaveTextContent('Vista 3D no disponible')
    expect(screen.queryByRole('button', { name: 'Jugar' })).not.toBeInTheDocument()

    fireEvent.click(within(blocker).getByRole('button', { name: 'Reintentar 3D' }))

    expect(await screen.findByRole('button', { name: 'Jugar' })).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await waitFor(() => {
      expect(publicApi.play).toHaveBeenCalledWith('GAME1234', 'personal-session', 2, expect.any(String), { move: 'reset' })
    })
  })
})
