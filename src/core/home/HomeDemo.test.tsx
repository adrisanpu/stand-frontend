import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import HomeDemo from './HomeDemo'
import { createDemoScene } from './homeDemoScenes'

const scene = vi.hoisted(() => ({ start: vi.fn(), frame: vi.fn(() => true), dispose: vi.fn() }))
vi.mock('./homeDemoScenes', () => ({ createDemoScene: vi.fn(() => scene) }))

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  Object.defineProperty(document, 'hidden', { configurable: true, value: false })
})
afterEach(() => {
  cleanup()
  delete (document as { hidden?: boolean }).hidden
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('alternates actual prize names locally, survives identical refreshes and stops on tab exit', async () => {
  const prizes = [{ name: 'Entrada' }, { name: 'Camiseta' }]
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const storage = vi.spyOn(Storage.prototype, 'setItem')
  const view = render(<HomeDemo gameType="BASKET" data={{ prizes }} active />)
  await act(async () => { await vi.advanceTimersByTimeAsync(60) })
  expect(screen.getByText('Entrada')).toBeInTheDocument()
  view.rerender(<HomeDemo gameType="BASKET" data={{ prizes: structuredClone(prizes) }} active />)
  await act(async () => { await vi.advanceTimersByTimeAsync(3300) })
  expect(screen.getByText('Camiseta')).toBeInTheDocument()
  expect(createDemoScene).toHaveBeenCalledOnce()
  view.rerender(<HomeDemo gameType="BASKET" data={{ prizes }} active={false} />)
  await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
  expect(scene.start).toHaveBeenCalledTimes(2)
  expect(scene.dispose).toHaveBeenCalledOnce()
  expect(fetch).not.toHaveBeenCalled()
  expect(storage).not.toHaveBeenCalled()
})

it('shows only a sample result without stock and returns to artwork on graphics loss', async () => {
  const view = render(<HomeDemo gameType="T1MER" active />)
  await act(async () => { await vi.advanceTimersByTimeAsync(60) })
  expect(screen.getByText('Resultado de ejemplo')).toBeInTheDocument()
  expect(screen.queryByText(/premio/i)).toBeNull()
  act(() => view.container.querySelector('.home-demo-scene')!.dispatchEvent(new Event('webglcontextlost')))
  expect(scene.dispose).toHaveBeenCalledOnce()
  expect(view.container.querySelector('.home-demo-art')).not.toBeNull()
  expect(screen.queryByText('Resultado de ejemplo')).toBeNull()
})

it('does not start a scene under reduced motion or for collective games', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  const view = render(<HomeDemo gameType="BASKET" active />)
  expect(view.container.querySelector('.home-demo-scene')).toBeNull()
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  view.unmount()
  const collective = render(<HomeDemo gameType="EMPAREJA2" active />)
  expect(collective.container.querySelector('.home-demo')).toHaveAttribute('data-moving', 'true')
  expect(createDemoScene).not.toHaveBeenCalled()
})
