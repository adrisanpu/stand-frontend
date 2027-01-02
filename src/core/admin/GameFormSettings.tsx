import { useEffect, useRef, useState } from 'react'
import { getGameForm, saveGameForm } from '../../api/gameForms'
import { fetchUserMedia, uploadLibraryImage, type UserMediaItem } from '../../api/userMedia'
import { useCurrentUser } from '../../auth/useCurrentUser'
import { getFeaturesByPlan } from '../../auth/featureFlags'
import { formDraft, validateFormDraft, type GameFormConfig, type GameFormDraft, type GameFormResponse, type QuizAnswers } from '../formConfig'
import { QuizCard } from '../participant/ParticipantQuiz'
import ParticipantPhonePreview, { type ParticipantPhoneFrame } from '../participant/ParticipantPhonePreview'
import type { PrizeCatalog } from '../prizes'
import { useOperatorLanguage } from '../shell/operatorLanguage'
import QRCode from '../widgets/QRCode'
import HomeCanvasEditor from '../home/HomeCanvasEditor'
import JoinForm from '../participant/JoinForm'
import { OPTIONAL_REGISTRATION_FIELDS, resolveParticipantFields } from '../lib/participantFields'
import IconButton, { iconPaths } from '../ui/IconButton'
import SaveButton from '../ui/SaveButton'
import LanguageSelect from '../ui/LanguageSelect'
import ConfigurationActions from '../ui/ConfigurationActions'
import { hasOverlayGameModule } from '../gameRuntime/registry'
import { FORM_SECTIONS, formSectionEqual, withFormSection, type FormSection } from './formSections'
import { validateEventLogo } from './eventLogo'
import ConfigurationPhonePreview, { type ConfigurationPhoneTargets } from './ConfigurationPhonePreview'

function RegistrationFieldCard({ name, type, enabled, enableLabel, onEnabledChange, required, requiredLabel, onRequiredChange, locked = false }: {
  name: string; type: string; enabled: boolean; enableLabel: string
  onEnabledChange?: (enabled: boolean) => void
  required?: boolean; requiredLabel?: string; onRequiredChange?: (required: boolean) => void
  locked?: boolean
}) {
  const { t } = useOperatorLanguage()
  const toggle = 'peer sr-only'
  const track = 'relative h-6 w-11 shrink-0 rounded-full bg-[#77736c] transition-colors peer-checked:bg-primary peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary peer-disabled:opacity-50'
  const knob = 'absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5'
  return <div className={`flex flex-wrap items-center gap-3 rounded-xl p-3 ${enabled ? 'bg-primary/10' : 'bg-surface'}`}>
    <label className="relative inline-flex shrink-0 cursor-pointer items-center">
      <input type="checkbox" className={toggle} aria-label={enableLabel} checked={enabled}
        disabled={!onEnabledChange || locked} onChange={event => onEnabledChange?.(event.target.checked)} />
      <span aria-hidden="true" className={track} />
      <span aria-hidden="true" className={knob} />
    </label>
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-textMain">{name}</span>
        {locked && required && <span className="rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 text-xs text-textMain">
          {t('Obligatorio', 'Required')}
        </span>}
      </div>
      <p className="text-xs text-textSub">{t('Tipo:', 'Type:')} {type}</p>
    </div>
    {onRequiredChange && <label className="relative inline-flex cursor-pointer items-center gap-2 text-xs text-textSub">
      <span>{t('Obligatorio', 'Required')}</span>
      <input type="checkbox" className={toggle} aria-label={requiredLabel} checked={required === true}
        disabled={!enabled || locked} onChange={event => onRequiredChange(event.target.checked)} />
      <span aria-hidden="true" className={track} />
      <span aria-hidden="true" className={`${knob} !left-auto right-[22px]`} />
    </label>}
  </div>
}

export default function GameFormSettings({ gameId, gameName, readOnly = false, section, prizeCatalog, prizeNotification, stageSettings, gameStyle, visualScenario, visualAssets, onDirtyChange, onBusyChange, onReadyChange, onSectionDirtyChange, onFrameChange, onFrameStatusChange, onSaved, phonePreview }: {
  gameStyle?: ParticipantPhoneFrame['gameStyle']
  visualScenario?: ParticipantPhoneFrame['visualScenario']
  visualAssets?: ParticipantPhoneFrame['visualAssets']
  stageSettings?: ParticipantPhoneFrame['stageSettings']
  phonePreview?: ConfigurationPhoneTargets
  gameId: string
  gameName?: string
  readOnly?: boolean
  section?: 'appearance' | FormSection
  prizeCatalog?: PrizeCatalog
  prizeNotification?: import('../../api/publicApi').PrizeNotification
  onDirtyChange?: (dirty: boolean) => void
  onBusyChange?: (busy: boolean) => void
  onReadyChange?: (section: 'appearance' | FormSection, ready: boolean) => void
  onSectionDirtyChange?: (section: 'appearance' | FormSection, dirty: boolean) => void
  onSaved?: (section: 'appearance' | FormSection) => void
  /** Reports the participant look (theme, logo, banner) from the current draft so other previews can match it. */
  onFrameChange?: (frame: ParticipantPhoneFrame) => void
  onFrameStatusChange?: (status: 'loading' | 'ready' | 'error') => void
}) {
  const { t } = useOperatorLanguage()
  const { plan } = useCurrentUser()
  const features = getFeaturesByPlan(plan)
  const [confirmed, setConfirmed] = useState<GameFormResponse | null>(null)
  const [draft, setDraft] = useState<GameFormDraft | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const canvasBusy = useRef(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [uncertain, setUncertain] = useState(false)
  const [reload, setReload] = useState(0)
  const [discardReload, setDiscardReload] = useState(false)
  const [previewSelection, setPreview] = useState<'registration' | 'quiz'>('registration')
  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(null)
  const preview = section && section !== 'appearance' ? (section === 'questionnaire' ? 'quiz' : 'registration') : previewSelection
  const [answers, setAnswers] = useState<QuizAnswers>({})
  const optionDrafts = useRef<Record<string, GameFormDraft['questions'][number]['options']>>({})
  const [logoLibrary, setLogoLibrary] = useState<UserMediaItem[]>([])
  const [canvasDirty, setCanvasDirty] = useState(false)
  const [canvasReady, setCanvasReady] = useState(false)
  const [canvasMounted, setCanvasMounted] = useState(section === 'appearance')
  useEffect(() => { if (section === 'appearance') setCanvasMounted(true) }, [section])
  const dirty = !!draft && !!confirmed && JSON.stringify(draft) !== JSON.stringify(formDraft(confirmed))
  const activeFormSection: FormSection = section === 'questionnaire' ? section : 'registration'
  const sectionDirty = !!draft && !!confirmed && !formSectionEqual(formDraft(confirmed), draft, activeFormSection)
  const callbacks = useRef({ onBusyChange, onDirtyChange, onReadyChange, onSectionDirtyChange, onFrameChange, onFrameStatusChange, t })
  callbacks.current = { onBusyChange, onDirtyChange, onReadyChange, onSectionDirtyChange, onFrameChange, onFrameStatusChange, t }
  useEffect(() => { callbacks.current.onDirtyChange?.(dirty || canvasDirty) }, [dirty, canvasDirty])
  useEffect(() => {
    if (!draft || !confirmed) return
    const saved = formDraft(confirmed)
    callbacks.current.onSectionDirtyChange?.('appearance', canvasDirty)
    for (const id of FORM_SECTIONS) callbacks.current.onSectionDirtyChange?.(id, !formSectionEqual(saved, draft, id))
  }, [draft, confirmed, canvasDirty])
  useEffect(() => {
    if (!draft || !confirmed) {
      for (const id of FORM_SECTIONS) callbacks.current.onReadyChange?.(id, false)
      return
    }
    const saved = formDraft(confirmed)
    for (const id of FORM_SECTIONS) {
      const candidate = withFormSection(saved, draft, id)
      callbacks.current.onReadyChange?.(id, !busy && !error && !uncertain
        && formSectionEqual(saved, draft, id) && !validateFormDraft(candidate, confirmed.questions))
    }
  }, [draft, confirmed, busy, dirty, error, uncertain])
  useEffect(() => {
    callbacks.current.onReadyChange?.('appearance', canvasReady && !busy && !error && !uncertain)
  }, [canvasReady, busy, error, uncertain])
  useEffect(() => () => {
    callbacks.current.onBusyChange?.(false)
    callbacks.current.onDirtyChange?.(false)
  }, [])
  useEffect(() => {
    let active = true
    busyRef.current = true
    setBusy(true)
    callbacks.current.onBusyChange?.(true)
    setError('')
    setCanvasReady(false)
    callbacks.current.onFrameStatusChange?.('loading')
    void getGameForm(gameId).then(data => {
      if (!active) return
      setConfirmed(data)
      setDraft(formDraft(data))
      callbacks.current.onFrameStatusChange?.('ready')
      setUncertain(false)
      setAnswers({})
      setSelectedQuestionId(data.questions[0]?.id ?? null)
      optionDrafts.current = {}
      setStatus('')
    }).catch(() => {
      if (active) {
        setError(callbacks.current.t('No se pudo cargar el formulario. Reintenta la carga.', 'Could not load the form. Retry loading.'))
        callbacks.current.onFrameStatusChange?.('error')
      }
    }).finally(() => {
      if (!active) return
      busyRef.current = false
      setBusy(false)
      callbacks.current.onBusyChange?.(canvasBusy.current)
    })
    return () => { active = false }
  }, [gameId, reload])

  const disabled = busy || readOnly || confirmed?.readOnly || uncertain
  const phoneRequiredBy = confirmed?.phoneRequiredBy ?? (confirmed?.loyalty ? 'kivly' : null)
  const logoKey = draft?.formConfig.logoKey
  const frame: ParticipantPhoneFrame = {
    appearance: draft?.formConfig.appearance ?? null,
    logoUrl: logoKey
      ? logoLibrary.find(item => item.key === logoKey)?.url
        ?? (logoKey === confirmed?.formConfig.logoKey ? confirmed?.logoUrl : null) ?? null
      : null,
    bannerUrl: confirmed?.bannerUrl ?? null,
  }
  const frameSignature = draft && confirmed ? JSON.stringify(frame) : ''
  useEffect(() => {
    if (frameSignature) {
      callbacks.current.onFrameChange?.(JSON.parse(frameSignature) as ParticipantPhoneFrame)
      callbacks.current.onFrameStatusChange?.('ready')
    }
  }, [frameSignature])
  const changeConfig = (patch: Partial<GameFormConfig>) => {
    setDraft(current => current ? { ...current, formConfig: { ...current.formConfig, ...patch } } : current)
    setStatus('')
  }
  const run = async (action: () => Promise<void>) => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    callbacks.current.onBusyChange?.(true)
    setError('')
    try { await action() } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('No se pudo completar la operación.', 'Could not complete the operation.'))
    } finally {
      busyRef.current = false
      setBusy(false)
      callbacks.current.onBusyChange?.(canvasBusy.current)
    }
  }
  const save = () => {
    if (!draft || !confirmed || disabled) return
    const target = section ? activeFormSection : undefined
    const candidate = target ? withFormSection(formDraft(confirmed), draft, target) : draft
    const invalid = validateFormDraft(candidate, confirmed.questions)
    if (invalid) { setError(invalid); return }
    void run(async () => {
      try {
        const result = await saveGameForm(gameId, candidate, confirmed.revision, confirmed.questions)
        setConfirmed(result)
        setDraft(current => {
          if (!current || !target) return formDraft(result)
          return FORM_SECTIONS.filter(id => id !== target && !formSectionEqual(formDraft(confirmed), current, id))
            .reduce((next, id) => withFormSection(next, current, id), formDraft(result))
        })
        if (target) onSaved?.(target)
        setStatus(section === 'questionnaire'
          ? t('Cuestionario guardado y confirmado.', 'Questionnaire saved and confirmed.')
          : t('Formulario guardado y confirmado.', 'Form saved and confirmed.'))
      } catch (reason) {
        setUncertain(true)
        throw new Error(`${t('No se ha confirmado el guardado. Recarga antes de reintentar.', 'Saving was not confirmed. Reload before retrying.')} ${reason instanceof Error ? reason.message : ''}`)
      }
    })
  }
  const restore = () => {
        if (!draft || !confirmed) return
        const target = section ? activeFormSection : undefined
        setDiscardReload(false)
        void run(async () => {
          const result = await getGameForm(gameId)
          const previous = formDraft(confirmed)
          const latest = formDraft(result)
          if (target && FORM_SECTIONS.some(id => id !== target
            && !formSectionEqual(previous, draft, id) && !formSectionEqual(previous, latest, id))) {
            throw new Error(t('Otra sesión modificó una sección con cambios pendientes. Conserva el borrador y revisa el conflicto antes de restaurar.',
              'Another session changed a section with pending edits. Your draft is retained; resolve the conflict before restoring.'))
          }
          setConfirmed(result)
          setDraft(target ? FORM_SECTIONS.filter(id => id !== target && !formSectionEqual(previous, draft, id))
            .reduce((next, id) => withFormSection(next, draft, id), latest) : latest)
          if (!target || target === 'questionnaire') {
            optionDrafts.current = {}
            setSelectedQuestionId(result.questions[0]?.id ?? null)
            setAnswers({})
          }
          setUncertain(false)
          setStatus(t('Se ha restaurado la versión guardada.', 'The saved version has been restored.'))
        })
  }
  if (!draft || !confirmed) return <div className="space-y-3">
    {busy && <p role="status">{t('Cargando formulario…', 'Loading form…')}</p>}
    {error && <p role="alert">{error}</p>}
    <div className="flex justify-end">
      <ConfigurationActions>
      <IconButton icon="reload" className="!h-11 !w-11" label={t('Recargar formulario', 'Reload form')} disabled={busy}
        onClick={() => setReload(value => value + 1)} />
      </ConfigurationActions>
    </div>
    {phonePreview && <ConfigurationPhonePreview targets={phonePreview}>
      {error ? <p role="alert">{error}</p> : <p role="status">{t('Cargando formulario…', 'Loading form…')}</p>}
    </ConfigurationPhonePreview>}
  </div>

  const config = draft.formConfig
  const defaultLanguage = config.defaultLanguage ?? 'es'
  const imageUrl = (kind: 'logo' | 'banner') => kind === 'logo' ? frame.logoUrl : frame.bannerUrl
  const momentLabels = [
    ['disabled', t('Desactivado', 'Disabled')],
    ['after_registration', t('Después del registro', 'After registration')],
    ['after_game', t('Después del juego', 'After the game')],
    ['prize', t('Antes de recoger un premio', 'Before claiming a prize')],
    ['raffle', t('Antes de participar en el sorteo', 'Before entering the raffle')],
  ] as const
  const updateQuestion = (index: number, patch: Partial<GameFormDraft['questions'][number]>) =>
    setDraft(current => current ? { ...current, questions: current.questions.map((question, i) => i === index ? { ...question, ...patch } : question) } : current)
  const activeQuestionId = selectedQuestionId && draft.questions.some(question => question.id === selectedQuestionId)
    ? selectedQuestionId : draft.questions[0]?.id

  const previewControls = <>
    {preview === 'registration' && !phonePreview && <div className={section ? 'configuration-qr' : 'flex shrink-0 items-center gap-2 rounded-lg border border-current/15 p-3'}>
      <QRCode data={confirmed.joinUrl} size={80} margin={4} alt={t('QR de participación', 'Participant QR code')} className="!bg-white !p-1" />
      <a className="min-w-0 text-sm underline" href={confirmed.joinUrl} target="_blank" rel="noreferrer">{t('Abrir enlace de participación', 'Open participant link')}</a>
    </div>}
    {!section && <div role="tablist" aria-label={t('Vista previa', 'Preview')} className="flex gap-2 text-sm">
      {(['registration', 'quiz'] as const).map(item => <button key={item} type="button" role="tab"
        id={`form-preview-tab-${item}`} aria-controls="form-preview-panel" aria-selected={preview === item}
        className={`rounded-lg px-3 py-2 ${preview === item ? 'bg-primary/20 font-semibold' : ''}`}
        onClick={() => setPreview(item)}>{item === 'registration' ? t('Registro', 'Registration') : t('Cuestionario', 'Questionnaire')}</button>)}
    </div>}
  </>
  const previewContent = <article role={section ? 'region' : 'tabpanel'} id="form-preview-panel"
    aria-labelledby={!section ? `form-preview-tab-${preview}` : undefined}
    aria-label={section ? t('Vista previa', 'Preview') : undefined}
    className="min-h-0 min-w-0 flex-1 overflow-y-auto">
    <ParticipantPhonePreview gameType={confirmed.gameType} screen="form" language={defaultLanguage} stageSettings={stageSettings} gameStyle={gameStyle} visualScenario={visualScenario} visualAssets={visualAssets}
      label={t('Vista en el móvil del participante', 'Participant phone view')} {...frame} prizeCatalog={prizeCatalog}>
      {preview === 'registration' ? <JoinForm preview gameId={gameId} onJoined={() => undefined} gameMeta={{
        ok: true, gameId, gameType: confirmed.gameType, isActive: true,
        playerCount: 0, validatedCount: 0, recentPairs: [], joinUrl: confirmed.joinUrl,
        participantFields: resolveParticipantFields(draft.participantFields),
        formConfig: { ...config, registrationTitle: config.registrationTitle || (defaultLanguage === 'en' ? 'Join in' : 'Participa') },
        formLogoUrl: frame.logoUrl, formBannerUrl: frame.bannerUrl,
        loyalty: confirmed.loyalty, prizeCatalog,
      }} /> : <QuizCard title={config.quizTitle || undefined}
        description={config.quizDescription} logoUrl={frame.logoUrl} bannerUrl={frame.bannerUrl}
        questions={draft.questions} answers={answers} namePrefix="form-preview"
        activeQuestionId={activeQuestionId}
        onChange={(id, value) => setAnswers(current => ({ ...current, [id]: value }))} />}
    </ParticipantPhonePreview>
  </article>
  const previewFooter = <p className="text-xs">{phonePreview
    ? t('La vista previa no registra participantes ni envía respuestas.', 'Preview does not register participants or submit answers.')
    : t('La vista previa no registra participantes ni envía respuestas. El enlace muestra la versión guardada.', 'Preview does not register participants or submit answers. The link shows the saved version.')}</p>
  return <div className={section ? 'flex h-full min-h-0 flex-col gap-3' : 'space-y-4'}>
    {section !== 'appearance' && !features.playerForms && <p role="status">{t('El cuestionario está disponible en el plan Event 24h. Puedes editar los textos y los campos opcionales del registro.', 'Questionnaires are available on the Event 24h plan. You can edit registration text and optional fields.')}</p>}
    {(readOnly || confirmed.readOnly) && <p role="status">{t('Formulario en modo solo lectura.', 'This form is read only.')}</p>}
    {(!section || section === 'questionnaire') && confirmed.locked && <p role="status">{features.playerForms
      ? t('Ya hay respuestas: las preguntas y el momento están bloqueados. Puedes desactivar el cuestionario y volver a activarlo en el mismo momento.', 'Responses exist: questions and timing are locked. You can disable the questionnaire and reactivate it at the same time.')
      : t('Ya hay respuestas: las preguntas y el momento están bloqueados. Puedes desactivar el cuestionario; para volver a activarlo necesitas el plan Event 24h.', 'Responses exist: questions and timing are locked. You can disable the questionnaire; reactivation requires the Event 24h plan.')}</p>}
    {canvasMounted && <div hidden={section !== 'appearance'} className={section === 'appearance' ? 'min-h-0 flex-1' : ''}>
      {section === 'appearance' && error && <p role="alert">{error}</p>}
      {section === 'appearance' && status && <p role="status">{status}</p>}
      <HomeCanvasEditor gameId={gameId} gameName={gameName ?? gameId} appearance={config.appearance}
        stageSettings={stageSettings} gameStyle={gameStyle} visualDraft={{ visualScenario, visualAssets }} prizeCatalog={prizeCatalog} prizeNotification={prizeNotification}
        onSaved={() => onSaved?.('appearance')}
        actionsActive={section === 'appearance'}
        logoSrc={imageUrl('logo')} advanced={features.advancedCustomization}
        readOnly={readOnly || confirmed.readOnly || uncertain} onDirtyChange={setCanvasDirty}
        onReadyChange={ready => {
          setCanvasReady(ready)
          callbacks.current.onReadyChange?.('appearance', ready && !busy && !uncertain)
        }}
        onBusyChange={value => {
          canvasBusy.current = value
          callbacks.current.onBusyChange?.(value || busyRef.current)
        }} />
    </div>}
    {section !== 'appearance' && <div className={phonePreview ? 'min-h-0 flex-1' : `grid lg:grid-cols-2 ${section ? 'configuration-split flex-1' : 'gap-6'}`}>
      <div className={`min-w-0 space-y-4 ${section ? 'configuration-panel lg:overflow-y-auto' : ''} ${phonePreview ? 'h-full' : ''}`}>
        <fieldset disabled={disabled} className="min-w-0 space-y-4">
          {section !== 'questionnaire' && <legend className="font-semibold">{section
            ? t('Formulario de registro', 'Registration form') : t('Contenido', 'Content')}</legend>}
          {(!section || section === 'registration') && <div className="flex flex-wrap items-center gap-2 text-sm">
            <LanguageSelect label={t('Idioma del participante', 'Participant language')} value={defaultLanguage}
              onChange={value => changeConfig({ defaultLanguage: value })} />
          </div>}
          {(!section || section === 'registration') && hasOverlayGameModule(confirmed.gameType) && (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">{t('Modo de la capa común', 'Common overlay mode')}</legend>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('Modo de la capa común', 'Common overlay mode')}>
                {([
                  ['dark', t('Oscuro', 'Dark')],
                  ['light', t('Claro', 'Light')],
                ] as const).map(([mode, label]) => {
                  const currentMode = config.appearance?.themeMode === 'light' ? 'light' : 'dark'
                  const selected = currentMode === mode
                  return (
                    <label
                      key={mode}
                      className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-xs transition-colors ${selected ? 'border-primary bg-primary/15 font-semibold' : 'border-current/20 hover:bg-primary/10'}`}
                    >
                      <input
                        type="radio"
                        name="overlay-theme-mode"
                        value={mode}
                        checked={selected}
                        onChange={() => changeConfig({
                          appearance: { colors: null, themeMode: mode },
                        })}
                      />
                      <span>{label}</span>
                    </label>
                  )
                })}
              </div>
              <p className="text-xs text-textSub">
                {t('Define el aspecto del registro, el cuestionario, los premios y el ranking.', 'Sets the appearance of registration, the questionnaire, prizes and the leaderboard.')}
              </p>
            </fieldset>
          )}
          {(!section || section === 'registration') && <fieldset disabled={!features.advancedCustomization} className="space-y-2">
            <legend className="text-sm font-medium">{t('Logo de la partida', 'Event logo')}</legend>
            {!features.advancedCustomization && <p className="text-xs">{t('Disponible en el plan Event 24h.', 'Available on the Event 24h plan.')}</p>}
            <div className="flex items-center gap-2">
              <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-current/20 px-3 text-xs hover:bg-primary/10 focus-within:outline focus-within:outline-2 focus-within:outline-primary [&:has(input:disabled)]:cursor-not-allowed [&:has(input:disabled)]:opacity-50">
                <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                  <path strokeLinecap="round" strokeLinejoin="round" d={iconPaths.upload} />
                </svg>
                {config.logoKey ? t('Cambiar logo', 'Change logo') : t('Subir logo', 'Upload logo')}
                <input type="file" aria-label={t('Subir logo', 'Upload logo')} className="sr-only"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={event => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (file) void run(async () => {
                  if (!file.size || file.size > 5 * 1024 * 1024) {
                    throw new Error(t('El logo debe ocupar entre 1 byte y 5 MB.', 'The logo must be between 1 byte and 5 MB.'))
                  }
                  try {
                    await validateEventLogo(file)
                  } catch (reason) {
                    throw new Error(reason instanceof Error && reason.message === 'dimensions'
                      ? t('El lado más largo del logo debe medir al menos 960 píxeles.', 'The longest side of the logo must be at least 960 pixels.')
                      : t('No se pudo leer la imagen del logo.', 'Could not read the logo image.'))
                  }
                  const uploaded = await uploadLibraryImage(file)
                  const items = (await fetchUserMedia()).logo.items
                  if (!items.some(item => item.key === uploaded.key && item.url)) {
                    throw new Error(t('No se pudo cargar el logo subido. Vuelve a intentarlo.', 'Could not load the uploaded logo. Please try again.'))
                  }
                  setLogoLibrary(items)
                  changeConfig({ logoKey: uploaded.key })
                    })
                  }} />
              </label>
              {config.logoKey && <IconButton icon="delete" label={t('Quitar logo', 'Remove logo')} onClick={() => changeConfig({ logoKey: null })} />}
            </div>
            <p className="text-xs text-textSub">{t('Si no subes un logo, se usa el del juego.', 'If you don’t upload a logo, the game logo is used.')}</p>
            <p className="text-xs text-textSub">{t('PNG, JPG o WebP: lado más largo de al menos 960 px. También se admite SVG. Máximo 5 MB.', 'PNG, JPG or WebP: longest side at least 960 px. SVG is also supported. Maximum 5 MB.')}</p>
          </fieldset>}
          {(!section || section === 'registration') && <fieldset className="min-w-0 space-y-2 text-sm">
            <legend className="text-base font-semibold">{t('Campos de registro', 'Registration fields')}</legend>
            <p className="text-xs text-textSub">{t('Configura los datos que solicitarás a los participantes.', 'Choose which details to request from participants.')}</p>
            <div className="space-y-2">
              {[{ name: t('Email', 'Email'), type: 'Email' }, { name: t('Nombre completo', 'Full name'), type: t('Texto', 'Text') }].map(field =>
                <RegistrationFieldCard key={field.name} {...field} enabled required locked enableLabel={`${field.name} ${t('(obligatorio)', '(required)')}`} />)}
              <RegistrationFieldCard name={t('Teléfono', 'Phone')} type={t('Teléfono', 'Phone')}
                enableLabel={t('Teléfono', 'Phone')} enabled={draft.participantFields.phone?.enabled === true}
                required={draft.participantFields.phone?.required === true} requiredLabel={t('Teléfono obligatorio', 'Phone required')}
                locked={!!phoneRequiredBy}
                onEnabledChange={enabled => setDraft({ ...draft, participantFields: { ...resolveParticipantFields(draft.participantFields),
                  phone: { enabled, required: enabled && draft.participantFields.phone?.required === true } } })}
                onRequiredChange={required => setDraft({ ...draft, participantFields: { ...resolveParticipantFields(draft.participantFields),
                  phone: { enabled: true, required } } })} />
              <RegistrationFieldCard name={t('Foto de perfil', 'Profile photo')} type={t('Imagen', 'Image')}
                enableLabel={t('Foto de perfil (opcional)', 'Profile photo (optional)')} enabled={draft.participantFields.profilePhoto?.enabled === true}
                onEnabledChange={enabled => setDraft({ ...draft, participantFields: { ...resolveParticipantFields(draft.participantFields),
                  profilePhoto: { enabled } } })} />
              {OPTIONAL_REGISTRATION_FIELDS.map(field => <RegistrationFieldCard key={field.key}
                name={t(field.es, field.en)}
                type={field.type === 'select' ? t('Selección', 'Selection') : field.type === 'date' ? t('Fecha', 'Date') : t('Texto', 'Text')}
                enableLabel={`${t(field.es, field.en)}${draft.participantFields[field.key]?.required === true ? '' : ` ${t('(opcional)', '(optional)')}`}`}
                enabled={draft.participantFields[field.key]?.enabled === true} required={draft.participantFields[field.key]?.required === true}
                requiredLabel={`${t(field.es, field.en)} ${t('obligatorio', 'required')}`}
                onEnabledChange={enabled => setDraft({ ...draft, participantFields: { ...resolveParticipantFields(draft.participantFields),
                  [field.key]: { enabled, required: enabled && draft.participantFields[field.key]?.required === true } } })}
                onRequiredChange={required => setDraft({ ...draft, participantFields: { ...resolveParticipantFields(draft.participantFields),
                  [field.key]: { enabled: true, required } } })} />)}
            </div>
            {phoneRequiredBy && <p className="mt-1 text-xs text-textSub">{phoneRequiredBy === 'kivly'
              ? t('El teléfono es obligatorio para la integración con el club.', 'Phone is required for the club integration.')
              : t('El teléfono es obligatorio para enviar los premios por email.', 'Phone is required to send prizes by email.')}</p>}
          </fieldset>}
          {(!section || section === 'questionnaire') && <fieldset className="min-w-0 space-y-3">
            <legend className="font-semibold">{t('Cuestionario', 'Questionnaire')}</legend>
            <label className="block text-sm">{t('Momento del cuestionario', 'Questionnaire timing')}
              <select className="mt-1 w-full rounded-lg border border-current/20 bg-transparent p-2"
                disabled={!features.playerForms && confirmed.formConfig.quizMoment === 'disabled'}
                value={config.quizMoment} onChange={event => changeConfig({ quizMoment: event.target.value as GameFormConfig['quizMoment'] })}>
                {momentLabels.map(([value, label]) => <option key={value} value={value}
                  disabled={(value === 'after_game' && confirmed.gameType === 'IMPOSTOR')
                    || (value !== 'disabled' && (
                      (!features.playerForms && value !== confirmed.formConfig.quizMoment)
                      || (confirmed.locked && value !== (confirmed.formConfig.quizMoment === 'disabled'
                        ? confirmed.quizPreviousMoment : confirmed.formConfig.quizMoment))
                    ))}>{label}</option>)}
              </select>
            </label>
            {confirmed.gameType === 'IMPOSTOR' && <p className="text-xs">
              {t('Este juego no tiene un final individual verificable. El cuestionario después del juego no está disponible.', 'This game has no verifiable individual finish. The after-game questionnaire is unavailable.')}
            </p>}
            {draft.questions.length > 0 && <div role="group" aria-label={t('Seleccionar pregunta', 'Select question')}
              className="grid gap-1.5 sm:grid-cols-2">
              {draft.questions.map((question, index) => <button key={question.id} type="button"
                aria-pressed={question.id === activeQuestionId}
                className={`min-h-11 min-w-0 rounded-xl border px-3 py-2 text-left text-sm [overflow-wrap:anywhere] ${question.id === activeQuestionId ? 'border-primary bg-primary/10' : 'border-current/15 bg-surface'}`}
                onClick={() => setSelectedQuestionId(question.id)}>
                <span className="font-semibold">{index + 1}.</span> {question.text.trim() || t('Nueva pregunta', 'New question')}
              </button>)}
            </div>}
            <fieldset disabled={confirmed.locked || !features.playerForms} className="min-w-0 space-y-3">
            {draft.questions.map((question, index) => question.id === activeQuestionId && <fieldset key={question.id} className="min-w-0 space-y-3 border-t border-current/15 pt-2">
              <legend className="text-sm font-medium">{t('Pregunta', 'Question')} {index + 1}</legend>
              <label className="block text-sm">{t('Texto de la pregunta', 'Question text')} {index + 1}
                <input className="mt-1 w-full rounded-lg border border-current/20 bg-transparent p-2"
                  maxLength={500}
                  value={question.text} onChange={event => updateQuestion(index, { text: event.target.value })} />
              </label>
              <label className="block text-sm">{t('Tipo de respuesta', 'Answer type')}
                <select className="mt-1 w-full rounded-lg border border-current/20 bg-transparent p-2"
                  value={question.type ?? 'single'} onChange={event => {
                    const type = event.target.value as 'single' | 'multiple' | 'rating'
                    if (type === 'rating' && question.options.length) optionDrafts.current[question.id] = question.options
                    const options = type === 'rating' ? [] : question.options.length ? question.options : optionDrafts.current[question.id] ?? [
                      { title: '', payload: `${gameId}_${question.id}_a` }, { title: '', payload: `${gameId}_${question.id}_b` },
                    ]
                    updateQuestion(index, { type, options, min: type === 'rating' ? 0 : undefined, max: type === 'rating' ? 10 : undefined })
                    setAnswers(current => { const next = { ...current }; delete next[question.id]; return next })
                  }}>
                  <option value="single">{t('Selección única', 'Single choice')}</option>
                </select>
              </label>
              {question.type === 'rating' && <div className="grid grid-cols-2 gap-2">
                {(['min', 'max'] as const).map(key => <label key={key} className="text-sm">
                  {key === 'min' ? t('Mínimo', 'Minimum') : t('Máximo', 'Maximum')}
                  <input type="number" min={-100} max={100} step={1} className="mt-1 w-full rounded-lg border border-current/20 bg-transparent p-2"
                    value={question[key] ?? ''} onChange={event => updateQuestion(index, { [key]: event.target.value === '' ? undefined : Number(event.target.value) })} />
                </label>)}
              </div>}
              {question.options.map((option, optionIndex) => <div key={optionIndex} className="flex items-end gap-2">
                <label className="min-w-0 flex-1 text-sm">{t('Opción', 'Option')} {index + 1}.{optionIndex + 1}
                  <input className="mt-1 w-full rounded-lg border border-current/20 bg-transparent p-2" value={option.title} maxLength={200}
                    onChange={event => updateQuestion(index, { options: question.options.map((item, i) => i === optionIndex ? { ...item, title: event.target.value } : item) })} />
                </label>
                <IconButton icon="delete" label={`${t('Eliminar opción', 'Remove option')} ${index + 1}.${optionIndex + 1}`}
                  onClick={() => updateQuestion(index, { options: question.options.filter((_, i) => i !== optionIndex) })} />
              </div>)}
              <div className="flex flex-wrap gap-3 text-sm">
                {question.type !== 'rating' && <IconButton icon="add" label={`${t('Añadir opción', 'Add option')} ${index + 1}`} disabled={question.options.length >= 50}
                  onClick={() => {
                    const suffix = Array.from({ length: 50 }, (_, i) => i < 3 ? 'abc'[i] : `o${i + 1}`)
                      .find(value => !question.options.some(option => option.payload === `${gameId}_${question.id}_${value}`))!
                    const payload = `${gameId}_${question.id}_${suffix}`
                    updateQuestion(index, { options: [...question.options, { title: '', payload }] })
                  }} />}
                <IconButton icon="delete" label={`${t('Eliminar pregunta', 'Remove question')} ${index + 1}`}
                  onClick={() => {
                    setSelectedQuestionId(draft.questions[index + 1]?.id ?? draft.questions[index - 1]?.id ?? null)
                    delete optionDrafts.current[question.id]
                    setAnswers(current => { const next = { ...current }; delete next[question.id]; return next })
                    setDraft({ ...draft, questions: draft.questions.filter((_, i) => i !== index) })
                  }} />
              </div>
            </fieldset>)}
            <IconButton icon="add" label={t('Añadir pregunta', 'Add question')} disabled={draft.questions.length >= 50}
              onClick={() => {
                const id = Array.from({ length: 50 }, (_, i) => `q${i + 1}`).find(id => !draft.questions.some(question => question.id === id))!
                setDraft({ ...draft, questions: [...draft.questions, { id, text: '',
                  options: [{ title: '', payload: `${gameId}_${id}_a` }, { title: '', payload: `${gameId}_${id}_b` }] }] })
                setSelectedQuestionId(id)
              }} />
            </fieldset>
          </fieldset>}
        </fieldset>
        {error && <p role="alert">{error}</p>}
        {status && <p role="status">{status}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {!section && dirty && <p className="text-xs">{t('Cambios sin guardar', 'Unsaved changes')}</p>}
          <div className="ml-auto flex items-center gap-2">
            <ConfigurationActions>
            {section && sectionDirty && <span role="status" className="text-xs text-textSub">{t('Sin guardar', 'Unsaved')}</span>}
            <IconButton icon="reload" className="!h-11 !w-11" label={t('Recargar formulario', 'Reload form')} disabled={busy}
              onClick={() => (section ? sectionDirty : dirty) ? setDiscardReload(true) : restore()} />
            <SaveButton iconOnly disabled={disabled || !(section ? sectionDirty : dirty)} onClick={save}>
              {section === 'questionnaire' ? t('Guardar cuestionario', 'Save questionnaire') : t('Guardar formulario', 'Save form')}
            </SaveButton>
            </ConfigurationActions>
          </div>
        </div>
        {discardReload && <div role="alertdialog" aria-label={t('Recargar formulario', 'Reload form')} className="space-y-3 rounded-xl border border-current/20 p-4">
          <p>{t('Restaurar descartará los cambios sin guardar de esta sección y cargará la versión más reciente.', 'Restoring discards unsaved changes in this section and loads the latest saved version.')}</p>
          <button type="button" disabled={busy} className="mr-4 underline" onClick={restore}>
            {t('Sí, restaurar', 'Yes, restore')}
          </button>
          <button type="button" className="underline" onClick={() => setDiscardReload(false)}>{t('Seguir editando', 'Keep editing')}</button>
        </div>}
      </div>
      {phonePreview ? <ConfigurationPhonePreview targets={phonePreview} transitionKey={section} controls={previewControls} footer={previewFooter}>
        {previewContent}
      </ConfigurationPhonePreview> : <aside className={`flex min-w-0 flex-col gap-3 lg:overflow-hidden ${section ? 'configuration-panel min-h-0 lg:h-full' : 'lg:max-h-[calc(92dvh-13rem)] lg:self-start'}`}
        aria-label={t('Vista previa del formulario', 'Form preview')}>
        <h3 className="font-semibold">{t('Vista previa', 'Preview')}</h3>
        {previewControls}
        {previewContent}
        {previewFooter}
      </aside>}
    </div>}
  </div>
}
