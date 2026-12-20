import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import PrizeNotificationSettings, { type PrizeNotification } from './PrizeNotificationSettings'

afterEach(cleanup)

it('edits channels locally while requiring at least one', () => {
  const onChange = vi.fn()
  function Example() {
    const [value, setValue] = useState<PrizeNotification>({ play: true, email: false })
    return <PrizeNotificationSettings value={value} onChange={next => { onChange(next); setValue(next) }} />
  }
  render(<Example />)
  const play = screen.getByRole('checkbox', { name: /pantalla del juego/ })
  const email = screen.getByRole('checkbox', { name: 'Por email' })
  expect(play).toBeChecked()
  expect(play).toBeDisabled()
  fireEvent.click(email)
  expect(onChange).toHaveBeenLastCalledWith({ play: true, email: true })
  fireEvent.click(play)
  expect(onChange).toHaveBeenLastCalledWith({ play: false, email: true })
  expect(email).toBeDisabled()
})
