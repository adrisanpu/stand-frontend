import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import GameGate from './GameGate'
import { OperatorLanguageProvider, OperatorLanguageSelector } from './operatorLanguage'

// ---------------------------------------------------------------------------
// Module mocks (vi.hoisted so mockGames is available when vi.mock runs)
// ---------------------------------------------------------------------------

const { mockGames } = vi.hoisted(() => ({
  mockGames: [
    {
      id: 'T1MER',
      name: 'T1MER',
      description: 'Reacciona a tiempo',
      descriptionLong: 'Pulsa al ritmo correcto',
      underDevelopment: false,
      assets: { logo: '/t1mer.png' },
      tags: { playerMode: 'solo', social: false, competitive: true },
    },
    {
      id: 'RULETA',
      name: 'RULETA',
      description: 'Gira la ruleta',
      underDevelopment: true,
      assets: {},
      tags: {},
    },
    {
      id: 'IMPOSTOR',
      name: 'IMPOSTOR',
      description: 'Encuentra al impostor',
      underDevelopment: false,
      assets: {},
      tags: {},
    },
  ],
}))

vi.mock('../../games', () => ({ games: mockGames }))

vi.mock('../../api/api', () => ({
  api: {
    get: vi.fn(() => new Promise(() => undefined)),
    post: vi.fn().mockResolvedValue({ ok: true }),
  },
}))

const mockUseCurrentUser = vi.fn()
vi.mock('../../auth/useCurrentUser', () => ({
  useCurrentUser: () => mockUseCurrentUser(),
}))

vi.mock('../../auth/featureFlags', () => ({
  getFeaturesByPlan: (plan: string) => ({
    maxPlayers: plan === 'free' ? 20 : Infinity,
    maxGames: plan === 'free' ? 1 : Infinity,
  }),
}))

vi.mock('../theme', () => ({
  useStandLogo: () => '/images/stand-logo-light.png',
}))

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function renderGate(onGameCreated = vi.fn()) {
  return render(<GameGate onGameCreated={onGameCreated} />)
}

// ---------------------------------------------------------------------------
// Tests: Catalog view
// ---------------------------------------------------------------------------

describe('GameGate – catalog view', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockUseCurrentUser.mockReturnValue({ plan: 'free', user: { sub: 'u1' } })
    localStorage.clear()
  })

  it('renders the game catalog', () => {
    renderGate()
    expect(screen.getByText('T1MER')).toBeInTheDocument()
    expect(screen.getByText('RULETA')).toBeInTheDocument()
    expect(screen.queryAllByRole('combobox')).toHaveLength(0)
  })

  it('can omit catalog branding without removing the game icons', () => {
    render(<GameGate showHeaderLogo={false} onGameCreated={vi.fn()} />)
    expect(screen.queryByAltText('Stand')).not.toBeInTheDocument()
    expect(screen.getByAltText('T1MER')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'T1MER' })).toBeInTheDocument()
  })

  it('navigates to create/join view when a game is selected', () => {
    renderGate()
    fireEvent.click(screen.getByText('T1MER'))
    expect(screen.getByText('Crear')).toBeInTheDocument()
    expect(screen.getByText('Unirse')).toBeInTheDocument()
  })
})

// ---------------------------------------------------------------------------
// Tests: Create/Join view
// ---------------------------------------------------------------------------

describe('GameGate – create/join view', () => {
  it('translates catalog controls without clearing the entered game name', () => {
    mockUseCurrentUser.mockReturnValue({ plan: 'event', user: { sub: 'u1' } })
    render(
      <OperatorLanguageProvider>
        <OperatorLanguageSelector />
        <GameGate onGameCreated={vi.fn()} />
      </OperatorLanguageProvider>
    )
    fireEvent.click(screen.getByText('T1MER'))
    fireEvent.change(screen.getByLabelText('Nombre de la partida'), { target: { value: 'MI_EVENTO' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Idioma' }), { target: { value: 'en' } })
    expect(screen.getByLabelText('Game name')).toHaveValue('MI_EVENTO')
    expect(screen.getByRole('button', { name: 'Create' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Join' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Back to catalog' })).toBeInTheDocument()
  })

  it('translates an already visible validation error without changing the invalid name', () => {
    mockUseCurrentUser.mockReturnValue({ plan: 'event', user: { sub: 'u1' } })
    render(
      <OperatorLanguageProvider>
        <OperatorLanguageSelector />
        <GameGate onGameCreated={vi.fn()} />
      </OperatorLanguageProvider>
    )
    fireEvent.click(screen.getByText('T1MER'))
    fireEvent.change(screen.getByLabelText('Nombre de la partida'), { target: { value: 'MI EVENTO' } })
    fireEvent.click(screen.getByRole('button', { name: 'Crear' }))
    expect(screen.getByText('Nombre de partida inválido. Usa letras, números, _ - .')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: 'Idioma' }), { target: { value: 'en' } })
    expect(screen.getByText('Invalid game name. Use letters, numbers, _ - .')).toBeInTheDocument()
    expect(screen.getByLabelText('Game name')).toHaveValue('MI EVENTO')
  })

  function renderAndSelect(plan = 'free', game = mockGames[0]) {
    mockUseCurrentUser.mockReturnValue({ plan, user: { sub: 'u1' } })
    renderGate()
    fireEvent.click(screen.getByText(game.name))
  }

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('Crear button is disabled when gameId is empty', () => {
    renderAndSelect('event')
    const btn = screen.getByRole('button', { name: 'Crear' })
    expect(btn).toBeDisabled()
  })

  it('Crear button is enabled when gameId is valid and canCreateGame', () => {
    renderAndSelect('event')
    fireEvent.change(screen.getByLabelText(/Nombre de la partida/i), {
      target: { value: 'TORNEO1' },
    })
    const btn = screen.getByRole('button', { name: 'Crear' })
    expect(btn).not.toBeDisabled()
  })

  it('Crear button is disabled for free plan when a game already exists', () => {
    localStorage.setItem('gameId', 'EXISTING')
    renderAndSelect('free')
    fireEvent.change(screen.getByLabelText(/Nombre de la partida/i), {
      target: { value: 'NUEVA' },
    })
    const btn = screen.getByRole('button', { name: 'Crear' })
    expect(btn).toBeDisabled()
  })

  it('shows "Disponible en el plan Event" when canCreateGame is false', () => {
    localStorage.setItem('gameId', 'EXISTING')
    renderAndSelect('free')
    expect(screen.getByText(/Disponible en el plan Event/i)).toBeInTheDocument()
  })

  it('Crear button is disabled for underDevelopment games', () => {
    renderAndSelect('event', mockGames[1])
    fireEvent.change(screen.getByLabelText(/Nombre de la partida/i), {
      target: { value: 'GAME1' },
    })

    const btn = screen.getByRole('button', { name: 'Crear' })
    expect(btn).toBeDisabled()
  })

  it('explains unavailable games in create-only mode and blocks Enter from creating one', async () => {
    const { api } = await import('../../api/api')
    mockUseCurrentUser.mockReturnValue({ plan: 'event', user: { sub: 'u1' } })
    render(<GameGate createOnly onGameCreated={vi.fn()} />)
    fireEvent.click(screen.getByText('RULETA'))
    const input = screen.getByLabelText('Nombre de la partida')
    fireEvent.change(input, { target: { value: 'EVENT' } })
    expect(screen.getByText('Este juego está en desarrollo y todavía no permite crear partidas.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Crear' })).toBeDisabled()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(api.post).not.toHaveBeenCalled()
  })

  it('localizes the create-only guidance and name restrictions', () => {
    mockUseCurrentUser.mockReturnValue({ plan: 'event', user: { sub: 'u1' } })
    render(<OperatorLanguageProvider initialLanguage="en">
      <GameGate createOnly onGameCreated={vi.fn()} />
    </OperatorLanguageProvider>)
    fireEvent.click(screen.getByText('T1MER'))
    expect(screen.getByRole('group', { name: 'Selected game' })).toContainElement(
      screen.getByRole('heading', { name: 'T1MER' }),
    )
    expect(screen.getByLabelText('Game name')).toHaveAccessibleDescription(
      'Up to 40 characters: letters, numbers, _ - . Saved in uppercase.',
    )
    expect(screen.getByText('Name your event. You will review its settings before finishing.')).toBeInTheDocument()
  })

  it('shows "En desarrollo" note for underDevelopment games', () => {
    renderAndSelect('event', mockGames[1])
    expect(screen.getByText(/En desarrollo/i)).toBeInTheDocument()
  })

  it('Unirse button is disabled when gameId is empty', () => {
    renderAndSelect('event')
    const btn = screen.getByRole('button', { name: 'Unirse' })
    expect(btn).toBeDisabled()
  })

  it('game name input uppercases the value', () => {
    renderAndSelect('event')
    const input = screen.getByLabelText(/Nombre de la partida/i) as HTMLInputElement
    fireEvent.change(input, { target: { value: 'torneo' } })
    expect(input.value).toBe('TORNEO')
  })

  it('back button returns to catalog', () => {
    renderAndSelect('event')
    fireEvent.click(screen.getByText(/Volver al catálogo/i))
    expect(screen.getByText('T1MER')).toBeInTheDocument()
  })

  it('calls onGameCreated after successful Crear', async () => {
    const { api } = await import('../../api/api')
    vi.mocked(api.post).mockResolvedValueOnce({
      message: 'Created',
      game: { gameId: 'GID1', gameName: 'TORNEOTEST', gameType: 'T1MER', createdAt: '', maxPlayers: 100, ownerUserId: '', isActive: true, updatedAt: '' },
    })

    const onCreated = vi.fn()
    mockUseCurrentUser.mockReturnValue({ plan: 'event', user: { sub: 'u1' } })
    render(<GameGate onGameCreated={onCreated} />)
    fireEvent.click(screen.getByText('T1MER'))
    fireEvent.change(screen.getByLabelText(/Nombre de la partida/i), {
      target: { value: 'TORNEOTEST' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Crear' }))

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith('TORNEOTEST', 'GID1', 'T1MER'))
  })

  it('creates IMPOSTOR with mobile gameplay and Web participant access', async () => {
    const { api } = await import('../../api/api')
    vi.mocked(api.post).mockResolvedValueOnce({
      message: 'Created',
      game: { gameId: 'IMP123', gameName: 'TEST_IMPO', gameType: 'IMPOSTOR' },
    })

    const onCreated = vi.fn()
    mockUseCurrentUser.mockReturnValue({ plan: 'event', user: { sub: 'u1' } })
    renderGate(onCreated)
    fireEvent.click(screen.getByText('IMPOSTOR'))
    fireEvent.change(screen.getByLabelText(/Nombre de la partida/i), {
      target: { value: 'TEST_IMPO' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Crear' }))

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith('TEST_IMPO', 'IMP123', 'IMPOSTOR'))
    expect(api.post).toHaveBeenCalledTimes(1)
    expect(api.post).toHaveBeenCalledWith('/v2/events', {
      gameName: 'TEST_IMPO',
      gameType: 'IMPOSTOR',
      playMode: 'mobile',
      joinChannel: 'web',
    })
  })
})
