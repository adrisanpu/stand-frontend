import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../../games'
import { getGameModule } from '../../core/gameRuntime/registry'
import {
  GAME_MODULE_CONTRACT_VERSION,
  type GameStageTheme,
  type StandaloneGameModule,
} from '../../core/gameRuntime/contract'
import OverlayGameHost from '../../core/gameRuntime/OverlayGameHost'
import { ParticipantLanguageProvider } from '../../core/participant/participantLanguage'
import { publicApi, PublicApiError, type StackAssignment } from '../../api/publicApi'
import { api } from '../../api/api'
import GamePlayPreview from '../../core/admin/GamePlayPreview'
import StackStage from './StackStage'
import stackStageSource from './StackStage.tsx?raw'
import StackParticipantResult from './StackParticipantResult'
import { useStackAttemptController } from './useStackController'
import { DEFAULT_STACK_CONFIG, type StackSceneSession } from './stackLogic'
import { STACK_BACKDROPS } from './stackVisuals'
import type { StackStageConfig, StackStageResult } from './stackTypes'

const TEST_THEME: GameStageTheme = {
  mode: 'dark',
  primary: '#3B82F6',
  accent: '#F59E0B',
  background: '#0F172A',
  surface: '#1E293B',
  textMain: '#F8FAFC',
  textSub: '#94A3B8',
}

const sceneControl = vi.hoisted(() => ({
  failOnce: false,
  failAlways: false,
  dispose: vi.fn(),
  setPaused: vi.fn(),
  lastSession: null as StackSceneSession | null,
  sessions: [] as StackSceneSession[],
  onContextLost: null as null | (() => void),
  onUpdate: null as null | ((snap: StackSceneSession['engine']['snapshot']) => void),
}))

vi.mock('./stackScene', () => ({
  createStackScene: (
    _canvas: HTMLCanvasElement,
    options: {
      config: typeof DEFAULT_STACK_CONFIG
      session?: StackSceneSession
      onContextLost?: () => void
      onUpdate: (snap: StackSceneSession['engine']['snapshot']) => void
    }
  ) => {
    if (sceneControl.failAlways) throw new Error('WebGL unavailable')
    if (sceneControl.failOnce) {
      sceneControl.failOnce = false
      throw new Error('WebGL init failed once')
    }
    const session = options.session!
    sceneControl.lastSession = session
    sceneControl.sessions.push(session)
    sceneControl.onContextLost = options.onContextLost ?? null
    sceneControl.onUpdate = options.onUpdate
    return {
      start: () => {
        session.engine.start()
        options.onUpdate(session.engine.snapshot)
      },
      place: () => {
        // Step engine with normal frame ticks until the moving block passes over center when score < 2
        if (session.engine.snapshot.score < 2 && session.engine.moving) {
          for (let step = 0; step < 120; step += 1) {
            const m = session.engine.moving
            const t = session.engine.top
            if (m && Math.abs(m.x - t.x) < 0.12 && Math.abs(m.z - t.z) < 0.12) break
            session.engine.update(0.02)
          }
          const cut = session.engine.place()
          if (cut?.retained) {
            session.placedLayers.push({
              layer: { ...cut.retained, y: cut.y },
              source: cut.retained,
            })
            session.engine.update(0.3) // advance past STACK_PLACING_SECONDS (0.22s) to spawn next active layer
          }
        } else {
          session.engine.place()
        }
        options.onUpdate(session.engine.snapshot)
      },
      setPaused: sceneControl.setPaused,
      dispose: sceneControl.dispose,
    }
  },
}))

vi.mock('../../api/publicApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/publicApi')>()
  return {
    ...actual,
    publicApi: {
      ...actual.publicApi,
      startStackAttempt: vi.fn(),
      finishStackAttempt: vi.fn(),
      getPlayer: vi.fn(),
    },
  }
})

describe('STACK decoupled module, stage, WebGL retry & admin preview', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
    sceneControl.failOnce = false
    sceneControl.failAlways = false
    sceneControl.lastSession = null
    sceneControl.sessions = []
    sceneControl.onContextLost = null
    sceneControl.onUpdate = null
  })

  afterEach(() => {
    cleanup()
  })

  it('registers STACK in the shared gameRuntime registry conforming to the contract', () => {
    const mod = getGameModule('STACK')
    expect(mod).toBeDefined()
    expect(mod?.gameType).toBe('STACK')
    expect(mod?.contractVersion).toBe(GAME_MODULE_CONTRACT_VERSION)
    expect(mod?.StageComponent).toBe(StackStage)
    expect(mod?.usesOverlayShell).toBe(true)
    expect(mod?.showRankingInOverlay).toBe(true)
    expect(mod?.showValidationCodeInOverlay).toBe(true)
  })

  it('starts once after the overlay unlocks and the scene is ready', () => {
    const onStart = vi.fn()
    const props = {
      contractVersion: GAME_MODULE_CONTRACT_VERSION,
      phase: 'overlay_locked' as const,
      paused: true,
      reducedMotion: false,
      theme: TEST_THEME,
      player: null,
      config: { stackConfig: DEFAULT_STACK_CONFIG, autoStart: true },
      result: null,
      prizeOutcome: 'pending' as const,
      onStart,
      onComplete: vi.fn(),
    }
    const { rerender } = render(<StackStage {...props} />)
    expect(onStart).not.toHaveBeenCalled()
    rerender(<StackStage {...props} phase="ready" paused={false} />)
    expect(onStart).toHaveBeenCalledOnce()
    expect(screen.queryByRole('button', { name: 'EMPEZAR' })).not.toBeInTheDocument()
    rerender(<StackStage {...props} phase="ready" paused={false} />)
    expect(onStart).toHaveBeenCalledOnce()
  })

  it('keeps StackStage strictly isolated from publicApi, tokens, CRM and prize components', () => {
    expect(stackStageSource).not.toMatch(/publicApi/)
    expect(stackStageSource).not.toMatch(/playerSession/)
    expect(stackStageSource).not.toMatch(/RankingPrizeClaim|StackAwardList|KivlyRewardCard/)
    expect(stackStageSource).not.toMatch(/api\/api/)
  })

  it.each(['blocks', 'pizza', 'baklava'] as const)(
    'renders the %s skin with its original WebP backdrop and disposes WebGL resources on unmount',
    (skin) => {
      const config: StackStageConfig = {
        stackConfig: { ...DEFAULT_STACK_CONFIG, skin, scenario: undefined },
      }
      const { unmount } = render(
        <StackStage
          contractVersion={GAME_MODULE_CONTRACT_VERSION}
          phase="ready"
          paused={false}
          reducedMotion={false}
          theme={TEST_THEME}
          player={null}
          result={null}
          prizeOutcome="not_applicable"
          config={config}
          onComplete={vi.fn()}
        />
      )
      const stage = screen.getByTestId('stack-stage')
      expect(stage).toHaveAttribute('data-skin', skin)
      expect(stage.style.backgroundImage).toContain(STACK_BACKDROPS[skin])
      unmount()
      expect(sceneControl.dispose).toHaveBeenCalledOnce()
    }
  )

  it('supports touch/button, Space/Enter keyboard controls, pause toggle, reduced motion and prize cues', () => {
    const onComplete = vi.fn()
    render(
      <StackStage
        contractVersion={GAME_MODULE_CONTRACT_VERSION}
        phase="playing"
        paused={false}
        reducedMotion={true}
        prizeOutcome="won"
        theme={TEST_THEME}
        player={null}
        result={null}
        config={{ stackConfig: DEFAULT_STACK_CONFIG }}
        onComplete={onComplete}
      />
    )
    const stage = screen.getByTestId('stack-stage')
    expect(stage).toHaveClass('stack-stage--reduced')
    expect(stage).toHaveAttribute('data-prize-outcome', 'won')

    // Place #1 via Space key
    fireEvent.keyDown(window, { code: 'Space', key: ' ' })
    expect(screen.getByTestId('stack-stage-score')).toHaveTextContent('1')

    // Pause via P key -> ignores placement while paused
    fireEvent.keyDown(window, { key: 'p' })
    expect(sceneControl.setPaused).toHaveBeenLastCalledWith(true)
    fireEvent.keyDown(window, { code: 'Enter', key: 'Enter' })
    expect(screen.getByTestId('stack-stage-score')).toHaveTextContent('1')

    // Resume via button -> place #2 via Enter key
    fireEvent.click(screen.getAllByRole('button', { name: 'Reanudar' })[0])
    expect(sceneControl.setPaused).toHaveBeenLastCalledWith(false)
    fireEvent.keyDown(window, { code: 'Enter', key: 'Enter' })
    expect(screen.getByTestId('stack-stage-score')).toHaveTextContent('2')

    // Place #3 misses -> game over notifies host once
    fireEvent.click(screen.getByRole('button', { name: 'COLOCAR' }))
    expect(onComplete).toHaveBeenCalledOnce()
    expect(onComplete.mock.calls[0][0].score).toBe(2)
    expect(onComplete.mock.calls[0][0].placements).toHaveLength(3)
  })

  it('pauses on WebGL context loss with no 2D fallback and "Reintentar 3D" preserves the exact in-memory session', () => {
    const onStart = vi.fn()
    const onStageError = vi.fn()
    render(
      <StackStage
        contractVersion={GAME_MODULE_CONTRACT_VERSION}
        phase="playing"
        paused={false}
        reducedMotion={false}
        theme={TEST_THEME}
        player={null}
        result={null}
        prizeOutcome="not_applicable"
        config={{ stackConfig: DEFAULT_STACK_CONFIG }}
        onStart={onStart}
        onComplete={vi.fn()}
        onStageError={onStageError}
      />
    )

    // Score 2 blocks in-memory
    fireEvent.click(screen.getByRole('button', { name: 'COLOCAR' }))
    fireEvent.click(screen.getByRole('button', { name: 'COLOCAR' }))
    expect(screen.getByTestId('stack-stage-score')).toHaveTextContent('2')
    const sessionBeforeLoss = sceneControl.lastSession
    expect(sessionBeforeLoss).not.toBeNull()
    expect(sessionBeforeLoss!.placedLayers.length).toBe(3) // base + 2 placed

    // Simulate WebGL context loss mid-attempt
    act(() => {
      sceneControl.onContextLost?.()
    })
    expect(screen.getByRole('alert')).toHaveTextContent('Vista 3D interrumpida')
    expect(screen.getByRole('button', { name: 'Reintentar 3D' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'COLOCAR' })).not.toBeInTheDocument()
    expect(onStageError).toHaveBeenCalledOnce()

    // Click "Reintentar 3D": re-attaches to the EXACT same session without calling onStart or losing score
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar 3D' }))
    expect(sceneControl.sessions).toHaveLength(2)
    expect(sceneControl.sessions[1]).toBe(sessionBeforeLoss)
    expect(screen.getByTestId('stack-stage-score')).toHaveTextContent('2')
    expect(onStart).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'COLOCAR' })).toBeInTheDocument()
  })

  it('keeps stage visible behind OverlayGameHost and highlights the player row with neighbors without a "Tú" tag', () => {
    const mod = getGameModule('STACK') as StandaloneGameModule<StackStageConfig, StackStageResult>
    render(
      <ParticipantLanguageProvider initialLanguage="es">
        <OverlayGameHost
          module={mod}
          language="es"
          overlayMode="result"
          stagePhase="finished"
          theme={TEST_THEME}
          player={null}
          prizeOutcome="not_applicable"
          config={{ stackConfig: DEFAULT_STACK_CONFIG }}
          result={{ score: 12, placements: [] }}
          onStageComplete={vi.fn()}
          overlayContent={
            <StackParticipantResult
              displayName="Lucía"
              score={12}
              rank={3}
              ranking={[
                { playerId: 1, rank: 1, username: 'Ana', score: 20 },
                { playerId: 2, rank: 2, username: 'Bruno', score: 15 },
                { playerId: 3, rank: 3, username: 'Lucía', score: 12 },
                { playerId: 4, rank: 4, username: 'Diego', score: 9 },
                { playerId: 5, rank: 5, username: 'Elena', score: 6 },
              ]}
            />
          }
        />
      </ParticipantLanguageProvider>
    )

    // Stage remains mounted behind overlay
    expect(screen.getByTestId('stack-stage')).toBeInTheDocument()
    expect(screen.getByTestId('stack-final-score')).toHaveTextContent('12')

    // Neighbors visible and player row highlighted without "Tú"
    expect(screen.getByText('Bruno')).toBeInTheDocument()
    expect(screen.getByText('Diego')).toBeInTheDocument()
    const rows = screen.getAllByRole('row')
    const luciaRow = rows.find((tr) => tr.textContent?.includes('Lucía'))
    expect(luciaRow).toBeDefined()
    expect(luciaRow).toHaveAttribute('aria-current', 'true')
    expect(luciaRow?.textContent).not.toMatch(/\bTú\b/i)
  })

  it('retries start and finish with the same attemptId and recovers confirmed server results without creating a new attempt', async () => {
    const baseAssignment: StackAssignment = {
      gameType: 'STACK',
      playerId: 42,
      displayName: 'Alex',
      attempt: null,
    }
    const onFinishConfirmed = vi.fn()
    const onPlayerRecovered = vi.fn()

    // 1. Start fails transiently, then succeeds on retry with the EXACT same attemptId
    vi.mocked(publicApi.startStackAttempt)
      .mockRejectedValueOnce(new Error('Network down'))
      .mockImplementationOnce(async ({ attemptId }) => ({
        ok: true,
        gameId: 'GAME1',
        playerId: 42,
        attemptId,
        status: 'started',
        configVersion: '1',
        startedAt: '2026-10-16T10:00:00Z',
        configSnapshot: DEFAULT_STACK_CONFIG,
      }))

    const { result } = renderHook(() =>
      useStackAttemptController({
        gameId: 'GAME1',
        playerToken: 'tok-42',
        assignment: baseAssignment,
        fallbackConfig: DEFAULT_STACK_CONFIG,
        startSupported: true,
        finishSupported: true,
        gameActive: true,
        t: (es) => es,
        onFinishConfirmed,
        onPlayerRecovered,
      })
    )

    await act(async () => {
      await result.current.startAttempt()
    })
    expect(result.current.view.phase).toBe('error')
    expect(result.current.view.canRetryStart).toBe(true)
    const firstAttemptId = vi.mocked(publicApi.startStackAttempt).mock.calls[0][0].attemptId

    await act(async () => {
      await result.current.retryAction()
    })
    expect(result.current.view.phase).toBe('playing')
    expect(vi.mocked(publicApi.startStackAttempt).mock.calls[1][0].attemptId).toBe(firstAttemptId)

    // 2. Finish fails transiently, then recovers confirmed score via retry
    vi.mocked(publicApi.finishStackAttempt)
      .mockRejectedValueOnce(new Error('Timeout'))
      .mockRejectedValueOnce(new PublicApiError('AlreadyFinished', 409, 'AlreadyFinished'))
    vi.mocked(publicApi.getPlayer).mockResolvedValueOnce({
      ok: true,
      gameId: 'GAME1',
      gameType: 'STACK',
      playerToken: 'tok-42',
      assignment: {
        ...baseAssignment,
        score: 4,
        rank: 2,
        attempt: {
          attemptId: 'server-confirmed-id',
          status: 'finished',
          startedAt: '2026-10-16T10:00:00Z',
          finishedAt: '2026-10-16T10:00:30Z',
          configVersion: '1',
        },
      },
      prizes: [],
    })

    await act(async () => {
      await result.current.finishAttempt({
        score: 4,
        placements: [
          { axis: 'x', offset: 0, perfect: true },
          { axis: 'z', offset: 0, perfect: true },
          { axis: 'x', offset: 0, perfect: true },
          { axis: 'z', offset: 0, perfect: true },
          { axis: 'x', offset: 99, perfect: false },
        ],
      })
    })
    expect(result.current.view.phase).toBe('error')
    expect(result.current.view.canRetryFinish).toBe(true)

    await act(async () => {
      await result.current.retryAction()
    })
    expect(result.current.view.phase).toBe('finished')
    expect(result.current.view.score).toBe(4)
    expect(result.current.view.rank).toBe(2)
    expect(onPlayerRecovered).toHaveBeenCalledOnce()
    expect(publicApi.startStackAttempt).toHaveBeenCalledTimes(2)
  })

  it('reuses the real StackStage in admin preview with simulated prize outcomes and zero API or storage calls', () => {
    const apiGet = vi.spyOn(api, 'get')
    const apiPost = vi.spyOn(api, 'post')
    const setItem = vi.spyOn(Storage.prototype, 'setItem')

    render(<GamePlayPreview gameType="STACK" settings={{ ...DEFAULT_STACK_CONFIG, skin: 'pizza', scenario: 'baklava' }} />)
    expect(screen.getByTestId('stack-stage').style.backgroundImage).toContain(STACK_BACKDROPS.baklava)
    const phone = screen.getByRole('group', { name: 'Vista en el móvil del participante' })
    expect(phone.querySelector('.overlay-game-host--contained')).not.toBeNull()
    expect(screen.getByTestId('stack-stage')).toHaveAttribute('data-skin', 'pizza')

    // Start & finish locally (2 placements + miss = score 2)
    fireEvent.click(screen.getByRole('button', { name: 'Empezar' }))
    fireEvent.click(screen.getByRole('button', { name: /Colocar/i }))
    fireEvent.click(screen.getByRole('button', { name: /Colocar/i }))
    fireEvent.click(screen.getByRole('button', { name: /Colocar/i }))
    expect(screen.getByText('Resultado simulado: 2 bloques')).toBeInTheDocument()

    // Toggle simulated prize outcome locally
    fireEvent.click(screen.getByRole('button', { name: 'Premio' }))
    expect(screen.getByTestId('stack-stage')).toHaveAttribute('data-prize-outcome', 'won')

    // Play again locally
    fireEvent.click(screen.getByRole('button', { name: 'Jugar otra vez' }))
    expect(screen.getByRole('button', { name: 'Empezar' })).toBeEnabled()

    expect(apiGet).not.toHaveBeenCalled()
    expect(apiPost).not.toHaveBeenCalled()
    expect(publicApi.startStackAttempt).not.toHaveBeenCalled()
    expect(publicApi.finishStackAttempt).not.toHaveBeenCalled()
    expect(setItem).not.toHaveBeenCalled()
    apiGet.mockRestore()
    apiPost.mockRestore()
    setItem.mockRestore()
  })
})
