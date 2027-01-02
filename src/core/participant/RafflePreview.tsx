import type { PrizeVisual } from '../prizes'
import PrizeCardHeader, { instagramButtonClass, InstagramIcon, prizeCardClass } from './PrizeCardHeader'

export default function RafflePreview({ prize, instagram, language }: {
  prize: PrizeVisual & { name: string }
  instagram: boolean
  language: 'es' | 'en'
}) {
  const t = (es: string, en: string) => language === 'en' ? en : es
  return <section aria-label={t('Sorteo', 'Raffle')} className={`${prizeCardClass} text-sm`}>
    <PrizeCardHeader eyebrow={t('Sorteo', 'Raffle')} name={prize.name} prize={prize} />
    {instagram ? <div className={instagramButtonClass}>
      <InstagramIcon />{t('Participar sorteo', 'Enter raffle')}
    </div> : <p className="text-textSub">{t(
      'Tu registro cuenta para el sorteo si cumples las condiciones del evento.',
      'Your registration counts for the raffle if you meet the event conditions.',
    )}</p>}
  </section>
}
