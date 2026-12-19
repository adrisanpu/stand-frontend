import { describe, expect, it, vi } from 'vitest'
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
