import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../api/api'
import type { GameConfigSaveRegistration } from '../../core/types'
import Catalog from './Catalog'
import GameConfig from './GameConfig'
import * as contributions from './contributions'

vi.mock('../../api/api', () => ({ api: { get: vi.fn(), patch: vi.fn(), put: vi.fn() } }))
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.clearAllMocks() })

function renderEditor(selectedPairIds?: string[], registerSave?: (value: GameConfigSaveRegistration | null) => void) {
  vi.mocked(api.get).mockResolvedValue({
    ok: true, pairs: [
      { id: '1', characters: [{ id: 1, name: 'A' }, { id: 2, name: 'B' }] },
      { id: '2', characters: [{ id: 3, name: 'C' }, { id: 4, name: 'D' }] },
    ],
    privatePairs: [{ id: 'PRIVATE#3', characters: [{ id: 5, name: 'E' }, { id: 6, name: 'F' }] }],
  })
  vi.mocked(api.patch).mockResolvedValue({ ok: true, configRevision: 5 })
  const onChange = vi.fn()
  render(<GameConfig gameId="ABC123" gameName="Test" settingsLoaded configRevision={4} registerSave={registerSave}
    settings={{ catalogPairCount: 2, numPairs: 1, selectedPairIds }} onChange={onChange} />)
  return onChange
}

describe('EMPAREJA2 catalog', () => {
  it('displays the catalog in order and updates the difficulty selection', async () => {
    vi.mocked(api.get).mockResolvedValue({
      ok: true, pairs: [
        { id: '1', characters: [{ id: 1, name: 'Uno', imageUrl: 'uno.png' }, { id: 2, name: 'Dos', imageUrl: 'dos.png' }] },
        { id: '2', characters: [{ id: 3, name: 'Tres', imageUrl: 'tres.png' }, { id: 4, name: 'Cuatro', imageUrl: 'cuatro.png' }] },
      ],
    })
    const { rerender } = render(<Catalog gameId="ABC123" selected={1} />)
    const entries = await screen.findAllByRole('listitem')
    expect(entries[0].parentElement).toHaveClass('sm:grid-cols-3')
    expect(entries[0]).toHaveClass('bg-primary/20')
    expect(entries[1]).not.toHaveClass('bg-primary/20')
    expect(entries[1]).toHaveClass('opacity-50')
    expect(within(entries[0]).getByText('Uno')).toBeInTheDocument()
    expect(within(entries[0]).getByText('Uno')).toHaveClass('hidden', 'group-hover:block', 'group-focus:block', 'text-textMain')
    expect(within(entries[0]).getByLabelText('Uno')).toHaveAttribute('tabindex', '0')
    expect(within(entries[0]).getByText('Dos')).toBeInTheDocument()
    expect(within(entries[0]).getByText('Disponible para repartir')).toBeInTheDocument()
    expect(within(entries[1]).getByText('Fuera del límite')).toBeInTheDocument()
    rerender(<Catalog gameId="ABC123" selected={2} />)
    expect(screen.getAllByText('Disponible para repartir')).toHaveLength(2)
    expect(entries[1]).toHaveClass('bg-primary/20')
    expect(entries[1]).not.toHaveClass('opacity-50')
    expect(api.get).toHaveBeenCalledTimes(1)
  })

  it('reports a catalog loading error', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('Unavailable'))
    render(<Catalog gameId="ABC123" selected={1} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cargar el catálogo de parejas.')
  })

  it('selects a mixed pool without publishing or including unselected pairs', async () => {
    renderEditor()
    const privatePairs = await screen.findByRole('region', { name: 'Mis parejas privadas' })
    expect(api.get).toHaveBeenCalledWith('/v2/events/ABC123/catalog?includePrivate=true')
    const own = within(privatePairs).getByRole('checkbox', { name: 'E + F' })
    expect(own).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'A + B' })).toBeChecked()
    fireEvent.click(own)
    fireEvent.click(screen.getByRole('checkbox', { name: 'A + B' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'C + D' }))
    expect(api.patch).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar configuración' }))
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/v2/events/ABC123/configuration',
      expect.objectContaining({ settings: { empareja2: { numPairs: 2, selectedPairIds: ['PRIVATE#3', '2'] } } }),
      { 'If-Match': '4' }))
    expect(api.put).not.toHaveBeenCalled()
  })

  it('restores the saved pool and requires at least one pair before saving', async () => {
    const saved = renderEditor(['PRIVATE#3'])
    const own = await screen.findByRole('checkbox', { name: 'E + F' })
    expect(own).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'A + B' })).not.toBeChecked()
    fireEvent.click(own)
    fireEvent.click(screen.getByRole('button', { name: 'Guardar configuración' }))
    expect(await screen.findByText('Selecciona al menos una pareja para la partida.')).toBeInTheDocument()
    expect(api.patch).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Usar solo parejas compartidas/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar configuración' }))
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/v2/events/ABC123/configuration',
      expect.objectContaining({ settings: { empareja2: { numPairs: 1, selectedPairIds: null } } }),
      { 'If-Match': '4' }))
    expect(saved).toHaveBeenCalledWith(expect.objectContaining({ selectedPairIds: undefined }))
  })

  it.each([
    { visibility: 'private', expectedRevision: 4 },
    { visibility: 'shared', expectedRevision: 4 },
  ])('saves $visibility drafts at the correct revision, with explicit public opt-in', async ({ visibility, expectedRevision }) => {
    URL.createObjectURL = vi.fn().mockReturnValue('blob:preview')
    URL.revokeObjectURL = vi.fn()
    const upload = vi.spyOn(contributions, 'uploadDrafts').mockResolvedValue([
      [{ name: 'Uno', imageKey: 'key1' }, { name: 'Dos', imageKey: 'key2' }],
    ])
    vi.mocked(api.put).mockResolvedValue({ ok: true, configRevision: 6, selectedPairIds: ['1', 'PRIVATE#4'] })
    const registerSave = vi.fn<[GameConfigSaveRegistration | null], void>()
    renderEditor(undefined, registerSave)
    await screen.findByRole('region', { name: 'Mis parejas privadas' })
    fireEvent.click(screen.getByRole('button', { name: 'Añadir pareja' }))
    const publish = screen.getByRole('checkbox', { name: /Publicar las parejas nuevas/ })
    expect(publish).not.toBeChecked()
    if (visibility === 'shared') fireEvent.click(publish)
    expect(screen.queryByText(/prompt|Crear imágenes fuera/i)).not.toBeInTheDocument()
    for (const [i, name] of ['Uno', 'Dos'].entries()) {
      fireEvent.change(screen.getAllByLabelText(/Personaje .* · Nombre/)[i], { target: { value: name } })
      fireEvent.change(screen.getAllByLabelText(/Personaje .* · Imagen/)[i],
        { target: { files: [new File(['png'], `${name}.png`, { type: 'image/png' })] } })
    }
    await act(async () => { await registerSave.mock.calls[0][0]!.save() })
    expect(api.patch).not.toHaveBeenCalled()
    expect(api.put).toHaveBeenCalledWith('/v2/events/ABC123/catalog',
      expect.objectContaining({ visibility, selectNewPairs: true, expectedRevision }))
    expect(upload).toHaveBeenCalledWith('ABC123', expect.any(Array), visibility)
  })
})
