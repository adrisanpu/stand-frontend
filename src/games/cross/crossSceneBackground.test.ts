import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GAMEPLAY_CONFIG } from './crossRules'
import { createCrossScene } from './crossScene'
import { CrossSimulation } from './crossSimulation'

const gpu = vi.hoisted(() => ({
  render: vi.fn(),
  setSize: vi.fn(),
  dispose: vi.fn(),
  forceContextLoss: vi.fn(),
}))

vi.mock('three', async importOriginal => {
  const actual = await importOriginal<typeof import('three')>()
  return {
    ...actual,
    WebGLRenderer: class {
      render = gpu.render
      setSize = gpu.setSize
      dispose = gpu.dispose
      forceContextLoss = gpu.forceContextLoss
      info = { render: {} }
      getContext() { return { isContextLost: () => false } }
    },
  }
})

vi.mock('./panotTexture', async () => {
  const THREE = await import('three')
  return {
    createPanotTexture: () => new THREE.Texture(),
    createBikeLaneTexture: () => new THREE.Texture(),
  }
})

describe('Cross scene background', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()
  })

  it('redraws the visible street backdrop and instances loaded artwork without freezing signal phases', async () => {
    const background = document.createElement('canvas')
    const context = { clearRect: vi.fn(), drawImage: vi.fn() }
    Object.defineProperty(background, 'getContext', { value: () => context })
    const image = new THREE.Texture(document.createElement('img'))
    vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockResolvedValue(image)
    const model = new THREE.Group()
    const material = new THREE.MeshBasicMaterial()
    model.add(new THREE.Mesh(new THREE.BoxGeometry(), material))
    const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockResolvedValue({ scene: model } as GLTF)
    const street = { id: 'street', url: 'street.png' }
    const asset = { id: 'art', url: 'art.glb', contentType: 'model/gltf-binary' as const }
    const scene = createCrossScene(document.createElement('canvas'), background, 'sudorin', 'barcelona',
      street, { taxi: asset, signal: asset, road: { ...street, contentType: 'image/png' } })
    const sim = new CrossSimulation(GAMEPLAY_CONFIG.testCrossingSeed)
    const lane = sim.getRow(1)!
    lane.signal = { phase: 'red', postX: 5.5, stopLineX: 0, cycleClock: 0 }
    scene.render(sim, 0, false)
    const world: THREE.Scene = gpu.render.mock.calls[0][0]
    const taxis = world.getObjectByName('taxi') as THREE.InstancedMesh
    expect(taxis.visible).toBe(true)
    await vi.waitFor(() => expect(taxis.visible).toBe(false))
    const replacement = world.children.find(node =>
      node instanceof THREE.InstancedMesh && node.instanceMatrix === taxis.instanceMatrix && node !== taxis,
    ) as THREE.InstancedMesh
    expect(replacement.count).toBeGreaterThan(1)
    expect(world.children.some(node => node instanceof THREE.Mesh && node.visible && node.material.map === image
      && node.position.y > 0.14 && !node.material.depthWrite)).toBe(true)
    expect(context.drawImage.mock.calls.length).toBeGreaterThan(1)
    const road = world.getObjectByName('road') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>
    expect(road.material.map?.repeat.x).toBeGreaterThan(1)
    lane.signal.phase = 'green'
    lane.vehicles[0].x = 1.2
    scene.render(sim, 0, false)
    expect(world.getObjectByName('green')?.visible).toBe(true)
    const transform = new THREE.Matrix4()
    replacement.getMatrixAt(0, transform)
    expect(transform.elements[12]).toBeCloseTo(1.2)
    expect(load).toHaveBeenCalledOnce()
    const disposeGeometry = vi.spyOn(replacement.geometry, 'dispose')
    const disposeMaterial = vi.spyOn(material, 'dispose')
    scene.dispose()
    expect(disposeGeometry).toHaveBeenCalledOnce()
    expect(disposeMaterial).toHaveBeenCalledOnce()
  })

  it('copies the rendered frame initially and after adaptive quality changes', () => {
    const canvas = document.createElement('canvas')
    const background = document.createElement('canvas')
    const drawImage = vi.fn()
    Object.defineProperty(background, 'getContext', { value: vi.fn().mockReturnValue({ drawImage }) })
    const scene = createCrossScene(canvas, background, 'sudorin', 'barcelona')
    const sim = new CrossSimulation()

    scene.render(sim, 0, false)
    expect(drawImage).toHaveBeenCalledWith(canvas, 0, 0, 108, 192)
    expect(gpu.render.mock.invocationCallOrder[0]).toBeLessThan(drawImage.mock.invocationCallOrder[0])

    for (let i = 0; i < 30; i++) scene.render(sim, 0.1, false)
    expect(gpu.setSize).toHaveBeenLastCalledWith(324, 576, false)
    expect(drawImage).toHaveBeenCalledTimes(31)
    scene.dispose()
    expect(gpu.dispose).toHaveBeenCalledOnce()
    expect(gpu.forceContextLoss).toHaveBeenCalledOnce()
  })
})
