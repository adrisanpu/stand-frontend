import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/api'
import T1merGameConfig from './t1mer/GameConfig'
import StackGameConfig from './stack/GameConfig'
import RuletaGameConfig from './ruleta/GameConfig'
import LetrasGameConfig from './letras/GameConfig'
import Empareja2GameConfig from './empareja2/GameConfig'
import ImpostorGameConfig from './impostor/GameConfig'
import { DEFAULT_STACK_CONFIG } from './stack/stackLogic'
import { DEFAULT_RULETA_CONFIG } from './ruleta/ruletaLogic'

vi.mock('../api/api', () => ({ api: { get: vi.fn(), put: vi.fn(), post: vi.fn() } }))
vi.mock('./stack/BlockPreview', () => ({ default: () => null }))

describe('mechanics drafts are distinct from save notifications', () => {
  const onChange = vi.fn()
  const onDraftChange = vi.fn()
  const props = { gameId: 'DEMO', gameName: 'Demo', settingsLoaded: true, onChange, onDraftChange }
  beforeEach(() => {
    vi.clearAllMocks()
  })
  afterEach(() => {
    cleanup()
    expect(api.put).not.toHaveBeenCalled()
    expect(api.post).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('emits T1MER initial loaded settings and local edits without a second load', () => {
    render(<T1merGameConfig {...props} settings={{}} />)
    expect(onDraftChange).toHaveBeenLastCalledWith({ emailRequired: true })
    fireEvent.click(screen.getByRole('checkbox'))
    expect(onDraftChange).toHaveBeenLastCalledWith({ emailRequired: false })
    expect(api.get).not.toHaveBeenCalled()
  })

  it('emits complete STACK rules, including unsaved invalid values', () => {
    render(<StackGameConfig {...props} settings={DEFAULT_STACK_CONFIG} />)
    expect(onDraftChange).toHaveBeenLastCalledWith(DEFAULT_STACK_CONFIG)
    fireEvent.change(screen.getByLabelText('Velocidad inicial'), { target: { value: '-1' } })
    expect(onDraftChange).toHaveBeenLastCalledWith({ ...DEFAULT_STACK_CONFIG, initialSpeed: -1 })
  })

  it('emits roulette initial panels and edited labels before save', () => {
    render(<RuletaGameConfig {...props} settings={DEFAULT_RULETA_CONFIG} />)
    expect(onDraftChange).toHaveBeenLastCalledWith(DEFAULT_RULETA_CONFIG)
    fireEvent.change(screen.getByDisplayValue('Rojo'), { target: { value: 'Borrador' } })
    expect(onDraftChange).toHaveBeenLastCalledWith({
      panels: [{ ...DEFAULT_RULETA_CONFIG.panels[0], label: 'Borrador' }, ...DEFAULT_RULETA_CONFIG.panels.slice(1)],
    })
  })

  it('emits LETRAS word/color drafts without silently replacing invalid values', () => {
    render(<LetrasGameConfig {...props} settings={{ objectiveWord: 'UNO', primaryColor: '#1B7F5C', accentColor: '#D4A037' }} />)
    expect(onDraftChange).toHaveBeenLastCalledWith({ objectiveWord: 'UNO', primaryColor: '#1B7F5C', accentColor: '#D4A037' })
    fireEvent.change(screen.getByLabelText('Palabra objetivo'), { target: { value: '' } })
    expect(onDraftChange).toHaveBeenLastCalledWith({ objectiveWord: '', primaryColor: '#1B7F5C', accentColor: '#D4A037' })
  })

  it('preserves the existing LETRAS empty-word save validation', () => {
    const registerSave = vi.fn()
    render(<LetrasGameConfig {...props} settings={{ objectiveWord: '' }} registerSave={registerSave} />)
    expect(registerSave.mock.lastCall?.[0].validate()).toBe('La palabra objetivo no puede estar vacía')
  })

  it('emits EMPAREJA2 pool size and edits', async () => {
    vi.mocked(api.get).mockResolvedValue({ ok: true, pairs: [] })
    render(<Empareja2GameConfig {...props} settings={{ numPairs: 4, catalogPairCount: 20 }} />)
    expect(onDraftChange).toHaveBeenLastCalledWith({ numPairs: 4, catalogPairCount: 20 })
    fireEvent.change(screen.getByRole('slider'), { target: { value: '8' } })
    expect(onDraftChange).toHaveBeenLastCalledWith({ numPairs: 8, catalogPairCount: 20 })
    expect(await screen.findByText('No hay parejas disponibles.')).toBeInTheDocument()
  })

  it('uses theme colors for the EMPAREJA2 pair editor and its primary action', async () => {
    vi.mocked(api.get).mockResolvedValue({ ok: true, pairs: [] })
    render(<Empareja2GameConfig {...props} settings={{ numPairs: 4, catalogPairCount: 20 }} />)
    const add = screen.getByRole('button', { name: 'Añadir pareja' })
    expect(add).toHaveClass('bg-primary/20', 'text-textMain')
    expect(add.closest('.empareja2-settings')).toHaveClass('bg-surface', 'text-textMain')
    fireEvent.click(add)
    const name = screen.getByRole('textbox', { name: 'Personaje 1 · pareja 1 · Nombre' })
    expect(name).toHaveClass('bg-surface', 'text-textMain')
    expect(name.closest('fieldset')).toHaveClass('border-current/20')
    await screen.findByText('No hay parejas disponibles.')
  })

  it('emits IMPOSTOR words/player count, including an invalid empty word list', () => {
    render(<ImpostorGameConfig {...props} settings={{ words: ['Inicial'], maxPlayers: 4 }} />)
    expect(onDraftChange).toHaveBeenLastCalledWith({ words: ['Inicial'], maxPlayers: 4 })
    fireEvent.change(screen.getByLabelText('Palabras (una por línea)'), { target: { value: '' } })
    expect(onDraftChange).toHaveBeenLastCalledWith({ words: [], maxPlayers: 4 })
  })

  it('emits null during loading and does not publish fallback defaults after a failed load', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('Sin conexión'))
    render(<LetrasGameConfig {...props} settingsLoaded={false} settings={{}} />)
    expect(onDraftChange).toHaveBeenLastCalledWith(null)
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Sin conexión'))
    expect(onDraftChange).toHaveBeenCalledTimes(1)
  })
})
