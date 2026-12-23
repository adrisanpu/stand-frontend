import { afterEach, expect, it, vi } from 'vitest'
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { createT1merBombScene } from './t1merBombScene'

vi.mock('three', async (importOriginal) => ({
  ...await importOriginal<typeof import('three')>(),
  WebGLRenderer: class {
    setPixelRatio() {}
    setSize() {}
    render() {}
    dispose() {}
  },
}))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('keeps the live timer visible and updating outside the replacement device', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1))
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  const device = new Group()
  const bezel = new Mesh(new BoxGeometry(), new MeshBasicMaterial())
  const screen = new Mesh(new PlaneGeometry(), new MeshBasicMaterial())
  screen.name = 'TimerScreen'
  bezel.position.z = 0.5
  bezel.add(screen)
  device.add(bezel)
  vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation((_url, onLoad) => onLoad({ scene: device } as GLTF))
  const scene = new Group()
  scene.add(new Mesh(new BoxGeometry(), new MeshBasicMaterial()))
  vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockResolvedValue({ scene } as GLTF)
  const controller = createT1merBombScene(document.createElement('canvas'), {
    assets: { device: { id: 'case', url: 'case.glb', contentType: 'model/gltf-binary' } },
  })!
  try {
    await vi.waitFor(() => expect(bezel.layers.mask).toBe(0))
    expect(screen.layers.mask).not.toBe(0)
    expect(screen.parent).toBe(device.parent)
    expect(screen.position.z).toBeCloseTo(0.5)
    const texture = screen.material.map!
    const version = texture.version
    controller.updateState({
      displayValue: '00:01.2', counting: true, countingHidden: false, finished: false,
      prizeOutcome: 'pending', paused: false, reducedMotion: false,
    })
    expect(texture.version).toBeGreaterThan(version)
  } finally {
    controller.dispose()
  }
  expect(device.children).toEqual([bezel])
})
