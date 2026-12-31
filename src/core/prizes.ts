import type { VisualAsset } from '../games/visualScenario'
import { prizeModelPreviewUrl, type PrizeModelId } from './prizeModels'

export type PrizeSlot = 'validation' | 'ranking' | 'raffle'

export type PrizeVisual = {
  modelId?: PrizeModelId | null
  visualAsset?: VisualAsset
  previewAsset?: VisualAsset
}

export function prizeVisual(prize?: PrizeVisual): PrizeVisual {
  return { modelId: prize?.modelId ?? null }
}

export function prizePreviewUrl(prize?: PrizeVisual) {
  return prizeModelPreviewUrl(prize?.modelId)
}

export function missingPrizePreview(prize: PrizeVisual) {
  return !prizePreviewUrl(prize) && !!prize.modelId
}

export type GamePrize = PrizeVisual & {
  name: string
  limit: number | null
  deliveryChannel?: 'web' | 'instagram'
  instagramFollowRequired?: boolean
  sharedPrizeId?: string
  topX?: number
  imageKey?: string | null
  imageUrl?: string | null
}

export type PrizeCatalog = Partial<Record<PrizeSlot, GamePrize>>
