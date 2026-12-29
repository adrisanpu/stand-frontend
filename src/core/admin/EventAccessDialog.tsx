import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import qrcode from 'qrcode-generator'
import { operatorGameHomeUrl } from '../../api/operatorGames'
import { getJoinUrl, getRedeemUrl } from '../lib/joinUrl'
import { useOperatorLanguage } from '../shell/operatorLanguage'

type Destination = 'home' | 'join' | 'redeem'

export default function EventAccessDialog({ gameId, onClose }: { gameId: string; onClose: () => void }) {
  const { t } = useOperatorLanguage()
  const [destination, setDestination] = useState<Destination>('home')
  const dialog = useRef<HTMLDivElement>(null)
  const destinations = {
    home: { label: 'Home', url: new URL(operatorGameHomeUrl(gameId), window.location.origin).href },
    join: { label: t('Formulario móvil', 'Mobile form'), url: getJoinUrl(gameId) },
    redeem: { label: t('Validador de premios', 'Prize validator'), url: getRedeemUrl(gameId) },
  }
  const selected = destinations[destination]
  const qr = useMemo(() => {
    const code = qrcode(0, 'M')
    code.addData(selected.url)
    code.make()
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(code.createSvgTag({ cellSize: 4, margin: 16 }))}`
  }, [selected.url])

  useEffect(() => {
    const previous = document.activeElement
    dialog.current?.focus()
    return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus() }
  }, [])

  return <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4"
    onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="event-access-title" tabIndex={-1}
      className="admin-dialog max-h-[90dvh] w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl border p-5 shadow-xl"
      onKeyDown={event => {
        if (event.key === 'Escape') { event.stopPropagation(); onClose(); return }
        if (event.key !== 'Tab') return
        const controls = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]') ?? [])
        const first = controls[0], last = controls[controls.length - 1]
        if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) {
          event.preventDefault(); last?.focus()
        } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog.current)) {
          event.preventDefault(); first?.focus()
        }
        event.stopPropagation()
      }}>
      <div className="flex items-center justify-between gap-3">
        <h2 id="event-access-title" className="text-lg font-semibold">{t('Acceder a la partida', 'Access event')}</h2>
        <button type="button" className="rounded-lg border border-current/20 px-3 py-2" onClick={onClose}>
          {t('Cerrar', 'Close')}
        </button>
      </div>
      <p className="text-sm text-textSub">{t('Elige un destino y escanea el código o abre el enlace.', 'Choose a destination and scan the code or open the link.')}</p>
      <div role="group" aria-label={t('Destino', 'Destination')} className="flex flex-wrap gap-2">
        {(Object.keys(destinations) as Destination[]).map(id => <button key={id} type="button"
          aria-pressed={destination === id} onClick={() => setDestination(id)}
          className={`rounded-xl border px-3 py-2 text-sm ${destination === id ? 'border-primary bg-primary/20 font-semibold' : 'border-current/20'}`}>
          {destinations[id].label}
        </button>)}
      </div>
      <div className="flex flex-col items-center gap-3 text-center">
        <img src={qr} data-qr-value={selected.url} alt={t(`QR de ${selected.label}`, `${selected.label} QR code`)}
          className="h-52 w-52 max-w-full rounded-xl bg-white" />
        {destination === 'home' ? <>
          <Link to={operatorGameHomeUrl(gameId)} className="rounded-xl border border-primary bg-primary/20 px-4 py-3 font-semibold">
            {t('Abrir Home en pantalla', 'Open Home display')}
          </Link>
          <p className="max-w-full break-all text-sm text-textSub">{selected.url}</p>
        </> : <a href={selected.url} target="_blank" rel="noreferrer" className="max-w-full break-all text-sm underline">
          {selected.url}
        </a>}
        {destination === 'home' && <p className="text-xs text-textSub">{t(
          'Muestra el Home editado con su QR en pantalla grande. Requiere iniciar sesión.',
          'Show your edited Home and its QR code on the big screen. Sign-in required.',
        )}</p>}
      </div>
    </div>
  </div>
}
