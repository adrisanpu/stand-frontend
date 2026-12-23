import * as THREE from 'three'
import { createSceneAssets } from '../sceneAssets'
import type { DefaultAssetSource } from '../defaultAssetSource'
import type { VisualAssets } from '../visualScenario'
import {
  DRIVE_DEFAULT_CONFIG,
  DRIVE_LANE_OFFSET,
  clamp,
  courseCurvatureAt,
} from './driveLogic'
import type { DriveObstacle, DriveStageConfig, DriveState } from './driveTypes'

export type DriveSceneCallbacks = {
  onContextLost?: () => void
  onContextRestored?: () => void
}

export type DriveSceneController = {
  render: (state: DriveState, idleTime?: number, isPlaying?: boolean) => void
  setReducedMotion: (reduced: boolean) => void
  resize: (width: number, height: number) => void
  dispose: () => void
}

const ROAD_SEGMENTS = 52
const ROAD_NEAR_DZ = -10
const ROAD_FAR_DZ = 195
const ROAD_STEP = (ROAD_FAR_DZ - ROAD_NEAR_DZ) / ROAD_SEGMENTS
const PROP_SPACING = 22
const PROP_COUNT = 10
const OBSTACLE_POOL_SIZE = 20
const SPARK_COUNT = 26

const TRAFFIC_COLORS = [0x22d3ee, 0xfb7185, 0xa78bfa, 0x38bdf8]

function createRoadTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 512
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  // Dark wet coastal asphalt
  ctx.fillStyle = '#171329'
  ctx.fillRect(0, 0, 256, 512)

  // Subtle asphalt grain streaks
  ctx.fillStyle = 'rgba(255,255,255,0.03)'
  for (let i = 0; i < 90; i++) {
    const x = (i * 47) % 256
    const y = (i * 83) % 512
    ctx.fillRect(x, y, 2, 18)
  }

  ctx.fillStyle = 'rgba(255,208,170,0.07)'
  for (let i = 0; i < 28; i++) {
    const x = 20 + (i * 67) % 216
    const y = (i * 149) % 512
    ctx.fillRect(x, y, 1 + (i % 3), 9 + (i % 4) * 7)
  }

  // Soft shoulder bands
  ctx.fillStyle = '#241c40'
  ctx.fillRect(0, 0, 14, 512)
  ctx.fillRect(242, 0, 14, 512)

  // Glowing neon curbs (magenta left, cyan right)
  ctx.fillStyle = '#ff4eb8'
  ctx.fillRect(10, 0, 6, 512)
  ctx.fillStyle = '#38e8ff'
  ctx.fillRect(240, 0, 6, 512)

  // Dashed lane dividers separating 3 lanes (1/3 and 2/3 width)
  ctx.fillStyle = '#ffd68a'
  const lane1 = Math.round(256 / 3)
  const lane2 = Math.round((256 * 2) / 3)
  for (let y = 16; y < 512; y += 96) {
    ctx.fillRect(lane1 - 3, y, 6, 46)
    ctx.fillRect(lane2 - 3, y, 6, 46)
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(1, 10)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createCoastalTexture(kind: 'pavement' | 'sea'): THREE.CanvasTexture | null {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  if (kind === 'pavement') {
    ctx.fillStyle = '#9b7c86'
    ctx.fillRect(0, 0, 512, 512)
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const x = col * 64 + (row % 2) * 32 - 32
        const y = row * 64
        const shade = (row * 19 + col * 13) % 4
        ctx.fillStyle = ['#a78d94', '#9c8189', '#b0999d', '#a58a90'][shade]
        ctx.fillRect(x + 2, y + 2, 60, 60)
        ctx.strokeStyle = 'rgba(255,221,202,0.12)'
        ctx.strokeRect(x + 4, y + 4, 56, 56)
      }
    }
  } else {
    ctx.fillStyle = '#183a59'
    ctx.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 260; i++) {
      const x = (i * 137 + (i % 7) * 11) % 512
      const y = (i * 83 + (i % 5) * 17) % 512
      const length = 8 + (i * 31) % 68
      ctx.strokeStyle = i % 7 === 0 ? 'rgba(255,173,165,0.24)' : 'rgba(119,213,225,0.15)'
      ctx.lineWidth = i % 6 === 0 ? 2 : 1
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.quadraticCurveTo(x + length * 0.5, y - 2, x + length, y)
      ctx.stroke()
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.colorSpace = THREE.SRGBColorSpace
  texture.repeat.set(kind === 'sea' ? 5 : 1, kind === 'sea' ? 8 : 20)
  return texture
}

function createHeroConvertible(custom: boolean): {
  root: THREE.Group
  bodyGroup: THREE.Group
  model: THREE.Group
  wheels: THREE.Group[]
  frontWheelPivots: THREE.Group[]
  headlightBeam: THREE.Mesh
  tailLightMat: THREE.MeshStandardMaterial
} {
  const root = new THREE.Group()
  const suspension = new THREE.Group()
  const bodyGroup = new THREE.Group()
  root.add(suspension)
  suspension.add(bodyGroup)

  // Classic pearl rose-white body inspired by coastal sunset convertible reference
  const paintMat = new THREE.MeshStandardMaterial({
    color: 0xf7e4ee,
    roughness: 0.24,
    metalness: 0.32,
  })
  const lowerTrimMat = new THREE.MeshStandardMaterial({
    color: 0xe6c8da,
    roughness: 0.3,
    metalness: 0.35,
  })
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.12,
    metalness: 0.88,
  })
  const interiorMat = new THREE.MeshStandardMaterial({
    color: 0xc9385b,
    roughness: 0.7,
    metalness: 0.05,
  })
  const leatherShadowMat = new THREE.MeshStandardMaterial({
    color: 0x7e203f,
    roughness: 0.8,
  })
  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x28212c,
    roughness: 0.55,
    metalness: 0.25,
  })
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x2a1a4a,
    roughness: 0.1,
    metalness: 0.6,
    transparent: true,
    opacity: 0.58,
  })
  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0xff2b6d,
    emissive: 0xff1f68,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  })
  const headLightMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: 0xffdf8e,
    emissiveIntensity: 2.0,
    roughness: 0.15,
  })
  const plateMat = new THREE.MeshStandardMaterial({
    color: 0xffe4a8,
    emissive: 0xffb36b,
    emissiveIntensity: 0.7,
    roughness: 0.35,
  })

  // Main long classic chassis (wider, low-slung)
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.44, 4.05), paintMat)
  lowerBody.position.set(0, 0.54, 0)
  bodyGroup.add(lowerBody)

  // Sculpted side fenders & front hood deck
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.2, 1.55), paintMat)
  hood.position.set(0, 0.81, -1.16)
  bodyGroup.add(hood)

  // Rear trunk deck with classic squared lip
  const trunk = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.22, 1.08), paintMat)
  trunk.position.set(0, 0.82, 1.42)
  bodyGroup.add(trunk)

  // Raised rear fins and fine brightwork define the silhouette from the chase camera.
  const finShape = new THREE.Shape()
  finShape.moveTo(-1.04, 0.78)
  finShape.lineTo(-2.01, 0.78)
  finShape.lineTo(-2.01, 1.08)
  finShape.quadraticCurveTo(-1.72, 0.98, -1.04, 0.87)
  finShape.closePath()
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.16, bevelEnabled: false })
  for (const side of [-1, 1]) {
    const fin = new THREE.Mesh(finGeo, paintMat)
    fin.rotation.y = Math.PI / 2
    fin.position.x = side < 0 ? -0.88 : 0.72
    bodyGroup.add(fin)
  }

  // Subtle side skirt trim
  const skirtL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 3.6), lowerTrimMat)
  skirtL.position.set(-0.9, 0.36, 0)
  bodyGroup.add(skirtL)
  const skirtR = skirtL.clone()
  skirtR.position.x = 0.9
  bodyGroup.add(skirtR)

  const sideStripGeo = new THREE.BoxGeometry(0.035, 0.035, 3.55)
  const handleGeo = new THREE.BoxGeometry(0.045, 0.04, 0.2)
  const mirrorStemGeo = new THREE.BoxGeometry(0.15, 0.045, 0.045)
  const mirrorGeo = new THREE.SphereGeometry(0.095, 10, 8)
  for (const side of [-1, 1]) {
    const sideStrip = new THREE.Mesh(sideStripGeo, chromeMat)
    sideStrip.position.set(side * 0.91, 0.63, 0)
    bodyGroup.add(sideStrip)
    const handle = new THREE.Mesh(handleGeo, chromeMat)
    handle.position.set(side * 0.91, 0.74, 0.25)
    bodyGroup.add(handle)
    const mirrorStem = new THREE.Mesh(mirrorStemGeo, chromeMat)
    mirrorStem.position.set(side * 0.91, 0.94, -0.58)
    bodyGroup.add(mirrorStem)
    const mirror = new THREE.Mesh(mirrorGeo, chromeMat)
    mirror.scale.set(1, 0.75, 0.65)
    mirror.position.set(side * 1.01, 0.97, -0.58)
    bodyGroup.add(mirror)
  }

  // Open convertible cabin tub + coral-red seats
  const cabinFloor = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.16, 1.45), interiorMat)
  cabinFloor.position.set(0, 0.68, 0.15)
  bodyGroup.add(cabinFloor)

  const seatL = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.52, 0.42), interiorMat)
  seatL.position.set(-0.36, 0.92, 0.54)
  seatL.rotation.x = -0.18
  bodyGroup.add(seatL)
  const seatR = seatL.clone()
  seatR.position.x = 0.36
  bodyGroup.add(seatR)

  const seatInsetGeo = new THREE.BoxGeometry(0.42, 0.37, 0.025)
  const seatStitchGeo = new THREE.BoxGeometry(0.012, 0.32, 0.03)
  for (const side of [-1, 1]) {
    const seatInset = new THREE.Mesh(seatInsetGeo, leatherShadowMat)
    seatInset.position.set(side * 0.36, 0.95, 0.757)
    seatInset.rotation.x = -0.18
    bodyGroup.add(seatInset)
    for (const offset of [-0.12, 0, 0.12]) {
      const stitch = new THREE.Mesh(seatStitchGeo, interiorMat)
      stitch.position.set(side * 0.36 + offset, 0.95, 0.776)
      stitch.rotation.x = -0.18
      bodyGroup.add(stitch)
    }
  }

  const dashboard = new THREE.Mesh(new THREE.BoxGeometry(1.37, 0.16, 0.23), leatherShadowMat)
  dashboard.position.set(0, 0.86, -0.44)
  bodyGroup.add(dashboard)
  const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 6, 16), chromeMat)
  steeringWheel.position.set(-0.38, 0.98, -0.27)
  steeringWheel.rotation.x = -0.42
  bodyGroup.add(steeringWheel)

  // Folded convertible soft top resting behind seats
  const foldedTop = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.18, 0.36), lowerTrimMat)
  foldedTop.position.set(0, 0.96, 0.92)
  bodyGroup.add(foldedTop)

  // Raked windshield + chrome surround
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, 0.06), glassMat)
  windshield.position.set(0, 1.06, -0.45)
  windshield.rotation.x = -0.52
  bodyGroup.add(windshield)

  const wsFrameTop = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.05, 0.08), chromeMat)
  wsFrameTop.position.set(0, 1.24, -0.35)
  bodyGroup.add(wsFrameTop)
  const wsSideGeo = new THREE.BoxGeometry(0.045, 0.44, 0.075)
  for (const side of [-1, 1]) {
    const frame = new THREE.Mesh(wsSideGeo, chromeMat)
    frame.position.set(side * 0.76, 1.06, -0.45)
    frame.rotation.x = -0.52
    bodyGroup.add(frame)
  }

  // Front & rear chrome bumpers + side accent bar
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.14, 0.18), chromeMat)
  rearBumper.position.set(0, 0.42, 2.04)
  bodyGroup.add(rearBumper)

  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.14, 0.18), chromeMat)
  frontBumper.position.set(0, 0.42, -2.04)
  bodyGroup.add(frontBumper)

  // Rear tail light bar (classic wide twin glow + center badge)
  const tailL = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.08), tailLightMat)
  tailL.position.set(-0.56, 0.68, 2.02)
  bodyGroup.add(tailL)
  const tailR = tailL.clone()
  tailR.position.x = 0.56
  bodyGroup.add(tailR)

  const rearTrim = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.035, 0.055), chromeMat)
  rearTrim.position.set(0, 0.78, 2.035)
  bodyGroup.add(rearTrim)

  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.06), plateMat)
  plate.position.set(0, 0.63, 2.02)
  bodyGroup.add(plate)
  const plateInset = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.055, 0.012), darkTrimMat)
  plateInset.position.set(0, 0.63, 2.058)
  bodyGroup.add(plateInset)
  const exhaustGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.16, 10)
  exhaustGeo.rotateX(Math.PI / 2)
  for (const side of [-1, 1]) {
    const exhaust = new THREE.Mesh(exhaustGeo, chromeMat)
    exhaust.position.set(side * 0.63, 0.28, 2.05)
    bodyGroup.add(exhaust)
  }

  // Twin front headlights
  const headL = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12), headLightMat)
  headL.rotation.x = Math.PI / 2
  headL.position.set(-0.62, 0.66, -2.02)
  bodyGroup.add(headL)
  const headR = headL.clone()
  headR.position.x = 0.62
  bodyGroup.add(headR)

  // Soft headlight ground glow cones (brighten as night falls)
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffe4a0,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const headlightBeam = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 15), beamMat)
  headlightBeam.rotation.x = -Math.PI / 2
  headlightBeam.position.set(0, 0.06, -9.6)
  suspension.add(headlightBeam, tailL, tailR)

  // Wheels with golden classic spokes
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16161f, roughness: 0.85, metalness: 0.08 })
  const goldRimMat = new THREE.MeshStandardMaterial({
    color: 0xe7bd52,
    roughness: 0.22,
    metalness: 0.84,
  })
  const tireGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.26, 18)
  tireGeo.rotateZ(Math.PI / 2)
  const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.28, 12)
  rimGeo.rotateZ(Math.PI / 2)
  const hubGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.3, 10)
  hubGeo.rotateZ(Math.PI / 2)
  const spokeGeo = new THREE.BoxGeometry(0.025, 0.035, 0.37)

  const wheels: THREE.Group[] = []
  const frontWheelPivots: THREE.Group[] = []
  const wheelCoords: [number, number, number, boolean][] = [
    [-0.86, 0.35, -1.28, true],
    [0.86, 0.35, -1.28, true],
    [-0.86, 0.35, 1.24, false],
    [0.86, 0.35, 1.24, false],
  ]

  for (const [wx, wy, wz, isFront] of wheelCoords) {
    const pivot = new THREE.Group()
    pivot.position.set(wx, wy, wz)
    const wheel = new THREE.Group()
    wheel.add(new THREE.Mesh(tireGeo, tireMat))
    wheel.add(new THREE.Mesh(rimGeo, goldRimMat))
    wheel.add(new THREE.Mesh(hubGeo, chromeMat))
    for (let spokeIndex = 0; spokeIndex < 6; spokeIndex++) {
      const spoke = new THREE.Mesh(spokeGeo, chromeMat)
      spoke.position.x = wx < 0 ? -0.15 : 0.15
      spoke.rotation.x = (spokeIndex * Math.PI) / 6
      wheel.add(spoke)
    }
    pivot.add(wheel)
    if (custom) bodyGroup.add(pivot)
    else root.add(pivot)
    wheels.push(wheel)
    if (isFront) frontWheelPivots.push(pivot)
  }

  return { root, bodyGroup: suspension, model: bodyGroup, wheels, frontWheelPivots, headlightBeam, tailLightMat }
}

function createPalmTree(
  trunkMat: THREE.Material,
  frondMat: THREE.Material,
  barkMat: THREE.Material,
  geometries: { trunk: THREE.BufferGeometry; frond: THREE.BufferGeometry; bark: THREE.BufferGeometry; crown: THREE.BufferGeometry },
  side: -1 | 1
): THREE.Group {
  const g = new THREE.Group()
  const trunk = new THREE.Mesh(geometries.trunk, trunkMat)
  trunk.position.set(0, 3.6, 0)
  trunk.rotation.z = side * -0.07
  g.add(trunk)

  const crown = new THREE.Group()
  crown.position.set(side * 0.24, 7.1, 0)
  const transform = new THREE.Object3D()
  const fronds = new THREE.InstancedMesh(geometries.frond, frondMat, 10)
  for (let i = 0; i < 10; i++) {
    transform.position.set(0, (i % 2) * 0.12, 0)
    transform.rotation.set(-Math.PI / 2 - (i % 2 ? 0.30 : 0.12), (i / 10) * Math.PI * 2, 0, 'YXZ')
    transform.scale.set(i % 2 ? 0.8 : 1, i % 2 ? 0.82 : 1, 1)
    transform.updateMatrix()
    fronds.setMatrixAt(i, transform.matrix)
  }
  crown.add(fronds)
  const crownCenter = new THREE.Mesh(geometries.crown, frondMat)
  crown.add(crownCenter)
  g.add(crown)

  const rings = new THREE.InstancedMesh(geometries.bark, barkMat, 9)
  for (let i = 0; i < 9; i++) {
    const y = 0.55 + i * 0.74
    transform.position.set(side * 0.07 * (y - 3.6), y, 0)
    transform.rotation.set(0, 0, side * -0.07)
    const scale = 1 - i * 0.035
    transform.scale.set(scale, 1, scale)
    transform.updateMatrix()
    rings.setMatrixAt(i, transform.matrix)
  }
  g.add(rings)
  return g
}

function createStreetLamp(poleMat: THREE.Material, bulbMat: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 6.2, 6), poleMat)
  pole.position.set(0, 3.1, 0)
  g.add(pole)

  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.08), poleMat)
  arm.position.set(0.72, 6.05, 0)
  g.add(arm)

  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.24), bulbMat)
  lamp.position.set(1.38, 5.95, 0)
  g.add(lamp)
  return g
}

function createBarcelonaSkyline(): {
  group: THREE.Group
  landmarks: THREE.Group
  sunMesh: THREE.Mesh
  windowMats: THREE.MeshBasicMaterial[]
} {
  const group = new THREE.Group()
  const silhouetteMat = new THREE.MeshBasicMaterial({ color: 0x160c2c, fog: false })
  const warmWin = new THREE.MeshBasicMaterial({ color: 0xffd089, fog: false })
  const pinkWin = new THREE.MeshBasicMaterial({ color: 0xff5cb8, fog: false })
  const cyanWin = new THREE.MeshBasicMaterial({ color: 0x4be8ff, fog: false })

  // Retro sunset sun disc
  const sunMesh = new THREE.Mesh(
    new THREE.CircleGeometry(24, 32),
    new THREE.MeshBasicMaterial({ color: 0xff9e78, fog: false, transparent: true, opacity: 0.92 })
  )
  sunMesh.position.set(16, 20, -230)

  // Stylized Sagrada Familia multi-spire landmark (left-center horizon)
  const sfGroup = new THREE.Group()
  sfGroup.position.set(-54, -2, -210)
  const sfBase = new THREE.Mesh(new THREE.BoxGeometry(24, 18, 6), silhouetteMat)
  sfBase.position.y = 9
  sfGroup.add(sfBase)
  const spireSpecs = [
    [-8.5, 29, 2.2],
    [-3.8, 37, 2.6],
    [0, 46, 3.2],
    [4.0, 36, 2.6],
    [8.6, 28, 2.2],
  ]
  for (const [sx, sh, sr] of spireSpecs) {
    const spire = new THREE.Mesh(new THREE.ConeGeometry(sr, sh, 6), silhouetteMat)
    spire.position.set(sx, 14 + sh * 0.5, 0)
    sfGroup.add(spire)
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.75, 6, 6), warmWin)
    tip.position.set(sx, 14 + sh + 0.5, 0.5)
    sfGroup.add(tip)
  }
  group.add(sfGroup)

  // Stylized Vila Olimpica twin coastal towers (right-center horizon)
  for (const [tx, winMat] of [
    [44, warmWin],
    [62, cyanWin],
  ] as const) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(11, 44, 6), silhouetteMat)
    tower.position.set(tx, 20, -208)
    group.add(tower)
    for (let y = 8; y <= 38; y += 6) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.9, 0.4), winMat)
      strip.position.set(tx, y, -204.7)
      group.add(strip)
    }
  }

  // Stylized Hotel W coastal sail tower (far right)
  const sailShape = new THREE.Shape()
  sailShape.moveTo(0, 0)
  sailShape.lineTo(1.5, 34)
  sailShape.quadraticCurveTo(13, 28, 16, 0)
  sailShape.closePath()
  const sailMesh = new THREE.Mesh(new THREE.ShapeGeometry(sailShape), silhouetteMat)
  sailMesh.position.set(82, -1, -205)
  group.add(sailMesh)
  const sailAccent = new THREE.Mesh(new THREE.BoxGeometry(1.2, 26, 0.5), pinkWin)
  sailAccent.position.set(85, 14, -204.5)
  group.add(sailAccent)

  const horizon = new THREE.Group()
  horizon.add(group, sunMesh)
  return { group: horizon, landmarks: group, sunMesh, windowMats: [warmWin, pinkWin, cyanWin] }
}

function createObstacleVisual(): {
  root: THREE.Group
  trafficGroup: THREE.Group
  trafficBody: THREE.Mesh
  roadworksGroup: THREE.Group
  barrierGroup: THREE.Group
} {
  const root = new THREE.Group()
  root.visible = false

  // 1. Traffic car
  const trafficGroup = new THREE.Group()
  const trafficBodyMat = new THREE.MeshStandardMaterial({
    color: TRAFFIC_COLORS[0],
    roughness: 0.32,
    metalness: 0.38,
  })
  const trafficBody = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.62, 3.85), trafficBodyMat)
  trafficBody.position.set(0, 0.56, 0)
  trafficGroup.add(trafficBody)

  const cabinMat = new THREE.MeshStandardMaterial({ color: 0x171128, roughness: 0.15, metalness: 0.65 })
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.52, 1.85), cabinMat)
  cabin.position.set(0, 1.06, 0.12)
  trafficGroup.add(cabin)

  const rearLampMat = new THREE.MeshStandardMaterial({
    color: 0xff295d,
    emissive: 0xff1e56,
    emissiveIntensity: 2.0,
  })
  const rearBar = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.14, 0.08), rearLampMat)
  rearBar.position.set(0, 0.62, 1.94)
  trafficGroup.add(rearBar)
  const trafficTrimMat = new THREE.MeshStandardMaterial({ color: 0x25212b, roughness: 0.65, metalness: 0.25 })
  const trafficMetalMat = new THREE.MeshStandardMaterial({ color: 0xb5b7bf, roughness: 0.4, metalness: 0.7 })
  const trafficBumper = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.13, 0.08), trafficTrimMat)
  trafficBumper.position.set(0, 0.32, 1.94)
  trafficGroup.add(trafficBumper)
  const trafficPlate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.03), trafficMetalMat)
  trafficPlate.position.set(0, 0.46, 1.94)
  trafficGroup.add(trafficPlate)
  const trafficWheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.2, 10)
  trafficWheelGeo.rotateZ(Math.PI / 2)
  const trafficHubGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.21, 10)
  trafficHubGeo.rotateZ(Math.PI / 2)
  for (const x of [-0.78, 0.78]) {
    for (const z of [-1.17, 1.17]) {
      const wheel = new THREE.Mesh(trafficWheelGeo, trafficTrimMat)
      const hub = new THREE.Mesh(trafficHubGeo, trafficMetalMat)
      wheel.position.set(x, 0.32, z)
      hub.position.copy(wheel.position)
      trafficGroup.add(wheel, hub)
    }
  }
  const rearWindowTrim = new THREE.Mesh(new THREE.BoxGeometry(1.39, 0.035, 0.04), trafficMetalMat)
  rearWindowTrim.position.set(0, 1.3, 1.06)
  trafficGroup.add(rearWindowTrim)
  root.add(trafficGroup)

  // 2. Roadworks (hazard barricade + cones + beacons)
  const roadworksGroup = new THREE.Group()
  const rwFrameMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 })
  const rwStripeMat = new THREE.MeshStandardMaterial({ color: 0xfff7ed, emissive: 0xffedd5, emissiveIntensity: 0.35 })
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 2.4,
  })
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.72, 0.24), rwFrameMat)
  board.position.set(0, 0.78, 0)
  roadworksGroup.add(board)
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.18, 0.28), rwStripeMat)
  stripe.position.set(0, 0.78, 0)
  roadworksGroup.add(stripe)
  const stripeDetailGeo = new THREE.BoxGeometry(0.16, 0.38, 0.025)
  for (const x of [-0.65, -0.22, 0.22, 0.65]) {
    const marking = new THREE.Mesh(stripeDetailGeo, rwStripeMat)
    marking.position.set(x, 0.78, 0.155)
    marking.rotation.z = -0.55
    roadworksGroup.add(marking)
  }
  const coneStripeGeo = new THREE.CylinderGeometry(0.09, 0.14, 0.12, 8)
  const coneBaseGeo = new THREE.BoxGeometry(0.4, 0.05, 0.4)
  for (const cx of [-0.85, 0.85]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.85, 0.24), rwFrameMat)
    leg.position.set(cx, 0.42, 0)
    roadworksGroup.add(leg)
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), beaconMat)
    beacon.position.set(cx, 1.24, 0)
    roadworksGroup.add(beacon)
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.62, 8), rwFrameMat)
    cone.position.set(cx * 0.9, 0.31, 0.95)
    roadworksGroup.add(cone)
    const coneStripe = new THREE.Mesh(coneStripeGeo, rwStripeMat)
    coneStripe.position.set(cx * 0.9, 0.32, 0.95)
    const coneBase = new THREE.Mesh(coneBaseGeo, rwFrameMat)
    coneBase.position.set(cx * 0.9, 0.025, 0.95)
    roadworksGroup.add(coneStripe, coneBase)
  }
  root.add(roadworksGroup)

  // 3. Barrier (concrete jersey barrier with neon reflector strips)
  const barrierGroup = new THREE.Group()
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.82 })
  const reflectorMat = new THREE.MeshStandardMaterial({
    color: 0xff4eb8,
    emissive: 0xff4eb8,
    emissiveIntensity: 1.6,
  })
  const baseBlock = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.55, 0.72), concreteMat)
  baseBlock.position.set(0, 0.28, 0)
  barrierGroup.add(baseBlock)
  const topBlock = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.45, 0.36), concreteMat)
  topBlock.position.set(0, 0.74, 0)
  barrierGroup.add(topBlock)
  const reflector = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.14, 0.4), reflectorMat)
  reflector.position.set(0, 0.82, 0)
  barrierGroup.add(reflector)
  const jointMat = new THREE.MeshStandardMaterial({ color: 0x536070, roughness: 0.95 })
  const jointGeo = new THREE.BoxGeometry(0.035, 0.42, 0.025)
  for (const x of [-0.7, 0, 0.7]) {
    const joint = new THREE.Mesh(jointGeo, jointMat)
    joint.position.set(x, 0.3, 0.375)
    barrierGroup.add(joint)
  }
  root.add(barrierGroup)

  return { root, trafficGroup, trafficBody, roadworksGroup, barrierGroup }
}

function disposeObject3D(obj: THREE.Object3D): void {
  const materials = new Set<THREE.Material>()
  const geometries = new Set<THREE.BufferGeometry>()
  obj.traverse((node) => {
    if (node instanceof THREE.InstancedMesh) node.dispose()
    const mesh = node as THREE.Mesh
    if (mesh.geometry) geometries.add(mesh.geometry)
    const mat = mesh.material
    if (Array.isArray(mat)) {
      for (const m of mat) materials.add(m)
    } else if (mat) {
      materials.add(mat)
    }
  })
  for (const geometry of geometries) geometry.dispose()
  for (const material of materials) disposeMaterial(material)
}

function disposeMaterial(mat: THREE.Material): void {
  const anyMat = mat as unknown as { map?: THREE.Texture | null }
  if (anyMat.map && typeof anyMat.map.dispose === 'function') {
    anyMat.map.dispose()
  }
  if (typeof mat.dispose === 'function') {
    mat.dispose()
  }
}

export function createDriveScene(
  container: HTMLElement,
  config: DriveStageConfig = DRIVE_DEFAULT_CONFIG,
  callbacks: DriveSceneCallbacks = {},
  assets: VisualAssets = {},
  defaults?: DefaultAssetSource,
): DriveSceneController {
  const width = Math.max(1, container.clientWidth || 360)
  const height = Math.max(1, container.clientHeight || 640)

  const renderer = new THREE.WebGLRenderer({
    preserveDrawingBuffer: !!container.closest?.('[data-mobile-snapshot]'),
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setSize(width, height, false)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08

  const canvas = renderer.domElement
  canvas.style.width = '100%'
  canvas.style.height = '100%'
  canvas.style.display = 'block'
  container.appendChild(canvas)

  const handleContextLost = (event: Event) => {
    event.preventDefault()
    callbacks.onContextLost?.()
  }
  const handleContextRestored = () => {
    callbacks.onContextRestored?.()
  }
  canvas.addEventListener('webglcontextlost', handleContextLost, false)
  canvas.addEventListener('webglcontextrestored', handleContextRestored, false)

  const scene = new THREE.Scene()
  const art = createSceneAssets(assets, undefined, defaults)

  // Keep one independent scrolling transform per surface even when the same
  // image is selected for several slots.
  function scrollTexture(slot: string, material: THREE.MeshStandardMaterial, x: number, y: number) {
    defaults?.texture(slot, material)
    art.image(slot, image => {
      const map = material.map ?? new THREE.Texture()
      map.image = image
      map.colorSpace = THREE.SRGBColorSpace
      map.wrapS = x > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
      map.wrapT = THREE.RepeatWrapping
      map.repeat.set(x, y)
      map.needsUpdate = true
      material.color.set(0xffffff)
      material.map = map
      material.needsUpdate = true
    })
  }
  const sunsetFogColor = new THREE.Color(0x521d58)
  const nightFogColor = new THREE.Color(0x0c0824)
  const fog = new THREE.FogExp2(sunsetFogColor.getHex(), 0.0056)
  scene.fog = fog

  const camera = new THREE.PerspectiveCamera(58, width / height, 0.2, 320)
  camera.position.set(0, 3.35, 6.9)
  camera.lookAt(0, 1.25, -24)

  // Dynamic Sunset-to-Night Lighting
  const hemiLight = new THREE.HemisphereLight(0xffb5a8, 0x2c1644, 1.35)
  scene.add(hemiLight)

  const sunLight = new THREE.DirectionalLight(0xffb878, 1.8)
  sunLight.position.set(22, 18, -32)
  scene.add(sunLight)

  const neonRimLeft = new THREE.DirectionalLight(0xff3da8, 1.25)
  neonRimLeft.position.set(-14, 7, 10)
  scene.add(neonRimLeft)

  const neonRimRight = new THREE.DirectionalLight(0x38e8ff, 0.95)
  neonRimRight.position.set(14, 7, 10)
  scene.add(neonRimRight)

  // Ground + Mediterranean Sea plane
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x160e2c, roughness: 0.95, metalness: 0.05 })
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(460, 420), groundMat)
  ground.rotation.x = -Math.PI / 2
  ground.position.set(0, -0.18, -110)
  scene.add(ground)

  const seaTex = createCoastalTexture('sea')
  const seaMat = new THREE.MeshStandardMaterial({
    color: 0xa6c8dd,
    map: seaTex,
    emissive: 0x38134a,
    emissiveIntensity: 0.35,
    roughness: 0.25,
    metalness: 0.6,
  })
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(240, 360), seaMat)
  sea.rotation.x = -Math.PI / 2
  sea.position.set(132, -0.12, -110)
  scene.add(sea)
  scrollTexture('sea', seaMat, 5, 8)

  // Dynamic curving road ribbon geometry
  const roadGeo = new THREE.BufferGeometry()
  const roadPositions = new Float32Array((ROAD_SEGMENTS + 1) * 2 * 3)
  const roadUvs = new Float32Array((ROAD_SEGMENTS + 1) * 2 * 2)
  const roadIndices: number[] = []
  for (let i = 0; i <= ROAD_SEGMENTS; i++) {
    const v = i / ROAD_SEGMENTS
    roadUvs[i * 4 + 0] = 0
    roadUvs[i * 4 + 1] = v
    roadUvs[i * 4 + 2] = 1
    roadUvs[i * 4 + 3] = v
    if (i < ROAD_SEGMENTS) {
      const base = i * 2
      roadIndices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2)
    }
  }
  roadGeo.setAttribute('position', new THREE.BufferAttribute(roadPositions, 3))
  roadGeo.setAttribute('uv', new THREE.BufferAttribute(roadUvs, 2))
  roadGeo.setIndex(roadIndices)

  const roadTex = createRoadTexture()
  const roadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: roadTex,
    roughness: 0.42,
    metalness: 0.22,
  })
  const roadMesh = new THREE.Mesh(roadGeo, roadMat)
  scene.add(roadMesh)
  scrollTexture('road', roadMat, 1, 10)

  const promenadeTex = createCoastalTexture('pavement')
  const promenadeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: promenadeTex,
    roughness: 0.88,
    metalness: 0.05,
  })
  const promenadeGeometries = [-1, 1].map(() => {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array((ROAD_SEGMENTS + 1) * 2 * 3), 3))
    geometry.setAttribute('uv', new THREE.BufferAttribute(roadUvs.slice(), 2))
    geometry.setIndex(roadIndices)
    scene.add(new THREE.Mesh(geometry, promenadeMat))
    return geometry
  })
  scrollTexture('sidewalk', promenadeMat, 1, 20)

  // Barcelona coastal skyline on the horizon
  const skyline = createBarcelonaSkyline()
  art.model('skyline', skyline.landmarks)
  art.texture('sun', skyline.sunMesh.material)
  scene.add(skyline.group)

  // Roadside scenery pools (palms, streetlights, Eixample coastal facades)
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3b2436, roughness: 0.9 })
  const frondMat = new THREE.MeshStandardMaterial({ color: 0x225d55, roughness: 0.8, side: THREE.DoubleSide })
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x6a4650, roughness: 0.95 })
  const leafShape = new THREE.Shape()
  leafShape.moveTo(0, 0)
  leafShape.lineTo(-0.2, 0.35)
  for (let i = 0; i < 5; i++) {
    const y = 0.4 + i * 0.47
    const width = 0.44 * (1 - i / 6)
    leafShape.lineTo(-width, y + 0.15)
    leafShape.lineTo(-width * 0.46, y + 0.24)
  }
  leafShape.lineTo(0, 3.1)
  for (let i = 4; i >= 0; i--) {
    const y = 0.4 + i * 0.47
    const width = 0.44 * (1 - i / 6)
    leafShape.lineTo(width * 0.46, y + 0.24)
    leafShape.lineTo(width, y + 0.15)
  }
  leafShape.lineTo(0.2, 0.35)
  leafShape.closePath()
  const palmGeometries = {
    trunk: new THREE.CylinderGeometry(0.14, 0.26, 7.2, 8),
    frond: new THREE.ShapeGeometry(leafShape),
    bark: new THREE.CylinderGeometry(0.268, 0.275, 0.075, 8),
    crown: new THREE.SphereGeometry(0.35, 7, 5),
  }
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x352c52, metalness: 0.7, roughness: 0.35 })
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xffd28a,
    emissive: 0xffa94d,
    emissiveIntensity: 1.8,
  })
  const facadeMats = [0x634654, 0x705459, 0x544759, 0x795b5a].map(color =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.9 }))
  const neonSignMat = new THREE.MeshBasicMaterial({ color: 0xff52b8 })
  const windowMat = new THREE.MeshBasicMaterial({ color: 0xffca91 })
  const balconyMat = new THREE.MeshStandardMaterial({ color: 0x65536b, roughness: 0.8 })
  const facadeDetailMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0.08 })
  const windowGeo = new THREE.PlaneGeometry(1.05, 1.35)
  const balconyGeo = new THREE.BoxGeometry(0.65, 0.12, 1.5)
  const facadeDetailGeo = new THREE.BoxGeometry(1, 1, 1)

  const leftPalms: THREE.Group[] = []
  const rightPalms: THREE.Group[] = []
  const leftLamps: THREE.Group[] = []
  const rightLamps: THREE.Group[] = []
  const leftBuildings: THREE.Group[] = []

  for (let i = 0; i < PROP_COUNT; i++) {
    const lp = createPalmTree(trunkMat, frondMat, barkMat, palmGeometries, -1)
    const rp = createPalmTree(trunkMat, frondMat, barkMat, palmGeometries, 1)
    lp.scale.setScalar(0.9 + (i % 3) * 0.07)
    rp.scale.setScalar(0.94 + ((i + 1) % 3) * 0.07)
    lp.rotation.y = i * 0.7
    rp.rotation.y = i * 0.9
    art.model('palm', lp)
    art.model('palm', rp)
    scene.add(lp, rp)
    leftPalms.push(lp)
    rightPalms.push(rp)

    const ll = createStreetLamp(poleMat, bulbMat)
    const rl = ll.clone()
    rl.rotation.y = Math.PI
    art.model('lamp', ll)
    art.model('lamp', rl)
    scene.add(ll, rl)
    leftLamps.push(ll)
    rightLamps.push(rl)

    // Illuminated Barcelona coastal urban block on left side
    const bGroup = new THREE.Group()
    const bh = 9 + ((i * 5) % 9)
    const block = new THREE.Mesh(new THREE.BoxGeometry(8, bh, 11), facadeMats[i % facadeMats.length])
    block.position.set(0, bh * 0.5, 0)
    bGroup.add(block)
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.1, 4.8), neonSignMat)
    sign.position.set(4.2, 1.9, 0)
    bGroup.add(sign)
    const floors = Math.floor((bh - 3) / 2.5)
    const windows = new THREE.InstancedMesh(windowGeo, windowMat, floors * 3)
    const balconies = new THREE.InstancedMesh(balconyGeo, balconyMat, floors * 3)
    const details: { x: number; y: number; z: number; sx: number; sy: number; sz: number; color: number }[] = []
    const detail = (x: number, y: number, z: number, sx: number, sy: number, sz: number, color: number) =>
      details.push({ x, y, z, sx, sy, sz, color })
    const transform = new THREE.Object3D()
    const instanceColor = new THREE.Color()
    let instance = 0
    for (let floor = 0; floor < floors; floor++) {
      for (const z of [-3.2, 0, 3.2]) {
        const y = 3.4 + floor * 2.5
        transform.position.set(4.01, y, z)
        transform.rotation.set(0, Math.PI / 2, 0)
        transform.updateMatrix()
        windows.setMatrixAt(instance, transform.matrix)
        windows.setColorAt(instance, instanceColor.setHex((i + floor * 2 + instance) % 4 === 0 ? 0x657889 : 0xffffff))
        transform.position.set(4.3, y - 0.8, z)
        transform.rotation.set(0, 0, 0)
        transform.updateMatrix()
        balconies.setMatrixAt(instance, transform.matrix)
        for (const shutterSide of [-1, 1]) {
          detail(4.06, y, z + shutterSide * 0.7, 0.12, 1.42, 0.24, 0x535164)
          detail(4.59, y - 0.46, z + shutterSide * 0.65, 0.06, 0.62, 0.06, 0x342c3e)
        }
        detail(4.59, y - 0.17, z, 0.06, 0.06, 1.36, 0x342c3e)
        detail(4.08, y + 0.76, z, 0.16, 0.1, 1.48, 0xc3a3a0)
        instance++
      }
      detail(4.06, 2.35 + floor * 2.5, 0, 0.16, 0.1, 10.9, 0xb59791)
    }
    for (const z of [-5.3, -1.6, 1.6, 5.3]) {
      detail(4.04, bh * 0.5, z, 0.1, bh - 0.6, 0.16, 0xa18482)
    }
    detail(4.08, bh - 0.15, 0, 0.32, 0.3, 11.3, 0xd0a99b)
    detail(4.02, 0.7, 0, 0.08, 1.3, 9.8, 0x303a4d)
    detail(4.25, 2.55, 0, 0.6, 0.12, 8.6, i % 2 ? 0x587a80 : 0xb76a71)
    const facadeDetails = new THREE.InstancedMesh(facadeDetailGeo, facadeDetailMat, details.length)
    details.forEach((item, index) => {
      transform.position.set(item.x, item.y, item.z)
      transform.rotation.set(0, 0, 0)
      transform.scale.set(item.sx, item.sy, item.sz)
      transform.updateMatrix()
      facadeDetails.setMatrixAt(index, transform.matrix)
      facadeDetails.setColorAt(index, instanceColor.setHex(item.color))
    })
    bGroup.add(windows, balconies, facadeDetails)
    art.model('building', bGroup)
    scene.add(bGroup)
    leftBuildings.push(bGroup)
  }

  const railingMat = new THREE.MeshStandardMaterial({ color: 0xc3b7b2, roughness: 0.5, metalness: 0.45 })
  art.texture('railing', railingMat)
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x704c4b, roughness: 0.85 })
  const railPosts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 1.05, 0.09), railingMat, PROP_COUNT * 4)
  const railBars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.08, PROP_SPACING), railingMat, PROP_COUNT * 2)
  const benchSeats = new THREE.InstancedMesh(new THREE.BoxGeometry(0.55, 0.12, 1.8), woodMat, PROP_COUNT)
  const benchBacks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.5, 1.8), woodMat, PROP_COUNT)
  const benchLegs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.48, 0.43, 0.09), railingMat, PROP_COUNT * 2)
  const benches = assets.bench?.contentType === 'model/gltf-binary' || defaults ? Array.from({ length: PROP_COUNT }, () => {
    const bench = new THREE.Group()
    const stock = new THREE.Group()
    // Match the common bench asset's +X seat axis before fitting the model.
    stock.rotation.y = Math.PI / 2
    bench.add(stock)
    const seat = new THREE.Mesh(benchSeats.geometry, woodMat)
    seat.position.y = 0.47
    const back = new THREE.Mesh(benchBacks.geometry, woodMat)
    back.position.set(0.25, 0.77, 0)
    stock.add(seat, back)
    for (const z of [-0.65, 0.65]) {
      const leg = new THREE.Mesh(benchLegs.geometry, railingMat)
      leg.position.set(0, 0.23, z)
      stock.add(leg)
    }
    art.model('bench', bench)
    scene.add(bench)
    return bench
  }) : null
  if (benches) benchSeats.visible = benchBacks.visible = benchLegs.visible = false
  for (const mesh of [railPosts, railBars, benchSeats, benchBacks, benchLegs]) {
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.frustumCulled = false
    scene.add(mesh)
  }
  const coastalTransform = new THREE.Object3D()
  const placeCoastalInstance = (mesh: THREE.InstancedMesh, index: number, x: number, y: number, dz: number) => {
    const curve = sampleCurveAtDz(dz)
    coastalTransform.position.set(curve.x + x, y, -dz)
    coastalTransform.rotation.set(0, -curve.angle, 0)
    coastalTransform.updateMatrix()
    mesh.setMatrixAt(index, coastalTransform.matrix)
  }

  // Hero convertible car
  const hero = createHeroConvertible(assets.player?.contentType === 'model/gltf-binary' || !!defaults)
  art.model('player', hero.model)
  scene.add(hero.root)

  // Pooled 3D obstacles
  const obstaclePool = Array.from({ length: OBSTACLE_POOL_SIZE }, () => {
    const item = createObstacleVisual()
    art.model('traffic', item.trafficGroup)
    art.model('roadworks', item.roadworksGroup)
    art.model('barrier', item.barrierGroup)
    scene.add(item.root)
    return item
  })

  // Stylized neon spark burst for crash feedback
  const sparkGeo = new THREE.BufferGeometry()
  const sparkPositions = new Float32Array(SPARK_COUNT * 3)
  const sparkVelocities = Array.from({ length: SPARK_COUNT }, (_, idx) => {
    const angle = (idx / SPARK_COUNT) * Math.PI * 2
    const spread = 2.5 + (idx % 5) * 1.4
    return {
      vx: Math.cos(angle) * spread,
      vy: 3.0 + (idx % 4) * 1.35,
      vz: Math.sin(angle) * spread,
    }
  })
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3))
  const sparkMat = new THREE.PointsMaterial({
    color: 0xffd166,
    size: 0.36,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  })
  const sparks = new THREE.Points(sparkGeo, sparkMat)
  scene.add(sparks)

  const curveSamplesX = new Float32Array(ROAD_SEGMENTS + 1)
  const curveSamplesAngle = new Float32Array(ROAD_SEGMENTS + 1)

  const sampleCurveAtDz = (dz: number): { x: number; angle: number } => {
    const idxFloat = clamp((dz - ROAD_NEAR_DZ) / ROAD_STEP, 0, ROAD_SEGMENTS)
    const i0 = Math.floor(idxFloat)
    const i1 = Math.min(ROAD_SEGMENTS, i0 + 1)
    const frac = idxFloat - i0
    return {
      x: curveSamplesX[i0] + (curveSamplesX[i1] - curveSamplesX[i0]) * frac,
      angle: curveSamplesAngle[i0] + (curveSamplesAngle[i1] - curveSamplesAngle[i0]) * frac,
    }
  }

  let reducedMotion = false
  let disposed = false

  const tmpFogColor = new THREE.Color()
  const tmpSunColor = new THREE.Color()
  const sunsetSunCol = new THREE.Color(0xffb878)
  const nightSunCol = new THREE.Color(0x6366f1)
  const sunsetHemiSky = new THREE.Color(0xffb5a8)
  const nightHemiSky = new THREE.Color(0x4c2d85)

  const updateRoadCurve = (baseDistance: number) => {
    // Integrate forward from dz = 0 and backward from dz = 0 so road is anchored at player (x = 0 at dz = 0).
    const zeroIdx = Math.round((0 - ROAD_NEAR_DZ) / ROAD_STEP)
    curveSamplesX[zeroIdx] = 0
    curveSamplesAngle[zeroIdx] = 0

    let angle = 0
    let x = 0
    for (let i = zeroIdx + 1; i <= ROAD_SEGMENTS; i++) {
      const dz = ROAD_NEAR_DZ + i * ROAD_STEP
      const kappa = courseCurvatureAt(baseDistance + dz, config.courseSeed)
      angle += kappa * ROAD_STEP
      x += Math.sin(angle) * ROAD_STEP
      curveSamplesAngle[i] = angle
      curveSamplesX[i] = x
    }

    angle = 0
    x = 0
    for (let i = zeroIdx - 1; i >= 0; i--) {
      const dz = ROAD_NEAR_DZ + i * ROAD_STEP
      const kappa = courseCurvatureAt(Math.max(0, baseDistance + dz), config.courseSeed)
      angle -= kappa * ROAD_STEP
      x -= Math.sin(angle) * ROAD_STEP
      curveSamplesAngle[i] = angle
      curveSamplesX[i] = x
    }

    const halfW = config.roadHalfWidth + 0.55
    const posAttr = roadGeo.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i <= ROAD_SEGMENTS; i++) {
      const dz = ROAD_NEAR_DZ + i * ROAD_STEP
      const cx = curveSamplesX[i]
      const worldZ = -dz
      posAttr.setXYZ(i * 2, cx - halfW, 0, worldZ)
      posAttr.setXYZ(i * 2 + 1, cx + halfW, 0, worldZ)
      for (let sideIndex = 0; sideIndex < 2; sideIndex++) {
        const side = sideIndex === 0 ? -1 : 1
        const pavement = promenadeGeometries[sideIndex].getAttribute('position') as THREE.BufferAttribute
        const inner = cx + side * halfW
        const outer = cx + side * (halfW + 6.2)
        pavement.setXYZ(i * 2, side < 0 ? outer : inner, -0.02, worldZ)
        pavement.setXYZ(i * 2 + 1, side < 0 ? inner : outer, -0.02, worldZ)
      }
    }
    posAttr.needsUpdate = true
    roadGeo.computeVertexNormals()
    for (const geometry of promenadeGeometries) {
      const pavement = geometry.getAttribute('position') as THREE.BufferAttribute
      pavement.needsUpdate = true
      geometry.computeVertexNormals()
    }
  }

  const updateObstacles = (obstacles: readonly DriveObstacle[], playerDistance: number) => {
    let slot = 0
    for (let i = 0; i < obstacles.length && slot < OBSTACLE_POOL_SIZE; i++) {
      const obs = obstacles[i]
      const dz = obs.z - playerDistance
      if (dz < ROAD_NEAR_DZ || dz > ROAD_FAR_DZ - 4) continue
      const visual = obstaclePool[slot++]
      const curve = sampleCurveAtDz(dz)
      visual.root.visible = true
      visual.root.position.set(curve.x + obs.x, 0, -dz)
      visual.root.rotation.y = -curve.angle

      visual.trafficGroup.visible = obs.kind === 'traffic_car'
      visual.roadworksGroup.visible = obs.kind === 'roadworks'
      visual.barrierGroup.visible = obs.kind === 'barrier'

      if (obs.kind === 'traffic_car') {
        const bodyMat = visual.trafficBody.material as THREE.MeshStandardMaterial
        bodyMat.color.setHex(TRAFFIC_COLORS[obs.colorVariant % TRAFFIC_COLORS.length])
      }
    }
    for (let i = slot; i < OBSTACLE_POOL_SIZE; i++) {
      obstaclePool[i].root.visible = false
    }
  }

  const render = (state: DriveState, idleTime = 0, isPlaying = false) => {
    if (disposed) return

    const visualDistance = isPlaying || state.crashed ? state.distance : idleTime * 14
    const night = isPlaying || state.crashed ? state.nightProgress : 0.18 + 0.12 * Math.sin(idleTime * 0.25)

    // Sunset-to-night lighting & atmosphere interpolation
    tmpFogColor.lerpColors(sunsetFogColor, nightFogColor, night)
    fog.color.copy(tmpFogColor)
    tmpSunColor.lerpColors(sunsetSunCol, nightSunCol, night)
    sunLight.color.copy(tmpSunColor)
    sunLight.intensity = 1.85 - night * 1.15
    hemiLight.color.lerpColors(sunsetHemiSky, nightHemiSky, night)
    hemiLight.intensity = 1.35 - night * 0.45
    neonRimLeft.intensity = 1.15 + night * 1.15
    neonRimRight.intensity = 0.85 + night * 1.05
    bulbMat.emissiveIntensity = 1.4 + night * 1.6
    seaMat.emissiveIntensity = 0.35 + night * 0.35

    const beamMat = hero.headlightBeam.material as THREE.MeshBasicMaterial
    beamMat.opacity = 0.08 + night * 0.26

    // Sun lowers gracefully into the Mediterranean horizon as night progresses
    skyline.sunMesh.position.y = 22 - night * 18
    ;(skyline.sunMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0.08, 0.92 - night * 0.78)

    updateRoadCurve(visualDistance)

    if (roadMat.map) roadMat.map.offset.y = -(visualDistance / 20.5) % 1
    if (promenadeMat.map) promenadeMat.map.offset.y = -(visualDistance / 10.25) % 1
    if (seaMat.map) seaMat.map.offset.y = -(visualDistance / 45) % 1

    // Parallax Barcelona skyline follows distant curve gently
    const farCurve = sampleCurveAtDz(ROAD_FAR_DZ * 0.8)
    skyline.group.position.x = farCurve.x * 0.35 - state.carX * 0.2

    // Position repeating coastal palms, streetlights, and Barcelona urban blocks
    const scrollOffset = visualDistance % PROP_SPACING
    const edgeOffset = config.roadHalfWidth + 2.4
    for (let i = 0; i < PROP_COUNT; i++) {
      const dz = i * PROP_SPACING - scrollOffset
      const curve = sampleCurveAtDz(dz)
      const worldZ = -dz

      leftPalms[i].position.set(curve.x - edgeOffset - 1.2, 0, worldZ)
      rightPalms[i].position.set(curve.x + edgeOffset + 1.2, 0, worldZ)
      leftLamps[i].position.set(curve.x - edgeOffset + 0.5, 0, worldZ - PROP_SPACING * 0.5)
      rightLamps[i].position.set(curve.x + edgeOffset - 0.5, 0, worldZ - PROP_SPACING * 0.5)
      leftBuildings[i].position.set(curve.x - edgeOffset - 9.5, 0, worldZ)

      const railingX = config.roadHalfWidth + 6.45
      for (let post = 0; post < 4; post++) {
        placeCoastalInstance(railPosts, i * 4 + post, railingX, 0.51, dz + post * PROP_SPACING / 4)
      }
      for (let bar = 0; bar < 2; bar++) {
        placeCoastalInstance(railBars, i * 2 + bar, railingX, bar ? 0.95 : 0.55, dz + PROP_SPACING / 2)
      }
      const benchX = config.roadHalfWidth + 4.65
      if (benches) {
        const benchCurve = sampleCurveAtDz(dz + 7)
        benches[i].position.set(benchCurve.x + benchX, 0, worldZ - 7)
        benches[i].rotation.y = -Math.PI / 2 - benchCurve.angle
        continue
      }
      placeCoastalInstance(benchSeats, i, benchX, 0.47, dz + 7)
      placeCoastalInstance(benchBacks, i, benchX + 0.25, 0.77, dz + 7)
      placeCoastalInstance(benchLegs, i * 2, benchX, 0.23, dz + 6.35)
      placeCoastalInstance(benchLegs, i * 2 + 1, benchX, 0.23, dz + 7.65)
    }
    for (const mesh of [railPosts, railBars, benchSeats, benchBacks, benchLegs]) mesh.instanceMatrix.needsUpdate = true

    // Update hero convertible position, steering, banking, and stylized crash animation
    hero.root.position.set(state.carX, 0, 0)
    const wheelSpin = visualDistance * 2.4
    for (const w of hero.wheels) {
      w.rotation.x = -wheelSpin
    }
    for (const pivot of hero.frontWheelPivots) {
      pivot.rotation.y = -state.wheelAngle * 0.42
    }

    if (state.crashed) {
      const ct = Math.min(state.crashTime, 1.2)
      const spinScale = reducedMotion ? 0.25 : 1.0
      hero.bodyGroup.rotation.y = state.crashSpinDir * ct * 2.8 * spinScale
      hero.bodyGroup.rotation.z = state.crashSpinDir * Math.sin(ct * 11) * 0.14 * Math.exp(-ct * 2.2) * spinScale
      hero.bodyGroup.position.y = Math.max(0, Math.sin(ct * 9) * 0.28 * Math.exp(-ct * 3.5) * spinScale)
      hero.tailLightMat.emissiveIntensity = 1.6 + Math.abs(Math.sin(ct * 16)) * 2.4

      // Neon spark burst
      const sparkAttr = sparkGeo.getAttribute('position') as THREE.BufferAttribute
      const sparkProgress = Math.min(1, state.crashTime / 0.85)
      sparkMat.opacity = reducedMotion ? 0 : Math.max(0, 1 - sparkProgress)
      for (let i = 0; i < SPARK_COUNT; i++) {
        const sv = sparkVelocities[i]
        const t = state.crashTime
        sparkAttr.setXYZ(
          i,
          state.carX + sv.vx * t,
          Math.max(0.08, 0.7 + sv.vy * t - 4.8 * t * t),
          sv.vz * t
        )
      }
      sparkAttr.needsUpdate = true
    } else {
      const roadBounce = reducedMotion ? 0 : Math.sin(visualDistance * 1.4) * 0.018
      hero.bodyGroup.position.y = roadBounce
      hero.bodyGroup.rotation.y = -state.carHeading
      hero.bodyGroup.rotation.z = -state.wheelAngle * (reducedMotion ? 0.03 : 0.09)
      hero.tailLightMat.emissiveIntensity = 2.0 + night * 0.8
      sparkMat.opacity = 0
    }

    // Update obstacles when playing or crashed (keep road scenic & clear during idle overlay preview)
    if (isPlaying || state.crashed) {
      updateObstacles(state.obstacles, state.distance)
    } else {
      for (let i = 0; i < OBSTACLE_POOL_SIZE; i++) {
        obstaclePool[i].root.visible = false
      }
    }

    // Dynamic chase camera smoothly following the car behind on the coastal highway
    const idleSway = !isPlaying && !state.crashed && !reducedMotion ? Math.sin(idleTime * 0.55) * 0.55 : 0
    const shake =
      state.crashed && !reducedMotion && state.crashTime < 0.45
        ? Math.sin(state.crashTime * 48) * 0.22 * (1 - state.crashTime / 0.45)
        : 0

    const camX = state.carX * 0.72 + idleSway + shake
    const camY = 3.25 + (isPlaying ? clamp((state.speed - config.initialSpeed) / 36, 0, 1) * 0.25 : 0)
    const camZ = 6.75 + (isPlaying ? clamp((state.speed - config.initialSpeed) / 36, 0, 1) * 0.45 : 0)
    camera.position.set(camX, camY, camZ)
    const lookCurve = sampleCurveAtDz(32)
    camera.lookAt(state.carX * 0.52 + lookCurve.x * 0.28 + DRIVE_LANE_OFFSET * 0, 0.1, -26)

    renderer.render(scene, camera)
  }

  const resize = (nextW: number, nextH: number) => {
    if (disposed) return
    const safeW = Math.max(1, nextW)
    const safeH = Math.max(1, nextH)
    camera.aspect = safeW / safeH
    camera.updateProjectionMatrix()
    renderer.setSize(safeW, safeH, false)
  }

  const dispose = () => {
    if (disposed) return
    disposed = true
    canvas.removeEventListener('webglcontextlost', handleContextLost, false)
    canvas.removeEventListener('webglcontextrestored', handleContextRestored, false)
    art.dispose()
    disposeObject3D(scene)
    renderer.dispose()
    if (canvas.parentElement === container) {
      container.removeChild(canvas)
    }
  }

  return {
    render,
    setReducedMotion(reduced: boolean) {
      reducedMotion = reduced
    },
    resize,
    dispose,
  }
}
