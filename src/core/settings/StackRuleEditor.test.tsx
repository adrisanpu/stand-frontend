import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import type { StackPrizeRule } from '../../api/stackPrizes'
import StackRuleEditor, { invalidStackRules } from './StackRuleEditor'

afterEach(cleanup)
const catalog = [
  { id: 'pizza', source: 'stand' as const, name: 'Pizza', stockTotal: 100 },
  { id: 'coffee', source: 'kivly' as const, name: 'Coffee', stockTotal: 30, rewardId: 'external', locationId: 'loc' },
]
const initial: StackPrizeRule[] = [
  { id: 'original', condition: 'completed', groups: [{ allocations: [{ prizeId: 'pizza', quantity: 1 }] }] },
]
function Harness({ raffles = true, instagramDelivery = false }: { raffles?: boolean; instagramDelivery?: boolean }) {
  const [rules, setRules] = useState(initial)
  return <>
    <StackRuleEditor rules={rules} catalog={catalog} raffles={raffles} onChange={setRules} instagramDelivery={instagramDelivery} />
    <button disabled={invalidStackRules(rules)}>Guardar condiciones</button>
    <output data-testid="rules">{JSON.stringify(rules)}</output>
  </>
}
const value = () => JSON.parse(screen.getByTestId('rules').textContent!) as StackPrizeRule[]

it('allows requiring a follow per rule only when Instagram delivery is selected', () => {
  const { rerender } = render(<Harness />)
  expect(screen.queryByRole('checkbox', { name: /Exigir que siga/ })).not.toBeInTheDocument()
  rerender(<Harness instagramDelivery />)
  const toggle = screen.getByRole('checkbox', { name: /Exigir que siga/ })
  expect(toggle).not.toBeChecked()
  fireEvent.click(toggle)
  expect(value()[0].instagramFollowRequired).toBe(true)
})

it('allows only one raffle rule', () => {
  render(<Harness />)
  fireEvent.change(screen.getByLabelText('Condición 1'), { target: { value: 'raffle' } })
  fireEvent.click(screen.getByRole('button', { name: 'Añadir regla' }))
  const second = screen.getByLabelText('Condición 2')
  expect(second.querySelector('option[value="raffle"]')).toBeDisabled()
  expect(invalidStackRules([
    { ...initial[0], condition: 'raffle' },
    { ...initial[0], id: 'other', condition: 'raffle' },
  ])).toBe(true)
})

it('edits OR groups, AND prizes and quantities while replacing only the edited rule identity', () => {
  render(<Harness />)
  fireEvent.change(screen.getByLabelText('Cantidad de Pizza · 1.1'), { target: { value: '3' } })
  expect(value()[0].id).not.toBe('original')
  fireEvent.click(screen.getByRole('button', { name: 'O añadir grupo' }))
  for (const button of screen.getAllByRole('button').filter(button => button.querySelector('svg'))) {
    expect(button.textContent).toBe('')
    expect(button).toHaveAttribute('title', button.getAttribute('aria-label'))
  }
  expect(screen.getByRole('button', { name: 'Guardar condiciones' })).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Añadir premio al grupo 1.2'), { target: { value: 'coffee' } })
  fireEvent.change(screen.getByLabelText('Añadir premio al grupo 1.2'), { target: { value: 'pizza' } })
  expect(screen.getByRole('button', { name: 'Guardar condiciones' })).toBeEnabled()
  expect(value()[0].groups).toEqual([
    { allocations: [{ prizeId: 'pizza', quantity: 3 }] },
    { allocations: [{ prizeId: 'coffee', quantity: 1 }, { prizeId: 'pizza', quantity: 1 }] },
  ])
  expect(catalog[0].stockTotal).toBe(100)
  expect(screen.queryByLabelText(/Stock/)).not.toBeInTheDocument()
})

it('removes allocations only with the explicit remove control and validates empty groups', () => {
  render(<Harness />)
  fireEvent.click(screen.getByLabelText('Cantidad de Pizza · 1.1'))
  expect(value()[0].groups[0].allocations).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Quitar premio Pizza · 1.1' }))
  expect(screen.getByText('Selecciona al menos un premio.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Guardar condiciones' })).toBeDisabled()
})

it('offers existing ranking conditions and validates inclusive score bounds', () => {
  render(<Harness />)
  fireEvent.click(screen.getByRole('button', { name: 'Añadir regla' }))
  expect(value()[0].id).toBe('original')
  fireEvent.change(screen.getByLabelText('Condición 2'), { target: { value: 'top_final' } })
  expect(screen.getByLabelText('Top 2')).toHaveValue(10)
  expect(screen.getAllByRole('option', { name: 'entre en el top al terminar su partida' })).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: 'Quitar regla 2' }))
  fireEvent.change(screen.getByLabelText('Condición 1'), { target: { value: 'score' } })
  expect(screen.getByRole('button', { name: 'Guardar condiciones' })).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Operador de puntuación 1'), { target: { value: 'between' } })
  fireEvent.change(screen.getByLabelText('Puntuación mínima 1'), { target: { value: '10' } })
  fireEvent.change(screen.getByLabelText('Puntuación máxima 1'), { target: { value: '20' } })
  expect(screen.getByRole('button', { name: 'Guardar condiciones' })).toBeEnabled()
  fireEvent.change(screen.getByLabelText('Puntuación máxima 1'), { target: { value: '9' } })
  expect(screen.getByRole('button', { name: 'Guardar condiciones' })).toBeDisabled()
})

it('shows conditions as a table and toggles the selected rule prize sub-table', () => {
  render(<Harness />)
  expect(screen.getByRole('table', { name: 'Condiciones' })).toBeInTheDocument()
  expect(screen.getByRole('radio', { name: 'Seleccionar regla 1' })).toBeChecked()
  expect(screen.getByRole('region', { name: 'Premios de la regla 1' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('radio', { name: 'Seleccionar regla 1' }))
  expect(screen.queryByRole('region', { name: 'Premios de la regla 1' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Añadir regla' }))
  expect(screen.getByRole('region', { name: 'Premios de la regla 2' })).toBeInTheDocument()
})

it('does not offer manual raffles on a plan without raffles', () => {
  render(<Harness raffles={false} />)
  expect(screen.queryByRole('option', { name: 'gane un sorteo' })).not.toBeInTheDocument()
})

it('limits BASKET rules to score and final ranking conditions', () => {
  const allowedConditions = ['score', 'top_finish', 'top_final'] as const
  function BasketHarness() {
    const [rules, setRules] = useState<StackPrizeRule[]>([])
    return <>
      <StackRuleEditor rules={rules} catalog={catalog} raffles={false} allowedConditions={allowedConditions} onChange={setRules} />
      <output data-testid="basket-rules">{JSON.stringify(rules)}</output>
    </>
  }
  render(<BasketHarness />)
  fireEvent.click(screen.getByRole('button', { name: 'Añadir regla' }))
  expect(JSON.parse(screen.getByTestId('basket-rules').textContent!)[0].condition).toBe('score')
  expect(screen.queryByRole('option', { name: 'complete una partida' })).not.toBeInTheDocument()
  expect(screen.queryByRole('option', { name: 'gane un sorteo' })).not.toBeInTheDocument()
  expect(invalidStackRules([
    { id: 'legacy', condition: 'completed', groups: [{ allocations: [{ prizeId: 'pizza', quantity: 1 }] }] },
  ], allowedConditions)).toBe(true)
})
