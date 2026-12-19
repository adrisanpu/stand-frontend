import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { publicApi, type PlayerResponse } from '../../api/publicApi'
import RankingPrizeClaim, { StackResultPrizes } from './RankingPrizeClaim'

vi.mock('../../api/publicApi', () => ({ publicApi: {
  getPlayer: vi.fn(),
  createInstagramLink: vi.fn().mockResolvedValue({ chatUrl: 'https://ig.me/m/marca?ref=opaque' }),
  walletPassUrl: vi.fn((token: string, platform: string) => `/wallet/${platform}?token=${token}`),
  retryRewardEmail: vi.fn(),
} }))

const response: PlayerResponse = {
  ok: true, gameId: 'GAME1', gameType: 'STACK', playerToken: 'session',
  assignment: { gameType: 'STACK', playerId: 1, displayName: 'Winner', attempt: null, score: 7, rank: 1 },
  prizes: [{ kind: 'ranking', token: 'signed-prize-token', delivered: false }],
  prizeCatalog: { ranking: { name: 'Consola', limit: 3, topX: 3, modelId: 'entrada' } },
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(publicApi.getPlayer).mockResolvedValue(response)
})
afterEach(() => { cleanup(); vi.useRealTimers() })

it.each(['STACK', 'BASKET'] as const)('keeps %s outcome pending until Instagram claim is verified', async gameType => {
  const onOutcomeChange = vi.fn()
  vi.mocked(publicApi.getPlayer).mockResolvedValue({
    ...response, gameType, prizes: [],
    assignment: { gameType, playerId: 1, displayName: 'Winner', attempt: null },
    rewardSummary: {
      state: 'closed', walletUrl: null, finalPrizesPending: false,
      instagramUsername: 'marca',
      awards: [{ id: 'reserved', name: 'Copa', source: 'stand', condition: 'completed', state: 'instagram_required' }],
    },
  })
  render(<StackResultPrizes gameId="GAME1" gameType={gameType} playerToken="session" onOutcomeChange={onOutcomeChange} />)
  expect(await screen.findByText('Sigue a @marca para recoger tu premio')).toBeInTheDocument()
  expect(onOutcomeChange).toHaveBeenCalledWith('pending')
  expect(onOutcomeChange).not.toHaveBeenCalledWith('won')
  expect(screen.queryByRole('img', { name: /^QR / })).not.toBeInTheDocument()
})

it('shows the server-issued ranking claim and generates its QR locally', async () => {
  render(<RankingPrizeClaim gameId="GAME1" playerToken="session" />)
  const qr = await screen.findByRole('img', { name: 'QR Premio del ranking' })
  expect(qr).toHaveAttribute('src', expect.stringContaining('data:image/gif;base64,'))
  expect(screen.getByRole('img', { name: 'Consola' })).toHaveAttribute('src', '/prizes/previews/entrada.png')
  expect(publicApi.getPlayer).toHaveBeenCalledWith('session', 'GAME1')
  expect(screen.queryByText(/Muestra este QR/)).not.toBeInTheDocument()
})

it('keeps the result overlay scrollable from its beginning on short screens', async () => {
  render(<RankingPrizeClaim gameId="GAME1" playerToken="session" rank={1} />)
  const qr = await screen.findByRole('img', { name: 'QR Premio del ranking' })
  const overlay = screen.getByRole('heading', { name: 'Posición: #1' }).parentElement
  expect(overlay).toHaveClass('overflow-y-auto')
  expect(overlay).not.toHaveClass('justify-center')
  expect(overlay).toHaveClass("before:my-auto", "after:my-auto")
  expect(qr.parentElement?.parentElement).toHaveClass('shrink-0')
})

it('shows inventory reasons for a finished player without grants and clears them on the next poll', async () => {
  vi.useFakeTimers()
  const rewardSummary = {
    walletUrl: null, state: 'closed' as const, finalPrizesPending: false, awards: [],
    inventoryReasons: { pizza: 'InventoryOutOfStock' },
  }
  vi.mocked(publicApi.getPlayer).mockResolvedValue({ ...response, prizes: [], rewardSummary })
  render(<RankingPrizeClaim gameId="GAME1" playerToken="session" rank={1} />)
  await act(async () => {})
  expect(screen.getByText('Se ha agotado el stock compartido del premio.')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Posición: #1' })).toBeInTheDocument()
  expect(screen.queryByRole('img')).not.toBeInTheDocument()
  vi.mocked(publicApi.getPlayer).mockResolvedValue({
    ...response, prizes: [], rewardSummary: { ...rewardSummary, inventoryReasons: {} },
  })
  await act(async () => { vi.advanceTimersByTime(30000) })
  expect(screen.queryByText('Se ha agotado el stock compartido del premio.')).not.toBeInTheDocument()
  expect(screen.getByText('Todavía no tienes premios asignados.')).toBeInTheDocument()
})

it('shows a loading animation and polls quickly while the prize is being prepared', async () => {
  vi.useFakeTimers()
  const rewardSummary = { walletUrl: null, state: 'open' as const, finalPrizesPending: false, awards: [], pending: true }
  vi.mocked(publicApi.getPlayer).mockResolvedValue({ ...response, prizes: [], rewardSummary })
  render(<RankingPrizeClaim gameId="GAME1" playerToken="session" rank={2} />)
  await act(async () => {})
  expect(screen.getByText('Preparando tu premio…')).toBeInTheDocument()
  vi.mocked(publicApi.getPlayer).mockResolvedValue({
    ...response, prizes: [], rewardSummary: { ...rewardSummary, pending: false },
  })
  await act(async () => { vi.advanceTimersByTime(2000) })
  expect(publicApi.getPlayer).toHaveBeenCalledTimes(2)
  expect(screen.queryByText('Preparando tu premio…')).not.toBeInTheDocument()
})

it('shows no prize or QR when the server does not grant a ranking claim', async () => {
  vi.mocked(publicApi.getPlayer).mockResolvedValue({ ...response, prizes: [] })
  const { container } = render(<RankingPrizeClaim gameId="GAME1" playerToken="session" prizeCatalog={response.prizeCatalog} />)
  await act(async () => {})
  expect(container.querySelector('.stack-viewport')).toBeEmptyDOMElement()
})

it('preserves the Kivly Wallet link and STAND QR access with email delivery', async () => {
  vi.mocked(publicApi.getPlayer).mockResolvedValue({
    ...response, prizes: [], rewardSummary: {
      deliveryChannel: 'email', walletUrl: 'https://club.kivly.store/add-to-wallet',
      walletExpected: true, state: 'open', finalPrizesPending: false,
      awards: [
        { id: 'local', name: 'Pizza', source: 'stand', condition: 'completed', state: 'available', token: 'qr' },
        { id: 'club', name: 'Coffee', source: 'kivly', condition: 'completed', state: 'confirmed',
          deliveryChannel: 'email', emailState: 'accepted' },
      ],
    },
  })
  render(<RankingPrizeClaim gameId="GAME1" playerToken="session" />)
  expect(await screen.findByRole('img', { name: 'QR Pizza' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Añadir a mi wallet del club' })).toHaveAttribute(
    'href', 'https://club.kivly.store/add-to-wallet',
  )
  expect(screen.queryByRole('link', { name: /Apple Wallet|Google Wallet/ })).not.toBeInTheDocument()
  expect(screen.queryByRole('img', { name: 'Abre la wallet para ver tu premio' })).not.toBeInTheDocument()
  expect(screen.getByText(/Email de tu premio aceptado por SES; entrega en bandeja no confirmada/)).toBeInTheDocument()
})

it('replaces the QR with delivery confirmation on the next poll', async () => {
  vi.useFakeTimers()
  render(<RankingPrizeClaim gameId="GAME1" playerToken="session" />)
  await act(async () => {})
  expect(screen.getByRole('img', { name: 'QR Premio del ranking' })).toBeInTheDocument()
  vi.mocked(publicApi.getPlayer).mockResolvedValue({
    ...response, prizes: [{ ...response.prizes[0], delivered: true }],
  })
  await act(async () => { vi.advanceTimersByTime(30000) })
  expect(screen.queryByRole('img', { name: 'QR Premio del ranking' })).not.toBeInTheDocument()
  expect(screen.getByText('Mirad la pantalla del evento para ver el resultado en vivo.')).toBeInTheDocument()
})

it('removes a claim if the player drops out of the eligible ranking', async () => {
  vi.useFakeTimers()
  const { container } = render(<RankingPrizeClaim gameId="GAME1" playerToken="session" />)
  await act(async () => {})
  vi.mocked(publicApi.getPlayer).mockResolvedValue({ ...response, prizes: [] })
  await act(async () => { vi.advanceTimersByTime(30000) })
  expect(container.querySelector('.stack-viewport')).toBeEmptyDOMElement()
})

it('reports failures explicitly and lets the player retry', async () => {
  vi.mocked(publicApi.getPlayer).mockRejectedValueOnce(new Error('Offline'))
  render(<RankingPrizeClaim gameId="GAME1" playerToken="session" />)
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron actualizar los premios.')
  expect(screen.queryByRole('img', { name: 'QR Premio del ranking' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar actualización de premios' }))
  expect(await screen.findByRole('img', { name: 'QR Premio del ranking' })).toBeInTheDocument()
})

it('does not show a claim from a mismatched game response', async () => {
  vi.mocked(publicApi.getPlayer).mockResolvedValue({ ...response, gameId: 'OTHER' })
  render(<RankingPrizeClaim gameId="GAME1" playerToken="session" />)
  expect(await screen.findByRole('alert')).toBeInTheDocument()
  expect(screen.queryByRole('img', { name: 'QR Premio del ranking' })).not.toBeInTheDocument()
})

it('keeps Kivly Wallet accessible while hiding STAND Wallet passes', async () => {
  vi.mocked(publicApi.getPlayer).mockResolvedValue({
    ...response, prizes: [], rewardSummary: {
      walletUrl: 'https://club.kivly.store/add-to-wallet', state: 'open', finalPrizesPending: false,
      awards: [{ id: 'unit', name: 'Pizza', source: 'stand', condition: 'completed', state: 'available', token: 'qr' }],
    },
  })
  const { rerender } = render(<RankingPrizeClaim gameId="GAME1" playerToken="session" enabled={false} rank={null} />)
  expect(screen.queryByRole('link')).not.toBeInTheDocument()
  rerender(<RankingPrizeClaim gameId="GAME1" playerToken="session" enabled rank={1} />)
  const wallet = await screen.findByRole('link', { name: 'Añadir a mi wallet del club' })
  const position = screen.getByRole('heading', { name: 'Posición: #1' })
  const prize = screen.getByRole('heading', { name: 'Pizza' })
  expect(position.compareDocumentPosition(wallet) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(wallet.compareDocumentPosition(prize) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(screen.getByRole('img', { name: 'QR Pizza' })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /Apple Wallet|Google Wallet/ })).not.toBeInTheDocument()
  expect(screen.queryByRole('img', { name: 'Abre la wallet para ver tu premio' })).not.toBeInTheDocument()
})

it.each([null, 'https://other.example/add-to-wallet'])('keeps prizes accessible without a usable wallet link (%s)', async (walletUrl) => {
  vi.mocked(publicApi.getPlayer).mockResolvedValue({
    ...response, prizes: [], rewardSummary: {
      walletUrl, state: 'open', finalPrizesPending: false,
      awards: [{ id: 'unit', name: 'Pizza', source: 'stand', condition: 'completed', state: 'available', token: 'qr' }],
    },
  })
  render(<RankingPrizeClaim gameId="GAME1" playerToken="session" enabled rank={1} />)
  expect(await screen.findByRole('img', { name: 'QR Pizza' })).toBeInTheDocument()
  expect(screen.queryByRole('img', { name: 'Abre la wallet para ver tu premio' })).not.toBeInTheDocument()
})

it('keeps STAND and Kivly prize claims available across prize refreshes', async () => {
  vi.useFakeTimers()
  vi.mocked(publicApi.getPlayer).mockResolvedValue({
    ...response, prizes: [], rewardSummary: {
      walletUrl: 'https://club.kivly.store/add-to-wallet', state: 'open', finalPrizesPending: false,
      awards: [
        { id: 'unit', name: 'Pizza', source: 'stand', condition: 'completed', state: 'available', token: 'qr' },
        { id: 'club', name: 'Coffee', source: 'kivly', condition: 'completed', state: 'confirmed' },
      ],
    },
  })
  render(<RankingPrizeClaim gameId="GAME1" playerToken="session" enabled rank={1} />)
  await act(async () => {})
  expect(screen.getByRole('img', { name: 'QR Pizza' })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /Apple Wallet|Google Wallet/ })).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Añadir a mi wallet del club' })).toBeInTheDocument()
  await act(async () => { vi.advanceTimersByTime(30000) })
  expect(screen.getByRole('img', { name: 'QR Pizza' })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /Apple Wallet|Google Wallet/ })).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Añadir a mi wallet del club' })).toBeInTheDocument()
})
