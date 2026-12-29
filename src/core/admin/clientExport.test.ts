import { beforeEach, expect, it, vi } from 'vitest'
import { Workbook } from 'exceljs'
import { getClientHistory, searchClients, type ClientHistory } from '../../api/clients'
import { buildClientWorkbook, loadClientExport } from './clientExport'

vi.mock('../../api/clients', () => ({ getClientHistory: vi.fn(), searchClients: vi.fn() }))
const client = { id: 'a'.repeat(64), name: '=Ana', email: 'ana@example.com', phone: '+123', participationCount: 2 }
const history: ClientHistory = {
  client,
  participations: [
    { gameId: 'ONE', gameName: 'Feria', gameType: 'STACK', joinedAt: '2026-01-01', name: 'Ana', phone: null,
      instagramUsername: 'ana_insta', instagramLinked: true,
      awards: [
        { id: '1', name: '=Premio', source: 'stand', condition: 'ranking', awardedAt: '2026-01-02', awardState: 'delivered',
          kivlyAssignmentState: null, emailState: null, deliveryChannel: 'email', collected: true, collectedAt: null },
        { id: '2', name: 'Segundo', source: 'kivly', condition: null, awardedAt: null, awardState: 'confirmed',
          kivlyAssignmentState: 'confirmed', emailState: null, deliveryChannel: 'wallet', collected: false, collectedAt: null },
      ] },
    { gameId: 'TWO', gameName: 'Feria', gameType: 'STACK', joinedAt: null, name: null, phone: null,
      instagramUsername: null, instagramLinked: true, awards: [] },
  ],
}
beforeEach(() => { vi.clearAllMocks() })

it('writes one sheet per game and one row per participation, with text cells and grouped prizes', async () => {
  const bytes = await buildClientWorkbook([history], '')
  const book = new Workbook()
  await book.xlsx.load(new Uint8Array(bytes).buffer)
  expect(book.worksheets.map(sheet => sheet.name)).toEqual(['Feria', 'Feria (2)'])
  const first = book.worksheets[0]
  expect(first.rowCount).toBe(2)
  expect(first.getCell('A2').value).toBe('=Ana')
  expect(first.getCell('A2').type).toBe(3)
  expect(Array.from({ length: 11 }, (_, index) => first.getRow(1).getCell(index + 1).value)).toEqual([
    'nombre_cliente', 'email', 'telefono', 'fecha', 'nombre_premio',
    'origen_premio', 'condicion_premio', 'fecha_premio', 'entrega_premio', 'estado_premio', 'instagram'])
  expect(first.getCell('D2').value).toBe('2026-01-01')
  expect(first.getCell('E2').value).toBe('=Premio\nSegundo')
  expect(first.getCell('F2').value).toBe('stand\nkivly')
  expect(first.getCell('G2').value).toBe('ranking\n')
  expect(first.getCell('H2').value).toBe('2026-01-02\n')
  expect(first.getCell('I2').value).toBe('email\nwallet')
  expect(first.getCell('J2').value).toBe('delivered\nconfirmed')
  expect(first.getCell('K2').value).toBe('@ana_insta')
  expect(book.worksheets[1].getCell('K2').value).toBe('Nombre no disponible')
  expect(book.worksheets[1].getCell('E2').value).toBe('')
  const filtered = new Workbook()
  await filtered.xlsx.load(new Uint8Array(await buildClientWorkbook([history], 'TWO')).buffer)
  expect(filtered.worksheets).toHaveLength(1)
  expect(filtered.worksheets[0].getCell('A2').value).toBe('=Ana')
})

it('loads every matching page and rejects incomplete histories', async () => {
  const clients = Array.from({ length: 26 }, (_, i) => ({ ...client, id: i.toString(16).padStart(64, '0') }))
  vi.mocked(searchClients).mockImplementation(async page => ({
    clients: page === 1 ? clients.slice(0, 25) : clients.slice(25), page, total: 26,
  }))
  vi.mocked(getClientHistory).mockImplementation(async id => ({
    ...history, client: { ...client, id }, participations: history.participations.slice(0, 1),
  }))
  expect(await loadClientExport('Ana', 'ONE')).toHaveLength(26)
  expect(searchClients).toHaveBeenLastCalledWith(2, 'Ana', 'ONE')
  expect(getClientHistory).toHaveBeenCalledWith(clients[0].id, 'ONE')
  vi.mocked(getClientHistory).mockRejectedValueOnce(new Error('offline'))
  await expect(loadClientExport('Ana', 'ONE')).rejects.toThrow('offline')
})
