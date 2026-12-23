import {
  ACESFilmicToneMapping,
  AmbientLight,
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
  WebGLRenderer,
} from 'three'
import type { BufferGeometry, Material, Texture } from 'three'
import { createSceneAssets } from '../sceneAssets'
import type { DefaultAssetSource } from '../defaultAssetSource'
import type { VisualAssets } from '../visualScenario'

export interface ImpostorSceneState {
  isOpen: boolean
  interactive: boolean
  isMyTurn: boolean
  isVoting: boolean
  isFinished: boolean
  reducedMotion: boolean
  paused: boolean
  tabHidden: boolean
  /** Static non-sensitive dossier cover label (e.g. "EXPEDIENTE" / "DOSSIER"). Never holds word or role. */
  coverLabel: string
  /** Static non-sensitive case ref (e.g. "RONDA 1" / "SALA"). Never holds word or role. */
  roundBadge: string
}

export interface ImpostorSceneOptions {
  assets?: VisualAssets
  canvas: HTMLCanvasElement
  container: HTMLElement
  initialState: ImpostorSceneState
  onFolderTap: () => void
  onStatus: (status: 'ready' | 'lost' | 'unavailable', reason?: string) => void
  onError: (error: Error) => void
}

export interface ImpostorSceneController {
  updateState(next: ImpostorSceneState): void
  dispose(): void
}

const COVER_CANVAS_W = 768
const COVER_CANVAS_H = 1020
const INNER_FLAP_CANVAS_W = 512
const INNER_FLAP_CANVAS_H = 680
const CARD_CANVAS_W = 768
const CARD_CANVAS_H = 960

export function collectImpostorDefaults(defaults: DefaultAssetSource) {
  for (const [slot, width, height] of [
    ['cover', COVER_CANVAS_W, COVER_CANVAS_H],
    ['lining', INNER_FLAP_CANVAS_W, INNER_FLAP_CANVAS_H],
    ['card', CARD_CANVAS_W, CARD_CANVAS_H],
  ] as const) {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    if (slot === 'cover') drawCoverTexture(canvas, '', '')
    else if (slot === 'lining') drawInsideFlapTexture(canvas)
    else drawInteriorCardTexture(canvas, false)
    defaults.image(slot, canvas)
  }
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function drawMicroGrain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
  count: number,
  lightRgb: string,
  darkRgb: string,
  alpha: number,
) {
  const rand = seededRandom(seed)
  ctx.save()
  for (let i = 0; i < count; i += 1) {
    const x = rand() * w
    const y = rand() * h
    const size = 1 + rand() * 1.6
    ctx.fillStyle = rand() > 0.5
      ? `rgba(${lightRgb}, ${(alpha * (0.4 + rand() * 0.6)).toFixed(3)})`
      : `rgba(${darkRgb}, ${(alpha * (0.4 + rand() * 0.6)).toFixed(3)})`
    ctx.fillRect(x, y, size, size)
  }
  ctx.restore()
}

function createDeskShadowTexture(size = 256): CanvasTexture {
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
    grad.addColorStop(0, 'rgba(4, 6, 10, 0.56)')
    grad.addColorStop(0.58, 'rgba(4, 6, 10, 0.28)')
    grad.addColorStop(1, 'rgba(4, 6, 10, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
  }
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  tex.minFilter = LinearFilter
  tex.magFilter = LinearFilter
  return tex
}

function drawCoverTexture(canvas: HTMLCanvasElement, coverLabel: string, roundBadge: string, surface?: HTMLImageElement) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = canvas.width
  const h = canvas.height

  // Tactile contemporary graphite-linen dossier cover
  const grad = ctx.createLinearGradient(0, 0, w, h)
  grad.addColorStop(0, '#2e3239')
  grad.addColorStop(0.5, '#23272e')
  grad.addColorStop(1, '#181b21')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, w, h)

  if (surface) {
    ctx.drawImage(surface, 0, 0, w, h)
    ctx.fillStyle = 'rgba(0,0,0,.3)'
    ctx.fillRect(0, 0, w, h)
  }
  // Subtle woven bookcloth crosshatch texture
  ctx.save()
  ctx.strokeStyle = 'rgba(255, 248, 234, 0.025)'
  ctx.lineWidth = 1
  for (let y = 0; y < h; y += 6) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(w, y)
    ctx.stroke()
  }
  for (let x = 0; x < w; x += 6) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, h)
    ctx.stroke()
  }
  ctx.restore()

  drawMicroGrain(ctx, w, h, 31415, 2600, '245, 236, 220', '8, 10, 14', 0.055)

  // Vertical bookbinding cloth spine & pressed hinge crease on left
  const spineGrad = ctx.createLinearGradient(0, 0, 62, 0)
  spineGrad.addColorStop(0, 'rgba(10, 12, 16, 0.5)')
  spineGrad.addColorStop(0.65, 'rgba(10, 12, 16, 0.28)')
  spineGrad.addColorStop(0.8, 'rgba(255, 244, 224, 0.09)')
  spineGrad.addColorStop(0.9, 'rgba(0, 0, 0, 0.34)')
  spineGrad.addColorStop(1, 'rgba(255, 244, 224, 0.05)')
  ctx.fillStyle = spineGrad
  ctx.fillRect(0, 0, 62, h)

  // Fine stitched linen seam parallel to spine
  ctx.save()
  ctx.strokeStyle = 'rgba(214, 184, 132, 0.22)'
  ctx.lineWidth = 1.8
  ctx.setLineDash([8, 7])
  ctx.beginPath()
  ctx.moveTo(70, 28)
  ctx.lineTo(70, h - 28)
  ctx.stroke()
  ctx.restore()

  // Debossed double hairline framing border
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.38)'
  ctx.lineWidth = 3
  ctx.strokeRect(86, 56, w - 134, h - 112)
  ctx.strokeStyle = 'rgba(229, 212, 182, 0.24)'
  ctx.lineWidth = 1.8
  ctx.strokeRect(89, 59, w - 140, h - 118)

  // Pasted ivory cotton-paper archival label plate (strictly non-sensitive static metadata)
  const plateX = 132
  const plateY = 258
  const plateW = w - 230
  const plateH = 296

  ctx.save()
  ctx.shadowColor = 'rgba(0, 0, 0, 0.42)'
  ctx.shadowBlur = 18
  ctx.shadowOffsetY = 8
  const plateGrad = ctx.createLinearGradient(plateX, plateY, plateX + plateW, plateY + plateH)
  plateGrad.addColorStop(0, '#f3ede1')
  plateGrad.addColorStop(0.55, '#ece4d5')
  plateGrad.addColorStop(1, '#e1d7c4')
  ctx.fillStyle = plateGrad
  ctx.fillRect(plateX, plateY, plateW, plateH)
  ctx.restore()

  // Inner archival double rules on label plate
  ctx.strokeStyle = '#bdb29c'
  ctx.lineWidth = 2.4
  ctx.strokeRect(plateX + 12, plateY + 12, plateW - 24, plateH - 24)
  ctx.strokeStyle = 'rgba(92, 82, 68, 0.36)'
  ctx.lineWidth = 1.2
  ctx.strokeRect(plateX + 19, plateY + 19, plateW - 38, plateH - 38)

  // Subtle brass corner pin dots on the pasted plate
  ctx.fillStyle = '#a48652'
  const pinOff = 28
  for (const [px, py] of [
    [plateX + pinOff, plateY + pinOff],
    [plateX + plateW - pinOff, plateY + pinOff],
    [plateX + pinOff, plateY + plateH - pinOff],
    [plateX + plateW - pinOff, plateY + plateH - pinOff],
  ]) {
    ctx.beginPath()
    ctx.arc(px, py, 3.2, 0, Math.PI * 2)
    ctx.fill()
  }

  // Top classification eyebrow rule
  ctx.fillStyle = '#686054'
  ctx.font = '600 28px system-ui, -apple-system, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(roundBadge.toUpperCase(), plateX + plateW / 2, plateY + 84)

  ctx.fillStyle = 'rgba(130, 114, 88, 0.45)'
  ctx.fillRect(plateX + 94, plateY + 114, plateW - 188, 1.5)

  // Main archival title
  ctx.fillStyle = '#181b20'
  ctx.font = '700 56px system-ui, -apple-system, sans-serif'
  ctx.fillText(coverLabel.toUpperCase(), plateX + plateW / 2, plateY + 170)

  // Decorative archival ledger rule lines at bottom of label plate
  ctx.fillStyle = '#8d8373'
  ctx.fillRect(plateX + 68, plateY + 224, plateW - 136, 2.5)
  ctx.fillStyle = 'rgba(141, 131, 115, 0.45)'
  ctx.fillRect(plateX + 104, plateY + 244, plateW - 208, 1.5)

  // Refined gold-foil geometric archival seal emblem at bottom right (original minimalist line art)
  const cx = w - 168
  const cy = h - 178
  ctx.save()
  ctx.strokeStyle = 'rgba(214, 184, 130, 0.62)'
  ctx.lineWidth = 3.2
  ctx.beginPath()
  ctx.arc(cx, cy, 52, 0, Math.PI * 2)
  ctx.stroke()

  ctx.lineWidth = 1.8
  ctx.beginPath()
  ctx.arc(cx, cy, 42, 0, Math.PI * 2)
  ctx.stroke()

  ctx.setLineDash([4, 5])
  ctx.beginPath()
  ctx.arc(cx, cy, 31, 0, Math.PI * 2)
  ctx.stroke()
  ctx.setLineDash([])

  // Compass crosshairs & cardinal ticks
  ctx.lineWidth = 2.4
  ctx.beginPath()
  ctx.moveTo(cx - 20, cy)
  ctx.lineTo(cx + 20, cy)
  ctx.moveTo(cx, cy - 20)
  ctx.lineTo(cx, cy + 20)
  ctx.stroke()

  ctx.fillStyle = 'rgba(214, 184, 130, 0.68)'
  ctx.beginPath()
  ctx.arc(cx, cy, 4.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/** Draw the inside lining of the hinged front flap (diagonal archival pocket, zero sensitive data). */
function drawInsideFlapTexture(canvas: HTMLCanvasElement, surface?: HTMLImageElement) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = canvas.width
  const h = canvas.height

  // Deep charcoal bookcloth inner lining
  const grad = ctx.createLinearGradient(0, 0, w, h)
  grad.addColorStop(0, '#20242b')
  grad.addColorStop(1, '#16191f')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, w, h)
  if (surface) ctx.drawImage(surface, 0, 0, w, h)
  drawMicroGrain(ctx, w, h, 88211, 1400, '240, 232, 215', '6, 8, 12', 0.045)

  // Subtle archival frame on inner lining
  ctx.strokeStyle = 'rgba(220, 202, 170, 0.14)'
  ctx.lineWidth = 2
  ctx.strokeRect(24, 24, w - 48, h - 48)

  // Diagonal kraft-graphite document pocket at bottom half of inner cover
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(24, h * 0.56)
  ctx.lineTo(w - 24, h * 0.44)
  ctx.lineTo(w - 24, h - 24)
  ctx.lineTo(24, h - 24)
  ctx.closePath()
  const pocketGrad = ctx.createLinearGradient(0, h * 0.44, 0, h)
  pocketGrad.addColorStop(0, '#2c3038')
  pocketGrad.addColorStop(1, '#1e2228')
  ctx.fillStyle = pocketGrad
  ctx.fill()

  // Crisp stitched highlight along diagonal pocket edge
  ctx.strokeStyle = 'rgba(212, 182, 130, 0.36)'
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.moveTo(24, h * 0.56)
  ctx.lineTo(w - 24, h * 0.44)
  ctx.stroke()

  ctx.setLineDash([7, 6])
  ctx.strokeStyle = 'rgba(212, 182, 130, 0.22)'
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.moveTo(28, h * 0.58)
  ctx.lineTo(w - 28, h * 0.46)
  ctx.stroke()
  ctx.restore()
}

function drawInteriorCardTexture(canvas: HTMLCanvasElement, open: boolean, surface?: HTMLImageElement) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = canvas.width
  const h = canvas.height

  // Warm ivory archival card surface — NEVER paints secret word or role into GPU texture.
  // When closed, wipe to neutral matte paper; when open, tactile archival sheet supports accessible DOM overlay.
  ctx.fillStyle = open ? '#f4efe5' : '#e4ddd0'
  ctx.fillRect(0, 0, w, h)

  if (!open) return
  if (surface) {
    ctx.drawImage(surface, 0, 0, w, h)
    ctx.fillStyle = 'rgba(255,252,245,.8)'
    ctx.fillRect(48, 54, w - 96, h - 108)
  }

  drawMicroGrain(ctx, w, h, 55102, 2200, '255, 252, 245', '128, 108, 78', 0.04)

  // Soft warm paper edge shading & subtle shadow beneath the top brass spring clip
  const edgeVignette = ctx.createLinearGradient(0, 0, 0, h)
  edgeVignette.addColorStop(0, 'rgba(92, 74, 48, 0.14)')
  edgeVignette.addColorStop(0.11, 'rgba(255, 252, 246, 0)')
  edgeVignette.addColorStop(0.88, 'rgba(255, 252, 246, 0)')
  edgeVignette.addColorStop(1, 'rgba(92, 74, 48, 0.1)')
  ctx.fillStyle = edgeVignette
  ctx.fillRect(0, 0, w, h)

  // Subtle archival horizontal ledger lines
  ctx.save()
  ctx.strokeStyle = 'rgba(130, 114, 88, 0.11)'
  ctx.lineWidth = 1.4
  for (let y = 176; y < h - 110; y += 54) {
    ctx.beginPath()
    ctx.moveTo(64, y)
    ctx.lineTo(w - 64, y)
    ctx.stroke()
  }
  ctx.restore()

  // Crisp double archival framing border
  ctx.strokeStyle = 'rgba(42, 45, 51, 0.18)'
  ctx.lineWidth = 2.5
  ctx.strokeRect(32, 32, w - 64, h - 64)
  ctx.strokeStyle = 'rgba(130, 108, 76, 0.22)'
  ctx.lineWidth = 1.2
  ctx.strokeRect(42, 42, w - 84, h - 84)

  // Refined archival brass corner ticks
  ctx.strokeStyle = 'rgba(148, 118, 72, 0.56)'
  ctx.lineWidth = 3.5
  const m = 58
  const l = 30
  ctx.beginPath()
  ctx.moveTo(m, m + l); ctx.lineTo(m, m); ctx.lineTo(m + l, m)
  ctx.moveTo(w - m - l, m); ctx.lineTo(w - m, m); ctx.lineTo(w - m, m + l)
  ctx.moveTo(m, h - m - l); ctx.lineTo(m, h - m); ctx.lineTo(m + l, h - m)
  ctx.moveTo(w - m - l, h - m); ctx.lineTo(w - m, h - m); ctx.lineTo(w - m, h - m - l)
  ctx.stroke()

  // Subtle decorative header/footer archival rules (strictly non-sensitive)
  ctx.fillStyle = 'rgba(138, 116, 82, 0.34)'
  ctx.fillRect(110, 112, w - 220, 2)
  ctx.fillRect(150, h - 88, w - 300, 1.5)
}

/**
 * Lightweight procedural Three.js 3D investigation dossier folder (< 2,000 triangles, no shadow maps).
 * Privacy invariant: neither cover, inner flap, nor interior WebGL textures ever encode the player's word or role.
 */
export function createImpostorScene(options: ImpostorSceneOptions): ImpostorSceneController | null {
  const { canvas, container, onFolderTap, onStatus, onError } = options
  let state: ImpostorSceneState = { ...options.initialState }
  let disposed = false
  let rafId = 0

  let renderer: WebGLRenderer
  try {
    renderer = new WebGLRenderer({
      canvas,
      preserveDrawingBuffer: !!canvas.closest?.('[data-mobile-snapshot]'),
      alpha: true,
      antialias: true,
      powerPreference: 'default',
    })
  } catch (err) {
    const error = err instanceof Error ? err : new Error('WebGL unavailable')
    onStatus('unavailable', error.message)
    onError(error)
    return null
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.06
  renderer.setClearColor(0x000000, 0)
  const maxAnisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy?.() || 1)

  const scene = new Scene()
  const camera = new PerspectiveCamera(34, 1, 0.1, 40)
  camera.position.set(0, 1.35, 5.1)
  camera.lookAt(0, -0.05, 0)

  // Warm atmospheric investigation desk lighting (no costly shadow maps)
  const hemiLight = new HemisphereLight(0xfff4e2, 0x1a1e26, 1.08)
  scene.add(hemiLight)

  const ambientLight = new AmbientLight(0xf6ede0, 0.36)
  scene.add(ambientLight)

  const deskLamp = new DirectionalLight(0xffe0b5, 1.35)
  deskLamp.position.set(1.3, 4.4, 3.2)
  scene.add(deskLamp)

  // Cool slate window rim light to catch brass fasteners and folder edges
  const rimLight = new DirectionalLight(0x96b2d8, 0.46)
  rimLight.position.set(-2.6, 1.8, -2.1)
  scene.add(rimLight)

  // Subtle warm table bounce light
  const bounceLight = new DirectionalLight(0xd9b98b, 0.24)
  bounceLight.position.set(0.4, -2.4, 2.2)
  scene.add(bounceLight)

  const geometries: BufferGeometry[] = []
  const materials: Material[] = []
  const textures: Texture[] = []

  // Dynamic non-sensitive textures
  const coverCanvas = document.createElement('canvas')
  coverCanvas.width = COVER_CANVAS_W
  coverCanvas.height = COVER_CANVAS_H
  drawCoverTexture(coverCanvas, state.coverLabel, state.roundBadge)
  const coverTexture = new CanvasTexture(coverCanvas)
  coverTexture.colorSpace = SRGBColorSpace
  coverTexture.minFilter = LinearFilter
  coverTexture.magFilter = LinearFilter
  coverTexture.anisotropy = maxAnisotropy
  textures.push(coverTexture)

  const innerFlapCanvas = document.createElement('canvas')
  innerFlapCanvas.width = INNER_FLAP_CANVAS_W
  innerFlapCanvas.height = INNER_FLAP_CANVAS_H
  drawInsideFlapTexture(innerFlapCanvas)
  const innerFlapTexture = new CanvasTexture(innerFlapCanvas)
  innerFlapTexture.colorSpace = SRGBColorSpace
  innerFlapTexture.minFilter = LinearFilter
  innerFlapTexture.magFilter = LinearFilter
  innerFlapTexture.anisotropy = maxAnisotropy
  textures.push(innerFlapTexture)

  const cardCanvas = document.createElement('canvas')
  cardCanvas.width = CARD_CANVAS_W
  cardCanvas.height = CARD_CANVAS_H
  drawInteriorCardTexture(cardCanvas, state.isOpen)
  const cardTexture = new CanvasTexture(cardCanvas)
  cardTexture.colorSpace = SRGBColorSpace
  cardTexture.minFilter = LinearFilter
  cardTexture.magFilter = LinearFilter
  cardTexture.anisotropy = maxAnisotropy
  textures.push(cardTexture)

  const deskShadowTex = createDeskShadowTexture(256)
  textures.push(deskShadowTex)

  // Tactile PBR materials
  const folderBodyMat = new MeshStandardMaterial({
    color: new Color('#242830'),
    roughness: 0.76,
    metalness: 0.06,
  })
  const spineLeatherMat = new MeshStandardMaterial({
    color: new Color('#191c22'),
    roughness: 0.62,
    metalness: 0.08,
  })
  const coverFaceMat = new MeshStandardMaterial({
    map: coverTexture,
    roughness: 0.68,
    metalness: 0.06,
  })
  const innerFlapMat = new MeshStandardMaterial({
    map: innerFlapTexture,
    roughness: 0.78,
    metalness: 0.04,
  })
  const ivoryCardMat = new MeshStandardMaterial({
    map: cardTexture,
    roughness: 0.84,
    metalness: 0.02,
  })
  const subSheetMat = new MeshStandardMaterial({
    color: new Color('#e3dac8'),
    roughness: 0.88,
    metalness: 0.01,
  })
  const brassAccentMat = new MeshStandardMaterial({
    color: new Color('#cfa96c'),
    roughness: 0.28,
    metalness: 0.78,
  })
  const gunmetalMat = new MeshStandardMaterial({
    color: new Color('#363b45'),
    roughness: 0.36,
    metalness: 0.68,
  })
  const elasticBandMat = new MeshStandardMaterial({
    color: new Color('#15171c'),
    roughness: 0.86,
    metalness: 0.04,
  })
  const deskShadowMat = new MeshBasicMaterial({
    map: deskShadowTex,
    transparent: true,
    depthWrite: false,
  })
  materials.push(
    folderBodyMat,
    spineLeatherMat,
    coverFaceMat,
    innerFlapMat,
    ivoryCardMat,
    subSheetMat,
    brassAccentMat,
    gunmetalMat,
    elasticBandMat,
    deskShadowMat,
  )

  // Investigation dossier assembly
  const dossierGroup = new Group()
  dossierGroup.position.set(0, -0.22, 0)
  dossierGroup.rotation.set(-0.24, 0.04, 0)
  scene.add(dossierGroup)

  const folderW = 2.12
  const folderH = 2.74

  // Grounded soft contact shadow resting beneath the dossier on the desk surface
  const deskShadowGeo = new PlaneGeometry(folderW + 1.1, folderH + 1.1)
  geometries.push(deskShadowGeo)
  const deskShadow = new Mesh(deskShadowGeo, deskShadowMat)
  deskShadow.position.set(0.06, -0.1, -0.11)
  dossierGroup.add(deskShadow)

  const backGeo = new BoxGeometry(folderW, folderH, 0.05)
  geometries.push(backGeo)
  const backCover = new Mesh(backGeo, folderBodyMat)
  backCover.position.set(0, 0, -0.045)
  dossierGroup.add(backCover)

  // Spine binding cap along left edge of folder
  const spineGeo = new BoxGeometry(0.11, folderH + 0.01, 0.115)
  geometries.push(spineGeo)
  const spineCap = new Mesh(spineGeo, spineLeatherMat)
  spineCap.position.set(-folderW / 2 - 0.025, 0, -0.006)
  dossierGroup.add(spineCap)

  // Subtle brass spine binding brads
  const bradGeo = new CylinderGeometry(0.028, 0.028, 0.024, 14)
  geometries.push(bradGeo)
  for (const by of [folderH * 0.34, 0, -folderH * 0.34]) {
    const brad = new Mesh(bradGeo, brassAccentMat)
    brad.rotation.x = Math.PI / 2
    brad.position.set(-folderW / 2 - 0.02, by, 0.052)
    dossierGroup.add(brad)
  }

  // Right index tab on back folder board with brass reinforcement trim
  const tabGeo = new BoxGeometry(0.17, 0.78, 0.036)
  geometries.push(tabGeo)
  const folderTab = new Mesh(tabGeo, brassAccentMat)
  folderTab.position.set(folderW / 2 + 0.065, 0.62, -0.045)
  dossierGroup.add(folderTab)

  const tabInnerGeo = new BoxGeometry(0.12, 0.68, 0.04)
  geometries.push(tabInnerGeo)
  const folderTabInset = new Mesh(tabInnerGeo, subSheetMat)
  folderTabInset.position.set(folderW / 2 + 0.055, 0.62, -0.045)
  dossierGroup.add(folderTabInset)

  // Staggered archival sub-sheets tucked underneath the main interior dossier card
  const subSheetGeo = new BoxGeometry(folderW - 0.19, folderH - 0.24, 0.012)
  geometries.push(subSheetGeo)
  const subSheet1 = new Mesh(subSheetGeo, subSheetMat)
  subSheet1.position.set(0.04, -0.02, -0.018)
  subSheet1.rotation.z = -0.018
  dossierGroup.add(subSheet1)

  const subSheet2 = new Mesh(subSheetGeo, subSheetMat)
  subSheet2.position.set(0.01, 0.015, -0.01)
  subSheet2.rotation.z = 0.014
  dossierGroup.add(subSheet2)

  // Interior ivory dossier card assembly (lifts subtly as flap opens)
  const cardAssembly = new Group()
  cardAssembly.position.set(0.02, 0, 0.002)
  dossierGroup.add(cardAssembly)

  const cardGeo = new BoxGeometry(folderW - 0.18, folderH - 0.22, 0.018)
  geometries.push(cardGeo)
  const interiorCard = new Mesh(cardGeo, ivoryCardMat)
  cardAssembly.add(interiorCard)

  // Sculpted brass archival spring-clip pinning the top of the interior card
  const clipBaseGeo = new BoxGeometry(0.58, 0.09, 0.024)
  geometries.push(clipBaseGeo)
  const clipBase = new Mesh(clipBaseGeo, brassAccentMat)
  clipBase.position.set(0, folderH / 2 - 0.16, 0.016)
  cardAssembly.add(clipBase)

  const clipBarrelGeo = new CylinderGeometry(0.026, 0.026, 0.42, 16)
  geometries.push(clipBarrelGeo)
  const clipBarrel = new Mesh(clipBarrelGeo, brassAccentMat)
  clipBarrel.rotation.z = Math.PI / 2
  clipBarrel.position.set(0, folderH / 2 - 0.13, 0.03)
  cardAssembly.add(clipBarrel)

  const clipWireArmGeo = new BoxGeometry(0.02, 0.13, 0.016)
  geometries.push(clipWireArmGeo)
  for (const sx of [-0.14, 0.14]) {
    const wireArm = new Mesh(clipWireArmGeo, gunmetalMat)
    wireArm.position.set(sx, folderH / 2 - 0.21, 0.032)
    cardAssembly.add(wireArm)
  }
  const clipWireCrossGeo = new BoxGeometry(0.3, 0.02, 0.016)
  geometries.push(clipWireCrossGeo)
  const clipWireCross = new Mesh(clipWireCrossGeo, gunmetalMat)
  clipWireCross.position.set(0, folderH / 2 - 0.27, 0.032)
  cardAssembly.add(clipWireCross)

  // Two tiny brass rivets on the clip base plate
  const rivetGeo = new CylinderGeometry(0.016, 0.016, 0.012, 12)
  geometries.push(rivetGeo)
  for (const rx of [-0.22, 0.22]) {
    const rivet = new Mesh(rivetGeo, gunmetalMat)
    rivet.rotation.x = Math.PI / 2
    rivet.position.set(rx, folderH / 2 - 0.16, 0.029)
    cardAssembly.add(rivet)
  }

  // Hinged front flap pivoting cleanly along left spine
  const hingeGroup = new Group()
  hingeGroup.position.set(-folderW / 2, 0, 0.036)
  dossierGroup.add(hingeGroup)

  const flapGeo = new BoxGeometry(folderW, folderH, 0.034)
  geometries.push(flapGeo)
  const frontFlap = new Mesh(flapGeo, folderBodyMat)
  frontFlap.position.set(folderW / 2, 0, 0)
  hingeGroup.add(frontFlap)

  const coverPlateGeo = new PlaneGeometry(folderW - 0.018, folderH - 0.018)
  geometries.push(coverPlateGeo)
  const coverPlate = new Mesh(coverPlateGeo, coverFaceMat)
  coverPlate.position.set(folderW / 2, 0, 0.019)
  hingeGroup.add(coverPlate)

  // Inside lining with diagonal archival pocket visible when flap opens
  const innerFlapPlate = new Mesh(coverPlateGeo, innerFlapMat)
  innerFlapPlate.position.set(folderW / 2, 0, -0.019)
  innerFlapPlate.rotation.y = Math.PI
  hingeGroup.add(innerFlapPlate)

  // Brushed brass outer corner protectors on right corners of front flap
  const cornerHGeo = new BoxGeometry(0.19, 0.034, 0.044)
  const cornerVGeo = new BoxGeometry(0.034, 0.19, 0.044)
  geometries.push(cornerHGeo, cornerVGeo)
  for (const sy of [1, -1]) {
    const hCorner = new Mesh(cornerHGeo, brassAccentMat)
    hCorner.position.set(folderW - 0.088, sy * (folderH / 2 - 0.012), 0.002)
    hingeGroup.add(hCorner)
    const vCorner = new Mesh(cornerVGeo, brassAccentMat)
    vCorner.position.set(folderW - 0.012, sy * (folderH / 2 - 0.088), 0.002)
    hingeGroup.add(vCorner)
  }

  // Discrete vertical elastic closure strap & brass clasp stud on right side of cover
  const strapGeo = new BoxGeometry(0.044, folderH + 0.018, 0.044)
  geometries.push(strapGeo)
  const elasticStrap = new Mesh(strapGeo, elasticBandMat)
  elasticStrap.position.set(folderW - 0.21, 0, 0.003)
  hingeGroup.add(elasticStrap)

  const claspStudGeo = new CylinderGeometry(0.042, 0.046, 0.018, 18)
  geometries.push(claspStudGeo)
  const claspStud = new Mesh(claspStudGeo, brassAccentMat)
  claspStud.rotation.x = Math.PI / 2
  claspStud.position.set(folderW - 0.21, 0, 0.026)
  hingeGroup.add(claspStud)

  const interactiveMeshes = [
    backCover,
    interiorCard,
    frontFlap,
    coverPlate,
    innerFlapPlate,
    folderTab,
    claspStud,
  ]

  // Responsive mobile-first framing (portrait phone, web preview frame, tablet, desktop)
  const resize = () => {
    if (disposed) return
    const width = Math.max(container.clientWidth || window.innerWidth || 360, 1)
    const height = Math.max(container.clientHeight || window.innerHeight || 640, 1)
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    const isNarrow = camera.aspect < 0.78
    camera.position.z = isNarrow ? 6.45 : camera.aspect < 1.1 ? 6.05 : 5.1
    camera.updateProjectionMatrix()
  }
  resize()

  let resizeObserver: ResizeObserver | null = null
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(container)
  }
  window.addEventListener('resize', resize)

  // Pointer tap raycast on the dossier mesh
  const raycaster = new Raycaster()
  const pointer = new Vector2()
  let downX = 0
  let downY = 0
  const onPointerDown = (event: PointerEvent) => {
    downX = event.clientX
    downY = event.clientY
  }
  const onPointerUp = (event: PointerEvent) => {
    if (!state.interactive || state.paused) return
    const dx = event.clientX - downX
    const dy = event.clientY - downY
    if (Math.hypot(dx, dy) > 14) return
    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
    raycaster.setFromCamera(pointer, camera)
    const hits = raycaster.intersectObjects(interactiveMeshes, false)
    if (hits.length > 0) {
      onFolderTap()
    }
  }
  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointerup', onPointerUp)

  // WebGL context loss handling (no 2D fallback; notifies host to block & offer Retry 3D)
  const onContextLost = (event: Event) => {
    event.preventDefault()
    if (disposed) return
    onStatus('lost', 'WebGL context lost')
  }
  canvas.addEventListener('webglcontextlost', onContextLost)

  // Animation state
  let openProgress = state.isOpen ? 1 : 0
  let lastTime = performance.now()
  let elapsed = 0
  let lastCoverKey = `${state.coverLabel}|${state.roundBadge}`
  const art = createSceneAssets(options.assets)
  let cover: HTMLImageElement | undefined
  let paper: HTMLImageElement | undefined
  art.image('cover', image => {
    cover = image
    drawCoverTexture(coverCanvas, state.coverLabel, state.roundBadge, cover)
    coverTexture.needsUpdate = true
  })
  art.image('lining', image => {
    drawInsideFlapTexture(innerFlapCanvas, image)
    innerFlapTexture.needsUpdate = true
  })
  art.image('card', image => {
    paper = image
    drawInteriorCardTexture(cardCanvas, state.isOpen, paper)
    cardTexture.needsUpdate = true
  })
  let lastOpenTexture = state.isOpen

  const renderFrame = (now: number) => {
    if (disposed) return
    rafId = window.requestAnimationFrame(renderFrame)
    if (state.tabHidden) {
      lastTime = now
      return
    }
    const dt = Math.min((now - lastTime) / 1000, 0.05)
    lastTime = now
    elapsed += dt

    const targetOpen = state.isOpen ? 1 : 0
    if (state.reducedMotion) {
      openProgress = targetOpen
    } else {
      const rate = 1 - Math.exp(-8.5 * dt)
      openProgress += (targetOpen - openProgress) * rate
      if (Math.abs(targetOpen - openProgress) < 0.002) openProgress = targetOpen
    }

    // Flap opens smoothly to ~144 deg revealing the interior ivory card & inner lining pocket
    hingeGroup.rotation.y = -openProgress * 2.52
    // Subtle lift & recenter as dossier opens so the interior card feels balanced
    dossierGroup.position.x = openProgress * 0.25
    dossierGroup.position.y = -0.22 + openProgress * 0.08
    const idleTilt = state.reducedMotion || state.paused ? 0 : Math.sin(elapsed * 0.85) * 0.026
    dossierGroup.rotation.y = 0.05 * (1 - openProgress) + idleTilt
    dossierGroup.rotation.x = -0.24 + openProgress * 0.145

    // Subtle tactile lift of the interior archival sheet toward the viewer when opened
    cardAssembly.position.z = 0.002 + openProgress * 0.032
    // Soft desk contact shadow shifts subtly as the dossier opens
    deskShadow.position.x = 0.06 - openProgress * 0.22
    deskShadow.scale.set(1 + openProgress * 0.18, 1 + openProgress * 0.04, 1)

    // Subtle warm lamp cue on the player's turn (discrete, calm, respects reducedMotion)
    const turnBoost = state.isMyTurn
      ? state.reducedMotion
        ? 0.36
        : 0.28 + Math.sin(elapsed * 2.6) * 0.12
      : state.isVoting
      ? 0.16
      : 0
    deskLamp.intensity = 1.3 + turnBoost
    deskLamp.color.setHex(state.isMyTurn ? 0xffdaa8 : state.isFinished ? 0xdde5f0 : 0xffe2be)

    renderer.render(scene, camera)
  }

  onStatus('ready')
  rafId = window.requestAnimationFrame(renderFrame)

  return {
    updateState(next: ImpostorSceneState) {
      if (disposed) return
      state = { ...next }
      const coverKey = `${state.coverLabel}|${state.roundBadge}`
      if (coverKey !== lastCoverKey) {
        lastCoverKey = coverKey
        drawCoverTexture(coverCanvas, state.coverLabel, state.roundBadge, cover)
        coverTexture.needsUpdate = true
      }
      if (state.isOpen !== lastOpenTexture) {
        lastOpenTexture = state.isOpen
        drawInteriorCardTexture(cardCanvas, state.isOpen, paper)
        cardTexture.needsUpdate = true
      }
    },
    dispose() {
      art.dispose()
      if (disposed) return
      disposed = true
      window.cancelAnimationFrame(rafId)
      resizeObserver?.disconnect()
      window.removeEventListener('resize', resize)
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('webglcontextlost', onContextLost)
      geometries.forEach((g) => g.dispose())
      materials.forEach((m) => m.dispose())
      textures.forEach((t) => t.dispose())
      renderer.dispose()
    },
  }
}
