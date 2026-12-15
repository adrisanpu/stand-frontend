import type {
  DuelMatchRecord,
  DuelPlayerBrief,
  DuelPlayerRecord,
  MatchMode,
  RoundWinner,
  RpsMove,
  SanitizedDuelMatch,
} from './duel3Types'

export const DUEL3_CONFIG = {
  initialLives: 3,
  maxLives: 3,
  initialPoints: 0,
  bestOf: 3,
  targetWins: 2,
  humanWinBasePoints: 25,
  stealRatio: 0.3,
  aiWinPoints: 10,
  rechargeCooldownMs: 30_000,
  clashDurationMs: 3_300,
} as const

export const MOVE_LABELS: Record<RpsMove, string> = {
  rock: 'Piedra',
  paper: 'Papel',
  scissors: 'Tijera',
}

/**
 * Official Rock-Paper-Scissors rules:
 * - rock beats scissors
 * - paper beats rock
 * - scissors beats paper
 */
export function resolveRpsRound(p1Move: RpsMove, p2Move: RpsMove): RoundWinner {
  if (p1Move === p2Move) return 'tie'
  if (
    (p1Move === 'rock' && p2Move === 'scissors') ||
    (p1Move === 'paper' && p2Move === 'rock') ||
    (p1Move === 'scissors' && p2Move === 'paper')
  ) {
    return 'p1'
  }
  return 'p2'
}

export function computeStealTransfer(loserPoints: number): number {
  const safe = Math.max(0, Math.floor(loserPoints))
  return Math.round(safe * DUEL3_CONFIG.stealRatio)
}

export function toPlayerBrief(player: DuelPlayerRecord): DuelPlayerBrief {
  return {
    playerId: player.playerId,
    alias: player.alias,
    code4: player.code4,
    points: player.points,
    lives: player.lives,
  }
}

export function createNewPlayerRecord(
  playerId: string,
  alias: string,
  code4: string,
  now = Date.now(),
): DuelPlayerRecord {
  return {
    playerId,
    alias: alias.trim() || 'Jugador',
    code4,
    points: DUEL3_CONFIG.initialPoints,
    lives: DUEL3_CONFIG.initialLives,
    maxLives: DUEL3_CONFIG.maxLives,
    streak: 0,
    bestStreak: 0,
    wins: 0,
    losses: 0,
    aiWins: 0,
    rechargeAt: null,
    updatedAt: now,
  }
}

export function createMatchRecord(
  matchId: string,
  mode: MatchMode,
  p1: DuelPlayerBrief,
  p2: DuelPlayerBrief,
  now = Date.now(),
): DuelMatchRecord {
  return {
    matchId,
    mode,
    bestOf: DUEL3_CONFIG.bestOf,
    targetWins: DUEL3_CONFIG.targetWins,
    round: 1,
    p1,
    p2,
    p1Score: 0,
    p2Score: 0,
    p1Move: null,
    p2Move: null,
    p1Confirmed: false,
    p2Confirmed: false,
    p1ReadyNext: false,
    p2ReadyNext: false,
    status: 'choosing',
    lastRound: null,
    winnerId: null,
    loserId: null,
    pointsAwarded: 0,
    pointsStolen: 0,
    updatedAt: now,
    createdAt: now,
  }
}

export interface RoundApplyOutcome {
  match: DuelMatchRecord
  matchFinished: boolean
}

/**
 * Resolves the round once both moves are locked.
 * Ties do NOT increment scores and replay the round number.
 */
export function resolveMatchRound(
  match: DuelMatchRecord,
  now = Date.now(),
): RoundApplyOutcome {
  if (!match.p1Move || !match.p2Move) {
    return { match, matchFinished: false }
  }

  const winner = resolveRpsRound(match.p1Move, match.p2Move)
  const nextP1Score = match.p1Score + (winner === 'p1' ? 1 : 0)
  const nextP2Score = match.p2Score + (winner === 'p2' ? 1 : 0)

  const reachedWin =
    nextP1Score >= match.targetWins || nextP2Score >= match.targetWins

  const winnerId = reachedWin
    ? nextP1Score >= match.targetWins
      ? match.p1.playerId
      : match.p2.playerId
    : null
  const loserId = reachedWin
    ? winnerId === match.p1.playerId
      ? match.p2.playerId
      : match.p1.playerId
    : null

  const updated: DuelMatchRecord = {
    ...match,
    p1Score: nextP1Score,
    p2Score: nextP2Score,
    p1ReadyNext: false,
    p2ReadyNext: false,
    status: reachedWin ? 'finished' : 'clash',
    lastRound: {
      roundNumber: match.round,
      p1Move: match.p1Move,
      p2Move: match.p2Move,
      winner,
      resolvedAt: now,
    },
    winnerId,
    loserId,
    updatedAt: now,
  }

  return { match: updated, matchFinished: reachedWin }
}

/**
 * Advances a 'clash' match into the next 'choosing' round (clearing previous moves).
 * Ties keep the same round number or increment display round? Best-of-3 keeps round count
 * incremented only on decisive rounds so players clearly see decisive progress, or increments each clash.
 */
export function advanceMatchToNextRound(
  match: DuelMatchRecord,
  now = Date.now(),
): DuelMatchRecord {
  if (match.status !== 'clash') return match
  const wasTie = match.lastRound?.winner === 'tie'
  return {
    ...match,
    round: wasTie ? match.round : match.round + 1,
    p1Move: null,
    p2Move: null,
    p1Confirmed: false,
    p2Confirmed: false,
    p1ReadyNext: false,
    p2ReadyNext: false,
    status: 'choosing',
    updatedAt: now,
  }
}

/**
 * Applies competitive economy to human PvP players:
 * - Winner gains +25 base pts + 30% stolen from loser's current points.
 * - Loser loses that stolen 30% and 1 life (min 0). If reaching 0 lives, starts 30s recharge timer.
 */
export function applyPvpMatchEconomy(
  winner: DuelPlayerRecord,
  loser: DuelPlayerRecord,
  now = Date.now(),
): {
  winner: DuelPlayerRecord
  loser: DuelPlayerRecord
  pointsAwarded: number
  pointsStolen: number
} {
  const stolen = computeStealTransfer(loser.points)
  const awarded = DUEL3_CONFIG.humanWinBasePoints + stolen
  const nextStreak = winner.streak + 1
  const nextLives = Math.max(0, loser.lives - 1)

  const updatedWinner: DuelPlayerRecord = {
    ...winner,
    points: winner.points + awarded,
    streak: nextStreak,
    bestStreak: Math.max(winner.bestStreak, nextStreak),
    wins: winner.wins + 1,
    updatedAt: now,
  }

  const updatedLoser: DuelPlayerRecord = {
    ...loser,
    points: Math.max(0, loser.points - stolen),
    lives: nextLives,
    streak: 0,
    losses: loser.losses + 1,
    rechargeAt:
      nextLives === 0 ? (loser.rechargeAt ?? now + DUEL3_CONFIG.rechargeCooldownMs) : null,
    updatedAt: now,
  }

  return {
    winner: updatedWinner,
    loser: updatedLoser,
    pointsAwarded: awarded,
    pointsStolen: stolen,
  }
}

/**
 * Applies AI match outcome:
 * - Winning against AI gives +10 pts (never steals) and restores full 3 lives if player was at 0 lives.
 * - Losing against AI never removes points or lives.
 */
export function applyAiMatchOutcome(
  player: DuelPlayerRecord,
  didWin: boolean,
  now = Date.now(),
): DuelPlayerRecord {
  if (!didWin) {
    return { ...player, updatedAt: now }
  }
  const restoredLives = player.lives === 0 ? player.maxLives : player.lives
  return {
    ...player,
    points: player.points + DUEL3_CONFIG.aiWinPoints,
    lives: restoredLives,
    rechargeAt: null,
    aiWins: player.aiWins + 1,
    updatedAt: now,
  }
}

export function sanitizeMatchForPlayer(
  match: DuelMatchRecord,
  playerId: string,
): SanitizedDuelMatch {
  const mySide: 'p1' | 'p2' = match.p1.playerId === playerId ? 'p1' : 'p2'
  const myMove = mySide === 'p1' ? match.p1Move : match.p2Move
  const myConfirmed = mySide === 'p1' ? match.p1Confirmed : match.p2Confirmed
  const opponentConfirmed = mySide === 'p1' ? match.p2Confirmed : match.p1Confirmed
  const myReadyNext = mySide === 'p1' ? match.p1ReadyNext : match.p2ReadyNext
  const opponentReadyNext = mySide === 'p1' ? match.p2ReadyNext : match.p1ReadyNext

  return {
    matchId: match.matchId,
    mode: match.mode,
    bestOf: match.bestOf,
    targetWins: match.targetWins,
    round: match.round,
    p1: match.p1,
    p2: match.p2,
    p1Score: match.p1Score,
    p2Score: match.p2Score,
    mySide,
    myMove,
    myConfirmed,
    opponentConfirmed,
    myReadyNext,
    opponentReadyNext,
    status: match.status,
    lastRound: match.lastRound,
    winnerId: match.winnerId,
    loserId: match.loserId,
    pointsAwarded: match.pointsAwarded,
    pointsStolen: match.pointsStolen,
    updatedAt: match.updatedAt,
  }
}

export function sortLeaderboard(players: readonly DuelPlayerRecord[]): DuelPlayerRecord[] {
  return [...players].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points
    if (b.wins !== a.wins) return b.wins - a.wins
    if (b.lives !== a.lives) return b.lives - a.lives
    return a.alias.localeCompare(b.alias, 'es')
  })
}

export function pickAiMove(
  playerHistory: readonly RpsMove[] = [],
  rng: () => number = Math.random,
): RpsMove {
  const moves: readonly RpsMove[] = ['rock', 'paper', 'scissors']
  // Slight adaptive counter-tendency (25%) mixed with fair randomness (75%)
  if (playerHistory.length >= 2 && rng() < 0.25) {
    const last = playerHistory[playerHistory.length - 1]
    if (last === 'rock') return 'paper'
    if (last === 'paper') return 'scissors'
    return 'rock'
  }
  const idx = Math.floor(rng() * moves.length) % moves.length
  return moves[idx]
}
