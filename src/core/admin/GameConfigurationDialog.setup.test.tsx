import { useEffect } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { api } from '../../api/api'
import { SETUP_REVIEW_SECTIONS, type SetupReviewProgress } from '../../api/operatorGames'
import { OperatorLanguageProvider } from '../shell/operatorLanguage'
import GameConfigurationDialog from './GameConfigurationDialog'
import { adminIconPaths } from './AdminIcon'

vi.mock('../../api/api', () => ({ api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }))
const user = vi.hoisted(() => ({ plan: 'event' }))
const panelState = vi.hoisted(() => ({ initiallyReady: true }))
vi.mock('../../auth/useCurrentUser', () => ({ useCurrentUser: () => user }))
vi.mock('../shell/GameGate', () => ({
  default: ({ onGameCreated }: { onGameCreated: (name: string, id: string) => void }) =>
    <button onClick={() => onGameCreated('Event', 'NEW')}>Create test event</button>,
}))
vi.mock('./GameFormSettings', () => ({
  default: function MockGameFormSettings({ onReadyChange, onSectionDirtyChange, onSaved, section }: {
    onReadyChange: (section: 'appearance' | 'registration' | 'questionnaire', ready: boolean) => void
    onSectionDirtyChange: (section: 'appearance' | 'registration' | 'questionnaire', dirty: boolean) => void
    onSaved: (section: 'appearance' | 'registration' | 'questionnaire') => void
    section: 'appearance' | 'registration' | 'questionnaire'
  }) {
    useEffect(() => {
      onReadyChange('appearance', panelState.initiallyReady)
      onReadyChange('registration', true)
      onReadyChange('questionnaire', true)
    }, [onReadyChange])
    return <div>
      <button onClick={() => { onSectionDirtyChange(section, true); onReadyChange(section, false) }}>Edit panel</button>
      <button onClick={() => { onSectionDirtyChange(section, false); onReadyChange(section, true); onSaved(section) }}>Save panel</button>
      <button onClick={() => onReadyChange(section, false)}>Fail panel load</button>
      <button onClick={() => onReadyChange(section, true)}>Finish panel load</button>
    </div>
  },
}))
vi.mock('./RewardConditions', () => ({
  default: function MockRewardConditions({ onReadyChange }: { onReadyChange: (ready: boolean) => void }) {
    useEffect(() => { onReadyChange(true) }, [onReadyChange])
    return <p>Reward settings</p>
  },
}))
vi.mock('../widgets/Raffle', () => ({
  default: function MockRaffle({ onReadyChange }: { onReadyChange: (ready: boolean) => void }) {
    useEffect(() => { onReadyChange(true) }, [onReadyChange])
    return <p>Raffle settings</p>
  },
}))
vi.mock('./GamePlayPreview', () => ({ default: () => <p>Local trial</p> }))

let progress: SetupReviewProgress | undefined
let failWrite: boolean
let setupGame: 'T1MER' | 'EMPAREJA2'
beforeEach(() => {
  vi.clearAllMocks()
  user.plan = 'event'
  panelState.initiallyReady = true
  failWrite = false
  setupGame = 'T1MER'
  progress = { version: 2, revision: 'r1', confirmedSections: [], completed: false }
  vi.mocked(api.get).mockImplementation(async (path) => path.includes('/catalog') ? {
    ok: true, pairs: [{ id: 'one', characters: [{ name: 'Romeo' }, { name: 'Julieta' }] }],
  } : ({
    ok: true, game: { gameId: 'NEW', gameName: 'Event', gameType: setupGame, isActive: true,
      lifecycleState: 'active', ...(progress ? { setupReview: progress } : {}) }, configuration: {}, configRevision: 1, rewardConditionsRevision: 'prizes-1',
  }))
  vi.mocked(api.put).mockImplementation(async (_path, raw) => {
    if (failWrite) throw new Error('SetupReviewChanged')
    const body = raw as { setupReview: { section?: typeof SETUP_REVIEW_SECTIONS[number]; confirmed?: boolean; finish?: boolean; expectedRevision: string } }
    if (!progress || body.setupReview.expectedRevision !== progress.revision) throw new Error('Stale revision')
    const { section, confirmed, finish } = body.setupReview
    progress = {
      ...progress, revision: progress.revision + 'x',
      confirmedSections: section
        ? SETUP_REVIEW_SECTIONS.filter(id => id === section ? confirmed : progress!.confirmedSections.includes(id))
        : progress.confirmedSections,
      completed: finish === true,
    }
    return { ok: true, gameId: 'NEW', setupReview: progress }
  })
})
afterEach(cleanup)

function Destination() {
  const location = useLocation()
  return <p>{location.pathname + location.search}</p>
}
function mount(create = false, requireSetup = false, embedded = false) {
  const close = vi.fn()
  const result = render(<MemoryRouter initialEntries={['/setup']}><Routes>
    <Route path="/setup" element={<GameConfigurationDialog gameId={create ? undefined : 'NEW'} gameType={setupGame} requireSetup={requireSetup} embedded={embedded} onClose={close} />} />
    <Route path="/home" element={<Destination />} />
    <Route path="/admin/games" element={<Destination />} />
  </Routes></MemoryRouter>)
  return { close, ...result }
}
it('confirms deletion before leaving an incomplete embedded setup', async () => {
  const { close } = mount(false, true, true)
  await waitFor(() => expect(progress?.confirmedSections).toEqual(['appearance']))
  expect(screen.getByRole('region', { name: 'Event' })).not.toHaveAttribute('aria-modal')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Atrás' })).toBeEnabled())
  fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
  expect(screen.getByRole('alertdialog', { name: '¿Eliminar Event?' })).toBeInTheDocument()
  expect(screen.getByRole('alertdialog', { name: '¿Eliminar Event?' })).toHaveClass('game-configuration')
  expect(screen.getByRole('button', { name: 'No' })).toHaveFocus()
  expect(close).not.toHaveBeenCalled()
  expect(api.delete).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'No' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Atrás' })).toHaveFocus())
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
})

it.each(['T1MER', 'EMPAREJA2'] as const)('unlocks all six panels in order before playing %s', async gameType => {
  setupGame = gameType
  const { close } = mount(true)
  fireEvent.click(screen.getByRole('button', { name: 'Create test event' }))
  await screen.findByRole('tab', { name: 'Home' })
  await waitFor(() => expect(progress?.confirmedSections).toEqual(['appearance']))
  expect(screen.getAllByRole('tab').map(tab => tab.getAttribute('id'))).toEqual([
    'event-tab-appearance', 'event-tab-form', 'event-tab-configuration',
    'event-tab-questionnaire', 'event-tab-conditions', 'event-tab-prizes',
  ])
  expect(screen.getByRole('button', { name: 'Jugar' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Accesos y códigos QR' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Cerrar configuración' }).closest('header')).toContainElement(screen.getByRole('button', { name: 'Jugar' }))
  expect(screen.getByRole('button', { name: 'Jugar' }).querySelector('path')).toHaveAttribute('d', adminIconPaths.open)
  expect(screen.queryByText('Revisión inicial')).not.toBeInTheDocument()
  expect(screen.queryByText('Revisión inicial obligatoria')).not.toBeInTheDocument()
  expect(screen.queryByText(/Panel actual:/)).not.toBeInTheDocument()
  expect(screen.queryByText(/Revisa y confirma cada panel/)).not.toBeInTheDocument()
  expect(screen.getByRole('tab', { name: 'Home' })).toHaveAttribute('aria-selected', 'true')
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  expect(close).not.toHaveBeenCalled()
  expect(screen.getByRole('alertdialog', { name: '¿Eliminar Event?' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'No' }))
  const unload = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(unload)
  expect(unload.defaultPrevented).toBe(true)
  expect(screen.queryByRole('button', { name: 'Continuar' })).not.toBeInTheDocument()
  const reviewOrder = ['Home', 'Registro', 'Juego', 'Cuestionario', 'Premios', 'Sorteo']
  for (let index = 0; index < reviewOrder.length; index++) {
    expect(screen.getByRole('tab', { name: reviewOrder[index] })).toHaveAttribute('aria-selected', 'true')
    await waitFor(() => expect(progress?.confirmedSections).toHaveLength(index === 0 ? 1 : index + 2))
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', String(index + 1))
    expect(screen.getByRole('tab', { name: reviewOrder[index] })).toHaveTextContent(reviewOrder[index])
    expect(screen.getByRole('tab', { name: reviewOrder[index] }).textContent).toBe(reviewOrder[index])
    if (reviewOrder[index + 1]) {
      await waitFor(() => expect(screen.getByRole('tab', { name: reviewOrder[index + 1] })).toBeEnabled())
      fireEvent.click(screen.getByRole('tab', { name: reviewOrder[index + 1] }))
    }
  }
  expect(close).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Jugar' })).toBeEnabled()
  fireEvent.click(screen.getByRole('button', { name: 'Jugar' }))
  await waitFor(() => expect(close).toHaveBeenCalledWith(true))
  expect(screen.getByText('/home?gameId=NEW')).toBeInTheDocument()
  expect(api.put).toHaveBeenCalledTimes(8)
  expect(progress?.completed).toBe(true)
})

it('allows keyboard navigation without review marks', async () => {
  progress!.confirmedSections = ['appearance', 'client']
  mount()
  const registration = await screen.findByRole('tab', { name: 'Registro' })
  await waitFor(() => expect(progress?.confirmedSections).toContain('form'))
  expect(registration).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByRole('tab', { name: 'Home' }).textContent).toBe('Home')
  registration.focus()
  fireEvent.keyDown(registration, { key: 'ArrowRight' })
  expect(screen.getByRole('tab', { name: 'Juego' })).toHaveFocus()
})

it('localizes the review progress', async () => {
  progress!.confirmedSections = ['appearance']
  render(<MemoryRouter><OperatorLanguageProvider initialLanguage="en">
    <GameConfigurationDialog gameId="NEW" requireSetup onClose={vi.fn()} />
  </OperatorLanguageProvider></MemoryRouter>)
  await screen.findByRole('tab', { name: 'Registration' })
  expect(screen.getByRole('tab', { name: 'Home' }).textContent).toBe('Home')
  expect(screen.getByRole('progressbar', { name: 'Setup progress' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Play' })).toBeDisabled()
})

it('resumes the first pending panel and preserves review progress across remounts', async () => {
  progress!.confirmedSections = ['appearance', 'client', 'configuration']
  const first = mount()
  await waitFor(() => expect(screen.getByRole('tab', { name: 'Registro' })).toHaveAttribute('aria-selected', 'true'))
  await waitFor(() => expect(progress?.confirmedSections).toEqual(['appearance', 'client', 'form', 'configuration']))
  first.unmount()
  mount()
  await waitFor(() => expect(screen.getByRole('tab', { name: 'Cuestionario' })).toHaveAttribute('aria-selected', 'true'))
  expect(progress?.confirmedSections).toEqual(expect.arrayContaining(['appearance', 'client', 'form', 'configuration']))
})

it('resumes registration if only the former form section was confirmed', async () => {
  progress!.confirmedSections = ['appearance', 'form']
  mount()
  expect(await screen.findByRole('tab', { name: 'Registro' })).toHaveAttribute('aria-selected', 'true')
  await waitFor(() => expect(progress?.confirmedSections).toEqual(['appearance', 'client', 'form']))
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2')
})

it('recovers when the second registration confirmation fails', async () => {
  progress!.confirmedSections = ['appearance']
  const originalPut = vi.mocked(api.put).getMockImplementation()!
  vi.mocked(api.put).mockImplementation(async (path, body, token) => {
    const result = await originalPut(path, body, token)
    if ((body as { setupReview: { section?: string } }).setupReview.section === 'client') failWrite = true
    return result
  })
  mount()
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo confirmar el panel')
  expect(progress?.confirmedSections).toEqual(['appearance', 'client'])
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
  expect(screen.getByRole('tab', { name: 'Juego' })).toBeDisabled()
  failWrite = false
  fireEvent.click(screen.getByRole('button', { name: 'Recargar progreso' }))
  await waitFor(() => expect(progress?.confirmedSections).toEqual(['appearance', 'client', 'form']))
  expect(screen.getByRole('tab', { name: 'Juego' })).toBeEnabled()
})

it('invalidates and reconfirms both registration review keys after editing', async () => {
  progress!.confirmedSections = ['appearance', 'client', 'form']
  mount()
  await screen.findByRole('tab', { name: 'Juego' })
  await waitFor(() => expect(progress?.confirmedSections).toContain('configuration'))
  await waitFor(() => expect(screen.getByRole('tab', { name: 'Registro' })).toBeEnabled())
  fireEvent.click(screen.getByRole('tab', { name: 'Registro' }))
  fireEvent.click(screen.getByRole('button', { name: 'Edit panel' }))
  await waitFor(() => expect(progress?.confirmedSections).toEqual(['appearance', 'configuration']))
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2')
  expect(screen.getByRole('tab', { name: 'Juego' })).toBeDisabled()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save panel' })).toBeEnabled())
  fireEvent.click(screen.getByRole('button', { name: 'Save panel' }))
  await waitFor(() => expect(progress?.confirmedSections).toEqual(['appearance', 'client', 'form', 'configuration']))
})

it('blocks closing a resumed setup while the server progress is still loading', () => {
  vi.mocked(api.get).mockImplementation(() => new Promise(() => {}))
  const { close } = mount(false, true)
  expect(screen.getByRole('button', { name: 'Cerrar configuración' })).toBeDisabled()
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  expect(close).not.toHaveBeenCalled()
})

it('asks for confirmation before pausing, archiving and deleting the event', async () => {
  const { close } = mount()
  await waitFor(() => expect(progress?.confirmedSections).toEqual(['appearance']))
  vi.mocked(api.put).mockClear()
  vi.mocked(api.post).mockResolvedValueOnce({ game: { gameId: 'NEW', isActive: false, lifecycleState: 'inactive' } })
  vi.mocked(api.post).mockResolvedValueOnce({ gameId: 'NEW', message: 'Game archived successfully' })
  vi.mocked(api.delete).mockResolvedValueOnce({ gameId: 'NEW', message: 'Game permanently deleted successfully' })
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar configuración' }))
  const warning = screen.getByRole('alertdialog', { name: '¿Eliminar Event?' })
  expect(warning).toHaveAttribute('aria-modal', 'true')
  expect(warning).toHaveAccessibleDescription(/La partida se pausará/)
  expect(warning.parentElement).toHaveClass('fixed', 'inset-0', 'backdrop-blur-sm')
  expect(screen.getByRole('tab', { name: 'Home' }).closest('[data-setup-background]')).toHaveAttribute('inert')
  expect(screen.getByRole('button', { name: 'No' })).toHaveFocus()
  expect(api.put).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Sí, eliminar' }))
  expect(await screen.findByText('/admin/games')).toBeInTheDocument()
  expect(close).toHaveBeenCalled()
  expect(api.post).toHaveBeenCalledWith('/v2/events/NEW/close', { gameId: 'NEW' })
  expect(api.post).toHaveBeenNthCalledWith(2, '/v2/events/NEW/archive', { gameId: 'NEW' })
  expect(api.delete).toHaveBeenNthCalledWith(1, '/v2/events/NEW', { permanent: true, confirmation: 'Event' })
})

it('does not archive or delete when closure is only accepted', async () => {
  const { close } = mount()
  await waitFor(() => expect(progress?.confirmedSections).toEqual(['appearance']))
  vi.mocked(api.post).mockResolvedValueOnce({
    status: 'pending', operationId: 'job', game: { gameId: 'NEW', isActive: false, lifecycleState: 'closing' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar configuración' }))
  fireEvent.click(screen.getByRole('button', { name: 'Sí, eliminar' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('No se confirmó el borrado')
  expect(api.post).toHaveBeenCalledTimes(1)
  expect(api.delete).not.toHaveBeenCalled()
  expect(close).not.toHaveBeenCalled()
})

it('cancels deletion without changing the event', async () => {
  mount()
  await waitFor(() => expect(progress?.confirmedSections).toEqual(['appearance']))
  vi.mocked(api.put).mockClear()
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar configuración' }))
  fireEvent.click(screen.getByRole('button', { name: 'No' }))
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  expect(screen.getByRole('tab', { name: 'Home' }).closest('[data-setup-background]')).not.toHaveAttribute('inert')
  expect(api.put).not.toHaveBeenCalled()
  expect(api.delete).not.toHaveBeenCalled()
  expect(screen.getByRole('tab', { name: 'Home' })).toHaveAttribute('aria-selected', 'true')
})

it('opens deletion confirmation from the backdrop and cancels with Escape', async () => {
  const { close } = mount()
  await waitFor(() => expect(progress?.confirmedSections).toEqual(['appearance']))
  const dialog = screen.getByRole('dialog')
  fireEvent.click(dialog.parentElement!)
  expect(screen.getByRole('alertdialog', { name: '¿Eliminar Event?' })).toBeInTheDocument()
  fireEvent.keyDown(dialog, { key: 'Escape' })
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  expect(close).not.toHaveBeenCalled()
  expect(api.delete).not.toHaveBeenCalled()
})

it('reports an uncertain deletion without pretending the event was deleted', async () => {
  const { close } = mount()
  await waitFor(() => expect(progress?.confirmedSections).toEqual(['appearance']))
  vi.mocked(api.post).mockResolvedValueOnce({ game: { gameId: 'NEW', isActive: false, lifecycleState: 'inactive' } })
  vi.mocked(api.post).mockResolvedValueOnce({ gameId: 'NEW', message: 'Game archived successfully' })
  vi.mocked(api.delete).mockRejectedValueOnce(new Error('Pending delivery'))
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar configuración' }))
  fireEvent.click(screen.getByRole('button', { name: 'Sí, eliminar' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('No se confirmó el borrado')
  expect(close).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Jugar' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Volver a partidas' }))
  expect(screen.getByText('/admin/games')).toBeInTheDocument()
})

it('invalidates an already confirmed panel on edit and confirms it after saving', async () => {
  progress!.confirmedSections = ['appearance', 'client']
  mount()
  await waitFor(() => expect(progress?.confirmedSections).toContain('form'))
  fireEvent.click(screen.getByRole('tab', { name: /Home/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Edit panel' }))
  await waitFor(() => expect(progress?.confirmedSections).not.toContain('appearance'))
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
  expect(screen.getByRole('tab', { name: 'Home' }).textContent).toBe('Home')
  expect(screen.getByRole('tab', { name: 'Registro' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Save panel' }))
  await waitFor(() => expect(progress?.confirmedSections).toEqual(['appearance', 'client', 'form']))
  expect(screen.getByRole('tab', { name: 'Registro' })).toBeEnabled()
})

it('blocks review on load failures and recovers failed writes by reloading server progress', async () => {
  failWrite = true
  mount()
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo confirmar el panel')
  expect(screen.getByRole('tab', { name: 'Registro' })).toBeDisabled()
  failWrite = false
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Recargar progreso' })) })
  await waitFor(() => expect(progress?.confirmedSections).toEqual(['appearance']))
})

it('does not unlock the next panel until its current panel loads successfully', async () => {
  panelState.initiallyReady = false
  mount()
  await screen.findByRole('tab', { name: 'Home' })
  expect(screen.getByRole('tab', { name: 'Registro' })).toBeDisabled()
  expect(progress?.confirmedSections).toEqual([])
  fireEvent.click(screen.getByRole('button', { name: 'Finish panel load' }))
  await waitFor(() => expect(progress?.confirmedSections).toEqual(['appearance']))
  expect(screen.getByRole('tab', { name: 'Registro' })).toBeEnabled()
})

it('allows confirming plan-limited panels without buying a plan or running a raffle', async () => {
  user.plan = 'free'
  progress!.confirmedSections = SETUP_REVIEW_SECTIONS.filter(id => id !== 'prizes')
  mount()
  expect(await screen.findByText('Disponible en el plan Event 24h.')).toBeInTheDocument()
  await waitFor(() => expect(progress?.confirmedSections).toHaveLength(7))
})

it('leaves legacy events exempt, opens in Home and allows closing normally', async () => {
  progress = undefined
  const { close } = mount()
  await screen.findByRole('tab', { name: 'Home' })
  expect(screen.getByRole('tab', { name: 'Home' })).toHaveAttribute('aria-selected', 'true')
  expect(screen.queryByRole('button', { name: 'Continuar' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar configuración' }))
  expect(close).toHaveBeenCalledWith(false)
})
