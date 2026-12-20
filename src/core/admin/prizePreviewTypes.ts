import type { PrizeModelId } from '../prizeModels'

export type PreviewPrize = {
  id: string
  source: 'stand' | 'kivly'
  name: string
  modelId?: PrizeModelId | null
  imageUrl?: string | null
}

export type PrizePreviewState =
  | { status: 'loading' | 'error'; prizes: PreviewPrize[] }
  | { status: 'ready'; prizes: PreviewPrize[] }

export type ConditionsSaveController = {
  dirty: boolean
  canSave: boolean
  save: () => Promise<'saved' | 'unconfirmed' | 'saved-needs-refresh'>
}
