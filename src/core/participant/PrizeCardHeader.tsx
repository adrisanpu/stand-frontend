import { prizePreviewUrl, type PrizeVisual } from '../prizes'
import { PrizeImage } from '../widgets/PrizePresentation'

// The help "?" (a <summary> inside the card) sits in the top-right corner.
export const prizeCardClass = 'participant-prize-card relative w-full space-y-3 rounded-2xl border border-current/15 bg-white/10 p-4 text-center [&_summary]:absolute [&_summary]:right-3 [&_summary]:top-3'

export const instagramButtonClass = 'participant-primary-action flex w-full items-center justify-center gap-2 rounded-full bg-primary px-4 py-3 font-bold uppercase text-black'

export default function PrizeCardHeader({ eyebrow, name, prize }: {
  eyebrow: string
  name?: string | null
  prize?: PrizeVisual & { name: string }
}) {
  return <div className="flex items-center gap-3 pr-10 text-left">
    {prize && prizePreviewUrl(prize)
      ? <PrizeImage prize={prize} animated className="h-20 w-20 shrink-0" />
      : <span aria-hidden="true" className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-white/10 text-4xl">🎁</span>}
    <div className="min-w-0">
      <p className="text-xs font-semibold uppercase tracking-widest text-textSub">{eyebrow}</p>
      {name && <h3 className="text-xl font-bold leading-tight break-words">{name}</h3>}
    </div>
  </div>
}

export function InstagramIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
    strokeWidth="2" className="shrink-0">
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.2" cy="6.8" r="1.2" fill="currentColor" stroke="none" />
  </svg>
}
