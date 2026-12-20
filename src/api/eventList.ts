import { api } from './api'

export async function listEvents<T extends { gameId: string; createdAt?: string }>(filters: {
  archived?: boolean
  gameType?: string
} = {}): Promise<T[]> {
  const params = new URLSearchParams()
  if (filters.archived) params.set('archived', 'true')
  if (filters.gameType) params.set('gameType', filters.gameType)
  params.set('reviewVersion', '2')
  const seen = new Set<string>()
  const items: T[] = []
  for (;;) {
    const page = await api.get<{ ok: boolean; items: T[]; nextCursor?: string | null }>(`/v2/events?${params}`)
    if (page?.ok !== true || !Array.isArray(page.items) || page.items.some(item => !item?.gameId)) {
      throw new Error('Invalid operator games response')
    }
    items.push(...page.items)
    if (page.nextCursor == null) break
    if (typeof page.nextCursor !== 'string' || !page.nextCursor || seen.has(page.nextCursor)) {
      throw new Error('Invalid operator games cursor')
    }
    seen.add(page.nextCursor)
    params.set('cursor', page.nextCursor)
  }
  return items.sort((a, b) => (Date.parse(b.createdAt ?? '') || 0) - (Date.parse(a.createdAt ?? '') || 0))
}
