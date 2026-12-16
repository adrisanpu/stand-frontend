import { useEffect, useState } from 'react'
import { api } from '../../api/api'
import type { GameConfigProps } from '../../core/types'
import { useOperatorLanguage } from '../../core/shell/operatorLanguage'
import { useGameConfigSaveRegistration, saveErrorMessage } from '../../core/settings/gameConfigSave'
import SaveButton from '../../core/ui/SaveButton'
import { useMechanicsDraft } from '../useMechanicsDraft'
import { CROSS_CHARACTERS, DEFAULT_CROSS_CONFIG, isCrossConfig, type CrossConfig } from './crossTypes'

export default function CrossGameConfig({
  gameId, settings, settingsLoaded, readOnly, onChange, onDirtyChange, onDraftChange, registerSave,
}: GameConfigProps) {
  const { t } = useOperatorLanguage()
  const [config, setConfig] = useState<CrossConfig | null>(() => settingsLoaded
    ? (isCrossConfig(settings) ? settings : null) : gameId ? null : DEFAULT_CROSS_CONFIG)
  const [failed, setFailed] = useState(Boolean(settingsLoaded && !config))
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  useMechanicsDraft(config, onDraftChange)

  useEffect(() => {
    if (settingsLoaded || !gameId) return
    let cancelled = false
    setFailed(false)
    setConfig(null)
    void api.get<{ game?: { type?: { CROSS?: unknown } } }>(`/v1/game?gameId=${encodeURIComponent(gameId)}`)
      .then(data => {
        if (cancelled) return
        const saved = data.game?.type?.CROSS
        if (isCrossConfig(saved)) setConfig(saved)
        else setFailed(true)
      }, () => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [gameId, settingsLoaded])

  const invalid = t('No se pudo cargar la configuración de CROSS.', 'Could not load CROSS settings.')
  const validate = () => gameId && config ? null : invalid
  const save = async () => {
    if (!gameId || !config || readOnly) throw new Error(invalid)
    await api.put('/v1/game', { gameId, settings: { cross: config } })
    onChange(config)
    onDirtyChange?.(false)
  }
  const embedded = useGameConfigSaveRegistration(registerSave, { validate, save })
  if (failed) return <p role="alert">{invalid}</p>
  if (!config) return <p role="status">{t('Cargando configuración...', 'Loading settings...')}</p>
  const update = (field: 'character' | 'scenario', value: string) => {
    const next = { ...config, [field]: value }
    if (!isCrossConfig(next)) return
    setConfig(next)
    onDirtyChange?.(true)
    setMessage('')
  }
  return <fieldset disabled={readOnly || saving} className="space-y-4">
    <label className="block text-sm">{t('Personaje para todos los jugadores', 'Character for all players')}
      <select className="stack-prize-select mt-1 w-full rounded-xl border p-3" value={config.character}
        onChange={event => update('character', event.target.value)}>
        {Object.entries(CROSS_CHARACTERS).map(([id, name]) =>
          <option key={id} value={id}>{id === 'blue-cube' ? t(name, 'Blue cube') : name}</option>)}
      </select>
    </label>
    <label className="block text-sm">{t('Escenario', 'Scene')}
      <select className="stack-prize-select mt-1 w-full rounded-xl border p-3" value={config.scenario}
        onChange={event => update('scenario', event.target.value)}>
        <option value="barcelona">{t('Barcelona · Atardecer voxel', 'Barcelona · Voxel sunset')}</option>
        <option value="salamandra">{t('Salamandra · Noche navideña', 'Salamandra · Christmas night')}</option>
      </select>
    </label>
    {message && <p role="status">{message}</p>}
    {!embedded && <SaveButton type="button" disabled={!gameId} onClick={async () => {
      setSaving(true)
      try { await save(); setMessage(t('Configuración guardada.', 'Settings saved.')) }
      catch (error) { setMessage(saveErrorMessage(error, t('No se pudo guardar.', 'Could not save.'))) }
      finally { setSaving(false) }
    }}>{t('Guardar configuración', 'Save settings')}</SaveButton>}
  </fieldset>
}
