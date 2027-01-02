import { useEffect, useRef } from 'react'

const turn = Math.PI * 2
const fraction = (n: number) => n - Math.floor(n)
const random = (seed: number) => fraction(Math.sin(seed * 71.9) * 43758)
const dust = Array.from({ length: 142 }, (_, i) => ({
  angle: random(i + 2) * turn,
  depth: random(i + 111),
  speed: random(i + 376),
  bright: i % 5 === 0,
}))

// Isolated from the card transforms so the sparks travel in screen space.
export default function PairAura({ delay = 0 }: { delay?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const resize = () => {
      canvas.width = canvas.clientWidth * dpr
      canvas.height = canvas.clientHeight * dpr
    }
    resize()
    window.addEventListener('resize', resize)
    const start = performance.now()
    let frame = 0
    const draw = (now: number) => {
      const t = (now - start - delay) / 1000
      const { width, height } = canvas
      const unit = Math.min(width, height) / 440
      ctx.clearRect(0, 0, width, height)
      ctx.save()
      ctx.translate(width / 2, height / 2)
      ctx.scale(unit, unit)
      ctx.globalCompositeOperation = 'lighter'
      // The spiral contracts before the last turn, then travels out as a shock wave.
      const charge = 1 - Math.min(1, Math.abs(t) / 2)
      const radius = t < 0 ? 205 - 135 * charge ** 5 : 76 + 184 * (1 - Math.exp(-t * 5))
      for (let j = 0; j < 3; j++) {
        ctx.save()
        ctx.rotate(j * turn / 3 + t * 1.4)
        ctx.scale(1, .74)
        for (let k = 0; k < 32; k++) {
          const a = t * (2 + 5 * charge) - k * .068
          ctx.beginPath()
          ctx.arc(0, 0, radius + j * 7, a - .075, a)
          ctx.lineWidth = (1 - k / 32) * 3.2
          ctx.strokeStyle = k < 5 ? '#fff7be' : '#ff8720'
          ctx.globalAlpha = (1 - k / 32) * Math.max(0, 1 - Math.max(t, 0))
          ctx.stroke()
        }
        ctx.restore()
      }
      for (const { depth, speed, angle, bright } of dust) {
        const outward = t >= 0
        const elapsed = outward ? t : fraction(t * .55 + speed)
        const a = angle + (outward ? .12 * t : t * (1 + speed))
        const distance = outward ? (62 + depth * 325) * (1 - Math.exp(-t * (2.5 + speed * 4)))
          : 52 + (1 - elapsed) * (205 + depth * 120)
        const x = Math.cos(a) * distance
        const y = Math.sin(a) * distance * 1.28 + (outward ? t * t * 66 * speed : 0)
        const size = .65 + 1.65 * speed
        ctx.globalAlpha = outward ? Math.max(0, 1 - t * .61) : Math.sin(elapsed * Math.PI)
        ctx.fillStyle = bright ? '#fffad0' : speed < .45 ? '#ff7d21' : '#ffd371'
        ctx.fillRect(x - size / 2, y - size / 2, size, size)
        if (bright) {
          ctx.fillRect(x - 2.5 * size, y, 5 * size, 1)
          ctx.fillRect(x, y - 4 * size, 1, 8 * size)
        }
        if (outward && t < .55) {
          ctx.globalAlpha = (1 - t / .55) * .74
          ctx.beginPath()
          ctx.moveTo(x, y)
          ctx.lineTo(x * (1.6 - t), y * (1.6 - t))
          ctx.strokeStyle = '#ffc66a'
          ctx.lineWidth = size * .72
          ctx.stroke()
        }
      }
      ctx.restore()
      if (t < 1.65) frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
    }
  }, [delay])
  return <canvas className="pair-aura" ref={ref} aria-hidden="true" />
}
