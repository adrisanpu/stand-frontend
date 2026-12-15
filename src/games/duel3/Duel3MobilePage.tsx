import jsQR from 'jsqr'
import qrcode from 'qrcode-generator'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  AudioIcon,
  CrossedSwordsIcon,
  CrystalAvatar,
  CrystalMedal,
  PencilIcon,
  QrScanFrameIcon,
  RankingBarsIcon,
  ShuffleIcon,
  StandWordmark,
} from './Duel3Brand'
import {
  acknowledgeRoundClash,
  challengeByCode,
  fetchPlayerState,
  getOrCreateLocalIdentity,
  leaveCurrentMatch,
  registerPlayer,
  reportAiResult,
  requestLifeRecharge,
  saveLocalAlias,
  submitPvpMove,
  toggleMatchQueue,
} from './duel3Adapter'
import { duel3Audio } from './duel3Audio'
import { DUEL3_CONFIG, pickAiMove, resolveRpsRound } from './duel3Engine'
import type {
  DuelRoomSnapshot,
  RoundWinner,
  RpsMove,
  StagePhase,
} from './duel3Types'
import Duel3Stage from './Duel3Stage'
import './duel3.css'

const ALIAS_CONFIRMED_KEY = 'duel3_alias_confirmed_v1'

function buildQrDataUrl(text: string): string {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  const count = qr.getModuleCount()
  const margin = 2
  const total = count + margin * 2
  let d = ''
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.isDark(r, c)) {
        d += `M${c + margin} ${r + margin}h1v1h-1z`
      }
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#ffffff"/><path fill="#040b1d" d="${d}"/></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function parseChallengeCodeFromScan(raw: string): string | null {
  const trimmed = raw.trim()
  if (/^\d{4}$/.test(trimmed)) return trimmed
  try {
    const u = new URL(trimmed)
    const param = u.searchParams.get('retar') ?? u.searchParams.get('code')
    if (param && /^\d{4}$/.test(param)) return param
  } catch {
    // Not a URL
  }
  const match = trimmed.match(/(\d{4})/)
  return match ? match[1] : null
}

function HeartIndicators({ lives, maxLives }: { lives: number; maxLives: number }) {
  const items = Array.from({ length: maxLives }, (_, i) => i < lives)
  return (
    <span className="duel3-hearts" aria-label={`${lives} de ${maxLives} vidas`}>
      {items.map((alive, idx) => (
        <span key={idx} className={alive ? 'duel3-heart duel3-heart--alive' : 'duel3-heart'}>
          ♥
        </span>
      ))}
    </span>
  )
}

function useReducedMotionPref(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  })
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReduced(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return reduced
}

interface AiDuelState {
  round: number
  myScore: number
  aiScore: number
  selectedMove: RpsMove | null
  phase: StagePhase
  history: RpsMove[]
  clash: {
    key: string
    myMove: RpsMove
    rivalMove: RpsMove
    winner: RoundWinner
    mySide: 'p1'
  } | null
  finishedWin: boolean | null
}

interface DemoClashPreset {
  id: string
  label: string
  myMove: RpsMove
  rivalMove: RpsMove
}

const DEMO_CLASH_PRESETS: readonly DemoClashPreset[] = [
  { id: 'paper-rock', label: 'Papel envuelve piedra', myMove: 'paper', rivalMove: 'rock' },
  { id: 'scissors-paper', label: 'Tijera corta papel', myMove: 'scissors', rivalMove: 'paper' },
  { id: 'rock-scissors', label: 'Piedra aplasta tijera', myMove: 'rock', rivalMove: 'scissors' },
  { id: 'rock-rock', label: 'Empate: Piedra vs Piedra', myMove: 'rock', rivalMove: 'rock' },
  { id: 'paper-paper', label: 'Empate: Papel vs Papel', myMove: 'paper', rivalMove: 'paper' },
  { id: 'scissors-scissors', label: 'Empate: Tijera vs Tijera', myMove: 'scissors', rivalMove: 'scissors' },
]

export default function Duel3MobilePage() {
  const [searchParams] = useSearchParams()
  const reducedMotion = useReducedMotionPref()
  const identity = useMemo(() => getOrCreateLocalIdentity(), [])

  const [snapshot, setSnapshot] = useState<DuelRoomSnapshot | null>(null)
  const [aliasInput, setAliasInput] = useState(() => {
    const paramAlias = searchParams.get('alias')
    return paramAlias ? saveLocalAlias(paramAlias) : identity.alias
  })
  const [needsOnboarding, setNeedsOnboarding] = useState(() => {
    if (searchParams.get('alias') || searchParams.get('retar')) return false
    try {
      return window.localStorage.getItem(ALIAS_CONFIRMED_KEY) !== '1'
    } catch {
      return false
    }
  })
  const [editingAlias, setEditingAlias] = useState(false)
  const [muted, setMuted] = useState(() => duel3Audio.isMuted())
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  // Lobby connect tabs: 'direct' (QR/Code) | 'room' (players list + random queue)
  const [connectTab, setConnectTab] = useState<'direct' | 'room'>('direct')
  const [codeInput, setCodeInput] = useState('')
  const [cameraActive, setCameraActive] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const scanCanvasRef = useRef<HTMLCanvasElement | null>(null)

  // PvP selection, VS intro & final-round animation lock
  const [pvpDraftMove, setPvpDraftMove] = useState<RpsMove | null>('rock')
  const [pvpBusy, setPvpBusy] = useState(false)
  const [vsMatchId, setVsMatchId] = useState<string | null>(null)
  const [finalClashPendingKey, setFinalClashPendingKey] = useState<string | null>(null)
  const seenMatchesRef = useRef<Set<string>>(new Set())
  const playedFinalClashRef = useRef<Set<string>>(new Set())
  const ackedClashKeyRef = useRef<string | null>(null)

  // AI match state
  const [aiDuel, setAiDuel] = useState<AiDuelState | null>(null)
  const aiTimerRef = useRef<number | null>(null)

  // Demo viewer for the 6 3D animations
  const [demoOpen, setDemoOpen] = useState(false)
  const [demoClash, setDemoClash] = useState<{
    key: string
    myMove: RpsMove
    rivalMove: RpsMove
    winner: RoundWinner
    mySide: 'p1'
  } | null>(null)
  const [demoMove, setDemoMove] = useState<RpsMove>('rock')

  // Countdown tick for 0-life recharge
  const [nowTick, setNowTick] = useState(() => Date.now())

  // Initial registration + auto-challenge from ?retar=XXXX QR link
  useEffect(() => {
    let cancelled = false
    const init = async () => {
      const snap = await registerPlayer(identity.playerId, aliasInput)
      if (cancelled) return
      setSnapshot(snap)
      const retarCode = searchParams.get('retar')
      if (retarCode && /^\d{4}$/.test(retarCode) && retarCode !== snap.me.code4) {
        const res = await challengeByCode(identity.playerId, retarCode)
        if (!cancelled) {
          if (res.ok) setSnapshot(res.snapshot)
          else setErrorMsg(res.message)
        }
      }
    }
    void init()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identity.playerId])

  // Fast room polling when waiting in queue or inside a PvP match; calm polling in lobby
  useEffect(() => {
    const active = snapshot?.activeMatch
    const fast = Boolean(snapshot?.inQueue || (active && active.status !== 'finished'))
    const intervalMs = fast ? 450 : 2000

    const id = window.setInterval(async () => {
      const next = await fetchPlayerState(identity.playerId)
      if (next) setSnapshot(next)
    }, intervalMs)

    return () => window.clearInterval(id)
  }, [identity.playerId, snapshot?.inQueue, snapshot?.activeMatch])

  // Recharge countdown ticker
  useEffect(() => {
    const rechargeAt = snapshot?.me.rechargeAt
    if (!rechargeAt || snapshot?.me.lives !== 0) return
    const id = window.setInterval(() => setNowTick(Date.now()), 500)
    return () => window.clearInterval(id)
  }, [snapshot?.me.rechargeAt, snapshot?.me.lives])

  const activeMatch = snapshot?.activeMatch ?? null

  // Show brief "TÚ VS RIVAL" splash when entering a new PvP match
  useEffect(() => {
    if (!activeMatch || activeMatch.status === 'finished') return
    if (!seenMatchesRef.current.has(activeMatch.matchId)) {
      seenMatchesRef.current.add(activeMatch.matchId)
      setVsMatchId(activeMatch.matchId)
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(120)
      }
      const timer = window.setTimeout(() => {
        setVsMatchId((curr) => (curr === activeMatch.matchId ? null : curr))
      }, reducedMotion ? 600 : 1550)
      return () => window.clearTimeout(timer)
    }
  }, [activeMatch, reducedMotion])

  // Reset local draft move cleanly when PvP round advances
  const activeRoundSignature = activeMatch
    ? `${activeMatch.matchId}:${activeMatch.round}:${activeMatch.status}:${activeMatch.myConfirmed}`
    : ''
  useEffect(() => {
    if (activeMatch?.status === 'choosing' && !activeMatch.myConfirmed) {
      setPvpDraftMove((prev) => prev ?? 'rock')
    }
  }, [activeRoundSignature, activeMatch?.status, activeMatch?.myConfirmed])

  const pvpClashKey =
    activeMatch?.status === 'clash' && activeMatch.lastRound
      ? `${activeMatch.matchId}:${activeMatch.lastRound.roundNumber}:${activeMatch.lastRound.resolvedAt}`
      : null

  const advancePvpClash = useCallback(async () => {
    if (!activeMatch || !pvpClashKey) return
    if (ackedClashKeyRef.current === pvpClashKey) return
    ackedClashKeyRef.current = pvpClashKey
    const next = await acknowledgeRoundClash(identity.playerId, activeMatch.matchId)
    if (next) setSnapshot(next)
  }, [activeMatch, identity.playerId, pvpClashKey])

  useEffect(() => {
    if (!pvpClashKey || !activeMatch) return
    if (ackedClashKeyRef.current === pvpClashKey) return
    const delay = reducedMotion ? 950 : DUEL3_CONFIG.clashDurationMs
    const timer = window.setTimeout(() => {
      void advancePvpClash()
    }, delay)
    return () => window.clearTimeout(timer)
  }, [pvpClashKey, activeMatch, reducedMotion, advancePvpClash])

  // Play the 3D clash animation on the decisive final round before showing the final result card
  const finalRoundKey =
    activeMatch?.status === 'finished' && activeMatch.lastRound
      ? `${activeMatch.matchId}:final:${activeMatch.lastRound.roundNumber}:${activeMatch.lastRound.resolvedAt}`
      : null

  useEffect(() => {
    if (!finalRoundKey || !activeMatch) return
    if (playedFinalClashRef.current.has(finalRoundKey)) return
    playedFinalClashRef.current.add(finalRoundKey)
    setFinalClashPendingKey(finalRoundKey)
    const delay = reducedMotion ? 950 : DUEL3_CONFIG.clashDurationMs
    const timer = window.setTimeout(() => {
      setFinalClashPendingKey((curr) => (curr === finalRoundKey ? null : curr))
      if (activeMatch.winnerId === identity.playerId) {
        duel3Audio.playWinMatch()
      }
    }, delay)
    return () => window.clearTimeout(timer)
  }, [finalRoundKey, activeMatch, identity.playerId, reducedMotion])

  const handleSubmitCode = useCallback(
    async (rawCode: string) => {
      setErrorMsg(null)
      const res = await challengeByCode(identity.playerId, rawCode)
      if (res.ok) {
        setSnapshot(res.snapshot)
        setCameraActive(false)
        setCodeInput('')
      } else {
        setErrorMsg(res.message)
      }
    },
    [identity.playerId],
  )

  // QR Scanner camera loop using jsQR
  useEffect(() => {
    if (!cameraActive || connectTab !== 'direct') return
    let stopped = false
    let stream: MediaStream | null = null
    let raf = 0

    const startCamera = async () => {
      setCameraError(null)
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Cámara no disponible aquí (usa el código de 4 dígitos).')
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        })
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        const video = videoRef.current
        if (!video) return
        video.srcObject = stream
        await video.play()

        const scanFrame = () => {
          if (stopped) return
          const v = videoRef.current
          const canvas = scanCanvasRef.current
          if (v && canvas && v.readyState >= 2 && v.videoWidth > 0) {
            canvas.width = v.videoWidth
            canvas.height = v.videoHeight
            const ctx = canvas.getContext('2d')
            if (ctx) {
              ctx.drawImage(v, 0, 0, canvas.width, canvas.height)
              const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
              const qr = jsQR(img.data, img.width, img.height, {
                inversionAttempts: 'dontInvert',
              })
              if (qr?.data) {
                const code = parseChallengeCodeFromScan(qr.data)
                if (code) {
                  stopped = true
                  void handleSubmitCode(code)
                  return
                }
              }
            }
          }
          raf = window.requestAnimationFrame(scanFrame)
        }
        raf = window.requestAnimationFrame(scanFrame)
      } catch {
        setCameraError(
          'El navegador bloqueó la cámara (en Wi-Fi HTTP suele ocurrir). Introduce el código de 4 dígitos.',
        )
      }
    }

    void startCamera()

    return () => {
      stopped = true
      window.cancelAnimationFrame(raf)
      if (stream) stream.getTracks().forEach((t) => t.stop())
    }
  }, [cameraActive, connectTab, handleSubmitCode])

  const handleToggleMute = () => {
    const next = !muted
    duel3Audio.setMuted(next)
    setMuted(next)
  }

  const handleConfirmOnboarding = async () => {
    const clean = saveLocalAlias(aliasInput)
    setAliasInput(clean)
    try {
      window.localStorage.setItem(ALIAS_CONFIRMED_KEY, '1')
    } catch {
      // Ignore
    }
    setNeedsOnboarding(false)
    const snap = await registerPlayer(identity.playerId, clean)
    setSnapshot(snap)
  }

  const handleSaveAlias = async () => {
    const clean = saveLocalAlias(aliasInput)
    setAliasInput(clean)
    setEditingAlias(false)
    const snap = await registerPlayer(identity.playerId, clean)
    setSnapshot(snap)
  }

  const handleToggleQueue = async () => {
    if (!snapshot) return
    setErrorMsg(null)
    const res = await toggleMatchQueue(identity.playerId, !snapshot.inQueue)
    if (res.ok) setSnapshot(res.snapshot)
    else setErrorMsg(res.message)
  }

  const handleConfirmPvpMove = async () => {
    if (!activeMatch || !pvpDraftMove || activeMatch.myConfirmed || pvpBusy) return
    duel3Audio.playLock()
    setPvpBusy(true)
    const next = await submitPvpMove(identity.playerId, activeMatch.matchId, pvpDraftMove)
    if (next) setSnapshot(next)
    setPvpBusy(false)
  }

  // --- AI Match flow ---
  const startAiMatch = () => {
    setErrorMsg(null)
    if (aiTimerRef.current) window.clearTimeout(aiTimerRef.current)
    setAiDuel({
      round: 1,
      myScore: 0,
      aiScore: 0,
      selectedMove: 'rock',
      phase: 'choosing',
      history: [],
      clash: null,
      finishedWin: null,
    })
  }

  const advanceAiAfterClash = useCallback(async () => {
    if (aiTimerRef.current) {
      window.clearTimeout(aiTimerRef.current)
      aiTimerRef.current = null
    }
    setAiDuel((curr) => {
      if (!curr || curr.phase !== 'clash' || !curr.clash) return curr
      const wonMatch = curr.myScore >= DUEL3_CONFIG.targetWins
      const lostMatch = curr.aiScore >= DUEL3_CONFIG.targetWins
      if (wonMatch || lostMatch) {
        if (wonMatch) duel3Audio.playWinMatch()
        void reportAiResult(identity.playerId, wonMatch, curr.myScore, curr.aiScore).then((updated) => {
          if (updated) setSnapshot(updated)
        })
        return {
          ...curr,
          phase: 'match_over',
          finishedWin: wonMatch,
        }
      }
      return {
        ...curr,
        round: curr.clash.winner === 'tie' ? curr.round : curr.round + 1,
        phase: 'choosing',
        clash: null,
      }
    })
  }, [identity.playerId])

  const handleConfirmAiMove = () => {
    if (!aiDuel || !aiDuel.selectedMove || aiDuel.phase !== 'choosing') return
    duel3Audio.playLock()
    const myMove = aiDuel.selectedMove
    const aiMove = pickAiMove(aiDuel.history)
    const winner = resolveRpsRound(myMove, aiMove)
    const nextMyScore = aiDuel.myScore + (winner === 'p1' ? 1 : 0)
    const nextAiScore = aiDuel.aiScore + (winner === 'p2' ? 1 : 0)
    const clashKey = `ai:${aiDuel.round}:${Date.now()}`

    setAiDuel({
      ...aiDuel,
      myScore: nextMyScore,
      aiScore: nextAiScore,
      phase: 'clash',
      history: [...aiDuel.history, myMove],
      clash: {
        key: clashKey,
        myMove,
        rivalMove: aiMove,
        winner,
        mySide: 'p1',
      },
    })

    const delay = reducedMotion ? 1100 : DUEL3_CONFIG.clashDurationMs + 900
    aiTimerRef.current = window.setTimeout(() => {
      void advanceAiAfterClash()
    }, delay)
  }

  // --- 3D Animation Demo Launcher ---
  const triggerDemoPreset = (preset: DemoClashPreset) => {
    const key = `demo:${preset.id}:${Date.now()}`
    setDemoMove(preset.myMove)
    setDemoClash({
      key,
      myMove: preset.myMove,
      rivalMove: preset.rivalMove,
      winner: resolveRpsRound(preset.myMove, preset.rivalMove),
      mySide: 'p1',
    })
    const delay = reducedMotion ? 1050 : DUEL3_CONFIG.clashDurationMs + 400
    window.setTimeout(() => {
      setDemoClash((curr) => (curr?.key === key ? null : curr))
    }, delay)
  }

  const myQrUrl = useMemo(() => {
    if (!snapshot || typeof window === 'undefined') return ''
    const url = `${window.location.origin}/duel3?retar=${snapshot.me.code4}`
    return buildQrDataUrl(url)
  }, [snapshot])

  const myRankPos = useMemo(() => {
    if (!snapshot) return 1
    const idx = snapshot.leaderboard.findIndex((p) => p.playerId === snapshot.me.playerId)
    return idx >= 0 ? idx + 1 : 1
  }, [snapshot])

  const otherPlayers = useMemo(() => {
    if (!snapshot) return []
    return snapshot.leaderboard.filter((p) => p.playerId !== snapshot.me.playerId)
  }, [snapshot])

  const rechargeRemainingSec = snapshot?.me.rechargeAt
    ? Math.max(0, Math.ceil((snapshot.me.rechargeAt - nowTick) / 1000))
    : 0

  // 0. 3D Animations Demo Viewer
  if (demoOpen) {
    return (
      <main className="duel3-shell">
        <div className="duel3-frame">
          <div className="duel3-demo-wrap">
            <div className="duel3-demo-stage">
              <Duel3Stage
                phase={demoClash ? 'clash' : 'choosing'}
                roundNumber={1}
                myAlias="Tú"
                rivalAlias="Rival"
                myScore={demoClash && demoClash.winner === 'p1' ? 1 : 0}
                rivalScore={demoClash && demoClash.winner === 'p2' ? 1 : 0}
                targetWins={2}
                opponentConfirmed={Boolean(demoClash)}
                selectedMove={demoMove}
                locked={false}
                reducedMotion={reducedMotion}
                clash={demoClash}
                muted={muted}
                onToggleMute={handleToggleMute}
                onSelectMove={(m) => {
                  duel3Audio.playSelect()
                  setDemoMove(m)
                }}
                onConfirmMove={() =>
                  triggerDemoPreset(
                    DEMO_CLASH_PRESETS.find((p) => p.myMove === demoMove && p.myMove !== p.rivalMove) ??
                      DEMO_CLASH_PRESETS[0],
                  )
                }
                onAdvanceAfterClash={() => setDemoClash(null)}
                onLeave={() => {
                  setDemoClash(null)
                  setDemoOpen(false)
                }}
              />
            </div>

            <div className="duel3-demo-bar" aria-label="Probar las 6 animaciones 3D">
              <div className="duel3-demo-bar__head">
                <span>Pulsa cualquiera de las 6 coreografías 3D</span>
                <button
                  type="button"
                  className="duel3-link-btn"
                  onClick={() => {
                    setDemoClash(null)
                    setDemoOpen(false)
                  }}
                >
                  Cerrar demo
                </button>
              </div>
              <div className="duel3-demo-grid">
                {DEMO_CLASH_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="duel3-glass-btn duel3-demo-btn"
                    onClick={() => triggerDemoPreset(preset)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </main>
    )
  }

  // 1. One-step Onboarding
  if (needsOnboarding) {
    return (
      <main className="duel3-shell">
        <div className="duel3-frame duel3-onboarding">
          <div className="duel3-onboarding__header">
            <StandWordmark />
          </div>
          <div className="duel3-glass-panel duel3-onboarding__card">
            <span className="duel3-eyebrow">PIEDRA · PAPEL · TIJERA EN 3D</span>
            <h1 className="duel3-onboarding__title">Entra en la arena</h1>
            <p className="duel3-onboarding__sub">
              Duelos 1v1 al mejor de 3. Reta a la gente de la fiesta y roba el 30 % de sus puntos al vencer.
            </p>
            <form
              className="duel3-onboarding__form"
              onSubmit={(e) => {
                e.preventDefault()
                void handleConfirmOnboarding()
              }}
            >
              <label htmlFor="duel3-alias-start" className="duel3-onboarding__label">
                Tu nombre o apodo en la fiesta
              </label>
              <input
                id="duel3-alias-start"
                type="text"
                maxLength={24}
                required
                value={aliasInput}
                onChange={(e) => setAliasInput(e.target.value)}
                className="duel3-input"
                placeholder="Ej. Joan"
              />
              <button type="submit" className="duel3-cta-white">
                Entrar a la arena
              </button>
            </form>
          </div>
        </div>
      </main>
    )
  }

  // 2. Active AI Match view
  if (aiDuel) {
    if (aiDuel.phase === 'match_over') {
      return (
        <main className="duel3-shell">
          <div className="duel3-frame">
            <div className="duel3-result-wrap">
              <StandWordmark />
              <div className="duel3-glass-panel duel3-result-card">
                <span className="duel3-eyebrow">DUELO CONTRA LA MÁQUINA</span>
                <h1 className="duel3-result-card__title">
                  {aiDuel.finishedWin ? '¡Victoria! +10 pts' : 'Derrota'}
                </h1>
                <p className="duel3-result-card__score">
                  {aiDuel.myScore} – {aiDuel.aiScore}
                </p>
                <p className="duel3-result-card__sub">
                  {aiDuel.finishedWin
                    ? 'Sumas 10 puntos y tus vidas quedan completas.'
                    : 'No pierdes puntos ni vidas contra la máquina.'}
                </p>
                <div className="duel3-result-card__actions">
                  <button type="button" className="duel3-cta-white" onClick={startAiMatch}>
                    Volver a jugar contra la máquina
                  </button>
                  <button
                    type="button"
                    className="duel3-glass-btn"
                    onClick={() => setAiDuel(null)}
                  >
                    Volver al lobby
                  </button>
                </div>
              </div>
            </div>
          </div>
        </main>
      )
    }

    return (
      <main className="duel3-shell">
        <div className="duel3-frame">
          <Duel3Stage
            phase={aiDuel.phase}
            roundNumber={aiDuel.round}
            myAlias={snapshot?.me.alias ?? aliasInput}
            rivalAlias="La Máquina"
            myScore={aiDuel.myScore}
            rivalScore={aiDuel.aiScore}
            targetWins={DUEL3_CONFIG.targetWins}
            opponentConfirmed={aiDuel.phase === 'clash'}
            selectedMove={aiDuel.selectedMove}
            locked={aiDuel.phase !== 'choosing'}
            reducedMotion={reducedMotion}
            clash={aiDuel.clash}
            muted={muted}
            onToggleMute={handleToggleMute}
            onSelectMove={(move) => {
              duel3Audio.playSelect()
              setAiDuel((curr) => (curr ? { ...curr, selectedMove: move } : null))
            }}
            onConfirmMove={handleConfirmAiMove}
            onAdvanceAfterClash={() => void advanceAiAfterClash()}
            onLeave={() => {
              if (aiTimerRef.current) window.clearTimeout(aiTimerRef.current)
              setAiDuel(null)
            }}
          />
        </div>
      </main>
    )
  }

  // 3. Active Human PvP Match view
  if (activeMatch) {
    const rival = activeMatch.mySide === 'p1' ? activeMatch.p2 : activeMatch.p1
    const myScore = activeMatch.mySide === 'p1' ? activeMatch.p1Score : activeMatch.p2Score
    const rivalScore = activeMatch.mySide === 'p1' ? activeMatch.p2Score : activeMatch.p1Score

    if (vsMatchId === activeMatch.matchId && activeMatch.status === 'choosing') {
      return (
        <main className="duel3-shell">
          <div className="duel3-frame duel3-vs-splash">
            <StandWordmark />
            <div className="duel3-glass-panel duel3-vs-card" role="status">
              <span className="duel3-eyebrow">
                {activeMatch.mode === 'final' ? 'GRAN FINAL TOP 2' : 'RIVAL CONECTADO'}
              </span>
              <div className="duel3-vs-names">
                <strong>{snapshot?.me.alias ?? aliasInput}</strong>
                <span className="duel3-vs-divider">VS</span>
                <strong>{rival.alias}</strong>
              </div>
              <p className="duel3-result-card__sub">
                Al mejor de 3 · {Math.round(rival.points * 0.3)} pts en juego
              </p>
            </div>
          </div>
        </main>
      )
    }

    const showingFinalClash =
      activeMatch.status === 'finished' &&
      finalRoundKey !== null &&
      finalClashPendingKey === finalRoundKey

    if (activeMatch.status === 'finished' && !showingFinalClash) {
      const iWon = activeMatch.winnerId === identity.playerId
      return (
        <main className="duel3-shell">
          <div className="duel3-frame">
            <div className="duel3-result-wrap">
              <StandWordmark />
              <div className="duel3-glass-panel duel3-result-card">
                <span className="duel3-eyebrow">
                  {activeMatch.mode === 'final' ? 'GRAN FINAL TOP 2' : 'DUELO COMPLETADO'}
                </span>
                <h1 className="duel3-result-card__title">
                  {iWon ? '¡Has ganado!' : `Ganó ${rival.alias}`}
                </h1>
                <p className="duel3-result-card__score">
                  {myScore} – {rivalScore}
                </p>
                <p className="duel3-result-card__sub">
                  {iWon
                    ? `+${activeMatch.pointsAwarded} pts (+25 base + ${activeMatch.pointsStolen} robados)`
                    : `Pierdes ${activeMatch.pointsStolen} pts (30 %) y 1 vida. Te quedan ${snapshot?.me.lives ?? 0} vidas.`}
                </p>
                <div className="duel3-result-card__actions">
                  <button
                    type="button"
                    className="duel3-cta-white"
                    onClick={async () => {
                      const next = await leaveCurrentMatch(identity.playerId)
                      if (next) setSnapshot(next)
                      const res = await challengeByCode(identity.playerId, rival.code4)
                      if (res.ok) setSnapshot(res.snapshot)
                      else setErrorMsg(res.message)
                    }}
                  >
                    Pedir revancha a {rival.alias}
                  </button>
                  <button
                    type="button"
                    className="duel3-glass-btn"
                    onClick={async () => {
                      const next = await leaveCurrentMatch(identity.playerId)
                      if (next) setSnapshot(next)
                    }}
                  >
                    Volver al lobby
                  </button>
                </div>
              </div>
            </div>
          </div>
        </main>
      )
    }

    const stagePhase: StagePhase =
      activeMatch.status === 'clash' || showingFinalClash
        ? 'clash'
        : activeMatch.myConfirmed
          ? 'locked'
          : 'choosing'

    const clashData =
      (activeMatch.status === 'clash' || showingFinalClash) && activeMatch.lastRound
        ? {
            key: `${activeMatch.matchId}:${activeMatch.lastRound.roundNumber}:${activeMatch.lastRound.resolvedAt}`,
            myMove:
              activeMatch.mySide === 'p1'
                ? activeMatch.lastRound.p1Move
                : activeMatch.lastRound.p2Move,
            rivalMove:
              activeMatch.mySide === 'p1'
                ? activeMatch.lastRound.p2Move
                : activeMatch.lastRound.p1Move,
            winner: activeMatch.lastRound.winner,
            mySide: activeMatch.mySide,
          }
        : null

    return (
      <main className="duel3-shell">
        <div className="duel3-frame">
          <Duel3Stage
            phase={stagePhase}
            roundNumber={activeMatch.round}
            myAlias={snapshot?.me.alias ?? aliasInput}
            rivalAlias={rival.alias}
            myScore={myScore}
            rivalScore={rivalScore}
            targetWins={activeMatch.targetWins}
            opponentConfirmed={activeMatch.opponentConfirmed}
            selectedMove={activeMatch.myConfirmed ? activeMatch.myMove : pvpDraftMove}
            locked={activeMatch.myConfirmed || pvpBusy}
            reducedMotion={reducedMotion}
            isFinal={activeMatch.mode === 'final'}
            clash={clashData}
            muted={muted}
            onToggleMute={handleToggleMute}
            onSelectMove={(move) => {
              if (activeMatch.myConfirmed) return
              duel3Audio.playSelect()
              setPvpDraftMove(move)
            }}
            onConfirmMove={() => void handleConfirmPvpMove()}
            onAdvanceAfterClash={() => {
              if (showingFinalClash) {
                setFinalClashPendingKey(null)
              } else {
                void advancePvpClash()
              }
            }}
            onLeave={async () => {
              const next = await leaveCurrentMatch(identity.playerId)
              if (next) setSnapshot(next)
            }}
          />
        </div>
      </main>
    )
  }

  // 4. Reference-faithful Lobby View (Single Player Card + Crystal Ticket + Room List)
  const me = snapshot?.me

  return (
    <main className="duel3-shell">
      <div className="duel3-frame duel3-lobby">
        {/* Header: centered stand. + glass Audio & Ranking utility buttons */}
        <header className="duel3-lobby__topbar">
          <span className="duel3-lobby__spacer" />
          <StandWordmark />
          <div className="duel3-lobby__top-btns">
            <button
              type="button"
              className="duel3-util-btn"
              onClick={handleToggleMute}
              aria-label={muted ? 'Activar audio' : 'Silenciar audio'}
            >
              <AudioIcon muted={muted} />
              <span>{muted ? 'Mudo' : 'Audio'}</span>
            </button>
            <Link to="/duel3/ranking" className="duel3-util-btn">
              <RankingBarsIcon />
              <span>Ranking</span>
            </Link>
          </div>
        </header>

        {/* Single Player Card matching reference proportions */}
        <section className="duel3-player-card" aria-label="Tu ficha de jugador">
          <div className="duel3-player-card__left">
            {!editingAlias ? (
              <div className="duel3-player-card__name-row">
                <h1 className="duel3-player-card__name" title={me?.alias ?? aliasInput}>
                  {me?.alias ?? aliasInput}
                </h1>
                <button
                  type="button"
                  className="duel3-edit-btn"
                  aria-label="Editar nombre"
                  onClick={() => setEditingAlias(true)}
                >
                  <PencilIcon />
                </button>
                <CrystalMedal rank={myRankPos} />
              </div>
            ) : (
              <form
                className="duel3-alias-form"
                onSubmit={(e) => {
                  e.preventDefault()
                  void handleSaveAlias()
                }}
              >
                <input
                  type="text"
                  maxLength={24}
                  value={aliasInput}
                  onChange={(e) => setAliasInput(e.target.value)}
                  className="duel3-input duel3-input--compact"
                  aria-label="Tu nombre"
                />
                <button type="submit" className="duel3-btn-small">
                  OK
                </button>
              </form>
            )}

            <div className="duel3-player-card__meta">
              <HeartIndicators lives={me?.lives ?? 3} maxLives={me?.maxLives ?? 3} />
              <span className="duel3-meta-sep">•</span>
              <span className="duel3-streak-text">Racha {me?.streak ?? 0}</span>
            </div>
          </div>

          <div className="duel3-player-card__right" aria-label="Puntos totales">
            <strong className="duel3-player-card__pts" data-testid="duel3-my-points">
              {me?.points ?? 0}
            </strong>
            <span className="duel3-player-card__pts-label">PUNTOS</span>
          </div>
        </section>

        {/* Zero-lives recovery banner */}
        {me && me.lives === 0 && (
          <div className="duel3-alert" role="status">
            <p>Te has quedado sin vidas. Gana a la máquina o espera la recarga gratuita.</p>
            {rechargeRemainingSec === 0 ? (
              <button
                type="button"
                className="duel3-btn-small"
                onClick={async () => {
                  const next = await requestLifeRecharge(identity.playerId)
                  if (next) setSnapshot(next)
                }}
              >
                Recargar 3 vidas ahora
              </button>
            ) : (
              <span className="duel3-alert__timer">Recarga libre en {rechargeRemainingSec}s</span>
            )}
          </div>
        )}

        {errorMsg && (
          <p className="duel3-error" role="alert">
            {errorMsg}
          </p>
        )}

        {/* Main Glass Panel with Tabs: Cara a cara vs En la sala */}
        <section className="duel3-glass-panel duel3-connect-hub" aria-label="Conectar con un rival">
          <div className="duel3-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={connectTab === 'direct'}
              className={`duel3-tab${connectTab === 'direct' ? ' duel3-tab--active' : ''}`}
              onClick={() => {
                setConnectTab('direct')
                setErrorMsg(null)
              }}
            >
              Cara a cara (QR / Código)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={connectTab === 'room'}
              className={`duel3-tab${connectTab === 'room' ? ' duel3-tab--active' : ''}`}
              onClick={() => {
                setConnectTab('room')
                setCameraActive(false)
                setErrorMsg(null)
              }}
            >
              En la sala ({otherPlayers.length})
            </button>
          </div>

          {connectTab === 'direct' ? (
            <div className="duel3-tab-body" role="tabpanel">
              <p className="duel3-connect-explain">
                Uno enseña este código; la otra persona lo escanea o escribe sus 4 cifras abajo.
              </p>

              {/* Cobalt Crystal Ticket with clean white QR margin & edge highlights */}
              <div className="duel3-qr-ticket">
                <div className="duel3-qr-ticket__notch duel3-qr-ticket__notch--left" aria-hidden="true" />
                <div className="duel3-qr-ticket__notch duel3-qr-ticket__notch--right" aria-hidden="true" />
                <div className="duel3-qr-ticket__inner">
                  <div className="duel3-qr-white-box">
                    {myQrUrl && (
                      <img
                        src={myQrUrl}
                        alt={`QR de reto ${me?.code4 ?? ''}`}
                        className="duel3-qr-img"
                      />
                    )}
                  </div>
                  <div className="duel3-ticket-code">
                    <span className="duel3-ticket-code__label">Tu código</span>
                    <strong className="duel3-ticket-code__value" data-testid="duel3-my-code">
                      {me?.code4 ?? '----'}
                    </strong>
                  </div>
                </div>
              </div>

              <p className="duel3-ticket-caption">Gana 25 pts y roba el 30 % al rival</p>

              <form
                className="duel3-code-form"
                onSubmit={(e) => {
                  e.preventDefault()
                  void handleSubmitCode(codeInput)
                }}
              >
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="Código del rival (4 cifras)"
                  value={codeInput}
                  disabled={me?.lives === 0}
                  onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  className="duel3-input"
                  aria-label="Código del rival"
                />
                <button
                  type="submit"
                  className="duel3-btn-retar"
                  disabled={me?.lives === 0 || codeInput.length !== 4}
                >
                  Retar
                </button>
              </form>

              <button
                type="button"
                className="duel3-cta-white duel3-cta-white--icon"
                disabled={me?.lives === 0}
                onClick={() => setCameraActive((v) => !v)}
              >
                <QrScanFrameIcon />
                <span>{cameraActive ? 'Cerrar cámara QR' : 'Escanear QR del rival'}</span>
              </button>

              {cameraActive && (
                <div className="duel3-scanner-box">
                  <video ref={videoRef} className="duel3-scanner-video" muted playsInline />
                  <canvas ref={scanCanvasRef} hidden />
                  {cameraError && <p className="duel3-error">{cameraError}</p>}
                </div>
              )}

              <button type="button" className="duel3-glass-btn" onClick={startAiMatch}>
                {me?.lives === 0
                  ? 'Recargar 3 vidas jugando contra la máquina'
                  : 'Jugar contra la máquina • +10 pts'}
              </button>

              <button
                type="button"
                className="duel3-subtle-link"
                onClick={() => {
                  setDemoClash(null)
                  setDemoOpen(true)
                }}
              >
                Ver animaciones 3D
              </button>
            </div>
          ) : (
            <div className="duel3-tab-body" role="tabpanel">
              <p className="duel3-connect-explain">
                Toca «Retar» junto a cualquier jugador libre o únete a la cola automática.
              </p>

              {otherPlayers.length === 0 ? (
                <p className="duel3-empty-room">
                  Aún no hay otros jugadores conectados. Abre otro móvil o pestaña en{' '}
                  <code>/duel3</code> para retaros en directo.
                </p>
              ) : (
                <ul className="duel3-room-list">
                  {otherPlayers.map((p) => {
                    const isBusy = Boolean(p.inMatch)
                    const noLives = p.lives === 0
                    return (
                      <li key={p.playerId} className="duel3-room-row">
                        <div className="duel3-room-row__left">
                          <CrystalAvatar alias={p.alias} />
                          <span className="duel3-room-row__name">{p.alias}</span>
                        </div>
                        <div className="duel3-room-row__right">
                          {isBusy ? (
                            <span className="duel3-status-busy">
                              <CrossedSwordsIcon />
                              <span>En duelo</span>
                            </span>
                          ) : noLives ? (
                            <span className="duel3-status-nolives">Sin vidas</span>
                          ) : (
                            <>
                              <span className="duel3-status-free">
                                <span className="duel3-dot-green" aria-hidden="true" />
                                Libre
                              </span>
                              <button
                                type="button"
                                className="duel3-btn-retar duel3-btn-retar--sm"
                                disabled={me?.lives === 0}
                                onClick={() => void handleSubmitCode(p.code4)}
                              >
                                Retar
                              </button>
                            </>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}

              <button
                type="button"
                className="duel3-cta-white duel3-cta-white--icon"
                disabled={me?.lives === 0 && !snapshot?.inQueue}
                onClick={() => void handleToggleQueue()}
              >
                <ShuffleIcon />
                <span>
                  {snapshot?.inQueue
                    ? `Buscando rival (${snapshot.queueCount}) • Cancelar`
                    : `Emparejar al azar${snapshot && snapshot.queueCount > 0 ? ` (${snapshot.queueCount})` : ''}`}
                </span>
              </button>

              <button type="button" className="duel3-glass-btn" onClick={startAiMatch}>
                {me?.lives === 0
                  ? 'Recargar 3 vidas jugando contra la máquina'
                  : 'Jugar contra la máquina • +10 pts'}
              </button>

              <button
                type="button"
                className="duel3-subtle-link"
                onClick={() => {
                  setDemoClash(null)
                  setDemoOpen(true)
                }}
              >
                Ver animaciones 3D
              </button>
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
