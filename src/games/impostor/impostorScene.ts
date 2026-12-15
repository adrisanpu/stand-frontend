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

const COVER_CANVAS_W = 512
const COVER_CANVAS_H = 680
const CARD_CANVAS_W = 512
const CARD_CANVAS_H = 640

function drawCoverTexture(canvas: HTMLCanvasElement, coverLabel: string, roundBadge: string) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = canvas.width
  const h = canvas.height

  // Sober contemporary graphite-kraft dossier cover
  const grad = ctx.createLinearGradient(0, 0, w, h)
  grad.addColorStop(0, '#2a2d33')
  grad.addColorStop(0.55, '#22252b')
  grad.addColorStop(1, '#1a1d22')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, w, h)

  // Subtle vertical spine crease on left
  ctx.fillStyle = 'rgba(0, 0, 0, 0.24)'
  ctx.fillRect(0, 0, 26, h)
  ctx.fillStyle = 'rgba(255, 245, 228, 0.06)'
  ctx.fillRect(26, 0, 3, h)

  // Minimal hairline framing border
  ctx.strokeStyle = 'rgba(229, 217, 198, 0.22)'
  ctx.lineWidth = 2
  ctx.strokeRect(46, 44, w - 78, h - 88)

  // Ivory archival label plate centered on cover (strictly non-sensitive static metadata)
  const plateX = 86
  const plateY = 178
  const plateW = w - 156
  const plateH = 196
  ctx.fillStyle = '#ece6da'
  ctx.fillRect(plateX, plateY, plateW, plateH)
  ctx.strokeStyle = '#c8beac'
  ctx.lineWidth = 2
  ctx.strokeRect(plateX + 8, plateY + 8, plateW - 16, plateH - 16)

  ctx.fillStyle = '#5c5850'
  ctx.font = '600 20px system-ui, -apple-system, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(roundBadge.toUpperCase(), plateX + plateW / 2, plateY + 56)

  ctx.fillStyle = '#1b1d21'
  ctx.font = '700 38px system-ui, -apple-system, sans-serif'
  ctx.fillText(coverLabel.toUpperCase(), plateX + plateW / 2, plateY + 114)

  // Thin graphite rule
  ctx.fillStyle = '#9c9385'
  ctx.fillRect(plateX + 54, plateY + 150, plateW - 108, 2)

  // Subtle geometric seal emblem at bottom right (original minimalist line art)
  const cx = w - 118
  const cy = h - 122
  ctx.strokeStyle = 'rgba(218, 192, 146, 0.55)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(cx, cy, 34, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(cx, cy, 24, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(cx - 12, cy)
  ctx.lineTo(cx + 12, cy)
  ctx.moveTo(cx, cy - 12)
  ctx.lineTo(cx, cy + 12)
  ctx.stroke()
}

function drawInteriorCardTexture(canvas: HTMLCanvasElement, open: boolean) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = canvas.width
  const h = canvas.height

  // Warm ivory archival card surface — NEVER paints secret word or role into GPU texture.
  // When closed, wipe to neutral matte paper; when open, subtle archival frame supports accessible DOM overlay.
  ctx.fillStyle = open ? '#f3eee4' : '#e4ddd0'
  ctx.fillRect(0, 0, w, h)

  if (!open) return

  ctx.strokeStyle = 'rgba(42, 45, 51, 0.16)'
  ctx.lineWidth = 2
  ctx.strokeRect(24, 24, w - 48, h - 48)

  // Subtle archival corner ticks
  ctx.strokeStyle = 'rgba(130, 108, 76, 0.42)'
  ctx.lineWidth = 3
  const m = 40
  const l = 20
  ctx.beginPath()
  ctx.moveTo(m, m + l); ctx.lineTo(m, m); ctx.lineTo(m + l, m)
  ctx.moveTo(w - m - l, m); ctx.lineTo(w - m, m); ctx.lineTo(w - m, m + l)
  ctx.moveTo(m, h - m - l); ctx.lineTo(m, h - m); ctx.lineTo(m + l, h - m)
  ctx.moveTo(w - m - l, h - m); ctx.lineTo(w - m, h - m); ctx.lineTo(w - m, h - m - l)
  ctx.stroke()
}

/**
 * Lightweight procedural Three.js 3D investigation dossier folder (< 1,000 triangles, 3 materials, no shadow maps).
 * Privacy invariant: neither cover nor interior WebGL textures ever encode the player's word or role.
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
  renderer.setClearColor(0x000000, 0)

  const scene = new Scene()
  const camera = new PerspectiveCamera(34, 1, 0.1, 40)
  camera.position.set(0, 1.35, 5.1)
  camera.lookAt(0, -0.05, 0)

  // Soft warm contemporary desk lighting (no costly shadow maps)
  const hemiLight = new HemisphereLight(0xfff5e6, 0x1c2028, 1.05)
  scene.add(hemiLight)

  const ambientLight = new AmbientLight(0xf6ede0, 0.42)
  scene.add(ambientLight)

  const deskLamp = new DirectionalLight(0xffe1b8, 1.25)
  deskLamp.position.set(1.2, 4.4, 3.0)
  scene.add(deskLamp)

  const rimLight = new DirectionalLight(0x9fb2cc, 0.35)
  rimLight.position.set(-2.4, 1.6, -2.0)
  scene.add(rimLight)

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
  textures.push(coverTexture)

  const cardCanvas = document.createElement('canvas')
  cardCanvas.width = CARD_CANVAS_W
  cardCanvas.height = CARD_CANVAS_H
  drawInteriorCardTexture(cardCanvas, state.isOpen)
  const cardTexture = new CanvasTexture(cardCanvas)
  cardTexture.colorSpace = SRGBColorSpace
  cardTexture.minFilter = LinearFilter
  cardTexture.magFilter = LinearFilter
  textures.push(cardTexture)

  // 3 lightweight PBR materials
  const folderBodyMat = new MeshStandardMaterial({
    color: new Color('#262a31'),
    roughness: 0.78,
    metalness: 0.06,
  })
  const coverFaceMat = new MeshStandardMaterial({
    map: coverTexture,
    roughness: 0.72,
    metalness: 0.05,
  })
  const ivoryCardMat = new MeshStandardMaterial({
    map: cardTexture,
    roughness: 0.86,
    metalness: 0.02,
  })
  const brassAccentMat = new MeshStandardMaterial({
    color: new Color('#c9a66b'),
    roughness: 0.38,
    metalness: 0.62,
  })
  materials.push(folderBodyMat, coverFaceMat, ivoryCardMat, brassAccentMat)

  // Investigation dossier assembly
  const dossierGroup = new Group()
  dossierGroup.position.set(0, -0.06, 0)
  dossierGroup.rotation.set(-0.24, 0.04, 0)
  scene.add(dossierGroup)

  const folderW = 2.12
  const folderH = 2.74
  const backGeo = new BoxGeometry(folderW, folderH, 0.045)
  geometries.push(backGeo)
  const backCover = new Mesh(backGeo, folderBodyMat)
  backCover.position.set(0, 0, -0.04)
  dossierGroup.add(backCover)

  // Right index tab on back folder board
  const tabGeo = new BoxGeometry(0.16, 0.78, 0.036)
  geometries.push(tabGeo)
  const folderTab = new Mesh(tabGeo, brassAccentMat)
  folderTab.position.set(folderW / 2 + 0.06, 0.62, -0.04)
  dossierGroup.add(folderTab)

  // Interior ivory dossier card resting inside folder
  const cardGeo = new BoxGeometry(folderW - 0.18, folderH - 0.22, 0.02)
  geometries.push(cardGeo)
  const interiorCard = new Mesh(cardGeo, ivoryCardMat)
  interiorCard.position.set(0.02, 0, -0.002)
  dossierGroup.add(interiorCard)

  // Brass clip bar at top of interior card
  const clipGeo = new BoxGeometry(0.54, 0.06, 0.032)
  geometries.push(clipGeo)
  const topClip = new Mesh(clipGeo, brassAccentMat)
  topClip.position.set(0.02, folderH / 2 - 0.16, 0.015)
  dossierGroup.add(topClip)

  // Hinged front flap pivoting cleanly along left spine
  const hingeGroup = new Group()
  hingeGroup.position.set(-folderW / 2, 0, 0.03)
  dossierGroup.add(hingeGroup)

  const flapGeo = new BoxGeometry(folderW, folderH, 0.032)
  geometries.push(flapGeo)
  const frontFlap = new Mesh(flapGeo, folderBodyMat)
  frontFlap.position.set(folderW / 2, 0, 0)
  hingeGroup.add(frontFlap)

  const coverPlateGeo = new PlaneGeometry(folderW - 0.02, folderH - 0.02)
  geometries.push(coverPlateGeo)
  const coverPlate = new Mesh(coverPlateGeo, coverFaceMat)
  coverPlate.position.set(folderW / 2, 0, 0.018)
  hingeGroup.add(coverPlate)

  const interactiveMeshes = [backCover, interiorCard, frontFlap, coverPlate, folderTab]

  // Responsive mobile-first framing (portrait phone, tablet, desktop)
  const resize = () => {
    if (disposed) return
    const width = Math.max(container.clientWidth || window.innerWidth || 360, 1)
    const height = Math.max(container.clientHeight || window.innerHeight || 640, 1)
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    const isNarrow = camera.aspect < 0.75
    camera.position.z = isNarrow ? 6.15 : camera.aspect < 1.1 ? 5.35 : 4.85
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
      const rate = 1 - Math.exp(-9.5 * dt)
      openProgress += (targetOpen - openProgress) * rate
      if (Math.abs(targetOpen - openProgress) < 0.002) openProgress = targetOpen
    }

    // Flap opens smoothly to ~146 deg revealing the interior ivory card
    hingeGroup.rotation.y = -openProgress * 2.55
    // Subtle lift & recenter as dossier opens so the interior card feels balanced
    dossierGroup.position.x = openProgress * 0.24
    dossierGroup.position.y = -0.06 + openProgress * 0.05
    const idleTilt = state.reducedMotion || state.paused ? 0 : Math.sin(elapsed * 0.85) * 0.025
    dossierGroup.rotation.y = 0.04 * (1 - openProgress) + idleTilt
    dossierGroup.rotation.x = -0.24 + openProgress * 0.14

    // Subtle warm lamp cue on the player's turn (discrete, calm, respects reducedMotion)
    const turnBoost = state.isMyTurn
      ? state.reducedMotion
        ? 0.35
        : 0.26 + Math.sin(elapsed * 2.6) * 0.12
      : state.isVoting
      ? 0.14
      : 0
    deskLamp.intensity = 1.2 + turnBoost
    deskLamp.color.setHex(state.isMyTurn ? 0xffddb0 : state.isFinished ? 0xdde5f0 : 0xffe4c4)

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
        drawCoverTexture(coverCanvas, state.coverLabel, state.roundBadge)
        coverTexture.needsUpdate = true
      }
      if (state.isOpen !== lastOpenTexture) {
        lastOpenTexture = state.isOpen
        drawInteriorCardTexture(cardCanvas, state.isOpen)
        cardTexture.needsUpdate = true
      }
    },
    dispose() {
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
