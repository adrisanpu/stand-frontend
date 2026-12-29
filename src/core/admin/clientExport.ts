import { getClientHistory, searchClients, type ClientHistory, type ClientSummary } from '../../api/clients'

export async function loadClientExport(search: string, gameId: string): Promise<ClientHistory[]> {
  const clients: ClientSummary[] = []
  let total: number | undefined
  for (let page = 1; total === undefined || clients.length < total; page++) {
    const result = await searchClients(page, search, gameId)
    if (result.page !== page || (total !== undefined && result.total !== total)) {
      throw new Error('Client directory changed during export')
    }
    total = result.total
    clients.push(...result.clients)
    if (new Set(clients.map(client => client.id)).size !== clients.length) {
      throw new Error('Client directory changed during export')
    }
  }

  const histories: ClientHistory[] = []
  for (let i = 0; i < clients.length; i += 10) {
    const batch = await Promise.all(clients.slice(i, i + 10).map(client =>
      gameId ? getClientHistory(client.id, gameId) : getClientHistory(client.id)))
    for (const history of batch) {
      if (!history.participations.length
        || (!gameId && history.participations.length !== history.client.participationCount)) {
        throw new Error('Client history changed during export')
      }
      if (gameId && !history.participations.some(participation => participation.gameId === gameId)) {
        throw new Error('Client history changed during export')
      }
      histories.push(history)
    }
  }
  return histories
}

export async function buildClientWorkbook(
  histories: ClientHistory[], selectedGameId: string,
): Promise<Uint8Array> {
  const { Workbook } = await import('exceljs')
  const workbook = new Workbook()
  const groups = new Map<string, { name: string; rows: string[][] }>()

  for (const { client, participations } of histories) {
    for (const participation of participations) {
      if (selectedGameId && participation.gameId !== selectedGameId) continue
      const group = groups.get(participation.gameId) ?? {
        name: participation.gameName || participation.gameId, rows: [],
      }
      group.rows.push([
        client.name || '', client.email, client.phone || '', participation.joinedAt || '',
        participation.awards.map(award => award.name || '').join('\n'),
        participation.awards.map(award => award.source || '').join('\n'),
        participation.awards.map(award => award.condition || '').join('\n'),
        participation.awards.map(award => award.awardedAt || '').join('\n'),
        participation.awards.map(award => award.deliveryChannel || '').join('\n'),
        participation.awards.map(award => award.awardState || '').join('\n'),
        participation.instagramUsername
          ? `@${participation.instagramUsername}${participation.instagramConflict ? ' (vinculación en conflicto)' : ''}`
          : participation.instagramLinked ? (participation.instagramConflict
            ? 'Vinculación en conflicto; nombre no disponible' : 'Nombre no disponible') : '',
      ])
      groups.set(participation.gameId, group)
    }
  }

  if (!groups.size) throw new Error('No participations to export')
  const usedNames = new Set<string>()
  for (const [gameId, group] of groups) {
    let base = Array.from(group.name, char => '[]:*?/\\'.includes(char) || char.charCodeAt(0) < 32 ? ' ' : char).join('')
      .trim().slice(0, 31).replace(/^'+|'+$/g, '').trim() || 'Partida'
    if (base === 'History') base = 'History (1)'
    let name = base
    for (let suffix = 2; usedNames.has(name.toLocaleLowerCase()); suffix++) {
      const ending = ` (${suffix})`
      name = `${base.slice(0, 31 - ending.length).replace(/'+$/g, '')}${ending}`
    }
    usedNames.add(name.toLocaleLowerCase())
    const sheet = workbook.addWorksheet(name)
    sheet.addRow(['nombre_cliente', 'email', 'telefono', 'fecha', 'nombre_premio',
      'origen_premio', 'condicion_premio', 'fecha_premio', 'entrega_premio', 'estado_premio', 'instagram'])
    for (const row of group.rows) {
      if (row.some(value => value.length > 32767)) throw new Error(`Excel cell limit exceeded for ${gameId}`)
      sheet.addRow(row)
    }
    sheet.getRow(1).font = { bold: true }
    sheet.columns.forEach(column => { column.width = 24 })
    for (let column = 5; column <= 10; column++) {
      sheet.getColumn(column).alignment = { wrapText: true, vertical: 'top' }
    }
    sheet.views = [{ state: 'frozen', ySplit: 1 }]
  }
  return new Uint8Array(await workbook.xlsx.writeBuffer())
}
