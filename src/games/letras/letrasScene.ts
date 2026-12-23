import {
  ACESFilmicToneMapping,
  AmbientLight,
  BoxGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShadowMaterial,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three'
import type { BufferGeometry, Material } from 'three'
import { createSceneAssets } from '../sceneAssets'
import type { DefaultAssetSource } from '../defaultAssetSource'
import type { VisualAssets } from '../visualScenario'
import {
  DEFAULT_LETRAS_ACCENT_COLOR,
  DEFAULT_LETRAS_PRIMARY_COLOR,
  normalizeHexColor,
  normalizeObjectiveWord,
  type LetrasPlayState,
} from './letrasTypes'

export interface LetrasSceneLabels {
  yourStickerLabel: string
  codeLabel: string
  albumSubtitle: string
}

export interface LetrasSceneState {
  objectiveWord: string
  primaryColor: string
  accentColor: string
  clientLogoUrl: string | null
  ownLetter: string | null
  ownCode: string | null
  play: LetrasPlayState
  interactive: boolean
  reducedMotion: boolean
  tabHidden: boolean
  labels: LetrasSceneLabels
}

export interface LetrasSceneOptions {
  assets?: VisualAssets
  canvas: HTMLCanvasElement
  container: HTMLElement
  initialState: LetrasSceneState
  onStatus: (status: 'ready' | 'lost' | 'unavailable', reason?: string) => void
  onError: (error: Error) => void
}

export interface LetrasSceneController {
  updateState(next: LetrasSceneState): void
  dispose(): void
}

const ALBUM_W = 4.6
const ALBUM_H = 3.22
const ALBUM_D = 0.09
const PAGE_STACK_THICKNESS = 0.064
const PAGE_CANVAS_W = 1280
const PAGE_CANVAS_H = 896

export function collectLetrasDefaults(defaults: DefaultAssetSource) {
  const primary = DEFAULT_LETRAS_PRIMARY_COLOR
  const accent = DEFAULT_LETRAS_ACCENT_COLOR
  defaults.image('cover', drawCoverGrainCanvas(primary, accent))
  defaults.image('sticker', drawStuckStickerCanvas('', primary, accent))
  const pages = document.createElement('canvas')
  pages.width = PAGE_CANVAS_W
  pages.height = PAGE_CANVAS_H
  drawAlbumPages(pages, '', primary, accent, [], null, '')
  defaults.image('pages', pages)
  const back = document.createElement('canvas')
  back.width = 480
  back.height = 640
  drawOwnStickerBack(back, '', ' ', primary, accent, null, { yourStickerLabel: '', codeLabel: '', albumSubtitle: '' })
  defaults.image('back', back)
}

interface SlotLayout {
  index: number
  /** Normalized center x/y in canvas pixels */
  cx: number
  cy: number
  w: number
  h: number
  /** 3D local coordinates on top surface of album */
  x3d: number
  y3d: number
  w3d: number
  h3d: number
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rad, y)
  ctx.lineTo(x + w - rad, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad)
  ctx.lineTo(x + w, y + h - rad)
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h)
  ctx.lineTo(x + rad, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad)
  ctx.lineTo(x, y + rad)
  ctx.quadraticCurveTo(x, y, x + rad, y)
  ctx.closePath()
}

/** Deterministic lightweight pseudo-random generator for organic paper grain & subtle sticker angles. */
function seededRandom(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function drawPaperGrain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
  density: number,
  alpha = 0.045,
) {
  const rand = seededRandom(seed)
  ctx.save()
  for (let i = 0; i < density; i += 1) {
    const x = rand() * w
    const y = rand() * h
    const size = 1 + rand() * 1.8
    const dark = rand() > 0.45
    ctx.fillStyle = dark
      ? `rgba(88, 66, 40, ${(alpha * (0.4 + rand() * 0.6)).toFixed(3)})`
      : `rgba(255, 252, 244, ${(alpha * (0.5 + rand() * 0.5)).toFixed(3)})`
    ctx.fillRect(x, y, size, size)
  }
  ctx.restore()
}

function createRadialShadowTexture(size = 256, innerAlpha = 0.44): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const ctx = c.getContext('2d')
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      size * 0.08,
      size * 0.5,
      size * 0.5,
      size * 0.49,
    )
    grad.addColorStop(0, `rgba(22, 12, 5, ${innerAlpha})`)
    grad.addColorStop(0.58, `rgba(26, 15, 7, ${(innerAlpha * 0.48).toFixed(3)})`)
    grad.addColorStop(1, 'rgba(26, 15, 7, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
  }
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  tex.minFilter = LinearFilter
  tex.magFilter = LinearFilter
  return tex
}

function drawCoverGrainCanvas(primaryColor: string, accentColor: string, surface?: HTMLImageElement): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 384
  const ctx = c.getContext('2d')
  if (!ctx) return c

  ctx.fillStyle = primaryColor
  ctx.fillRect(0, 0, c.width, c.height)
  if (surface) ctx.drawImage(surface, 0, 0, c.width, c.height)

  // Subtle leatherette pebble & bookcloth shading
  const sheen = ctx.createLinearGradient(0, 0, c.width, c.height)
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.12)')
  sheen.addColorStop(0.5, 'rgba(0, 0, 0, 0)')
  sheen.addColorStop(1, 'rgba(0, 0, 0, 0.22)')
  ctx.fillStyle = sheen
  ctx.fillRect(0, 0, c.width, c.height)

  drawPaperGrain(ctx, c.width, c.height, 91827, 2200, 0.075)

  // Fine blind-embossed stitching trim near outer cover perimeter
  ctx.save()
  ctx.strokeStyle = accentColor
  ctx.globalAlpha = 0.52
  ctx.lineWidth = 2.5
  ctx.setLineDash([7, 5])
  ctx.strokeRect(10, 10, c.width - 20, c.height - 20)
  ctx.restore()

  return c
}

function computeSlotLayouts(count: number): SlotLayout[] {
  const safeCount = Math.max(1, Math.min(40, count))
  let cols: number
  if (safeCount <= 5) cols = safeCount
  else if (safeCount <= 8) cols = Math.ceil(safeCount / 2)
  else if (safeCount <= 12) cols = 6
  else if (safeCount <= 20) cols = 7
  else if (safeCount <= 30) cols = 8
  else cols = 10

  const rows = Math.ceil(safeCount / cols)
  const areaLeft = 74
  const areaRight = PAGE_CANVAS_W - 74
  const areaTop = 248
  const areaBottom = PAGE_CANVAS_H - 64
  const areaW = areaRight - areaLeft
  const areaH = areaBottom - areaTop
  const gapX = safeCount > 20 ? 12 : 20
  const gapY = safeCount > 20 ? 12 : 20

  const maxCellW = (areaW - gapX * (cols - 1)) / cols
  const maxCellH = (areaH - gapY * (rows - 1)) / rows
  // Football sticker aspect ratio ~0.78 (width / height)
  let cellW = Math.min(maxCellW, maxCellH * 0.78)
  let cellH = cellW / 0.78
  if (cellH > maxCellH) {
    cellH = maxCellH
    cellW = cellH * 0.78
  }
  cellW = Math.min(cellW, 168)
  cellH = Math.min(cellH, 215)

  const layouts: SlotLayout[] = []
  const totalGridH = rows * cellH + (rows - 1) * gapY
  const startY = areaTop + (areaH - totalGridH) / 2

  for (let i = 0; i < safeCount; i += 1) {
    const row = Math.floor(i / cols)
    const itemsInRow = row === rows - 1 ? safeCount - row * cols : cols
    const col = i % cols
    const rowW = itemsInRow * cellW + (itemsInRow - 1) * gapX
    const startX = areaLeft + (areaW - rowW) / 2
    const cx = startX + col * (cellW + gapX) + cellW / 2
    const cy = startY + row * (cellH + gapY) + cellH / 2

    const x3d = (cx / PAGE_CANVAS_W - 0.5) * (ALBUM_W - 0.22)
    const y3d = (0.5 - cy / PAGE_CANVAS_H) * (ALBUM_H - 0.2)
    const w3d = (cellW / PAGE_CANVAS_W) * (ALBUM_W - 0.22)
    const h3d = (cellH / PAGE_CANVAS_H) * (ALBUM_H - 0.2)

    layouts.push({ index: i, cx, cy, w: cellW, h: cellH, x3d, y3d, w3d, h3d })
  }
  return layouts
}

function drawAlbumPages(
  canvas: HTMLCanvasElement,
  word: string,
  primaryColor: string,
  accentColor: string,
  layouts: SlotLayout[],
  logoImage: HTMLImageElement | null,
  subtitle: string,
  surface?: HTMLImageElement,
) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = canvas.width
  const h = canvas.height

  // Warm archival cream matte album pages
  ctx.fillStyle = '#F6EFE0'
  ctx.fillRect(0, 0, w, h)
  if (surface) {
    ctx.save()
    ctx.globalAlpha = 0.5
    ctx.drawImage(surface, 0, 0, w, h)
    ctx.restore()
  }

  // Tactile cotton-paper micro grain
  drawPaperGrain(ctx, w, h, 44109, 3400, 0.045)

  // Realistic curved spread shading: outer stack edges + deep center book gutter + gentle page shoulder highlights
  const pageGrad = ctx.createLinearGradient(0, 0, w, 0)
  pageGrad.addColorStop(0, 'rgba(95, 68, 38, 0.22)')
  pageGrad.addColorStop(0.035, 'rgba(132, 98, 60, 0.08)')
  pageGrad.addColorStop(0.14, 'rgba(255, 253, 246, 0.16)')
  pageGrad.addColorStop(0.41, 'rgba(255, 252, 244, 0.12)')
  pageGrad.addColorStop(0.475, 'rgba(92, 65, 36, 0.16)')
  pageGrad.addColorStop(0.5, 'rgba(52, 34, 18, 0.34)')
  pageGrad.addColorStop(0.525, 'rgba(92, 65, 36, 0.14)')
  pageGrad.addColorStop(0.59, 'rgba(255, 252, 244, 0.12)')
  pageGrad.addColorStop(0.86, 'rgba(255, 253, 246, 0.14)')
  pageGrad.addColorStop(0.965, 'rgba(132, 98, 60, 0.09)')
  pageGrad.addColorStop(1, 'rgba(95, 68, 38, 0.24)')
  ctx.fillStyle = pageGrad
  ctx.fillRect(0, 0, w, h)

  // Subtle vertical page-stack edge lines along left and right margins
  ctx.save()
  ctx.strokeStyle = 'rgba(110, 82, 52, 0.2)'
  ctx.lineWidth = 1.5
  for (let i = 1; i <= 4; i += 1) {
    const offset = i * 4.5
    ctx.beginPath()
    ctx.moveTo(offset, 10)
    ctx.lineTo(offset, h - 10)
    ctx.moveTo(w - offset, 10)
    ctx.lineTo(w - offset, h - 10)
    ctx.stroke()
  }
  ctx.restore()

  // Subtle classic stadium pitch watermark lines across open spread
  ctx.save()
  ctx.strokeStyle = 'rgba(30, 62, 48, 0.07)'
  ctx.lineWidth = 3.5
  ctx.strokeRect(38, 32, w - 76, h - 64)
  ctx.beginPath()
  ctx.moveTo(w / 2, 32)
  ctx.lineTo(w / 2, h - 32)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(w / 2, h * 0.58, 104, 0, Math.PI * 2)
  ctx.stroke()
  // Penalty box accents on left and right margins
  ctx.strokeRect(38, h * 0.36, 74, h * 0.42)
  ctx.strokeRect(w - 38 - 74, h * 0.36, 74, h * 0.42)
  ctx.restore()

  // Top header ribbon with client primary & metallic accent frame
  ctx.save()
  ctx.shadowColor = 'rgba(42, 26, 12, 0.22)'
  ctx.shadowBlur = 14
  ctx.shadowOffsetY = 5
  roundedRectPath(ctx, 54, 42, w - 108, 166, 26)
  ctx.fillStyle = primaryColor
  ctx.fill()
  ctx.restore()

  // Metallic gradient border on header banner
  const bannerBorderGrad = ctx.createLinearGradient(54, 42, w - 54, 208)
  bannerBorderGrad.addColorStop(0, accentColor)
  bannerBorderGrad.addColorStop(0.45, '#FFF2C8')
  bannerBorderGrad.addColorStop(0.7, accentColor)
  bannerBorderGrad.addColorStop(1, '#A97A24')
  roundedRectPath(ctx, 54, 42, w - 108, 166, 26)
  ctx.lineWidth = 5.5
  ctx.strokeStyle = bannerBorderGrad
  ctx.stroke()

  // Inner embossed gold hairline & subtle diagonal athletic sheen
  ctx.save()
  roundedRectPath(ctx, 54, 42, w - 108, 166, 26)
  ctx.clip()

  const headerDepth = ctx.createLinearGradient(0, 42, 0, 208)
  headerDepth.addColorStop(0, 'rgba(255, 255, 255, 0.14)')
  headerDepth.addColorStop(0.55, 'rgba(255, 255, 255, 0)')
  headerDepth.addColorStop(1, 'rgba(0, 0, 0, 0.18)')
  ctx.fillStyle = headerDepth
  ctx.fillRect(54, 42, w - 108, 166)

  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)'
  ctx.beginPath()
  ctx.moveTo(w * 0.62, 42)
  ctx.lineTo(w * 0.84, 42)
  ctx.lineTo(w * 0.70, 208)
  ctx.lineTo(w * 0.48, 208)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)'
  ctx.beginPath()
  ctx.moveTo(w * 0.87, 42)
  ctx.lineTo(w * 0.93, 42)
  ctx.lineTo(w * 0.79, 208)
  ctx.lineTo(w * 0.73, 208)
  ctx.closePath()
  ctx.fill()

  // Subtle spine shadow crossing the header fold
  const headerFold = ctx.createLinearGradient(w * 0.46, 0, w * 0.54, 0)
  headerFold.addColorStop(0, 'rgba(0,0,0,0)')
  headerFold.addColorStop(0.5, 'rgba(0,0,0,0.22)')
  headerFold.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = headerFold
  ctx.fillRect(w * 0.46, 42, w * 0.08, 166)
  ctx.restore()

  roundedRectPath(ctx, 64, 52, w - 128, 146, 20)
  ctx.lineWidth = 1.5
  ctx.strokeStyle = 'rgba(255, 246, 218, 0.34)'
  ctx.stroke()

  // Client logo badge inside header (top-left) if available
  const hasLogo = Boolean(logoImage && logoImage.naturalWidth > 0)
  if (hasLogo && logoImage) {
    ctx.save()
    ctx.shadowColor = 'rgba(0, 0, 0, 0.25)'
    ctx.shadowBlur = 8
    ctx.shadowOffsetY = 3
    roundedRectPath(ctx, 80, 68, 114, 114, 20)
    ctx.fillStyle = 'rgba(255, 253, 247, 0.96)'
    ctx.fill()
    ctx.lineWidth = 2.5
    ctx.strokeStyle = accentColor
    ctx.stroke()
    const scale = Math.min(92 / logoImage.naturalWidth, 92 / logoImage.naturalHeight)
    const dw = logoImage.naturalWidth * scale
    const dh = logoImage.naturalHeight * scale
    ctx.drawImage(logoImage, 80 + (114 - dw) / 2, 68 + (114 - dh) / 2, dw, dh)
    ctx.restore()
  }

  // Objective word in large bold letters at top of album
  const textLeft = hasLogo ? 216 : 84
  const textRight = w - 84
  const availW = textRight - textLeft
  const centerX = textLeft + availW / 2

  ctx.save()
  ctx.fillStyle = 'rgba(255, 248, 226, 0.88)'
  ctx.font = '700 22px "Space Grotesk", system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(subtitle.toUpperCase(), centerX, 76)

  let fontSize = word.length <= 8 ? 82 : word.length <= 14 ? 64 : word.length <= 24 ? 46 : 32
  ctx.font = `800 ${fontSize}px "Space Grotesk", system-ui, sans-serif`
  while (ctx.measureText(word).width > availW - 18 && fontSize > 22) {
    fontSize -= 2
    ctx.font = `800 ${fontSize}px "Space Grotesk", system-ui, sans-serif`
  }
  ctx.fillStyle = '#FFFDF8'
  ctx.shadowColor = 'rgba(0, 0, 0, 0.34)'
  ctx.shadowBlur = 10
  ctx.shadowOffsetY = 3
  ctx.fillText(word, centerX, 148)
  ctx.restore()

  // Recessed collector sticker slots on the album pages
  for (const slot of layouts) {
    const x = slot.cx - slot.w / 2
    const y = slot.cy - slot.h / 2
    const rad = Math.max(10, slot.w * 0.1)

    ctx.save()
    // Soft recessed socket fill
    roundedRectPath(ctx, x, y, slot.w, slot.h, rad)
    const socketGrad = ctx.createLinearGradient(x, y, x + slot.w, y + slot.h)
    socketGrad.addColorStop(0, 'rgba(214, 200, 174, 0.78)')
    socketGrad.addColorStop(0.35, 'rgba(232, 221, 198, 0.64)')
    socketGrad.addColorStop(1, 'rgba(244, 236, 218, 0.78)')
    ctx.fillStyle = socketGrad
    ctx.fill()

    // Inner bevel shadow at top/left of recessed slot
    ctx.save()
    roundedRectPath(ctx, x, y, slot.w, slot.h, rad)
    ctx.clip()
    ctx.strokeStyle = 'rgba(84, 58, 30, 0.22)'
    ctx.lineWidth = 5
    ctx.strokeRect(x + 1, y + 1, slot.w, slot.h)
    ctx.restore()

    // Crisp dashed alignment border
    roundedRectPath(ctx, x + 3, y + 3, slot.w - 6, slot.h - 6, Math.max(8, rad - 2))
    ctx.setLineDash([7, 6])
    ctx.lineWidth = 2.4
    ctx.strokeStyle = 'rgba(92, 70, 44, 0.44)'
    ctx.stroke()
    ctx.setLineDash([])

    // Tiny corner collector registration marks
    const mark = Math.max(8, Math.min(16, slot.w * 0.12))
    const pad = 9
    ctx.strokeStyle = 'rgba(130, 98, 54, 0.5)'
    ctx.lineWidth = 2.2
    ctx.beginPath()
    ctx.moveTo(x + pad, y + pad + mark); ctx.lineTo(x + pad, y + pad); ctx.lineTo(x + pad + mark, y + pad)
    ctx.moveTo(x + slot.w - pad - mark, y + pad); ctx.lineTo(x + slot.w - pad, y + pad); ctx.lineTo(x + slot.w - pad, y + pad + mark)
    ctx.moveTo(x + pad, y + slot.h - pad - mark); ctx.lineTo(x + pad, y + slot.h - pad); ctx.lineTo(x + pad + mark, y + slot.h - pad)
    ctx.moveTo(x + slot.w - pad - mark, y + slot.h - pad); ctx.lineTo(x + slot.w - pad, y + slot.h - pad); ctx.lineTo(x + slot.w - pad, y + slot.h - pad - mark)
    ctx.stroke()

    // Faint crest watermark in center of empty slot
    const emblemR = Math.min(slot.w, slot.h) * 0.26
    ctx.beginPath()
    ctx.arc(slot.cx, slot.cy, emblemR, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(112, 86, 54, 0.16)'
    ctx.lineWidth = 2
    ctx.stroke()

    // Numbered collector pill badge
    const badgeFont = Math.max(13, Math.min(24, Math.round(slot.w * 0.2)))
    const numLabel = `#${String(slot.index + 1).padStart(2, '0')}`
    const pillW = Math.min(slot.w * 0.58, badgeFont * 2.9)
    const pillH = Math.min(slot.h * 0.24, badgeFont * 1.65)
    roundedRectPath(ctx, slot.cx - pillW / 2, slot.cy - pillH / 2, pillW, pillH, pillH / 2)
    ctx.fillStyle = 'rgba(248, 242, 228, 0.85)'
    ctx.fill()
    ctx.lineWidth = 1.5
    ctx.strokeStyle = 'rgba(118, 92, 60, 0.34)'
    ctx.stroke()

    ctx.fillStyle = 'rgba(84, 63, 39, 0.72)'
    ctx.font = `700 ${badgeFont}px "Space Grotesk", system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(numLabel, slot.cx, slot.cy + 1)
    ctx.restore()
  }

  // Spine stitching accents down the center fold
  ctx.save()
  ctx.strokeStyle = 'rgba(66, 44, 24, 0.36)'
  ctx.lineWidth = 2.4
  ctx.setLineDash([14, 18])
  ctx.beginPath()
  ctx.moveTo(w / 2, 220)
  ctx.lineTo(w / 2, h - 40)
  ctx.stroke()
  ctx.restore()

  // Editorial collector page folios in bottom corners
  ctx.save()
  ctx.fillStyle = 'rgba(92, 70, 44, 0.5)'
  ctx.font = '700 18px "Space Grotesk", system-ui, sans-serif'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillText('14', 52, h - 32)
  ctx.textAlign = 'right'
  ctx.fillText('15', w - 52, h - 32)
  ctx.restore()
}

/** Draw a glossy stuck football sticker face: ONLY the letter (never player names or codes). */
function drawStuckStickerCanvas(
  letter: string,
  primaryColor: string,
  accentColor: string,
  surface?: HTMLImageElement,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = 320
  canvas.height = 410
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas

  // Clean die-cut glossy white sticker border
  ctx.fillStyle = '#FFFDF8'
  ctx.fillRect(0, 0, 320, 410)

  // Subtle paper margin outline
  ctx.strokeStyle = 'rgba(130, 110, 82, 0.28)'
  ctx.lineWidth = 3
  ctx.strokeRect(2, 2, 316, 406)

  // Inner metallic foil & primary sport field
  roundedRectPath(ctx, 16, 16, 288, 378, 22)
  ctx.fillStyle = primaryColor
  ctx.fill()

  const foilBorder = ctx.createLinearGradient(16, 16, 304, 394)
  foilBorder.addColorStop(0, accentColor)
  foilBorder.addColorStop(0.32, '#FFF3C9')
  foilBorder.addColorStop(0.58, accentColor)
  foilBorder.addColorStop(0.84, '#FFE7A3')
  foilBorder.addColorStop(1, '#9E7120')
  ctx.lineWidth = 8
  ctx.strokeStyle = foilBorder
  ctx.stroke()

  // Glossy holographic sport stripes + stadium radial shading inside sticker
  ctx.save()
  roundedRectPath(ctx, 16, 16, 288, 378, 22)
  ctx.clip()
  if (surface) ctx.drawImage(surface, 16, 16, 288, 378)

  const bgDepth = ctx.createRadialGradient(160, 130, 24, 160, 205, 240)
  bgDepth.addColorStop(0, 'rgba(255, 255, 255, 0.16)')
  bgDepth.addColorStop(0.65, 'rgba(0, 0, 0, 0.04)')
  bgDepth.addColorStop(1, 'rgba(0, 0, 0, 0.24)')
  ctx.fillStyle = bgDepth
  ctx.fillRect(16, 16, 288, 378)

  // Diagonal foil sheen stripes
  ctx.fillStyle = 'rgba(255, 255, 255, 0.13)'
  ctx.beginPath()
  ctx.moveTo(-24, 118)
  ctx.lineTo(344, 36)
  ctx.lineTo(344, 108)
  ctx.lineTo(-24, 190)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = 'rgba(255, 250, 225, 0.09)'
  ctx.beginPath()
  ctx.moveTo(-24, 212)
  ctx.lineTo(344, 130)
  ctx.lineTo(344, 154)
  ctx.lineTo(-24, 236)
  ctx.closePath()
  ctx.fill()

  // Subtle decorative stadium circle behind crest
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(160, 208, 118, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()

  // Tiny collector stars in top corners
  const drawMiniStar = (cx: number, cy: number, r: number) => {
    ctx.save()
    ctx.translate(cx, cy)
    ctx.fillStyle = '#FFF0BE'
    ctx.beginPath()
    for (let i = 0; i < 10; i += 1) {
      const angle = (Math.PI * i) / 5 - Math.PI / 2
      const rad = i % 2 === 0 ? r : r * 0.45
      const px = Math.cos(angle) * rad
      const py = Math.sin(angle) * rad
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }
  drawMiniStar(44, 44, 9)
  drawMiniStar(276, 44, 9)

  // Embossed cream collector crest frame behind the bold letter
  ctx.save()
  ctx.shadowColor = 'rgba(0, 0, 0, 0.28)'
  ctx.shadowBlur = 12
  ctx.shadowOffsetY = 4
  roundedRectPath(ctx, 44, 66, 232, 278, 26)
  const crestGrad = ctx.createLinearGradient(44, 66, 276, 344)
  crestGrad.addColorStop(0, '#FFFDF7')
  crestGrad.addColorStop(0.55, '#F7F0E0')
  crestGrad.addColorStop(1, '#EBE1CB')
  ctx.fillStyle = crestGrad
  ctx.fill()
  ctx.restore()

  roundedRectPath(ctx, 44, 66, 232, 278, 26)
  ctx.lineWidth = 4
  ctx.strokeStyle = foilBorder
  ctx.stroke()

  roundedRectPath(ctx, 54, 76, 212, 258, 19)
  ctx.lineWidth = 1.5
  ctx.strokeStyle = 'rgba(138, 108, 56, 0.28)'
  ctx.stroke()

  // ONLY the bold letter with subtle crisp depth
  ctx.save()
  ctx.fillStyle = '#15221B'
  ctx.shadowColor = 'rgba(21, 34, 27, 0.12)'
  ctx.shadowBlur = 4
  ctx.shadowOffsetY = 2
  ctx.font = '800 184px "Space Grotesk", system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(letter.slice(0, 1).toUpperCase(), 160, 214)
  ctx.restore()

  // Subtle top glossy highlight reflection across the laminated sticker surface
  const gloss = ctx.createLinearGradient(0, 0, 320, 180)
  gloss.addColorStop(0, 'rgba(255, 255, 255, 0.22)')
  gloss.addColorStop(0.45, 'rgba(255, 255, 255, 0.04)')
  gloss.addColorStop(0.5, 'rgba(255, 255, 255, 0)')
  gloss.addColorStop(1, 'rgba(255, 255, 255, 0)')
  ctx.fillStyle = gloss
  ctx.fillRect(0, 0, 320, 410)

  return canvas
}

/** Draw the player's own football sticker back ("reverso del cromo"): letter + 4-digit code. */
function drawOwnStickerBack(
  canvas: HTMLCanvasElement,
  letter: string,
  code: string,
  primaryColor: string,
  accentColor: string,
  logoImage: HTMLImageElement | null,
  labels: LetrasSceneLabels,
  surface?: HTMLImageElement,
) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = canvas.width
  const h = canvas.height

  // Tactile matte cream backing cardstock
  ctx.fillStyle = '#F5EEDD'
  ctx.fillRect(0, 0, w, h)
  if (surface) ctx.drawImage(surface, 0, 0, w, h)
  drawPaperGrain(ctx, w, h, 77312, 1600, 0.045)

  // Subtle warm vignette around backing paper edges
  const backGrad = ctx.createLinearGradient(0, 0, w, h)
  backGrad.addColorStop(0, 'rgba(255, 253, 246, 0.28)')
  backGrad.addColorStop(0.6, 'rgba(255, 255, 255, 0)')
  backGrad.addColorStop(1, 'rgba(128, 98, 60, 0.14)')
  ctx.fillStyle = backGrad
  ctx.fillRect(0, 0, w, h)

  // Outer football sticker back double border
  roundedRectPath(ctx, 22, 22, w - 44, h - 44, 30)
  ctx.fillStyle = '#FCF8EE'
  ctx.fill()
  if (surface) {
    ctx.save()
    ctx.clip()
    ctx.globalAlpha = 0.3
    ctx.drawImage(surface, 0, 0, w, h)
    ctx.restore()
  }
  ctx.lineWidth = 7
  ctx.strokeStyle = primaryColor
  ctx.stroke()

  roundedRectPath(ctx, 36, 36, w - 72, h - 72, 22)
  ctx.lineWidth = 2.8
  ctx.strokeStyle = accentColor
  ctx.stroke()

  // Realistic classic backing paper peel-slit cut line
  ctx.save()
  ctx.strokeStyle = 'rgba(110, 88, 60, 0.26)'
  ctx.lineWidth = 2.2
  ctx.setLineDash([10, 9])
  ctx.beginPath()
  ctx.moveTo(36, h * 0.635)
  ctx.lineTo(w - 36, h * 0.635)
  ctx.stroke()
  ctx.setLineDash([])
  // Small peel-notch triangles on both edges of the slit
  ctx.fillStyle = 'rgba(110, 88, 60, 0.34)'
  ctx.beginPath()
  ctx.moveTo(36, h * 0.635 - 6); ctx.lineTo(48, h * 0.635); ctx.lineTo(36, h * 0.635 + 6); ctx.closePath()
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(w - 36, h * 0.635 - 6); ctx.lineTo(w - 48, h * 0.635); ctx.lineTo(w - 36, h * 0.635 + 6); ctx.closePath()
  ctx.fill()
  ctx.restore()

  // Top header pill
  roundedRectPath(ctx, 68, 56, w - 136, 56, 28)
  ctx.fillStyle = primaryColor
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = accentColor
  ctx.stroke()

  ctx.fillStyle = '#FFFDF7'
  ctx.font = '700 24px "Space Grotesk", system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(labels.yourStickerLabel.toUpperCase(), w / 2, 85)

  // Original football pentagon crest motif behind the letter
  ctx.save()
  ctx.translate(w / 2, 282)
  ctx.beginPath()
  ctx.arc(0, 0, 126, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(27, 127, 92, 0.065)'
  ctx.fill()
  ctx.lineWidth = 3.5
  ctx.strokeStyle = accentColor
  ctx.stroke()

  ctx.beginPath()
  ctx.arc(0, 0, 114, 0, Math.PI * 2)
  ctx.lineWidth = 1.5
  ctx.setLineDash([5, 5])
  ctx.strokeStyle = 'rgba(130, 96, 46, 0.38)'
  ctx.stroke()
  ctx.setLineDash([])

  // Pentagon football panel motif
  ctx.beginPath()
  for (let i = 0; i < 5; i += 1) {
    const angle = (Math.PI * 2 * i) / 5 - Math.PI / 2
    const px = Math.cos(angle) * 92
    const py = Math.sin(angle) * 92
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
  ctx.strokeStyle = 'rgba(27, 127, 92, 0.16)'
  ctx.lineWidth = 2.8
  ctx.stroke()
  ctx.restore()

  // Big bold assigned letter
  ctx.save()
  ctx.fillStyle = '#16231C'
  ctx.shadowColor = 'rgba(22, 35, 28, 0.12)'
  ctx.shadowBlur = 4
  ctx.shadowOffsetY = 2
  ctx.font = '800 198px "Space Grotesk", system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(letter.slice(0, 1).toUpperCase(), w / 2, 290)
  ctx.restore()

  // Lower 4-digit code box with subtle archival ticket styling
  ctx.save()
  ctx.shadowColor = 'rgba(58, 42, 20, 0.1)'
  ctx.shadowBlur = 8
  ctx.shadowOffsetY = 3
  roundedRectPath(ctx, 68, h * 0.685, w - 136, 126, 22)
  ctx.fillStyle = '#FFFFFF'
  ctx.fill()
  ctx.restore()

  roundedRectPath(ctx, 68, h * 0.685, w - 136, 126, 22)
  ctx.lineWidth = 3.5
  ctx.strokeStyle = primaryColor
  ctx.stroke()

  ctx.fillStyle = '#6A5B47'
  ctx.font = '700 21px "Space Grotesk", system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(labels.codeLabel.toUpperCase(), w / 2, h * 0.685 + 34)

  ctx.fillStyle = primaryColor
  ctx.font = '800 54px "Space Grotesk", system-ui, sans-serif'
  ctx.fillText(code || '----', w / 2, h * 0.685 + 86)

  // Subtle decorative collector serial bars along bottom edge (purely decorative)
  ctx.save()
  ctx.fillStyle = 'rgba(92, 74, 52, 0.24)'
  const barY = h - 54
  const barWidths = [3, 2, 5, 2, 4, 2, 3, 5, 2, 3, 2, 4]
  let bx = 74
  for (const bw of barWidths) {
    ctx.fillRect(bx, barY, bw, 11)
    bx += bw + 3.5
  }
  ctx.restore()

  // Optional small client logo mark in bottom corner
  if (logoImage && logoImage.naturalWidth > 0) {
    const scale = Math.min(54 / logoImage.naturalWidth, 54 / logoImage.naturalHeight)
    const dw = logoImage.naturalWidth * scale
    const dh = logoImage.naturalHeight * scale
    ctx.drawImage(logoImage, w - 54 - dw, h - 52 - dh, dw, dh)
  }
}

interface StickerSlotMesh {
  index: number
  letter: string
  mesh: Mesh
  texture: CanvasTexture
  material: MeshStandardMaterial
  progress: number
  targetX: number
  targetY: number
  targetZ: number
  restAngleZ: number
}

export function createLetrasScene(options: LetrasSceneOptions): LetrasSceneController {
  const { canvas, container, onStatus, onError } = options
  let state: LetrasSceneState = options.initialState
  let disposed = false
  let rafId: number | null = null
  let renderer: WebGLRenderer | null = null
  let resizeObserver: ResizeObserver | null = null

  const disposableGeometries: BufferGeometry[] = []
  const disposableMaterials: Material[] = []
  const disposableTextures: CanvasTexture[] = []

  const trackGeo = <T extends BufferGeometry>(g: T): T => {
    disposableGeometries.push(g)
    return g
  }
  const trackMat = <T extends Material>(m: T): T => {
    disposableMaterials.push(m)
    return m
  }
  const trackTex = <T extends CanvasTexture>(t: T): T => {
    disposableTextures.push(t)
    return t
  }

  try {
    renderer = new WebGLRenderer({
      canvas,
      preserveDrawingBuffer: !!canvas.closest?.('[data-mobile-snapshot]'),
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    })
  } catch (err) {
    const error = err instanceof Error ? err : new Error('WebGL unavailable')
    onStatus('unavailable', error.message)
    onError(error)
    return {
      updateState: () => {},
      dispose: () => {},
    }
  }

  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.06
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFSoftShadowMap
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  const maxAnisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy?.() || 1)

  const scene = new Scene()
  const camera = new PerspectiveCamera(36, 1, 0.1, 40)
  camera.position.set(0, 1.35, 6.9)
  camera.lookAt(0, -0.08, 0)

  // Warm natural daylight studio lighting over the wooden table
  const hemi = new HemisphereLight(0xfff7e8, 0x7a5434, 1.15)
  scene.add(hemi)
  const ambient = new AmbientLight(0xfff2de, 0.34)
  scene.add(ambient)

  const sun = new DirectionalLight(0xfff3dc, 1.38)
  sun.position.set(-2.6, 5.4, 4.4)
  sun.castShadow = true
  sun.shadow.mapSize.width = 1024
  sun.shadow.mapSize.height = 1024
  sun.shadow.camera.left = -4.2
  sun.shadow.camera.right = 4.2
  sun.shadow.camera.top = 3.6
  sun.shadow.camera.bottom = -3.6
  sun.shadow.camera.near = 1
  sun.shadow.camera.far = 16
  sun.shadow.bias = -0.0004
  scene.add(sun)

  // Cool skylight rim for glossy sticker & brass corner highlights
  const rimLight = new DirectionalLight(0xd9e8ff, 0.42)
  rimLight.position.set(3.6, 3.2, -2.6)
  scene.add(rimLight)

  // Soft warm table-bounce fill
  const bounceLight = new DirectionalLight(0xffd7a3, 0.28)
  bounceLight.position.set(1.4, -2.2, 2.8)
  scene.add(bounceLight)

  // Subtle shadow catcher representing wooden table plane
  const tableShadow = new Mesh(
    trackGeo(new PlaneGeometry(14, 10)),
    trackMat(new ShadowMaterial({ opacity: 0.26 })),
  )
  tableShadow.rotation.x = -0.34
  tableShadow.position.set(0, -0.1, -0.25)
  tableShadow.receiveShadow = true
  scene.add(tableShadow)

  // Open album root group
  const albumGroup = new Group()
  albumGroup.rotation.x = -0.24
  albumGroup.position.set(0, 0.34, 0)
  scene.add(albumGroup)

  // Soft grounded ambient occlusion shadow directly beneath the hardcover album
  const albumShadowTex = trackTex(createRadialShadowTexture(256, 0.46))
  const albumContactShadow = new Mesh(
    trackGeo(new PlaneGeometry(ALBUM_W + 0.9, ALBUM_H + 0.85)),
    trackMat(
      new MeshBasicMaterial({
        map: albumShadowTex,
        transparent: true,
        depthWrite: false,
      }),
    ),
  )
  albumContactShadow.position.set(0.06, -0.08, -ALBUM_D / 2 - 0.03)
  albumGroup.add(albumContactShadow)

  // Textured leatherette hardcover boards
  const coverCanvas = drawCoverGrainCanvas(
    normalizeHexColor(state.primaryColor, DEFAULT_LETRAS_PRIMARY_COLOR),
    normalizeHexColor(state.accentColor, DEFAULT_LETRAS_ACCENT_COLOR),
  )
  const coverTexture = trackTex(new CanvasTexture(coverCanvas))
  coverTexture.colorSpace = SRGBColorSpace
  coverTexture.anisotropy = maxAnisotropy

  const coverMat = trackMat(
    new MeshStandardMaterial({
      map: coverTexture,
      roughness: 0.58,
      metalness: 0.08,
    }),
  )
  const coverMesh = new Mesh(
    trackGeo(new BoxGeometry(ALBUM_W + 0.22, ALBUM_H + 0.2, ALBUM_D)),
    coverMat,
  )
  coverMesh.castShadow = true
  coverMesh.receiveShadow = true
  albumGroup.add(coverMesh)

  // 4 brushed metallic brass corner protectors on the hardcover corners
  const goldTrimMat = trackMat(
    new MeshStandardMaterial({
      color: new Color(normalizeHexColor(state.accentColor, DEFAULT_LETRAS_ACCENT_COLOR)),
      roughness: 0.28,
      metalness: 0.74,
    }),
  )
  const cornerArmLongGeo = trackGeo(new BoxGeometry(0.28, 0.048, ALBUM_D + 0.014))
  const cornerArmShortGeo = trackGeo(new BoxGeometry(0.048, 0.28, ALBUM_D + 0.014))
  const halfCoverW = (ALBUM_W + 0.22) / 2
  const halfCoverH = (ALBUM_H + 0.2) / 2
  const cornerSigns: Array<[number, number]> = [
    [-1, 1],
    [1, 1],
    [-1, -1],
    [1, -1],
  ]
  for (const [sx, sy] of cornerSigns) {
    const hBar = new Mesh(cornerArmLongGeo, goldTrimMat)
    hBar.position.set(sx * (halfCoverW - 0.13), sy * (halfCoverH - 0.018), 0.002)
    albumGroup.add(hBar)
    const vBar = new Mesh(cornerArmShortGeo, goldTrimMat)
    vBar.position.set(sx * (halfCoverW - 0.018), sy * (halfCoverH - 0.13), 0.002)
    albumGroup.add(vBar)
  }

  // Multi-layered stepped cream page stack giving realistic physical book thickness
  const paperEdgeDarkMat = trackMat(new MeshStandardMaterial({ color: 0xe3d6bc, roughness: 0.88, metalness: 0.01 }))
  const paperEdgeLightMat = trackMat(new MeshStandardMaterial({ color: 0xefe5d1, roughness: 0.85, metalness: 0.01 }))

  const pageBlockLower = new Mesh(
    trackGeo(new BoxGeometry(ALBUM_W - 0.04, ALBUM_H - 0.06, PAGE_STACK_THICKNESS * 0.55)),
    paperEdgeDarkMat,
  )
  pageBlockLower.position.set(0, 0, ALBUM_D / 2 + PAGE_STACK_THICKNESS * 0.24)
  pageBlockLower.castShadow = true
  pageBlockLower.receiveShadow = true
  albumGroup.add(pageBlockLower)

  const pageBlockUpper = new Mesh(
    trackGeo(new BoxGeometry(ALBUM_W - 0.11, ALBUM_H - 0.11, PAGE_STACK_THICKNESS * 0.52)),
    paperEdgeLightMat,
  )
  pageBlockUpper.position.set(0, 0, ALBUM_D / 2 + PAGE_STACK_THICKNESS * 0.68)
  pageBlockUpper.receiveShadow = true
  albumGroup.add(pageBlockUpper)

  // Woven bookbinding endbands at top and bottom of the center spine
  const endbandGeo = trackGeo(new BoxGeometry(0.14, 0.055, PAGE_STACK_THICKNESS + 0.02))
  const topEndband = new Mesh(endbandGeo, goldTrimMat)
  topEndband.position.set(0, (ALBUM_H - 0.08) / 2, ALBUM_D / 2 + PAGE_STACK_THICKNESS * 0.45)
  albumGroup.add(topEndband)
  const bottomEndband = new Mesh(endbandGeo, goldTrimMat)
  bottomEndband.position.set(0, -(ALBUM_H - 0.08) / 2, ALBUM_D / 2 + PAGE_STACK_THICKNESS * 0.45)
  albumGroup.add(bottomEndband)

  // Satin bookmark ribbon emerging gently from the bottom spine
  const ribbonMat = trackMat(
    new MeshStandardMaterial({
      color: new Color(normalizeHexColor(state.accentColor, DEFAULT_LETRAS_ACCENT_COLOR)),
      roughness: 0.36,
      metalness: 0.22,
    }),
  )
  const ribbonMesh = new Mesh(trackGeo(new BoxGeometry(0.11, 0.46, 0.008)), ribbonMat)
  ribbonMesh.position.set(0.06, -ALBUM_H / 2 - 0.18, ALBUM_D / 2 + 0.015)
  ribbonMesh.rotation.z = 0.18
  ribbonMesh.castShadow = true
  albumGroup.add(ribbonMesh)

  // Top surface Z where pages and stuck stickers sit cleanly
  const pageSurfaceZ = ALBUM_D / 2 + PAGE_STACK_THICKNESS * 0.96

  // Cream open pages canvas texture
  const pagesCanvas = document.createElement('canvas')
  pagesCanvas.width = PAGE_CANVAS_W
  pagesCanvas.height = PAGE_CANVAS_H
  const pagesTexture = trackTex(new CanvasTexture(pagesCanvas))
  pagesTexture.colorSpace = SRGBColorSpace
  pagesTexture.minFilter = LinearFilter
  pagesTexture.magFilter = LinearFilter
  pagesTexture.anisotropy = maxAnisotropy

  const pagesMesh = new Mesh(
    trackGeo(new PlaneGeometry(ALBUM_W - 0.16, ALBUM_H - 0.16)),
    trackMat(
      new MeshStandardMaterial({
        map: pagesTexture,
        roughness: 0.84,
        metalness: 0.02,
      }),
    ),
  )
  pagesMesh.position.z = pageSurfaceZ
  pagesMesh.receiveShadow = true
  albumGroup.add(pagesMesh)

  // Dynamic stuck stickers group on top of album pages
  const stickersGroup = new Group()
  albumGroup.add(stickersGroup)
  const activeStickers = new Map<number, StickerSlotMesh>()
  const stickerBaseGeo = trackGeo(new BoxGeometry(1, 1, 0.02))
  const stickerSideMat = trackMat(new MeshStandardMaterial({ color: 0xfaf5e8, roughness: 0.44, metalness: 0.04 }))

  // Player's own un-stuck sticker back floating in lower foreground
  const ownStickerCanvas = document.createElement('canvas')
  ownStickerCanvas.width = 480
  ownStickerCanvas.height = 640
  const ownStickerTexture = trackTex(new CanvasTexture(ownStickerCanvas))
  ownStickerTexture.colorSpace = SRGBColorSpace
  ownStickerTexture.minFilter = LinearFilter
  ownStickerTexture.magFilter = LinearFilter
  ownStickerTexture.anisotropy = maxAnisotropy

  const ownStickerFaceMat = trackMat(
    new MeshStandardMaterial({
      map: ownStickerTexture,
      roughness: 0.52,
      metalness: 0.05,
    }),
  )
  const ownStickerEdgeMat = trackMat(new MeshStandardMaterial({ color: 0xf4ebda, roughness: 0.58 }))
  const ownStickerMesh = new Mesh(
    trackGeo(new BoxGeometry(1.06, 1.4, 0.028)),
    [
      ownStickerEdgeMat,
      ownStickerEdgeMat,
      ownStickerEdgeMat,
      ownStickerEdgeMat,
      ownStickerFaceMat,
      ownStickerEdgeMat,
    ],
  )
  ownStickerMesh.castShadow = true
  ownStickerMesh.visible = false
  scene.add(ownStickerMesh)

  // Subtle peeled backing corner detail on top-right of player's own sticker
  const peelCornerMat = trackMat(
    new MeshStandardMaterial({
      color: 0xfffcf4,
      roughness: 0.42,
      metalness: 0.05,
    }),
  )
  const peelCorner = new Mesh(trackGeo(new BoxGeometry(0.18, 0.18, 0.008)), peelCornerMat)
  peelCorner.position.set(0.41, 0.58, 0.022)
  peelCorner.rotation.set(-0.22, -0.26, -0.18)
  ownStickerMesh.add(peelCorner)

  // Soft realistic radial drop shadow beneath the floating sticker
  const ownShadowTex = trackTex(createRadialShadowTexture(192, 0.36))
  const ownHalo = new Mesh(
    trackGeo(new PlaneGeometry(1.5, 1.88)),
    trackMat(
      new MeshBasicMaterial({
        map: ownShadowTex,
        transparent: true,
        depthWrite: false,
      }),
    ),
  )
  ownHalo.position.set(0.05, -0.08, -0.06)
  ownStickerMesh.add(ownHalo)

  // CORS-safe logo loader
  let logoUrlLoaded: string | null = null
  let logoImage: HTMLImageElement | null = null
  let pagesSignature = ''
  let ownSignature = ''
  let coverSignature = ''
  let currentLayouts: SlotLayout[] = []

  function loadLogoIfNeeded(url: string | null) {
    if (url === logoUrlLoaded) return
    logoUrlLoaded = url
    logoImage = null
    if (!url) {
      refreshVisuals(true)
      return
    }
    const img = new Image()
    const snapshot = canvas.closest?.('[data-mobile-snapshot]')
    if (snapshot) canvas.dataset.logoStatus = 'loading'
    img.crossOrigin = 'anonymous'
    img.decoding = 'async'
    img.onload = () => {
      if (disposed || logoUrlLoaded !== url) return
      logoImage = img
      refreshVisuals(true)
      if (snapshot) canvas.dataset.logoStatus = 'ready'
    }
    img.onerror = () => {
      if (disposed || logoUrlLoaded !== url) return
      logoImage = null
      refreshVisuals(true)
      if (snapshot) canvas.dataset.logoStatus = 'error'
    }
    img.src = url
  }

  function clearStuckSticker(index: number) {
    const entry = activeStickers.get(index)
    if (!entry) return
    stickersGroup.remove(entry.mesh)
    entry.texture.dispose()
    entry.material.dispose()
    activeStickers.delete(index)
  }

  const art = createSceneAssets(options.assets)
  const surfaces: Partial<Record<string, HTMLImageElement>> = {}
  for (const slot of ['cover', 'pages', 'sticker', 'back']) {
    art.image(slot, image => { surfaces[slot] = image; refreshVisuals(true) })
  }

  function syncStickers(primary: string, accent: string) {
    const slots = state.play.slots
    for (const key of Array.from(activeStickers.keys())) {
      if (key >= slots.length || !slots[key]) {
        clearStuckSticker(key)
      }
    }

    for (let i = 0; i < currentLayouts.length; i += 1) {
      const letter = slots[i]
      if (!letter) continue
      const layout = currentLayouts[i]
      const existing = activeStickers.get(i)
      if (existing && existing.letter === letter) {
        existing.targetX = layout.x3d
        existing.targetY = layout.y3d
        existing.mesh.scale.set(layout.w3d * 0.96, layout.h3d * 0.96, 1)
        continue
      }
      if (existing) clearStuckSticker(i)

      const stickerCanvas = drawStuckStickerCanvas(letter, primary, accent, surfaces.sticker)
      const tex = new CanvasTexture(stickerCanvas)
      tex.colorSpace = SRGBColorSpace
      tex.minFilter = LinearFilter
      tex.magFilter = LinearFilter
      tex.anisotropy = maxAnisotropy
      const faceMat = new MeshStandardMaterial({
        map: tex,
        roughness: 0.22,
        metalness: 0.14,
      })
      const mesh = new Mesh(stickerBaseGeo, [
        stickerSideMat,
        stickerSideMat,
        stickerSideMat,
        stickerSideMat,
        faceMat,
        stickerSideMat,
      ])
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.scale.set(layout.w3d * 0.96, layout.h3d * 0.96, 1)
      const targetZ = pageSurfaceZ + 0.016
      const startProgress = state.reducedMotion ? 1 : 0
      // Deterministic tiny hand-stuck tilt (~±0.85 deg) for natural physical charm
      const restAngleZ = (((i * 37) % 11) - 5) * 0.003
      mesh.position.set(layout.x3d, layout.y3d, targetZ)
      mesh.rotation.z = restAngleZ
      stickersGroup.add(mesh)

      activeStickers.set(i, {
        index: i,
        letter,
        mesh,
        texture: tex,
        material: faceMat,
        progress: startProgress,
        targetX: layout.x3d,
        targetY: layout.y3d,
        targetZ,
        restAngleZ,
      })
    }
  }

  function refreshVisuals(force = false) {
    const word = normalizeObjectiveWord(state.objectiveWord)
    const primary = normalizeHexColor(state.primaryColor, DEFAULT_LETRAS_PRIMARY_COLOR)
    const accent = normalizeHexColor(state.accentColor, DEFAULT_LETRAS_ACCENT_COLOR)

    const nextCoverSig = `${primary}|${accent}`
    if (force || coverSignature !== nextCoverSig) {
      coverSignature = nextCoverSig
      const nextCover = drawCoverGrainCanvas(primary, accent, surfaces.cover)
      const cCtx = coverCanvas.getContext('2d')
      if (cCtx) {
        cCtx.clearRect(0, 0, coverCanvas.width, coverCanvas.height)
        cCtx.drawImage(nextCover, 0, 0)
        coverTexture.needsUpdate = true
      }
      goldTrimMat.color.set(accent)
      ribbonMat.color.set(accent)
    }

    const nextPageSig = `${word}|${primary}|${accent}|${logoImage ? 'logo' : 'none'}|${state.labels.albumSubtitle}`
    if (force || pagesSignature !== nextPageSig) {
      pagesSignature = nextPageSig
      currentLayouts = computeSlotLayouts(word.length)
      drawAlbumPages(
        pagesCanvas,
        word,
        primary,
        accent,
        currentLayouts,
        logoImage,
        state.labels.albumSubtitle,
        surfaces.pages,
      )
      pagesTexture.needsUpdate = true
      // Rebuild sticker textures if colors changed
      if (force) {
        for (const k of Array.from(activeStickers.keys())) clearStuckSticker(k)
      }
    }

    syncStickers(primary, accent)

    const showOwn =
      Boolean(state.ownLetter)
      && !state.play.ownStickerStuck
      && state.play.phase !== 'finished'
    ownStickerMesh.visible = showOwn

    if (showOwn && state.ownLetter) {
      const nextOwnSig = `${state.ownLetter}|${state.ownCode || ''}|${primary}|${accent}|${logoImage ? 'logo' : 'none'}|${state.labels.yourStickerLabel}|${state.labels.codeLabel}`
      if (force || ownSignature !== nextOwnSig) {
        ownSignature = nextOwnSig
        drawOwnStickerBack(
          ownStickerCanvas,
          state.ownLetter,
          state.ownCode || '',
          primary,
          accent,
          logoImage,
          state.labels,
          surfaces.back,
        )
        ownStickerTexture.needsUpdate = true
      }
    }
  }

  let viewportW = 1
  let viewportH = 1

  function resize() {
    if (disposed || !renderer) return
    const rect = container.getBoundingClientRect()
    viewportW = Math.max(1, Math.round(rect.width))
    viewportH = Math.max(1, Math.round(rect.height))
    renderer.setSize(viewportW, viewportH, false)
    const aspect = viewportW / viewportH
    camera.aspect = aspect

    // Responsive framing so album + foreground sticker stay crisp above the dock on mobile & web preview
    if (aspect < 0.92) {
      camera.fov = aspect < 0.72 ? 45 : 42
      camera.position.set(0, 1.08, aspect < 0.72 ? 8.85 : 8.2)
      albumGroup.position.set(0, 1.08, -0.1)
      albumGroup.scale.setScalar(aspect < 0.72 ? 0.88 : 0.91)
    } else if (aspect < 1.2) {
      camera.fov = 39
      camera.position.set(0, 1.15, 7.2)
      albumGroup.position.set(0, 0.62, 0)
      albumGroup.scale.setScalar(0.96)
    } else {
      camera.fov = 35
      camera.position.set(0, 1.25, 6.45)
      albumGroup.position.set(0, 0.36, 0)
      albumGroup.scale.setScalar(1.02)
    }
    camera.lookAt(0, aspect < 0.92 ? 0.16 : 0.04, 0)
    camera.updateProjectionMatrix()
  }

  const onContextLost = (event: Event) => {
    event.preventDefault()
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId)
      rafId = null
    }
    onStatus('lost', 'webglcontextlost')
  }
  canvas.addEventListener('webglcontextlost', onContextLost, false)

  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => resize())
    resizeObserver.observe(container)
  }
  window.addEventListener('resize', resize)

  loadLogoIfNeeded(state.clientLogoUrl)
  refreshVisuals(true)
  resize()

  let lastTime = performance.now()
  let elapsed = 0

  function animate(now: number) {
    if (disposed || !renderer) return
    rafId = window.requestAnimationFrame(animate)
    if (state.tabHidden) {
      lastTime = now
      return
    }
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000))
    lastTime = now
    elapsed += dt

    // Subtle idle table breathing on the album so foil & glossy highlights gently shimmer
    if (!state.reducedMotion) {
      albumGroup.rotation.y = Math.sin(elapsed * 0.45) * 0.032
      albumGroup.rotation.x = -0.24 + Math.cos(elapsed * 0.35) * 0.012
    } else {
      albumGroup.rotation.y = 0
      albumGroup.rotation.x = -0.24
    }

    // Animate newly stuck stickers arcing smoothly onto album slots with a tactile press-down settle
    for (const sticker of activeStickers.values()) {
      if (sticker.progress < 1) {
        sticker.progress = state.reducedMotion ? 1 : Math.min(1, sticker.progress + dt * 2.8)
        const t = sticker.progress
        const easeOut = 1 - Math.pow(1 - t, 3)
        const lift = Math.sin(t * Math.PI) * 0.68
        const startOffsetX = 0.6 * (1 - easeOut)
        const startOffsetY = -0.82 * (1 - easeOut)
        sticker.mesh.position.set(
          sticker.targetX + startOffsetX,
          sticker.targetY + startOffsetY,
          sticker.targetZ + lift,
        )
        sticker.mesh.rotation.z = sticker.restAngleZ + (1 - easeOut) * 0.3
        sticker.mesh.rotation.x = (1 - easeOut) * -0.26
        // Subtle specular flash as sticker presses down
        const settleFlash = t > 0.72 ? Math.sin(((t - 0.72) / 0.28) * Math.PI) * 0.14 : 0
        sticker.material.roughness = Math.max(0.14, 0.22 - settleFlash)
      } else {
        sticker.mesh.position.set(sticker.targetX, sticker.targetY, sticker.targetZ)
        sticker.mesh.rotation.set(0, 0, sticker.restAngleZ)
        sticker.material.roughness = 0.22
      }
    }

    // Position the player's own football sticker back in the foreground, cleanly clear of the bottom dock
    if (ownStickerMesh.visible) {
      const aspect = viewportW / Math.max(1, viewportH)
      const isPortraitFrame = aspect < 0.92
      const baseX = isPortraitFrame ? 0 : 1.72
      const baseY = isPortraitFrame ? -0.38 : -0.64
      const baseZ = isPortraitFrame ? 1.55 : 1.38
      const bob = state.reducedMotion ? 0 : Math.sin(elapsed * 1.5) * 0.04
      const tiltY = state.reducedMotion ? -0.06 : Math.sin(elapsed * 0.85) * 0.1 - 0.05
      ownStickerMesh.position.set(baseX, baseY + bob, baseZ)
      ownStickerMesh.rotation.set(-0.11, tiltY, isPortraitFrame ? -0.035 : -0.07)
      const ownScale = isPortraitFrame ? (aspect < 0.72 ? 0.82 : 0.79) : 0.96
      ownStickerMesh.scale.setScalar(ownScale)
    }

    renderer.render(scene, camera)
  }

  onStatus('ready')
  rafId = window.requestAnimationFrame(animate)

  return {
    updateState(next: LetrasSceneState) {
      if (disposed) return
      state = next
      loadLogoIfNeeded(next.clientLogoUrl)
      refreshVisuals(false)
    },
    dispose() {
      art.dispose()
      if (disposed) return
      disposed = true
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
        rafId = null
      }
      canvas.removeEventListener('webglcontextlost', onContextLost, false)
      window.removeEventListener('resize', resize)
      resizeObserver?.disconnect()
      resizeObserver = null
      for (const k of Array.from(activeStickers.keys())) {
        clearStuckSticker(k)
      }
      for (const tex of disposableTextures) tex.dispose()
      for (const mat of disposableMaterials) mat.dispose()
      for (const geo of disposableGeometries) geo.dispose()
      renderer?.dispose()
      renderer = null
    },
  }
}
