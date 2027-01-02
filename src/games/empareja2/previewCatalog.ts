import { api } from '../../api/api'
import { getOperatorGameConfiguration, savedGameSettings } from '../../api/operatorGames'
import { publicApi } from '../../api/publicApi'
import type { Empareja2CatalogPair, Empareja2CharacterCard } from './empareja2Types'

type Row = { characters: Empareja2CharacterCard[] }
type OperatorPair = Row & { id: string }

export function previewEventCode(value: string) {
  const match = value.trim().match(/^(?:https?:\/\/[^/]+\/play\/)?([0-9A-HJKMNP-Z]{6})\/?(?:[?#].*)?$/i)
  return match?.[1].toUpperCase() ?? ''
}

async function selectedPairs(gameId: string): Promise<Row[]> {
  const [config, catalog] = await Promise.all([
    getOperatorGameConfiguration(gameId),
    api.get<{ ok: boolean; pairs: OperatorPair[]; privatePairs?: OperatorPair[] }>(
      `/v2/events/${encodeURIComponent(gameId)}/catalog?includePrivate=true`),
  ])
  if (!catalog.ok || config.game.gameType !== 'EMPAREJA2') throw new Error('Invalid catalog')
  const { selectedPairIds, numPairs } = savedGameSettings(config)
  if (Array.isArray(selectedPairIds)) {
    const byId = new Map([...catalog.pairs, ...(catalog.privatePairs ?? [])].map(pair => [pair.id, pair]))
    return selectedPairIds.flatMap(id => byId.get(id) ?? [])
  }
  return catalog.pairs.filter(pair => pair.characters.length >= 2).slice(0, Number(numPairs))
}

async function* pages(gameId: string, operator: boolean, signal: AbortSignal) {
  if (operator) {
    yield await selectedPairs(gameId)
    return
  }
  let offset = 0
  while (!signal.aborted) {
    const page = await publicApi.getEmpareja2Catalog(gameId, { offset, limit: 12 })
    if (!page.ok || page.offset !== offset) throw new Error('Invalid catalog page')
    yield page.pairs
    offset += page.pairs.length
    if (!page.hasMore || !page.pairs.length || offset >= page.total) return
  }
}

// Keep verified images in memory while the preview is open. S3 signatures expire
// quickly, so rotating back to an earlier pair must not require another download.
async function imageFor(card: Empareja2CharacterCard, signal: AbortSignal) {
  if (!card.imageUrl) throw new Error('Missing artwork')
  const response = await fetch(card.imageUrl, { signal, credentials: 'omit' })
  if (!response.ok) throw new Error('Missing artwork')
  const url = URL.createObjectURL(await response.blob())
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('Empty artwork')
    signal.throwIfAborted()
    return { name: card.name.trim(), imageUrl: url }
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
}

async function verifyPair(row: Row, signal: AbortSignal): Promise<Empareja2CatalogPair | null> {
  const cards = row?.characters
  if (!Array.isArray(cards) || cards.length !== 2 ||
      !cards.every(card => card?.name?.trim() && card.imageUrl?.trim())) return null
  const [left, right] = await Promise.allSettled(cards.map(card => imageFor(card, signal)))
  if (!signal.aborted && left.status === 'fulfilled' && right.status === 'fulfilled') {
    return { characters: [left.value, right.value] }
  }
  for (const result of [left, right]) {
    if (result.status === 'fulfilled') URL.revokeObjectURL(result.value.imageUrl)
  }
  return null
}

export async function loadPreviewPairs(gameId: string, operator: boolean, signal: AbortSignal,
  onReady: (pairs: Empareja2CatalogPair[]) => void) {
  const ready: Empareja2CatalogPair[] = []
  signal.addEventListener('abort', () => {
    for (const pair of ready) for (const card of pair.characters) URL.revokeObjectURL(card.imageUrl!)
  }, { once: true })
  for await (const rows of pages(gameId, operator, signal)) {
    for (let i = 0; i < rows.length; i += 3) {
      signal.throwIfAborted()
      const batch = await Promise.all(rows.slice(i, i + 3).map(row => verifyPair(row, signal)))
      for (const pair of batch) {
        if (!pair) continue
        if (signal.aborted) {
          for (const card of pair.characters) URL.revokeObjectURL(card.imageUrl!)
        } else ready.push(pair)
      }
      if (!signal.aborted && ready.length) onReady([...ready])
    }
  }
  return ready.length
}
