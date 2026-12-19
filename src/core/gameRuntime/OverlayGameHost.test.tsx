import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import OverlayGameHost from './OverlayGameHost'
import ParticipantPrizePromo from '../participant/ParticipantPrizePromo'
import StackPrizePromo from '../../games/stack/StackPrizePromo'
import type { StandaloneGameModule } from './contract'

vi.mock('../widgets/PrizeModelViewer', () => ({
  default: ({ alt, className }: { alt: string; className: string }) => <div role="img" aria-label={alt} className={className} />,
}))
afterEach(() => { cleanup(); vi.useRealTimers() })

const module: StandaloneGameModule = {
  contractVersion: '1.0', gameType: 'CROSS', usesOverlayShell: true,
  StageComponent: () => <div>Scene</div>,
}

it.each([false, true])('keeps compact prizes at the top outside the centered content (contained=%s)', contained => {
  vi.useFakeTimers()
  const { container } = render(<OverlayGameHost module={module} contained={contained}
    language="es" overlayMode="result" stagePhase="finished" config={{}}
    theme={{ primary: '#fff', accent: '#fff', background: '#000', surface: '#111', textMain: '#fff', textSub: '#ccc', mode: 'dark' }}
    player={null} result={null} prizeOutcome="pending" onStageComplete={vi.fn()}
    overlayContent={<h1>Resultado</h1>}
    prizePromo={<ParticipantPrizePromo stickers catalog={{
      ranking: { name: 'Drink', modelId: 'chupito', limit: 1, topX: 1 },
      validation: { name: 'Pizza', limit: 1 },
    }} />} />);
  const promo = screen.getByTestId('prize-spotlight-carousel')
  expect(promo).toHaveAttribute('data-compact', 'true')
  const flow = container.querySelector('.overlay-game-host__viewport')!
  expect(flow.firstElementChild).toHaveClass('overlay-game-host__language')
  expect(flow.firstElementChild).toContainElement(screen.getByRole('combobox', { name: 'Idioma' }))
  expect(flow.lastElementChild).toContainElement(screen.getByRole('heading', { name: 'Resultado' }))
  const center = container.querySelector('.overlay-game-host__center')!
  expect(center.previousElementSibling).toHaveClass('overlay-game-host__prizes')
  expect(center.lastElementChild).toHaveClass('overlay-game-host__card')
  expect(center.previousElementSibling).toContainElement(promo)
  expect(center).not.toContainElement(promo)
  expect(screen.getByText('Pizza')).toBeInTheDocument()
  expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Siguiente premio' })).not.toBeInTheDocument()
  expect(screen.queryByText('Premios destacados')).not.toBeInTheDocument()
  expect(screen.queryByText('1/2')).not.toBeInTheDocument()
  const cards = screen.getAllByTestId('prize-spotlight-card')
  expect(cards).toHaveLength(2)
  expect(cards[0]).toHaveAttribute('data-active', 'true')
  expect(cards[1]).toHaveAttribute('aria-hidden', 'true')
  expect(cards[0]).toHaveClass('col-start-1', 'row-start-1', 'duration-500')
  expect(screen.queryByRole('heading', { name: 'Drink' })).not.toBeInTheDocument()
  act(() => { vi.advanceTimersByTime(1999) })
  expect(screen.getByText('Pizza')).toBeInTheDocument()
  act(() => { vi.advanceTimersByTime(1) })
  expect(screen.getAllByTestId('prize-spotlight-card')[0]).toBe(cards[0])
  expect(cards[0]).toHaveAttribute('aria-hidden', 'true')
  expect(cards[1]).toHaveAttribute('data-active', 'true')
  expect(screen.queryByRole('heading', { name: 'Pizza' })).not.toBeInTheDocument()
  expect(screen.getByRole('img', { name: 'Drink' })).toHaveClass('h-16', 'w-16')
  expect(screen.queryByText('2/2')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Pausar secuencia de premios' }))
  act(() => { vi.advanceTimersByTime(8000) })
  expect(screen.getByRole('img', { name: 'Drink' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Continuar secuencia de premios' }))
  act(() => { vi.advanceTimersByTime(2000) })
  expect(screen.getByText('Pizza')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Ver escena' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Ver resultado y premios' })).not.toBeInTheDocument()
  expect(screen.getByTestId('prize-spotlight-carousel')).toBeInTheDocument()
})

it.each([
  ['modal', 'dark', false],
  ['modal', 'light', true],
  ['result', 'light', false],
  ['result', 'dark', true],
] as const)('shares the centered layout in %s/%s (contained=%s)', (overlayMode, mode, contained) => {
  const { container } = render(<OverlayGameHost module={module} contained={contained}
    language="es" overlayMode={overlayMode} stagePhase="overlay_locked" config={{}}
    theme={{ primary: '#fff', accent: '#fff', background: '#000', surface: '#111', textMain: '#fff', textSub: '#ccc', mode }}
    player={null} result={null} prizeOutcome="pending" onStageComplete={vi.fn()}
    overlayContent={<><img src="/logo.png" alt="Logo del cliente" /><button>Continuar</button></>}
    prizePromo={<ParticipantPrizePromo stickers catalog={{ ranking: { name: 'Copa', limit: 1 } }} />} />)
  const card = container.querySelector('.overlay-game-host__card')!
  expect(card).toContainElement(screen.getByRole('button', { name: 'Continuar' }))
  expect(card.parentElement?.previousElementSibling).toContainElement(screen.getByTestId('prize-spotlight-carousel'))
  expect(card).toContainElement(screen.getByRole('img', { name: 'Logo del cliente' }))
  expect(screen.getByRole('heading', { name: 'Copa' })).toBeInTheDocument()
  expect(screen.getAllByRole('combobox', { name: 'Idioma' })).toHaveLength(1)
  expect(card).not.toContainElement(screen.getByRole('combobox', { name: 'Idioma' }))
})

it('preserves shared prize conditions and countdown in the compact sequence', () => {
  vi.useFakeTimers()
  render(<StackPrizePromo compact closesAt={Date.now() / 1000 + 60} rules={[
    { condition: 'completed', names: ['Pizza'] },
    { condition: 'top_final', topX: 2, names: ['Copa'] },
  ]} />)
  expect(screen.getByTestId('prize-spotlight-carousel')).toHaveAttribute('data-compact', 'true')
  expect(screen.getByText('Completa la partida')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Pizza' })).toBeInTheDocument()
  act(() => { vi.advanceTimersByTime(2000) })
  expect(screen.getByText('Top 2 al cerrar')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Copa' })).toBeInTheDocument()
  expect(screen.getByRole('timer')).toHaveTextContent('Cierra en 00:00:58')
  fireEvent.click(screen.getByRole('button', { name: 'Pausar secuencia de premios' }))
  act(() => { vi.advanceTimersByTime(5000) })
  expect(screen.getByRole('heading', { name: 'Copa' })).toBeInTheDocument()
  expect(screen.getByRole('timer')).toHaveTextContent('Cierra en 00:00:53')
})
