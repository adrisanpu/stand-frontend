import { useCallback, useEffect, useRef, useState } from 'react'
import { GAME_MODULE_CONTRACT_VERSION, type GameStageTheme } from '../gameRuntime/contract'
import { getGameModule } from '../gameRuntime/registry'
import { normalizeGameType } from '../gameTypeMap'
import { DEFAULT_STACK_CONFIG } from '../../games/stack/stackLogic'
import type { StackSceneController } from '../../games/stack/stackScene'

const backgrounds: Record<string, { colors: [string, string, string]; motif: string }> = {
  EMPAREJA2: { colors: ['#30204e', '#123445', '#e88fae'], motif: '<rect x="580" y="215" width="220" height="300" rx="28"/><rect x="850" y="215" width="220" height="300" rx="28"/><path d="M650 320h80m-40-40v80m220-40h80m-40-40v80"/>' },
  L3TRAS: { colors: ['#1a254a', '#32204a', '#d2a8ff'], motif: '<rect x="570" y="260" width="150" height="150" rx="18"/><rect x="735" y="260" width="150" height="150" rx="18"/><rect x="900" y="260" width="150" height="150" rx="18"/><path d="M610 365v-60l35-22 35 22v60m-53-24h36m110-58v82h60m88 0 52-82m-52 0h52"/>' },
  CUPIDO: { colors: ['#451936', '#2d1848', '#ff96b4'], motif: '<path d="M800 430 C540 270 650 150 800 260 C950 150 1060 270 800 430Z"/><path d="M570 460 1040 200m-35 5 35-5-15 33m-420 205-35 22 12-38"/>' },
  SEMAFORO: { colors: ['#102f39', '#162035', '#7fe0bf'], motif: '<rect x="690" y="145" width="220" height="440" rx="65"/><circle cx="800" cy="235" r="44"/><circle cx="800" cy="365" r="44"/><circle cx="800" cy="495" r="44"/>' },
  INFOCARDS: { colors: ['#183c4c', '#192d4a', '#8ddde5'], motif: '<rect x="610" y="170" width="340" height="380" rx="28"/><path d="M675 280h210M675 340h210M675 400h155"/><circle cx="780" cy="225" r="18"/>' },
  IMPOSTOR: { colors: ['#251c3b', '#151e38', '#eea6a6'], motif: '<circle cx="800" cy="255" r="90"/><path d="M635 505c0-115 70-160 165-160s165 45 165 160M750 250h30m40 0h30m-55 45h10"/>' },
  STACK: { colors: ['#332117', '#202039', '#f3bd77'], motif: '<path d="M570 465 800 385l230 80-230 80-230-80ZM620 375l180-62 180 62-180 62-180-62ZM670 290l130-45 130 45-130 45-130-45Z"/>' },
}

export function homeDefaultImage(gameType: string): string | undefined {
  const type = normalizeGameType(gameType)
  const images: Record<string, string> = {
    T1MER: '/games/t1mer/t1mer-backdrop.webp',
    RULETA: '/games/ruleta/ruleta-backdrop.webp',
    BASKET: '/games/basket/basket-backdrop.webp',
    DRIVE: '/games/drive/drive-backdrop.webp',
  }
  if (images[type]) return images[type]
  const theme = backgrounds[type]
  if (!theme) return undefined
  const [start, end, accent] = theme.colors
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${start}"/><stop offset="1" stop-color="${end}"/></linearGradient><radialGradient id="glow"><stop stop-color="${accent}" stop-opacity=".22"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient></defs><rect width="1600" height="900" fill="url(#g)"/><circle cx="800" cy="360" r="500" fill="url(#glow)"/><g fill="none" stroke="${accent}" stroke-opacity=".28" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">${theme.motif}</g><path d="M0 750 Q400 650 800 750 T1600 750" fill="none" stroke="${accent}" stroke-opacity=".12" stroke-width="3"/></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

const noComplete = () => {}
const emptyConfig = {}
const theme: GameStageTheme = {
  primary: '#ef4444', accent: '#3b82f6', background: '#0b0a12', surface: '#171521',
  textMain: '#fff', textSub: '#ccc', mode: 'dark',
}
const animatedTypes = new Set(['T1MER', 'RULETA', 'BASKET', 'DRIVE'])

function StackBackground({ onError }: { onError: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let active = true
    let scene: StackSceneController | undefined
    void import('../../games/stack/stackScene').then(({ createStackScene }) => {
      if (!active || !canvas.current) return
      scene = createStackScene(canvas.current, {
        config: DEFAULT_STACK_CONFIG,
        onContextLost: onError,
        onContextRestored: () => {},
        onError,
      })
      if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) scene.start()
    }).catch(() => { if (active) onError() })
    return () => { active = false; scene?.dispose() }
  }, [onError])
  return <canvas ref={canvas} className="h-full w-full" />
}

export default function HomeDefaultBackground({ gameType, fallbackUrl }: { gameType: string; fallbackUrl?: string | null }) {
  const background = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  const [hidden, setHidden] = useState(document.hidden)
  const [reduced, setReduced] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
  const fail = useCallback(() => setFailed(true), [])
  const type = normalizeGameType(gameType)
  const image = homeDefaultImage(type) ?? fallbackUrl
  const module = animatedTypes.has(type) ? getGameModule(type) : undefined
  const Stage = module?.StageComponent
  useEffect(() => {
    const element = background.current
    if (!element) return
    element.addEventListener('webglcontextlost', fail, true)
    return () => element.removeEventListener('webglcontextlost', fail, true)
  }, [fail])
  useEffect(() => {
    const change = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', change)
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const motion = () => setReduced(media?.matches ?? false)
    media?.addEventListener?.('change', motion)
    return () => {
      document.removeEventListener('visibilitychange', change)
      media?.removeEventListener?.('change', motion)
    }
  }, [])
  return <div ref={background} className="home-default-background" aria-hidden="true">
    {image && <img src={image} alt="" className="home-default-background__image" />}
    {!failed && !hidden && !reduced && (Stage
      ? <div className="home-default-background__scene"><Stage
          contractVersion={GAME_MODULE_CONTRACT_VERSION} phase="overlay_locked" paused={false}
          reducedMotion={false} theme={theme} player={null} config={emptyConfig} result={null}
          prizeOutcome="not_applicable" onComplete={noComplete} onStageError={fail} /></div>
      : type === 'STACK' ? <div className="home-default-background__scene"><StackBackground onError={fail} /></div> : null)}
  </div>
}
