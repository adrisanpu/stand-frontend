import { prizePreviewUrl, type PrizeCatalog, type PrizeSlot } from '../prizes'
import PrizeSpotlightCarousel from '../widgets/PrizeSpotlightCarousel'
import type { StickerPrize } from '../widgets/stackPrizePromotions'
import { useParticipantLanguage } from './participantLanguage'

const LABELS: Record<PrizeSlot, string> = {
  validation: 'Premio por pareja',
  ranking: 'Premio del ranking',
  raffle: 'Premio del sorteo',
}

export default function ParticipantPrizePromo({
  catalog,
  slots = ['validation', 'ranking', 'raffle'],
  stickers = false,
}: {
  catalog?: PrizeCatalog
  slots?: PrizeSlot[]
  stickers?: boolean
}) {
  const { t } = useParticipantLanguage()
  const items: StickerPrize[] = []
  for (const slot of slots) {
    const prize = catalog?.[slot]
    if (!prize || prize.limit === 0 || (!prize.name && !prizePreviewUrl(prize))) continue
    const heading = slot === 'ranking' && prize.topX != null
      ? `${t('Premio del ranking')} · Top ${prize.topX}`
      : t(LABELS[slot])
    items.push({ ...prize, id: slot, heading })
  }
  if (items.length === 0) return null
  return (
    <PrizeSpotlightCarousel
      items={items}
      compact={stickers}
      className="min-w-0"
    />
  )
}
