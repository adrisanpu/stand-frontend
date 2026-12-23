import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { GAME_MODULE_CONTRACT_VERSION, type GameStageProps } from '../../core/gameRuntime/contract'
import { getGameModule } from '../../core/gameRuntime/registry'
import '../../games'
import { VisualAssetsContext } from '../visualScenario'
import { DEFAULT_RULETA_CONFIG, type RuletaResult } from './ruletaLogic'
import { RuletaStage, type RuletaStageConfig } from './RuletaStage'
import * as ruletaScene from './ruletaScene'
import stageSrc from './RuletaStage.tsx?raw'
import sceneSrc from './ruletaScene.ts?raw'

vi.mock('./ruletaScene', () => ({
  createRuletaScene: vi.fn(),
}))

const baseTheme = {
  primary: '#FACC15',
  accent: '#EAB308',
  background: '#0B2218',
  surface: 'rgba(255,255,255,0.04)',
  textMain: '#F8FAFC',
  textSub: '#94A3B8',
  mode: 'dark' as const,
  gameName: 'RULETA',
}

const sampleResult: RuletaResult = {
  panel: DEFAULT_RULETA_CONFIG.panels[0],
  index: 1,
  configSnapshot: DEFAULT_RULETA_CONFIG,
  spunAt: '2026-04-01T12:00:00.000Z',
}

function makeProps(overrides: Partial<GameStageProps<RuletaStageConfig, RuletaResult>> = {}): GameStageProps<RuletaStageConfig, RuletaResult> {
  return {
    contractVersion: GAME_MODULE_CONTRACT_VERSION,
    phase: 'ready',
    paused: false,
    reducedMotion: false,
    theme: baseTheme,
    player: { displayName: 'Alex', validationCode: 1234 },
    config: { ruleta: DEFAULT_RULETA_CONFIG },
    result: null,
    prizeOutcome: 'pending',
    onReady: vi.fn(),
    onStart: vi.fn(),
    onComplete: vi.fn(),
    onStageError: vi.fn(),
    ...overrides,
  }
}

describe('RuletaStage', () => {
  let controller: {
    spin: ReturnType<typeof vi.fn>
    showResult: ReturnType<typeof vi.fn>
    setDragOffset: ReturnType<typeof vi.fn>
    reset: ReturnType<typeof vi.fn>
    dispose: ReturnType<typeof vi.fn>
  }
  let capturedOptions: ruletaScene.RuletaSceneOptions | null

  beforeEach(() => {
    vi.clearAllMocks()
    capturedOptions = null
    controller = {
      spin: vi.fn(),
      showResult: vi.fn(),
      setDragOffset: vi.fn(),
      reset: vi.fn(),
      dispose: vi.fn(),
    }
    vi.mocked(ruletaScene.createRuletaScene).mockImplementation((_canvas, options) => {
      capturedOptions = options
      options.onStatus('ready')
      return controller
    })
  })

  it('keeps the stage visible while overlay_locked without enabling spin controls', () => {
    render(<RuletaStage {...makeProps({ phase: 'overlay_locked', paused: true })} />)
    expect(screen.getByTestId('ruleta-stage')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Ruleta 3D interactiva' })).toBeInTheDocument()
    expect(screen.queryByTestId('ruleta-spin-button')).not.toBeInTheDocument()
  })

  it('triggers onStart from both the accessible spin button and wheel drag gesture (ignoring tiny taps)', () => {
    const onStart = vi.fn()
    render(<RuletaStage {...makeProps({ onStart })} />)

    const dispatchPointer = (el: HTMLElement, type: string, coords: { pointerId: number; clientX: number; clientY: number }) => {
      const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: coords.clientX, clientY: coords.clientY })
      Object.defineProperty(ev, 'pointerId', { value: coords.pointerId })
      fireEvent(el, ev)
    }

    // Tiny tap (<24px) must not fire spin
    const frame = screen.getByTestId('ruleta-wheel-frame')
    dispatchPointer(frame, 'pointerdown', { pointerId: 1, clientX: 100, clientY: 100 })
    dispatchPointer(frame, 'pointermove', { pointerId: 1, clientX: 105, clientY: 102 })
    dispatchPointer(frame, 'pointerup', { pointerId: 1, clientX: 105, clientY: 102 })
    expect(onStart).not.toHaveBeenCalled()

    // Deliberate drag (>=24px) triggers onStart
    dispatchPointer(frame, 'pointerdown', { pointerId: 2, clientX: 100, clientY: 100 })
    dispatchPointer(frame, 'pointermove', { pointerId: 2, clientX: 150, clientY: 105 })
    dispatchPointer(frame, 'pointerup', { pointerId: 2, clientX: 150, clientY: 105 })
    expect(controller.setDragOffset).toHaveBeenCalled()
    expect(onStart).toHaveBeenCalledTimes(1)

    // Accessible button also triggers onStart
    fireEvent.click(screen.getByTestId('ruleta-spin-button'))
    expect(onStart).toHaveBeenCalledTimes(2)
  })

  it('spins to the confirmed backend index and notifies onComplete when the 3D animation finishes', () => {
    const onComplete = vi.fn()
    const { rerender } = render(<RuletaStage {...makeProps({ phase: 'ready', onComplete })} />)

    rerender(<RuletaStage {...makeProps({ phase: 'playing', result: sampleResult, onComplete })} />)
    expect(controller.spin).toHaveBeenCalledWith(1)

    capturedOptions?.onComplete()
    expect(onComplete).toHaveBeenCalledWith(sampleResult)
  })

  it('restores the confirmed wheel position after changing its artwork', () => {
    const props = makeProps({ phase: 'finished', result: sampleResult })
    const { rerender } = render(<VisualAssetsContext.Provider value={{}}>
      <RuletaStage {...props} />
    </VisualAssetsContext.Provider>)
    controller.showResult.mockClear()
    const face = { id: 'face', url: 'face.png', contentType: 'image/png' as const }
    rerender(<VisualAssetsContext.Provider value={{ face }}>
      <RuletaStage {...props} />
    </VisualAssetsContext.Provider>)
    expect(capturedOptions?.assets?.face).toEqual(face)
    expect(controller.showResult).toHaveBeenCalledWith(sampleResult.index)
    expect(controller.spin).not.toHaveBeenCalled()
  })

  it('shows settled wheel immediately on session recovery without re-animating', () => {
    render(<RuletaStage {...makeProps({ phase: 'finished', result: sampleResult })} />)
    expect(controller.showResult).toHaveBeenCalledWith(1)
    expect(controller.spin).not.toHaveBeenCalled()
  })

  it('shows WebGL 2 error with Retry 3D (no 2D fallback) while preserving a confirmed result', () => {
    vi.mocked(ruletaScene.createRuletaScene).mockImplementationOnce(() => {
      throw new Error('No WebGL 2')
    })
    const onStageError = vi.fn()
    render(<RuletaStage {...makeProps({ phase: 'finished', result: sampleResult, onStageError })} />)

    expect(screen.getByTestId('ruleta-webgl-error')).toBeInTheDocument()
    expect(screen.getByTestId('ruleta-preserved-result')).toHaveTextContent('Rojo')
    expect(onStageError).toHaveBeenCalled()

    // Retry 3D re-initializes scene
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar 3D' }))
    expect(ruletaScene.createRuletaScene).toHaveBeenCalledTimes(2)
    expect(screen.queryByTestId('ruleta-webgl-error')).not.toBeInTheDocument()
  })

  it('registers RULETA in the decoupled module registry with overlay shell enabled and ranking disabled', () => {
    const mod = getGameModule('RULETA')
    expect(mod).toBeDefined()
    expect(mod?.contractVersion).toBe(GAME_MODULE_CONTRACT_VERSION)
    expect(mod?.usesOverlayShell).toBe(true)
    expect(mod?.showValidationCodeInOverlay).toBe(true)
    expect(mod?.showRankingInOverlay).toBe(false)
    expect(getGameModule('RULET4')).toBeUndefined()
  })

  it('enforces decoupling boundary: stage and 3D scene never import publicApi, api, or playerSession', () => {
    for (const src of [stageSrc, sceneSrc]) {
      expect(src).not.toMatch(/from\s+['"][^'"]*publicApi['"]/)
      expect(src).not.toMatch(/from\s+['"][^'"]*\/api\/api['"]/)
      expect(src).not.toMatch(/from\s+['"][^'"]*playerSession['"]/)
    }
  })
})
