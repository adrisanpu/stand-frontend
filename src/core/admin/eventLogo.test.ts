import { afterEach, expect, it, vi } from 'vitest'
import { validateEventLogo } from './eventLogo'

afterEach(() => { vi.unstubAllGlobals() })

function mockImage(width: number, height: number, broken = false) {
  const revoke = vi.fn()
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:logo'), revokeObjectURL: revoke })
  vi.stubGlobal('Image', class {
    naturalWidth = width
    naturalHeight = height
    onload?: () => void
    onerror?: () => void
    set src(_value: string) { queueMicrotask(() => broken ? this.onerror?.() : this.onload?.()) }
  })
  return revoke
}

it.each([[960, 200], [200, 960], [1200, 800]])('accepts sufficiently large raster images (%i x %i)', async (width, height) => {
  const revoke = mockImage(width, height)
  await expect(validateEventLogo(new File(['x'], 'logo.png', { type: 'image/png' }))).resolves.toBeUndefined()
  expect(revoke).toHaveBeenCalledWith('blob:logo')
})

it('rejects raster images below the minimum and releases the object URL', async () => {
  const revoke = mockImage(959, 500)
  await expect(validateEventLogo(new File(['x'], 'logo.png', { type: 'image/png' }))).rejects.toThrow('dimensions')
  expect(revoke).toHaveBeenCalledWith('blob:logo')
})

it('accepts scalable SVGs and rejects unreadable images', async () => {
  mockImage(300, 150)
  await expect(validateEventLogo(new File(['x'], 'logo.svg', { type: 'image/svg+xml' }))).resolves.toBeUndefined()
  const revoke = mockImage(0, 0, true)
  await expect(validateEventLogo(new File(['x'], 'bad.png', { type: 'image/png' }))).rejects.toThrow('invalid')
  expect(revoke).toHaveBeenCalledWith('blob:logo')
})
