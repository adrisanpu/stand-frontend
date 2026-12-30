import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '../../api/api'
import { getGameForm, saveGameForm } from '../../api/gameForms'
import { uploadLibraryImage, uploadLogo } from '../../api/userMedia'
import { formDraft, validateFormDraft, type GameFormResponse } from '../formConfig'
import GameFormSettings from './GameFormSettings'
import { initialHomeCanvas } from '../home/canvasModel'
import { validateEventLogo } from './eventLogo'

vi.mock('../../api/api', () => ({ api: { get: vi.fn(), put: vi.fn(), post: vi.fn() } }))
vi.mock('./eventLogo', () => ({ validateEventLogo: vi.fn().mockResolvedValue(undefined) }))
const user = vi.hoisted(() => ({ plan: 'event' }))
vi.mock('../../auth/useCurrentUser', () => ({ useCurrentUser: () => user }))
vi.mock('../widgets/QRCode', () => ({ default: ({ data }: { data: string }) => <span data-testid="qr">{data}</span> }))
let snapshot: GameFormResponse
beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  user.plan = 'event'
  snapshot = {
    ok: true, gameId: 'EVENT', gameType: 'T1MER', revision: 'r1', readOnly: false, locked: false,
    joinUrl: 'https://playstand.app/play/EVENT', logoUrl: null, bannerUrl: null,
    formConfig: { registrationTitle: 'Join us', registrationDescription: '', quizTitle: 'Tell us',
      quizDescription: '', appearance: null, logoKey: null, bannerKey: null, quizMoment: 'disabled' },
    participantFields: { email: { required: true }, phone: { enabled: false, required: false } },
    questions: [],
  }
  vi.mocked(api.get).mockImplementation(async path => {
    if (path.endsWith('/home')) return {
      ok: true, gameId: 'EVENT', gameType: 'T1MER', readOnly: false, homeRevision: 'home-one',
      homeCanvas: initialHomeCanvas(true, true), homeBackgroundUrls: { landscape: null, portrait: null },
    }
    if (path === '/v2/user/media') return { ok: true, logo: { items: [
      { id: 'image', key: 'users/owner/logos/image.png', name: 'Saved image', url: 'https://image.test/signed.png' },
    ], selectedId: null, selected: null } }
    return structuredClone(snapshot)
  })
  vi.mocked(api.put).mockImplementation(async (_path, body) => {
    const request = body as { form: ReturnType<typeof formDraft> }
    snapshot = { ...snapshot, ...request.form, revision: 'r2' }
    return structuredClone(snapshot)
  })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
async function mount() {
  const dirty = vi.fn()
  const busy = vi.fn()
  render(<GameFormSettings gameId="EVENT" onDirtyChange={dirty} onBusyChange={busy} />)
  await screen.findByLabelText('Subir logo')
  return { dirty, busy }
}

it('loads the selected event and saves keys and expected revision, not signed URLs', async () => {
  const { dirty } = await mount()
  expect(api.get).toHaveBeenCalledWith('/v2/events/EVENT/form')
  fireEvent.click(screen.getByRole('checkbox', { name: 'Dirección (opcional)' }))
  fireEvent.click(screen.getByRole('button', { name: 'Guardar formulario' }))
  expect(await screen.findByText('Formulario guardado y confirmado.')).toBeInTheDocument()
  expect(api.put).toHaveBeenCalledWith('/v2/events/EVENT/form', { gameId: 'EVENT', form: {
    ...formDraft(snapshot), expectedRevision: 'r1',
  } })
  expect(JSON.stringify(vi.mocked(api.put).mock.calls)).not.toContain('signed.png')
  expect(dirty).toHaveBeenLastCalledWith(false)
  expect(screen.getByTestId('qr')).toHaveTextContent('/play/EVENT')
})

it('saves the default language from registration settings and previews it', async () => {
  const onSectionDirtyChange = vi.fn()
  render(<GameFormSettings gameId="EVENT" section="registration" onSectionDirtyChange={onSectionDirtyChange} />)
  const language = await screen.findByRole('combobox', { name: 'Idioma del participante' })
  expect(language).toHaveValue('es')
  fireEvent.change(language, { target: { value: 'en' } })
  expect(screen.queryByRole('combobox', { name: 'Language' })).not.toBeInTheDocument()
  expect(onSectionDirtyChange).toHaveBeenCalledWith('registration', true)
  fireEvent.click(screen.getByRole('button', { name: 'Guardar formulario' }))
  await screen.findByText('Formulario guardado y confirmado.')
  expect(snapshot.formConfig.defaultLanguage).toBe('en')
})

it('shows registration changes beside reload and clears the indicator after saving', async () => {
  render(<GameFormSettings gameId="EVENT" section="registration" />)
  await screen.findByRole('checkbox', { name: 'Dirección (opcional)' })
  expect(screen.queryByText('Sin guardar')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Dirección (opcional)' }))
  const reload = screen.getByRole('button', { name: 'Recargar formulario' })
  expect(reload.previousElementSibling).toHaveTextContent('Sin guardar')
  fireEvent.click(screen.getByRole('button', { name: 'Guardar formulario' }))
  await screen.findByText('Formulario guardado y confirmado.')
  expect(screen.queryByText('Sin guardar')).not.toBeInTheDocument()
})

it('places registration fields after the event logo', async () => {
  render(<GameFormSettings gameId="EVENT" section="registration" />)
  const logo = await screen.findByRole('group', { name: 'Logo de la partida' })
  const fields = screen.getByRole('group', { name: 'Campos de registro' })
  expect(logo.compareDocumentPosition(fields) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)
  expect(screen.getByRole('combobox', { name: 'Idioma del participante' })).toBeInTheDocument()
})

it('omits event color pickers from registration settings', async () => {
  render(<GameFormSettings gameId="EVENT" section="registration" />)
  await screen.findByLabelText('Subir logo')
  expect(screen.queryByText('Colores de la partida')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Color primario de la partida')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Color de acento de la partida')).not.toBeInTheDocument()
})

it('shows the selected question in the questionnaire preview', async () => {
  snapshot.formConfig.quizMoment = 'after_registration'
  snapshot.questions = [
    { id: 'q1', text: 'Primera pregunta', options: [{ title: 'A1', payload: 'EVENT_q1_a' }, { title: 'B1', payload: 'EVENT_q1_b' }] },
    { id: 'q2', text: 'Segunda pregunta', options: [{ title: 'A2', payload: 'EVENT_q2_a' }, { title: 'B2', payload: 'EVENT_q2_b' }] },
  ]
  render(<GameFormSettings gameId="EVENT" section="questionnaire" />)
  const preview = await screen.findByRole('region', { name: 'Vista previa' })
  expect(preview).toHaveTextContent('Primera pregunta')
  fireEvent.click(screen.getByRole('button', { name: /2\.\s*Segunda pregunta/i }))
  expect(preview).toHaveTextContent('Segunda pregunta')
  expect(preview).not.toHaveTextContent('Primera pregunta')
})

it('retains the saved shared logo and allows removing it without a library', async () => {
  snapshot.formConfig.logoKey = 'users/owner/logos/image.png'
  snapshot.logoUrl = 'https://image.test/signed.png'
  const sectionDirty = vi.fn()
  const { rerender } = render(<GameFormSettings gameId="EVENT" section="registration" onSectionDirtyChange={sectionDirty} />)
  await screen.findByLabelText('Subir logo')
  expect(screen.queryByRole('button', { name: 'Abrir biblioteca de logos' })).not.toBeInTheDocument()
  expect(api.get).not.toHaveBeenCalledWith('/v2/user/media')
  const preview = screen.getByRole('region', { name: 'Vista previa' })
  expect(preview.querySelector('img')).toHaveAttribute('src', 'https://image.test/signed.png')
  fireEvent.click(screen.getByRole('button', { name: 'Quitar logo' }))
  expect(sectionDirty).toHaveBeenCalledWith('registration', true)
  expect(api.put).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Guardar formulario' }))
  await screen.findByText('Formulario guardado y confirmado.')
  expect(snapshot.formConfig.logoKey).toBeNull()
  rerender(<GameFormSettings gameId="EVENT" section="questionnaire" onSectionDirtyChange={sectionDirty} />)
  expect(screen.queryByLabelText('Subir logo')).not.toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Vista previa' }).querySelector('img[src="https://image.test/signed.png"]')).toBeNull()
  expect(screen.getByRole('button', { name: 'Guardar cuestionario' })).toBeDisabled()
})

it('uploads a form logo without selecting the account logo and previews it locally before saving', async () => {
  const file = new File(['image'], 'logo.png', { type: 'image/png' })
  const meta = { id: 'image', key: 'users/owner/logos/image.png', kind: 'logo' as const,
    name: 'Logo', fileName: file.name, sizeBytes: file.size, contentType: file.type }
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }))
  vi.mocked(api.post).mockImplementation(async path => path.includes('upload-url')
    ? { ok: true, uploadUrls: [{ id: 'image', url: 'https://upload.test', fields: { key: meta.key }, meta }] } : { ok: true })
  await mount()
  fireEvent.change(screen.getByLabelText('Subir logo'), { target: { files: [file] } })
  await waitFor(() => expect(screen.getByRole('button', { name: 'Quitar logo' })).toBeEnabled())
  expect(screen.getByRole('tabpanel', { name: 'Registro' }).querySelector('img')).toHaveAttribute('src', 'https://image.test/signed.png')
  expect(api.post).toHaveBeenCalledWith('/v2/user/media', { items: [meta] })
  expect(api.put).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Guardar formulario' }))
  await screen.findByText('Formulario guardado y confirmado.')
  expect(snapshot.formConfig.logoKey).toBe(meta.key)
  expect(api.put).toHaveBeenCalledTimes(1)
  expect(vi.mocked(api.put).mock.calls[0][0]).toBe('/v2/events/EVENT/form')
})

it('rejects an undersized event logo before uploading it', async () => {
  vi.mocked(validateEventLogo).mockRejectedValueOnce(new Error('dimensions'))
  await mount()
  fireEvent.change(screen.getByLabelText('Subir logo'), {
    target: { files: [new File(['image'], 'small.png', { type: 'image/png' })] },
  })
  expect(await screen.findByRole('alert')).toHaveTextContent('al menos 960 píxeles')
  expect(api.post).not.toHaveBeenCalled()
  expect(screen.queryByRole('button', { name: 'Quitar logo' })).not.toBeInTheDocument()
})

it('keeps the existing form logo on library or upload failures', async () => {
  snapshot.formConfig.logoKey = 'users/owner/logos/old.png'
  snapshot.logoUrl = 'https://image.test/old.png'
  await mount()
  const originalGet = vi.mocked(api.get).getMockImplementation()!
  vi.mocked(api.get).mockImplementation(path => path === '/v2/user/media'
    ? Promise.reject(new Error('Library unavailable')) : originalGet(path))
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }))
  const meta = { id: 'new', key: 'users/owner/logos/new.png', kind: 'logo' as const,
    name: 'Logo', fileName: 'logo.png', sizeBytes: 5, contentType: 'image/png' }
  vi.mocked(api.post).mockImplementation(async path => path.includes('upload-url')
    ? { ok: true, uploadUrls: [{ id: 'new', url: 'https://upload.test', fields: { key: meta.key }, meta }] } : { ok: true })
  fireEvent.change(screen.getByLabelText('Subir logo'), {
    target: { files: [new File(['image'], 'logo.png', { type: 'image/png' })] },
  })
  expect(await screen.findByRole('alert')).toHaveTextContent('Library unavailable')
  expect(screen.getByRole('button', { name: 'Quitar logo' })).toBeInTheDocument()
  expect(screen.getByRole('tabpanel', { name: 'Registro' }).querySelector('img')).toHaveAttribute('src', snapshot.logoUrl)
  fireEvent.change(screen.getByLabelText('Subir logo'), {
    target: { files: [new File([''], 'empty.png', { type: 'image/png' })] },
  })
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('entre 1 byte y 5 MB'))
  expect(api.put).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Quitar logo' })).toBeInTheDocument()
})

it('previews the same two-step registration and optional fields that are saved for Play', async () => {
  await mount()
  const preview = within(screen.getByRole('tabpanel', { name: 'Registro' }))
  expect(preview.getByLabelText('Email *')).toBeRequired()
  expect(preview.queryByRole('progressbar')).not.toBeInTheDocument()
  expect(preview.queryByLabelText('Nombre completo *')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Empresa (opcional)' }))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Sexo (opcional)' }))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Teléfono' }))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Teléfono obligatorio' }))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Empresa obligatorio' }))
  expect(screen.getByRole('checkbox', { name: 'Fecha de nacimiento (opcional)' })).toBeInTheDocument()
  expect(screen.queryByRole('checkbox', { name: 'Cargo (opcional)' })).not.toBeInTheDocument()
  fireEvent.change(preview.getByLabelText('Email *'), { target: { value: 'a@example.com' } })
  fireEvent.click(preview.getByRole('button', { name: 'Continuar' }))
  expect(preview.getByLabelText('Nombre completo *')).toBeRequired()
  expect(preview.getByLabelText('Teléfono *')).toBeRequired()
  expect(preview.getByLabelText('Empresa *')).toBeRequired()
  expect(preview.getByRole('combobox', { name: 'Sexo (opcional)' })).toHaveValue('')
  expect(preview.getByRole('option', { name: 'Masculino' })).toHaveValue('male')
  expect(preview.getByRole('option', { name: 'Femenino' })).toHaveValue('female')
  expect(preview.queryByLabelText('Cargo (opcional)')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Guardar formulario' }))
  await screen.findByText('Formulario guardado y confirmado.')
  expect(snapshot.participantFields).toMatchObject({
    email: { required: true }, phone: { enabled: true, required: true }, company: { enabled: true, required: true }, sex: { enabled: true, required: false },
  })
  expect(snapshot.participantFields.jobTitle).toEqual({ enabled: false })
})

it('presents field cards with types, mandatory badges and independently labelled controls', async () => {
  await mount()
  const fields = screen.getByRole('group', { name: 'Campos de registro' })
  expect(within(fields).queryByRole('table')).not.toBeInTheDocument()
  const email = within(fields).getByRole('checkbox', { name: 'Email (obligatorio)' })
  expect(email).toBeChecked()
  expect(email).toBeDisabled()
  expect(email.parentElement?.parentElement).toHaveTextContent('Tipo: Email')
  expect(email.parentElement?.parentElement).toHaveTextContent('Obligatorio')
  const address = within(fields).getByRole('checkbox', { name: 'Dirección (opcional)' })
  expect(address.parentElement?.parentElement).toHaveTextContent('Tipo: Texto')
  expect(within(fields).getByRole('checkbox', { name: 'Dirección obligatorio' })).toBeDisabled()
  fireEvent.click(address)
  expect(within(fields).getByRole('checkbox', { name: 'Dirección obligatorio' })).toBeEnabled()
  const photo = within(fields).getByRole('checkbox', { name: 'Foto de perfil (opcional)' })
  expect(photo.parentElement?.parentElement).toHaveTextContent('Tipo: Imagen')
  expect(within(fields).queryByRole('checkbox', { name: 'Foto de perfil obligatorio' })).not.toBeInTheDocument()
})

it('does not confirm a save when the server does not preserve required fields', async () => {
  const draft = formDraft(snapshot)
  draft.participantFields.address = { enabled: true, required: true }
  vi.mocked(api.put).mockResolvedValueOnce(structuredClone(snapshot))
  await expect(saveGameForm('EVENT', draft, 'r1')).rejects.toThrow('Participant fields were not confirmed')
})

it('clears the required flag when an optional field is disabled', async () => {
  await mount()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Dirección (opcional)' }).closest('label')!)
  fireEvent.click(screen.getByRole('checkbox', { name: 'Dirección obligatorio' }).closest('label')!)
  expect(screen.getByRole('checkbox', { name: 'Dirección obligatorio' })).toBeChecked()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Dirección' }).closest('label')!)
  expect(screen.getByRole('checkbox', { name: 'Dirección obligatorio' })).not.toBeChecked()
  expect(screen.getByRole('checkbox', { name: 'Dirección obligatorio' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Guardar formulario' })).toBeDisabled()
})

it('locks the mandatory phone for a club integration', async () => {
  snapshot.loyalty = { clubName: 'Club', termsUrl: 'https://club.test/terms', privacyUrl: 'https://club.test/privacy', consentVersion: '1' }
  snapshot.participantFields.phone = { enabled: true, required: true }
  await mount()
  expect(screen.getByRole('checkbox', { name: 'Teléfono' })).toBeChecked()
  expect(screen.getByRole('checkbox', { name: 'Teléfono' })).toBeDisabled()
  expect(screen.getByRole('checkbox', { name: 'Teléfono obligatorio' })).toBeChecked()
  expect(screen.getByRole('checkbox', { name: 'Teléfono obligatorio' })).toBeDisabled()
  expect(screen.getByText('El teléfono es obligatorio para la integración con el club.')).toBeInTheDocument()
})

it('locks the mandatory phone when prize email is enabled', async () => {
  snapshot.phoneRequiredBy = 'prizeEmail'
  snapshot.participantFields.phone = { enabled: true, required: true }
  await mount()
  expect(screen.getByRole('checkbox', { name: 'Teléfono' })).toBeChecked()
  expect(screen.getByRole('checkbox', { name: 'Teléfono' })).toBeDisabled()
  expect(screen.getByRole('checkbox', { name: 'Teléfono obligatorio' })).toBeDisabled()
  expect(screen.getByText('El teléfono es obligatorio para enviar los premios por email.')).toBeInTheDocument()
})

it('saves the optional profile photo setting, disabled by default', async () => {
  await mount()
  const toggle = screen.getByRole('checkbox', { name: 'Foto de perfil (opcional)' })
  expect(toggle).not.toBeChecked()
  fireEvent.click(toggle)
  fireEvent.click(screen.getByRole('button', { name: 'Guardar formulario' }))
  await screen.findByText('Formulario guardado y confirmado.')
  expect(snapshot.participantFields).toMatchObject({ profilePhoto: { enabled: true } })
})

it('places the participation QR above the registration preview', async () => {
  render(<GameFormSettings gameId="EVENT" section="registration" />)
  const preview = await screen.findByRole('region', { name: 'Vista previa' })
  const aside = screen.getByRole('complementary', { name: 'Vista previa del formulario' })
  const grid = aside.parentElement!
  expect(grid).toHaveClass('grid', 'lg:grid-cols-2')
  expect(grid).not.toHaveClass('items-start')
  expect(aside).toHaveClass('flex', 'flex-col')
  const qr = screen.getByTestId('qr')
  expect(aside).toContainElement(qr)
  expect(preview.compareDocumentPosition(qr) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
  expect(aside).toHaveClass('lg:h-full', 'lg:overflow-hidden')
  expect(preview).toHaveClass('flex-1', 'overflow-y-auto')
})

it('does not show the participation QR above the questionnaire preview', async () => {
  render(<GameFormSettings gameId="EVENT" section="questionnaire" />)
  await screen.findByRole('region', { name: 'Vista previa' })
  expect(screen.queryByTestId('qr')).not.toBeInTheDocument()
})

it('keeps unsaved changes on failure and requires explicit reload before retry', async () => {
  await mount()
  vi.mocked(api.put).mockRejectedValue(new Error('FormChanged'))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Dirección (opcional)' }))
  fireEvent.click(screen.getByRole('button', { name: 'Guardar formulario' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('FormChanged')
  expect(screen.getByRole('checkbox', { name: 'Dirección (opcional)' })).toBeChecked()
  expect(screen.getByRole('button', { name: 'Guardar formulario' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Recargar formulario' }))
  expect(screen.getByRole('alertdialog')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Seguir editando' }))
  expect(screen.getByRole('checkbox', { name: 'Dirección (opcional)' })).toBeChecked()
  fireEvent.click(screen.getByRole('button', { name: 'Recargar formulario' }))
  fireEvent.click(screen.getByRole('button', { name: 'Sí, restaurar' }))
  await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Dirección (opcional)' })).not.toBeChecked())
})

it('allows disabling and restoring the original timing after answers while keeping questions locked', async () => {
  snapshot.locked = true
  snapshot.formConfig.quizMoment = 'after_registration'
  snapshot.questions = [{ id: 'q1', text: 'Choose', options: [{ title: 'One', payload: 'EVENT_q1_a' }] }]
  await mount()
  expect(screen.getByLabelText('Momento del cuestionario')).toBeEnabled()
  expect(screen.getByRole('option', { name: 'Antes de recoger un premio' })).toBeDisabled()
  expect(screen.getByLabelText('Texto de la pregunta 1')).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Añadir pregunta' })).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Momento del cuestionario'), { target: { value: 'disabled' } })
  snapshot.quizPreviousMoment = 'after_registration'
  fireEvent.click(screen.getByRole('button', { name: 'Guardar formulario' }))
  await screen.findByText('Formulario guardado y confirmado.')
  expect(snapshot.questions[0].text).toBe('Choose')
  expect(snapshot.formConfig.quizMoment).toBe('disabled')
  expect(screen.getByRole('option', { name: 'Después del registro' })).toBeEnabled()
  expect(screen.getByRole('option', { name: 'Antes de recoger un premio' })).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Momento del cuestionario'), { target: { value: 'after_registration' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar formulario' }))
  await waitFor(() => expect(snapshot.formConfig.quizMoment).toBe('after_registration'))
  expect(screen.getByLabelText('Texto de la pregunta 1')).toBeDisabled()
})

it('allows a free account to disable an existing questionnaire but not reactivate it', async () => {
  user.plan = 'free'
  snapshot.formConfig.quizMoment = 'after_registration'
  snapshot.questions = [{ id: 'q1', text: 'Choose', options: [{ title: 'One', payload: 'EVENT_q1_a' }] }]
  await mount()
  expect(screen.getByLabelText('Momento del cuestionario')).toBeEnabled()
  expect(screen.getByRole('option', { name: 'Antes de recoger un premio' })).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Momento del cuestionario'), { target: { value: 'disabled' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar formulario' }))
  await screen.findByText('Formulario guardado y confirmado.')
  expect(snapshot.formConfig.quizMoment).toBe('disabled')
  expect(screen.getByLabelText('Momento del cuestionario')).toBeDisabled()
})

it('enforces plan and read-only constraints', async () => {
  snapshot.gameType = 'STACK'
  await mount()
  for (const name of ['Email', 'Nombre completo']) {
    const field = screen.getByRole('checkbox', { name: `${name} (obligatorio)` })
    expect(field).toBeChecked()
    expect(field).toBeDisabled()
  }
  expect(screen.getByRole('checkbox', { name: 'Teléfono' })).not.toBeChecked()
  expect(screen.getByRole('checkbox', { name: 'Teléfono obligatorio' })).toBeDisabled()
  expect(screen.queryByText(/Primer paso:/)).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Solicitar teléfono')).not.toBeInTheDocument()
  expect(screen.getByRole('checkbox', { name: 'Dirección (opcional)' })).not.toBeChecked()
  cleanup()
  user.plan = 'free'
  await mount()
  expect(screen.getByRole('checkbox', { name: 'Dirección (opcional)' })).not.toBeDisabled()
  expect(screen.getByLabelText('Momento del cuestionario')).toBeDisabled()
  expect(screen.getByLabelText('Subir logo')).toBeDisabled()
  expect(screen.queryByRole('button', { name: 'Exportar respuestas' })).not.toBeInTheDocument()
  cleanup()
  user.plan = 'event'
  snapshot.readOnly = true
  await mount()
  expect(screen.getByRole('checkbox', { name: 'Dirección (opcional)' })).toBeDisabled()
})

it('previews radio answers locally without writes and rejects unavailable after-game timing', async () => {
  snapshot.gameType = 'IMPOSTOR'
  snapshot.questions = [{ id: 'q1', text: 'Choose', options: [
    { title: 'One', payload: 'EVENT_q1_a' }, { title: 'Two', payload: 'EVENT_q1_b' },
  ] }]
  await mount()
  expect(screen.getByRole('option', { name: 'Después del juego' })).toBeDisabled()
  fireEvent.click(screen.getByRole('tab', { name: 'Cuestionario' }))
  fireEvent.click(screen.getByRole('radio', { name: 'One' }))
  fireEvent.click(screen.getByRole('radio', { name: 'Two' }))
  expect(screen.getByRole('radio', { name: 'One' })).not.toBeChecked()
  expect(screen.getByRole('radio', { name: 'Two' })).toBeChecked()
  expect(api.put).not.toHaveBeenCalled()
  expect(api.post).not.toHaveBeenCalled()
})

it('adds manual questions and saves canonical question IDs explicitly', async () => {
  await mount()
  expect(screen.queryByText('Generar borrador con IA')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Añadir pregunta' }))
  fireEvent.change(screen.getByLabelText('Texto de la pregunta 1'), { target: { value: 'Manual question' } })
  fireEvent.change(screen.getByLabelText('Opción 1.1'), { target: { value: 'One' } })
  fireEvent.change(screen.getByLabelText('Opción 1.2'), { target: { value: 'Two' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar formulario' }))
  await screen.findByText('Formulario guardado y confirmado.')
  expect(snapshot.questions[0].id).toBe('q1')
  expect(snapshot.questions[0].options[0].payload).toBe('EVENT_q1_a')
  expect(api.post).not.toHaveBeenCalled()
})

it('edits one question at a time and preserves drafts when switching or deleting', async () => {
  await mount()
  fireEvent.click(screen.getByRole('button', { name: 'Añadir pregunta' }))
  fireEvent.change(screen.getByLabelText('Texto de la pregunta 1'), { target: { value: 'First question' } })
  fireEvent.click(screen.getByRole('button', { name: 'Añadir pregunta' }))
  expect(screen.queryByLabelText('Texto de la pregunta 1')).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Texto de la pregunta 2'), { target: { value: 'Second question' } })
  fireEvent.click(screen.getByRole('button', { name: '1. First question' }))
  expect(screen.getByLabelText('Texto de la pregunta 1')).toHaveValue('First question')
  expect(screen.queryByLabelText('Texto de la pregunta 2')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar pregunta 1' }))
  expect(screen.getByLabelText('Texto de la pregunta 1')).toHaveValue('Second question')
  expect(screen.getByRole('button', { name: '1. Second question' })).toHaveAttribute('aria-pressed', 'true')
})

it('rejects invalid questions and malformed/unconfirmed API responses', async () => {
  expect(validateFormDraft(formDraft(snapshot))).toBeNull()
  snapshot.formConfig.quizMoment = 'prize'
  expect(validateFormDraft(formDraft(snapshot))).toContain('Añade una pregunta')
  snapshot.questions = Array.from({ length: 51 }, (_, index) => ({ id: `q${index}`, text: 'Question', options: [] }))
  expect(validateFormDraft(formDraft(snapshot))).toContain('50 preguntas')
  vi.mocked(api.get).mockResolvedValue({ ok: true, gameId: 'EVENT' })
  await expect(getGameForm('EVENT')).rejects.toThrow('Invalid game form response')
  snapshot.questions = []
  snapshot.formConfig.quizMoment = 'disabled'
  vi.mocked(api.put).mockResolvedValue({ ...snapshot, gameId: 'OTHER' })
  await expect(saveGameForm('EVENT', formDraft(snapshot), 'r1')).rejects.toThrow('Invalid game form response')
})

it('retains unchanged legacy options for presentation saves', async () => {
  snapshot.locked = true
  snapshot.questions = [{ id: 'legacy-id', text: 'Legacy', options: ['A', 'B', 'C', 'D'].map(title => ({ title, payload: title })) }]
  const previous = structuredClone(snapshot.questions)
  expect(validateFormDraft(formDraft(snapshot))).toBeNull()
  expect(validateFormDraft(formDraft(snapshot), previous)).toBeNull()
  await mount()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Dirección (opcional)' }))
  fireEvent.click(screen.getByRole('button', { name: 'Guardar formulario' }))
  await screen.findByText('Formulario guardado y confirmado.')
  expect(snapshot.questions).toEqual(previous)
})


it('registers library uploads without selecting a global logo and preserves legacy upload selection', async () => {
  const file = new File(['image'], 'logo.png', { type: 'image/png' })
  const meta = { id: 'image', key: 'users/owner/logos/image.png', kind: 'logo' as const,
    name: 'Logo', fileName: file.name, sizeBytes: file.size, contentType: file.type }
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }))
  vi.mocked(api.post).mockImplementation(async path => path.includes('upload-url')
    ? { ok: true, uploadUrls: [{ id: 'image', url: 'https://upload.test', fields: { key: meta.key }, meta }] } : { ok: true })
  expect(await uploadLibraryImage(file)).toEqual(meta)
  expect(api.put).not.toHaveBeenCalled()
  expect(api.post).toHaveBeenCalledWith('/v2/user/media', { items: [meta] })
  await uploadLogo(file)
  expect(api.put).toHaveBeenCalledWith('/v2/user/media', { kind: 'logo', mediaId: 'image' })
})

it('retains and saves both tab drafts with the same revision and shared appearance', async () => {
  snapshot.formConfig.appearance = { themeMode: 'light', colors: { primary: '#123456', accent: '#654321' } }
  const { rerender } = render(<GameFormSettings gameId="EVENT" section="appearance" />)
  await screen.findByRole('button', { name: 'Añadir Texto' })
  expect(screen.queryByLabelText('Vista previa del formulario')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Vista previa del home')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Título del registro')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Descripción del registro')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Momento del cuestionario')).not.toBeInTheDocument()
  expect(screen.queryByText('Aspecto de la partida')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Color principal')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Guardar aspecto' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Recargar formulario' })).not.toBeInTheDocument()
  expect(screen.queryByRole('tab', { name: 'Home' })).not.toBeInTheDocument()
  expect(api.get).toHaveBeenCalledTimes(2)
  expect(api.get).toHaveBeenCalledWith('/v2/events/EVENT/form')
  expect(api.get).toHaveBeenCalledWith('/v2/events/EVENT/home')
  expect(api.get).not.toHaveBeenCalledWith('/v2/user/media')
  expect(api.put).not.toHaveBeenCalled()
  expect(api.post).not.toHaveBeenCalled()
  rerender(<GameFormSettings gameId="EVENT" section="registration" />)
  expect(screen.queryByLabelText('Título del registro')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Descripción del registro')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Dirección (opcional)' }))
  expect(screen.queryByLabelText('Color principal')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Exportar respuestas' })).not.toBeInTheDocument()
  rerender(<GameFormSettings gameId="EVENT" section="questionnaire" />)
  expect(screen.queryByLabelText('Título del cuestionario')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Descripción del cuestionario')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Color principal')).not.toBeInTheDocument()
  const phone = within(screen.getByRole('region', { name: 'Vista previa' })).getByRole('group', { name: 'Vista en el móvil del participante' })
  expect(phone).toHaveStyle('--color-primary: #9CA3AF')
  expect(phone).toHaveAttribute('data-participant-theme', 'light')
  expect(phone.querySelector('.play-shell .play-card')).not.toBeNull()
  expect(document.documentElement.style.getPropertyValue('--color-primary')).not.toBe('#123456')
  expect(screen.getByRole('button', { name: 'Guardar cuestionario' })).toBeDisabled()
  expect(api.put).not.toHaveBeenCalled()
  rerender(<GameFormSettings gameId="EVENT" section="registration" />)
  fireEvent.click(screen.getByRole('button', { name: 'Guardar formulario' }))
  await screen.findByText('Formulario guardado y confirmado.')
  expect(api.put).toHaveBeenCalledWith('/v2/events/EVENT/form', { gameId: 'EVENT', form: expect.objectContaining({
    expectedRevision: 'r1',
    participantFields: expect.objectContaining({ address: expect.objectContaining({ enabled: true }) }),
    formConfig: expect.objectContaining({ registrationTitle: 'Join us', quizTitle: 'Tell us',
      appearance: expect.objectContaining({ colors: expect.objectContaining({ primary: '#123456' }) }) }),
  }) })
  rerender(<GameFormSettings gameId="EVENT" section="registration" />)
  expect(screen.queryByLabelText('Título del registro')).not.toBeInTheDocument()
  expect(screen.getByRole('checkbox', { name: 'Dirección (opcional)' })).toBeChecked()
  expect(screen.getByRole('button', { name: 'Guardar formulario' })).toBeDisabled()
})

it('saves client and registration together while retaining the questionnaire draft', async () => {
  const { rerender } = render(<GameFormSettings gameId="EVENT" section="registration" />)
  fireEvent.change(await screen.findByRole('combobox', { name: 'Idioma del participante' }), { target: { value: 'en' } })
  fireEvent.click(screen.getByRole('checkbox', { name: 'Dirección (opcional)' }))
  rerender(<GameFormSettings gameId="EVENT" section="questionnaire" />)
  fireEvent.click(screen.getByRole('button', { name: 'Añadir pregunta' }))
  fireEvent.change(screen.getByLabelText('Texto de la pregunta 1'), { target: { value: 'Draft question' } })
  rerender(<GameFormSettings gameId="EVENT" section="registration" />)
  fireEvent.click(screen.getByRole('button', { name: 'Guardar formulario' }))
  await screen.findByText('Formulario guardado y confirmado.')
  expect(snapshot.formConfig.defaultLanguage).toBe('en')
  expect(snapshot.participantFields.address?.enabled).toBe(true)
  expect(snapshot.questions).toEqual([])
  rerender(<GameFormSettings gameId="EVENT" section="registration" />)
  expect(screen.getByRole('checkbox', { name: 'Dirección (opcional)' })).toBeChecked()
  rerender(<GameFormSettings gameId="EVENT" section="questionnaire" />)
  expect(screen.getByLabelText('Texto de la pregunta 1')).toHaveValue('Draft question')
})

it('restores client and registration together while retaining the questionnaire draft', async () => {
  const { rerender } = render(<GameFormSettings gameId="EVENT" section="registration" />)
  fireEvent.change(await screen.findByRole('combobox', { name: 'Idioma del participante' }), { target: { value: 'en' } })
  fireEvent.click(screen.getByRole('checkbox', { name: 'Dirección (opcional)' }))
  rerender(<GameFormSettings gameId="EVENT" section="questionnaire" />)
  fireEvent.click(screen.getByRole('button', { name: 'Añadir pregunta' }))
  fireEvent.change(screen.getByLabelText('Texto de la pregunta 1'), { target: { value: 'Draft question' } })
  rerender(<GameFormSettings gameId="EVENT" section="registration" />)
  fireEvent.click(screen.getByRole('button', { name: 'Recargar formulario' }))
  fireEvent.click(screen.getByRole('button', { name: 'Sí, restaurar' }))
  await screen.findByText('Se ha restaurado la versión guardada.')
  expect(screen.getByRole('combobox', { name: 'Idioma del participante' })).toHaveValue('es')
  expect(screen.getByRole('checkbox', { name: 'Dirección (opcional)' })).not.toBeChecked()
  rerender(<GameFormSettings gameId="EVENT" section="questionnaire" />)
  expect(screen.getByLabelText('Texto de la pregunta 1')).toHaveValue('Draft question')
})

it('preserves both drafts if another session changed a different edited section during restore', async () => {
  const { rerender } = render(<GameFormSettings gameId="EVENT" section="registration" />)
  fireEvent.change(await screen.findByRole('combobox', { name: 'Idioma del participante' }), { target: { value: 'en' } })
  fireEvent.click(screen.getByRole('checkbox', { name: 'Dirección (opcional)' }))
  rerender(<GameFormSettings gameId="EVENT" section="questionnaire" />)
  fireEvent.click(screen.getByRole('button', { name: 'Añadir pregunta' }))
  fireEvent.change(screen.getByLabelText('Texto de la pregunta 1'), { target: { value: 'Draft question' } })
  rerender(<GameFormSettings gameId="EVENT" section="registration" />)
  snapshot.formConfig.quizTitle = 'Remote question'
  snapshot.revision = 'remote'
  fireEvent.click(screen.getByRole('button', { name: 'Recargar formulario' }))
  fireEvent.click(screen.getByRole('button', { name: 'Sí, restaurar' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Otra sesión modificó una sección con cambios pendientes')
  expect(screen.getByRole('checkbox', { name: 'Dirección (opcional)' })).toBeChecked()
  expect(screen.getByRole('combobox', { name: 'Idioma del participante' })).toHaveValue('en')
  rerender(<GameFormSettings gameId="EVENT" section="questionnaire" />)
  expect(screen.getByLabelText('Texto de la pregunta 1')).toHaveValue('Draft question')
})

it('shows the light/dark overlay selector only for decoupled games, defaults to dark, and saves themeMode', async () => {
  snapshot.gameType = 'LEGACY'
  const { unmount } = render(<GameFormSettings gameId="EVENT" section="registration" />)
  await screen.findByRole('combobox', { name: 'Idioma del participante' })
  expect(screen.queryByRole('radiogroup', { name: 'Modo de la capa común' })).not.toBeInTheDocument()
  unmount()

  snapshot.gameType = 'STACK'
  const { unmount: unmountStack } = render(<GameFormSettings gameId="EVENT" section="registration" />)
  expect(await screen.findByRole('radiogroup', { name: 'Modo de la capa común' })).toBeInTheDocument()
  unmountStack()

  snapshot.gameType = 'EMPAREJA2'
  const { unmount: unmountEmpareja2 } = render(<GameFormSettings gameId="EVENT" section="registration" />)
  expect(await screen.findByRole('radiogroup', { name: 'Modo de la capa común' })).toBeInTheDocument()
  unmountEmpareja2()

  snapshot.gameType = 'BASKET'
  render(<GameFormSettings gameId="EVENT" section="registration" />)
  const group = await screen.findByRole('radiogroup', { name: 'Modo de la capa común' })
  const darkRadio = within(group).getByRole('radio', { name: 'Oscuro' })
  const lightRadio = within(group).getByRole('radio', { name: 'Claro' })
  expect(darkRadio).toBeChecked()
  expect(lightRadio).not.toBeChecked()
  const preview = screen.getByRole('region', { name: 'Vista previa' })
  expect(preview.querySelector('.overlay-game-host')).toHaveAttribute('data-overlay-theme', 'dark')

  fireEvent.click(lightRadio)
  expect(lightRadio).toBeChecked()
  expect(preview.querySelector('.overlay-game-host')).toHaveAttribute('data-overlay-theme', 'light')
  fireEvent.click(screen.getByRole('button', { name: 'Guardar formulario' }))
  await screen.findByText('Formulario guardado y confirmado.')
  expect(snapshot.formConfig.appearance).toEqual({ colors: null, themeMode: 'light' })
})
