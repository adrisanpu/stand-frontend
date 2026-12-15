export type RpsMove = 'rock' | 'paper' | 'scissors'

export type RoundWinner = 'p1' | 'p2' | 'tie'

export type MatchMode = 'pvp' | 'ai' | 'final'

export type MatchStatus = 'choosing' | 'clash' | 'finished'

export type StagePhase =
  | 'idle'
  | 'choosing'
  | 'locked'
  | 'clash'
  | 'round_result'
  | 'match_over'

export interface DuelPlayerRecord {
  playerId: string
  alias: string
  code4: string
  points: number
  lives: number
  maxLives: number
  streak: number
  bestStreak: number
  wins: number
  losses: number
  aiWins: number
  /** Timestamp (ms) when lives can be manually recharged if lives === 0 */
  rechargeAt: number | null
  inMatch?: boolean
  updatedAt: number
}

export interface DuelPlayerBrief {
  playerId: string
  alias: string
  code4: string
  points: number
  lives: number
}

export interface DuelRoundResolution {
  roundNumber: number
  p1Move: RpsMove
  p2Move: RpsMove
  winner: RoundWinner
  resolvedAt: number
}

export interface DuelMatchRecord {
  matchId: string
  mode: MatchMode
  bestOf: number
  targetWins: number
  round: number
  p1: DuelPlayerBrief
  p2: DuelPlayerBrief
  p1Score: number
  p2Score: number
  p1Move: RpsMove | null
  p2Move: RpsMove | null
  p1Confirmed: boolean
  p2Confirmed: boolean
  /** Players that have acknowledged the latest round clash animation */
  p1ReadyNext: boolean
  p2ReadyNext: boolean
  status: MatchStatus
  lastRound: DuelRoundResolution | null
  winnerId: string | null
  loserId: string | null
  pointsAwarded: number
  pointsStolen: number
  updatedAt: number
  createdAt: number
}

/**
 * Sanitized match view sent to a participant: NEVER leaks the rival's move
 * while the current round is still in 'choosing'.
 */
export interface SanitizedDuelMatch {
  matchId: string
  mode: MatchMode
  bestOf: number
  targetWins: number
  round: number
  p1: DuelPlayerBrief
  p2: DuelPlayerBrief
  p1Score: number
  p2Score: number
  mySide: 'p1' | 'p2'
  myMove: RpsMove | null
  myConfirmed: boolean
  opponentConfirmed: boolean
  myReadyNext: boolean
  opponentReadyNext: boolean
  status: MatchStatus
  lastRound: DuelRoundResolution | null
  winnerId: string | null
  loserId: string | null
  pointsAwarded: number
  pointsStolen: number
  updatedAt: number
}

export interface DuelFeedItem {
  id: string
  mode: MatchMode
  winnerAlias: string
  loserAlias: string
  winnerScore: number
  loserScore: number
  pointsAwarded: number
  pointsStolen: number
  at: number
}

export interface DuelRoomSnapshot {
  me: DuelPlayerRecord
  activeMatch: SanitizedDuelMatch | null
  inQueue: boolean
  queueCount: number
  leaderboard: DuelPlayerRecord[]
  recentFeed: DuelFeedItem[]
  serverNow: number
}
