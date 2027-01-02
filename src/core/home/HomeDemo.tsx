import { useEffect, useRef, useState } from 'react'
import { gameVisuals, type GameStyle } from '../../games/gameStyles'
import { assetIds, type VisualAssets, type VisualScenario } from '../../games/visualScenario'
import { isRuletaConfig } from '../../games/ruleta/ruletaLogic'
import { DEFAULT_STACK_CONFIG, isStackConfig } from '../../games/stack/stackLogic'
import { STACK_BACKDROPS } from '../../games/stack/stackVisuals'
import { normalizeGameType } from '../gameTypeMap'
import { useOperatorLanguage } from '../shell/operatorLanguage'
import { homeDefaultImage } from './HomeDefaultBackground'
import type { createDemoScene } from './homeDemoScenes'
import Empareja2Demo from './Empareja2Demo'
import type { PrizeCatalog } from '../prizes'
import type { PrizeNotification } from '../../api/publicApi'

export type HomeDemoPrize = { name: string; sharedPrizeId?: string }
export type HomeDemoData = { settings?: unknown; gameStyle?: GameStyle; prizes?: HomeDemoPrize[]; visualAssets?: VisualAssets; visualScenario?: VisualScenario; prizeCatalog?: PrizeCatalog; prizeNotification?: PrizeNotification; clientLogoUrl?: string | null }

const animated = new Set(['T1MER', 'BASKET', 'RULETA', 'STACK', 'CROSS', 'DRIVE'])

function Playback({ type, data }: { type: string; data: HomeDemoData }) {
  const { t } = useOperatorLanguage()
  const host = useRef<HTMLDivElement>(null)
  const [result, setResult] = useState<HomeDemoPrize | null>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const element = host.current
    if (!element) return
    let active = true
    let scene: ReturnType<typeof createDemoScene> | undefined
    let frame = 0
    let timer = 0
    let round = 0
    const settings = data.settings
    const prizes = (data.prizes ?? []).filter(prize => type !== 'RULETA' || (
      isRuletaConfig(settings) && prize.sharedPrizeId && settings.panels.some(panel => panel.sharedPrizeId === prize.sharedPrizeId)
      && (settings.prizeReservations?.[prize.sharedPrizeId] ?? 0) > 0
    ))
    const fail = () => {
      if (!active) return
      active = false
      window.clearTimeout(timer)
      cancelAnimationFrame(frame)
      setFailed(true)
    }
    element.addEventListener('webglcontextlost', fail, true)
    const play = () => {
      if (!active || !scene) return
      setResult(undefined)
      const prize = prizes.length ? prizes[round % prizes.length] : null
      round++
      let previous = performance.now()
      let elapsed = 0
      const draw = (now: number) => {
        if (!active || !scene) return
        const delta = Math.min(0.05, Math.max(0, (now - previous) / 1000))
        previous = now
        elapsed += delta
        try {
          if (scene.frame(elapsed, delta)) {
            setResult(prize)
            timer = window.setTimeout(play, 3200)
          } else if (elapsed > 30) fail()
          else frame = requestAnimationFrame(draw)
        } catch (error) {
          console.error('Home demo playback failed', error)
          fail()
        }
      }
      try {
        scene.start(prize ?? undefined)
        frame = requestAnimationFrame(draw)
      } catch (error) {
        console.error('Home demo start failed', error)
        fail()
      }
    }
    void import('./homeDemoScenes').then(({ createDemoScene }) => {
      if (!active) return
      scene = createDemoScene(element, type, data.settings, fail)
      play()
    }).catch(error => {
      console.error('Home demo scene unavailable', error)
      fail()
    })
    return () => {
      active = false
      element.removeEventListener('webglcontextlost', fail, true)
      window.clearTimeout(timer)
      cancelAnimationFrame(frame)
      scene?.dispose()
      element.replaceChildren()
    }
  }, [type, data, failed])
  return failed ? null : <>
    <div className="home-demo-scene" data-game={type} ref={host} aria-hidden="true" />
    {result !== undefined && <div className="home-demo-result">
      {result && <div>{t('¡Has ganado!', 'You won!')}</div>}
      <div>{result?.name ?? t('¡Reto superado!', 'Challenge complete!')}</div>
    </div>}
  </>
}

export default function HomeDemo({ gameId, gameType, data = {}, active }: {
  gameId?: string; gameType: string; data?: HomeDemoData; active: boolean
}) {
  const type = normalizeGameType(gameType)
  const [motion, setMotion] = useState(false)
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const update = () => setMotion(!document.hidden && !media?.matches)
    update()
    document.addEventListener('visibilitychange', update)
    media?.addEventListener?.('change', update)
    return () => {
      document.removeEventListener('visibilitychange', update)
      media?.removeEventListener?.('change', update)
    }
  }, [])
  const visuals = gameVisuals(type, data.gameStyle)
  const stack = isStackConfig(data.settings) ? data.settings : DEFAULT_STACK_CONFIG
  const backdrop = type === 'EMPAREJA2' && data.visualScenario ? data.visualScenario.url
    : type === 'STACK' ? STACK_BACKDROPS[stack.scenario ?? stack.skin ?? 'blocks']
    : visuals ? visuals.backgroundImage : homeDefaultImage(type)
  const playing = active && motion
  // Polling refreshes the object even when the event and its prize list haven't changed.
  const signature = JSON.stringify({ ...data, visualScenario: data.visualScenario?.id, visualAssets: assetIds(data.visualAssets) })
  const stable = useRef({ signature, data })
  if (stable.current.signature !== signature) stable.current = { signature, data }
  return <div className="home-demo" data-moving={playing && !animated.has(type) && type !== 'EMPAREJA2'}
    style={visuals && !backdrop ? { background: visuals.backdrop } : undefined}>
    {backdrop && <img alt="" className="home-demo-backdrop" src={backdrop} />}
    {visuals && <img alt="" className="home-demo-art" src={visuals.thumbnail} />}
    {playing && type === 'EMPAREJA2' && gameId && <Empareja2Demo gameId={gameId} assets={stable.current.data.visualAssets}
      prize={stable.current.data.prizeCatalog?.validation} raffle={stable.current.data.prizeCatalog?.raffle}
      notification={stable.current.data.prizeNotification}
      clientLogoUrl={stable.current.data.clientLogoUrl} />}
    {playing && animated.has(type) && <Playback type={type} data={stable.current.data} />}
  </div>
}
