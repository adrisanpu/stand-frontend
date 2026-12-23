import * as THREE from 'three'
import { createSceneAssets } from '../sceneAssets'
import type { VisualAssets, VisualScenario } from '../visualScenario'
import { combineModel, releaseScene, StreetBatches } from './crossBatches'
import { createCrossBackground } from './crossBackground'
import { characterModels } from './crossCharacters'
import type { CrossSimulation, TrafficLightPhase } from './crossSimulation'
import type { CrossStageConfig } from './crossTypes'
import { ENGINE_DEFAULTS as cameraSpec, SUDORIN_PALETTE as day } from './palette'
import { createBikeLaneTexture, createPanotTexture } from './panotTexture'
import { christmasFir, festivePalm, salaBuilding, salaSign, warmHalo } from './salamandra'
import { createPropMesh, createVehicleMesh } from './streetModels'
import { createSignalHousing, createTrafficLightModel } from './voxelModels'

const azimuth = THREE.MathUtils.degToRad(cameraSpec.cameraAzimuthDeg)
const elevation = THREE.MathUtils.degToRad(cameraSpec.cameraElevationDeg)
const offset = new THREE.Vector3().setFromSphericalCoords(
  cameraSpec.cameraDistance, Math.PI / 2 - elevation, azimuth,
)
const streetWidth = 34

function surface(width: number, depth: number, color: number, map: THREE.Texture | null = null) {
  return new THREE.Mesh(new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color, map }))
}

function sidewalk() {
  const map = createPanotTexture()
  map.repeat.x = streetWidth
  return surface(streetWidth, 1, 0xffffff, map)
}

function contactShadow() {
  return new THREE.Mesh(new THREE.CircleGeometry(0.5, 12).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x230c35, transparent: true, opacity: 0.5, depthWrite: false }))
}

function trafficLight(phase: TrafficLightPhase, includeHousing: boolean) {
  const signal = createTrafficLightModel(includeHousing)
  signal.setLight(phase)
  return signal.group
}

export function createCrossScene(canvas: HTMLCanvasElement, background: HTMLCanvasElement, character: CrossStageConfig['character'],
  scenario: CrossStageConfig['scenario'], visualScenario?: VisualScenario, assets: VisualAssets = {}) {
  const transparentBackground = !!visualScenario
  const drawBackground = createCrossBackground(background, transparentBackground)
  const night = scenario === 'salamandra'
  const scene = new THREE.Scene()
  const halfW = cameraSpec.frustumWidth / 2
  const halfH = halfW / cameraSpec.aspect
  const camera = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 1, 140)
  scene.background = transparentBackground ? null : new THREE.Color(night ? 0x141735 : day.backgroundHex)
  const sun = new THREE.DirectionalLight(night ? 0xcbdfff : day.sunColor, night ? 1.83 : day.sunIntensity)
  sun.position.set(-18, 21, -14)
  scene.add(sun, night ? new THREE.HemisphereLight(0xc2caff, 0x7e4199, 1.47)
    : new THREE.HemisphereLight(day.hemiSkyColor, day.hemiGroundColor, day.hemiIntensity),
  night ? new THREE.AmbientLight(0xffcfa0, 0.73) : new THREE.AmbientLight(day.ambientColor, day.ambientIntensity))

  const avatar = combineModel(characterModels[character]())
  avatar.material.color.multiplyScalar(night ? 1.45 : 1.9)
  scene.add(avatar)
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: night, alpha: transparentBackground,
    preserveDrawingBuffer: !!canvas.closest?.('[data-mobile-snapshot]') })
  renderer.setSize(cameraSpec.renderWidth, cameraSpec.renderHeight, false)
  const art = createSceneAssets(visualScenario
    ? { ...assets, scenery: { ...visualScenario, contentType: 'image/png' } } : assets, () => {
    batches.refreshModels()
    if (scenery) scenery.visible = !!scenery.material.map
    renderer.render(scene, camera)
    drawBackground(canvas)
  })
  const batches = new StreetBatches(scene, art)
  art.model('player', avatar)

  // The orthographic street fills the viewport. Project a translucent copy of
  // the backdrop across its surface, below the actors and contact shadows.
  const scenery = visualScenario ? new THREE.Mesh(
    new THREE.PlaneGeometry(halfW * 2, halfH * 2 / Math.sin(elevation)).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.35, depthWrite: false }),
  ) : null
  if (scenery) {
    scenery.rotation.y = azimuth
    scenery.visible = false
    scene.add(scenery)
    art.texture('scenery', scenery.material)
  }

  function tiled(slot: string, mesh: ReturnType<typeof surface>, repeat = streetWidth) {
    art.image(slot, image => {
      const map = new THREE.Texture(image)
      map.colorSpace = THREE.SRGBColorSpace
      map.wrapS = THREE.RepeatWrapping
      map.repeat.x = repeat
      map.needsUpdate = true
      mesh.material.map?.dispose()
      mesh.material.map = map
      mesh.material.color.set(0xffffff)
      mesh.material.needsUpdate = true
    })
    return mesh
  }

  const customSignal = assets.signal?.contentType === 'model/gltf-binary'
  let slowFrames = 0
  let reducedQuality = false
  let lead: number | undefined

  function render(sim: CrossSimulation, dt: number, reduced: boolean) {
    if (renderer.getContext().isContextLost()) throw new Error('WebGL context lost')
    if (!reducedQuality && dt > 0) {
      slowFrames = dt > 1 / 35 ? slowFrames + 1 : Math.max(0, slowFrames - 1)
      if (slowFrames >= 30) {
        renderer.setSize(324, 576, false)
        reducedQuality = true
      }
    }
    const p = sim.player
    const target = Math.max(sim.cameraLeadRow, p.zRow)
    lead = lead === undefined || reduced ? target : THREE.MathUtils.lerp(lead, target, Math.min(1, dt * 8.5))
    const focus = lead + 6.8
    const focusX = p.x * 0.25 - 6.8 * Math.tan(azimuth)
    camera.position.set(focusX, 0, -focus).add(offset)
    camera.lookAt(focusX, 0, -focus)
    scenery?.position.set(focusX, 0.15, -focus)
    batches.begin()
    const first = Math.floor(focus) - 24
    const last = Math.ceil(focus) + 21
    for (let row = first; row <= last; row++) {
      const data = sim.getRow(row)
      const z = -row
      if (!data || data.kind === 'sidewalk') {
        batches.place('curb', () => new THREE.Mesh(new THREE.BoxGeometry(streetWidth, 0.139, 1),
          new THREE.MeshLambertMaterial({ color: night ? 0x464568 : day.curbSide })), 0, 0.0695, z)
        if (night) {
          batches.place('stone', () => tiled('sidewalk', surface(streetWidth, 1, 0x8189b7)), 0, 0.14, z)
          batches.place('frost', () => surface(streetWidth, 0.07, 0xc6e5ff), 0, 0.143, z + 0.445)
        } else {
          batches.place('panot', () => tiled('sidewalk', sidewalk()), 0, 0.14, z)
        }
      } else if (data.kind === 'bike_lane') {
        batches.place('bikeLane', () => tiled('bikeLane', surface(streetWidth, 1, night ? 0xffb9ec : 0xffffff,
          createBikeLaneTexture(streetWidth / 8)), streetWidth / 8), 0, 0.008, z)
      } else {
        batches.place('road', () => tiled('road', surface(streetWidth, 1, night ? 0x232542 : day.asphaltPlum)), 0, 0.002, z)
        if (data.crosswalkCol !== null) {
          for (const k of [-0.23, 0.23]) {
            batches.place('stripe', () => surface(1.15, 0.24, night ? 0xadbddd : day.crosswalkCream),
              data.crosswalkCol, 0.014, z + k)
          }
        }
      }
      if (night) {
        if ((row - 16) % 21 === 0) {
          batches.placeModel('building', salaBuilding, -8.86, 0.15, z)
          batches.place('emblem', () => {
            const sign = salaSign()
            art.texture('sign', sign.material)
            return sign
          }, -8.86, 3.19, z + 0.11)
          for (let i = 0; i < 5; i++) {
            batches.place('halo', warmHalo, -11.1 + i * 1.11, 4.54, z + 0.17, 0, 1.8, 1, 1)
          }
        }
        if ((row - 12) % 21 === 0 || (row - 4) % 21 === 0) {
          batches.placeModel('palm', festivePalm, -6.9, 0.14, z)
        }
        if ((row + 1) % 7 === 0) batches.placeModel('palm', festivePalm, 6.9, 0.14, z)
      }
      if (!data) continue
      for (const prop of data.props) {
        batches.placeModel(prop.kind, () => night && prop.kind === 'tree' ? christmasFir() : createPropMesh(prop.kind),
          prop.col, 0.14, z)
        batches.place('shadow', contactShadow, prop.col + 0.15, 0.156, z + 0.12, 0, 1.07, 1, 0.74)
        if (night && prop.kind === 'tree') {
          batches.place('halo', warmHalo, prop.col, 2.14, z + 0.04, 0, 1.28, 1.28, 1.28)
        }
      }
      if (data.signal) {
        const { phase, postX } = data.signal
        if (customSignal) batches.placeModel('signal', createSignalHousing, postX, 0.02, z - 0.36)
        batches.place(phase, () => trafficLight(phase, !customSignal), postX, 0.02, z - 0.36)
      }
      for (const vehicle of data.vehicles) {
        const { kind, x, variant, length } = vehicle
        const screenX = (x - focusX) * Math.cos(azimuth) + (row - focus) * Math.sin(azimuth)
        if (Math.abs(screenX) > halfW + length * 0.5 + 0.5) continue
        const key = kind === 'cyclist' ? `${kind}${variant % 2}` : kind
        batches.placeModel(key, () => createVehicleMesh(kind, variant), x, 0.01, z,
          data.dir === 1 ? 0 : Math.PI, kind.startsWith('car_') ? 'car' : kind)
        batches.place('shadow', contactShadow, x + 0.13, 0.018, z + 0.11, 0, length * 1.17, 1, 0.89)
      }
    }
    const y = sim.getRow(Math.round(p.zRow))?.kind === 'sidewalk' ? 0.14 : 0.02
    const shadow = 0.64 * (reduced ? 1 : Math.max(0.65, 1 - p.jumpHeight * 0.9))
    batches.place('shadow', contactShadow, p.x, y + 0.015, -p.zRow, 0, shadow, 1, shadow)
    const facing = { up: 0, left: 0.42, right: -0.42, down: 1 }[p.facing] * Math.PI
    avatar.rotation.y = !sim.hasMovedOnce ? Math.PI + azimuth
      : character === 'blue-cube' ? Math.PI + azimuth - Math.sin(facing) * 0.48 : facing
    avatar.rotation.x = character === 'blue-cube' ? -0.22 : 0
    avatar.rotation.z = 0
    avatar.position.set(p.x, y + (reduced ? 0 : p.jumpHeight), -p.zRow)
    if (reduced) avatar.scale.setScalar(1)
    else avatar.scale.set(p.scaleX, p.scaleY, p.scaleZ)
    if (sim.impact && !reduced) {
      const t = (sim.tick - sim.impact.tick) / 60
      const dir = sim.impact.knockDirX
      avatar.position.set(p.x + dir * Math.min(1.1, t * 4.8), y + 0.05, -p.zRow)
      avatar.scale.set(1.25, 0.45, 1.25)
      avatar.rotation.z = dir * -0.55
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4
        const size = 0.16 * (1 - t * 2.4)
        batches.place('dust', () => new THREE.Mesh(new THREE.BoxGeometry(),
          new THREE.MeshBasicMaterial({ color: 0xffe4c4 })),
        p.x + (Math.cos(a) * 2.4 + dir * 1.6) * t, y + 0.25 + (1.5 + i % 3 * 0.7 - 4.2 * t) * t,
        -p.zRow + Math.sin(a) * 1.4 * t, 0, size, size, size)
      }
    }
    batches.end()
    renderer.render(scene, camera)
    drawBackground(canvas)
    return renderer.info.render
  }

  return {
    render,
    dispose() {
      batches.dispose()
      art.dispose()
      releaseScene(scene)
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
