import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { getGameById } from '../../games'
import type { ParticipantAppearance } from '../theme/appearance'
import { resolveParticipantPalette } from '../theme/theme'
import { useOperatorLanguage } from '../shell/operatorLanguage'
import HomeCanvas from '../home/HomeCanvas'
import useHomeSamples from '../home/HomeSamples'
import { type HomeCanvasConfig, type HomeOrientation, type HomeBackgroundUrls } from '../home/canvasModel'
import GamePlayPreview from './GamePlayPreview'

export default function GameHomePreview({ gameId, gameName, gameType, appearance, logoUrl, bannerUrl, homeCanvas, orientation = 'landscape', backgroundUrls }: {
  gameId: string
  gameName: string
  gameType: string
  appearance: ParticipantAppearance | null
  logoUrl?: string | null
  bannerUrl?: string | null
  homeCanvas?: HomeCanvasConfig
  orientation?: HomeOrientation
  backgroundUrls?: HomeBackgroundUrls
}) {
  const { t } = useOperatorLanguage()
  const [view, setView] = useState<'home' | 'play'>('home')
  const samples = useHomeSamples()
  const width = view === 'home' ? orientation === 'portrait' ? 540 : 960 : 390
  const height = view === 'home' ? orientation === 'portrait' ? 960 : 540 : 720
  const container = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.4)
  useEffect(() => {
    const element = container.current
    if (!element) return
    const resize = () => {
      if (element.clientWidth) setScale(element.clientWidth / width)
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    return () => observer.disconnect()
  }, [width])
  const game = getGameById(gameType)
  const palette = resolveParticipantPalette(game ?? null, appearance)
  const style = {
    ...palette.variables,
    background: 'var(--color-background)',
    color: 'var(--color-text-main)',
    width,
    height,
    padding: view === 'play' ? 24 : 0,
    transform: `scale(${scale})`,
    transformOrigin: 'top left',
  } as CSSProperties
  return <aside className="space-y-3 lg:sticky lg:top-0" aria-label={t('Vista previa del home', 'Home preview')}>
    <h3 className="font-semibold">{t('Vista previa', 'Preview')}</h3>
    <div className="flex gap-2 text-sm" role="tablist" aria-label={t('Pantalla de vista previa', 'Preview screen')}>
      {(['home', 'play'] as const).map(value => <button key={value} type="button" role="tab"
        id={`appearance-preview-${value}`} aria-selected={view === value} aria-controls="appearance-preview-panel"
        className={`rounded-lg px-3 py-2 ${view === value ? 'bg-primary/20 font-semibold' : ''}`}
        onClick={() => setView(value)}>{value === 'home' ? 'Home' : t('Juego (/play)', 'Game (/play)')}</button>)}
    </div>
    <div ref={container} role="tabpanel" id="appearance-preview-panel" aria-labelledby={`appearance-preview-${view}`}
      className={`mx-auto w-full overflow-hidden rounded-xl border border-current/20 ${view === 'play' ? 'max-w-[320px]' : ''}`}
      style={{ aspectRatio: `${width} / ${height}` }}>
      <div style={style}>
        {view === 'play' ? <div className="space-y-5">
          {bannerUrl && <img src={bannerUrl} alt="" className="max-h-28 w-full rounded-xl object-cover" />}
          {(logoUrl || game?.assets?.logo) && <img src={logoUrl || game?.assets?.logo}
            alt={t('Logo del evento', 'Event logo')} className="mx-auto max-h-20 max-w-[70%] object-contain" />}
          <GamePlayPreview gameType={gameType} />
        </div> : <HomeCanvas gameId={gameId} gameName={gameName} gameType={gameType} orientation={orientation}
          composition={homeCanvas?.[orientation] ?? { background: null, items: [] }}
          backgroundUrl={backgroundUrls?.[orientation]}
          defaultBackgroundUrl={game?.assets?.backgroundImage}
          logoSrc={logoUrl || game?.assets?.logo} preview fit {...samples} />}
      </div>
    </div>
    <p className="text-xs text-textSub">{t('Vista previa con datos de ejemplo. El fondo es decorativo y no guarda cambios ni ejecuta acciones de la partida.', 'Preview with sample data. The background is decorative and does not save changes or run event actions.')}</p>
  </aside>
}
