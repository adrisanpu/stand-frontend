import { createRef } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { GameLoadGate } from './GameLoader'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

it('waits for the scene and the visible images before revealing the game', () => {
  const ref = createRef<HTMLDivElement>()
  const view = render(<>
    <div ref={ref}><img src="/logo.png" alt="Logo" /></div>
    <GameLoadGate rootRef={ref} sceneReady={false} lang="es" label="Cargando..." />
  </>)
  expect(screen.getByTestId('game-loader')).toBeInTheDocument()
  view.rerender(<>
    <div ref={ref}><img src="/logo.png" alt="Logo" /></div>
    <GameLoadGate rootRef={ref} sceneReady lang="es" label="Cargando..." />
  </>)
  expect(screen.getByTestId('game-loader')).toBeInTheDocument()
  fireEvent.load(screen.getByAltText('Logo'))
  expect(screen.queryByTestId('game-loader')).not.toBeInTheDocument()
})

it('reveals the game after the safety timeout even if loading stalls', () => {
  vi.useFakeTimers()
  const ref = createRef<HTMLDivElement>()
  render(<><div ref={ref} /><GameLoadGate rootRef={ref} sceneReady={false} lang="es" label="Cargando..." /></>)
  act(() => vi.advanceTimersByTime(12000))
  expect(screen.queryByTestId('game-loader')).not.toBeInTheDocument()
})
