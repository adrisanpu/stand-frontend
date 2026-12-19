import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderConfigThumbnails, type ThumbnailCanvases } from './configThumbnails'
import { CROSS_CHARACTERS } from './crossTypes'

const gpu = vi.hoisted(() => ({
  render: vi.fn(),
  setSize: vi.fn(),
  dispose: vi.fn(),
  forceContextLoss: vi.fn(),
  sceneRender: vi.fn(),
  sceneDispose: vi.fn(),
  createScene: vi.fn(),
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
    },
  }
})
vi.mock('./crossScene', () => ({ createCrossScene: gpu.createScene }))

afterEach(() => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe('Cross configuration thumbnails', () => {
  it('renders all characters and both scenarios and releases the renderers', () => {
    gpu.createScene.mockReturnValue({ render: gpu.sceneRender, dispose: gpu.sceneDispose })
    const drawImage = vi.fn()
    const targets: ThumbnailCanvases = new Map()
    const characters = Object.keys(CROSS_CHARACTERS) as (keyof typeof CROSS_CHARACTERS)[]
    for (const id of [...characters, 'barcelona', 'salamandra'] as const) {
      const target = document.createElement('canvas')
      Object.defineProperty(target, 'getContext', { value: vi.fn().mockReturnValue({ drawImage }) })
      targets.set(id, target)
    }

    expect(renderConfigThumbnails(targets)).toEqual([])
    expect(gpu.render).toHaveBeenCalledTimes(6)
    expect(gpu.createScene.mock.calls.map(call => call[3])).toEqual(['barcelona', 'salamandra'])
    expect(gpu.sceneRender).toHaveBeenCalledTimes(2)
    expect(drawImage).toHaveBeenCalledTimes(8)
    expect(gpu.dispose).toHaveBeenCalledOnce()
    expect(gpu.forceContextLoss).toHaveBeenCalledOnce()
    expect(gpu.sceneDispose).toHaveBeenCalledTimes(2)
  })

  it('reports an individual failed preview while rendering the others', () => {
    gpu.createScene.mockReturnValue({ render: gpu.sceneRender, dispose: gpu.sceneDispose })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const targets: ThumbnailCanvases = new Map()
    const characters = Object.keys(CROSS_CHARACTERS) as (keyof typeof CROSS_CHARACTERS)[]
    for (const id of [...characters, 'barcelona', 'salamandra'] as const) {
      if (id === 'barcelona') continue
      const target = document.createElement('canvas')
      Object.defineProperty(target, 'getContext', { value: vi.fn().mockReturnValue({ drawImage: vi.fn() }) })
      targets.set(id, target)
    }

    expect(renderConfigThumbnails(targets)).toEqual(['barcelona'])
    expect(gpu.sceneDispose).toHaveBeenCalledTimes(2)
    expect(gpu.sceneRender).toHaveBeenCalledTimes(2)
  })
})
