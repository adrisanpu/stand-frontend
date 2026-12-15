import * as THREE from 'three'
import { ENGINE_DEFAULTS } from './palette'
import { SudorinRenderer } from './sudorinRenderer'
import {
  createBenchModel,
  createBicingRackModel,
  createBollardModel,
  createBusModel,
  createCarModel,
  createCyclistModel,
  createEixampleBuildingModel,
  createHedgeModel,
  createKioskModel,
  createMopedModel,
  createPlanterModel,
  createSudorinModel,
  createTaxiModel,
  createTreeModel,
  createVanModel,
} from './voxelModels'

export interface Scene28mHandles {
  sudorin: THREE.Group
  leadTaxi: THREE.Group
  leadTaxiBaseX: number
  setSudorinVisible: (visible: boolean) => void
  setLeadTaxiOffsetX: (offsetX: number) => void
}

/**
 * Builds the deterministic, reproducible "28 m comparison scene" matching
 * the approved reference PNG («Sudorín corre entre panots al atardecer.png»).
 *
 * Every element (panot pavement, road markings, furniture, vehicles, Sudorín)
 * is mounted in its own scene layer so hiding Sudorín or moving the taxi
 * exposes complete panot/asphalt geometry underneath.
 */
export function buildScene28m(engine: SudorinRenderer): Scene28mHandles {
  engine.clearDynamicLayers()

  const tanAz = Math.tan(THREE.MathUtils.degToRad(ENGINE_DEFAULTS.cameraAzimuthDeg))
  const focusZ = -8.4
  // Keep x = 0 horizontally centered at Sudorin's row (z = 0)
  const focusX = focusZ * tanAz

  engine.setCameraFocus(focusX, focusZ)

  /** World X coordinate that sits at horizontal screen offset `colOffset` (in tiles) on row `z` */
  const wx = (z: number, colOffset: number): number => z * tanAz + colOffset
  const snapCenter = (z: number): number => Math.round(z * tanAz)

  const bandWidth = 34
  const sidewalkTopY = 0.14

  // Helper to place a sidewalk band with integer-locked panot grid joints
  const addSidewalk = (zCenter: number, depthRows: number) => {
    const mesh = engine.addSidewalkBand(zCenter, depthRows, bandWidth, sidewalkTopY)
    mesh.position.x = snapCenter(zCenter)
  }
  const addRoad = (zCenter: number, depthRows: number) => {
    const mesh = engine.addRoadBand(zCenter, depthRows, bandWidth)
    mesh.position.x = snapCenter(zCenter)
  }
  const addBikeLane = (zCenter: number, depthRows: number) => {
    const mesh = engine.addBikeLaneBand(zCenter, depthRows, bandWidth)
    mesh.position.x = snapCenter(zCenter)
  }

  // ---------------------------------------------------------------------------
  // 1. GROUND BANDS (from bottom z=+8 up to top z=-25)
  // ---------------------------------------------------------------------------
  addSidewalk(7.5, 2) // Bottom edge sidewalk
  addRoad(4.3, 4.4) // Road behind Sudorin
  addSidewalk(0.1, 3) // Sudorin's 3-panot-deep sidewalk
  addRoad(-3.3, 3.8) // First crossing ahead of Sudorin (Taxi + Bus)
  addSidewalk(-6.0, 2) // Second median
  addRoad(-8.6, 3.2) // Middle road (Taxi left, green car, van)
  addSidewalk(-11.0, 2) // Median before red bike lane (bench, tree, kiosk)
  addBikeLane(-12.9, 1.8) // Red Barcelona bike lane at mid-upper frame
  addSidewalk(-14.8, 2) // Sidewalk above bike lane (planter + hedges)
  addRoad(-17.6, 3.6) // Upper road (purple car, bus, red/blue cars)
  addSidewalk(-20.2, 2) // Upper median (bench + tall tree)
  addRoad(-22.8, 3.2) // Top road (taxi upper-left, pink car behind HUD)
  addSidewalk(-25.4, 2) // Top edge sidewalk

  // ---------------------------------------------------------------------------
  // 2. CROSSWALKS (separate markings layer)
  // ---------------------------------------------------------------------------
  engine.addCrosswalk(wx(4.3, -1.8), 4.3, 4.2, 5)
  engine.addCrosswalk(wx(-3.3, -2.0), -3.3, 3.6, 5)
  engine.addCrosswalk(wx(-8.6, -1.5), -8.6, 3.0, 4)
  engine.addCrosswalk(wx(-17.6, -1.0), -17.6, 3.4, 5)
  engine.addCrosswalk(wx(-22.8, -0.4), -22.8, 3.0, 4)

  // ---------------------------------------------------------------------------
  // 3. STREET FURNITURE & BARCELONA LANDMARKS
  // ---------------------------------------------------------------------------
  const placeProp = (obj: THREE.Object3D, z: number, colOffset: number, y = sidewalkTopY) => {
    obj.position.set(wx(z, colOffset), y, z)
    engine.layers.furniture.add(obj)
  }

  // Bottom-left Eixample corner apartment building tucked cleanly in corner
  placeProp(createEixampleBuildingModel(), 7.8, -6.5, 0)

  // Bottom sidewalk props
  placeProp(createTreeModel(1.05), 7.2, -0.5)
  placeProp(createHedgeModel(2), 7.2, 4.2)
  placeProp(createPlanterModel(1.3), 5.6, -3.9, 0.01)

  // Sudorin's sidewalk (bench, bollard, tree, planter left; Bicing station right)
  placeProp(createPlanterModel(1.5), -0.3, -5.2)
  placeProp(createTreeModel(1.08), -0.1, -3.7)
  placeProp(createBollardModel(), 0.2, -2.85)
  placeProp(createBenchModel(), 0.15, -1.85)
  placeProp(createBicingRackModel(), 0.65, 4.2)

  // Second median (z = -6.0)
  placeProp(createHedgeModel(2), -5.9, 1.5)

  // Median before bike lane (z = -11.0): bench, tree, iconic green kiosk with warm glow
  placeProp(createBenchModel(), -10.9, 0.9)
  placeProp(createTreeModel(1.05), -10.8, 2.8)
  placeProp(createKioskModel(), -10.5, 4.45)

  // Far-left tree alongside bike lane
  placeProp(createTreeModel(1.0), -13.2, -5.5)

  // Sidewalk above bike lane (z = -14.8): planter on left, bollard, 3 hedges on right
  placeProp(createPlanterModel(1.8), -14.7, -3.9)
  placeProp(createBollardModel(), -14.6, -1.8)
  placeProp(createHedgeModel(3), -14.5, 3.6)

  // Upper median (z = -20.2): bench + tall tree
  placeProp(createBenchModel(), -20.1, 0.5)
  placeProp(createTreeModel(1.12), -20.2, 2.2)

  // Top sidewalk (z = -25.4)
  placeProp(createHedgeModel(2), -25.0, -0.4)
  placeProp(createHedgeModel(2), -24.8, 4.2)

  // ---------------------------------------------------------------------------
  // 4. VEHICLES (paused at exact 28 m snapshot coordinates)
  // ---------------------------------------------------------------------------
  const placeVehicle = (
    obj: THREE.Group,
    z: number,
    colOffset: number,
    dir: 1 | -1 = 1,
  ): THREE.Group => {
    obj.position.set(wx(z, colOffset), 0.01, z)
    obj.rotation.y = dir === 1 ? 0 : Math.PI
    engine.layers.vehicles.add(obj)
    return obj
  }

  // Road behind Sudorin (z = +4.3)
  placeVehicle(createVanModel(), 3.0, -3.9, 1)
  placeVehicle(createCarModel('blue'), 4.0, 0.7, 1)
  placeVehicle(createCarModel('red'), 4.9, 3.9, 1)
  placeVehicle(createMopedModel(), 5.3, 2.0, -1)
  placeVehicle(createCarModel('green'), 6.3, -3.1, 1)
  placeVehicle(createCarModel('blue'), 7.9, 1.5, -1)

  // First crossing ahead of Sudorin (z = -3.3) — Lead Taxi + Bus
  const leadTaxi = placeVehicle(createTaxiModel(), -2.5, -0.7, 1)
  const leadTaxiBaseX = leadTaxi.position.x
  placeVehicle(createBusModel(), -2.3, 2.4, 1)
  placeVehicle(createCarModel('blue'), -4.1, -4.6, 1)
  placeVehicle(createCarModel('blue'), -2.4, 5.2, -1)

  // Middle road (z = -8.6)
  placeVehicle(createTaxiModel(), -7.7, -4.3, 1)
  placeVehicle(createCarModel('green'), -7.6, 0.6, -1)
  placeVehicle(createMopedModel(), -7.0, 4.2, -1)
  placeVehicle(createVanModel(), -9.4, -2.8, 1)

  // Red bike lane (z = -12.9) — two cyclists
  placeVehicle(createCyclistModel(0xf6d33b, 0x4b77d6), -12.85, -1.3, 1)
  placeVehicle(createCyclistModel(0xe33d35, 0x3b86e6), -12.75, 1.8, -1)

  // Upper road (z = -17.6)
  placeVehicle(createCarModel('purple'), -16.5, -2.9, 1)
  placeVehicle(createBusModel(), -16.9, 2.0, 1)
  placeVehicle(createCarModel('red'), -16.6, 5.1, -1)
  placeVehicle(createCarModel('green'), -18.5, -4.8, 1)
  placeVehicle(createCarModel('blue'), -18.6, 4.6, -1)

  // Top road (z = -22.8)
  placeVehicle(createTaxiModel(), -21.9, -2.5, 1)
  placeVehicle(createCarModel('pink'), -23.0, -4.7, 1)
  placeVehicle(createCarModel('red'), -23.9, 2.4, 1)
  placeVehicle(createCarModel('blue'), -23.8, 5.0, -1)

  // ---------------------------------------------------------------------------
  // 5. SUDORÍN (separate player layer, standing on panot at 28 m, facing -Z)
  // ---------------------------------------------------------------------------
  const sudorin = createSudorinModel()
  sudorin.position.set(wx(0.1, -0.05), sidewalkTopY, 0.1)
  engine.layers.player.add(sudorin)

  engine.render()

  return {
    sudorin,
    leadTaxi,
    leadTaxiBaseX,
    setSudorinVisible(visible: boolean) {
      sudorin.visible = visible
      engine.render()
    },
    setLeadTaxiOffsetX(offsetX: number) {
      leadTaxi.position.x = leadTaxiBaseX + offsetX
      engine.render()
    },
  }
}
