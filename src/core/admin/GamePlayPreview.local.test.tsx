import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../api/api'
import { publicApi } from '../../api/publicApi'
import { DEFAULT_STACK_CONFIG, type StackEngine } from '../../games/stack/stackLogic'
import { DEFAULT_RULETA_CONFIG } from '../../games/ruleta/ruletaLogic'
import GamePlayPreview from './GamePlayPreview'
import { previewConfigurationError } from './PlayableGamePreview'
import { getGameForm } from '../../api/gameForms'

vi.mock('../../api/gameForms', () => ({ getGameForm: vi.fn() }))

const scenes = vi.hoisted(() => ({ dispose: vi.fn(), fail: false }))
const basketScenes = vi.hoisted(() => ({ dispose: vi.fn() }))
const ruletaScenes = vi.hoisted(() => ({ dispose: vi.fn(), complete: null as null | (() => void) }))
const empareja2Scenes = vi.hoisted(() => ({ dispose: vi.fn() }))
const letrasScenes = vi.hoisted(() => ({ dispose: vi.fn() }))
const impostorScenes = vi.hoisted(() => ({ dispose: vi.fn() }))
let allowCatalogRead = false
vi.mock('../../games/stack/stackScene', async () => {
  const { StackEngine: Engine } = await import('../../games/stack/stackLogic')
  return {
    createStackScene: (_canvas: HTMLCanvasElement, options: {
      config: typeof DEFAULT_STACK_CONFIG; onUpdate: (value: StackEngine['snapshot']) => void
    }) => {
      if (scenes.fail) throw new Error('WebGL unavailable')
      const engine = new Engine(options.config)
      return {
        start: () => { engine.start(); options.onUpdate(engine.snapshot) },
        place: () => { engine.place(); options.onUpdate(engine.snapshot) },
        dispose: scenes.dispose,
      }
    },
  }
})
vi.mock('../../games/basket/basketScene', () => ({
  BasketSceneController: class {
    constructor(_canvas: HTMLCanvasElement) {}
    setElapsedMs(_elapsed: number) {}
    setActiveShot(_shot: unknown, _elapsed: number) {}
    clearShot() {}
    dispose() { basketScenes.dispose() }
  },
}))
vi.mock('../../games/ruleta/ruletaScene', () => ({
  createRuletaScene: (_canvas: HTMLCanvasElement, options: {
    onStatus?: (status: 'ready' | 'lost') => void
    onComplete?: () => void
  }) => {
    options.onStatus?.('ready')
    return {
      spin: vi.fn(() => {
        ruletaScenes.complete = () => options.onComplete?.()
      }),
      showResult: vi.fn(),
      setDragOffset: vi.fn(),
      reset: vi.fn(),
      dispose: ruletaScenes.dispose,
    }
  },
}))
vi.mock('../../games/empareja2/empareja2Scene', () => ({
  createEmpareja2Scene: (options: {
    onStatus?: (status: 'ready' | 'lost' | 'unavailable', reason?: string) => void
  }) => {
    options.onStatus?.('ready')
    return {
      updateState: vi.fn(),
      dispose: empareja2Scenes.dispose,
    }
  },
}))
vi.mock('../../games/letras/letrasScene', () => ({
  createLetrasScene: (options: {
    onStatus?: (status: 'ready' | 'lost' | 'unavailable', reason?: string) => void
  }) => {
    options.onStatus?.('ready')
    return {
      updateState: vi.fn(),
      dispose: letrasScenes.dispose,
    }
  },
}))
vi.mock('../../games/impostor/impostorScene', () => ({
  createImpostorScene: (options: {
    onStatus?: (status: 'ready' | 'lost' | 'unavailable', reason?: string) => void
  }) => {
    options.onStatus?.('ready')
    return {
      updateState: vi.fn(),
      dispose: impostorScenes.dispose,
    }
  },
}))

describe('isolated playable previews', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    allowCatalogRead = false
    scenes.fail = false
    scenes.dispose.mockClear()
    vi.mocked(getGameForm).mockReset()
    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
    for (const key of Object.keys(publicApi)) {
      if (typeof publicApi[key as keyof typeof publicApi] === 'function') vi.spyOn(publicApi, key as keyof typeof publicApi)
    }
    vi.spyOn(api, 'put')
    vi.spyOn(api, 'post')
    vi.spyOn(api, 'get')
    vi.spyOn(Storage.prototype, 'setItem')
  })
  afterEach(() => {
    cleanup()
    expect(api.put).not.toHaveBeenCalled()
    expect(api.post).not.toHaveBeenCalled()
    if (!allowCatalogRead) expect(api.get).not.toHaveBeenCalled()
    for (const method of Object.values(publicApi)) if (typeof method === 'function') expect(method).not.toHaveBeenCalled()
    expect(Storage.prototype.setItem).not.toHaveBeenCalled()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })
  const reset = () => fireEvent.click(screen.getByRole('button', { name: 'Reiniciar prueba' }))

  it('keeps the existing Home caller inert without settings', () => {
    render(<GamePlayPreview gameType="T1MER" />)
    expect(screen.getByRole('button')).toBeDisabled()
    expect(screen.getByRole('timer')).toHaveTextContent('00:00.0')
    expect(screen.queryByRole('button', { name: 'Reiniciar prueba' })).not.toBeInTheDocument()
  })

  it('renders the trial inside the participant phone shell with the event look', () => {
    render(<GamePlayPreview gameType="T1MER" settings={{}} frame={{
      appearance: { themeMode: 'light', colors: { primary: '#123456', accent: '#654321' } },
      logoUrl: '/event-logo.png', bannerUrl: '/event-banner.png',
    }} />)
    const phone = screen.getByRole('group', { name: 'Vista en el móvil del participante' })
    expect(phone).toHaveAttribute('data-participant-theme', 'light')
    expect(phone).toHaveStyle('--color-primary: #9CA3AF')
    expect(phone.querySelector('.overlay-game-host--contained')).not.toBeNull()
    expect(phone).toContainElement(screen.getByRole('button', { name: 'Empezar' }))
    const reset = screen.getByRole('button', { name: 'Reiniciar prueba' })
    expect(reset.querySelector('svg')).toBeInTheDocument()
    expect(phone).not.toContainElement(reset)

  })

  it('keeps the relocated reset control functional', () => {
    const controls = document.createElement('div')
    document.body.appendChild(controls)
    const view = render(<GamePlayPreview gameType="T1MER" settings={{}} controlsTarget={controls} />)
    expect(controls).toContainElement(screen.getByRole('button', { name: 'Reiniciar prueba' }))
    fireEvent.click(screen.getByRole('button', { name: 'Empezar' }))
    act(() => vi.advanceTimersByTime(1000))
    reset()
    expect(screen.getByRole('timer')).toHaveTextContent('00:00.0')
    expect(screen.getByRole('button', { name: 'Empezar' })).toBeEnabled()
    view.unmount()
    controls.remove()
  })

  it('plays T1MER with the real target, hidden clock and local result; resets', () => {
    render(<GamePlayPreview gameType="T1MER" settings={{}} />)
    expect(screen.getByRole('timer')).toHaveTextContent('00:00.0')
    fireEvent.click(screen.getByRole('button', { name: 'Empezar' }))
    act(() => vi.advanceTimersByTime(4990))
    expect(screen.getByRole('timer')).not.toHaveTextContent('??:??.?')
    act(() => vi.advanceTimersByTime(1010))
    expect(screen.getByRole('timer')).toHaveTextContent('??:??.?')
    expect(screen.getByRole('timer')).toHaveClass('t1mer-clock__digits--counting')
    act(() => vi.advanceTimersByTime(4000))
    fireEvent.click(screen.getByRole('button', { name: 'Detener' }))
    expect(screen.getByRole('timer')).not.toHaveClass('t1mer-clock__digits--counting')
    expect(screen.getByText(/Resultado simulado: 10.000 s/)).toHaveTextContent('Diferencia: 0.000 s')
    reset()
    expect(screen.getByRole('timer')).toHaveTextContent('00:00.0')
    expect(screen.getByRole('button', { name: 'Empezar' })).toBeEnabled()
  })

  it('runs STACK through its real engine/scene controller and disposes on reset and exit', () => {
    const view = render(<GamePlayPreview gameType="STACK" settings={DEFAULT_STACK_CONFIG} />)
    view.rerender(<GamePlayPreview gameType="STACK" settings={{ ...DEFAULT_STACK_CONFIG }} />)
    expect(scenes.dispose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Empezar' }))
    fireEvent.click(screen.getByRole('button', { name: /Colocar/i }))
    expect(screen.getByText('Resultado simulado: 0 bloques')).toBeInTheDocument()
    reset()
    expect(scenes.dispose).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: 'Empezar' })).toBeEnabled()
    view.unmount()
    expect(scenes.dispose).toHaveBeenCalledTimes(2)
  })

  it.each([{}, undefined])('runs the local BASKET preview with settings %j and disposes its scene', settings => {
    vi.spyOn(performance, 'now').mockImplementation(() => Date.now())
    const gameStyle = settings ? { scenario: 'arena', assets: 'ball-hoop' } : undefined
    const view = render(<GamePlayPreview gameType="BASKET" settings={settings} frame={{ gameStyle }} />)
    const host = view.container.querySelector<HTMLElement>('.overlay-game-host')
    expect(host).toHaveAttribute('data-scenario', 'arena')
    expect(host).toHaveAttribute('data-assets', 'ball-hoop')
    expect(host?.style.getPropertyValue('--game-backdrop')).toContain('/games/basket/basket-backdrop.webp')
    expect(previewConfigurationError('BASKET', {})).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'EMPEZAR' }))
    act(() => vi.advanceTimersByTime(32_100))
    expect(screen.getByText(/Resultado simulado: 0 canastas/)).toBeInTheDocument()
    expect(screen.getByText('Prueba local, sin ranking ni premios.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Premio' })).toBeInTheDocument()
    reset()
    expect(basketScenes.dispose).toHaveBeenCalledOnce()
    view.unmount()
    expect(basketScenes.dispose).toHaveBeenCalledTimes(2)
  })

  it('spins the actual RULETA segments locally via RuletaStage, reports simulation, and resets without API calls', async () => {
    ruletaScenes.dispose.mockClear()
    ruletaScenes.complete = null
    const view = render(<GamePlayPreview gameType="RULETA" settings={DEFAULT_RULETA_CONFIG} />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Girar ruleta' }))
    })
    expect(ruletaScenes.complete).not.toBeNull()
    act(() => { ruletaScenes.complete?.() })
    expect(screen.getByText(/Resultado simulado:/)).toHaveTextContent('No se reserva ni entrega ningún premio.')
    reset()
    expect(screen.getByRole('button', { name: 'Girar ruleta' })).toBeEnabled()
    expect(ruletaScenes.dispose).toHaveBeenCalled()
    view.unmount()
  })

  it('validates EMPAREJA2 with a simulated partner, not another player; resets', () => {
    render(<GamePlayPreview gameType="EMPAREJA2" settings={{ numPairs: 4 }} />)
    fireEvent.change(screen.getByLabelText('Código de tu pareja'), { target: { value: '1002' } })
    fireEvent.click(screen.getByRole('button', { name: 'Validar pareja' }))
    expect(screen.getByRole('alert')).toHaveTextContent('no es el de tu pareja')
    fireEvent.change(screen.getByLabelText('Código de tu pareja'), { target: { value: '1001' } })
    fireEvent.click(screen.getByRole('button', { name: 'Validar pareja' }))
    expect(screen.getByText(/¡Pareja validada!/)).toBeInTheDocument()
    reset()
    expect(screen.getByLabelText('Código de tu pareja')).toHaveValue('')
  })

  it('plays the La Mancha encounter on a match and allows replay and direct preview', () => {
    const { container } = render(<GamePlayPreview gameType="EMPAREJA2" settings={{
      storybook: true, numPairs: 1, catalogPairs: [{ characters: [
        { name: 'Don Quijote', imageUrl: 'blob:a' }, { name: 'Sancho Panza', imageUrl: 'blob:b' },
      ] }],
    }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Saltar ruleta' }))
    const validate = (value: string) => {
      fireEvent.change(screen.getByLabelText('Código de tu pareja'), { target: { value } })
      fireEvent.click(screen.getByRole('button', { name: 'Validar pareja' }))
    }
    validate('1002')
    expect(screen.getByRole('alert')).toHaveTextContent('no es el de tu pareja')
    expect(container.querySelector('video')).toBeNull()
    validate('1001')
    expect(screen.getByRole('heading', { name: '¡Pareja encontrada!' })).toBeInTheDocument()
    const first = container.querySelector('.encounter-video')
    expect(first).toHaveAttribute('src', '/games/empareja2/mancha.mp4')
    expect(first).not.toHaveAttribute('controls')
    expect(first).toHaveAttribute('playsinline')
    expect(screen.getByRole('dialog', { name: 'Encuentro' })).toContainElement(first as HTMLElement)
    fireEvent.click(screen.getByRole('button', { name: /Repetir encuentro/ }))
    expect(container.querySelector('.encounter-video')).not.toBe(first)
    fireEvent.click(screen.getByRole('button', { name: 'Volver a jugar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Saltar ruleta' }))
    expect(screen.getByLabelText('Código de tu pareja')).toHaveValue('')
    fireEvent.click(screen.getByRole('button', { name: 'Repetir ruleta' }))
    expect(screen.getByRole('button', { name: 'Estela' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Saltar ruleta' }))
    fireEvent.click(screen.getByRole('button', { name: 'Ver encuentro' }))
    expect(container.querySelector('.encounter-video')).toBeInTheDocument()
    fireEvent.error(container.querySelector('video')!)
    expect(screen.getByText('No se pudo cargar el vídeo')).toBeInTheDocument()
  })

  it('uses the selected event catalog pairs in the EMPAREJA2 preview animation', async () => {
    allowCatalogRead = true
    vi.mocked(api.get).mockResolvedValueOnce({
      ok: true,
      pairs: [{ id: 'pair-1', characters: [{ name: 'Ana', imageUrl: null }, { name: 'Luis', imageUrl: null }] }],
    })
    render(<GamePlayPreview gameType="EMPAREJA2" gameId="SELECTED"
      settings={{ numPairs: 1, selectedPairIds: ['pair-1'] }} />)
    await act(async () => { await Promise.resolve(); await Promise.resolve() })
    expect(api.get).toHaveBeenCalledWith('/v2/events/SELECTED/catalog?includePrivate=true')
    expect(screen.getByRole('combobox', { name: 'Pareja de prueba' })).toHaveValue('pair-1')
    expect(screen.getByRole('button', { name: 'Girar ruleta' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Saltar ruleta' }))
    expect(screen.getByRole('button', { name: 'Ampliar Ana' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ampliar Luis' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Simular encuentro' }))
    expect(screen.queryByRole('dialog', { name: 'Encuentro' })).toBeNull()
    const ticket = screen.getByLabelText('Rasca de premios')
    expect(ticket).toHaveAttribute('data-turning', 'true')
    expect(screen.queryByRole('button', { name: 'Ver resultado sin rascar' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Saltar animación/ }))
    expect(screen.getByLabelText('Rasca de premios')).toBe(ticket)
    fireEvent.click(screen.getByRole('button', { name: 'Ver resultado sin rascar' }))
    expect(screen.getByText('Simulación sin premio real')).toBeInTheDocument()
  })

  it('collects repeated letters from different local players in the real LETRAS stage; resets', async () => {
    render(<GamePlayPreview gameType="LETRAS" settings={{ objectiveWord: 'AA' }} />)
    fireEvent.click(screen.getByRole('button', { name: /Tú: A · 1001/ }))
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: /J2: A · 1002/ }))
    await act(async () => {})
    expect(screen.getByText(/Palabra completada/)).toBeInTheDocument()
    reset()
    expect(screen.getByLabelText(/Código de cromo/i)).toBeInTheDocument()
  })

  it('plays an IMPOSTOR local round with the configured word/player count, dossier privacy, votes, next round and resets', () => {
    render(<GamePlayPreview gameType="IMPOSTOR" settings={{ words: ['Conferencia'], maxPlayers: 3 }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Empezar ronda' }))
    expect(screen.queryByText('Conferencia')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir expediente' }))
    expect(screen.getByText('Conferencia')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar expediente' }))
    expect(screen.queryByText('Conferencia')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'He dicho mi palabra' }))
    fireEvent.click(screen.getByRole('button', { name: 'Simular siguiente jugador' }))
    fireEvent.click(screen.getByRole('button', { name: 'Simular siguiente jugador' }))
    fireEvent.click(screen.getByRole('button', { name: 'Señalar al impostor' }))
    expect(screen.getAllByText('Ganan los jugadores').length).toBeGreaterThanOrEqual(1)
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente ronda' }))
    expect(screen.queryByText('Ganan los jugadores')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Abrir expediente' })).toBeInTheDocument()
    reset()
    expect(screen.getByRole('button', { name: 'Empezar ronda' })).toBeInTheDocument()
  })

  it('restarts on unsaved rule changes and rejects invalid rules without silently using defaults', () => {
    const view = render(<GamePlayPreview gameType="LETRAS" settings={{ objectiveWord: 'ABC' }} />)
    view.rerender(<GamePlayPreview gameType="LETRAS" settings={{ objectiveWord: 'XYZ' }} />)
    expect(screen.getByText(/La configuración ha cambiado/)).toBeInTheDocument()
    expect(view.container.querySelector('[data-letras-word="XYZ"]')).not.toBeNull()
    view.rerender(<GamePlayPreview gameType="LETRAS" settings={{ objectiveWord: '' }} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Revisa la palabra')
    expect(screen.queryByLabelText(/Código de cromo/i)).not.toBeInTheDocument()
  })

  it('unmounts timers and scenes when leaving the browser tab and restarts on return', () => {
    const view = render(<GamePlayPreview gameType="T1MER" settings={{}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Empezar' }))
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    fireEvent(document, new Event('visibilitychange'))
    expect(vi.getTimerCount()).toBe(0)
    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
    fireEvent(document, new Event('visibilitychange'))
    expect(screen.getByRole('button', { name: 'Empezar' })).toBeInTheDocument()
    view.rerender(<GamePlayPreview gameType="STACK" settings={DEFAULT_STACK_CONFIG} />)
    fireEvent(window, new Event('pagehide'))
    expect(scenes.dispose).toHaveBeenCalledOnce()
  })

  it.each([
    ['STACK', {}], ['RULETA', { panels: [] }], ['LETRAS', { objectiveWord: '' }],
    ['IMPOSTOR', { maxPlayers: 2, words: [] }], ['EMPAREJA2', { numPairs: -1 }],
  ])('rejects invalid %s mechanics', (type, settings) => {
    expect(previewConfigurationError(type as string, settings as Record<string, unknown>)).toBeTruthy()
  })
})
