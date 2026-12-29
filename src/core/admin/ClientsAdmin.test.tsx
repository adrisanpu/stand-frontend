import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { getClientHistory, searchClients } from '../../api/clients'
import { listOperatorGames } from '../../api/operatorGames'
import { buildClientWorkbook, loadClientExport } from './clientExport'
import { OperatorLanguageProvider } from '../shell/operatorLanguage'
import ClientsAdmin from './ClientsAdmin'

vi.mock('../../api/clients', () => ({
  getClientHistory: vi.fn(),
  searchClients: vi.fn(),
}))
vi.mock('../../api/operatorGames', () => ({ listOperatorGames: vi.fn() }))
const user = vi.hoisted(() => ({ plan: 'event' }))
vi.mock('../../auth/useCurrentUser', () => ({ useCurrentUser: () => user }))
vi.mock('./clientExport', () => ({ loadClientExport: vi.fn(), buildClientWorkbook: vi.fn() }))

const client = {
  id: 'b'.repeat(64), name: 'Ana', email: 'ana@example.com',
  phone: '+34600000000', participationCount: 1,
  instagramUsernames: ['ana_insta', 'otra_cuenta'], instagramUsernameUnavailable: true,
  instagramUsernameConflicts: ['cuenta_conflicto'],
}

beforeEach(() => {
  vi.clearAllMocks()
  user.plan = 'event'
  vi.mocked(listOperatorGames).mockImplementation(async archived => archived
    ? [{ gameId: 'OLD', gameName: 'Feria', gameType: 'STACK', archivedAt: '2026-01-01T00:00:00Z' }]
    : [{ gameId: 'ABC123', gameName: 'Feria', gameType: 'STACK' }])
  vi.mocked(searchClients).mockResolvedValue({ clients: [client], page: 1, total: 1 })
  vi.mocked(getClientHistory).mockResolvedValue({
    client,
    participations: [{
      gameId: 'ABC123', gameName: 'Feria', gameType: 'STACK',
      joinedAt: null, name: 'Ana', phone: client.phone,
      awards: [
        {
          id: 'award_kivly', name: 'Membresía', modelId: 'vale_descuento', imageUrl: 'https://example.com/prize.png', source: 'kivly', condition: null,
          awardedAt: null, awardState: 'confirmed', kivlyAssignmentState: 'confirmed',
          emailState: 'accepted', deliveryChannel: 'wallet', collected: false, collectedAt: null,
        },
        {
          id: 'award_stand', name: 'Entrada', source: 'stand', condition: null,
          awardedAt: null, awardState: 'delivered', kivlyAssignmentState: null,
          emailState: 'accepted', deliveryChannel: 'email', collected: true,
          collectedAt: '2026-11-04T10:00:00Z',
        },
      ],
    }],
  })
})

it('shows verified contact details and keeps prize, Kivly, email and collection states distinct', async () => {
  render(<OperatorLanguageProvider><ClientsAdmin /></OperatorLanguageProvider>)

  const entry = await screen.findByRole('radio', { name: 'Ver historial de Ana' })
  expect(entry.closest('tr')).toHaveTextContent('ana@example.com')
  expect(entry.closest('tr')).toHaveTextContent('@ana_insta, @otra_cuenta, Nombre no disponible')
  expect(entry.closest('tr')).toHaveTextContent('@cuenta_conflicto (vinculación en conflicto)')
  expect(entry).not.toBeChecked()
  expect(screen.getByText('+34600000000')).toBeInTheDocument()
  fireEvent.click(entry.closest('tr')!)

  const kivlyStatus = await screen.findByText('Asignación Kivly: Confirmada')
  const historyPanel = screen.getByRole('region', { name: 'Historial del cliente' })
  expect(entry.closest('tr')?.nextElementSibling).toContainElement(historyPanel)
  expect(entry).toBeChecked()
  expect(entry).toHaveAttribute('aria-controls', `client-history-${client.id}`)
  expect(within(historyPanel).queryByText(client.email)).not.toBeInTheDocument()
  expect(within(historyPanel).queryByText(client.phone)).not.toBeInTheDocument()
  expect(within(historyPanel).queryByText(client.name)).not.toBeInTheDocument()
  expect(within(historyPanel).queryByRole('button', { name: 'Cerrar' })).not.toBeInTheDocument()
  expect(historyPanel.querySelector('img[src="/prizes/previews/vale_descuento.png"]')).toBeInTheDocument()
  expect(historyPanel.querySelector('img.h-8')).toBeInTheDocument()
  expect(kivlyStatus.closest('tr')).not.toHaveTextContent('Recogido')
  expect(screen.getAllByText('Premio ganado')).toHaveLength(2)
  expect(screen.getAllByText('Email: Aceptado para envío')).toHaveLength(2)
  expect(screen.getByText('Recogida STAND: Recogido')).toBeInTheDocument()
  const disclosure = screen.getByRole('button', { name: 'Ana' })
  expect(disclosure).toHaveAttribute('aria-controls', historyPanel.id)
  fireEvent.click(disclosure)
  expect(disclosure).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByRole('region', { name: 'Historial del cliente' })).not.toBeInTheDocument()
  expect(entry).not.toBeChecked()
})

it('opens history beneath the clicked row and closes the previous row', async () => {
  const second = { ...client, id: 'c'.repeat(64), name: 'Bea', email: 'bea@example.com' }
  vi.mocked(searchClients).mockResolvedValue({ clients: [client, second], page: 1, total: 2 })
  vi.mocked(getClientHistory).mockImplementation(async id => ({
    client: id === client.id ? client : second,
    participations: [{
      gameId: id === client.id ? 'FIRST' : 'SECOND',
      gameName: id === client.id ? 'Primera partida' : 'Segunda partida',
      gameType: 'STACK', joinedAt: null, name: null, phone: null, awards: [],
    }],
  }))
  render(<OperatorLanguageProvider><ClientsAdmin /></OperatorLanguageProvider>)
  const firstEntry = await screen.findByRole('radio', { name: 'Ver historial de Ana' })
  const secondEntry = screen.getByRole('radio', { name: 'Ver historial de Bea' })
  fireEvent.click(firstEntry)
  await screen.findByRole('rowheader', { name: 'Primera partida' })
  fireEvent.click(secondEntry)
  const heading = await screen.findByRole('rowheader', { name: 'Segunda partida' })
  const panel = screen.getByRole('region', { name: 'Historial del cliente' })
  expect(secondEntry.closest('tr')?.nextElementSibling).toContainElement(panel)
  expect(panel).toContainElement(heading)
  expect(firstEntry).not.toBeChecked()
  expect(screen.queryByRole('rowheader', { name: 'Primera partida' })).not.toBeInTheDocument()
  fireEvent.click(secondEntry.closest('tr')!)
  expect(screen.queryByRole('region', { name: 'Historial del cliente' })).not.toBeInTheDocument()
})

it('navigates pages with arrows and filters all clients without fetching history', async () => {
  const second = { ...client, id: 'c'.repeat(64), name: 'Bea', email: 'bea@example.com' }
  vi.mocked(searchClients)
    .mockResolvedValueOnce({ clients: [client], page: 1, total: 26 })
    .mockResolvedValueOnce({ clients: [second], page: 2, total: 26 })
    .mockResolvedValueOnce({ clients: [client], page: 1, total: 26 })
    .mockResolvedValueOnce({ clients: [second], page: 1, total: 1 })
  render(<OperatorLanguageProvider><ClientsAdmin /></OperatorLanguageProvider>)
  await screen.findByRole('radio', { name: 'Ver historial de Ana' })
  expect(searchClients).toHaveBeenCalledTimes(1)
  expect(screen.getByText('1-25 de 26')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Página anterior' })).toBeDisabled()
  expect(getClientHistory).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }))
  await screen.findByRole('radio', { name: 'Ver historial de Bea' })
  expect(searchClients).toHaveBeenLastCalledWith(2, '')
  expect(screen.getByText('26-26 de 26')).toBeInTheDocument()
  expect(screen.queryByRole('radio', { name: 'Ver historial de Ana' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Página siguiente' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Página anterior' }))
  await screen.findByRole('radio', { name: 'Ver historial de Ana' })
  fireEvent.change(screen.getByRole('searchbox', { name: 'Filtrar clientes' }), { target: { value: 'Bea' } })
  await screen.findByRole('radio', { name: 'Ver historial de Bea' })
  expect(searchClients).toHaveBeenLastCalledWith(1, 'Bea')
  expect(screen.getByText('1-1 de 1')).toBeInTheDocument()
  expect(getClientHistory).not.toHaveBeenCalled()
})

it('filters by an archived event and restores all events', async () => {
  render(<OperatorLanguageProvider><ClientsAdmin /></OperatorLanguageProvider>)
  await screen.findByRole('option', { name: 'Feria (OLD) — Archivada' })
  const filter = screen.getByRole('combobox', { name: 'Filtrar por partida' })
  expect(filter).toHaveValue('')
  fireEvent.change(filter, { target: { value: 'OLD' } })
  await waitFor(() => expect(searchClients).toHaveBeenLastCalledWith(1, '', 'OLD'))
  await screen.findByRole('radio', { name: 'Ver historial de Ana' })
  fireEvent.change(filter, { target: { value: '' } })
  await waitFor(() => expect(searchClients).toHaveBeenLastCalledWith(1, ''))
  await screen.findByRole('radio', { name: 'Ver historial de Ana' })
})

it('gates export on plan and reports export failures', async () => {
  user.plan = 'free'
  const { unmount } = render(<OperatorLanguageProvider><ClientsAdmin /></OperatorLanguageProvider>)
  await screen.findByRole('radio', { name: 'Ver historial de Ana' })
  expect(screen.getByRole('button', { name: 'Exportar Excel' })).toBeDisabled()
  unmount()

  user.plan = 'event'
  vi.mocked(loadClientExport).mockRejectedValue(new Error('offline'))
  render(<OperatorLanguageProvider><ClientsAdmin /></OperatorLanguageProvider>)
  await screen.findByRole('radio', { name: 'Ver historial de Ana' })
  fireEvent.click(screen.getByRole('button', { name: 'Exportar Excel' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo exportar el Excel')
  expect(loadClientExport).toHaveBeenCalledWith('', '')
  expect(buildClientWorkbook).not.toHaveBeenCalled()
})

it('exports the selected event with the active search', async () => {
  const createUrl = vi.fn(() => 'blob:clients')
  const revokeUrl = vi.fn()
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = createUrl
    static revokeObjectURL = revokeUrl
  })
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  vi.mocked(loadClientExport).mockResolvedValue([])
  vi.mocked(buildClientWorkbook).mockResolvedValue(new Uint8Array([1, 2]))
  try {
    render(<OperatorLanguageProvider><ClientsAdmin /></OperatorLanguageProvider>)
    await screen.findByRole('option', { name: 'Feria (OLD) — Archivada' })
    fireEvent.change(screen.getByRole('combobox', { name: 'Filtrar por partida' }), { target: { value: 'OLD' } })
    fireEvent.change(screen.getByRole('searchbox', { name: 'Filtrar clientes' }), { target: { value: 'Ana' } })
    await waitFor(() => expect(searchClients).toHaveBeenLastCalledWith(1, 'Ana', 'OLD'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exportar Excel' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Exportar Excel' }))
    await waitFor(() => expect(click).toHaveBeenCalledOnce())
    expect(loadClientExport).toHaveBeenCalledWith('Ana', 'OLD')
    expect(buildClientWorkbook).toHaveBeenCalledWith([], 'OLD')
    expect(revokeUrl).toHaveBeenCalledWith('blob:clients')
  } finally {
    click.mockRestore()
    vi.unstubAllGlobals()
  }
})
