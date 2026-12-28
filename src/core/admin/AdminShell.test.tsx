import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { api } from '../../api/api'
import { kivlyApi } from '../../api/kivlyApi'
import { STORAGE_KEY_THEME_MODE } from '../storageKeys'
import AdminShell from './AdminShell'
import type { OperatorGame } from '../../api/operatorGames'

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

async function openEvent(name = 'NEW_EVENT') {
  const trigger = await screen.findByRole('button', { name: `Configurar partida ${name}` })
  const responses = await Promise.all(vi.mocked(api.get).mock.results.filter(result => result.type === 'return').map(async result =>
    await result.value as { items?: OperatorGame[] } | undefined))
  const selected: OperatorGame = responses.flatMap(response => response?.items ?? []).find(item => item.gameName === name) ?? game
  const original = vi.mocked(api.get).getMockImplementation()
  vi.mocked(api.get).mockImplementation(async (url, ...args) => url.includes('/configuration')
    ? { ok: true, game: { ...selected, gameType: 'T1MER', lifecycleState: selected.lifecycleState ?? 'active' },
      configuration: {}, configRevision: 1, rewardConditionsRevision: 'revision' }
    : original?.(url, ...args))
  await act(async () => { fireEvent.click(trigger) })
  expect(screen.getByRole('region', { name })).toBeInTheDocument()
}

it('opens account settings from the sidebar identity block', async () => {
  mount()
  await screen.findByText('NEW_EVENT')
  const gameToolbar = screen.getByRole('group', { name: 'Acciones de partidas' })
  expect(within(gameToolbar).getByRole('button', { name: 'Ver partidas archivadas' })).toBeInTheDocument()
  expect(within(gameToolbar).queryByRole('button', { name: 'Crear partida' })).not.toBeInTheDocument()
  const heading = screen.getByRole('heading', { name: 'Mis partidas' })
  expect(heading.nextElementSibling).toContainElement(screen.getByRole('combobox', { name: 'Juego' }))
  expect(heading.nextElementSibling).toContainElement(screen.getByRole('combobox', { name: 'Estado' }))
  expect(screen.queryByRole('group', { name: 'Acciones de NEW_EVENT' })).not.toBeInTheDocument()
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  expect(screen.queryByRole('combobox', { name: 'Idioma' })).not.toBeInTheDocument()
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
  expect(screen.getByRole('form', { name: 'Perfil' })).toContainElement(screen.getByRole('combobox', { name: 'Idioma' }))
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
  await openEvent()
  fireEvent.click(await screen.findByRole('button', { name: 'Accesos y códigos QR' }))
  expect(screen.getByRole('link', { name: /\/home\?gameId=NEW/ })).toHaveAttribute('href', `${window.location.origin}/home?gameId=NEW`)
  expect(localStorage.getItem('gameId')).toBe('OLD')
})

it('opens the integrated creation and configuration view from the game catalog', async () => {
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
  fireEvent.click(screen.getByRole('button', { name: 'Ver explicación y crear partida de STACK' }))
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

it('queues missing previews serially and keeps failed previews accessible through settings', async () => {
  const thumbnail = { revision: 'a'.repeat(64) }
  const other = { ...game, gameId: 'OLD', gameName: 'Other', createdAt: '2025-01-01' }
  let rejectFirst!: (error: Error) => void
  vi.mocked(api.get).mockResolvedValueOnce({ ok: true, items: [{ ...other, thumbnail }, { ...game, thumbnail }] })
    .mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectFirst = reject }))
    .mockImplementation(async url => ({
      ok: true, game: { ...(url.includes('/OLD/') ? other : game), lifecycleState: 'active' }, configuration: {},
      configRevision: 1, rewardConditionsRevision: 'r', formConfig: {},
      thumbnail: { ...thumbnail, url: 'https://media.example/saved.png' },
    }))
  mount()
  await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2))
  expect(api.get).toHaveBeenLastCalledWith('/v2/events/NEW/configuration?reviewVersion=2&thumbnailPreview=true')
  rejectFirst(new Error('Offline'))
  await screen.findByText('Abre la configuración para reintentarlo.')
  expect(screen.getByRole('button', { name: 'Configurar partida NEW_EVENT' })).toBeEnabled()
  expect(await screen.findByRole('img', { name: 'Vista móvil de Other' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Reintentar miniatura' })).not.toBeInTheDocument()
  expect(api.post).not.toHaveBeenCalled()
})

it('queues a missing thumbnail for an archived game', async () => {
  const thumbnail = { revision: 'a'.repeat(64) }
  const archived = { ...game, isActive: false, lifecycleState: 'inactive', archivedAt: '2026-01-01', thumbnail }
  vi.mocked(api.get).mockResolvedValueOnce({ ok: true, items: [archived] })
    .mockResolvedValueOnce({
      ok: true, game: archived, configuration: {}, configRevision: 1, rewardConditionsRevision: 'r',
      formConfig: {}, thumbnail: { ...thumbnail, url: 'https://media.example/saved.png' },
    })
  mount('/admin/games?archived=1')
  expect(await screen.findByRole('img', { name: 'Vista móvil de NEW_EVENT' })).toBeInTheDocument()
  expect(api.get).toHaveBeenLastCalledWith('/v2/events/NEW/configuration?reviewVersion=2&thumbnailPreview=true')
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
  fireEvent.click(screen.getByRole('button', { name: 'Ver explicación y crear partida de STACK' }))
  fireEvent.click(screen.getByRole('button', { name: 'Crear partida de prueba' }))
  await screen.findByRole('region', { name: 'NEW_EVENT' })
  await waitFor(() => expect(screen.getByRole('button', { name: 'Jugar' })).toBeEnabled())
  fireEvent.click(screen.getByRole('button', { name: 'Jugar' }))
  expect(await screen.findByText('/home?gameId=NEW')).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'NEW_EVENT' })).not.toBeInTheDocument()
  expect(api.delete).not.toHaveBeenCalled()
})

it('applies the account language to other admin pages without displaying the selector', async () => {
  mount()
  await screen.findByText('NEW_EVENT')
  fireEvent.click(screen.getByRole('link', { name: 'Configurar cuenta' }))
  fireEvent.change(screen.getByRole('combobox', { name: 'Idioma' }), { target: { value: 'en' } })
  fireEvent.click(screen.getByRole('link', { name: 'Games' }))
  expect(await screen.findByRole('button', { name: 'Configure event NEW_EVENT' })).toBeInTheDocument()
  expect(screen.getByRole('combobox', { name: 'Game' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Prizes' })).toBeInTheDocument()
  expect(screen.queryByRole('combobox', { name: 'Language' })).not.toBeInTheDocument()
})

it('keeps admin and the event editor light without changing the saved theme', async () => {
  localStorage.setItem(STORAGE_KEY_THEME_MODE, 'dark')
  mount()
  await screen.findByText('NEW_EVENT')
  expect(document.querySelector('.games-hub')).toBeInTheDocument()
  expect(screen.queryByRole('switch', { name: 'Modo oscuro' })).not.toBeInTheDocument()
  expect(localStorage.getItem(STORAGE_KEY_THEME_MODE)).toBe('dark')
  fireEvent.click(screen.getByRole('link', { name: 'Configurar cuenta' }))
  expect(document.querySelector('.games-hub')).not.toBeInTheDocument()
  expect(document.querySelector('.admin-shell')).toHaveClass('md:grid-cols-[176px_minmax(0,1fr)]')
  expect(screen.getByRole('link', { name: 'Juegos' }).querySelector('svg')).toBeInTheDocument()
  expect(document.querySelector('.admin-sidebar img')).toHaveAttribute('src', '/images/stand-logo-dark.png')
  expect(screen.queryByRole('switch', { name: 'Modo oscuro' })).not.toBeInTheDocument()
  expect(screen.getByRole('form', { name: 'Perfil' })).toContainElement(screen.getByRole('combobox', { name: 'Idioma' }))
  expect(localStorage.getItem(STORAGE_KEY_THEME_MODE)).toBe('dark')
  fireEvent.click(screen.getByRole('link', { name: 'Juegos' }))
  await openEvent()
  expect(document.querySelector('.admin-workspace')).not.toBeInTheDocument()
  expect(screen.getByRole('heading', { level: 1, name: 'NEW_EVENT' })).toBeInTheDocument()
  expect(screen.queryByRole('switch', { name: 'Modo oscuro' })).not.toBeInTheDocument()
  expect(screen.queryByRole('combobox', { name: 'Idioma' })).not.toBeInTheDocument()
  expect(localStorage.getItem(STORAGE_KEY_THEME_MODE)).toBe('dark')
  expect(document.documentElement).toHaveClass('light-mode')
  expect(document.documentElement.style.getPropertyValue('--color-background')).toBe('#F5F5F7')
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
  expect(await screen.findByRole('button', { name: 'Configurar partida NEW_EVENT' })).toBeInTheDocument()
})

it('shows the game logo, event identity, creation date and real player count', async () => {
  mount()
  const card = await screen.findByRole('article', { name: 'NEW_EVENT' })
  const showcase = document.getElementById('showcase-STACK')!
  expect(showcase).toHaveAccessibleName('Ver explicación y crear partida de STACK')
  expect(showcase.querySelector('img')).toHaveAttribute('src')
  expect(within(card).getByText('STACK')).toBeInTheDocument()
  expect(within(card).getByText('Activa')).toBeInTheDocument()
  expect(within(card).getByText('4 nov 2026')).toHaveAttribute('dateTime', game.createdAt)
  expect(within(card).getByText('17')).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Catálogo' })).not.toBeInTheDocument()
})

it('uses icon-only actions with accessible names and hover titles', async () => {
  mount()
  const card = await screen.findByRole('article', { name: 'NEW_EVENT' })
  expect(within(card).queryByRole('link')).not.toBeInTheDocument()
  expect(within(card).getAllByRole('button')).toHaveLength(1)
  await openEvent()
  const heading = screen.getByRole('heading', { name: 'NEW_EVENT' })
  expect(within(heading.parentElement!).getByText('Activa')).toBeInTheDocument()
  expect(heading.parentElement).toContainElement(screen.getByRole('button', { name: 'Pausar' }))
  expect(screen.getByRole('button', { name: 'Pausar' })).toHaveClass('opacity-60')
  for (const name of ['Pausar']) {
    const button = screen.getByRole('button', { name })
    expect(button).toHaveAttribute('title', name)
    expect(button).toHaveTextContent('')
    expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    expect(button.textContent).toBe('')
  }
  const open = screen.getByRole('button', { name: 'Accesos y códigos QR' })
  expect(open.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  expect(screen.getByRole('region', { name: 'NEW_EVENT' })).toContainElement(open)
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
  fireEvent.change(screen.getByRole('combobox', { name: 'Juego' }), { target: { value: 'T1MER' } })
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
  expect(screen.getByRole('combobox', { name: 'Juego' })).toHaveValue('T1MER')
  expect(screen.getByRole('navigation', { name: 'Administración' }).closest('aside')).not.toHaveAttribute('inert')
})

it('opens creation from a logo without changing the independent library filter', async () => {
  vi.mocked(api.get).mockResolvedValue({
    ok: true, items: [game, { gameId: 'OTHER', gameName: 'Otra', gameType: 'T1MER', playerCount: 8, createdAt: '2025-01-01T10:00:00Z' }],
  })
  mount()
  await screen.findByText('Otra')
  expect(eventNames()).toEqual(['NEW_EVENT', 'Otra'])
  fireEvent.change(screen.getByRole('combobox', { name: 'Juego' }), { target: { value: 'T1MER' } })
  fireEvent.click(screen.getByRole('button', { name: 'Ver explicación y crear partida de STACK' }))
  expect(screen.getByRole('region', { name: 'Crear partida · STACK' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
  await screen.findByText('Otra')
  expect(eventNames()).toEqual(['Otra'])
})

it('combines game and status filters and distinguishes closing from paused', async () => {
  vi.mocked(api.get).mockResolvedValue({
    ok: true, items: [...sortableGames, { ...game, gameType: 'T1MER', isActive: false, lifecycleState: 'closing' }],
  })
  mount()
  await screen.findByText('NEW_EVENT')
  const status = screen.getByRole('combobox', { name: 'Estado' })
  const type = screen.getByRole('combobox', { name: 'Juego' })
  fireEvent.change(status, { target: { value: 'paused' } })
  expect(eventNames()).toEqual(['Beta'])
  fireEvent.change(type, { target: { value: 'T1MER' } })
  expect(screen.getByRole('status')).toHaveTextContent('No hay partidas que coincidan')
  expect(screen.queryByText('Todavía no tienes partidas')).not.toBeInTheDocument()
  fireEvent.change(status, { target: { value: 'closing' } })
  expect(eventNames()).toEqual(['NEW_EVENT'])
  fireEvent.change(type, { target: { value: '' } })
  fireEvent.change(status, { target: { value: '' } })
  expect(eventNames()).toEqual(['Alpha', 'NEW_EVENT', 'Beta', 'Legacy'])
  expect(api.get).toHaveBeenCalledOnce()
})

const sortableGames = [
  { ...game, gameId: 'B', gameName: 'Beta', isActive: false, lifecycleState: 'inactive', createdAt: '2026-11-01T08:00:00Z', playerCount: 2 },
  { ...game, gameId: 'A', gameName: 'Alpha', lifecycleState: 'active', createdAt: '2026-11-04T08:00:00Z', playerCount: 17 },
  { gameId: 'L', gameName: 'Legacy', gameType: 'STACK' },
]
const eventNames = () => screen.getAllByRole('article').map(card => within(card).getByRole('heading').textContent)

it('opens event actions from the card instead of showing them in the library', async () => {
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: sortableGames })
  mount('/admin/games?game=STACK')
  await screen.findByText('Alpha')
  expect(eventNames()).toEqual(['Alpha', 'Beta', 'Legacy'])
  const globalActions = screen.getByRole('group', { name: 'Acciones de partidas' })
  expect(within(globalActions).queryByRole('button', { name: 'Crear partida' })).not.toBeInTheDocument()
  expect(within(globalActions).getByRole('button', { name: 'Ver partidas archivadas' })).toBeInTheDocument()
  const alpha = screen.getByRole('article', { name: 'Alpha' })
  const beta = screen.getByRole('article', { name: 'Beta' })
  expect(within(alpha).queryByRole('button', { name: 'Pausar' })).not.toBeInTheDocument()
  expect(within(alpha).queryByRole('button', { name: 'Archivar' })).not.toBeInTheDocument()
  expect(within(beta).queryByRole('button', { name: 'Reanudar' })).not.toBeInTheDocument()
  await openEvent('Beta')
  expect(screen.getByRole('button', { name: 'Archivar' })).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Reanudar' })).toBeEnabled()
})

it('breaks creation ties by event ID without mutating the API result', async () => {
  const tied = sortableGames.slice(0, 2).map(item => ({ ...item, createdAt: game.createdAt, playerCount: 17 }))
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: tied })
  mount('/admin/games?game=STACK')
  await screen.findByText('Beta')
  expect(eventNames()).toEqual(['Alpha', 'Beta'])
  expect(tied.map(item => item.gameName)).toEqual(['Beta', 'Alpha'])
})

it('orders archived events and offers restore and delete without fetching missing previews', async () => {
  const archived = sortableGames.slice(0, 2).map(item => ({ ...item, isActive: false, lifecycleState: 'inactive', archivedAt: '2026-11-20T08:00:00Z' }))
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: archived })
  mount('/admin/games?archived=1&game=STACK')
  await screen.findByText('Alpha')
  expect(eventNames()).toEqual(['Alpha', 'Beta'])
  const beta = screen.getByRole('article', { name: 'Beta' })
  expect(within(beta).queryByRole('button', { name: 'Desarchivar' })).not.toBeInTheDocument()
  expect(within(beta).getByText('Sin miniatura')).toBeInTheDocument()
  expect(api.get).toHaveBeenCalledOnce()
  fireEvent.click(within(beta).getByRole('button', { name: 'Configurar partida Beta' }))
  expect(screen.getByRole('button', { name: 'Desarchivar' })).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Borrar definitivamente' })).toBeEnabled()
  expect(api.get).toHaveBeenCalledOnce()
})

it('opens creation in place of the list and closes with Escape, restoring focus and filters', async () => {
  mount()
  await screen.findByText('NEW_EVENT')
  fireEvent.change(screen.getByRole('combobox', { name: 'Estado' }), { target: { value: 'active' } })
  const trigger = screen.getByRole('button', { name: 'Ver explicación y crear partida de STACK' })
  trigger.focus()
  fireEvent.click(trigger)
  const editor = screen.getByRole('region', { name: 'Crear partida · STACK' })
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  expect(window.document.body.style.overflow).not.toBe('hidden')
  expect(editor).toHaveFocus()
  fireEvent.keyDown(editor, { key: 'Escape' })
  expect(screen.queryByRole('region', { name: 'Crear partida · STACK' })).not.toBeInTheDocument()
  await waitFor(() => expect(trigger).toHaveFocus())
  expect(screen.getByRole('combobox', { name: 'Estado' })).toHaveValue('active')
  expect(document.body.style.overflow).not.toBe('hidden')
})

it('redirects the old catalog URL to the integrated creation view', async () => {
  mount('/admin/games/catalog')
  expect(await screen.findByRole('region', { name: /Crear partida/ })).toBeInTheDocument()
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
  expect(screen.queryByRole('region', { name: /Crear partida/ })).not.toBeInTheDocument()
  expect(await screen.findByRole('combobox', { name: 'Juego' })).toBeInTheDocument()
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
    expect(await screen.findByRole('combobox', { name: 'Juego' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Administración' }).closest('aside')).not.toHaveAttribute('inert')
  } else {
    fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
    expect(screen.getByRole('alertdialog', { name: '¿Eliminar NEW_EVENT?' })).toBeInTheDocument()
  }
})

it('does not replace missing legacy metadata with invented dates or zero players', async () => {
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: [{ gameId: 'OLD', gameName: 'Legacy', gameType: 'STACK' }] })
  mount()
  const card = await screen.findByRole('article', { name: 'Legacy' })
  expect(within(card).getAllByText('No disponible')).toHaveLength(3)
})

it('confirms deactivation, then reactivates without resetting the event', async () => {
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: [{ ...game, gameType: 'T1MER' }] })
  vi.mocked(api.post).mockResolvedValueOnce({ game: { gameId: 'NEW', isActive: false, lifecycleState: 'inactive' } })
    .mockResolvedValueOnce({ game: { gameId: 'NEW', isActive: true, lifecycleState: 'active' } })
  mount()
  await openEvent()
  fireEvent.click(await screen.findByRole('button', { name: 'Pausar' }))
  expect(api.post).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar desactivación' }))
  const resume = await screen.findByRole('button', { name: 'Reanudar' })
  expect(screen.getByText('Partida pausada')).toBeInTheDocument()
  fireEvent.click(resume)
  await screen.findByRole('button', { name: 'Pausar' })
  expect(within(screen.getByRole('heading', { name: 'NEW_EVENT' }).parentElement!).getByText('Activa')).toBeInTheDocument()
  expect(api.post).toHaveBeenNthCalledWith(1, '/v2/events/NEW/close', { gameId: 'NEW' })
  expect(api.post).toHaveBeenNthCalledWith(2, '/v2/events/NEW/reopen', { gameId: 'NEW' })
})

it('requires confirmation to archive, supports cancel and removes only the confirmed event', async () => {
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: [{ ...game, isActive: false, lifecycleState: 'inactive' }] })
  vi.mocked(api.post).mockResolvedValue({ gameId: 'NEW', message: 'Game archived successfully' })
  mount()
  await openEvent()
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
  await openEvent()
  fireEvent.click(await screen.findByRole('button', { name: 'Archivar' }))
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar archivo' }))
  expect(await screen.findByText(/No se pudo confirmar el cambio/)).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'NEW_EVENT' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Confirmar archivo' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Recargar partidas' }))
  expect(await screen.findByRole('button', { name: 'Archivar' })).toBeEnabled()
})

it('allows archiving a closing STACK game to stop it immediately', async () => {
  vi.mocked(api.post).mockResolvedValueOnce({ status: 'pending', operationId: 'job', game: { gameId: 'NEW', isActive: false, lifecycleState: 'closing' } })
  vi.mocked(api.post).mockResolvedValue({ gameId: 'NEW', message: 'Game archived successfully' })
  mount()
  await openEvent()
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
  mount()
  await openEvent()
  vi.useFakeTimers()
  try {
    fireEvent.click(screen.getByRole('button', { name: 'Pausar' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar desactivación' })) })
    const original = vi.mocked(api.get).getMockImplementation()
    let polls = 0
    vi.mocked(api.get).mockImplementation(async (url, ...args) => url.endsWith('/operations/job')
      ? ++polls === 1 ? pending : { ...pending, status: 'completed', game: { ...pending.game, lifecycleState: 'inactive' } }
      : original?.(url, ...args))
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
    const card = screen.getByRole('article')
    let resolveRefresh!: (value: { ok: boolean; items: Array<typeof game & { lifecycleState: string }> }) => void
    vi.mocked(api.get).mockImplementationOnce(() => new Promise(resolve => { resolveRefresh = resolve }))
    await act(async () => { await vi.advanceTimersByTimeAsync(10000) })
    expect(screen.queryByText('Cargando partidas…')).not.toBeInTheDocument()
    expect(screen.getByRole('article')).toBe(card)
    await act(async () => {
      resolveRefresh({ ok: true, items: [{ ...game, isActive: false, lifecycleState: 'inactive' }] })
    })
    expect(within(card).getByText('Pausada')).toBeInTheDocument()
    expect(screen.getByRole('article')).toBe(card)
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
    const card = screen.getByRole('article')
    vi.mocked(api.get).mockRejectedValueOnce(new Error('Offline'))
    await act(async () => { await vi.advanceTimersByTimeAsync(10000) })
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo actualizar el estado')
    expect(screen.getByRole('article')).toBe(card)
    expect(screen.getByRole('button', { name: 'Recargar partidas' })).toBeEnabled()
  } finally {
    vi.useRealTimers()
  }
})

const archivedGame = { ...game, isActive: false, lifecycleState: 'inactive', archivedAt: '2026-01-01T00:00:00Z' }

it('switches lists using an accessible archive icon and retains the game filter', async () => {
  vi.mocked(api.get).mockImplementation(async path => ({
    ok: true, items: path.includes('archived=true') ? [archivedGame] : [game],
  }))
  mount()
  await screen.findByText('NEW_EVENT')
  fireEvent.change(screen.getByRole('combobox', { name: 'Juego' }), { target: { value: 'STACK' } })
  fireEvent.click(screen.getByRole('button', { name: 'Ver partidas archivadas' }))
  expect(await screen.findByRole('article', { name: 'NEW_EVENT' })).toHaveTextContent('Archivada')
  expect(screen.getByRole('button', { name: 'Volver a partidas' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.queryByRole('button', { name: 'Reanudar' })).not.toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /Entrar en/ })).not.toBeInTheDocument()
  expect(screen.getByRole('combobox', { name: 'Juego' })).toHaveValue('STACK')
  fireEvent.click(screen.getByRole('button', { name: 'Volver a partidas' }))
  expect(await screen.findByRole('article', { name: 'NEW_EVENT' })).toHaveTextContent('Activa')
  expect(api.get).toHaveBeenNthCalledWith(2, '/v2/events?archived=true&reviewVersion=2')
})

it('restores an archived card without activating it', async () => {
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: [archivedGame] })
  vi.mocked(api.post).mockResolvedValue({
    message: 'Game unarchived successfully', game: { ...game, isActive: false, lifecycleState: 'inactive' },
  })
  mount('/admin/games?archived=1')
  await openEvent()
  fireEvent.click(await screen.findByRole('button', { name: 'Desarchivar' }))
  expect(await screen.findByText('No tienes partidas archivadas')).toBeInTheDocument()
  expect(api.post).toHaveBeenCalledOnce()
  expect(api.post).toHaveBeenCalledWith('/v2/events/NEW/unarchive', { gameId: 'NEW' })
})

it('requires the exact event name and explains permanent deletion effects', async () => {
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: [archivedGame] })
  vi.mocked(api.delete).mockResolvedValue({ gameId: 'NEW', message: 'Game permanently deleted successfully' })
  mount('/admin/games?archived=1')
  await openEvent()
  fireEvent.click(await screen.findByRole('button', { name: 'Borrar definitivamente' }))
  expect(screen.getByRole('dialog')).toHaveTextContent('Se borrarán sus datos locales. Kivly no se modifica; las entregas externas podrían completarse.')
  const card = screen.getByRole('article', { name: 'NEW_EVENT', hidden: true })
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
  await openEvent()
  fireEvent.click(await screen.findByRole('button', { name: 'Borrar definitivamente' }))
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'NEW_EVENT' } })
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar borrado definitivo' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('El borrado está iniciado')
  expect(screen.getByRole('region', { name: 'NEW_EVENT' })).toBeInTheDocument()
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
  await openEvent()
  const actionButton = await screen.findByRole('button', {
    name: action,
  })
  const card = screen.getByRole('article', { name: 'NEW_EVENT', hidden: true })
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
  await openEvent()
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
