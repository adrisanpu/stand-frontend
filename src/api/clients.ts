import { api } from './api'
import type { PrizeVisual } from '../core/prizes'
import { isVisualAsset } from '../games/visualScenario'

export type ClientSummary = {
  id: string
  name: string | null
  email: string
  phone: string | null
  participationCount: number
  instagramUsernames?: string[]
  instagramUsernameUnavailable?: boolean
  instagramUsernameConflicts?: string[]
  instagramConflictUnavailable?: boolean
}

export type ClientAward = PrizeVisual & {
  id: string
  imageUrl?: string | null
  name: string | null
  source: string | null
  condition: string | null
  awardedAt: string | null
  awardState: string | null
  kivlyAssignmentState: string | null
  emailState: string | null
  deliveryChannel: string | null
  collected: boolean
  collectedAt: string | null
}

export type ClientParticipation = {
  gameId: string
  playerId?: number
  gameName: string | null
  gameType: string | null
  joinedAt: string | null
  name: string | null
  phone: string | null
  instagramUsername?: string | null
  instagramLinked?: boolean
  instagramConflict?: boolean
  awards: ClientAward[]
}

export type ClientHistory = {
  client: ClientSummary
  participations: ClientParticipation[]
}

function isTextOrNull(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

function isClientSummary(value: unknown): value is ClientSummary {
  return typeof value === 'object' && value !== null
    && 'id' in value && typeof value.id === 'string' && /^[0-9a-f]{64}$/.test(value.id)
    && 'name' in value && isTextOrNull(value.name)
    && 'email' in value && typeof value.email === 'string' && !!value.email
    && 'phone' in value && isTextOrNull(value.phone)
    && 'participationCount' in value && typeof value.participationCount === 'number'
    && Number.isSafeInteger(value.participationCount) && value.participationCount >= 1
    && (!('instagramUsernames' in value)
      || (Array.isArray(value.instagramUsernames) && value.instagramUsernames.every((name: unknown) => typeof name === 'string')))
    && (!('instagramUsernameUnavailable' in value) || typeof value.instagramUsernameUnavailable === 'boolean')
    && (!('instagramUsernameConflicts' in value)
      || (Array.isArray(value.instagramUsernameConflicts) && value.instagramUsernameConflicts.every((name: unknown) => typeof name === 'string')))
    && (!('instagramConflictUnavailable' in value) || typeof value.instagramConflictUnavailable === 'boolean')
}

function isClientAward(value: unknown): value is ClientAward {
  return typeof value === 'object' && value !== null
    && 'id' in value && typeof value.id === 'string'
    && (!('modelId' in value) || isTextOrNull(value.modelId))
    && (!('visualAsset' in value) || isVisualAsset(value.visualAsset))
    && (!('previewAsset' in value) || (isVisualAsset(value.previewAsset) && value.previewAsset.contentType === 'image/png'))
    && (!('imageUrl' in value) || isTextOrNull(value.imageUrl))
    && 'name' in value && isTextOrNull(value.name)
    && 'source' in value && isTextOrNull(value.source)
    && 'condition' in value && isTextOrNull(value.condition)
    && 'awardedAt' in value && isTextOrNull(value.awardedAt)
    && 'awardState' in value && isTextOrNull(value.awardState)
    && 'kivlyAssignmentState' in value && isTextOrNull(value.kivlyAssignmentState)
    && 'emailState' in value && isTextOrNull(value.emailState)
    && 'deliveryChannel' in value && isTextOrNull(value.deliveryChannel)
    && 'collected' in value && typeof value.collected === 'boolean'
    && 'collectedAt' in value && isTextOrNull(value.collectedAt)
}

function isClientParticipation(value: unknown): value is ClientParticipation {
  return typeof value === 'object' && value !== null
    && 'gameId' in value && typeof value.gameId === 'string'
    && (!('playerId' in value) || Number.isSafeInteger(value.playerId))
    && 'gameName' in value && isTextOrNull(value.gameName)
    && 'gameType' in value && isTextOrNull(value.gameType)
    && 'joinedAt' in value && isTextOrNull(value.joinedAt)
    && 'name' in value && isTextOrNull(value.name)
    && 'phone' in value && isTextOrNull(value.phone)
    && (!('instagramUsername' in value) || isTextOrNull(value.instagramUsername))
    && (!('instagramLinked' in value) || typeof value.instagramLinked === 'boolean')
    && (!('instagramConflict' in value) || typeof value.instagramConflict === 'boolean')
    && 'awards' in value && Array.isArray(value.awards) && value.awards.every(isClientAward)
}

export async function listClients(cursor?: string): Promise<{ clients: ClientSummary[]; nextCursor: string | null }> {
  const query = new URLSearchParams({ limit: '25' })
  if (cursor) query.set('cursor', cursor)
  const data = await api.get<{ ok: boolean; clients: unknown; nextCursor: unknown }>(
    `/v2/clients?${query.toString()}`,
  )
  if (data?.ok !== true || !Array.isArray(data.clients) || !data.clients.every(isClientSummary)
    || !(data.nextCursor === null || typeof data.nextCursor === 'string')
    || new Set(data.clients.map(client => client.id)).size !== data.clients.length) {
    throw new Error('Invalid clients response')
  }
  return { clients: data.clients, nextCursor: data.nextCursor }
}

export async function searchClients(page: number, search: string, gameId = ''): Promise<{
  clients: ClientSummary[]; page: number; total: number
}> {
  const query = new URLSearchParams({ page: String(page), search })
  if (gameId) query.set('gameId', gameId)
  const data = await api.get<{
    ok: boolean; clients: unknown; page: number; total: number; pageSize: number
  }>(`/v2/clients?${query.toString()}`)
  if (data?.ok !== true || !Array.isArray(data.clients) || !data.clients.every(isClientSummary)
    || data.pageSize !== 25 || data.clients.length > 25
    || !Number.isSafeInteger(data.page) || data.page < 1
    || !Number.isSafeInteger(data.total) || data.total < 0
    || new Set(data.clients.map(client => client.id)).size !== data.clients.length
    || data.page > Math.max(1, Math.ceil(data.total / 25))
    || data.clients.length !== Math.min(25, Math.max(0, data.total - (data.page - 1) * 25))) {
    throw new Error('Invalid clients response')
  }
  return { clients: data.clients, page: data.page, total: data.total }
}

export async function getClientHistory(clientId: string, gameId = ''): Promise<ClientHistory> {
  if (!/^[0-9a-f]{64}$/.test(clientId)) throw new Error('Invalid client id')
  const query = gameId ? `?${new URLSearchParams({ gameId }).toString()}` : ''
  const data = await api.get<{ ok: boolean; client: unknown; participations: unknown }>(
    `/v2/clients/${encodeURIComponent(clientId)}${query}`,
  )
  if (data?.ok !== true || !isClientSummary(data.client)
    || data.client.id !== clientId || !Array.isArray(data.participations)
    || !data.participations.every(isClientParticipation)
    || (gameId && data.participations.some(participation => participation.gameId !== gameId))) {
    throw new Error('Invalid client history response')
  }
  return { client: data.client, participations: data.participations }
}

export async function removeClientFromGame(gameId: string, playerId: number): Promise<void> {
  const result = await api.delete<{ ok: boolean }>(`/v2/events/${encodeURIComponent(gameId)}/participants`, { playerId })
  if (result?.ok !== true) throw new Error('Could not remove player')
}
