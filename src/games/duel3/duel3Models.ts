import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { createDuel3TextureSet, type Duel3TextureSet } from './duel3Textures'
import type { RpsMove } from './duel3Types'

export interface RockModelHandle {
  group: THREE.Group
  coreMesh: THREE.Object3D
  innerGlowMesh: THREE.Object3D | null
  shards: THREE.Mesh[]
  shockwaveRing: THREE.Mesh
  shockwaveMat: THREE.MeshBasicMaterial
}

export type PaperPoseMode = 'rest' | 'unfold' | 'wrap'

export interface PaperModelHandle {
  group: THREE.Group
  /** Single luminous pearlescent sheet with live vertex deformation */
  sheetGroup: THREE.Group
  sheetMesh: THREE.Mesh
  updateSheetPose: (mode: PaperPoseMode, t?: number) => void
  /** Cleanly sliced curved halves for Scissors-beats-Paper */
  splitGroup: THREE.Group
  halfA: THREE.Group
  halfB: THREE.Group
  scraps: THREE.Mesh[]
}

export interface ScissorsModelHandle {
  group: THREE.Group
  upperPivot: THREE.Object3D
  lowerPivot: THREE.Object3D
  setOpenAngle: (radians: number) => void
  setCrushed: (amount: number) => void
}

// --- Shared GLB asset preloader ---

interface LoadedGlbTemplates {
  rock: THREE.Group | null
  scissors: THREE.Group | null
}

const loadedTemplates: LoadedGlbTemplates = {
  rock: null,
  scissors: null,
}

let preloadPromise: Promise<boolean> | null = null
const assetListeners = new Set<() => void>()

export function areDuel3GlbModelsLoaded(): boolean {
  return Boolean(loadedTemplates.rock && loadedTemplates.scissors)
}

export function subscribeDuel3AssetsLoaded(listener: () => void): () => void {
  assetListeners.add(listener)
  return () => {
    assetListeners.delete(listener)
  }
}

/**
 * Loads Blender-sculpted studio `.glb` meshes once and notifies active scenes/thumbnails.
 * Falls back cleanly in non-browser/JSDOM test environments.
 */
export function preloadDuel3Models(): Promise<boolean> {
  if (areDuel3GlbModelsLoaded()) return Promise.resolve(true)
  if (preloadPromise) return preloadPromise
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return Promise.resolve(false)
  }

  const loader = new GLTFLoader()
  preloadPromise = Promise.all([
    loader.loadAsync('/games/duel3/rock.glb').catch(() => null),
    loader.loadAsync('/games/duel3/scissors.glb').catch(() => null),
  ]).then(([rockGltf, scissorsGltf]) => {
    let updated = false
    if (rockGltf?.scene) {
      loadedTemplates.rock = rockGltf.scene
      updated = true
    }
    if (scissorsGltf?.scene) {
      loadedTemplates.scissors = scissorsGltf.scene
      updated = true
    }
    if (updated) {
      cachedThumbnails = null
      for (const listener of assetListeners) {
        listener()
      }
    }
    return updated
  })

  return preloadPromise
}

// --- High-contrast Midnight Studio PMREM Environment (shared by stage & thumbnails) ---

export function createStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer)
  pmrem.compileEquirectangularShader()

  const envScene = new THREE.Scene()

  // Deep obsidian studio walls so cobalt glass & chrome show crisp high-contrast darks
  const room = new THREE.Mesh(
    new THREE.BoxGeometry(22, 18, 22),
    new THREE.MeshBasicMaterial({ color: 0x020612, side: THREE.BackSide }),
  )
  envScene.add(room)

  // Cool white top-left key softbox
  const keyPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(7.5, 5.5),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.55, 2.95) }),
  )
  keyPanel.position.set(-5.8, 5.4, 5.2)
  keyPanel.lookAt(0, 0, 0)
  envScene.add(keyPanel)

  // Intense electric-cobalt rim light bar on right-rear
  const cobaltBar = new THREE.Mesh(
    new THREE.PlaneGeometry(5.5, 8.5),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.28, 0.92, 2.9) }),
  )
  cobaltBar.position.set(6.5, 1.8, -4.5)
  cobaltBar.lookAt(0, 0, 0)
  envScene.add(cobaltBar)

  // Overhead cyan specular accent strip
  const topStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(9.0, 2.4),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 1.8, 2.8) }),
  )
  topStrip.position.set(0.5, 8.2, -1.5)
  topStrip.lookAt(0, 0, 0)
  envScene.add(topStrip)

  // Soft front-left silver fill card so brushed steel scissor blades & screw gleam instead of reflecting black
  const frontFill = new THREE.Mesh(
    new THREE.PlaneGeometry(11, 7.5),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.92, 1.02, 1.24) }),
  )
  frontFill.position.set(-1.8, 2.2, 8.6)
  frontFill.lookAt(0, 0, 0)
  envScene.add(frontFill)

  // Soft sapphire floor bounce so bottom facets refract deep blue instead of dead black
  const floorBounce = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 9),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.16, 0.52, 1.65) }),
  )
  floorBounce.position.set(0, -7.8, 1.5)
  floorBounce.lookAt(0, 0, 0)
  envScene.add(floorBounce)

  const envRT = pmrem.fromScene(envScene, 0.03)

  envScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose()
      if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose())
      else obj.material.dispose()
    }
  })
  pmrem.dispose()

  return envRT
}

function deterministicNoise(x: number, y: number, z: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453
  return s - Math.floor(s)
}

/**
 * Heavy irregular deep-cobalt sapphire crystal boulder.
 * Uses Blender-sculpted `rock.glb` when loaded, with a clean procedural fallback.
 */
export function createRockModel(textures: Duel3TextureSet): RockModelHandle {
  const group = new THREE.Group()
  group.name = 'rock_model'

  const outerMat = new THREE.MeshPhysicalMaterial({
    color: 0x104ef5,
    map: textures.crystalColor,
    bumpMap: textures.crystalBump,
    bumpScale: 0.068,
    roughnessMap: textures.crystalRoughness,
    roughness: 0.22,
    metalness: 0.06,
    transmission: 0.58,
    ior: 1.65,
    thickness: 1.85,
    attenuationColor: new THREE.Color(0x05228a),
    attenuationDistance: 1.05,
    clearcoat: 0.82,
    clearcoatRoughness: 0.14,
    flatShading: true,
    envMapIntensity: 1.45,
  })

  const innerMat = new THREE.MeshStandardMaterial({
    color: 0x1a5cff,
    emissive: 0x1c6eff,
    emissiveIntensity: 1.1,
    roughness: 0.25,
    metalness: 0.14,
  })

  const veinMat = new THREE.MeshBasicMaterial({
    color: 0xa6dcff,
    transparent: true,
    opacity: 0.3,
    side: THREE.DoubleSide,
    depthWrite: false,
  })

  let coreMesh: THREE.Object3D
  let innerGlowMesh: THREE.Object3D | null = null

  if (loadedTemplates.rock) {
    const clone = loadedTemplates.rock.clone(true)
    clone.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return
      child.geometry = child.geometry.clone()
      const name = child.name.toLowerCase()
      if (name.includes('inner')) {
        child.material = innerMat
        innerGlowMesh = child
      } else if (name.includes('vein')) {
        child.material = veinMat
      } else {
        child.material = outerMat
        child.castShadow = true
        child.receiveShadow = true
        coreMesh = child
      }
    })
    coreMesh ??= clone
    group.add(clone)
  } else {
    const geo = new THREE.IcosahedronGeometry(0.92, 3)
    const pos = geo.attributes.position
    const v = new THREE.Vector3()
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i)
      const coarse = deterministicNoise(
        Math.round(v.x * 3.5) / 3.5,
        Math.round(v.y * 3.5) / 3.5,
        Math.round(v.z * 3.5) / 3.5,
      )
      const asym = 1 + v.x * 0.12 - v.z * 0.09 + (v.y > 0.18 ? 0.14 : 0)
      v.multiplyScalar((0.78 + coarse * 0.34) * asym)
      if (v.y < -0.46) v.y = -0.46 + (v.y + 0.46) * 0.3
      pos.setXYZ(i, v.x, v.y, v.z)
    }
    geo.computeVertexNormals()

    const outerMesh = new THREE.Mesh(geo, outerMat)
    outerMesh.castShadow = true
    outerMesh.receiveShadow = true
    group.add(outerMesh)
    coreMesh = outerMesh

    const innerGeo = geo.clone()
    innerGeo.scale(0.66, 0.66, 0.66)
    const inner = new THREE.Mesh(innerGeo, innerMat)
    inner.rotation.set(0.22, 0.45, 0.14)
    outerMesh.add(inner)
    innerGlowMesh = inner
  }

  // Angular sapphire shards for Piedra-crushes-Tijera impact
  const shards: THREE.Mesh[] = []
  const shardGeo = new THREE.TetrahedronGeometry(0.1, 0)
  const shardMat = new THREE.MeshPhysicalMaterial({
    color: 0x1d68ff,
    emissive: 0x0a32a8,
    emissiveIntensity: 0.45,
    roughness: 0.14,
    metalness: 0.08,
    flatShading: true,
  })
  for (let i = 0; i < 16; i++) {
    const s = new THREE.Mesh(shardGeo, shardMat)
    s.visible = false
    s.castShadow = true
    s.rotation.set(i * 0.9, i * 1.4, i * 0.6)
    group.add(s)
    shards.push(s)
  }

  // Compact caustic shockwave ring
  const shockwaveMat = new THREE.MeshBasicMaterial({
    color: 0x62b4ff,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  const shockwaveRing = new THREE.Mesh(new THREE.RingGeometry(0.38, 0.62, 40), shockwaveMat)
  shockwaveRing.rotation.x = -Math.PI / 2
  shockwaveRing.position.y = -0.78
  shockwaveRing.visible = false
  group.add(shockwaveRing)

  return { group, coreMesh, innerGlowMesh, shards, shockwaveRing, shockwaveMat }
}

/**
 * Single luminous pearlescent white sheet with realistic draping vertex deformation:
 * - 'rest': crisp organic S-wave + lifted corner showing thin vellum edge
 * - 'unfold': enters folded along center crease and opens smoothly to 'rest'
 * - 'wrap': drapes cleanly over the top & flanks of the cobalt rock as an open blanket
 *   with folded corners — leaving the crystal rock visibly exposed underneath!
 */
export function createPaperModel(textures: Duel3TextureSet): PaperModelHandle {
  const group = new THREE.Group()
  group.name = 'paper_model'

  const paperMat = new THREE.MeshPhysicalMaterial({
    color: 0xf0f4fd,
    map: textures.paperColor,
    bumpMap: textures.paperBump,
    bumpScale: 0.008,
    roughness: 0.24,
    metalness: 0.04,
    sheen: 0.78,
    sheenRoughness: 0.32,
    sheenColor: new THREE.Color(0x9ec5ff),
    iridescence: 0.34,
    iridescenceIOR: 1.3,
    clearcoat: 0.22,
    clearcoatRoughness: 0.28,
    side: THREE.DoubleSide,
  })

  const sheetW = 1.76
  const sheetH = 1.92
  const sheetGeo = new THREE.PlaneGeometry(sheetW, sheetH, 32, 34)
  const basePos = new Float32Array(sheetGeo.attributes.position.array)

  const sheetGroup = new THREE.Group()
  const sheetMesh = new THREE.Mesh(sheetGeo, paperMat)
  sheetMesh.castShadow = true
  sheetMesh.receiveShadow = true
  sheetGroup.add(sheetMesh)
  group.add(sheetGroup)

  const updateSheetPose = (mode: PaperPoseMode, t = 1) => {
    const pos = sheetGeo.attributes.position
    const clamped = Math.max(0, Math.min(1, t))

    for (let i = 0; i < pos.count; i++) {
      const bx = basePos[i * 3]
      const by = basePos[i * 3 + 1]
      const nx = bx / (sheetW * 0.5) // -1..1
      const ny = by / (sheetH * 0.5) // -1..1

      // Distinct floating paper S-curve with clearly curled front-right corner
      const cornerFactor = Math.max(0, (nx + 0.3) * 0.78) * Math.max(0, (ny + 0.2) * 0.86)
      const leftLift = Math.max(0, (-nx - 0.35) * 0.65) * Math.max(0, (-ny + 0.25) * 0.5)
      const restX = bx * 0.96
      const restY = by * 0.92 + Math.sin(nx * 1.45) * 0.06
      const restZ =
        Math.sin(nx * 1.85 + 0.35) * 0.21 +
        Math.cos(ny * 1.35) * 0.08 +
        cornerFactor * 0.62 -
        leftLift * 0.24

      if (mode === 'rest') {
        pos.setXYZ(i, restX, restY, restZ)
      } else if (mode === 'unfold') {
        const fold = 1 - clamped
        const foldedX = Math.abs(bx) * 0.12 + bx * (1 - fold * 0.84)
        const foldedY = by * (1 - fold * 0.1)
        const foldedZ = Math.abs(bx) * fold * 1.05 + restZ * clamped
        pos.setXYZ(i, foldedX, foldedY, foldedZ)
      } else {
        // 'wrap': open organic sheet draping over upper crown, back & sides of the rock (~215 deg arc),
        // flaring slightly outward at lower skirt so the faceted cobalt rock clearly peeks through!
        const w = clamped
        const drapeAngle = nx * (0.58 + w * 0.62) * Math.PI * 0.56 // stays open in front-lower gap
        const crownPitch = (ny - 0.12) * 0.95
        const radialRock = 1.04 + (ny < -0.25 ? (-ny - 0.25) * 0.22 : 0)
        const ripple = Math.sin(nx * 5.2 + ny * 2.8) * 0.045 * w

        const drapeX = Math.sin(drapeAngle) * (radialRock + ripple)
        const drapeY =
          0.42 + ny * 0.82 - Math.abs(nx) * (0.28 + Math.max(0, -ny) * 0.16)
        const drapeZ =
          -Math.cos(drapeAngle) * (radialRock * 0.72) +
          (ny > 0 ? -ny * 0.28 : -ny * 0.34) +
          crownPitch * 0.08 +
          ripple

        pos.setXYZ(
          i,
          restX + (drapeX - restX) * w,
          restY + (drapeY - restY) * w,
          restZ + (drapeZ - restZ) * w,
        )
      }
    }
    pos.needsUpdate = true
    sheetGeo.computeVertexNormals()
  }

  updateSheetPose('rest', 1)

  // Split curved halves for Tijera-corta-papel (two billowing diagonal halves)
  const splitGroup = new THREE.Group()
  splitGroup.visible = false

  const buildCurvedHalf = (isTopHalf: boolean): THREE.Group => {
    const holder = new THREE.Group()
    const subGeo = new THREE.PlaneGeometry(1.76, 1.02, 22, 12)
    const p = subGeo.attributes.position
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i)
      const y = p.getY(i)
      const edgeTilt = x * 0.24
      const shiftedY = isTopHalf ? y + 0.53 + edgeTilt : y - 0.53 + edgeTilt
      const curlZ =
        Math.sin(x * 1.85 + 0.2) * 0.24 + (isTopHalf ? y * 0.32 : -y * 0.35)
      p.setXYZ(i, x, shiftedY, curlZ)
    }
    subGeo.computeVertexNormals()
    const mesh = new THREE.Mesh(subGeo, paperMat)
    mesh.castShadow = true
    mesh.receiveShadow = true
    holder.add(mesh)
    return holder
  }

  const halfA = buildCurvedHalf(true)
  const halfB = buildCurvedHalf(false)
  splitGroup.add(halfA, halfB)

  // Fine pearlescent cut scraps flying out of blade contact
  const scraps: THREE.Mesh[] = []
  const scrapGeo = new THREE.PlaneGeometry(0.11, 0.06)
  for (let i = 0; i < 14; i++) {
    const sc = new THREE.Mesh(scrapGeo, paperMat)
    sc.visible = false
    sc.castShadow = true
    splitGroup.add(sc)
    scraps.push(sc)
  }
  group.add(splitGroup)

  return {
    group,
    sheetGroup,
    sheetMesh,
    updateSheetPose,
    splitGroup,
    halfA,
    halfB,
    scraps,
  }
}

/**
 * Cobalt-blue crystal ergonomic loops + brushed steel blades + central pivot screw.
 * Oriented natively in XY plane facing camera (+Z); blades point left (-X), loops sit right (+X).
 * Uses Blender-sculpted `scissors.glb` when loaded, with a matching XY procedural fallback.
 */
export function createScissorsModel(textures: Duel3TextureSet): ScissorsModelHandle {
  const group = new THREE.Group()
  group.name = 'scissors_model'

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xeaf1fc,
    map: textures.steelColor,
    bumpMap: textures.steelBump,
    bumpScale: 0.012,
    roughness: 0.22,
    metalness: 0.86,
    envMapIntensity: 1.85,
  })

  const crystalHandleMat = new THREE.MeshPhysicalMaterial({
    color: 0x0e4bff,
    emissive: 0x062380,
    emissiveIntensity: 0.5,
    roughness: 0.05,
    metalness: 0.04,
    transmission: 0.82,
    ior: 1.54,
    thickness: 0.75,
    attenuationColor: new THREE.Color(0x041d80),
    attenuationDistance: 0.65,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 2.1,
  })

  const screwMat = new THREE.MeshStandardMaterial({
    color: 0xe6edf8,
    roughness: 0.16,
    metalness: 0.98,
    envMapIntensity: 1.85,
  })

  const slotMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.55,
    metalness: 0.5,
  })

  let upperPivot: THREE.Object3D
  let lowerPivot: THREE.Object3D

  if (loadedTemplates.scissors) {
    const clone = loadedTemplates.scissors.clone(true)
    clone.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return
      child.geometry = child.geometry.clone()
      const name = child.name.toLowerCase()
      if (name.includes('handle')) {
        child.material = crystalHandleMat
      } else if (name.includes('screw')) {
        child.material = screwMat
      } else {
        child.material = steelMat
      }
      child.castShadow = true
      child.receiveShadow = true
    })

    upperPivot = clone.getObjectByName('arm_upper') ?? new THREE.Group()
    lowerPivot = clone.getObjectByName('arm_lower') ?? new THREE.Group()

    const screwSlot = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.02, 0.02), slotMat)
    screwSlot.position.set(0, 0, 0.068)
    screwSlot.rotation.z = 0.45
    clone.add(screwSlot)

    group.add(clone)
  } else {
    // Matching XY fallback oriented identically (-X blades, +X separated rings, +Z camera front)
    const buildArm = (sign: 1 | -1): THREE.Group => {
      const pivot = new THREE.Group()
      const shape = new THREE.Shape()
      shape.moveTo(-1.52, sign * 0.002)
      shape.lineTo(-0.36, -sign * 0.19)
      shape.lineTo(0.28, sign * 0.16)
      shape.lineTo(0.72, sign * 0.34)
      shape.lineTo(0.68, sign * 0.22)
      shape.lineTo(0.0, -sign * 0.09)
      shape.closePath()

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.038,
        bevelEnabled: true,
        bevelThickness: 0.01,
        bevelSize: 0.01,
        bevelSegments: 2,
      })
      const blade = new THREE.Mesh(geo, steelMat)
      blade.position.z = sign * 0.022 - 0.019
      blade.castShadow = true
      pivot.add(blade)

      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.068, 16, 36), crystalHandleMat)
      ring.scale.set(1.38, 0.86, 1.0)
      ring.position.set(1.12, sign * 0.41, sign * 0.022)
      ring.castShadow = true
      pivot.add(ring)
      return pivot
    }

    upperPivot = buildArm(1)
    lowerPivot = buildArm(-1)
    group.add(upperPivot, lowerPivot)

    const washer = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.07, 24), screwMat)
    washer.rotation.x = Math.PI / 2
    group.add(washer)

    const screwHead = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.11, 24), screwMat)
    screwHead.rotation.x = Math.PI / 2
    group.add(screwHead)

    const screwSlot = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.02, 0.02), slotMat)
    screwSlot.position.set(0, 0, 0.056)
    group.add(screwSlot)
  }

  const setOpenAngle = (radians: number) => {
    upperPivot.rotation.z = radians
    lowerPivot.rotation.z = -radians
  }

  const setCrushed = (amount: number) => {
    const t = Math.max(0, Math.min(1, amount))
    group.scale.set(1 + t * 0.12, 1 - t * 0.22, 1 - t * 0.45)
    upperPivot.rotation.x = t * 0.24
    lowerPivot.rotation.x = -t * 0.18
    setOpenAngle(0.42 + t * 0.22)
  }

  setOpenAngle(0.28)

  return { group, upperPivot, lowerPivot, setOpenAngle, setCrushed }
}

// --- Cached 3D Thumbnail Renderer (uses exact same GLB models & studio PMREM) ---

let cachedThumbnails: Record<RpsMove, string> | null = null

export function getOrRenderPieceThumbnails(): Record<RpsMove, string> | null {
  if (cachedThumbnails) return cachedThumbnails
  if (typeof document === 'undefined') return null

  const canvas = document.createElement('canvas')
  canvas.width = 220
  canvas.height = 220

  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    })
  } catch {
    return null
  }

  renderer.setSize(220, 220, false)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.24

  const scene = new THREE.Scene()
  const envRT = createStudioEnvironment(renderer)
  scene.environment = envRT.texture
  if ('environmentIntensity' in scene) {
    const envScene = scene as THREE.Scene & { environmentIntensity?: number }
    envScene.environmentIntensity = 1.3
  }

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 20)
  camera.position.set(0, 0.65, 4.35)
  camera.lookAt(0, 0, 0)

  const key = new THREE.DirectionalLight(0xf6f9ff, 2.8)
  key.position.set(-3.4, 5.2, 4.5)
  scene.add(key)

  const cobaltRim = new THREE.DirectionalLight(0x2d84ff, 3.1)
  cobaltRim.position.set(3.8, 2.2, -3.2)
  scene.add(cobaltRim)

  const bounce = new THREE.PointLight(0x1e6bff, 1.4, 8, 2)
  bounce.position.set(0, -1.8, 1.8)
  scene.add(bounce)

  const textures = createDuel3TextureSet()
  const rock = createRockModel(textures)
  const paper = createPaperModel(textures)
  const scissors = createScissorsModel(textures)

  // Frame Piedra: heroic centered deep sapphire boulder
  rock.group.rotation.set(0.14, 0.38, -0.06)
  rock.group.scale.setScalar(0.95)
  scene.add(rock.group)
  renderer.render(scene, camera)
  const rockUrl = canvas.toDataURL('image/png')
  scene.remove(rock.group)

  // Frame Papel: 3/4 oblique floating curved sheet showing thin vellum edge + lifted corner + shadow
  paper.updateSheetPose('rest', 1)
  paper.group.rotation.set(-0.62, 0.42, -0.32)
  paper.group.position.set(0.02, -0.04, 0)
  paper.group.scale.setScalar(0.9)
  scene.add(paper.group)
  renderer.render(scene, camera)
  const paperUrl = canvas.toDataURL('image/png')
  scene.remove(paper.group)

  // Frame Tijera: iconic 45-degree front-facing diagonal (blades bottom-left, two cobalt crystal loops top-right)
  scissors.setOpenAngle(0.28)
  scissors.group.rotation.set(0.14, -0.18, 0.64)
  scissors.group.position.set(0.06, 0.02, 0)
  scissors.group.scale.setScalar(0.72)
  scene.add(scissors.group)
  renderer.render(scene, camera)
  const scissorsUrl = canvas.toDataURL('image/png')
  scene.remove(scissors.group)

  const disposeObj = (obj: THREE.Object3D) => {
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
        child.geometry.dispose()
        if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose())
        else child.material.dispose()
      }
    })
  }
  disposeObj(rock.group)
  disposeObj(paper.group)
  disposeObj(scissors.group)
  textures.dispose()
  envRT.dispose()
  renderer.dispose()

  cachedThumbnails = {
    rock: rockUrl,
    paper: paperUrl,
    scissors: scissorsUrl,
  }
  return cachedThumbnails
}
