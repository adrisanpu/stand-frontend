import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { publicApi } from '../../api/publicApi'
import NativePrizeClaims from './NativePrizeClaims'

vi.mock('../../api/publicApi', () => ({ publicApi: {
  getPlayer: vi.fn(),
  walletPassUrl: vi.fn((token: string, platform: string) => `/wallet/${platform}?token=${token}`),
  retryRewardEmail: vi.fn(),
  createInstagramLink: vi.fn(),
} }))
vi.mock('../widgets/QRCode', () => ({ default: ({ data }: { data: string }) => <span>{data}</span> }))
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks() })

const award = { id: 'one', name: 'Medal', state: 'available' as const, token: 'claim-token' }

it('shows persisted awards immediately without repeating the initial session request', () => {
  render(<NativePrizeClaims gameId="GAME" playerToken="session" initialAwards={[{ ...award, emailState: 'pending' }]} />)
  expect(screen.getByText('Medal')).toBeInTheDocument()
  expect(screen.getByText('claim-token')).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /Wallet/ })).not.toBeInTheDocument()
  expect(screen.queryByText(/Preparando el email/)).not.toBeInTheDocument()
  expect(publicApi.getPlayer).not.toHaveBeenCalled()
})

it('uses each award channel after the event channel changes', () => {
  render(<NativePrizeClaims gameId="GAME" playerToken="session" initialEmailOnly initialAwards={[
    { ...award, deliveryChannels: { play: true, email: false } },
    { ...award, id: 'two', name: 'Voucher', token: null, deliveryChannels: { play: false, email: true } },
  ]} />)
  expect(screen.getByText('claim-token')).toBeInTheDocument()
  expect(screen.getByText(/Te enviamos el QR de tu premio por email/)).toBeInTheDocument()
})

it('loads Instagram details immediately for a reserved prize and offers the DM flow', async () => {
  vi.mocked(publicApi.getPlayer).mockResolvedValue({
    ok: true, gameId: 'GAME', gameType: 'T1MER', playerToken: 'session', assignment: null, prizes: [],
    nativePrizes: [{ ...award, state: 'instagram_required', token: null, deliveryChannels: { play: false, email: false, instagram: true } }],
    instagramDm: true,
    instagram: { required: true, username: 'brand', status: 'not_linked', isFollowing: false, linked: false,
      igUsername: null, chatUrl: null, verifiedAt: null, checkedAt: null },
  })
  vi.mocked(publicApi.createInstagramLink).mockResolvedValue({
    required: true, username: 'brand', status: 'not_linked', isFollowing: false, linked: false,
    igUsername: null, chatUrl: 'https://ig.me/m/brand?ref=123', verifiedAt: null, checkedAt: null,
  })
  render(<NativePrizeClaims gameId="GAME" playerToken="session" initialAwards={[
    { ...award, state: 'instagram_required', token: null, deliveryChannels: { play: false, email: false, instagram: true } },
  ]} />)
  expect(await screen.findByText(/Sigue a @brand/)).toBeInTheDocument()
  await waitFor(() => expect(publicApi.getPlayer).toHaveBeenCalled())
  expect(screen.queryByText(/Te enviamos el QR de tu premio por email/)).not.toBeInTheDocument()
})

it('shows a web fallback QR for an Instagram delivery failure', () => {
  render(<NativePrizeClaims gameId="GAME" playerToken="session" initialAwards={[
    { ...award, instagramDmState: 'failed', deliveryChannels: { play: false, email: false, instagram: true } },
  ]} />)
  expect(screen.getByText('claim-token')).toBeInTheDocument()
  expect(screen.queryByText(/Te enviamos el QR de tu premio por email/)).not.toBeInTheDocument()
})

it('updates collection state and removes the consumed QR', async () => {
  vi.useFakeTimers()
  const onDelivered = vi.fn()
  vi.mocked(publicApi.getPlayer).mockResolvedValue({
    ok: true, gameId: 'GAME', gameType: 'T1MER', playerToken: 'session', assignment: null, prizes: [],
    nativePrizes: [{ ...award, state: 'delivered', token: null }],
  })
  render(<NativePrizeClaims gameId="GAME" playerToken="session" initialAwards={[award]} onDelivered={onDelivered} />)
  expect(onDelivered).not.toHaveBeenCalled()
  await act(async () => { await vi.advanceTimersByTimeAsync(30000) })
  expect(onDelivered).toHaveBeenCalled()
  expect(screen.queryByText('claim-token')).not.toBeInTheDocument()
  expect(screen.getByText('Mirad la pantalla del evento para ver el resultado en vivo.')).toBeInTheDocument()
})

it('pauses polling in the background and refreshes on return', async () => {
  vi.useFakeTimers()
  vi.mocked(publicApi.getPlayer).mockResolvedValue({
    ok: true, gameId: 'GAME', gameType: 'T1MER', playerToken: 'session', assignment: null, prizes: [],
    nativePrizes: [award],
  })
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  render(<NativePrizeClaims gameId="GAME" playerToken="session" initialAwards={[award]} />)
  await act(async () => { await vi.advanceTimersByTimeAsync(60000) })
  expect(publicApi.getPlayer).not.toHaveBeenCalled()
  visibility.mockReturnValue('visible')
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
  expect(publicApi.getPlayer).toHaveBeenCalledTimes(1)
  visibility.mockRestore()
})

it('keeps an update failure explicit and hides stale QR claims until recovery', async () => {
  vi.useFakeTimers()
  vi.mocked(publicApi.getPlayer).mockRejectedValue(new Error('Offline'))
  render(<NativePrizeClaims gameId="GAME" playerToken="session" initialAwards={[award]} />)
  await act(async () => { await vi.advanceTimersByTimeAsync(30000) })
  expect(screen.getByRole('alert')).toHaveTextContent('No se pudieron actualizar')
  expect(screen.queryByText('claim-token')).not.toBeInTheDocument()
})

it('shows compact unavailable-claim reasons without fabricating an award or QR', () => {
  render(<NativePrizeClaims gameId="GAME" playerToken="session" initialAwards={[]} initialUnavailable={[
    { condition: 'ranking', reason: 'event_cap_exhausted' },
    { condition: 'validation', reason: 'global_stock_exhausted' },
    { condition: 'raffle', reason: 'uninitialized' },
  ]} />)
  expect(screen.getByRole('status')).toHaveTextContent('Se ha alcanzado el límite de premios de esta partida.')
  expect(screen.getByRole('status')).toHaveTextContent('Se ha agotado el stock compartido del premio.')
  expect(screen.getByRole('status')).toHaveTextContent('El stock del premio no está inicializado.')
  expect(screen.queryByText('claim-token')).not.toBeInTheDocument()
  expect(publicApi.getPlayer).not.toHaveBeenCalled()
})

it('clears unavailable reasons when polling receives an awarded claim', async () => {
  vi.useFakeTimers()
  vi.mocked(publicApi.getPlayer).mockResolvedValue({
    ok: true, gameId: 'GAME', gameType: 'T1MER', playerToken: 'session', assignment: null, prizes: [],
    nativePrizes: [award], prizeUnavailable: [],
  })
  render(<NativePrizeClaims gameId="GAME" playerToken="session" initialAwards={[]} initialUnavailable={[
    { condition: 'ranking', reason: 'uninitialized' },
  ]} />)
  expect(screen.getByRole('status')).toHaveTextContent('El stock del premio no está inicializado.')
  await act(async () => { await vi.advanceTimersByTimeAsync(30000) })
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  expect(screen.getByText('claim-token')).toBeInTheDocument()
})
