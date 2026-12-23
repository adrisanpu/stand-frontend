import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { api } from '../../api/api'
import { instagramApi } from '../../api/instagramApi'
import { useEventConfiguration } from '../../api/eventConfiguration'
import { getOperatorGameConfiguration, type OperatorGameConfiguration } from '../../api/operatorGames'
import type { ParticipantPhoneFrame } from '../participant/ParticipantPhonePreview'
import { useOperatorLanguage } from '../shell/operatorLanguage'
import ConfigurationActions from '../ui/ConfigurationActions'
import SaveButton from '../ui/SaveButton'
import PrizeDeliveryPreview from './PrizeDeliveryPreview'
import PrizeNotificationSettings, { DEFAULT_PRIZE_NOTIFICATION, type PrizeNotification } from './PrizeNotificationSettings'
import RewardConditions from './RewardConditions'
import type { ConditionsSaveController, PrizePreviewState } from './prizePreviewTypes'
import type { ConfigurationPhoneTargets } from './ConfigurationPhonePreview'

function readChannels(response: { ok?: boolean; game?: { prizeNotification?: PrizeNotification } }): PrizeNotification {
  if (response?.ok !== true || !response.game) throw new Error('Invalid game response')
  const value = response.game.prizeNotification ?? DEFAULT_PRIZE_NOTIFICATION
  if (typeof value.play !== 'boolean' || typeof value.email !== 'boolean'
    || (value.instagram !== undefined && typeof value.instagram !== 'boolean')
    || (!value.play && !value.email && !value.instagram)
    || (value.instagram && (value.play || value.email)))
    throw new Error('Invalid notification channels')
  return { play: value.play, email: value.email && !value.play, ...(value.instagram ? { instagram: true } : {}) }
}

const sameChannels = (a: PrizeNotification, b: PrizeNotification) =>
  a.play === b.play && a.email === b.email && (a.instagram === true) === (b.instagram === true)

export default function PrizeConditionsPanel({ data, readOnly, headerAside, frame, frameStatus, language, onBusyChange, onDirtyChange, onReadyChange, onSaved, phonePreview }: {
  data: OperatorGameConfiguration
  readOnly: boolean
  headerAside: ReactNode
  frame: ParticipantPhoneFrame
  frameStatus: 'loading' | 'ready' | 'error'
  language: 'es' | 'en'
  phonePreview?: ConfigurationPhoneTargets
  onBusyChange: (busy: boolean) => void
  onDirtyChange: (dirty: boolean) => void
  onReadyChange: (ready: boolean) => void
  onSaved?: () => void
}) {
  const { t } = useOperatorLanguage()
  const [confirmed, setConfirmed] = useState<PrizeNotification | null>(null)
  const [draft, setDraft] = useState<PrizeNotification | null>(null)
  const [channelError, setChannelError] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [loading, setLoading] = useState(true)
  const [instagramCapability, setInstagramCapability] = useState(false)
  const [instagramConnection, setInstagramConnection] = useState<'loading' | 'ready' | 'disconnected' | 'error'>('loading')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  const [preview, setPreview] = useState<PrizePreviewState>({ status: 'loading', prizes: [] })
  const [controller, setController] = useState<ConditionsSaveController | null>(null)
  const [conditionDirty, setConditionDirty] = useState(false)
  const [conditionReady, setConditionReady] = useState(false)
  const [conditionUncertain, setConditionUncertain] = useState(false)
  const [conditionReload, setConditionReload] = useState(0)
  const [reloadingConditions, setReloadingConditions] = useState(false)
  const savingRef = useRef(false)
  const alive = useRef(true)
  const requestId = useRef(0)
  const draftRef = useRef(draft)
  draftRef.current = draft
  const translate = useRef(t)
  translate.current = t
  const gameId = data.game.gameId
  const { loaded: loadRevision, save: saveConfiguration } = useEventConfiguration(gameId)
  const channelDirty = !!draft && !!confirmed && !sameChannels(draft, confirmed)
  const dirty = conditionDirty || channelDirty || uncertain || conditionUncertain

  const loadChannels = useCallback(async (preserveDraft: boolean) => {
    const request = ++requestId.current
    setLoading(true)
    setChannelError(false)
    try {
      const response = await api.get<{ ok?: boolean; configRevision: number; game?: { prizeNotification?: PrizeNotification; instagramDmAvailable?: boolean } }>(
        `/v2/events/${encodeURIComponent(gameId)}/configuration`)
      const value = readChannels(response)
      if (!alive.current || request !== requestId.current) return
      loadRevision(response)
      setConfirmed(value)
      setInstagramCapability(response.game?.instagramDmAvailable === true)
      if (!preserveDraft) setDraft(value)
      setUncertain(false)
      if (preserveDraft && draftRef.current) setMessage({
        error: false,
        text: sameChannels(value, draftRef.current)
          ? translate.current('Los canales coinciden con el servidor.', 'The channels match the server.')
          : translate.current('Canales comprobados; quedan cambios sin guardar.', 'Channels checked; unsaved changes remain.'),
      })
    } catch {
      if (alive.current && request === requestId.current) setChannelError(true)
    } finally {
      if (alive.current && request === requestId.current) setLoading(false)
    }
  }, [gameId, loadRevision])

  useEffect(() => {
    alive.current = true
    setConfirmed(null)
    setDraft(null)
    setUncertain(false)
    void loadChannels(false)
    return () => { alive.current = false; requestId.current += 1 }
  }, [loadChannels])
  useEffect(() => {
    if (!instagramCapability) return
    let active = true
    setInstagramConnection('loading')
    instagramApi.getConnection().then(connection => {
      if (active) setInstagramConnection(connection.connected && connection.webhookSubscribed ? 'ready' : 'disconnected')
    }).catch(() => { if (active) setInstagramConnection('error') })
    return () => { active = false }
  }, [gameId, instagramCapability])
  useEffect(() => { onDirtyChange(dirty) }, [dirty, onDirtyChange])
  useEffect(() => {
    onReadyChange(conditionReady && !dirty && !!confirmed && !loading && !channelError && !saving)
  }, [conditionReady, dirty, confirmed, loading, channelError, saving, onReadyChange])

  const conditionsBusy = useCallback((value: boolean) => {
    if (!savingRef.current) onBusyChange(value)
  }, [onBusyChange])
  const save = async () => {
    if (savingRef.current || readOnly || !draft || !confirmed || loading || channelError || uncertain || conditionUncertain
      || !controller || (conditionDirty && !controller.canSave)) return
    savingRef.current = true
    setSaving(true)
    onBusyChange(true)
    setMessage(null)
    let conditionsSaved = false
    try {
      try {
        const current = await getOperatorGameConfiguration(gameId)
        if (!current.game.isActive || current.game.lifecycleState !== 'active') throw new Error('GameInactive')
      } catch {
        setMessage({ error: true, text: t('No se pudo confirmar que la partida esté activa. No se han enviado cambios.',
          'Could not confirm the event is active. No changes were submitted.') })
        return
      }
      if (conditionDirty) {
        const result = await controller.save()
        conditionsSaved = result !== 'unconfirmed'
        if (result !== 'saved') {
          setMessage({ error: true, text: result === 'saved-needs-refresh'
            ? t('Las condiciones se guardaron, pero necesitan recargarse. Los canales no se han enviado.', 'Conditions were saved but need to be reloaded. Notification channels were not submitted.')
            : t('No se pudo confirmar el guardado de las condiciones. Los canales no se han enviado.', 'Conditions could not be confirmed. Notification channels were not submitted.') })
          return
        }
      }
      if (channelDirty) {
        try {
          const response = await saveConfiguration({ prizeNotification: draft })
          if (response?.ok !== true || response.game?.gameId !== gameId
            || !response.game.prizeNotification || !sameChannels(response.game.prizeNotification, draft))
            throw new Error('Notification update not confirmed')
          setConfirmed(draft)
        } catch {
          setUncertain(true)
          setMessage({ error: true, text: conditionsSaved
            ? t('Las condiciones se guardaron, pero no se pudo confirmar el guardado de los canales. Comprueba el estado antes de reintentar.',
              'Conditions were saved, but notification channels could not be confirmed. Check their state before retrying.')
            : t('No se pudo confirmar el guardado de los canales. Comprueba el estado antes de reintentar.',
              'Notification channels could not be confirmed. Check their state before retrying.') })
          return
        }
      }
      setMessage({ error: false, text: t('Premios guardados.', 'Prizes saved.') })
      onSaved?.()
    } catch {
      setConditionUncertain(true)
      setMessage({ error: true, text: t('No se pudo confirmar el estado de las condiciones. Recárgalas antes de volver a guardar.',
        'The state of the conditions could not be confirmed. Reload them before saving again.') })
    } finally {
      savingRef.current = false
      setSaving(false)
      onBusyChange(false)
    }
  }

  return <div className={phonePreview ? 'h-full min-h-0' : 'configuration-split grid lg:grid-cols-2'}>
    <div className={`configuration-panel space-y-4 lg:overflow-y-auto ${phonePreview ? 'h-full' : ''}`}>
      {loading && <p role="status">{t('Cargando canales de entrega…', 'Loading delivery channels…')}</p>}
      {channelError && <p role="alert">{t('No se pudieron cargar los canales de entrega.', 'Could not load delivery channels.')}</p>}
      {(channelError || uncertain) && <button type="button" className="underline" disabled={saving}
        onClick={() => void loadChannels(!!draft)}>{t('Comprobar canales', 'Check channels')}</button>}
      {draft && <PrizeNotificationSettings value={draft} readOnly={readOnly || loading || saving || uncertain || channelError}
        instagramAvailable={instagramCapability && instagramConnection === 'ready'}
        onChange={value => { setDraft(value); setMessage(null) }} />}
      {!loading && draft && !instagramCapability && <p className="text-xs text-textSub">
        {t('La entrega por Instagram no está habilitada en este entorno.', 'Instagram delivery is not enabled in this environment.')}
      </p>}
      {instagramCapability && instagramConnection !== 'ready' && <p role={instagramConnection === 'error' ? 'alert' : 'status'} className="text-xs text-textSub">
        {instagramConnection === 'loading' ? t('Comprobando conexión de Instagram…', 'Checking Instagram connection…')
          : instagramConnection === 'error' ? t('No se pudo comprobar la conexión de Instagram.', 'Could not check the Instagram connection.')
          : t('Conecta Instagram y activa el webhook para usar esta vía.', 'Connect Instagram and activate the webhook to use this channel.')}
      </p>}
      {conditionUncertain && <button type="button" className="underline" disabled={saving || reloadingConditions} onClick={() => {
        if (!window.confirm(t('Se descartarán los cambios de condiciones sin guardar.', 'Unsaved condition changes will be discarded.'))) return
        setReloadingConditions(true)
        setConditionReload(value => value + 1)
      }}>{t('Recargar condiciones', 'Reload conditions')}</button>}
      <RewardConditions data={data} readOnly={readOnly || conditionUncertain}
        onBusyChange={conditionsBusy} onDirtyChange={setConditionDirty} onReadyChange={setConditionReady}
        onPreviewChange={setPreview} onSaveControllerChange={setController} reloadToken={conditionReload}
        onReloadComplete={success => {
          setReloadingConditions(false)
          if (success) {
            setConditionUncertain(false)
            setMessage(null)
          } else setMessage({ error: true, text: t('No se pudieron restaurar las condiciones. Se conservan los cambios pendientes.',
            'Could not restore the conditions. Pending changes have been retained.') })
        }} />
      {message && <p role={message.error ? 'alert' : 'status'}>{message.text}</p>}
      {!readOnly && <ConfigurationActions>
        {(conditionDirty || channelDirty) && <span role="status">{t('Sin guardar', 'Unsaved')}</span>}
        <SaveButton iconOnly
        disabled={saving || loading || channelError || uncertain || conditionUncertain || !draft || !confirmed || !controller
          || (!conditionDirty && !channelDirty) || (conditionDirty ? !controller.canSave : !conditionReady)}
        onClick={() => void save()}>{t('Guardar premios', 'Save prizes')}</SaveButton></ConfigurationActions>}
    </div>
    <PrizeDeliveryPreview state={preview} channels={draft} gameType={data.game.gameType} headerAside={headerAside}
      frame={frame} frameStatus={frameStatus} language={language} phonePreview={phonePreview} />
  </div>
}
