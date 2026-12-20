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
  const { t, language } = useParticipantLanguage()
  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const [rotationPaused, setRotationPaused] = useState(false)
  const itemKey = items.map((item) => `${item.id}:${item.modelId ?? ''}`).join('|')

  useEffect(() => {
    if (!compact || items.length < 2 || rotationPaused) return
    const timer = window.setInterval(() => {
      if (!document.hidden) setActiveIndex(index => (index + 1) % items.length)
    }, 2000)
    return () => window.clearInterval(timer)
  }, [compact, items.length, itemKey, rotationPaused])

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
      data-compact={compact ? 'true' : undefined}
      aria-label={t('Premios en juego')}
      className={`w-full ${className}`}
    >
      {!compact && <div className="mb-2 flex items-center justify-between gap-2 px-1">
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
      </div>}
      {compact && multiple && <button type="button"
        aria-pressed={rotationPaused} onClick={() => setRotationPaused(value => !value)}
        className="sr-only focus:not-sr-only focus:mb-2 focus:rounded-lg focus:border focus:p-2">
        {rotationPaused
          ? (language === 'en' ? 'Resume prize sequence' : 'Continuar secuencia de premios')
          : (language === 'en' ? 'Pause prize sequence' : 'Pausar secuencia de premios')}
      </button>}

      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        data-testid="prize-spotlight-track"
        className={`${compact ? 'grid overflow-hidden' : 'flex snap-x snap-mandatory overflow-x-auto scroll-smooth'} [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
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
              aria-hidden={compact && !isCurrent ? true : undefined}
              className={`prize-spotlight-card w-full shrink-0 snap-center overflow-hidden border border-primary/40 bg-gradient-to-b from-primary/15 via-surface to-surface shadow-lg ${compact ? `col-start-1 row-start-1 flex items-center rounded-2xl transition-[opacity,transform,visibility] duration-500 ease-in-out motion-reduce:transition-none ${isCurrent ? 'visible translate-y-0 opacity-100' : 'invisible pointer-events-none translate-y-1 opacity-0'}` : 'rounded-3xl'}`}
            >
              {modelId && (
                <div className={`prize-spotlight-model relative flex shrink-0 items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_50%_45%,rgba(255,255,255,0.14),transparent_68%)] ${compact ? 'p-2' : 'px-4 pt-3'}`}>
                  <PrizeModelViewer
                    modelId={modelId}
                    alt={item.name}
                    animated={animated && isCurrent}
                    className={compact ? 'h-16 w-16' : 'h-52 w-52 sm:h-56 sm:w-56'}
                    imgClassName="h-full w-full object-contain drop-shadow-[0_14px_24px_rgba(0,0,0,0.45)]"
                  />
                </div>
              )}

              <div className={`prize-spotlight-copy ${compact ? 'min-w-0 flex-1 space-y-1 px-3 py-2 text-left' : `space-y-1.5 text-center ${modelId ? 'px-5 pb-4 pt-2' : 'px-5 py-5'}`}`}>
                {item.heading && (
                  <p className="prize-spotlight-heading inline-block rounded-full border border-primary/35 bg-primary/15 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-primary">
                    {item.heading}
                  </p>
                )}
                {item.name && (
                  <h3 className={`font-extrabold leading-tight text-textMain break-words [overflow-wrap:anywhere] ${compact ? 'text-sm' : 'text-xl'}`}>
                    {item.name}
                  </h3>
                )}
                {detail && <div className="flex justify-center pt-0.5">{detail}</div>}
              </div>
            </article>
          )
        })}
      </div>

      {multiple && !compact && (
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
