import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import HomeDemo from './HomeDemo'
import { createDemoScene } from './homeDemoScenes'
import { publicApi } from '../../api/publicApi'
import { createEmpareja2Scene, type Empareja2SceneState } from '../../games/empareja2/empareja2Scene'

const cards = vi.hoisted(() => ({ updateState: vi.fn<[Empareja2SceneState], void>(), dispose: vi.fn() }))
vi.mock('../../games/empareja2/empareja2Scene', () => ({ createEmpareja2Scene: vi.fn(() => cards) }))
vi.mock('../../api/publicApi', () => ({ publicApi: { getEmpareja2Catalog: vi.fn() } }))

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
  expect(screen.getByText('¡Has ganado!')).toBeInTheDocument()
  expect(screen.queryByText(/demostración|ejemplo/i)).toBeNull()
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

it('celebrates the challenge without announcing a prize when out of stock and restores artwork on graphics loss', async () => {
  const view = render(<HomeDemo gameType="T1MER" active />)
  await act(async () => { await vi.advanceTimersByTimeAsync(60) })
  expect(screen.getByText('¡Reto superado!')).toBeInTheDocument()
  expect(screen.queryByText(/premio|has ganado|ejemplo/i)).toBeNull()
  act(() => view.container.querySelector('.home-demo-scene')!.dispatchEvent(new Event('webglcontextlost')))
  expect(scene.dispose).toHaveBeenCalledOnce()
  expect(view.container.querySelector('.home-demo-art')).not.toBeNull()
  expect(screen.queryByText('¡Reto superado!')).toBeNull()
})

it('does not load cards under reduced motion and keeps artwork for other collective games', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  const view = render(<HomeDemo gameType="EMPAREJA2" gameId="ABC123" active />)
  expect(view.container.querySelector('.home-demo-scene')).toBeNull()
  expect(publicApi.getEmpareja2Catalog).not.toHaveBeenCalled()
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  view.unmount()
  const collective = render(<HomeDemo gameType="IMPOSTOR" active />)
  expect(collective.container.querySelector('.home-demo')).toHaveAttribute('data-moving', 'true')
  expect(createDemoScene).not.toHaveBeenCalled()
})

const page = {
  ok: true, demo: 'home' as const, total: 5, offset: 0, limit: 6, hasMore: false, expiresIn: 60,
  pairs: [['A', 'B'], ['C', 'D'], ['E', 'F'], ['G', 'H'], ['I', 'J']]
    .map(names => ({ characters: names.map(name => ({ name, imageUrl: `${name}.png` })) })),
}

it('cycles for three seconds, assigns, zooms both cards and loops without a prize', async () => {
  vi.mocked(publicApi.getEmpareja2Catalog).mockResolvedValue(page)
  vi.stubGlobal('Image', class { decode = async () => {} })
  const view = render(<HomeDemo gameType="EMPAREJA2" gameId="ABC123" active />)
  await act(async () => { await vi.dynamicImportSettled() })
  expect(publicApi.getEmpareja2Catalog).toHaveBeenCalledWith('ABC123', { demo: 'home' })
  const current = () => cards.updateState.mock.lastCall![0]
  await act(async () => { await vi.advanceTimersByTimeAsync(2999) })
  expect(cards.updateState.mock.calls.map(([s]) => s.catalogPairs[0].characters[0].name)).toEqual(['C', 'E', 'G', 'I'])
  const initialPair = vi.mocked(createEmpareja2Scene).mock.calls[0][0].initialState.catalogPairs[0]
  expect([initialPair.characters[0].name, ...cards.updateState.mock.calls.map(([s]) => s.catalogPairs[0].characters[0].name)])
    .toEqual(['A', 'C', 'E', 'G', 'I'])
  expect(current().assignment).toBeNull()
  await act(async () => { await vi.advanceTimersByTimeAsync(1) })
  expect(current().assignment).toMatchObject({ yourCharacter: { name: 'A' }, partnerCharacter: { name: 'B' } })
  view.rerender(<HomeDemo gameType="EMPAREJA2" gameId="ABC123" active data={{}} />)
  await act(async () => { await vi.advanceTimersByTimeAsync(6250) })
  expect(cards.updateState.mock.calls.slice(5).map(([s]) => s.focusedCard)).toEqual(['self', null, 'partner', null, null])
  expect(current().assignment).toBeNull()
  expect(view.container.querySelector('.home-demo-result')).toBeNull()
  await act(async () => { await vi.advanceTimersByTimeAsync(36000) })
  expect(publicApi.getEmpareja2Catalog).toHaveBeenCalledTimes(2)
  expect(createEmpareja2Scene).toHaveBeenCalledOnce()
  view.unmount()
  expect(cards.dispose).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})

it('keeps animating when a demo thumbnail cannot be decoded', async () => {
  vi.mocked(publicApi.getEmpareja2Catalog).mockResolvedValue(page)
  vi.stubGlobal('Image', class {
    src = ''
    decode = async () => {
      if (this.src === 'A.png') throw new Error('Image decode failed')
    }
  })
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const view = render(<HomeDemo gameType="EMPAREJA2" gameId="ABC123" active />)
  await act(async () => { await vi.dynamicImportSettled() })
  expect(warning).toHaveBeenCalledWith('EMPAREJA2 home demo thumbnail unavailable for A')
  expect(createEmpareja2Scene).toHaveBeenCalledOnce()
  expect(vi.mocked(createEmpareja2Scene).mock.calls[0][0].demoImages?.size).toBe(9)
  await act(async () => { await vi.advanceTimersByTimeAsync(600) })
  expect(cards.updateState).toHaveBeenCalledOnce()
  view.unmount()
})

it('keeps artwork if the server returns a regular event catalog instead of demo pairs', async () => {
  vi.mocked(publicApi.getEmpareja2Catalog).mockResolvedValue({ ...page, demo: undefined })
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const view = render(<HomeDemo gameType="EMPAREJA2" gameId="ABC123" active />)
  await act(async () => { await vi.dynamicImportSettled() })
  expect(error).toHaveBeenCalled()
  expect(createEmpareja2Scene).not.toHaveBeenCalled()
  expect(view.container.querySelector('.home-demo-art')).not.toBeNull()
})

it('keeps artwork when the home demo catalog has fewer than five pairs', async () => {
  vi.mocked(publicApi.getEmpareja2Catalog).mockResolvedValue({ ...page, pairs: page.pairs.slice(0, 4) })
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const view = render(<HomeDemo gameType="EMPAREJA2" gameId="ABC123" active />)
  await act(async () => { await vi.dynamicImportSettled() })
  expect(error).toHaveBeenCalled()
  expect(createEmpareja2Scene).not.toHaveBeenCalled()
  expect(view.container.querySelector('.home-demo-art')).not.toBeNull()
})
