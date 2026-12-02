import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { ThemeProvider } from '../theme'
import { getGameById } from '../../games'
import { normalizeGameType } from '../gameTypeMap'
import { PublicApiError, publicApi, isStackAssignment, isBasketAssignment, isMobileAssignment, type MobileAssignment, type PublicGameResponse, type PlayerAssignment, type T1merAssignment, type StackAssignment, type BasketAssignment, type ImpostorAssignment, type NativePrizeAward, type PlayerResponse, type PrizeOutcome } from '../../api/publicApi'
import { getGameModule } from '../gameRuntime/registry'
import OverlayGameHost, { OverlayPreplayCard, type OverlayMode } from '../gameRuntime/OverlayGameHost'
import type { GamePlayerSummary, GameStagePhase, GameStageTheme } from '../gameRuntime/contract'
import { submitT1merAttempt, t1merResultFromAssignment } from '../../games/t1mer/t1merAdapter'
import type { T1merAttemptResult } from '../../games/t1mer/t1merEngine'
import { clearPlayerSession, loadAssignment, loadPlayerToken, savePlayerSession } from './playerSession'
import { GAME_ACCESS_CAPABILITIES, resolveGameAccess } from '../settings/gameAccess'
import JoinForm from './JoinForm'
import ParticipantQuiz from './ParticipantQuiz'
import ParticipantPrizePromo from './ParticipantPrizePromo'
import AssignmentView from './AssignmentView'
import ValidateView from './ValidateView'
import ResultView from './ResultView'
import NativePrizeClaims from './NativePrizeClaims'
import T1merParticipantPlay from '../../games/t1mer/ParticipantPlay'
import T1merParticipantResult from '../../games/t1mer/ParticipantResult'
import StackParticipantPlay from '../../games/stack/ParticipantPlay'
import BasketParticipantPlay from '../../games/basket/ParticipantPlay'
import StackPrizePromo from '../../games/stack/StackPrizePromo'
import ImpostorParticipantPlay from '../../games/impostor/ParticipantPlay'
import RuletaParticipantResult from '../../games/ruleta/RuletaParticipantResult'
import { refreshRuletaPlayerState, requestRuletaSpin } from '../../games/ruleta/ruletaAdapter'
import L3trasParticipantPlay from '../../games/l3tras/ParticipantPlay'
import SemaforoParticipantPlay from '../../games/semaforo/ParticipantPlay'
import CupidoParticipantPlay from '../../games/cupido/ParticipantPlay'
import InfocardsParticipantPlay from '../../games/infocards/ParticipantPlay'
import { DEFAULT_RULETA_CONFIG, isRuletaAssignment, type RuletaAssignment, type RuletaResult } from '../../games/ruleta/ruletaLogic'
import { ParticipantLanguageProvider, ParticipantLanguageSelector, useParticipantLanguage } from './participantLanguage'
import type { ParticipantLanguage } from '../formConfig'
import { ProfilePhotosContext } from '../widgets/ProfileAvatar'
import { profilePhotoEnabled } from '../lib/participantFields'
import './participant.css'

type Empareja2Step = 'loading' | 'unsupported' | 'join' | 'assignment' | 'validate' | 'result'
type T1merStep = 'loading' | 'unsupported' | 'join' | 'play' | 'result'
type Step = Empareja2Step | T1merStep | 'load-error' | 'registered'

const WEB_PLAY_TYPES = new Set(Object.keys(GAME_ACCESS_CAPABILITIES))

function deriveInitialPrizeOutcome(meta: PublicGameResponse | null, awards: NativePrizeAward[], explicit?: PrizeOutcome): PrizeOutcome {
  if (explicit) return explicit
  if (awards.length > 0) return 'won'
  const catalog = meta?.prizeCatalog
  const hasActivePrize = catalog && Object.values(catalog).some(
    (p) => Boolean(p && p.name && p.limit !== 0),
  )
  return hasActivePrize ? 'pending' : 'not_applicable'
}

export default function ParticipantShell() {
  const { gameId = '' } = useParams()
  return <ParticipantGame key={gameId} gameId={gameId} />
}

function ParticipantGame({ gameId }: { gameId: string }) {
  const [defaultLanguage, setDefaultLanguage] = useState<ParticipantLanguage>('es')
  return (
    <ParticipantLanguageProvider initialLanguage={defaultLanguage}>
      <ParticipantContent gameId={gameId} onDefaultLanguage={setDefaultLanguage} />
    </ParticipantLanguageProvider>
  )
}

function ParticipantContent({ gameId, onDefaultLanguage }: {
  gameId: string
  onDefaultLanguage: (language: ParticipantLanguage) => void
}) {
  const viewportRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = viewportRef.current
    if (!element) return
    const viewport = window.visualViewport
    let frame = 0
    const update = () => {
      if (viewport && viewport.scale !== 1) return
      const height = viewport?.height ?? window.innerHeight
      element.style.setProperty('--play-viewport-height', `${height}px`)
      element.dataset.keyboard = String(height < window.innerHeight * 0.8)
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const active = document.activeElement
        if (active instanceof HTMLElement && element.contains(active)
          && active.matches('input:not([type="checkbox"]):not([type="file"]), textarea')) {
          active.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
        }
      })
    }
    update()
    window.addEventListener('resize', update)
    viewport?.addEventListener('resize', update)
    element.addEventListener('focusin', update)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', update)
      viewport?.removeEventListener('resize', update)
      element.removeEventListener('focusin', update)
    }
  }, [])
  const { language, t } = useParticipantLanguage()
  const [step, setStep] = useState<Step>('loading')
  const [gameMeta, setGameMeta] = useState<PublicGameResponse | null>(null)
  const [playerToken, setPlayerToken] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [photoUploadWarning, setPhotoUploadWarning] = useState(false)
  const [loadVersion, setLoadVersion] = useState(0)
  const [prizeRefreshFailed, setPrizeRefreshFailed] = useState(false)
  const [expiredClose, setExpiredClose] = useState<number>()
  const prizeRefreshVersion = useRef(0)
  const [quizActive, setQuizActive] = useState(false)
  const activeGameId = useRef(gameId)
  activeGameId.current = gameId
  const [stackAssignment, setStackAssignment] = useState<StackAssignment | null>(null)
  const [basketAssignment, setBasketAssignment] = useState<BasketAssignment | null>(null)
  const [impostorAssignment, setImpostorAssignment] = useState<ImpostorAssignment | null>(null)
  const [ruletaAssignment, setRuletaAssignment] = useState<RuletaAssignment | null>(null)
  const [ruletaResult, setRuletaResult] = useState<RuletaResult | null>(null)
  const [ruletaSubmitError, setRuletaSubmitError] = useState<string | null>(null)
  const [ruletaStagePhase, setRuletaStagePhase] = useState<GameStagePhase>('overlay_locked')
  const [nativePrizeVersion, setNativePrizeVersion] = useState(0)
  const ruletaSpinInFlight = useRef(false)
  const [mobileAssignment, setMobileAssignment] = useState<MobileAssignment | null>(null)
  const [t1merAssignment, setT1merAssignment] = useState<T1merAssignment | null>(null)
  const [t1merResult, setT1merResult] = useState<{
    time: number
    difference: number
    rank: number | null
  } | null>(null)
  const [t1merPendingAttempt, setT1merPendingAttempt] = useState<Omit<T1merAttemptResult, 'rank'> | null>(null)
  const [t1merSubmitError, setT1merSubmitError] = useState<string | null>(null)
  const [t1merStagePhase, setT1merStagePhase] = useState<GameStagePhase>('overlay_locked')
  const [overlayDismissed, setOverlayDismissed] = useState(false)
  const [overlayExiting, setOverlayExiting] = useState(false)
  const [prizeOutcome, setPrizeOutcome] = useState<PrizeOutcome>('pending')
  const [nativeAwards, setNativeAwards] = useState<NativePrizeAward[]>([])
  const [prizeUnavailable, setPrizeUnavailable] = useState<NonNullable<PlayerResponse['prizeUnavailable']>>([])
  const [prizeEmailOnly, setPrizeEmailOnly] = useState(false)
  const [recoveryLatencyMs, setRecoveryLatencyMs] = useState(0)

  const currentGameMeta = gameMeta?.gameId === gameId ? gameMeta : null
  const gameType = currentGameMeta ? normalizeGameType(currentGameMeta.gameType) : ''
  const game = getGameById(gameType)
  const logo = currentGameMeta ? currentGameMeta.formLogoUrl || currentGameMeta.clientLogoUrl || game?.assets?.logo : undefined
  const isMobile = gameMeta && WEB_PLAY_TYPES.has(gameType)
    ? resolveGameAccess(gameType, gameMeta).playMode === 'mobile' : false
  const overlayModule = isMobile ? getGameModule(gameType) : undefined
  const prefersReducedMotion = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false

  const overlayExitTimerRef = useRef<number | null>(null)
  useEffect(() => () => {
    if (overlayExitTimerRef.current) window.clearTimeout(overlayExitTimerRef.current)
  }, [])

  const handleDismissOverlay = useCallback(() => {
    if (overlayDismissed || overlayExiting) return
    if (prefersReducedMotion) {
      setOverlayDismissed(true)
      setT1merStagePhase('ready')
      setRuletaStagePhase('ready')
      return
    }
    setOverlayExiting(true)
    overlayExitTimerRef.current = window.setTimeout(() => {
      setOverlayExiting(false)
      setOverlayDismissed(true)
      setT1merStagePhase('ready')
      setRuletaStagePhase('ready')
    }, 260)
  }, [overlayDismissed, overlayExiting, prefersReducedMotion])

  const handleRuletaSpin = useCallback(async () => {
    if (!playerToken || ruletaSpinInFlight.current) return
    ruletaSpinInFlight.current = true
    setRuletaSubmitError(null)
    setRuletaStagePhase('submitting')
    try {
      const outcome = await requestRuletaSpin({ gameId, playerToken, language })
      if (activeGameId.current !== gameId) return
      if (!outcome.ok) {
        setRuletaSubmitError(outcome.message)
        setRuletaStagePhase('ready')
        return
      }
      setRuletaResult(outcome.result)
      setRuletaAssignment((previous) => (previous ? { ...previous, result: outcome.result } : previous))
      setRuletaStagePhase('playing')
    } finally {
      ruletaSpinInFlight.current = false
    }
  }, [gameId, playerToken, language])

  const handleRuletaAnimationComplete = useCallback(async (completed: RuletaResult) => {
    setRuletaResult(completed)
    setRuletaStagePhase('finished')
    setStep('result')
    if (!playerToken) return
    setPrizeOutcome('pending')
    try {
      const refreshed = await refreshRuletaPlayerState({ gameId, playerToken })
      if (activeGameId.current !== gameId) return
      if (refreshed.assignment) setRuletaAssignment(refreshed.assignment)
      setNativeAwards(refreshed.nativePrizes)
      setPrizeUnavailable(refreshed.prizeUnavailable)
      setPrizeEmailOnly(refreshed.prizeNotification?.play === false)
      setPrizeOutcome(refreshed.prizeOutcome)
      setNativePrizeVersion((value) => value + 1)
    } catch {
      // Keep result visible even if prize status refresh fails; NativePrizeClaims can retry.
    }
  }, [gameId, playerToken])

  const handleT1merComplete = useCallback(async (attempt: Omit<T1merAttemptResult, 'rank'>) => {
    if (!playerToken) return
    setT1merPendingAttempt(attempt)
    setT1merStagePhase('submitting')
    setT1merSubmitError(null)
    const outcome = await submitT1merAttempt(gameId, playerToken, attempt)
    if (outcome.ok) {
      setT1merResult({
        time: outcome.result.time,
        difference: outcome.result.difference,
        rank: outcome.result.rank,
      })
      setT1merStagePhase('finished')
      setStep('result')
      void publicApi.getGame(gameId).then((meta) => {
        if (activeGameId.current === gameId && meta.ok && meta.gameId === gameId) {
          setGameMeta((previous) => (previous?.gameId === gameId ? { ...previous, ranking: meta.ranking } : previous))
        }
      }).catch(() => {})
      return
    }
    setT1merSubmitError(outcome.message)
  }, [gameId, playerToken])

  const resolvedAppearance = currentGameMeta?.formConfig?.appearance ?? currentGameMeta?.appearance
  const stageTheme: GameStageTheme = {
    primary: resolvedAppearance?.colors?.primary ?? game?.colors?.primary ?? '#EF4444',
    accent: resolvedAppearance?.colors?.accent ?? game?.colors?.accent ?? '#3B82F6',
    background: game?.colors?.background ?? '#0B0A12',
    surface: 'rgba(255,255,255,0.04)',
    textMain: resolvedAppearance?.themeMode === 'light' ? '#111827' : '#EAEAF2',
    textSub: resolvedAppearance?.themeMode === 'light' ? '#4B5563' : '#9AA0A6',
    mode: resolvedAppearance?.themeMode === 'light' ? 'light' : 'dark',
    clientLogoUrl: logo ?? null,
    gameName: game?.name ?? gameType,
  }

  const stagePlayer: GamePlayerSummary | null = t1merAssignment
    ? {
        displayName: t1merAssignment.displayName || t('Jugador'),
        profilePicUrl: t1merAssignment.profilePicUrl,
        validationCode: t1merAssignment.validationCode,
      }
    : ruletaAssignment
    ? {
        displayName: ruletaAssignment.displayName || t('Jugador'),
        profilePicUrl: ruletaAssignment.profilePicUrl,
        validationCode: ruletaAssignment.validationCode,
      }
    : null

  const useOverlayHost = Boolean(
    overlayModule
    && currentGameMeta
    && (step === 'join' || step === 'play' || step === 'result' || step === 'registered'),
  )

  const overlayMode: OverlayMode = quizActive
    ? 'modal'
    : step === 'join' || step === 'registered'
    ? 'modal'
    : step === 'result'
    ? 'result'
    : step === 'play' && !overlayDismissed
    ? 'modal'
    : 'hidden'

  const activeStagePhase = gameType === 'RULETA' ? ruletaStagePhase : t1merStagePhase

  const stagePhase: GameStagePhase = quizActive
    ? 'overlay_locked'
    : step === 'join' || step === 'registered'
    ? 'overlay_locked'
    : step === 'result'
    ? 'finished'
    : !overlayDismissed
    ? 'overlay_locked'
    : activeStagePhase
  const hasPrizeCatalog = currentGameMeta?.prizeCatalog !== undefined || currentGameMeta?.stackPrizeRules !== undefined
  const stackClosesAt = currentGameMeta?.stackAutoCloseAt
  const stackPrizeState = currentGameMeta?.stackPrizeState === 'closed' ? 'closed'
    : currentGameMeta?.stackPrizeState === 'closing' || (stackClosesAt !== undefined
      && (expiredClose === stackClosesAt || Date.now() >= stackClosesAt * 1000)) ? 'closing' : 'open'

  const refreshPrizes = useCallback(async () => {
    const version = ++prizeRefreshVersion.current
    try {
      const meta = await publicApi.getGame(gameId)
      if (activeGameId.current !== gameId || version !== prizeRefreshVersion.current) return
      if (!meta.ok || meta.gameId !== gameId) throw new Error('Invalid game metadata')
      setGameMeta((previous) => previous?.gameId === gameId
        ? { ...previous, prizeCatalog: meta.prizeCatalog, stackPrizeRules: meta.stackPrizeRules,
          stackPrizeState: meta.stackPrizeState, stackAutoCloseAt: meta.stackAutoCloseAt,
          ...(gameType === 'STACK' && { isActive: meta.isActive, lifecycleState: meta.lifecycleState }) }
        : previous)
      setPrizeRefreshFailed(false)
    } catch {
      if (activeGameId.current === gameId && version === prizeRefreshVersion.current) setPrizeRefreshFailed(true)
    }
  }, [gameId, gameType])

  useEffect(() => {
    setPrizeRefreshFailed(false)
  }, [gameId])

  useEffect(() => {
    if (!hasPrizeCatalog) return
    const usesSharedPrizeRules = gameType === 'STACK' || gameType === 'BASKET'
    const refreshEvery = usesSharedPrizeRules ? (stackPrizeState === 'closing' ? 10000 : 30000) : 30 * 60 * 1000
    let lastRefresh = Date.now()
    const refresh = () => {
      lastRefresh = Date.now()
      void refreshPrizes()
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && (usesSharedPrizeRules || Date.now() - lastRefresh >= refreshEvery)) refresh()
    }
    const interval = window.setInterval(() => {
      if (!usesSharedPrizeRules || document.visibilityState === 'visible') refresh()
    }, refreshEvery)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [gameId, gameType, hasPrizeCatalog, refreshPrizes, stackPrizeState])

  useEffect(() => {
    if (stackClosesAt === undefined) return
    let timer: number
    const check = () => {
      const delay = stackClosesAt * 1000 - Date.now()
      if (delay > 0) timer = window.setTimeout(check, Math.min(delay, 2_147_483_647))
      else {
        setExpiredClose(stackClosesAt)
        void refreshPrizes()
      }
    }
    check()
    return () => window.clearTimeout(timer)
  }, [stackClosesAt, refreshPrizes])

  const applyAssignment = useCallback((meta: PublicGameResponse, token: string, assignment: PlayerAssignment | null) => {
    const gt = normalizeGameType(meta.gameType)
    if (!assignment) throw new Error('No se pudo recuperar tu participante. Solicita un nuevo enlace de participación.')
    if (['L3TRAS', 'SEMAFORO', 'CUPIDO', 'INFOCARDS'].includes(gt)) {
      if (!isMobileAssignment(assignment) || assignment.gameType !== gt) throw new Error('No se pudo recuperar tu participante.')
      savePlayerSession(gameId, token, assignment)
      setPlayerToken(token)
      setMobileAssignment(assignment)
      setStep('play')
      return
    }
    if (gt === 'RULETA') {
      if (!isRuletaAssignment(assignment)) throw new Error('No se pudo recuperar tu participante.')
      savePlayerSession(gameId, token, assignment)
      setPlayerToken(token)
      setRuletaAssignment(assignment)
      setRuletaResult(assignment.result)
      setRuletaSubmitError(null)
      setOverlayDismissed(assignment.result !== null)
      setOverlayExiting(false)
      setRuletaStagePhase(assignment.result ? 'finished' : 'overlay_locked')
      setStep(assignment.result ? 'result' : 'play')
      return
    }
    if (isRuletaAssignment(assignment)) throw new Error('No se pudo recuperar tu participante.')
    if (gt === 'STACK' && !isStackAssignment(assignment)) throw new Error('No se pudo recuperar tu participante.')
    if (gt === 'BASKET' && !isBasketAssignment(assignment)) throw new Error('No se pudo recuperar tu participante.')
    if (gt === 'EMPAREJA2' && !('characterName' in assignment)) throw new Error('No se pudo recuperar tu participante.')
    if (gt === 'T1MER' && (!('displayName' in assignment) || isStackAssignment(assignment) || isBasketAssignment(assignment))) {
      throw new Error('No se pudo recuperar tu participante.')
    }
    if (gt === 'IMPOSTOR' && (!('displayName' in assignment) || isStackAssignment(assignment) || isBasketAssignment(assignment))) {
      throw new Error('No se pudo recuperar tu participante.')
    }
    savePlayerSession(gameId, token, assignment)
    setPlayerToken(token)
    if (gt === 'IMPOSTOR' && 'displayName' in assignment && !isStackAssignment(assignment) && !isBasketAssignment(assignment)) {
      setImpostorAssignment(assignment)
      setStep('play')
    } else if (isBasketAssignment(assignment)) {
      setBasketAssignment(assignment)
      setStep('play')
    } else if (gt !== 'EMPAREJA2' && gt !== 'T1MER' && gt !== 'STACK' && gt !== 'BASKET') {
      setStep('registered')
    } else if (isStackAssignment(assignment)) {
      setStackAssignment(assignment)
      setStep('play')
    } else if (gt === 'T1MER' && 'displayName' in assignment && !isStackAssignment(assignment) && !isBasketAssignment(assignment)) {
      const result = t1merResultFromAssignment(assignment)
      setT1merAssignment(assignment)
      setT1merResult(result)
      setT1merPendingAttempt(result ? { time: result.time, difference: result.difference, scoreMs: result.scoreMs } : null)
      setT1merSubmitError(null)
      setOverlayDismissed(false)
      setOverlayExiting(false)
      setT1merStagePhase(result ? 'finished' : 'overlay_locked')
      setStep(result ? 'result' : 'play')
    } else {
      setStep('validated' in assignment && assignment.validated ? 'result' : 'assignment')
    }
  }, [gameId])

  useEffect(() => {
    let cancelled = false
    setStep('loading')
    setError(null)
    setPhotoUploadWarning(false)
    setNativeAwards([])
    setPrizeUnavailable([])
    setPrizeEmailOnly(false)
    setStackAssignment(null)
    setBasketAssignment(null)
    setImpostorAssignment(null)
    setRuletaAssignment(null)
    setRuletaResult(null)
    setRuletaSubmitError(null)
    setRuletaStagePhase('overlay_locked')
    setNativePrizeVersion(0)
    ruletaSpinInFlight.current = false
    setMobileAssignment(null)
    setT1merAssignment(null)
    setT1merPendingAttempt(null)
    setT1merSubmitError(null)
    setOverlayDismissed(false)
    setOverlayExiting(false)
    setT1merStagePhase('overlay_locked')
    setPrizeOutcome('pending')
    ;(async () => {
      if (!gameId) {
        setStep('unsupported')
        return
      }
      try {
        const meta = await publicApi.getGame(gameId)
        if (cancelled) return
        const sharedPrizeGame = ['STACK', 'BASKET'].includes(normalizeGameType(meta.gameType))
        const closedStack = sharedPrizeGame
          && (meta.stackPrizeState === 'closing' || meta.stackPrizeState === 'closed')
        if (!meta.ok || meta.gameId !== gameId || (!meta.isActive && !closedStack && !meta.lifecycleState)) {
          setStep('unsupported')
          return
        }
        const gt = normalizeGameType(meta.gameType)
        if (!WEB_PLAY_TYPES.has(gt)) {
          setStep('unsupported')
          return
        }
        resolveGameAccess(gt, meta)
        onDefaultLanguage(meta.formConfig?.defaultLanguage === 'en' ? 'en' : 'es')
        setGameMeta(meta)
        const token = loadPlayerToken(gameId)
        if (token) {
          let player
          try {
            const playerRequestStartedAt = performance.now()
            player = await publicApi.getPlayer(token, gameId)
            setRecoveryLatencyMs(Math.max(0, performance.now() - playerRequestStartedAt))
          } catch (sessionError) {
            if (cancelled) return
            if (sessionError instanceof PublicApiError
              && [401, 403, 404].includes(sessionError.status)
              && ['InvalidPlayerToken', 'PlayerNotFound', 'KivlyMembershipRequired', 'KivlyConsentRequired'].includes(sessionError.code ?? '')) {
              clearPlayerSession(gameId)
              setPlayerToken(null)
              setT1merResult(null)
              setStep(meta.isActive ? 'join' : 'unsupported')
              return
            }
            throw sessionError
          }
          if (cancelled) return
          if (!player.ok || player.gameId !== gameId || normalizeGameType(player.gameType) !== gt || !player.playerToken) {
            throw new Error('El enlace o la sesión de participante no es válido.')
          }
          setNativeAwards(player.nativePrizes ?? [])
          setPrizeUnavailable(player.prizeUnavailable ?? [])
          setPrizeEmailOnly(player.prizeNotification?.play === false)
          setPrizeOutcome(deriveInitialPrizeOutcome(meta, player.nativePrizes ?? [], player.prizeOutcome))
          const t1merHasResult = gt === 'T1MER'
            && player.assignment !== null
            && 'displayName' in player.assignment
            && !isStackAssignment(player.assignment)
            && !isBasketAssignment(player.assignment)
            && t1merResultFromAssignment(player.assignment as T1merAssignment) !== null
          const ruletaHasResult = gt === 'RULETA'
            && isRuletaAssignment(player.assignment)
            && player.assignment.result !== null
          if (!meta.isActive && !['STACK', 'BASKET'].includes(gt) && !t1merHasResult && !ruletaHasResult) {
            setPlayerToken(player.playerToken)
            setStep('registered')
          } else applyAssignment(meta, player.playerToken, player.assignment)
        } else {
          setStep(meta.isActive ? 'join' : 'unsupported')
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'No se pudo cargar el juego')
          const rejected = e instanceof PublicApiError && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429
          setStep(rejected ? 'unsupported' : 'load-error')
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [gameId, loadVersion, applyAssignment, onDefaultLanguage])

  return (
    <ThemeProvider game={game ?? null} appearance={currentGameMeta?.formConfig?.appearance ?? currentGameMeta?.appearance}>
      <ProfilePhotosContext.Provider value={profilePhotoEnabled(currentGameMeta?.participantFields)}>
      {useOverlayHost && overlayModule && currentGameMeta ? (
        <OverlayGameHost
          module={overlayModule}
          viewportRef={viewportRef}
          language={language}
          quizActive={quizActive}
          overlayMode={overlayMode}
          stagePhase={stagePhase}
          theme={stageTheme}
          player={stagePlayer}
          config={
            gameType === 'RULETA'
              ? { ruleta: currentGameMeta.ruletaConfig ?? DEFAULT_RULETA_CONFIG }
              : {}
          }
          result={
            gameType === 'RULETA'
              ? ruletaResult
              : t1merPendingAttempt
                ?? (t1merResult
                  ? {
                      time: t1merResult.time,
                      difference: t1merResult.difference,
                      scoreMs: Math.round(t1merResult.difference * 1000),
                    }
                  : null)
          }
          prizeOutcome={prizeOutcome}
          submissionError={gameType === 'RULETA' ? ruletaSubmitError : t1merSubmitError}
          onStageStart={() => {
            if (gameType === 'RULETA') {
              void handleRuletaSpin()
            } else {
              setT1merStagePhase('playing')
            }
          }}
          onStageComplete={(attempt) => {
            if (gameType === 'T1MER') {
              void handleT1merComplete(attempt as Omit<T1merAttemptResult, 'rank'>)
            } else if (gameType === 'RULETA') {
              void handleRuletaAnimationComplete(attempt as RuletaResult)
            }
          }}
          onRetrySubmit={
            gameType === 'RULETA'
              ? (ruletaSubmitError ? () => void handleRuletaSpin() : undefined)
              : (t1merPendingAttempt ? () => void handleT1merComplete(t1merPendingAttempt) : undefined)
          }
          allowMinimizeResult={step === 'result'}
          exiting={overlayExiting}
          prizePromo={
            <ParticipantPrizePromo catalog={currentGameMeta?.prizeCatalog} stickers />
          }
          overlayContent={
            <>
              {step !== 'join' && !quizActive && currentGameMeta?.formBannerUrl && (
                <img src={currentGameMeta.formBannerUrl} alt="" className="max-h-36 w-full rounded-xl object-cover" />
              )}
              {logo && !((step === 'join' || quizActive) && (gameMeta?.formLogoUrl || gameMeta?.formBannerUrl)) && (
                <img
                  src={logo}
                  alt={currentGameMeta?.formLogoUrl || currentGameMeta?.clientLogoUrl ? t('Logo del cliente') : game?.name}
                  className="play-logo mx-auto w-auto max-w-full object-contain"
                />
              )}
              {prizeRefreshFailed && (
                <div role="alert" className="space-y-2 text-sm text-red-300">
                  <p>{t('No se pudieron actualizar los premios.')}</p>
                  <button type="button" onClick={() => void refreshPrizes()} className="underline">
                    {t('Reintentar actualización de premios')}
                  </button>
                </div>
              )}
              {photoUploadWarning && (
                <p role="status" className="text-sm text-amber-300">
                  {t('No se pudo guardar la foto; se muestra el avatar genérico.')}
                </p>
              )}
              {step === 'join' && gameMeta && (
                <JoinForm
                  gameId={gameId}
                  gameMeta={gameMeta}
                  onJoined={(token, photoUploadFailed) => {
                    setPhotoUploadWarning(Boolean(photoUploadFailed))
                    applyAssignment(gameMeta, token, loadAssignment(gameId))
                  }}
                />
              )}
              {gameMeta && (
                <ParticipantQuiz
                  key={`${gameId}:${playerToken}`}
                  gameId={gameId}
                  playerToken={playerToken}
                  gameMeta={gameMeta}
                  onActiveChange={setQuizActive}
                >
                  {step === 'registered' && (
                    <div className="text-center space-y-2">
                      <h1 className="text-xl font-bold">{t(gameMeta?.isActive ? '¡Ya estás dentro!' : 'Juego no disponible')}</h1>
                      {gameMeta?.isActive && <p className="text-sm text-textSub">{t('Sigue las instrucciones del evento para jugar.')}</p>}
                    </div>
                  )}
                  {step === 'play' && !overlayDismissed && stagePlayer && (
                    <OverlayPreplayCard
                      player={stagePlayer}
                      gameMeta={currentGameMeta}
                      showValidationCode={overlayModule.showValidationCodeInOverlay}
                      showRanking={overlayModule.showRankingInOverlay}
                      hint={overlayModule.overlayHint}
                      onPlay={handleDismissOverlay}
                    />
                  )}
                  {step === 'result' && t1merResult && (
                    <T1merParticipantResult
                      gameId={gameId}
                      time={t1merResult.time}
                      rank={t1merResult.rank}
                      ranking={currentGameMeta?.ranking}
                      prizeCatalog={currentGameMeta?.prizeCatalog}
                      showPrizePromo={false}
                    />
                  )}
                  {step === 'result' && gameType === 'RULETA' && ruletaResult && (
                    <RuletaParticipantResult result={ruletaResult} prizeOutcome={prizeOutcome} />
                  )}
                  {playerToken && (
                    <NativePrizeClaims
                      key={`${gameId}:${playerToken}:${nativePrizeVersion}`}
                      gameId={gameId}
                      playerToken={playerToken}
                      initialAwards={nativeAwards}
                      initialUnavailable={prizeUnavailable}
                      initialEmailOnly={prizeEmailOnly}
                      onOutcomeChange={setPrizeOutcome}
                    />
                  )}
                </ParticipantQuiz>
              )}
            </>
          }
        />
      ) : (
      <div
        ref={viewportRef}
        lang={language}
        className="play-shell bg-club text-textMain font-sans"
        data-quiz-active={quizActive ? 'true' : undefined}
      >
        <div className="relative mx-auto max-w-md w-full flex flex-col">
          {['STACK', 'BASKET'].includes(gameType) && gameMeta?.stackPrizeRules
            ? <StackPrizePromo rules={gameMeta.stackPrizeRules} closesAt={stackClosesAt} state={stackPrizeState} />
            : <ParticipantPrizePromo catalog={currentGameMeta?.prizeCatalog} stickers />}
          <div className="relative w-full">
          <ParticipantLanguageSelector />
        <div className="play-card card relative w-full">
          {step !== 'join' && !quizActive && currentGameMeta?.formBannerUrl && (
            <img src={currentGameMeta.formBannerUrl} alt="" className="max-h-44 w-full rounded-xl object-cover" />
          )}
          {logo && !((step === 'join' || quizActive) && (gameMeta?.formLogoUrl || gameMeta?.formBannerUrl)) && (
            <img
              src={logo}
              alt={currentGameMeta?.formLogoUrl || currentGameMeta?.clientLogoUrl ? t('Logo del cliente') : game?.name}
              className="play-logo mx-auto w-auto max-w-full object-contain"
            />
          )}
          {prizeRefreshFailed && (
            <div role="alert" className="space-y-2 text-sm text-red-300">
              <p>{t('No se pudieron actualizar los premios.')}</p>
              <button type="button" onClick={() => void refreshPrizes()} className="underline">
                {t('Reintentar actualización de premios')}
              </button>
            </div>
          )}
          {photoUploadWarning && (
            <p role="status" className="text-sm text-amber-300">
              {t('No se pudo guardar la foto; se muestra el avatar genérico.')}
            </p>
          )}
          {step === 'loading' && <p className="text-center text-textSub">{t('Cargando...')}</p>}
          {step === 'unsupported' && (
            <div className="text-center space-y-2">
              <p className="font-semibold">{t('Juego no disponible')}</p>
              <p className="text-sm text-textSub">
                {t(error || 'Este enlace no es válido o el juego no admite participación web todavía.')}
              </p>
            </div>
          )}
          {step === 'load-error' && (
            <div className="text-center space-y-3">
              <p className="font-semibold">{t('No se pudo cargar el juego')}</p>
              <p role="alert" className="text-sm text-textSub">{error && t(error)}</p>
              <button
                type="button"
                onClick={() => setLoadVersion((version) => version + 1)}
                className="w-full rounded-xl py-3 font-bold text-primary bg-[rgba(var(--color-primary-rgb),0.2)] border border-[rgba(var(--color-primary-rgb),0.3)]"
              >
                {t('Reintentar carga')}
              </button>
            </div>
          )}
          {step === 'join' && ['STACK', 'BASKET'].includes(gameType) && stackPrizeState !== 'open' && (
            <p role="status" className="text-center text-textSub">{t('El juego se está cerrando o ya ha cerrado. No se admiten nuevos intentos.')}</p>
          )}
          {step === 'join' && gameMeta && (!['STACK', 'BASKET'].includes(gameType) || stackPrizeState === 'open') && (
            <JoinForm
              gameId={gameId}
              gameMeta={gameMeta}
              onJoined={(token, photoUploadFailed) => {
                setPhotoUploadWarning(Boolean(photoUploadFailed))
                applyAssignment(gameMeta, token, loadAssignment(gameId))
              }}
            />
          )}

          {gameMeta && <ParticipantQuiz key={`${gameId}:${playerToken}`} gameId={gameId} playerToken={playerToken}
            gameMeta={gameMeta} onActiveChange={setQuizActive}>
          {step === 'registered' && (
            <div className="text-center space-y-2">
              <h1 className="text-xl font-bold">{t(gameMeta?.isActive ? '¡Ya estás dentro!' : 'Juego no disponible')}</h1>
              {gameMeta?.isActive && <p className="text-sm text-textSub">{t('Sigue las instrucciones del evento para jugar.')}</p>}
            </div>
          )}

          {step === 'play' && mobileAssignment && playerToken && (() => {
            const Play = { L3TRAS: L3trasParticipantPlay, SEMAFORO: SemaforoParticipantPlay,
              CUPIDO: CupidoParticipantPlay, INFOCARDS: InfocardsParticipantPlay }[mobileAssignment.gameType]
            return <Play key={`${gameId}:${mobileAssignment.playerId}`} gameId={gameId}
              playerToken={playerToken} initialAssignment={mobileAssignment} />
          })()}

          {gameType === 'STACK' && step === 'play' && stackAssignment && playerToken && (
            <StackParticipantPlay key={`${gameId}:${stackAssignment.playerId}`} gameId={gameId} playerToken={playerToken} config={gameMeta?.stackConfig} assignment={stackAssignment} startSupported={gameMeta?.stackStartSnapshot === true} finishSupported={gameMeta?.stackFinishSupported === true} prizeCatalog={currentGameMeta?.prizeCatalog} showPrizePromo={false} kivlyRewardEnabled={Boolean(gameMeta?.kivlyReward)} prizeState={stackPrizeState} />
          )}

          {gameType === 'BASKET' && step === 'play' && basketAssignment && playerToken && (
            <BasketParticipantPlay key={`${gameId}:${basketAssignment.playerId}`} gameId={gameId} playerToken={playerToken}
              config={gameMeta?.basketConfig} assignment={basketAssignment}
              startSupported={gameMeta?.basketStartSnapshot === true} finishSupported={gameMeta?.basketFinishSupported === true}
              prizeCatalog={currentGameMeta?.prizeCatalog} prizeState={stackPrizeState}
              recoveryLatencyMs={recoveryLatencyMs}
              canStart={gameMeta?.isActive === true && stackPrizeState === 'open'} />
          )}

          {gameType === 'IMPOSTOR' && step === 'play' && impostorAssignment && playerToken && (
            <ImpostorParticipantPlay
              key={`${gameId}:${impostorAssignment.playerId}`}
              gameId={gameId}
              playerToken={playerToken}
              initialAssignment={impostorAssignment}
            />
          )}

          {gameType === 'EMPAREJA2' && step === 'assignment' && gameMeta && playerToken && (
            <AssignmentView
              gameId={gameId}
              gameMeta={gameMeta}
              playerToken={playerToken}
              showPrizePromo={false}
              onValidate={() => setStep('validate')}
            />
          )}
          {gameType === 'EMPAREJA2' && isMobile && step === 'validate' && playerToken && (
            <ValidateView
              gameId={gameId}
              playerToken={playerToken}
              onResult={() => setStep('result')}
              onBack={() => setStep('assignment')}
            />
          )}
          {gameType === 'EMPAREJA2' && step === 'result' && (
            <ResultView gameId={gameId} prizeCatalog={currentGameMeta?.prizeCatalog} />
          )}

          {gameType === 'T1MER' && isMobile && step === 'play' && playerToken && (
            <T1merParticipantPlay
              gameId={gameId}
              playerToken={playerToken}
              onFinished={(result) => {
                setT1merResult(result)
                setStep('result')
              }}
            />
          )}
          {gameType === 'T1MER' && step === 'result' && t1merResult && (
            <T1merParticipantResult
              gameId={gameId}
              time={t1merResult.time}
              rank={t1merResult.rank}
              ranking={currentGameMeta?.ranking}
              prizeCatalog={currentGameMeta?.prizeCatalog}
              showPrizePromo={false}
            />
          )}
          {(!['STACK', 'BASKET'].includes(gameType) || !currentGameMeta?.lifecycleState || nativeAwards.length > 0) && playerToken
            && <NativePrizeClaims key={`${gameId}:${playerToken}`} gameId={gameId} playerToken={playerToken} initialAwards={nativeAwards} initialUnavailable={prizeUnavailable} initialEmailOnly={prizeEmailOnly} onOutcomeChange={setPrizeOutcome} />}
          </ParticipantQuiz>}
        </div>
        </div>
        </div>
      </div>
      )}
      </ProfilePhotosContext.Provider>
    </ThemeProvider>
  )
}
