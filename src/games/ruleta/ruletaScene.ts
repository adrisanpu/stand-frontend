import {
  AmbientLight,
  AdditiveBlending,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PointLight,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  WebGLRenderer,
} from 'three'
import type { BufferGeometry, Material, Texture } from 'three'
import { createSceneAssets } from '../sceneAssets'
import type { DefaultAssetSource } from '../defaultAssetSource'
import type { VisualAssets } from '../visualScenario'
import type { RuletaPanelConfig } from './ruletaLogic'
import {
  sampleBallPose,
  sampleWheelAngle,
  spinDurationMs,
  targetWheelAngle,
  TAU,
} from './ruletaWheelMotion'

export type RuletaSceneOptions = {
  defaults?: DefaultAssetSource
  assets?: VisualAssets
  segments: RuletaPanelConfig[]
  accent: string
  reducedMotion: boolean
  onComplete: () => void
  onStatus: (status: 'ready' | 'lost') => void
  onError: (cause: unknown) => void
}

export type RuletaSceneController = {
  spin(index: number): void
  showResult(index: number): void
  setDragOffset(radians: number): void
  reset(): void
  dispose(): void
}

const RADIUS = 0.88
const BOWL_OUTER = 1.12
const FACE_SIZE = 1024
const FALLBACK_COLOR = '#B91C1C'
// Half extent of the framed content (mahogany bowl and brass rim) in world units.
const FRAME = 1.22

function textColor(color: string): string {
  const match = /^#?([\da-f]{6})$/i.exec(color.trim())
  if (!match) return '#FFFFFF'
  const value = parseInt(match[1], 16)
  const luminance = (0.299 * (value >> 16) + 0.587 * ((value >> 8) & 255) + 0.114 * (value & 255)) / 255
  return luminance > 0.62 ? '#111827' : '#FFFFFF'
}

/**
 * Procedural dark mahogany wood grain texture inspired by classic luxury casino wheels.
 * Lightweight (256x256) and fully disposed when the scene unmounts.
 */
function createMahoganyTexture(): { texture: CanvasTexture; canvas: HTMLCanvasElement } {
  const woodCanvas = document.createElement('canvas')
  woodCanvas.width = 256
  woodCanvas.height = 256
  const ctx = woodCanvas.getContext('2d')
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 256, 256)
    grad.addColorStop(0, '#5a1e16')
    grad.addColorStop(0.35, '#43140e')
    grad.addColorStop(0.7, '#642318')
    grad.addColorStop(1, '#36100b')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 42; i++) {
      const y = (i / 42) * 256
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(20, 5, 3, 0.24)' : 'rgba(130, 56, 36, 0.18)'
      ctx.lineWidth = 2 + (i % 3)
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.bezierCurveTo(85, y + Math.sin(i) * 5, 170, y - Math.cos(i) * 5, 256, y)
      ctx.stroke()
    }
  }
  const texture = new CanvasTexture(woodCanvas)
  texture.colorSpace = SRGBColorSpace
  return { texture, canvas: woodCanvas }
}

/** Segment i spans clockwise angles [i, i + 1) * TAU / count measured from the top; wheel.rotation.z = -angle. */
export function createRuletaScene(canvas: HTMLCanvasElement, options: RuletaSceneOptions): RuletaSceneController {
  const { segments, reducedMotion } = options
  const count = segments.length
  if (count < 1) throw new Error('La ruleta necesita al menos un panel.')
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true,
    preserveDrawingBuffer: !!canvas.closest?.('[data-mobile-snapshot]') })
  if (!context) throw new Error('Este dispositivo no permite crear una escena WebGL 2.')

  const geometries: BufferGeometry[] = []
  const materials: Material[] = []
  const textures: Texture[] = []
  const tempCanvases: HTMLCanvasElement[] = []
  let renderer: WebGLRenderer | null = null
  let observer: ResizeObserver | null = null
  let disposed = false
  let lost = false
  let failed = false
  let hidden = document.hidden
  let frame: number | null = null
  let lastTime: number | null = null
  let width = 0
  let height = 0
  let ratio = 0
  let dragOffset = 0
  let spinState: { target: number; elapsed: number } | null = null

  const step = TAU / count
  const duration = spinDurationMs(reducedMotion)
  const scene = new Scene()
  const art = createSceneAssets(options.assets ?? {}, onResize, options.defaults)
  const camera = new PerspectiveCamera(32, 1, 0.1, 50)
  const stand = new Group()
  const wheel = new Group()
  wheel.name = 'ruleta-wheel'
  let ball!: Mesh
  let winner!: Mesh

  function geometry<T extends BufferGeometry>(value: T): T { geometries.push(value); return value }
  function material<T extends Material>(value: T): T { materials.push(value); return value }

  function release(): void {
    if (frame !== null) cancelAnimationFrame(frame)
    frame = null
    observer?.disconnect()
    window.removeEventListener('resize', onResize)
    document.removeEventListener('visibilitychange', onVisibility)
    canvas.removeEventListener('webglcontextlost', onLost)
    canvas.removeEventListener('webglcontextrestored', onRestored)
    art.dispose()
    scene.clear()
    for (const value of geometries) value.dispose()
    for (const value of materials) value.dispose()
    for (const value of textures) value.dispose()
    geometries.length = 0
    materials.length = 0
    textures.length = 0
    for (const c of tempCanvases) c.width = c.height = 0
    tempCanvases.length = 0
    renderer?.dispose()
    renderer = null
  }

  function drawFace(faceCanvas: HTMLCanvasElement, image?: HTMLImageElement): void {
    faceCanvas.width = faceCanvas.height = FACE_SIZE
    const ctx = faceCanvas.getContext('2d')
    if (!ctx) throw new Error('No se pudo crear la textura de etiquetas de la ruleta.')
    const center = FACE_SIZE / 2
    const radius = center
    const fontSize = Math.round(Math.max(20, Math.min(58, radius * step * 0.4)))
    ctx.translate(center, center)

    segments.forEach((segment, index) => {
      const color = segment.color || FALLBACK_COLOR
      const start = index * step - Math.PI / 2
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.arc(0, 0, radius, start, start + step)
      ctx.closePath()
      ctx.fillStyle = color
      ctx.fill()
      if (image) {
        // Preserve segment colors and draw all text and separators above the artwork.
        ctx.save()
        ctx.clip()
        ctx.globalAlpha = 0.32
        ctx.drawImage(image, -center, -center, FACE_SIZE, FACE_SIZE)
        ctx.restore()
      }

      const shade = ctx.createRadialGradient(0, 0, radius * 0.25, 0, 0, radius)
      shade.addColorStop(0, 'rgba(0,0,0,0.28)')
      shade.addColorStop(0.55, 'rgba(255,255,255,0.06)')
      shade.addColorStop(1, 'rgba(0,0,0,0.22)')
      ctx.fillStyle = shade
      ctx.fill()

      ctx.lineWidth = 4
      ctx.strokeStyle = 'rgba(229, 193, 118, 0.85)'
      ctx.stroke()

      ctx.save()
      ctx.rotate(start + step / 2)
      ctx.fillStyle = textColor(color)
      ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`
      ctx.textAlign = 'right'
      ctx.textBaseline = 'middle'
      ctx.fillText(segment.label, radius * 0.86, 0, radius * 0.56)
      ctx.restore()
    })

    ctx.beginPath()
    ctx.arc(0, 0, radius * 0.34, 0, TAU)
    ctx.lineWidth = 10
    ctx.strokeStyle = 'rgba(229, 193, 118, 0.92)'
    ctx.stroke()
  }

  function createFaceTexture(): CanvasTexture {
    const faceCanvas = document.createElement('canvas')
    tempCanvases.push(faceCanvas)
    drawFace(faceCanvas)
    const texture = new CanvasTexture(faceCanvas)
    textures.push(texture)
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 4
    art.image('face', image => {
      drawFace(faceCanvas, image)
      texture.needsUpdate = true
    }, () => faceCanvas)
    return texture
  }

  function build(): void {
    scene.add(new HemisphereLight('#fff6e5', '#1d3b2a', 1.15))
    scene.add(new AmbientLight('#fff1d6', 0.32))
    const key = new DirectionalLight('#fff0d4', 2.45)
    key.position.set(-2.2, 3.2, 4.4)
    scene.add(key)
    const fill = new DirectionalLight('#dce8ff', 0.95)
    fill.position.set(3.2, -1.8, 2.5)
    scene.add(fill)
    const accentGlow = new PointLight(options.accent || '#FACC15', 0.85, 8)
    accentGlow.position.set(0, 1.5, 2.2)
    scene.add(accentGlow)

    stand.rotation.set(-0.22, 0.08, 0)
    scene.add(stand)
    stand.add(wheel)

    const wood = createMahoganyTexture()
    textures.push(wood.texture)
    tempCanvases.push(wood.canvas)

    const mahogany = material(new MeshStandardMaterial({
      map: wood.texture,
      color: '#8f3927',
      metalness: 0.12,
      roughness: 0.24,
    }))
    art.texture('rim', mahogany)
    const darkMahogany = material(new MeshStandardMaterial({
      color: '#34110c',
      metalness: 0.14,
      roughness: 0.34,
    }))
    const chrome = material(new MeshStandardMaterial({
      color: '#dfe5ee',
      metalness: 0.92,
      roughness: 0.16,
    }))
    const gold = material(new MeshStandardMaterial({
      color: '#e5bc68',
      metalness: 0.88,
      roughness: 0.22,
    }))
    const accentMetal = material(new MeshStandardMaterial({
      color: options.accent || '#FACC15',
      metalness: 0.65,
      roughness: 0.28,
    }))

    const bowlBase = new Mesh(
      geometry(new CylinderGeometry(BOWL_OUTER, BOWL_OUTER * 1.04, 0.22, 96)),
      darkMahogany,
    )
    bowlBase.rotation.x = Math.PI / 2
    bowlBase.position.z = -0.11
    stand.add(bowlBase)

    const outerWoodRim = new Mesh(
      geometry(new TorusGeometry(BOWL_OUTER * 0.96, 0.095, 24, 128)),
      mahogany,
    )
    outerWoodRim.position.z = 0.02
    stand.add(outerWoodRim)

    const ballTrackRing = new Mesh(
      geometry(new TorusGeometry(RADIUS + 0.09, 0.055, 16, 128)),
      mahogany,
    )
    ballTrackRing.position.z = 0.005
    stand.add(ballTrackRing)

    const outerGoldTrim = new Mesh(
      geometry(new TorusGeometry(BOWL_OUTER * 1.01, 0.018, 12, 128)),
      gold,
    )
    outerGoldTrim.position.z = 0.05
    stand.add(outerGoldTrim)

    const deflectorGeom = geometry(new CylinderGeometry(0.018, 0.026, 0.036, 4))
    for (let i = 0; i < 8; i++) {
      const dAngle = (i / 8) * TAU + Math.PI / 8
      const deflector = new Mesh(deflectorGeom, i % 2 === 0 ? gold : chrome)
      deflector.position.set(
        Math.sin(dAngle) * (RADIUS + 0.13),
        Math.cos(dAngle) * (RADIUS + 0.13),
        0.055,
      )
      deflector.rotation.x = Math.PI / 2
      deflector.rotation.y = dAngle
      stand.add(deflector)
    }

    const face = new Mesh(
      geometry(new CircleGeometry(RADIUS, 128)),
      material(new MeshStandardMaterial({ map: createFaceTexture(), metalness: 0.08, roughness: 0.45 })),
    )
    face.name = 'ruleta-face'
    face.position.z = 0.002
    wheel.add(face)

    const rotorRim = new Mesh(geometry(new TorusGeometry(RADIUS * 1.005, 0.028, 16, 128)), chrome)
    rotorRim.position.z = 0.02
    wheel.add(rotorRim)

    const pegGeometry = geometry(new CylinderGeometry(0.015, 0.015, 0.06, 10))
    for (let index = 0; index < count; index++) {
      const peg = new Mesh(pegGeometry, gold)
      const angle = index * step
      peg.position.set(Math.sin(angle) * RADIUS * 0.96, Math.cos(angle) * RADIUS * 0.96, 0.035)
      peg.rotation.x = Math.PI / 2
      wheel.add(peg)
    }

    // Keep the segmented face and winner highlight independent of the replaceable hub.
    const hub = new Group()
    wheel.add(hub)
    const coneBase = new Mesh(geometry(new CylinderGeometry(0.16, 0.30, 0.11, 48)), mahogany)
    coneBase.rotation.x = Math.PI / 2
    coneBase.position.z = 0.055
    hub.add(coneBase)

    const accentCollar = new Mesh(geometry(new TorusGeometry(0.24, 0.018, 16, 64)), accentMetal)
    accentCollar.position.z = 0.075
    hub.add(accentCollar)

    const turretStem = new Mesh(geometry(new CylinderGeometry(0.055, 0.12, 0.18, 36)), chrome)
    turretStem.rotation.x = Math.PI / 2
    turretStem.position.z = 0.13
    hub.add(turretStem)

    const armGeom = geometry(new CylinderGeometry(0.014, 0.014, 0.34, 16))
    const armA = new Mesh(armGeom, chrome)
    armA.position.z = 0.18
    hub.add(armA)
    const armB = new Mesh(armGeom, chrome)
    armB.rotation.z = Math.PI / 2
    armB.position.z = 0.18
    hub.add(armB)

    const finial = new Mesh(geometry(new SphereGeometry(0.055, 24, 24)), gold)
    finial.position.z = 0.24
    hub.add(finial)
    art.model('hub', hub)

    winner = new Mesh(
      geometry(new CircleGeometry(RADIUS * 0.99, 32, Math.PI / 2 - step, step)),
      material(new MeshBasicMaterial({
        color: '#fff6d6',
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
        blending: AdditiveBlending,
      })),
    )
    winner.name = 'ruleta-winner'
    winner.position.z = 0.008
    winner.visible = false
    wheel.add(winner)

    ball = new Mesh(
      geometry(new SphereGeometry(0.042, 24, 24)),
      material(new MeshStandardMaterial({
        color: '#f8fafc',
        metalness: 0.25,
        roughness: 0.12,
      })),
    )
    ball.name = 'ruleta-ball'
    ball.visible = false
    stand.add(ball)
    art.model('ball', ball)
  }

  function render(): void {
    if (!renderer || lost) return
    const nextWidth = Math.max(1, canvas.clientWidth)
    const nextHeight = Math.max(1, canvas.clientHeight)
    const nextRatio = Math.min(window.devicePixelRatio || 1, 1.5)
    if (nextWidth !== width || nextHeight !== height || nextRatio !== ratio) {
      width = nextWidth
      height = nextHeight
      ratio = nextRatio
      renderer.setPixelRatio(ratio)
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      const tan = Math.tan((camera.fov * Math.PI) / 360)
      camera.position.set(0, 0, (FRAME / tan) * Math.max(1, 1 / camera.aspect))
      camera.lookAt(0, 0, 0)
      camera.updateProjectionMatrix()
    }
    renderer.render(scene, camera)
  }

  function setBallFromPose(angle: number, radius: number, z: number): void {
    ball.position.set(Math.sin(angle) * radius, Math.cos(angle) * radius, z)
  }

  function pose(angle: number): void {
    wheel.rotation.z = -angle
  }

  function schedule(): void {
    if (frame === null && spinState && !disposed && !lost && !failed && !hidden) {
      frame = requestAnimationFrame(tick)
    }
  }

  function pause(): void {
    if (frame !== null) cancelAnimationFrame(frame)
    frame = null
    lastTime = null
  }

  function fail(cause: unknown): void {
    failed = true
    pause()
    options.onError(cause)
  }

  function tick(timestamp: number): void {
    frame = null
    const active = spinState
    if (!active || disposed || lost || failed || hidden) return
    active.elapsed += lastTime === null ? 0 : Math.max(0, timestamp - lastTime)
    lastTime = timestamp
    try {
      if (active.elapsed >= duration) {
        pose(active.target)
        const settledBall = sampleBallPose(duration, reducedMotion)
        ball.visible = true
        setBallFromPose(settledBall.angle, settledBall.radius, settledBall.z)
        winner.visible = true
        render()
        spinState = null
        lastTime = null
        options.onComplete()
        return
      }
      const angle = sampleWheelAngle(active.target, active.elapsed, reducedMotion)
      pose(angle)
      const bp = sampleBallPose(active.elapsed, reducedMotion)
      ball.visible = true
      setBallFromPose(bp.angle, bp.radius, bp.z)
      render()
    } catch (cause) {
      fail(cause)
      return
    }
    schedule()
  }

  function onResize(): void {
    if (disposed || failed) return
    try { render() } catch (cause) { fail(cause) }
  }
  function onVisibility(): void {
    hidden = document.hidden
    if (hidden) pause()
    else schedule()
  }
  function onLost(event: Event): void {
    if (disposed) return
    event.preventDefault()
    lost = true
    pause()
    options.onStatus('lost')
  }
  function onRestored(): void {
    if (disposed) return
    lost = false
    try {
      width = 0
      render()
    } catch (cause) {
      lost = true
      fail(cause)
      return
    }
    failed = false
    hidden = document.hidden
    options.onStatus('ready')
    schedule()
  }

  try {
    renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true })
    renderer.outputColorSpace = SRGBColorSpace
    build()
    render()
    canvas.addEventListener('webglcontextlost', onLost)
    canvas.addEventListener('webglcontextrestored', onRestored)
    document.addEventListener('visibilitychange', onVisibility)
    if (typeof ResizeObserver === 'undefined') window.addEventListener('resize', onResize)
    else {
      observer = new ResizeObserver(onResize)
      observer.observe(canvas)
    }
  } catch (cause) {
    disposed = true
    release()
    throw cause
  }
  options.onStatus('ready')

  return {
    spin(index) {
      if (disposed || failed) return
      let target: number
      try {
        target = targetWheelAngle(index, count, reducedMotion)
      } catch (cause) {
        options.onError(cause)
        return
      }
      pause()
      dragOffset = 0
      winner.visible = false
      winner.rotation.z = -index * step
      spinState = { target, elapsed: 0 }
      pose(0)
      const startBall = sampleBallPose(0, reducedMotion)
      ball.visible = true
      setBallFromPose(startBall.angle, startBall.radius, startBall.z)
      try { render() } catch (cause) { fail(cause); return }
      schedule()
    },
    showResult(index) {
      if (disposed || failed) return
      let target: number
      try {
        target = targetWheelAngle(index, count, reducedMotion)
      } catch (cause) {
        options.onError(cause)
        return
      }
      pause()
      spinState = null
      dragOffset = 0
      winner.rotation.z = -index * step
      winner.visible = true
      pose(target)
      const settled = sampleBallPose(duration, true)
      ball.visible = true
      setBallFromPose(settled.angle, settled.radius, settled.z)
      try { render() } catch (cause) { fail(cause) }
    },
    setDragOffset(radians) {
      if (disposed || failed || spinState) return
      dragOffset = radians
      pose(dragOffset)
      try { render() } catch (cause) { fail(cause) }
    },
    reset() {
      if (disposed) return
      pause()
      spinState = null
      dragOffset = 0
      winner.visible = false
      ball.visible = false
      pose(0)
      if (failed) return
      try { render() } catch (cause) { fail(cause) }
    },
    dispose() {
      if (disposed) return
      disposed = true
      spinState = null
      release()
    },
  }
}
