import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { PrizeOutcome } from '../../core/gameRuntime/contract'
import { createSceneAssets, releaseModel } from '../sceneAssets'
import type { VisualAssets } from '../visualScenario'

export interface T1merSceneVisualState {
  displayValue: string
  counting: boolean
  countingHidden: boolean
  finished: boolean
  prizeOutcome: PrizeOutcome
  paused: boolean
  reducedMotion: boolean
}

export interface T1merBombSceneController {
  updateState: (state: T1merSceneVisualState) => void
  dispose: () => void
}

function drawLedCanvas(
  canvas: HTMLCanvasElement,
  value: string,
  state: T1merSceneVisualState,
) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = canvas.width
  const h = canvas.height

  // Deep recessed glass LED backplate
  ctx.fillStyle = '#060709'
  ctx.fillRect(0, 0, w, h)

  // Subtle horizontal LCD/LED scanlines
  ctx.fillStyle = 'rgba(255,255,255,0.022)'
  for (let y = 0; y < h; y += 6) {
    ctx.fillRect(0, y, w, 2)
  }

  // Diagonal glass reflection sheen
  const grad = ctx.createLinearGradient(0, 0, w * 0.25, h)
  grad.addColorStop(0, 'rgba(255,255,255,0.11)')
  grad.addColorStop(0.35, 'rgba(255,255,255,0.02)')
  grad.addColorStop(0.55, 'rgba(0,0,0,0.0)')
  grad.addColorStop(1, 'rgba(0,0,0,0.42)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, w, h)

  let color = '#ff2a2a'
  let glow = 'rgba(255, 36, 36, 0.92)'
  let ghost = 'rgba(255, 42, 42, 0.08)'
  let label = value
  let statusText = state.counting ? (state.countingHidden ? 'HIDDEN' : 'ARMED') : 'READY'

  if (state.finished) {
    if (state.prizeOutcome === 'won') {
      color = '#22c55e'
      glow = 'rgba(34, 197, 94, 0.92)'
      ghost = 'rgba(34, 197, 94, 0.08)'
      statusText = 'DEFUSED'
    } else if (state.prizeOutcome === 'lost') {
      color = '#f97316'
      glow = 'rgba(249, 115, 22, 0.95)'
      ghost = 'rgba(249, 115, 22, 0.09)'
      statusText = 'DETONATED'
    } else if (state.prizeOutcome === 'pending') {
      color = '#f59e0b'
      glow = 'rgba(245, 158, 11, 0.85)'
      ghost = 'rgba(245, 158, 11, 0.08)'
      statusText = 'LOCKED'
    } else {
      color = '#38bdf8'
      glow = 'rgba(56, 189, 248, 0.85)'
      ghost = 'rgba(56, 189, 248, 0.08)'
      statusText = 'RECORDED'
    }
  } else if (state.countingHidden) {
    color = '#ff3b3b'
    glow = 'rgba(255, 59, 59, 0.95)'
  }

  // Top micro-status strip
  ctx.save()
  ctx.font = '700 24px "Courier New", monospace'
  ctx.textAlign = 'right'
  ctx.textBaseline = 'top'
  ctx.fillStyle = color
  ctx.globalAlpha = 0.78
  ctx.fillText(statusText, w - 28, 18)
  ctx.restore()

  // Dim 88:88.8 ghost segments for authentic digital clock feel
  ctx.save()
  ctx.font = '700 148px "Courier New", monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = ghost
  ctx.fillText('88:88.8', w / 2, h / 2 + 16)
  ctx.restore()

  // Crisp glowing LED digits
  ctx.save()
  ctx.font = '700 148px "Courier New", monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.shadowColor = glow
  ctx.shadowBlur = 32
  ctx.fillStyle = color
  ctx.fillText(label, w / 2, h / 2 + 16)
  ctx.shadowBlur = 10
  ctx.fillText(label, w / 2, h / 2 + 16)
  ctx.restore()
}

export function createT1merBombScene(
  canvas: HTMLCanvasElement,
  options: {
    assets?: VisualAssets
    modelUrl?: string
    onLoaded?: () => void
    onError?: (err: Error) => void
  } = {},
): T1merBombSceneController | null {
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      preserveDrawingBuffer: !!canvas.closest?.('[data-mobile-snapshot]'),
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    })
  } catch (err) {
    options.onError?.(err instanceof Error ? err : new Error('WebGL unavailable'))
    return null
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.15

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40)
  camera.position.set(0.0, 0.42, 4.8)
  camera.lookAt(0.0, 0.06, 0.0)

  // Cold overhead fluorescent key light + warm rim + subtle metallic fill
  const hemiLight = new THREE.HemisphereLight(0xcbeeff, 0x1a2028, 1.05)
  scene.add(hemiLight)

  const keyLight = new THREE.DirectionalLight(0xe4f6ff, 2.5)
  keyLight.position.set(1.1, 4.0, 3.2)
  scene.add(keyLight)

  const rimLight = new THREE.PointLight(0xff3838, 1.6, 10)
  rimLight.position.set(-1.8, 0.7, 2.4)
  scene.add(rimLight)

  const fillLight = new THREE.PointLight(0x88cfff, 0.9, 8)
  fillLight.position.set(2.0, -0.5, 2.2)
  scene.add(fillLight)

  // High-res dynamic LED CanvasTexture bound to TimerScreen mesh
  const ledCanvas = document.createElement('canvas')
  ledCanvas.width = 768
  ledCanvas.height = 320
  const ledTexture = new THREE.CanvasTexture(ledCanvas)
  ledTexture.colorSpace = THREE.SRGBColorSpace
  ledTexture.flipY = false

  let currentState: T1merSceneVisualState = {
    displayValue: '00:00.0',
    counting: false,
    countingHidden: false,
    finished: false,
    prizeOutcome: 'pending',
    paused: false,
    reducedMotion: false,
  }
  drawLedCanvas(ledCanvas, currentState.displayValue, currentState)
  ledTexture.needsUpdate = true

  const pivot = new THREE.Group()
  scene.add(pivot)

  // Stylized explosion burst particles (hidden until verified 'lost')
  const burstGroup = new THREE.Group()
  burstGroup.visible = false
  const sparkGeo = new THREE.SphereGeometry(0.055, 8, 8)
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xff6b2b })
  const sparks: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3 }> = []
  for (let i = 0; i < 18; i++) {
    const mesh = new THREE.Mesh(sparkGeo, sparkMat)
    const theta = (i / 18) * Math.PI * 2
    const phi = (i % 3) * 0.45 - 0.3
    sparks.push({
      mesh,
      vel: new THREE.Vector3(Math.cos(theta), Math.sin(phi) + 0.35, Math.sin(theta)).normalize(),
    })
    burstGroup.add(mesh)
  }
  scene.add(burstGroup)

  let disposed = false
  let modelRoot: THREE.Object3D | null = null
  let ledScreen: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null
  const art = createSceneAssets(options.assets ?? {}, () => {
    if (ledScreen) {
      // A custom case may protrude beyond the recessed original screen.
      ledScreen.material.transparent = true
      ledScreen.material.depthTest = false
      ledScreen.renderOrder = 1
    }
    if (!disposed && currentState.paused) renderer.render(scene, camera)
  })
  let explosionTime = 0
  let lastLedKey = ''

  const loader = new GLTFLoader()
  loader.load(
    options.modelUrl ?? '/games/t1mer/t1mer-device.glb?v=3',
    (gltf) => {
      if (disposed) {
        releaseModel(gltf.scene)
        return
      }
      modelRoot = new THREE.Group()
      modelRoot.add(gltf.scene)
      const screen = gltf.scene.getObjectByName('TimerScreen')
      if (screen instanceof THREE.Mesh) {
        // Lift the live LED out of the swappable case, preserving its original pose.
        modelRoot.attach(screen)
        const materials = Array.isArray(screen.material) ? screen.material : [screen.material]
        for (const material of materials) material.dispose()
        screen.material = new THREE.MeshBasicMaterial({
          map: ledTexture,
          side: THREE.DoubleSide,
          toneMapped: false,
        })
        ledScreen = screen
      }
      modelRoot.rotation.set(0.14, -0.18, 0.02)
      pivot.add(modelRoot)
      art.model('device', gltf.scene)
      if (currentState.paused) renderer.render(scene, camera)
      if (canvas.closest?.('[data-mobile-snapshot]')) canvas.dataset.modelLoaded = 'true'
      options.onLoaded?.()
    },
    undefined,
    (err) => {
      if (!disposed) {
        options.onError?.(err instanceof Error ? err : new Error('Failed to load T1MER 3D model'))
      }
    },
  )

  const resize = () => {
    if (disposed) return
    const width = canvas.clientWidth || 320
    const height = canvas.clientHeight || 260
    const aspect = width / Math.max(height, 1)
    camera.aspect = aspect
    // Adapt camera distance so full bomb + wires + sway never clip horizontally or vertically
    const halfVRad = THREE.MathUtils.degToRad(camera.fov / 2)
    const tanV = Math.tan(halfVRad)
    const zForWidth = 2.05 / (tanV * Math.max(aspect, 0.5))
    const zForHeight = 1.2 / tanV
    camera.position.z = Math.max(zForWidth, zForHeight, 4.4)
    camera.lookAt(0.0, 0.06, 0.0)
    camera.updateProjectionMatrix()
    renderer.setSize(width, height, false)
  }
  resize()

  const resizeObserver =
    typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
  resizeObserver?.observe(canvas)

  let rafId = 0
  let lastTs = performance.now()
  let elapsed = 0

  const renderFrame = (now: number) => {
    if (disposed) return
    rafId = window.requestAnimationFrame(renderFrame)
    const dt = Math.min((now - lastTs) / 1000, 0.1)
    lastTs = now
    if (currentState.paused) return

    elapsed += dt

    // Update rim light color based on verified state
    if (currentState.finished && currentState.prizeOutcome === 'won') {
      rimLight.color.setHex(0x22c55e)
      rimLight.intensity = 2.0
    } else if (currentState.finished && currentState.prizeOutcome === 'lost') {
      rimLight.color.setHex(0xff5a1f)
      rimLight.intensity = 3.2
    } else if (currentState.finished && currentState.prizeOutcome === 'pending') {
      rimLight.color.setHex(0xf59e0b)
      rimLight.intensity = 1.4 + (currentState.reducedMotion ? 0 : Math.sin(elapsed * 3.5) * 0.4)
    } else {
      rimLight.color.setHex(0xff2e2e)
      rimLight.intensity = currentState.counting ? 2.1 : 1.1
    }

    if (modelRoot && !currentState.reducedMotion) {
      if (currentState.finished && currentState.prizeOutcome === 'lost') {
        explosionTime = Math.min(explosionTime + dt, 2.5)
        burstGroup.visible = true
        const spread = Math.min(explosionTime * 2.4, 2.2)
        for (const s of sparks) {
          s.mesh.position.copy(s.vel).multiplyScalar(spread)
          s.mesh.scale.setScalar(Math.max(0.01, 1 - explosionTime * 0.45))
        }
        pivot.position.set(
          Math.sin(elapsed * 55) * Math.max(0, 0.14 - explosionTime * 0.12),
          Math.cos(elapsed * 48) * Math.max(0, 0.1 - explosionTime * 0.08),
          0,
        )
        pivot.rotation.z = Math.min(explosionTime * 0.25, 0.22)
      } else {
        explosionTime = 0
        burstGroup.visible = false
        const shake = currentState.countingHidden ? 0.025 : currentState.counting ? 0.01 : 0
        pivot.position.set(
          shake ? Math.sin(elapsed * 42) * shake : 0,
          Math.sin(elapsed * 1.4) * 0.045,
          0,
        )
        pivot.rotation.y = Math.sin(elapsed * 0.7) * 0.08
        pivot.rotation.z = 0
      }
    } else if (currentState.finished && currentState.prizeOutcome === 'lost') {
      burstGroup.visible = true
    } else {
      burstGroup.visible = false
    }

    renderer.render(scene, camera)
  }

  rafId = window.requestAnimationFrame(renderFrame)

  return {
    updateState(next: T1merSceneVisualState) {
      currentState = next
      const key = `${next.displayValue}|${next.counting}|${next.countingHidden}|${next.finished}|${next.prizeOutcome}`
      if (key !== lastLedKey) {
        lastLedKey = key
        drawLedCanvas(ledCanvas, next.displayValue, next)
        ledTexture.needsUpdate = true
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      window.cancelAnimationFrame(rafId)
      resizeObserver?.disconnect()
      art.dispose()
      if (!ledScreen) ledTexture.dispose()
      if (modelRoot) releaseModel(modelRoot)
      sparkGeo.dispose()
      sparkMat.dispose()
      scene.clear()
      renderer.dispose()
    },
  }
}
