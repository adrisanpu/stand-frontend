import type { PrizeModelId } from './prizeModels'

export type PrizeSlot = 'validation' | 'ranking' | 'raffle'

export type GamePrize = {
  name: string
  limit: number | null
  deliveryChannel?: 'web' | 'instagram'
  sharedPrizeId?: string
  topX?: number
  modelId?: PrizeModelId | null
  imageKey?: string | null
  imageUrl?: string | null
}

export type PrizeCatalog = Partial<Record<PrizeSlot, GamePrize>>
