import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import PrizeNotificationSettings, { type PrizeNotification } from './PrizeNotificationSettings'

afterEach(cleanup)

it('selects one delivery channel at a time', () => {
  const onChange = vi.fn()
  function Example() {
    const [value, setValue] = useState<PrizeNotification>({ play: true, email: false })
    return <PrizeNotificationSettings value={value} onChange={next => { onChange(next); setValue(next) }} />
  }
  render(<Example />)
  const play = screen.getByRole('radio', { name: /pantalla del juego/ })
  const email = screen.getByRole('radio', { name: 'Por email' })
  expect(play).toBeChecked()
  fireEvent.click(email)
  expect(onChange).toHaveBeenLastCalledWith({ play: false, email: true })
  fireEvent.click(play)
  expect(onChange).toHaveBeenLastCalledWith({ play: true, email: false })
  expect(screen.getByRole('radio', { name: /Instagram DM/ })).toBeDisabled()
})

it('allows Instagram as the only channel when available', () => {
  const onChange = vi.fn()
  render(<PrizeNotificationSettings value={{ play: true, email: false }} onChange={onChange} instagramAvailable />)
  fireEvent.click(screen.getByRole('radio', { name: /Instagram DM/ }))
  expect(onChange).toHaveBeenCalledWith({ play: false, email: false, instagram: true })
})
