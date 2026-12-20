import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import GamePreviewPage from './GamePreviewPage'
import { getGameById } from '../games'
import { normalizeGameType } from '../core/gameTypeMap'

vi.mock('../core/admin/GamePlayPreview', () => ({
  default: ({ gameType, settings }: { gameType: string; settings?: Record<string, unknown> }) => (
    <div
      data-testid="game-preview"
      data-game-type={gameType}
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

it.each(['RULETA', 'T1MER', 'STACK', 'BASKET', 'DRIVE', 'LETRAS', 'EMPAREJA2', 'IMPOSTOR'])(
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
