import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { listOperatorGames, type OperatorGame } from '../api/operatorGames'
import { useAuth } from '../auth/AuthContext'
import GamePlayPreview from '../core/admin/GamePlayPreview'
import { useOperatorLanguage } from '../core/shell/operatorLanguage'
import type { Empareja2CatalogPair } from '../games/empareja2/empareja2Types'
import { loadPreviewPairs, previewEventCode } from '../games/empareja2/previewCatalog'
import StandBackdrop from '../games/empareja2/StandBackdrop'
import CardPortrait from '../games/empareja2/CardPortrait'
import { previewSelection, encounterClip } from '../games/empareja2/storyCards'
import '../games/empareja2/story.css'

const field = 'min-w-0 flex-1 rounded-xl border border-white/20 bg-[#202027] px-3 py-2.5 text-sm text-white'
const action = 'rounded-xl bg-[#ff931f] px-4 py-2.5 text-sm font-bold text-black hover:bg-[#ffac54]'
export default function Empareja2CatalogPreview() {
  const { isAuthenticated, isInitializing } = useAuth()
  const { t, language } = useOperatorLanguage()
  const [params, setParams] = useSearchParams()
  const [events, setEvents] = useState<OperatorGame[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [input, setInput] = useState('')
  const [invalid, setInvalid] = useState(false)
  const code = previewEventCode(params.get('gameId') ?? '')
  const [chosen, setChosen] = useState('')
  const event = events.find(item => item.gameId === chosen) ?? events[0]

  useEffect(() => {
    if (!isAuthenticated || code) return
    let cancelled = false
    setStatus('loading')
    listOperatorGames().then(items => {
      if (cancelled) return
      const available = items.filter(item => item.gameType === 'EMPAREJA2' && !item.archivedAt)
      setEvents(available.sort((a, b) => Number(!!b.isActive) - Number(!!a.isActive)))
      setStatus('ready')
    }).catch(() => { if (!cancelled) setStatus('error') })
    return () => { cancelled = true }
  }, [isAuthenticated, code])

  function changeCode(next: string) {
    const query = new URLSearchParams(params)
    query.delete('demo')
    query.delete('parejas')
    if (next) query.set('gameId', next)
    else query.delete('gameId')
    setParams(query)
  }

  if (code) return <CatalogTrial key={code} gameId={code} operator={false}>
    <button className="pair-change" onClick={() => changeCode('')}>{t('Cambiar evento', 'Change event')} <span aria-hidden="true">↗</span></button>
  </CatalogTrial>
  if (isInitializing || (isAuthenticated && status === 'loading')) {
    return <p role="status">{t('Buscando eventos de EMPAREJA2…', 'Looking for EMPAREJA2 events…')}</p>
  }
  if (isAuthenticated && event) return <CatalogTrial key={event.gameId} gameId={event.gameId} operator>
    <select aria-label={t('Evento', 'Event')} className={field} value={event.gameId}
      onChange={e => setChosen(e.target.value)}>
      {events.map(item => <option key={item.gameId} value={item.gameId}>
        {item.gameName} · {item.gameId}{item.isActive === false ? t(' (inactivo)', ' (inactive)') : ''}
      </option>)}
    </select>
  </CatalogTrial>

  return <section className="mx-auto max-w-md rounded-3xl border border-white/10 bg-[#15151b] p-6 text-white shadow-xl">
    <img src="/images/empareja2-logo.svg" alt="EMPAREJA2" className="mb-5 h-16 max-w-full object-contain" />
    <h1 className="text-2xl font-bold">{t('Prueba las parejas de tu evento', 'Try your event’s pairs')}</h1>
    {!isAuthenticated ? <>
      <p className="mb-5 mt-2 text-sm leading-6 text-gray-300">{t(
        'Entra en STAND para elegir un evento y ver las parejas con las dos imágenes disponibles.',
        'Sign in to STAND to pick an event and see pairs with both images available.')}</p>
      <Link className={action + ' block text-center'} to={'/login?returnUrl=' + encodeURIComponent('/preview/EMPAREJA2?lang=' + language)}>
        {t('Entrar en STAND', 'Sign in to STAND')}
      </Link>
    </> : <p role="status" className="mt-3 text-sm">{status === 'error'
      ? t('No se pudieron consultar tus eventos.', 'Could not load your events.')
      : t('No tienes eventos de EMPAREJA2 sin archivar.', 'You have no unarchived EMPAREJA2 events.')}</p>}
    <form className="mt-5 border-t border-white/10 pt-5" onSubmit={e => {
      e.preventDefault()
      const next = previewEventCode(input)
      setInvalid(!next)
      if (next) changeCode(next)
    }}>
      <label className="text-sm text-gray-300" htmlFor="event-link">{t('¿Tienes el enlace del QR o el código del evento?', 'Have the QR link or event code?')}</label>
      <div className="mt-2 flex gap-2">
        <input id="event-link" className={field} value={input} onChange={e => { setInput(e.target.value); setInvalid(false) }}
          placeholder={t('Enlace o 6 caracteres', 'Link or 6 characters')} />
        <button className="rounded-xl border border-white/30 px-4 text-sm font-semibold">{t('Abrir', 'Open')}</button>
      </div>
      {invalid && <p className="mt-2 text-sm text-orange-300" role="alert">{t('Usa el enlace de juego o el código de 6 caracteres.', 'Enter a play link or a 6-character code.')}</p>}
    </form>
  </section>
}

function CatalogTrial({ gameId, operator, children }: { gameId: string; operator: boolean; children: React.ReactNode }) {
  const { t } = useOperatorLanguage()
  const [params] = useSearchParams()
  const preferred = params.get('demo') === 'copa' ? 'mancha' : params.get('demo')
  const shortlist = params.get('parejas')
  const character = params.get('personaje')?.trim().toLowerCase()
  const [pairs, setPairs] = useState<Empareja2CatalogPair[]>([])
  const gallery = useRef<HTMLDialogElement>(null)
  const [browsing, setBrowsing] = useState(false)
  const [selection, setIndex] = useState<number | null>(null)
  const index = selection ?? Math.max(0, pairs.findIndex(pair => character
    ? pair.characters.some(card => card.name.toLowerCase() === character)
    : !!preferred && encounterClip(pair) === preferred))
  const [retry, setRetry] = useState(0)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setStatus('loading')
    setPairs([])
    setIndex(null)
    loadPreviewPairs(gameId, operator, signal, ready => {
      setPairs(previewSelection(ready, shortlist))
    }).then(() => {
      if (signal.aborted) return
      setStatus('ready')
    }).catch(() => { if (!signal.aborted) setStatus('error') })
    return () => controller.abort()
  }, [gameId, operator, retry, shortlist])

  const selected = pairs[index]
  const secondPhone = params.get('lado') === '2'
  const assigned: Empareja2CatalogPair = secondPhone && selected
    ? { characters: [selected.characters[1], selected.characters[0]] }
    : selected
  const step = (direction: number) => setIndex((index + direction + pairs.length) % pairs.length)
  return <div className="empareja2-catalog-preview">
    <StandBackdrop />
    <header className="pair-top">
      <img src="/images/stand-logo-light.png" alt="stand" />
      <span>{t('Modo prueba', 'Preview mode')}</span>
      {children}
    </header>
    {status === 'loading' ? <div className="pair-loading" role="status">
      <span aria-hidden="true">✦</span>
      {t('Preparando parejas', 'Preparing pairs')} · {pairs.length}
    </div>
      : status === 'error' || !selected ? <div className="space-y-4 rounded-xl bg-white/10 p-5">
        <p role="alert">{status === 'error'
          ? t('No se pudo abrir el catálogo. Comprueba el evento y la conexión.', 'Could not open the catalog. Check the event and your connection.')
          : t('No hay parejas seleccionadas con las dos imágenes disponibles.', 'No selected pairs have both images available.')}</p>
        <button className={action} onClick={() => setRetry(value => value + 1)}>{t('Reintentar', 'Retry')}</button>
      </div> : <>
        <GamePlayPreview key={`${index}-${secondPhone}`} gameType="EMPAREJA2" showReset={false} settings={{
          storybook: true, numPairs: pairs.length, showCards: !!character,
          catalogPairs: [assigned, ...pairs.slice(index + 1), ...pairs.slice(0, index)],
        }} />
        <nav className="pair-picker" aria-label={t('Catálogo de parejas', 'Pair catalog')}>
          <button className="pair-grid-toggle" aria-label={t('Ver todas las parejas', 'View all pairs')}
            title={t('Ver todas las parejas', 'View all pairs')} onClick={() => {
              setBrowsing(true)
              gallery.current?.showModal()
            }}>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true">
              <rect width="7" height="7" rx="2"/><rect x="11" width="7" height="7" rx="2"/>
              <rect y="11" width="7" height="7" rx="2"/><rect x="11" y="11" width="7" height="7" rx="2"/>
            </svg>
          </button>
          <button type="button" aria-label={t('Pareja anterior', 'Previous pair')} onClick={() => step(-1)} disabled={pairs.length === 1}>‹</button>
          <label>
            <span>{t('Pareja', 'Pair')} {index + 1} / {pairs.length}</span>
            <strong>{selected.characters.map(c => c.name).join('  ·  ')} <i aria-hidden="true">⌄</i></strong>
            <select aria-label={t('Pareja', 'Pair')} value={index} onChange={e => setIndex(Number(e.target.value))}>
            {pairs.map(({ characters: [a, b] }, i) => <option key={i} value={i}>{i + 1}. {a.name} · {b.name}</option>)}
            </select>
          </label>
          <button type="button" aria-label={t('Pareja siguiente', 'Next pair')} onClick={() => step(1)} disabled={pairs.length === 1}>›</button>
        </nav>
        <dialog ref={gallery} className="pair-gallery" aria-label={t('Todas las parejas', 'All pairs')} onClose={() => setBrowsing(false)}>
          <header>
            <h2>{t('Todas las parejas', 'All pairs')} · {pairs.length}</h2>
            <button type="button" aria-label={t('Cerrar', 'Close')} onClick={() => gallery.current?.close()}>×</button>
          </header>
          {browsing && <div>
            {pairs.map(({ characters: [a, b] }, i) => <button key={i} type="button" aria-current={i === index}
              onClick={() => { setIndex(i); gallery.current?.close() }}>
              <CardPortrait size={256} card={a}/><CardPortrait size={256} card={b}/>
              <span>{a.name} · {b.name}</span>
            </button>)}
          </div>}
        </dialog>
      </>}
  </div>
}
