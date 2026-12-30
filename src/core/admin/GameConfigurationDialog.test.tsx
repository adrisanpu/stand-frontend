import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { api } from '../../api/api'
import { DEFAULT_STACK_CONFIG } from '../../games/stack/stackLogic'
import type { StackPrizeSettingsResponse } from '../../api/stackPrizes'
import type { OperatorGameConfiguration } from '../../api/operatorGames'
import GameConfigurationDialog from './GameConfigurationDialog'
import type { GameFormResponse } from '../formConfig'
import { initialHomeCanvas } from '../home/canvasModel'

vi.mock('../../api/api', () => ({ api: { get: vi.fn(), patch: vi.fn(), put: vi.fn(), post: vi.fn() } }))
vi.mock('../../api/kivlyApi', () => ({ kivlyApi: { getAccountConnection: async () => ({ connected: false, locationId: null, locations: [] }) } }))
const userPlan = vi.hoisted(() => ({ plan: 'event' }))
const thumbnailJobs = vi.hoisted(() => ({ start: vi.fn() }))
vi.mock('../../auth/useCurrentUser', () => ({
  useCurrentUser: () => ({ plan: userPlan.plan, loading: false, user: { empareja2StylesEnabled: true } }),
}))
vi.mock('./EventThumbnailJob', async () => {
  const { useEffect, useRef } = await import('react')
  function ThumbnailJobMock({ gameId, force, onComplete }: {
    gameId: string; force?: boolean; onComplete: (image: null) => void
  }) {
    const callback = useRef(onComplete)
    callback.current = onComplete
    useEffect(() => {
      thumbnailJobs.start(gameId, force)
      callback.current(null)
    }, [gameId, force])
    return null
  }
  return {
    default: ThumbnailJobMock,
  }
})
vi.mock('../../games/stack/BlockPreview', () => ({ default: () => <div /> }))
vi.mock('./GamePlayPreview', () => ({
  default: ({ frame }: { frame?: { visualScenario?: { url: string }; visualAssets?: { card?: { url: string } } } }) => (
    <p data-preview-scene={frame?.visualScenario?.url} data-preview-elements={frame?.visualAssets?.card?.url}>Local trial</p>
  ),
}))
let snapshot: OperatorGameConfiguration
let prizes: StackPrizeSettingsResponse
beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  userPlan.plan = 'event'
  snapshot = {
    ok: true, configRevision: 4, game: { gameId: 'SELECTED', gameName: 'Selected event', gameType: 'STACK', isActive: true, lifecycleState: 'active',
      type: { STACK: { ...DEFAULT_STACK_CONFIG } } },
    configuration: { ...DEFAULT_STACK_CONFIG }, rewardConditionsRevision: 'native-revision',
  }
  prizes = {
    globalInventory: null,
    ok: true, state: 'open', enabled: true, programRevision: 'original-revision', awards: [], allocations: [], pendingPlayers: [], inventory: [],
    program: { version: 3, storefrontUrl: '', catalog: [{ id: 'pizza', name: 'Pizza', source: 'stand', stockTotal: 100 }],
      rules: [{ id: 'rule', condition: 'completed', groups: [{ allocations: [{ prizeId: 'pizza', quantity: 1 }] }] }] },
  }
  vi.mocked(api.get).mockImplementation(async url => structuredClone(
    url === '/v2/prizes/catalog' ? { ok: true, catalog: [], revision: 1 }
      : url === '/v2/prizes/inventory' ? { ok: true, mode: 'reservations', catalog: [], imports: {}, unresolved: 0 }
    : url.startsWith('/v2/user/media?action=empareja2-styles') ? {
      items: [
        { id: 'a'.repeat(32), name: 'Navidad', scenario: { url: 'https://example.com/bg' },
          assets: { card: { url: 'https://example.com/card' } } },
        { id: 'b'.repeat(32), name: 'Verano', scenario: { url: 'https://example.com/summer' },
          assets: { card: { url: 'https://example.com/summer-card' } } },
      ], nextCursor: null,
    }
      : url === '/v2/user/media' ? { ok: true, logo: { items: [], selectedId: null, selected: null } }
      : url === '/v2/user/media?action=assets' || url.startsWith('/v2/user/media?action=asset-packs&') ? { ok: true, items: [], nextCursor: null }
      : url.endsWith('/rewards') ? prizes
      : url.endsWith('/home') ? {
        ok: true, gameId: 'SELECTED', gameType: 'STACK', readOnly: false, homeRevision: 'home-r1',
        homeCanvas: initialHomeCanvas(true, true), homeBackgroundUrls: { landscape: null, portrait: null },
      } : url.endsWith('/form') ? {
        ok: true, gameId: 'SELECTED', gameType: 'STACK', revision: 'form-r1', locked: false, readOnly: false,
        joinUrl: '/play/SELECTED', logoUrl: null, bannerUrl: null,
        formConfig: { registrationTitle: '', registrationDescription: '', quizTitle: '', quizDescription: '',
          logoKey: null, bannerKey: null, appearance: null, quizMoment: 'disabled' },
        participantFields: { email: { required: true }, phone: { enabled: true, required: true } }, questions: [],
      } : snapshot))
  vi.mocked(api.patch).mockImplementation(async (_, body) => {
    const request = body as {
      settings?: { stack?: Record<string, unknown> }
      empareja2ScenarioPackId?: string | null
      empareja2ElementsPackId?: string | null
    }
    if (request.settings?.stack) snapshot.configuration = { ...snapshot.configuration, ...request.settings.stack }
    if ('empareja2ScenarioPackId' in request) snapshot.empareja2ScenarioPackId = request.empareja2ScenarioPackId
    if ('empareja2ElementsPackId' in request) snapshot.empareja2ElementsPackId = request.empareja2ElementsPackId
    return { ok: true, game: snapshot.game, configRevision: ++snapshot.configRevision }
  })
  vi.mocked(api.put).mockImplementation(async (_, body) => {
    const request = body as { rules?: StackPrizeSettingsResponse['program']['rules'] }
    return { ok: true, program: { ...prizes.program, rules: request.rules }, programRevision: 'new-revision' }
  })
})
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals() })
function mount(embedded = false) {
  const onClose = vi.fn()
  render(<MemoryRouter><GameConfigurationDialog gameId="SELECTED" initialSection="configuration" embedded={embedded} onClose={onClose} /></MemoryRouter>)
  return onClose
}

it('shows locally generated QR links for each event destination and returns focus on close', async () => {
  const closeEditor = mount(true)
  const trigger = await screen.findByRole('button', { name: 'Accesos y códigos QR' })
  trigger.focus()
  fireEvent.click(trigger)
  const modal = screen.getByRole('dialog', { name: 'Acceder a la partida' })
  const cases = [
    ['Home', `${window.location.origin}/home?gameId=SELECTED`],
    ['Formulario móvil', `${window.location.origin}/play/SELECTED`],
    ['Validador de premios', `${window.location.origin}/redeem/SELECTED`],
  ]
  for (const [label, url] of cases) {
    fireEvent.click(within(modal).getByRole('button', { name: label }))
    const qr = within(modal).getByRole('img', { name: `QR de ${label}` })
    expect(qr).toHaveAttribute('data-qr-value', url)
    expect(qr.getAttribute('src')).toMatch(/^data:image\/svg\+xml/)
    if (label === 'Home') {
      const link = within(modal).getByRole('link', { name: 'Abrir Home en pantalla' })
      expect(link).toHaveAttribute('href', '/home?gameId=SELECTED')
      expect(link).not.toHaveAttribute('target')
    } else {
      expect(within(modal).getByRole('link', { name: url })).toHaveAttribute('href', url)
    }
  }
  await waitFor(() => expect(trigger).toBeEnabled())
  fireEvent.keyDown(modal, { key: 'Escape' })
  expect(screen.queryByRole('dialog', { name: 'Acceder a la partida' })).not.toBeInTheDocument()
  expect(trigger).toHaveFocus()
  expect(closeEditor).not.toHaveBeenCalled()
})

it('asks before discarding unsaved changes when returning from the embedded editor', async () => {
  const close = mount(true)
  fireEvent.click(await screen.findByRole('tab', { name: 'Registro' }))
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Dirección (opcional)' }))
  fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
  expect(screen.getByRole('alertdialog', { name: 'Descartar cambios' })).toBeInTheDocument()
  expect(close).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Seguir editando' }))
  expect(screen.getByRole('checkbox', { name: 'Dirección (opcional)' })).toBeChecked()
  fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
  fireEvent.click(screen.getByRole('button', { name: 'Descartar y cerrar' }))
  expect(close).toHaveBeenCalledOnce()
})

it('keeps the settings navigation sticky and shows only the current panel actions at its right', async () => {
  mount()
  await waitFor(() => expect(screen.getByRole('tab', { name: 'Home' })).toBeEnabled())
  const nav = screen.getByRole('tablist', { name: 'Secciones de configuración' })
  const toolbar = screen.getByRole('group', { name: 'Acciones de configuración' })
  expect(nav.parentElement).toHaveClass('sticky')
  expect(nav.parentElement).toContainElement(toolbar)
  expect(within(toolbar).getByRole('button', { name: 'Guardar configuración' })).toBeDisabled()
  expect(screen.getByRole('tabpanel', { name: 'Juego' })).not.toContainElement(toolbar)
  expect(screen.queryByRole('button', { name: 'Guardar lienzo' })).not.toBeInTheDocument()
  await waitFor(() => expect(screen.getByRole('tab', { name: 'Home' })).toBeEnabled())
  fireEvent.click(screen.getByRole('tab', { name: 'Home' }))
  for (const name of ['Recargar lienzo', 'Guardar lienzo']) {
    expect(within(toolbar).getByRole('button', { name })).toBeInTheDocument()
    expect(within(screen.getByRole('tabpanel', { name: 'Home' })).queryByRole('button', { name })).not.toBeInTheDocument()
  }
  expect(within(toolbar).getByRole('button', { name: 'Accesos y códigos QR' })).toBeEnabled()
  expect(within(screen.getByRole('tabpanel', { name: 'Home' })).getByRole('button', { name: 'Descargar snapshot del lienzo' })).toBeInTheDocument()
  expect(within(toolbar).getByRole('button', { name: 'Guardar lienzo' })).toBeDisabled()
  expect(within(toolbar).queryByText('Sin guardar')).not.toBeInTheDocument()
  fireEvent.click(await screen.findByRole('button', { name: 'Mover Logo / nombre' }))
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar componente' }))
  expect(within(toolbar).getByRole('button', { name: 'Guardar lienzo' })).toBeEnabled()
  expect(within(toolbar).getByRole('button', { name: 'Accesos y códigos QR' })).toBeDisabled()
  expect(within(toolbar).getByRole('button', { name: 'Recargar lienzo' }).previousElementSibling).toHaveTextContent('Sin guardar')
  fireEvent.click(within(toolbar).getByRole('button', { name: 'Recargar lienzo' }))
  expect(screen.getByRole('alertdialog', { name: 'Descartar cambios del lienzo' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Seguir editando' }))
  fireEvent.click(screen.getByRole('tab', { name: 'Registro' }))
  expect(within(toolbar).getByRole('button', { name: 'Recargar formulario' })).toBeInTheDocument()
  expect(within(toolbar).getByRole('button', { name: 'Guardar formulario' })).toBeInTheDocument()
  expect(screen.queryByRole('img', { name: 'QR de participación' })).not.toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Abrir enlace de participación' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Dirección (opcional)' }))
  expect(within(toolbar).getByRole('button', { name: 'Recargar formulario' }).previousElementSibling).toHaveTextContent('Sin guardar')
  fireEvent.click(screen.getByRole('checkbox', { name: 'Dirección (opcional)' }))
  expect(within(toolbar).queryByText('Sin guardar')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Guardar lienzo' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('tab', { name: 'Cuestionario' }))
  expect(within(toolbar).queryByRole('button', { name: 'Exportar respuestas' })).not.toBeInTheDocument()
  expect(within(toolbar).getByRole('button', { name: 'Guardar cuestionario' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Añadir pregunta' }))
  expect(within(toolbar).getByRole('status')).toHaveTextContent('Sin guardar')
  fireEvent.click(screen.getByRole('tab', { name: 'Premios' }))
  expect(await within(toolbar).findByRole('button', { name: 'Guardar premios' })).toBeInTheDocument()
  expect(within(toolbar).queryByRole('status')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Exportar respuestas' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('tab', { name: 'Home' }))
  expect(within(toolbar).getByRole('button', { name: 'Guardar lienzo' })).toBeEnabled()
  expect(screen.queryByRole('button', { name: 'Guardar premios' })).not.toBeInTheDocument()
})

it.each(['STACK', 'BASKET', 'DRIVE', 'T1MER', 'EMPAREJA2', 'RULETA', 'LETRAS', 'IMPOSTOR'])(
  'uses shared responsive configuration and preview columns for %s', async gameType => {
    snapshot.game.gameType = gameType
    snapshot.game.type = {}
    mount()
    const preview = await screen.findByRole('complementary', { name: 'Vista previa en móvil' })
    expect(preview.parentElement).toHaveClass('configuration-content--phone')
    expect(within(preview).getByRole('region', { name: 'Pantalla del móvil' })).toBeInTheDocument()
    expect(screen.getByRole('tabpanel', { name: 'Juego' })).not.toContainElement(preview)
    if (gameType === 'EMPAREJA2') {
      const sceneStyle = await screen.findByRole('combobox', { name: 'Escenario' })
      const elementsStyle = screen.getByRole('combobox', { name: 'Elementos' })
      expect(within(sceneStyle).getByRole('option', { name: 'Original' })).toBeInTheDocument()
      expect(within(elementsStyle).getByRole('option', { name: 'Original' })).toBeInTheDocument()
    } else if (gameType !== 'STACK') {
      const scene = within(screen.getByRole('group', { name: 'Escenario' }))
      const assets = within(screen.getByRole('group', { name: 'Elementos principales' }))
      expect(scene.queryByRole('combobox')).not.toBeInTheDocument()
      expect(assets.getByText('Original')).toBeInTheDocument()
      expect(assets.getAllByRole('presentation')[0]).toHaveAttribute('src', `/games/${gameType.toLowerCase()}/elements.webp`)
      expect(assets.queryByRole('combobox')).not.toBeInTheDocument()
      expect(assets.queryByRole('button', { name: /Importar/ })).not.toBeInTheDocument()
      expect(screen.queryByText('Sin guardar')).not.toBeInTheDocument()
      expect(api.patch).not.toHaveBeenCalled()
    }
  },
)

it('shows only original previews without loading the asset library for stale visual references', async () => {
  snapshot.game.gameType = 'T1MER'
  snapshot.game.type = {}
  snapshot.visualScenario = { id: 'a'.repeat(32), url: 'https://assets.test/scene' }
  snapshot.visualAssets = { device: { id: 'b'.repeat(32), url: 'https://assets.test/device', contentType: 'model/gltf-binary' } }
  mount()
  const scene = await screen.findByRole('group', { name: 'Escenario' })
  expect(scene).toHaveTextContent('Mesa de trabajo')
  expect(screen.queryByRole('combobox', { name: 'Escenario' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Importar pack/ })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Guardar configuración' })).toBeDisabled()
  expect(vi.mocked(api.get).mock.calls.some(([url]) => url.includes('action=asset'))).toBe(false)
  expect(api.patch).not.toHaveBeenCalled()
})

it('saves mechanics without visual fields and preserves the chosen built-in variants', async () => {
  snapshot.configuration = { ...DEFAULT_STACK_CONFIG, skin: 'pizza', scenario: 'baklava' }
  snapshot.game.type = { STACK: snapshot.configuration }
  mount()
  await ready()
  expect(screen.getByRole('group', { name: 'Escenario' })).toHaveTextContent('Baklava')
  expect(screen.getByRole('group', { name: 'Elementos principales' })).toHaveTextContent('Pizza')
  fireEvent.change(screen.getByLabelText('Velocidad inicial'), { target: { value: '2.5' } })
  expect(api.patch).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Guardar configuración' }))
  await screen.findByText('Configuración guardada.')
  expect(api.patch).toHaveBeenCalledTimes(1)
  expect(api.patch).toHaveBeenCalledWith('/v2/events/SELECTED/configuration',
    { gameId: 'SELECTED', settings: { stack: expect.objectContaining({ initialSpeed: 2.5, skin: 'pizza', scenario: 'baklava' }) } }, { 'If-Match': '4' })
})

it('saves independent private EMPAREJA2 scene and element styles on the selected game', async () => {
  snapshot.game.gameType = 'EMPAREJA2'
  snapshot.game.type = {}
  snapshot.thumbnail = { revision: 'c'.repeat(64), url: 'https://media.example/old-thumbnail' }
  snapshot.empareja2PackId = null
  snapshot.empareja2ScenarioPackId = null
  snapshot.empareja2ElementsPackId = null
  mount()
  const sceneStyle = await screen.findByRole('combobox', { name: 'Escenario' })
  const elementStyle = screen.getByRole('combobox', { name: 'Elementos' })
  await waitFor(() => expect(screen.getAllByRole('option', { name: 'Navidad' })).toHaveLength(2))
  const preview = await screen.findByText('Local trial')
  const save = screen.getByRole('button', { name: 'Guardar configuración' })
  expect(save).toBeDisabled()
  expect(screen.queryByRole('button', { name: 'Guardar estilos' })).not.toBeInTheDocument()
  expect(screen.queryByText('Estilos del juego')).not.toBeInTheDocument()
  expect(screen.queryByText('Crear estilo privado')).not.toBeInTheDocument()
  expect(screen.queryByText('Guarda estos cambios con el botón naranja de la configuración.')).not.toBeInTheDocument()
  fireEvent.change(sceneStyle, { target: { value: 'a'.repeat(32) } })
  await waitFor(() => expect(preview).toHaveAttribute('data-preview-scene', 'https://example.com/bg'))
  expect(preview).not.toHaveAttribute('data-preview-elements')
  fireEvent.change(elementStyle, { target: { value: 'b'.repeat(32) } })
  await waitFor(() => expect(preview).toHaveAttribute('data-preview-elements', 'https://example.com/summer-card'))
  expect(save).toBeEnabled()
  fireEvent.click(save)
  await waitFor(() => expect(api.patch).toHaveBeenCalled())
  expect(await screen.findByText('Configuración guardada.')).toBeInTheDocument()
  expect(api.patch).toHaveBeenCalledWith('/v2/events/SELECTED/configuration',
    { gameId: 'SELECTED', empareja2ScenarioPackId: 'a'.repeat(32), empareja2ElementsPackId: 'b'.repeat(32) }, { 'If-Match': '4' })
  expect(snapshot.empareja2ScenarioPackId).toBe('a'.repeat(32))
  expect(snapshot.empareja2ElementsPackId).toBe('b'.repeat(32))
  expect(thumbnailJobs.start).toHaveBeenCalledWith('SELECTED', true)
  expect(api.put).not.toHaveBeenCalledWith('/v2/user/media?action=empareja2-styles', expect.anything())
})

it('keeps one phone frame while switching between registration, game, questionnaire and prizes', async () => {
  mount()
  await ready()
  const phone = screen.getByRole('region', { name: 'Pantalla del móvil' })
  expect(await within(phone).findByText('Local trial')).toBeInTheDocument()
  const gameContent = phone.firstElementChild

  fireEvent.click(screen.getByRole('tab', { name: 'Registro' }))
  expect(await within(phone).findByLabelText('Email *')).toBeInTheDocument()
  expect(phone.firstElementChild).not.toBe(gameContent)
  expect(screen.getByRole('region', { name: 'Pantalla del móvil' })).toBe(phone)
  fireEvent.click(screen.getByRole('checkbox', { name: 'Dirección (opcional)' }))

  const registrationContent = phone.firstElementChild
  fireEvent.click(screen.getByRole('tab', { name: 'Cuestionario' }))
  expect(phone.firstElementChild).not.toBe(registrationContent)
  fireEvent.click(screen.getByRole('button', { name: 'Añadir pregunta' }))
  fireEvent.change(screen.getByLabelText('Texto de la pregunta 1'), { target: { value: 'Pregunta de prueba' } })
  expect(within(phone).getByText('Pregunta de prueba')).toBeInTheDocument()
  expect(within(phone).queryByLabelText('Email *')).not.toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Pantalla del móvil' })).toBe(phone)

  fireEvent.click(screen.getByRole('tab', { name: 'Premios' }))
  expect(await within(phone).findByRole('heading', { name: 'Pizza' })).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Pantalla del móvil' })).toBe(phone)
  fireEvent.click(screen.getByRole('tab', { name: 'Home' }))
  expect(screen.queryByRole('region', { name: 'Pantalla del móvil' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('tab', { name: 'Registro' }))
  expect(screen.getByRole('checkbox', { name: 'Dirección (opcional)' })).toBeChecked()
  expect(screen.getByRole('region', { name: 'Pantalla del móvil' })).toBe(phone)
  expect(api.put).not.toHaveBeenCalled()
  expect(api.post).not.toHaveBeenCalled()
})

it('keeps form drafts across sections and guards closing until discard is explicit', async () => {
  const form: GameFormResponse = {
    ok: true, gameId: 'SELECTED', gameType: 'STACK', revision: 'form-r1', locked: false, readOnly: false,
    joinUrl: 'https://playstand.app/play/SELECTED', logoUrl: null, bannerUrl: null,
    formConfig: { registrationTitle: 'Join us', registrationDescription: '', quizTitle: '', quizDescription: '',
      logoKey: null, bannerKey: null, appearance: null, quizMoment: 'disabled' },
    participantFields: { email: { required: true }, phone: { enabled: true, required: true } }, questions: [],
  }
  const originalGet = vi.mocked(api.get).getMockImplementation()!
  vi.mocked(api.get).mockImplementation(path => path.endsWith('/form') ? Promise.resolve(form) : originalGet(path))
  const close = mount()
  await screen.findByRole('tab', { name: 'Juego' })
  expect(screen.getByRole('tab', { name: 'Juego' })).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByRole('tabpanel', { name: 'Juego' })).not.toHaveTextContent('Imágenes y colores de esta partida')
  await waitFor(() => expect(screen.getByRole('tab', { name: 'Home' })).toBeEnabled())
  fireEvent.click(screen.getByRole('tab', { name: 'Home' }))
  await screen.findByRole('button', { name: 'Añadir Texto' })
  expect(screen.getByRole('tabpanel', { name: 'Home' })).not.toHaveTextContent('Lienzo del Home')
  expect(screen.queryByText('Aspecto de la partida')).not.toBeInTheDocument()
  expect(screen.queryByText('Imágenes y colores de esta partida')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Guardar aspecto' })).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Vista previa del formulario')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Color primario de la partida')).not.toBeInTheDocument()
  fireEvent.click(await screen.findByRole('tab', { name: 'Registro' }))
  expect(screen.queryByRole('tab', { name: 'Client' })).not.toBeInTheDocument()
  expect(screen.getByRole('combobox', { name: 'Idioma del participante' })).toBeInTheDocument()
  expect(screen.queryByLabelText('Color primario de la partida')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Color de acento de la partida')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Título del registro')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Descripción del registro')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Dirección (opcional)' }))
  expect(screen.queryByLabelText('Título del cuestionario')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Momento del cuestionario')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Color primario de la partida')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('tab', { name: 'Cuestionario' }))
  expect(screen.getByRole('tabpanel', { name: 'Cuestionario' })).toBeVisible()
  expect(screen.queryByLabelText('Título del registro')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Descripción del registro')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Solicitar teléfono')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Título del cuestionario')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Descripción del cuestionario')).not.toBeInTheDocument()
  expect(screen.getByLabelText('Momento del cuestionario')).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Vista previa' })).not.toHaveTextContent('Cuéntanos tu opinión')
  expect(screen.queryByText('Cuestionario desactivado; esta vista es solo una prueba.')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('tab', { name: 'Home' }))
  expect(screen.getByRole('button', { name: 'Guardar lienzo' })).toBeInTheDocument()
  expect(screen.queryByLabelText('Vista previa del formulario')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('tab', { name: 'Registro' }))
  expect(screen.getByRole('checkbox', { name: 'Dirección (opcional)' })).toBeChecked()
  expect(screen.getByRole('region', { name: 'Vista previa' })).toHaveTextContent('Join us')
  fireEvent.click(screen.getByRole('tab', { name: 'Cuestionario' }))
  expect(screen.queryByLabelText('Título del cuestionario')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('tab', { name: 'Registro' }))
  expect(api.get).toHaveBeenCalledWith('/v2/events/SELECTED/form')
  expect(vi.mocked(api.get).mock.calls.filter(([url]) => url.endsWith('/form'))).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar configuración' }))
  expect(screen.getByRole('alertdialog', { name: 'Descartar cambios' })).toBeInTheDocument()
  expect(close).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Seguir editando' }))
  expect(screen.getByRole('checkbox', { name: 'Dirección (opcional)' })).toBeChecked()
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  fireEvent.click(screen.getByRole('button', { name: 'Descartar y cerrar' }))
  expect(close).toHaveBeenCalled()
  expect(api.put).not.toHaveBeenCalled()
})
async function ready() {
  fireEvent.click(await screen.findByRole('tab', { name: 'Premios' }))
  await screen.findByLabelText('Cantidad de Pizza · 1.1')
  fireEvent.click(screen.getByRole('tab', { name: 'Juego' }))
}

it.each(['STACK', 'T1MER'])('keeps access QR codes out of the prize preview for %s', async gameType => {
  snapshot.game.gameType = gameType
  mount()
  fireEvent.click(await screen.findByRole('tab', { name: 'Premios' }))
  expect(screen.queryByRole('link', { name: 'Abrir validador de premios' })).not.toBeInTheDocument()
  expect(screen.queryByRole('img', { name: 'QR validador de premios' })).not.toBeInTheDocument()
  expect(await screen.findByRole('button', { name: 'Añadir regla' })).toBeInTheDocument()
  if (gameType === 'T1MER') {
    const save = within(screen.getByRole('group', { name: 'Acciones de configuración' })).getByRole('button', { name: 'Guardar premios' })
    expect(save).toHaveTextContent('')
    expect(save.querySelector('svg')).toBeInTheDocument()
  }
  expect(screen.getByText('Cada condición admite un premio por participante. Solo se muestran las condiciones compatibles con este juego.')).toBeInTheDocument()
  const preview = screen.getByRole('complementary', { name: 'Vista previa en móvil' })
  expect(within(preview).getByRole('region', { name: 'Pantalla del móvil' })).toBeInTheDocument()
  expect(api.put).not.toHaveBeenCalled()
})

it('preserves canvas drafts across tabs and includes them in the discard guard', async () => {
  const close = mount()
  await waitFor(() => expect(screen.getByRole('tab', { name: 'Home' })).toBeEnabled())
  fireEvent.click(screen.getByRole('tab', { name: 'Home' }))
  await screen.findByRole('button', { name: 'Añadir Texto' })
  fireEvent.click(screen.getByRole('button', { name: 'Mover Logo / nombre' }))
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar componente' }))
  fireEvent.click(screen.getByRole('button', { name: 'Añadir Texto' }))
  fireEvent.change(screen.getByLabelText('Texto', { selector: 'textarea' }), { target: { value: 'Canvas draft' } })
  fireEvent.click(screen.getByRole('tab', { name: 'Registro' }))
  fireEvent.click(screen.getByRole('tab', { name: 'Home' }))
  expect(screen.getByLabelText('Texto', { selector: 'textarea' })).toHaveValue('Canvas draft')
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar configuración' }))
  expect(screen.getByRole('alertdialog', { name: 'Descartar cambios' })).toBeInTheDocument()
  expect(close).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Descartar y cerrar' }))
  expect(close).toHaveBeenCalledOnce()
  expect(api.put).not.toHaveBeenCalled()
})

it('loads the selected instance and shows a raffle-only tab', async () => {

  localStorage.setItem('gameId', 'OTHER')
  mount()
  await ready()
  expect(api.get).toHaveBeenCalledWith('/v2/events/SELECTED/configuration')
  expect(screen.getByRole('dialog')).toHaveAccessibleName('Selected event')
  expect(screen.queryByLabelText(/teléfono/)).not.toBeInTheDocument()
  expect(screen.getByRole('tablist', { name: 'Secciones de configuración' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('tab', { name: 'Sorteo' }))
  expect(screen.queryByRole('link', { name: 'Abrir catálogo de premios' })).not.toBeInTheDocument()
  expect(screen.queryByText(/El catálogo de premios se configura/)).not.toBeInTheDocument()
  expect(screen.getByRole('tabpanel', { name: 'Sorteo' })).toBeInTheDocument()
  expect(screen.queryByRole('article', { name: /Pizza/ })).not.toBeInTheDocument()
  expect(localStorage.getItem('gameId')).toBe('OTHER')
})

it('always shows raffle conditions, manual launch and the periodic timer', async () => {
  mount()
  await ready()
  fireEvent.click(screen.getByRole('tab', { name: 'Sorteo' }))
  expect(screen.getByRole('region', { name: 'Condiciones para participar' })).toBeInTheDocument()
  expect(screen.getByLabelText('Aplicable a')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Ejecutar sorteo' })).toBeInTheDocument()
  expect(screen.getByRole('switch', { name: 'Activar sorteo automático' })).toBeInTheDocument()
  expect(await screen.findByLabelText('Número de ganadores')).toBeInTheDocument()
  expect(screen.getByLabelText('Intervalo en minutos')).toBeInTheDocument()
})

it('saves only mechanics, verifies persistence and leaves conditions and registration untouched', async () => {
  mount()
  await ready()
  fireEvent.change(screen.getByLabelText('Velocidad inicial'), { target: { value: '3' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar configuración' }))
  expect(await screen.findByText('Configuración guardada.')).toBeInTheDocument()
  expect(api.patch).toHaveBeenCalledTimes(1)
  expect(api.patch).toHaveBeenCalledWith('/v2/events/SELECTED/configuration', { gameId: 'SELECTED', settings: { stack: {
    initialSpeed: 3, speedIncrement: DEFAULT_STACK_CONFIG.speedIncrement, maxSpeed: DEFAULT_STACK_CONFIG.maxSpeed,
    perfectTolerance: DEFAULT_STACK_CONFIG.perfectTolerance, skin: 'blocks', scenario: 'blocks',
  } } }, { 'If-Match': '4' })
})

it('does not undo a confirmed save or block the editor when capture configuration is unavailable', async () => {
  snapshot.thumbnail = { revision: 'a'.repeat(64), url: 'https://media.example/original' }
  mount(true)
  await ready()
  snapshot.thumbnail = { revision: 'b'.repeat(64) }
  fireEvent.change(screen.getByLabelText('Velocidad inicial'), { target: { value: '3' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar configuración' }))
  expect(await screen.findByText('Configuración guardada.')).toBeInTheDocument()
  expect(await screen.findByRole('button', { name: 'Reintentar miniatura' })).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Atrás' })).toBeEnabled()
  expect(api.patch).toHaveBeenCalledOnce()
})

it('previews assigned prizes and unsaved delivery channels without awarding or saving', async () => {
  prizes.program.catalog.push(
    { id: 'cake', source: 'stand', name: 'Tarta', modelId: 'camiseta', stockTotal: 5 },
    { id: 'club', source: 'kivly', name: 'Club', rewardId: 'club', locationId: 'loc', stockTotal: null },
    { id: 'unused', source: 'stand', name: 'No asignado', stockTotal: 1 },
  )
  prizes.program.rules[0].groups[0].allocations.push(
    { prizeId: 'cake', quantity: 1 }, { prizeId: 'club', quantity: 1 })
  mount()
  await ready()
  fireEvent.click(screen.getByRole('tab', { name: 'Premios' }))
  const preview = await screen.findByRole('complementary', { name: 'Vista previa en móvil' })
  const selector = await within(preview).findByLabelText('Premio')
  expect(within(selector).queryByRole('option', { name: 'No asignado' })).not.toBeInTheDocument()
  expect(within(preview).getByRole('heading', { name: 'Pizza' })).toBeInTheDocument()
  fireEvent.change(selector, { target: { value: 'stand:cake' } })
  expect(preview.querySelector('img[src="/prizes/previews/camiseta.png"]')).toBeInTheDocument()
  fireEvent.change(selector, { target: { value: 'kivly:club' } })
  expect(within(preview).getByText(/vista previa de premios Kivly no está disponible/)).toBeInTheDocument()
  fireEvent.change(selector, { target: { value: 'stand:cake' } })
  fireEvent.click(screen.getByRole('radio', { name: 'Por email' }))
  expect(within(preview).getByText(/Te enviamos el QR de tu premio por email/)).toBeInTheDocument()
  fireEvent.click(within(preview).getByRole('tab', { name: 'Email' }))
  expect(await within(preview).findByText('Tu premio te espera')).toBeInTheDocument()
  expect(within(preview).getByText(/Ejemplo de QR/)).toBeInTheDocument()
  expect(api.put).not.toHaveBeenCalled()
  expect(api.post).not.toHaveBeenCalled()
})

it('saves conditions before channels and reconciles an unconfirmed channel write without resaving conditions', async () => {
  let channelAttempts = 0
  vi.mocked(api.patch).mockImplementation(async (url, body) => {
    if (url === '/v2/events/SELECTED/configuration' && typeof body === 'object' && body !== null && 'prizeNotification' in body) {
      channelAttempts += 1
      if (channelAttempts === 1) throw new Error('network')
      return { ok: true, configRevision: 5, game: { gameId: 'SELECTED', prizeNotification: body.prizeNotification } }
    }
    throw new Error('Unexpected PATCH')
  })
  mount()
  await ready()
  fireEvent.click(screen.getByRole('tab', { name: 'Premios' }))
  fireEvent.change(screen.getByLabelText('Cantidad de Pizza · 1.1'), { target: { value: '2' } })
  fireEvent.click(screen.getByRole('radio', { name: 'Por email' }))
  fireEvent.click(screen.getByRole('button', { name: 'Guardar premios' }))
  expect(await screen.findByText(/Las condiciones se guardaron, pero no se pudo confirmar/)).toBeInTheDocument()
  expect(vi.mocked(api.put).mock.calls.map(call => call[0])).toEqual(['/v2/events/SELECTED/rewards'])
  expect(api.patch).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('button', { name: 'Guardar premios' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Comprobar canales' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Guardar premios' })).toBeEnabled())
  expect(screen.getByRole('radio', { name: 'Por email' })).toBeChecked()
  fireEvent.click(screen.getByRole('button', { name: 'Guardar premios' }))
  expect(await screen.findByText('Premios guardados.')).toBeInTheDocument()
  expect(vi.mocked(api.put).mock.calls.map(call => call[0])).toEqual(['/v2/events/SELECTED/rewards'])
  expect(api.patch).toHaveBeenCalledTimes(2)
})

it('does not send changed channels when conditions cannot be confirmed', async () => {
  vi.mocked(api.put).mockRejectedValue(new Error('network'))
  mount()
  await ready()
  fireEvent.click(screen.getByRole('tab', { name: 'Premios' }))
  fireEvent.change(screen.getByLabelText('Cantidad de Pizza · 1.1'), { target: { value: '2' } })
  fireEvent.click(screen.getByRole('radio', { name: 'Por email' }))
  fireEvent.click(screen.getByRole('button', { name: 'Guardar premios' }))
  expect(await screen.findByText(/Los canales no se han enviado/)).toBeInTheDocument()
  expect(vi.mocked(api.put).mock.calls.map(call => call[0])).toEqual(['/v2/events/SELECTED/rewards'])
  expect(screen.getByRole('button', { name: 'Guardar premios' })).toBeDisabled()
  expect(screen.getByRole('radio', { name: 'Por email' })).toBeChecked()
})

it('uses the account-selected logo in the email example', async () => {
  const originalGet = vi.mocked(api.get).getMockImplementation()!
  const logo = { id: 'selected', kind: 'logo', contentType: 'image/png', url: 'https://example.test/account-logo.png' }
  vi.mocked(api.get).mockImplementation(async url => url === '/v2/user/media'
    ? { ok: true, logo: { selectedId: 'selected', selected: logo, items: [logo] } }
    : originalGet(url))
  mount()
  await ready()
  fireEvent.click(screen.getByRole('tab', { name: 'Premios' }))
  fireEvent.click(screen.getByRole('radio', { name: 'Por email' }))
  const preview = screen.getByRole('complementary', { name: 'Vista previa en móvil' })
  fireEvent.click(within(preview).getByRole('tab', { name: 'Email' }))
  expect(await within(preview).findByRole('img', { name: 'Logo' })).toHaveAttribute('src', logo.url)
})

it('warns before discarding channel changes', async () => {
  const close = mount(true)
  await ready()
  fireEvent.click(screen.getByRole('tab', { name: 'Premios' }))
  fireEvent.click(screen.getByRole('radio', { name: 'Por email' }))
  fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
  expect(screen.getByRole('alertdialog', { name: 'Descartar cambios' })).toBeInTheDocument()
  expect(close).not.toHaveBeenCalled()
  expect(api.put).not.toHaveBeenCalled()
})

it('saves rules only with the server revision and refreshes the revision for subsequent edits', async () => {
  mount()
  await ready()
  fireEvent.click(screen.getByRole('tab', { name: 'Premios' }))
  fireEvent.change(screen.getByLabelText('Cantidad de Pizza · 1.1'), { target: { value: '2' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar premios' }))
  await screen.findByText(/Condiciones guardadas/)
  expect(api.put).toHaveBeenCalledWith('/v2/events/SELECTED/rewards', {
    gameId: 'SELECTED', action: 'rules', expectedRevision: 'original-revision',
    rules: [expect.objectContaining({ id: expect.any(String), groups: [{ allocations: [{ prizeId: 'pizza', quantity: 2 }] }] })],
  })
  fireEvent.change(screen.getByLabelText('Cantidad de Pizza · 1.1'), { target: { value: '3' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar premios' }))
  await waitFor(() => expect(api.put).toHaveBeenCalledTimes(2))
  expect(vi.mocked(api.put).mock.calls[1][1]).toMatchObject({ expectedRevision: 'new-revision' })
})

it('syncs an edited sub-stock through the event catalog without rewriting unchanged rules', async () => {
  vi.mocked(api.put).mockImplementation(async (_, body) => {
    const request = body as { action: string; program: StackPrizeSettingsResponse['program'] }
    prizes = { ...prizes, program: { ...request.program, rules: prizes.program.rules }, programRevision: 'stock-revision' }
    return { ok: true, program: prizes.program }
  })
  mount()
  await ready()
  fireEvent.click(screen.getByRole('tab', { name: 'Premios' }))
  expect(screen.getByLabelText('Substock Pizza')).toHaveValue('100')
  fireEvent.change(screen.getByLabelText('Substock Pizza'), { target: { value: 'x' } })
  expect(screen.getByRole('button', { name: 'Guardar premios' })).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Substock Pizza'), { target: { value: '40' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar premios' }))
  await screen.findByText(/Condiciones guardadas/)
  expect(api.put).toHaveBeenCalledTimes(1)
  expect(vi.mocked(api.put).mock.calls[0][1]).toMatchObject({
    action: 'catalog', program: { catalog: [expect.objectContaining({ id: 'pizza', stockTotal: 40 })] },
  })
  expect(screen.getByLabelText('Substock Pizza')).toHaveValue('40')
})

it.each(['inactive', 'closing'] as const)('makes %s events entirely read only', async state => {
  snapshot.game.isActive = false
  snapshot.game.lifecycleState = state
  mount()
  await ready()
  expect(screen.getByLabelText('Velocidad inicial')).toBeDisabled()
  fireEvent.click(screen.getByRole('tab', { name: 'Premios' }))
  expect(screen.getByLabelText('Cantidad de Pizza · 1.1')).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Añadir regla' })).toBeDisabled()
  expect(screen.queryByRole('button', { name: 'Guardar configuración' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Guardar premios' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('tab', { name: 'Sorteo' }))
  expect(screen.queryByRole('button', { name: 'Ejecutar sorteo' })).not.toBeInTheDocument()
  expect(api.put).not.toHaveBeenCalled()
})

it('warns before discarding drafts and prevents closing during writes', async () => {
  let resolve!: (value: unknown) => void
  vi.mocked(api.put).mockImplementation(() => new Promise(done => { resolve = done }))
  const onClose = mount()
  await ready()
  fireEvent.click(screen.getByRole('tab', { name: 'Premios' }))
  fireEvent.change(screen.getByLabelText('Cantidad de Pizza · 1.1'), { target: { value: '2' } })
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar configuración' }))
  expect(screen.getByRole('alertdialog')).toBeInTheDocument()
  expect(onClose).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Seguir editando' }))
  fireEvent.click(screen.getByRole('button', { name: 'Guardar premios' }))
  await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1))
  expect(screen.getByRole('button', { name: 'Cerrar configuración' })).toBeDisabled()
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  expect(onClose).not.toHaveBeenCalled()
  await act(async () => resolve({ ok: true, program: prizes.program, programRevision: 'new' }))
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar configuración' }))
  expect(onClose).toHaveBeenCalledTimes(1)
})

it('keeps the draft revision when a later activity check reads a newer configuration', async () => {
  mount()
  await ready()
  fireEvent.change(screen.getByLabelText('Velocidad inicial'), { target: { value: '3' } })
  snapshot.configRevision = 7
  vi.mocked(api.patch).mockRejectedValueOnce(Object.assign(new Error('Conflict'), { status: 412 }))
  fireEvent.click(screen.getByRole('button', { name: 'Guardar configuración' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo confirmar')
  expect(api.patch).toHaveBeenCalledTimes(1)
  expect(vi.mocked(api.patch).mock.calls[0][2]).toEqual({ 'If-Match': '4' })
  expect(screen.getByRole('button', { name: 'Guardar configuración' })).toBeDisabled()
})

it('does not announce success when persistence or responses cannot be confirmed', async () => {
  vi.mocked(api.patch).mockResolvedValue({ ok: false })
  mount()
  await ready()
  fireEvent.change(screen.getByLabelText('Velocidad inicial'), { target: { value: '3' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar configuración' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo confirmar')
  expect(screen.queryByText('Configuración guardada.')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Guardar configuración' })).toBeDisabled()
})

it('restores game settings without discarding registration drafts, even after a failed reload', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  vi.mocked(api.patch).mockResolvedValue({ ok: false })
  mount()
  fireEvent.click(await screen.findByRole('tab', { name: 'Registro' }))
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Dirección (opcional)' }))
  fireEvent.click(screen.getByRole('tab', { name: 'Juego' }))
  fireEvent.change(screen.getByLabelText('Velocidad inicial'), { target: { value: '3' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar configuración' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo confirmar')
  vi.mocked(api.get).mockRejectedValueOnce(new Error('Offline'))
  fireEvent.click(screen.getByRole('button', { name: 'Recargar configuración' }))
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('No se pudo restaurar'))
  expect(screen.getByLabelText('Velocidad inicial')).toHaveValue(3)
  fireEvent.click(screen.getByRole('button', { name: 'Recargar configuración' }))
  await screen.findByText('Se ha restaurado la configuración guardada.')
  fireEvent.click(screen.getByRole('tab', { name: 'Registro' }))
  expect(screen.getByRole('checkbox', { name: 'Dirección (opcional)' })).toBeChecked()
})

it('shows load failures, rejects mismatched identity and allows retry', async () => {
  vi.mocked(api.get).mockResolvedValueOnce({ ...snapshot, game: { ...snapshot.game, gameId: 'OTHER' } })
  mount()
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cargar')
  expect(screen.queryByLabelText('Velocidad inicial')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
  await ready()
})

it('rejects a stale conditions response and requires reload before retry', async () => {
  vi.mocked(api.put).mockRejectedValue(new Error('RewardConditionsChanged'))
  mount()
  await ready()
  fireEvent.click(screen.getByRole('tab', { name: 'Premios' }))
  fireEvent.change(screen.getByLabelText('Cantidad de Pizza · 1.1'), { target: { value: '2' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar premios' }))
  expect(await screen.findByText(/Recarga las condiciones antes de reintentar/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Guardar premios' })).toBeDisabled()
  expect(screen.queryByText(/Condiciones guardadas/)).not.toBeInTheDocument()
})

it('assigns catalog prizes and ranking conditions together for a new T1MER event', async () => {
  snapshot.game.gameType = 'T1MER'
  snapshot.game.type = {}
  snapshot.configuration = {}
  snapshot.prizeCatalog = {}
  vi.mocked(api.get).mockImplementation(async url => structuredClone(
    url === '/v2/prizes/catalog' ? { ok: true, catalog: [{ id: 'medal', name: 'Medal', imageKey: null }], revision: 1 }
      : url === '/v2/prizes/inventory' ? { ok: true, mode: 'reservations', catalog: [], imports: {}, unresolved: 0 } : snapshot,
  ))
  vi.mocked(api.put).mockImplementation(async (_, body) => {
    snapshot.prizeCatalog = (body as { prizeCatalog: OperatorGameConfiguration['prizeCatalog'] }).prizeCatalog
    return { ok: true }
  })
  mount()
  const prizesTab = await screen.findByRole('tab', { name: 'Premios' })
  await waitFor(() => expect(prizesTab).toBeEnabled())
  fireEvent.click(prizesTab)
  fireEvent.click(await screen.findByRole('button', { name: 'Añadir regla' }))
  const top = screen.getByLabelText('Puestos premiados (top)')
  expect(screen.queryByRole('button', { name: 'Guardar configuración' })).not.toBeInTheDocument()
  expect(screen.queryByLabelText(/^email$/i)).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Premio de la regla 1'), { target: { value: 'medal' } })
  expect(await within(screen.getByRole('complementary', { name: 'Vista previa en móvil' }))
    .findByRole('option', { name: 'Medal' })).toBeInTheDocument()
  fireEvent.change(top, { target: { value: '7' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar premios' }))
  await screen.findByText('Guardado.')
  expect(api.put).toHaveBeenCalledWith('/v2/events/SELECTED/prize-catalog', expect.objectContaining({
    gameId: 'SELECTED', preserveRewardConditions: false,
    prizeCatalog: expect.objectContaining({ ranking: expect.objectContaining({ sharedPrizeId: 'medal', topX: 7 }) }),
  }))
  fireEvent.click(screen.getByRole('button', { name: 'Quitar regla 1' }))
  await waitFor(() => expect(within(screen.getByRole('complementary', { name: 'Vista previa en móvil' }))
    .getByText(/Asigna un premio a una condición/)).toBeInTheDocument())
  expect(api.put).toHaveBeenCalledTimes(1)
})


it('retains LETRAS drafts across parent renders and allows correcting validation errors', async () => {
  snapshot.game.gameType = 'LETRAS'
  snapshot.game.type = {}
  snapshot.configuration = { objectiveWord: 'ORIGINAL', primaryColor: '#1B7F5C', accentColor: '#D4A037' }
  mount()
  fireEvent.click(await screen.findByRole('tab', { name: 'Juego' }))
  const word = await screen.findByPlaceholderText('STAND')
  fireEvent.change(word, { target: { value: 'NEW' } })
  expect(word).toHaveValue('NEW')
  fireEvent.change(word, { target: { value: '' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar configuración' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('La palabra objetivo no puede estar vacía')
  expect(word).toBeEnabled()
  fireEvent.change(word, { target: { value: 'CORRECTED' } })
  expect(word).toHaveValue('CORRECTED')
  expect(screen.getByRole('button', { name: 'Guardar configuración' })).toBeEnabled()
  expect(api.put).not.toHaveBeenCalled()
})

it('traps keyboard focus, restores the trigger and blocks background interaction', async () => {
  const trigger = document.createElement('button')
  document.body.appendChild(trigger)
  trigger.focus()
  const onClose = mount()
  await ready()
  const close = screen.getByRole('button', { name: 'Cerrar configuración' })
  fireEvent.click(screen.getByRole('tab', { name: 'Sorteo' }))
  const last = screen.getByRole('switch', { name: 'Activar sorteo automático' })
  expect(trigger).toHaveAttribute('inert')
  close.focus()
  fireEvent.keyDown(close, { key: 'Tab', shiftKey: true })
  expect(last).toHaveFocus()
  fireEvent.keyDown(last, { key: 'Tab' })
  expect(close).toHaveFocus()
  fireEvent.keyDown(close, { key: 'Escape' })
  expect(onClose).toHaveBeenCalledTimes(1)
  cleanup()
  expect(trigger).toHaveFocus()
  expect(trigger).not.toHaveAttribute('inert')
  trigger.remove()
})


it('blocks closing throughout the persistence confirmation', async () => {
  const onClose = mount()
  fireEvent.change(await screen.findByLabelText('Velocidad inicial'), { target: { value: '3' } })
  let confirm!: (value: unknown) => void
  vi.mocked(api.get).mockImplementation(async () => structuredClone(snapshot))
    .mockImplementationOnce(async () => structuredClone(snapshot))
    .mockImplementationOnce(() => new Promise(resolve => { confirm = resolve }))
  fireEvent.click(screen.getByRole('button', { name: 'Guardar configuración' }))
  await waitFor(() => expect(api.patch).toHaveBeenCalledOnce())
  expect(screen.getByRole('button', { name: 'Cerrar configuración' })).toBeDisabled()
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  expect(onClose).not.toHaveBeenCalled()
  await act(async () => confirm(structuredClone(snapshot)))
  await screen.findByText('Configuración guardada.')
  expect(screen.getByRole('button', { name: 'Cerrar configuración' })).toBeEnabled()
})

it('keeps the normal tabs without editable mechanics or a raffle plan', async () => {
  snapshot.game.gameType = 'T1MER'
  userPlan.plan = 'free'
  mount()
  await screen.findByText('Este juego no tiene ajustes de mecánica editables.')
  fireEvent.click(screen.getByRole('tab', { name: 'Premios' }))
  await screen.findByText('Añade premios en Administración > Premios antes de asignarlos a esta partida.')
  fireEvent.click(screen.getByRole('tab', { name: 'Sorteo' }))
  expect(screen.getByText('Disponible en el plan Event 24h.')).toBeInTheDocument()
  expect(api.put).not.toHaveBeenCalled()
  expect(api.post).not.toHaveBeenCalled()
})

it.each(['visibility', 'launch'])('blocks closing during raffle %s', async action => {
  snapshot.game.gameType = 'T1MER'
  const onClose = mount()
  await screen.findByText('Este juego no tiene ajustes de mecánica editables.')
  fireEvent.click(screen.getByRole('tab', { name: 'Sorteo' }))
  await waitFor(() => expect(screen.getByRole('switch', { name: 'Mostrar sorteo en el home' })).toBeEnabled())
  let finish!: (value: unknown) => void
  if (action === 'visibility') {
    vi.mocked(api.patch).mockImplementation(() => new Promise(resolve => { finish = resolve }))
    fireEvent.click(screen.getByRole('switch', { name: 'Mostrar sorteo en el home' }))
  } else {
    vi.mocked(api.post).mockImplementation(() => new Promise(resolve => { finish = resolve }))
    fireEvent.click(screen.getByRole('button', { name: 'Ejecutar sorteo' }))
  }
  expect(screen.getByRole('button', { name: 'Cerrar configuración' })).toBeDisabled()
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  expect(onClose).not.toHaveBeenCalled()
  await act(async () => finish({ ok: true, configRevision: 5, winners: [] }))
  expect(screen.getByRole('button', { name: 'Cerrar configuración' })).toBeEnabled()
})
