import {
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
const ALBUM_D = 0.08
const PAGE_CANVAS_W = 1024
const PAGE_CANVAS_H = 716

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
  const areaLeft = 56
  const areaRight = PAGE_CANVAS_W - 56
  const areaTop = 196
  const areaBottom = PAGE_CANVAS_H - 46
  const areaW = areaRight - areaLeft
  const areaH = areaBottom - areaTop
  const gapX = safeCount > 20 ? 10 : 16
  const gapY = safeCount > 20 ? 10 : 16

  const maxCellW = (areaW - gapX * (cols - 1)) / cols
  const maxCellH = (areaH - gapY * (rows - 1)) / rows
  // Football sticker aspect ratio ~0.76 (width / height)
  let cellW = Math.min(maxCellW, maxCellH * 0.78)
  let cellH = cellW / 0.78
  if (cellH > maxCellH) {
    cellH = maxCellH
    cellW = cellH * 0.78
  }
  cellW = Math.min(cellW, 134)
  cellH = Math.min(cellH, 172)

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
) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = canvas.width
  const h = canvas.height

  // Warm cream matte album pages
  ctx.fillStyle = '#F7F1E3'
  ctx.fillRect(0, 0, w, h)

  // Subtle paper vignette & warm corner shading
  const pageGrad = ctx.createLinearGradient(0, 0, w, 0)
  pageGrad.addColorStop(0, 'rgba(130, 98, 62, 0.10)')
  pageGrad.addColorStop(0.06, 'rgba(255, 252, 244, 0)')
  pageGrad.addColorStop(0.46, 'rgba(255, 252, 244, 0)')
  pageGrad.addColorStop(0.5, 'rgba(92, 66, 38, 0.20)')
  pageGrad.addColorStop(0.54, 'rgba(255, 252, 244, 0)')
  pageGrad.addColorStop(0.94, 'rgba(255, 252, 244, 0)')
  pageGrad.addColorStop(1, 'rgba(130, 98, 62, 0.12)')
  ctx.fillStyle = pageGrad
  ctx.fillRect(0, 0, w, h)

  // Subtle stadium pitch line watermark across pages
  ctx.save()
  ctx.strokeStyle = 'rgba(30, 62, 48, 0.06)'
  ctx.lineWidth = 3
  ctx.strokeRect(28, 26, w - 56, h - 52)
  ctx.beginPath()
  ctx.moveTo(w / 2, 26)
  ctx.lineTo(w / 2, h - 26)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(w / 2, h * 0.56, 78, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()

  // Top header ribbon with client primary & accent colors
  roundedRectPath(ctx, 42, 34, w - 84, 134, 22)
  ctx.fillStyle = primaryColor
  ctx.fill()
  ctx.lineWidth = 4
  ctx.strokeStyle = accentColor
  ctx.stroke()

  // Subtle diagonal sport sheen on header
  ctx.save()
  roundedRectPath(ctx, 42, 34, w - 84, 134, 22)
  ctx.clip()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)'
  ctx.beginPath()
  ctx.moveTo(w * 0.62, 34)
  ctx.lineTo(w * 0.86, 34)
  ctx.lineTo(w * 0.72, 168)
  ctx.lineTo(w * 0.48, 168)
  ctx.closePath()
  ctx.fill()
  ctx.restore()

  // Client logo badge inside header (top-left) if available
  const hasLogo = Boolean(logoImage && logoImage.naturalWidth > 0)
  if (hasLogo && logoImage) {
    ctx.save()
    roundedRectPath(ctx, 62, 54, 92, 92, 16)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)'
    ctx.fill()
    const scale = Math.min(76 / logoImage.naturalWidth, 76 / logoImage.naturalHeight)
    const dw = logoImage.naturalWidth * scale
    const dh = logoImage.naturalHeight * scale
    ctx.drawImage(logoImage, 62 + (92 - dw) / 2, 54 + (92 - dh) / 2, dw, dh)
    ctx.restore()
  }

  // Objective word in large bold letters at top of album
  const textLeft = hasLogo ? 172 : 68
  const textRight = w - 68
  const availW = textRight - textLeft
  const centerX = textLeft + availW / 2

  ctx.save()
  ctx.fillStyle = 'rgba(255, 250, 236, 0.82)'
  ctx.font = '700 18px "Space Grotesk", system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(subtitle.toUpperCase(), centerX, 60)

  let fontSize = word.length <= 8 ? 64 : word.length <= 14 ? 50 : word.length <= 24 ? 36 : 26
  ctx.font = `800 ${fontSize}px "Space Grotesk", system-ui, sans-serif`
  while (ctx.measureText(word).width > availW - 12 && fontSize > 18) {
    fontSize -= 2
    ctx.font = `800 ${fontSize}px "Space Grotesk", system-ui, sans-serif`
  }
  ctx.fillStyle = '#FFFDF8'
  ctx.shadowColor = 'rgba(0, 0, 0, 0.25)'
  ctx.shadowBlur = 6
  ctx.shadowOffsetY = 2
  ctx.fillText(word, centerX, 118)
  ctx.restore()

  // Sticker slots on the album pages
  for (const slot of layouts) {
    const x = slot.cx - slot.w / 2
    const y = slot.cy - slot.h / 2
    ctx.save()
    roundedRectPath(ctx, x, y, slot.w, slot.h, Math.max(8, slot.w * 0.1))
    ctx.fillStyle = 'rgba(232, 223, 204, 0.72)'
    ctx.fill()
    ctx.setLineDash([6, 5])
    ctx.lineWidth = 2.5
    ctx.strokeStyle = 'rgba(84, 65, 44, 0.42)'
    ctx.stroke()
    ctx.setLineDash([])

    // Slot index number watermark inside empty box
    const badgeFont = Math.max(12, Math.min(22, Math.round(slot.w * 0.24)))
    ctx.fillStyle = 'rgba(84, 65, 44, 0.44)'
    ctx.font = `700 ${badgeFont}px "Space Grotesk", system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(`#${slot.index + 1}`, slot.cx, slot.cy)
    ctx.restore()
  }

  // Spine stitching accents down the center
  ctx.save()
  ctx.strokeStyle = 'rgba(72, 50, 28, 0.28)'
  ctx.lineWidth = 2
  ctx.setLineDash([12, 16])
  ctx.beginPath()
  ctx.moveTo(w / 2, 182)
  ctx.lineTo(w / 2, h - 32)
  ctx.stroke()
  ctx.restore()
}

/** Draw a stuck sticker face: ONLY the letter (never player names or codes). */
function drawStuckStickerCanvas(
  letter: string,
  primaryColor: string,
  accentColor: string,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 328
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas

  // Glossy white sticker margin
  ctx.fillStyle = '#FFFDF9'
  ctx.fillRect(0, 0, 256, 328)

  // Inner metallic/accent border
  roundedRectPath(ctx, 14, 14, 228, 300, 18)
  ctx.fillStyle = primaryColor
  ctx.fill()
  ctx.lineWidth = 6
  ctx.strokeStyle = accentColor
  ctx.stroke()

  // Sport geometric stripes inside sticker
  ctx.save()
  roundedRectPath(ctx, 14, 14, 228, 300, 18)
  ctx.clip()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.10)'
  ctx.beginPath()
  ctx.moveTo(-20, 90)
  ctx.lineTo(276, 30)
  ctx.lineTo(276, 98)
  ctx.lineTo(-20, 158)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = 'rgba(0, 0, 0, 0.10)'
  ctx.beginPath()
  ctx.arc(128, 164, 88, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // Subtle inner cream diamond / crest behind letter
  roundedRectPath(ctx, 36, 52, 184, 224, 20)
  ctx.fillStyle = '#FAF6EB'
  ctx.fill()
  ctx.lineWidth = 3
  ctx.strokeStyle = accentColor
  ctx.stroke()

  // ONLY the bold letter
  ctx.fillStyle = '#18261E'
  ctx.font = '800 148px "Space Grotesk", system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(letter.slice(0, 1).toUpperCase(), 128, 172)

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
) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = canvas.width
  const h = canvas.height

  // Matte cream cardstock backing
  ctx.fillStyle = '#F6F0E1'
  ctx.fillRect(0, 0, w, h)

  // Outer football sticker back double border
  roundedRectPath(ctx, 18, 18, w - 36, h - 36, 26)
  ctx.fillStyle = '#FBF7EC'
  ctx.fill()
  ctx.lineWidth = 6
  ctx.strokeStyle = primaryColor
  ctx.stroke()

  roundedRectPath(ctx, 30, 30, w - 60, h - 60, 18)
  ctx.lineWidth = 2.5
  ctx.strokeStyle = accentColor
  ctx.stroke()

  // Subtle diagonal peel-line texture (classic sticker back feel, 100% original)
  ctx.save()
  ctx.strokeStyle = 'rgba(110, 92, 68, 0.14)'
  ctx.lineWidth = 2
  ctx.setLineDash([8, 8])
  ctx.beginPath()
  ctx.moveTo(30, h * 0.64)
  ctx.lineTo(w - 30, h * 0.64)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.restore()

  // Top header pill with football crest icon
  roundedRectPath(ctx, 56, 48, w - 112, 46, 23)
  ctx.fillStyle = primaryColor
  ctx.fill()
  ctx.fillStyle = '#FFFDF7'
  ctx.font = '700 20px "Space Grotesk", system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(labels.yourStickerLabel.toUpperCase(), w / 2, 71)

  // Original football pentagon badge motif behind the letter
  ctx.save()
  ctx.translate(w / 2, 234)
  ctx.beginPath()
  ctx.arc(0, 0, 104, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(27, 127, 92, 0.08)'
  ctx.fill()
  ctx.lineWidth = 3
  ctx.strokeStyle = accentColor
  ctx.stroke()

  // Subtle pentagon lines
  ctx.beginPath()
  for (let i = 0; i < 5; i += 1) {
    const angle = (Math.PI * 2 * i) / 5 - Math.PI / 2
    const px = Math.cos(angle) * 76
    const py = Math.sin(angle) * 76
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
  ctx.strokeStyle = 'rgba(27, 127, 92, 0.16)'
  ctx.lineWidth = 2.5
  ctx.stroke()
  ctx.restore()

  // Big bold assigned letter
  ctx.fillStyle = '#18241D'
  ctx.font = '800 162px "Space Grotesk", system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(letter.slice(0, 1).toUpperCase(), w / 2, 240)

  // Lower 4-digit code box
  roundedRectPath(ctx, 56, h * 0.69, w - 112, 102, 18)
  ctx.fillStyle = '#FFFFFF'
  ctx.fill()
  ctx.lineWidth = 3
  ctx.strokeStyle = primaryColor
  ctx.stroke()

  ctx.fillStyle = '#6A5B47'
  ctx.font = '700 18px "Space Grotesk", system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(labels.codeLabel.toUpperCase(), w / 2, h * 0.69 + 28)

  ctx.fillStyle = primaryColor
  ctx.font = '800 44px "Space Grotesk", system-ui, sans-serif'
  ctx.fillText(code || '----', w / 2, h * 0.69 + 70)

  // Optional small client logo mark in bottom corner
  if (logoImage && logoImage.naturalWidth > 0) {
    const scale = Math.min(44 / logoImage.naturalWidth, 44 / logoImage.naturalHeight)
    const dw = logoImage.naturalWidth * scale
    const dh = logoImage.naturalHeight * scale
    ctx.drawImage(logoImage, w - 44 - dw, h - 42 - dh, dw, dh)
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
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFSoftShadowMap
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))

  const scene = new Scene()
  const camera = new PerspectiveCamera(36, 1, 0.1, 40)
  camera.position.set(0, 1.35, 6.9)
  camera.lookAt(0, -0.08, 0)

  // Warm natural daylight lighting over the wooden table
  const hemi = new HemisphereLight(0xfff6e5, 0x8b6240, 1.25)
  scene.add(hemi)
  const ambient = new AmbientLight(0xfff1dc, 0.42)
  scene.add(ambient)
  const sun = new DirectionalLight(0xfff4df, 1.25)
  sun.position.set(-2.6, 5.4, 4.4)
  sun.castShadow = true
  sun.shadow.mapSize.width = 1024
  sun.shadow.mapSize.height = 1024
  sun.shadow.bias = -0.0005
  scene.add(sun)

  // Subtle shadow catcher representing wooden table plane
  const tableShadow = new Mesh(
    trackGeo(new PlaneGeometry(14, 10)),
    trackMat(new ShadowMaterial({ opacity: 0.24 })),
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

  const coverMat = trackMat(
    new MeshStandardMaterial({
      color: new Color(normalizeHexColor(state.primaryColor, DEFAULT_LETRAS_PRIMARY_COLOR)),
      roughness: 0.62,
      metalness: 0.08,
    }),
  )
  const coverMesh = new Mesh(trackGeo(new BoxGeometry(ALBUM_W + 0.14, ALBUM_H + 0.14, ALBUM_D)), coverMat)
  coverMesh.castShadow = true
  coverMesh.receiveShadow = true
  albumGroup.add(coverMesh)

  // Cream open pages canvas texture
  const pagesCanvas = document.createElement('canvas')
  pagesCanvas.width = PAGE_CANVAS_W
  pagesCanvas.height = PAGE_CANVAS_H
  const pagesTexture = trackTex(new CanvasTexture(pagesCanvas))
  pagesTexture.colorSpace = SRGBColorSpace
  pagesTexture.minFilter = LinearFilter
  pagesTexture.magFilter = LinearFilter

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
  pagesMesh.position.z = ALBUM_D / 2 + 0.008
  pagesMesh.receiveShadow = true
  albumGroup.add(pagesMesh)

  // Dynamic stuck stickers group on top of album pages
  const stickersGroup = new Group()
  albumGroup.add(stickersGroup)
  const activeStickers = new Map<number, StickerSlotMesh>()
  const stickerBaseGeo = trackGeo(new BoxGeometry(1, 1, 0.018))
  const stickerSideMat = trackMat(new MeshStandardMaterial({ color: 0xf7f2e6, roughness: 0.5 }))

  // Player's own un-stuck sticker back floating in lower foreground
  const ownStickerCanvas = document.createElement('canvas')
  ownStickerCanvas.width = 384
  ownStickerCanvas.height = 512
  const ownStickerTexture = trackTex(new CanvasTexture(ownStickerCanvas))
  ownStickerTexture.colorSpace = SRGBColorSpace
  ownStickerTexture.minFilter = LinearFilter
  ownStickerTexture.magFilter = LinearFilter

  const ownStickerFaceMat = trackMat(
    new MeshStandardMaterial({
      map: ownStickerTexture,
      roughness: 0.55,
      metalness: 0.04,
    }),
  )
  const ownStickerEdgeMat = trackMat(new MeshStandardMaterial({ color: 0xf2e9d6, roughness: 0.6 }))
  const ownStickerMesh = new Mesh(
    trackGeo(new BoxGeometry(1.12, 1.48, 0.028)),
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

  // Optional subtle glow plane under own sticker
  const ownHalo = new Mesh(
    trackGeo(new PlaneGeometry(1.24, 1.6)),
    trackMat(new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.12 })),
  )
  ownHalo.position.z = -0.02
  ownStickerMesh.add(ownHalo)

  // CORS-safe logo loader
  let logoUrlLoaded: string | null = null
  let logoImage: HTMLImageElement | null = null
  let pagesSignature = ''
  let ownSignature = ''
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
    img.crossOrigin = 'anonymous'
    img.decoding = 'async'
    img.onload = () => {
      if (disposed || logoUrlLoaded !== url) return
      logoImage = img
      refreshVisuals(true)
    }
    img.onerror = () => {
      if (disposed || logoUrlLoaded !== url) return
      logoImage = null
      refreshVisuals(true)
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

      const stickerCanvas = drawStuckStickerCanvas(letter, primary, accent)
      const tex = new CanvasTexture(stickerCanvas)
      tex.colorSpace = SRGBColorSpace
      tex.minFilter = LinearFilter
      tex.magFilter = LinearFilter
      const faceMat = new MeshStandardMaterial({
        map: tex,
        roughness: 0.34,
        metalness: 0.06,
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
      const targetZ = ALBUM_D / 2 + 0.022
      const startProgress = state.reducedMotion ? 1 : 0
      mesh.position.set(layout.x3d, layout.y3d, targetZ)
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
      })
    }
  }

  function refreshVisuals(force = false) {
    const word = normalizeObjectiveWord(state.objectiveWord)
    const primary = normalizeHexColor(state.primaryColor, DEFAULT_LETRAS_PRIMARY_COLOR)
    const accent = normalizeHexColor(state.accentColor, DEFAULT_LETRAS_ACCENT_COLOR)
    coverMat.color.set(primary)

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

    // Responsive framing so album + foreground sticker stay crisp on portrait mobile & desktop
    if (aspect < 0.78) {
      camera.fov = 44
      camera.position.set(0, 1.05, 8.2)
      albumGroup.position.set(0, 0.92, -0.1)
      albumGroup.scale.setScalar(0.92)
    } else if (aspect < 1.15) {
      camera.fov = 40
      camera.position.set(0, 1.15, 7.1)
      albumGroup.position.set(0, 0.56, 0)
      albumGroup.scale.setScalar(0.98)
    } else {
      camera.fov = 35
      camera.position.set(0, 1.25, 6.45)
      albumGroup.position.set(0, 0.36, 0)
      albumGroup.scale.setScalar(1.02)
    }
    camera.lookAt(0, aspect < 0.78 ? 0.12 : 0.04, 0)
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

    // Subtle idle table breathing on the album
    if (!state.reducedMotion) {
      albumGroup.rotation.y = Math.sin(elapsed * 0.45) * 0.025
    } else {
      albumGroup.rotation.y = 0
    }

    // Animate newly stuck stickers snapping down onto album slots
    for (const sticker of activeStickers.values()) {
      if (sticker.progress < 1) {
        sticker.progress = state.reducedMotion ? 1 : Math.min(1, sticker.progress + dt * 3.1)
        const t = sticker.progress
        const easeOut = 1 - Math.pow(1 - t, 3)
        const lift = Math.sin(t * Math.PI) * 0.62
        const startOffsetX = 0.65 * (1 - easeOut)
        const startOffsetY = -0.85 * (1 - easeOut)
        sticker.mesh.position.set(
          sticker.targetX + startOffsetX,
          sticker.targetY + startOffsetY,
          sticker.targetZ + lift,
        )
        sticker.mesh.rotation.z = (1 - easeOut) * 0.28
        sticker.mesh.rotation.x = (1 - easeOut) * -0.22
      } else {
        sticker.mesh.position.set(sticker.targetX, sticker.targetY, sticker.targetZ)
        sticker.mesh.rotation.set(0, 0, 0)
      }
    }

    // Position the player's own football sticker back in the foreground
    if (ownStickerMesh.visible) {
      const aspect = viewportW / Math.max(1, viewportH)
      const baseX = aspect < 0.78 ? 0 : 1.72
      const baseY = aspect < 0.78 ? -0.96 : -0.68
      const baseZ = aspect < 0.78 ? 1.55 : 1.38
      const bob = state.reducedMotion ? 0 : Math.sin(elapsed * 1.6) * 0.045
      const tiltY = state.reducedMotion ? -0.06 : Math.sin(elapsed * 0.9) * 0.09 - 0.06
      ownStickerMesh.position.set(baseX, baseY + bob, baseZ)
      ownStickerMesh.rotation.set(-0.12, tiltY, aspect < 0.78 ? -0.03 : -0.07)
      const ownScale = aspect < 0.78 ? 0.92 : 0.96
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
