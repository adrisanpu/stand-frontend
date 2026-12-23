import * as THREE from 'three'
import { releaseScene } from './crossBatches'
import { characterModels } from './crossCharacters'
import { createCrossScene } from './crossScene'
import { CrossSimulation } from './crossSimulation'
import { CROSS_CHARACTERS, type CrossConfig } from './crossTypes'
import { createPropMesh, createVehicleMesh } from './streetModels'
import { festivePalm, salaBuilding, salaSign } from './salamandra'
import { createSignalHousing } from './voxelModels'
import { createBikeLaneTexture, createPanotTexture } from './panotTexture'
import { SUDORIN_PALETTE } from './palette'

function tile(map?: THREE.Texture) {
  return new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: map ? 0xffffff : SUDORIN_PALETTE.asphaltPlum, map: map ?? null }))
}
export const crossPartModels: Record<string, () => THREE.Object3D> = {
  car: () => createVehicleMesh('car_blue', 0), van: () => createVehicleMesh('van', 0),
  taxi: () => createVehicleMesh('taxi', 0), bus: () => createVehicleMesh('bus', 0),
  moped: () => createVehicleMesh('moped', 0), cyclist: () => createVehicleMesh('cyclist', 0),
  tree: () => createPropMesh('tree'), bench: () => createPropMesh('bench'), planter: () => createPropMesh('planter'),
  hedge: () => createPropMesh('hedge'), bollard: () => createPropMesh('bollard'),
  kiosk: () => createPropMesh('kiosk'), bicing: () => createPropMesh('bicing'),
  signal: createSignalHousing, building: salaBuilding, palm: festivePalm, sign: salaSign,
  road: () => tile(), sidewalk: () => tile(createPanotTexture()), bikeLane: () => tile(createBikeLaneTexture()),
}
export type ThumbnailId = CrossConfig['character'] | CrossConfig['scenario'] | `part:${string}`
export type ThumbnailCanvases = Map<ThumbnailId, HTMLCanvasElement>

function copyFrame(source: HTMLCanvasElement, target: HTMLCanvasElement) {
  const context = target.getContext('2d')
  if (!context) throw new Error('CROSS preview canvas unavailable')
  context.drawImage(source, 0, 0, target.width, target.height)
}

export function renderConfigThumbnails(targets: ThumbnailCanvases): ThumbnailId[] {
  const failures: ThumbnailId[] = []
  const characters = Object.keys(CROSS_CHARACTERS) as CrossConfig['character'][]
  const models = [...characters, ...Array.from(targets.keys()).filter((id): id is `part:${string}` => id.startsWith('part:'))]
  let renderer: THREE.WebGLRenderer | undefined
  const scene = new THREE.Scene()
  try {
    const canvas = document.createElement('canvas')
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
    renderer.setSize(240, 180, false)
    scene.add(new THREE.AmbientLight(0xffffff, 1.5))
    const light = new THREE.DirectionalLight(0xffffff, 2)
    light.position.set(-3, 5, -5)
    scene.add(light)
    for (const id of models) {
      let model: THREE.Object3D | undefined
      try {
        model = id.startsWith('part:') ? crossPartModels[id.slice(5)]() : characterModels[id as CrossConfig['character']]()
        scene.add(model)
        const bounds = new THREE.Box3().setFromObject(model)
        const center = bounds.getCenter(new THREE.Vector3())
        const size = bounds.getSize(new THREE.Vector3())
        const halfHeight = Math.max(size.y, size.x * 0.75) * 0.65
        const camera = new THREE.OrthographicCamera(-halfHeight * 4 / 3, halfHeight * 4 / 3,
          halfHeight, -halfHeight, 0.1, 100)
        camera.position.set(center.x, center.y, id.startsWith('part:') ? bounds.max.z + 5 : bounds.min.z - 5)
        camera.lookAt(center)
        renderer.render(scene, camera)
        const target = targets.get(id)
        if (!target) throw new Error(`Missing CROSS preview: ${id}`)
        copyFrame(canvas, target)
      } catch (error) {
        console.error(`CROSS character preview failed: ${id}`, error)
        failures.push(id)
      } finally {
        if (model) {
          scene.remove(model)
          releaseScene(model)
        }
      }
    }
  } catch (error) {
    console.error('CROSS character previews unavailable', error)
    failures.push(...models.filter(id => !failures.includes(id)))
  } finally {
    renderer?.dispose()
    renderer?.forceContextLoss()
  }

  for (const id of ['barcelona', 'salamandra'] as const) {
    let view: ReturnType<typeof createCrossScene> | undefined
    try {
      const canvas = document.createElement('canvas')
      view = createCrossScene(canvas, document.createElement('canvas'), 'sudorin', id)
      view.render(new CrossSimulation(), 0, true)
      const target = targets.get(id)
      if (!target) throw new Error(`Missing CROSS preview: ${id}`)
      copyFrame(canvas, target)
    } catch (error) {
      console.error(`CROSS scene preview failed: ${id}`, error)
      failures.push(id)
    } finally {
      view?.dispose()
    }
  }
  return failures
}
