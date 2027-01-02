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

it('scales the phone interface to its layout size independently of canvas zoom', async () => {
  vi.mocked(publicApi.getEmpareja2Catalog).mockResolvedValue(page)
  vi.stubGlobal('Image', class { decode = async () => {} })
  let width = 360
  let height = 780
  const observers: ResizeObserverCallback[] = []
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => height)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 180, height: 390 } as DOMRect)
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: ResizeObserverCallback) { observers.push(callback) }
    observe() {}
    disconnect() {}
  })
  const view = render(<HomeDemo gameType="EMPAREJA2" gameId="ABC123" active />)
  await act(async () => { await vi.dynamicImportSettled() })
  const phone = view.container.querySelector('.home-empareja2-view') as HTMLElement
  expect(phone.style.transform).toContain('scale(1)')
  width = 180
  height = 390
  act(() => observers.forEach(callback => callback([], {} as ResizeObserver)))
  expect(phone.style.transform).toContain('scale(0.5)')
})

it('fits preplay and prize content within the phone and readjusts when content changes', async () => {
  vi.mocked(publicApi.getEmpareja2Catalog).mockResolvedValue(page)
  vi.stubGlobal('Image', class { decode = async () => {} })
  let contentHeight = 900
  const observers: ResizeObserverCallback[] = []
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('home-empareja2-fit') ? 300 : 360
  })
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('home-empareja2-fit') ? 600 : 780
  })
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(300)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => contentHeight)
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: ResizeObserverCallback) { observers.push(callback) }
    observe() {}
    disconnect() {}
  })
  const view = render(<HomeDemo gameType="EMPAREJA2" gameId="ABC123" active data={{
    prizeCatalog: { validation: { name: 'Camiseta', limit: null } },
  }} />)
  await act(async () => { await vi.dynamicImportSettled() })
  const content = () => view.container.querySelector('.home-empareja2-fit-content') as HTMLElement
  expect(content().style.transform).toContain('scale(0.6666666666666666)')
  contentHeight = 500
  act(() => observers.forEach(callback => callback([], {} as ResizeObserver)))
  expect(content().style.transform).toContain('scale(1)')
  contentHeight = 1200
  await act(async () => { await vi.advanceTimersByTimeAsync(15200) })
  expect(screen.getByText('¡Pareja válida!')).toBeInTheDocument()
  expect(content().style.transform).toContain('scale(0.5)')
})

it('replays preplay, four-second rotation, both zooms, validation and result with the same pair', async () => {
  vi.mocked(publicApi.getEmpareja2Catalog)
    .mockResolvedValueOnce(page)
    .mockResolvedValue({ ...page, pairs: [...page.pairs].reverse() })
  vi.stubGlobal('Image', class { decode = async () => {} })
  const view = render(<HomeDemo gameType="EMPAREJA2" gameId="ABC123" active />)
  await act(async () => { await vi.dynamicImportSettled() })
  expect(publicApi.getEmpareja2Catalog).toHaveBeenCalledWith('ABC123', { demo: 'home' })
  const current = () => cards.updateState.mock.lastCall![0]
  expect(screen.getByText('Jugar')).toBeInTheDocument()
  expect(view.container.querySelector('.home-empareja2-view')).toHaveAttribute('inert')
  const initialPair = vi.mocked(createEmpareja2Scene).mock.calls[0][0].initialState.catalogPairs[0]
  expect(initialPair.characters[0].name).toBe('A')
  await act(async () => { await vi.advanceTimersByTimeAsync(2200) })
  expect(screen.queryByText('Jugar')).toBeNull()
  await act(async () => { await vi.advanceTimersByTimeAsync(3999) })
  expect(current().assignment).toBeNull()
  expect(cards.updateState.mock.calls.slice(-5).map(([s]) => s.catalogPairs[0].characters[0].name))
    .toEqual(['A', 'C', 'E', 'G', 'I'])
  await act(async () => { await vi.advanceTimersByTimeAsync(1) })
  expect(current().assignment).toMatchObject({ yourCharacter: { name: 'A' }, partnerCharacter: { name: 'B' } })
  expect(screen.getByText('Tu código')).toBeInTheDocument()
  expect(screen.getByText('2714')).toBeInTheDocument()
  view.rerender(<HomeDemo gameType="EMPAREJA2" gameId="ABC123" active data={{}} />)
  await act(async () => { await vi.advanceTimersByTimeAsync(1450) })
  expect(current().focusedCard).toBe('self')
  expect(screen.getByText('Cerrar')).toBeInTheDocument()
  await act(async () => { await vi.advanceTimersByTimeAsync(2450) })
  expect(current().focusedCard).toBe('partner')
  await act(async () => { await vi.advanceTimersByTimeAsync(2100) })
  expect(screen.getByDisplayValue('4')).toBeInTheDocument()
  await act(async () => { await vi.advanceTimersByTimeAsync(1500) })
  expect(screen.getByDisplayValue('4826')).toBeInTheDocument()
  await act(async () => { await vi.advanceTimersByTimeAsync(500) })
  expect(screen.getByText('Validando...')).toBeInTheDocument()
  await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
  expect(screen.getByText('¡Pareja válida!')).toBeInTheDocument()
  expect(screen.queryByText('Tu código')).toBeNull()
  await act(async () => { await vi.advanceTimersByTimeAsync(4000) })
  expect(current().assignment).toBeNull()
  expect(screen.queryByText('¡Pareja válida!')).toBeNull()
  expect(screen.getByText('Jugar')).toBeInTheDocument()
  expect(view.container.querySelector('.home-demo-result')).toBeNull()
  await act(async () => { await vi.advanceTimersByTimeAsync(25800) })
  expect(publicApi.getEmpareja2Catalog).toHaveBeenCalledTimes(2)
  expect(createEmpareja2Scene).toHaveBeenCalledOnce()
  expect(current().assignment?.yourCharacter.name).toBe('A')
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
  await act(async () => { await vi.advanceTimersByTimeAsync(1800) })
  expect(cards.updateState).toHaveBeenCalledOnce()
  view.unmount()
})

it('shows the configured Instagram prize without creating a claim or link', async () => {
  vi.mocked(publicApi.getEmpareja2Catalog).mockResolvedValue(page)
  vi.stubGlobal('Image', class { decode = async () => {} })
  const view = render(<HomeDemo gameType="EMPAREJA2" gameId="ABC123" active data={{
    prizeCatalog: { validation: { name: 'Camiseta', limit: 0, deliveryChannel: 'instagram' } },
  }} />)
  await act(async () => { await vi.dynamicImportSettled(); await vi.advanceTimersByTimeAsync(15200) })
  expect(screen.getByText('¡Pareja válida!')).toBeInTheDocument()
  expect(screen.getByText('Camiseta')).toBeInTheDocument()
  expect(screen.getByText('Reclamar premio').tagName).toBe('DIV')
  expect(screen.getByText('Demostración · premio no reclamable')).toBeInTheDocument()
  expect(view.container.querySelector('a')).toBeNull()
  expect(publicApi.getEmpareja2Catalog).toHaveBeenCalledOnce()
})

it.each([
  ['automatic', { play: true, email: false }, false],
  ['Instagram', { play: false, email: false, instagram: true }, true],
])('shows a configured %s raffle alongside the prize without enrolling', async (_mode, notification, instagram) => {
  vi.mocked(publicApi.getEmpareja2Catalog).mockResolvedValue(page)
  vi.stubGlobal('Image', class { decode = async () => {} })
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const view = render(<HomeDemo gameType="EMPAREJA2" gameId="ABC123" active data={{
    prizeCatalog: { validation: { name: 'Camiseta', limit: 0 }, raffle: { name: 'Viaje', limit: 0 } },
    prizeNotification: notification,
  }} />)
  await act(async () => { await vi.dynamicImportSettled(); await vi.advanceTimersByTimeAsync(15200) })
  expect(screen.getByText('Camiseta')).toBeInTheDocument()
  expect(screen.getByText('Viaje')).toBeInTheDocument()
  expect(screen.getByText('Sorteo')).toBeInTheDocument()
  expect(screen.getByText('Demostración · sin reclamación ni inscripción real')).toBeInTheDocument()
  expect(screen.queryByText('Participar sorteo') !== null).toBe(instagram)
  expect(view.container.querySelector('a')).toBeNull()
  expect(fetch).not.toHaveBeenCalled()
})

it('shows a raffle without a validation prize and hides it when not configured', async () => {
  vi.mocked(publicApi.getEmpareja2Catalog).mockResolvedValue(page)
  vi.stubGlobal('Image', class { decode = async () => {} })
  const view = render(<HomeDemo gameType="EMPAREJA2" gameId="ABC123" active data={{
    prizeCatalog: { raffle: { name: 'Viaje', limit: null } },
  }} />)
  await act(async () => { await vi.dynamicImportSettled(); await vi.advanceTimersByTimeAsync(15200) })
  expect(screen.getByText('Viaje')).toBeInTheDocument()
  expect(screen.queryByText('Tu premio')).toBeNull()
  view.unmount()
  render(<HomeDemo gameType="EMPAREJA2" gameId="ABC123" active />)
  await act(async () => { await vi.dynamicImportSettled(); await vi.advanceTimersByTimeAsync(15200) })
  expect(screen.queryByText('Sorteo')).toBeNull()
})

it('shows a locally generated non-redeemable QR and keeps the configured prize across refreshes', async () => {
  vi.mocked(publicApi.getEmpareja2Catalog).mockResolvedValue(page)
  vi.stubGlobal('Image', class { decode = async () => {} })
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const view = render(<HomeDemo gameType="EMPAREJA2" gameId="ABC123" active data={{
    prizeCatalog: { validation: { name: 'Camiseta', limit: 0 } },
    prizeNotification: { play: true, email: false },
  }} />)
  await act(async () => { await vi.dynamicImportSettled(); await vi.advanceTimersByTimeAsync(15200) })
  expect(screen.getByAltText('QR de demostración no válido')).toHaveAttribute('src', expect.stringMatching(/^data:image\//))
  view.rerender(<HomeDemo gameType="EMPAREJA2" gameId="ABC123" active data={{
    prizeCatalog: { validation: { name: 'Otro premio', limit: 4 } },
    prizeNotification: { play: false, email: false, instagram: true },
  }} />)
  await act(async () => { await vi.advanceTimersByTimeAsync(19200) })
  expect(screen.getByText('Camiseta')).toBeInTheDocument()
  expect(screen.getByAltText('QR de demostración no válido')).toBeInTheDocument()
  expect(fetch).not.toHaveBeenCalled()
})

it('shows the actual email-only delivery message instead of a QR', async () => {
  vi.mocked(publicApi.getEmpareja2Catalog).mockResolvedValue(page)
  vi.stubGlobal('Image', class { decode = async () => {} })
  render(<HomeDemo gameType="EMPAREJA2" gameId="ABC123" active data={{
    prizeCatalog: { validation: { name: 'Entrada', limit: null } },
    prizeNotification: { play: false, email: true },
  }} />)
  await act(async () => { await vi.dynamicImportSettled(); await vi.advanceTimersByTimeAsync(15200) })
  expect(screen.getByText(/Te enviamos el QR de tu premio por email/)).toBeInTheDocument()
  expect(screen.queryByAltText('QR de demostración no válido')).toBeNull()
})

it('clears the simulated interface and restores artwork on graphics loss', async () => {
  vi.mocked(publicApi.getEmpareja2Catalog).mockResolvedValue(page)
  vi.stubGlobal('Image', class { decode = async () => {} })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const view = render(<HomeDemo gameType="EMPAREJA2" gameId="ABC123" active />)
  await act(async () => { await vi.dynamicImportSettled(); await vi.advanceTimersByTimeAsync(1000) })
  expect(screen.getByText('Tu código')).toBeInTheDocument()
  act(() => vi.mocked(createEmpareja2Scene).mock.calls[0][0].onStatus('lost', 'context lost'))
  expect(screen.queryByText('Tu código')).toBeNull()
  expect(view.container.querySelector('.home-demo-scene canvas')).toBeNull()
  expect(view.container.querySelector('.home-demo-art')).not.toBeNull()
  expect(vi.getTimerCount()).toBe(0)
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
