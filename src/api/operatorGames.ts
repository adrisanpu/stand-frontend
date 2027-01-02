import { api } from './api'
import { listEvents } from './eventList'
import { normalizeGameType } from '../core/gameTypeMap'
import { getGameById } from '../games'
import { gameVisuals, type GameStyle } from '../games/gameStyles'
import { isVisualAssets, isVisualScenario, type VisualAssets, type VisualScenario } from '../games/visualScenario'
import type { PrizeCatalog } from '../core/prizes'
import type { GameFormConfig } from '../core/formConfig'
import { uploadPresignedFile } from './presignedUpload'
import { DEFAULT_LETRAS_WORD } from '../games/letras/letrasTypes'

export const SETUP_REVIEW_SECTIONS = ['appearance', 'client', 'form', 'configuration', 'questionnaire', 'conditions', 'prizes'] as const
export type SetupReviewSection = typeof SETUP_REVIEW_SECTIONS[number]
export type SetupReviewProgress = {
  version: 1 | 2
  revision: string
  confirmedSections: SetupReviewSection[]
  completed: boolean
}

function isSetupReviewProgress(value: unknown): value is SetupReviewProgress {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const progress = value as Partial<SetupReviewProgress>
  const expected: readonly SetupReviewSection[] = progress.version === 1 ? SETUP_REVIEW_SECTIONS.filter(section => section !== 'client') : SETUP_REVIEW_SECTIONS
  return (progress.version === 1 || progress.version === 2) && typeof progress.revision === 'string' && !!progress.revision.trim()
    && typeof progress.completed === 'boolean' && Array.isArray(progress.confirmedSections)
    && progress.confirmedSections.every(section => expected.includes(section))
    && new Set(progress.confirmedSections).size === progress.confirmedSections.length
    && (!progress.completed || progress.confirmedSections.length === expected.length)
}

function normalizeReview(progress: SetupReviewProgress): SetupReviewProgress {
  if (progress.version !== 1) return progress
  const confirmed = new Set(progress.confirmedSections)
  if (progress.completed || confirmed.has('form')) confirmed.add('client')
  return { ...progress, confirmedSections: SETUP_REVIEW_SECTIONS.filter(section => confirmed.has(section)) }
}

function normalizeGame<T extends OperatorGame>(game: T): T {
  return game.setupReview ? { ...game, setupReview: normalizeReview(game.setupReview) } : game
}
export type EventThumbnail = { revision: string; url?: string; unavailable?: boolean }

function isThumbnail(value: unknown): value is EventThumbnail {
  return !!value && typeof value === 'object' && 'revision' in value && typeof value.revision === 'string'
    && /^[0-9a-f]{64}$/.test(value.revision)
    && (!('unavailable' in value) || typeof value.unavailable === 'boolean')
    && (!('url' in value) || (typeof value.url === 'string' && value.url.startsWith('https://')))
}

export async function publishThumbnail(gameId: string, revision: string, png: Blob): Promise<EventThumbnail> {
  if (png.type !== 'image/png' || !png.size || png.size > 5 * 1024 * 1024) throw new Error('Invalid thumbnail')
  const path = `/v2/events/${encodeURIComponent(gameId)}/thumbnail`
  const upload = await api.post<{ ok: boolean; uploadId: string; url: string; fields: Record<string, string> }>(path, { revision })
  if (upload?.ok !== true || !/^[0-9a-f]{32}$/.test(upload.uploadId) || !upload.url?.startsWith('https://')
    || !upload.fields || !Object.values(upload.fields).every(field => typeof field === 'string')) {
    throw new Error('Invalid thumbnail upload authorization')
  }
  await uploadPresignedFile(upload.url, upload.fields, new File([png], 'thumbnail.png', { type: 'image/png' }))
  const result = await api.put<{ ok: boolean; thumbnail: unknown }>(path, { revision, uploadId: upload.uploadId })
  if (result?.ok !== true || !isThumbnail(result.thumbnail) || !result.thumbnail.url || result.thumbnail.revision !== revision) {
    throw new Error('Thumbnail not confirmed')
  }
  return result.thumbnail
}

export type OperatorGame = {
  gameId: string
  gameName: string
  gameType: string
  createdAt?: string
  playerCount?: number
  isActive?: boolean
  rewardState?: 'open' | 'closing' | 'closed'
  lifecycleState?: 'active' | 'closing' | 'inactive'
  operationId?: string
  archivedAt?: string
  deletionStartedAt?: string
  thumbnail?: EventThumbnail
  /** Absent on legacy events, which are exempt from initial review. */
  setupReview?: SetupReviewProgress
}

function isOperatorGame(value: unknown): value is OperatorGame {
  return typeof value === 'object' && value !== null
    && 'gameId' in value && typeof value.gameId === 'string' && !!value.gameId.trim()
    && 'gameName' in value && typeof value.gameName === 'string' && !!value.gameName.trim()
    && 'gameType' in value && typeof value.gameType === 'string'
    && !!value.gameType.trim() && getGameById(normalizeGameType(value.gameType)) !== undefined
    && (!('createdAt' in value) || (typeof value.createdAt === 'string' && Number.isFinite(Date.parse(value.createdAt))))
    && (!('playerCount' in value) || (typeof value.playerCount === 'number' && Number.isSafeInteger(value.playerCount) && value.playerCount >= 0))
    && (!('isActive' in value) || typeof value.isActive === 'boolean')
    && (!('rewardState' in value) || ['open', 'closing', 'closed'].includes(String(value.rewardState)))
    && (!('lifecycleState' in value) || ['active', 'closing', 'inactive'].includes(String(value.lifecycleState)))
    && (!('archivedAt' in value) || (typeof value.archivedAt === 'string' && Number.isFinite(Date.parse(value.archivedAt))))
    && (!('deletionStartedAt' in value) || (typeof value.deletionStartedAt === 'string' && Number.isFinite(Date.parse(value.deletionStartedAt))))
    && (!('archivedAt' in value) || ('isActive' in value && value.isActive === false))
    && (!('deletionStartedAt' in value) || 'archivedAt' in value)
    && (!('thumbnail' in value) || isThumbnail(value.thumbnail))
    && (!('setupReview' in value) || isSetupReviewProgress(value.setupReview))
}

type SetupReviewUpdate =
  | { section: SetupReviewSection; confirmed: boolean; expectedRevision: string }
  | { finish: true; expectedRevision: string }

async function saveSetupReview(gameId: string, update: SetupReviewUpdate): Promise<SetupReviewProgress> {
  const data = await api.put<{ ok?: boolean; gameId?: string; setupReview?: unknown }>(`/v2/events/${encodeURIComponent(gameId)}/setup-review`, {
    gameId, setupReview: { ...update, version: 2 },
  })
  if (data?.ok !== true || data.gameId !== gameId || !isSetupReviewProgress(data.setupReview)
    || data.setupReview.revision === update.expectedRevision
    || ('finish' in update ? !data.setupReview.completed
      : data.setupReview.confirmedSections.includes(update.section) !== update.confirmed
        || (!update.confirmed && data.setupReview.completed))) {
    throw new Error('Setup review update not confirmed')
  }
  return normalizeReview(data.setupReview)
}

export async function updateSetupReview(
  gameId: string, section: SetupReviewSection, confirmed: boolean, expectedRevision: string,
): Promise<SetupReviewProgress> {
  return saveSetupReview(gameId, { section, confirmed, expectedRevision })
}

export async function finishSetupReview(gameId: string, expectedRevision: string): Promise<SetupReviewProgress> {
  return saveSetupReview(gameId, { finish: true, expectedRevision })
}

export async function listOperatorGames(archived = false): Promise<OperatorGame[]> {
  const items = await listEvents<OperatorGame>({ archived })
  if (!items.every(isOperatorGame) || items.some(game => !!game.archivedAt !== archived)
    || new Set(items.map(game => game.gameId)).size !== items.length) {
    throw new Error('Invalid operator games response')
  }
  return items.map(normalizeGame)
}

export async function getOperatorGame(gameId: string): Promise<OperatorGame> {
  const data = await api.get<{ ok: boolean; game: unknown }>(
    `/v2/events/${encodeURIComponent(gameId)}?reviewVersion=2`,
  )
  if (data?.ok !== true || !isOperatorGame(data.game) || data.game.gameId !== gameId) {
    throw new Error('Invalid operator game response')
  }
  return normalizeGame(data.game)
}

export type OperatorGameConfiguration = {
  ok: true
  gameStyle?: GameStyle
  visualScenario?: VisualScenario
  visualAssets?: VisualAssets
  empareja2PackId?: string | null
  empareja2ScenarioPackId?: string | null
  empareja2ElementsPackId?: string | null
  configRevision: number
  game: OperatorGame & { type?: Record<string, unknown>; maxPlayers?: number; prizeNotification?: import('./publicApi').PrizeNotification }
  configuration: Record<string, unknown>
  prizeCatalog?: PrizeCatalog
  rewardConditionsRevision: string
  empareja2CatalogPairCount?: number
  thumbnail?: EventThumbnail
  formConfig?: GameFormConfig
  formLogoUrl?: string | null
  formBannerUrl?: string | null
}

export function savedGameSettings(data: OperatorGameConfiguration): Record<string, unknown> {
  const typed = data.game.type?.[data.game.gameType]
  if (data.game.gameType === 'CROSS' && typed && typeof typed === 'object') return { ...typed }
  const defaults: Record<string, unknown> = data.game.gameType === 'LETRAS'
    ? { objectiveWord: DEFAULT_LETRAS_WORD }
    : data.game.gameType === 'IMPOSTOR'
      ? { maxPlayers: 8, words: ['playa', 'montana', 'pizza', 'cine', 'futbol', 'musica'] }
      : data.game.gameType === 'EMPAREJA2'
        ? { numPairs: data.empareja2CatalogPairCount && data.empareja2CatalogPairCount > 0 ? data.empareja2CatalogPairCount : 1 }
        : {}
  return {
    ...defaults,
    ...data.configuration, ...(typeof typed === 'object' && typed !== null && !Array.isArray(typed) ? typed : {}),
    ...(data.game.gameType === 'EMPAREJA2' && data.empareja2CatalogPairCount
      ? { catalogPairCount: data.empareja2CatalogPairCount } : {}),
  }
}

export async function getOperatorGameConfiguration(gameId: string, thumbnailPreview = false): Promise<OperatorGameConfiguration> {
  const data = await api.get<OperatorGameConfiguration>(`/v2/events/${encodeURIComponent(gameId)}/configuration?reviewVersion=2${thumbnailPreview ? '&thumbnailPreview=true' : ''}`)
  if (data?.ok !== true || !isOperatorGame(data.game) || data.game.gameId !== gameId
    || (data.thumbnail !== undefined && !isThumbnail(data.thumbnail))
    || !Number.isSafeInteger(data.configRevision) || data.configRevision < 0
    || !data.game.lifecycleState || typeof data.game.isActive !== 'boolean'
    || typeof data.configuration !== 'object' || data.configuration === null || Array.isArray(data.configuration)
    || typeof data.rewardConditionsRevision !== 'string') {
    throw new Error('Invalid event configuration response')
  }
  if (data.gameStyle !== undefined) gameVisuals(data.game.gameType, data.gameStyle)
  if (data.visualScenario !== undefined && !isVisualScenario(data.visualScenario)) throw new Error('Invalid visual scenario')
  if (data.visualAssets !== undefined && !isVisualAssets(data.visualAssets)) throw new Error('Invalid visual assets')
  if (data.empareja2PackId != null && !/^[0-9a-f]{32}$/.test(data.empareja2PackId)) throw new Error('Invalid style pack')
  if ([data.empareja2ScenarioPackId, data.empareja2ElementsPackId].some(
    packId => packId != null && !/^[0-9a-f]{32}$/.test(packId),
  )) throw new Error('Invalid style pack')
  return { ...data, game: normalizeGame(data.game) }
}

export async function saveRankingCondition(gameId: string, rankingTopX: number, expectedRevision: string): Promise<string> {
  const data = await api.put<{ ok?: boolean; gameId?: string; message?: string; rewardConditionsRevision?: string }>(`/v2/events/${encodeURIComponent(gameId)}/reward-conditions`, {
    gameId, rewardConditions: { rankingTopX, expectedRevision },
  })
  if (data?.ok !== true || data.gameId !== gameId || data.message !== 'Reward conditions updated successfully'
    || !data.rewardConditionsRevision)
    throw new Error('Reward conditions update not confirmed')
  return data.rewardConditionsRevision
}

export function operatorGameHomeUrl(gameId: string): string {
  return `/home?gameId=${encodeURIComponent(gameId)}`
}

type Activity = Pick<OperatorGame, 'isActive' | 'lifecycleState' | 'operationId'>
type ActivityResponse = {
  ok?: boolean
  status?: 'pending' | 'completed' | 'failed'
  operationId?: string
  game?: Activity & { gameId: string }
}

function confirmedActivity(gameId: string, isActive: boolean, data: ActivityResponse): Activity {
  if (data?.status === 'failed') throw Object.assign(new Error('Event closure failed'), { code: 'CloseFailed' })
  const pending = data?.status === 'pending'
  if (data?.ok === false || data?.game?.gameId !== gameId || data.game.isActive !== isActive
    || (data.status != null && !pending && data.status !== 'completed')
    || (pending && (isActive || !data.operationId))
    || data.game.lifecycleState !== (isActive ? 'active' : pending ? 'closing' : 'inactive')) {
    throw new Error('Game activity update not confirmed')
  }
  return { isActive, lifecycleState: data.game.lifecycleState, operationId: pending ? data.operationId : undefined }
}

export async function setOperatorGameActive(gameId: string, isActive: boolean): Promise<Activity> {
  const data = await api.post<ActivityResponse>(`/v2/events/${encodeURIComponent(gameId)}/${isActive ? 'reopen' : 'close'}`, { gameId })
  return confirmedActivity(gameId, isActive, data)
}

export async function getCloseOperation(gameId: string, operationId: string): Promise<Activity> {
  const data = await api.get<ActivityResponse>(
    `/v2/events/${encodeURIComponent(gameId)}/operations/${encodeURIComponent(operationId)}`,
  )
  if (data?.operationId !== operationId || !data.status) throw new Error('Invalid close operation response')
  return confirmedActivity(gameId, false, data)
}

export async function archiveOperatorGame(gameId: string): Promise<void> {
  const data = await api.post<{ gameId?: string; message?: string }>(`/v2/events/${encodeURIComponent(gameId)}/archive`, { gameId })
  if (data?.gameId !== gameId || data.message !== 'Game archived successfully') {
    throw new Error('Game archival not confirmed')
  }
}

export async function unarchiveOperatorGame(gameId: string): Promise<void> {
  const data = await api.post<{ message?: string; game?: unknown }>(`/v2/events/${encodeURIComponent(gameId)}/unarchive`, { gameId })
  if (data?.message !== 'Game unarchived successfully' || !isOperatorGame(data.game)
    || data.game.gameId !== gameId || data.game.isActive !== false
    || data.game.lifecycleState !== 'inactive' || data.game.archivedAt || data.game.deletionStartedAt) {
    throw new Error('Game restoration not confirmed')
  }
}

export async function deleteOperatorGamePermanently(gameId: string, confirmation: string): Promise<void> {
  const data = await api.delete<{ gameId?: string; message?: string }>(
    `/v2/events/${encodeURIComponent(gameId)}`, { permanent: true, confirmation },
  )
  if (data?.gameId !== gameId || data.message !== 'Game permanently deleted successfully') {
    throw new Error('Permanent game deletion not confirmed')
  }
}
