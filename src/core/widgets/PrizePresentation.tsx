import { prizePreviewUrl, type GamePrize, type PrizeVisual } from '../prizes'
import PrizeModelViewer from './PrizeModelViewer'

export function PrizeImage({
  prize,
  compact = false,
  animated = false,
  className,
  imgClassName,
}: {
  prize?: PrizeVisual & { name: string }
  compact?: boolean
  animated?: boolean
  className?: string
  imgClassName?: string
}) {
  const previewUrl = prizePreviewUrl(prize)
  if (!previewUrl || !prize) return null

  const sizeClass = className ?? (compact
    ? 'h-14 w-14 shrink-0 rounded-lg'
    : 'mx-auto h-36 w-36 rounded-2xl')

  if (animated) {
    return (
      <PrizeModelViewer
        modelId={prize.modelId}
        alt={prize?.name ?? ''}
        animated
        className={sizeClass}
        imgClassName={imgClassName ?? 'h-full w-full object-contain'}
      />
    )
  }

  return (
    <img
      src={previewUrl}
      alt={prize?.name ?? ''}
      className={imgClassName ?? (className
        ? `${className} object-contain`
        : compact
          ? 'h-14 w-14 shrink-0 rounded-lg object-contain'
          : 'mx-auto h-32 w-full max-w-48 rounded-xl object-contain')}
    />
  )
}

export default function PrizePresentation({
  prize,
  label,
  animated = true,
}: {
  prize?: GamePrize
  label?: string
  animated?: boolean
}) {
  if (!prize || (!prize.name && !prizePreviewUrl(prize))) return null
  return (
    <div className="space-y-2 text-center">
      {label && <p className="text-sm text-textSub">{label}</p>}
      <PrizeImage prize={prize} animated={animated} />
      {prize.name && <p className="font-semibold break-words">{prize.name}</p>}
    </div>
  )
}
