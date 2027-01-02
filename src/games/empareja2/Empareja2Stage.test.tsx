import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reelProgress } from './PairReel'
import Empareja2Stage from './Empareja2Stage'
import type { Empareja2SceneController, Empareja2SceneOptions } from './empareja2Scene'

it.each([13, 21, 33])('pauses on the last three pairs and stops on the server assignment after %i steps', steps => {
  const positions = Array.from({ length: 101 }, (_, n) => reelProgress(n / 100, steps) * steps)
  expect(positions).toEqual([...positions].sort((a, b) => a - b))
  expect(positions[0]).toBe(0)
  for (const [i, t] of [51, 64, 79].entries()) {
    expect(positions[t]).toBeCloseTo(steps - 3 + i)
    expect(positions[t + 2]).toBe(positions[t])
  }
  expect(positions[99]).toBeLessThan(steps)
  expect(positions[100]).toBe(steps)
})

const { createEmpareja2SceneMock, sceneHandle } = vi.hoisted(() => {
  const handle: Empareja2SceneController = {
    landingPoint: () => ({ x: 90, y: 180, width: 140, angle: 0, face: document.createElement('canvas') }),
    updateState: vi.fn(),
    dispose: vi.fn(),
  }
  return {
    sceneHandle: handle,
    createEmpareja2SceneMock: vi.fn((options: Empareja2SceneOptions) => {
      options.onStatus?.('ready')
      return handle
    }),
  }
})

vi.mock('./empareja2Scene', () => ({
  createEmpareja2Scene: createEmpareja2SceneMock,
}))

const samplePairs = [
  { characters: [{ name: 'Sol', imageUrl: null }, { name: 'Luna', imageUrl: null }] as [{ name: string; imageUrl: string | null }, { name: string; imageUrl: string | null }] },
  { characters: [{ name: 'Don Quijote', imageUrl: null }, { name: 'Sancho Panza', imageUrl: null }] as [{ name: string; imageUrl: string | null }, { name: string; imageUrl: string | null }] },
]

const sampleAssignment = {
  yourCharacter: { name: 'Mortadelo', imageUrl: 'https://cdn.test/mortadelo.png' },
  partnerCharacter: { name: 'Filemón', imageUrl: 'https://cdn.test/filemon.png' },
  validated: false,
}

const baseProps = {
  contractVersion: '1.0' as const,
  theme: {
    mode: 'light' as const,
    primary: '#9CA3AF',
    accent: '#D1D5DB',
    background: '#F6F4EF',
    surface: '#FFFFFF',
    textMain: '#1E242B',
    textSub: '#5A6370',
    clientLogoUrl: 'https://cdn.test/logo.png',
  },
  player: { displayName: 'Ana', validationCode: 5678 },
  result: null,
  prizeOutcome: 'pending' as const,
  onComplete: vi.fn(),
}

describe('Empareja2Stage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    createEmpareja2SceneMock.mockImplementation((options: Empareja2SceneOptions) => {
      options.onStatus?.('ready')
      return sceneHandle
    })
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('cycles sanitized catalog pairs synchronously before assignment and disposes WebGL on unmount', () => {
    const { unmount } = render(
      <Empareja2Stage
        {...baseProps}
        phase="overlay_locked"
        paused={false}
        reducedMotion={false}
        config={{ catalogPairs: samplePairs, assignment: null }}
      />,
    )

    expect(createEmpareja2SceneMock).toHaveBeenCalledTimes(1)
    expect(sceneHandle.updateState).toHaveBeenCalledWith(expect.objectContaining({
      assignment: null,
      catalogPairs: samplePairs,
      focusedCard: null,
    }))
    // No validation dock before assignment
    expect(screen.queryByRole('button', { name: 'Validar pareja' })).not.toBeInTheDocument()

    unmount()
    expect(sceneHandle.dispose).toHaveBeenCalledTimes(1)
  })

  it('keeps large catalogs selectable without filling the texture cache during preload', () => {
    const catalogPairs = Array.from({ length: 34 }, (_, i) => ({
      characters: [
        { name: 'A', imageUrl: 'blob:left-' + i },
        { name: 'B', imageUrl: 'blob:right-' + i },
      ] as typeof samplePairs[number]['characters'],
    }))
    render(<Empareja2Stage {...baseProps} phase="overlay_locked" paused={false} reducedMotion={false}
      config={{ catalogPairs, assignment: sampleAssignment }} />)
    const { initialState } = createEmpareja2SceneMock.mock.calls[0][0]
    expect(initialState.catalogPairs).toHaveLength(34)
    expect(initialState.preloadUrls).toHaveLength(14)
    expect(initialState.preloadUrls).toContain(sampleAssignment.partnerCharacter.imageUrl)
  })

  it('preloads assigned artwork during the reveal and forwards scene readiness', () => {
    const onAssetsReady = vi.fn()
    render(<Empareja2Stage {...baseProps} phase="overlay_locked" paused={false} reducedMotion={false}
      config={{ catalogPairs: samplePairs, catalogStatus: 'ready', assignment: sampleAssignment, onRevealComplete: vi.fn(), onAssetsReady }} />)
    const options = createEmpareja2SceneMock.mock.calls[0][0]
    expect(options.initialState).toEqual(expect.objectContaining({
      catalogSettled: true,
      preloadUrls: [sampleAssignment.yourCharacter.imageUrl, sampleAssignment.partnerCharacter.imageUrl],
      assignment: null,
    }))
    act(() => options.onAssetsReady?.())
    expect(onAssetsReady).toHaveBeenCalledOnce()
  })

  it('shows both assigned characters, supports accessible zoom with Escape focus restore, and submits partner code', async () => {
    const onSubmitPartnerCode = vi.fn()
    render(
      <Empareja2Stage
        {...baseProps}
        phase="playing"
        paused={false}
        reducedMotion={false}
        config={{
          catalogPairs: samplePairs,
          assignment: sampleAssignment,
          onSubmitPartnerCode,
        }}
      />,
    )

    const ownZoomBtn = screen.getByRole('button', { name: 'Ampliar Mortadelo' })
    const partnerZoomBtn = screen.getByRole('button', { name: 'Ampliar Filemón' })
    expect(ownZoomBtn).toBeInTheDocument()
    expect(partnerZoomBtn).toBeInTheDocument()
    expect(screen.getByLabelText('Tu código')).toHaveTextContent('5678')

    // Tap to enlarge own card -> close button appears; Escape closes and restores focus
    fireEvent.click(ownZoomBtn)
    expect(sceneHandle.updateState).toHaveBeenLastCalledWith(expect.objectContaining({
      focusedCard: 'self',
    }))
    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(sceneHandle.updateState).toHaveBeenLastCalledWith(expect.objectContaining({
      focusedCard: null,
    }))
    await waitFor(() => {
      expect(document.activeElement).toBe(ownZoomBtn)
    })

    // Enter digits into partner code input and submit
    const input = screen.getByLabelText('Código de tu pareja')
    fireEvent.change(input, { target: { value: '12a34' } })
    expect(input).toHaveValue('1234')
    fireEvent.click(screen.getByRole('button', { name: 'Validar pareja' }))
    expect(onSubmitPartnerCode).toHaveBeenCalledWith('1234')
  })

  it('lands on the assigned pair in five seconds without restarting on a refresh', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
    const config = { catalogPairs: samplePairs, assignment: sampleAssignment, onRevealComplete: vi.fn() }
    const { rerender } = render(
      <Empareja2Stage {...baseProps} phase="overlay_locked" paused={false} reducedMotion={false} config={config} />,
    )
    expect(screen.queryByRole('button', { name: 'Girar ruleta' })).not.toBeInTheDocument()
    rerender(<Empareja2Stage {...baseProps} phase="playing" paused={false} reducedMotion={false} config={config} />)
    fireEvent.click(screen.getByRole('button', { name: 'Girar ruleta' }))
    const winningPortrait = document.querySelector('.reel-self canvas')
    expect(winningPortrait).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(4999))
    expect(screen.queryByText('¡Os ha tocado!')).not.toBeInTheDocument()
    rerender(<Empareja2Stage {...baseProps} phase="playing" paused={false} reducedMotion={false}
      config={{ ...config, assignment: { ...sampleAssignment } }} />)
    act(() => vi.advanceTimersByTime(1))
    expect(screen.getByText('Mortadelo y Filemón')).toBeInTheDocument()
    expect(document.querySelector('.reel-self canvas')).toBe(winningPortrait)
    act(() => vi.advanceTimersByTime(1550))
    expect(screen.getByRole('heading', { name: 'Tú eres Mortadelo' })).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(850))
    expect(screen.queryByRole('button', { name: 'Validar pareja' })).not.toBeInTheDocument()
    const hero = document.querySelector<HTMLElement>('.reel-self')!
    expect(hero.querySelector('canvas')).toBe(winningPortrait)
    hero.getBoundingClientRect = () => new DOMRect(50, 180, 230, 230)
    fireEvent.click(screen.getByRole('button', { name: /Empezar búsqueda/ }))
    expect(config.onRevealComplete).toHaveBeenCalledTimes(1)
    expect(document.querySelector('.reel-flight')).toHaveAttribute('data-transition', 'trail')
    rerender(<Empareja2Stage {...baseProps} phase="playing" paused={false} reducedMotion={false}
      config={{ ...config, onRevealComplete: undefined }} />)
    expect(sceneHandle.updateState).toHaveBeenLastCalledWith(expect.objectContaining({
      arriving: true, assignment: sampleAssignment,
    }))
    act(() => vi.advanceTimersByTime(1100))
    expect(document.querySelector('.reel-flight')).toBeNull()
    expect(screen.getByRole('button', { name: 'Validar pareja' })).toBeInTheDocument()
    expect(createEmpareja2SceneMock).toHaveBeenCalledTimes(1)
  })

  it('honors the selected time and smooth transition in the preview', () => {
    vi.useFakeTimers()
    const config = { storybook: true, assignment: sampleAssignment, onRevealComplete: vi.fn() }
    render(<Empareja2Stage {...baseProps} phase="playing" paused={false} reducedMotion={false} config={config} />)
    fireEvent.change(screen.getByLabelText('Duración de la ruleta'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Suave' }))
    fireEvent.click(screen.getByRole('button', { name: 'Toca o desliza' }))
    act(() => vi.advanceTimersByTime(3000))
    expect(screen.getByText('¡Os ha tocado!')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(1550))
    act(() => vi.advanceTimersByTime(850))
    const hero = document.querySelector<HTMLElement>('.reel-self')!
    hero.getBoundingClientRect = () => new DOMRect(50, 180, 230, 230)
    fireEvent.click(screen.getByRole('button', { name: 'Continuar con mi personaje' }))
    expect(config.onRevealComplete).toHaveBeenCalledTimes(1)
    expect(document.querySelector('.reel-flight')).toHaveAttribute('data-transition', 'glide')
  })

  it('removes the spin with reduced motion and skips completed games', () => {
    const config = { assignment: sampleAssignment, onRevealComplete: vi.fn() }
    const { rerender } = render(<Empareja2Stage {...baseProps} phase="playing" paused={false}
      reducedMotion config={config} />)
    fireEvent.click(screen.getByRole('button', { name: 'Girar ruleta' }))
    expect(screen.getByRole('heading', { name: 'Tú eres Mortadelo' })).toBeInTheDocument()
    rerender(<Empareja2Stage {...baseProps} phase="finished" paused={false} reducedMotion={false} config={config} />)
    expect(screen.getByRole('button', { name: 'Ampliar Mortadelo' })).toBeInTheDocument()
  })

  it('blocks the experience with no 2D fallback when WebGL fails or context is lost and retries cleanly', () => {
    let statusCallback: Empareja2SceneOptions['onStatus']
    createEmpareja2SceneMock.mockImplementationOnce((options: Empareja2SceneOptions) => {
      statusCallback = options.onStatus
      options.onStatus?.('ready')
      return sceneHandle
    })

    const onWebglStatusChange = vi.fn()
    render(
      <Empareja2Stage
        {...baseProps}
        phase="playing"
        paused={false}
        reducedMotion={false}
        config={{
          catalogPairs: samplePairs,
          assignment: sampleAssignment,
          onWebglStatusChange,
        }}
      />,
    )

    expect(onWebglStatusChange).toHaveBeenCalledWith('ready', undefined)

    // Simulate runtime webglcontextlost
    act(() => {
      statusCallback?.('lost', 'Context lost')
    })

    expect(onWebglStatusChange).toHaveBeenLastCalledWith('lost', 'Context lost')
    const blocker = screen.getByRole('alertdialog')
    expect(blocker).toHaveTextContent('Vista 3D interrumpida')
    // No 2D fallback buttons/inputs accessible behind local blocker
    expect(screen.queryByRole('button', { name: 'Validar pareja' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar 3D' }))
    expect(createEmpareja2SceneMock).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Validar pareja' })).toBeInTheDocument()
  })
})
