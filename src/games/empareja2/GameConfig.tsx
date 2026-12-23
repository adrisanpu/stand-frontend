import { useState, useEffect, useRef } from 'react'
import type { GameConfigProps } from '../../core/types'
import { api } from '../../api/api'
import { useEventConfiguration } from '../../api/eventConfiguration'
import { saveErrorMessage, useGameConfigSaveRegistration } from '../../core/settings/gameConfigSave'
import { useOperatorLanguage } from '../../core/shell/operatorLanguage'
import SaveButton from '../../core/ui/SaveButton'
import { localizeOperatorMessage } from '../operatorText'
import { useMechanicsDraft } from '../useMechanicsDraft'
import Catalog from './Catalog'
import ContributionEditor from './ContributionEditor'
import { newId, uploadDrafts, validateDrafts, type DraftPair, type PairVisibility } from './contributions'

export type Empareja2Settings = {
  numPairs?: number
  selectedPairIds?: string[] | null
  emailRequired?: boolean
}

interface GameDataResponse {
  ok: boolean
  game?: {
    gameId: string
    gameName: string
    gameType: string
    participantFields?: { email?: { required?: boolean } }
  }
  settings?: { empareja2?: Empareja2Settings }
  empareja2CatalogPairCount?: number
}

export default function Empareja2GameConfig(props: GameConfigProps) {
  return <PairSettings key={props.gameId} {...props} />
}

function PairSettings({ gameId, settings, settingsLoaded, configRevision, access, onChange, onDraftChange, registerSave }: GameConfigProps) {
  const { loaded: loadRevision, save: saveConfiguration } = useEventConfiguration(gameId, configRevision, registerSave ? access : undefined)
  const { t } = useOperatorLanguage()
  const [numPairsInput, setNumPairsInput] = useState<string>(
    (settings as Empareja2Settings | null)?.numPairs != null
      ? String((settings as Empareja2Settings).numPairs)
      : ''
  )
  const [catalogPairCount, setCatalogPairCount] = useState<number | null>(settingsLoaded ? settings?.catalogPairCount ?? null : null)
  const [emailRequired, setEmailRequired] = useState(true)
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'success' | 'error'>('idle')
  const [saveMessage, setSaveMessage] = useState<string>('')
  const [loaded, setLoaded] = useState(settingsLoaded || !gameId)
  const [loadError, setLoadError] = useState('')
  const [draftPairs, setDraftPairs] = useState<DraftPair[]>([])
  const [visibility, setVisibility] = useState<PairVisibility>('private')
  const [selectNew, setSelectNew] = useState(true)
  const [selectedIds, setSelectedIds] = useState<string[] | null | undefined>(settings?.selectedPairIds)
  const [catalogRevision, setCatalogRevision] = useState(0)
  const operationId = useRef<string | null>(null)
  const [pendingPublication, setPendingPublication] = useState<{
    operationId: string
    numPairs: number
    visibility: PairVisibility
    selectNewPairs: boolean
    selectedPairIds?: string[] | null
    expectedRevision?: number
    pairs: Array<Array<{ name: string; imageKey: string }>>
  } | null>(null)
  const storedNumPairs = (settings as Empareja2Settings | null)?.numPairs
  const selection = selectedIds === undefined ? {} : { selectedPairIds: selectedIds }
  const maxPairs = catalogPairCount ?? 50
  const numPairsValue = numPairsInput.trim() === ''
    ? maxPairs
    : Math.min(maxPairs, Math.max(1, Math.floor(Number(numPairsInput)) || 1))
  const numPairs = selectedIds?.length ?? numPairsValue
  useMechanicsDraft(loaded ? {
    numPairs,
    ...selection,
    catalogPairCount,
  } : null, onDraftChange)

  useEffect(() => {
    if (storedNumPairs != null) setNumPairsInput(String(storedNumPairs))
  }, [storedNumPairs])

  useEffect(() => {
    if (!gameId || settingsLoaded) return
    let cancelled = false
    setLoaded(false)
    setLoadError('')
    ;(async () => {
      try {
        const data = await api.get<GameDataResponse & { configRevision: number }>(`/v2/events/${encodeURIComponent(gameId)}`)
        if (cancelled) return
        loadRevision(data)
        if (!data.ok || !data.game) throw new Error('No se pudo cargar la configuración.')
        if (data.empareja2CatalogPairCount != null) setCatalogPairCount(data.empareja2CatalogPairCount)
        const backend = data.settings?.empareja2
        setSelectedIds(backend?.selectedPairIds)
        if (backend?.numPairs != null) setNumPairsInput(String(backend.numPairs))
        const pf = data.game?.participantFields
        if (pf?.email?.required != null) setEmailRequired(Boolean(pf.email.required))
        setLoaded(true)
      } catch (cause) {
        if (!cancelled) setLoadError(cause instanceof Error ? cause.message : 'No se pudo cargar la configuración.')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [gameId, settingsLoaded, loadRevision])

  const validate = () => {
    if (!loaded) return loadError || t('La configuración del juego aún se está cargando.', 'The game configuration is still loading.')
    if (draftPairs.length && !gameId) return t('Guarda primero la partida para añadir parejas.', 'Save the game before adding pairs.')
    if (draftPairs.length && catalogPairCount == null) return t('El catálogo aún no está listo para añadir parejas.', 'The catalog is not ready to accept new pairs.')
    if (!numPairs && !(draftPairs.length && selectNew)) return t('Selecciona al menos una pareja para la partida.', 'Select at least one pair for this game.')
    return validateDrafts(draftPairs)
  }

  const persist = async () => {
    const invalid = validate()
    if (invalid) throw new Error(invalid)
    const newSettings: Empareja2Settings = {
      numPairs,
      ...selection,
      ...(!registerSave ? { emailRequired } : {}),
    }
    if (gameId) {
      if (draftPairs.length) {
        let publication = pendingPublication
        if (!publication) {
          let expectedRevision = configRevision
          if (!registerSave || access) {
            const saved = await saveConfiguration(registerSave ? {} : { participantFields: { email: { required: emailRequired } } })
            expectedRevision = saved.configRevision
          }
          operationId.current ??= newId()
          const pairs = await uploadDrafts(gameId, draftPairs, visibility)
          publication = {
            operationId: operationId.current, numPairs, pairs, visibility, selectNewPairs: selectNew,
            expectedRevision, ...(numPairs === 0 ? { selectedPairIds: [] } : selection),
          }
          setPendingPublication(publication)
        }
        let result: { ok: boolean; selectedPairIds?: string[]; configRevision?: number }
        try {
          result = await api.put<typeof result>(`/v2/events/${encodeURIComponent(gameId)}/catalog`, { gameId, ...publication })
        } catch (error) {
          const status = (error as { status?: number }).status
          if (status != null && status >= 400 && status < 500) {
            setPendingPublication(null)
            operationId.current = null
          }
          throw error
        }
        if (!result?.ok) throw new Error(t('No se pudieron guardar las parejas.', 'Could not save the pairs.'))
        if (result.configRevision != null) loadRevision({ configRevision: result.configRevision })
        if (result.selectedPairIds) {
          setSelectedIds(result.selectedPairIds)
          newSettings.selectedPairIds = result.selectedPairIds
          newSettings.numPairs = result.selectedPairIds.length
        }
        setNumPairsInput(String(newSettings.numPairs))
        if (publication.visibility === 'shared') setCatalogPairCount((count) => count == null ? count : count + draftPairs.length)
        setVisibility('private')
        setSelectNew(true)
        setDraftPairs([])
        setCatalogRevision((revision) => revision + 1)
        operationId.current = null
        setPendingPublication(null)
      } else {
        await saveConfiguration({
          ...(!registerSave ? { participantFields: { email: { required: emailRequired } } } : {}),
          settings: { empareja2: { numPairs, ...selection } },
        })
      }
    }
    // A null selection removes the stored field; the host confirms the saved shape.
    if (newSettings.selectedPairIds === null) newSettings.selectedPairIds = undefined
    onChange(newSettings)
  }

  const embedded = useGameConfigSaveRegistration(registerSave, { validate, save: persist })

  const handleSave = async () => {
    if (!loaded) return
    setSaveStatus('idle')
    setSaveMessage('')

    if (gameId) {
      setSaveStatus('saving')
      setSaveMessage(t('Guardando...', 'Saving...'))
      try {
        await persist()
        setSaveStatus('success')
        setSaveMessage(t('Configuración guardada correctamente.', 'Configuration saved successfully.'))
        setTimeout(() => {
          setSaveStatus('idle')
          setSaveMessage('')
        }, 3000)
      } catch (e: unknown) {
        setSaveStatus('error')
        setSaveMessage(saveErrorMessage(e, t('Error al guardar en el servidor', 'Error saving to the server')))
      }
    } else {
      await persist()
      setSaveStatus('success')
      setSaveMessage(t('Configuración guardada.', 'Configuration saved.'))
      setTimeout(() => {
        setSaveStatus('idle')
        setSaveMessage('')
      }, 3000)
    }
  }

  const sliderDisabled = catalogPairCount == null

  return (
    <div className="empareja2-settings space-y-6 rounded-xl bg-surface p-4 text-textMain">
      {loadError && <p role="alert" className="text-sm text-red-300">{localizeOperatorMessage(loadError, t)}</p>}
      {!loaded && !loadError && <p role="status">{t('Cargando configuración...', 'Loading configuration...')}</p>}
      <div className="space-y-4">
        {selectedIds != null ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p><strong>{selectedIds.length}</strong> {t('parejas para esta partida', 'pairs for this game')}</p>
            <button type="button" className="underline" disabled={pendingPublication != null}
              onClick={() => setSelectedIds(null)}>
              {t('Usar solo parejas compartidas por dificultad', 'Use shared pairs by difficulty only')}
            </button>
          </div>
        ) : <div>
          <div className="mb-2 flex items-center gap-2">
            <label className="block text-sm font-medium text-textMain" htmlFor="empareja2-difficulty-range">
              {t('Dificultad para encontrar a tu pareja', 'Difficulty finding your match')}
            </label>
          </div>
          {sliderDisabled ? (
            <p className="text-sm text-textSub py-2">{t('Cargando número de parejas del catálogo...', 'Loading the number of pairs in the catalog...')}</p>
          ) : maxPairs > 0 && (
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1">
              <div className="min-w-0">
                <div className="mb-1 flex justify-between text-xs text-textSub">
                  <span>{t('+fácil', '+easy')}</span>
                  <span>{t('+difícil', '+hard')}</span>
                </div>
                <input
                  id="empareja2-difficulty-range"
                  type="range"
                  min={1}
                  max={maxPairs}
                  value={numPairsValue}
                  onChange={(e) => setNumPairsInput(e.target.value)}
                  disabled={sliderDisabled || pendingPublication != null}
                  className="empareja2-difficulty-slider h-3 w-full rounded-full appearance-none cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                  aria-label={t('Número de parejas (dificultad)', 'Number of pairs (difficulty)')}
                />
              </div>
              <p className="shrink-0 text-sm text-textMain text-right">
                <strong>{numPairsValue}</strong> {numPairsValue === 1 ? t('pareja seleccionada', 'pair selected') : t('parejas seleccionadas', 'pairs selected')}
              </p>
            </div>
          )}
        </div>}

        {pendingPublication && <p role="status" className="text-sm text-amber-300">
          {t('Publicación pendiente de confirmación. Vuelve a guardar para comprobarla sin duplicar parejas.', 'Publication is awaiting confirmation. Save again to check it without duplicating pairs.')}
        </p>}
        {gameId && <fieldset disabled={!loaded || pendingPublication != null || saveStatus === 'saving'} className="min-w-0 space-y-4">
          <ContributionEditor pairs={draftPairs} visibility={visibility} onVisibilityChange={setVisibility}
            selectNew={selectNew} onSelectNew={setSelectNew} onChange={(pairs) => {
              operationId.current = null
              if (!pairs.length) {
                setVisibility('private')
                setSelectNew(true)
              }
              setDraftPairs(pairs)
            }} />
          <Catalog gameId={gameId} selected={sliderDisabled ? null : numPairsValue} selectedIds={selectedIds}
            onSelection={setSelectedIds} revision={catalogRevision} onPublishedCount={setCatalogPairCount} />
        </fieldset>}

        {!embedded && <div className="space-y-3 border-t border-current/10 pt-4">
          <p className="text-sm font-medium text-textMain">{t('Datos del participante', 'Participant information')}</p>
          <label className="flex items-center gap-2 text-sm text-textMain">
            <input type="checkbox" checked={emailRequired} onChange={(e) => setEmailRequired(e.target.checked)} />
            {t('Email obligatorio (CRM / contacto)', 'Email required (CRM / contact)')}
          </label>
        </div>}
      </div>

      {saveStatus !== 'idle' && (
        <div
          className={`rounded-xl px-4 py-3 text-sm border ${
            saveStatus === 'error'
              ? 'bg-red-500/20 text-red-300 border-red-500/30'
              : saveStatus === 'success'
                ? 'bg-green-500/20 text-green-300 border-green-500/30'
                : 'bg-[rgba(176,38,255,0.15)] text-neonMagenta border-[rgba(176,38,255,0.3)]'
          }`}
        >
          {saveStatus === 'saving' && (
            <span className="inline-block w-3 h-3 rounded-full bg-current animate-pulse mr-2 align-middle" />
          )}
          {localizeOperatorMessage(saveMessage, t)}
        </div>
      )}

      {!embedded && (
        <SaveButton
          type="button"
          onClick={handleSave}
          disabled={!loaded || saveStatus === 'saving'}
          className="w-full"
        >
          {saveStatus === 'saving' ? t('Guardando...', 'Saving...') : t('Guardar configuración', 'Save configuration')}
        </SaveButton>
      )}
    </div>
  )
}
