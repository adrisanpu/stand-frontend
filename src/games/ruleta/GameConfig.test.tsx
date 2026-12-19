import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { OperatorLanguageProvider } from '../../core/shell/operatorLanguage'
import { api } from '../../api/api'
import RuletaGameConfig from './GameConfig'

vi.mock('../../api/api', () => ({
  api: {
    get: vi.fn(),
    patch: vi.fn(),
  },
}))

describe('RuletaGameConfig', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url.startsWith('/v2/prizes/catalog')) {
        return {
          ok: true,
          catalog: [
            { id: 'shirt', name: 'Camiseta VIP' },
            { id: 'mug', name: 'Taza Stand' },
          ],
          revision: 1,
        }
      }
      if (url.startsWith('/v2/prizes/inventory')) {
        return {
          ok: true,
          catalog: [
            { id: 'shirt', inventory: { initialized: true, available: 12 } },
            { id: 'mug', inventory: { initialized: true, available: 5 } },
          ],
        }
      }
      return {
        configRevision: 4,
        game: {
          type: {
            RULETA: {
              panels: [
                { id: 'p1', label: 'Camiseta', color: '#B91C1C', count: 2, sharedPrizeId: 'shirt' },
                { id: 'p2', label: 'Camiseta bonus', color: '#111827', count: 1, sharedPrizeId: 'shirt' },
                { id: 'p3', label: 'Sigue jugando', color: '#15803D', count: 3 },
              ],
              prizeReservations: { shirt: 4 },
            },
          },
        },
      }
    })
    vi.mocked(api.patch).mockResolvedValue({ ok: true, configRevision: 5 })
  })

  it('shows shared reservation once when multiple panels link the same prize and saves settings.ruleta', async () => {
    const onChange = vi.fn()
    render(
      <OperatorLanguageProvider>
        <RuletaGameConfig gameId="GAME1" gameName="RULETA" settings={{}} onChange={onChange} />
      </OperatorLanguageProvider>,
    )

    await waitFor(() => expect(screen.getByDisplayValue('Camiseta')).toBeInTheDocument())
    expect(screen.getByText(/Compartido por 2 paneles/i)).toBeInTheDocument()
    expect(screen.getByText(/Disponible en inventario: 12/i)).toBeInTheDocument()

    const reservationInput = screen.getByLabelText('Reserva') as HTMLInputElement
    expect(reservationInput.value).toBe('4')
    fireEvent.change(reservationInput, { target: { value: '7' } })

    fireEvent.click(screen.getByRole('button', { name: 'Guardar configuración' }))

    await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/v2/events/GAME1/configuration', {
      gameId: 'GAME1',
      settings: {
        ruleta: {
          panels: [
            { id: 'p1', label: 'Camiseta', color: '#B91C1C', count: 2, sharedPrizeId: 'shirt' },
            { id: 'p2', label: 'Camiseta bonus', color: '#111827', count: 1, sharedPrizeId: 'shirt' },
            { id: 'p3', label: 'Sigue jugando', color: '#15803D', count: 3 },
          ],
          prizeReservations: { shirt: 7 },
        },
      },
    }, { 'If-Match': '4' }))
    expect(onChange).toHaveBeenCalled()
  })
})
