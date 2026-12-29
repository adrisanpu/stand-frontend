import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { instagramApi, type InstagramConnection, type InstagramEventAnalytics } from '../../api/instagramApi'
import { kivlyApi } from '../../api/kivlyApi'
import { publicApi } from '../../api/publicApi'
import { getFormResponses } from '../../api/formResponses'
import { listOperatorGames } from '../../api/operatorGames'
import IntegrationsSettings from './IntegrationsSettings'
import StackRuleEditor from './StackRuleEditor'
import ParticipantInstagramFollow from '../participant/ParticipantInstagramFollow'
import { ParticipantLanguageProvider } from '../participant/participantLanguage'
import { stackPrizePromotions } from '../widgets/stackPrizePromotions'
import AnalyticsAdmin from '../admin/AnalyticsAdmin'

vi.mock('../../api/instagramApi', () => ({
  instagramApi: {
    getConnection: vi.fn(),
    startConnect: vi.fn(),
    completeConnect: vi.fn(),
    selectAccount: vi.fn(),
    disconnect: vi.fn(),
    getEventAnalytics: vi.fn(),
  },
}))
vi.mock('../../api/kivlyApi', () => ({
  kivlyApi: {
    getAccountConnection: vi.fn(),
    connectAccount: vi.fn(),
    disconnectAccount: vi.fn(),
    saveClubSettings: vi.fn(),
  },
}))
vi.mock('../../api/operatorGames', () => ({ listOperatorGames: vi.fn() }))
vi.mock('../../api/formResponses', () => ({ getFormResponses: vi.fn() }))
vi.mock('../../auth/useCurrentUser', () => ({
  useCurrentUser: () => ({ plan: 'event', loading: false, error: null }),
}))
vi.mock('../admin/PlayerCountriesMap', () => ({ default: () => <div data-testid="map" /> }))

const baseDisconnected: InstagramConnection = {
  configured: true,
  connected: false,
  status: 'disconnected',
  igAccountId: null,
  username: null,
  accounts: [],
  webhookSubscribed: false,
  connectedAt: null,
  lastError: null,
}

beforeEach(() => {
  vi.clearAllMocks()
  window.history.replaceState({}, '', '/admin/integrations')
  vi.mocked(kivlyApi.getAccountConnection).mockResolvedValue({ connected: false, locationId: null, locations: [] })
  vi.mocked(instagramApi.getConnection).mockResolvedValue(baseDisconnected)
})
afterEach(cleanup)

describe('Instagram integration frontend', () => {
  it('allows retrying a failed status check without opening the admin card', async () => {
    vi.mocked(instagramApi.getConnection).mockRejectedValueOnce(new Error('Offline'))
    render(<IntegrationsSettings embedded onBack={vi.fn()} onClose={vi.fn()} />)
    const retry = await screen.findByRole('button', { name: 'Comprobar conexión de Instagram' })
    expect(screen.getByAltText('Instagram').closest('details')).not.toHaveAttribute('open')
    fireEvent.click(retry)
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(instagramApi.getConnection).toHaveBeenCalledTimes(2)
  })

  it('completes OAuth callback query params, supports account selection, and disconnects with confirmation', async () => {
    window.history.replaceState({}, '', '/admin/integrations?code=auth-code-1&state=state-xyz')
    vi.mocked(instagramApi.completeConnect).mockResolvedValue({
      connection: {
        ...baseDisconnected,
        status: 'pending_selection',
        accounts: [
          { id: '17840001', username: 'brand_one' },
          { id: '17840002', username: 'brand_two' },
        ],
      },
    })
    vi.mocked(instagramApi.selectAccount).mockResolvedValue({
      ...baseDisconnected,
      connected: true,
      status: 'connected',
      igAccountId: '17840002',
      username: 'brand_two',
      webhookSubscribed: true,
    })
    vi.mocked(instagramApi.disconnect).mockResolvedValue({ connection: baseDisconnected })

    render(<IntegrationsSettings onBack={vi.fn()} onClose={vi.fn()} embedded />)

    await waitFor(() => expect(instagramApi.completeConnect).toHaveBeenCalledWith('auth-code-1', 'state-xyz'))
    expect(window.location.search).toBe('')

    fireEvent.change(await screen.findByLabelText(/Selecciona una cuenta profesional de Instagram/i), {
      target: { value: '17840002' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cuenta' }))
    await screen.findByText('@brand_two')

    fireEvent.click(screen.getByRole('button', { name: 'Desconectar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar desconexión' }))
    await waitFor(() => expect(instagramApi.disconnect).toHaveBeenCalledTimes(1))
  })

  it('does not offer a separate delivery channel for a prize', () => {
    const onChange = vi.fn()
    const catalog = [{ id: 'p1', source: 'stand' as const, name: 'Gorra', stockTotal: 10 }]
    const rules = [{ id: 'r1', condition: 'completed' as const, groups: [{ allocations: [{ prizeId: 'p1', quantity: 1 }] }] }]

    render(
      <StackRuleEditor
        rules={rules}
        catalog={catalog}
        raffles={false}
        onChange={onChange}
      />,
    )
    expect(screen.queryByLabelText(/Entrega de Gorra/i)).not.toBeInTheDocument()
  })

  it('keeps the Instagram requirement out of participant prize promotions', () => {
    const promos = stackPrizePromotions(
      [{ condition: 'completed', requireInstagramFollow: true, names: ['Camiseta'] }],
      (es) => es,
      undefined,
      true,
    )
    expect(promos[0].heading).toBe('Completa la partida')
  })

  it('renders participant Instagram verification flow and handles follow check and conflict states', async () => {
    const onChange = vi.fn()
    const linkSpy = vi.spyOn(publicApi, 'createInstagramLink').mockResolvedValue({
      required: true,
      username: 'mi_marca',
      status: 'not_linked',
      isFollowing: false,
      linked: false,
      igUsername: null,
      chatUrl: 'https://ig.me/m/mi_marca?ref=abc123',
      verifiedAt: null,
      checkedAt: null,
    })
    const checkSpy = vi.spyOn(publicApi, 'checkInstagramFollow').mockResolvedValue({
      required: true,
      username: 'mi_marca',
      status: 'following',
      isFollowing: true,
      linked: true,
      igUsername: 'fan_ig',
      chatUrl: 'https://ig.me/m/mi_marca?ref=abc123',
      verifiedAt: '2026-04-01T12:00:00Z',
      checkedAt: '2026-04-01T12:00:00Z',
    })

    const { rerender } = render(
      <ParticipantLanguageProvider initialLanguage="es">
        <ParticipantInstagramFollow
          gameId="GAME01"
          playerToken="tok-1"
          username="mi_marca"
          state={null}
          onChange={onChange}
        />
      </ParticipantLanguageProvider>,
    )

    const link = await screen.findByRole('link', { name: 'Abrir chat en Instagram' })
    expect(linkSpy).toHaveBeenCalledWith('GAME01', 'tok-1')
    expect(link).toHaveAttribute('href', 'https://ig.me/m/mi_marca?ref=abc123')
    expect(link).not.toHaveAttribute('target')

    fireEvent.click(screen.getByRole('button', { name: /Comprobar/i }))
    await waitFor(() => expect(checkSpy).toHaveBeenCalledWith('GAME01', 'tok-1'))

    rerender(
      <ParticipantLanguageProvider initialLanguage="es">
        <ParticipantInstagramFollow
          gameId="GAME01"
          playerToken="tok-1"
          username="mi_marca"
          state={{
            required: true,
            username: 'mi_marca',
            status: 'conflict',
            isFollowing: false,
            linked: false,
            igUsername: null,
            chatUrl: null,
            verifiedAt: null,
            checkedAt: null,
          }}
          onChange={onChange}
        />
      </ParticipantLanguageProvider>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent(/otro participante/i)

    linkSpy.mockRestore()
    checkSpy.mockRestore()
  })

  it.each([false, true])('keeps DM instructions short with claim buttons enabled=%s and explains retrying in the chat', async (claimButtonEnabled) => {
    const check = vi.spyOn(publicApi, 'checkInstagramFollow')
    render(
      <ParticipantLanguageProvider initialLanguage="es">
        <ParticipantInstagramFollow
          gameId="GAME01"
          playerToken="tok-1"
          username="mi_marca"
          state={{
            required: true, username: 'mi_marca', status: 'not_following',
            isFollowing: false, linked: true, igUsername: 'fan_ig',
            chatUrl: 'https://ig.me/m/mi_marca?ref=abc123',
            verifiedAt: null, checkedAt: null,
            claimButtonEnabled,
          }}
          dm
          dmStatus="not_following"
          onChange={vi.fn()}
        />
      </ParticipantLanguageProvider>,
    )
    expect(screen.getByText('PREMIO').parentElement).toHaveTextContent(claimButtonEnabled
      ? 'Pulsa el botón para recoger tu premio en el chat. Si no aparece, envía PREMIO.'
      : 'Envía PREMIO por el chat y recibe allí tu premio.')
    expect(screen.getByRole('status')).toHaveTextContent('Premio reservado. Sigue la cuenta y pulsa «Ya sigo» en el chat.')
    expect(screen.getByRole('link', { name: 'Abrir chat en Instagram' })).toBeInTheDocument()
    const help = screen.getByText('¿Necesitas ayuda?').closest('details')
    expect(help).not.toHaveAttribute('open')
    expect(screen.queryByRole('button', { name: /Comprobar/ })).not.toBeInTheDocument()
    expect(check).not.toHaveBeenCalled()
    check.mockRestore()
  })

  it('displays Instagram account follower growth separately from verified participants and shows unavailable states', async () => {
    vi.mocked(listOperatorGames).mockResolvedValue([
      { gameId: 'G1', gameName: 'Feria Madrid', gameType: 'STACK', isActive: true, createdAt: '2026-04-01T00:00:00Z' },
    ])
    vi.mocked(getFormResponses).mockResolvedValue({
      ok: true,
      gameId: 'G1',
      gameName: 'Feria Madrid',
      questions: [],
      players: [],
    })
    const igData: InstagramEventAnalytics = {
      enabled: true,
      username: 'mi_marca',
      igAccountId: '17840001',
      activatedAt: '2026-04-01T10:00:00Z',
      closedAt: null,
      isClosed: false,
      accountFollowers: {
        initial: null,
        initialStatus: 'unavailable',
        initialAt: null,
        current: 1200,
        currentStatus: 'ok',
        currentAt: '2026-04-01T12:00:00Z',
        final: null,
        finalStatus: null,
        finalAt: null,
        netChange: null,
        netChangeBasis: null,
      },
      participants: {
        total: 10,
        linked: 6,
        verifiedFollowers: 4,
        notFollowing: 1,
        conflicts: 1,
      },
      linkedAccounts: [{ username: 'uno' }, { username: 'dos' }, { username: null }],
    }
    vi.mocked(instagramApi.getEventAnalytics).mockResolvedValue(igData)

    render(
      <MemoryRouter>
        <AnalyticsAdmin />
      </MemoryRouter>,
    )

    const igSection = await screen.findByRole('region', { name: 'Analítica de Instagram' })
    expect(igSection).toHaveTextContent('@mi_marca')
    expect(igSection).toHaveTextContent('1200')
    expect(igSection).toHaveTextContent('No disponible')
    expect(igSection).toHaveTextContent('Participantes seguidores verificados')
    expect(igSection).toHaveTextContent('Conflictos: 1')
    expect(igSection).toHaveTextContent('@uno')
    expect(igSection).toHaveTextContent('@dos')
    expect(igSection).toHaveTextContent('Nombre no disponible')
  })
})
