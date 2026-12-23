import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createInitialDriveState } from './driveLogic'
import { createDriveScene } from './driveScene'

const draw = vi.hoisted(() => vi.fn())
vi.mock('three', async importOriginal => ({
  ...await importOriginal<typeof import('three')>(),
  WebGLRenderer: class {
    domElement = document.createElement('canvas')
    setPixelRatio = vi.fn()
    setSize = vi.fn()
    render = draw
    dispose = vi.fn()
  },
}))

describe('DRIVE personalized artwork', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()
  })

  it('includes all four stock wheels in the downloadable player model', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const tires: THREE.Mesh[] = []
    const scene = createDriveScene(document.createElement('div'), undefined, {}, {}, {
      image: () => {}, texture: () => {},
      model: (slot, object) => {
        if (slot !== 'player') return
        object.traverse(node => {
          if (node instanceof THREE.Mesh && node.geometry instanceof THREE.CylinderGeometry
            && node.material instanceof THREE.MeshStandardMaterial && node.material.color.getHex() === 0x16161f) tires.push(node)
        })
      },
    })
    try { expect(tires).toHaveLength(4) } finally { scene.dispose() }
  })

  it('keeps the hero rig, scrolling ribbons and obstacle pools independent of shared downloads', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const texture = new THREE.Texture(document.createElement('img'))
    const loadImage = vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockResolvedValue(texture)
    const model = new THREE.Group()
    model.name = 'custom'
    const geometry = new THREE.BoxGeometry(2, 1, 4)
    const dispose = vi.spyOn(geometry, 'dispose')
    model.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()))
    const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockResolvedValue({ scene: model } as GLTF)
    const car = { id: 'car', url: 'car.glb', contentType: 'model/gltf-binary' as const }
    const pavement = { id: 'paving', url: 'paving.png', contentType: 'image/png' as const }
    const container = document.createElement('div')
    const scene = createDriveScene(container, undefined, {}, {
      player: car, traffic: car, sidewalk: pavement, road: pavement,
    })
    const state = createInitialDriveState()
    state.obstacles = [{ ...state.obstacles[0], kind: 'traffic_car', z: 20 }]
    state.carX = 1.5
    state.carHeading = 0.3
    state.distance = 5
    scene.render(state, 0, true)
    const world: THREE.Scene = draw.mock.calls[0][0]
    await vi.waitFor(() => expect(world.getObjectByName('custom')).toBeDefined())
    const activeCars = () => {
      const cars: THREE.Object3D[] = []
      world.traverseVisible(node => {
        if (node.name === 'custom') cars.push(node)
      })
      return cars
    }
    scene.render(state, 0, true)
    const cars = activeCars()
    expect(cars).toHaveLength(2)
    const hero = cars.find(node => node.getWorldPosition(new THREE.Vector3()).z > -5)!
    expect(hero.getWorldPosition(new THREE.Vector3()).x).toBeCloseTo(state.carX)
    expect(new THREE.Euler().setFromQuaternion(hero.getWorldQuaternion(new THREE.Quaternion())).y)
      .toBeCloseTo(-state.carHeading)
    const surfaces = new Set<THREE.Texture>()
    world.traverse(node => {
      if (node instanceof THREE.Mesh && node.material.map?.image === texture.image) surfaces.add(node.material.map)
    })
    expect(surfaces.size).toBe(2)
    expect(new Set([...surfaces].map(map => map.offset.y)).size).toBe(2)
    state.obstacles[0].kind = 'barrier'
    scene.render(state, 0, true)
    expect(activeCars()).toEqual([hero])
    expect(load).toHaveBeenCalledOnce()
    expect(loadImage).toHaveBeenCalledOnce()
    scene.dispose()
    expect(dispose).toHaveBeenCalledOnce()
    expect(container.childElementCount).toBe(0)
  })
})
