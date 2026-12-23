import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useSearchParams } from 'react-router-dom'
import { archiveOperatorGame, deleteOperatorGamePermanently, getCloseOperation, listOperatorGames, operatorGameHomeUrl, setOperatorGameActive, unarchiveOperatorGame, type EventThumbnail, type OperatorGame } from '../../api/operatorGames'
import { games as catalog } from '../../games'
import { normalizeGameType } from '../gameTypeMap'
import EventThumbnailJob from './EventThumbnailJob'
import { OperatorLanguageSelector, useOperatorLanguage } from '../shell/operatorLanguage'
import { STORAGE_KEY_THEME_MODE } from '../storageKeys'
import { useAppThemeIsDark } from '../theme'
import GameConfigurationDialog from './GameConfigurationDialog'
import GameShowcase from './GameShowcase'
import { AdminIcon as ActionIcon } from './AdminIcon'

function EditorPreferences() {
  const { t } = useOperatorLanguage()
  const isDarkMode = useAppThemeIsDark()
  return <div className="flex items-center gap-2">
    <OperatorLanguageSelector />
    <button type="button" role="switch" aria-checked={isDarkMode}
      aria-label={t('Modo oscuro', 'Dark mode')} title={t('Modo oscuro', 'Dark mode')}
      onClick={() => {
        localStorage.setItem(STORAGE_KEY_THEME_MODE, isDarkMode ? 'light' : 'dark')
        window.dispatchEvent(new Event('app-theme-mode-changed'))
      }}
      className="flex h-11 w-11 items-center justify-center rounded-xl border border-current/20 hover:bg-surface">
      <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
        {isDarkMode ? <>
          <circle cx="12" cy="12" r="4" />
          <path strokeLinecap="round" d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
        </> : <path strokeLinecap="round" strokeLinejoin="round" d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z" />}
      </svg>
    </button>
  </div>
}

export default function AdminGames({ onConfigurationChange }: { onConfigurationChange?: (open: boolean) => void } = {}) {
  const { language, t } = useOperatorLanguage()
  const [params, setParams] = useSearchParams()
  const archived = params.get('archived') === '1'
  const [gameFilter, setGameFilter] = useState('')
  const [stateFilter, setStateFilter] = useState('')
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set())
  const [captured, setCaptured] = useState<Map<string, EventThumbnail>>(new Map())
  const [games, setGames] = useState<OperatorGame[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [version, setVersion] = useState(0)
  const [loadedArchive, setLoadedArchive] = useState<boolean | null>(null)
  const [confirm, setConfirm] = useState<{ gameId: string; action: 'archive' | 'delete' | 'deactivate' } | null>(null)
  const [confirmationName, setConfirmationName] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const busy = useRef(false)
  const [actionError, setActionError] = useState('')
  const [configureId, setConfigureId] = useState<string | null>(null)
  const [activityVersion, setActivityVersion] = useState(0)
  const actionDialog = useRef<HTMLDivElement>(null)
  const createButton = useRef<HTMLButtonElement>(null)
  const configuring = params.get('create') === '1' || !!params.get('setup') || !!params.get('form') || !!configureId

  useEffect(() => {
    onConfigurationChange?.(configuring)
    return () => onConfigurationChange?.(false)
  }, [configuring, onConfigurationChange])

  const runAction = async (game: OperatorGame, action: 'archive' | 'delete' | 'restore' | 'toggle') => {
    if (busy.current) return
    busy.current = true
    setBusyId(game.gameId)
    setActionError('')
    try {
      if (action !== 'toggle') {
        if (action === 'archive') await archiveOperatorGame(game.gameId)
        else if (action === 'restore') await unarchiveOperatorGame(game.gameId)
        else await deleteOperatorGamePermanently(game.gameId, confirmationName)
        setGames(current => current.filter(item => item.gameId !== game.gameId))
        setConfigureId(null)
      } else {
        const nextActive = !game.isActive
        const activity = await setOperatorGameActive(game.gameId, nextActive)
        setGames(current => current.map(item => item.gameId === game.gameId ? { ...item, ...activity } : item))
        setActivityVersion(value => value + 1)
      }
      setConfirm(null)
    } catch (error) {
      const code = error instanceof Error && 'code' in error ? error.code : undefined
      const knownErrors: Record<string, string> = {
        GameDeletionInProgress: t('El borrado está iniciado. Recarga las partidas y reintenta para completarlo. No se puede desarchivar.', 'Deletion has started. Reload events and retry to finish. Restoration is unavailable.'),
        GameMediaDeletionFailed: t('No se pudieron eliminar todos los archivos. Recarga y reintenta el borrado.', 'Not all media could be deleted. Reload and retry deletion.'),
        GameDeletionCheckIncomplete: t('No se pudo preparar el borrado en esta petición; no se ha eliminado ningún dato. Recarga y reintenta.', 'Deletion could not be prepared in this request; no data has been deleted. Reload and retry.'),
        GameDeletionUnavailable: t('El borrado no está disponible por la configuración del backend. No se ha confirmado ningún borrado.', 'Deletion is unavailable due to backend configuration. No deletion has been confirmed.'),
      }
      setActionError((typeof code === 'string' && knownErrors[code]) || t(
        'No se pudo confirmar el cambio. Recarga las partidas para comprobar su estado antes de reintentar.',
        'Could not confirm the change. Reload events to check their state before retrying.',
      ))
    } finally {
      busy.current = false
      setBusyId(null)
    }
  }

  useEffect(() => {
    let cancelled = false
    setStatus('loading')
    setConfirm(null)
    setConfirmationName('')
    setActionError('')
    void listOperatorGames(archived).then(result => {
      if (cancelled) return
      setGames(result)
      setFailedImages(new Set())
      setCaptured(new Map())
      setLoadedArchive(archived)
      setStatus('ready')
    }).catch(() => {
      if (!cancelled) setStatus('error')
    })
    return () => { cancelled = true }
  }, [version, archived])

  const closing = games.some(game => game.lifecycleState === 'closing' || game.rewardState === 'closing')
  useEffect(() => {
    if (!closing || busyId !== null || actionError) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      const operations = games.filter(game => game.lifecycleState === 'closing' && game.operationId)
      const refresh = operations.length
        ? Promise.all(games.map(async game => operations.includes(game)
          ? { ...game, ...await getCloseOperation(game.gameId, game.operationId!) } : game))
        : listOperatorGames(archived)
      void refresh.then(result => {
        if (!cancelled) {
          setGames(result)
          if (configureId && result.some(game => game.gameId === configureId
            && games.some(previous => previous.gameId === game.gameId && previous.lifecycleState !== game.lifecycleState))) {
            setActivityVersion(value => value + 1)
          }
        }
      }).catch(error => {
        if (!cancelled) setActionError(error?.code === 'CloseFailed'
          ? t('El cierre ha fallado. Recarga las partidas para comprobar su estado.', 'Closing failed. Reload events to check their status.')
          : t(
          'No se pudo actualizar el estado de las partidas. Recarga para comprobarlo.',
          'Could not update event status. Reload events to check it.',
        ))
      })
    }, 10000)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [closing, games, archived, busyId, actionError, version, configureId, t])

  const dateLabel = (game: OperatorGame) => game.createdAt
    ? new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'es-ES', { dateStyle: 'medium' }).format(new Date(game.createdAt))
    : t('No disponible', 'Unavailable')
  const requestedType = params.get('game')?.toUpperCase() ?? ''
  const selectedType = catalog.find(game => game.id === requestedType)?.id
  const stateLabels = {
    archived: t('Archivada', 'Archived'), closing: t('Cerrando', 'Closing'), active: t('Activa', 'Active'),
    paused: t('Pausada', 'Paused'), unknown: t('No disponible', 'Unavailable'),
  }
  const stateOf = (game: OperatorGame) => {
    if (archived) return 'archived'
    if (game.lifecycleState === 'closing' || (!game.lifecycleState && game.rewardState === 'closing')) return 'closing'
    return game.isActive === true ? 'active' : game.isActive === false ? 'paused' : 'unknown'
  }
  const filtered = games.filter(game => (!gameFilter || normalizeGameType(game.gameType) === gameFilter)
    && (archived || !stateFilter || stateOf(game) === stateFilter))
    .map(game => {
      // Completing a thumbnail must not restart the closing-operation polling timer.
      const thumbnail = captured.get(game.gameId)
      return thumbnail && game.thumbnail?.revision === thumbnail.revision && !game.thumbnail.url
        ? { ...game, thumbnail } : game
    })
    .sort((left, right) => {
      const a = left.createdAt ? Date.parse(left.createdAt) : -Infinity
      const b = right.createdAt ? Date.parse(right.createdAt) : -Infinity
      return b - a || left.gameId.localeCompare(right.gameId)
    })
  const openCatalog = (id?: string) => {
    const next = new URLSearchParams(params)
    next.set('create', '1')
    if (id) next.set('game', id)
    setParams(next, { replace: true })
  }
  const ready = status === 'ready' && loadedArchive === archived
  const pending = ready && !archived && !configuring && filtered.find(game =>
    game.thumbnail && !game.thumbnail.url && !game.thumbnail.unavailable && !failedImages.has(game.gameId))
  const failImage = (id: string) => setFailedImages(current => new Set(current).add(id))
  const confirmingGame = confirm ? games.find(game => game.gameId === confirm.gameId) : undefined
  const configuredGame = games.find(game => game.gameId === configureId)

  useEffect(() => {
    if (!confirm) return
    const previousFocus = document.activeElement
    actionDialog.current?.focus()
    return () => {
      if (previousFocus instanceof HTMLElement) previousFocus.focus()
    }
  }, [confirm])

  const renderActions = (game: OperatorGame) => {
    const stack = ['STACK', 'DRIVE', 'CROSS'].includes(normalizeGameType(game.gameType))
    const isClosing = stateOf(game) === 'closing'
    const canEnter = game.isActive === true || !!game.lifecycleState || (stack && (game.rewardState === 'closing' || game.rewardState === 'closed'))
    const blocked = busyId !== null || !!actionError
    const activityLabel = isClosing ? t('Cerrando…', 'Closing…') : game.isActive ? t('Pausar', 'Pause') : t('Reanudar', 'Resume')
    return <>
      <div className="flex flex-wrap gap-2">
        {archived ? <>
          <button type="button" disabled={blocked || !!game.deletionStartedAt}
            aria-label={t('Desarchivar', 'Restore')} title={t('Desarchivar', 'Restore')}
            className="rounded-xl border border-current/20 p-3 disabled:opacity-50"
            onClick={() => void runAction(game, 'restore')}><ActionIcon name="restore" /></button>
          <button type="button" disabled={blocked} className="rounded-xl border border-red-400/40 p-3 disabled:opacity-50"
            aria-label={t('Borrar definitivamente', 'Delete permanently')} title={t('Borrar definitivamente', 'Delete permanently')}
            onClick={() => { setConfirmationName(''); setConfirm({ gameId: game.gameId, action: 'delete' }) }}>
            <ActionIcon name="delete" />
          </button>
        </> : <>
          {canEnter ? <Link to={operatorGameHomeUrl(game.gameId)} className="rounded-xl border border-current/20 bg-primary/20 p-3"
            title={t('Entrar', 'Open')}
            aria-label={t(`Entrar en la partida ${game.gameName}`, `Open event ${game.gameName}`)}>
            <ActionIcon name="open" />
          </Link> : <button type="button" disabled className="rounded-xl border border-current/20 p-3 opacity-50"
            aria-label={t('Entrar', 'Open')} title={t('Entrar', 'Open')}><ActionIcon name="open" /></button>}
          <button type="button" disabled={blocked || isClosing || game.isActive === undefined}
            aria-label={activityLabel} title={activityLabel}
            className="rounded-xl border border-current/20 p-3 disabled:opacity-50"
            onClick={() => {
              if (game.isActive) setConfirm({ gameId: game.gameId, action: 'deactivate' })
              else void runAction(game, 'toggle')
            }}>
            <ActionIcon name={isClosing ? 'closing' : game.isActive ? 'deactivate' : 'activate'} />
          </button>
          {game.isActive === false && <button type="button" disabled={blocked} className="rounded-xl border border-red-400/40 p-3 disabled:opacity-50"
            aria-label={t('Archivar', 'Archive')} title={t('Archivar', 'Archive')}
            onClick={() => setConfirm({ gameId: game.gameId, action: 'archive' })}><ActionIcon name="archive" /></button>}
        </>}
      </div>
      {game.deletionStartedAt && <p role="status" className="text-xs text-textSub">{t(
        'Borrado iniciado. No se puede desarchivar; reintenta el borrado para completarlo.',
        'Deletion started. Restoration is unavailable; retry deletion to finish.',
      )}</p>}
      {isClosing && <p role="status" className="text-xs text-textSub">{t(
        'Cerrando; puedes archivar para detenerlo ahora.',
        'Closing; archive now to stop it.',
      )}</p>}
      {game.isActive === undefined && <p className="text-xs text-textSub">{t('Estado no disponible. Recarga tras actualizar el backend.', 'Status unavailable. Reload after updating the backend.')}</p>}
      {game.isActive === false && !archived && !canEnter && <p className="text-xs text-textSub">{t('Activa la partida para entrar.', 'Activate the event to open it.')}</p>}
      {busyId === game.gameId && <p role="status" className="text-sm">{t('Guardando…', 'Saving…')}</p>}
    </>
  }
  return (
    <div className={configuring ? 'flex min-h-0 min-w-0 flex-1 flex-col' : ''}>
      <div hidden={configuring} className="space-y-5">
      <GameShowcase onCreate={openCatalog} disabled={busyId !== null} />
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-2xl font-semibold tracking-tight">
          {archived ? t('Partidas archivadas', 'Archived events') : t('Mis partidas', 'My events')}
        </h2>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-2">{t('Juego', 'Game')}
            <select className="min-h-11 rounded-xl border border-current/20 bg-white px-2" value={gameFilter}
              onChange={event => setGameFilter(event.target.value)}>
              <option value="">{t('Todos', 'All')}</option>
              {catalog.map(game => <option key={game.id} value={game.id}>{game.name}</option>)}
            </select>
          </label>
          {!archived && <label className="flex items-center gap-2">{t('Estado', 'Status')}
            <select className="min-h-11 rounded-xl border border-current/20 bg-white px-2" value={stateFilter}
              onChange={event => setStateFilter(event.target.value)}>
              <option value="">{t('Todos', 'All')}</option>
              <option value="active">{t('Activas', 'Active')}</option>
              <option value="paused">{t('Pausadas', 'Paused')}</option>
              <option value="closing">{stateLabels.closing}</option>
            </select>
          </label>}
        </div>
        <div role="group" aria-label={t('Acciones de partidas', 'Event list actions')} className="flex items-center gap-2">
          <button type="button" disabled={busyId !== null} aria-pressed={archived}
            aria-label={archived ? t('Volver a partidas', 'Back to events') : t('Ver partidas archivadas', 'View archived events')}
            onClick={() => {
              const next = new URLSearchParams(params)
              if (archived) next.delete('archived')
              else next.set('archived', '1')
              setParams(next)
            }} className="flex min-h-11 items-center gap-2 rounded-xl border border-current/20 px-3 text-sm">
            <ActionIcon name={archived ? 'restore' : 'archive'} className="h-5 w-5" />
            {archived ? t('Volver', 'Back') : t('Archivadas', 'Archived')}
          </button>
          <button ref={createButton} type="button" disabled={busyId !== null} onClick={() => openCatalog()}
            aria-label={t('Crear partida', 'Create event')} title={t('Crear partida', 'Create event')}
            className="rounded-full bg-primary p-2.5 text-black disabled:opacity-50">
            <ActionIcon name="create" />
          </button>
        </div>
      </div>
      </div>
      {actionError && <div role="alert" className="card space-y-2 p-4">
        <p>{actionError}</p>
        <button type="button" disabled={busyId !== null} className="rounded-xl border border-current/20 p-3 disabled:opacity-50"
          aria-label={t('Recargar partidas', 'Reload events')} title={t('Recargar partidas', 'Reload events')} onClick={() => {
          setActionError('')
          setConfirm(null)
          setVersion(version + 1)
        }}><ActionIcon name="reload" /></button>
      </div>}
      <div hidden={configuring}>
      {(status === 'loading' || (status === 'ready' && !ready)) && <p role="status">{t('Cargando partidas…', 'Loading events…')}</p>}
      {status === 'error' && <div className="card space-y-3 p-6">
        <p role="alert">{t('No se pudieron cargar tus partidas. Comprueba tu conexión y tu sesión.', 'Could not load your events. Check your connection and session.')}</p>
        <button type="button" className="rounded-xl border border-current/20 p-3" onClick={() => setVersion(version + 1)}
          aria-label={t('Reintentar', 'Retry')} title={t('Reintentar', 'Retry')}>
          <ActionIcon name="reload" />
        </button>
      </div>}
      {pending && <EventThumbnailJob key={`${pending.gameId}:${pending.thumbnail?.revision}`} gameId={pending.gameId} onComplete={thumbnail => {
        if (!thumbnail) failImage(pending.gameId)
        else if (thumbnail.revision !== pending.thumbnail?.revision) setVersion(value => value + 1)
        else setCaptured(current => new Map(current).set(pending.gameId, thumbnail))
      }} />}
      {ready && filtered.length > 0 && <div className="library-events">
        {filtered.map(game => {
          const state = stateOf(game)
          const failed = game.thumbnail?.unavailable || failedImages.has(game.gameId)
          return <article key={game.gameId} aria-label={game.gameName} className="space-y-2">
            <button type="button" className="library-card-link"
              aria-label={t(`Configurar partida ${game.gameName}`, `Configure event ${game.gameName}`)}
              onClick={() => setConfigureId(game.gameId)} />
            <div className="library-thumbnail">
              {failed ? <div>
                <p>{t('No se pudo cargar la miniatura.', 'Could not load the thumbnail.')}</p>
                <p>{t('Abre la configuración para reintentarlo.', 'Open settings to retry.')}</p>
              </div> : game.thumbnail?.url
                ? <img src={game.thumbnail.url} loading="lazy" onError={() => failImage(game.gameId)}
                    alt={t(`Vista móvil de ${game.gameName}`, `Mobile preview of ${game.gameName}`)} />
                : <span>{archived || !game.thumbnail ? t('Sin miniatura', 'No thumbnail')
                  : t('Preparando miniatura…', 'Preparing thumbnail…')}</span>}
            </div>
            <div className="flex items-start justify-between gap-2">
              <h3 className="min-w-0 text-base font-semibold">{game.gameName}</h3>
              <span className={`shrink-0 rounded-full px-2 py-1 text-xs font-semibold ${state === 'active'
                ? 'bg-[#e2f4eb] text-[#205e50]' : state === 'closing' ? 'bg-amber-100 text-amber-900' : 'bg-stone-100'}`}>
                {stateLabels[state]}
              </span>
            </div>
            <p className="flex flex-wrap items-center gap-x-2">
              <span>{normalizeGameType(game.gameType)}</span> ·
              {game.createdAt ? <time dateTime={game.createdAt}>{dateLabel(game)}</time> : <span>{dateLabel(game)}</span>}
              <span className="inline-flex items-center gap-1">
                <ActionIcon name="clients" className="h-4 w-4" />
                <span className="sr-only">{t('Jugadores', 'Players')}: </span>
                <span>{game.playerCount ?? t('No disponible', 'Unavailable')}</span>
              </span>
            </p>
          </article>
        })}
      </div>}
      {ready && games.length === 0 && <div className="card space-y-3 p-6">
        <h2 className="text-xl font-semibold">{archived ? t('No tienes partidas archivadas', 'No archived events') : t('Todavía no tienes partidas', 'No events yet')}</h2>
        <p className="text-textSub">{archived
          ? t('Aquí aparecerán las partidas que archives. Desarchivarlas no las activa.', 'Archived events appear here. Restoring them does not activate them.')
          : t('Pulsa Crear partida para elegir un juego del catálogo.', 'Select Create event to choose a game from the catalog.')}</p>
      </div>}
      {ready && games.length > 0 && filtered.length === 0 && <p role="status">
        {t('No hay partidas que coincidan con los filtros.', 'No events match the filters.')}
      </p>}
      </div>
      {confirm && confirmingGame && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-6"
          onClick={event => { if (event.target === event.currentTarget) setConfirm(null) }}>
          <div ref={actionDialog} lang={language} role="dialog" aria-modal="true" aria-labelledby="game-action-title" tabIndex={-1}
            className="admin-dialog w-full max-w-lg rounded-lg border p-5 shadow-xl"
            onKeyDown={event => {
              if (event.key === 'Escape') {
                event.stopPropagation()
                setConfirm(null)
              }
            }}>
            <h2 id="game-action-title" className="text-lg font-semibold">
              {confirm.action === 'deactivate'
                ? t(`¿Pausar ${confirmingGame.gameName}?`, `Pause ${confirmingGame.gameName}?`)
                : confirm.action === 'archive'
                ? t(`¿Archivar ${confirmingGame.gameName}?`, `Archive ${confirmingGame.gameName}?`)
                : t(`¿Borrar ${confirmingGame.gameName}?`, `Delete ${confirmingGame.gameName}?`)}
            </h2>
            <p className="mt-2 text-sm text-textSub">
              {confirm.action === 'deactivate'
                ? t('Se detendrán las nuevas participaciones; las iniciadas finalizarán.', 'New entries will stop; started games can finish.')
                : confirm.action === 'archive'
                ? t('Detiene el cierre y los trabajos pendientes. Podrás restaurarla; lo externo ya iniciado puede terminar.',
                  'Stops closing and pending work. You can restore it; external work already started may finish.')
                : t('Se borrarán sus datos locales. Kivly no se modifica; las entregas externas podrían completarse.', 'Its local data will be deleted. Kivly is unchanged; external deliveries may still complete.')}
            </p>
            {confirm.action === 'delete' && <label className="mt-4 block text-sm">
              {t(`Escribe ${confirmingGame.gameName} para confirmar`, `Type ${confirmingGame.gameName} to confirm`)}
              <input type="text" autoComplete="off" value={confirmationName} onChange={event => setConfirmationName(event.target.value)}
                autoFocus disabled={busyId !== null} className="mt-2 w-full rounded-lg border border-current/20 bg-surface px-3 py-2" />
            </label>}
            <div className="mt-5 flex justify-end gap-3">
              <button type="button" disabled={busyId !== null} className="rounded-xl border border-current/20 px-4 py-2 disabled:opacity-50"
                onClick={() => setConfirm(null)}>{t('Cancelar', 'Cancel')}</button>
              <button type="button" disabled={busyId !== null || !!actionError
                || (confirm.action === 'delete' && confirmationName !== confirmingGame.gameName)}
                aria-label={confirm.action === 'deactivate'
                  ? t('Confirmar desactivación', 'Confirm deactivation')
                  : confirm.action === 'archive'
                  ? t('Confirmar archivo', 'Confirm archival')
                  : t('Confirmar borrado definitivo', 'Confirm permanent deletion')}
                className="rounded-xl border border-current/20 bg-primary/20 px-4 py-2 disabled:opacity-50"
                onClick={() => void runAction(confirmingGame, confirm.action === 'deactivate' ? 'toggle' : confirm.action)}>
                {confirm.action === 'deactivate'
                  ? t('Pausar', 'Pause')
                  : confirm.action === 'archive'
                  ? t('Archivar', 'Archive')
                  : t('Borrar', 'Delete')}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
      {configuring && archived && configuredGame ? <section aria-label={configuredGame.gameName} className="admin-dialog game-configuration flex-1 space-y-4 overflow-y-auto">
        <header className="configuration-header">
          <h1>{configuredGame.gameName}</h1>
          <EditorPreferences />
          <button type="button" className="rounded-xl border border-current/20 px-4 py-2" onClick={() => setConfigureId(null)}>
            {t('Atrás', 'Back')}
          </button>
        </header>
        <p className="px-5">{t('Esta partida está archivada. Desarchívala para acceder a su configuración.', 'This event is archived. Restore it to access its settings.')}</p>
        <div className="px-5" role="group" aria-label={t(`Acciones de ${configuredGame.gameName}`, `Actions for ${configuredGame.gameName}`)}>
          {renderActions(configuredGame)}
        </div>
      </section> : configuring && <GameConfigurationDialog
        embedded
        preferences={<EditorPreferences />}
        activityVersion={activityVersion}
        eventActions={configuredGame && <div role="group" aria-label={t(`Acciones de ${configuredGame.gameName}`, `Actions for ${configuredGame.gameName}`)}>
          {renderActions(configuredGame)}
        </div>}
        returnFocusRef={createButton}
        key={params.get('create') === '1' || params.get('setup') ? 'setup' : params.get('form') || configureId!}
        gameType={params.get('create') === '1' ? selectedType : undefined}
        gameId={params.get('setup') || params.get('form') || configureId || undefined}
        requireSetup={params.has('setup')}
        initialSection={params.get('form') ? 'form' : 'appearance'}
        onCreated={id => setParams(current => {
          const next = new URLSearchParams(current)
          next.delete('create')
          next.set('setup', id)
          return next
        }, { replace: true })}
        onClose={() => {
        setConfigureId(null)
        setParams(current => {
          const next = new URLSearchParams(current)
          next.delete('create')
          next.delete('form')
          next.delete('setup')
          return next
        }, { replace: true })
        setVersion(value => value + 1)
      }} />}
    </div>
  )
}
