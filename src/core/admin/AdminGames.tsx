import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useSearchParams } from 'react-router-dom'
import { archiveOperatorGame, deleteOperatorGamePermanently, getCloseOperation, listOperatorGames, operatorGameHomeUrl, setOperatorGameActive, unarchiveOperatorGame, type OperatorGame } from '../../api/operatorGames'
import { games as catalog, getGameById } from '../../games'
import { useOperatorLanguage } from '../shell/operatorLanguage'
import GameConfigurationDialog from './GameConfigurationDialog'
import GameShowcase from './GameShowcase'
import { AdminIcon as ActionIcon } from './AdminIcon'

export default function AdminGames({ onConfigurationChange }: { onConfigurationChange?: (open: boolean) => void } = {}) {
  const { language, t } = useOperatorLanguage()
  const [params, setParams] = useSearchParams()
  const archived = params.get('archived') === '1'
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<{ column: 'name' | 'status' | 'created' | 'players'; direction: 'ascending' | 'descending' }>({
    column: 'created', direction: 'descending',
  })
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
  const [chosenId, setChosenId] = useState('')
  const actionDialog = useRef<HTMLDivElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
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
      } else {
        const nextActive = !game.isActive
        const activity = await setOperatorGameActive(game.gameId, nextActive)
        setGames(current => current.map(item => item.gameId === game.gameId ? { ...item, ...activity } : item))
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
      setLoadedArchive(archived)
      setStatus('ready')
    }).catch(() => {
      if (!cancelled) setStatus('error')
    })
    return () => { cancelled = true }
  }, [version, archived])

  const closing = games.some(game => game.lifecycleState === 'closing' || game.rewardState === 'closing')
  useEffect(() => {
    if (!closing || busyId !== null || actionError || configureId) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      const operations = games.filter(game => game.lifecycleState === 'closing' && game.operationId)
      const refresh = operations.length
        ? Promise.all(games.map(async game => operations.includes(game)
          ? { ...game, ...await getCloseOperation(game.gameId, game.operationId!) } : game))
        : listOperatorGames(archived)
      void refresh.then(result => {
        if (!cancelled) setGames(result)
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
  const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim()
  const terms = normalize(search).split(/\s+/).filter(Boolean)
  const typeOf = (game: OperatorGame) => getGameById(game.gameType)?.id ?? game.gameType.toUpperCase()
  const counts = games.reduce<Record<string, number>>((result, game) => {
    const type = typeOf(game)
    result[type] = (result[type] ?? 0) + 1
    return result
  }, {})
  const requestedType = params.get('game')?.toUpperCase() ?? ''
  const selectedType = catalog.some(game => game.id === requestedType)
    ? requestedType
    : (catalog.find(game => counts[game.id]) ?? catalog[0])?.id ?? ''
  const selectGameType = (id: string) => {
    const next = new URLSearchParams(params)
    next.set('game', id)
    setParams(next, { replace: true })
  }
  const typeGames = games.filter(game => typeOf(game) === selectedType)
  const statusLabel = (game: OperatorGame) => {
    if (archived) return t('Archivada', 'Archived')
    if (game.lifecycleState === 'closing' || (!game.lifecycleState && game.rewardState === 'closing')) return t('Cerrando', 'Closing')
    if (game.isActive === true) return t('Activa', 'Active')
    if (game.isActive === false) return t('Pausada', 'Paused')
    return t('No disponible', 'Unavailable')
  }
  const sortValue = (game: OperatorGame) => {
    switch (sort.column) {
      case 'name': return game.gameName
      case 'status': return archived || game.isActive !== undefined || game.lifecycleState === 'closing' || game.rewardState === 'closing'
        ? statusLabel(game) : undefined
      case 'created': return game.createdAt ? Date.parse(game.createdAt) : undefined
      case 'players': return game.playerCount
    }
  }
  const filtered = typeGames.filter(game => terms.every(term => normalize(game.gameName).includes(term))).sort((left, right) => {
    const a = sortValue(left)
    const b = sortValue(right)
    if (a === undefined) return b === undefined ? 0 : 1
    if (b === undefined) return -1
    const comparison = typeof a === 'number' && typeof b === 'number'
      ? a - b : String(a).localeCompare(String(b), language, { sensitivity: 'base' })
    return sort.direction === 'ascending' ? comparison : -comparison
  })
  const columns = [
    { id: 'name', label: t('Nombre', 'Name') },
    { id: 'status', label: t('Estado', 'Status') },
    { id: 'created', label: t('Creada', 'Created') },
    { id: 'players', label: t('Jugadores', 'Players') },
  ] as const
  const setCatalogOpen = (open: boolean) => {
    const next = new URLSearchParams(params)
    if (open) next.set('create', '1')
    else next.delete('create')
    setParams(next, { replace: true })
  }
  const ready = status === 'ready' && loadedArchive === archived
  const confirmingGame = confirm ? games.find(game => game.gameId === confirm.gameId) : undefined

  useEffect(() => {
    if (!confirm) return
    const previousFocus = document.activeElement
    actionDialog.current?.focus()
    return () => {
      if (previousFocus instanceof HTMLElement) previousFocus.focus()
    }
  }, [confirm])

  const hasGameParam = params.has('game')
  useEffect(() => {
    if (!ready || hasGameParam || !selectedType) return
    const next = new URLSearchParams(params)
    next.set('game', selectedType)
    setParams(next, { replace: true })
  }, [ready, hasGameParam, selectedType, params, setParams])
  useEffect(() => { setChosenId('') }, [selectedType, archived])
  const chosenGame = filtered.find(game => game.gameId === chosenId) ?? filtered[0]

  const renderActions = (game: OperatorGame | undefined) => {
    const stack = ['STACK', 'DRIVE', 'CROSS'].includes(game?.gameType.toUpperCase() ?? '')
    const isClosing = !!game && (game.lifecycleState === 'closing' || (!game.lifecycleState && game.rewardState === 'closing'))
    const canEnter = !!game && (game.isActive === true || !!game.lifecycleState || (stack && (game.rewardState === 'closing' || game.rewardState === 'closed')))
    const blocked = !game || busyId !== null || !!actionError
    const activityLabel = isClosing ? t('Cerrando…', 'Closing…') : game?.isActive ? t('Pausar', 'Pause') : t('Reanudar', 'Resume')
    return <>
      <div className="flex flex-wrap gap-2">
        {archived ? <>
          <button type="button" disabled={blocked || !!game?.deletionStartedAt}
            aria-label={t('Desarchivar', 'Restore')} title={t('Desarchivar', 'Restore')}
            className="rounded-xl border border-current/20 p-3 disabled:opacity-50"
            onClick={() => game && void runAction(game, 'restore')}><ActionIcon name="restore" /></button>
          <button type="button" disabled={blocked} className="rounded-xl border border-red-400/40 p-3 disabled:opacity-50"
            aria-label={t('Borrar definitivamente', 'Delete permanently')} title={t('Borrar definitivamente', 'Delete permanently')}
            onClick={() => { if (game) { setConfirmationName(''); setConfirm({ gameId: game.gameId, action: 'delete' }) } }}>
            <ActionIcon name="delete" />
          </button>
        </> : <>
          {game && canEnter ? <Link to={operatorGameHomeUrl(game.gameId)} className="rounded-xl border border-current/20 bg-primary/20 p-3"
            title={t('Entrar', 'Open')}
            aria-label={t(`Entrar en la partida ${game.gameName}`, `Open event ${game.gameName}`)}>
            <ActionIcon name="open" />
          </Link> : <button type="button" disabled className="rounded-xl border border-current/20 p-3 opacity-50"
            aria-label={t('Entrar', 'Open')} title={t('Entrar', 'Open')}><ActionIcon name="open" /></button>}
          <button type="button" disabled={blocked} className="rounded-xl border border-current/20 p-3 disabled:opacity-50"
            aria-label={game ? t(`Configurar partida ${game.gameName}`, `Configure event ${game.gameName}`) : t('Configurar partida', 'Event settings')}
            title={t('Configurar partida', 'Event settings')} onClick={() => game && setConfigureId(game.gameId)}>
            <ActionIcon name="configure" />
          </button>
          <button type="button" disabled={blocked || isClosing || game?.isActive === undefined}
            aria-label={activityLabel} title={activityLabel}
            className="rounded-xl border border-current/20 p-3 disabled:opacity-50"
            onClick={() => { if (game) { if (game.isActive) setConfirm({ gameId: game.gameId, action: 'deactivate' }); else void runAction(game, 'toggle') } }}>
            <ActionIcon name={isClosing ? 'closing' : game?.isActive ? 'deactivate' : 'activate'} />
          </button>
          {game?.isActive === false && <button type="button" disabled={blocked} className="rounded-xl border border-red-400/40 p-3 disabled:opacity-50"
            aria-label={t('Archivar', 'Archive')} title={t('Archivar', 'Archive')}
            onClick={() => setConfirm({ gameId: game.gameId, action: 'archive' })}><ActionIcon name="archive" /></button>}
        </>}
      </div>
      {game?.deletionStartedAt && <p role="status" className="text-xs text-textSub">{t(
        'Borrado iniciado. No se puede desarchivar; reintenta el borrado para completarlo.',
        'Deletion started. Restoration is unavailable; retry deletion to finish.',
      )}</p>}
      {isClosing && <p role="status" className="text-xs text-textSub">{t(
        'Cerrando; puedes archivar para detenerlo ahora.',
        'Closing; archive now to stop it.',
      )}</p>}
      {game && game.isActive === undefined && <p className="text-xs text-textSub">{t('Estado no disponible. Recarga tras actualizar el backend.', 'Status unavailable. Reload after updating the backend.')}</p>}
      {game?.isActive === false && !archived && !canEnter && <p className="text-xs text-textSub">{t('Activa la partida para entrar.', 'Activate the event to open it.')}</p>}
      {game && busyId === game.gameId && <p role="status" className="text-sm">{t('Guardando…', 'Saving…')}</p>}
    </>
  }
  return (
    <div className={configuring ? 'flex min-h-0 min-w-0 flex-1 flex-col' : 'mt-6 space-y-5'}>
      <div hidden={configuring} className="space-y-5">
      {actionError && <div role="alert" className="card space-y-2 p-4">
        <p>{actionError}</p>
        <button type="button" disabled={busyId !== null} className="rounded-xl border border-current/20 p-3 disabled:opacity-50"
          aria-label={t('Recargar partidas', 'Reload events')} title={t('Recargar partidas', 'Reload events')} onClick={() => {
          setActionError('')
          setConfirm(null)
          setVersion(version + 1)
        }}><ActionIcon name="reload" /></button>
      </div>}
      {archived && <h2 className="text-xl font-semibold">{t('Partidas archivadas', 'Archived events')}</h2>}
      {(status === 'loading' || (status === 'ready' && !ready)) && <p role="status">{t('Cargando partidas…', 'Loading events…')}</p>}
      {status === 'error' && <div className="card space-y-3 p-6">
        <p role="alert">{t('No se pudieron cargar tus partidas. Comprueba tu conexión y tu sesión.', 'Could not load your events. Check your connection and session.')}</p>
        <button type="button" className="rounded-xl border border-current/20 p-3" onClick={() => setVersion(version + 1)}
          aria-label={t('Reintentar', 'Retry')} title={t('Reintentar', 'Retry')}>
          <ActionIcon name="reload" />
        </button>
      </div>}
      {ready && <GameShowcase games={catalog} counts={counts} selectedId={selectedType} onSelect={selectGameType}
        onOpen={archived ? undefined : () => setCatalogOpen(true)} />}
      <div className="card space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 sm:max-w-xl">
            <label htmlFor="event-search" className="sr-only">{t('Buscar partidas', 'Search events')}</label>
            <input ref={searchInput} id="event-search" type="search" value={search} onChange={event => setSearch(event.target.value)}
              placeholder={t('Buscar por nombre de partida…', 'Search by event name…')}
              className="w-full rounded-xl border border-current/20 bg-surface px-4 py-3 text-base text-textMain" />
          </div>
          <div role="group" aria-label={t('Acciones de partidas', 'Event list actions')} className="ml-auto flex shrink-0 items-center gap-2">
            <button type="button" disabled={busyId !== null} aria-pressed={archived}
              aria-label={archived ? t('Volver a partidas', 'Back to events') : t('Ver partidas archivadas', 'View archived events')}
              title={archived ? t('Volver a partidas', 'Back to events') : t('Ver partidas archivadas', 'View archived events')}
              onClick={() => {
                const next = new URLSearchParams(params)
                if (archived) next.delete('archived')
                else next.set('archived', '1')
                setParams(next)
              }}
              className="rounded-xl border border-current/20 p-3 disabled:opacity-50">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="h-6 w-6">
                {archived ? <path d="m14 6-6 6 6 6M8 12h13" /> : <><path d="M4 8h16v13H4zM3 3h18v5H3zM9 12h6" /></>}
              </svg>
            </button>
            <button type="button" disabled={busyId !== null} onClick={() => setCatalogOpen(true)}
              aria-label={t('Crear partida', 'Create event')} title={t('Crear partida', 'Create event')}
              className="shrink-0 rounded-xl border border-current/20 bg-primary/20 p-3 disabled:opacity-50">
              <ActionIcon name="create" />
            </button>
          </div>
      </div>
      {ready && filtered.length > 0 && <div className="overflow-x-auto">
          <table className="admin-table w-full text-left text-sm" aria-label={archived ? t('Partidas archivadas', 'Archived events') : t('Mis partidas', 'My events')}>
            <caption className="sr-only">{archived ? t('Partidas archivadas', 'Archived events') : t('Mis partidas', 'My events')}</caption>
            <thead><tr>
              <th scope="col" className="p-2"><span className="sr-only">{t('Selección', 'Selection')}</span></th>
              {columns.map(column => <th key={column.id} scope="col" className="p-2 whitespace-nowrap"
                aria-sort={sort.column === column.id ? sort.direction : undefined}>
                <button type="button" className="inline-flex items-center gap-2 rounded px-1 py-2"
                  onClick={() => setSort(current => ({
                    column: column.id,
                    direction: current.column === column.id && current.direction === 'ascending' ? 'descending' : 'ascending',
                  }))}>
                  {column.label}
                  {sort.column === column.id && <span aria-hidden="true">{sort.direction === 'ascending' ? '↑' : '↓'}</span>}
                </button>
              </th>)}
              <th scope="col" className="p-2">{t('Acciones', 'Actions')}</th>
            </tr></thead>
            <tbody>{filtered.map(game => {
              const selected = chosenGame?.gameId === game.gameId
              return <tr key={game.gameId} onClick={() => { if (busyId === null) setChosenId(game.gameId) }}
                className={`cursor-pointer border-t border-current/10 ${selected ? 'bg-primary/5' : ''}`}>
                <td className="w-10 p-2">
                  <input type="radio" name="event-selection" checked={selected} disabled={busyId !== null}
                    aria-label={`${t('Seleccionar', 'Select')} ${game.gameName}`} className="h-4 w-4 accent-primary"
                    onChange={() => setChosenId(game.gameId)} />
                </td>
                <th scope="row" className="break-words p-2 font-medium">{game.gameName}</th>
                <td className="p-2 whitespace-nowrap">{statusLabel(game)}</td>
                <td className="p-2 whitespace-nowrap">{game.createdAt ? <time dateTime={game.createdAt}>{dateLabel(game)}</time> : dateLabel(game)}</td>
                <td className="p-2 tabular-nums">{game.playerCount ?? t('No disponible', 'Unavailable')}</td>
                <td className="w-64 p-2 align-middle" onClick={event => event.stopPropagation()}>
                  {selected && <div role="group" aria-label={t('Acciones de la partida seleccionada', 'Selected event actions')}
                    className="space-y-2">{renderActions(game)}</div>}
                </td>
              </tr>
            })}</tbody>
          </table>
      </div>}
      </div>
      {ready && games.length === 0 && <div className="card space-y-3 p-6">
        <h2 className="text-xl font-semibold">{archived ? t('No tienes partidas archivadas', 'No archived events') : t('Todavía no tienes partidas', 'No events yet')}</h2>
        <p className="text-textSub">{archived
          ? t('Aquí aparecerán las partidas que archives. Desarchivarlas no las activa.', 'Archived events appear here. Restoring them does not activate them.')
          : t('Pulsa Crear partida para elegir un juego del catálogo.', 'Select Create event to choose a game from the catalog.')}</p>
      </div>}
      {ready && games.length > 0 && typeGames.length === 0 && <p role="status" className="text-center text-textSub">
        {archived ? t('Este juego no tiene partidas archivadas.', 'This game has no archived events.') : t('Este juego no tiene partidas.', 'This game has no events.')}
      </p>}
      {ready && typeGames.length > 0 && filtered.length === 0 && <p role="status">
        {t('No hay partidas que coincidan con tu búsqueda.', 'No events match your search.')}
      </p>}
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
      </div>
      {configuring && <GameConfigurationDialog
        embedded
        returnFocusRef={searchInput}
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
