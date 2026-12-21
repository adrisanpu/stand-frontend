import { useEffect, useState } from 'react'
import { api } from '../../api/api'
import { useEventConfiguration } from '../../api/eventConfiguration'
import type { GameConfigProps } from '../../core/types'
import { saveErrorMessage, useGameConfigSaveRegistration } from '../../core/settings/gameConfigSave'
import { useOperatorLanguage } from '../../core/shell/operatorLanguage'
import SaveButton from '../../core/ui/SaveButton'
import { localizeOperatorMessage } from '../operatorText'
import { DEFAULT_STACK_CONFIG, isStackConfig, STACK_SCENARIOS, STACK_SKINS, type StackConfig, type StackSkin } from './stackLogic'
import { STACK_BACKDROPS } from './stackVisuals'
import { StyleChoices, StyleImage } from '../StyleChoices'
import BlockPreview from './BlockPreview'
import { useMechanicsDraft } from '../useMechanicsDraft'

const FIELDS = [
  { key: 'initialSpeed', label: 'Velocidad inicial', min: 0.1, step: 0.1 },
  { key: 'speedIncrement', label: 'Incremento por bloque', min: 0, step: 0.01 },
  { key: 'maxSpeed', label: 'Velocidad máxima', min: 0.1, step: 0.1 },
  { key: 'perfectTolerance', label: 'Tolerancia Perfect', min: 0, step: 0.01 },
] as const

const SKIN_LABELS: Record<StackSkin, string> = {
  blocks: 'Bloques de colores',
  pizza: 'Pizza',
  baklava: 'Baklava de pistacho',
}

export default function StackGameConfig({ gameId, settings, settingsLoaded, configRevision, access, onChange, onDraftChange, registerSave, readOnly }: GameConfigProps) {
  const { loaded: loadRevision, save: saveConfiguration } = useEventConfiguration(gameId, configRevision, registerSave ? access : undefined)
  const { t } = useOperatorLanguage()
  const [config, setConfig] = useState<StackConfig>(settingsLoaded ? settings ?? {} : DEFAULT_STACK_CONFIG)
  const [status, setStatus] = useState<'loading' | 'ready' | 'saving' | 'saved' | 'error'>(settingsLoaded ? 'ready' : 'loading')
  const [message, setMessage] = useState('')
  const skin = config.skin ?? 'blocks'
  const scenario = config.scenario ?? skin
  useMechanicsDraft(status === 'loading' || status === 'error' ? null : config, onDraftChange)

  useEffect(() => {
    if (settingsLoaded) return
    let cancelled = false
    if (!gameId) {
      setStatus('ready')
      return
    }
    setStatus('loading')
    void api.get<{ configRevision: number; game?: { type?: { STACK?: unknown } } }>(`/v2/events/${encodeURIComponent(gameId)}`)
      .then((data) => {
        if (cancelled) return
        loadRevision(data)
        if (!isStackConfig(data.game?.type?.STACK)) throw new Error('El servidor no devolvió una configuración válida de STACK.')
        setConfig(data.game.type.STACK)
        setStatus('ready')
      })
      .catch((cause: unknown) => {
        if (cancelled) return
        setStatus('error')
        setMessage(cause instanceof Error ? cause.message : 'No se pudo cargar la configuración.')
      })
    return () => { cancelled = true }
  }, [gameId, settingsLoaded, loadRevision])

  const validate = () => {
    if (status === 'loading') return t('La configuración de STACK aún se está cargando.', 'The STACK configuration is still loading.')
    if (status === 'error') return message || t('No se pudo cargar la configuración.', 'Could not load the configuration.')
    if (!gameId || !isStackConfig(config)) return t('Revisa las velocidades y la tolerancia antes de guardar.', 'Check the speeds and tolerance before saving.')
    return null
  }

  const persist = async () => {
    const invalid = validate()
    if (invalid || !gameId) throw new Error(invalid ?? t('Revisa las velocidades y la tolerancia antes de guardar.', 'Check the speeds and tolerance before saving.'))
    const settings = {
      initialSpeed: config.initialSpeed,
      speedIncrement: config.speedIncrement,
      maxSpeed: config.maxSpeed,
      perfectTolerance: config.perfectTolerance,
      skin, scenario,
    }
    await saveConfiguration({ settings: { stack: settings } })
    onChange(settings)
  }

  const embedded = useGameConfigSaveRegistration(registerSave, { validate, save: persist })

  const save = async () => {
    if (!gameId || !isStackConfig(config)) {
      setMessage(t('Revisa las velocidades y la tolerancia antes de guardar.', 'Check the speeds and tolerance before saving.'))
      return
    }
    setStatus('saving')
    setMessage('')
    try {
      await persist()
      setStatus('saved')
      setMessage(t('Configuración guardada. Se aplicará a los nuevos intentos.', 'Configuration saved. It will apply to new attempts.'))
    } catch (cause) {
      setStatus('ready')
      setMessage(saveErrorMessage(cause, t('No se pudo guardar la configuración.', 'Could not save the configuration.')))
    }
  }

  return (
    <div className="space-y-4">
      {status === 'loading' && <p role="status">{t('Cargando configuración...', 'Loading configuration...')}</p>}
      <fieldset className="min-w-0 space-y-4" disabled={readOnly || status === 'loading' || status === 'error' || status === 'saving'}>
        <StyleChoices legend={t('Escenario', 'Scene')} value={scenario}
          onChange={id => { setConfig({ ...config, scenario: id }); setMessage('') }}
          options={STACK_SCENARIOS.map(id => ({
            id, label: id === 'blocks' ? t('Bloques', 'Blocks') : id === 'pizza' ? 'Pizza' : 'Baklava',
            preview: <StyleImage src={STACK_BACKDROPS[id]} cover />,
          }))} />
        <StyleChoices legend={t('Aspecto de las piezas', 'Piece appearance')} value={skin}
          onChange={id => { setConfig({ ...config, skin: id, scenario }); setMessage('') }}
          options={STACK_SKINS.map(id => ({
            id, label: t(SKIN_LABELS[id], id === 'blocks' ? 'Color blocks' : id === 'pizza' ? 'Pizza' : 'Pistachio baklava'),
            preview: <BlockPreview skin={id} />,
          }))} />
      </fieldset>
      <div className="grid grid-cols-2 gap-3 rounded-xl border border-white/10 p-3">
        {FIELDS.map(({ key, label, min, step }) => (
          <label key={key} className="min-w-0 flex flex-col gap-1">
            <span className="text-sm">{t(label, key === 'initialSpeed' ? 'Initial speed' : key === 'speedIncrement' ? 'Increment per block' : key === 'maxSpeed' ? 'Maximum speed' : 'Perfect tolerance')}</span>
            <input
              type="number"
              min={min}
              step={step}
              value={Number.isFinite(config[key]) ? config[key] : ''}
              disabled={status === 'loading' || status === 'error' || status === 'saving'}
              onChange={(event) => {
                setConfig({ ...config, [key]: event.target.valueAsNumber })
                setMessage('')
              }}
              className="mt-auto w-full min-w-0 rounded-xl border border-white/10 bg-white/5 px-3 py-3"
            />
          </label>
        ))}
      </div>
      {message && <p role={status === 'saved' ? 'status' : 'alert'} className="text-sm">{localizeOperatorMessage(message, t)}</p>}
      {!embedded && (
        <SaveButton
          type="button"
          onClick={() => void save()}
          disabled={!gameId || status === 'loading' || status === 'error' || status === 'saving' || !isStackConfig(config)}
          className="w-full"
        >
          {status === 'saving' ? t('Guardando...', 'Saving...') : t('Guardar configuración', 'Save configuration')}
        </SaveButton>
      )}
    </div>
  )
}
