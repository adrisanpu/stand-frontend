import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '../../api/api'
import { publicApi } from '../../api/publicApi'
import { savedGameSettings } from '../../api/operatorGames'
import { loadPreviewPairs, previewEventCode } from './previewCatalog'

vi.mock('../../api/api', () => ({ api: { get: vi.fn() } }))
vi.mock('../../api/publicApi', () => ({ publicApi: { getEmpareja2Catalog: vi.fn() } }))
vi.mock('../../api/operatorGames', () => ({
  savedGameSettings: vi.fn(),
  getOperatorGameConfiguration: vi.fn(async () => ({ game: { gameType: 'EMPAREJA2' } })),
}))

const pair = (id: string) => ({
  id, characters: [1, 2].map(n => ({ name: id + n, imageUrl: 'https://example.test/' + id + n })),
})
const revoke = vi.fn()
const update = vi.fn()
beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('URL', { createObjectURL: (blob: string) => 'blob:' + blob, revokeObjectURL: revoke })
  vi.stubGlobal('fetch', vi.fn(async (url: string) => ({ ok: !url.endsWith('broken2'), blob: async () => url })))
  vi.stubGlobal('Image', class {
    src = ''
    naturalWidth = 64
    naturalHeight = 64
    async decode() { if (this.src.endsWith('bad1')) throw new Error('Invalid PNG') }
  })
})
afterEach(() => { vi.unstubAllGlobals() })

it('only reads the selected pairs, verifies both images and releases object URLs', async () => {
  vi.mocked(savedGameSettings).mockReturnValue({ selectedPairIds: ['private', 'broken', 'bad', 'missing', 'ok'] })
  vi.mocked(api.get).mockResolvedValue({
    ok: true, pairs: [pair('ok'), pair('unused'), pair('bad'), pair('broken'), { id: 'missing', characters: [{ name: 'A' }, { name: 'B' }] }],
    privatePairs: [pair('private')],
  })
  const controller = new AbortController()
  expect(await loadPreviewPairs('ABC123', true, controller.signal, update)).toBe(2)
  expect(update.mock.lastCall?.[0]).toMatchObject([
    { characters: [{ name: 'private1' }, { name: 'private2' }] },
    { characters: [{ name: 'ok1' }, { name: 'ok2' }] },
  ])
  expect(fetch).toHaveBeenCalledTimes(8)
  expect(revoke).toHaveBeenCalledTimes(3)
  controller.abort()
  expect(revoke).toHaveBeenCalledTimes(7)
})

it('respects legacy pair count without substituting a pair outside the selection', async () => {
  vi.mocked(savedGameSettings).mockReturnValue({ numPairs: 1 })
  vi.mocked(api.get).mockResolvedValue({ ok: true, pairs: [pair('broken'), pair('ok')] })
  expect(await loadPreviewPairs('ABC123', true, new AbortController().signal, update)).toBe(0)
  expect(update).not.toHaveBeenCalled()
})

it('reads additional pages of the public event even if the first page has no usable images', async () => {
  const page = { ok: true, total: 2, limit: 1, expiresIn: 120 }
  vi.mocked(publicApi.getEmpareja2Catalog)
    .mockResolvedValueOnce({ ...page, offset: 0, pairs: [pair('broken')], hasMore: true })
    .mockResolvedValueOnce({ ...page, offset: 1, pairs: [pair('ok')], hasMore: false })
  const controller = new AbortController()
  expect(await loadPreviewPairs('ABC123', false, controller.signal, update)).toBe(1)
  expect(publicApi.getEmpareja2Catalog).toHaveBeenLastCalledWith('ABC123', { offset: 1, limit: 12 })
  expect(api.get).not.toHaveBeenCalled()
  controller.abort()
})

it('accepts only a valid event code or player URL and never uses the supplied host', () => {
  expect(previewEventCode(' abc123 ')).toBe('ABC123')
  expect(previewEventCode('https://playstand.app/play/abc123?ref=qr')).toBe('ABC123')
  expect(previewEventCode('https://example.org/other/ABC123')).toBe('')
  expect(previewEventCode('1001')).toBe('')
})
