import IconButton from '../ui/IconButton'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import {
  getOperatorGameConfiguration, savedGameSettings, updateSetupReview, finishSetupReview, SETUP_REVIEW_SECTIONS,
  getOperatorGame, setOperatorGameActive, archiveOperatorGame, deleteOperatorGamePermanently, operatorGameHomeUrl,
  type OperatorGame, type OperatorGameConfiguration, type SetupReviewProgress, type SetupReviewSection,
} from '../../api/operatorGames'
import { useCurrentUser } from '../../auth/useCurrentUser'
import { getGameById } from '../../games'
import { DefaultStyleChoices } from '../../games/StyleChoices'
import PrivateStyleChoices from '../../games/empareja2/PrivateStyleChoices'
import type { VisualAssets, VisualScenario } from '../../games/visualScenario'
import { patchConfiguration } from '../../api/eventConfiguration'
import { getFeaturesByPlan } from '../../auth/featureFlags'
import Raffle from '../widgets/Raffle'
import type { GameConfigSaveRegistration } from '../types'
import { useOperatorLanguage } from '../shell/operatorLanguage'
import PrizeConditionsPanel from './PrizeConditionsPanel'
import SaveButton from '../ui/SaveButton'
import GameGate from '../shell/GameGate'
import GameFormSettings from './GameFormSettings'
import { inputManager } from '../input/inputManager'
import GamePlayPreview from './GamePlayPreview'
import EventThumbnailJob from './EventThumbnailJob'
import type { ParticipantPhoneFrame } from '../participant/ParticipantPhonePreview'
import { ConfigurationActionsContext } from '../ui/ConfigurationActions'
import { AdminIcon } from './AdminIcon'
import ConfigurationPhonePreview from './ConfigurationPhonePreview'
import EventAccessDialog from './EventAccessDialog'

type VisibleReviewSection = Exclude<SetupReviewSection, 'client'>
const VISIBLE_REVIEW_SECTIONS: readonly VisibleReviewSection[] = SETUP_REVIEW_SECTIONS.filter(id => id !== 'client')
const reviewKeys = (id: VisibleReviewSection): readonly SetupReviewSection[] =>
  id === 'form' ? ['client', 'form'] : [id]
const reviewConfirmed = (progress: SetupReviewProgress, id: VisibleReviewSection) =>
  reviewKeys(id).every(key => progress.confirmedSections.includes(key))

export default function GameConfigurationDialog({ gameId: existingId, gameType, onClose, onCreated, requireSetup = false, initialSection = 'appearance', embedded = false, returnFocusRef, preferences, eventActions, eventStatus, activityVersion = 0 }: {
  gameId?: string; gameType?: string; onClose: (created?: boolean) => void
  onCreated?: (gameId: string) => void
  requireSetup?: boolean
  initialSection?: 'configuration' | 'appearance' | 'form' | 'questionnaire'
  embedded?: boolean
  returnFocusRef?: RefObject<HTMLElement>
  preferences?: ReactNode
  eventActions?: ReactNode
  eventStatus?: Pick<OperatorGame, 'isActive' | 'lifecycleState' | 'rewardState'>
  activityVersion?: number
}) {
  const [createdId, setCreatedId] = useState<string | null>(null)
  const [progress, setProgress] = useState<SetupReviewProgress | undefined>()
  const progressRef = useRef(progress)
  progressRef.current = progress
  const [setupError, setSetupError] = useState('')
  const [ready, setReady] = useState<Partial<Record<SetupReviewSection, boolean>>>({})
  const invalidations = useRef(new Set<SetupReviewSection>())
  const [reviewVersion, setReviewVersion] = useState(0)
  const gameId = existingId ?? createdId
  const navigate = useNavigate()
  const { language, t } = useOperatorLanguage()
  const { plan, user } = useCurrentUser()
  const [data, setData] = useState<OperatorGameConfiguration | null>(null)
  const [visualStyleDraft, setVisualStyleDraft] = useState<{
    gameId: string
    scenarioPackId: string | null
    elementsPackId: string | null
    visualScenario?: VisualScenario
    visualAssets?: VisualAssets
  } | null>(null)
  const updateVisualStylePreview = useCallback((
    scenarioPackId: string | null, elementsPackId: string | null,
    visualScenario?: VisualScenario, visualAssets?: VisualAssets,
  ) => {
    if (gameId) setVisualStyleDraft({ gameId, scenarioPackId, elementsPackId, visualScenario, visualAssets })
  }, [gameId])
  const [loadError, setLoadError] = useState(false)
  const [reload, setReload] = useState(0)
  const [mechanicsVersion, setMechanicsVersion] = useState(0)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const busySources = useRef(new Set<string>())
  const savingMechanics = useRef(false)
  const [mechanicsDirty, setMechanicsDirty] = useState(false)
  const selectedScenarioPackId = data?.empareja2ScenarioPackId ?? data?.empareja2PackId ?? null
  const selectedElementsPackId = data?.empareja2ElementsPackId ?? data?.empareja2PackId ?? null
  const visualStyleDirty = !!data && data.game.gameType === 'EMPAREJA2' && visualStyleDraft?.gameId === gameId
    && (visualStyleDraft.scenarioPackId !== selectedScenarioPackId
      || visualStyleDraft.elementsPackId !== selectedElementsPackId)
  const configurationDirty = mechanicsDirty || visualStyleDirty
  const [mechanicsDraft, setMechanicsDraft] = useState<Record<string, unknown> | null>(null)
  const [phoneFrame, setPhoneFrame] = useState<ParticipantPhoneFrame>({})
  const [phoneFrameStatus, setPhoneFrameStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [capture, setCapture] = useState(0)
  const [captureFailed, setCaptureFailed] = useState(false)
  const refreshThumbnail = () => {
    setCaptureFailed(false)
    setCapture(value => value + 1)
  }
  const [conditionsDirty, setConditionsDirty] = useState(false)
  const [formDirty, setFormDirty] = useState(false)
  const [section, setSection] = useState<VisibleReviewSection>(initialSection)
  const [actionsTarget, setActionsTarget] = useState<HTMLDivElement | null>(null)
  const [phoneControls, setPhoneControls] = useState<HTMLDivElement | null>(null)
  const [phoneScreen, setPhoneScreen] = useState<HTMLDivElement | null>(null)
  const [phoneFooter, setPhoneFooter] = useState<HTMLDivElement | null>(null)
  const [formSection, setFormSection] = useState<'appearance' | 'registration' | 'questionnaire'>(
    initialSection === 'questionnaire' ? 'questionnaire' : initialSection === 'form' ? 'registration' : 'appearance')
  const [discard, setDiscard] = useState(false)
  const [accessOpen, setAccessOpen] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [deleteUncertain, setDeleteUncertain] = useState(false)
  const [message, setMessage] = useState('')
  const [saveError, setSaveError] = useState(false)
  const [saveUncertain, setSaveUncertain] = useState(false)
  const dialog = useRef<HTMLDivElement>(null)
  const tabList = useRef<HTMLElement>(null)
  useEffect(() => { setVisualStyleDraft(null) }, [gameId, reload])
  useEffect(() => {
    const tabs = tabList.current
    if (tabs && tabs.scrollWidth > tabs.clientWidth) {
      tabs.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
  }, [section, actionsTarget, language])
  const rules = useRef<GameConfigSaveRegistration | null>(null)
  const [rulesReady, setRulesReady] = useState(false)
  const savedPatch = useRef<Record<string, unknown> | null>(null)
  const readSavedPatch = () => savedPatch.current
  const discardDialog = useRef<HTMLDivElement>(null)
  const deleteDialog = useRef<HTMLDivElement>(null)
  const sectionsNeedingSave = useRef(new Set<SetupReviewSection>())
  const registerSave = useCallback((value: GameConfigSaveRegistration | null) => {
    rules.current = value
    setRulesReady(value !== null)
  }, [])
  const sourceBusy = useCallback((source: string, value: boolean) => {
    if (value) busySources.current.add(source)
    else busySources.current.delete(source)
    busyRef.current = busySources.current.size > 0
    setBusy(busyRef.current)
  }, [])
  const changeBusy = useCallback((value: boolean) => sourceBusy('mechanics', value), [sourceBusy])
  const formBusy = useCallback((value: boolean) => sourceBusy('form', value), [sourceBusy])
  const conditionsBusy = useCallback((value: boolean) => sourceBusy('conditions', value), [sourceBusy])
  const raffleBusy = useCallback((value: boolean) => sourceBusy('raffle', value), [sourceBusy])
  const reviewRequired = !!progress && !progress.completed
  const missingSetup = (!!createdId || requireSetup) && !!data && !progress
  const awaitingSetup = (!!createdId || requireSetup) && !data
  const invalidateReview = useCallback((id: SetupReviewSection) => {
    const current = progressRef.current
    if (!current || current.completed || !current.confirmedSections.includes(id)) return
    invalidations.current.add(id)
    setReviewVersion(value => value + 1)
  }, [])
  const markMechanicsDirty = useCallback((dirty: boolean) => {
    setMechanicsDirty(dirty)
    if (dirty) { sectionsNeedingSave.current.add('configuration'); invalidateReview('configuration') }
  }, [invalidateReview])
  useEffect(() => {
    if (configurationDirty) sectionsNeedingSave.current.add('configuration')
    else sectionsNeedingSave.current.delete('configuration')
  }, [configurationDirty])
  const markConditionsDirty = useCallback((dirty: boolean) => {
    setConditionsDirty(dirty)
    if (dirty) { sectionsNeedingSave.current.add('conditions'); invalidateReview('conditions') }
    else sectionsNeedingSave.current.delete('conditions')
  }, [invalidateReview])
  const formReady = useCallback((id: 'appearance' | 'registration' | 'questionnaire', value: boolean) => {
    const key = id === 'registration' ? 'form' : id
    setReady(current => current[key] === value ? current : { ...current, [key]: value })
  }, [])
  const formSectionDirty = useCallback((id: 'appearance' | 'registration' | 'questionnaire', dirty: boolean) => {
    if (dirty) {
      const key = id === 'registration' ? 'form' : id
      sectionsNeedingSave.current.add(key)
      for (const reviewKey of reviewKeys(key)) invalidateReview(reviewKey)
    } else sectionsNeedingSave.current.delete(id === 'registration' ? 'form' : id)
  }, [invalidateReview])
  const conditionsReady = useCallback((value: boolean) => {
    setReady(current => current.conditions === value ? current : { ...current, conditions: value })
  }, [])
  const raffleReady = useCallback((value: boolean) => {
    setReady(current => current.prizes === value ? current : { ...current, prizes: value })
  }, [])
  useEffect(() => {
    if (!gameId || busy || setupError || !progress || progress.completed || !invalidations.current.size) return
    const pending = [...invalidations.current].filter(id => progress.confirmedSections.includes(id))
    if (!pending.length) { invalidations.current.clear(); return }
    sourceBusy('review', true)
    void (async () => {
      try {
        let current = progress
        for (const id of pending) {
          current = await updateSetupReview(gameId, id, false, current.revision)
          progressRef.current = current
          setProgress(current)
          invalidations.current.delete(id)
        }
      } catch {
        setSetupError(t('No se pudo actualizar la revisión. Recarga el progreso antes de continuar.', 'Could not update the review. Reload progress before continuing.'))
      } finally { sourceBusy('review', false) }
    })()
  }, [gameId, busy, setupError, progress, reviewVersion, sourceBusy, t])
  useEffect(() => {
    if (discard) discardDialog.current?.querySelector('button')?.focus()
  }, [discard])
  useEffect(() => {
    if (!deleteConfirm) return
    const background = dialog.current?.querySelectorAll<HTMLElement>('[data-setup-background]') ?? []
    background.forEach(element => element.setAttribute('inert', ''))
    deleteDialog.current?.querySelector<HTMLButtonElement>('button')?.focus()
    return () => background.forEach(element => element.removeAttribute('inert'))
  }, [deleteConfirm])
  useEffect(() => {
    if (!accessOpen) return
    const container = dialog.current
    const background = container?.querySelectorAll<HTMLElement>('[data-setup-background]') ?? []
    background.forEach(element => element.setAttribute('inert', ''))
    return () => {
      background.forEach(element => element.removeAttribute('inert'))
      const trigger = container?.querySelector<HTMLButtonElement>('[data-access-button]')
      if (trigger && !trigger.disabled) trigger.focus()
      else container?.focus()
    }
  }, [accessOpen])

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (busyRef.current || configurationDirty || conditionsDirty || formDirty || reviewRequired || missingSetup || awaitingSetup) {
        event.preventDefault()
        event.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [configurationDirty, conditionsDirty, formDirty, reviewRequired, missingSetup, awaitingSetup])
  useEffect(() => {
    const previousFocus = document.activeElement
    const returnFocus = returnFocusRef?.current
    if (embedded) {
      dialog.current?.focus()
      return () => {
        window.requestAnimationFrame(() => {
          if (previousFocus instanceof HTMLElement && previousFocus !== document.body && previousFocus.isConnected) previousFocus.focus()
          else if (returnFocus?.isConnected) returnFocus.focus()
        })
      }
    }
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const overlay = dialog.current?.parentElement
    const siblings = Array.from(document.body.children).filter(element => element !== overlay && !element.hasAttribute('inert'))
    siblings.forEach(element => element.setAttribute('inert', ''))
    dialog.current?.focus()
    return () => {
      document.body.style.overflow = overflow
      siblings.forEach(element => element.removeAttribute('inert'))
      if (previousFocus instanceof HTMLElement) previousFocus.focus()
    }
  }, [embedded, returnFocusRef])
  useEffect(() => {
    let cancelled = false
    setData(null)
    setReady({})
    sectionsNeedingSave.current.clear()
    setLoadError(false)
    if (!gameId) return
    void getOperatorGameConfiguration(gameId).then(result => {
      if (!cancelled) {
        setData(result)
        if (result.thumbnail && !result.thumbnail.url) refreshThumbnail()
        setProgress(result.game.setupReview)
        if (result.game.setupReview && !result.game.setupReview.completed) {
          const first = VISIBLE_REVIEW_SECTIONS.find(id => !reviewConfirmed(result.game.setupReview!, id)) ?? 'prizes'
          setSection(first)
          if (first === 'appearance' || first === 'form' || first === 'questionnaire')
            setFormSection(first === 'form' ? 'registration' : first)
        }
      }
    }).catch(() => { if (!cancelled) setLoadError(true) })
    return () => { cancelled = true }
  }, [gameId, reload, activityVersion])
  const close = () => {
    if (busyRef.current) return
    if (accessOpen) { setAccessOpen(false); return }
    if (deleteConfirm && !deleteUncertain) {
      setDeleteConfirm(false)
      window.requestAnimationFrame(() => dialog.current?.querySelector<HTMLButtonElement>('[data-delete-setup]')?.focus())
      return
    }
    if (deleteUncertain) { onClose(!!createdId); navigate('/admin/games'); return }
    if (reviewRequired || missingSetup || awaitingSetup) {
      if (gameId && data) setDeleteConfirm(true)
      return
    }
    if (configurationDirty || conditionsDirty || formDirty) setDiscard(true)
    else onClose(!!createdId)
  }
  const closeRef = useRef(close)
  closeRef.current = close
  useEffect(() => inputManager.registerBackInterceptor(() => {
    closeRef.current()
    return true
  }), [])
  const definition = data ? getGameById(data.game.gameType) : undefined
  // T1MER's old component only edits registration, not game mechanics.
  const Component = definition?.id === 'T1MER' ? undefined : definition?.GameConfigComponent
  const readOnly = data?.game.isActive !== true || data.game.lifecycleState !== 'active'
  const settings = useMemo(() => data ? savedGameSettings(data) : {}, [data])
  const previewStyle = visualStyleDraft?.gameId === gameId ? visualStyleDraft : null
  const previewScenario = previewStyle ? previewStyle.visualScenario : data?.visualScenario
  const previewAssets = previewStyle ? previewStyle.visualAssets : data?.visualAssets
  const save = async () => {
    if (!gameId || !data || !configurationDirty || (mechanicsDirty && !rules.current)
      || busyRef.current || readOnly || saveUncertain) return
    const invalid = mechanicsDirty && rules.current?.validate?.()
    if (invalid) { setMessage(invalid); setSaveError(true); return }
    const styleDraft = visualStyleDirty && visualStyleDraft?.gameId === gameId ? visualStyleDraft : null
    savingMechanics.current = true
    changeBusy(true)
    setMessage('')
    try {
      const current = await getOperatorGameConfiguration(gameId)
      if (!current.game.isActive || current.game.lifecycleState !== 'active') throw new Error('GameInactive')
      savedPatch.current = null
      if (mechanicsDirty && rules.current) await rules.current.save()
      let confirmed = await getOperatorGameConfiguration(gameId)
      const patch = readSavedPatch()
      if (mechanicsDirty && (!patch || Object.entries(patch).some(([key, value]) =>
        !['processed', 'cardsCount', 'close'].includes(key)
        && JSON.stringify(confirmed.configuration[key]) !== JSON.stringify(value)))) {
        throw new Error('Configuration update not confirmed')
      }
      if (styleDraft) {
        await patchConfiguration(gameId, confirmed.configRevision, {
          empareja2ScenarioPackId: styleDraft.scenarioPackId,
          empareja2ElementsPackId: styleDraft.elementsPackId,
        })
        confirmed = await getOperatorGameConfiguration(gameId)
        if ((confirmed.empareja2ScenarioPackId ?? null) !== styleDraft.scenarioPackId
          || (confirmed.empareja2ElementsPackId ?? null) !== styleDraft.elementsPackId) {
          throw new Error('Style update not confirmed')
        }
        invalidateReview('configuration')
      }
      if (!mechanicsDirty) setMechanicsVersion(value => value + 1)
      setMechanicsDirty(false)
      setVisualStyleDraft(null)
      sectionsNeedingSave.current.delete('configuration')
      setData(confirmed)
      setSaveError(false)
      setMessage(t('Configuración guardada.', 'Settings saved.'))
      if (confirmed.thumbnail) refreshThumbnail()
    } catch {
      setSaveUncertain(true)
      setSaveError(true)
      setMessage(t('No se pudo confirmar el guardado. Recarga la configuración antes de reintentar.',
        'Could not confirm saving. Reload settings before retrying.'))
    } finally { savingMechanics.current = false; changeBusy(false) }
  }
  const restoreMechanics = async () => {
    if (!gameId || busyRef.current) return
    changeBusy(true)
    try {
      const current = await getOperatorGameConfiguration(gameId)
      setData(current)
      setVisualStyleDraft(null)
      setMechanicsDraft(null)
      savedPatch.current = null
      markMechanicsDirty(false)
      setSaveUncertain(false)
      setSaveError(false)
      setMessage(t('Se ha restaurado la configuración guardada.', 'The saved settings have been restored.'))
      setMechanicsVersion(value => value + 1)
    } catch {
      setSaveError(true)
      setMessage(t('No se pudo restaurar la configuración. Se conservan los cambios pendientes.',
        'Could not restore settings. Pending changes have been retained.'))
    } finally { changeBusy(false) }
  }
  const sectionReady = !!data && !loadError && (section === 'configuration'
    ? (!Component || (rulesReady && !configurationDirty && !saveUncertain && !rules.current?.validate?.()))
    : section === 'prizes' && !getFeaturesByPlan(plan).raffles ? true
    : ready[section] === true)
  const confirmSection = async () => {
    if (!gameId || !progress || busyRef.current || !sectionReady || readOnly || setupError || invalidations.current.size) return
    sourceBusy('review', true)
    try {
      let current = progress
      for (const id of reviewKeys(section)) {
        if (current.confirmedSections.includes(id)) continue
        current = await updateSetupReview(gameId, id, true, current.revision)
        progressRef.current = current
        setProgress(current)
      }
    } catch {
      setSetupError(t('No se pudo confirmar el panel. Recarga el progreso y reintenta.', 'Could not confirm the panel. Reload progress and retry.'))
    } finally { sourceBusy('review', false) }
  }
  const finish = async () => {
    if (!gameId || !data || loadError || !progress || busyRef.current || configurationDirty || formDirty || conditionsDirty
      || setupError || invalidations.current.size || progress.confirmedSections.length !== SETUP_REVIEW_SECTIONS.length) return
    sourceBusy('review', true)
    try {
      const next = await finishSetupReview(gameId, progress.revision)
      setProgress(next)
      onClose(!!createdId)
      navigate(operatorGameHomeUrl(gameId))
    } catch {
      setSetupError(t('No se pudo finalizar la revisión. Recarga el progreso y reintenta.', 'Could not finish the review. Reload progress and retry.'))
    } finally { sourceBusy('review', false) }
  }
  const sections: { id: VisibleReviewSection; label: string }[] = [
    { id: 'appearance', label: 'Home' },
    { id: 'form', label: t('Registro', 'Registration') },
    { id: 'configuration', label: t('Juego', 'Game') },
    { id: 'questionnaire', label: t('Cuestionario', 'Questionnaire') },
    { id: 'conditions', label: t('Premios', 'Prizes') },
    { id: 'prizes', label: t('Sorteo', 'Raffle') },
  ]
  const selectSection = (id: VisibleReviewSection) => {
    if (busyRef.current || deleteConfirm || deleteUncertain) return
    if (reviewRequired) {
      const firstPending = VISIBLE_REVIEW_SECTIONS.findIndex(item => !reviewConfirmed(progress, item)
        || reviewKeys(item).some(key => invalidations.current.has(key)))
      if (firstPending >= 0 && VISIBLE_REVIEW_SECTIONS.indexOf(id) > firstPending && id !== section) return
    }
    if (id === 'appearance' || id === 'form' || id === 'questionnaire') {
      setFormSection(id === 'form' ? 'registration' : id)
    }
    setSection(id)
  }
  const confirmedCount = progress ? VISIBLE_REVIEW_SECTIONS.filter(id => reviewConfirmed(progress, id)).length : 0
  const allConfirmed = !!progress && confirmedCount === VISIBLE_REVIEW_SECTIONS.length
  const firstPending = progress ? VISIBLE_REVIEW_SECTIONS.findIndex(id => !reviewConfirmed(progress, id)
    || reviewKeys(id).some(key => invalidations.current.has(key))) : -1
  const locked = (id: VisibleReviewSection) => reviewRequired && firstPending >= 0
    && VISIBLE_REVIEW_SECTIONS.indexOf(id) > firstPending && id !== section
  const reviewActionDisabled = busy || !data || loadError || !!setupError || missingSetup || !progress
    || invalidations.current.size > 0 || discard || deleteConfirm || deleteUncertain || readOnly
    || !allConfirmed || configurationDirty || formDirty || conditionsDirty
  const continueDisabled = busy || !sectionReady || readOnly || !!setupError || missingSetup
    || invalidations.current.size > 0 || discard || deleteConfirm || deleteUncertain
    || (firstPending >= 0 && VISIBLE_REVIEW_SECTIONS.indexOf(section) > firstPending)
  useEffect(() => {
    if (!reviewRequired || reviewConfirmed(progress, section) || continueDisabled
      || sectionsNeedingSave.current.has(section)) return
    void confirmSection()
  })
  const deleteGame = async () => {
    if (!gameId || !data || busyRef.current || deleteUncertain) return
    sourceBusy('deletion', true)
    setDeleteError('')
    try {
      const current = await getOperatorGame(gameId)
      const activity = current.isActive !== false ? await setOperatorGameActive(gameId, false) : current
      if (activity.lifecycleState !== 'inactive') throw new Error('Event closure not confirmed')
      await archiveOperatorGame(gameId)
      await deleteOperatorGamePermanently(gameId, data.game.gameName)
      onClose(!!createdId)
      navigate('/admin/games')
    } catch {
      setDeleteUncertain(true)
      setDeleteError(t(
        'No se confirmó el borrado. La partida puede haber quedado pausada o archivada. Vuelve a partidas y comprueba su estado antes de reintentar; el borrado puede estar bloqueado por premios o entregas pendientes.',
        'Deletion was not confirmed. The event may now be paused or archived. Return to events and check its status before retrying; pending prizes or deliveries may block deletion.',
      ))
    } finally { sourceBusy('deletion', false) }
  }
  const Title = embedded ? 'h1' : 'h2'
  const statusGame = eventStatus ?? data?.game
  const eventState = statusGame?.lifecycleState === 'closing' || (!statusGame?.lifecycleState && statusGame?.rewardState === 'closing')
    ? 'closing' : statusGame?.isActive === true ? 'active' : statusGame?.isActive === false ? 'paused' : 'unknown'
  const eventStateLabel = eventState === 'active' ? t('Activa', 'Active')
    : eventState === 'closing' ? t('Partida cerrándose', 'Event closing')
      : eventState === 'paused' ? t('Partida pausada', 'Event paused') : t('Estado no disponible', 'Status unavailable')
  const phoneTargets = { controls: phoneControls, screen: phoneScreen, footer: phoneFooter }
  const showPhone = section === 'form' || section === 'configuration' || section === 'questionnaire' || section === 'conditions'
  const content = <div ref={dialog} lang={language} role={embedded ? 'region' : 'dialog'} aria-modal={embedded ? undefined : true} aria-labelledby="event-config-title" tabIndex={-1}
      className={embedded
        ? 'admin-dialog game-configuration flex min-h-0 w-full flex-1 flex-col'
        : `admin-dialog game-configuration flex max-h-[92dvh] w-full ${gameId ? 'h-[92dvh] max-w-7xl' : 'max-w-4xl'} flex-col rounded-3xl shadow-xl`}
      onKeyDown={event => {
        if (event.key === 'Escape') { event.stopPropagation(); close() }
        if (event.key !== 'Tab' || (embedded && !deleteConfirm && !discard)) return
        const controls = Array.from((deleteConfirm ? deleteDialog.current : discard ? discardDialog.current : dialog.current)?.querySelectorAll<HTMLElement>(
          'a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]',
        ) ?? []).filter(element => !element.closest('fieldset:disabled') && !element.closest('[hidden]')
          && !element.closest('details:not([open])'))
        const first = controls[0], last = controls[controls.length - 1]
        if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) {
          event.preventDefault(); last?.focus()
        } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog.current)) {
          event.preventDefault(); first?.focus()
        }
      }}>
      {accessOpen && gameId && <EventAccessDialog gameId={gameId} onClose={() => setAccessOpen(false)} />}
      <header data-setup-background className="configuration-header">
        <div className="configuration-heading">
        <Title id="event-config-title">{!gameId
          ? `${t('Crear partida', 'Create event')}${gameType ? ` · ${getGameById(gameType)?.name ?? gameType}` : ''}`
          : data ? data.game.gameName : t('Cargando configuración…', 'Loading settings…')}</Title>
        {statusGame && <span className={`rounded-full px-3 py-1 text-xs font-semibold ${eventState === 'active'
          ? 'bg-[#e2f4eb] text-[#205e50]' : eventState === 'closing' ? 'bg-amber-100 text-amber-900' : 'bg-stone-100 text-stone-700'}`}>
          {eventStateLabel}
        </span>}
        {eventActions && <div {...(!data || busy || configurationDirty || conditionsDirty || formDirty || discard || deleteConfirm || deleteUncertain || reviewRequired || missingSetup || awaitingSetup ? { inert: '' } : {})}
          className={!data || busy || configurationDirty || conditionsDirty || formDirty || discard || deleteConfirm || deleteUncertain || reviewRequired || missingSetup || awaitingSetup ? 'opacity-50' : ''}>
          {eventActions}
        </div>}
        </div>
        {preferences}
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {(reviewRequired || missingSetup || awaitingSetup) && <button type="button"
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-[#101011] disabled:opacity-50"
            disabled={reviewActionDisabled}
            onClick={() => void finish()}>
            <AdminIcon name="open" className="h-4 w-4" />
            {t('Jugar', 'Play')}
          </button>}
          {progress && reviewRequired && <div role="progressbar"
            aria-label={t('Progreso de configuración', 'Setup progress')}
            aria-valuemin={0} aria-valuemax={sections.length} aria-valuenow={confirmedCount}
            className="min-w-20 text-sm font-medium tabular-nums">
            <span>{confirmedCount}/{sections.length}</span>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-current/10">
              <div className="h-full bg-primary" style={{ width: `${confirmedCount / sections.length * 100}%` }} />
            </div>
          </div>}
          {embedded
            ? <button type="button" data-delete-setup
              className="inline-flex items-center gap-2 rounded-xl border border-current/20 px-4 py-2 disabled:opacity-50"
              disabled={busy || discard || deleteConfirm || deleteUncertain || (!!gameId && (reviewRequired || missingSetup || awaitingSetup) && !data)}
              onClick={close}>
              <span aria-hidden="true">←</span>{t('Atrás', 'Back')}
            </button>
            : <IconButton icon="remove" data-delete-setup label={t('Cerrar configuración', 'Close settings')} type="button"
              disabled={busy || discard || deleteConfirm || deleteUncertain || (!!gameId && (reviewRequired || missingSetup || awaitingSetup) && !data)}
              onClick={close} />}
        </div>
      </header>
      {gameId && capture > 0 && <EventThumbnailJob key={`${gameId}:${capture}`} gameId={gameId} force
        onComplete={image => { setCapture(0); setCaptureFailed(!image) }} />}
      {captureFailed && <div role="status" className="flex flex-wrap items-center gap-3 px-5 py-2 text-sm">
        {t('No se pudo generar la miniatura. Puedes seguir configurando la partida.', 'Thumbnail failed. You can continue editing.')}
        <button type="button" className="underline" onClick={refreshThumbnail}>{t('Reintentar miniatura', 'Retry thumbnail')}</button>
      </div>}
      {deleteConfirm && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        onClick={event => event.stopPropagation()}>
        <div ref={deleteDialog} role="alertdialog" aria-modal="true" aria-labelledby="delete-setup-title" aria-describedby="delete-setup-description"
          className="admin-dialog game-configuration max-h-[90dvh] w-full max-w-lg space-y-4 overflow-y-auto rounded-xl border border-red-500/40 p-5 shadow-xl">
          <h3 id="delete-setup-title" className="font-semibold">{t(`¿Eliminar ${data?.game.gameName ?? ''}?`, `Delete ${data?.game.gameName ?? ''}?`)}</h3>
          <p id="delete-setup-description">{t('La partida se pausará, archivará y borrará definitivamente. Se perderán sus datos locales; las operaciones externas ya iniciadas pueden continuar. Premios o entregas pendientes pueden impedir el borrado.',
            'The event will be paused, archived and permanently deleted. Local data will be lost; external operations already started may continue. Pending prizes or deliveries may prevent deletion.')}</p>
          {deleteError && <p role="alert">{deleteError}</p>}
          {deleteUncertain
            ? <button type="button" className="rounded-lg border border-current/20 px-4 py-2" onClick={() => { onClose(!!createdId); navigate('/admin/games') }}>{t('Volver a partidas', 'Return to events')}</button>
            : <div className="flex gap-3">
              <button type="button" disabled={busy} className="rounded-lg border border-current/20 px-4 py-2" onClick={close}>{t('No', 'No')}</button>
              <button type="button" disabled={busy || !data} data-tone="danger"
                className="rounded-lg border border-red-500/40 bg-red-500/20 px-4 py-2 disabled:opacity-50"
                onClick={() => void deleteGame()}>{t('Sí, eliminar', 'Yes, delete')}</button>
            </div>}
        </div>
      </div>}
      <div data-setup-background className="configuration-body flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 pb-3 sm:px-5 sm:pb-5">
        {(reviewRequired || missingSetup || awaitingSetup) && (missingSetup || setupError) && <div className="space-y-2">
          {missingSetup && <p role="alert">{t('El backend no devolvió el progreso de configuración. Actualízalo y recarga.', 'The backend did not return setup progress. Update it and reload.')}</p>}
          {setupError && <p role="alert">{setupError}</p>}
          {(setupError || missingSetup) && <IconButton icon="reload" label={t('Recargar progreso', 'Reload progress')} disabled={busy}
            onClick={() => {
              if (!gameId) return
              sourceBusy('review', true)
              void getOperatorGameConfiguration(gameId).then(result => {
                setProgress(result.game.setupReview)
                setSetupError('')
                setReviewVersion(value => value + 1)
              }).catch(() => setSetupError(t('No se pudo recargar el progreso.', 'Could not reload progress.')))
                .finally(() => sourceBusy('review', false))
            }} />}
        </div>}
        {saveUncertain && <div className="flex justify-end"><IconButton icon="reload" label={t('Recargar configuración', 'Reload settings')} disabled={busy} onClick={() => {
          if (configurationDirty
            && !window.confirm(t('Se descartarán los cambios sin guardar del juego.', 'Unsaved game changes will be discarded.'))) return
          void restoreMechanics()
        }} /></div>}
        {busy && <p role="status">{t('Guardando…', 'Saving…')}</p>}
        {discard && <div ref={discardDialog} role="alertdialog" aria-label={t('Descartar cambios', 'Discard changes')} className="configuration-panel flex flex-wrap items-center gap-3">
          <p>{t('Hay cambios sin guardar. ¿Quieres descartarlos y cerrar?', 'There are unsaved changes. Discard them and close?')}</p>
          <button type="button" disabled={busy} className="rounded-xl border border-red-500/40 px-3 py-2 text-red-400" onClick={() => {
            if (!busyRef.current) onClose(!!createdId)
          }}>{t('Descartar y cerrar', 'Discard and close')}</button>
          <button type="button" className="rounded-xl bg-primary px-3 py-2 font-medium text-black" onClick={() => {
            setDiscard(false)
            dialog.current?.focus()
          }}>{t('Seguir editando', 'Keep editing')}</button>
        </div>}
        {!gameId && <GameGate showHeaderLogo={false} initialGame={gameType ? getGameById(gameType) : undefined}
          createOnly onBusyChange={changeBusy} onGameCreated={(_name, id) => {
            setCreatedId(id)
            onCreated?.(id)
            dialog.current?.focus()
          }} />}
        {gameId && !data && !loadError && <p role="status">{t('Cargando configuración…', 'Loading settings…')}</p>}
        {loadError && <div role="alert"><p>{t('No se pudo cargar esta partida. Comprueba tu sesión y el backend.', 'Could not load this event. Check your session and backend.')}</p>
          <div className="mt-3 flex justify-end"><IconButton icon="reload" label={t('Reintentar', 'Retry')} onClick={() => setReload(value => value + 1)} /></div>
        </div>}
        {gameId && data && <>
          {readOnly && <p role="status">{t('Solo lectura: esta partida está inactiva o en proceso de cierre.', 'Read only: this event is inactive or closing.')}</p>}
          <div className="admin-toolbar configuration-toolbar sticky top-0 z-20 shrink-0">
          <nav ref={tabList} role="tablist" aria-label={t('Secciones de configuración', 'Settings sections')}
            className="flex min-w-0 flex-1 gap-1 overflow-x-auto p-1"
            onKeyDown={event => {
              const index = sections.findIndex(item => item.id === section)
              const available = sections.filter(item => !locked(item.id))
              const currentIndex = available.findIndex(item => item.id === sections[index].id)
              const target = event.key === 'ArrowRight' ? available[(currentIndex + 1) % available.length]
                : event.key === 'ArrowLeft' ? available[(currentIndex + available.length - 1) % available.length]
                : event.key === 'Home' ? available[0] : event.key === 'End' ? available[available.length - 1] : undefined
              if (!target || busyRef.current || discard || deleteConfirm || deleteUncertain) return
              event.preventDefault()
              selectSection(target.id)
              event.currentTarget.querySelector<HTMLButtonElement>(`#event-tab-${target.id}`)?.focus()
            }}>
            {sections.map(({ id, label }) => (
              <button key={id} type="button" role="tab" id={`event-tab-${id}`}
                aria-selected={section === id} aria-controls={`event-panel-${id}`}
                aria-label={label}
                tabIndex={section === id ? 0 : -1}
                disabled={busy || discard || deleteConfirm || deleteUncertain || locked(id)}
                onClick={() => selectSection(id)}
                className="min-h-11 shrink-0 rounded-xl px-3 text-sm font-medium disabled:cursor-not-allowed">
                {label}
              </button>
            ))}
          </nav>
          <div ref={setActionsTarget} role="group" aria-label={t('Acciones de configuración', 'Settings actions')}
            className="ml-auto flex shrink-0 items-center gap-2 empty:hidden">
            <IconButton icon="qr" label={t('Accesos y códigos QR', 'Access links and QR codes')}
              data-access-button className="!h-11 !w-11"
              disabled={busy || configurationDirty || conditionsDirty || formDirty || discard || deleteConfirm || deleteUncertain || reviewRequired || missingSetup || awaitingSetup}
              onClick={() => setAccessOpen(true)} />
            {section === 'configuration' && configurationDirty && <span role="status">{t('Sin guardar', 'Unsaved')}</span>}
            {section === 'configuration' && !readOnly && <SaveButton iconOnly
              disabled={busy || saveUncertain || !configurationDirty || discard || deleteConfirm || deleteUncertain} onClick={() => void save()}>
              {t('Guardar configuración', 'Save configuration')}
            </SaveButton>}
          </div>
          </div>
          <div className={`configuration-content min-h-0 flex-1 ${showPhone ? 'configuration-content--phone' : ''}`}>
          <section role="tabpanel" id="event-panel-configuration" aria-labelledby="event-tab-configuration"
            hidden={section !== 'configuration'} tabIndex={0} className="min-h-0 flex-1">
            <div className="configuration-panel h-full space-y-4 lg:overflow-y-auto">
            <h3 className="font-semibold">{t('Ajustes del juego', 'Game settings')}</h3>
            {data.game.gameType === 'EMPAREJA2' && user?.empareja2StylesEnabled
              ? <PrivateStyleChoices
                selectedScenarioPackId={selectedScenarioPackId}
                selectedElementsPackId={selectedElementsPackId}
                disabled={readOnly || busy || saveUncertain || discard || deleteConfirm || deleteUncertain}
                onSelectionChange={updateVisualStylePreview} />
              : data.game.gameType === 'EMPAREJA2' && (data.visualScenario || data.visualAssets?.card)
              ? <div className="grid grid-cols-2 gap-3">
                {data.visualScenario
                  ? <img className="h-32 w-full object-contain" alt={t('Escenario', 'Scene')} src={data.visualScenario.url} />
                  : <div className="h-32 rounded-lg"
                    style={{ background: 'radial-gradient(circle at 50% 24%, #fcfaf4 0%, #f5efe2 55%, #ebe2cf 100%)' }} />}
                {data.visualAssets?.card
                  ? <img className="h-32 w-full object-contain" alt={t('Elementos', 'Elements')} src={data.visualAssets.card.url} />
                  : <img className="h-32 w-full object-contain" alt={t('Elementos originales', 'Original elements')} src="/games/empareja2/elements.webp" />}
              </div>
              : <DefaultStyleChoices gameType={data.game.gameType} style={data.gameStyle} />}
            {Component ? <>
              <fieldset className="min-w-0" disabled={readOnly || busy || saveUncertain || discard || deleteConfirm || deleteUncertain}
                onChangeCapture={() => { markMechanicsDirty(true); setMessage('') }}
                onClickCapture={event => {
                  const target = event.target as HTMLElement
                  if (target.closest('button:not([data-preview-retry])')) { markMechanicsDirty(true); setMessage('') }
                }}>
                <Component key={mechanicsVersion} gameId={gameId} gameName={data.game.gameName} settings={settings} settingsLoaded configRevision={data.configRevision}
                  readOnly={readOnly} onBusyChange={changeBusy} onDirtyChange={markMechanicsDirty} onChange={(patch: unknown) => {
                    if (typeof patch === 'object' && patch !== null) savedPatch.current = { ...patch }
                  }} registerSave={registerSave} onDraftChange={setMechanicsDraft} />
              </fieldset>
            </> : <p>{t('Este juego no tiene ajustes de mecánica editables.', 'This game has no editable mechanic settings.')}</p>}
            {message && <p role={saveError ? 'alert' : 'status'}>{message}</p>}
            </div>
            <ConfigurationPhonePreview targets={{ ...phoneTargets, active: section === 'configuration' }}>
              <div className="configuration-play h-full">
                {!Component || mechanicsDraft
                  ? <GamePlayPreview gameType={data.game.gameType} settings={Component ? mechanicsDraft! : settings} gameId={gameId}
                    controlsTarget={phoneControls}
                    frame={{ ...phoneFrame, gameStyle: data.gameStyle, visualScenario: previewScenario, visualAssets: previewAssets, prizeCatalog: data.prizeCatalog }} />
                  : <p role="status">{t('Esperando una configuración del juego cargada correctamente.', 'Waiting for successfully loaded game settings.')}</p>}
              </div>
            </ConfigurationPhonePreview>
          </section>
          <section role="tabpanel"
            id={`event-panel-${formSection === 'registration' ? 'form' : formSection}`}
            aria-labelledby={`event-tab-${formSection === 'registration' ? 'form' : formSection}`}
            hidden={section !== 'appearance' && section !== 'form' && section !== 'questionnaire'}
            tabIndex={0} className="min-h-0 flex-1">
            <ConfigurationActionsContext.Provider value={{ target: actionsTarget,
              active: section === 'appearance' || section === 'form' || section === 'questionnaire', disabled: busy || discard || deleteConfirm || deleteUncertain }}>
            <fieldset disabled={busy || discard || deleteConfirm || deleteUncertain} className="h-full min-h-0 w-full min-w-0">
              <GameFormSettings gameId={gameId} gameName={data.game.gameName} readOnly={readOnly} section={formSection} prizeCatalog={data.prizeCatalog} prizeNotification={data.game.prizeNotification} onFrameChange={setPhoneFrame} onFrameStatusChange={setPhoneFrameStatus}
                phonePreview={{ ...phoneTargets, active: section === 'form' || section === 'questionnaire' }}
                stageSettings={mechanicsDraft ?? settings} gameStyle={data.gameStyle}
                visualScenario={data.visualScenario} visualAssets={data.visualAssets}
                onBusyChange={formBusy} onDirtyChange={setFormDirty} onReadyChange={formReady} onSectionDirtyChange={formSectionDirty}
                onSaved={id => {
                  sectionsNeedingSave.current.delete(id === 'registration' ? 'form' : id)
                  if (data.thumbnail && id !== 'appearance') refreshThumbnail()
                }} />
            </fieldset>
            </ConfigurationActionsContext.Provider>
          </section>
          <section role="tabpanel" id="event-panel-conditions" aria-labelledby="event-tab-conditions"
            hidden={section !== 'conditions'} tabIndex={0} className="min-h-0 flex-1">
            <ConfigurationActionsContext.Provider value={{ target: actionsTarget, active: section === 'conditions', disabled: busy || discard || deleteConfirm || deleteUncertain }}>
            <fieldset disabled={busy || discard || deleteConfirm || deleteUncertain} className="h-full min-h-0 min-w-0">
              <PrizeConditionsPanel data={data} readOnly={readOnly} frame={{ ...phoneFrame, gameStyle: data.gameStyle, visualScenario: data.visualScenario, visualAssets: data.visualAssets, stageSettings: mechanicsDraft ?? settings }} frameStatus={phoneFrameStatus} language={language}
                phonePreview={{ ...phoneTargets, active: section === 'conditions' }}
                onBusyChange={conditionsBusy} onDirtyChange={markConditionsDirty} onReadyChange={conditionsReady}
                onSaved={data.thumbnail ? refreshThumbnail : undefined} />
            </fieldset>
            </ConfigurationActionsContext.Provider>
          </section>
          <section role="tabpanel" id="event-panel-prizes" aria-labelledby="event-tab-prizes"
            hidden={section !== 'prizes'} tabIndex={0} className="mx-auto w-full max-w-5xl"
            onChangeCapture={() => invalidateReview('prizes')}>
            <ConfigurationActionsContext.Provider value={{ target: actionsTarget, active: section === 'prizes', disabled: busy || discard || deleteConfirm || deleteUncertain }}>
            <fieldset disabled={busy || discard || deleteConfirm || deleteUncertain} className="min-w-0">
            {readOnly
              ? <p>{t('Los sorteos solo están disponibles en partidas activas.', 'Raffles are only available for active events.')}</p>
              : getFeaturesByPlan(plan).raffles
                ? <Raffle embedded onBack={() => undefined} onClose={() => undefined}
                  onBusyChange={raffleBusy} onReadyChange={raffleReady} onVisibilitySaved={() => {
                    invalidateReview('prizes')
                    sectionsNeedingSave.current.delete('prizes')
                  }} gameId={gameId} gameType={definition?.id} />
                : <p>{t('Disponible en el plan Event 24h.', 'Available on the Event 24h plan.')}</p>}
            </fieldset>
            </ConfigurationActionsContext.Provider>
          </section>
          <aside hidden={!showPhone} {...(busy || discard || deleteConfirm || deleteUncertain ? { inert: '' } : {})}
            aria-label={t('Vista previa en móvil', 'Phone preview')}
            className="configuration-phone-panel configuration-panel">
            <h3 className="font-semibold">{t('Vista previa', 'Preview')}</h3>
            <div ref={setPhoneControls} className="configuration-phone-controls" />
            <div className="configuration-phone-space">
              <div className="configuration-phone">
                <div className="configuration-phone-camera" aria-hidden="true" />
                <div className="configuration-phone-screen" role="region"
                  aria-label={t('Pantalla del móvil', 'Phone screen')} tabIndex={0} ref={setPhoneScreen} />
              </div>
            </div>
            <div ref={setPhoneFooter} className="configuration-phone-footer" />
          </aside>
          </div>
        </>}
      </div>
    </div>
  if (embedded) return content
  return createPortal(<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-6"
    onClick={event => { if (event.target === event.currentTarget) close() }}>
    {content}
  </div>, document.body)
}
