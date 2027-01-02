import type { PrizeVisual } from '../prizes'

export type PreviewPrize = PrizeVisual & {
  id: string
  source: 'stand' | 'kivly'
  name: string
  imageUrl?: string | null
}

export type PrizePreviewState =
  | { status: 'loading' | 'error'; prizes: PreviewPrize[] }
  | { status: 'ready'; prizes: PreviewPrize[]; raffle?: PreviewPrize }

export type ConditionsSaveController = {
  dirty: boolean
  canSave: boolean
  save: () => Promise<'saved' | 'unconfirmed' | 'saved-needs-refresh'>
}
