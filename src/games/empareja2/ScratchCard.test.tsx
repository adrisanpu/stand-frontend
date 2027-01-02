import { expect, it } from 'vitest'
import { scratchStroke } from './ScratchCard'

it('measures distinct scratched area across long sweeps, without counting duplicate strokes', () => {
  const cells = new Set<number>()
  const stroke = (y: number) => scratchStroke(cells, { x: 10, y }, { x: 630, y })
  const first = stroke(55)
  expect(first).toBeLessThan(0.46)
  expect(stroke(55)).toBe(first)
  expect(stroke(170)).toBeGreaterThan(0.46)
})
