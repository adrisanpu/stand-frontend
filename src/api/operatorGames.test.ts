import { beforeEach, expect, it, vi } from 'vitest'
import { api } from './api'
import { archiveOperatorGame, deleteOperatorGamePermanently, getCloseOperation, getOperatorGame, listOperatorGames, operatorGameHomeUrl, publishThumbnail, savedGameSettings, setOperatorGameActive, unarchiveOperatorGame, type OperatorGameConfiguration } from './operatorGames'
import { previewConfigurationError } from '../core/admin/PlayableGamePreview'
import { DEFAULT_CROSS_CONFIG } from '../games/cross/crossTypes'
import { DEFAULT_STACK_CONFIG } from '../games/stack/stackLogic'
import { DEFAULT_RULETA_CONFIG } from '../games/ruleta/ruletaLogic'
import { uploadPresignedFile } from './presignedUpload'

vi.mock('./api', () => ({ api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }))
vi.mock('./presignedUpload', () => ({ uploadPresignedFile: vi.fn() }))
const game = { gameId: 'NEW', gameName: 'NEW_EVENT', gameType: 'STACK' }
beforeEach(() => { vi.clearAllMocks() })

it('projects legacy defaults for the saved preview without masking explicit invalid values', () => {
  const saved: OperatorGameConfiguration = {
    ok: true, configRevision: 0, rewardConditionsRevision: 'r',
    game: { gameId: '313A7D', gameName: 'ZOCO-02012027', gameType: 'EMPAREJA2' },
    configuration: { maxValidations: 50 }, empareja2CatalogPairCount: 12,
  }
  expect(savedGameSettings(saved)).toMatchObject({ numPairs: 12, maxValidations: 50 })
  expect(previewConfigurationError('EMPAREJA2', savedGameSettings(saved))).toBeNull()
  expect(previewConfigurationError('EMPAREJA2', savedGameSettings({ ...saved, configuration: { numPairs: -1 } }))).not.toBeNull()
  for (const gameType of ['LETRAS', 'IMPOSTOR']) {
    const settings = savedGameSettings({ ...saved, game: { ...saved.game, gameType }, configuration: {} })
    expect(previewConfigurationError(gameType, settings)).toBeNull()
  }
  expect(previewConfigurationError('EMPAREJA2', { numPairs: 2, catalogPairCount: 1, selectedPairIds: ['shared', 'private'] })).toBeNull()
})

it.each([
  ['T1MER', {}], ['BASKET', {}], ['DRIVE', {}], ['EMPAREJA2', {}], ['LETRAS', {}], ['IMPOSTOR', {}],
  ['STACK', DEFAULT_STACK_CONFIG], ['CROSS', DEFAULT_CROSS_CONFIG], ['RULETA', DEFAULT_RULETA_CONFIG],
])('accepts effective initial settings for the %s preview', (gameType, configuration) => {
  const saved: OperatorGameConfiguration = {
    ok: true, configRevision: 0, rewardConditionsRevision: 'r',
    game: { gameId: 'NEW', gameName: 'New', gameType }, configuration,
  }
  expect(previewConfigurationError(gameType, savedGameSettings(saved))).toBeNull()
})

it('publishes only a successfully uploaded PNG for the same event revision', async () => {
  const revision = 'a'.repeat(64)
  const upload = { ok: true, url: 'https://media.example', fields: { key: 'staged' }, uploadId: 'b'.repeat(32) }
  const thumbnail = { revision, url: 'https://media.example/signed' }
  const png = new Blob(['snapshot'], { type: 'image/png' })
  vi.mocked(api.post).mockResolvedValue(upload)
  vi.mocked(uploadPresignedFile).mockRejectedValueOnce(new Error('Upload failed'))
  await expect(publishThumbnail('NEW', revision, png)).rejects.toThrow('Upload failed')
  expect(api.put).not.toHaveBeenCalled()
  vi.mocked(api.put).mockResolvedValueOnce({ ok: true, thumbnail: { ...thumbnail, revision: 'c'.repeat(64) } })
    .mockResolvedValueOnce({ ok: true, thumbnail })
  await expect(publishThumbnail('NEW', revision, png)).rejects.toThrow('not confirmed')
  await expect(publishThumbnail('NEW', revision, png)).resolves.toEqual(thumbnail)
  expect(api.post).toHaveBeenCalledWith('/v2/events/NEW/thumbnail', { revision })
  expect(uploadPresignedFile).toHaveBeenCalledWith(upload.url, upload.fields, expect.any(File))
  expect(api.put).toHaveBeenCalledWith('/v2/events/NEW/thumbnail', { revision, uploadId: upload.uploadId })
})

it('lists owned games using the authenticated API without a type filter', async () => {
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: [game] })
  expect(await listOperatorGames()).toEqual([game])
  expect(api.get).toHaveBeenCalledWith('/v2/events?reviewVersion=2')
})

it('follows opaque cursors and orders the complete list newest first', async () => {
  const newer = { ...game, createdAt: '2026-11-01T00:00:00Z' }
  const older = { ...game, gameId: 'OLD', createdAt: '2025-11-01T00:00:00Z' }
  vi.mocked(api.get).mockResolvedValueOnce({ ok: true, items: [older], nextCursor: 'a+/=' })
    .mockResolvedValueOnce({ ok: true, items: [newer], nextCursor: null })
  expect(await listOperatorGames()).toEqual([newer, older])
  expect(api.get).toHaveBeenLastCalledWith('/v2/events?reviewVersion=2&cursor=a%2B%2F%3D')
})

it('rejects cursor loops without returning an incomplete list', async () => {
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: [], nextCursor: 'same' })
  await expect(listOperatorGames()).rejects.toThrow('cursor')
  expect(api.get).toHaveBeenCalledTimes(2)
})

it.each([
  { ok: false, items: [] },
  { ok: true },
  { ok: true, items: [game, game] },
  { ok: true, items: [{ ...game, gameId: '' }] },
  { ok: true, items: [{ ...game, gameType: '' }] },
  { ok: true, items: [{ ...game, gameType: 'UNKNOWN' }] },
  { ok: true, items: [{ ...game, createdAt: 'not-a-date' }] },
  { ok: true, items: [{ ...game, playerCount: -1 }] },
  { ok: true, items: [{ ...game, playerCount: 1.5 }] },
])('rejects invalid lists rather than showing an empty success: %j', async response => {
  vi.mocked(api.get).mockResolvedValue(response)
  await expect(listOperatorGames()).rejects.toThrow('Invalid operator games response')
})

it('keeps creation and player metadata from the owner response', async () => {
  const detailed = { ...game, createdAt: '2026-11-04T08:00:00Z', playerCount: 0 }
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: [detailed] })
  expect(await listOperatorGames()).toEqual([detailed])
})

it('requires the requested game identity before opening a home', async () => {
  vi.mocked(api.get).mockResolvedValue({ ok: true, game })
  expect(await getOperatorGame('NEW')).toEqual(game)
  expect(api.get).toHaveBeenCalledWith('/v2/events/NEW?reviewVersion=2')
  await expect(getOperatorGame('OTHER')).rejects.toThrow('Invalid operator game response')
})

it('propagates unavailable and unauthorized game errors', async () => {
  vi.mocked(api.get).mockRejectedValue(new Error('Forbidden'))
  await expect(getOperatorGame('OTHER')).rejects.toThrow('Forbidden')
})

it('encodes the selected game in the operational URL', () => {
  expect(operatorGameHomeUrl('a&b')).toBe('/home?gameId=a%26b')
})

it('requires the requested activity state to be confirmed', async () => {
  vi.mocked(api.post).mockResolvedValue({ status: 'pending', operationId: 'job', game: { gameId: 'NEW', isActive: false, lifecycleState: 'closing' } })
  await expect(setOperatorGameActive('NEW', false)).resolves.toEqual({ isActive: false, lifecycleState: 'closing', operationId: 'job' })
  await expect(setOperatorGameActive('NEW', true)).rejects.toThrow('not confirmed')
})

it('only accepts matching completed closure operations', async () => {
  const closed = { ok: true, status: 'completed', operationId: 'job/1', game: { gameId: 'NEW', isActive: false, lifecycleState: 'inactive' } }
  vi.mocked(api.get).mockResolvedValueOnce({ ...closed, status: 'failed' }).mockResolvedValue(closed)
  await expect(getCloseOperation('NEW', 'job/1')).rejects.toMatchObject({ code: 'CloseFailed' })
  await expect(getCloseOperation('NEW', 'other')).rejects.toThrow('Invalid close operation')
  await expect(getCloseOperation('NEW', 'job/1')).resolves.toMatchObject({ isActive: false, lifecycleState: 'inactive' })
  expect(api.get).toHaveBeenLastCalledWith('/v2/events/NEW/operations/job%2F1')
})

it('requires identity and success confirmation before removing a card', async () => {
  vi.mocked(api.post).mockResolvedValue({ gameId: 'OTHER', message: 'Game archived successfully' })
  await expect(archiveOperatorGame('NEW')).rejects.toThrow('not confirmed')
  vi.mocked(api.post).mockResolvedValue({ gameId: 'NEW', message: 'Game archived successfully' })
  await expect(archiveOperatorGame('NEW')).resolves.toBeUndefined()
})

it.each([
  { gameId: 'NEW', isActive: false },
  { gameId: 'NEW', isActive: false, lifecycleState: 'active' },
  { gameId: 'NEW', isActive: false, lifecycleState: 'unknown' },
])('does not confirm an outdated or inconsistent lifecycle response: %j', async game => {
  vi.mocked(api.post).mockResolvedValue({ game })
  await expect(setOperatorGameActive('NEW', false)).rejects.toThrow('not confirmed')
})

const archivedGame = { ...game, isActive: false, lifecycleState: 'inactive', archivedAt: '2026-01-01T00:00:00Z' }

it('requests archived events explicitly and rejects data from the wrong view', async () => {
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: [archivedGame] })
  expect(await listOperatorGames(true)).toEqual([archivedGame])
  expect(api.get).toHaveBeenCalledWith('/v2/events?archived=true&reviewVersion=2')
  await expect(listOperatorGames()).rejects.toThrow('Invalid operator games response')
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: [game] })
  await expect(listOperatorGames(true)).rejects.toThrow('Invalid operator games response')
})

it.each([
  { ...archivedGame, archivedAt: 'not-a-date' },
  { ...archivedGame, isActive: true },
  { ...archivedGame, deletionStartedAt: 'not-a-date' },
  { ...game, deletionStartedAt: '2026-01-01T00:00:00Z' },
])('rejects invalid archive/deletion metadata: %j', async value => {
  vi.mocked(api.get).mockResolvedValue({ ok: true, items: [value] })
  await expect(listOperatorGames(true)).rejects.toThrow('Invalid operator games response')
})

it('restores without activation using a distinct mutation', async () => {
  vi.mocked(api.post).mockResolvedValue({
    message: 'Game unarchived successfully', game: { ...game, isActive: false, lifecycleState: 'inactive' },
  })
  await expect(unarchiveOperatorGame('NEW')).resolves.toBeUndefined()
  expect(api.post).toHaveBeenCalledWith('/v2/events/NEW/unarchive', { gameId: 'NEW' })
})

it.each([
  { ...game, isActive: true, lifecycleState: 'active' },
  { ...game, gameId: 'OTHER', isActive: false, lifecycleState: 'inactive' },
  archivedGame,
  { ...game, isActive: false },
])('does not confirm inconsistent restoration: %j', async value => {
  vi.mocked(api.post).mockResolvedValue({ message: 'Game unarchived successfully', game: value })
  await expect(unarchiveOperatorGame('NEW')).rejects.toThrow('not confirmed')
})

it('distinguishes permanent deletion from archival and requires the exact confirmation response', async () => {
  vi.mocked(api.delete).mockResolvedValue({ gameId: 'NEW', message: 'Game archived successfully' })
  await expect(deleteOperatorGamePermanently('NEW', 'NEW_EVENT')).rejects.toThrow('not confirmed')
  vi.mocked(api.delete).mockResolvedValue({ gameId: 'OTHER', message: 'Game permanently deleted successfully' })
  await expect(deleteOperatorGamePermanently('NEW', 'NEW_EVENT')).rejects.toThrow('not confirmed')
  vi.mocked(api.delete).mockResolvedValue({ gameId: 'NEW', message: 'Game permanently deleted successfully' })
  await expect(deleteOperatorGamePermanently('NEW', 'NEW_EVENT')).resolves.toBeUndefined()
  expect(api.delete).toHaveBeenLastCalledWith('/v2/events/NEW', { permanent: true, confirmation: 'NEW_EVENT' })
})
