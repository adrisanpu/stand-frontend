import { useEffect } from 'react'
import { act, cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { GameStageProps } from '../gameRuntime/contract'
import HomeDefaultBackground, { homeDefaultImage } from './HomeDefaultBackground'
import HomeCanvas from './HomeCanvas'

const mocks = vi.hoisted(() => ({ stage: vi.fn(), dispose: vi.fn(), start: vi.fn(), createStack: vi.fn() }))
vi.mock('../gameRuntime/registry', async (importOriginal) => ({
  ...await importOriginal<typeof import('../gameRuntime/registry')>(),
  getGameModule: () => ({ StageComponent: FakeStage }),
}))
vi.mock('../../games/stack/stackScene', () => ({ createStackScene: mocks.createStack }))

function FakeStage(props: GameStageProps) {
  mocks.stage(props)
  useEffect(() => () => mocks.dispose(), [])
  return <canvas data-testid="stage" />
}

let hidden = false
let reduced = false
let motionChanged: (() => void) | undefined
beforeEach(() => {
  hidden = false
  reduced = false
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
  vi.stubGlobal('matchMedia', () => ({
    get matches() { return reduced },
    addEventListener: (_: string, handler: () => void) => { motionChanged = handler },
    removeEventListener: () => { motionChanged = undefined },
  }))
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  mocks.createStack.mockReturnValue({ start: mocks.start, dispose: mocks.dispose })
})
afterEach(() => {
  cleanup()
  delete (document as { hidden?: boolean }).hidden
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

it.each(['EMPAREJA2', 'T1MER', 'RULETA', 'LETRAS', 'IMPOSTOR', 'STACK', 'BASKET', 'DRIVE'])(
  'provides an original or existing static fallback for %s', type => {
    expect(homeDefaultImage(type)).toMatch(/^(data:image\/svg\+xml|\/games\/)/)
  },
)

it.each(['T1MER', 'RULETA', 'BASKET', 'DRIVE'])('mounts %s locked with no player or actions and falls back on error', type => {
  const { container } = render(<HomeDefaultBackground gameType={type} />)
  expect(container.querySelector('.home-default-background__image')).toBeInTheDocument()
  expect(mocks.stage).toHaveBeenCalledWith(expect.objectContaining({
    phase: 'overlay_locked', paused: false, player: null, config: {}, result: null,
    prizeOutcome: 'not_applicable',
  }))
  expect(mocks.stage.mock.lastCall![0].onStart).toBeUndefined()
  act(() => mocks.stage.mock.lastCall![0].onStageError(new Error('WebGL')))
  expect(container.querySelector('[data-testid="stage"]')).toBeNull()
  expect(container.querySelector('.home-default-background__image')).toBeInTheDocument()
  expect(mocks.dispose).toHaveBeenCalledOnce()
})

it('falls back to the image if a WebGL context is lost', () => {
  const { container } = render(<HomeDefaultBackground gameType="T1MER" />)
  act(() => container.querySelector('canvas')!.dispatchEvent(new Event('webglcontextlost')))
  expect(container.querySelector('canvas')).toBeNull()
  expect(container.querySelector('.home-default-background__image')).toBeInTheDocument()
})

it('unmounts the scene while hidden or motion is reduced, and disposes it on unmount', () => {
  const { container, unmount } = render(<HomeDefaultBackground gameType="DRIVE" />)
  hidden = true
  act(() => document.dispatchEvent(new Event('visibilitychange')))
  expect(container.querySelector('[data-testid="stage"]')).toBeNull()
  expect(mocks.dispose).toHaveBeenCalledTimes(1)
  hidden = false
  act(() => document.dispatchEvent(new Event('visibilitychange')))
  reduced = true
  act(() => motionChanged?.())
  expect(container.querySelector('[data-testid="stage"]')).toBeNull()
  expect(mocks.dispose).toHaveBeenCalledTimes(2)
  reduced = false
  act(() => motionChanged?.())
  expect(container.querySelector('[data-testid="stage"]')).toBeInTheDocument()
  unmount()
  expect(mocks.dispose).toHaveBeenCalledTimes(3)
})

it('starts only the local STACK scene and disposes it', async () => {
  const { unmount } = render(<HomeDefaultBackground gameType="STACK" />)
  await waitFor(() => expect(mocks.start).toHaveBeenCalledOnce())
  expect(mocks.createStack).toHaveBeenCalledOnce()
  unmount()
  expect(mocks.dispose).toHaveBeenCalledOnce()
})

it('falls back to the STACK image if scene creation fails', async () => {
  mocks.createStack.mockImplementationOnce(() => { throw new Error('WebGL') })
  const { container } = render(<HomeDefaultBackground gameType="STACK" />)
  await waitFor(() => expect(container.querySelector('canvas')).toBeNull())
  expect(container.querySelector('.home-default-background__image')).toBeInTheDocument()
  expect(mocks.start).not.toHaveBeenCalled()
})

it('preserves custom media and colors and restores defaults when they are removed', () => {
  const base = { background: null, items: [] }
  const props = { gameId: 'EVENT', gameName: 'Event', gameType: 'DRIVE', orientation: 'landscape' as const }
  const { container, rerender } = render(<HomeCanvas {...props} composition={base} />)
  expect(container.querySelector('.home-default-background')).toBeInTheDocument()
  rerender(<HomeCanvas {...props} composition={{ ...base, backgroundColor: '#123456' }} />)
  expect(container.querySelector('.home-default-background')).toBeNull()
  rerender(<HomeCanvas {...props} backgroundUrl="/custom.png" composition={{ ...base, background: { key: 'custom', type: 'image' } }} />)
  expect(container.querySelector('.home-default-background')).toBeNull()
  expect(container.querySelector('img[src="/custom.png"]')).toBeInTheDocument()
  rerender(<HomeCanvas {...props} composition={{ ...base, background: { key: 'missing', type: 'image' } }} />)
  expect(container.querySelector('.home-default-background')).toBeNull()
  rerender(<HomeCanvas {...props} composition={base} />)
  expect(container.querySelector('.home-default-background')).toBeInTheDocument()
})
