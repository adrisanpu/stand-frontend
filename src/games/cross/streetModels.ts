import type * as THREE from 'three'
import type { PropKind, VehicleKind } from './crossSimulation'
import {
  createBenchModel,
  createBicingRackModel,
  createBollardModel,
  createBusModel,
  createCarModel,
  createCyclistModel,
  createHedgeModel,
  createKioskModel,
  createMopedModel,
  createPlanterModel,
  createTaxiModel,
  createTreeModel,
  createVanModel,
} from './voxelModels'

export function createPropMesh(kind: PropKind): THREE.Group {
  switch (kind) {
    case 'tree':
      return createTreeModel(0.92)
    case 'bench':
      return createBenchModel()
    case 'planter':
      return createPlanterModel(1.0)
    case 'hedge':
      return createHedgeModel(1)
    case 'bollard':
      return createBollardModel()
    case 'kiosk':
      return createKioskModel()
    case 'bicing':
      return createBicingRackModel()
  }
}

export function createVehicleMesh(kind: VehicleKind, variant: number): THREE.Group {
  switch (kind) {
    case 'taxi':
      return createTaxiModel()
    case 'bus':
      return createBusModel()
    case 'car_blue':
      return createCarModel('blue')
    case 'car_green':
      return createCarModel('green')
    case 'car_red':
      return createCarModel('red')
    case 'car_purple':
      return createCarModel('purple')
    case 'van':
      return createVanModel()
    case 'moped':
      return createMopedModel()
    case 'cyclist':
      return createCyclistModel(
        variant % 2 === 0 ? 0xf6d33b : 0xe33d35,
        variant % 2 === 0 ? 0x4b77d6 : 0x3b86e6,
      )
  }
}
