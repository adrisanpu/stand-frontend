import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { GameStageProps } from '../../core/gameRuntime/contract'
import { CrossAudio } from './crossAudio'
import { GAMEPLAY_CONFIG as rules } from './crossRules'
import { createCrossScene } from './crossScene'
import { VisualAssetsContext, VisualScenarioContext } from '../visualScenario'
import { classifyPointerGesture, CrossSimulation, type MoveDirection } from './crossSimulation'
import type { CrossResult, CrossStageConfig } from './crossTypes'
import './CrossStage.css'

type Props = GameStageProps<CrossStageConfig, CrossResult>

const labels = {
  es: {
    play: 'Empezar', pause: 'Pausa', resume: 'Continuar', mute: 'Silenciar', sound: 'Activar sonido',
    hint: 'Toca para avanzar o desliza para moverte. También puedes usar las flechas o WASD.',
    warning: '¡Avanza! Te estás quedando atrás.', error: 'No se puede mostrar la escena 3D.',
    retry: 'Reintentar 3D', retrySubmit: 'Reintentar envío', loading: 'Preparando 3D…',
    up: 'Avanzar', down: 'Retroceder', left: 'Izquierda', right: 'Derecha',
  },
  en: {
    play: 'Start', pause: 'Pause', resume: 'Resume', mute: 'Mute', sound: 'Enable sound',
    hint: 'Tap to hop or swipe to move. You can also use the arrow keys or WASD.',
    warning: 'Move forward! You’re falling behind.', error: 'The 3D scene is unavailable.',
    retry: 'Retry 3D', retrySubmit: 'Retry submission', loading: 'Preparing 3D…',
    up: 'Forward', down: 'Back', left: 'Left', right: 'Right',
  },
}

const keys = new Map<string, MoveDirection>([
  ['arrowup', 'up'], ['w', 'up'], [' ', 'up'], ['arrowdown', 'down'], ['s', 'down'],
  ['arrowleft', 'left'], ['a', 'left'], ['arrowright', 'right'], ['d', 'right'],
])
const arrows = { left: '←', up: '↑', down: '↓', right: '→' } as const

export default function CrossStage(props: GameStageProps<CrossStageConfig, CrossResult>) {
  return <CrossRun key={props.config.resetNonce ?? 0} {...props} />
}

function CrossRun(props: Props) {
  const { phase, paused, config, submissionError, result, onRetrySubmit } = props
  const visualScenario = useContext(VisualScenarioContext)
  const assets = useContext(VisualAssetsContext)
  const t = labels[config.language]
  const latest = useRef(props)
  useLayoutEffect(() => { latest.current = props })
  const [sim] = useState(() => new CrossSimulation())
  const [audio] = useState(() => new CrossAudio())
  const [muted, setMuted] = useState(false)
  const [localPause, setLocalPause] = useState(false)
  const [requested, setRequested] = useState(false)
  const [meters, setMeters] = useState(0)
  const [warning, setWarning] = useState(false)
  const [hint, setHint] = useState(true)
  const [graphics, setGraphics] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [retry, setRetry] = useState(0)
  const host = useRef<HTMLDivElement>(null)
  const background = useRef<HTMLCanvasElement>(null)
  const scene = useRef<ReturnType<typeof createCrossScene> | null>(null)
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null)
  const accumulator = useRef(0)
  const completed = useRef(false)
  const autoStartRequested = useRef(false)
  const [ended, setEnded] = useState(false)
  const playing = phase === 'playing' && !result && !ended
  const unlocked = playing && !paused && graphics === 'ready'
  const running = unlocked && !localPause

  const fail = useCallback((cause: unknown) => {
    sim.setPaused(true)
    pointer.current = null
    scene.current = null
    setGraphics('failed')
    latest.current.onStageError?.(cause instanceof Error ? cause : new Error('CROSS WebGL'))
  }, [sim])

  // Only GPU resources are replaced on retry or a change of artwork.
  useLayoutEffect(() => {
    const canvas = document.createElement('canvas')
    host.current!.replaceChildren(canvas)
    let view: typeof scene.current = null
    function lost(event: Event) {
      event.preventDefault()
      if (scene.current) fail(new Error('CROSS WebGL context lost'))
    }
    canvas.addEventListener('webglcontextlost', lost)
    try {
      view = createCrossScene(canvas, background.current!, config.character, config.scenario, visualScenario, assets)
      view.render(sim, 0, latest.current.reducedMotion)
      scene.current = view
      setGraphics('ready')
    } catch (error) {
      fail(error)
    }
    if (scene.current) latest.current.onReady?.()
    return () => {
      canvas.removeEventListener('webglcontextlost', lost)
      scene.current = null
      view?.dispose()
      canvas.remove()
    }
  }, [config.character, config.scenario, retry, fail, sim, visualScenario, assets])

  useEffect(() => () => audio.dispose(), [audio])
  useEffect(() => {
    if (config.canStart === false || submissionError) setRequested(false)
  }, [config.canStart, submissionError])

  useEffect(() => {
    if (!config.autoStart || config.canStart === false || phase !== 'ready' || paused
      || graphics !== 'ready' || result || ended || submissionError || !props.onStart
      || autoStartRequested.current) return
    autoStartRequested.current = true
    props.onStart()
  }, [config.autoStart, config.canStart, phase, paused, graphics, result, ended, submissionError, props.onStart])

  useLayoutEffect(() => {
    pointer.current = null
    sim.setPaused(!running)
    if (!running) return
    let last = performance.now()
    let frame: number
    function draw(now: number) {
      if (!scene.current || completed.current) return
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000))
      last = now
      accumulator.current += dt
      const prior = sim.bestRow
      const wasHit = !!sim.impact
      while (accumulator.current >= rules.fixedDtSec) {
        sim.stepFixedTick()
        accumulator.current -= rules.fixedDtSec
      }
      if (sim.bestRow !== prior) {
        setMeters(sim.bestRow)
        latest.current.config.onDistanceProgress?.(sim.bestRow)
      }
      if (!wasHit && sim.impact) audio.playImpact()
      setWarning(!sim.impact && sim.inactivitySec >= rules.inactivityWarnSec)
      try {
        scene.current.render(sim, dt, latest.current.reducedMotion)
      } catch (error) {
        fail(error)
        return
      }
      if (sim.impact && (latest.current.reducedMotion ||
        (sim.tick - sim.impact.tick) * 1000 >= rules.impactDelayMs * rules.fixedStepHz)) {
        completed.current = true
        setEnded(true)
        sim.markFinished()
        latest.current.onComplete({
          distance: sim.bestRow,
          durationSeconds: Number((sim.impact.tick / rules.fixedStepHz).toFixed(2)),
          finishReason: sim.impact.reason === 'lag' ? 'lag' : 'collision',
        })
        return
      }
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [audio, fail, running, sim])

  const move = useCallback((dir: MoveDirection) => {
    if (!running || !scene.current || sim.impact || completed.current) return
    if (sim.requestMove(dir)) {
      setHint(false)
      audio.playHop()
    } else audio.playBlocked()
  }, [audio, running, sim])

  useEffect(() => {
    if (!unlocked) return
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
      const key = event.key.toLowerCase()
      if (event.target instanceof Element && (event.target.closest('input, textarea, select, [contenteditable]') ||
        (key === ' ' && event.target.closest('button')))) return
      if (key === 'escape' || key === 'p') {
        event.preventDefault()
        setLocalPause(prev => !prev)
      } else if (running && keys.has(key)) {
        event.preventDefault()
        move(keys.get(key)!)
      }
    }
    function visibility() {
      if (document.hidden) setLocalPause(true)
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [move, running, unlocked])

  const locked = phase === 'overlay_locked'
  return (
    <div className={`cross-stage cross-stage--${config.scenario}`} lang={config.language}>
      <canvas className="cross-stage__background" ref={background} aria-hidden="true" />
      <div className="cross-stage__world" ref={host} aria-hidden="true" />
      {running && (
        <div className="cross-stage__gestures" aria-hidden="true"
          onPointerDown={e => {
            if (pointer.current || e.button > 0) return
            pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
            try {
              e.currentTarget.setPointerCapture?.(e.pointerId)
            } catch {
              pointer.current = null
            }
          }}
          onPointerUp={e => {
            const start = pointer.current
            if (!start || e.pointerId !== start.id) return
            pointer.current = null
            move(classifyPointerGesture(e.clientX - start.x, e.clientY - start.y))
          }}
          onLostPointerCapture={e => { if (pointer.current?.id === e.pointerId) pointer.current = null }}
          onPointerCancel={e => { if (pointer.current?.id === e.pointerId) pointer.current = null }}
        />
      )}
      {!locked && (
        <div className="cross-stage__hud">
          <output>{String(result?.distance ?? meters).padStart(3, '0')} m</output>
          {unlocked && !localPause && <>
            <button type="button" aria-label={muted ? t.sound : t.mute} onClick={() => {
              audio.setMuted(!muted)
              setMuted(!muted)
            }}>{muted ? '🔇' : '🔊'}</button>
            <button type="button" aria-label={t.pause} onClick={() => setLocalPause(true)}>Ⅱ</button>
          </>}
        </div>
      )}
      {running && <>
        {hint && <p className="cross-stage__hint" role="status">{t.hint}</p>}
        {warning && <p className="cross-stage__warning" role="alert">{t.warning}</p>}
        <div className="cross-stage__buttons">
          {(Object.keys(arrows) as MoveDirection[]).map(dir =>
            <button key={dir} type="button" aria-label={t[dir]} onClick={() => move(dir)}>{arrows[dir]}</button>)}
        </div>
      </>}
      {!locked && graphics === 'ready' && (
        <div className="cross-stage__panel">
          {!config.autoStart && phase === 'ready' && !result && !ended && !submissionError && (
            <button type="button" className="cross-stage__action"
              disabled={paused || requested || config.canStart === false || !props.onStart}
              onClick={() => {
                if (!scene.current || requested) return
                setRequested(true)
                props.onStart?.()
              }}>{t.play}</button>
          )}
          {unlocked && localPause &&
            <button type="button" className="cross-stage__action" onClick={() => setLocalPause(false)}>{t.resume}</button>}
          {config.statusMessage && !submissionError && <p role="status">{config.statusMessage}</p>}
          {submissionError && <>
            <p role="alert">{submissionError}</p>
            {onRetrySubmit && <button type="button" disabled={paused} onClick={onRetrySubmit}>{t.retrySubmit}</button>}
          </>}
        </div>
      )}
      {graphics === 'failed' && <div className="cross-stage__panel">
        <p role="alert">{t.error}</p>
        <button type="button" disabled={paused || locked} onClick={() => {
          setGraphics('loading')
          setRetry(v => v + 1)
        }}>{t.retry}</button>
      </div>}
      {graphics === 'loading' && <div className="cross-stage__panel"><p role="status">{t.loading}</p></div>}
    </div>
  )
}
