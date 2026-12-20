import {
  isBasketAssignment,
  isDistanceAssignment,
  isMobileAssignment,
  isStackAssignment,
  publicApi,
  type ImpostorAssignment,
  type NativePrizeAward,
  type PlayerAssignment,
  type PlayerResponse,
  type PrizeNotification,
} from '../../api/publicApi'
import type { PrizeOutcome } from '../../core/gameRuntime/contract'
import { savePlayerSession } from '../../core/participant/playerSession'
import { isRuletaAssignment } from '../ruleta/ruletaLogic'
import type { ImpostorPhase, ImpostorRoundView, ImpostorStageResult } from './impostorTypes'

const VALID_PHASES: ReadonlySet<ImpostorPhase> = new Set([
  'lobby',
  'word_round',
  'voting',
  'result',
  'finished',
])

const PHASE_ORDER: Record<ImpostorPhase, number> = {
  lobby: 0,
  word_round: 1,
  voting: 2,
  result: 3,
  finished: 4,
}

export function isImpostorAssignment(
  assignment: PlayerAssignment | null | undefined,
): assignment is ImpostorAssignment {
  if (!assignment || typeof assignment !== 'object') return false
  if (!('displayName' in assignment)) return false
  if (
    'characterId' in assignment
    || isStackAssignment(assignment)
    || isBasketAssignment(assignment)
    || isDistanceAssignment(assignment)
    || isRuletaAssignment(assignment)
    || isMobileAssignment(assignment)
  ) {
    return false
  }
  return typeof assignment.playerId === 'number'
}

export function toImpostorRoundView(assignment: ImpostorAssignment): ImpostorRoundView {
  const raw = assignment.impostor
  const validated = Boolean(assignment.validated)
  const phase: ImpostorPhase = raw && VALID_PHASES.has(raw.phase) ? raw.phase : 'lobby'
  const round = typeof raw?.round === 'number' && Number.isFinite(raw.round) && raw.round >= 0
    ? Math.floor(raw.round)
    : 0
  const inRound = Boolean(validated && raw?.inRound)
  const role = inRound && (raw?.role === 'impostor' || raw?.role === 'crew') ? raw.role : null
  // Never expose a word to the impostor or to players outside an active round
  const word = inRound && role === 'crew' && typeof raw?.word === 'string' && raw.word.trim().length > 0
    ? raw.word
    : null
  const currentTurn = inRound && phase === 'word_round' && raw?.currentTurn
    && typeof raw.currentTurn.name === 'string'
    ? { isMine: Boolean(raw.currentTurn.isMine), name: raw.currentTurn.name }
    : null
  const winner = (phase === 'result' || phase === 'finished')
    && (raw?.winner === 'impostor' || raw?.winner === 'crew')
    ? raw.winner
    : null
  const won = winner !== null && inRound && typeof raw?.won === 'boolean' ? raw.won : null

  return {
    validated,
    phase,
    round,
    inRound,
    role,
    word,
    currentTurn,
    winner,
    won,
  }
}

export function toImpostorStageResult(view: ImpostorRoundView | null): ImpostorStageResult | null {
  if (!view || !view.validated || !view.inRound) return null
  if (view.phase !== 'result' && view.phase !== 'finished') return null
  if (!view.winner) return null
  return {
    round: view.round,
    inRound: view.inRound,
    role: view.role,
    winner: view.winner,
    won: view.won,
  }
}

/**
 * Guards against stale out-of-order responses rolling back a newer confirmed round.
 * A reset back to lobby with round 0 is allowed if the operator resets the room.
 */
export function shouldAcceptImpostorSync(
  current: ImpostorRoundView | null,
  incoming: ImpostorRoundView,
): boolean {
  if (!current) return true
  if (incoming.round === 0 && incoming.phase === 'lobby') return true
  if (incoming.round < current.round) return false
  if (incoming.round === current.round && current.validated && !incoming.validated) return false
  if (
    incoming.round === current.round
    && current.round > 0
    && PHASE_ORDER[incoming.phase] < PHASE_ORDER[current.phase]
  ) {
    return false
  }
  return true
}

export interface ImpostorRefreshOutcome {
  assignment: ImpostorAssignment
  roundView: ImpostorRoundView
  stageResult: ImpostorStageResult | null
  nativePrizes: NativePrizeAward[]
  prizeUnavailable: NonNullable<PlayerResponse['prizeUnavailable']>
  prizeNotification?: PrizeNotification
  prizeOutcome?: PrizeOutcome
}

/**
 * Platform adapter for IMPOSTOR synchronization.
 * Owns publicApi and playerSession access so the visual Stage stays isolated from CRM/API details.
 */
export async function refreshImpostorPlayerState({
  gameId,
  playerToken,
}: {
  gameId: string
  playerToken: string
}): Promise<ImpostorRefreshOutcome> {
  const player = await publicApi.getPlayer(playerToken, gameId)
  if (!player.ok || player.gameId !== gameId || !isImpostorAssignment(player.assignment)) {
    throw new Error('Invalid IMPOSTOR player state')
  }
  const assignment = player.assignment
  // Persist standard session envelope without extra word/role/open-state storage keys
  savePlayerSession(gameId, player.playerToken || playerToken, assignment)
  const roundView = toImpostorRoundView(assignment)
  return {
    assignment,
    roundView,
    stageResult: toImpostorStageResult(roundView),
    nativePrizes: player.nativePrizes ?? [],
    prizeUnavailable: player.prizeUnavailable ?? [],
    prizeNotification: player.prizeNotification,
    prizeOutcome: player.prizeOutcome,
  }
}
