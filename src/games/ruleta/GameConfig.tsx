import { useEffect, useMemo, useRef, useState } from 'react'
import type { GameConfigProps } from '../../core/types'
import { useGameConfigSaveRegistration } from '../../core/settings/gameConfigSave'
import { useOperatorLanguage } from '../../core/shell/operatorLanguage'
import SaveButton from '../../core/ui/SaveButton'
import IconButton from '../../core/ui/IconButton'
import { api } from '../../api/api'
import { useEventConfiguration } from '../../api/eventConfiguration'
import {
  DEFAULT_RULETA_CONFIG,
  isRuletaConfig,
  MAX_RULETA_PANELS,
  MAX_RULETA_TOTAL_WEIGHT,
  type RuletaPanelConfig,
  type RuletaSettings,
} from './ruletaLogic'
import { useMechanicsDraft } from '../useMechanicsDraft'

export type { RuletaPanelConfig, RuletaSettings } from './ruletaLogic'

type SharedPrizeItem = {
  id: string
  name: string
  imageUrl?: string
}

type InventoryEntry = {
  id: string
  inventory?: {
    initialized?: boolean
    available?: number
    assigned?: number
  }
}

function normalizeReservations(
  panels: RuletaPanelConfig[],
  reservations: Record<string, number>,
): Record<string, number> | undefined {
  const referenced = new Set(
    panels.map((p) => p.sharedPrizeId?.trim()).filter((id): id is string => Boolean(id)),
  )
  if (referenced.size === 0) return undefined
  const out: Record<string, number> = {}
  for (const pid of referenced) {
    const val = reservations[pid]
    if (typeof val === 'number' && Number.isInteger(val) && val >= 0) {
      out[pid] = val
    }
  }
  return Object.keys(out).length > 0 ? out : undefined
}

function buildPayload(panels: RuletaPanelConfig[], reservations: Record<string, number>): RuletaSettings {
  const cleanPanels: RuletaPanelConfig[] = panels.map((panel) => ({
    id: panel.id,
    label: panel.label,
    ...(panel.color ? { color: panel.color } : {}),
    count: panel.count,
    ...(panel.sharedPrizeId?.trim() ? { sharedPrizeId: panel.sharedPrizeId.trim() } : {}),
  }))
  const cleanReservations = normalizeReservations(cleanPanels, reservations)
  return cleanReservations
    ? { panels: cleanPanels, prizeReservations: cleanReservations }
    : { panels: cleanPanels }
}

export default function RuletaGameConfig({
  gameId,
  settings,
  settingsLoaded,
  configRevision,
  access,
  readOnly,
  onChange,
  onDraftChange,
  registerSave,
}: GameConfigProps) {
  const { loaded: loadRevision, save: saveConfiguration } = useEventConfiguration(gameId, configRevision, registerSave ? access : undefined)
  const { t } = useOperatorLanguage()
  const translateRef = useRef(t)
  translateRef.current = t

  const [panels, setPanels] = useState<RuletaPanelConfig[]>(() => {
    if (settingsLoaded && Array.isArray(settings?.panels) && settings.panels.length > 0) {
      return settings.panels
    }
    return DEFAULT_RULETA_CONFIG.panels
  })
  const [prizeReservations, setPrizeReservations] = useState<Record<string, number>>(() => {
    if (settingsLoaded && settings?.prizeReservations && typeof settings.prizeReservations === 'object') {
      return { ...settings.prizeReservations }
    }
    return {}
  })
  const [catalog, setCatalog] = useState<SharedPrizeItem[]>([])
  const [catalogLoaded, setCatalogLoaded] = useState(false)
  const [inventoryById, setInventoryById] = useState<Record<string, { initialized?: boolean; available?: number }>>({})
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(settingsLoaded ? 'ready' : 'loading')
  const [message, setMessage] = useState('')
  const [saveFailed, setSaveFailed] = useState(false)
  const [reload, setReload] = useState(0)
  const [saving, setSaving] = useState(false)

  const draftPayload = useMemo(
    () => (status === 'ready' ? buildPayload(panels, prizeReservations) : null),
    [panels, prizeReservations, status],
  )
  useMechanicsDraft(draftPayload, onDraftChange)

  useEffect(() => {
    let cancelled = false
    void Promise.resolve(api.get<{ ok?: boolean; catalog?: SharedPrizeItem[] }>('/v2/prizes/catalog'))
      .then((res) => {
        if (cancelled) return
        setCatalog(Array.isArray(res?.catalog) ? res.catalog : [])
        setCatalogLoaded(true)
      })
      .catch(() => {
        if (cancelled) return
        setCatalog([])
        setCatalogLoaded(true)
      })
    void Promise.resolve(api.get<{ ok?: boolean; catalog?: InventoryEntry[] }>('/v2/prizes/inventory'))
      .then((res) => {
        if (cancelled || !Array.isArray(res?.catalog)) return
        const map: Record<string, { initialized?: boolean; available?: number }> = {}
        for (const item of res.catalog) {
          if (item?.id && item.inventory) {
            map[item.id] = {
              initialized: item.inventory.initialized,
              available: item.inventory.available,
            }
          }
        }
        setInventoryById(map)
      })
      .catch(() => {
        // Inventory overview is informational; never block config editing if unavailable.
      })
    return () => { cancelled = true }
  }, [reload])

  useEffect(() => {
    if (settingsLoaded) return
    let cancelled = false
    setStatus('loading')
    setMessage('')
    void api.get<{ configRevision: number; game?: { type?: { RULETA?: unknown } } }>(`/v2/events/${encodeURIComponent(gameId ?? '')}`)
      .then((data) => {
        if (cancelled) return
        loadRevision(data)
        const config = data.game?.type?.RULETA
        if (!isRuletaConfig(config)) {
          throw new Error(translateRef.current('Configuración RULETA no válida.', 'Invalid RULETA configuration.'))
        }
        setPanels(config.panels)
        setPrizeReservations(config.prizeReservations ? { ...config.prizeReservations } : {})
        setStatus('ready')
      })
      .catch((cause: unknown) => {
        if (cancelled) return
        setStatus('error')
        setMessage(
          cause instanceof Error
            ? cause.message
            : translateRef.current('No se pudo cargar la configuración.', 'Could not load settings.'),
        )
      })
    return () => { cancelled = true }
  }, [gameId, reload, settingsLoaded, loadRevision])

  const linkedPrizes = useMemo(() => {
    const groups = new Map<string, { prizeId: string; panelLabels: string[] }>()
    for (const panel of panels) {
      const pid = panel.sharedPrizeId?.trim()
      if (!pid) continue
      const existing = groups.get(pid)
      if (existing) existing.panelLabels.push(panel.label || panel.id)
      else groups.set(pid, { prizeId: pid, panelLabels: [panel.label || panel.id] })
    }
    return Array.from(groups.values())
  }, [panels])

  const totalWeight = useMemo(() => panels.reduce((sum, panel) => sum + (panel.count || 0), 0), [panels])

  const handleAddPanel = () => {
    if (panels.length >= MAX_RULETA_PANELS) return
    const newId = `p_${Date.now()}_${panels.length + 1}`
    setPanels([
      ...panels,
      {
        id: newId,
        label: t(`Panel ${panels.length + 1}`, `Panel ${panels.length + 1}`),
        color: '#B91C1C',
        count: 1,
      },
    ])
  }

  const handleDeletePanel = (id: string) => {
    if (panels.length <= 1) return
    setPanels((prev) => prev.filter((panel) => panel.id !== id))
  }

  const handlePanelChange = (
    id: string,
    field: keyof RuletaPanelConfig,
    value: string | number | undefined,
  ) => {
    setPanels((prev) => prev.map((panel) => {
      if (panel.id !== id) return panel
      if (field === 'sharedPrizeId') {
        const nextPrizeId = typeof value === 'string' && value.trim() ? value.trim() : undefined
        const matchedPrize = nextPrizeId ? catalog.find((item) => item.id === nextPrizeId) : undefined
        const shouldAutofillLabel = matchedPrize && (!panel.label.trim() || /^Panel \d+$/i.test(panel.label.trim()))
        if (nextPrizeId) {
          setPrizeReservations((current) => (
            current[nextPrizeId] !== undefined ? current : { ...current, [nextPrizeId]: 1 }
          ))
        }
        return {
          ...panel,
          sharedPrizeId: nextPrizeId,
          ...(shouldAutofillLabel ? { label: matchedPrize.name } : {}),
        }
      }
      return { ...panel, [field]: value }
    }))
  }

  const handleReservationChange = (prizeId: string, raw: string) => {
    const parsed = Number.parseInt(raw, 10)
    const nextValue = Number.isNaN(parsed) ? 0 : Math.max(0, parsed)
    setPrizeReservations((prev) => ({ ...prev, [prizeId]: nextValue }))
  }

  const validate = () => {
    if (status !== 'ready') {
      return t('La configuración RULETA no está lista.', 'RULETA settings are not ready.')
    }
    const payload = buildPayload(panels, prizeReservations)
    if (!isRuletaConfig(payload)) {
      return t(
        `Revisa los paneles: máximo ${MAX_RULETA_PANELS} y peso total ${MAX_RULETA_TOTAL_WEIGHT}, con etiquetas y colores válidos.`,
        `Check panels: at most ${MAX_RULETA_PANELS} and total weight ${MAX_RULETA_TOTAL_WEIGHT}, with valid labels and colors.`,
      )
    }
    return null
  }

  const handleSave = async () => {
    const invalid = validate()
    if (invalid) throw new Error(invalid)
    const newSettings = buildPayload(panels, prizeReservations)
    const response = await saveConfiguration({
      settings: { ruleta: newSettings },
    })
    if (response.ok !== true) throw new Error(t('No se pudo guardar RULETA.', 'Could not save RULETA.'))
    onChange(newSettings)
  }

  const embedded = useGameConfigSaveRegistration(registerSave, { validate, save: handleSave })

  const save = async () => {
    setSaving(true)
    setMessage('')
    setSaveFailed(false)
    try {
      await handleSave()
      setMessage(t('Configuración guardada.', 'Settings saved.'))
    } catch (cause) {
      setSaveFailed(true)
      setMessage(cause instanceof Error ? cause.message : t('No se pudo guardar RULETA.', 'Could not save RULETA.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      {status === 'loading' && <p role="status">{t('Cargando configuración...', 'Loading settings...')}</p>}
      {message && <p role={status === 'error' || saveFailed ? 'alert' : 'status'}>{message}</p>}
      {status === 'error' && (
        <div className="flex justify-end">
          <IconButton
            icon="reload"
            label={t('Reintentar carga', 'Retry loading')}
            onClick={() => setReload((value) => value + 1)}
          />
        </div>
      )}

      <fieldset disabled={status !== 'ready' || saving || Boolean(readOnly)} className="space-y-6">
        <div className="text-xs text-gray-400">
          {t(
            `Peso total en la ruleta: ${totalWeight}/${MAX_RULETA_TOTAL_WEIGHT} (define la probabilidad relativa de cada casilla, no el stock del premio).`,
            `Total wheel weight: ${totalWeight}/${MAX_RULETA_TOTAL_WEIGHT} (defines relative probability per panel, separate from prize stock).`,
          )}
        </div>

        <div className="space-y-4">
          {panels.map((panel, index) => {
            const linked = Boolean(panel.sharedPrizeId)
            return (
              <div
                key={panel.id}
                className="p-4 rounded-xl bg-[rgba(255,255,255,0.05)] border border-white/10 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-gray-300">
                    {t(`Panel ${index + 1}`, `Panel ${index + 1}`)}
                  </span>
                  {panels.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleDeletePanel(panel.id)}
                      className="p-1.5 rounded-lg bg-red-500/20 border border-red-500/30 hover:bg-red-500/30 transition-colors"
                      aria-label={t('Eliminar panel', 'Delete panel')}
                    >
                      <svg className="w-4 h-4 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor={`ruleta-panel-mode-${panel.id}`}
                      className="block text-xs text-gray-400 mb-1"
                    >
                      {t('Tipo de casilla', 'Panel type')}
                    </label>
                    <select
                      id={`ruleta-panel-mode-${panel.id}`}
                      value={linked ? 'prize' : 'text'}
                      onChange={(e) => {
                        if (e.target.value === 'text') {
                          handlePanelChange(panel.id, 'sharedPrizeId', undefined)
                        } else if (catalog[0]) {
                          handlePanelChange(panel.id, 'sharedPrizeId', catalog[0].id)
                        }
                      }}
                      className="w-full h-9 px-3 rounded-lg bg-[rgba(255,255,255,0.05)] border border-white/10 text-sm focus:border-white/20 focus:outline-none"
                    >
                      <option value="text">{t('Texto libre (sin premio)', 'Free text (no prize)')}</option>
                      <option value="prize" disabled={catalog.length === 0}>
                        {catalog.length > 0
                          ? t('Premio del catálogo', 'Catalog prize')
                          : t('Premio del catálogo (sin premios creados)', 'Catalog prize (no catalog prizes)')}
                      </option>
                    </select>
                  </div>

                  {linked && (
                    <div>
                      <label
                        htmlFor={`ruleta-panel-prize-${panel.id}`}
                        className="block text-xs text-gray-400 mb-1"
                      >
                        {t('Premio asociado', 'Linked prize')}
                      </label>
                      <select
                        id={`ruleta-panel-prize-${panel.id}`}
                        value={panel.sharedPrizeId || ''}
                        onChange={(e) => handlePanelChange(panel.id, 'sharedPrizeId', e.target.value || undefined)}
                        className="w-full h-9 px-3 rounded-lg bg-[rgba(255,255,255,0.05)] border border-white/10 text-sm focus:border-white/20 focus:outline-none"
                      >
                        {catalog.map((prize) => (
                          <option key={prize.id} value={prize.id}>
                            {prize.name}
                          </option>
                        ))}
                        {panel.sharedPrizeId && !catalog.some((p) => p.id === panel.sharedPrizeId) && (
                          <option value={panel.sharedPrizeId}>{panel.sharedPrizeId}</option>
                        )}
                      </select>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor={`ruleta-panel-label-${panel.id}`}
                      className="block text-xs text-gray-400 mb-1"
                    >
                      {t('Etiqueta', 'Label')}
                    </label>
                    <input
                      id={`ruleta-panel-label-${panel.id}`}
                      type="text"
                      value={panel.label}
                      onChange={(e) => handlePanelChange(panel.id, 'label', e.target.value)}
                      className="w-full h-9 px-3 rounded-lg bg-[rgba(255,255,255,0.05)] border border-white/10 text-sm focus:border-white/20 focus:outline-none"
                      placeholder={t('Nombre de la casilla', 'Panel label')}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={`ruleta-panel-weight-${panel.id}`}
                      className="block text-xs text-gray-400 mb-1"
                    >
                      {t('Peso (probabilidad)', 'Weight (probability)')}
                    </label>
                    <input
                      id={`ruleta-panel-weight-${panel.id}`}
                      type="number"
                      min="1"
                      max={MAX_RULETA_TOTAL_WEIGHT}
                      value={panel.count}
                      onChange={(e) => handlePanelChange(panel.id, 'count', Math.max(1, parseInt(e.target.value, 10) || 1))}
                      className="w-full h-9 px-3 rounded-lg bg-[rgba(255,255,255,0.05)] border border-white/10 text-sm focus:border-white/20 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-gray-400 mb-1">{t('Color (opcional)', 'Color (optional)')}</label>
                  <div className="flex gap-2 items-center">
                    <input
                      type="color"
                      aria-label={t(`Color del panel ${index + 1}`, `Panel ${index + 1} color`)}
                      value={panel.color || '#B91C1C'}
                      onChange={(e) => handlePanelChange(panel.id, 'color', e.target.value)}
                      className="w-12 h-9 rounded-lg border border-white/10 cursor-pointer"
                    />
                    <input
                      type="text"
                      value={panel.color || '#B91C1C'}
                      onChange={(e) => handlePanelChange(panel.id, 'color', e.target.value)}
                      className="flex-1 h-9 px-3 rounded-lg bg-[rgba(255,255,255,0.05)] border border-white/10 text-sm font-mono focus:border-white/20 focus:outline-none"
                      placeholder="#B91C1C"
                    />
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {linkedPrizes.length > 0 && (
          <section
            aria-label={t('Reservas de premios del evento', 'Event prize reservations')}
            className="p-4 rounded-xl bg-amber-500/10 border border-amber-400/25 space-y-3"
          >
            <div>
              <h4 className="text-sm font-semibold text-amber-200">
                {t('Reservas de premios para este evento', 'Event prize reservations')}
              </h4>
              <p className="text-xs text-gray-300 mt-0.5">
                {t(
                  'Define cuántas unidades de cada premio se reservan para esta ruleta. Si varios paneles comparten el mismo premio, comparten una única reserva.',
                  'Set how many units of each prize are reserved for this wheel. Multiple panels linked to the same prize share a single reservation.',
                )}
              </p>
            </div>
            <div className="space-y-2.5">
              {linkedPrizes.map(({ prizeId, panelLabels }) => {
                const prize = catalog.find((item) => item.id === prizeId)
                const inv = inventoryById[prizeId]
                const qty = prizeReservations[prizeId] ?? 0
                return (
                  <div
                    key={prizeId}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg bg-black/25 border border-white/10"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">
                        {prize?.name || prizeId}
                      </p>
                      <p className="text-xs text-gray-400">
                        {panelLabels.length > 1
                          ? t(
                              `Compartido por ${panelLabels.length} paneles (${panelLabels.join(', ')})`,
                              `Shared by ${panelLabels.length} panels (${panelLabels.join(', ')})`,
                            )
                          : t(`Panel: ${panelLabels[0]}`, `Panel: ${panelLabels[0]}`)}
                        {inv?.initialized && typeof inv.available === 'number'
                          ? ` · ${t(`Disponible en inventario: ${inv.available}`, `Available in inventory: ${inv.available}`)}`
                          : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <label
                        htmlFor={`ruleta-reservation-${prizeId}`}
                        className="text-xs text-gray-300"
                      >
                        {t('Reserva', 'Reservation')}
                      </label>
                      <input
                        id={`ruleta-reservation-${prizeId}`}
                        type="number"
                        min="0"
                        max="1000000"
                        value={qty}
                        onChange={(e) => handleReservationChange(prizeId, e.target.value)}
                        className="w-24 h-9 px-3 rounded-lg bg-[rgba(255,255,255,0.08)] border border-white/15 text-sm text-right focus:border-white/30 focus:outline-none"
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        )}

        {catalogLoaded && catalog.length === 0 && (
          <p className="text-xs text-gray-400">
            {t(
              'Puedes añadir premios al catálogo compartido en Ajustes de premios para vincularlos a las casillas de la ruleta.',
              'Add prizes to the shared catalog in Prize Settings to link them to roulette panels.',
            )}
          </p>
        )}

        <button
          type="button"
          onClick={handleAddPanel}
          disabled={panels.length >= MAX_RULETA_PANELS}
          className="w-full p-3 rounded-xl bg-primary/10 border border-primary/30 hover:bg-primary/20 transition-colors flex items-center justify-center gap-2"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          {t('Añadir tipo de panel', 'Add panel type')}
        </button>

        {!embedded && (
          <SaveButton
            onClick={() => void save()}
            className="w-full"
          >
            {t('Guardar configuración', 'Save configuration')}
          </SaveButton>
        )}
      </fieldset>
    </div>
  )
}
