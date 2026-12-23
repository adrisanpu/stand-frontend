import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { getPrizeModel, type PrizeModelId } from '../prizeModels'

const MAX_ACTIVE_WEBGL_VIEWERS = 3
let activeWebGLViewers = 0

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function canUseWebGL(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false
  if (prefersReducedMotion()) return false
  if (activeWebGLViewers >= MAX_ACTIVE_WEBGL_VIEWERS) return false
  try {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl')
    if (!gl) return false
    const ext = gl.getExtension('WEBGL_lose_context')
    ext?.loseContext()
    return true
  } catch {
    return false
  }
}

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh
    if (mesh.geometry) mesh.geometry.dispose()
    const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []
    for (const mat of materials) {
      for (const value of Object.values(mat)) {
        if (value && typeof value === 'object' && 'isTexture' in value && typeof (value as THREE.Texture).dispose === 'function') {
          (value as THREE.Texture).dispose()
        }
      }
      mat.dispose()
    }
  })
}

export interface PrizeModelViewerProps {
  modelId?: PrizeModelId | null
  alt: string
  animated?: boolean
  className?: string
  imgClassName?: string
}

export default function PrizeModelViewer({
  modelId,
  alt,
  animated = true,
  className = '',
  imgClassName = 'h-full w-full object-contain',
}: PrizeModelViewerProps) {
  const meta = getPrizeModel(modelId)
  const glbUrl = meta?.glbUrl
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [ready3d, setReady3d] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(() => prefersReducedMotion())

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReducedMotion(media.matches)
    onChange()
    media.addEventListener?.('change', onChange)
    return () => media.removeEventListener?.('change', onChange)
  }, [])

  useEffect(() => {
    setReady3d(false)
    if (!glbUrl || !animated || reducedMotion) return
    const container = containerRef.current
    if (!container || !canUseWebGL()) return

    let disposed = false
    let rafId: number | null = null
    let inView = true
    let renderer: THREE.WebGLRenderer | null = null
    let pmrem: THREE.PMREMGenerator | null = null
    let envTarget: THREE.WebGLRenderTarget | null = null
    let loadedRoot: THREE.Object3D | null = null
    let mixer: THREE.AnimationMixer | null = null

    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' })
    } catch {
      return
    }

    activeWebGLViewers += 1
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.15
    renderer.domElement.className = 'absolute inset-0 block h-full w-full pointer-events-none select-none'
    renderer.domElement.setAttribute('aria-hidden', 'true')
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 30)
    camera.position.set(0, 0.65, 3.35)
    camera.lookAt(0, 0, 0)

    pmrem = new THREE.PMREMGenerator(renderer)
    const roomEnv = new RoomEnvironment()
    envTarget = pmrem.fromScene(roomEnv, 0.04)
    scene.environment = envTarget.texture
    roomEnv.dispose()

    const ambient = new THREE.AmbientLight(0xffffff, 0.55)
    scene.add(ambient)
    const key = new THREE.DirectionalLight(0xfff6ea, 1.5)
    key.position.set(2.5, 3.5, 3.0)
    scene.add(key)
    const rim = new THREE.DirectionalLight(0x9ec5ff, 0.85)
    rim.position.set(-2.5, 1.8, -2.5)
    scene.add(rim)

    const pivot = new THREE.Group()
    scene.add(pivot)

    const resize = () => {
      if (!renderer || disposed) return
      const width = Math.max(container.clientWidth || 160, 64)
      const height = Math.max(container.clientHeight || 160, 64)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setSize(width, height, false)
    }
    resize()

    const resizeObserver = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(resize)
      : null
    resizeObserver?.observe(container)

    const intersectionObserver = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((entries) => {
          inView = entries.some((entry) => entry.isIntersecting)
        }, { threshold: 0.05 })
      : null
    intersectionObserver?.observe(container)

    const onContextLost = (event: Event) => {
      event.preventDefault()
      setReady3d(false)
    }
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false)

    const clock = new THREE.Clock()
    let elapsed = 0
    const renderFrame = () => {
      if (disposed || !renderer) return
      rafId = window.requestAnimationFrame(renderFrame)
      if (!inView || document.hidden) {
        clock.getDelta()
        return
      }
      const dt = Math.min(clock.getDelta(), 0.05)
      if (mixer) {
        mixer.update(dt)
      } else if (loadedRoot) {
        elapsed += dt
        pivot.rotation.y = elapsed * 0.9
        pivot.position.y = Math.sin(elapsed * 1.8) * 0.05
      }
      renderer.render(scene, camera)
    }

    const loader = new GLTFLoader()
    loader.load(
      glbUrl,
      (gltf) => {
        if (disposed || !renderer) {
          disposeObject3D(gltf.scene)
          return
        }
        loadedRoot = gltf.scene
        const box = new THREE.Box3().setFromObject(loadedRoot)
        const size = new THREE.Vector3()
        const center = new THREE.Vector3()
        box.getSize(size)
        box.getCenter(center)
        const maxDim = Math.max(size.x, size.y, size.z, 0.001)
        const scale = 1.65 / maxDim
        loadedRoot.scale.setScalar(scale)
        loadedRoot.position.sub(center.multiplyScalar(scale))
        pivot.add(loadedRoot)

        if (gltf.animations && gltf.animations.length > 0) {
          mixer = new THREE.AnimationMixer(loadedRoot)
          const clip = gltf.animations.find((a) => a.name === 'IdleSpin') ?? gltf.animations[0]
          const action = mixer.clipAction(clip)
          action.setLoop(THREE.LoopRepeat, Infinity)
          action.timeScale = 0.72
          action.play()
        }

        resize()
        renderer.render(scene, camera)
        setReady3d(true)
        clock.start()
        renderFrame()
      },
      undefined,
      () => {
        if (!disposed) setReady3d(false)
      },
    )

    return () => {
      disposed = true
      if (rafId !== null) window.cancelAnimationFrame(rafId)
      resizeObserver?.disconnect()
      intersectionObserver?.disconnect()
      renderer?.domElement.removeEventListener('webglcontextlost', onContextLost)
      mixer?.stopAllAction()
      if (loadedRoot) disposeObject3D(loadedRoot)
      envTarget?.dispose()
      pmrem?.dispose()
      if (renderer) {
        renderer.dispose()
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement)
        }
      }
      activeWebGLViewers = Math.max(0, activeWebGLViewers - 1)
    }
  }, [glbUrl, animated, reducedMotion])

  if (!meta) return null

  return (
    <div
      ref={containerRef}
      data-testid="prize-model-viewer"
      data-model-id={meta.id}
      data-mode={ready3d ? '3d' : 'static'}
      className={`relative flex items-center justify-center overflow-hidden ${className}`}
    >
      <img
        src={meta.previewUrl}
        alt={alt}
        loading="lazy"
        decoding="async"
        className={`${imgClassName} transition-opacity duration-300 ${ready3d ? 'opacity-0 pointer-events-none absolute inset-0' : 'opacity-100'}`}
      />
    </div>
  )
}
