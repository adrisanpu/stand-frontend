import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'

type RpsMove = 'rock' | 'paper' | 'scissors'
type RoundWinner = 'p1' | 'p2' | 'tie'
type MatchMode = 'pvp' | 'ai' | 'final'

interface DuelPlayerRecord {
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
  rechargeAt: number | null
  updatedAt: number
}

interface DuelPlayerBrief {
  playerId: string
  alias: string
  code4: string
  points: number
  lives: number
}

interface DuelRoundResolution {
  roundNumber: number
  p1Move: RpsMove
  p2Move: RpsMove
  winner: RoundWinner
  resolvedAt: number
}

interface DuelMatchRecord {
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
  p1ReadyNext: boolean
  p2ReadyNext: boolean
  status: 'choosing' | 'clash' | 'finished'
  lastRound: DuelRoundResolution | null
  winnerId: string | null
  loserId: string | null
  pointsAwarded: number
  pointsStolen: number
  updatedAt: number
  createdAt: number
}

interface DuelFeedItem {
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

interface RoomStore {
  players: Map<string, DuelPlayerRecord>
  matches: Map<string, DuelMatchRecord>
  playerMatch: Map<string, string>
  queue: string[]
  feed: DuelFeedItem[]
}

const INITIAL_LIVES = 3
const MAX_LIVES = 3
const TARGET_WINS = 2
const HUMAN_BASE_PTS = 25
const STEAL_RATIO = 0.3
const AI_WIN_PTS = 10
const RECHARGE_MS = 30_000
const CLASH_MS = 3_300

function toBrief(p: DuelPlayerRecord): DuelPlayerBrief {
  return { playerId: p.playerId, alias: p.alias, code4: p.code4, points: p.points, lives: p.lives }
}

function resolveRps(a: RpsMove, b: RpsMove): RoundWinner {
  if (a === b) return 'tie'
  if (
    (a === 'rock' && b === 'scissors') ||
    (a === 'paper' && b === 'rock') ||
    (a === 'scissors' && b === 'paper')
  ) {
    return 'p1'
  }
  return 'p2'
}

function sortBoard(list: DuelPlayerRecord[]): DuelPlayerRecord[] {
  return [...list].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points
    if (b.wins !== a.wins) return b.wins - a.wins
    if (b.lives !== a.lives) return b.lives - a.lives
    return a.alias.localeCompare(b.alias, 'es')
  })
}

function generateUniqueCode(players: Map<string, DuelPlayerRecord>): string {
  const used = new Set(Array.from(players.values()).map((p) => p.code4))
  for (let i = 0; i < 200; i++) {
    const code = String(1000 + Math.floor(Math.random() * 9000))
    if (!used.has(code)) return code
  }
  return String(1000 + (players.size % 9000))
}

function isRpsMove(val: unknown): val is RpsMove {
  return val === 'rock' || val === 'paper' || val === 'scissors'
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim()
  if (!raw) return {}
  return JSON.parse(raw) as Record<string, unknown>
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(payload))
}

function getActiveMatchForPlayer(store: RoomStore, playerId: string): DuelMatchRecord | null {
  const matchId = store.playerMatch.get(playerId)
  if (!matchId) return null
  return store.matches.get(matchId) ?? null
}

function sanitizeMatch(m: DuelMatchRecord, playerId: string) {
  const mySide = m.p1.playerId === playerId ? 'p1' : 'p2'
  return {
    matchId: m.matchId,
    mode: m.mode,
    bestOf: m.bestOf,
    targetWins: m.targetWins,
    round: m.round,
    p1: m.p1,
    p2: m.p2,
    p1Score: m.p1Score,
    p2Score: m.p2Score,
    mySide,
    myMove: mySide === 'p1' ? m.p1Move : m.p2Move,
    myConfirmed: mySide === 'p1' ? m.p1Confirmed : m.p2Confirmed,
    opponentConfirmed: mySide === 'p1' ? m.p2Confirmed : m.p1Confirmed,
    myReadyNext: mySide === 'p1' ? m.p1ReadyNext : m.p2ReadyNext,
    opponentReadyNext: mySide === 'p1' ? m.p2ReadyNext : m.p1ReadyNext,
    status: m.status,
    lastRound: m.lastRound,
    winnerId: m.winnerId,
    loserId: m.loserId,
    pointsAwarded: m.pointsAwarded,
    pointsStolen: m.pointsStolen,
    updatedAt: m.updatedAt,
  }
}

function buildLeaderboardWithStatus(store: RoomStore): DuelPlayerRecord[] {
  return sortBoard(Array.from(store.players.values())).map((p) => {
    const m = getActiveMatchForPlayer(store, p.playerId)
    return {
      ...p,
      inMatch: Boolean(m && m.status !== 'finished'),
    }
  })
}

function buildSnapshot(store: RoomStore, playerId: string) {
  const me = store.players.get(playerId)
  if (!me) return null
  const match = getActiveMatchForPlayer(store, playerId)
  return {
    me,
    activeMatch: match ? sanitizeMatch(match, playerId) : null,
    inQueue: store.queue.includes(playerId),
    queueCount: store.queue.length,
    leaderboard: buildLeaderboardWithStatus(store),
    recentFeed: store.feed.slice(0, 12),
    serverNow: Date.now(),
  }
}

function pairPlayers(
  store: RoomStore,
  p1: DuelPlayerRecord,
  p2: DuelPlayerRecord,
  mode: 'pvp' | 'final',
  now: number,
): DuelMatchRecord {
  store.queue = store.queue.filter((id) => id !== p1.playerId && id !== p2.playerId)
  const matchId = `m_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`
  const match: DuelMatchRecord = {
    matchId,
    mode,
    bestOf: 3,
    targetWins: TARGET_WINS,
    round: 1,
    p1: toBrief(p1),
    p2: toBrief(p2),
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
  store.matches.set(matchId, match)
  store.playerMatch.set(p1.playerId, matchId)
  store.playerMatch.set(p2.playerId, matchId)
  return match
}

/**
 * Development-only HTTP middleware mounted on Vite (`/__duel3_api/*`)
 * so multiple phones on the same Wi-Fi can connect via QR/code and play 3D duels.
 */
export function duel3DevApiPlugin(): Plugin {
  const store: RoomStore = {
    players: new Map(),
    matches: new Map(),
    playerMatch: new Map(),
    queue: [],
    feed: [],
  }

  return {
    name: 'duel3-dev-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url ?? ''
        if (!rawUrl.startsWith('/__duel3_api/')) {
          return next()
        }

        const parsed = new URL(rawUrl, 'http://localhost')
        const route = parsed.pathname.replace('/__duel3_api', '')
        const now = Date.now()

        try {
          if (req.method === 'GET' && route === '/room') {
            return sendJson(res, 200, {
              ok: true,
              leaderboard: buildLeaderboardWithStatus(store),
              queueCount: store.queue.length,
              recentFeed: store.feed.slice(0, 15),
              activeMatchesCount: Array.from(store.matches.values()).filter(
                (m) => m.status !== 'finished',
              ).length,
              serverNow: now,
            })
          }

          if (req.method === 'GET' && route === '/state') {
            const playerId = parsed.searchParams.get('playerId') ?? ''
            const snap = buildSnapshot(store, playerId)
            if (!snap) return sendJson(res, 404, { ok: false, error: 'player_not_registered' })
            return sendJson(res, 200, { ok: true, snapshot: snap })
          }

          if (req.method !== 'POST') {
            return sendJson(res, 405, { ok: false, error: 'method_not_allowed' })
          }

          const body = await readJsonBody(req)

          if (route === '/register') {
            const playerId = String(body.playerId ?? '').trim()
            const alias = String(body.alias ?? 'Jugador').trim().slice(0, 24) || 'Jugador'
            if (!playerId) return sendJson(res, 400, { ok: false, error: 'missing_player_id' })

            let player = store.players.get(playerId)
            if (!player) {
              player = {
                playerId,
                alias,
                code4: generateUniqueCode(store.players),
                points: 0,
                lives: INITIAL_LIVES,
                maxLives: MAX_LIVES,
                streak: 0,
                bestStreak: 0,
                wins: 0,
                losses: 0,
                aiWins: 0,
                rechargeAt: null,
                updatedAt: now,
              }
              store.players.set(playerId, player)
            } else if (body.alias !== undefined) {
              player = { ...player, alias, updatedAt: now }
              store.players.set(playerId, player)
              const match = getActiveMatchForPlayer(store, playerId)
              if (match && match.status !== 'finished') {
                if (match.p1.playerId === playerId) match.p1 = toBrief(player)
                if (match.p2.playerId === playerId) match.p2 = toBrief(player)
              }
            }
            return sendJson(res, 200, { ok: true, snapshot: buildSnapshot(store, playerId) })
          }

          if (route === '/challenge') {
            const playerId = String(body.playerId ?? '')
            const targetCode = String(body.targetCode ?? '').trim()
            const mode = body.mode === 'final' ? 'final' : 'pvp'
            const me = store.players.get(playerId)
            if (!me) return sendJson(res, 404, { ok: false, error: 'player_not_found' })
            if (me.lives <= 0) {
              return sendJson(res, 409, {
                ok: false,
                error: 'no_lives',
                message: 'Te has quedado sin vidas. Gana a la Máquina o espera la recarga.',
              })
            }

            const rival = Array.from(store.players.values()).find(
              (p) => p.code4 === targetCode && p.playerId !== playerId,
            )
            if (!rival) {
              return sendJson(res, 404, {
                ok: false,
                error: 'rival_not_found',
                message: 'No hay ningún jugador activo con ese código.',
              })
            }
            if (rival.lives <= 0) {
              return sendJson(res, 409, {
                ok: false,
                error: 'rival_no_lives',
                message: `${rival.alias} está recargando vidas ahora mismo.`,
              })
            }

            const myCurrent = getActiveMatchForPlayer(store, me.playerId)
            if (myCurrent && myCurrent.status !== 'finished') {
              return sendJson(res, 409, {
                ok: false,
                error: 'already_in_match',
                message: 'Ya estás en un duelo activo.',
              })
            }
            const rivalCurrent = getActiveMatchForPlayer(store, rival.playerId)
            if (rivalCurrent && rivalCurrent.status !== 'finished') {
              return sendJson(res, 409, {
                ok: false,
                error: 'rival_busy',
                message: `${rival.alias} ya está en otro duelo.`,
              })
            }

            pairPlayers(store, me, rival, mode, now)
            return sendJson(res, 200, { ok: true, snapshot: buildSnapshot(store, playerId) })
          }

          if (route === '/queue') {
            const playerId = String(body.playerId ?? '')
            const join = Boolean(body.join)
            const me = store.players.get(playerId)
            if (!me) return sendJson(res, 404, { ok: false, error: 'player_not_found' })

            if (!join) {
              store.queue = store.queue.filter((id) => id !== playerId)
              return sendJson(res, 200, { ok: true, snapshot: buildSnapshot(store, playerId) })
            }

            if (me.lives <= 0) {
              return sendJson(res, 409, {
                ok: false,
                error: 'no_lives',
                message: 'Sin vidas disponibles. Gana contra la Máquina o espera la recarga.',
              })
            }

            const existingMatch = getActiveMatchForPlayer(store, playerId)
            if (existingMatch && existingMatch.status !== 'finished') {
              return sendJson(res, 200, { ok: true, snapshot: buildSnapshot(store, playerId) })
            }

            const waitingRivalId = store.queue.find((id) => {
              if (id === playerId) return false
              const r = store.players.get(id)
              const m = getActiveMatchForPlayer(store, id)
              return Boolean(r && r.lives > 0 && (!m || m.status === 'finished'))
            })

            if (waitingRivalId) {
              pairPlayers(store, store.players.get(waitingRivalId)!, me, 'pvp', now)
            } else if (!store.queue.includes(playerId)) {
              store.queue.push(playerId)
            }

            return sendJson(res, 200, { ok: true, snapshot: buildSnapshot(store, playerId) })
          }

          if (route === '/move') {
            const playerId = String(body.playerId ?? '')
            const matchId = String(body.matchId ?? '')
            const move = body.move
            if (!isRpsMove(move)) return sendJson(res, 400, { ok: false, error: 'invalid_move' })
            const match = store.matches.get(matchId)
            if (!match) return sendJson(res, 404, { ok: false, error: 'match_not_found' })
            if (match.status !== 'choosing') {
              return sendJson(res, 200, { ok: true, snapshot: buildSnapshot(store, playerId) })
            }

            if (match.p1.playerId === playerId && !match.p1Confirmed) {
              match.p1Move = move
              match.p1Confirmed = true
              match.updatedAt = now
            } else if (match.p2.playerId === playerId && !match.p2Confirmed) {
              match.p2Move = move
              match.p2Confirmed = true
              match.updatedAt = now
            }

            if (match.p1Confirmed && match.p2Confirmed && match.p1Move && match.p2Move) {
              const winner = resolveRps(match.p1Move, match.p2Move)
              match.p1Score += winner === 'p1' ? 1 : 0
              match.p2Score += winner === 'p2' ? 1 : 0
              match.p1ReadyNext = false
              match.p2ReadyNext = false
              match.lastRound = {
                roundNumber: match.round,
                p1Move: match.p1Move,
                p2Move: match.p2Move,
                winner,
                resolvedAt: now,
              }
              const done = match.p1Score >= match.targetWins || match.p2Score >= match.targetWins
              match.status = done ? 'finished' : 'clash'
              match.updatedAt = now

              if (done) {
                match.winnerId = match.p1Score >= match.targetWins ? match.p1.playerId : match.p2.playerId
                match.loserId = match.winnerId === match.p1.playerId ? match.p2.playerId : match.p1.playerId
                const wRec = store.players.get(match.winnerId)
                const lRec = store.players.get(match.loserId)
                if (wRec && lRec) {
                  const stolen = Math.round(Math.max(0, lRec.points) * STEAL_RATIO)
                  const awarded = HUMAN_BASE_PTS + stolen
                  const nextStreak = wRec.streak + 1
                  const nextLives = Math.max(0, lRec.lives - 1)
                  const updatedWinner: DuelPlayerRecord = {
                    ...wRec,
                    points: wRec.points + awarded,
                    streak: nextStreak,
                    bestStreak: Math.max(wRec.bestStreak, nextStreak),
                    wins: wRec.wins + 1,
                    updatedAt: now,
                  }
                  const updatedLoser: DuelPlayerRecord = {
                    ...lRec,
                    points: Math.max(0, lRec.points - stolen),
                    lives: nextLives,
                    streak: 0,
                    losses: lRec.losses + 1,
                    rechargeAt: nextLives === 0 ? (lRec.rechargeAt ?? now + RECHARGE_MS) : null,
                    updatedAt: now,
                  }
                  store.players.set(updatedWinner.playerId, updatedWinner)
                  store.players.set(updatedLoser.playerId, updatedLoser)
                  match.pointsAwarded = awarded
                  match.pointsStolen = stolen
                  match.p1 = toBrief(updatedWinner.playerId === match.p1.playerId ? updatedWinner : updatedLoser)
                  match.p2 = toBrief(updatedWinner.playerId === match.p2.playerId ? updatedWinner : updatedLoser)
                  store.feed.unshift({
                    id: `feed_${match.matchId}`,
                    mode: match.mode,
                    winnerAlias: updatedWinner.alias,
                    loserAlias: updatedLoser.alias,
                    winnerScore: match.winnerId === match.p1.playerId ? match.p1Score : match.p2Score,
                    loserScore: match.winnerId === match.p1.playerId ? match.p2Score : match.p1Score,
                    pointsAwarded: awarded,
                    pointsStolen: stolen,
                    at: now,
                  })
                  store.feed = store.feed.slice(0, 30)
                }
              }
            }

            return sendJson(res, 200, { ok: true, snapshot: buildSnapshot(store, playerId) })
          }

          if (route === '/next-round') {
            const playerId = String(body.playerId ?? '')
            const matchId = String(body.matchId ?? '')
            const match = store.matches.get(matchId)
            if (!match) return sendJson(res, 404, { ok: false, error: 'match_not_found' })

            if (match.status === 'clash') {
              if (match.p1.playerId === playerId) match.p1ReadyNext = true
              if (match.p2.playerId === playerId) match.p2ReadyNext = true
              const elapsed = match.lastRound ? now - match.lastRound.resolvedAt : 0
              if ((match.p1ReadyNext && match.p2ReadyNext) || elapsed >= CLASH_MS) {
                const wasTie = match.lastRound?.winner === 'tie'
                match.round = wasTie ? match.round : match.round + 1
                match.p1Move = null
                match.p2Move = null
                match.p1Confirmed = false
                match.p2Confirmed = false
                match.p1ReadyNext = false
                match.p2ReadyNext = false
                match.status = 'choosing'
                match.updatedAt = now
              }
            }
            return sendJson(res, 200, { ok: true, snapshot: buildSnapshot(store, playerId) })
          }

          if (route === '/leave') {
            const playerId = String(body.playerId ?? '')
            const matchId = store.playerMatch.get(playerId)
            if (matchId) {
              const match = store.matches.get(matchId)
              if (match?.status === 'finished') {
                store.playerMatch.delete(playerId)
              } else if (match) {
                store.playerMatch.delete(match.p1.playerId)
                store.playerMatch.delete(match.p2.playerId)
                store.matches.delete(matchId)
              }
            }
            return sendJson(res, 200, { ok: true, snapshot: buildSnapshot(store, playerId) })
          }

          if (route === '/ai-result') {
            const playerId = String(body.playerId ?? '')
            const didWin = Boolean(body.didWin)
            const playerScore = Number(body.playerScore ?? 0)
            const aiScore = Number(body.aiScore ?? 0)
            const me = store.players.get(playerId)
            if (!me) return sendJson(res, 404, { ok: false, error: 'player_not_found' })
            if (didWin) {
              const updated: DuelPlayerRecord = {
                ...me,
                points: me.points + AI_WIN_PTS,
                lives: me.lives === 0 ? me.maxLives : me.lives,
                rechargeAt: null,
                aiWins: me.aiWins + 1,
                updatedAt: now,
              }
              store.players.set(playerId, updated)
              store.feed.unshift({
                id: `feed_ai_${now.toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
                mode: 'ai',
                winnerAlias: updated.alias,
                loserAlias: 'La Máquina',
                winnerScore: playerScore,
                loserScore: aiScore,
                pointsAwarded: AI_WIN_PTS,
                pointsStolen: 0,
                at: now,
              })
              store.feed = store.feed.slice(0, 30)
            }
            return sendJson(res, 200, { ok: true, snapshot: buildSnapshot(store, playerId) })
          }

          if (route === '/recharge') {
            const playerId = String(body.playerId ?? '')
            const me = store.players.get(playerId)
            if (!me) return sendJson(res, 404, { ok: false, error: 'player_not_found' })
            if (me.lives > 0) {
              return sendJson(res, 200, { ok: true, snapshot: buildSnapshot(store, playerId) })
            }
            if (me.rechargeAt && now < me.rechargeAt) {
              return sendJson(res, 409, { ok: false, error: 'recharge_cooldown' })
            }
            store.players.set(playerId, {
              ...me,
              lives: me.maxLives,
              rechargeAt: null,
              updatedAt: now,
            })
            return sendJson(res, 200, { ok: true, snapshot: buildSnapshot(store, playerId) })
          }

          if (route === '/start-final') {
            const ordered = sortBoard(Array.from(store.players.values())).filter((p) => {
              const m = getActiveMatchForPlayer(store, p.playerId)
              return !m || m.status === 'finished'
            })
            if (ordered.length < 2) {
              return sendJson(res, 409, {
                ok: false,
                error: 'not_enough_players',
                message: 'Hacen falta al menos 2 jugadores libres para lanzar el Duelo Final.',
              })
            }
            const [top1, top2] = ordered
            if (top1.lives === 0) store.players.set(top1.playerId, { ...top1, lives: 1, rechargeAt: null })
            if (top2.lives === 0) store.players.set(top2.playerId, { ...top2, lives: 1, rechargeAt: null })
            const match = pairPlayers(
              store,
              store.players.get(top1.playerId)!,
              store.players.get(top2.playerId)!,
              'final',
              now,
            )
            return sendJson(res, 200, { ok: true, matchId: match.matchId, p1: top1.alias, p2: top2.alias })
          }

          return sendJson(res, 404, { ok: false, error: 'unknown_route' })
        } catch (err) {
          return sendJson(res, 500, {
            ok: false,
            error: err instanceof Error ? err.message : 'internal_error',
          })
        }
      })
    },
  }
}
