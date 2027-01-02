import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { ThemeProvider, resolveParticipantPalette } from '../theme'
import { getGameById } from '../../games'
import { normalizeGameType } from '../gameTypeMap'
import { PublicApiError, publicApi, isStackAssignment, isBasketAssignment, isDistanceAssignment, type Empareja2Assignment, type LetrasAssignment, type PublicGameResponse, type PlayerAssignment, type T1merAssignment, type StackAssignment, type BasketAssignment, type DistanceAssignment, type ImpostorAssignment, type NativePrizeAward, type PlayerResponse, type PrizeOutcome } from '../../api/publicApi'
import type { StackPlayerPrizes } from '../../api/stackPrizes'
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
import ParticipantRaffleNotice from './ParticipantRaffleNotice'
import AssignmentView from './AssignmentView'
import ValidateView from './ValidateView'
import ResultView from './ResultView'
import PairEncounter from '../../games/empareja2/PairEncounter'
import { encounterClip } from '../../games/empareja2/storyCards'
import ScratchCard from '../../games/empareja2/ScratchCard'
import { pairTicketReward } from '../../games/empareja2/pairTicketReward'
import NativePrizeClaims from './NativePrizeClaims'
import T1merParticipantPlay from '../../games/t1mer/ParticipantPlay'
import T1merParticipantResult from '../../games/t1mer/ParticipantResult'
import StackParticipantPlay from '../../games/stack/ParticipantPlay'
import StackParticipantResult from '../../games/stack/StackParticipantResult'
import { useStackAttemptController } from '../../games/stack/useStackController'
import { DEFAULT_STACK_CONFIG } from '../../games/stack/stackLogic'
import type { StackStageResult } from '../../games/stack/stackTypes'
import { StackResultPrizes } from '../../games/stack/RankingPrizeClaim'
import KivlyRewardCard from '../../games/stack/KivlyRewardCard'
import BasketParticipantResult from '../../games/basket/BasketParticipantResult'
import { useBasketAttemptController } from '../../games/basket/useBasketController'
import type { BasketStageResult } from '../../games/basket/basketTypes'
import DriveParticipantResult from '../../games/drive/DriveParticipantResult'
import { DEFAULT_CROSS_CONFIG, isCrossConfig } from '../../games/cross/crossTypes'
import CrossPrizePanel from '../../games/cross/CrossPrizePanel'
import { useDistanceController } from '../../games/drive/useDriveController'
import { DRIVE_DEFAULT_CONFIG } from '../../games/drive/driveLogic'
import type { DriveFinishReason, DriveStageResult } from '../../games/drive/driveTypes'
import StackPrizePromo from '../../games/stack/StackPrizePromo'
import StackAwardList, { StackWallet } from '../../games/stack/StackAwardList'
import ImpostorParticipantResult from '../../games/impostor/ImpostorParticipantResult'
import { isImpostorAssignment, toImpostorRoundView, toImpostorStageResult } from '../../games/impostor/impostorAdapter'
import { useImpostorController } from '../../games/impostor/useImpostorController'
import type { ImpostorGraphicsStatus } from '../../games/impostor/impostorTypes'
import RuletaParticipantResult from '../../games/ruleta/RuletaParticipantResult'
import { refreshRuletaPlayerState, requestRuletaSpin } from '../../games/ruleta/ruletaAdapter'
import Empareja2ParticipantResult from '../../games/empareja2/Empareja2ParticipantResult'
import { isEmpareja2Assignment } from '../../games/empareja2/empareja2Adapter'
import { useEmpareja2Controller } from '../../games/empareja2/useEmpareja2Controller'
import { hasStartedEmpareja2Intro, markEmpareja2IntroStarted } from '../../games/empareja2/empareja2IntroStorage'
import type { Empareja2CatalogPair, Empareja2GraphicsStatus } from '../../games/empareja2/empareja2Types'
import LetrasParticipantResult from '../../games/letras/LetrasParticipantResult'
import { isLetrasAssignment } from '../../games/letras/letrasAdapter'
import { useLetrasController } from '../../games/letras/useLetrasController'
import { DEFAULT_LETRAS_WORD, type LetrasGraphicsStatus } from '../../games/letras/letrasTypes'
import { DEFAULT_RULETA_CONFIG, isRuletaAssignment, type RuletaAssignment, type RuletaResult } from '../../games/ruleta/ruletaLogic'
import { ParticipantLanguageProvider, useParticipantLanguage } from './participantLanguage'
import GameLoader, { GameLoadGate } from './GameLoader'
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
  if (meta?.gameType === 'CROSS') return 'pending'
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
  const [stackResult, setStackResult] = useState<{
    score: number | null
    rank: number | null
    excluded?: boolean
    blocked?: boolean
  } | null>(null)
  const [stackPlayerPrizes, setStackPlayerPrizes] = useState<StackPlayerPrizes | null>(null)
  const [basketAssignment, setBasketAssignment] = useState<BasketAssignment | null>(null)
  const [basketResult, setBasketResult] = useState<BasketStageResult | null>(null)
  const [driveAssignment, setDriveAssignment] = useState<DistanceAssignment | null>(null)
  const [driveResult, setDriveResult] = useState<{
    distance: number
    rank: number | null
    finishReason?: DriveFinishReason
    interruptedRecovered?: boolean
    expired?: boolean
    unrecoverable?: boolean
  } | null>(null)
  const [driveStackPrizes, setDriveStackPrizes] = useState<StackPlayerPrizes | null>(null)
  const [impostorAssignment, setImpostorAssignment] = useState<ImpostorAssignment | null>(null)
  const [impostorWebglStatus, setImpostorWebglStatus] = useState<ImpostorGraphicsStatus>('loading')
  const [impostorWebglRetryKey, setImpostorWebglRetryKey] = useState(0)
  const impostorWebglHadFailureRef = useRef(false)
  const [ruletaAssignment, setRuletaAssignment] = useState<RuletaAssignment | null>(null)
  const [ruletaResult, setRuletaResult] = useState<RuletaResult | null>(null)
  const [ruletaSubmitError, setRuletaSubmitError] = useState<string | null>(null)
  const [ruletaStagePhase, setRuletaStagePhase] = useState<GameStagePhase>('overlay_locked')
  const [empareja2Assignment, setEmpareja2Assignment] = useState<Empareja2Assignment | null>(null)
  const [matchStep, setMatchStep] = useState<'encounter' | 'scratch' | 'result'>('result')
  const [empareja2SkipIntro, setEmpareja2SkipIntro] = useState(false)
  const [empareja2WebglStatus, setEmpareja2WebglStatus] = useState<Empareja2GraphicsStatus>('loading')
  const [empareja2WebglRetryKey, setEmpareja2WebglRetryKey] = useState(0)
  const empareja2WebglHadFailureRef = useRef(false)
  const [empareja2AssetsReady, setEmpareja2AssetsReady] = useState(false)
  const [letrasAssignment, setLetrasAssignment] = useState<LetrasAssignment | null>(null)
  const [letrasWebglStatus, setLetrasWebglStatus] = useState<LetrasGraphicsStatus>('loading')
  const [letrasWebglRetryKey, setLetrasWebglRetryKey] = useState(0)
  const [letrasWebglResetPending, setLetrasWebglResetPending] = useState(false)
  const [letrasWebglResetError, setLetrasWebglResetError] = useState<string | null>(null)
  const letrasWebglHadFailureRef = useRef(false)
  const [nativePrizeVersion, setNativePrizeVersion] = useState(0)
  const ruletaSpinInFlight = useRef(false)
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
  const [collectedPrize, setCollectedPrize] = useState<{ gameId: string; playerToken: string } | null>(null)
  const [prizeUnavailable, setPrizeUnavailable] = useState<NonNullable<PlayerResponse['prizeUnavailable']>>([])
  const [prizeEmailOnly, setPrizeEmailOnly] = useState(false)
  const [recoveryLatencyMs, setRecoveryLatencyMs] = useState(0)
  const handlePrizeDelivered = useCallback(() => {
    if (playerToken) setCollectedPrize(previous => previous?.gameId === gameId && previous.playerToken === playerToken
      ? previous : { gameId, playerToken })
  }, [gameId, playerToken])
  const hasCollectedPrize = Boolean(playerToken && collectedPrize?.gameId === gameId
    && collectedPrize.playerToken === playerToken)
    || Boolean(stackPlayerPrizes?.awards.some(award => award.state === 'delivered'))
    || Boolean(driveStackPrizes?.awards.some(award => award.state === 'delivered'))

  const currentGameMeta = gameMeta?.gameId === gameId ? gameMeta : null
  const gameType = currentGameMeta ? normalizeGameType(currentGameMeta.gameType) : ''
  const isDistanceGame = gameType === 'DRIVE' || gameType === 'CROSS'
  const sharedPrizeGame = isDistanceGame || gameType === 'STACK' || gameType === 'BASKET'
  const game = getGameById(gameType)
  const isMobile = gameMeta && WEB_PLAY_TYPES.has(gameType)
    ? resolveGameAccess(gameType, gameMeta).playMode === 'mobile' : false
  const overlayModule = isMobile ? getGameModule(gameType) : undefined
  const logo = currentGameMeta
    ? currentGameMeta.formLogoUrl || (overlayModule ? null : currentGameMeta.clientLogoUrl) || game?.assets?.logo
    : undefined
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
          setGameMeta((previous) => (previous?.gameId === gameId ? { ...previous, ranking: meta.ranking, provisional: meta.provisional } : previous))
        }
      }).catch(() => {})
      return
    }
    setT1merSubmitError(outcome.message)
  }, [gameId, playerToken])

  const resolvedAppearance = currentGameMeta?.formConfig?.appearance ?? currentGameMeta?.appearance
  const resolvedPalette = resolveParticipantPalette(game ?? null, resolvedAppearance)
  const stageTheme: GameStageTheme = {
    primary: resolvedPalette.variables['--color-primary'] ?? '#9CA3AF',
    accent: resolvedPalette.variables['--color-accent'] ?? '#D1D5DB',
    background: resolvedPalette.variables['--color-background'] ?? '#0B0A12',
    surface: resolvedPalette.variables['--color-surface'] ?? 'rgba(255,255,255,0.04)',
    textMain: resolvedPalette.variables['--color-text-main'] ?? '#EAEAF2',
    textSub: resolvedPalette.variables['--color-text-sub'] ?? '#9AA0A6',
    mode: resolvedPalette.dark ? 'dark' : 'light',
    clientLogoUrl: gameType === 'IMPOSTOR' ? null : (currentGameMeta?.formLogoUrl || currentGameMeta?.clientLogoUrl || game?.assets?.logo || null),
    gameName: gameType === 'IMPOSTOR'
      ? (currentGameMeta?.gameName || game?.name || gameType)
      : (game?.name ?? gameType),
  }

  const handleStackFinished = useCallback((confirmed: {
    score: number | null
    rank: number | null
    excluded?: boolean
    blocked?: boolean
  }) => {
    setStackResult(confirmed)
    setOverlayDismissed(true)
    setStep('result')
    void publicApi.getGame(gameId).then((meta) => {
      if (activeGameId.current === gameId && meta.ok && meta.gameId === gameId) {
        setGameMeta((previous) => (previous?.gameId === gameId
          ? {
              ...previous,
              ranking: meta.ranking, provisional: meta.provisional,
              prizeCatalog: meta.prizeCatalog,
              rewardRules: meta.rewardRules,
              rewardState: meta.rewardState,
              autoCloseAt: meta.autoCloseAt,
            }
          : previous))
      }
    }).catch(() => {})
    if (!playerToken) return
    void publicApi.getPlayer(playerToken, gameId).then((player) => {
      if (activeGameId.current !== gameId || !player.ok || player.gameId !== gameId) return
      if (player.assignment && isStackAssignment(player.assignment)) {
        setStackAssignment(player.assignment)
      }
      setStackPlayerPrizes(player.rewardSummary ?? null)
      setNativeAwards(player.nativePrizes ?? [])
      setPrizeUnavailable(player.prizeUnavailable ?? [])
      setPrizeEmailOnly(player.prizeNotification?.play === false)
      setPrizeOutcome(deriveInitialPrizeOutcome(currentGameMeta, player.nativePrizes ?? [], player.prizeOutcome))
      setNativePrizeVersion((value) => value + 1)
    }).catch(() => {})
  }, [gameId, playerToken, currentGameMeta])

  const handleBasketFinished = useCallback((confirmed: BasketStageResult) => {
    setBasketResult(confirmed)
    setOverlayDismissed(true)
    setStep('result')
    void publicApi.getGame(gameId).then((meta) => {
      if (activeGameId.current === gameId && meta.ok && meta.gameId === gameId) {
        setGameMeta((previous) => (previous?.gameId === gameId
          ? {
              ...previous,
              ranking: meta.ranking, provisional: meta.provisional,
              prizeCatalog: meta.prizeCatalog,
              rewardRules: meta.rewardRules,
              rewardState: meta.rewardState,
              autoCloseAt: meta.autoCloseAt,
            }
          : previous))
      }
    }).catch(() => {})
    if (!playerToken) return
    void publicApi.getPlayer(playerToken, gameId).then((player) => {
      if (activeGameId.current !== gameId || !player.ok || player.gameId !== gameId) return
      if (player.assignment && isBasketAssignment(player.assignment)) {
        setBasketAssignment(player.assignment)
      }
      setNativeAwards(player.nativePrizes ?? [])
      setPrizeUnavailable(player.prizeUnavailable ?? [])
      setPrizeEmailOnly(player.prizeNotification?.play === false)
      setPrizeOutcome(deriveInitialPrizeOutcome(currentGameMeta, player.nativePrizes ?? [], player.prizeOutcome))
      setNativePrizeVersion((value) => value + 1)
    }).catch(() => {})
  }, [gameId, playerToken, currentGameMeta])

  const handleDriveFinished = useCallback((confirmed: {
    distance: number
    rank: number | null
    finishReason?: DriveFinishReason
    interruptedRecovered?: boolean
    expired?: boolean
    unrecoverable?: boolean
  }) => {
    setDriveResult(confirmed)
    setOverlayDismissed(true)
    setStep('result')
    void publicApi.getGame(gameId).then((meta) => {
      if (activeGameId.current === gameId && meta.ok && meta.gameId === gameId) {
        setGameMeta((previous) => (previous?.gameId === gameId
          ? {
              ...previous,
              ranking: meta.ranking, provisional: meta.provisional,
              prizeCatalog: meta.prizeCatalog,
              rewardRules: meta.rewardRules,
              rewardState: meta.rewardState,
              autoCloseAt: meta.autoCloseAt,
            }
          : previous))
      }
    }).catch(() => {})
    if (!playerToken || currentGameMeta?.gameType === 'CROSS') return
    void publicApi.getPlayer(playerToken, gameId).then((player) => {
      if (activeGameId.current !== gameId || !player.ok || player.gameId !== gameId) return
      if (player.assignment && isDistanceAssignment(player.assignment)) {
        setDriveAssignment(player.assignment)
      }
      setDriveStackPrizes(player.rewardSummary ?? null)
      setNativeAwards(player.nativePrizes ?? [])
      setPrizeUnavailable(player.prizeUnavailable ?? [])
      setPrizeEmailOnly(player.prizeNotification?.play === false)
      setPrizeOutcome(deriveInitialPrizeOutcome(currentGameMeta, player.nativePrizes ?? [], player.prizeOutcome))
      setNativePrizeVersion((value) => value + 1)
    }).catch(() => {})
  }, [gameId, playerToken, currentGameMeta])

  const hasPrizeCatalog = currentGameMeta?.prizeCatalog !== undefined || currentGameMeta?.rewardRules !== undefined
  const stackClosesAt = currentGameMeta?.autoCloseAt
  const rewardState = currentGameMeta?.rewardState === 'closed' ? 'closed'
    : currentGameMeta?.rewardState === 'closing' || (stackClosesAt !== undefined
      && (expiredClose === stackClosesAt || Date.now() >= stackClosesAt * 1000)) ? 'closing' : 'open'

  const basketController = useBasketAttemptController({
    enabled: gameType === 'BASKET' && Boolean(basketAssignment && playerToken),
    gameId,
    playerToken,
    config: currentGameMeta?.basketConfig,
    assignment: basketAssignment,
    startSupported: currentGameMeta?.basketStartSnapshot === true,
    finishSupported: currentGameMeta?.basketFinishSupported === true,
    canStart: currentGameMeta?.isActive === true && rewardState === 'open',
    prizeState: rewardState,
    recoveryLatencyMs,
    t,
    onFinished: handleBasketFinished,
  })

  const handleDrivePlayerRecovered = useCallback((player: PlayerResponse) => {
    if (player.assignment && isDistanceAssignment(player.assignment)) {
      setDriveAssignment(player.assignment)
    }
    setDriveStackPrizes(player.rewardSummary ?? null)
    setNativeAwards(player.nativePrizes ?? [])
    setPrizeUnavailable(player.prizeUnavailable ?? [])
    setPrizeEmailOnly(player.prizeNotification?.play === false)
    setPrizeOutcome(deriveInitialPrizeOutcome(currentGameMeta, player.nativePrizes ?? [], player.prizeOutcome))
  }, [currentGameMeta])

  const handleStackPlayerRecovered = useCallback((player: PlayerResponse) => {
    if (player.assignment && isStackAssignment(player.assignment)) {
      setStackAssignment(player.assignment)
    }
    setStackPlayerPrizes(player.rewardSummary ?? null)
    setNativeAwards(player.nativePrizes ?? [])
    setPrizeUnavailable(player.prizeUnavailable ?? [])
    setPrizeEmailOnly(player.prizeNotification?.play === false)
    setPrizeOutcome(deriveInitialPrizeOutcome(currentGameMeta, player.nativePrizes ?? [], player.prizeOutcome))
  }, [currentGameMeta])

  const stackController = useStackAttemptController({
    gameId,
    playerToken: gameType === 'STACK' ? playerToken : null,
    assignment: gameType === 'STACK' ? stackAssignment : null,
    fallbackConfig: currentGameMeta?.stackConfig,
    startSupported: currentGameMeta?.stackStartSnapshot === true,
    finishSupported: currentGameMeta?.stackFinishSupported === true,
    gameActive: currentGameMeta?.isActive === true && rewardState === 'open',
    t,
    onPlayerRecovered: handleStackPlayerRecovered,
    onFinishConfirmed: (response) => {
      handleStackFinished({ score: response.score, rank: response.rank })
    },
  })

  const distanceController = useDistanceController({
    gameId,
    playerToken: isDistanceGame ? playerToken : null,
    assignment: isDistanceGame ? driveAssignment : null,
    gameActive: currentGameMeta?.isActive === true && rewardState === 'open',
    t,
    onPlayerRecovered: handleDrivePlayerRecovered,
  })
  const crossConfig = distanceController.view.crossConfig
    ?? driveAssignment?.attempt?.configSnapshot ?? currentGameMeta?.crossConfig

  const empareja2Controller = useEmpareja2Controller({
    enabled: gameType === 'EMPAREJA2' && Boolean(currentGameMeta),
    gameId,
    playerToken: gameType === 'EMPAREJA2' ? playerToken : null,
    searching: step === 'play' && empareja2SkipIntro,
    initialAssignment: gameType === 'EMPAREJA2' ? empareja2Assignment : null,
    initialPrizeCatalog: currentGameMeta?.prizeCatalog,
    language,
    onValidated: () => {
      setOverlayDismissed(true)
      setOverlayExiting(false)
      setStep('result')
      setNativePrizeVersion((value) => value + 1)
    },
    onAssignmentSynced: (synced) => {
      setEmpareja2Assignment(synced)
    },
  })

  const match = gameType === 'EMPAREJA2' && step === 'result' && empareja2Controller.result?.validated
    ? empareja2Controller.assignment : null
  const openingPair: Empareja2CatalogPair | null = match && matchStep === 'encounter' && !prefersReducedMotion
    ? { characters: [match.yourCharacter, match.partnerCharacter] } : null
  const ticket = match
    ? pairTicketReward(empareja2Controller, prizeEmailOnly, language === 'en', currentGameMeta?.prizeCatalog?.validation?.name)
    : null
  const scratch = ticket && matchStep !== 'result'
  const handleEmpareja2WebglStatusChange = useCallback((status: Empareja2GraphicsStatus) => {
    setEmpareja2WebglStatus(status)
    if (status === 'unavailable' || status === 'lost') {
      empareja2WebglHadFailureRef.current = true
    } else if (status === 'ready' && empareja2WebglHadFailureRef.current) {
      empareja2WebglHadFailureRef.current = false
      void empareja2Controller.recoverStatus()
    }
  }, [empareja2Controller])

  const letrasObjectiveWord =
    currentGameMeta?.letrasConfig?.objectiveWord
    ?? letrasAssignment?.play?.word
    ?? DEFAULT_LETRAS_WORD

  const letrasController = useLetrasController({
    enabled: gameType === 'LETRAS' && Boolean(currentGameMeta),
    gameId,
    objectiveWord: letrasObjectiveWord,
    playerToken: gameType === 'LETRAS' ? playerToken : null,
    initialAssignment: gameType === 'LETRAS' ? letrasAssignment : null,
    initialPrizeCatalog: currentGameMeta?.prizeCatalog,
    language,
    onValidated: () => {
      setOverlayDismissed(true)
      setOverlayExiting(false)
      setStep('result')
      setNativePrizeVersion((value) => value + 1)
    },
    onAssignmentSynced: (synced) => {
      setLetrasAssignment(synced)
    },
  })

  const runLetrasWebglRecovery = useCallback(async () => {
    setLetrasWebglResetPending(true)
    setLetrasWebglResetError(null)
    const outcome = await letrasController.handleWebglRecoveryReset()
    if (outcome.ok) {
      letrasWebglHadFailureRef.current = false
      setLetrasWebglResetPending(false)
      setLetrasWebglResetError(null)
    } else {
      letrasWebglHadFailureRef.current = true
      setLetrasWebglResetPending(false)
      setLetrasWebglResetError(outcome.errorMessage ?? t('No se pudo recuperar el juego.'))
    }
  }, [letrasController, t])

  const handleLetrasWebglStatusChange = useCallback((status: LetrasGraphicsStatus) => {
    setLetrasWebglStatus(status)
    if (status === 'unavailable' || status === 'lost') {
      letrasWebglHadFailureRef.current = true
      setLetrasWebglResetError(null)
    } else if (status === 'ready' && letrasWebglHadFailureRef.current) {
      void runLetrasWebglRecovery()
    }
  }, [runLetrasWebglRecovery])

  const impostorController = useImpostorController({
    enabled: gameType === 'IMPOSTOR' && Boolean(currentGameMeta && playerToken),
    gameId,
    playerToken: gameType === 'IMPOSTOR' ? playerToken : null,
    initialAssignment: gameType === 'IMPOSTOR' ? impostorAssignment : null,
    onRoundResult: () => {
      setOverlayDismissed(true)
      setOverlayExiting(false)
      setStep('result')
      setNativePrizeVersion((value) => value + 1)
    },
    onNextRound: () => {
      setOverlayDismissed(true)
      setOverlayExiting(false)
      setStep('play')
    },
    onPrizesSynced: (synced) => {
      setNativeAwards(synced.nativePrizes)
      setPrizeUnavailable(synced.prizeUnavailable)
      setPrizeEmailOnly(synced.prizeEmailOnly)
      setPrizeOutcome(deriveInitialPrizeOutcome(currentGameMeta, synced.nativePrizes, synced.prizeOutcome))
    },
    onAssignmentSynced: (synced) => {
      setImpostorAssignment(synced)
    },
  })

  const handleImpostorWebglStatusChange = useCallback((status: ImpostorGraphicsStatus) => {
    setImpostorWebglStatus(status)
    if (status === 'unavailable' || status === 'lost') {
      impostorWebglHadFailureRef.current = true
    } else if (status === 'ready' && impostorWebglHadFailureRef.current) {
      impostorWebglHadFailureRef.current = false
      void impostorController.retrySync()
    }
  }, [impostorController])

  useEffect(() => {
    if (gameType !== 'STACK' || step !== 'play') return
    const v = stackController.view
    if (v.phase === 'finished' && typeof v.score === 'number') {
      setStackResult({ score: v.score, rank: v.rank ?? null })
      setOverlayDismissed(true)
      setStep('result')
    } else if (v.phase === 'excluded') {
      setStackResult({ score: null, rank: null, excluded: true })
      setOverlayDismissed(true)
      setStep('result')
    } else if (v.phase === 'blocked') {
      setStackResult({ score: null, rank: null, blocked: true })
      setOverlayDismissed(true)
      setStep('result')
    }
  }, [gameType, step, stackController.view])

  const stackStagePhase: GameStagePhase =
    stackController.view.phase === 'playing'
      ? 'playing'
      : stackController.view.phase === 'starting' || stackController.view.phase === 'submitting'
      ? 'submitting'
      : stackController.view.phase === 'finished'
        || stackController.view.phase === 'excluded'
        || stackController.view.phase === 'blocked'
      ? 'finished'
      : 'ready'

  useEffect(() => {
    if (!isDistanceGame || step !== 'play') return
    const v = distanceController.view
    if (v.phase === 'finished' && typeof v.distance === 'number') {
      handleDriveFinished({
        distance: v.distance,
        rank: v.rank ?? null,
        finishReason: v.finishReason,
        interruptedRecovered: v.interruptedRecovered,
      })
    } else if (v.phase === 'expired') {
      handleDriveFinished({ distance: 0, rank: null, expired: true })
    } else if (v.phase === 'consumed_unrecoverable') {
      handleDriveFinished({ distance: 0, rank: null, unrecoverable: true })
    }
  }, [isDistanceGame, step, distanceController.view, handleDriveFinished])

  const distanceStagePhase: GameStagePhase =
    distanceController.view.phase === 'playing'
      ? 'playing'
      : distanceController.view.phase === 'starting' || distanceController.view.phase === 'submitting'
      ? 'submitting'
      : distanceController.view.phase === 'finished'
        || distanceController.view.phase === 'expired'
        || distanceController.view.phase === 'consumed_unrecoverable'
      ? 'finished'
      : 'ready'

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
    : basketAssignment
    ? {
        displayName: basketAssignment.displayName || t('Jugador'),
        profilePicUrl: basketAssignment.profilePicUrl,
      }
    : stackAssignment
    ? {
        displayName: stackAssignment.displayName || t('Jugador'),
        profilePicUrl: stackAssignment.profilePicUrl,
      }
    : driveAssignment
    ? {
        displayName: driveAssignment.displayName || t('Jugador'),
        profilePicUrl: driveAssignment.profilePicUrl,
        validationCode: driveAssignment.validationCode,
      }
    : empareja2Assignment
    ? {
        displayName: empareja2Assignment.participantName || t('Jugador'),
        profilePicUrl: empareja2Assignment.profilePicUrl,
        validationCode: empareja2Assignment.validationCode,
      }
    : letrasAssignment
    ? {
        displayName: letrasAssignment.displayName || t('Jugador'),
        validationCode: letrasAssignment.validationCode,
      }
    : impostorAssignment
    ? {
        displayName: impostorAssignment.displayName || t('Jugador'),
        profilePicUrl: impostorAssignment.profilePicUrl,
        validationCode: impostorAssignment.validationCode,
      }
    : null

  const useOverlayHost = Boolean(
    overlayModule
    && currentGameMeta
    && (step === 'join' || step === 'play' || step === 'result' || step === 'registered'),
  )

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
  }, [useOverlayHost])

  const overlayMode: OverlayMode = quizActive
    ? 'modal'
    : step === 'join' || step === 'registered'
    ? 'modal'
    : step === 'result'
    ? 'result'
    : step === 'play' && !overlayDismissed
    ? 'modal'
    : 'hidden'

  const activeStagePhase = gameType === 'RULETA'
    ? ruletaStagePhase
    : gameType === 'BASKET'
    ? basketController.stagePhase
    : gameType === 'STACK'
    ? stackStagePhase
    : isDistanceGame
    ? distanceStagePhase
    : gameType === 'EMPAREJA2'
    ? (empareja2Controller.validated
        ? 'finished'
        : empareja2Controller.submittingValidation
        ? 'submitting'
        : 'playing')
    : gameType === 'LETRAS'
    ? (letrasController.validated
        ? 'finished'
        : letrasController.submitting
        ? 'submitting'
        : 'playing')
    : gameType === 'IMPOSTOR'
    ? (impostorController.result ? 'finished' : 'playing')
    : t1merStagePhase

  const stagePhase: GameStagePhase = quizActive
    ? 'overlay_locked'
    : step === 'join' || step === 'registered'
    ? 'overlay_locked'
    : step === 'result'
    ? 'finished'
    : !overlayDismissed
    ? 'overlay_locked'
    : activeStagePhase

  const refreshPrizes = useCallback(async () => {
    const version = ++prizeRefreshVersion.current
    try {
      const meta = await publicApi.getGame(gameId)
      if (activeGameId.current !== gameId || version !== prizeRefreshVersion.current) return
      if (!meta.ok || meta.gameId !== gameId) throw new Error('Invalid game metadata')
      setGameMeta((previous) => previous?.gameId === gameId
        ? { ...previous, prizeCatalog: meta.prizeCatalog, rewardRules: meta.rewardRules,
          rewardState: meta.rewardState, autoCloseAt: meta.autoCloseAt,
          instagram: meta.instagram,
          ...(gameType === 'STACK' || isDistanceGame ? { isActive: meta.isActive, lifecycleState: meta.lifecycleState } : {}) }
        : previous)
      setPrizeRefreshFailed(false)
    } catch {
      if (activeGameId.current === gameId && version === prizeRefreshVersion.current) setPrizeRefreshFailed(true)
    }
  }, [gameId, gameType, isDistanceGame])

  useEffect(() => {
    setPrizeRefreshFailed(false)
  }, [gameId])

  useEffect(() => {
    if (!hasPrizeCatalog) return
    const usesSharedPrizeRules = sharedPrizeGame
    const refreshEvery = usesSharedPrizeRules ? (rewardState === 'closing' ? 10000 : 30000) : 30 * 60 * 1000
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
  }, [gameId, sharedPrizeGame, hasPrizeCatalog, refreshPrizes, rewardState])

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
    if (gt === 'LETRAS') {
      if (!isLetrasAssignment(assignment)) throw new Error('No se pudo recuperar tu participante.')
      savePlayerSession(gameId, token, assignment)
      setPlayerToken(token)
      setLetrasAssignment(assignment)
      const isDone = Boolean(assignment.validated || assignment.play?.phase === 'finished')
      setOverlayDismissed(isDone)
      setOverlayExiting(false)
      setStep(isDone ? 'result' : 'play')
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
    if ((gt === 'DRIVE' || gt === 'CROSS') && (!isDistanceAssignment(assignment) || assignment.gameType !== gt)) throw new Error('No se pudo recuperar tu participante.')
    if (gt === 'EMPAREJA2' && !('characterName' in assignment)) throw new Error('No se pudo recuperar tu participante.')
    if (gt === 'T1MER' && (!('displayName' in assignment) || isStackAssignment(assignment) || isBasketAssignment(assignment) || isDistanceAssignment(assignment))) {
      throw new Error('No se pudo recuperar tu participante.')
    }
    if (gt === 'IMPOSTOR' && (!('displayName' in assignment) || isStackAssignment(assignment) || isBasketAssignment(assignment) || isDistanceAssignment(assignment))) {
      throw new Error('No se pudo recuperar tu participante.')
    }
    savePlayerSession(gameId, token, assignment)
    setPlayerToken(token)
    if (gt === 'IMPOSTOR' && isImpostorAssignment(assignment)) {
      const roundView = toImpostorRoundView(assignment)
      const roundResult = toImpostorStageResult(roundView)
      setImpostorAssignment(assignment)
      setOverlayDismissed(roundResult !== null)
      setOverlayExiting(false)
      setStep(roundResult ? 'result' : 'play')
    } else if (isBasketAssignment(assignment)) {
      setBasketAssignment(assignment)
      const attempt = assignment.attempt
      if (attempt?.status === 'finished' && Number.isInteger(assignment.score) && (assignment.score ?? -1) >= 0) {
        setBasketResult({ score: assignment.score!, rank: assignment.rank ?? null, shots: [] })
        setOverlayDismissed(true)
        setOverlayExiting(false)
        setStep('result')
      } else if (attempt?.status === 'expired') {
        setBasketResult({ score: 0, rank: null, shots: [], expired: true })
        setOverlayDismissed(true)
        setOverlayExiting(false)
        setStep('result')
      } else if (attempt?.status === 'started') {
        setBasketResult(null)
        setOverlayDismissed(true)
        setOverlayExiting(false)
        setStep('play')
      } else {
        setBasketResult(null)
        setOverlayDismissed(false)
        setOverlayExiting(false)
        setStep('play')
      }
    } else if (isDistanceAssignment(assignment)) {
      setDriveAssignment(assignment)
      const attempt = assignment.attempt
      if (attempt?.status === 'finished' && Number.isInteger(assignment.score) && (assignment.score ?? -1) >= 0) {
        setDriveResult({
          distance: assignment.score!,
          rank: assignment.rank ?? null,
          finishReason: attempt.finishReason,
        })
        setOverlayDismissed(true)
        setOverlayExiting(false)
        setStep('result')
      } else if (attempt?.status === 'expired' || attempt?.status === 'excluded') {
        setDriveResult({ distance: 0, rank: null, expired: true })
        setOverlayDismissed(true)
        setOverlayExiting(false)
        setStep('result')
      } else if (attempt?.status === 'started') {
        setDriveResult(null)
        setOverlayDismissed(true)
        setOverlayExiting(false)
        setStep('play')
      } else {
        setDriveResult(null)
        setOverlayDismissed(false)
        setOverlayExiting(false)
        setStep('play')
      }
    } else if (gt !== 'EMPAREJA2' && gt !== 'T1MER' && gt !== 'STACK' && gt !== 'BASKET' && gt !== 'DRIVE' && gt !== 'CROSS') {
      setStep('registered')
    } else if (isStackAssignment(assignment)) {
      setStackAssignment(assignment)
      const attempt = assignment.attempt
      if (assignment.score != null || attempt?.status === 'finished') {
        setStackResult({
          score: assignment.score ?? 0,
          rank: assignment.rank ?? null,
        })
        setOverlayDismissed(true)
        setOverlayExiting(false)
        setStep('result')
      } else if (attempt?.status === 'excluded') {
        setStackResult({ score: null, rank: null, excluded: true })
        setOverlayDismissed(true)
        setOverlayExiting(false)
        setStep('result')
      } else if (attempt?.status === 'started') {
        setStackResult(null)
        setOverlayDismissed(true)
        setOverlayExiting(false)
        setStep('play')
      } else {
        setStackResult(null)
        setOverlayDismissed(false)
        setOverlayExiting(false)
        setStep('play')
      }
    } else if (gt === 'T1MER' && 'displayName' in assignment && !isStackAssignment(assignment) && !isBasketAssignment(assignment) && !isDistanceAssignment(assignment)) {
      const result = t1merResultFromAssignment(assignment)
      setT1merAssignment(assignment)
      setT1merResult(result)
      setT1merPendingAttempt(result ? { time: result.time, difference: result.difference, scoreMs: result.scoreMs } : null)
      setT1merSubmitError(null)
      setOverlayDismissed(false)
      setOverlayExiting(false)
      setT1merStagePhase(result ? 'finished' : 'overlay_locked')
      setStep(result ? 'result' : 'play')
    } else if (gt === 'EMPAREJA2' && isEmpareja2Assignment(assignment)) {
      const skipIntro = Boolean(assignment.validated) || hasStartedEmpareja2Intro(gameId, assignment.playerId)
      setEmpareja2Assignment(assignment)
      setEmpareja2SkipIntro(skipIntro)
      setMatchStep(assignment.validated ? 'result' : 'encounter')
      setOverlayDismissed(skipIntro)
      setOverlayExiting(false)
      setStep(assignment.validated ? 'result' : 'play')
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
    setStackResult(null)
    setStackPlayerPrizes(null)
    setBasketAssignment(null)
    setDriveAssignment(null)
    setDriveResult(null)
    setDriveStackPrizes(null)
    setImpostorAssignment(null)
    setImpostorWebglStatus('loading')
    setImpostorWebglRetryKey(0)
    impostorWebglHadFailureRef.current = false
    setRuletaAssignment(null)
    setRuletaResult(null)
    setRuletaSubmitError(null)
    setRuletaStagePhase('overlay_locked')
    setEmpareja2Assignment(null)
    setEmpareja2SkipIntro(false)
    setEmpareja2WebglStatus('loading')
    setEmpareja2WebglRetryKey(0)
    setEmpareja2AssetsReady(false)
    empareja2WebglHadFailureRef.current = false
    setLetrasAssignment(null)
    setLetrasWebglStatus('loading')
    setLetrasWebglRetryKey(0)
    setLetrasWebglResetPending(false)
    setLetrasWebglResetError(null)
    letrasWebglHadFailureRef.current = false
    setNativePrizeVersion(0)
    ruletaSpinInFlight.current = false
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
        const sharedPrizeGame = ['STACK', 'BASKET', 'DRIVE', 'CROSS'].includes(normalizeGameType(meta.gameType))
        const closedStack = sharedPrizeGame
          && (meta.rewardState === 'closing' || meta.rewardState === 'closed')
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
          setDriveStackPrizes(player.rewardSummary ?? null)
          setStackPlayerPrizes(player.rewardSummary ?? null)
          setNativeAwards(player.nativePrizes ?? [])
          setPrizeUnavailable(player.prizeUnavailable ?? [])
          setPrizeEmailOnly(player.prizeNotification?.play === false)
          setPrizeOutcome(deriveInitialPrizeOutcome(meta, player.nativePrizes ?? [], player.prizeOutcome))
          const t1merHasResult = gt === 'T1MER'
            && player.assignment !== null
            && 'displayName' in player.assignment
            && !isStackAssignment(player.assignment)
            && !isBasketAssignment(player.assignment)
            && !isDistanceAssignment(player.assignment)
            && t1merResultFromAssignment(player.assignment as T1merAssignment) !== null
          const ruletaHasResult = gt === 'RULETA'
            && isRuletaAssignment(player.assignment)
            && player.assignment.result !== null
          const empareja2HasResult = gt === 'EMPAREJA2'
            && isEmpareja2Assignment(player.assignment)
            && Boolean(player.assignment.validated)
          const letrasHasResult = gt === 'LETRAS'
            && isLetrasAssignment(player.assignment)
            && Boolean(player.assignment.validated || player.assignment.play?.phase === 'finished')
          const impostorHasResult = gt === 'IMPOSTOR'
            && isImpostorAssignment(player.assignment)
            && toImpostorStageResult(toImpostorRoundView(player.assignment)) !== null
          if (!meta.isActive && !['STACK', 'BASKET', 'DRIVE', 'CROSS'].includes(gt) && !t1merHasResult && !ruletaHasResult && !empareja2HasResult && !letrasHasResult && !impostorHasResult) {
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

  if (step === 'loading' || (gameMeta !== null && !currentGameMeta && step !== 'load-error' && step !== 'unsupported')) {
    return <GameLoader lang={language} label={t('Cargando...')} />
  }

  return (
    <ThemeProvider game={game ?? null} appearance={currentGameMeta?.formConfig?.appearance ?? currentGameMeta?.appearance}>
      <ProfilePhotosContext.Provider value={profilePhotoEnabled(currentGameMeta?.participantFields)}>
      {useOverlayHost && gameType === 'EMPAREJA2' && (
        <GameLoadGate
          sceneReady={empareja2AssetsReady || empareja2WebglStatus === 'unavailable' || empareja2WebglStatus === 'lost'}
          rootRef={viewportRef}
          lang={language}
          label={t('Cargando...')}
        />
      )}
      {useOverlayHost && overlayModule && currentGameMeta ? (
        <OverlayGameHost
          key={gameId}
          module={overlayModule}
          gameStyle={currentGameMeta.gameStyle}
          visualScenario={currentGameMeta.visualScenario}
          visualAssets={currentGameMeta.visualAssets}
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
              : gameType === 'BASKET'
              ? { ...basketController.stageConfig, autoStart: true }
              : gameType === 'STACK'
              ? {
                  stackConfig: stackController.view.activeConfig ?? currentGameMeta.stackConfig ?? DEFAULT_STACK_CONFIG,
                  autoStart: true,
                  canStart:
                    currentGameMeta.isActive === true
                    && rewardState === 'open'
                    && currentGameMeta.stackStartSnapshot === true
                    && currentGameMeta.stackFinishSupported === true
                    && stackController.view.phase === 'ready',
                  startLabel:
                    stackController.view.phase === 'starting'
                      ? t('Confirmando intento...')
                      : stackController.view.canRetryStart
                      ? t('Reintentar confirmación')
                      : t('EMPEZAR'),
                  retryLabel: stackController.view.canRetryFinish
                    ? t('Reintentar guardado')
                    : t('Reintentar confirmación'),
                  statusMessage:
                    stackController.view.phase === 'starting'
                      ? t('Confirmando intento...')
                      : stackController.view.phase === 'submitting'
                      ? t('Validando y guardando resultado...')
                      : stackController.view.errorMessage
                      ? t(stackController.view.errorMessage)
                      : rewardState !== 'open'
                      ? t('El juego se está cerrando o ya ha cerrado. No se admiten nuevos intentos.')
                      : (currentGameMeta.stackStartSnapshot !== true || currentGameMeta.stackFinishSupported !== true)
                      ? t('El backend necesita la actualización de Fase 3 antes de empezar. Tu intento no se ha consumido.')
                      : null,
                  warningMessage: stackController.view.storageWarning ? t(stackController.view.storageWarning) : null,
                  labels: {
                    blocksLabel: t('Bloques'),
                    pauseLabel: t('Pausar'),
                    resumeLabel: t('Reanudar'),
                    pausedLabel: t('Partida pausada'),
                    placeLabel: t('COLOCAR'),
                    placingLabel: t('Colocando...'),
                    tapHint: t('Toca para apilar'),
                    startLabel: t('EMPEZAR'),
                    retryLabel: t('Reintentar'),
                    perfectLabel: 'PERFECT!',
                    perfectSubLabel: t('Sin perder superficie'),
                    sceneAriaLabel: t('Escena 3D de bloques apilados'),
                    loadingLabel: t('Cargando escena 3D...'),
                    webglUnavailableTitle: t('Vista 3D no disponible'),
                    webglLostTitle: t('Vista 3D interrumpida'),
                    webglNoticeBody: t('Esta experiencia necesita WebGL 3D. Tu partida se mantiene pausada sin consumir un nuevo intento.'),
                    retry3dLabel: t('Reintentar 3D'),
                    readyHint: t('Toca la pantalla, pulsa COLOCAR o usa Espacio para apilar.'),
                  },
                }
              : gameType === 'CROSS'
              ? {
                  ...(isCrossConfig(crossConfig) ? crossConfig : DEFAULT_CROSS_CONFIG),
                  language,
                  onDistanceProgress: distanceController.recordDistanceProgress,
                  autoStart: true,
                  canStart: !driveAssignment?.attempt && isCrossConfig(crossConfig) && currentGameMeta.isActive === true
                    && rewardState === 'open' && distanceController.view.phase === 'ready',
                  statusMessage: !isCrossConfig(crossConfig)
                    ? t('No se ha recibido una configuración válida de CROSS.')
                    : distanceController.view.phase === 'starting' ? t('Iniciando intento...')
                    : distanceController.view.phase === 'submitting' ? t('Guardando distancia...')
                    : distanceController.view.errorMessage ?? (rewardState !== 'open' || !currentGameMeta.isActive
                      ? t('El juego se está cerrando o ya ha cerrado. No se admiten nuevos intentos.') : null),
                }
              : gameType === 'DRIVE'
              ? {
                  ...DRIVE_DEFAULT_CONFIG,
                  ...currentGameMeta.driveConfig,
                  autoStart: true,
                  onDistanceProgress: distanceController.recordDistanceProgress,
                  canStart: currentGameMeta.isActive === true && rewardState === 'open' && distanceController.view.phase === 'ready',
                  statusMessage:
                    distanceController.view.phase === 'starting'
                      ? t('Iniciando intento...')
                      : distanceController.view.phase === 'submitting'
                      ? t('Guardando distancia...')
                      : distanceController.view.errorMessage ?? null,
                  labels: {
                    distanceLabel: t('Distancia'),
                    speedLabel: t('Velocidad'),
                    muteLabel: t('Silenciar sonido'),
                    unmuteLabel: t('Activar sonido'),
                    controlsHint: t('Mantén pulsado el volante para esquivar tráfico y obras.'),
                    startLabel: t('EMPEZAR'),
                    retryLabel: t('Reintentar envío'),
                    retry3dLabel: t('Reintentar 3D'),
                    steeringGroupLabel: t('Volante de dirección'),
                    steerLeftLabel: t('Girar a la izquierda'),
                    steerRightLabel: t('Girar a la derecha'),
                  },
                }
              : gameType === 'EMPAREJA2'
              ? {
                  assignment: empareja2Controller.assignment,
                  onRevealComplete: empareja2SkipIntro ? undefined : () => {
                    if (!empareja2Assignment) return
                    markEmpareja2IntroStarted(gameId, empareja2Assignment.playerId)
                    setEmpareja2SkipIntro(true)
                  },
                  catalogPairs: empareja2Controller.catalogPairs,
                  catalogStatus: empareja2Controller.catalogStatus,
                  validationFeedback: empareja2Controller.validationFeedback,
                  submittingValidation: empareja2Controller.submittingValidation,
                  recoveringStatus: empareja2Controller.recoveringStatus,
                  webglRetryKey: empareja2WebglRetryKey,
                  hostHandlesWebglBlocker: true,
                  showValidationDock: step === 'play' && overlayDismissed && !empareja2Controller.validated,
                  onSubmitPartnerCode: (partnerCode: string) => {
                    void empareja2Controller.submitPartnerCode(partnerCode)
                  },
                  onRecoverStatus: () => {
                    void empareja2Controller.recoverStatus()
                  },
                  onWebglStatusChange: handleEmpareja2WebglStatusChange,
                  onAssetsReady: () => setEmpareja2AssetsReady(true),
                }
              : gameType === 'LETRAS'
              ? {
                  objectiveWord: letrasObjectiveWord,
                  stageColors: {
                    primaryColor: currentGameMeta.letrasConfig?.primaryColor,
                    accentColor: currentGameMeta.letrasConfig?.accentColor,
                  },
                  ownLetter: letrasController.ownLetter,
                  play: letrasController.play,
                  feedback: letrasController.feedback,
                  submitting: letrasController.submitting,
                  recovering: letrasController.recovering,
                  webglRetryKey: letrasWebglRetryKey,
                  hostHandlesWebglBlocker: true,
                  showPlayDock: step === 'play' && overlayDismissed && !letrasController.validated,
                  onSubmitCode: (code: string) => {
                    void letrasController.submitCode(code)
                  },
                  onResetWord: () => {
                    void letrasController.resetWord()
                  },
                  onRecoverStatus: () => {
                    void letrasController.recoverStatus()
                  },
                  onWebglStatusChange: handleLetrasWebglStatusChange,
                }
              : gameType === 'IMPOSTOR'
              ? {
                  roundState: impostorController.roundView,
                  refreshFailed: impostorController.refreshFailed,
                  recovering: impostorController.recovering,
                  webglRetryKey: impostorWebglRetryKey,
                  hostHandlesWebglBlocker: true,
                  onRetrySync: () => {
                    void impostorController.retrySync()
                  },
                  onWebglStatusChange: handleImpostorWebglStatusChange,
                }
              : { autoStart: true }
          }
          result={
            gameType === 'RULETA'
              ? ruletaResult
              : gameType === 'BASKET'
              ? (basketResult ?? basketController.result)
              : gameType === 'STACK'
              ? (stackResult && stackResult.score != null
                  ? { score: stackResult.score, placements: [] }
                  : null)
              : isDistanceGame
              ? (driveResult
                  ? {
                      distance: driveResult.distance,
                      finishReason: driveResult.finishReason ?? 'collision',
                      durationSeconds: 0,
                    }
                  : null)
              : gameType === 'EMPAREJA2'
              ? empareja2Controller.result
              : gameType === 'LETRAS'
              ? letrasController.result
              : gameType === 'IMPOSTOR'
              ? impostorController.result
              : t1merPendingAttempt
                ?? (t1merResult
                  ? {
                      time: t1merResult.time,
                      difference: t1merResult.difference,
                      scoreMs: Math.round(t1merResult.difference * 1000),
                    }
                  : null)
          }
          prizeOutcome={
            gameType === 'EMPAREJA2'
              ? empareja2Controller.prizeOutcome
              : gameType === 'LETRAS'
              ? letrasController.prizeOutcome
              : prizeOutcome
          }
          graphicsBlocked={
            gameType === 'EMPAREJA2' && (empareja2WebglStatus === 'unavailable' || empareja2WebglStatus === 'lost')
              ? {
                  title: t(empareja2WebglStatus === 'lost' ? 'Vista 3D interrumpida' : 'Vista 3D no disponible'),
                  message: t(empareja2WebglStatus === 'lost'
                    ? 'Se perdió el contexto gráfico 3D. Tu estado confirmado se mantiene a salvo; pulsa Reintentar 3D para continuar.'
                    : 'Esta experiencia requiere WebGL 3D para mostrar las tarjetas. Pulsa Reintentar 3D para continuar.'),
                  retryLabel: t('Reintentar 3D'),
                  onRetry: () => setEmpareja2WebglRetryKey((value) => value + 1),
                }
              : gameType === 'LETRAS'
                && (letrasWebglStatus === 'unavailable'
                  || letrasWebglStatus === 'lost'
                  || letrasWebglResetPending
                  || Boolean(letrasWebglResetError))
              ? {
                  title: t(
                    letrasWebglResetPending
                      ? 'Restaurando álbum 3D...'
                      : letrasWebglStatus === 'lost'
                      ? 'Vista 3D interrumpida'
                      : 'Vista 3D no disponible',
                  ),
                  message: letrasWebglResetError
                    ? letrasWebglResetError
                    : t(
                        letrasWebglResetPending
                          ? 'Comprobando tu progreso en el servidor antes de reanudar.'
                          : letrasWebglStatus === 'lost'
                          ? 'Se perdió el contexto gráfico 3D. Al recuperar el 3D reiniciaremos cualquier palabra incompleta; tus resultados confirmados se conservan.'
                          : 'Esta experiencia requiere WebGL 3D para mostrar el álbum de cromos. Pulsa Reintentar 3D para continuar.',
                      ),
                  retryLabel: t('Reintentar 3D'),
                  onRetry: () => {
                    if (letrasWebglStatus === 'ready' && letrasWebglResetError) {
                      void runLetrasWebglRecovery()
                    } else if (!letrasWebglResetPending) {
                      setLetrasWebglResetError(null)
                      setLetrasWebglRetryKey((value) => value + 1)
                    }
                  },
                }
              : gameType === 'IMPOSTOR' && (impostorWebglStatus === 'unavailable' || impostorWebglStatus === 'lost')
              ? {
                  title: t(impostorWebglStatus === 'lost' ? 'Vista 3D interrumpida' : 'Vista 3D no disponible'),
                  message: t(impostorWebglStatus === 'lost'
                    ? 'Se perdió el contexto gráfico 3D. Tu estado confirmado se mantiene a salvo; pulsa Reintentar 3D para continuar.'
                    : 'Esta experiencia requiere WebGL 3D para mostrar el expediente. Pulsa Reintentar 3D para continuar.'),
                  retryLabel: t('Reintentar 3D'),
                  onRetry: () => setImpostorWebglRetryKey((value) => value + 1),
                }
              : null
          }
          submissionError={
            gameType === 'RULETA'
              ? ruletaSubmitError
              : gameType === 'BASKET'
              ? basketController.submissionError
              : gameType === 'STACK'
              ? (stackController.view.phase === 'error' ? (stackController.view.errorMessage ?? null) : null)
              : isDistanceGame
              ? (distanceController.view.errorMessage ?? null)
              : gameType === 'IMPOSTOR'
              ? null
              : t1merSubmitError
          }
          onStageStart={() => {
            if (gameType === 'RULETA') {
              void handleRuletaSpin()
            } else if (gameType === 'BASKET') {
              basketController.startOrRetry()
            } else if (gameType === 'STACK') {
              void stackController.startAttempt()
            } else if (isDistanceGame) {
              void distanceController.startAttempt()
            } else if (gameType === 'IMPOSTOR') {
              // Rounds are started exclusively by the event team.
            } else {
              setT1merStagePhase('playing')
            }
          }}
          onStageComplete={(attempt) => {
            if (gameType === 'T1MER') {
              void handleT1merComplete(attempt as Omit<T1merAttemptResult, 'rank'>)
            } else if (gameType === 'RULETA') {
              void handleRuletaAnimationComplete(attempt as RuletaResult)
            } else if (gameType === 'STACK') {
              void stackController.finishAttempt(attempt as StackStageResult)
            } else if (isDistanceGame) {
              void distanceController.finishAttempt(attempt as DriveStageResult)
            }
          }}
          onRetrySubmit={
            gameType === 'RULETA'
              ? (ruletaSubmitError ? () => void handleRuletaSpin() : undefined)
              : gameType === 'BASKET'
              ? (basketController.status === 'finish-error' ? basketController.retrySubmit : undefined)
              : gameType === 'STACK'
              ? ((stackController.view.canRetryFinish || stackController.view.canRetryStart)
                  ? () => void stackController.retryAction()
                  : undefined)
              : isDistanceGame
              ? ((distanceController.view.canRetryFinish || distanceController.view.canRetryStart)
                  ? () => void distanceController.retryAction()
                  : undefined)
              : gameType === 'IMPOSTOR'
              ? (impostorController.refreshFailed ? () => void impostorController.retrySync() : undefined)
              : (t1merPendingAttempt ? () => void handleT1merComplete(t1merPendingAttempt) : undefined)
          }
          exiting={overlayExiting}
          prizePromo={
            gameType === 'EMPAREJA2' && step === 'result' ? null
            : sharedPrizeGame && currentGameMeta?.rewardRules
              ? <StackPrizePromo compact rules={currentGameMeta.rewardRules} closesAt={stackClosesAt} state={rewardState} />
              : <ParticipantPrizePromo catalog={currentGameMeta?.prizeCatalog} stickers />
          }
          overlayContent={
            openingPair && !ticket && empareja2Controller.prizesLoading
              ? <div role="status">{language === 'en' ? 'Checking prize…' : 'Comprobando premio…'}</div>
              : openingPair && (!ticket || encounterClip(openingPair))
                ? <PairEncounter pair={openingPair} english={language === 'en'} onFinish={() => setMatchStep('scratch')} />
                : <>
              {step !== 'join' && !quizActive && gameType !== 'IMPOSTOR' && currentGameMeta?.formBannerUrl && (
                <img src={currentGameMeta.formBannerUrl} alt="" className="participant-form-banner max-h-36 w-full rounded-xl object-cover" />
              )}
              {logo && !(gameType === 'EMPAREJA2' && step === 'result') && !((step === 'join' || quizActive) && gameMeta?.formLogoUrl) && (
                <img
                  src={logo}
                  alt={currentGameMeta?.formLogoUrl ? t('Logo del cliente') : game?.name}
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
              {step === 'join' && sharedPrizeGame && rewardState !== 'open' && (
                <p role="status" className="text-center text-textSub">
                  {t('El juego se está cerrando o ya ha cerrado. No se admiten nuevos intentos.')}
                </p>
              )}
              {step === 'join' && gameMeta && (!sharedPrizeGame || rewardState === 'open') && (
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
                  key={`${gameId}:${playerToken}:${match ? 'validated' : 'active'}`}
                  waitForPostGameQuiz={Boolean(match)}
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
                    <>
                      <OverlayPreplayCard
                        player={stagePlayer}
                        gameMeta={currentGameMeta}
                        showValidationCode={overlayModule.showValidationCodeInOverlay}
                        showRanking={overlayModule.showRankingInOverlay}
                        hint={overlayModule.overlayHint}
                        onPlay={handleDismissOverlay}
                      >
                        {playerToken && currentGameMeta?.raffleEntry?.mode === 'instagram'
                          && currentGameMeta.raffleEntry.followRequired && (
                          <ParticipantRaffleNotice gameId={gameId} playerToken={playerToken}
                            prize={currentGameMeta.prizeCatalog?.raffle}
                            entry={currentGameMeta.raffleEntry} username={currentGameMeta.instagram?.username} />
                        )}
                      </OverlayPreplayCard>
                    </>
                  )}
                  {step === 'result' && t1merResult && (
                    <T1merParticipantResult
                      gameId={gameId}
                      time={t1merResult.time}
                      rank={t1merResult.rank}
                      ranking={currentGameMeta?.ranking} provisional={currentGameMeta?.provisional}
                      prizeCatalog={currentGameMeta?.prizeCatalog}
                      showPrizePromo={false}
                    />
                  )}
                  {step === 'result' && gameType === 'RULETA' && ruletaResult && (
                    <RuletaParticipantResult result={ruletaResult} prizeOutcome={prizeOutcome} />
                  )}
                  {ticket && <ScratchCard english={language === 'en'} {...ticket}
                    opening={openingPair ? {
                      pair: openingPair,
                      onFinish: () => setMatchStep('scratch'),
                    } : undefined}
                    revealed={!scratch} onReveal={() => setMatchStep('result')} />}
                  {!scratch && step === 'result' && gameType === 'EMPAREJA2' && empareja2Controller.result && (
                    <Empareja2ParticipantResult
                      result={empareja2Controller.result}
                      prizeOutcome={empareja2Controller.prizeOutcome}
                      prizes={ticket?.token
                        ? empareja2Controller.prizes.filter(p => p.kind !== 'validation' || p.token !== ticket.token)
                        : empareja2Controller.prizes}
                      prizeCatalog={empareja2Controller.prizeCatalog ?? currentGameMeta?.prizeCatalog}
                      loading={empareja2Controller.prizesLoading}
                      loadError={empareja2Controller.prizesError}
                      onRetryRefresh={() => void empareja2Controller.recoverStatus()}
                    />
                  )}
                  {step === 'result' && gameType === 'LETRAS' && letrasController.result && (
                    <LetrasParticipantResult
                      result={letrasController.result}
                      prizeOutcome={letrasController.prizeOutcome}
                      prizes={letrasController.prizes}
                      prizeCatalog={letrasController.prizeCatalog ?? currentGameMeta?.prizeCatalog}
                      loading={letrasController.prizesLoading}
                      loadError={letrasController.prizesError}
                      onRetryRefresh={() => void letrasController.recoverStatus()}
                    />
                  )}
                  {step === 'result' && gameType === 'IMPOSTOR' && impostorController.result && (
                    <ImpostorParticipantResult
                      result={impostorController.result}
                      prizeOutcome={prizeOutcome}
                      eventClosed={currentGameMeta?.isActive === false}
                    />
                  )}
                  {step === 'result' && gameType === 'BASKET' && (basketResult ?? basketController.result) && (
                    <BasketParticipantResult
                      displayName={basketAssignment?.displayName || t('Jugador')}
                      profilePicUrl={basketAssignment?.profilePicUrl}
                      score={(basketResult ?? basketController.result)!.score}
                      rank={(basketResult ?? basketController.result)!.rank}
                      ranking={currentGameMeta?.ranking} provisional={currentGameMeta?.provisional}
                      expired={(basketResult ?? basketController.result)!.expired}
                    />
                  )}
                  {step === 'result' && gameType === 'BASKET' && currentGameMeta?.rewardRules && playerToken && (
                    <StackResultPrizes gameId={gameId} gameType="BASKET" playerToken={playerToken}
                      initialEmailOnly={prizeEmailOnly} onOutcomeChange={setPrizeOutcome} />
                  )}
                  {step === 'result' && gameType === 'STACK' && stackResult && (
                    <StackParticipantResult
                      displayName={stackAssignment?.displayName || t('Jugador')}
                      profilePicUrl={stackAssignment?.profilePicUrl}
                      score={stackResult.score}
                      rank={stackResult.rank}
                      ranking={currentGameMeta?.ranking} provisional={currentGameMeta?.provisional}
                      excluded={stackResult.excluded}
                      blocked={stackResult.blocked}
                      submitting={stackController.view.phase === 'submitting'}
                      errorMessage={stackController.view.errorMessage}
                      storageWarning={stackController.view.storageWarning}
                      canRetryFinish={stackController.view.canRetryFinish}
                      onRetryFinish={() => void stackController.retryAction()}
                    />
                  )}
                  {gameType === 'STACK' && step === 'result' && stackResult?.score != null && currentGameMeta?.kivlyReward && playerToken && (
                    <KivlyRewardCard gameId={gameId} playerToken={playerToken} />
                  )}
                  {gameType === 'STACK' && step === 'result' && stackResult?.score != null && playerToken && (
                    <StackResultPrizes
                      gameId={gameId}
                      playerToken={playerToken}
                      prizeCatalog={currentGameMeta?.prizeCatalog}
                      initialStackPrizes={stackPlayerPrizes}
                      initialEmailOnly={prizeEmailOnly}
                      onStackPrizesChange={setStackPlayerPrizes}
                      onOutcomeChange={setPrizeOutcome}
                    />
                  )}
                  {step === 'result' && isDistanceGame && driveResult && (
                    <DriveParticipantResult
                      displayName={driveAssignment?.displayName || t('Jugador')}
                      profilePicUrl={driveAssignment?.profilePicUrl}
                      distance={driveResult.distance}
                      rank={driveResult.rank}
                      ranking={currentGameMeta?.ranking} provisional={currentGameMeta?.provisional}
                      finishReason={driveResult.finishReason}
                      interruptedRecovered={driveResult.interruptedRecovered}
                      expired={driveResult.expired}
                      unrecoverable={driveResult.unrecoverable}
                    />
                  )}
                  {gameType === 'CROSS' && step === 'result' && playerToken && driveAssignment && (
                    <CrossPrizePanel gameId={gameId} playerId={driveAssignment.playerId}
                      playerToken={playerToken} onOutcomeChange={setPrizeOutcome} />
                  )}
                  {gameType === 'DRIVE' && step === 'result' && driveStackPrizes && playerToken && (
                    <>
                      <StackWallet url={driveStackPrizes.walletUrl} expected={driveStackPrizes.walletExpected} />
                      <StackAwardList
                        data={driveStackPrizes}
                        gameId={gameId}
                        playerToken={playerToken}
                        emailOnly={prizeEmailOnly}
                        onRefresh={() => {
                          if (!playerToken) return
                          void publicApi.getPlayer(playerToken, gameId).then((player) => {
                            if (activeGameId.current !== gameId || !player.ok || player.gameId !== gameId) return
                            setDriveStackPrizes(player.rewardSummary ?? null)
                            setPrizeEmailOnly(player.prizeNotification?.play === false)
                            setPrizeOutcome(deriveInitialPrizeOutcome(currentGameMeta, player.nativePrizes ?? [], player.prizeOutcome))
                          }).catch(() => {})
                        }}
                      />
                    </>
                  )}
                  {!scratch && playerToken && gameType !== 'CROSS' && (!sharedPrizeGame || (!(isDistanceGame ? driveStackPrizes : gameType === 'STACK' ? stackPlayerPrizes : currentGameMeta?.rewardRules) && (!currentGameMeta?.lifecycleState || nativeAwards.length > 0 || step === 'result'))) && (
                    <NativePrizeClaims
                      key={`${gameId}:${playerToken}:${nativePrizeVersion}`}
                      gameId={gameId}
                      playerToken={playerToken}
                      ticketAwardId={ticket?.ticketAwardId}
                      initialAwards={match ? empareja2Controller.nativePrizes : nativeAwards}
                      initialUnavailable={match ? empareja2Controller.prizeUnavailable : prizeUnavailable}
                      initialEmailOnly={match && empareja2Controller.prizeNotification
                        ? !empareja2Controller.prizeNotification.play : prizeEmailOnly}
                      refreshOnMount={nativePrizeVersion > 0}
                      onOutcomeChange={setPrizeOutcome}
                      onDelivered={handlePrizeDelivered}
                    />
                  )}
                  {!scratch && (step === 'result' || hasCollectedPrize) && playerToken && currentGameMeta?.raffleEntry && (
                    <ParticipantRaffleNotice gameId={gameId} playerToken={playerToken} entry={currentGameMeta.raffleEntry} prize={currentGameMeta.prizeCatalog?.raffle} username={currentGameMeta.instagram?.username} />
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
          {sharedPrizeGame && gameMeta?.rewardRules
            ? <StackPrizePromo rules={gameMeta.rewardRules} closesAt={stackClosesAt} state={rewardState} />
            : <ParticipantPrizePromo catalog={currentGameMeta?.prizeCatalog} stickers />}
          <div className="relative w-full">
        <div className="play-card card relative w-full">
          {step !== 'join' && !quizActive && currentGameMeta?.formBannerUrl && (
            <img src={currentGameMeta.formBannerUrl} alt="" className="max-h-44 w-full rounded-xl object-cover" />
          )}
          {logo && !((step === 'join' || quizActive) && (gameMeta?.formLogoUrl || gameMeta?.formBannerUrl)) && (
            <img
              src={logo}
              alt={currentGameMeta?.formLogoUrl || (!overlayModule && currentGameMeta?.clientLogoUrl) ? t('Logo del cliente') : game?.name}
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
          {step === 'join' && sharedPrizeGame && rewardState !== 'open' && (
            <p role="status" className="text-center text-textSub">{t('El juego se está cerrando o ya ha cerrado. No se admiten nuevos intentos.')}</p>
          )}
          {step === 'join' && gameMeta && (!sharedPrizeGame || rewardState === 'open') && (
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


          {gameType === 'STACK' && step === 'play' && stackAssignment && playerToken && (
            <StackParticipantPlay key={`${gameId}:${stackAssignment.playerId}`} gameId={gameId} playerToken={playerToken} config={gameMeta?.stackConfig} assignment={stackAssignment} startSupported={gameMeta?.stackStartSnapshot === true} finishSupported={gameMeta?.stackFinishSupported === true} prizeCatalog={currentGameMeta?.prizeCatalog} showPrizePromo={false} kivlyRewardEnabled={Boolean(gameMeta?.kivlyReward)} prizeState={rewardState} />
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
              ranking={currentGameMeta?.ranking} provisional={currentGameMeta?.provisional}
              prizeCatalog={currentGameMeta?.prizeCatalog}
              showPrizePromo={false}
            />
          )}
          {(!sharedPrizeGame || !currentGameMeta?.lifecycleState || nativeAwards.length > 0) && playerToken
            && <NativePrizeClaims key={`${gameId}:${playerToken}`} gameId={gameId} playerToken={playerToken} initialAwards={nativeAwards} initialUnavailable={prizeUnavailable} initialEmailOnly={prizeEmailOnly} onOutcomeChange={setPrizeOutcome} onDelivered={handlePrizeDelivered} />}
          {(step === 'result' || hasCollectedPrize) && playerToken && currentGameMeta?.raffleEntry && (
            <ParticipantRaffleNotice gameId={gameId} playerToken={playerToken} entry={currentGameMeta.raffleEntry} prize={currentGameMeta.prizeCatalog?.raffle} username={currentGameMeta.instagram?.username} />
          )}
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
