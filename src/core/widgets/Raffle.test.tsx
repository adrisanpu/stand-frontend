import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '../../api/api'
import Raffle from './Raffle'
import { drawRaffle } from '../../api/raffle'

vi.mock('../../api/api', () => ({ api: { get: vi.fn(), patch: vi.fn(), post: vi.fn() } }))
beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  vi.mocked(api.get).mockResolvedValue({ ok: true, configRevision: 4, game: {} })
  vi.mocked(api.patch).mockResolvedValue({ ok: true, configRevision: 5 })
})
afterEach(cleanup)

it('reuses one key for a transport retry but not for a new draw', async () => {
  const draw = { gameId: 'A B', numberOfWinners: 1, applicableOnlyValidated: false }
  vi.mocked(api.post).mockRejectedValueOnce(Object.assign(new Error('Offline'), { isNetworkError: true }))
    .mockResolvedValue({ gameId: 'A B', winners: ['Ana'] })
  await drawRaffle(draw)
  await drawRaffle(draw)
  const [first, retry, next] = vi.mocked(api.post).mock.calls
  expect(first).toEqual(['/v2/events/A%20B/raffle', draw, { 'Idempotency-Key': expect.any(String) }])
  expect(retry).toEqual(first)
  expect(next[2]).not.toEqual(first[2])
})

it('advances the visibility revision only after a confirmed save', async () => {
  render(<Raffle gameId="ABC123" onBack={vi.fn()} onClose={vi.fn()} />)
  const selector = screen.getByLabelText('Mostrar sorteo en el home')
  await waitFor(() => expect(selector).toBeEnabled())
  fireEvent.click(selector)
  await waitFor(() => expect(selector).toHaveAttribute('aria-checked', 'false'))
  fireEvent.click(selector)
  await waitFor(() => expect(api.patch).toHaveBeenCalledTimes(2))
  expect(vi.mocked(api.patch).mock.calls.map(([, , headers]) => headers['If-Match'])).toEqual(['4', '5'])
})

it.each([undefined, true, false])('loads saved visibility in the raffle section (%s)', async (enabled) => {
  vi.mocked(api.get).mockResolvedValue({ ok: true, configRevision: 4, game: { showRaffleOnHome: enabled } })
  const onVisibilitySaved = vi.fn()
  render(<Raffle gameId="ABC123" onBack={vi.fn()} onClose={vi.fn()} onVisibilitySaved={onVisibilitySaved} />)
  const selector = screen.getByLabelText('Mostrar sorteo en el home')
  expect(selector).toBeDisabled()
  await waitFor(() => expect(selector).toBeEnabled())
  expect(selector).toHaveAttribute('role', 'switch')
  expect(selector).toHaveAttribute('aria-checked', String(enabled !== false))
  fireEvent.click(selector)
  await waitFor(() => expect(onVisibilitySaved).toHaveBeenCalledOnce())
  expect(api.patch).toHaveBeenCalledWith('/v2/events/ABC123/configuration', { gameId: 'ABC123', showRaffleOnHome: enabled === false }, { 'If-Match': '4' })
  expect(selector).toHaveAttribute('aria-checked', String(enabled === false))
})

it('retains the saved value and reports save failures without refreshing the home', async () => {
  vi.mocked(api.patch).mockRejectedValue(new Error('network'))
  const onVisibilitySaved = vi.fn()
  render(<Raffle gameId="ABC123" onBack={vi.fn()} onClose={vi.fn()} onVisibilitySaved={onVisibilitySaved} />)
  const selector = screen.getByLabelText('Mostrar sorteo en el home')
  await waitFor(() => expect(selector).toBeEnabled())
  fireEvent.click(selector)
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar')
  expect(selector).toHaveAttribute('aria-checked', 'true')
  expect(onVisibilitySaved).not.toHaveBeenCalled()
})

it('blocks the selector on load failure and supports retry', async () => {
  vi.mocked(api.get).mockRejectedValueOnce(new Error('network'))
  render(<Raffle gameId="ABC123" onBack={vi.fn()} onClose={vi.fn()} />)
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cargar')
  expect(screen.getByLabelText('Mostrar sorteo en el home')).toBeDisabled()
  expect(api.patch).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar carga' }))
  await waitFor(() => expect(screen.getByLabelText('Mostrar sorteo en el home')).toBeEnabled())
})
