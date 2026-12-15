import * as THREE from 'three'
import { SUDORIN_PALETTE } from './palette'

export type CarColorVariant = 'blue' | 'green' | 'red' | 'purple' | 'pink'

function flatMat(color: number, emissive = 0x000000, emissiveIntensity = 0): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({
    color,
    emissive,
    emissiveIntensity,
    flatShading: true,
  })
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  castShadow = true,
  receiveShadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
  mesh.position.set(x, y, z)
  mesh.castShadow = castShadow
  mesh.receiveShadow = receiveShadow
  parent.add(mesh)
  return mesh
}

/**
 * SUDORÍN — Bubblegum-pink little devil WITHOUT horns and WITHOUT tail in all views.
 * Teardrop head (round base, single sharp tip at top), compact body, 2 arms, 2 feet, clean back.
 * Local orientation: faces -Z (away from camera in gameplay/28m view).
 * Total height ~1.52 units (projects to ~6.2% of 9:16 screen height).
 */
export function createSudorinModel(): THREE.Group {
  const root = new THREE.Group()
  root.name = 'character_sudorin'

  // Slight warm emissive keeps Sudorín glowing bright bubblegum pink (#FA456E) at small scale
  const pinkMat = flatMat(SUDORIN_PALETTE.sudorinPink, 0x4a0820, 0.35)
  const pinkDarkMat = flatMat(SUDORIN_PALETTE.sudorinPinkDark, 0x350416, 0.25)
  const feetMat = flatMat(SUDORIN_PALETTE.sudorinFeet)

  // Two distinct feet
  addBox(root, 0.19, 0.22, 0.24, -0.15, 0.11, 0, feetMat)
  addBox(root, 0.19, 0.22, 0.24, 0.15, 0.11, 0, feetMat)

  // Compact body (clean back, no tail!)
  addBox(root, 0.5, 0.42, 0.4, 0, 0.43, 0, pinkMat)
  addBox(root, 0.54, 0.1, 0.44, 0, 0.25, 0, pinkDarkMat)

  // Two compact arms at the sides
  addBox(root, 0.14, 0.28, 0.17, -0.31, 0.44, 0, pinkMat)
  addBox(root, 0.14, 0.28, 0.17, 0.31, 0.44, 0, pinkMat)

  // Teardrop head: round plump base tapering cleanly to ONE unmistakable point on top (zero horns!)
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.26, 0.02),
    new THREE.Vector2(0.41, 0.14),
    new THREE.Vector2(0.45, 0.32),
    new THREE.Vector2(0.38, 0.49),
    new THREE.Vector2(0.24, 0.69),
    new THREE.Vector2(0.11, 0.89),
    new THREE.Vector2(0.04, 1.02),
    new THREE.Vector2(0.0, 1.12),
  ]
  const headGeo = new THREE.LatheGeometry(profile, 10)
  const head = new THREE.Mesh(headGeo, pinkMat)
  head.position.set(0, 0.6, 0)
  head.castShadow = true
  head.receiveShadow = true
  root.add(head)

  // Front face eyes (only visible when facing camera in selector; back stays completely clean)
  const eyeMat = flatMat(0x241326)
  addBox(root, 0.08, 0.1, 0.05, -0.14, 0.96, -0.42, eyeMat, false, false)
  addBox(root, 0.08, 0.1, 0.05, 0.14, 0.96, -0.42, eyeMat, false, false)

  return root
}

function addVehicleWheels(
  root: THREE.Group,
  xPositions: number[],
  zHalf: number,
  wheelRadius = 0.16,
): void {
  const wheelMat = flatMat(SUDORIN_PALETTE.wheelDark)
  for (const x of xPositions) {
    addBox(root, wheelRadius * 2, wheelRadius * 2, 0.14, x, wheelRadius, zHalf, wheelMat)
    addBox(root, wheelRadius * 2, wheelRadius * 2, 0.14, x, wheelRadius, -zHalf, wheelMat)
  }
}

/**
 * Iconic Barcelona Black & Yellow Taxi.
 * Faces +X by default (rotate Y by Math.PI to face -X).
 * Length = 1.90 (~1/6 of 11.4 screen width).
 */
export function createTaxiModel(): THREE.Group {
  const root = new THREE.Group()
  root.name = 'vehicle_taxi'

  const bodyMat = flatMat(SUDORIN_PALETTE.taxiBody)
  const yellowMat = flatMat(SUDORIN_PALETTE.taxiYellow, 0x523400, 0.28)
  const signMat = flatMat(SUDORIN_PALETTE.taxiSign, 0x6b4b00, 0.35)
  const windowMat = flatMat(SUDORIN_PALETTE.windowDark)
  const headLightMat = flatMat(SUDORIN_PALETTE.headlightWarm, 0x775500, 0.35)
  const tailLightMat = flatMat(SUDORIN_PALETTE.taillightRed, 0x440000, 0.3)

  // Lower black chassis (hood + trunk), length 2.15 (~15.8% of 13.6 frustum width)
  addBox(root, 2.15, 0.38, 0.96, 0, 0.33, 0, bodyMat)
  // Signature Barcelona bright yellow side doors (tall & bold so clearly readable from above)
  addBox(root, 1.12, 0.4, 1.0, -0.02, 0.35, 0, yellowMat)

  // Black cabin roof
  addBox(root, 1.12, 0.38, 0.86, -0.05, 0.71, 0, bodyMat)
  // Dark window band
  addBox(root, 1.16, 0.24, 0.74, -0.05, 0.69, 0, windowMat)
  addBox(root, 0.92, 0.24, 0.89, -0.05, 0.69, 0, windowMat)

  // Yellow roof taxi lamp
  addBox(root, 0.34, 0.16, 0.38, -0.05, 0.97, 0, signMat)

  // Headlights (+X front) & Taillights (-X back)
  addBox(root, 0.06, 0.13, 0.19, 1.08, 0.34, 0.29, headLightMat, false, false)
  addBox(root, 0.06, 0.13, 0.19, 1.08, 0.34, -0.29, headLightMat, false, false)
  addBox(root, 0.06, 0.13, 0.19, -1.08, 0.34, 0.29, tailLightMat, false, false)
  addBox(root, 0.06, 0.13, 0.19, -1.08, 0.34, -0.29, tailLightMat, false, false)

  addVehicleWheels(root, [-0.62, 0.62], 0.46, 0.17)
  return root
}

/**
 * Barcelona City Bus (cream upper roof + dark window strip + red lower stripe).
 * Faces +X by default. Length = 3.05.
 */
export function createBusModel(): THREE.Group {
  const root = new THREE.Group()
  root.name = 'vehicle_bus'

  const creamMat = flatMat(SUDORIN_PALETTE.busCream)
  const redMat = flatMat(SUDORIN_PALETTE.busRedStripe)
  const winMat = flatMat(SUDORIN_PALETTE.busWindow)
  const headLightMat = flatMat(SUDORIN_PALETTE.headlightWarm, 0x664400, 0.3)

  // Lower red skirt
  addBox(root, 3.05, 0.34, 1.02, 0, 0.33, 0, redMat)
  // Upper cream cabin
  addBox(root, 3.05, 0.72, 1.02, 0, 0.85, 0, creamMat)
  // Top roof trim
  addBox(root, 2.9, 0.08, 0.92, 0, 1.24, 0, creamMat)

  // Side windows (6 panes along sides)
  for (let i = 0; i < 6; i++) {
    const wx = -1.1 + i * 0.44
    addBox(root, 0.32, 0.34, 1.05, wx, 0.86, 0, winMat, false, false)
  }
  // Front & rear windshields
  addBox(root, 3.08, 0.36, 0.84, 0, 0.86, 0, winMat, false, false)

  // Headlights (+X front)
  addBox(root, 0.06, 0.12, 0.18, 1.53, 0.34, 0.32, headLightMat, false, false)
  addBox(root, 0.06, 0.12, 0.18, 1.53, 0.34, -0.32, headLightMat, false, false)

  addVehicleWheels(root, [-0.95, 0.95], 0.49, 0.18)
  return root
}

/**
 * Compact voxel city car in 5 palette variants.
 * Faces +X by default. Length = 1.55.
 */
export function createCarModel(variant: CarColorVariant): THREE.Group {
  const root = new THREE.Group()
  root.name = `vehicle_car_${variant}`

  const colorMap: Record<CarColorVariant, [number, number]> = {
    blue: [SUDORIN_PALETTE.carBlue, SUDORIN_PALETTE.carBlueRoof],
    green: [SUDORIN_PALETTE.carGreen, SUDORIN_PALETTE.carGreenRoof],
    red: [SUDORIN_PALETTE.carRed, SUDORIN_PALETTE.carRedRoof],
    purple: [SUDORIN_PALETTE.carPurple, SUDORIN_PALETTE.carPurpleRoof],
    pink: [SUDORIN_PALETTE.sudorinPink, 0xff6e96],
  }
  const [bodyHex, roofHex] = colorMap[variant]

  const bodyMat = flatMat(bodyHex)
  const roofMat = flatMat(roofHex)
  const winMat = flatMat(SUDORIN_PALETTE.windowDark)
  const headLightMat = flatMat(SUDORIN_PALETTE.headlightWarm, 0x664400, 0.3)

  addBox(root, 1.55, 0.34, 0.88, 0, 0.31, 0, bodyMat)
  addBox(root, 0.86, 0.34, 0.78, -0.06, 0.64, 0, roofMat)
  addBox(root, 0.9, 0.2, 0.66, -0.06, 0.62, 0, winMat, false, false)
  addBox(root, 0.68, 0.2, 0.81, -0.06, 0.62, 0, winMat, false, false)
  addBox(root, 0.05, 0.11, 0.16, 0.78, 0.32, 0.26, headLightMat, false, false)
  addBox(root, 0.05, 0.11, 0.16, 0.78, 0.32, -0.26, headLightMat, false, false)

  addVehicleWheels(root, [-0.46, 0.46], 0.42, 0.15)
  return root
}

/**
 * Delivery Van (boxy cream cargo + orange-red front cab).
 * Faces +X by default. Length = 2.0.
 */
export function createVanModel(): THREE.Group {
  const root = new THREE.Group()
  root.name = 'vehicle_van'

  const cargoMat = flatMat(SUDORIN_PALETTE.vanCargo)
  const cabMat = flatMat(SUDORIN_PALETTE.vanCab)
  const winMat = flatMat(SUDORIN_PALETTE.windowDark)

  addBox(root, 1.32, 0.82, 0.94, -0.32, 0.59, 0, cargoMat)
  addBox(root, 0.64, 0.64, 0.88, 0.66, 0.5, 0, cabMat)
  addBox(root, 0.32, 0.26, 0.91, 0.74, 0.6, 0, winMat, false, false)
  addBox(root, 0.06, 0.26, 0.74, 0.98, 0.6, 0, winMat, false, false)

  addVehicleWheels(root, [-0.6, 0.6], 0.45, 0.16)
  return root
}

/**
 * Blue Moped + Rider wearing light jacket & white helmet.
 * Faces +X by default.
 */
export function createMopedModel(): THREE.Group {
  const root = new THREE.Group()
  root.name = 'vehicle_moped'

  const scooterMat = flatMat(SUDORIN_PALETTE.mopedBlue)
  const wheelMat = flatMat(SUDORIN_PALETTE.wheelDark)
  const jacketMat = flatMat(0xf4dcd0)
  const helmetMat = flatMat(0xfff1e4)
  const skinMat = flatMat(0xe8a07a)

  addBox(root, 0.84, 0.24, 0.34, 0, 0.28, 0, scooterMat)
  addBox(root, 0.22, 0.42, 0.32, 0.3, 0.48, 0, scooterMat)
  addBox(root, 0.22, 0.22, 0.14, -0.3, 0.14, 0, wheelMat)
  addBox(root, 0.22, 0.22, 0.14, 0.32, 0.14, 0, wheelMat)

  // Rider
  addBox(root, 0.28, 0.36, 0.34, -0.02, 0.62, 0, jacketMat)
  addBox(root, 0.28, 0.26, 0.28, 0.02, 0.94, 0, helmetMat)
  addBox(root, 0.06, 0.12, 0.2, 0.16, 0.9, 0, skinMat, false, false)

  return root
}

/**
 * Cyclist on the red Barcelona bike lane.
 * Faces +X by default.
 */
export function createCyclistModel(hatColor = 0xf5d13b, shirtColor = 0x4b77d6): THREE.Group {
  const root = new THREE.Group()
  root.name = 'vehicle_cyclist'

  const wheelMat = flatMat(SUDORIN_PALETTE.wheelDark)
  const frameMat = flatMat(0xded2cb)
  const shirtMat = flatMat(shirtColor)
  const skinMat = flatMat(0xf2ab82)
  const hatMat = flatMat(hatColor)

  // Wheels + frame
  addBox(root, 0.26, 0.26, 0.09, -0.28, 0.16, 0, wheelMat)
  addBox(root, 0.26, 0.26, 0.09, 0.28, 0.16, 0, wheelMat)
  addBox(root, 0.56, 0.12, 0.1, 0, 0.32, 0, frameMat)
  addBox(root, 0.08, 0.28, 0.34, 0.24, 0.48, 0, frameMat)

  // Rider
  addBox(root, 0.24, 0.34, 0.3, -0.02, 0.6, 0, shirtMat)
  addBox(root, 0.24, 0.22, 0.24, 0.04, 0.88, 0, skinMat)
  addBox(root, 0.27, 0.11, 0.27, 0.04, 1.0, 0, hatMat)

  return root
}

/**
 * Barcelona voxel street tree (tall warm trunk + clustered yellow-green cube canopy).
 */
export function createTreeModel(scale = 1): THREE.Group {
  const root = new THREE.Group()
  root.name = 'prop_tree'

  const trunkMat = flatMat(SUDORIN_PALETTE.treeTrunk)
  const leafLight = flatMat(SUDORIN_PALETTE.treeFoliageLight)
  const leafMid = flatMat(SUDORIN_PALETTE.treeFoliageMid)
  const leafDark = flatMat(SUDORIN_PALETTE.treeFoliageDark)

  addBox(root, 0.34, 1.35, 0.34, 0, 0.675, 0, trunkMat)

  // Voxel foliage cluster
  addBox(root, 0.92, 0.78, 0.92, 0, 1.58, 0, leafMid)
  addBox(root, 0.62, 0.58, 0.62, -0.34, 1.72, 0.24, leafLight)
  addBox(root, 0.58, 0.54, 0.58, 0.36, 1.62, -0.22, leafDark)
  addBox(root, 0.56, 0.52, 0.56, 0.26, 1.88, 0.26, leafLight)
  addBox(root, 0.52, 0.48, 0.52, -0.22, 2.02, -0.14, leafLight)

  root.scale.setScalar(scale)
  return root
}

export function createBenchModel(): THREE.Group {
  const root = new THREE.Group()
  root.name = 'prop_bench'
  const topMat = flatMat(SUDORIN_PALETTE.benchTop)
  const legMat = flatMat(SUDORIN_PALETTE.benchLegs)

  addBox(root, 1.05, 0.16, 0.44, 0, 0.36, 0, topMat)
  addBox(root, 0.16, 0.28, 0.36, -0.36, 0.14, 0, legMat)
  addBox(root, 0.16, 0.28, 0.36, 0.36, 0.14, 0, legMat)
  return root
}

export function createPlanterModel(length = 1.4): THREE.Group {
  const root = new THREE.Group()
  root.name = 'prop_planter'
  const boxMat = flatMat(SUDORIN_PALETTE.planterBox)
  const grassMat = flatMat(SUDORIN_PALETTE.planterGrass)
  const flowerMat = flatMat(SUDORIN_PALETTE.flowerPink)

  addBox(root, length, 0.32, 0.62, 0, 0.16, 0, boxMat)
  addBox(root, length - 0.14, 0.14, 0.48, 0, 0.36, 0, grassMat)

  const count = Math.max(2, Math.floor(length * 2.2))
  for (let i = 0; i < count; i++) {
    const fx = -length * 0.35 + (i / Math.max(1, count - 1)) * length * 0.7
    const fz = i % 2 === 0 ? -0.1 : 0.1
    addBox(root, 0.15, 0.15, 0.15, fx, 0.49, fz, flowerMat)
  }
  return root
}

export function createHedgeModel(blocks = 2): THREE.Group {
  const root = new THREE.Group()
  root.name = 'prop_hedge'
  const lightMat = flatMat(SUDORIN_PALETTE.hedgeLight)
  const darkMat = flatMat(SUDORIN_PALETTE.hedgeDark)

  for (let i = 0; i < blocks; i++) {
    const x = (i - (blocks - 1) / 2) * 0.56
    const h = i % 2 === 0 ? 0.54 : 0.44
    addBox(root, 0.52, h, 0.52, x, h / 2, 0, i % 2 === 0 ? lightMat : darkMat)
  }
  return root
}

export function createBollardModel(): THREE.Group {
  const root = new THREE.Group()
  root.name = 'prop_bollard'
  addBox(root, 0.16, 0.52, 0.16, 0, 0.26, 0, flatMat(SUDORIN_PALETTE.bollardDark))
  return root
}

/**
 * Iconic Barcelona Bicing dock station (terminal pillar + 3 red parked bicycles).
 */
export function createBicingRackModel(): THREE.Group {
  const root = new THREE.Group()
  root.name = 'prop_bicing_rack'

  const postMat = flatMat(SUDORIN_PALETTE.bicingPost)
  const redMat = flatMat(SUDORIN_PALETTE.bicingRed)
  const wheelMat = flatMat(SUDORIN_PALETTE.wheelDark)

  // Terminal kiosk post on left
  addBox(root, 0.24, 0.78, 0.28, -0.95, 0.39, 0, postMat)

  // 3 parked red Bicing bikes
  for (let i = 0; i < 3; i++) {
    const bx = -0.35 + i * 0.56
    addBox(root, 0.12, 0.28, 0.28, bx, 0.14, 0.2, wheelMat)
    addBox(root, 0.12, 0.28, 0.28, bx, 0.14, -0.22, wheelMat)
    addBox(root, 0.14, 0.34, 0.58, bx, 0.4, 0, redMat)
    addBox(root, 0.32, 0.08, 0.08, bx, 0.62, -0.18, wheelMat)
  }
  return root
}

/**
 * Classic dark-green Barcelona street kiosk with warm glowing windows.
 */
export function createKioskModel(): THREE.Group {
  const root = new THREE.Group()
  root.name = 'prop_barcelona_kiosk'

  const greenMat = flatMat(SUDORIN_PALETTE.kioskGreen)
  const roofMat = flatMat(SUDORIN_PALETTE.kioskGreenRoof)
  const glowMat = flatMat(SUDORIN_PALETTE.kioskGlow, 0xd47a10, 0.85)

  // Base plinth & dark-green body
  addBox(root, 1.15, 0.32, 1.15, 0, 0.16, 0, greenMat)
  addBox(root, 1.04, 1.15, 1.04, 0, 0.88, 0, greenMat)
  // Glowing golden window panes on front & sides
  addBox(root, 0.72, 0.62, 1.07, 0, 0.92, 0, glowMat, false, false)
  addBox(root, 1.07, 0.62, 0.72, 0, 0.92, 0, glowMat, false, false)
  // Window mullion crossbars
  addBox(root, 0.1, 0.64, 1.09, 0, 0.92, 0, greenMat, false, false)
  addBox(root, 1.09, 0.64, 0.1, 0, 0.92, 0, greenMat, false, false)

  // Stepped cupola roof
  addBox(root, 1.24, 0.22, 1.24, 0, 1.56, 0, roofMat)
  addBox(root, 0.86, 0.3, 0.86, 0, 1.82, 0, roofMat)
  addBox(root, 0.38, 0.26, 0.38, 0, 2.08, 0, roofMat)
  return root
}

/**
 * Eixample chamfered apartment building corner (seen at bottom-left of reference frame).
 */
export function createEixampleBuildingModel(): THREE.Group {
  const root = new THREE.Group()
  root.name = 'prop_eixample_building'

  const wallMat = flatMat(SUDORIN_PALETTE.buildingOchre)
  const trimMat = flatMat(SUDORIN_PALETTE.buildingTrim)
  const winMat = flatMat(SUDORIN_PALETTE.buildingWindow)
  const railMat = flatMat(SUDORIN_PALETTE.bollardDark)

  addBox(root, 2.4, 3.6, 2.4, 0, 1.8, 0, wallMat)
  // Cornice roof rim
  addBox(root, 2.6, 0.26, 2.6, 0, 3.66, 0, trimMat)
  // Upper recessed roof terrace
  addBox(root, 2.1, 0.18, 2.1, 0, 3.82, 0, flatMat(SUDORIN_PALETTE.buildingShadow))
  // Tall window + iron balcony on visible front (+Z) and side (+X)
  addBox(root, 0.72, 1.15, 0.12, 0.45, 2.25, 1.2, winMat, false, false)
  addBox(root, 1.05, 0.14, 0.36, 0.45, 1.62, 1.34, trimMat)
  addBox(root, 1.02, 0.36, 0.08, 0.45, 1.86, 1.5, railMat)

  addBox(root, 0.12, 1.15, 0.72, 1.2, 2.25, 0.35, winMat, false, false)
  return root
}

/**
 * ANOT AT — Caricature inspired by Alberto Núñez Feijóo.
 * Recognizable from behind: navy suit, silver-grey combed hair, glasses on front,
 * and a white crosswalk blueprint map held upside-down at his side.
 * Same logical footprint & height scale as Sudorín.
 */
export function createAnotAtModel(): THREE.Group {
  const root = new THREE.Group()
  root.name = 'character_anot_at'

  const suitMat = flatMat(0x213563, 0x091026, 0.2)
  const shirtMat = flatMat(0xf5f0ea)
  const tieMat = flatMat(0xc9353c)
  const skinMat = flatMat(0xf5b38c)
  const hairMat = flatMat(0xd9dee6, 0x333842, 0.2)
  const shoeMat = flatMat(0x241926)
  const glassesMat = flatMat(0x231a29)
  const mapMat = flatMat(0xfff5e6, 0x3b2c1a, 0.25)

  // Shoes & trousers
  addBox(root, 0.18, 0.22, 0.24, -0.14, 0.11, 0, shoeMat)
  addBox(root, 0.18, 0.22, 0.24, 0.14, 0.11, 0, shoeMat)

  // Navy suit jacket (clean distinct dark-blue back silhouette)
  addBox(root, 0.54, 0.5, 0.38, 0, 0.47, 0, suitMat)
  // Front shirt & tie (visible in selector)
  addBox(root, 0.16, 0.32, 0.04, 0, 0.52, -0.19, shirtMat, false, false)
  addBox(root, 0.07, 0.26, 0.05, 0, 0.49, -0.2, tieMat, false, false)

  // Arms
  addBox(root, 0.14, 0.34, 0.16, -0.34, 0.47, 0, suitMat)
  const rightArm = new THREE.Group()
  rightArm.name = 'prop_arm_right'
  rightArm.position.set(0.34, 0.52, 0)
  addBox(rightArm, 0.14, 0.34, 0.16, 0, -0.05, 0, suitMat)
  // Upside-down crosswalk blueprint folder sticking out to the right
  const mapGroup = new THREE.Group()
  mapGroup.name = 'prop_crosswalk_map'
  mapGroup.position.set(0.14, -0.02, -0.06)
  addBox(mapGroup, 0.06, 0.44, 0.36, 0, 0, 0, mapMat)
  // Tiny crosswalk stripes drawn on the blueprint (upside down!)
  addBox(mapGroup, 0.08, 0.05, 0.24, 0, 0.1, 0, suitMat, false, false)
  addBox(mapGroup, 0.08, 0.05, 0.24, 0, 0.0, 0, suitMat, false, false)
  addBox(mapGroup, 0.08, 0.05, 0.24, 0, -0.1, 0, suitMat, false, false)
  rightArm.add(mapGroup)
  root.add(rightArm)

  // Head + bright silver-grey combed hair (instantly recognizable from behind)
  const headGroup = new THREE.Group()
  headGroup.name = 'prop_head'
  headGroup.position.set(0, 0.96, 0)
  addBox(headGroup, 0.46, 0.44, 0.42, 0, 0, 0, skinMat)
  // Silver hair cap + back hair + side sweep
  addBox(headGroup, 0.5, 0.18, 0.46, 0, 0.18, 0.02, hairMat)
  addBox(headGroup, 0.48, 0.3, 0.16, 0, 0.04, 0.16, hairMat)
  // Glasses on front face
  addBox(headGroup, 0.16, 0.11, 0.05, -0.12, 0.02, -0.22, glassesMat, false, false)
  addBox(headGroup, 0.16, 0.11, 0.05, 0.12, 0.02, -0.22, glassesMat, false, false)
  addBox(headGroup, 0.08, 0.03, 0.05, 0, 0.03, -0.22, glassesMat, false, false)
  root.add(headGroup)

  return root
}

/**
 * GUIRI FLASH — Provisional slot 3.
 * Recognizable from behind: wide cream bucket hat, bright turquoise shirt,
 * oversized beige backpack + hanging black camera on side.
 */
export function createGuiriFlashModel(): THREE.Group {
  const root = new THREE.Group()
  root.name = 'character_guiri_flash'

  const shirtMat = flatMat(0x28c7b7, 0x093a35, 0.25)
  const shortsMat = flatMat(0xd99b66)
  const socksMat = flatMat(0xffffff)
  const sandalMat = flatMat(0x5c362c)
  const hatMat = flatMat(0xffe8a6, 0x3b2c0d, 0.2)
  const hatBandMat = flatMat(0xf04e42)
  const skinMat = flatMat(0xff9278) // sunburned lobster-pink skin!
  const packMat = flatMat(0xead2a8)
  const camMat = flatMat(0x241d2a)
  const flashMat = flatMat(0xfffbe0, 0xffee99, 0.6)

  // Sandals + white socks
  addBox(root, 0.18, 0.1, 0.25, -0.14, 0.05, 0, sandalMat)
  addBox(root, 0.18, 0.1, 0.25, 0.14, 0.05, 0, sandalMat)
  addBox(root, 0.16, 0.14, 0.18, -0.14, 0.16, 0, socksMat)
  addBox(root, 0.16, 0.14, 0.18, 0.14, 0.16, 0, socksMat)

  // Shorts + turquoise Hawaiian shirt
  addBox(root, 0.48, 0.16, 0.36, 0, 0.28, 0, shortsMat)
  addBox(root, 0.52, 0.38, 0.38, 0, 0.54, 0, shirtMat)
  addBox(root, 0.14, 0.28, 0.16, -0.32, 0.52, 0, skinMat)
  addBox(root, 0.14, 0.28, 0.16, 0.32, 0.52, 0, skinMat)

  // Giant cream tourist backpack on back (+Z)
  addBox(root, 0.46, 0.46, 0.24, 0, 0.56, 0.26, packMat)
  addBox(root, 0.38, 0.14, 0.08, 0, 0.46, 0.38, hatBandMat)

  // Hanging camera on right side + lens
  const camGroup = new THREE.Group()
  camGroup.name = 'prop_camera'
  camGroup.position.set(0.32, 0.52, -0.22)
  addBox(camGroup, 0.22, 0.16, 0.14, 0, 0, 0, camMat)
  addBox(camGroup, 0.09, 0.09, 0.08, 0, 0, -0.09, flashMat, false, false)
  root.add(camGroup)

  // Sunburned head + wide bucket hat (distinct wide silhouette from behind)
  addBox(root, 0.44, 0.38, 0.4, 0, 0.92, 0, skinMat)
  addBox(root, 0.72, 0.1, 0.68, 0, 1.1, 0, hatMat)
  addBox(root, 0.5, 0.08, 0.48, 0, 1.16, 0, hatBandMat)
  addBox(root, 0.46, 0.18, 0.44, 0, 1.26, 0, hatMat)

  const eyeMat = flatMat(0x231627)
  addBox(root, 0.08, 0.08, 0.05, -0.11, 0.94, -0.21, eyeMat, false, false)
  addBox(root, 0.08, 0.08, 0.05, 0.11, 0.94, -0.21, eyeMat, false, false)

  return root
}

/**
 * YAYA TURBO — Provisional slot 4.
 * Recognizable from behind: tall high white-lavender bun on top of head,
 * mint-green cardigan, and bright red shopping trolley riding beside her.
 */
export function createYayaTurboModel(): THREE.Group {
  const root = new THREE.Group()
  root.name = 'character_yaya_turbo'

  const cardiganMat = flatMat(0x4dd49b, 0x10402b, 0.25)
  const skirtMat = flatMat(0x523766)
  const shoeMat = flatMat(0x2c1b2e)
  const skinMat = flatMat(0xf5bea0)
  const hairMat = flatMat(0xe9dfff, 0x3b2f52, 0.25)
  const trolleyRedMat = flatMat(0xe83b3b, 0x450b0b, 0.25)
  const trolleyFrameMat = flatMat(0xcfd4de)
  const orangeMat = flatMat(0xff8c24, 0x522500, 0.3)

  // Shoes & skirt
  addBox(root, 0.16, 0.18, 0.22, -0.12, 0.09, 0, shoeMat)
  addBox(root, 0.16, 0.18, 0.22, 0.12, 0.09, 0, shoeMat)
  addBox(root, 0.48, 0.24, 0.4, 0, 0.28, 0, skirtMat)

  // Mint cardigan + arms
  addBox(root, 0.5, 0.38, 0.38, 0, 0.56, 0, cardiganMat)
  addBox(root, 0.13, 0.28, 0.15, -0.3, 0.54, 0, cardiganMat)
  addBox(root, 0.13, 0.28, 0.15, 0.3, 0.54, 0, cardiganMat)

  // Head + tall white-lavender bun sitting proudly on crown (unmistakable from behind!)
  addBox(root, 0.42, 0.36, 0.4, 0, 0.92, 0, skinMat)
  addBox(root, 0.46, 0.24, 0.44, 0, 1.06, 0.04, hairMat)
  addBox(root, 0.28, 0.26, 0.28, 0, 1.28, 0.06, hairMat)

  // Front eyes + glasses
  const eyeMat = flatMat(0x241628)
  addBox(root, 0.09, 0.09, 0.05, -0.1, 0.92, -0.21, eyeMat, false, false)
  addBox(root, 0.09, 0.09, 0.05, 0.1, 0.92, -0.21, eyeMat, false, false)

  // Red plaid shopping trolley loaded with oranges on the right side
  const trolley = new THREE.Group()
  trolley.name = 'prop_trolley'
  trolley.position.set(0.46, 0, 0.08)
  addBox(trolley, 0.26, 0.44, 0.26, 0, 0.32, 0, trolleyRedMat)
  addBox(trolley, 0.08, 0.62, 0.06, -0.12, 0.42, -0.12, trolleyFrameMat)
  addBox(trolley, 0.16, 0.14, 0.14, 0.02, 0.1, 0.08, shoeMat)
  // Oranges peeking out of top of trolley!
  addBox(trolley, 0.11, 0.11, 0.11, -0.05, 0.58, -0.03, orangeMat)
  addBox(trolley, 0.11, 0.11, 0.11, 0.06, 0.59, 0.04, orangeMat)
  root.add(trolley)

  return root
}

/**
 * XAVI RUEDAS — Provisional slot 5.
 * Recognizable from behind: rounded white helmet with neon stripe +
 * HUGE glowing lime-green/cyan thermal cube backpack sticking above shoulders.
 */
export function createXaviRuedasModel(): THREE.Group {
  const root = new THREE.Group()
  root.name = 'character_xavi_ruedas'

  const jacketMat = flatMat(0x2a2f45)
  const pantsMat = flatMat(0x1f2333)
  const sneakerMat = flatMat(0x52f2c5, 0x0b3b2d, 0.25)
  const skinMat = flatMat(0xf2ab82)
  const helmetMat = flatMat(0xf8f8ff, 0x2a2a38, 0.2)
  const visorMat = flatMat(0x1e2538)
  const cubeMat = flatMat(0xa4f22c, 0x2b4506, 0.35)
  const cubeStripeMat = flatMat(0x26d9cf, 0x083836, 0.3)

  // Neon sneakers + legs
  addBox(root, 0.18, 0.18, 0.24, -0.14, 0.09, 0, sneakerMat)
  addBox(root, 0.18, 0.18, 0.24, 0.14, 0.09, 0, sneakerMat)
  addBox(root, 0.44, 0.14, 0.34, 0, 0.24, 0, pantsMat)

  // Jacket + arms
  addBox(root, 0.48, 0.38, 0.36, 0, 0.5, 0, jacketMat)
  addBox(root, 0.14, 0.28, 0.16, -0.3, 0.5, 0, jacketMat)
  addBox(root, 0.14, 0.28, 0.16, 0.3, 0.5, 0, jacketMat)

  // Head + white helmet with neon stripe
  addBox(root, 0.42, 0.34, 0.38, 0, 0.88, -0.02, skinMat)
  addBox(root, 0.5, 0.28, 0.48, 0, 1.04, 0, helmetMat)
  addBox(root, 0.52, 0.08, 0.16, 0, 1.0, -0.18, visorMat, false, false)
  addBox(root, 0.12, 0.3, 0.5, 0, 1.06, 0, cubeStripeMat)

  // Huge lime-green thermal delivery cube backpack towering behind shoulders!
  const cube = new THREE.Group()
  cube.name = 'prop_delivery_cube'
  cube.position.set(0, 0.78, 0.34)
  addBox(cube, 0.62, 0.62, 0.42, 0, 0, 0, cubeMat)
  addBox(cube, 0.64, 0.12, 0.44, 0, 0.12, 0, cubeStripeMat)
  root.add(cube)

  return root
}

/**
 * Lateral traffic light post for 50-79 m signal-controlled crossing lanes.
 * Clearly readable even without sound: bright red / amber / green lamp head.
 */
export function createTrafficLightModel(): {
  group: THREE.Group
  setLight: (state: 'red' | 'amber' | 'green') => void
} {
  const group = new THREE.Group()
  group.name = 'prop_traffic_light'

  const poleMat = flatMat(0x322236)
  const housingMat = flatMat(0x221728)

  addBox(group, 0.14, 1.65, 0.14, 0, 0.825, 0, poleMat)
  addBox(group, 0.34, 0.82, 0.34, 0, 1.85, 0, housingMat)

  const redMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 })
  const amberMat = new THREE.MeshBasicMaterial({ color: 0x4a3818 })
  const greenMat = new THREE.MeshBasicMaterial({ color: 0x164026 })

  addBox(group, 0.22, 0.18, 0.38, 0, 2.08, 0, redMat, false, false)
  addBox(group, 0.22, 0.18, 0.38, 0, 1.85, 0, amberMat, false, false)
  addBox(group, 0.22, 0.18, 0.38, 0, 1.62, 0, greenMat, false, false)

  return {
    group,
    setLight(state: 'red' | 'amber' | 'green') {
      redMat.color.setHex(state === 'red' ? 0xff3b30 : 0x4a1818)
      amberMat.color.setHex(state === 'amber' ? 0xffd026 : 0x4a3818)
      greenMat.color.setHex(state === 'green' ? 0x35e878 : 0x164026)
    },
  }
}
