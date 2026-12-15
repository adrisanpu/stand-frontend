import { useCallback, useEffect, useRef, useState } from 'react'
import { PRIZE_CATALOG_CONFIG, type PrizeCategoryId } from './gameConfig'
import { type PrizeVoucher } from './standStore'
import { sudorinAudio } from './sudorinAudio'

interface GachaponMachineProps {
  runId: string
  distanceMeters: number
  reducedMotion: boolean
  initialVoucher: PrizeVoucher | null
  demoModeEnabled: boolean
  onRequestDraw: (demoCategory?: PrizeCategoryId | null) => {
    ok: boolean
    voucher?: PrizeVoucher
    errorMessage?: string
  }
  onCapsuleOpened: (voucher: PrizeVoucher) => void
}

type MachinePhase = 'ready_to_spin' | 'dropping' | 'in_tray' | 'opening'

const CAPSULE_COLORS = ['#F22E65', '#FAC110', '#4FA3F7', '#4DD49B', '#FF7B47', '#B284F2']

interface HopperBall {
  x: number
  y: number
  vx: number
  vy: number
  color: string
  r: number
}

/**
 * Interactive Voxel-Styled Gachapon Ball Machine (Section 06).
 * - Drag crank OR click "Girar" -> both trigger the same atomic server/store draw.
 * - Hopper balls tumble & bounce; ONE capsule exits chute, drops with gravity & bounces into tray (~1s).
 * - Tray capsule becomes a large "Abrir la bola" button -> splits in two with short sideways smoke.
 * - Includes "Ver resultado" skip button, reduced-motion instant reveal, demo category selector,
 *   and network-error recovery ("Recuperar mi premio") keeping the exact runId.
 */
export default function GachaponMachine({
  runId,
  distanceMeters,
  reducedMotion,
  initialVoucher,
  demoModeEnabled,
  onRequestDraw,
  onCapsuleOpened,
}: GachaponMachineProps) {
  const [phase, setPhase] = useState<MachinePhase>(initialVoucher ? 'in_tray' : 'ready_to_spin')
  const [voucher, setVoucher] = useState<PrizeVoucher | null>(initialVoucher)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [crankAngleDeg, setCrankAngleDeg] = useState(0)
  const [capsuleY, setCapsuleY] = useState(0)
  const [demoCategory, setDemoCategory] = useState<PrizeCategoryId | ''>('')

  const hopperCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const crankDragRef = useRef<{ active: boolean; startY: number; spun: boolean }>({
    active: false,
    startY: 0,
    spun: false,
  })
  const agitationRef = useRef(0)

  // Hopper balls physics animation
  useEffect(() => {
    const canvas = hopperCanvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const w = 220
    const h = 156
    canvas.width = w
    canvas.height = h

    const balls: HopperBall[] = Array.from({ length: 14 }, (_, i) => ({
      x: 34 + (i % 5) * 38 + (i % 2) * 8,
      y: 44 + Math.floor(i / 5) * 34,
      vx: (i % 2 === 0 ? 1 : -1) * (14 + (i % 4) * 6),
      vy: 0,
      color: CAPSULE_COLORS[i % CAPSULE_COLORS.length],
      r: 17,
    }))

    let rafId = 0
    let last = performance.now()

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now

      agitationRef.current = Math.max(0, agitationRef.current - dt * 1.4)
      const kick = agitationRef.current

      // Update balls
      if (!reducedMotion) {
        for (const b of balls) {
          b.vy += 320 * dt
          if (kick > 0.1) {
            b.vx += (Math.random() - 0.5) * 360 * kick * dt
            b.vy -= (120 + Math.random() * 180) * kick * dt
          }
          b.x += b.vx * dt
          b.y += b.vy * dt

          if (b.x - b.r < 12) {
            b.x = 12 + b.r
            b.vx = Math.abs(b.vx) * 0.72
          } else if (b.x + b.r > w - 12) {
            b.x = w - 12 - b.r
            b.vx = -Math.abs(b.vx) * 0.72
          }
          if (b.y - b.r < 10) {
            b.y = 10 + b.r
            b.vy = Math.abs(b.vy) * 0.65
          } else if (b.y + b.r > h - 10) {
            b.y = h - 10 - b.r
            b.vy = -Math.abs(b.vy) * 0.45
            b.vx *= 0.94
          }
        }

        // Pairwise separation
        for (let i = 0; i < balls.length; i++) {
          for (let j = i + 1; j < balls.length; j++) {
            const a = balls[i]
            const b = balls[j]
            const dx = b.x - a.x
            const dy = b.y - a.y
            const dist = Math.hypot(dx, dy) || 0.01
            const minD = a.r + b.r - 1
            if (dist < minD) {
              const overlap = (minD - dist) * 0.5
              const nx = dx / dist
              const ny = dy / dist
              a.x -= nx * overlap
              a.y -= ny * overlap
              b.x += nx * overlap
              b.y += ny * overlap
            }
          }
        }
      }

      // Render sunset-lit glass hopper
      ctx.clearRect(0, 0, w, h)
      ctx.fillStyle = '#381B33'
      ctx.fillRect(0, 0, w, h)

      // Back highlight
      ctx.fillStyle = 'rgba(255, 184, 128, 0.14)'
      ctx.fillRect(10, 10, w - 20, h - 20)

      for (const b of balls) {
        // Two-tone voxel capsule
        ctx.save()
        ctx.translate(Math.round(b.x), Math.round(b.y))
        ctx.beginPath()
        ctx.arc(0, 0, b.r, Math.PI, 0)
        ctx.fillStyle = b.color
        ctx.fill()

        ctx.beginPath()
        ctx.arc(0, 0, b.r, 0, Math.PI)
        ctx.fillStyle = '#FFF1DF'
        ctx.fill()

        // Seam band + specular block
        ctx.fillStyle = '#2B1427'
        ctx.fillRect(-b.r, -2, b.r * 2, 4)
        ctx.fillStyle = 'rgba(255,255,255,0.5)'
        ctx.fillRect(-b.r * 0.45, -b.r * 0.65, 6, 5)
        ctx.restore()
      }

      // Glass reflection bar
      ctx.fillStyle = 'rgba(255, 232, 204, 0.16)'
      ctx.fillRect(16, 12, 16, h - 24)

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(draw)
      }
    }

    rafId = window.requestAnimationFrame(draw)
    return () => window.cancelAnimationFrame(rafId)
  }, [reducedMotion])

  const triggerSpin = useCallback(() => {
    if (phase !== 'ready_to_spin') return
    setErrorMsg(null)

    const result = onRequestDraw(demoCategory || null)
    if (!result.ok || !result.voucher) {
      setErrorMsg(result.errorMessage ?? 'No se pudo conectar. Pulsa «Recuperar mi premio».')
      return
    }

    const assigned = result.voucher
    setVoucher(assigned)
    sudorinAudio.playCrankClick()
    agitationRef.current = 1.6

    if (reducedMotion) {
      onCapsuleOpened(assigned)
      return
    }

    setCrankAngleDeg((a) => a + 360)
    setPhase('dropping')

    // Gravity + 2 short bounces lasting ~1.0 s into the tray
    const start = performance.now()
    const durationMs = 980
    let bounced = false
    const animateDrop = (now: number) => {
      const u = Math.min(1, (now - start) / durationMs)
      let yNorm: number
      if (u < 0.58) {
        const t = u / 0.58
        yNorm = t * t
      } else if (u < 0.8) {
        if (!bounced) {
          bounced = true
          sudorinAudio.playCapsuleBounce()
        }
        const t = (u - 0.58) / 0.22
        yNorm = 1 - Math.sin(t * Math.PI) * 0.24
      } else {
        const t = (u - 0.8) / 0.2
        yNorm = 1 - Math.sin(t * Math.PI) * 0.09
      }
      setCapsuleY(yNorm)
      if (u < 1) {
        window.requestAnimationFrame(animateDrop)
      } else {
        setCapsuleY(1)
        setPhase('in_tray')
      }
    }
    window.requestAnimationFrame(animateDrop)
  }, [phase, onRequestDraw, demoCategory, reducedMotion, onCapsuleOpened])

  const handleOpenCapsule = useCallback(() => {
    if (!voucher || phase === 'opening') return
    sudorinAudio.playCapsuleOpen(voucher.redeemable)
    if (reducedMotion) {
      onCapsuleOpened(voucher)
      return
    }
    setPhase('opening')
    window.setTimeout(() => {
      onCapsuleOpened(voucher)
    }, 420)
  }, [voucher, phase, reducedMotion, onCapsuleOpened])

  const handleSkipToResult = useCallback(() => {
    if (voucher) {
      onCapsuleOpened(voucher)
      return
    }
    const result = onRequestDraw(demoCategory || null)
    if (result.ok && result.voucher) {
      setVoucher(result.voucher)
      onCapsuleOpened(result.voucher)
    } else {
      setErrorMsg(result.errorMessage ?? 'No se pudo conectar. Pulsa «Recuperar mi premio».')
    }
  }, [voucher, onRequestDraw, demoCategory, onCapsuleOpened])

  // Draggable crank interaction
  const onCrankDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (phase !== 'ready_to_spin') return
    crankDragRef.current = { active: true, startY: e.clientY, spun: false }
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // ignore
    }
  }
  const onCrankMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = crankDragRef.current
    if (!drag.active || drag.spun) return
    const delta = e.clientY - drag.startY
    setCrankAngleDeg(Math.max(0, Math.min(240, delta * 2.2)))
    if (Math.abs(delta) >= 34) {
      drag.spun = true
      triggerSpin()
    }
  }
  const onCrankUp = () => {
    const drag = crankDragRef.current
    if (!drag.active) return
    crankDragRef.current.active = false
    if (!drag.spun) {
      triggerSpin()
    }
  }

  const capsuleColor = voucher?.accentHex ?? '#F22E65'

  return (
    <section
      className="sudorin-gacha"
      aria-label="Máquina de bolas de premio"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <header className="sudorin-gacha__header">
        <div className="sudorin-gacha__distance">Has recorrido {distanceMeters} m</div>
        <h1 className="sudorin-gacha__title">
          {phase === 'ready_to_spin'
            ? 'Gira la manivela'
            : phase === 'dropping'
              ? '¡Ahí cae tu cápsula!'
              : '¡Toca para abrir tu bola!'}
        </h1>
      </header>

      {/* Voxel-block sunset gachapon body */}
      <div className="sudorin-gacha-body">
        <div className="sudorin-gacha-cap">SUDORÍN STAND</div>
        <div className="sudorin-gacha-hopper">
          <canvas ref={hopperCanvasRef} className="sudorin-gacha-hopper__canvas" />
        </div>

        <div className="sudorin-gacha-middle">
          <button
            type="button"
            className="sudorin-gacha-crank"
            aria-label="Gira la manivela"
            disabled={phase !== 'ready_to_spin'}
            onPointerDown={onCrankDown}
            onPointerMove={onCrankMove}
            onPointerUp={onCrankUp}
            onClick={() => {
              if (phase === 'ready_to_spin') triggerSpin()
            }}
          >
            <span
              className="sudorin-gacha-crank__dial"
              style={{ transform: `rotate(${crankAngleDeg}deg)` }}
            >
              <span className="sudorin-gacha-crank__bar" />
            </span>
          </button>

          {phase === 'ready_to_spin' && (
            <button type="button" className="sudorin-cta-primary sudorin-gacha-spin-btn" onClick={triggerSpin}>
              Girar
            </button>
          )}
        </div>

        {/* Chute & Tray */}
        <div className="sudorin-gacha-tray">
          {phase === 'dropping' && (
            <div
              className="sudorin-falling-capsule"
              style={{
                transform: `translateY(${Math.round((capsuleY - 1) * 76)}px)`,
              }}
              aria-hidden="true"
            >
              <span className="sudorin-capsule-top" style={{ background: capsuleColor }} />
              <span className="sudorin-capsule-bottom" />
            </div>
          )}

          {(phase === 'in_tray' || phase === 'opening') && voucher && (
            <button
              type="button"
              className={`sudorin-tray-open-btn${phase === 'opening' ? ' sudorin-tray-open-btn--opening' : ''}`}
              onClick={handleOpenCapsule}
            >
              <span className="sudorin-tray-capsule" aria-hidden="true">
                <span className="sudorin-capsule-top" style={{ background: capsuleColor }} />
                <span className="sudorin-capsule-bottom" />
                {phase === 'opening' && <span className="sudorin-capsule-smoke" />}
              </span>
              <span className="sudorin-tray-open-btn__label">Abrir la bola</span>
            </button>
          )}

          {phase === 'ready_to_spin' && (
            <div className="sudorin-gacha-tray__hint">Arrastra la manivela o pulsa «Girar»</div>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="sudorin-gacha-error" role="alert">
          <p>{errorMsg}</p>
          <p className="sudorin-gacha-error__id">Partida: {runId}</p>
          <button type="button" className="sudorin-cta-secondary" onClick={triggerSpin}>
            Recuperar mi premio
          </button>
        </div>
      )}

      {/* Optional demo category override for testing all 5 outcomes */}
      {demoModeEnabled && phase === 'ready_to_spin' && (
        <div className="sudorin-demo-bar" aria-label="Selector demo de premios">
          <span>Demo (forzar categoría):</span>
          <select
            value={demoCategory}
            onChange={(e) => setDemoCategory(e.target.value as PrizeCategoryId | '')}
          >
            <option value="">Aleatorio real</option>
            {(Object.keys(PRIZE_CATALOG_CONFIG) as PrizeCategoryId[]).map((cat) => (
              <option key={cat} value={cat}>
                Demo: {PRIZE_CATALOG_CONFIG[cat].label}
              </option>
            ))}
          </select>
        </div>
      )}

      <button type="button" className="sudorin-cta-ghost" onClick={handleSkipToResult}>
        Ver resultado
      </button>
    </section>
  )
}
