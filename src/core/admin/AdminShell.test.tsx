import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { api } from '../../api/api'
import { kivlyApi } from '../../api/kivlyApi'
import { STORAGE_KEY_THEME_MODE } from '../storageKeys'
import AdminShell from './AdminShell'

vi.mock('../../api/api', () => ({ api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }))
vi.mock('../../auth/useCurrentUser', () => ({
  useCurrentUser: () => ({
    user: { id: 'user-1', name: 'Ana', email: 'ana@example.com', plan: 'free', profilePicUrl: 'https://example.com/photo.jpg' },
    loading: false, error: null, updateProfile: vi.fn(),
  }),
}))
vi.mock('../../api/kivlyApi', () => ({
  kivlyApi: { getAccountConnection: vi.fn() },
}))
vi.mock('../../games/stack/BlockPreview', () => ({ default: () => <div /> }))
vi.mock('../shell/GameGate', () => ({
  default: ({ onGameCreated }: { onGameCreated: (name: string, id: string, type: string) => void }) =>
    <button onClick={() => onGameCreated('NEW_EVENT', 'NEW', 'STACK')}>Crear partida de prueba</button>,
}))

const game = { gameId: 'NEW', gameName: 'NEW_EVENT', gameType: 'STACK', createdAt: '2026-11-04T08:00:00Z', playerCount: 17, isActive: true }
function Destination() {
  const location = useLocation()
  return <p>{location.pathname + location.search}</p>
}
function mount(path = '/admin/games') {
  return render(<MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/admin/*" element={<AdminShell />} />
      <Route path="/home" element={<Destination />} />
      <Route path="/logout" element={<p>Logged out</p>} />
    </Routes>
  </MemoryRouter>)
}
beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: [game] })
  vi.mocked(kivlyApi.getAccountConnection).mockResolvedValue({ connected: false, locations: [], locationId: null })
})
afterEach(cleanup)

it('opens account settings from the sidebar identity block', async () => {
  mount()
  await screen.findByText('NEW_EVENT')
  const gameToolbar = screen.getByRole('searchbox', { name: 'Buscar partidas' }).closest('.card')! as HTMLElement
  expect(within(gameToolbar).getByRole('button', { name: 'Ver partidas archivadas' })).toBeInTheDocument()
  expect(within(gameToolbar).getByRole('button', { name: 'Crear partida' })).toBeInTheDocument()
  expect(within(gameToolbar).getByRole('group', { name: 'Acciones de la partida seleccionada' })).toBeInTheDocument()
  expect(screen.queryByText('Seleccionada: NEW_EVENT')).not.toBeInTheDocument()
  const pageTitle = screen.getByRole('heading', { level: 1, name: 'Juegos' })
  expect(pageTitle.closest('header')).toContainElement(screen.getByText('Gestiona tus partidas o elige un juego para crear una nueva.'))
  expect(pageTitle.closest('header')).toContainElement(screen.getByRole('combobox', { name: 'Idioma' }))
  expect(screen.getByText('Ana')).toBeInTheDocument()
  expect(screen.getByText('ana@example.com')).toBeInTheDocument()
  for (const name of ['Configurar cuenta', 'Cerrar sesión']) {
    const action = screen.getByRole('link', { name })
    expect(action).toHaveAttribute('title', name)
    expect(action.textContent).toBe('')
    expect(action.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  }
  expect(document.querySelector('img[src="https://example.com/photo.jpg"]')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('link', { name: 'Configurar cuenta' }))
  await waitFor(() => expect(screen.getByRole('link', { name: 'Configurar cuenta' })).toHaveAttribute('aria-current', 'page'))
  expect(screen.getByRole('textbox', { name: 'Nombre' })).toHaveValue('Ana')
  expect(screen.getByRole('textbox', { name: 'Email' })).toHaveAttribute('readonly')
})

it('signs out from the avatar actions', async () => {
  mount()
  await screen.findByText('NEW_EVENT')
  fireEvent.click(screen.getByRole('link', { name: 'Cerrar sesión' }))
  expect(screen.getByText('Logged out')).toBeInTheDocument()
})

it('opens the selected event independently of a stale browser selection', async () => {
  localStorage.setItem('gameId', 'OLD')
  mount()
  fireEvent.click(await screen.findByRole('link', { name: 'Entrar en la partida NEW_EVENT' }))
  expect(screen.getByText('/home?gameId=NEW')).toBeInTheDocument()
  expect(localStorage.getItem('gameId')).toBe('OLD')
})

it.each(['plus', 'coverflow'])('opens the same integrated creation and configuration view from %s', async entry => {
  vi.mocked(api.get).mockImplementation(async url => {
    if (url.includes('/configuration')) return {
      ok: true, game: { ...game, lifecycleState: 'active',
        setupReview: { version: 1, revision: 'r1', confirmedSections: [], completed: false },
      }, configuration: {}, configRevision: 1, rewardConditionsRevision: 'revision',
    }
    if (url.endsWith('/rewards')) return {
      ok: true, state: 'open', programRevision: 'revision', program: { version: 3, catalog: [], rules: [] },
    }
    return { ok: true, items: [] }
  })
  mount('/admin/games?game=STACK')
  expect(await screen.findByText('Todavía no tienes partidas')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: entry === 'plus'
    ? 'Crear partida' : 'Ver explicación y crear partida de STACK' }))
  const editor = screen.getByRole('region', { name: 'Crear partida · STACK' })
  expect(editor).toHaveClass('game-configuration')
  expect(editor).toHaveClass('w-full', 'flex-1')
  expect(editor.parentElement).toHaveClass('flex-1')
  expect(editor.closest('main')).toHaveClass('flex-1')
  expect(editor.closest('main')).not.toHaveClass('max-w-7xl', 'p-4', 'sm:p-8')
  expect(screen.queryByRole('searchbox', { name: 'Buscar partidas' })).not.toBeInTheDocument()
  expect(document.getElementById('showcase-STACK')).not.toBeVisible()
  expect(screen.getByRole('navigation', { name: 'Administración' }).closest('aside')).toHaveAttribute('inert')
  expect(document.body.style.overflow).not.toBe('hidden')
  fireEvent.click(screen.getByRole('button', { name: 'Crear partida de prueba' }))
  expect(await screen.findByRole('tab', { name: 'Home' })).toHaveAttribute('aria-selected', 'true')
  expect(screen.queryByText('/home?gameId=NEW')).not.toBeInTheDocument()
  expect(screen.getByRole('tab', { name: 'Premios' })).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: 'Sorteo' })).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'NEW_EVENT' })).toBe(editor)
  expect(screen.getByRole('button', { name: 'Jugar' })).toBeDisabled()
})

it('does not present a failed lookup as an empty list and supports retry', async () => {
  vi.mocked(api.get).mockRejectedValueOnce(new Error('Offline')).mockResolvedValue({ ok: true, items: [game] })
  mount()
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron cargar')
  expect(screen.queryByText('Todavía no tienes partidas')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
  expect(await screen.findByText('NEW_EVENT')).toBeInTheDocument()
})

it('refreshes the event list when finishing setup after creation', async () => {
  let created = false
  const setupReview = { version: 1, revision: 'r1', completed: false,
    confirmedSections: ['appearance', 'configuration', 'form', 'questionnaire', 'conditions', 'prizes'] }
  vi.mocked(api.put).mockResolvedValue({ ok: true, gameId: 'NEW',
    setupReview: { ...setupReview, revision: 'r2', completed: true } })
  vi.mocked(api.get).mockImplementation(async url => {
    if (url.includes('/configuration')) {
      created = true
      return { ok: true, game: { ...game, lifecycleState: 'active', setupReview }, configuration: {}, configRevision: 1, rewardConditionsRevision: 'revision' }
    }
    if (url.endsWith('/rewards')) return {
      ok: true, state: 'open', programRevision: 'revision', program: { version: 3, catalog: [], rules: [] },
    }
    return { ok: true, items: created ? [game] : [] }
  })
  mount('/admin/games?game=STACK')
  await screen.findByText('Todavía no tienes partidas')
  fireEvent.click(screen.getByRole('button', { name: 'Crear partida' }))
  fireEvent.click(screen.getByRole('button', { name: 'Crear partida de prueba' }))
  await screen.findByRole('region', { name: 'NEW_EVENT' })
  await waitFor(() => expect(screen.getByRole('button', { name: 'Jugar' })).toBeEnabled())
  fireEvent.click(screen.getByRole('button', { name: 'Jugar' }))
  expect(await screen.findByText('/home?gameId=NEW')).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'NEW_EVENT' })).not.toBeInTheDocument()
  expect(api.delete).not.toHaveBeenCalled()
})

it('retains the list while changing language and exposes only functional sections', async () => {
  mount()
  await screen.findByText('NEW_EVENT')
  fireEvent.change(screen.getByRole('combobox', { name: 'Idioma' }), { target: { value: 'en' } })
  expect(screen.getByRole('searchbox', { name: 'Search events' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Open event NEW_EVENT' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Prizes' })).toBeInTheDocument()
  expect(api.get).toHaveBeenCalledTimes(1)
})

it('toggles the color mode beside the language selector', async () => {
  mount()
  await screen.findByText('NEW_EVENT')

  const themeToggle = screen.getByRole('switch', { name: 'Modo oscuro' })
  expect(themeToggle.closest('header')).toContainElement(screen.getByRole('combobox', { name: 'Idioma' }))
  expect(themeToggle).toHaveAttribute('aria-checked', 'true')
  expect(document.documentElement.style.getPropertyValue('--color-background')).toBe('#0B0A12')
  fireEvent.click(themeToggle)
  expect(localStorage.getItem(STORAGE_KEY_THEME_MODE)).toBe('light')
  expect(document.documentElement).toHaveClass('light-mode')
  expect(document.documentElement.style.getPropertyValue('--color-background')).toBe('#F5F5F7')
  expect(themeToggle).toHaveAttribute('aria-checked', 'false')

  fireEvent.change(screen.getByRole('combobox', { name: 'Idioma' }), { target: { value: 'en' } })
  expect(screen.getByRole('switch', { name: 'Dark mode' })).toBeInTheDocument()
})

it('offers a collapsible mobile navigation with state and active location', async () => {
  mount()
  await screen.findByText('NEW_EVENT')
  const menu = screen.getByRole('button', { name: 'Menú' })
  expect(menu).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(menu)
  expect(menu).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByRole('link', { name: 'Juegos' })).toHaveAttribute('aria-current', 'page')
  fireEvent.click(screen.getByRole('link', { name: 'Configurar cuenta' }))
  expect(menu).toHaveAttribute('aria-expanded', 'false')
  expect(screen.getByRole('textbox', { name: 'Nombre' })).toHaveValue('Ana')
  fireEvent.click(menu)
  fireEvent.click(screen.getByRole('link', { name: 'Integraciones' }))
  expect(menu).toHaveAttribute('aria-expanded', 'false')
  await waitFor(() => expect(kivlyApi.getAccountConnection).toHaveBeenCalledOnce())
  expect(screen.getByRole('region', { name: 'Conexiones disponibles' })).toBeInTheDocument()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Cerrar configuración' })).not.toBeInTheDocument()
})

it('redirects unknown admin locations to the event list', async () => {
  mount('/admin/not-a-page')
  expect(await screen.findByRole('link', { name: 'Entrar en la partida NEW_EVENT' })).toBeInTheDocument()
})

it('shows the game logo, event identity, creation date and real player count', async () => {
  mount()
  const card = (await screen.findByText('NEW_EVENT')).closest('tr')!
  const showcase = document.getElementById('showcase-STACK')!
  expect(showcase).toHaveAttribute('aria-selected', 'true')
  expect(showcase).toHaveAccessibleName(/\(1\)$/)
  expect(showcase.querySelector('img')).toHaveAttribute('src')
  expect(within(card).queryByText('STACK')).not.toBeInTheDocument()
  expect(within(card).getByText('Activa')).toBeInTheDocument()
  expect(within(card).getByText('4 nov 2026')).toHaveAttribute('dateTime', game.createdAt)
  expect(within(card).getByText('17')).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Catálogo' })).not.toBeInTheDocument()
})

it('uses icon-only actions with accessible names and hover titles', async () => {
  mount()
  await screen.findByText('NEW_EVENT')
  for (const name of ['Crear partida', 'Pausar']) {
    const button = screen.getByRole('button', { name })
    expect(button).toHaveAttribute('title', name)
    expect(button).toHaveTextContent('')
    expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    expect(button.textContent).toBe('')
  }
  const open = screen.getByRole('link', { name: 'Entrar en la partida NEW_EVENT' })
  expect(open).toHaveAttribute('title', 'Entrar')
  expect(open.textContent).toBe('')
  expect(open.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  const configure = screen.getByRole('button', { name: 'Configurar partida NEW_EVENT' })
  expect(configure).toHaveAttribute('title', 'Configurar partida')
  expect(configure.textContent).toBe('')
  expect(configure.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  expect(screen.queryByRole('button', { name: 'Archivar' })).not.toBeInTheDocument()
})

it('opens configuration in place of the filtered list, without navigating to the home', async () => {
  vi.mocked(api.get).mockImplementation(async url => {
    if (url.includes('/configuration')) return {
      ok: true, game: { ...game, gameType: 'T1MER', lifecycleState: 'active' },
      configuration: {}, configRevision: 1, rewardConditionsRevision: 'revision',
    }
    return { ok: true, items: [{ ...game, gameType: 'T1MER' }] }
  })
  mount()
  await screen.findByText('NEW_EVENT')
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'NEW' } })
  const configure = screen.getByRole('button', { name: 'Configurar partida NEW_EVENT' })
  configure.focus()
  fireEvent.click(configure)
  expect(await screen.findByRole('region', { name: 'NEW_EVENT' })).toBeInTheDocument()
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  expect(document.getElementById('showcase-T1MER')).not.toBeVisible()
  expect(screen.getByRole('navigation', { name: 'Administración' }).closest('aside')).toHaveAttribute('inert')
  expect(screen.queryByText('/home?gameId=NEW')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
  await waitFor(() => expect(screen.queryByRole('region', { name: 'NEW_EVENT' })).not.toBeInTheDocument())
  await screen.findByText('NEW_EVENT')
  expect(screen.getByRole('searchbox')).toHaveValue('NEW')
  expect(screen.getByRole('navigation', { name: 'Administración' }).closest('aside')).not.toHaveAttribute('inert')
})

it('switches the event table when another game reaches the centre of the showcase', async () => {
  vi.mocked(api.get).mockResolvedValue({
    ok: true, items: [game, { gameId: 'OTHER', gameName: 'Otra', gameType: 'T1MER', playerCount: 8, createdAt: '2025-01-01T10:00:00Z' }],
  })
  mount()
  await screen.findByText('Otra')
  expect(screen.queryByText('NEW_EVENT')).not.toBeInTheDocument()
  const listbox = screen.getByRole('listbox', { name: 'Juegos' })
  const stack = screen.getAllByRole('option').find(option => option.id === 'showcase-STACK')!
  fireEvent.click(stack)
  expect(await screen.findByText('NEW_EVENT')).toBeInTheDocument()
  expect(screen.queryByText('Otra')).not.toBeInTheDocument()
  expect(stack).toHaveAttribute('aria-selected', 'true')
  expect(listbox).toHaveAttribute('aria-activedescendant', 'showcase-STACK')
  fireEvent.keyDown(listbox, { key: 'ArrowRight' })
  expect(listbox).toHaveAttribute('aria-activedescendant', 'showcase-BASKET')
  fireEvent.keyDown(listbox, { key: 'ArrowRight' })
  expect(listbox).toHaveAttribute('aria-activedescendant', 'showcase-DRIVE')
  fireEvent.keyDown(listbox, { key: 'ArrowRight' })
  expect(listbox).toHaveAttribute('aria-activedescendant', 'showcase-CROSS')
  fireEvent.keyDown(listbox, { key: 'ArrowRight' })
  expect(listbox).toHaveAttribute('aria-activedescendant', 'showcase-EMPAREJA2')
  expect(screen.getByText('Este juego no tiene partidas.')).toBeInTheDocument()
})

it.each(['new_event', 'NEW', 'new event'])('filters event names using %s', async query => {
  vi.mocked(api.get).mockResolvedValue({
    ok: true, items: [game, { gameId: 'OTHER', gameName: 'Otra', gameType: 'STACK', playerCount: 8, createdAt: '2025-01-01T10:00:00Z' }],
  })
  mount()
  await screen.findByText('Otra')
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: query } })
  expect(screen.getByText('NEW_EVENT')).toBeInTheDocument()
  expect(screen.queryByText('Otra')).not.toBeInTheDocument()
  expect(api.get).toHaveBeenCalledOnce()
})

it.each(['2026-11-04', '4 nov', '17', 'stack'])('does not filter other metadata using %s', async query => {
  mount()
  await screen.findByText('NEW_EVENT')
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: query } })
  expect(screen.getByRole('status')).toHaveTextContent('No hay partidas que coincidan')
  expect(screen.queryByRole('group', { name: 'Acciones de la partida seleccionada' })).not.toBeInTheDocument()
})

it('distinguishes no matches from no events and restores results on clearing', async () => {
  mount()
  await screen.findByText('NEW_EVENT')
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'absent' } })
  expect(screen.getByRole('status')).toHaveTextContent('No hay partidas que coincidan')
  expect(screen.queryByText('Todavía no tienes partidas')).not.toBeInTheDocument()
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } })
  expect(screen.getByText('NEW_EVENT')).toBeInTheDocument()
})

const sortableGames = [
  { ...game, gameId: 'B', gameName: 'Beta', isActive: false, lifecycleState: 'inactive', createdAt: '2026-11-01T08:00:00Z', playerCount: 2 },
  { ...game, gameId: 'A', gameName: 'Alpha', lifecycleState: 'active', createdAt: '2026-11-04T08:00:00Z', playerCount: 17 },
  { gameId: 'L', gameName: 'Legacy', gameType: 'STACK' },
]
const eventNames = () => screen.getAllByRole('rowheader').map(header => header.textContent)

it('places global actions above the table and selected event actions in its last cell', async () => {
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: sortableGames })
  mount('/admin/games?game=STACK')
  await screen.findByText('Alpha')
  expect(eventNames()).toEqual(['Alpha', 'Beta', 'Legacy'])
  const globalActions = screen.getByRole('group', { name: 'Acciones de partidas' })
  expect(within(globalActions).getByRole('button', { name: 'Crear partida' })).toBeInTheDocument()
  expect(within(globalActions).getByRole('button', { name: 'Ver partidas archivadas' })).toBeInTheDocument()
  expect(globalActions.closest('table')).toBeNull()
  expect(globalActions.parentElement).toContainElement(screen.getByRole('searchbox'))
  const selectedActions = screen.getByRole('group', { name: 'Acciones de la partida seleccionada' })
  const alpha = screen.getByRole('rowheader', { name: 'Alpha' }).closest('tr')!
  const beta = screen.getByRole('rowheader', { name: 'Beta' }).closest('tr')!
  expect(alpha.lastElementChild).toContainElement(selectedActions)
  expect(beta.lastElementChild).toBeEmptyDOMElement()
  expect(within(alpha).getByRole('button', { name: 'Pausar' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Archivar' })).not.toBeInTheDocument()
  fireEvent.click(beta)
  expect(alpha.lastElementChild).toBeEmptyDOMElement()
  expect(within(beta).getByRole('button', { name: 'Reanudar' })).toBeInTheDocument()
  expect(within(beta).getByRole('button', { name: 'Archivar' })).toBeEnabled()
  expect(screen.getAllByRole('group', { name: 'Acciones de la partida seleccionada' })).toHaveLength(1)
})

it.each([
  ['Nombre', ['Alpha', 'Beta', 'Legacy'], ['Legacy', 'Beta', 'Alpha']],
  ['Estado', ['Alpha', 'Beta', 'Legacy'], ['Beta', 'Alpha', 'Legacy']],
  ['Creada', ['Beta', 'Alpha', 'Legacy'], ['Alpha', 'Beta', 'Legacy']],
  ['Jugadores', ['Beta', 'Alpha', 'Legacy'], ['Alpha', 'Beta', 'Legacy']],
])('sorts %s in both directions with missing metadata last', async (column, ascending, descending) => {
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: sortableGames })
  mount('/admin/games?game=STACK')
  await screen.findByText('Alpha')
  expect(eventNames()).toEqual(['Alpha', 'Beta', 'Legacy'])
  expect(screen.getByRole('columnheader', { name: 'Creada' })).toHaveAttribute('aria-sort', 'descending')
  const button = screen.getByRole('button', { name: column })
  fireEvent.click(button)
  expect(eventNames()).toEqual(ascending)
  expect(button.closest('th')).toHaveAttribute('aria-sort', 'ascending')
  expect(document.querySelectorAll('[aria-sort]')).toHaveLength(1)
  fireEvent.click(button)
  expect(eventNames()).toEqual(descending)
  expect(button.closest('th')).toHaveAttribute('aria-sort', 'descending')
  expect(api.get).toHaveBeenCalledOnce()
})

it('keeps explicit selection while sorting and retains sorting while filtering names', async () => {
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: sortableGames })
  mount('/admin/games?game=STACK')
  await screen.findByText('Alpha')
  fireEvent.click(screen.getByRole('radio', { name: 'Seleccionar Beta' }))
  fireEvent.click(screen.getByRole('button', { name: 'Nombre' }))
  fireEvent.click(screen.getByRole('button', { name: 'Nombre' }))
  expect(screen.getByRole('radio', { name: 'Seleccionar Beta' })).toBeChecked()
  expect(screen.getByRole('group', { name: 'Acciones de la partida seleccionada' }).closest('tr'))
    .toContainElement(screen.getByRole('rowheader', { name: 'Beta' }))
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'a' } })
  expect(eventNames()).toEqual(['Legacy', 'Beta', 'Alpha'])
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ALPHÁ' } })
  expect(eventNames()).toEqual(['Alpha'])
  expect(screen.getByRole('radio', { name: 'Seleccionar Alpha' })).toBeChecked()
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } })
  expect(eventNames()).toEqual(['Legacy', 'Beta', 'Alpha'])
  expect(screen.getByRole('radio', { name: 'Seleccionar Beta' })).toBeChecked()
})

it('keeps tied sort values stable without mutating the API result', async () => {
  const tied = sortableGames.slice(0, 2).map(item => ({ ...item, createdAt: game.createdAt, playerCount: 17 }))
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: tied })
  mount('/admin/games?game=STACK')
  await screen.findByText('Beta')
  expect(eventNames()).toEqual(['Beta', 'Alpha'])
  fireEvent.click(screen.getByRole('button', { name: 'Jugadores' }))
  expect(eventNames()).toEqual(['Beta', 'Alpha'])
  fireEvent.click(screen.getByRole('button', { name: 'Jugadores' }))
  expect(eventNames()).toEqual(['Beta', 'Alpha'])
  expect(tied.map(item => item.gameName)).toEqual(['Beta', 'Alpha'])
})

it('orders archived events with restore and delete actions only in the selected row', async () => {
  const archived = sortableGames.slice(0, 2).map(item => ({ ...item, isActive: false, lifecycleState: 'inactive', archivedAt: '2026-11-20T08:00:00Z' }))
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: archived })
  mount('/admin/games?archived=1&game=STACK')
  await screen.findByText('Alpha')
  expect(eventNames()).toEqual(['Alpha', 'Beta'])
  const beta = screen.getByRole('rowheader', { name: 'Beta' }).closest('tr')!
  expect(beta.lastElementChild).toBeEmptyDOMElement()
  fireEvent.click(beta)
  expect(within(beta).getByRole('button', { name: 'Desarchivar' })).toBeEnabled()
  expect(within(beta).getByRole('button', { name: 'Borrar definitivamente' })).toBeEnabled()
  fireEvent.click(screen.getByRole('button', { name: 'Creada' }))
  expect(eventNames()).toEqual(['Beta', 'Alpha'])
  expect(screen.getByRole('radio', { name: 'Seleccionar Beta' })).toBeChecked()
})

it('opens creation in place of the list and closes with Escape, restoring focus and search', async () => {
  mount()
  await screen.findByText('NEW_EVENT')
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'new' } })
  const trigger = screen.getByRole('button', { name: 'Crear partida' })
  trigger.focus()
  fireEvent.click(trigger)
  const editor = screen.getByRole('region', { name: 'Crear partida · STACK' })
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  expect(window.document.body.style.overflow).not.toBe('hidden')
  expect(editor).toHaveFocus()
  fireEvent.keyDown(editor, { key: 'Escape' })
  expect(screen.queryByRole('region', { name: 'Crear partida · STACK' })).not.toBeInTheDocument()
  await waitFor(() => expect(trigger).toHaveFocus())
  expect(screen.getByRole('searchbox')).toHaveValue('new')
  expect(screen.getByRole('searchbox').closest('main')).toHaveClass('max-w-7xl', 'p-4', 'sm:p-8')
  expect(document.body.style.overflow).not.toBe('hidden')
})

it('redirects the old catalog URL to the integrated creation view', async () => {
  mount('/admin/games/catalog')
  expect(await screen.findByRole('region', { name: /Crear partida/ })).toBeInTheDocument()
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
  expect(screen.queryByRole('region', { name: /Crear partida/ })).not.toBeInTheDocument()
  expect(await screen.findByRole('searchbox')).toBeInTheDocument()
})

it.each(['form', 'setup'])('opens a direct %s link in the integrated editor', async parameter => {
  vi.mocked(api.get).mockImplementation(async url => {
    if (url.includes('/configuration')) return {
      ok: true, game: { ...game, gameType: 'T1MER', lifecycleState: 'active',
        ...(parameter === 'setup' ? { setupReview: { version: 1, revision: 'r1', confirmedSections: [], completed: false } } : {}),
      }, configuration: {}, configRevision: 1, rewardConditionsRevision: 'revision',
    }
    return { ok: true, items: [game] }
  })
  mount(`/admin/games?${parameter}=NEW`)
  expect(await screen.findByRole('region', { name: 'NEW_EVENT' })).toBeInTheDocument()
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  expect(screen.getByRole('navigation', { name: 'Administración' }).closest('aside')).toHaveAttribute('inert')
  if (parameter === 'form') {
    expect(screen.getByRole('tab', { name: 'Registro' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
    expect(await screen.findByRole('searchbox')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Administración' }).closest('aside')).not.toHaveAttribute('inert')
  } else {
    fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
    expect(screen.getByRole('alertdialog', { name: '¿Eliminar NEW_EVENT?' })).toBeInTheDocument()
  }
})

it('does not replace missing legacy metadata with invented dates or zero players', async () => {
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: [{ gameId: 'OLD', gameName: 'Legacy', gameType: 'STACK' }] })
  mount()
  const card = (await screen.findByText('Legacy')).closest('tr')!
  expect(within(card).getAllByText('No disponible')).toHaveLength(3)
})

it('confirms deactivation, then reactivates without resetting the event', async () => {
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: [{ ...game, gameType: 'T1MER' }] })
  vi.mocked(api.post).mockResolvedValueOnce({ game: { gameId: 'NEW', isActive: false, lifecycleState: 'inactive' } })
    .mockResolvedValueOnce({ game: { gameId: 'NEW', isActive: true, lifecycleState: 'active' } })
  mount()
  fireEvent.click(await screen.findByRole('button', { name: 'Pausar' }))
  expect(api.post).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar desactivación' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Reanudar' }))
  await screen.findByRole('button', { name: 'Pausar' })
  expect(api.post).toHaveBeenNthCalledWith(1, '/v2/events/NEW/close', { gameId: 'NEW' })
  expect(api.post).toHaveBeenNthCalledWith(2, '/v2/events/NEW/reopen', { gameId: 'NEW' })
})

it('requires confirmation to archive, supports cancel and removes only the confirmed event', async () => {
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: [{ ...game, isActive: false, lifecycleState: 'inactive' }] })
  vi.mocked(api.post).mockResolvedValue({ gameId: 'NEW', message: 'Game archived successfully' })
  mount()
  fireEvent.click(await screen.findByRole('button', { name: 'Archivar' }))
  expect(api.post).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
  expect(screen.queryByRole('button', { name: 'Confirmar archivo' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Archivar' }))
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar archivo' }))
  await screen.findByText('Todavía no tienes partidas')
  expect(api.post).toHaveBeenCalledWith('/v2/events/NEW/archive', { gameId: 'NEW' })
})

it('keeps the card on failed archival and requires a reload before retry', async () => {
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: [{ ...game, isActive: false, lifecycleState: 'inactive' }] })
  vi.mocked(api.post).mockRejectedValue(new Error('Unavailable'))
  mount()
  fireEvent.click(await screen.findByRole('button', { name: 'Archivar' }))
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar archivo' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo confirmar')
  expect(screen.getByText('NEW_EVENT')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Confirmar archivo' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Recargar partidas' }))
  expect(await screen.findByRole('button', { name: 'Archivar' })).toBeEnabled()
})

it('allows archiving a closing STACK game to stop it immediately', async () => {
  vi.mocked(api.post).mockResolvedValueOnce({ status: 'pending', operationId: 'job', game: { gameId: 'NEW', isActive: false, lifecycleState: 'closing' } })
  vi.mocked(api.post).mockResolvedValue({ gameId: 'NEW', message: 'Game archived successfully' })
  mount()
  fireEvent.click(await screen.findByRole('button', { name: 'Pausar' }))
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar desactivación' }))
  expect(await screen.findByRole('button', { name: 'Cerrando…' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Archivar' }))
  expect(screen.getByRole('dialog')).toHaveTextContent('Detiene el cierre y los trabajos pendientes.')
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar archivo' }))
  await screen.findByText('Todavía no tienes partidas')
  expect(api.post).toHaveBeenCalledWith('/v2/events/NEW/archive', { gameId: 'NEW' })
})

it('follows the accepted operation until closure is completed', async () => {
  const pending = { ok: true, operationId: 'job', status: 'pending', game: { ...game, isActive: false, lifecycleState: 'closing' } }
  vi.mocked(api.post).mockResolvedValueOnce(pending)
  vi.useFakeTimers()
  try {
    await act(async () => { mount() })
    fireEvent.click(screen.getByRole('button', { name: 'Pausar' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar desactivación' })) })
    vi.mocked(api.get).mockResolvedValueOnce(pending).mockResolvedValueOnce({
      ...pending, status: 'completed', game: { ...pending.game, lifecycleState: 'inactive' },
    })
    await act(async () => { await vi.advanceTimersByTimeAsync(10000) })
    expect(api.get).toHaveBeenLastCalledWith('/v2/events/NEW/operations/job')
    expect(screen.getByRole('button', { name: 'Cerrando…' })).toBeDisabled()
    await act(async () => { await vi.advanceTimersByTimeAsync(10000) })
    expect(screen.getByRole('button', { name: 'Reanudar' })).toBeEnabled()
  } finally {
    vi.useRealTimers()
  }
})

it('updates closing events in the background without unmounting their cards', async () => {
  vi.mocked(api.get).mockResolvedValue({
    ok: true, items: [{ ...game, isActive: false, lifecycleState: 'closing' }],
  })
  vi.useFakeTimers()
  try {
    await act(async () => { mount() })
    const card = screen.getByText('NEW_EVENT').closest('tr')
    let resolveRefresh!: (value: { ok: boolean; items: Array<typeof game & { lifecycleState: string }> }) => void
    vi.mocked(api.get).mockImplementationOnce(() => new Promise(resolve => { resolveRefresh = resolve }))
    await act(async () => { await vi.advanceTimersByTimeAsync(10000) })
    expect(screen.queryByText('Cargando partidas…')).not.toBeInTheDocument()
    expect(screen.getByText('NEW_EVENT').closest('tr')).toBe(card)
    await act(async () => {
      resolveRefresh({ ok: true, items: [{ ...game, isActive: false, lifecycleState: 'inactive' }] })
    })
    expect(screen.getByRole('button', { name: 'Reanudar' })).toBeEnabled()
    expect(screen.getByText('NEW_EVENT').closest('tr')).toBe(card)
  } finally {
    vi.useRealTimers()
  }
})

it('keeps closing event cards visible and reports background refresh failures', async () => {
  vi.mocked(api.get).mockResolvedValue({
    ok: true, items: [{ ...game, isActive: false, lifecycleState: 'closing' }],
  })
  vi.useFakeTimers()
  try {
    await act(async () => { mount() })
    const card = screen.getByText('NEW_EVENT').closest('tr')
    vi.mocked(api.get).mockRejectedValueOnce(new Error('Offline'))
    await act(async () => { await vi.advanceTimersByTimeAsync(10000) })
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo actualizar el estado')
    expect(screen.getByText('NEW_EVENT').closest('tr')).toBe(card)
    expect(screen.getByRole('button', { name: 'Recargar partidas' })).toBeEnabled()
  } finally {
    vi.useRealTimers()
  }
})

const archivedGame = { ...game, isActive: false, lifecycleState: 'inactive', archivedAt: '2026-01-01T00:00:00Z' }

it('switches lists using an accessible archive icon and retains search', async () => {
  vi.mocked(api.get).mockImplementation(async path => ({
    ok: true, items: path.includes('archived=true') ? [archivedGame] : [game],
  }))
  mount()
  await screen.findByText('NEW_EVENT')
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'new' } })
  fireEvent.click(screen.getByRole('button', { name: 'Ver partidas archivadas' }))
  expect(await screen.findByRole('button', { name: 'Desarchivar' })).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Volver a partidas' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.queryByRole('button', { name: 'Reanudar' })).not.toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /Entrar en/ })).not.toBeInTheDocument()
  expect(screen.getByRole('searchbox')).toHaveValue('new')
  fireEvent.click(screen.getByRole('button', { name: 'Volver a partidas' }))
  expect(await screen.findByRole('button', { name: 'Pausar' })).toBeEnabled()
  expect(api.get).toHaveBeenNthCalledWith(2, '/v2/events?archived=true&reviewVersion=2')
})

it('restores an archived card without activating it', async () => {
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: [archivedGame] })
  vi.mocked(api.post).mockResolvedValue({
    message: 'Game unarchived successfully', game: { ...game, isActive: false, lifecycleState: 'inactive' },
  })
  mount('/admin/games?archived=1')
  fireEvent.click(await screen.findByRole('button', { name: 'Desarchivar' }))
  expect(await screen.findByText('No tienes partidas archivadas')).toBeInTheDocument()
  expect(api.post).toHaveBeenCalledOnce()
  expect(api.post).toHaveBeenCalledWith('/v2/events/NEW/unarchive', { gameId: 'NEW' })
})

it('requires the exact event name and explains permanent deletion effects', async () => {
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: [archivedGame] })
  vi.mocked(api.delete).mockResolvedValue({ gameId: 'NEW', message: 'Game permanently deleted successfully' })
  mount('/admin/games?archived=1')
  fireEvent.click(await screen.findByRole('button', { name: 'Borrar definitivamente' }))
  expect(screen.getByRole('dialog')).toHaveTextContent('Se borrarán sus datos locales. Kivly no se modifica; las entregas externas podrían completarse.')
  const card = screen.getByRole('rowheader', { name: 'NEW_EVENT' }).closest('tr')
  expect(card).not.toBeNull()
  expect(within(card as HTMLElement).queryByRole('dialog')).not.toBeInTheDocument()
  const confirm = screen.getByRole('button', { name: 'Confirmar borrado definitivo' })
  expect(confirm).toBeDisabled()
  const name = screen.getByRole('textbox', { name: 'Escribe NEW_EVENT para confirmar' })
  fireEvent.change(name, { target: { value: 'NEW' } })
  expect(confirm).toBeDisabled()
  expect(api.delete).not.toHaveBeenCalled()
  fireEvent.change(name, { target: { value: 'NEW_EVENT' } })
  fireEvent.click(confirm)
  expect(await screen.findByText('No tienes partidas archivadas')).toBeInTheDocument()
  expect(api.delete).toHaveBeenCalledWith('/v2/events/NEW', { permanent: true, confirmation: 'NEW_EVENT' })
})

it('explains a partially started deletion that can be retried', async () => {
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: [archivedGame] })
  vi.mocked(api.delete).mockRejectedValue(Object.assign(new Error('Deletion in progress'), { code: 'GameDeletionInProgress' }))
  mount('/admin/games?archived=1')
  fireEvent.click(await screen.findByRole('button', { name: 'Borrar definitivamente' }))
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'NEW_EVENT' } })
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar borrado definitivo' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('El borrado está iniciado')
  expect(screen.getByRole('rowheader', { name: 'NEW_EVENT' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Confirmar borrado definitivo' })).toBeDisabled()
})

it.each([
  ['Pausar', 'Se detendrán las nuevas participaciones; las iniciadas finalizarán.'],
  ['Archivar', 'Detiene el cierre y los trabajos pendientes.'],
])('shows a compact %s confirmation outside the game card', async (action, message) => {
  vi.mocked(api.get).mockResolvedValue({
    ok: true,
    items: action === 'Archivar' ? [{ ...game, isActive: false, lifecycleState: 'inactive' }] : [game],
  })
  mount()
  const actionButton = await screen.findByRole('button', {
    name: action,
  })
  const card = screen.getByRole('rowheader', { name: 'NEW_EVENT' }).closest('tr')
  expect(card).not.toBeNull()
  fireEvent.click(actionButton)
  expect(screen.getByRole('dialog')).toHaveTextContent(message)
  expect(within(card as HTMLElement).queryByRole('dialog')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
})

it('does not allow restoration of a partially deleted event', async () => {
  vi.mocked(api.get).mockResolvedValue({
    ok: true, items: [{ ...archivedGame, deletionStartedAt: '2026-01-02T00:00:00Z' }],
  })
  mount('/admin/games?archived=1')
  expect(await screen.findByRole('button', { name: 'Desarchivar' })).toBeDisabled()
  expect(screen.getByRole('status')).toHaveTextContent('Borrado iniciado')
  expect(screen.getByRole('button', { name: 'Borrar definitivamente' })).toBeEnabled()
})

it('never shows stale current cards or a late response in the archived view', async () => {
  let resolveCurrent: ((value: { ok: boolean; items: typeof game[] }) => void) | undefined
  vi.mocked(api.get).mockImplementation(path => path.includes('archived=true')
    ? Promise.resolve({ ok: true, items: [] })
    : new Promise(resolve => { resolveCurrent = resolve }))
  mount()
  fireEvent.click(screen.getByRole('button', { name: 'Ver partidas archivadas' }))
  await screen.findByText('No tienes partidas archivadas')
  resolveCurrent?.({ ok: true, items: [game] })
  await waitFor(() => expect(screen.queryByText('NEW_EVENT')).not.toBeInTheDocument())
})
