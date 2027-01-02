import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import PrizeDeliveryPreview from './PrizeDeliveryPreview'
import type { PrizePreviewState } from './prizePreviewTypes'

vi.mock('../participant/ParticipantPhonePreview', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

afterEach(cleanup)

const prize = { id: 'shared', name: 'Camiseta', source: 'stand' as const }

it.each([
  ['both', { status: 'ready', prizes: [prize], raffle: prize }, true],
  ['raffle only', { status: 'ready', prizes: [], raffle: prize }, false],
] as [string, PrizePreviewState, boolean][])('shows %s without treating a raffle as a win', (_case, state, hasPrize) => {
  const view = render(<PrizeDeliveryPreview state={state} channels={{ play: false, email: false, instagram: true }}
    gameType="EMPAREJA2" frame={{}} frameStatus="ready" language="es" />)
  const raffle = screen.getByRole('region', { name: 'Sorteo' })
  expect(within(raffle).getByText('Camiseta')).toBeInTheDocument()
  expect(within(raffle).getByText('Participar sorteo').tagName).toBe('DIV')
  if (hasPrize) {
    expect(screen.getByText('Sigue la cuenta y abre el chat para recibir tu premio.').parentElement).toHaveAttribute('aria-hidden', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Ver resultado sin rascar' }))
  } else expect(screen.queryByLabelText('Rasca de premios')).toBeNull()
  expect(screen.queryByText('Sigue la cuenta y abre el chat para recibir tu premio.') !== null).toBe(hasPrize)
  expect(screen.getByText('Vista previa: no genera premios ni inscripciones reales.')).toBeInTheDocument()
  expect(view.container.querySelector('a')).toBeNull()
})

it('keeps the existing empty state when neither prize nor raffle is configured', () => {
  render(<PrizeDeliveryPreview state={{ status: 'ready', prizes: [] }} channels={{ play: true, email: false }}
    gameType="EMPAREJA2" frame={{}} frameStatus="ready" language="es" />)
  expect(screen.getByText('Asigna un premio a una condición para previsualizarlo.')).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Sorteo' })).toBeNull()
})
