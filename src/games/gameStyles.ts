import type { CSSProperties } from 'react'
import { normalizeGameType } from '../core/gameTypeMap'
import type { VisualScenario } from './visualScenario'

export type GameStyle = { scenario: string; assets: string }

type StyleOption = { id: string; label: [string, string]; image?: string }
type StyleCatalog = { scenarios: StyleOption[]; assets: StyleOption[] }

// CROSS and STACK keep their choices in the game-specific attempt configuration.
const catalogs: Partial<Record<string, StyleCatalog>> = {
  BASKET: {
    scenarios: [{ id: 'arena', label: ['Pabellón', 'Arena'] }],
    assets: [{ id: 'ball-hoop', label: ['Balón y canasta', 'Ball and hoop'] }],
  },
  DRIVE: {
    scenarios: [{ id: 'barcelona', label: ['Costa de Barcelona', 'Barcelona coast'] }],
    assets: [{ id: 'convertible', label: ['Descapotable', 'Convertible'] }],
  },
  EMPAREJA2: {
    scenarios: [{ id: 'ivory', label: ['Marfil', 'Ivory'] }],
    assets: [{ id: 'cards', label: ['Cartas de pareja', 'Pair cards'] }],
  },
  IMPOSTOR: {
    scenarios: [{ id: 'desk', label: ['Escritorio', 'Desk'] }],
    assets: [{ id: 'dossier', label: ['Expediente', 'Dossier'] }],
  },
  LETRAS: {
    scenarios: [{ id: 'table', label: ['Mesa de madera', 'Wooden table'] }],
    assets: [{ id: 'album', label: ['Álbum y cromos', 'Album and stickers'] }],
  },
  RULETA: {
    scenarios: [{ id: 'casino', label: ['Casino', 'Casino'] }],
    assets: [{ id: 'wheel', label: ['Ruleta', 'Wheel'] }],
  },
  T1MER: {
    scenarios: [{ id: 'workbench', label: ['Mesa de trabajo', 'Workbench'] }],
    assets: [{ id: 'timer', label: ['Temporizador', 'Timer'] }],
  },
}

export function gameVisuals(gameType: string, style?: GameStyle) {
  const type = normalizeGameType(gameType)
  const catalog = catalogs[type]
  if (!catalog) {
    if (style !== undefined) throw new Error(`Invalid game style: ${type}`)
    return
  }
  const scenario = style === undefined ? catalog.scenarios[0] : catalog.scenarios.find(item => item.id === style?.scenario)
  const assets = style === undefined ? catalog.assets[0] : catalog.assets.find(item => item.id === style?.assets)
  if (!scenario || !assets || (style && Object.keys(style).length !== 2)) throw new Error(`Invalid game style: ${type}`)
  const folder = type.toLowerCase()
  const backgroundImage = scenario.id === 'ivory' ? null : scenario.image ?? `/games/${folder}/${folder}-backdrop.webp`
  const backdrop = backgroundImage ? `url("${backgroundImage}")`
    : 'radial-gradient(circle at 50% 24%, #fcfaf4 0%, #f5efe2 55%, #ebe2cf 100%)'
  return { scenario, assets, backgroundImage, backdrop, thumbnail: assets.image ?? `/games/${folder}/elements.webp` }
}

export function stageStyleProps(type: string, style?: GameStyle, custom?: VisualScenario) {
  const visuals = gameVisuals(type, style)
  if (!visuals) return {}
  return {
    'data-scenario': visuals?.scenario.id,
    'data-assets': visuals?.assets.id,
    style: {
      '--game-backdrop': normalizeGameType(type) === 'EMPAREJA2' && custom
        ? `url(${JSON.stringify(custom.url)}) center / cover no-repeat` : visuals.backdrop,
    } as CSSProperties,
  }
}
