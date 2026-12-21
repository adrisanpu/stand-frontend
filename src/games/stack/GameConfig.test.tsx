import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../api/api'
import StackGameConfig from './GameConfig'
import { DEFAULT_STACK_CONFIG } from './stackLogic'

vi.mock('../../api/api', () => ({ api: { get: vi.fn(), patch: vi.fn() } }))
vi.mock('./BlockPreview', () => ({ default: ({ skin }: { skin: string }) => <div data-testid="block-preview">{skin}</div> }))

describe('STACK operator configuration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.get).mockResolvedValue({ configRevision: 4, game: { type: { STACK: DEFAULT_STACK_CONFIG } } })
    vi.mocked(api.patch).mockResolvedValue({ ok: true, configRevision: 5 })
  })
  afterEach(cleanup)

  it('loads authoritative rules and saves through the existing game endpoint', async () => {
    const onChange = vi.fn()
    render(<StackGameConfig gameId="GAME1234" gameName="PIZZA" settings={{}} onChange={onChange} />)
    const save = screen.getByRole('button', { name: 'Guardar configuración' })
    await waitFor(() => expect(save).toBeEnabled())
    fireEvent.change(screen.getByLabelText('Velocidad inicial'), { target: { value: '2.5' } })
    const scenarios = within(screen.getByRole('group', { name: 'Escenario' }))
    const pieces = within(screen.getByRole('group', { name: 'Aspecto de las piezas' }))
    fireEvent.click(scenarios.getByRole('radio', { name: 'Pizza' }))
    fireEvent.click(pieces.getByRole('radio', { name: 'Baklava de pistacho' }))
    expect(scenarios.getByRole('radio', { name: 'Pizza' })).toBeChecked()
    expect(pieces.getByRole('radio', { name: 'Baklava de pistacho' })).toBeChecked()
    expect(screen.getByLabelText('Velocidad inicial')).toBeVisible()
    fireEvent.click(save)
    await screen.findByText('Configuración guardada. Se aplicará a los nuevos intentos.')
    expect(api.patch).toHaveBeenCalledWith('/v2/events/GAME1234/configuration', {
      gameId: 'GAME1234',
      settings: { stack: { initialSpeed: 2.5, speedIncrement: 0.08, maxSpeed: 5, perfectTolerance: 0.06, skin: 'baklava', scenario: 'pizza' } },
    }, { 'If-Match': '4' })
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('keeps the original background when changing a legacy piece', () => {
    const draft = vi.fn()
    render(<StackGameConfig gameId="GAME1234" gameName="PIZZA" settingsLoaded
      settings={{ ...DEFAULT_STACK_CONFIG, skin: 'pizza', scenario: undefined }} onChange={vi.fn()} onDraftChange={draft} />)
    const scenarios = within(screen.getByRole('group', { name: 'Escenario' }))
    expect(scenarios.getByRole('radio', { name: 'Pizza' })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: 'Bloques de colores' }))
    expect(draft).toHaveBeenLastCalledWith(expect.objectContaining({ skin: 'blocks', scenario: 'pizza' }))
    expect(api.patch).not.toHaveBeenCalled()
  })

  it('does not silently use defaults after a load failure', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('Sin conexión'))
    render(<StackGameConfig gameId="GAME1234" gameName="PIZZA" settings={{}} onChange={vi.fn()} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión')
    expect(screen.getByRole('button', { name: 'Guardar configuración' })).toBeDisabled()
    expect(api.patch).not.toHaveBeenCalled()
  })

  it('keeps failed saves visible and does not report local success', async () => {
    vi.mocked(api.patch).mockRejectedValue(new Error('No se pudo guardar'))
    const onChange = vi.fn()
    render(<StackGameConfig gameId="GAME1234" gameName="PIZZA" settings={{}} onChange={onChange} />)
    const save = screen.getByRole('button', { name: 'Guardar configuración' })
    await waitFor(() => expect(save).toBeEnabled())
    fireEvent.click(save)
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar')
    expect(onChange).not.toHaveBeenCalled()
  })
})
