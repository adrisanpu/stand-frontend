import { useEffect, useRef, useState, type ReactNode } from 'react'
import { prizeVisual } from '../prizes'
import { PrizeImage } from '../widgets/PrizePresentation'
import { getOperatorGameConfiguration, type OperatorGameConfiguration } from '../../api/operatorGames'
import { stackPrizeApi, type StackAutoCloseDuration, type StackPrizeItem, type StackPrizeSettingsResponse, type StackPrizeRule } from '../../api/stackPrizes'
import { useCurrentUser } from '../../auth/useCurrentUser'
import { getFeaturesByPlan } from '../../auth/featureFlags'
import StackRuleEditor, { invalidStackRules } from '../settings/StackRuleEditor'
import { useOperatorLanguage } from '../shell/operatorLanguage'
import SaveButton from '../ui/SaveButton'
import IconButton from '../ui/IconButton'
import ConfigurationActions from '../ui/ConfigurationActions'
import { fetchSharedPrizeCatalog } from '../../api/sharedPrizeCatalog'
import { kivlyApi } from '../../api/kivlyApi'
import { instagramApi, type InstagramConnection } from '../../api/instagramApi'
import { LegacyPrizeSettings } from '../settings/OperatorPrizeSettings'
import { getGameById } from '../../games'
import type { ConditionsSaveController, PrizePreviewState, PreviewPrize } from './prizePreviewTypes'

const BASKET_PRIZE_CONDITIONS = ['score', 'top_finish', 'top_final'] as const

type Props = {
  data: OperatorGameConfiguration
  readOnly: boolean
  headerAside?: ReactNode
  onBusyChange: (busy: boolean) => void
  onDirtyChange: (dirty: boolean) => void
  onReadyChange?: (ready: boolean) => void
  onSaved?: () => void
  onPreviewChange?: (preview: PrizePreviewState) => void
  onSaveControllerChange?: (controller: ConditionsSaveController | null) => void
  reloadToken?: number
  onReloadComplete?: (success: boolean) => void
}

export default function RewardConditions(props: Props) {
  return ['STACK', 'BASKET', 'DRIVE', 'CROSS'].includes(props.data.game.gameType)
    ? <StackConditions {...props} basket={props.data.game.gameType === 'BASKET'} />
    : <NativeConditions {...props} />
}

const stockDrafts = (catalog: StackPrizeItem[]) =>
  Object.fromEntries(catalog.map(item => [item.id, item.stockTotal === null ? '' : String(item.stockTotal)]))
const validCount = (value: string) => /^\d+$/.test(value.trim()) && Number.isSafeInteger(Number(value.trim()))
const closeDuration = (value: StackPrizeSettingsResponse['autoClose']): StackAutoCloseDuration | null =>
  value ? { hours: value.hours, minutes: value.minutes } : null

function StackConditions({ data, readOnly, headerAside, onBusyChange, onDirtyChange, onReadyChange, onSaved, onPreviewChange, onSaveControllerChange, reloadToken = 0, onReloadComplete, basket = false }: Props & { basket?: boolean }) {
  const { t } = useOperatorLanguage()
  const { plan, loading: planLoading, error: planError } = useCurrentUser()
  const [snapshot, setSnapshot] = useState<StackPrizeSettingsResponse | null>(null)
  const [rules, setRules] = useState<StackPrizeRule[]>([])
  const [stock, setStock] = useState<Record<string, string>>({})
  const [available, setAvailable] = useState<StackPrizeItem[]>([])
  const [catalog, setCatalog] = useState<StackPrizeItem[]>([])
  const [rulesDirty, setRulesDirty] = useState(false)
  const [autoClose, setAutoClose] = useState<StackAutoCloseDuration | null>(null)
  const [autoCloseDirty, setAutoCloseDirty] = useState(false)
  const [instagramConnection, setInstagramConnection] = useState<InstagramConnection | null>(null)
  const [error, setError] = useState('')
  const [selectionError, setSelectionError] = useState('')
  const [saved, setSaved] = useState(false)
  const [reload, setReload] = useState(0)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const saving = useRef(false)
  const reloadCallback = useRef(onReloadComplete)
  reloadCallback.current = onReloadComplete
  useEffect(() => {
    let cancelled = false
    setSnapshot(null)
    setError('')
    setSelectionError('')
    void Promise.all([
      stackPrizeApi.get(data.game.gameId), fetchSharedPrizeCatalog(),
      (basket ? Promise.resolve({ locationId: null, rewards: [] as Awaited<ReturnType<typeof kivlyApi.listRewards>> })
        : kivlyApi.getAccountConnection().then(async connection => {
        if (connection.connected && !connection.locationId) throw new Error('Missing Kivly location')
        return {
          locationId: connection.locationId,
          rewards: connection.connected ? await kivlyApi.listRewards(data.game.gameId) : [],
        }
      })),
      instagramApi.getConnection().catch(() => null),
    ]).then(([result, shared, kivly, igConnection]) => {
      if (cancelled) return
      if (!result.ok || result.program?.version !== 3 || !result.programRevision)
        throw new Error('Invalid reward conditions response')
      setSnapshot(result)
      setInstagramConnection(igConnection)
      const choices: StackPrizeItem[] = [
        ...result.program.catalog.filter(item => !basket || item.source === 'stand'),
        ...shared.catalog.filter(prize => !result.program.catalog.some(item => item.sharedPrizeId === prize.id))
          .map((prize): StackPrizeItem => ({
            id: `shared_${prize.id}`, source: 'stand', sharedPrizeId: prize.id, name: prize.name,
            ...prizeVisual(prize), imageKey: prize.imageKey, imageUrl: prize.imageUrl, stockTotal: null,
          })),
        ...(basket ? [] : kivly.rewards.filter(reward => !result.program.catalog.some(item =>
          item.source === 'kivly' && item.rewardId === reward.id && item.locationId === kivly.locationId))
          .map((reward): StackPrizeItem => ({
            id: `kivly_${reward.id}`, source: 'kivly', rewardId: reward.id,
            locationId: kivly.locationId ?? '', name: reward.name, imageUrl: reward.imageUrl, stockTotal: null,
          }))),
      ]
      setAvailable(choices)
      setCatalog(result.program.catalog)
      setRules(result.program.rules)
      setDirty(false)
      setRulesDirty(false)
      onDirtyChange(false)
      setSaved(false)
      setAutoClose(closeDuration(result.autoClose))
      setAutoCloseDirty(false)
      setStock(stockDrafts(result.program.catalog))
      if (reloadToken) reloadCallback.current?.(true)
    }).catch(() => {
      if (!cancelled) {
        setError(t('No se pudieron cargar las condiciones.', 'Could not load conditions.'))
        if (reloadToken) reloadCallback.current?.(false)
      }
    })
    return () => { cancelled = true }
    // Language changes must not discard unsaved conditions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.game.gameId, reload, reloadToken, basket])
  const save = async (): Promise<'saved' | 'unconfirmed'> => {
    const invalidBasketSource = basket && rules.some(rule => rule.groups.some(group => group.allocations.some(allocation =>
      catalog.find(item => item.id === allocation.prizeId)?.source !== 'stand')))
    if (saving.current || !snapshot?.programRevision || readOnly || invalidBasketSource) return 'unconfirmed'
    saving.current = true
    setBusy(true)
    onBusyChange(true)
    setError('')
    setSaved(false)
    try {
      const current = await getOperatorGameConfiguration(data.game.gameId)
      if (current.game.isActive !== true || current.game.lifecycleState !== 'active') throw new Error('GameInactive')
      let next = snapshot
      const catalogChanged = catalog.length !== snapshot.program.catalog.length || changedStock.length > 0
      if (catalogChanged) {
        await stackPrizeApi.save(data.game.gameId, { ...next.program, catalog: catalog.map(item =>
          changedStock.includes(item.id) ? { ...item, stockTotal: stock[item.id].trim() === '' ? null : Number(stock[item.id]) } : item) })
        next = await stackPrizeApi.get(data.game.gameId)
        if (!next.ok || next.program?.version !== 3 || !next.programRevision)
          throw new Error('Invalid reward conditions response')
        if (catalog.some(prize => !next.program.catalog.some(item => item.id === prize.id
          && item.source === prize.source && item.sharedPrizeId === prize.sharedPrizeId
          && item.rewardId === prize.rewardId && item.locationId === prize.locationId
          && item.stockTotal === (changedStock.includes(prize.id)
            ? stock[prize.id].trim() === '' ? null : Number(stock[prize.id]) : prize.stockTotal))))
          throw new Error('Prize associations not confirmed')
      }
      if (rulesDirty || autoCloseDirty) {
        if (next.autoClose?.closesAt !== snapshot.autoClose?.closesAt
          || next.autoClose?.hours !== snapshot.autoClose?.hours || next.autoClose?.minutes !== snapshot.autoClose?.minutes)
          throw new Error('Automatic closing settings changed')
        const args = [data.game.gameId, rules, next.programRevision ?? snapshot.programRevision] as const
        const result = autoCloseDirty
          ? await stackPrizeApi.saveRules(...args, hasFinalTop ? autoClose : null)
          : await stackPrizeApi.saveRules(...args)
        next = { ...next, program: result.program, programRevision: result.programRevision,
          autoClose: result.autoClose === undefined ? next.autoClose : result.autoClose }
      }
      setSnapshot(next)
      setCatalog(next.program.catalog)
      setRules(next.program.rules)
      setAutoClose(closeDuration(next.autoClose))
      setAutoCloseDirty(false)
      setStock(stockDrafts(next.program.catalog))
      setRulesDirty(false)
      setDirty(false)
      onDirtyChange(false)
      setSaved(true)
      onSaved?.()
      return 'saved'
    } catch {
      setError(t('No se pudo confirmar el guardado. Recarga las condiciones antes de reintentar; puede haber cambios o la partida ya no está activa.',
        'Could not confirm saving. Reload conditions before retrying; settings may have changed or the event is no longer active.'))
      return 'unconfirmed'
    } finally {
      saving.current = false
      setBusy(false)
      onBusyChange(false)
    }
  }
  const savedStock = snapshot ? stockDrafts(snapshot.program.catalog) : {}
  const changedStock = Object.keys(stock).filter(id => stock[id] !== savedStock[id])
  const invalidStock = changedStock.some(id => stock[id].trim() !== '' && !validCount(stock[id]))
  const hasFinalTop = rules.some(rule => rule.condition === 'top_final')
  const invalidAutoClose = Boolean(hasFinalTop && autoClose && (
    !Number.isSafeInteger(autoClose.hours) || autoClose.hours < 0
    || !Number.isInteger(autoClose.minutes) || autoClose.minutes < 0 || autoClose.minutes > 59
    || !(autoClose.hours || autoClose.minutes)
    || Math.ceil(Date.now() / 1000) + autoClose.hours * 3600 + autoClose.minutes * 60 + 120 > 253402300799
  ))
  const allowedConditions = basket ? BASKET_PRIZE_CONDITIONS : undefined
  const invalidBasketSource = basket && rules.some(rule => rule.groups.some(group => group.allocations.some(allocation =>
    catalog.find(item => item.id === allocation.prizeId)?.source !== 'stand')))
  const previewCallback = useRef(onPreviewChange)
  previewCallback.current = onPreviewChange
  useEffect(() => {
    const assigned = new Set(rules.flatMap(rule => rule.groups.flatMap(group => group.allocations.map(item => item.prizeId))))
    const prizes: PreviewPrize[] = catalog.filter(item => assigned.has(item.id)).map(item => ({
      id: `${item.source}:${item.id}`, source: item.source, name: item.name, ...prizeVisual(item), imageUrl: item.imageUrl,
    }))
    previewCallback.current?.({ status: error ? 'error' : snapshot ? 'ready' : 'loading', prizes })
  }, [snapshot, error, rules, catalog])
  const saveRef = useRef(save)
  saveRef.current = save
  const canSave = !!snapshot && !readOnly && !busy && !error && !planError && !planLoading && !selectionError
    && !invalidStock && !invalidAutoClose && !invalidStackRules(rules, allowedConditions)
    && !invalidBasketSource && snapshot.state === 'open'
  useEffect(() => {
    onSaveControllerChange?.({ dirty, canSave, save: () => saveRef.current() })
    return () => onSaveControllerChange?.(null)
  }, [onSaveControllerChange, dirty, canSave])
  const markDirty = () => { setDirty(true); onDirtyChange(true); setSaved(false) }
  const readyCallback = useRef(onReadyChange)
  readyCallback.current = onReadyChange
  useEffect(() => {
    readyCallback.current?.(!!snapshot && !busy && !error && !planError && !planLoading
      && !dirty && !selectionError && !invalidStock && !invalidAutoClose && !invalidStackRules(rules, allowedConditions)
      && !(basket && rules.some(rule => rule.groups.some(group => group.allocations.some(allocation =>
        catalog.find(item => item.id === allocation.prizeId)?.source !== 'stand')))))
  }, [snapshot, busy, error, planError, planLoading, dirty, selectionError, invalidStock, invalidAutoClose, rules, allowedConditions, basket, catalog])
  return <div className="space-y-2">
    {planError && <p role="alert">{t('No se pudo consultar el plan. Cierra y vuelve a abrir el panel antes de editar condiciones.',
      'Could not load your plan. Close and reopen the panel before editing conditions.')}</p>}
    {error && <div role="alert" className="space-y-2"><p>{error}</p>
      <div className="flex justify-end"><ConfigurationActions><IconButton icon="reload" label={t('Recargar condiciones', 'Reload conditions')} disabled={busy} onClick={() => {
        if (dirty && !window.confirm(t('Se descartarán los cambios de condiciones sin guardar.', 'Unsaved condition changes will be discarded.'))) return
        setReload(value => value + 1)
      }} /></ConfigurationActions></div>
    </div>}
    {!snapshot && !error && <p role="status">{t('Cargando condiciones…', 'Loading conditions…')}</p>}
    {snapshot && <>
      {!available.length && <p>{t(
        'No hay premios en el catálogo. Crea premios en Administración > Premios para seleccionarlos aquí.',
        'The catalog has no prizes. Create prizes in Administration > Prizes to select them here.',
      )}</p>}
      <fieldset disabled={readOnly || busy || !!error || !!planError || planLoading || snapshot.state !== 'open'}
        className="min-w-0">
        <StackRuleEditor rules={rules} catalog={catalog} available={available} raffles={!basket && getFeaturesByPlan(plan).raffles}
          allowedConditions={allowedConditions}
          headerAside={headerAside}
          instagram={{ connected: Boolean(instagramConnection?.connected), username: instagramConnection?.username ?? null }}
          autoClose={{ duration: autoClose, savedAt: snapshot.autoClose?.closesAt,
            onChange: value => { setAutoClose(value); setAutoCloseDirty(true); markDirty() } }}
          onAddPrize={(ruleIndex, groupIndex, prizeId) => {
            const prize = available.find(item => item.id === prizeId)
            if (!prize) return
            if (!catalog.some(item => item.id === prizeId)) {
              if (catalog.length >= 32) {
                setSelectionError(t('La partida admite como máximo 32 premios.', 'The event supports at most 32 prizes.'))
                return
              }
              setCatalog(current => [...current, prize])
              setStock(current => ({ ...current, [prizeId]: '' }))
            }
            setSelectionError('')
            setRules(current => current.map((rule, index) => index === ruleIndex ? {
              ...rule, id: crypto.randomUUID(), groups: rule.groups.map((group, index) => index === groupIndex
                ? { allocations: [...group.allocations, { prizeId, quantity: 1 }] } : group),
            } : rule))
            setRulesDirty(true)
            markDirty()
          }}
          stock={stock} onStockChange={(id, value) => { setStock(current => ({ ...current, [id]: value })); markDirty() }}
          onChange={next => { setRules(next); setRulesDirty(true); setSelectionError(''); markDirty() }} />
      </fieldset>
      {selectionError && <p role="alert">{selectionError}</p>}
      <p className="text-xs text-textSub">{t(
        'Al quitar un premio de todas las condiciones y guardar, se libera su substock no repartido. Se conservan los premios ya adjudicados.',
        'Removing a prize from every condition and saving releases its unassigned sub-stock. Previously awarded prizes are preserved.',
      )}</p>
      {catalog.some(prize => prize.stockTotal === null && rules.some(rule => rule.groups.some(group =>
        group.allocations.some(allocation => allocation.prizeId === prize.id)))) && <p className="text-sm text-textSub">{t(
        'Define el substock de los premios seleccionados: cada cantidad reserva unidades exclusivas para esta partida. Vacío no reserva unidades.',
        'Set the sub-stock for selected prizes: each quantity reserves exclusive units for this event. Blank reserves no units.',
      )}</p>}
      {dirty && invalidAutoClose && <p role="alert">{t(
        'Introduce una duración válida: horas enteras y minutos entre 0 y 59, con un total mayor que cero.',
        'Enter a valid duration: whole hours and minutes from 0 to 59, with a total greater than zero.',
      )}</p>}
      {dirty && invalidStackRules(rules, allowedConditions) && <p role="alert">{t(
        'Revisa las reglas: cada grupo necesita premios, cantidades entre 1 y 10, top entre 1 y 100 y puntuaciones enteras no negativas con un rango válido.',
        'Check the rules: each group needs prizes, quantities from 1 to 10, top from 1 to 100 and non-negative integer scores with a valid range.',
      )}</p>}
      {basket && dirty && rules.some(rule => rule.groups.some(group => group.allocations.some(allocation =>
        catalog.find(item => item.id === allocation.prizeId)?.source !== 'stand'))) && <p role="alert">
        {t('BASKET solo admite premios del inventario de Stand.', 'BASKET only supports prizes from Stand inventory.')}
      </p>}
      {dirty && invalidStock && <p role="alert">{t('El substock debe ser un número entero mayor o igual que 0.',
        'Sub-stock must be a whole number greater than or equal to 0.')}</p>}
      {saved && <p role="status" className="text-sm text-textSub">{t('Condiciones guardadas. Se conservan los premios ya adjudicados.', 'Conditions saved. Previously awarded prizes are preserved.')}</p>}
      {!readOnly && !onSaveControllerChange && <div className="flex justify-end">
        <ConfigurationActions>
        <SaveButton iconOnly
          disabled={busy || !!error || !!planError || planLoading || !dirty || invalidStackRules(rules, allowedConditions)
            || (basket && rules.some(rule => rule.groups.some(group => group.allocations.some(allocation =>
              catalog.find(item => item.id === allocation.prizeId)?.source !== 'stand'))))
            || invalidStock || invalidAutoClose || snapshot.state !== 'open'}
          onClick={() => void save()}>{t('Guardar condiciones', 'Save conditions')}</SaveButton>
        </ConfigurationActions>
      </div>}
    </>}
  </div>
}

function NativeConditions({ data, readOnly, headerAside, onBusyChange, onDirtyChange, onReadyChange, onSaved, onPreviewChange, onSaveControllerChange, reloadToken, onReloadComplete }: Props) {
  const { t } = useOperatorLanguage()
  const catalog = data.prizeCatalog ?? {}
  const { plan } = useCurrentUser()
  const definition = getGameById(data.game.gameType)
  if (definition) return <LegacyPrizeSettings gameId={data.game.gameId} gameDefinition={definition}
    settings={data.configuration} plan={plan} editConditions readOnly={readOnly} conditionsHeaderAside={headerAside}
    onPersist={() => onSaved?.()} onSavingChange={onBusyChange} onDirtyChange={onDirtyChange} onReadyChange={onReadyChange}
    onPreviewChange={onPreviewChange} onSaveControllerChange={onSaveControllerChange}
    reloadToken={reloadToken} onReloadComplete={onReloadComplete} />
  return <div className="space-y-2">
    <p className="text-sm text-textSub">{t(
      'Cada mecánica conserva sus condiciones actuales. El catálogo de premios se gestiona en Administración > Premios; los sorteos siguen siendo manuales.',
      'Each game keeps its existing conditions. Manage the prize catalog in Administration > Prizes; raffles remain manual.',
    )}</p>
    {!!Object.keys(catalog).length && <ul className="grid gap-1.5 sm:grid-cols-2" aria-label={t('Premios configurados', 'Configured prizes')}>
      {Object.entries(catalog).map(([slot, prize]) => prize && <li key={slot}
        className="flex min-w-0 items-center gap-2 rounded-xl border border-white/10 p-3 text-sm">
        <span className="shrink-0 text-xs text-textSub">
          {slot === 'ranking' ? t('Ranking', 'Ranking') : slot === 'validation' ? t('Validación', 'Validation') : t('Sorteo', 'Raffle')}
        </span>
        <PrizeImage prize={prize} className="h-8 w-8" />
        <span className="min-w-0 truncate font-medium" title={prize.name}>{prize.name}</span>
      </li>)}
    </ul>}
    {!Object.keys(catalog).length && <p>{t('Esta partida no tiene recompensas configuradas.', 'This event has no configured rewards.')}</p>}
  </div>
}
