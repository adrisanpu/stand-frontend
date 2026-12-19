import { describe, expect, it, vi } from 'vitest'
import { createCrossBackground } from './crossBackground'

describe('Cross background', () => {
  it('copies each frame to a bounded canvas', () => {
    const canvas = document.createElement('canvas')
    const source = document.createElement('canvas')
    const drawImage = vi.fn()
    Object.defineProperty(canvas, 'getContext', { value: vi.fn().mockReturnValue({ drawImage }) })

    const draw = createCrossBackground(canvas)
    expect([canvas.width, canvas.height]).toEqual([108, 192])
    draw(source)
    draw(source)
    expect(drawImage).toHaveBeenCalledTimes(2)
    expect(drawImage).toHaveBeenLastCalledWith(source, 0, 0, 108, 192)
  })

  it('reports an unavailable 2D context', () => {
    const canvas = document.createElement('canvas')
    vi.spyOn(canvas, 'getContext').mockReturnValue(null)
    expect(() => createCrossBackground(canvas)).toThrow('CROSS background canvas unavailable')
  })
})
