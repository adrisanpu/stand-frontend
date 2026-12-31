import { api } from './api'
import type { PrizeVisual } from '../core/prizes'

export type StackPrizeCondition = 'completed' | 'top_finish' | 'top_final' | 'raffle' | 'score'
export type StackAutoCloseDuration = { hours: number; minutes: number }
export type StackAutoClose = StackAutoCloseDuration & { closesAt: number }
export type StackPrizeScoreOperator = '>' | '>=' | '=' | '<=' | '<' | 'between'
export type StackPrizeItem = PrizeVisual & {
  id: string
  source: 'stand' | 'kivly'
  name: string
  sharedPrizeId?: string
  imageKey?: string | null
  imageUrl?: string | null
  limit?: number | null
  stockTotal: number | null
  rewardId?: string
  locationId?: string
}
export type StackPrizeRule = {
  id: string
  condition: StackPrizeCondition
  groups: { allocations: { prizeId: string; quantity: number; deliveryChannel?: 'web' | 'instagram' }[] }[]
  topX?: number
  scoreOperator?: StackPrizeScoreOperator
  scoreValue?: number
  scoreMaxValue?: number
  requireInstagramFollow?: boolean
  instagramFollowRequired?: boolean
}
export type StackPrizePromotion = {
  condition: StackPrizeCondition
  topX?: number
  scoreOperator?: StackPrizeScoreOperator
  scoreValue?: number
  scoreMaxValue?: number
  requireInstagramFollow?: boolean
  names: string[]
  prizes?: (PrizeVisual & { id: string; name: string; imageUrl?: string | null })[]
}
export type StackPrizeProgram = {
  version: 3
  catalog: StackPrizeItem[]
  rules: StackPrizeRule[]
  storefrontUrl: string
  deliveryChannel?: 'wallet' | 'email'
}
export type StackAward = PrizeVisual & {
  id: string
  source: 'stand' | 'kivly'
  name: string
  imageUrl?: string | null
  condition: StackPrizeCondition
  state: 'available' | 'delivered' | 'queued' | 'sending' | 'confirmed' | 'reconciliation_required' | 'connection_required' | 'instagram_required'
  instagramFollowRequired?: boolean
  instagramDmState?: 'pending' | 'accepted' | 'expired' | 'resolution_failed' | 'failed' | 'uncertain'
  token?: string | null
  deliveryChannels?: import('./publicApi').PrizeNotification
  lastError?: string | null
  lastErrorStage?: string | null
  lastErrorHttpStatus?: number | null
  deliveryChannel?: 'wallet' | 'email'
  emailState?: 'blocked' | 'pending' | 'sending' | 'accepted' | 'failed' | 'reconciliation_required' | null
  emailError?: string | null
}
export type StackPlayerPrizes = {
  awards: StackAward[]
  instagramUsername?: string | null
  instagramDm?: boolean
  instagramStatus?: import('./publicApi').ParticipantInstagramState['status'] | null
  inventoryReasons?: Record<string, string>
  walletUrl: string | null
  walletExpected?: boolean
  deliveryChannel?: 'wallet' | 'email'
  state: 'open' | 'closing' | 'closed'
  finalPrizesPending: boolean
  /** True while the player's prize calculation or delivery is still in progress. */
  pending?: boolean
}
export type StackPrizeSettingsResponse = {
  ok: true
  enabled: boolean
  emailAvailable?: boolean
  program: StackPrizeProgram
  programRevision?: string
  autoClose?: StackAutoClose | null
  state: StackPlayerPrizes['state']
  pendingPlayers: { playerId: number; name: string }[]
  awards: (Omit<StackAward, 'token'> & { playerId: number })[]
  inventory: { prizeId: string; total: number | null; remaining: number }[]
  globalInventory: { prizeId: string; inventoryPrizeId: string | null; remaining: number; reason: string | null }[] | null
  allocations: {
    playerId: number
    ruleId: string
    awarded: { prizeId: string; quantity: number; name: string }[]
    state: 'allocated' | 'out_of_stock' | 'not_eligible'
    inventoryReasons?: Record<string, string> | { prizeId: string; reason: string }[]
  }[]
}
/** Legacy DTO names are shared by ranking games; the event determines the game type. */
export const stackPrizeApi = {
  get: (gameId: string) => api.get<StackPrizeSettingsResponse>(`/v2/events/${encodeURIComponent(gameId)}/rewards`),
  async saveRules(gameId: string, rules: StackPrizeRule[], expectedRevision: string, autoClose?: StackAutoCloseDuration | null) {
    const data = await api.put<{ ok: boolean; program: StackPrizeProgram; programRevision: string; autoClose?: StackAutoClose | null }>(
      `/v2/events/${encodeURIComponent(gameId)}/rewards`, { gameId, action: 'rules', rules, expectedRevision, ...(autoClose !== undefined && { autoClose }) },
    )
    if (data?.ok !== true || data.program?.version !== 3 || typeof data.programRevision !== 'string')
      throw new Error('Reward conditions update not confirmed')
    return data
  },
  async save(gameId: string, program: StackPrizeProgram) {
    const catalog = program.catalog.map(({ visualAsset: _visualAsset, previewAsset: _previewAsset, imageUrl: _imageUrl, ...prize }) => prize)
    const data = await api.put<{ ok: boolean; program: StackPrizeProgram }>(`/v2/events/${encodeURIComponent(gameId)}/rewards`, { gameId, action: 'catalog', program: { ...program, catalog } })
    if (data.ok !== true || data.program?.version !== 3) throw new Error('Invalid Stack prize response')
    return data.program
  },
  retryEmail: (gameId: string, awardId: string) =>
    api.post<StackPrizeSettingsResponse>(`/v2/events/${encodeURIComponent(gameId)}/rewards`, { gameId, action: 'retry_email', awardId }),
}
