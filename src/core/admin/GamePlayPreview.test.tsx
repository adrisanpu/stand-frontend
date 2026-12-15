import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import GamePlayPreview from './GamePlayPreview'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it.each([
  ['LETRAS', 'Pegar cromo'],
])('previews %s without mounting an engine or requesting participant data', (gameType, button) => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const { container } = render(<GamePlayPreview gameType={gameType} />)
  expect(screen.getByRole('button', { name: button })).toBeDisabled()
  expect(fetch).not.toHaveBeenCalled()
  expect(container.querySelector('canvas,iframe,input')).toBeNull()
})
