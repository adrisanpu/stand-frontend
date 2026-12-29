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

it('disables automatic draws for the Instagram raffle and marks manual launches', async () => {
  vi.mocked(api.get).mockResolvedValue({ ok: true, configRevision: 4, game: { raffleManualOnly: true } })
  vi.mocked(api.post).mockResolvedValue({ gameId: 'ABC123', winners: ['Ana'] })
  render(<Raffle gameId="ABC123" onBack={vi.fn()} onClose={vi.fn()} />)
  expect(await screen.findByText('Este sorteo solo se puede lanzar manualmente.')).toBeInTheDocument()
  expect(screen.queryByRole('switch', { name: 'Activar sorteo automático' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Ejecutar sorteo' }))
  await waitFor(() => expect(api.post).toHaveBeenCalledWith(
    '/v2/events/ABC123/raffle',
    { gameId: 'ABC123', numberOfWinners: 1, applicableOnlyValidated: false, manual: true, eligibilityMode: 'all' },
    { 'Idempotency-Key': expect.any(String) },
  ))
})

it('waits for the durable raffle result and shows notification status', async () => {
  vi.mocked(api.get)
    .mockResolvedValueOnce({ ok: true, configRevision: 4, game: { raffleManualOnly: true } })
    .mockResolvedValueOnce({
      ok: true, configRevision: 4,
      game: { raffleManualOnly: true, raffleDraw: { id: 'draw1', state: 'complete', winners: ['Ana'] } },
      raffleWinners: [{ playerId: 1, username: 'Ana', noticeStatus: 'email_sent' }],
    })

  vi.mocked(api.post).mockResolvedValue({ gameId: 'ABC123', state: 'running', drawId: 'draw1' })
  render(<Raffle gameId="ABC123" onBack={vi.fn()} onClose={vi.fn()} />)
  await screen.findByText('Este sorteo solo se puede lanzar manualmente.')
  fireEvent.click(screen.getByRole('button', { name: 'Ejecutar sorteo' }))
  expect(await screen.findByText('Ana: Avisado por email')).toBeInTheDocument()
  expect(screen.getByText('¡Ganadores del Sorteo!')).toBeInTheDocument()
})

it('sends the questionnaire eligibility separately from validation', async () => {
  vi.mocked(api.get).mockResolvedValue({ ok: true, configRevision: 4, game: { raffleManualOnly: true } })
  vi.mocked(api.post).mockResolvedValue({ gameId: 'ABC123', winners: [] })
  render(<Raffle gameId="ABC123" onBack={vi.fn()} onClose={vi.fn()} />)
  await screen.findByText('Este sorteo solo se puede lanzar manualmente.')
  fireEvent.change(screen.getByLabelText('Aplicable a'), { target: { value: 'quiz' } })
  fireEvent.click(screen.getByRole('button', { name: 'Ejecutar sorteo' }))
  await waitFor(() => expect(api.post).toHaveBeenCalledWith(
    '/v2/events/ABC123/raffle',
    expect.objectContaining({ eligibilityMode: 'quiz', applicableOnlyValidated: true }),
    expect.anything(),
  ))
})

it('resumes a running draw and reports failure without displaying winners', async () => {
  vi.mocked(api.get)
    .mockResolvedValueOnce({
      ok: true, configRevision: 4,
      game: { raffleManualOnly: true, raffleDraw: { id: 'draw1', state: 'running', checked: 5 } },
    })
    .mockResolvedValueOnce({
      ok: true, configRevision: 4,
      game: { raffleManualOnly: true, raffleDraw: { id: 'draw1', state: 'failed', error: 'InstagramVerificationUnavailable' } },
    })
  render(<Raffle gameId="ABC123" onBack={vi.fn()} onClose={vi.fn()} />)
  expect(await screen.findByRole('alert')).toHaveTextContent('No se han seleccionado ganadores')
  expect(screen.queryByText('¡Ganadores del Sorteo!')).not.toBeInTheDocument()
  expect(api.post).not.toHaveBeenCalled()
})

it('reconciles an unconfirmed launch before allowing another draw', async () => {
  vi.mocked(api.get)
    .mockResolvedValueOnce({ ok: true, configRevision: 4, game: { raffleManualOnly: true } })
    .mockResolvedValue({
      ok: true, configRevision: 4,
      game: { raffleManualOnly: true, raffleDraw: { id: 'draw-new', state: 'running', checked: 1 } },
    })
  vi.mocked(api.post).mockRejectedValue(Object.assign(new Error('Offline'), { isNetworkError: true }))
  render(<Raffle gameId="ABC123" onBack={vi.fn()} onClose={vi.fn()} />)
  await screen.findByText('Este sorteo solo se puede lanzar manualmente.')
  fireEvent.click(screen.getByRole('button', { name: 'Ejecutar sorteo' }))
  expect(await screen.findByText(/Verificando participantes:/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Ejecutando sorteo...' })).toBeDisabled()
  expect(api.post).toHaveBeenCalledTimes(2)
})
