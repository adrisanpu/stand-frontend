import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameStageProps } from '../../core/gameRuntime/contract'
import { VisualAssetsContext, VisualScenarioContext } from '../visualScenario'
import type { CrossResult, CrossStageConfig } from './crossTypes'
import type { CrossSimulation } from './crossSimulation'
import CrossStage from './CrossStage'

const gpu = vi.hoisted(() => ({ create: vi.fn(), draw: vi.fn(), dispose: vi.fn() }))
vi.mock('./crossScene', () => ({ createCrossScene: gpu.create }))

function props(): GameStageProps<CrossStageConfig, CrossResult> {
  return {
    contractVersion: '1.0', phase: 'playing', paused: false, reducedMotion: false,
    theme: { mode: 'dark', primary: '', accent: '', background: '', surface: '', textMain: '', textSub: '' },
    result: null, prizeOutcome: 'not_applicable', player: null,
    config: { language: 'en', configVersion: '1', scenario: 'barcelona', character: 'sudorin',
      onDistanceProgress: vi.fn() },
    onComplete: vi.fn(), onStart: vi.fn(), onRetrySubmit: vi.fn(), onReady: vi.fn(), onStageError: vi.fn(),
  }
}

let now: number
let callback: FrameRequestCallback | undefined
function advance(count: number) {
  act(() => {
    for (let i = 0; i < count; i++) {
      now += 100
      const frame = callback
      callback = undefined
      frame?.(now)
    }
  })
}
function engine(): CrossSimulation {
  return gpu.draw.mock.calls[gpu.draw.mock.calls.length - 1][0]
}

beforeEach(() => {
  now = 0
  callback = undefined
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => { callback = frame; return 1 })
  vi.stubGlobal('cancelAnimationFrame', () => { callback = undefined })
  vi.stubGlobal('PointerEvent', MouseEvent)
  gpu.create.mockReturnValue({ render: gpu.draw, dispose: gpu.dispose })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('CrossStage', () => {
  it('starts automatically only after the overlay unlocks and the scene is ready', () => {
    const p = props()
    const config = { ...p.config, autoStart: true }
    gpu.draw.mockImplementationOnce(() => { throw new Error('WebGL') })
    const { rerender } = render(<CrossStage {...p} config={config} phase="overlay_locked" />)
    expect(p.onStart).not.toHaveBeenCalled()
    rerender(<CrossStage {...p} config={config} phase="ready" />)
    expect(p.onStart).not.toHaveBeenCalled()
    expect(screen.queryByText('Start')).toBeNull()
    fireEvent.click(screen.getByText('Retry 3D'))
    expect(p.onStart).toHaveBeenCalledOnce()
    rerender(<CrossStage {...p} config={config} phase="ready" />)
    expect(p.onStart).toHaveBeenCalledOnce()
  })

  it('waits until starting is allowed and the stage is unpaused', () => {
    const p = props()
    const config = { ...p.config, autoStart: true, canStart: false }
    const { rerender } = render(<CrossStage {...p} config={config} phase="ready" />)
    rerender(<CrossStage {...p} config={{ ...config, canStart: true }} phase="ready" paused />)
    expect(p.onStart).not.toHaveBeenCalled()
    rerender(<CrossStage {...p} config={{ ...config, canStart: true }} phase="ready" />)
    expect(p.onStart).toHaveBeenCalledOnce()
  })

  it('requires an explicit retry after an automatic start fails', () => {
    const p = props()
    const config = { ...p.config, autoStart: true }
    const { rerender } = render(<CrossStage {...p} config={config} phase="ready" />)
    rerender(<CrossStage {...p} config={{ ...config, canStart: false }} phase="ready" submissionError="Offline" />)
    expect(screen.getByRole('alert')).toHaveTextContent('Offline')
    fireEvent.click(screen.getByText('Retry submission'))
    expect(p.onRetrySubmit).toHaveBeenCalledOnce()
    rerender(<CrossStage {...p} config={config} phase="ready" />)
    expect(p.onStart).toHaveBeenCalledOnce()
  })

  it('renders through lock, never starts before a successful frame, respects canStart and requests only once', () => {
    const p = props()
    gpu.draw.mockImplementationOnce(() => { throw new Error('WebGL') })
    const { rerender, container } = render(<CrossStage {...p} phase="ready" />)
    expect(p.onStageError).toHaveBeenCalledOnce()
    expect(p.onReady).not.toHaveBeenCalled()
    expect(screen.queryByText('Start')).toBeNull()
    fireEvent.click(screen.getByText('Retry 3D'))
    expect(p.onReady).toHaveBeenCalledOnce()
    rerender(<CrossStage {...p} phase="overlay_locked" />)
    expect(container.querySelector('.cross-stage__world canvas')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
    fireEvent.keyDown(window, { key: 'w' })
    advance(3)
    expect(engine().tick).toBe(0)
    expect(engine().hasMovedOnce).toBe(false)
    rerender(<CrossStage {...p} phase="ready" config={{ ...p.config, canStart: false }} />)
    expect(screen.getByText('Start')).toBeDisabled()
    rerender(<CrossStage {...p} phase="ready" />)
    fireEvent.click(screen.getByText('Start'))
    fireEvent.click(screen.getByText('Start'))
    expect(p.onStart).toHaveBeenCalledOnce()
    expect(engine().tick).toBe(0)
  })

  it('handles tap/swipe, keys, pause and lock without a buffered or stale move', () => {
    const p = props()
    const { rerender, container } = render(<CrossStage {...p} />)
    const sim = engine()
    const board = container.querySelector('.cross-stage__gestures')!
    fireEvent.pointerDown(board, { clientX: 2, clientY: 20 })
    fireEvent.pointerUp(board, { clientX: 40, clientY: 20 })
    expect(sim.player.col).toBe(1)
    fireEvent.keyDown(window, { key: 'a', repeat: true })
    expect(sim.player.queuedDirection).toBeNull()
    fireEvent.keyDown(window, { key: 'a' })
    expect(sim.player.queuedDirection).toBe('left')
    fireEvent.keyDown(window, { key: 'p' })
    fireEvent.keyDown(window, { key: 'w' })
    advance(5)
    expect(sim.tick).toBe(0)
    expect(sim.player.queuedDirection).toBeNull()
    fireEvent.click(screen.getByText('Resume'))
    advance(2)
    expect(sim.player.x).toBe(1)
    rerender(<CrossStage {...p} paused />)
    fireEvent.keyDown(window, { key: 'a' })
    advance(10)
    expect(sim.player.col).toBe(1)
    expect(sim.tick).toBe(12)
    rerender(<CrossStage {...p} />)
    const pad = container.querySelector('.cross-stage__gestures')!
    fireEvent.pointerDown(pad, { clientX: 2, clientY: 20 })
    fireEvent.pointerUp(pad, { clientX: 2, clientY: 20 })
    expect(sim.player.row).toBe(1)
  })

  it('keeps the world, score and tick through context loss, retries and changing props; cleans up', () => {
    const p = props()
    const artwork = { id: 'street', url: 'https://example.org/street.png' }
    const assets = { road: { ...artwork, contentType: 'image/png' as const } }
    const wrap = (stage: React.ReactNode) => (
      <VisualScenarioContext.Provider value={artwork}>
        <VisualAssetsContext.Provider value={assets}>{stage}</VisualAssetsContext.Provider>
      </VisualScenarioContext.Provider>
    )
    const { container, rerender, unmount } = render(wrap(<CrossStage {...p} />))
    const sim = engine()
    const background = container.querySelector('.cross-stage__background')
    expect(gpu.create).toHaveBeenLastCalledWith(
      container.querySelector('.cross-stage__world canvas'), background, 'sudorin', 'barcelona', artwork, assets)
    sim.getRow(1)!.vehicles = []
    fireEvent.keyDown(window, { key: 'ArrowUp' })
    advance(2)
    expect(p.config.onDistanceProgress).toHaveBeenCalledWith(1)
    const tick = sim.tick
    fireEvent(container.querySelector('.cross-stage__world canvas')!, new Event('webglcontextlost', { cancelable: true }))
    expect(p.onStageError).toHaveBeenCalledOnce()
    advance(10)
    expect(sim.tick).toBe(tick)
    expect(screen.getByText('001 m')).toBeVisible()
    fireEvent.click(screen.getByText('Retry 3D'))
    expect(gpu.create).toHaveBeenLastCalledWith(
      container.querySelector('.cross-stage__world canvas'), background, 'sudorin', 'barcelona', artwork, assets)
    expect(engine()).toBe(sim)
    expect(sim.tick).toBe(tick)
    rerender(wrap(<CrossStage {...p} reducedMotion onComplete={vi.fn()}
      config={{ ...p.config, scenario: 'salamandra', character: 'blue-cube', language: 'es' }} />))
    expect(gpu.create).toHaveBeenLastCalledWith(
      container.querySelector('.cross-stage__world canvas'), background, 'blue-cube', 'salamandra', artwork, assets)
    expect(engine()).toBe(sim)
    fireEvent.click(screen.getByRole('button', { name: 'Silenciar' }))
    expect(screen.getByRole('button', { name: 'Activar sonido' })).toBeVisible()
    advance(1)
    expect(sim.tick).toBeGreaterThan(tick)
    expect(p.config.onDistanceProgress).toHaveBeenCalledOnce()
    expect(p.onStart).not.toHaveBeenCalled()
    unmount()
    expect(callback).toBeUndefined()
    expect(gpu.dispose).toHaveBeenCalledTimes(3)
  })

  it('completes collision once, preserves result on submit retry and resets only on explicit nonce', () => {
    const p = props()
    const { rerender } = render(<CrossStage {...p} />)
    const sim = engine()
    const lane = sim.getRow(1)!
    lane.vehicles[0].x = 0
    fireEvent.click(screen.getByRole('button', { name: 'Forward' }))
    advance(10)
    expect(p.onComplete).toHaveBeenCalledWith({
      distance: 0, finishReason: 'collision', durationSeconds: expect.any(Number),
    })
    rerender(<CrossStage {...p} phase="submitting" submissionError="Offline" />)
    fireEvent.click(screen.getByText('Retry submission'))
    expect(p.onRetrySubmit).toHaveBeenCalledOnce()
    rerender(<CrossStage {...p} />)
    advance(10)
    expect(engine()).toBe(sim)
    expect(p.onComplete).toHaveBeenCalledOnce()
    rerender(<CrossStage {...p} config={{ ...p.config, resetNonce: 1 }} />)
    expect(engine()).not.toBe(sim)
  })

  it('warns, then reports lag to the latest callback even with reduced motion', () => {
    const p = props()
    const { rerender } = render(<CrossStage {...p} />)
    fireEvent.keyDown(window, { key: 'd' })
    advance(85)
    expect(screen.getByRole('alert')).toHaveTextContent('Move forward')
    const done = vi.fn()
    rerender(<CrossStage {...p} onComplete={done} reducedMotion />)
    advance(100)
    expect(p.onComplete).not.toHaveBeenCalled()
    expect(done).toHaveBeenCalledWith(expect.objectContaining({ finishReason: 'lag', distance: 0 }))
  })
})
