import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../api/api'
import GameAccessSettings from './GameAccessSettings'

vi.mock('../../api/api', () => ({ api: { get: vi.fn(), patch: vi.fn() } }))
afterEach(cleanup)
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.get).mockResolvedValue({ ok: true, configRevision: 4, game: { playMode: 'master', joinChannel: 'instagram' } })
  vi.mocked(api.patch).mockResolvedValue({ ok: true, configRevision: 5 })
})

function mount(type = 'T1MER') {
  const onLoaded = vi.fn()
  const onSaved = vi.fn()
  render(<GameAccessSettings gameId="ABC123" gameType={type} onLoaded={onLoaded} onSaved={onSaved} />)
  return { onLoaded, onSaved }
}

describe('fixed mobile and Web access presentation', () => {
  it('does not show the fixed mode/access labels or selectors', async () => {
    const { onLoaded } = mount()
    await waitFor(() => expect(onLoaded).toHaveBeenCalled())
    expect(screen.queryByText('∞ móviles')).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Modo de juego' })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Acceso del participante' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '1 pantalla' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Instagram' })).not.toBeInTheDocument()
  })

  it('normalizes and saves legacy master/Instagram API settings as mobile/Web', async () => {
    const { onLoaded, onSaved } = mount()
    await waitFor(() => expect(onLoaded).toHaveBeenCalledWith({ playMode: 'mobile', joinChannel: 'web' }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar modo y acceso' }))
    await screen.findByText('Modo y acceso guardados.')
    expect(api.patch).toHaveBeenCalledWith('/v2/events/ABC123/configuration', { gameId: 'ABC123', playMode: 'mobile', joinChannel: 'web' }, { 'If-Match': '4' })
    expect(onSaved).toHaveBeenCalledWith({ playMode: 'mobile', joinChannel: 'web' })
  })

  it('normalizes legacy values for every supported game', async () => {
    for (const type of ['LETRAS', 'RULETA', 'IMPOSTOR', 'STACK']) {
      vi.mocked(api.get).mockResolvedValueOnce({ ok: true, configRevision: 4, game: { playMode: 'old', joinChannel: 'old' } })
      const { onLoaded } = mount(type)
      await waitFor(() => expect(onLoaded).toHaveBeenCalledWith({ playMode: 'mobile', joinChannel: 'web' }))
      cleanup()
    }
  })

  it('blocks editing on load failure, exposes retry and does not persist defaults', async () => {
    vi.mocked(api.get).mockRejectedValueOnce(new Error('Sin conexión'))
    mount()
    expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión')
    expect(api.patch).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar carga' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Guardar modo y acceso' })).toBeEnabled())
  })

  it('does not report a failed save as success', async () => {
    vi.mocked(api.patch).mockRejectedValue(new Error('Error al guardar'))
    const { onSaved } = mount()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Guardar modo y acceso' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Guardar modo y acceso' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Error al guardar')
    expect(onSaved).not.toHaveBeenCalled()
    expect(screen.queryByText('Modo y acceso guardados.')).not.toBeInTheDocument()
  })
})
