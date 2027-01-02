import { useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import type { Empareja2SceneController } from './empareja2Scene'

export type Transition = 'glide' | 'jump' | 'trail'
export type Flight = { origin: DOMRect; mode: Transition; source: HTMLCanvasElement | null; tone: string }

// Short filtered air sweep triggered by the tap. No remote audio or background music.
export function whoosh() {
  if (!window.AudioContext) return
  try {
    const audio = new AudioContext()
    const buffer = audio.createBuffer(1, Math.floor(audio.sampleRate * .52), audio.sampleRate)
    const noise = buffer.getChannelData(0)
    for (let i = 0; i < noise.length; i++) noise[i] = Math.random() * 2 - 1
    const air = audio.createBufferSource()
    air.buffer = buffer
    const filter = audio.createBiquadFilter()
    filter.type = 'bandpass'
    const gain = audio.createGain()
    const start = audio.currentTime + .12
    filter.frequency.setValueAtTime(340, start)
    filter.frequency.exponentialRampToValueAtTime(2400, start + .29)
    filter.frequency.exponentialRampToValueAtTime(185, start + .5)
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(.32, start + .27)
    gain.gain.exponentialRampToValueAtTime(.0001, start + .51)
    air.connect(filter).connect(gain).connect(audio.destination)
    air.onended = () => { void audio.close() }
    air.start(start)
  } catch { /* Audio may be disabled on the device. */ }
}

type Props = {
  flight: Flight
  scene: React.RefObject<Empareja2SceneController | null>
  onFinish: () => void
}

export default function RevealFlight({ flight, scene, onFinish }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const { source, origin, mode } = flight
  useLayoutEffect(() => {
    const token = ref.current
    if (!token || !scene.current?.landingPoint || !origin.width || !source) {
      onFinish()
      return
    }
    // Keep the exact frame that was tapped, including the background, during the change of screen.
    token.querySelector('canvas')?.getContext('2d')?.drawImage(source, 0, 0, 512, 512)
    const start = performance.now()
    const trail = mode === 'trail'
    const glide = mode === 'glide'
    const duration = glide ? 760 : trail ? 800 : 1010
    const [portrait, face] = token.querySelectorAll('canvas')
    const ink = face.getContext('2d')
    const smooth = (fraction: number) => {
      const n = Math.min(1, Math.max(0, fraction))
      return n * n * (3 - 2 * n)
    }
    const cx = origin.left + origin.width / 2, cy = origin.top + origin.height / 2
    const height = Math.min(innerHeight * .28, Math.max(50, origin.top - 10))
    let frame = 0
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / duration))
      const target = scene.current?.landingPoint?.()
      if (!target || t >= 1) {
        onFinish()
        return
      }
      const u = Math.min(1, Math.max(0, glide ? t / .8 : (t - .16) / .68))
      const progress = smooth(u)
      const squash = t < .16 ? .18 * Math.sin(Math.PI * t / .16)
        : t > .84 ? .09 * Math.sin(Math.PI * (t - .84) / .16) : 0
      const x = (target.x - cx) * progress + (trail ? 64 * Math.sin(u * Math.PI * 2) : 0)
      const y = (target.y - cy) * progress - (glide ? 9 : height) * 4 * u * (1 - u)
      const scale = 1 + (target.width / origin.width - 1) * progress
      const size = trail ? Math.max(.15, 1 - 4 * Math.min(t, 1-t)) : 1
      const tilt = target.angle * progress - (mode === 'jump' ? Math.PI * 2 * progress : 0)
      const stretch = mode === 'jump' ? squash : 0

      // Grow the portrait into the actual canvas texture used by the 3D card.
      const blend = trail ? smooth((t - .78) / .18) : smooth((u - .16) / .78)
      if (blend > 0 && ink && target.face.width) {
        ink.clearRect(0, 0, face.width, face.height)
        ink.drawImage(target.face, 0, 0, face.width, face.height)
      }
      face.style.opacity = String(blend)
      portrait.style.transform = 'translateY(' + (-50 - 3.9 * blend) + '%)'
      portrait.style.opacity = String(1 - smooth((blend - .75) / .25))
      token.style.height = origin.width * (1 + blend * (face.height / face.width - 1)) + 'px'
      token.style.opacity = String(1 - smooth((t - .85) / .15))
      token.style.boxShadow = '0 0 0 3px rgba(255,163,71,' + (1 - blend) + '),0 12px 32px #0006'
      token.style.borderRadius = (11 - blend * 3) + '%'
      token.style.transform = `translate3d(${x}px,${y + stretch * origin.width * scale / 2}px,0) translateY(-50%) rotate(${tilt}rad) scale(${size * scale * (1 + stretch * .42)},${size * scale * (1 - stretch)})`
      if (trail) {
        const glow = Math.min(1, (1 - size) * 1.65)
        token.style.setProperty('--glow', String(glow))
        token.style.borderRadius = (11 + glow * 39 - blend * 3) + '%'
        if (u > 0 && u < 1 && typeof token.animate === 'function') {
          const echo = document.createElement('i')
          echo.className = 'reel-echo'
          echo.style.left = (cx + x) + 'px'
          echo.style.top = (cy + y) + 'px'
          document.body.append(echo)
          const fade = echo.animate([{ transform:'scale(1)' }, { transform:'scale(.1)', opacity:0 }], 235)
          fade.onfinish = () => echo.remove()
        }
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [origin, mode, onFinish, scene, source])
  return createPortal(<>
    <div className="reel-afterglow" aria-hidden="true" style={{ color: flight.tone }} />
    <div ref={ref} aria-hidden="true" className="reel-flight" data-transition={mode}
      style={{ left: origin.left, top: origin.top + origin.height / 2, width: origin.width, height: origin.height, transform: 'translateY(-50%)' }}>
      <canvas width={512} height={512} />
      <canvas width={512} height={706} />
    </div>
  </>, document.body)
}
