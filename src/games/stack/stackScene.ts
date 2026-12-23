import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  RingGeometry,
  Scene,
  WebGLRenderer,
} from 'three'
import { createSceneAssets } from '../sceneAssets'
import type { VisualAssets } from '../visualScenario'
import {
  createStackSceneSession,
  followStackHeight,
  type StackConfig,
  type StackLayer,
  type StackPlacedEntry,
  type StackRectangle,
  type StackSceneSession,
  type StackSkin,
  type StackSnapshot,
} from './stackLogic'
import { createStackVisuals } from './stackVisuals'

export { createStackSceneSession }
export type { StackPlacedEntry, StackSceneSession }

export type StackSceneOptions = {
  assets?: VisualAssets
  config: StackConfig
  /** Optional persistent in-memory attempt state so WebGL retry never resets progress. */
  session?: StackSceneSession
  reducedMotion?: boolean
  onContextLost: () => void
  onContextRestored: () => void
  onError: (cause: unknown) => void
  onUpdate?: (snapshot: StackSnapshot) => void
  onPauseChange?: (paused: boolean) => void
}

export type StackSceneController = {
  start(config?: StackConfig): void
  place(): void
  setPaused(paused: boolean): void
  dispose(): void
}

const MAX_RENDER_LAYERS = 64
const MAX_RENDER_FRAGMENTS = 12
type Fragment = {
  pizza: Group
  age: number
  velocity: number
  spinX: number
  spinY: number
  spinZ: number
  driftX: number
  driftZ: number
}
type LandEffect = {
  pizza: Group
  age: number
  duration: number
  perfect: boolean
}

type SkinLighting = {
  sky: string
  ground: string
  hemiIntensity: number
  keyColor: string
  keyIntensity: number
  rimColor: string
  rimIntensity: number
  haloColor: string
}

const SKIN_LIGHTING: Record<StackSkin, SkinLighting> = {
  blocks: {
    sky: '#ffffff',
    ground: '#cbd5e1',
    hemiIntensity: 1.45,
    keyColor: '#fffaf2',
    keyIntensity: 2.15,
    rimColor: '#93c5fd',
    rimIntensity: 0.65,
    haloColor: '#f4cf72',
  },
  pizza: {
    sky: '#fff4e0',
    ground: '#8f5838',
    hemiIntensity: 1.4,
    keyColor: '#ffe7c2',
    keyIntensity: 2.25,
    rimColor: '#e87838',
    rimIntensity: 0.7,
    haloColor: '#f4cf72',
  },
  baklava: {
    sky: '#fffcf2',
    ground: '#c8c0a8',
    hemiIntensity: 1.45,
    keyColor: '#fff5df',
    keyIntensity: 2.1,
    rimColor: '#a9cb7a',
    rimIntensity: 0.6,
    haloColor: '#f4cf72',
  },
}

/** Owns GPU resources only; the caller confirms the backend attempt before calling start. */
export function createStackScene(canvas: HTMLCanvasElement, options: StackSceneOptions): StackSceneController {
  const skin: StackSkin = options.config.skin ?? 'blocks'
  const session = options.session ?? createStackSceneSession(options.config)
  const heightScale = session.heightScale
  const visualConfig = (config: StackConfig): StackConfig => ({ ...config, layerHeight: config.layerHeight * heightScale })
  const engine = session.engine
  const context = canvas.getContext('webgl2', { alpha: true, antialias: false,
    preserveDrawingBuffer: !!canvas.closest?.('[data-mobile-snapshot]') })
  if (!context) throw new Error('Este dispositivo no permite crear una escena WebGL 2.')
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: false })
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.04
  const scene = new Scene()
  const camera = new OrthographicCamera(-4, 4, 4, -4, 0.1, 200)
  const visuals = createStackVisuals(skin)
  const lighting = SKIN_LIGHTING[skin]
  const reducedMotion = options.reducedMotion ?? (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
  const perfectGeometry = new RingGeometry(0.94, 1, 48)
  const perfectMaterial = new MeshBasicMaterial({
    color: lighting.haloColor, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending,
  })
  const perfectHalo = new Mesh(perfectGeometry, perfectMaterial)
  perfectHalo.name = 'stack-perfect'
  perfectHalo.rotation.x = -Math.PI / 2
  perfectHalo.visible = false
  scene.add(perfectHalo)
  let perfectAge = 1
  let perfectWidth = 1
  let perfectDepth = 1
  const perfectDuration = reducedMotion ? 0.16 : 0.48
  scene.add(new HemisphereLight(lighting.sky, lighting.ground, lighting.hemiIntensity))
  const light = new DirectionalLight(lighting.keyColor, lighting.keyIntensity)
  light.position.set(-3.5, 8.5, 5.5)
  scene.add(light)
  const rim = new DirectionalLight(lighting.rimColor, lighting.rimIntensity)
  rim.position.set(4.5, 3.5, -5)
  scene.add(rim)

  const pool: Group[] = []
  const layers: Group[] = []
  const fragments: Fragment[] = []
  const landEffects: LandEffect[] = []
  let moving: Group | null = null
  let movingAge = 0
  let movingPrevX = 0
  let movingPrevZ = 0
  let movingTiltX = 0
  let movingTiltZ = 0
  let perfectStreak = 0
  let lightSurge = 0
  let cameraPulse = 0
  let appliedZoom = 1
  let disposed = false
  let lost = false
  let failed = false
  let manualPaused = false
  let hidden = document.hidden
  let blurred = !document.hasFocus()
  let paused = hidden || blurred
  let frame: number | null = null
  let lastTime: number | null = null
  let cameraHeight = session.cameraHeight
  let cameraX = session.cameraX
  let cameraZ = session.cameraZ
  let viewHeight = 4
  let slowFrames = 0
  let fastFrames = 0
  let pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5)
  let width = 0
  let height = 0
  let appliedRatio = 0

  function acquire(layer: StackLayer, source: StackRectangle = layer): Group {
    const pooled = pool.pop()
    const pizza = pooled ?? visuals.create()
    visuals.update(pizza, layer, source, engine.config.layerHeight)
    // Register after the slice has bounds, once per pooled mesh. Its parent scales every cut.
    if (!pooled) art.model('piece', pizza.children[0])
    scene.add(pizza)
    return pizza
  }

  function release(pizza: Group): void {
    for (let i = landEffects.length - 1; i >= 0; i--) {
      if (landEffects[i].pizza === pizza) landEffects.splice(i, 1)
    }
    const mesh = pizza.children[0] as Mesh | undefined
    if (mesh) {
      mesh.position.set(0, 0, 0)
      mesh.rotation.set(0, 0, 0)
      mesh.scale.set(1, 1, 1)
    }
    scene.remove(pizza)
    pool.push(pizza)
  }

  function addLayer(layer: StackLayer, source: StackRectangle = layer, record = true): Group {
    // Only presentation is bounded. Gameplay retains full precision and the entire placement log.
    if (layers.length >= MAX_RENDER_LAYERS) release(layers.shift()!)
    const piece = acquire(layer, source)
    layers.push(piece)
    if (record) {
      if (session.placedLayers.length >= MAX_RENDER_LAYERS) session.placedLayers.shift()
      session.placedLayers.push({ layer: { ...layer }, source: { ...source } })
    }
    return piece
  }

  function triggerLandEffect(pizza: Group, perfect: boolean): void {
    if (reducedMotion) return
    landEffects.push({
      pizza,
      age: 0,
      duration: perfect ? 0.28 : 0.22,
      perfect,
    })
  }

  function syncMoving(deltaTime = 0): void {
    const layer = engine.moving
    if (!layer) {
      if (moving) release(moving)
      moving = null
      movingAge = 0
      movingTiltX = 0
      movingTiltZ = 0
      return
    }
    const spawned = !moving
    if (!moving) {
      moving = acquire(layer)
      movingAge = 0
      movingPrevX = layer.x
      movingPrevZ = layer.z
      movingTiltX = 0
      movingTiltZ = 0
    }
    moving.position.set(layer.x, layer.y, layer.z)
    const mesh = moving.children[0] as Mesh | undefined
    if (!mesh) return
    if (reducedMotion) {
      mesh.position.set(0, 0, 0)
      mesh.rotation.set(0, 0, 0)
      mesh.scale.set(1, 1, 1)
      return
    }
    movingAge += deltaTime
    // Crisp spawn ease-out pop so each new block enters with tactile presence.
    const spawnProgress = spawned ? 0 : Math.min(1, movingAge / 0.13)
    const spawnEase = 1 - (1 - spawnProgress) ** 3
    const scale = 0.93 + 0.07 * spawnEase
    mesh.scale.set(scale, scale, scale)
    // Velocity-coupled subtle banking tilt & gentle hover bob while gliding.
    let targetTiltZ = 0
    let targetTiltX = 0
    if (deltaTime > 0.0001) {
      const vx = (layer.x - movingPrevX) / deltaTime
      const vz = (layer.z - movingPrevZ) / deltaTime
      targetTiltZ = Math.max(-0.028, Math.min(0.028, -vx * 0.006))
      targetTiltX = Math.max(-0.028, Math.min(0.028, vz * 0.006))
    }
    movingPrevX = layer.x
    movingPrevZ = layer.z
    const blend = deltaTime > 0 ? 1 - Math.exp(-16 * deltaTime) : 0
    movingTiltZ += (targetTiltZ - movingTiltZ) * blend
    movingTiltX += (targetTiltX - movingTiltX) * blend
    mesh.rotation.set(movingTiltX, 0, movingTiltZ)
    mesh.position.set(0, Math.sin(movingAge * 6.5) * 0.018 * spawnEase, 0)
  }

  function updateCamera(deltaTime: number): void {
    const target = engine.top.y
    cameraHeight = followStackHeight(cameraHeight, target, deltaTime)
    cameraX = followStackHeight(cameraX, engine.top.x, deltaTime)
    cameraZ = followStackHeight(cameraZ, engine.top.z, deltaTime)
    session.cameraHeight = cameraHeight
    session.cameraX = cameraX
    session.cameraZ = cameraZ
    camera.position.set(7 + cameraX, 7 + cameraHeight, 7 + cameraZ)
    camera.lookAt(cameraX, cameraHeight, cameraZ)
    while (layers.length > 1 && layers[0].position.y < cameraHeight - viewHeight * 2) {
      release(layers.shift()!)
    }
  }

  function render(): void {
    if (disposed || lost) return
    const nextWidth = Math.max(1, canvas.clientWidth)
    const nextHeight = Math.max(1, canvas.clientHeight)
    const cap = Math.min(window.devicePixelRatio || 1, 1.5)
    pixelRatio = Math.min(pixelRatio, cap)
    if (width !== nextWidth || height !== nextHeight || appliedRatio !== pixelRatio) {
      width = nextWidth
      height = nextHeight
      appliedRatio = pixelRatio
      renderer.setPixelRatio(pixelRatio)
      renderer.setSize(width, height, false)
      const aspect = width / height
      viewHeight = Math.max(4.3, (engine.config.movementRange + Math.max(engine.config.initialWidth, engine.config.initialDepth)) * 0.75 / aspect)
      camera.left = -viewHeight * aspect
      camera.right = viewHeight * aspect
      camera.top = viewHeight
      camera.bottom = -viewHeight
      camera.updateProjectionMatrix()
    }
    renderer.render(scene, camera)
  }

  function emit(): void {
    if (!disposed) options.onUpdate?.(engine.snapshot)
  }

  function cancelFrame(): void {
    if (frame !== null) cancelAnimationFrame(frame)
    frame = null
    lastTime = null
  }

  function animate(): boolean {
    return engine.state === 'PLAYING' || engine.state === 'PLACING' || fragments.length > 0 ||
      landEffects.length > 0 || lightSurge > 0.004 || cameraPulse > 0.0005 ||
      perfectHalo.visible || Math.abs(cameraHeight - engine.top.y) > 0.001 ||
      Math.abs(cameraX - engine.top.x) > 0.001 || Math.abs(cameraZ - engine.top.z) > 0.001
  }

  function schedule(): void {
    if (!disposed && !paused && !lost && !failed && frame === null && animate()) {
      frame = requestAnimationFrame(tick)
    }
  }

  function refreshPause(): void {
    const next = manualPaused || hidden || blurred || lost || failed
    engine.setPaused(next)
    if (next === paused) return
    paused = next
    cancelFrame()
    slowFrames = 0
    fastFrames = 0
    options.onPauseChange?.(paused)
    schedule()
  }

  function fail(cause: unknown): void {
    failed = true
    refreshPause()
    cancelFrame()
    options.onError(cause)
  }

  function adaptResolution(deltaTime: number): void {
    if (deltaTime <= 0) return
    slowFrames = deltaTime > 1 / 40 ? slowFrames + 1 : 0
    fastFrames = deltaTime < 1 / 55 ? fastFrames + 1 : 0
    const cap = Math.min(window.devicePixelRatio || 1, 1.5)
    if (slowFrames >= 45) {
      pixelRatio = Math.max(Math.min(0.75, cap), pixelRatio - 0.15)
      slowFrames = 0
    } else if (fastFrames >= 240) {
      pixelRatio = Math.min(cap, pixelRatio + 0.1)
      fastFrames = 0
    }
  }

  function tick(timestamp: number): void {
    frame = null
    if (disposed || paused || lost || failed) return
    const deltaTime = lastTime === null ? 0 : Math.max(0, (timestamp - lastTime) / 1000)
    lastTime = timestamp
    try {
      const changed = engine.update(deltaTime)
      syncMoving(deltaTime)
      if (perfectHalo.visible) {
        perfectAge += deltaTime
        const progress = Math.min(1, perfectAge / perfectDuration)
        const streakBoost = Math.min(0.24, Math.max(0, perfectStreak - 1) * 0.05)
        const expansion = reducedMotion ? 1 : 1 + (0.28 + streakBoost) * (1 - (1 - progress) ** 3)
        perfectHalo.scale.set(perfectWidth * expansion, perfectDepth * expansion, 1)
        perfectMaterial.opacity = 0.85 * (1 - progress) ** 2
        perfectHalo.visible = progress < 1
      }
      // Elastic squash-and-settle on newly placed blocks (child Mesh only, leaving logical Group untouched).
      for (let i = landEffects.length - 1; i >= 0; i--) {
        const effect = landEffects[i]
        effect.age += deltaTime
        const mesh = effect.pizza.children[0] as Mesh | undefined
        const t = Math.min(1, effect.age / effect.duration)
        if (!mesh || t >= 1) {
          if (mesh) {
            mesh.position.set(0, 0, 0)
            mesh.scale.set(1, 1, 1)
          }
          landEffects.splice(i, 1)
        } else {
          const damp = Math.exp(-6.2 * t)
          const wave = Math.cos(t * Math.PI * 2.5)
          const amplitude = effect.perfect ? 0.16 : 0.12
          const sy = 1 - amplitude * damp * wave
          const sxz = 1 + (effect.perfect ? 0.055 : 0.035) * damp * wave
          mesh.scale.set(sxz, sy, sxz)
          mesh.position.set(0, (sy - 1) * 0.5, 0)
        }
      }
      // Smooth studio light surge & subtle tactile camera zoom pulse on placement.
      if (lightSurge > 0) {
        lightSurge = Math.max(0, lightSurge - deltaTime * 3.8)
        light.intensity = lighting.keyIntensity + lightSurge * 1.15
        rim.intensity = lighting.rimIntensity + lightSurge * 0.75
      } else if (light.intensity !== lighting.keyIntensity) {
        light.intensity = lighting.keyIntensity
        rim.intensity = lighting.rimIntensity
      }
      if (cameraPulse > 0) {
        cameraPulse = Math.max(0, cameraPulse - deltaTime * 0.085)
      }
      const targetZoom = reducedMotion ? 1 : 1 + cameraPulse
      if (Math.abs(appliedZoom - targetZoom) > 0.0001) {
        appliedZoom = targetZoom
        camera.zoom = appliedZoom
        camera.updateProjectionMatrix()
      }
      for (let i = fragments.length - 1; i >= 0; i--) {
        const fragment = fragments[i]
        fragment.age += deltaTime
        fragment.pizza.position.y += fragment.velocity * deltaTime - 4.9 * deltaTime * deltaTime
        fragment.velocity -= 9.8 * deltaTime
        fragment.pizza.position.x += fragment.driftX * deltaTime
        fragment.pizza.position.z += fragment.driftZ * deltaTime
        fragment.pizza.rotation.x += fragment.spinX * deltaTime
        fragment.pizza.rotation.y += fragment.spinY * deltaTime
        fragment.pizza.rotation.z += fragment.spinZ * deltaTime
        if (!reducedMotion && fragment.age > 1.2) {
          const fade = Math.max(0.05, 1 - (fragment.age - 1.2) / 1.3)
          const mesh = fragment.pizza.children[0] as Mesh | undefined
          if (mesh) mesh.scale.set(fade, fade, fade)
        }
        if (fragment.age > 2.5 || fragment.pizza.position.y < cameraHeight - viewHeight * 2) {
          release(fragment.pizza)
          fragments.splice(i, 1)
        }
      }
      updateCamera(deltaTime)
      adaptResolution(deltaTime)
      if (changed) emit()
      render()
    } catch (cause) {
      fail(cause)
    }
    schedule()
  }

  const onResize = () => {
    try { render() } catch (cause) { fail(cause) }
  }
  const art = createSceneAssets(options.assets ?? {}, onResize)
  const onVisibility = () => { hidden = document.hidden; refreshPause() }
  const onBlur = () => { blurred = true; refreshPause() }
  const onFocus = () => { blurred = false; hidden = document.hidden; refreshPause() }
  const onLost = (event: Event) => {
    if (disposed) return
    event.preventDefault()
    lost = true
    refreshPause()
    options.onContextLost()
  }
  const onRestored = () => {
    if (disposed) return
    lost = false
    try {
      // Three reuploads the shared resources. World objects and the consumed attempt are unchanged.
      width = 0
      render()
      failed = false
      hidden = document.hidden
      refreshPause()
      options.onContextRestored()
      schedule()
    } catch (cause) {
      lost = true
      fail(cause)
    }
  }
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onResize)

  function dispose(): void {
    if (disposed) return
    disposed = true
    cancelFrame()
    observer?.disconnect()
    window.removeEventListener('resize', onResize)
    window.removeEventListener('blur', onBlur)
    window.removeEventListener('focus', onFocus)
    document.removeEventListener('visibilitychange', onVisibility)
    canvas.removeEventListener('webglcontextlost', onLost)
    canvas.removeEventListener('webglcontextrestored', onRestored)
    art.dispose()
    scene.clear()
    layers.length = 0
    fragments.length = 0
    landEffects.length = 0
    pool.length = 0
    moving = null
    perfectStreak = 0
    lightSurge = 0
    cameraPulse = 0
    visuals.dispose()
    perfectGeometry.dispose()
    perfectMaterial.dispose()
    renderer.dispose()
  }

  const controller: StackSceneController = {
    start(config) {
      if (disposed || failed) return
      try {
        if (!engine.start(config && visualConfig(config))) return
        for (const layer of layers) release(layer)
        layers.length = 0
        landEffects.length = 0
        perfectStreak = 0
        lightSurge = 0
        cameraPulse = 0
        if (appliedZoom !== 1) {
          appliedZoom = 1
          camera.zoom = 1
          camera.updateProjectionMatrix()
        }
        light.intensity = lighting.keyIntensity
        rim.intensity = lighting.rimIntensity
        session.placedLayers.length = 0
        addLayer(engine.top)
        width = 0
        syncMoving()
        emit()
        render()
        schedule()
      } catch (cause) { fail(cause) }
    },
    place() {
      if (disposed || paused || failed || lost) return
      try {
        const original = engine.moving ? { ...engine.moving } : null
        const cut = engine.place()
        if (!cut) return
        syncMoving()
        if (cut.retained) {
          // Perfect snaps translate the whole pizza; imperfect cuts keep the source's UV frame.
          const placed = addLayer(engine.top, cut.placement.perfect ? engine.top : original!)
          triggerLandEffect(placed, cut.placement.perfect)
          if (!reducedMotion) {
            lightSurge = cut.placement.perfect ? Math.min(1.4, 0.9 + perfectStreak * 0.14) : 0.42
            cameraPulse = cut.placement.perfect ? 0.016 : 0.007
          }
        }
        if (cut.placement.perfect) {
          perfectStreak += 1
          perfectAge = 0
          perfectWidth = engine.top.width * 0.65
          perfectDepth = engine.top.depth * 0.75
          perfectHalo.position.set(engine.top.x, cut.y + engine.config.layerHeight * 0.5 + 0.025, engine.top.z)
          perfectHalo.scale.set(perfectWidth, perfectDepth, 1)
          perfectMaterial.opacity = 0.85
          perfectHalo.visible = true
        } else {
          perfectStreak = 0
        }
        for (const fragment of cut.fragments) {
          if (fragments.length >= MAX_RENDER_FRAGMENTS) release(fragments.shift()!.pizza)
          const sign = Math.sign(cut.placement.offset) || 1
          const baseSpin = reducedMotion ? 0 : sign * 2.6
          fragments.push({
            pizza: acquire({ ...fragment, y: cut.y }, original!),
            age: 0,
            velocity: -0.25,
            spinX: cut.placement.axis === 'z' ? baseSpin : baseSpin * 0.55,
            spinY: reducedMotion ? 0 : sign * 0.9,
            spinZ: cut.placement.axis === 'x' ? -baseSpin : baseSpin * 0.55,
            driftX: cut.placement.axis === 'x' ? sign * 0.72 : 0,
            driftZ: cut.placement.axis === 'z' ? sign * 0.72 : 0,
          })
        }
        emit()
        render()
        schedule()
      } catch (cause) { fail(cause) }
    },
    setPaused(value) {
      if (disposed) return
      manualPaused = value
      refreshPause()
    },
    dispose,
  }

  try {
    engine.setPaused(paused)
    if (session.placedLayers.length === 0) {
      addLayer(engine.top)
    } else {
      for (const entry of session.placedLayers) {
        addLayer(entry.layer, entry.source, false)
      }
    }
    syncMoving()
    updateCamera(0)
    render()
    canvas.addEventListener('webglcontextlost', onLost)
    canvas.addEventListener('webglcontextrestored', onRestored)
    window.addEventListener('resize', onResize)
    window.addEventListener('blur', onBlur)
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)
    observer?.observe(canvas)
    emit()
    if (paused) options.onPauseChange?.(true)
    schedule()
  } catch (cause) {
    dispose()
    throw cause
  }
  return controller
}
