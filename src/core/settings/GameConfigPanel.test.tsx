import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../api/api'
import { kivlyApi } from '../../api/kivlyApi'
import type { GameConfigProps, GameDefinition } from '../types'
import GameConfigPanel, { GAME_CONFIG_SAVE_LABEL } from './GameConfigPanel'
import T1merConfig from '../../games/t1mer/GameConfig'
import L3trasConfig from '../../games/l3tras/GameConfig'
import InfocardsConfig from '../../games/infocards/GameConfig'
import RuletaConfig from '../../games/ruleta/GameConfig'
import StackConfig from '../../games/stack/GameConfig'
import ImpostorConfig from '../../games/impostor/GameConfig'
import Empareja2Config from '../../games/empareja2/GameConfig'
import * as empareja2Contributions from '../../games/empareja2/contributions'
import { DEFAULT_STACK_CONFIG } from '../../games/stack/stackLogic'
import { GAME_ACCESS_CAPABILITIES } from './gameAccess'

vi.mock('../../api/api', () => ({ api: { get: vi.fn(), put: vi.fn(), post: vi.fn() } }))
vi.mock('../../games/stack/BlockPreview', () => ({ default: () => <div data-testid="block-preview" /> }))
vi.mock('../admin/GameFormSettings', () => ({
  default: ({ gameId }: { gameId: string }) => <div data-testid="shared-form-settings">{gameId}</div>,
}))
vi.mock('../../api/kivlyApi', () => ({
  kivlyApi: {
    getAccountConnection: vi.fn(), listRewards: vi.fn(),
  },
}))

const colors = { primary: '#000', accent: '#000', background: '#000', surface: '#000', textMain: '#fff', textSub: '#fff' }
function definition(id: string, GameConfigComponent?: React.ComponentType<GameConfigProps>): GameDefinition {
  return { id, name: id, colors, GameConfigComponent }
}

function gameResponse(game: Record<string, unknown> = {}) {
  return { ok: true, game: { playMode: 'master', joinChannel: 'instagram', participantFields: { email: { required: true } }, ...game } }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(kivlyApi.getAccountConnection).mockResolvedValue({ connected: false, locationId: null, locations: [] })
  vi.mocked(kivlyApi.listRewards).mockResolvedValue([])
  vi.mocked(api.get).mockImplementation(async (url: string) => {
    if (url.startsWith('/v1/game/infocards')) return { ok: true, gameId: 'ABC123', cards: [{ id: 'c1', title: 'Hola', body: 'Texto', order: 0 }] }
    return gameResponse()
  })
  vi.mocked(api.put).mockResolvedValue({ ok: true })
})
afterEach(cleanup)

function mount(def: GameDefinition, settings: any = {}) {
  const onSaved = vi.fn()
  const onSettingsChange = vi.fn()
  const onSavingChange = vi.fn()
  render(
    <GameConfigPanel gameId="ABC123" gameDefinition={def} settings={settings}
      onSaved={onSaved} onSettingsChange={onSettingsChange} onSavingChange={onSavingChange} />,
  )
  return { onSaved, onSettingsChange, onSavingChange }
}

const footer = () => screen.getByRole('button', { name: GAME_CONFIG_SAVE_LABEL })

describe('mobile event links', () => {
  const configs = { EMPAREJA2: Empareja2Config, T1MER: T1merConfig, STACK: StackConfig }
  const cases = Object.entries(configs).flatMap(([id, Config]) => {
    const capabilities = GAME_ACCESS_CAPABILITIES[id]
    return capabilities.playModes.flatMap((playMode) =>
      capabilities.joinChannels.map((joinChannel) => ({ id, Config, playMode, joinChannel })),
    )
  })

  it.each(cases)('shows one event link set for $id / $playMode / $joinChannel', async ({ id, Config, playMode, joinChannel }) => {
    vi.mocked(api.get).mockResolvedValue(gameResponse({
      playMode, joinChannel, type: { STACK: DEFAULT_STACK_CONFIG },
    }))
    mount(definition(id, Config))
    await waitFor(() => expect(footer()).toBeEnabled())
    const participant = screen.getByRole('link', { name: 'Participante' })
    const validator = screen.getByRole('link', { name: 'Validador de premios' })
    expect(participant).toHaveAttribute('href', `${window.location.origin}/play/ABC123`)
    expect(validator).toHaveAttribute('href', `${window.location.origin}/redeem/ABC123`)
    for (const link of [participant, validator]) {
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    }
    const qr = screen.getByRole('img', { name: 'QR validador de premios' })
    expect(new URL(qr.getAttribute('src')!).searchParams.get('data')).toBe(validator.getAttribute('href'))
    expect(new URL(qr.getAttribute('src')!).searchParams.get('size')).toBe('80x80')
    const participantQr = screen.getByRole('img', { name: 'QR participante' })
    expect(new URL(participantQr.getAttribute('src')!).searchParams.get('data')).toBe(participant.getAttribute('href'))
    expect(participant.parentElement).toContainElement(participantQr)
    expect(validator.parentElement).toContainElement(qr)
    const section = screen.getByRole('region', { name: 'Enlaces del evento' })
    expect(section).toHaveClass('grid', 'grid-cols-3')
    expect(section.children).toHaveLength(3)
    expect(within(section).queryAllByRole('checkbox')).toHaveLength(0)
    expect(screen.queryByText('Enlaces del evento')).not.toBeInTheDocument()
    expect(screen.queryByText('∞ móviles')).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Acceso del participante' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Instagram' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '1 pantalla' })).not.toBeInTheDocument()
    if (id !== 'T1MER') {
      const rules = id === 'STACK' ? screen.getByLabelText('Velocidad inicial') : screen.getByText('Dificultad para encontrar a tu pareja')
      expect(section.compareDocumentPosition(rules) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)
    }
  })

  it.each(Object.keys(GAME_ACCESS_CAPABILITIES))('shows mobile links for %s', async (id) => {
    mount(definition(id))
    await waitFor(() => expect(footer()).toBeEnabled())
    expect(screen.getByRole('region', { name: 'Enlaces del evento' })).toBeInTheDocument()
  })
})

describe('unified game configuration save', () => {
  it('uses shared form settings for the legacy registration-only entry without loading or saving access', () => {
    render(<GameConfigPanel registrationOnly gameId="ABC123" gameDefinition={definition('L3TRAS', L3trasConfig)}
      settings={{}} onSettingsChange={vi.fn()} onSaved={vi.fn()} />)
    expect(screen.getByTestId('shared-form-settings')).toHaveTextContent('ABC123')
    expect(screen.queryByLabelText('Mostrar teléfono (opcional)')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: GAME_CONFIG_SAVE_LABEL })).not.toBeInTheDocument()
    expect(api.get).not.toHaveBeenCalled()
    expect(api.put).not.toHaveBeenCalled()
  })
  it('does not edit raffle visibility from general game configuration', async () => {
    vi.mocked(api.get).mockResolvedValue(gameResponse({ showRaffleOnHome: false }))
    const { onSaved } = mount(definition('T1MER'))
    await waitFor(() => expect(footer()).toBeEnabled())
    expect(screen.queryByLabelText('Mostrar sorteo en el home')).not.toBeInTheDocument()
    fireEvent.click(footer())
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(api.put).toHaveBeenCalledWith('/v1/game', expect.not.objectContaining({ showRaffleOnHome: expect.anything() }))
  })

  it.each(['EMPAREJA2', 'T1MER', 'RULETA'])('does not load club registration for %s', async (id) => {
    mount(definition(id))
    await waitFor(() => expect(footer()).toBeEnabled())
    expect(kivlyApi.getAccountConnection).not.toHaveBeenCalled()
    expect(screen.queryByRole('region', { name: 'Kivly' })).not.toBeInTheDocument()
  })

  it('shows the connection without the replaced completion-reward selector', async () => {
    const clubSettings = { clubName: 'Club', privacyUrl: 'https://club.test/privacy', termsUrl: 'https://club.test/terms' }
    vi.mocked(kivlyApi.getAccountConnection).mockResolvedValue({
      connected: true, locationId: 'location1', locations: [{ id: 'location1', name: 'Club' }], clubSettings,
    })
    const { onSaved } = mount(definition('STACK'))
    expect(await screen.findByText('Conectado')).toBeInTheDocument()
    expect(screen.queryByLabelText('Premio Kivly al terminar')).not.toBeInTheDocument()
    expect(kivlyApi.listRewards).not.toHaveBeenCalled()
    fireEvent.click(footer())
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1))
    expect(api.put).toHaveBeenCalledWith('/v1/game', { gameId: 'ABC123', playMode: 'mobile', joinChannel: 'web' })
    expect(vi.mocked(api.put).mock.calls.every(([path]) => !path.includes('kivly'))).toBe(true)
  })

  it('does not save legacy STACK rewards when saving game rules', async () => {
    const clubSettings = { clubName: 'Club', privacyUrl: 'https://club.test/privacy', termsUrl: 'https://club.test/terms' }
    vi.mocked(kivlyApi.getAccountConnection).mockResolvedValue({
      connected: true, locationId: 'location1', locations: [{ id: 'location1', name: 'Club' }], clubSettings,
    })
    vi.mocked(kivlyApi.listRewards).mockResolvedValue([
      { id: 'reward-1', name: 'Coffee' }, { id: 'reward-2', name: 'Tea' },
    ])
    const { onSaved } = mount(definition('STACK'))
    await waitFor(() => expect(footer()).toBeEnabled())
    fireEvent.click(footer())
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1))
    expect(vi.mocked(api.put).mock.calls.every(([path]) => !path.includes('kivly'))).toBe(true)
  })

  it('allows saving game rules when the read-only Kivly indicator cannot load', async () => {
    vi.mocked(kivlyApi.getAccountConnection).mockRejectedValue(new Error('Unavailable'))
    const { onSaved } = mount(definition('STACK'))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo comprobar Kivly.')
    await waitFor(() => expect(footer()).toBeEnabled())
    fireEvent.click(footer())
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1))
  })

  it.each(['EMPAREJA2', 'T1MER', 'STACK'])('leaves participant fields to the form editor when saving %s mechanics', async (id) => {
    const participantFields = { email: { required: false }, phone: { required: true } }
    vi.mocked(api.get).mockResolvedValue(gameResponse({
      playMode: 'mobile', joinChannel: 'web', participantFields,
    }))
    const { onSaved } = mount(definition(id, id === 'EMPAREJA2' ? Empareja2Config : id === 'T1MER' ? T1merConfig : undefined))
    await waitFor(() => expect(footer()).toBeEnabled())
    expect(screen.getByText('Edita los campos de registro en Formulario de registro.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Instagram')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Mostrar teléfono (opcional)')).not.toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Enlaces del evento' })).queryAllByRole('checkbox')).toHaveLength(0)
    fireEvent.click(footer())
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(onSaved.mock.calls[0][0]).not.toHaveProperty('participantFields')
    expect(api.put).toHaveBeenCalledWith('/v1/game', {
      gameId: 'ABC123', playMode: 'mobile', joinChannel: 'web',
    })
    const writes = vi.mocked(api.put).mock.calls.filter(([, body]) => 'participantFields' in (body as Record<string, unknown>))
    expect(writes).toHaveLength(0)
  })

  it('reports mechanics access persistence failures without exposing participant field controls', async () => {
    vi.mocked(api.get).mockResolvedValue(gameResponse({ playMode: 'mobile' }))
    let resolvePut: (value: unknown) => void = () => {}
    vi.mocked(api.put).mockImplementationOnce(() => new Promise((resolve) => { resolvePut = resolve }))
    const { onSaved } = mount(definition('T1MER'))
    expect(screen.queryByLabelText('Mostrar teléfono (opcional)')).not.toBeInTheDocument()
    await waitFor(() => expect(footer()).toBeEnabled())
    fireEvent.click(footer())
    expect(screen.getByRole('button', { name: 'Guardando...' })).toBeDisabled()
    await act(async () => { resolvePut({ ok: false }) })
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar')
    expect(onSaved).not.toHaveBeenCalled()
    expect(footer()).toBeEnabled()
  })

  it('pairs L3TRAS short fields without changing their draft or validation', async () => {
    mount(definition('L3TRAS', L3trasConfig))
    await waitFor(() => expect(footer()).toBeEnabled())
    const word = screen.getByRole('textbox', { name: 'Palabra objetivo' })
    const time = screen.getByRole('spinbutton', { name: 'Tiempo para completar la palabra (segundos)' })
    const grid = word.parentElement?.parentElement
    expect(grid).toBe(time.parentElement?.parentElement)
    expect(grid).toHaveClass('grid', 'grid-cols-2')
    fireEvent.change(word, { target: { value: 'PIZZA' } })
    fireEvent.change(time, { target: { value: '90' } })
    expect(api.put).not.toHaveBeenCalled()
    fireEvent.click(footer())
    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/v1/game', {
      gameId: 'ABC123', settings: { l3tras: { objectiveWord: 'PIZZA', validationTimeLimitSeconds: 90 } },
    }))
  })

  it('saves the selected EMPAREJA2 difficulty without an information icon', async () => {
    vi.mocked(api.get).mockResolvedValue({
      ...gameResponse({ gameId: 'ABC123', gameName: 'Game', gameType: 'EMPAREJA2' }),
      settings: { empareja2: { numPairs: 5 } }, empareja2CatalogPairCount: 10,
    })
    const { onSaved } = mount(definition('EMPAREJA2', Empareja2Config))
    const slider = await screen.findByRole('slider', { name: 'Número de parejas (dificultad)' })
    expect(slider).toHaveValue('5')
    expect(screen.queryByRole('button', { name: 'Información sobre la dificultad' })).not.toBeInTheDocument()
    fireEvent.change(slider, { target: { value: '2' } })
    expect(screen.getByText('parejas seleccionadas')).toHaveTextContent('2 parejas seleccionadas')
    expect(api.put).not.toHaveBeenCalled()
    await waitFor(() => expect(footer()).toBeEnabled())
    fireEvent.click(footer())
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(api.put).toHaveBeenCalledWith('/v1/game', {
      gameId: 'ABC123', settings: { empareja2: { numPairs: 2 } },
    })
  })

  it('publishes multiple complete pair drafts only when saving the configuration', async () => {
    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url.startsWith('/v1/game/empareja2/catalog')) return { ok: true, pairs: [] }
      return { ...gameResponse({ gameId: 'ABC123', gameName: 'Game', gameType: 'EMPAREJA2' }),
        settings: { empareja2: { numPairs: 2 } }, empareja2CatalogPairCount: 5 }
    })
    const upload = vi.spyOn(empareja2Contributions, 'uploadDrafts').mockResolvedValue([
      [{ name: 'Uno', imageKey: 'key1' }, { name: 'Dos', imageKey: 'key2' }],
      [{ name: 'Tres', imageKey: 'key3' }, { name: 'Cuatro', imageKey: 'key4' }],
    ])
    URL.createObjectURL = vi.fn().mockReturnValue('blob:preview')
    URL.revokeObjectURL = vi.fn()
    const { onSaved } = mount(definition('EMPAREJA2', Empareja2Config))
    await screen.findByRole('slider')
    fireEvent.click(screen.getByRole('button', { name: 'Añadir pareja' }))
    expect(screen.getByRole('button', { name: 'Añadir pareja' }).compareDocumentPosition(screen.getByRole('region', { name: 'Catálogo de parejas' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('group', { name: 'Pareja nueva 1' }).compareDocumentPosition(screen.getByRole('region', { name: 'Catálogo de parejas' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Añadir pareja' }))
    const names = ['Uno', 'Dos', 'Tres', 'Cuatro']
    const inputs = screen.getAllByLabelText(/Personaje .* · Nombre/)
    const files = screen.getAllByLabelText(/Personaje .* · Imagen/)
    names.forEach((name, index) => {
      fireEvent.change(inputs[index], { target: { value: name } })
      fireEvent.change(files[index], { target: { files: [new File(['image'], `${name}.png`, { type: 'image/png' })] } })
    })
    expect(api.put).not.toHaveBeenCalled()
    fireEvent.click(footer())
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(upload).toHaveBeenCalledTimes(1)
    expect(api.put).toHaveBeenCalledWith('/v1/game/empareja2/catalog', expect.objectContaining({
      gameId: 'ABC123', numPairs: 2, pairs: expect.arrayContaining([expect.any(Array)]),
    }))
    upload.mockRestore()
  })

  it('retries an uncertain publication using the same operation without reuploading', async () => {
    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url.startsWith('/v1/game/empareja2/catalog')) return { ok: true, pairs: [] }
      return { ...gameResponse({ gameId: 'ABC123', gameName: 'Game', gameType: 'EMPAREJA2' }),
        settings: { empareja2: { numPairs: 2 } }, empareja2CatalogPairCount: 5 }
    })
    const upload = vi.spyOn(empareja2Contributions, 'uploadDrafts').mockResolvedValue([
      [{ name: 'Uno', imageKey: 'key1' }, { name: 'Dos', imageKey: 'key2' }],
    ])
    URL.createObjectURL = vi.fn().mockReturnValue('blob:preview')
    URL.revokeObjectURL = vi.fn()
    let attempts = 0
    vi.mocked(api.put).mockImplementation(async (url) => {
      if (url === '/v1/game/empareja2/catalog' && attempts++ === 0) throw new Error('Conexión perdida')
      return { ok: true }
    })
    const { onSaved } = mount(definition('EMPAREJA2', Empareja2Config))
    await screen.findByRole('slider')
    fireEvent.click(screen.getByRole('button', { name: 'Añadir pareja' }))
    const names = screen.getAllByLabelText(/Personaje .* · Nombre/)
    const files = screen.getAllByLabelText(/Personaje .* · Imagen/)
    for (let index = 0; index < 2; index++) {
      fireEvent.change(names[index], { target: { value: index === 0 ? 'Uno' : 'Dos' } })
      fireEvent.change(files[index], { target: { files: [new File(['image'], 'image.png', { type: 'image/png' })] } })
    }
    fireEvent.click(footer())
    expect(await screen.findByText(/Publicación pendiente de confirmación/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Añadir pareja' })).toBeDisabled()
    fireEvent.click(footer())
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    const writes = vi.mocked(api.put).mock.calls.filter(([url]) => url === '/v1/game/empareja2/catalog')
    expect(writes).toHaveLength(2)
    expect(writes[1][1]).toEqual(writes[0][1])
    expect(upload).toHaveBeenCalledTimes(1)
    upload.mockRestore()
  })

  it('pairs all four STACK parameters and omits redundant introductory copy', async () => {
    vi.mocked(api.get).mockResolvedValue(gameResponse({
      playMode: 'mobile', type: { STACK: DEFAULT_STACK_CONFIG },
    }))
    mount(definition('STACK', StackConfig))
    await waitFor(() => expect(screen.getByLabelText('Velocidad inicial')).toBeEnabled())
    const inputs = screen.getAllByRole('spinbutton')
    expect(inputs).toHaveLength(4)
    const grid = inputs[0].parentElement?.parentElement
    expect(grid).toHaveClass('grid', 'grid-cols-2')
    inputs.forEach((input) => expect(input.parentElement?.parentElement).toBe(grid))
    expect(screen.queryByText('STACK · Móviles')).not.toBeInTheDocument()
    expect(screen.queryByText(/Un único intento por participante/)).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /guardar/i })).toHaveLength(1)
  })

  it('keeps the IMPOSTOR player limit compact and its long word editor full width', async () => {
    mount(definition('IMPOSTOR', ImpostorConfig))
    await waitFor(() => expect(footer()).toBeEnabled())
    const grid = screen.getByLabelText('Jugadores máximos (3-25)').parentElement?.parentElement
    expect(grid).toHaveClass('grid', 'grid-cols-2')
    expect(grid).not.toContainElement(screen.getByLabelText('Palabras (una por línea)'))
    expect(screen.getByLabelText('Palabras (una por línea)')).toHaveClass('w-full')
  })

  it('limits INFOCARDS AI controls to card generation', async () => {
    mount(definition('INFOCARDS', InfocardsConfig))
    await waitFor(() => expect(footer()).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'IA' }))
    const grid = screen.getByLabelText('Nº de tarjetas').parentElement?.parentElement
    expect(grid).toHaveClass('grid', 'grid-cols-1')
    expect(screen.queryByLabelText('Generar cuestionario')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Nº preguntas')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Nº respuestas')).not.toBeInTheDocument()
    expect(grid).not.toContainElement(screen.getByPlaceholderText('Describe tu producto, servicio o marca aquí...'))
    expect(api.put).not.toHaveBeenCalled()
  })

  it.each([
    ['T1MER', T1merConfig],
    ['L3TRAS', L3trasConfig],
    ['RULETA', RuletaConfig],
    ['INFOCARDS', InfocardsConfig],
    ['CUPIDO', undefined],
  ] as const)('renders a single footer save button for %s', async (id, Config) => {
    mount(definition(id, Config))
    await waitFor(() => expect(footer()).toBeEnabled())
    expect(screen.queryByRole('button', { name: 'Guardar modo y acceso' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Guardar configuración' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Guardar cambios' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /guardar/i })).toHaveLength(1)
  })

  it('does not autosave selections and persists access plus rules together', async () => {
    const { onSaved, onSettingsChange } = mount(definition('T1MER', T1merConfig))
    await waitFor(() => expect(footer()).toBeEnabled())
    await waitFor(() => expect(screen.queryByText('Cargando configuración...')).not.toBeInTheDocument())
    expect(screen.getByText('Participante')).toBeInTheDocument()
    expect(api.put).not.toHaveBeenCalled()
    expect(onSettingsChange).not.toHaveBeenCalled()

    fireEvent.click(footer())
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1))
    expect(api.put).toHaveBeenCalledTimes(1)
    expect(api.put).toHaveBeenCalledWith('/v1/game', {
      gameId: 'ABC123', playMode: 'mobile', joinChannel: 'web',
    })
    expect(onSaved).toHaveBeenCalledWith({
      playMode: 'mobile', joinChannel: 'web',
    })
    expect(onSettingsChange).not.toHaveBeenCalled()
  })

  it('saves access for games without a custom config component', async () => {
    const { onSaved } = mount(definition('CUPIDO'))
    await waitFor(() => expect(footer()).toBeEnabled())
    fireEvent.click(footer())
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({
      playMode: 'mobile', joinChannel: 'web',
    })))
    expect(api.put).toHaveBeenCalledTimes(1)
  })

  it('blocks saving when access fails to load and allows retry', async () => {
    vi.mocked(api.get).mockRejectedValueOnce(new Error('Sin conexión'))
    const { onSaved } = mount(definition('CUPIDO'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión')
    expect(footer()).toBeDisabled()
    fireEvent.click(footer())
    expect(api.put).not.toHaveBeenCalled()
    expect(onSaved).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar carga' }))
    await waitFor(() => expect(footer()).toBeEnabled())
  })

  it('reports rule save failures explicitly and does not apply or close', async () => {
    vi.mocked(api.put).mockResolvedValueOnce({ ok: true }).mockRejectedValueOnce(new Error('Servidor caído'))
    const { onSaved, onSettingsChange } = mount(definition('EMPAREJA2', Empareja2Config))
    await waitFor(() => expect(footer()).toBeEnabled())
    await waitFor(() => expect(screen.queryByText('Cargando configuración...')).not.toBeInTheDocument())
    fireEvent.click(footer())
    expect(await screen.findByText('El modo y acceso se guardaron, pero la configuración del juego no: Servidor caído')).toBeInTheDocument()
    expect(onSaved).not.toHaveBeenCalled()
    expect(onSettingsChange).not.toHaveBeenCalled()
    expect(footer()).toBeEnabled()
  })

  it('reports access save failures without saving rules', async () => {
    vi.mocked(api.put).mockRejectedValueOnce(new Error('Acceso rechazado'))
    const { onSaved } = mount(definition('T1MER', T1merConfig))
    await waitFor(() => expect(footer()).toBeEnabled())
    await waitFor(() => expect(screen.queryByText('Cargando configuración...')).not.toBeInTheDocument())
    fireEvent.click(footer())
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar el modo y acceso: Acceso rechazado')
    expect(api.put).toHaveBeenCalledTimes(1)
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('refuses to save when the game rules failed to load', async () => {
    // The child rules component loads first (React runs child effects before parent effects).
    vi.mocked(api.get).mockRejectedValueOnce(new Error('Reglas no disponibles'))
    const { onSaved } = mount(definition('T1MER', T1merConfig))
    expect(await screen.findByRole('alert')).toHaveTextContent('Reglas no disponibles')
    await waitFor(() => expect(footer()).toBeEnabled())
    fireEvent.click(footer())
    await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2))
    expect(api.put).not.toHaveBeenCalled()
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('keeps rule validation and persists nothing when it fails', async () => {
    mount(definition('L3TRAS', L3trasConfig), { objectiveWord: 'STAND' })
    await waitFor(() => expect(footer()).toBeEnabled())
    fireEvent.change(screen.getByPlaceholderText('STAND'), { target: { value: '' } })
    fireEvent.click(footer())
    expect(await screen.findByRole('alert')).toHaveTextContent('La palabra objetivo no puede estar vacía')
    expect(api.put).not.toHaveBeenCalled()
  })

  it('disables the form and footer while saving', async () => {
    let resolvePut: (value: unknown) => void = () => {}
    vi.mocked(api.put).mockImplementationOnce(() => new Promise((resolve) => { resolvePut = resolve }))
    const { onSaved, onSavingChange } = mount(definition('L3TRAS', L3trasConfig), { objectiveWord: 'STAND' })
    await waitFor(() => expect(footer()).toBeEnabled())
    fireEvent.click(footer())
    const busy = await screen.findByRole('button', { name: 'Guardando...' })
    expect(busy).toBeDisabled()
    expect(screen.getByPlaceholderText('STAND')).toBeDisabled()
    expect(onSavingChange).toHaveBeenLastCalledWith(true)
    fireEvent.click(busy)
    expect(api.put).toHaveBeenCalledTimes(1)
    await act(async () => { resolvePut({ ok: true }) })
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1))
    expect(onSaved.mock.calls[0][0]).toMatchObject({ objectiveWord: 'STAND', playMode: 'mobile', joinChannel: 'web' })
    expect(onSavingChange).toHaveBeenLastCalledWith(false)
  })

  it('keeps INFOCARDS layout edits as a draft until the footer save', async () => {
    const { onSaved, onSettingsChange } = mount(definition('INFOCARDS', InfocardsConfig))
    const layout = await screen.findByDisplayValue('Arriba')
    fireEvent.change(layout, { target: { value: 'left' } })
    expect(onSettingsChange).not.toHaveBeenCalled()
    await waitFor(() => expect(footer()).toBeEnabled())
    fireEvent.click(footer())
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1))
    expect(onSaved.mock.calls[0][0]).toMatchObject({ cardLayouts: { c1: 'left' }, playMode: 'mobile', joinChannel: 'web' })
    expect(api.put).toHaveBeenCalledTimes(2)
    expect(api.put).toHaveBeenCalledWith('/v1/game/infocards', expect.objectContaining({ cardLayouts: { c1: 'left' } }))
  })

  it('saves edited INFOCARDS cards through their endpoint before applying', async () => {
    const { onSaved } = mount(definition('INFOCARDS', InfocardsConfig))
    fireEvent.change(await screen.findByDisplayValue('Hola'), { target: { value: 'Nuevo' } })
    await waitFor(() => expect(footer()).toBeEnabled())
    fireEvent.click(footer())
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1))
    expect(api.put).toHaveBeenCalledWith('/v1/game/infocards', expect.objectContaining({
      gameId: 'ABC123',
      cards: [expect.objectContaining({ id: 'c1', title: 'Nuevo' })],
    }))
  })
})
