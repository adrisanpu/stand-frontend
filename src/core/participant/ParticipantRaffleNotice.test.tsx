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
  expect(screen.getByText('Hay un sorteo: Camiseta')).toBeInTheDocument()
  expect(screen.getByText(/si cumples las condiciones/)).toBeInTheDocument()
  expect(create).not.toHaveBeenCalled()
})

it('uses only a safe Instagram link and lets the player retry preparation', async () => {
  vi.spyOn(publicApi, 'getPlayer').mockResolvedValue({
    ok: true, gameId: 'G1', raffleEnrollment: { enrolled: true },
  } as PlayerResponse)
  const create = vi.spyOn(publicApi, 'createInstagramRaffleLink')
    .mockResolvedValueOnce('https://example.test/m/fake?ref=token')
    .mockResolvedValueOnce('https://ig.me/m/brand?ref=opaque')
  render(<ParticipantLanguageProvider initialLanguage="es">
    <ParticipantRaffleNotice gameId="G1" playerToken="token" entry={{ mode: 'instagram', prizeName: null }} />
  </ParticipantLanguageProvider>)
  fireEvent.click(await screen.findByRole('button', { name: /Reintentar/ }))
  expect(await screen.findByRole('link', { name: 'Abrir chat para participar' }))
    .toHaveAttribute('href', 'https://ig.me/m/brand?ref=opaque')
  expect(screen.getByText(/PARTICIPAR SORTEO/)).toHaveTextContent('envía SORTEO')
  expect(await screen.findByText(/Inscripción registrada/)).toHaveTextContent('comprobación de seguimiento')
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
  await screen.findByRole('link', { name: 'Abrir chat para participar' })
  expect(screen.queryByText(/Inscripción registrada/)).not.toBeInTheDocument()
  fireEvent.focus(window)
  expect(await screen.findByText(/Inscripción registrada/)).toBeInTheDocument()
  fireEvent.focus(window)
  await vi.waitFor(() => expect(getPlayer).toHaveBeenCalledTimes(3))
  await vi.waitFor(() => expect(screen.queryByText(/Inscripción registrada/)).not.toBeInTheDocument())
})
