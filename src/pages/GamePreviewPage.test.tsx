import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import GamePreviewPage from './GamePreviewPage'
import { getGameById } from '../games'
import { normalizeGameType } from '../core/gameTypeMap'
import { useAuth } from '../auth/AuthContext'
import { listOperatorGames } from '../api/operatorGames'
import { loadPreviewPairs } from '../games/empareja2/previewCatalog'

vi.mock('../auth/AuthContext', () => ({ useAuth: vi.fn(() => ({ isAuthenticated: false, isInitializing: false })) }))
vi.mock('../api/operatorGames', () => ({ listOperatorGames: vi.fn() }))
vi.mock('../games/empareja2/previewCatalog', async importOriginal => ({
  ...await importOriginal<typeof import('../games/empareja2/previewCatalog')>(), loadPreviewPairs: vi.fn(),
}))

vi.mock('../core/admin/GamePlayPreview', () => ({
  default: ({ gameType, settings }: { gameType: string; settings?: Record<string, unknown> }) => (
    <div
      data-testid="game-preview"
      data-game-type={gameType}
      data-pair={Array.isArray(settings?.catalogPairs) ? settings.catalogPairs[0].characters[0].name : ''}
      data-settings={settings === undefined ? 'static' : 'interactive'}
      data-words={Array.isArray(settings?.words) ? (settings.words as string[]).join(',') : ''}
    />
  ),
}))

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  })
})

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('resolves BASKET through the real canonical game registry', () => {
  expect(normalizeGameType(' basket ')).toBe('BASKET')
  expect(getGameById('BASKET')).toMatchObject({
    id: 'BASKET', showRanking: true, assets: { logo: '/images/basket-logo.png' },
  })
})

it.each(['RULETA', 'T1MER', 'STACK', 'BASKET', 'DRIVE', 'LETRAS', 'IMPOSTOR'])(
  'makes the %s preview available on a public route',
  (gameType) => {
    render(
      <MemoryRouter initialEntries={[`/preview/${gameType}?lang=en`]}>
        <Routes><Route path="/preview/:gameType" element={<GamePreviewPage />} /></Routes>
      </MemoryRouter>,
    )

    expect(screen.queryByText('Sample game · Your actions are not saved and no real prizes are awarded.')).not.toBeInTheDocument()
    const preview = screen.getByTestId('game-preview')
    expect(preview).toHaveAttribute('data-game-type', gameType)
    expect(preview).toHaveAttribute('data-settings', 'interactive')
  },
)

function showPairs(query = '') {
  render(<MemoryRouter initialEntries={['/preview/EMPAREJA2' + query]}>
    <Routes><Route path="/preview/:gameType" element={<GamePreviewPage />} /></Routes>
  </MemoryRouter>)
}

it('preserves the separate embedded public demo', () => {
  showPairs('?embedded=1')
  expect(screen.getByTestId('game-preview')).toHaveAttribute('data-game-type', 'EMPAREJA2')
})

it('opens an event link without signing in and never silently falls back to samples', async () => {
  vi.mocked(loadPreviewPairs).mockResolvedValueOnce(0)
  showPairs()
  expect(screen.getByRole('link', { name: 'Entrar en STAND' })).toHaveAttribute('href', expect.stringContaining('returnUrl='))
  const field = screen.getByRole('textbox')
  fireEvent.change(field, { target: { value: '1001' } })
  fireEvent.click(screen.getByText('Abrir'))
  expect(screen.getByRole('alert')).toHaveTextContent('6 caracteres')
  fireEvent.change(field, { target: { value: 'https://playstand.app/play/abc123?lang=es' } })
  fireEvent.click(screen.getByText('Abrir'))
  expect(await screen.findByRole('alert')).toHaveTextContent('No hay parejas')
  expect(loadPreviewPairs).toHaveBeenCalledWith('ABC123', false, expect.anything(), expect.any(Function))
  expect(screen.queryByTestId('game-preview')).toBeNull()
})

it('uses only active pairs even on the previous example link', async () => {
  vi.mocked(loadPreviewPairs).mockImplementationOnce(async (_, __, ___, update) => {
    update([{ characters: [{ name: 'A', imageUrl: 'blob:1' }, { name: 'B', imageUrl: 'blob:2' }] }])
    return 1
  })
  showPairs('?gameId=ABC123&demo=copa')
  expect(await screen.findByTestId('game-preview')).toHaveAttribute('data-pair', 'A')
  expect(screen.queryByText(/Copa|Hielo/)).toBeNull()
})

it('limits a trial to verified pairs in link order without duplicates or substitutions', async () => {
  vi.mocked(loadPreviewPairs).mockImplementationOnce(async (_, __, ___, update) => {
    update([
      { characters: [{ name: 'Romeo' }, { name: 'Julieta' }] },
      { characters: [{ name: 'A' }, { name: 'B' }] },
      { characters: [{ name: 'Sancho Panza' }, { name: 'Don Quijote' }] },
    ])
    return 3
  })
  showPairs('?gameId=ABC123&parejas=34,999,34,25')
  expect(await screen.findByTestId('game-preview')).toHaveAttribute('data-pair', 'Sancho Panza')
  expect(screen.getAllByRole('option')).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: 'Pareja siguiente' }))
  expect(screen.getByTestId('game-preview')).toHaveAttribute('data-pair', 'Romeo')
})

it('can preview the other phone without changing the catalog order', async () => {
  vi.mocked(loadPreviewPairs).mockImplementationOnce(async (_, __, ___, update) => {
    update([{ characters: [{ name: 'Naruto' }, { name: 'Sasuke' }] }])
    return 1
  })
  showPairs('?gameId=ABC123&demo=aldea&lado=2')
  expect(await screen.findByTestId('game-preview')).toHaveAttribute('data-pair', 'Sasuke')
  expect(screen.getByRole('option')).toHaveTextContent('Naruto · Sasuke')
})

it('never opens the full catalog for an unavailable shortlist', async () => {
  vi.mocked(loadPreviewPairs).mockImplementationOnce(async (_, __, ___, update) => {
    update([{ characters: [{ name: 'Romeo' }, { name: 'Julieta' }] }])
    return 1
  })
  showPairs('?gameId=ABC123&parejas=34')
  expect(await screen.findByRole('alert')).toHaveTextContent('No hay parejas')
  expect(screen.queryByTestId('game-preview')).toBeNull()
})

it('opens a specific character from a link by name instead of relying on event order', async () => {
  vi.mocked(loadPreviewPairs).mockImplementationOnce(async (_, __, ___, update) => {
    update([
      { characters: [{ name: 'A', imageUrl: 'blob:1' }, { name: 'B', imageUrl: 'blob:2' }] },
      { characters: [{ name: 'Spider-Man', imageUrl: 'blob:3' }, { name: 'Peter Parker', imageUrl: 'blob:4' }] },
    ])
    return 2
  })
  showPairs('?gameId=ABC123&personaje=Mary+Jane+Watson')
  expect(await screen.findByTestId('game-preview')).toHaveAttribute('data-pair', 'Spider-Man')
})

it('finds the active pairs event and resets the trial when another pair is chosen', async () => {
  vi.mocked(useAuth).mockReturnValue({ isAuthenticated: true, isInitializing: false } as ReturnType<typeof useAuth>)
  vi.mocked(listOperatorGames).mockResolvedValue([
    { gameId: 'ABC124', gameType: 'STACK', gameName: 'Stack', isActive: true },
    { gameId: 'ABC125', gameType: 'EMPAREJA2', gameName: 'Draft', isActive: false },
    { gameId: 'ABC126', gameType: 'EMPAREJA2', gameName: 'Sala', isActive: true },
  ])
  vi.mocked(loadPreviewPairs).mockImplementationOnce(async (_, __, ___, update) => {
    update(['A', 'B'].map(name => ({ characters: [{ name, imageUrl: 'blob:1' }, { name: 'C', imageUrl: 'blob:2' }] })))
    return 2
  })
  showPairs()
  const first = await screen.findByTestId('game-preview')
  expect(first).toHaveAttribute('data-pair', 'A')
  expect(screen.getByLabelText('Evento')).toHaveValue('ABC126')
  expect(screen.queryByText(/Stack/)).toBeNull()
  fireEvent.change(screen.getByLabelText('Pareja'), { target: { value: '1' } })
  expect(screen.getByTestId('game-preview')).toHaveAttribute('data-pair', 'B')
  expect(first).not.toBeInTheDocument()
})

it('localizes IMPOSTOR demo words by lang query parameter', () => {
  render(
    <MemoryRouter initialEntries={['/preview/IMPOSTOR?lang=en']}>
      <Routes><Route path="/preview/:gameType" element={<GamePreviewPage />} /></Routes>
    </MemoryRouter>,
  )
  expect(screen.getByTestId('game-preview').getAttribute('data-words')).toContain('Stadium')

  cleanup()

  render(
    <MemoryRouter initialEntries={['/preview/IMPOSTOR?lang=es']}>
      <Routes><Route path="/preview/:gameType" element={<GamePreviewPage />} /></Routes>
    </MemoryRouter>,
  )
  expect(screen.getByTestId('game-preview').getAttribute('data-words')).toContain('Estadio')
})

it('shows a clear message for unsupported demo types', () => {
  render(
    <MemoryRouter initialEntries={['/preview/UNKNOWN']}>
      <Routes><Route path="/preview/:gameType" element={<GamePreviewPage />} /></Routes>
    </MemoryRouter>,
  )

  expect(screen.getByRole('alert')).toHaveTextContent('La vista previa de este juego no está disponible.')
  expect(screen.queryByTestId('game-preview')).not.toBeInTheDocument()
})
