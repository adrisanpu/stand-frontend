import { act, fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import ScratchCard from './ScratchCard'
import { foilCoordinates, prizeHeight, scratchStroke, width } from './scratchFoil'
import { pairTicketReward } from './pairTicketReward'

it.each([-1.3, 0, .7, 1.3])('follows the finger on both fields when frozen at %s degrees', degrees => {
  const angle = degrees * Math.PI / 180
  const c = Math.cos(angle), s = Math.sin(angle)
  for (const height of [prizeHeight, width]) {
    const w = (width * c + height * Math.abs(s)) / 2
    const h = (height * c + width * Math.abs(s)) / 2
    const map = foilCoordinates(new DOMRect(200 - w / 2, 400 - h / 2, w, h), height, angle)
    const point = map({ x: 200 + 90 * c - 24 * s, y: 400 + 90 * s + 24 * c })
    expect(point.x).toBeCloseTo(width / 2 + 180)
    expect(point.y).toBeCloseTo(height / 2 + 48)
  }
})

it('turns the same ticket over once even when the prize refreshes during the spin', () => {
  vi.useFakeTimers()
  const finish = vi.fn()
  const reveal = vi.fn()
  const ticket = (name: string, spin: boolean) => <ScratchCard english={false} prizeName={name}
    revealed={false} onReveal={reveal} token="test-prize" opening={spin ? {
      pair: { characters: [{ name: 'Ana' }, { name: 'Luis' }] }, onFinish: () => finish(),
    } : undefined} />
  const view = render(ticket('Comprobando premio…', true))
  try {
    const foil = view.container.querySelector('.ticket-code canvas')!
    expect(screen.queryByRole('img', { name: /QR/ })).toBeNull()
    act(() => vi.advanceTimersByTime(1800))
    view.rerender(ticket('Camiseta', true))
    act(() => vi.advanceTimersByTime(1799))
    expect(finish).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(1))
    expect(finish).toHaveBeenCalledTimes(1)
    view.rerender(ticket('Camiseta', false))
    expect(view.container.querySelector('.ticket-code canvas')).toBe(foil)
    expect(screen.getByRole('button', { name: 'Ver resultado sin rascar' })).toBeVisible()
    expect(reveal).not.toHaveBeenCalled()
  } finally {
    view.unmount()
    vi.useRealTimers()
  }
})

it('counts distinct areas, not repeated strokes over the same spot', () => {
  const cells = new Set<number>()
  const stroke = (y: number) => scratchStroke(cells, { x: 10, y }, { x: 630, y }, prizeHeight, 52)
  const first = stroke(0)
  expect(first).toBeLessThan(.5)
  expect(stroke(0)).toBe(first)
  expect(stroke(110)).toBeGreaterThan(.5)
})

it('keeps the ticket and its local QR in place across partial strokes, reveal and replay', () => {
  const onReveal = vi.fn()
  const card = (revealed: boolean) => <ScratchCard english={false} prizeName="Gorra" preview
    revealed={revealed} onReveal={onReveal} />
  const view = render(card(false))
  const ticket = screen.getByLabelText('Rasca de premios')
  const [prize, code] = ticket.querySelectorAll('canvas')
  const image = ticket.querySelector('img[alt="QR Gorra"]')
  expect(image?.getAttribute('src')).toMatch(/^data:image\//)
  vi.spyOn(prize, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, width, prizeHeight))
  vi.spyOn(code, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 200, width, width))
  const swipe = (canvas: HTMLCanvasElement, y: number) => {
    const dispatch = (type: string, x: number) => fireEvent(canvas, new MouseEvent(type, {
      bubbles: true, clientX: x, clientY: y, button: 0,
    }))
    dispatch('pointerdown', 5)
    dispatch('pointermove', 635)
    dispatch('pointerup', 635)
  }
  swipe(prize, 80)
  expect(prize).toHaveAttribute('data-cleared', 'false')
  swipe(code, 290)
  swipe(code, 290)
  expect(onReveal).not.toHaveBeenCalled()
  expect(screen.queryByRole('img', { name: 'QR Gorra' })).toBeNull()
  swipe(code, 460)
  swipe(code, 630)
  expect(onReveal).not.toHaveBeenCalled()
  swipe(code, 790)
  expect(onReveal).toHaveBeenCalledTimes(1)
  view.rerender(card(true))
  expect(screen.getByRole('img', { name: 'QR Gorra' })).toBe(image)
  expect(code).toHaveAttribute('data-cleared', 'false')
  expect(prize).toHaveAttribute('data-cleared', 'false')
  const bounds = vi.mocked(code.getBoundingClientRect)
  bounds.mockClear()
  swipe(code, 201)
  expect(bounds).toHaveBeenCalled()
  expect(onReveal).toHaveBeenCalledTimes(1)
  expect(screen.getByLabelText('Rasca de premios')).toBe(ticket)
  view.rerender(card(false))
  expect(code).toHaveAttribute('data-cleared', 'false')
  expect(prize).toHaveAttribute('data-cleared', 'false')
  expect(screen.queryByRole('img', { name: 'QR Gorra' })).toBeNull()
})

it('only uncovers both fields when the participant chooses the accessible shortcut', () => {
  const onReveal = vi.fn()
  const card = (revealed: boolean) => <ScratchCard english={false} prizeName="Gorra" preview
    revealed={revealed} onReveal={onReveal} />
  const view = render(card(false))
  const fields = view.container.querySelectorAll('canvas')
  fireEvent.pointerDown(fields[0], { pointerId: 1, button: 0 })
  fireEvent.pointerUp(fields[0], { pointerId: 1 })
  fireEvent.click(screen.getByRole('button', { name: 'Ver resultado sin rascar' }))
  expect(onReveal).toHaveBeenCalledOnce()
  view.rerender(card(true))
  for (const field of fields) expect(field).toHaveAttribute('data-cleared', 'true')
})

const base = {
  prizes: [], nativePrizes: [], prizesError: false, prizeUnavailable: [], prizeOutcome: 'won' as const,
}
it('only reveals the assigned validation QR, never a raffle, collected prize or email-only token', () => {
  const prize = { id: 'a', name: 'Gorra', state: 'available' as const, token: 'native' }
  const state = { ...base, nativePrizes: [prize] }
  expect(pairTicketReward(state, false, false)?.token).toBe('native')
  expect(pairTicketReward(state, true, false)?.token).toBeNull()
  expect(pairTicketReward({ ...base, nativePrizes: [{ ...prize, condition: 'raffle' }] }, false, false)).toBeNull()
  expect(pairTicketReward({ ...base, nativePrizes: [{ ...prize, state: 'delivered' }] }, false, false)).toBeNull()
  expect(pairTicketReward({ ...base, prizeOutcome: 'lost' }, false, false)?.token).toBeUndefined()
  expect(pairTicketReward({ ...base, prizes: [{ kind: 'validation', token: 'legacy', delivered: false }] }, false, false))
    .toMatchObject({ token: 'legacy', prizeName: 'Premio por pareja' })
})
