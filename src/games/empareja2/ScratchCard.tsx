import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import qrcode from 'qrcode-generator'
import { erase, paintFoil, prizeHeight, width } from './scratchFoil'
import CardPortrait from './CardPortrait'
import TicketMagic, { type TicketOpening } from './TicketMagic'
import './scratch.css'

type TicketProps = {
  english: boolean
  revealed: boolean
  onReveal: () => void
  prizeName: string
  token?: string | null
  qrLabel?: string
  message?: string
  preview?: boolean
  opening?: TicketOpening
}

function TicketCode({ value, label }: { value: string; label: string }) {
  // Render on device, including a four-module quiet zone. Never send the claim token to an image service.
  const source = useMemo(() => {
    const code = qrcode(0, 'M')
    code.addData(value)
    code.make()
    return code.createDataURL(6, 24)
  }, [value])
  return <img alt={label} src={source} draggable={false} />
}

export default function ScratchCard({ english, revealed, onReveal, prizeName, token, qrLabel, message, preview, opening }: TicketProps) {
  const turned = useRef(Boolean(opening))
  const stock = useRef<HTMLDivElement>(null)
  const prize = useRef<HTMLCanvasElement>(null)
  const code = useRef<HTMLCanvasElement>(null)
  const stroke = useRef<{ id: number; angle: number; point: { x: number; y: number } } | null>(null)
  const cells = useRef({ prize: new Set<number>(), code: new Set<number>() })
  const [started, setStarted] = useState(false)
  const [readable, setReadable] = useState(false)
  // Only a deliberate skip or a restored session shows bare paper. Reporting a
  // result to the host must never clear either canvas or end the current stroke.
  const uncovered = revealed && !started
  useLayoutEffect(() => {
    if (revealed) return
    stroke.current = null
    stock.current?.style.removeProperty('transform')
    cells.current.prize.clear()
    cells.current.code.clear()
    setStarted(false)
    setReadable(false)
    if (prize.current) paintFoil(prize.current)
    if (code.current) paintFoil(code.current)
  }, [revealed])

  const scratch = (event: PointerEvent<HTMLDivElement>) => {
    if (opening || uncovered || !stock.current || !prize.current || !code.current) return
    const point = { x: event.clientX, y: event.clientY }
    if (event.type === 'pointerdown') {
      if (stroke.current || event.button !== 0 || (event.target !== prize.current && event.target !== code.current)) return
      event.currentTarget.setPointerCapture?.(event.pointerId)
      // Keep the frame under the finger when data-idle removes the CSS animation.
      const transform = getComputedStyle(stock.current).transform
      const matrix = transform && transform !== 'none' ? new DOMMatrixReadOnly(transform) : null
      stroke.current = { id: event.pointerId, point, angle: matrix ? Math.atan2(matrix.b, matrix.a) : 0 }
      if (!started) {
        stock.current.style.transform = transform
        setStarted(true)
      }
    }
    const current = stroke.current
    if (!current || current.id !== event.pointerId) return
    const top = erase(prize.current, cells.current.prize, current.point, point, current.angle)
    if (!readable && top >= .5) setReadable(true)
    const fraction = erase(code.current, cells.current.code, current.point, point, current.angle)
    current.point = point
    // Enable redemption and post-game actions without altering the remaining foil.
    if (!revealed && fraction >= .85) onReveal()
  }
  const end = (event: PointerEvent<HTMLDivElement>) => {
    if (stroke.current?.id === event.pointerId) stroke.current = null
  }

  const qr = preview ? (message ? null : 'EMPAREJA2-DEMO-NOT-VALID') : token
  const hint = english ? 'Swipe to scratch' : 'Desliza para rascar'
  const done = preview ? (english ? 'Preview only. No prize is awarded.' : 'Simulación sin premio real')
    : qr ? (english ? 'Show this QR to claim your prize' : 'Muestra este QR para canjear tu premio')
    : (english ? 'Pair validated!' : '¡Pareja válida!')
  return <section className="pair-ticket" data-turning={!!opening} data-turned={turned.current} aria-label={english ? 'Scratch card' : 'Rasca de premios'}>
    {opening && <TicketMagic {...opening} english={english} />}
    <div className="ticket-rotor">
      {opening && <div className="turn-face" aria-hidden="true">
        <CardPortrait card={opening.pair.characters[0]} storyRole={english ? 'You are' : 'Tú eres'} />
      </div>}
      <div ref={stock} aria-hidden={!!opening} className="ticket-stock" data-idle={!started && !revealed}>
        <div className="ticket-print">
          <img className="ticket-art" alt={english ? 'Scratch to win' : 'Rasca tu premio'}
            src={english ? '/games/empareja2/rasca-en.webp' : '/games/empareja2/rasca-es.webp'} draggable={false} />
          <div className="ticket-fields" onPointerDown={scratch} onPointerMove={scratch} onPointerUp={end}
            onPointerCancel={end} onLostPointerCapture={end}>
            <div className="ticket-prize">
              <strong aria-live="polite" aria-hidden={!readable && !uncovered} data-long={prizeName.length > 22}>{prizeName}</strong>
              <canvas ref={prize} width={width} height={prizeHeight} aria-hidden="true" data-cleared={uncovered} />
            </div>
            <div className="ticket-code">
              <div className="ticket-paper" aria-hidden={!revealed}>
                {qr ? <TicketCode value={qr} label={qrLabel || 'QR ' + prizeName} /> : <span>{message}</span>}
              </div>
              <canvas ref={code} width={width} height={width} aria-hidden="true" data-cleared={uncovered} />
              {!started && !revealed && <svg className="ticket-gesture" viewBox="0 0 64 72" aria-hidden="true">
                <circle cx="23" cy="15" r="13" fill="#ffdf4a" stroke="#fff" strokeWidth="3" />
                <path fill="white" stroke="#160b04" strokeWidth="3.5" strokeLinejoin="round"
                  d="M17 39V14a6 6 0 0 1 12 0v15a6 6 0 0 1 11 2q8-3 10 5 10-1 10 9c0 12-4 14-7 22H24L6 46q-5-10 5-10z" />
              </svg>}
            </div>
          </div>
          <div className="ticket-hint" aria-live="polite">
            {revealed && !readable && !uncovered ? (english ? 'Scratch your prize above' : 'Rasca el premio de arriba')
              : revealed ? done : readable ? (english ? 'Scratch the square below' : 'Rasca el cuadrado de abajo') : hint}
          </div>
        </div>
        <div className="ticket-stub" aria-hidden="true">
          <b>EMPAREJA2</b><i/><span>{english ? 'SERIES' : 'SERIE'} 02</span>
        </div>
      </div>
    </div>
    <div className="ticket-action">
      {opening ? null : revealed ? ((readable || uncovered) && prizeName.length > 40 && <span>{prizeName}</span>)
        : <button type="button" onClick={() => { setStarted(false); onReveal() }}>{english ? 'Reveal without scratching' : 'Ver resultado sin rascar'}</button>}
    </div>
  </section>
}
