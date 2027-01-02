import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import './match.css'

const width = 640
const height = 288
const radius = 47
const step = 16
const threshold = 0.46
type Point = { x: number; y: number }

// Count unique cells along the whole stroke, including gaps between touch events.
// This avoids synchronous canvas readbacks on every frame on mobile.
export function scratchStroke(cells: Set<number>, from: Point, to: Point) {
  const dx = to.x - from.x, dy = to.y - from.y
  const lengthSquared = dx * dx + dy * dy
  for (let y = step / 2; y < height; y += step) {
    for (let x = step / 2; x < width; x += step) {
      const t = lengthSquared ? Math.max(0, Math.min(1, ((x - from.x) * dx + (y - from.y) * dy) / lengthSquared)) : 0
      if ((x - from.x - t * dx) ** 2 + (y - from.y - t * dy) ** 2 <= radius ** 2) cells.add(y * width + x)
    }
  }
  return cells.size * step * step / (width * height)
}

export default function ScratchCard({ english, onReveal, prizeName }: {
  english: boolean
  onReveal: () => void
  prizeName?: string
}) {
  const foil = useRef<HTMLCanvasElement>(null)
  const stroke = useRef<{ id: number; point: Point } | null>(null)
  const cells = useRef(new Set<number>())
  const [started, setStarted] = useState(false)
  const [progress, setProgress] = useState(0)
  useLayoutEffect(() => {
    const ctx = foil.current?.getContext('2d')
    if (!ctx) return
    const metal = ctx.createLinearGradient(0, 0, width, height)
    const stops = ['#747c90', '#d2d7e5', '#fcfcff', '#939fb1', '#e8eaf2', '#a8afc0']
    stops.forEach((color, i) => metal.addColorStop(i / (stops.length - 1), color))
    ctx.fillStyle = metal
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = '#30354e24'
    for (let y = 0; y < height; y += 14) {
      for (let x = y % 28 / 2; x < width; x += 14) ctx.fillRect(x, y, 3, 3)
    }
  }, [])

  const scratch = (event: PointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget
    const box = canvas.getBoundingClientRect()
    if (!box.width || !box.height) return
    const point = { x: (event.clientX - box.left) * width / box.width, y: (event.clientY - box.top) * height / box.height }
    if (event.type === 'pointerdown') {
      if (stroke.current || event.button !== 0) return
      canvas.setPointerCapture?.(event.pointerId)
      stroke.current = { id: event.pointerId, point }
      setStarted(true)
    }
    const current = stroke.current
    if (!current || current.id !== event.pointerId) return
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.globalCompositeOperation = 'destination-out'
      ctx.lineWidth = radius * 2
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(current.point.x, current.point.y)
      ctx.lineTo(point.x, point.y)
      ctx.stroke()
    }
    const fraction = scratchStroke(cells.current, current.point, point)
    current.point = point
    setProgress(Math.round(fraction / threshold * 100))
    if (fraction >= threshold) {
      stroke.current = null
      onReveal()
    }
  }
  const end = (event: PointerEvent<HTMLCanvasElement>) => {
    if (stroke.current?.id === event.pointerId) stroke.current = null
  }
  return <section className="pair-ticket" aria-label={english ? 'Scratch card' : 'Rasca de premios'}>
    <img alt="EMPAREJA2" src="/images/empareja2-logo.svg" />
    <h2>{english ? 'Scratch to reveal' : 'Rasca y descubre'}</h2>
    <div className="pair-foil" aria-hidden="true">
      <strong>{prizeName || '✦'}</strong>
      <canvas ref={foil} width={width} height={height} onPointerDown={scratch} onPointerMove={scratch}
        onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} />
      {!started && <span>
        <svg width="37" height="31" viewBox="0 0 42 32" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round">
          <path d="M3 19 24 4 9 26 37 7 22 28 39 18" />
        </svg>
        {english ? 'Scratch here' : 'Rasca aquí'}
      </span>}
    </div>
    <div className="pair-ticket-meter"><i style={{ width: progress + '%' }} /></div>
    <button type="button" onClick={onReveal}>{english ? 'Reveal without scratching' : 'Ver resultado sin rascar'}</button>
  </section>
}
