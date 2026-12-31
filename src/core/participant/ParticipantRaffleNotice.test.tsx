import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { publicApi } from '../../api/publicApi'
import ParticipantRaffleNotice from './ParticipantRaffleNotice'
import { ParticipantLanguageProvider } from './participantLanguage'
import type { PlayerResponse } from '../../api/publicApi'

afterEach(() => { vi.restoreAllMocks() })

it('explains automatic entry without preparing an Instagram link', () => {
  const create = vi.spyOn(publicApi, 'createInstagramRaffleLink')
  render(<ParticipantLanguageProvider initialLanguage="es">
    <ParticipantRaffleNotice gameId="G1" playerToken="token" entry={{ mode: 'automatic', prizeName: 'Camiseta' }} />
  </ParticipantLanguageProvider>)
  expect(screen.getByRole('heading', { name: 'Camiseta' })).toBeInTheDocument()
  expect(screen.getByText(/si cumples las condiciones/)).toBeInTheDocument()
  expect(create).not.toHaveBeenCalled()
})

it('links to the profile and warns only when non-following is confirmed', async () => {
  vi.spyOn(publicApi, 'getPlayer').mockResolvedValue({
    ok: true, gameId: 'G1', instagram: { status: 'not_following' },
  } as PlayerResponse)
  vi.spyOn(publicApi, 'createInstagramRaffleLink').mockResolvedValue('https://ig.me/m/brand?ref=opaque')
  const { rerender } = render(<ParticipantLanguageProvider>
    <ParticipantRaffleNotice gameId="G1" playerToken="token" username="brand"
      entry={{ mode: 'instagram', prizeName: 'Copa', followRequired: true }} />
  </ParticipantLanguageProvider>)
  expect(screen.getByRole('link', { name: /Seguir en Instagram/ })).toHaveAttribute('href', 'https://www.instagram.com/brand/')
  expect(await screen.findByText(/Aún no sigues/)).toBeInTheDocument()
  rerender(<ParticipantLanguageProvider>
    <ParticipantRaffleNotice gameId="G1" playerToken="token" username="brand.evil/redirect"
      entry={{ mode: 'instagram', prizeName: 'Copa', followRequired: true }} />
  </ParticipantLanguageProvider>)
  expect(screen.queryByRole('link', { name: /Seguir en Instagram/ })).not.toBeInTheDocument()
})

it('uses only a safe Instagram link and lets the player retry preparation', async () => {
  vi.spyOn(publicApi, 'getPlayer').mockResolvedValue({
    ok: true, gameId: 'G1', raffleEnrollment: { enrolled: false },
  } as PlayerResponse)
  const create = vi.spyOn(publicApi, 'createInstagramRaffleLink')
    .mockResolvedValueOnce('https://example.test/m/fake?ref=token')
    .mockResolvedValueOnce('https://ig.me/m/brand?ref=opaque')
  render(<ParticipantLanguageProvider initialLanguage="es">
    <ParticipantRaffleNotice gameId="G1" playerToken="token" entry={{ mode: 'instagram', prizeName: null }} />
  </ParticipantLanguageProvider>)
  fireEvent.click(await screen.findByRole('button', { name: /Reintentar/ }))
  expect(await screen.findByRole('link', { name: 'Participar sorteo' }))
    .toHaveAttribute('href', 'https://ig.me/m/brand?ref=opaque')
  expect(screen.getByText(/PARTICIPAR SORTEO/)).toHaveTextContent('vuelve a abrir el chat')
  expect(create).toHaveBeenLastCalledWith('G1', 'token')
})

it('refreshes enrollment after returning from Instagram and does not show stale confirmation', async () => {
  const player = { ok: true, gameId: 'G1' } as PlayerResponse
  vi.spyOn(publicApi, 'createInstagramRaffleLink').mockResolvedValue('https://ig.me/m/brand?ref=opaque')
  const getPlayer = vi.spyOn(publicApi, 'getPlayer')
    .mockResolvedValueOnce({ ...player, raffleEnrollment: { enrolled: false } })
    .mockResolvedValueOnce({ ...player, raffleEnrollment: { enrolled: true } })
    .mockRejectedValueOnce(new Error('Offline'))
  render(<ParticipantLanguageProvider initialLanguage="es">
    <ParticipantRaffleNotice gameId="G1" playerToken="token" entry={{ mode: 'instagram', prizeName: null }} />
  </ParticipantLanguageProvider>)
  await screen.findByRole('link', { name: 'Participar sorteo' })
  expect(screen.queryByText(/Inscripción registrada/)).not.toBeInTheDocument()
  fireEvent.focus(window)
  expect(await screen.findByText(/Inscripción registrada/)).toHaveTextContent('condiciones del evento')
  expect(screen.queryByRole('link', { name: 'Participar sorteo' })).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Ayuda del sorteo')).not.toBeInTheDocument()
  fireEvent.focus(window)
  await vi.waitFor(() => expect(getPlayer).toHaveBeenCalledTimes(3))
  await vi.waitFor(() => expect(screen.queryByText(/Inscripción registrada/)).not.toBeInTheDocument())
})
