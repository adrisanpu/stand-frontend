import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import OverlayGameHost from '../../core/gameRuntime/OverlayGameHost'
import { GAME_MODULE_CONTRACT_VERSION, type GameStageTheme } from '../../core/gameRuntime/contract'
import { getGameModule } from '../../core/gameRuntime/registry'
import { VisualAssetsContext } from '../visualScenario'
import DriveParticipantResult from './DriveParticipantResult'
import DriveStage from './DriveStage'
import driveStageSource from './DriveStage.tsx?raw'
import { DRIVE_DEFAULT_CONFIG } from './driveLogic'
import PlayableGamePreview from '../../core/admin/PlayableGamePreview'
import './module'

const mockCreateDriveScene = vi.hoisted(() => vi.fn())
const mockPublicApiFetch = vi.hoisted(() => vi.fn())

vi.mock('./driveScene', () => ({
  createDriveScene: (...args: unknown[]) => mockCreateDriveScene(...args),
}))

vi.mock('./driveAudio', () => ({
  DriveAudioEngine: class {
    setMuted = vi.fn()
    isMuted = () => false
    startEngine = vi.fn()
    updateEngine = vi.fn()
    pauseEngine = vi.fn()
    playCrash = vi.fn()
    dispose = vi.fn()
  },
}))

const TEST_THEME: GameStageTheme = {
  primary: '#FF4FD8',
  accent: '#36E2FF',
  background: '#160B2A',
  surface: '#1F1238',
  textMain: '#FFFFFF',
  textSub: '#C9B8E6',
  mode: 'dark',
  gameName: 'DRIVE',
}

describe('DRIVE module contract, stage isolation, overlay, ranking, and preview', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('fetch', mockPublicApiFetch)
    mockCreateDriveScene.mockImplementation(() => ({
      setReducedMotion: vi.fn(),
      render: vi.fn(),
      resize: vi.fn(),
      dispose: vi.fn(),
    }))
  })

  it('registers DRIVE in the standalone game runtime registry without CRM or publicApi imports in DriveStage', () => {
    const mod = getGameModule('DRIVE')
    expect(mod).toBeDefined()
    expect(mod?.gameType).toBe('DRIVE')
    expect(mod?.usesOverlayShell).toBe(true)
    expect(mod?.showValidationCodeInOverlay).toBe(true)
    expect(mod?.showRankingInOverlay).toBe(true)

    expect(driveStageSource).not.toMatch(/publicApi|playerSession|JoinForm|ParticipantQuiz|NativePrizeClaims/)
  })

  it('switches steering artwork only after loading and preserves both active controls', () => {
    const assets = { wheel: { id: 'wheel', url: 'wheel.png', contentType: 'image/png' as const } }
    const { container } = render(
      <VisualAssetsContext.Provider value={assets}>
        <DriveStage contractVersion={GAME_MODULE_CONTRACT_VERSION} phase="playing" paused={false}
          reducedMotion player={null} result={null} prizeOutcome="not_applicable" config={DRIVE_DEFAULT_CONFIG}
          theme={TEST_THEME} onComplete={vi.fn()} />
      </VisualAssetsContext.Provider>,
    )
    const original = container.querySelector('svg')!
    const wheel = container.querySelector('img')!
    expect(original).toBeVisible()
    expect(wheel).not.toBeVisible()
    fireEvent.load(wheel)
    expect(wheel).toBeVisible()
    expect(original).not.toBeVisible()
    expect(container.querySelectorAll('.drive-stage__steer-half')).toHaveLength(2)
    fireEvent.error(wheel)
    expect(original).toBeVisible()
    expect(mockCreateDriveScene.mock.calls[0][3]).toBe(assets)
  })

  it('shows WebGL recovery panel without 2D fallback when WebGL fails and allows Retry 3D', () => {
    const onStageError = vi.fn()
    mockCreateDriveScene.mockImplementationOnce(() => {
      throw new Error('WebGL unavailable')
    })

    render(
      <DriveStage
        contractVersion={GAME_MODULE_CONTRACT_VERSION}
        phase="ready"
        paused={false}
        reducedMotion={false}
        player={null}
        result={null}
        prizeOutcome="not_applicable"
        config={{
          ...DRIVE_DEFAULT_CONFIG,
          canStart: true,
        }}
        theme={TEST_THEME}
        onStart={vi.fn()}
        onComplete={vi.fn()}
        onStageError={onStageError}
      />
    )

    expect(screen.getByRole('alert')).toBeTruthy()
    expect(screen.getByText(/WebGL/i)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /2D/i })).toBeNull()
    expect(onStageError).toHaveBeenCalledWith(expect.objectContaining({ message: 'WebGL unavailable' }))

    // Clicking "Reintentar 3D" retries scene initialization cleanly
    fireEvent.click(screen.getByRole('button', { name: /Reintentar 3D/i }))
    expect(mockCreateDriveScene).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('starts once after the overlay unlocks, waiting for WebGL recovery if needed', () => {
    mockCreateDriveScene.mockImplementationOnce(() => { throw new Error('WebGL unavailable') })
    const onStart = vi.fn()
    const props = {
      contractVersion: GAME_MODULE_CONTRACT_VERSION,
      phase: 'overlay_locked' as const,
      paused: true,
      reducedMotion: false,
      player: null,
      result: null,
      prizeOutcome: 'pending' as const,
      config: { ...DRIVE_DEFAULT_CONFIG, canStart: true, autoStart: true },
      theme: TEST_THEME,
      onStart,
      onComplete: vi.fn(),
    }
    const { rerender } = render(<DriveStage {...props} />)
    expect(onStart).not.toHaveBeenCalled()
    rerender(<DriveStage {...props} phase="ready" paused={false} />)
    expect(onStart).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Reintentar 3D/i }))
    expect(onStart).toHaveBeenCalledOnce()
    expect(screen.queryByRole('button', { name: /Arrancar/i })).not.toBeInTheDocument()
    rerender(<DriveStage {...props} phase="ready" paused={false} />)
    expect(onStart).toHaveBeenCalledOnce()
  })

  it('pauses run on webglcontextlost and preserves state until restored or retried', () => {
    const onStageError = vi.fn()
    let triggerLost: (() => void) | undefined
    let triggerRestored: (() => void) | undefined
    mockCreateDriveScene.mockImplementation(
      (_container: unknown, _config: unknown, callbacks?: { onContextLost?: () => void; onContextRestored?: () => void }) => {
        triggerLost = callbacks?.onContextLost
        triggerRestored = callbacks?.onContextRestored
        return {
          setReducedMotion: vi.fn(),
          render: vi.fn(),
          resize: vi.fn(),
          dispose: vi.fn(),
        }
      }
    )

    render(
      <DriveStage
        contractVersion={GAME_MODULE_CONTRACT_VERSION}
        phase="playing"
        paused={false}
        reducedMotion={false}
        player={null}
        result={null}
        prizeOutcome="not_applicable"
        config={{ ...DRIVE_DEFAULT_CONFIG, canStart: true }}
        theme={TEST_THEME}
        onStart={vi.fn()}
        onComplete={vi.fn()}
        onStageError={onStageError}
      />
    )

    act(() => {
      triggerLost?.()
    })
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(onStageError).toHaveBeenCalledOnce()

    act(() => {
      triggerRestored?.()
    })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('keeps stage visible behind OverlayGameHost and dismisses overlay with animation on play', () => {
    const mod = getGameModule('DRIVE')!
    const { container, rerender } = render(
      <OverlayGameHost
        module={mod}
        language="es"
        overlayMode="modal"
        stagePhase="overlay_locked"
        theme={TEST_THEME}
        player={{ displayName: 'Carla', validationCode: 1234 }}
        config={DRIVE_DEFAULT_CONFIG}
        result={null}
        prizeOutcome="pending"
        onStageComplete={vi.fn()}
        overlayContent={<div>Overlay Card</div>}
      />
    )

    expect(container.querySelector('.drive-stage')).not.toBeNull()
    expect(screen.getByText('Overlay Card')).toBeTruthy()

    rerender(
      <OverlayGameHost
        module={mod}
        language="es"
        overlayMode="modal"
        exiting
        stagePhase="ready"
        theme={TEST_THEME}
        player={{ displayName: 'Carla', validationCode: 1234 }}
        config={DRIVE_DEFAULT_CONFIG}
        result={null}
        prizeOutcome="pending"
        onStageComplete={vi.fn()}
        overlayContent={<div>Overlay Card</div>}
      />
    )

    expect(container.querySelector('.overlay-game-host__layer--exiting')).not.toBeNull()
  })

  it('highlights the player ranking row without a "Tú" badge and renders neighbor rows when available', () => {
    const entries = Array.from({ length: 10 }, (_, idx) => ({
      playerId: idx + 1,
      rank: idx + 1,
      username: `Piloto ${idx + 1}`,
      score: 1000 - idx * 50,
    }))

    const { container } = render(
      <DriveParticipantResult
        displayName="Piloto 6"
        distance={750}
        rank={6}
        ranking={entries}
        finishReason="collision"
      />
    )

    // Neighbor window ±2 around rank 6 -> Piloto 4..8 visible
    expect(screen.getByText('Piloto 4')).toBeTruthy()
    expect(screen.getAllByText('Piloto 6').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Piloto 8')).toBeTruthy()
    expect(screen.queryByText('Piloto 1')).toBeNull()

    // Highlighted player row has no "Tú" tag
    const highlighted = container.querySelector('.score-result-ranking__row--me, [aria-current="true"], .is-me')
    expect(highlighted).not.toBeNull()
    expect(highlighted?.textContent).not.toMatch(/\bTú\b/i)
    expect(screen.queryByText(/^Tú$/i)).toBeNull()
    expect(screen.getAllByText(/750\s*m/i).length).toBeGreaterThanOrEqual(1)
  })

  it('runs isolated admin DrivePreview with real DriveStage, zero network calls, and zero localStorage writes', () => {
    localStorage.clear()
    const { container } = render(
      <PlayableGamePreview
        gameType="DRIVE"
        settings={{
          gameName: 'Barcelona Drive Preview',
          appearance: { primaryColor: '#FF4FD8', accentColor: '#36E2FF' },
        }}
      />
    )

    const startBtn = screen.getByRole('button', { name: /Arrancar/i })
    expect(startBtn).toBeTruthy()
    expect(container.querySelector('[data-testid="drive-stage"]')?.getAttribute('data-phase')).toBe('ready')

    fireEvent.click(startBtn)
    expect(container.querySelector('[data-testid="drive-stage"]')?.getAttribute('data-phase')).toBe('playing')
    expect(mockPublicApiFetch).not.toHaveBeenCalled()
    expect(localStorage.length).toBe(0)
  })
})
