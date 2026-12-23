import * as THREE from 'three'
import { createSceneAssets } from '../sceneAssets'
import type { DefaultAssetSource } from '../defaultAssetSource'
import type { VisualAssets } from '../visualScenario'
import { BASKET_PHYSICS, hoopXAt, simulateBasketShotDetailed } from './basketLogic'
import type { BasketShot, BasketShotSimulation } from './basketLogic'

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

export type BasketSceneOptions = {
  defaults?: DefaultAssetSource
  assets?: VisualAssets
  onContextLost?: () => void
  onContextRestored?: () => void
  onScoreCelebration?: () => void
  reducedMotion?: boolean
  paused?: boolean
  transparentBackground?: boolean
}

type CelebrationSpark = {
  mesh: THREE.Mesh
  vx: number
  vy: number
  vz: number
}

const CELEBRATION_MS = 720
const SPARK_COUNT = 14

function createCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  anisotropy = 4,
): THREE.CanvasTexture | null {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  draw(ctx, width, height)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = anisotropy
  texture.needsUpdate = true
  return texture
}

function createSoftShadowTexture(anisotropy = 2): THREE.CanvasTexture | null {
  return createCanvasTexture(128, 128, (ctx, w, h) => {
    const grad = ctx.createRadialGradient(w / 2, h / 2, w * 0.08, w / 2, h / 2, w * 0.5)
    grad.addColorStop(0, 'rgba(12, 6, 3, 0.85)')
    grad.addColorStop(0.55, 'rgba(12, 6, 3, 0.36)')
    grad.addColorStop(1, 'rgba(12, 6, 3, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
  }, anisotropy)
}

function createCourtParquetTexture(anisotropy: number): THREE.CanvasTexture | null {
  // Maps world court plane width = 14.4 (x: -7.2..+7.2), length = 16.8 (z: -6.2..+10.6)
  // UV v=1 is z=-6.2 (baseline top of canvas y=0), v=0 is z=+10.6 (foreground bottom y=h)
  return createCanvasTexture(1024, 1024, (ctx, w, h) => {
    const worldToX = (wx: number) => ((wx + 7.2) / 14.4) * w
    const worldToY = (wz: number) => ((wz + 6.2) / 16.8) * h
    const scaleX = w / 14.4
    const scaleY = h / 16.8

    // Base warm honey maple
    ctx.fillStyle = '#c88440'
    ctx.fillRect(0, 0, w, h)

    // Interlocking vertical hardwood parquet planks
    const cols = 38
    const colW = w / cols
    const plankTones = ['#cf8c46', '#c27e3b', '#d7964f', '#b87534', '#cc8842', '#dda05a']
    for (let c = 0; c < cols; c++) {
      const x = c * colW
      let y = -((c * 73) % 120)
      let row = 0
      while (y < h) {
        const segH = 84 + ((c * 31 + row * 47) % 68)
        const tone = plankTones[(c * 5 + row * 3) % plankTones.length]
        ctx.fillStyle = tone
        ctx.fillRect(x, y, colW + 0.5, segH)

        // Fine wood grain lines along each plank
        ctx.fillStyle = 'rgba(72, 36, 12, 0.08)'
        ctx.fillRect(x + colW * 0.25, y, 1, segH)
        ctx.fillStyle = 'rgba(255, 232, 190, 0.08)'
        ctx.fillRect(x + colW * 0.65, y, 1, segH)

        // Plank butt joint seam
        ctx.fillStyle = 'rgba(66, 33, 10, 0.22)'
        ctx.fillRect(x, y, colW, 1.2)
        y += segH
        row++
      }
      // Vertical plank seam
      ctx.fillStyle = 'rgba(62, 30, 10, 0.2)'
      ctx.fillRect(x, 0, 1.1, h)
    }

    // Subtle overhead arena spotlight glow on the hardwood center
    const sheen = ctx.createRadialGradient(
      worldToX(0), worldToY(-1.2), 40,
      worldToX(0), worldToY(0.5), w * 0.56,
    )
    sheen.addColorStop(0, 'rgba(255, 236, 196, 0.26)')
    sheen.addColorStop(0.5, 'rgba(255, 210, 145, 0.08)')
    sheen.addColorStop(1, 'rgba(26, 14, 10, 0.28)')
    ctx.fillStyle = sheen
    ctx.fillRect(0, 0, w, h)

    // Dark outer apron outside baseline (z < -5.55) and sidelines (|x| > 6.35)
    ctx.fillStyle = '#1b1d28'
    ctx.fillRect(0, 0, w, worldToY(-5.55))
    ctx.fillRect(0, 0, worldToX(-6.35), h)
    ctx.fillRect(worldToX(6.35), 0, w - worldToX(6.35), h)

    // Painted key / lane (semi-translucent terracotta stain so wood planks subtly show through)
    const laneLeft = worldToX(-2.35)
    const laneRight = worldToX(2.35)
    const laneTop = worldToY(-5.55)
    const laneBottom = worldToY(1.05)
    ctx.fillStyle = 'rgba(182, 74, 34, 0.78)'
    ctx.fillRect(laneLeft, laneTop, laneRight - laneLeft, laneBottom - laneTop)

    // Crisp court boundary & markings
    ctx.strokeStyle = 'rgba(250, 246, 238, 0.92)'
    ctx.lineWidth = 4.5

    // Baseline & sidelines
    ctx.beginPath()
    ctx.moveTo(worldToX(-6.35), h)
    ctx.lineTo(worldToX(-6.35), laneTop)
    ctx.lineTo(worldToX(6.35), laneTop)
    ctx.lineTo(worldToX(6.35), h)
    ctx.stroke()

    // Key border rectangle
    ctx.strokeRect(laneLeft, laneTop, laneRight - laneLeft, laneBottom - laneTop)

    // Lane space hash marks along both sides of the key
    const hashZ = [-3.9, -2.85, -1.9, -0.95]
    for (const hz of hashZ) {
      const hy = worldToY(hz)
      ctx.beginPath()
      ctx.moveTo(laneLeft - 14, hy)
      ctx.lineTo(laneLeft, hy)
      ctx.moveTo(laneRight, hy)
      ctx.lineTo(laneRight + 14, hy)
      ctx.stroke()
    }

    // Free-throw circle at z = 1.05
    ctx.save()
    ctx.translate(worldToX(0), laneBottom)
    ctx.scale(scaleX, scaleY)
    ctx.lineWidth = 4.2 / ((scaleX + scaleY) * 0.5)
    ctx.beginPath()
    ctx.arc(0, 0, 1.75, 0, Math.PI, false)
    ctx.stroke()
    ctx.setLineDash([0.28, 0.24])
    ctx.beginPath()
    ctx.arc(0, 0, 1.75, Math.PI, Math.PI * 2, false)
    ctx.stroke()
    ctx.restore()

    // Restricted area arc centered under hoop line (z = -3.0)
    ctx.save()
    ctx.translate(worldToX(0), worldToY(-3.0))
    ctx.scale(scaleX, scaleY)
    ctx.lineWidth = 4 / ((scaleX + scaleY) * 0.5)
    ctx.beginPath()
    ctx.arc(0, 0, 1.25, 0.1 * Math.PI, 0.9 * Math.PI, false)
    ctx.stroke()

    // Three-point arc sweeping across foreground
    ctx.beginPath()
    ctx.arc(0, 0, 5.85, 0.08 * Math.PI, 0.92 * Math.PI, false)
    ctx.stroke()
    ctx.restore()

    // Corner 3-point straight sidelines connecting to baseline
    const cornerX = Math.cos(0.08 * Math.PI) * 5.85
    const cornerZ = -3.0 + Math.sin(0.08 * Math.PI) * 5.85
    ctx.beginPath()
    ctx.moveTo(worldToX(-cornerX), laneTop)
    ctx.lineTo(worldToX(-cornerX), worldToY(cornerZ))
    ctx.moveTo(worldToX(cornerX), laneTop)
    ctx.lineTo(worldToX(cornerX), worldToY(cornerZ))
    ctx.stroke()
  }, anisotropy)
}

function createBleacherSeatsTexture(
  variant: 'lower' | 'upper',
  anisotropy: number,
): THREE.CanvasTexture | null {
  return createCanvasTexture(512, 128, (ctx, w, h) => {
    // Deep stadium riser shadow gradient
    const bg = ctx.createLinearGradient(0, 0, 0, h)
    if (variant === 'lower') {
      bg.addColorStop(0, '#2a1a16')
      bg.addColorStop(0.45, '#1b141a')
      bg.addColorStop(1, '#100d14')
    } else {
      bg.addColorStop(0, '#211518')
      bg.addColorStop(0.5, '#15101a')
      bg.addColorStop(1, '#0c0a12')
    }
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, w, h)

    // Individual stadium seat backs across the tier with subtle aisles
    const seats = 44
    const seatW = w / seats
    for (let i = 0; i < seats; i++) {
      // Concrete aisle gaps
      if (i === 10 || i === 11 || i === 32 || i === 33) {
        ctx.fillStyle = 'rgba(18, 17, 25, 0.92)'
        ctx.fillRect(i * seatW, 0, seatW, h)
        // Subtle warm step guide light along aisle edge
        ctx.fillStyle = 'rgba(255, 198, 120, 0.35)'
        ctx.fillRect(i * seatW + seatW * 0.42, h * 0.65, seatW * 0.16, h * 0.12)
        continue
      }
      const x = i * seatW + 1.4
      const sw = seatW - 2.8
      const occupied = (i * 17 + (variant === 'lower' ? 3 : 7)) % 5 !== 0
      // Seat backrest
      ctx.fillStyle = variant === 'lower'
        ? (i % 3 === 0 ? '#9c4c24' : '#853d1d')
        : (i % 3 === 0 ? '#6e371f' : '#582c1b')
      ctx.fillRect(x, h * 0.24, sw, h * 0.44)
      // Subtle top rim highlight from overhead arena lights
      ctx.fillStyle = variant === 'lower' ? 'rgba(255, 196, 130, 0.28)' : 'rgba(255, 185, 120, 0.16)'
      ctx.fillRect(x, h * 0.24, sw, 3)

      // Subtle blurred spectator silhouette in most seats for stadium atmosphere
      if (occupied) {
        const shade = 22 + ((i * 19) % 26)
        ctx.fillStyle = `rgba(${shade + 12}, ${shade + 4}, ${shade + 16}, 0.72)`
        ctx.beginPath()
        ctx.arc(x + sw * 0.5, h * 0.22, sw * 0.28, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillRect(x + sw * 0.12, h * 0.32, sw * 0.76, h * 0.34)
      }
    }

    // Concrete step nosing strip along bottom of tier
    ctx.fillStyle = 'rgba(255, 224, 176, 0.12)'
    ctx.fillRect(0, h - 5, w, 3)
  }, anisotropy)
}

export class BasketSceneController {
  private readonly renderer: THREE.WebGLRenderer
  private readonly art: ReturnType<typeof createSceneAssets>
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100)
  private readonly hoop = new THREE.Group()
  private readonly hoopRing = new THREE.Group()
  private readonly net = new THREE.Group()
  private readonly ball = new THREE.Group()
  private readonly ballShadow: THREE.Mesh
  private readonly celebrationLight: THREE.PointLight
  private readonly celebrationHalo: THREE.Mesh
  private readonly rimMaterial: THREE.MeshStandardMaterial
  private readonly sparks: CelebrationSpark[] = []
  private readonly resizeObserver: ResizeObserver | null
  private readonly maxAnisotropy: number
  private frame = 0
  private elapsedMs = 0
  private elapsedAt = performance.now()
  private activeSimulation: BasketShotSimulation | null = null
  private flightElapsedMs = 0
  private flightAt = performance.now()
  private scoreFeedbackPlayed = false
  private activeShotKey = ''
  private feedbackUntil = 0
  private disposed = false
  private contextLost = false
  private paused = false
  private reducedMotionOverride: boolean | undefined
  private readonly reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')

  constructor(private readonly canvas: HTMLCanvasElement, private readonly options: BasketSceneOptions = {}) {
    this.reducedMotionOverride = options.reducedMotion
    this.paused = Boolean(options.paused)
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: !!options.transparentBackground, powerPreference: 'low-power',
      preserveDrawingBuffer: !!canvas.closest?.('[data-mobile-snapshot]') })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    this.renderer.setClearColor(0x0c0913, options.transparentBackground ? 0 : 1)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.maxAnisotropy = Math.min(8, this.renderer.capabilities?.getMaxAnisotropy?.() ?? 4)
    this.art = createSceneAssets(options.assets ?? {}, () => {
      if (this.paused) this.renderStaticFrame()
    }, options.defaults)

    // Atmospheric depth haze so distant upper stands and ceiling rafters recede naturally
    this.scene.fog = new THREE.FogExp2(0x110d17, 0.021)

    // Court-level arena perspective: ~40% gleaming hardwood parquet foreground,
    // moving hoop soaring over the painted key, and deep stepped stadium bleachers behind
    this.camera.position.set(0, 3.95, 11.6)
    this.camera.lookAt(0, 1.95, -1.6)

    // Warm indoor arena lighting rig
    this.scene.add(new THREE.HemisphereLight(0xfff0d4, 0x3b2214, 1.35))

    const overheadCourtLight = new THREE.DirectionalLight(0xffe7c2, 1.95)
    overheadCourtLight.position.set(-2.5, 11.5, 5.5)
    this.scene.add(overheadCourtLight)

    const backRimLight = new THREE.DirectionalLight(0xffb566, 0.95)
    backRimLight.position.set(5.5, 8.5, -8.5)
    this.scene.add(backRimLight)

    const courtPoolLight = new THREE.PointLight(0xffdfa8, 18, 22, 1.5)
    courtPoolLight.position.set(0, 8.2, -0.5)
    this.scene.add(courtPoolLight)

    const softShadowTex = createSoftShadowTexture(2)

    this.buildCourt()
    this.buildArenaStands()

    const { rimMaterial, halo, celebrationLight } = this.buildHoop(softShadowTex)
    this.rimMaterial = rimMaterial
    this.celebrationHalo = halo
    this.celebrationLight = celebrationLight
    this.ballShadow = this.createBall(softShadowTex)
    this.buildSparks()
    this.scene.add(this.hoop, this.ball)

    this.resizeObserver = typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => this.resize())
    this.resizeObserver?.observe(canvas)
    window.addEventListener('resize', this.resize)
    canvas.addEventListener('webglcontextlost', this.onContextLost)
    canvas.addEventListener('webglcontextrestored', this.onContextRestored)
    document.addEventListener('visibilitychange', this.onVisibilityChange)
    this.resize()
    if (this.paused) {
      this.renderStaticFrame()
    } else {
      this.scheduleFrame()
    }
  }

  private isReducedMotion(): boolean {
    return this.reducedMotionOverride === true || Boolean(this.reducedMotion?.matches)
  }

  setReducedMotion(value: boolean) {
    this.reducedMotionOverride = value
    if (value) {
      this.feedbackUntil = 0
      this.net.rotation.z = 0
      this.resetCelebrationVisuals()
    }
  }

  setPaused(value: boolean) {
    if (this.paused === value) return
    this.paused = value
    cancelAnimationFrame(this.frame)
    this.frame = 0
    if (this.paused) {
      this.renderStaticFrame()
    } else {
      this.elapsedAt = performance.now()
      this.flightAt = performance.now()
      this.scheduleFrame()
    }
  }

  setElapsedMs(value: number) {
    this.elapsedMs = Math.max(0, value)
    this.elapsedAt = performance.now()
  }

  setActiveShot(shot: BasketShot, flightElapsedMs: number, _made = false) {
    const key = `${shot.atMs}:${shot.vx}:${shot.vy}:${shot.vz}`
    if (key !== this.activeShotKey) {
      this.activeShotKey = key
      this.activeSimulation = simulateBasketShotDetailed(shot)
      this.scoreFeedbackPlayed = false
    }
    this.flightElapsedMs = clamp(flightElapsedMs, 0, BASKET_PHYSICS.stepsPerShot * BASKET_PHYSICS.stepSeconds * 1_000)
    this.flightAt = performance.now()
  }

  clearShot() {
    this.activeShotKey = ''
    this.activeSimulation = null
    this.flightElapsedMs = 0
  }

  dispose = () => {
    if (this.disposed) return
    this.disposed = true
    cancelAnimationFrame(this.frame)
    this.resizeObserver?.disconnect()
    window.removeEventListener('resize', this.resize)
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost)
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored)
    document.removeEventListener('visibilitychange', this.onVisibilityChange)
    this.art.dispose()
    const disposedGeometries = new Set<THREE.BufferGeometry>()
    const disposedMaterials = new Set<THREE.Material>()
    const disposedTextures = new Set<THREE.Texture>()
    this.scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points)) return
      if (!disposedGeometries.has(object.geometry)) {
        disposedGeometries.add(object.geometry)
        object.geometry.dispose()
      }
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      materials.forEach((material) => {
        if (disposedMaterials.has(material)) return
        disposedMaterials.add(material)
        if ('map' in material && material.map && typeof (material.map as THREE.Texture).dispose === 'function') {
          const tex = material.map as THREE.Texture
          if (!disposedTextures.has(tex)) {
            disposedTextures.add(tex)
            tex.dispose()
          }
        }
        material.dispose()
      })
    })
    this.renderer.dispose()
  }

  private scheduleFrame = () => {
    if (!this.disposed && !this.contextLost && !this.paused && !document.hidden) {
      this.frame = requestAnimationFrame(this.renderFrame)
    }
  }

  private onVisibilityChange = () => {
    cancelAnimationFrame(this.frame)
    this.scheduleFrame()
  }

  private onContextLost = (event: Event) => {
    event.preventDefault()
    this.contextLost = true
    cancelAnimationFrame(this.frame)
    this.options.onContextLost?.()
  }

  private onContextRestored = () => {
    this.contextLost = false
    this.resize()
    this.options.onContextRestored?.()
    if (this.paused) {
      this.renderStaticFrame()
    } else {
      this.scheduleFrame()
    }
  }

  private buildCourt() {
    const courtGroup = new THREE.Group()

    // Wide dark arena sub-floor apron surrounding the hardwood court
    const apron = new THREE.Mesh(
      new THREE.PlaneGeometry(42, 34),
      new THREE.MeshStandardMaterial({ color: 0x15141f, roughness: 0.78, metalness: 0.08 }),
    )
    apron.rotation.x = -Math.PI / 2
    apron.position.set(0, -0.015, -3)
    courtGroup.add(apron)

    // 3D maple hardwood parquet playing court with painted key, free-throw circle, and 3-point arc
    const courtTex = createCourtParquetTexture(this.maxAnisotropy)
    const courtMat = new THREE.MeshStandardMaterial({
      color: courtTex ? 0xffffff : 0xc88440,
      map: courtTex,
      roughness: 0.26,
      metalness: 0.06,
    })
    const court = new THREE.Mesh(new THREE.PlaneGeometry(14.4, 16.8), courtMat)
    this.art.texture('court', courtMat)
    court.rotation.x = -Math.PI / 2
    court.position.set(0, 0, 2.2)
    courtGroup.add(court)

    this.scene.add(courtGroup)
  }

  private buildArenaStands() {
    const arena = new THREE.Group()
    const lowerTex = createBleacherSeatsTexture('lower', this.maxAnisotropy)
    const upperTex = createBleacherSeatsTexture('upper', this.maxAnisotropy)

    const lowerFrontMat = new THREE.MeshStandardMaterial({
      color: lowerTex ? 0xffffff : 0x5c2b19,
      map: lowerTex,
      roughness: 0.84,
      metalness: 0.04,
    })
    const upperFrontMat = new THREE.MeshStandardMaterial({
      color: upperTex ? 0xffffff : 0x3b1f1a,
      map: upperTex,
      roughness: 0.88,
      metalness: 0.04,
    })
    const treadMat = new THREE.MeshStandardMaterial({ color: 0x16141e, roughness: 0.86, metalness: 0.08 })
    const structureMat = new THREE.MeshStandardMaterial({ color: 0x171822, roughness: 0.65, metalness: 0.22 })
    const boardMat = new THREE.MeshStandardMaterial({ color: 0x141722, roughness: 0.45, metalness: 0.2 })
    this.art.texture('stands', [lowerFrontMat, upperFrontMat])
    this.art.texture('barrier', boardMat)
    const amberStripMat = new THREE.MeshBasicMaterial({ color: 0xf5a64a })
    const softStripMat = new THREE.MeshBasicMaterial({ color: 0xffe2a8, transparent: true, opacity: 0.72 })

    // Build a modular stepped arena bowl section (courtside LED board + lower tiers + concourse + upper tiers)
    const buildBowlSection = (width: number) => {
      const section = new THREE.Group()

      // Courtside perimeter advertising/LED barrier separating court apron from bleachers
      const barrier = new THREE.Mesh(new THREE.BoxGeometry(width, 0.92, 0.32), boardMat)
      barrier.position.set(0, 0.46, 0)
      section.add(barrier)

      const topTrim = new THREE.Mesh(new THREE.BoxGeometry(width - 0.1, 0.055, 0.35), amberStripMat)
      topTrim.position.set(0, 0.87, 0.01)
      section.add(topTrim)

      const bottomTrim = new THREE.Mesh(new THREE.BoxGeometry(width - 0.1, 0.03, 0.35), softStripMat)
      bottomTrim.position.set(0, 0.08, 0.01)
      section.add(bottomTrim)

      // Stepped lower bowl bleachers (8 real 3D tiers receding away from the court)
      const lowerTiers = 8
      for (let i = 0; i < lowerTiers; i++) {
        const y = 1.15 + i * 0.56
        const z = -1.05 - i * 0.92
        const riser = new THREE.Mesh(new THREE.BoxGeometry(width, 0.56, 0.94), [
          treadMat, treadMat, treadMat, treadMat, lowerFrontMat, treadMat,
        ])
        riser.position.set(0, y, z)
        section.add(riser)
      }

      // Concourse balcony fascia + warm glowing ribbon separating lower and upper bowls
      const concourseY = 5.85
      const concourseZ = -8.5
      const fascia = new THREE.Mesh(new THREE.BoxGeometry(width + 0.2, 0.72, 0.45), structureMat)
      fascia.position.set(0, concourseY, concourseZ)
      section.add(fascia)

      const ribbon = new THREE.Mesh(new THREE.BoxGeometry(width + 0.1, 0.11, 0.48), amberStripMat)
      ribbon.position.set(0, concourseY + 0.04, concourseZ + 0.02)
      section.add(ribbon)

      // Stepped upper bowl bleachers (6 deeper rows receding into arena fog)
      const upperTiers = 6
      for (let i = 0; i < upperTiers; i++) {
        const y = 6.55 + i * 0.68
        const z = -9.45 - i * 1.02
        const riser = new THREE.Mesh(new THREE.BoxGeometry(width + 1.4, 0.68, 1.04), [
          treadMat, treadMat, treadMat, treadMat, upperFrontMat, treadMat,
        ])
        riser.position.set(0, y, z)
        section.add(riser)
      }

      // Architectural arena columns framing the section
      for (const side of [-1, 1]) {
        const column = new THREE.Mesh(new THREE.BoxGeometry(0.48, 12.6, 0.72), structureMat)
        column.position.set(side * (width * 0.5), 6.2, -8.3)
        section.add(column)
      }

      return section
    }

    // Rear center stands directly behind the hoop
    const centerBowl = buildBowlSection(15.6)
    centerBowl.position.set(0, 0, -7.8)
    arena.add(centerBowl)

    // Left & right angled stadium wings wrapping forward around the court for true 3D enclosure
    const leftWing = buildBowlSection(15.2)
    leftWing.position.set(-13.8, 0, -4.1)
    leftWing.rotation.y = 0.52
    arena.add(leftWing)

    const rightWing = buildBowlSection(15.2)
    rightWing.position.set(13.8, 0, -4.1)
    rightWing.rotation.y = -0.52
    arena.add(rightWing)

    // Dark rear arena wall & overhead ceiling roof trusses
    const backWall = new THREE.Mesh(
      new THREE.PlaneGeometry(54, 22),
      new THREE.MeshBasicMaterial({ color: 0x0b0812 }),
    )
    backWall.position.set(0, 10, -24.5)
    backWall.visible = !this.options.transparentBackground
    arena.add(backWall)

    const trussMat = new THREE.MeshStandardMaterial({ color: 0x13141d, roughness: 0.7, metalness: 0.3 })
    for (const tz of [-3.5, -8.8, -14.2]) {
      const girder = new THREE.Mesh(new THREE.BoxGeometry(32, 0.34, 0.36), trussMat)
      girder.position.set(0, 11.8, tz)
      arena.add(girder)
    }

    // Overhead stadium spotlight banks with soft volumetric light cones illuminating the court & hoop
    const fixtureMat = new THREE.MeshBasicMaterial({ color: 0xfff3d4 })
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xffdea6,
      transparent: true,
      opacity: 0.042,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
    for (const lx of [-6.2, -3.1, 0, 3.1, 6.2]) {
      const housing = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.16, 0.42), trussMat)
      housing.position.set(lx, 11.45, -5.6)
      arena.add(housing)

      const lamp = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.24), fixtureMat)
      lamp.rotation.x = Math.PI / 2
      lamp.position.set(lx, 11.35, -5.6)
      arena.add(lamp)

      const beam = new THREE.Mesh(new THREE.ConeGeometry(2.6, 10.2, 16, 1, true), coneMat)
      beam.position.set(lx * 0.72, 6.2, -3.9)
      beam.rotation.x = 0.22
      beam.rotation.z = -lx * 0.032
      arena.add(beam)
    }

    this.scene.add(arena)
  }

  private buildHoop(softShadowTex: THREE.CanvasTexture | null) {
    // Clear acrylic arena backboard with crisp white frame & shooter's square
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xf4f8ff,
      roughness: 0.12,
      metalness: 0.1,
      transparent: true,
      opacity: 0.3,
    })
    const board = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.38, 0.06), glassMat)
    board.position.set(0, 3.34, BASKET_PHYSICS.boardZ)
    this.hoop.add(board)
    this.art.model('backboard', board)

    // Subtle glass specular highlight band across acrylic backboard
    const sheen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.52, 1.24),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.08, depthWrite: false }),
    )
    sheen.position.set(-0.42, 3.34, BASKET_PHYSICS.boardZ + 0.034)
    sheen.rotation.z = -0.22
    this.hoop.add(sheen)

    const borderMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.28,
      metalness: 0.08,
      emissive: 0x262c36,
      emissiveIntensity: 0.38,
    })
    const frameParts: [number, number, number, number, number, number][] = [
      // Outer perimeter
      [0, 4.02, BASKET_PHYSICS.boardZ + 0.036, 2.24, 0.055, 0.03],
      [0, 2.66, BASKET_PHYSICS.boardZ + 0.036, 2.24, 0.055, 0.03],
      [-1.09, 3.34, BASKET_PHYSICS.boardZ + 0.036, 0.055, 1.4, 0.03],
      [1.09, 3.34, BASKET_PHYSICS.boardZ + 0.036, 0.055, 1.4, 0.03],
      // Inner shooter's square
      [0, 3.29, BASKET_PHYSICS.boardZ + 0.038, 0.86, 0.042, 0.025],
      [0, 2.75, BASKET_PHYSICS.boardZ + 0.038, 0.86, 0.042, 0.025],
      [-0.41, 3.02, BASKET_PHYSICS.boardZ + 0.038, 0.042, 0.56, 0.025],
      [0.41, 3.02, BASKET_PHYSICS.boardZ + 0.038, 0.042, 0.56, 0.025],
    ]
    for (const [x, y, z, w, h, d] of frameParts) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), borderMat)
      strip.position.set(x, y, z)
      this.hoop.add(strip)
    }

    // Protective dark arena padding along bottom edge of backboard
    const padMat = new THREE.MeshStandardMaterial({ color: 0x1a1f2b, roughness: 0.68, metalness: 0.14 })
    const bottomPad = new THREE.Mesh(new THREE.BoxGeometry(2.28, 0.12, 0.12), padMat)
    bottomPad.position.set(0, 2.61, BASKET_PHYSICS.boardZ)
    this.hoop.add(bottomPad)

    // Mounting flange connecting rim to backboard
    const bracketMat = new THREE.MeshStandardMaterial({ color: 0xc94d1e, roughness: 0.35, metalness: 0.4 })
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.34), bracketMat)
    bracket.position.set(0, BASKET_PHYSICS.hoopY + 0.03, BASKET_PHYSICS.boardZ + 0.2)
    this.hoop.add(bracket)

    // Metallic anodized orange rim (exact physics radius & center)
    const rimMaterial = new THREE.MeshStandardMaterial({
      color: 0xff6b2c,
      roughness: 0.28,
      metalness: 0.32,
      emissive: 0xff8c2b,
      emissiveIntensity: 0,
    })
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(BASKET_PHYSICS.rimRadius, BASKET_PHYSICS.rimTubeRadius, 12, 44).rotateX(Math.PI / 2),
      rimMaterial,
    )
    ring.position.set(0, BASKET_PHYSICS.hoopY, BASKET_PHYSICS.hoopZ)
    this.hoopRing.add(ring)
    this.art.model('hoop', ring)

    // Warm celebratory light halo around the rim (hidden until basket scored)
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(BASKET_PHYSICS.rimRadius + 0.08, 0.045, 8, 36),
      new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0, depthWrite: false }),
    )
    halo.rotation.x = Math.PI / 2
    halo.position.set(0, BASKET_PHYSICS.hoopY, BASKET_PHYSICS.hoopZ)
    this.hoopRing.add(halo)

    const celebrationLight = new THREE.PointLight(0xffcb66, 0, 9.5)
    celebrationLight.position.set(0, BASKET_PHYSICS.hoopY + 0.25, BASKET_PHYSICS.hoopZ + 0.4)
    this.hoop.add(celebrationLight, this.hoopRing, this.net)

    // Woven white arena net
    const netMaterial = new THREE.LineBasicMaterial({ color: 0xf7f5ec, transparent: true, opacity: 0.92 })
    const top: THREE.Vector3[] = []
    const mid: THREE.Vector3[] = []
    const bottom: THREE.Vector3[] = []
    const strands = 12
    for (let i = 0; i < strands; i++) {
      const angle = (i * Math.PI * 2) / strands
      const midAngle = ((i + 0.5) * Math.PI * 2) / strands
      top.push(new THREE.Vector3(Math.cos(angle) * 0.54, 2.34, BASKET_PHYSICS.hoopZ + Math.sin(angle) * 0.54))
      mid.push(new THREE.Vector3(Math.cos(midAngle) * 0.41, 2.08, BASKET_PHYSICS.hoopZ + Math.sin(midAngle) * 0.41))
      bottom.push(new THREE.Vector3(Math.cos(angle) * 0.31, 1.82, BASKET_PHYSICS.hoopZ + Math.sin(angle) * 0.31))
    }
    for (let i = 0; i < strands; i++) {
      const next = (i + 1) % strands
      this.net.add(new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([top[i], mid[i], top[next]]),
        netMaterial,
      ))
      this.net.add(new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([mid[i], bottom[i], mid[(i + strands - 1) % strands]]),
        netMaterial,
      ))
      this.net.add(new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([mid[i], bottom[next]]),
        netMaterial,
      ))
    }
    this.net.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(bottom), netMaterial))
    this.art.image('net', (image) => {
      // Wrap a transparent weave around an open sleeve, retaining the lines on load failure.
      const map = new THREE.Texture(image)
      map.colorSpace = THREE.SRGBColorSpace
      map.needsUpdate = true
      const sleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(0.54, 0.31, 0.52, 32, 1, true),
        new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, transparent: true, depthWrite: false }),
      )
      sleeve.position.set(0, 2.08, BASKET_PHYSICS.hoopZ)
      for (const line of this.net.children) line.visible = false
      this.net.add(sleeve)
    }, () => {
      const canvas = document.createElement('canvas')
      canvas.width = 1024
      canvas.height = 205
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas unavailable')
      ctx.strokeStyle = '#f7f5ec'
      ctx.lineWidth = 3
      for (let i = -1; i <= strands; i++) {
        const x = i * canvas.width / strands
        const next = (i + 1) * canvas.width / strands
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo((x + next) / 2, canvas.height / 2)
        ctx.lineTo(next, 0)
        ctx.moveTo((x + next) / 2, canvas.height / 2)
        ctx.lineTo(next, canvas.height)
        ctx.lineTo((next * 3 - x) / 2, canvas.height / 2)
        ctx.stroke()
      }
      return canvas
    })

    // Pro arena hydraulic stanchion & padded base gliding across the hardwood baseline
    const support = new THREE.Group()
    this.hoop.add(support)
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x262c3a, roughness: 0.42, metalness: 0.44 })
    const accentMat = new THREE.MeshStandardMaterial({ color: 0xe66524, roughness: 0.45, metalness: 0.2 })

    // Rear steel H-brace behind backboard
    const rearBar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.1, 0.08), steelMat)
    rearBar.position.set(0, 3.16, -4.02)
    support.add(rearBar)

    // Forward-cantilevered hydraulic boom arm
    const boom = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 1.18), steelMat)
    boom.position.set(0, 3.04, -4.52)
    boom.rotation.x = 0.22
    support.add(boom)

    // Padded vertical-angled stanchion mast
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.55, 0.34), padMat)
    mast.position.set(0, 1.68, -5.04)
    mast.rotation.x = -0.06
    support.add(mast)

    // Weighted pro stanchion base gliding right above the parquet baseline
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.62, 1.15), padMat)
    base.position.set(0, 0.34, -5.12)
    support.add(base)

    const baseStripe = new THREE.Mesh(new THREE.BoxGeometry(0.99, 0.08, 1.17), accentMat)
    baseStripe.position.set(0, 0.5, -5.12)
    support.add(baseStripe)
    this.art.model('support', support)

    // Ground contact shadows gliding over the hardwood parquet directly beneath hoop & stanchion
    const hoopFloorShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.5, 1.65),
      new THREE.MeshBasicMaterial({
        color: softShadowTex ? 0xffffff : 0x160a04,
        map: softShadowTex,
        transparent: true,
        opacity: softShadowTex ? 0.38 : 0.22,
        depthWrite: false,
      }),
    )
    hoopFloorShadow.rotation.x = -Math.PI / 2
    hoopFloorShadow.position.set(0, 0.016, -3.35)
    this.hoop.add(hoopFloorShadow)

    const baseFloorShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.75, 1.85),
      new THREE.MeshBasicMaterial({
        color: softShadowTex ? 0xffffff : 0x100804,
        map: softShadowTex,
        transparent: true,
        opacity: softShadowTex ? 0.62 : 0.36,
        depthWrite: false,
      }),
    )
    baseFloorShadow.rotation.x = -Math.PI / 2
    baseFloorShadow.position.set(0, 0.017, -5.1)
    this.hoop.add(baseFloorShadow)

    return { rimMaterial, halo, celebrationLight }
  }

  private createBall(softShadowTex: THREE.CanvasTexture | null) {
    const leatherMat = new THREE.MeshStandardMaterial({
      color: 0xe96626,
      roughness: 0.58,
      metalness: 0.05,
    })
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(BASKET_PHYSICS.ballRadius, 28, 20), leatherMat)
    sphere.castShadow = true
    const seamMaterial = new THREE.MeshStandardMaterial({ color: 0x1e1614, roughness: 0.85 })
    for (let axis = 0; axis < 3; axis++) {
      const seam = new THREE.Mesh(new THREE.TorusGeometry(BASKET_PHYSICS.ballRadius * 0.992, 0.0065, 6, 36), seamMaterial)
      if (axis === 0) seam.rotation.y = Math.PI / 2
      if (axis === 1) seam.rotation.x = Math.PI / 2
      this.ball.add(seam)
    }
    this.ball.add(sphere)
    this.art.model('ball', this.ball)

    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.62),
      new THREE.MeshBasicMaterial({
        color: softShadowTex ? 0xffffff : 0x1a0c05,
        map: softShadowTex,
        transparent: true,
        opacity: softShadowTex ? 0.52 : 0.32,
        depthWrite: false,
      }),
    )
    shadow.rotation.x = -Math.PI / 2
    shadow.position.set(0, 0.018, 4.5)
    this.scene.add(shadow)
    this.ball.position.set(0, 0.65, 4.5)
    return shadow
  }

  private buildSparks() {
    const sparkGeo = new THREE.OctahedronGeometry(0.045, 0)
    for (let i = 0; i < SPARK_COUNT; i++) {
      const angle = (i * Math.PI * 2) / SPARK_COUNT
      const speed = 1.2 + (i % 3) * 0.45
      const sparkMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xffe28a : 0xff9a3c,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
      const mesh = new THREE.Mesh(sparkGeo.clone(), sparkMat)
      mesh.visible = false
      this.hoop.add(mesh)
      this.sparks.push({
        mesh,
        vx: Math.cos(angle) * speed,
        vy: 0.75 + (i % 4) * 0.32,
        vz: Math.sin(angle) * speed * 0.65,
      })
    }
    sparkGeo.dispose()
  }

  private resetCelebrationVisuals() {
    this.celebrationLight.intensity = 0
    this.rimMaterial.emissiveIntensity = 0
    const haloMat = this.celebrationHalo.material as THREE.MeshBasicMaterial
    haloMat.opacity = 0
    this.celebrationHalo.scale.setScalar(1)
    for (const spark of this.sparks) {
      spark.mesh.visible = false
      ;(spark.mesh.material as THREE.MeshBasicMaterial).opacity = 0
    }
  }

  private resize = () => {
    if (this.disposed) return
    const width = Math.max(1, this.canvas.clientWidth)
    const height = Math.max(1, this.canvas.clientHeight)
    const aspect = width / height
    this.renderer.setSize(width, height, false)
    this.camera.aspect = aspect
    // Widen vertical FOV slightly on tall mobile portrait viewports so the full moving hoop,
    // parquet court width, and deep stadium stands stay framed with natural perspective depth
    this.camera.fov = aspect < 0.75 ? clamp(51 - aspect * 13, 41, 47) : 41
    this.camera.updateProjectionMatrix()
    if (this.paused) {
      this.renderStaticFrame()
    }
  }

  private renderStaticFrame() {
    if (this.disposed || this.contextLost) return
    this.hoop.position.x = hoopXAt(this.elapsedMs)
    this.ball.position.set(0, 0.65, 4.5)
    this.ball.rotation.set(0.18, 0.4, 0)
    this.ballShadow.position.set(0, 0.018, 4.5)
    this.ballShadow.scale.setScalar(1)
    ;(this.ballShadow.material as THREE.MeshBasicMaterial).opacity = 0.48
    this.renderer.render(this.scene, this.camera)
  }

  private renderFrame = () => {
    if (this.disposed || this.contextLost || this.paused || document.hidden) return
    const now = performance.now()
    const reduced = this.isReducedMotion()
    const hoopX = hoopXAt(this.elapsedMs + Math.max(0, now - this.elapsedAt))
    const shadowMaterial = this.ballShadow.material as THREE.MeshBasicMaterial
    this.hoop.position.x = hoopX

    if (this.activeSimulation) {
      const flightElapsed = this.flightElapsedMs + Math.max(0, now - this.flightAt)
      const scoredAt = this.activeSimulation.scoredAtMs
      if (!this.scoreFeedbackPlayed && scoredAt !== null && flightElapsed >= scoredAt) {
        this.scoreFeedbackPlayed = true
        this.options.onScoreCelebration?.()
        if (flightElapsed - scoredAt < CELEBRATION_MS && !reduced) {
          this.feedbackUntil = now + CELEBRATION_MS - (flightElapsed - scoredAt)
        }
      }
      const pointIndex = clamp(flightElapsed / 10, 0, this.activeSimulation.trajectory.length - 1)
      const firstIndex = Math.floor(pointIndex)
      const mix = pointIndex - firstIndex
      const first = this.activeSimulation.trajectory[firstIndex]
      const second = this.activeSimulation.trajectory[Math.min(firstIndex + 1, this.activeSimulation.trajectory.length - 1)]
      this.ball.position.set(
        first.x + (second.x - first.x) * mix,
        first.y + (second.y - first.y) * mix,
        first.z + (second.z - first.z) * mix,
      )
      this.ball.rotation.x += 0.018
      this.ball.rotation.z += 0.024
      this.ballShadow.position.x = this.ball.position.x
      this.ballShadow.position.z = this.ball.position.z
      shadowMaterial.opacity = clamp(0.52 - this.ball.position.y * 0.075, 0.08, 0.46)
      const scale = clamp(1.12 - this.ball.position.y * 0.055, 0.56, 1.05)
      this.ballShadow.scale.setScalar(scale)
    } else {
      const bob = reduced ? 0 : Math.sin(now * 0.0042) * 0.032
      this.ball.position.set(0, 0.65 + bob, 4.5)
      this.ball.rotation.set(0.15, reduced ? 0.35 : now * 0.0005, 0)
      this.ballShadow.position.set(0, 0.018, 4.5)
      this.ballShadow.scale.setScalar(1 - bob * 1.4)
      shadowMaterial.opacity = 0.48
    }

    if (this.feedbackUntil > now && !reduced) {
      const progress = clamp(1 - (this.feedbackUntil - now) / CELEBRATION_MS, 0, 1)
      const envelope = Math.sin(progress * Math.PI)
      this.net.rotation.z = Math.sin(progress * Math.PI * 2.5) * 0.16 * (1 - progress)
      this.celebrationLight.intensity = 6.5 * envelope
      this.rimMaterial.emissiveIntensity = 1.45 * envelope
      const haloMat = this.celebrationHalo.material as THREE.MeshBasicMaterial
      haloMat.opacity = 0.85 * (1 - progress)
      this.celebrationHalo.scale.setScalar(1 + progress * 0.55)
      for (const spark of this.sparks) {
        spark.mesh.visible = true
        const t = progress * 0.72
        spark.mesh.position.set(
          spark.vx * t,
          BASKET_PHYSICS.hoopY + spark.vy * t - 2.2 * t * t,
          BASKET_PHYSICS.hoopZ + spark.vz * t,
        )
        spark.mesh.rotation.x += 0.14
        spark.mesh.rotation.y += 0.18
        ;(spark.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - progress * 1.15)
      }
    } else {
      this.net.rotation.z = reduced ? 0 : this.net.rotation.z * 0.82
      this.resetCelebrationVisuals()
    }

    this.renderer.render(this.scene, this.camera)
    this.scheduleFrame()
  }
}

