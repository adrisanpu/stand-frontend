import {
  AmbientLight,
  CanvasTexture,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  ShadowMaterial,
  Shape,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import type { BufferGeometry, Material } from 'three'
import { createSceneAssets } from '../sceneAssets'
import { paintStoryCard } from './storyCards'
import type { DefaultAssetSource } from '../defaultAssetSource'
import type { VisualAssets } from '../visualScenario'
import type {
  Empareja2AssignmentState,
  Empareja2CardSide,
  Empareja2CatalogPair,
  Empareja2CharacterCard,
} from './empareja2Types'

export interface Empareja2SceneLabels {
  selfRole: string
  partnerRole: string
  previewRoleLeft: string
  previewRoleRight: string
  tapToZoom: string
  zoomedHint: string
  loadingCharacter: string
}

export interface Empareja2SceneState {
  assignment: Empareja2AssignmentState | null
  catalogPairs: readonly Empareja2CatalogPair[]
  focusedCard: Empareja2CardSide | null
  reducedMotion: boolean
  tabHidden: boolean
  arriving?: boolean
  interactive: boolean
  labels: Empareja2SceneLabels
  /** Images to download ahead of being shown. */
  preloadUrls?: readonly string[]
  /** False while the catalog is still being fetched. */
  catalogSettled?: boolean
}

export interface Empareja2SceneOptions {
  storybook?: boolean
  /** Called once, when the card surface and every known character image have loaded or failed. */
  onAssetsReady?: () => void
  demoImages?: ReadonlyMap<string, HTMLImageElement>
  assets?: VisualAssets
  canvas: HTMLCanvasElement
  container: HTMLElement
  initialState: Empareja2SceneState
  onCardTap: (side: Empareja2CardSide) => void
  onBackdropTap: () => void
  onStatus: (status: 'ready' | 'lost' | 'unavailable', reason?: string) => void
  onError: (error: Error) => void
}

export interface Empareja2SceneController {
  landingPoint?: () => { x: number; y: number; width: number; angle: number; face: HTMLCanvasElement }
  updateState(next: Empareja2SceneState): void
  dispose(): void
}

const CARD_WIDTH = 1.48
const CARD_HEIGHT = 2.04
const CARD_DEPTH = 0.055
const CARD_RADIUS = 0.14
const FACE_CANVAS_W = 512
const FACE_CANVAS_H = 706
const CYCLE_INTERVAL_MS = 2600
const MAX_CACHED_IMAGES = 32

const IMAGE_RETRIES = 2

type CachedImageEntry = {
  url: string
  status: 'loading' | 'loaded' | 'error'
  image: HTMLImageElement | null
}

// The server re-signs the same file on every response; the signature must not force a new download.
function imageKey(url: string) {
  return /[?&](X-Amz-Signature|Signature)=/.test(url) ? url.split('?')[0] : url
}

function createRoundedRectShape(width: number, height: number, radius: number): Shape {
  const hw = width / 2
  const hh = height / 2
  const r = Math.min(radius, hw, hh)
  const shape = new Shape()
  shape.moveTo(-hw + r, -hh)
  shape.lineTo(hw - r, -hh)
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r)
  shape.lineTo(hw, hh - r)
  shape.quadraticCurveTo(hw, hh, hw - r, hh)
  shape.lineTo(-hw + r, hh)
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r)
  shape.lineTo(-hw, -hh + r)
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh)
  return shape
}

function roundedPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  ctx.lineTo(x + radius, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const cleaned = text.trim()
  if (!cleaned) return ['—']
  const words = cleaned.split(/\s+/)
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate
    } else {
      lines.push(current)
      current = word
      if (lines.length === maxLines - 1) break
    }
  }
  if (current) lines.push(current)
  if (lines.length > maxLines) lines.length = maxLines
  const last = lines[lines.length - 1]
  if (ctx.measureText(last).width > maxWidth) {
    let trimmed = last
    while (trimmed.length > 2 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
      trimmed = trimmed.slice(0, -1)
    }
    lines[lines.length - 1] = `${trimmed}…`
  }
  return lines
}

function drawCardFace(
  canvas: HTMLCanvasElement,
  card: Empareja2CharacterCard | null,
  roleLabel: string,
  hintLabel: string,
  image: HTMLImageElement | null,
  isFocused: boolean,
  isAssigned: boolean,
  loadingLabel: string,
  surface?: HTMLImageElement,
  surfaceOnly = false,
  imagePending = false,
) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const w = canvas.width
  const h = canvas.height
  ctx.clearRect(0, 0, w, h)

  // Pure white card surface with subtle warm ivory inner frame
  roundedPath(ctx, 0, 0, w, h, 38)
  ctx.fillStyle = '#FFFFFF'
  ctx.fill()
  if (surface) {
    ctx.save()
    ctx.clip()
    ctx.drawImage(surface, 0, 0, w, h)
    ctx.fillStyle = 'rgba(255,255,255,.85)'
    ctx.fillRect(36, 518, w - 72, h - 544)
    ctx.restore()
  }

  ctx.save()
  roundedPath(ctx, 14, 14, w - 28, h - 28, 28)
  ctx.strokeStyle = isFocused ? '#D6C7AC' : '#ECE5D8'
  ctx.lineWidth = isFocused ? 3 : 2
  ctx.stroke()
  ctx.restore()

  if (surfaceOnly) return

  // Top role pill
  const pillY = 40
  const pillH = 42
  ctx.font = '700 20px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
  const roleText = roleLabel.toUpperCase()
  const pillTextW = ctx.measureText(roleText).width
  const pillW = Math.min(w - 96, Math.max(150, pillTextW + 44))
  const pillX = (w - pillW) / 2

  roundedPath(ctx, pillX, pillY, pillW, pillH, 21)
  ctx.fillStyle = isAssigned ? '#F5EFE3' : '#F8F5EE'
  ctx.fill()
  ctx.strokeStyle = isAssigned ? '#E2D6C0' : '#EAE3D5'
  ctx.lineWidth = 1.5
  ctx.stroke()

  ctx.fillStyle = '#6E6251'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(roleText, w / 2, pillY + pillH / 2 + 1)

  // Character portrait inset box
  const frameX = 44
  const frameY = 104
  const frameW = w - 88
  const frameH = 408

  ctx.save()
  roundedPath(ctx, frameX, frameY, frameW, frameH, 26)
  const bgGrad = ctx.createLinearGradient(frameX, frameY, frameX, frameY + frameH)
  bgGrad.addColorStop(0, '#FAF7F0')
  bgGrad.addColorStop(1, '#F2EBDC')
  ctx.fillStyle = bgGrad
  ctx.fill()
  ctx.clip()

  if (image && image.naturalWidth > 0 && image.naturalHeight > 0) {
    const pad = 18
    const availW = frameW - pad * 2
    const availH = frameH - pad * 2
    const scale = Math.min(availW / image.naturalWidth, availH / image.naturalHeight)
    const drawW = image.naturalWidth * scale
    const drawH = image.naturalHeight * scale
    const drawX = frameX + (frameW - drawW) / 2
    const drawY = frameY + (frameH - drawH) / 2
    ctx.drawImage(image, drawX, drawY, drawW, drawH)
  } else if (!imagePending) {
    // Minimalist geometric monogram emblem when artwork is absent or failed to load
    const cx = frameX + frameW / 2
    const cy = frameY + frameH / 2 - 8
    ctx.beginPath()
    ctx.arc(cx, cy, 86, 0, Math.PI * 2)
    ctx.fillStyle = '#FFFFFF'
    ctx.fill()
    ctx.strokeStyle = '#E4DAC6'
    ctx.lineWidth = 3
    ctx.stroke()

    const initial = (card?.name?.trim()?.[0] || '?').toUpperCase()
    ctx.fillStyle = '#574C3D'
    ctx.font = '700 72px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(initial, cx, cy + 4)

    if (!card) {
      ctx.fillStyle = '#8C7F6C'
      ctx.font = '500 18px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
      ctx.fillText(loadingLabel, cx, frameY + frameH - 34)
    }

  }
  ctx.restore()

  // Subtle hairline around portrait box
  roundedPath(ctx, frameX, frameY, frameW, frameH, 26)
  ctx.strokeStyle = '#E9E1D2'
  ctx.lineWidth = 1.5
  ctx.stroke()

  // Character name
  const displayName = card?.name?.trim() || loadingLabel
  ctx.fillStyle = '#1F1B16'
  ctx.font = '700 34px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const lines = wrapLines(ctx, displayName, w - 84, 2)
  const nameStartY = lines.length === 1 ? 574 : 558
  lines.forEach((line, idx) => {
    ctx.fillText(line, w / 2, nameStartY + idx * 40)
  })

  // Footer micro-hint (only when assigned & interactive)
  if (hintLabel) {
    ctx.fillStyle = '#8A7E6D'
    ctx.font = '600 17px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    ctx.fillText(hintLabel, w / 2, h - 42)
  }
}

export function collectEmpareja2Defaults(defaults: DefaultAssetSource) {
  const canvas = document.createElement('canvas')
  canvas.width = FACE_CANVAS_W
  canvas.height = FACE_CANVAS_H
  drawCardFace(canvas, null, '', '', null, false, false, '', undefined, true)
  defaults.image('card', canvas)
}

export function createEmpareja2Scene(options: Empareja2SceneOptions): Empareja2SceneController {
  const { canvas, container, onCardTap, onBackdropTap, onStatus, onError } = options
  let state: Empareja2SceneState = options.initialState
  let disposed = false
  let contextLost = false
  let rafId: number | null = null
  let cycleIndex = 0
  let lastCycleAt = performance.now()
  let swapPulse = 0
  let lastFrameAt = performance.now()
  let elapsedSec = 0

  let renderer: WebGLRenderer
  try {
    renderer = new WebGLRenderer({
      canvas,
      preserveDrawingBuffer: !!canvas.closest?.('[data-mobile-snapshot]'),
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    })
  } catch (cause) {
    const err = cause instanceof Error ? cause : new Error('WebGL initialization failed')
    onStatus('unavailable', err.message)
    onError(err)
    return {
      updateState() {},
      dispose() {},
    }
  }

  const gl = renderer.getContext()
  if (!gl) {
    renderer.dispose()
    const err = new Error('WebGL context unavailable')
    onStatus('unavailable', err.message)
    onError(err)
    return {
      updateState() {},
      dispose() {},
    }
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFSoftShadowMap
  renderer.outputColorSpace = SRGBColorSpace

  const scene = new Scene()
  const camera = new PerspectiveCamera(36, 1, 0.1, 30)
  camera.position.set(0, 0.12, 6.2)

  // Soft warm studio lighting over minimalist ivory backdrop
  const hemiLight = new HemisphereLight(0xfffdf8, 0xe6dccb, 1.45)
  scene.add(hemiLight)

  const ambientLight = new AmbientLight(0xffffff, 0.45)
  scene.add(ambientLight)

  const keyLight = new DirectionalLight(0xfffaf0, 1.05)
  keyLight.position.set(2.4, 4.2, 5.2)
  keyLight.castShadow = true
  keyLight.shadow.mapSize.set(1024, 1024)
  keyLight.shadow.camera.near = 1
  keyLight.shadow.camera.far = 14
  keyLight.shadow.camera.left = -3.8
  keyLight.shadow.camera.right = 3.8
  keyLight.shadow.camera.top = 3.6
  keyLight.shadow.camera.bottom = -3.6
  keyLight.shadow.bias = -0.0005
  keyLight.shadow.radius = 4
  scene.add(keyLight)

  const rimLight = new DirectionalLight(0xf3ead8, 0.4)
  rimLight.position.set(-3.2, -1.6, 3.0)
  scene.add(rimLight)

  // Soft shadow-catcher plane floating behind the cards
  const shadowPlaneGeo = new PlaneGeometry(14, 14)
  const shadowPlaneMat = new ShadowMaterial({ opacity: 0.14 })
  const shadowPlane = new Mesh(shadowPlaneGeo, shadowPlaneMat)
  shadowPlane.position.set(0, 0, -0.58)
  shadowPlane.receiveShadow = true
  scene.add(shadowPlane)

  const geometries: BufferGeometry[] = [shadowPlaneGeo]
  const materials: Material[] = [shadowPlaneMat]
  const textures: CanvasTexture[] = []

  // Shared 3D extruded rounded card body
  const cardShape = createRoundedRectShape(CARD_WIDTH, CARD_HEIGHT, CARD_RADIUS)
  const bodyGeo = new ExtrudeGeometry(cardShape, {
    depth: CARD_DEPTH,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.014,
    bevelSegments: 3,
    curveSegments: 16,
  })
  bodyGeo.center()
  geometries.push(bodyGeo)

  const bodyMat = new MeshStandardMaterial({
    color: options.storybook ? 0x343436 : 0xffffff,
    roughness: 0.82,
    metalness: 0.02,
  })
  materials.push(bodyMat)

  const faceGeo = new PlaneGeometry(CARD_WIDTH - 0.02, CARD_HEIGHT - 0.02)
  geometries.push(faceGeo)

  type CardRig = {
    side: Empareja2CardSide
    group: Group
    hitMesh: Mesh
    canvas: HTMLCanvasElement
    texture: CanvasTexture
    currentSignature: string
    pose: { x: number; y: number; z: number; rotX: number; rotY: number; rotZ: number; scale: number }
  }

  function createCardRig(side: Empareja2CardSide): CardRig {
    const group = new Group()
    const body = new Mesh(bodyGeo, bodyMat)
    body.castShadow = true
    body.receiveShadow = true
    body.userData.cardSide = side
    group.add(body)

    const faceCanvas = document.createElement('canvas')
    faceCanvas.width = FACE_CANVAS_W
    faceCanvas.height = FACE_CANVAS_H

    const texture = new CanvasTexture(faceCanvas)
    texture.colorSpace = SRGBColorSpace
    texture.minFilter = LinearFilter
    texture.magFilter = LinearFilter
    texture.generateMipmaps = false
    textures.push(texture)

    const faceMat = new MeshBasicMaterial({
      map: texture,
      transparent: true,
    })
    materials.push(faceMat)

    const faceMesh = new Mesh(faceGeo, faceMat)
    faceMesh.position.z = CARD_DEPTH / 2 + 0.021
    faceMesh.userData.cardSide = side
    group.add(faceMesh)

    scene.add(group)
    return {
      side,
      group,
      hitMesh: faceMesh,
      canvas: faceCanvas,
      texture,
      currentSignature: '',
      pose: {
        x: side === 'self' ? -0.9 : 0.9,
        y: 0,
        z: 0,
        rotX: 0,
        rotY: side === 'self' ? 0.1 : -0.1,
        rotZ: 0,
        scale: 1,
      },
    }
  }

  const selfRig = createCardRig('self')
  const partnerRig = createCardRig('partner')
  const rigs: [CardRig, CardRig] = [selfRig, partnerRig]

  // Bounded CORS-safe image cache
  const imageCache = new Map<string, CachedImageEntry>()

  function requestImage(url: string | null | undefined): HTMLImageElement | null {
    if (!url) return null
    if (options.demoImages) return options.demoImages.get(url) ?? null
    const key = imageKey(url)
    const existing = imageCache.get(key)
    if (existing) {
      imageCache.delete(key)
      imageCache.set(key, existing)
      if (existing.status === 'loaded') return existing.image
      // A renewed signature can recover a download that failed with an expired one.
      if (existing.status === 'loading' || existing.url === url) return null
    } else if (imageCache.size >= MAX_CACHED_IMAGES) {
      const oldestKey = imageCache.keys().next().value
      if (oldestKey) imageCache.delete(oldestKey)
    }
    const entry: CachedImageEntry = { url, status: 'loading', image: null }
    imageCache.set(key, entry)

    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.decoding = 'async'
    let retries = 0
    img.onload = () => {
      if (disposed) return
      entry.status = 'loaded'
      entry.image = img
      refreshTextures(true)
    }
    img.onerror = () => {
      if (disposed) return
      if (retries < IMAGE_RETRIES) {
        retries += 1
        window.setTimeout(() => { if (!disposed) img.src = url }, retries * 800)
        return
      }
      entry.status = 'error'
      refreshTextures(true)
    }
    img.src = url
    return null
  }

  function imageStatus(url: string | null | undefined): CachedImageEntry['status'] {
    if (!url) return 'loaded'
    if (options.demoImages) return options.demoImages.has(url) ? 'loaded' : 'error'
    requestImage(url)
    return imageCache.get(imageKey(url))?.status ?? 'loading'
  }

  function getDisplayedCards(): [Empareja2CharacterCard | null, Empareja2CharacterCard | null] {
    if (state.assignment) {
      return [state.assignment.yourCharacter, state.assignment.partnerCharacter]
    }
    if (state.catalogPairs.length > 0) {
      const safeIndex = cycleIndex % state.catalogPairs.length
      const pair = state.catalogPairs[safeIndex]
      // Preload next pair ahead of transition
      if (state.catalogPairs.length > 1) {
        const nextPair = state.catalogPairs[(safeIndex + 1) % state.catalogPairs.length]
        requestImage(nextPair.characters[0]?.imageUrl)
        requestImage(nextPair.characters[1]?.imageUrl)
      }
      return [pair.characters[0] ?? null, pair.characters[1] ?? null]
    }
    return [null, null]
  }

  let surface: HTMLImageElement | undefined
  const art = createSceneAssets(options.assets)
  art.image('card', image => { surface = image; refreshTextures(true) })

  function refreshTextures(force = false) {
    const [leftCard, rightCard] = getDisplayedCards()
    const isAssigned = state.assignment !== null

    const configs: Array<{ rig: CardRig; card: Empareja2CharacterCard | null; role: string }> = [
      {
        rig: selfRig,
        card: leftCard,
        role: isAssigned ? state.labels.selfRole : state.labels.previewRoleLeft,
      },
      {
        rig: partnerRig,
        card: rightCard,
        role: isAssigned ? state.labels.partnerRole : state.labels.previewRoleRight,
      },
    ]

    for (const item of configs) {
      const status = imageStatus(item.card?.imageUrl)
      const img = requestImage(status === 'error' ? item.card?.fallbackUrl : item.card?.imageUrl)
      const isFocused = state.focusedCard === item.rig.side
      const hint = isAssigned && state.interactive
        ? (isFocused ? state.labels.zoomedHint : state.labels.tapToZoom)
        : ''
      const sig = `${item.card?.name || ''}|${item.card?.imageUrl ? imageKey(item.card.imageUrl) : ''}|${img ? 'img' : status}|${item.role}|${hint}|${isFocused ? '1' : '0'}|${isAssigned ? '1' : '0'}`
      if (!force && item.rig.currentSignature === sig) continue
      item.rig.currentSignature = sig
      if (options.storybook || (item.card?.illustrated && img)) {
        paintStoryCard(item.rig.canvas, item.card, item.role, img, item.rig === selfRig,
          state.labels.loadingCharacter, requestImage(item.card?.sceneUrl))
      } else drawCardFace(
        item.rig.canvas,
        item.card,
        item.role,
        hint,
        img,
        isFocused,
        isAssigned,
        state.labels.loadingCharacter,
        surface,
        false,
        status === 'loading',
      )
      item.rig.texture.needsUpdate = true
    }
    const statuses = configs.map(item => imageStatus(item.card?.imageUrl))
    options.canvas.dataset.charactersStatus = statuses.includes('error') ? 'error'
      : statuses.every(status => status === 'loaded') ? 'ready' : 'loading'
    reportAssetsReady(statuses)
  }

  let assetsReported = false
  function reportAssetsReady(displayed: CachedImageEntry['status'][]) {
    if (assetsReported) return
    const preloaded = (state.preloadUrls ?? []).map(imageStatus)
    if (state.catalogSettled === false) return
    if (options.assets?.card && !surface) return
    if ([...displayed, ...preloaded].includes('loading')) return
    assetsReported = true
    options.onAssetsReady?.()
  }

  let viewportWidth = 1
  let viewportHeight = 1

  function resize() {
    if (disposed) return
    const rect = container.getBoundingClientRect()
    viewportWidth = Math.max(1, Math.round(rect.width))
    viewportHeight = Math.max(1, Math.round(rect.height))
    renderer.setSize(viewportWidth, viewportHeight, false)
    const aspect = viewportWidth / viewportHeight
    camera.aspect = aspect

    // Keep both cards comfortably framed across portrait phones and desktop screens
    const isPortrait = aspect < 0.92
    const targetHalfWidth = isPortrait ? 1.82 : 2.15
    const vFovRad = (camera.fov * Math.PI) / 180
    const distForHeight = (2.35 / 2) / Math.tan(vFovRad / 2)
    const distForWidth = targetHalfWidth / (Math.tan(vFovRad / 2) * Math.max(0.45, aspect))
    camera.position.z = Math.max(4.6, Math.min(9.2, Math.max(distForHeight, distForWidth)))
    if (options.demoImages) {
      // Home widgets can be narrower than a phone or too short for the full zoom.
      camera.position.z = Math.max(camera.position.z, 1.96 / (Math.tan(vFovRad / 2) * aspect), 6.05)
      camera.far = camera.position.z + 30
    }
    camera.position.y = isPortrait && state.assignment && state.interactive && !state.focusedCard ? -0.45 : 0.04
    if (isPortrait && !state.focusedCard && !options.demoImages) camera.position.y += 0.5
    if (options.storybook) {
      camera.position.y = 0
      camera.position.z = Math.max(1.27, 1.91 / aspect) / Math.tan(vFovRad / 2)
    }
    camera.updateProjectionMatrix()
  }

  function computeTargets(side: Empareja2CardSide, aspect: number) {
    const isPortrait = aspect < 0.92
    const isLeft = side === 'self'
    const sign = isLeft ? -1 : 1
    const baseGapX = isPortrait ? 0.86 : 1.08
    const baseY = isPortrait && state.assignment && state.interactive ? 0.42 : 0.06
    const idleFloat = state.reducedMotion ? 0 : Math.sin(elapsedSec * 1.45 + (isLeft ? 0 : Math.PI * 0.7)) * 0.04
    const idleYaw = state.reducedMotion ? 0 : Math.sin(elapsedSec * 0.85 + (isLeft ? 0 : 1.2)) * 0.035

    if (options.storybook) {
      const zoom = state.focusedCard === side
      const other = !!state.focusedCard && !zoom
      const enter = state.reducedMotion ? 0 : Math.max(0, 1 - elapsedSec / 0.72) ** 3
      return {
        x: zoom ? 0 : sign * (other ? 1.54 : 0.91 + enter * 0.55),
        y: zoom ? 0 : idleFloat - enter * 0.45,
        z: zoom ? 0.24 : other ? -0.75 : 0,
        rotX: enter * 0.38, rotY: zoom ? 0 : sign * (enter * 1.55 + swapPulse * 0.42) + idleYaw,
        rotZ: zoom ? 0 : -sign * (0.075 + enter * 0.2),
        scale: zoom ? 1.12 : other ? 0.74 : 1,
      }
    }

    if (state.focusedCard === side) {
      return {
        x: 0,
        y: isPortrait ? 0.18 : 0.06,
        z: 1.45,
        rotX: 0,
        rotY: 0,
        rotZ: 0,
        scale: isPortrait ? 1.24 : 1.32,
      }
    }
    if (state.focusedCard !== null) {
      return {
        x: sign * (baseGapX + 0.55),
        y: baseY - 0.12,
        z: -0.65,
        rotX: 0.04,
        rotY: -sign * 0.24,
        rotZ: -sign * 0.03,
        scale: 0.84,
      }
    }

    const pulseYaw = state.reducedMotion ? 0 : Math.sin(swapPulse * Math.PI) * 0.42 * sign
    const pulseLift = state.reducedMotion ? 0 : Math.sin(swapPulse * Math.PI) * 0.14
    return {
      x: sign * baseGapX,
      y: baseY + idleFloat + pulseLift,
      z: 0,
      rotX: -0.03,
      rotY: -sign * 0.11 + idleYaw + pulseYaw,
      rotZ: sign * 0.025,
      scale: isPortrait ? 0.98 : 1.06,
    }
  }

  function stepAnimation(now: number) {
    if (disposed || contextLost) return
    rafId = window.requestAnimationFrame(stepAnimation)

    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameAt) / 1000))
    lastFrameAt = now

    if (state.tabHidden) {
      return
    }

    elapsedSec += dt

    // Pre-assignment synchronized pair rotation
    if (!state.assignment && state.catalogPairs.length > 1 && !state.reducedMotion) {
      const upcoming = state.catalogPairs[(cycleIndex + 1) % state.catalogPairs.length]
      if (now - lastCycleAt >= CYCLE_INTERVAL_MS
        && upcoming.characters.every(card => imageStatus(card?.imageUrl) !== 'loading')) {
        lastCycleAt = now
        cycleIndex = (cycleIndex + 1) % state.catalogPairs.length
        swapPulse = 1
        refreshTextures()
      }
    }

    if (swapPulse > 0) {
      swapPulse = Math.max(0, swapPulse - dt * 2.4)
    }

    const aspect = viewportWidth / Math.max(1, viewportHeight)
    const lerpRate = state.reducedMotion ? 1 : Math.min(1, dt * 8.5)

    for (const rig of rigs) {
      const target = computeTargets(rig.side, aspect)
      rig.pose.x += (target.x - rig.pose.x) * lerpRate
      rig.pose.y += (target.y - rig.pose.y) * lerpRate
      rig.pose.z += (target.z - rig.pose.z) * lerpRate
      rig.pose.rotX += (target.rotX - rig.pose.rotX) * lerpRate
      rig.pose.rotY += (target.rotY - rig.pose.rotY) * lerpRate
      rig.pose.rotZ += (target.rotZ - rig.pose.rotZ) * lerpRate
      rig.pose.scale += (target.scale - rig.pose.scale) * lerpRate

      rig.group.position.set(rig.pose.x, rig.pose.y, rig.pose.z)
      rig.group.rotation.set(rig.pose.rotX, rig.pose.rotY, rig.pose.rotZ)
      rig.group.scale.setScalar(rig.pose.scale)
    }

    renderer.render(scene, camera)
  }

  // Pointer picking for card zoom
  const raycaster = new Raycaster()
  const pointerNdc = new Vector2()
  let pointerDownPos: { x: number; y: number } | null = null

  const onPointerDown = (event: PointerEvent) => {
    if (!state.interactive || !state.assignment) return
    pointerDownPos = { x: event.clientX, y: event.clientY }
  }

  const onPointerUp = (event: PointerEvent) => {
    if (!state.interactive || !state.assignment || !pointerDownPos) {
      pointerDownPos = null
      return
    }
    const dx = event.clientX - pointerDownPos.x
    const dy = event.clientY - pointerDownPos.y
    pointerDownPos = null
    if (Math.hypot(dx, dy) > 14) return

    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
    pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1

    raycaster.setFromCamera(pointerNdc, camera)
    const hits = raycaster.intersectObjects([selfRig.group, partnerRig.group], true)
    if (hits.length > 0) {
      const side = hits[0].object.userData.cardSide as Empareja2CardSide | undefined
      if (side) {
        onCardTap(side)
        return
      }
    }
    if (state.focusedCard !== null) {
      onBackdropTap()
    }
  }

  const onContextLost = (event: Event) => {
    event.preventDefault()
    contextLost = true
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId)
      rafId = null
    }
    onStatus('lost', 'webglcontextlost')
  }

  const onContextRestored = () => {
    if (disposed) return
    contextLost = false
    refreshTextures(true)
    resize()
    onStatus('ready')
    lastFrameAt = performance.now()
    if (rafId === null) {
      rafId = window.requestAnimationFrame(stepAnimation)
    }
  }

  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('webglcontextlost', onContextLost)
  canvas.addEventListener('webglcontextrestored', onContextRestored)

  const resizeObserver = typeof ResizeObserver !== 'undefined'
    ? new ResizeObserver(() => resize())
    : null
  resizeObserver?.observe(container)
  window.addEventListener('resize', resize)

  refreshTextures(true)
  resize()
  onStatus('ready')
  rafId = window.requestAnimationFrame(stepAnimation)

  return {
    landingPoint() {
      // Project the assigned card into screen coordinates for both camera layouts.
      const bounds = canvas.getBoundingClientRect()
      const pose = selfRig.pose
      const center = new Vector3(pose.x, pose.y, pose.z).project(camera)
      const edge = new Vector3(pose.x + CARD_WIDTH * pose.scale / 2, pose.y, pose.z).project(camera)
      return {
        x: bounds.left + (center.x + 1) * bounds.width / 2,
        y: bounds.top + (1 - center.y) * bounds.height / 2,
        width: Math.abs(edge.x - center.x) * bounds.width,
        angle: -pose.rotZ,
        face: selfRig.canvas,
      }
    },
    updateState(next: Empareja2SceneState) {
      if (disposed) return
      const assignmentChanged =
        (state.assignment === null) !== (next.assignment === null) ||
        state.assignment?.yourCharacter.name !== next.assignment?.yourCharacter.name ||
        state.assignment?.partnerCharacter.name !== next.assignment?.partnerCharacter.name
      const focusChanged = state.focusedCard !== next.focusedCard
      const pairsChanged = state.catalogPairs !== next.catalogPairs
      if (options.demoImages && (assignmentChanged || state.catalogPairs[0]?.characters[0].name !== next.catalogPairs[0]?.characters[0].name)) {
        swapPulse = 1
      }

      if (next.arriving && !state.arriving) {
        // The reveal already brings the cards into view. Avoid a competing entrance rotation.
        elapsedSec = Math.max(elapsedSec, .72)
        swapPulse = 0
      }
      state = next
      if (pairsChanged && cycleIndex >= Math.max(1, state.catalogPairs.length)) {
        cycleIndex = 0
      }
      if (assignmentChanged || focusChanged) {
        resize()
      }
      refreshTextures(assignmentChanged || focusChanged || pairsChanged)
    },
    dispose() {
      art.dispose()
      if (disposed) return
      disposed = true
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
        rafId = null
      }
      resizeObserver?.disconnect()
      window.removeEventListener('resize', resize)
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('webglcontextlost', onContextLost)
      canvas.removeEventListener('webglcontextrestored', onContextRestored)
      imageCache.clear()
      for (const tex of textures) tex.dispose()
      for (const mat of materials) mat.dispose()
      for (const geo of geometries) geo.dispose()
      renderer.dispose()
    },
  }
}
