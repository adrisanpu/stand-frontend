import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { resolvePrizeModelId } from '../prizeModels'
import type { StickerPrize } from './stackPrizePromotions'
import { useParticipantLanguage } from '../participant/participantLanguage'
import PrizeModelViewer from './PrizeModelViewer'

export interface PrizeSpotlightCarouselProps {
  items: StickerPrize[]
  animated?: boolean
  compact?: boolean
  className?: string
  itemDetail?: (item: StickerPrize) => ReactNode
}

export default function PrizeSpotlightCarousel({
  items,
  animated = true,
  compact = false,
  className = '',
  itemDetail,
}: PrizeSpotlightCarouselProps) {
  const { t } = useParticipantLanguage()
  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const [activeIndex, setActiveIndex] = useState(0)

  const itemKey = items.map((item) => `${item.id}:${item.modelId ?? ''}`).join('|')
  useEffect(() => {
    setActiveIndex(0)
    if (scrollerRef.current) scrollerRef.current.scrollLeft = 0
  }, [itemKey])

  const scrollToIndex = useCallback((nextIndex: number) => {
    if (items.length === 0) return
    const bounded = Math.max(0, Math.min(nextIndex, items.length - 1))
    setActiveIndex(bounded)
    const scroller = scrollerRef.current
    if (!scroller) return
    const target = scroller.children[bounded] as HTMLElement | undefined
    if (target && typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' })
    } else {
      scroller.scrollLeft = bounded * scroller.clientWidth
    }
  }, [items.length])

  const handleScroll = useCallback(() => {
    const scroller = scrollerRef.current
    if (!scroller || items.length < 2) return
    const width = scroller.clientWidth
    if (width <= 0) return
    const next = Math.round(scroller.scrollLeft / width)
    const bounded = Math.max(0, Math.min(next, items.length - 1))
    if (bounded !== activeIndex) setActiveIndex(bounded)
  }, [activeIndex, items.length])

  if (items.length === 0) return null

  const multiple = items.length > 1

  return (
    <section
      data-testid="prize-spotlight-carousel"
      aria-label={t('Premios en juego')}
      className={`w-full ${className}`}
    >
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">
          {multiple ? t('Premios destacados') : t('Premio destacado')}
        </span>
        {multiple && (
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold tabular-nums text-textSub">
              {activeIndex + 1}/{items.length}
            </span>
            <button
              type="button"
              aria-label={t('Premio anterior')}
              disabled={activeIndex === 0}
              onClick={() => scrollToIndex(activeIndex - 1)}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-surface/80 text-xs text-textMain transition hover:border-primary/60 disabled:opacity-35"
            >
              ‹
            </button>
            <button
              type="button"
              aria-label={t('Siguiente premio')}
              disabled={activeIndex >= items.length - 1}
              onClick={() => scrollToIndex(activeIndex + 1)}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-surface/80 text-xs text-textMain transition hover:border-primary/60 disabled:opacity-35"
            >
              ›
            </button>
          </div>
        )}
      </div>

      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        data-testid="prize-spotlight-track"
        className={`flex snap-x snap-mandatory overflow-x-auto scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          multiple ? 'gap-3 pb-1' : ''
        }`}
      >
        {items.map((item, idx) => {
          const modelId = resolvePrizeModelId(item.modelId)
          const detail = itemDetail?.(item)
          const isCurrent = idx === activeIndex
          return (
            <article
              key={item.id}
              data-testid="prize-spotlight-card"
              data-active={isCurrent ? 'true' : 'false'}
              className="w-full shrink-0 snap-center overflow-hidden rounded-3xl border border-primary/40 bg-gradient-to-b from-primary/15 via-surface to-surface shadow-lg"
            >
              {modelId && (
                <div className="relative flex items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_50%_45%,rgba(255,255,255,0.14),transparent_68%)] px-4 pt-3">
                  <PrizeModelViewer
                    modelId={modelId}
                    alt={item.name}
                    animated={animated && isCurrent}
                    className={compact ? 'h-36 w-36' : 'h-52 w-52 sm:h-56 sm:w-56'}
                    imgClassName="h-full w-full object-contain drop-shadow-[0_14px_24px_rgba(0,0,0,0.45)]"
                  />
                </div>
              )}

              <div className={`space-y-1.5 text-center ${modelId ? 'px-5 pb-4 pt-2' : 'px-5 py-5'}`}>
                {item.heading && (
                  <p className="inline-block rounded-full border border-primary/35 bg-primary/15 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-primary">
                    {item.heading}
                  </p>
                )}
                {item.name && (
                  <h3 className={`font-extrabold leading-tight text-textMain break-words [overflow-wrap:anywhere] ${compact ? 'text-lg' : 'text-xl'}`}>
                    {item.name}
                  </h3>
                )}
                {detail && <div className="flex justify-center pt-0.5">{detail}</div>}
              </div>
            </article>
          )
        })}
      </div>

      {multiple && (
        <div className="mt-2.5 flex items-center justify-center gap-1.5" role="tablist" aria-label={t('Selector de premios')}>
          {items.map((item, idx) => {
            const active = idx === activeIndex
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`${t('Ver premio')} ${idx + 1}: ${item.name}`}
                onClick={() => scrollToIndex(idx)}
                className={`h-2 rounded-full transition-all ${active ? 'w-6 bg-primary' : 'w-2 bg-white/25 hover:bg-white/45'}`}
              />
            )
          })}
        </div>
      )}
    </section>
  )
}
