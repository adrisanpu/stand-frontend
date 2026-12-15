import {
  advanceMatchToNextRound,
  applyAiMatchOutcome,
  applyPvpMatchEconomy,
  createMatchRecord,
  createNewPlayerRecord,
  DUEL3_CONFIG,
  resolveMatchRound,
  sanitizeMatchForPlayer,
  sortLeaderboard,
  toPlayerBrief,
} from './duel3Engine'
import type {
  DuelFeedItem,
  DuelMatchRecord,
  DuelPlayerRecord,
  DuelRoomSnapshot,
  RpsMove,
} from './duel3Types'

const PROFILE_ID_KEY = 'duel3_player_id_v1'
const PROFILE_ALIAS_KEY = 'duel3_player_alias_v1'
const FALLBACK_STORE_KEY = 'duel3_fallback_room_v1'
const CHANNEL_NAME = 'duel3-room-sync-v1'

interface FallbackDb {
  players: Record<string, DuelPlayerRecord>
  matches: Record<string, DuelMatchRecord>
  playerMatch: Record<string, string>
  queue: string[]
  feed: DuelFeedItem[]
}

function readLocalStore<T>(key: string): T | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function writeLocalStore(key: string, value: unknown): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Ignore storage limits
  }
}

function broadcastUpdate(): void {
  if (typeof window === 'undefined') return
  try {
    if ('BroadcastChannel' in window) {
      const ch = new BroadcastChannel(CHANNEL_NAME)
      ch.postMessage({ at: Date.now() })
      ch.close()
    }
  } catch {
    // Ignore
  }
}

function getFallbackDb(): FallbackDb {
  return (
    readLocalStore<FallbackDb>(FALLBACK_STORE_KEY) ?? {
      players: {},
      matches: {},
      playerMatch: {},
      queue: [],
      feed: [],
    }
  )
}

function saveFallbackDb(db: FallbackDb): void {
  writeLocalStore(FALLBACK_STORE_KEY, db)
  broadcastUpdate()
}

function buildFallbackLeaderboard(db: FallbackDb): DuelPlayerRecord[] {
  return sortLeaderboard(Object.values(db.players)).map((p) => {
    const matchId = db.playerMatch[p.playerId]
    const m = matchId ? db.matches[matchId] : null
    return {
      ...p,
      inMatch: Boolean(m && m.status !== 'finished'),
    }
  })
}

function buildFallbackSnapshot(db: FallbackDb, playerId: string): DuelRoomSnapshot | null {
  const me = db.players[playerId]
  if (!me) return null
  const matchId = db.playerMatch[playerId]
  const match = matchId ? db.matches[matchId] ?? null : null
  return {
    me,
    activeMatch: match ? sanitizeMatchForPlayer(match, playerId) : null,
    inQueue: db.queue.includes(playerId),
    queueCount: db.queue.length,
    leaderboard: buildFallbackLeaderboard(db),
    recentFeed: db.feed.slice(0, 12),
    serverNow: Date.now(),
  }
}

export function getOrCreateLocalIdentity(): { playerId: string; alias: string } {
  if (typeof window === 'undefined') {
    return { playerId: 'p_ssr', alias: 'Jugador' }
  }
  let playerId = ''
  let alias = ''
  try {
    playerId = window.localStorage.getItem(PROFILE_ID_KEY) ?? ''
    alias = window.localStorage.getItem(PROFILE_ALIAS_KEY) ?? ''
  } catch {
    // Ignore
  }
  if (!playerId) {
    playerId = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
    try {
      window.localStorage.setItem(PROFILE_ID_KEY, playerId)
    } catch {
      // Ignore
    }
  }
  if (!alias) {
    alias = `Jugador ${playerId.slice(-3).toUpperCase()}`
    try {
      window.localStorage.setItem(PROFILE_ALIAS_KEY, alias)
    } catch {
      // Ignore
    }
  }
  return { playerId, alias }
}

export function saveLocalAlias(alias: string): string {
  const clean = alias.trim().slice(0, 24) || 'Jugador'
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PROFILE_ALIAS_KEY, clean)
    } catch {
      // Ignore
    }
  }
  return clean
}

export interface RoomPublicOverview {
  leaderboard: DuelPlayerRecord[]
  queueCount: number
  recentFeed: DuelFeedItem[]
  activeMatchesCount: number
  serverNow: number
}

async function apiRequest<T>(
  path: string,
  init?: RequestInit,
): Promise<{ ok: true; data: T } | { ok: false; unavailable: boolean; message: string }> {
  if (typeof fetch === 'undefined') {
    return { ok: false, unavailable: true, message: 'fetch unavailable' }
  }
  try {
    const resp = await fetch(`/__duel3_api${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    })
    const ct = resp.headers.get('content-type') ?? ''
    if (!ct.includes('application/json')) {
      return { ok: false, unavailable: true, message: 'Non-JSON response' }
    }
    const json = (await resp.json()) as { ok?: boolean; message?: string; error?: string } & T
    if (!resp.ok || json.ok === false) {
      if (resp.status === 404 && json.error === 'unknown_route') {
        return { ok: false, unavailable: true, message: 'Middleware unavailable' }
      }
      return {
        ok: false,
        unavailable: false,
        message: json.message ?? json.error ?? 'Error de conexión',
      }
    }
    return { ok: true, data: json }
  } catch {
    return { ok: false, unavailable: true, message: 'Network unavailable' }
  }
}

export async function registerPlayer(
  playerId: string,
  alias: string,
): Promise<DuelRoomSnapshot> {
  const res = await apiRequest<{ snapshot: DuelRoomSnapshot }>('/register', {
    method: 'POST',
    body: JSON.stringify({ playerId, alias }),
  })
  if (res.ok) return res.data.snapshot

  // Local fallback
  const db = getFallbackDb()
  const now = Date.now()
  if (!db.players[playerId]) {
    const used = new Set(Object.values(db.players).map((p) => p.code4))
    let code4 = String(1000 + Math.floor(Math.random() * 9000))
    while (used.has(code4)) {
      code4 = String(1000 + Math.floor(Math.random() * 9000))
    }
    db.players[playerId] = createNewPlayerRecord(playerId, alias, code4, now)
  } else {
    db.players[playerId] = { ...db.players[playerId], alias, updatedAt: now }
  }
  saveFallbackDb(db)
  return buildFallbackSnapshot(db, playerId)!
}

export async function fetchPlayerState(playerId: string): Promise<DuelRoomSnapshot | null> {
  const res = await apiRequest<{ snapshot: DuelRoomSnapshot }>(
    `/state?playerId=${encodeURIComponent(playerId)}`,
    { method: 'GET' },
  )
  if (res.ok) return res.data.snapshot
  if (!res.unavailable) return null

  const db = getFallbackDb()
  return buildFallbackSnapshot(db, playerId)
}

export async function challengeByCode(
  playerId: string,
  targetCode: string,
): Promise<{ ok: true; snapshot: DuelRoomSnapshot } | { ok: false; message: string }> {
  const cleanCode = targetCode.replace(/\D/g, '').slice(0, 4)
  if (cleanCode.length !== 4) {
    return { ok: false, message: 'Introduce un código válido de 4 cifras.' }
  }
  const res = await apiRequest<{ snapshot: DuelRoomSnapshot }>('/challenge', {
    method: 'POST',
    body: JSON.stringify({ playerId, targetCode: cleanCode }),
  })
  if (res.ok) return { ok: true, snapshot: res.data.snapshot }
  if (!res.unavailable) return { ok: false, message: res.message }

  // Fallback across browser tabs
  const db = getFallbackDb()
  const me = db.players[playerId]
  const rival = Object.values(db.players).find(
    (p) => p.code4 === cleanCode && p.playerId !== playerId,
  )
  if (!me || !rival) {
    return { ok: false, message: 'No hay ningún jugador activo con ese código.' }
  }
  if (me.lives <= 0) {
    return { ok: false, message: 'Te has quedado sin vidas. Gana a la Máquina o espera 30 s.' }
  }
  if (rival.lives <= 0) {
    return { ok: false, message: `${rival.alias} está recargando vidas.` }
  }
  const now = Date.now()
  const matchId = `m_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`
  const match = createMatchRecord(matchId, 'pvp', toPlayerBrief(me), toPlayerBrief(rival), now)
  db.matches[matchId] = match
  db.playerMatch[me.playerId] = matchId
  db.playerMatch[rival.playerId] = matchId
  db.queue = db.queue.filter((id) => id !== me.playerId && id !== rival.playerId)
  saveFallbackDb(db)
  return { ok: true, snapshot: buildFallbackSnapshot(db, playerId)! }
}

export async function toggleMatchQueue(
  playerId: string,
  join: boolean,
): Promise<{ ok: true; snapshot: DuelRoomSnapshot } | { ok: false; message: string }> {
  const res = await apiRequest<{ snapshot: DuelRoomSnapshot }>('/queue', {
    method: 'POST',
    body: JSON.stringify({ playerId, join }),
  })
  if (res.ok) return { ok: true, snapshot: res.data.snapshot }
  if (!res.unavailable) return { ok: false, message: res.message }

  const db = getFallbackDb()
  const me = db.players[playerId]
  if (!me) return { ok: false, message: 'Jugador no registrado.' }
  if (!join) {
    db.queue = db.queue.filter((id) => id !== playerId)
    saveFallbackDb(db)
    return { ok: true, snapshot: buildFallbackSnapshot(db, playerId)! }
  }
  const waitingId = db.queue.find((id) => id !== playerId && db.players[id]?.lives > 0)
  if (waitingId) {
    const rival = db.players[waitingId]
    const now = Date.now()
    const matchId = `m_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`
    db.matches[matchId] = createMatchRecord(
      matchId,
      'pvp',
      toPlayerBrief(rival),
      toPlayerBrief(me),
      now,
    )
    db.playerMatch[rival.playerId] = matchId
    db.playerMatch[me.playerId] = matchId
    db.queue = db.queue.filter((id) => id !== rival.playerId && id !== me.playerId)
  } else if (!db.queue.includes(playerId)) {
    db.queue.push(playerId)
  }
  saveFallbackDb(db)
  return { ok: true, snapshot: buildFallbackSnapshot(db, playerId)! }
}

export async function submitPvpMove(
  playerId: string,
  matchId: string,
  move: RpsMove,
): Promise<DuelRoomSnapshot | null> {
  const res = await apiRequest<{ snapshot: DuelRoomSnapshot }>('/move', {
    method: 'POST',
    body: JSON.stringify({ playerId, matchId, move }),
  })
  if (res.ok) return res.data.snapshot
  if (!res.unavailable) return null

  const db = getFallbackDb()
  const match = db.matches[matchId]
  if (!match || match.status !== 'choosing') return buildFallbackSnapshot(db, playerId)
  const now = Date.now()
  if (match.p1.playerId === playerId && !match.p1Confirmed) {
    match.p1Move = move
    match.p1Confirmed = true
  } else if (match.p2.playerId === playerId && !match.p2Confirmed) {
    match.p2Move = move
    match.p2Confirmed = true
  }
  if (match.p1Confirmed && match.p2Confirmed) {
    const { match: resolved, matchFinished } = resolveMatchRound(match, now)
    if (matchFinished && resolved.winnerId && resolved.loserId) {
      const econ = applyPvpMatchEconomy(
        db.players[resolved.winnerId],
        db.players[resolved.loserId],
        now,
      )
      db.players[econ.winner.playerId] = econ.winner
      db.players[econ.loser.playerId] = econ.loser
      resolved.pointsAwarded = econ.pointsAwarded
      resolved.pointsStolen = econ.pointsStolen
      db.feed.unshift({
        id: `feed_${resolved.matchId}`,
        mode: resolved.mode,
        winnerAlias: econ.winner.alias,
        loserAlias: econ.loser.alias,
        winnerScore:
          resolved.winnerId === resolved.p1.playerId ? resolved.p1Score : resolved.p2Score,
        loserScore:
          resolved.winnerId === resolved.p1.playerId ? resolved.p2Score : resolved.p1Score,
        pointsAwarded: econ.pointsAwarded,
        pointsStolen: econ.pointsStolen,
        at: now,
      })
    }
    db.matches[matchId] = resolved
  }
  saveFallbackDb(db)
  return buildFallbackSnapshot(db, playerId)
}

export async function acknowledgeRoundClash(
  playerId: string,
  matchId: string,
): Promise<DuelRoomSnapshot | null> {
  const res = await apiRequest<{ snapshot: DuelRoomSnapshot }>('/next-round', {
    method: 'POST',
    body: JSON.stringify({ playerId, matchId }),
  })
  if (res.ok) return res.data.snapshot
  if (!res.unavailable) return null

  const db = getFallbackDb()
  const match = db.matches[matchId]
  if (match && match.status === 'clash') {
    const now = Date.now()
    if (match.p1.playerId === playerId) match.p1ReadyNext = true
    if (match.p2.playerId === playerId) match.p2ReadyNext = true
    const elapsed = match.lastRound ? now - match.lastRound.resolvedAt : 0
    if ((match.p1ReadyNext && match.p2ReadyNext) || elapsed >= DUEL3_CONFIG.clashDurationMs) {
      db.matches[matchId] = advanceMatchToNextRound(match, now)
      saveFallbackDb(db)
    }
  }
  return buildFallbackSnapshot(db, playerId)
}

export async function leaveCurrentMatch(playerId: string): Promise<DuelRoomSnapshot | null> {
  const res = await apiRequest<{ snapshot: DuelRoomSnapshot }>('/leave', {
    method: 'POST',
    body: JSON.stringify({ playerId }),
  })
  if (res.ok) return res.data.snapshot
  if (!res.unavailable) return null

  const db = getFallbackDb()
  delete db.playerMatch[playerId]
  saveFallbackDb(db)
  return buildFallbackSnapshot(db, playerId)
}

export async function reportAiResult(
  playerId: string,
  didWin: boolean,
  playerScore: number,
  aiScore: number,
): Promise<DuelRoomSnapshot | null> {
  const res = await apiRequest<{ snapshot: DuelRoomSnapshot }>('/ai-result', {
    method: 'POST',
    body: JSON.stringify({ playerId, didWin, playerScore, aiScore }),
  })
  if (res.ok) return res.data.snapshot
  if (!res.unavailable) return null

  const db = getFallbackDb()
  if (db.players[playerId]) {
    db.players[playerId] = applyAiMatchOutcome(db.players[playerId], didWin, Date.now())
    saveFallbackDb(db)
  }
  return buildFallbackSnapshot(db, playerId)
}

export async function requestLifeRecharge(playerId: string): Promise<DuelRoomSnapshot | null> {
  const res = await apiRequest<{ snapshot: DuelRoomSnapshot }>('/recharge', {
    method: 'POST',
    body: JSON.stringify({ playerId }),
  })
  if (res.ok) return res.data.snapshot
  if (!res.unavailable) return null

  const db = getFallbackDb()
  const me = db.players[playerId]
  if (me && (!me.rechargeAt || Date.now() >= me.rechargeAt)) {
    db.players[playerId] = { ...me, lives: me.maxLives, rechargeAt: null, updatedAt: Date.now() }
    saveFallbackDb(db)
  }
  return buildFallbackSnapshot(db, playerId)
}

export async function fetchRoomOverview(): Promise<RoomPublicOverview> {
  const res = await apiRequest<RoomPublicOverview>('/room', { method: 'GET' })
  if (res.ok) return res.data

  const db = getFallbackDb()
  return {
    leaderboard: buildFallbackLeaderboard(db),
    queueCount: db.queue.length,
    recentFeed: db.feed.slice(0, 15),
    activeMatchesCount: Object.values(db.matches).filter((m) => m.status !== 'finished').length,
    serverNow: Date.now(),
  }
}

export async function startTopTwoFinal(): Promise<
  { ok: true; p1: string; p2: string } | { ok: false; message: string }
> {
  const res = await apiRequest<{ p1: string; p2: string }>('/start-final', {
    method: 'POST',
    body: JSON.stringify({}),
  })
  if (res.ok) return { ok: true, p1: res.data.p1, p2: res.data.p2 }
  return { ok: false, message: res.message }
}
