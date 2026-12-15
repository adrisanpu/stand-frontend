import { DEFAULT_CHARACTER_ID, type CharacterId } from './characterCatalog'
import {
  CONFIGURED_CHALLENGE_TEXT,
  NADA_TAUNTS,
  PRIZE_CATALOG_CONFIG,
  type PrizeCategoryId,
} from './gameConfig'

const STORAGE_KEY_DB = 'sudorin_stand_db_v1'
const STORAGE_KEY_DEVICE = 'sudorin_device_profile_v1'
const CHANNEL_NAME = 'sudorin-stand-sync-v1'

export interface LocalDeviceProfile {
  participantId: string
  alias: string
  lastCharacterId: CharacterId
  hasVisitedBefore: boolean
  localBestMeters: number
  /** Preserves an unfinished gachapon/prize screen across page reloads */
  activeRunId: string | null
  activeRunOpened: boolean
}

export interface RunClosureRecord {
  runId: string
  participantId: string
  alias: string
  characterId: CharacterId
  distanceMeters: number
  finishedAt: number
  pendingDraw: boolean
  voucherId: string | null
}

export interface PrizeVoucher {
  voucherId: string
  /** Short human-readable fallback code displayed beneath the QR */
  shortCode: string
  runId: string
  participantId: string
  category: PrizeCategoryId
  label: string
  headline: string
  instruction: string
  details: string
  accentHex: string
  redeemable: boolean
  isDemo: boolean
  createdAt: number
  redeemed: boolean
  redeemedAt: number | null
}

export interface RankingEntry {
  participantId: string
  alias: string
  characterId: CharacterId
  bestMeters: number
  achievedAt: number
}

export interface RankedLeaderboardRow extends RankingEntry {
  /** Shared rank position (ties share the exact same rank number) */
  rank: number
}

export interface StandDatabase {
  version: 1
  stock: Record<PrizeCategoryId, number | null>
  runs: Record<string, RunClosureRecord>
  vouchers: Record<string, PrizeVoucher>
  ranking: Record<string, RankingEntry>
  updatedAt: number
}

export type DrawPrizeResult =
  | { status: 'ok'; voucher: PrizeVoucher; alreadyAssigned: boolean }
  | { status: 'no_eligible'; message: string; runId: string }
  | { status: 'run_not_found'; runId: string }

export type RedeemVoucherResult =
  | { ok: true; voucher: PrizeVoucher }
  | { ok: false; reason: 'not_found' | 'not_redeemable' | 'already_redeemed'; voucher?: PrizeVoucher }

const BARCELONA_BARRIOS = [
  'Eixample',
  'Gràcia',
  'Raval',
  'Born',
  'Poblenou',
  'Sants',
  'Sarrià',
  'Gòtic',
  'Clot',
  'Diagonal',
]

function randomHex(bytes: number): string {
  const chars = 'abcdef0123456789'
  let out = ''
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint8Array(bytes)
    crypto.getRandomValues(arr)
    for (let i = 0; i < arr.length; i++) {
      out += arr[i].toString(16).padStart(2, '0')
    }
    return out
  }
  for (let i = 0; i < bytes * 2; i++) {
    out += chars[Math.floor(Math.random() * chars.length)]
  }
  return out
}

function createInitialDb(): StandDatabase {
  return {
    version: 1,
    stock: {
      descuento: PRIZE_CATALOG_CONFIG.descuento.initialStock,
      chupito: PRIZE_CATALOG_CONFIG.chupito.initialStock,
      agua: PRIZE_CATALOG_CONFIG.agua.initialStock,
      nada: PRIZE_CATALOG_CONFIG.nada.initialStock,
      reto: PRIZE_CATALOG_CONFIG.reto.initialStock,
    },
    runs: {},
    vouchers: {},
    ranking: {},
    updatedAt: Date.now(),
  }
}

function safeReadStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function safeWriteStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Ignore storage quota errors in restricted browsers
  }
}

function broadcastDbUpdate(): void {
  if (typeof window === 'undefined') return
  try {
    if ('BroadcastChannel' in window) {
      const ch = new BroadcastChannel(CHANNEL_NAME)
      ch.postMessage({ type: 'db_updated', at: Date.now() })
      ch.close()
    }
  } catch {
    // BroadcastChannel unavailable
  }
}

export function loadStandDb(): StandDatabase {
  const raw = safeReadStorage(STORAGE_KEY_DB)
  if (!raw) {
    const fresh = createInitialDb()
    saveStandDb(fresh, false)
    return fresh
  }
  try {
    const parsed = JSON.parse(raw) as StandDatabase
    if (parsed && parsed.version === 1 && parsed.runs && parsed.vouchers && parsed.ranking) {
      return parsed
    }
  } catch {
    // Fall through to clean DB
  }
  const fresh = createInitialDb()
  saveStandDb(fresh, false)
  return fresh
}

export function saveStandDb(db: StandDatabase, notify = true): void {
  db.updatedAt = Date.now()
  safeWriteStorage(STORAGE_KEY_DB, JSON.stringify(db))
  if (notify) {
    broadcastDbUpdate()
  }
}

export function resetStandDbForTesting(): void {
  const fresh = createInitialDb()
  saveStandDb(fresh, true)
}

export function getOrCreateDeviceProfile(explicitAlias?: string | null): LocalDeviceProfile {
  const raw = safeReadStorage(STORAGE_KEY_DEVICE)
  let profile: LocalDeviceProfile | null = null
  if (raw) {
    try {
      profile = JSON.parse(raw) as LocalDeviceProfile
    } catch {
      profile = null
    }
  }

  if (!profile || !profile.participantId) {
    const barrio = BARCELONA_BARRIOS[Math.floor(Math.random() * BARCELONA_BARRIOS.length)]
    const num = Math.floor(10 + Math.random() * 89)
    profile = {
      participantId: `ply_${randomHex(6)}`,
      alias: explicitAlias?.trim() || `${barrio}-${num}`,
      lastCharacterId: DEFAULT_CHARACTER_ID,
      hasVisitedBefore: false,
      localBestMeters: 0,
      activeRunId: null,
      activeRunOpened: false,
    }
    saveDeviceProfile(profile)
  } else if (explicitAlias && explicitAlias.trim() && explicitAlias.trim() !== profile.alias) {
    profile = { ...profile, alias: explicitAlias.trim() }
    saveDeviceProfile(profile)
  }

  return profile
}

export function saveDeviceProfile(profile: LocalDeviceProfile): void {
  safeWriteStorage(STORAGE_KEY_DEVICE, JSON.stringify(profile))
}

export function createRunId(): string {
  return `run_${Date.now().toString(36)}_${randomHex(5)}`
}

/**
 * Records a completed game run atomically & idempotently by `runId`.
 * - Updates the public ranking immediately even if the player never spins the gachapon.
 * - Never overwrites a participant's higher best distance with a worse attempt.
 * - Preserves `pendingDraw = true` until a prize is atomically assigned.
 */
export function recordRunCompletion(input: {
  runId: string
  participantId: string
  alias: string
  characterId: CharacterId
  distanceMeters: number
  finishedAt?: number
}): RunClosureRecord {
  const db = loadStandDb()
  const existing = db.runs[input.runId]
  if (existing) {
    return existing
  }

  const finishedAt = input.finishedAt ?? Date.now()
  const record: RunClosureRecord = {
    runId: input.runId,
    participantId: input.participantId,
    alias: input.alias,
    characterId: input.characterId,
    distanceMeters: Math.max(0, Math.floor(input.distanceMeters)),
    finishedAt,
    pendingDraw: true,
    voucherId: null,
  }
  db.runs[input.runId] = record

  // Update participant best ranking entry (only strictly better distance updates best & timestamp)
  const prevRank = db.ranking[input.participantId]
  if (!prevRank || record.distanceMeters > prevRank.bestMeters) {
    db.ranking[input.participantId] = {
      participantId: input.participantId,
      alias: input.alias,
      characterId: input.characterId,
      bestMeters: record.distanceMeters,
      achievedAt: finishedAt,
    }
  } else if (prevRank.alias !== input.alias) {
    db.ranking[input.participantId] = { ...prevRank, alias: input.alias }
  }

  saveStandDb(db, true)
  return record
}

/**
 * Atomically adjudicates ONE prize capsule for a finished `runId`.
 * - Idempotent: repeated calls, double taps, page reloads, or parallel tabs recover the EXACT same voucher.
 * - Independent of character and distance.
 * - Atomically reserves & decrements stock so two runs competing for the last unit never both receive it.
 * - Supports `demoCategory` to force any of the 5 outcomes with clearly tagged demo vouchers.
 */
export function drawPrizeForRun(
  runId: string,
  options?: { demoCategory?: PrizeCategoryId | null; rng?: () => number },
): DrawPrizeResult {
  const db = loadStandDb()
  const run = db.runs[runId]
  if (!run) {
    return { status: 'run_not_found', runId }
  }

  // Already assigned? Return exact same capsule & voucher!
  if (run.voucherId && db.vouchers[run.voucherId]) {
    return {
      status: 'ok',
      voucher: db.vouchers[run.voucherId],
      alreadyAssigned: true,
    }
  }

  const rng = options?.rng ?? Math.random
  const isDemo = Boolean(options?.demoCategory)
  let selectedCategory: PrizeCategoryId | null = options?.demoCategory ?? null

  if (!selectedCategory) {
    const categories = Object.keys(PRIZE_CATALOG_CONFIG) as PrizeCategoryId[]
    const eligible = categories.filter((catId) => {
      const cfg = PRIZE_CATALOG_CONFIG[catId]
      if (cfg.weight <= 0) return false
      const rem = db.stock[catId]
      return rem === null || rem > 0
    })

    if (eligible.length === 0) {
      // Preserve pendingDraw = true and alert stand staff
      return {
        status: 'no_eligible',
        message: 'No quedan premios disponibles ahora mismo. Tu derecho al sorteo sigue guardado: avisa al equipo del stand.',
        runId,
      }
    }

    const totalWeight = eligible.reduce((sum, catId) => sum + PRIZE_CATALOG_CONFIG[catId].weight, 0)
    let roll = rng() * totalWeight
    selectedCategory = eligible[eligible.length - 1]
    for (const catId of eligible) {
      roll -= PRIZE_CATALOG_CONFIG[catId].weight
      if (roll <= 0) {
        selectedCategory = catId
        break
      }
    }
  }

  const cfg = PRIZE_CATALOG_CONFIG[selectedCategory]

  // Atomic stock reservation for real (non-demo) stocked prizes
  if (!isDemo && db.stock[selectedCategory] !== null) {
    const remaining = db.stock[selectedCategory] as number
    if (remaining <= 0) {
      return {
        status: 'no_eligible',
        message: 'Se agotó la última unidad justo antes de adjudicar. Avisa al equipo del stand.',
        runId,
      }
    }
    db.stock[selectedCategory] = remaining - 1
  }

  // Compute exact persistent card copy
  let headline = cfg.headline
  let instruction = cfg.instruction
  let details = cfg.details ?? ''

  if (selectedCategory === 'nada') {
    const taunt = NADA_TAUNTS[Math.floor(rng() * NADA_TAUNTS.length)]
    details = taunt
  } else if (selectedCategory === 'reto') {
    if (CONFIGURED_CHALLENGE_TEXT.trim().length > 0) {
      details = CONFIGURED_CHALLENGE_TEXT.trim()
      instruction = 'Cumple este reto en el stand'
    } else {
      details = ''
      instruction = 'Enséñale esta pantalla al equipo del stand: ellos te dirán tu reto'
    }
  }

  const opaqueToken = randomHex(9)
  const voucherId = isDemo ? `demo_${opaqueToken}` : `val_${opaqueToken}`
  const shortCode = `${isDemo ? 'DEMO' : 'SUD'}-${opaqueToken.slice(0, 6).toUpperCase()}`

  const voucher: PrizeVoucher = {
    voucherId,
    shortCode,
    runId,
    participantId: run.participantId,
    category: selectedCategory,
    label: cfg.label,
    headline,
    instruction,
    details,
    accentHex: cfg.accentHex,
    redeemable: cfg.redeemable,
    isDemo,
    createdAt: Date.now(),
    redeemed: false,
    redeemedAt: null,
  }

  db.vouchers[voucherId] = voucher
  db.runs[runId] = {
    ...run,
    pendingDraw: false,
    voucherId,
  }

  saveStandDb(db, true)
  return {
    status: 'ok',
    voucher,
    alreadyAssigned: false,
  }
}

/**
 * Looks up a voucher by opaque ID or short human-readable code (read-only: NEVER consumes it!).
 */
export function lookupVoucher(query: string): PrizeVoucher | null {
  const cleaned = query.trim()
  if (!cleaned) return null
  const db = loadStandDb()

  // Extract voucherId if a full URL (/sudorin/vale/<id>) was scanned
  const urlMatch = cleaned.match(/\/sudorin\/vale\/([a-zA-Z0-9_-]+)/)
  const candidate = urlMatch ? urlMatch[1] : cleaned

  if (db.vouchers[candidate]) {
    return db.vouchers[candidate]
  }
  const upper = candidate.toUpperCase()
  return (
    Object.values(db.vouchers).find(
      (v) => v.shortCode.toUpperCase() === upper || v.voucherId.toUpperCase() === upper,
    ) ?? null
  )
}

/**
 * Authorized staff action: atomically marks a redeemable voucher as delivered ONCE.
 * A second or simultaneous attempt safely reports `already_redeemed`.
 */
export function redeemVoucher(voucherIdOrCode: string): RedeemVoucherResult {
  const found = lookupVoucher(voucherIdOrCode)
  if (!found) {
    return { ok: false, reason: 'not_found' }
  }

  const db = loadStandDb()
  const current = db.vouchers[found.voucherId]
  if (!current) {
    return { ok: false, reason: 'not_found' }
  }
  if (!current.redeemable) {
    return { ok: false, reason: 'not_redeemable', voucher: current }
  }
  if (current.redeemed) {
    return { ok: false, reason: 'already_redeemed', voucher: current }
  }

  const updated: PrizeVoucher = {
    ...current,
    redeemed: true,
    redeemedAt: Date.now(),
  }
  db.vouchers[current.voucherId] = updated
  saveStandDb(db, true)
  return { ok: true, voucher: updated }
}

/**
 * Returns the live public leaderboard sorted by bestMeters descending,
 * sharing rank numbers on exact ties and preserving earliest achievedAt order.
 * Exposes ZERO voucher IDs, QR codes, or individual prizes.
 */
export function getPublicLeaderboard(): RankedLeaderboardRow[] {
  const db = loadStandDb()
  const entries = Object.values(db.ranking).sort((a, b) => {
    if (b.bestMeters !== a.bestMeters) return b.bestMeters - a.bestMeters
    return a.achievedAt - b.achievedAt
  })

  const ranked: RankedLeaderboardRow[] = []
  let currentRank = 0
  let prevMeters: number | null = null

  entries.forEach((entry, idx) => {
    if (prevMeters === null || entry.bestMeters < prevMeters) {
      currentRank = idx + 1
      prevMeters = entry.bestMeters
    }
    ranked.push({
      ...entry,
      rank: currentRank,
    })
  })
  return ranked
}

export function getParticipantVouchers(participantId: string): PrizeVoucher[] {
  const db = loadStandDb()
  return Object.values(db.vouchers)
    .filter((v) => v.participantId === participantId)
    .sort((a, b) => b.createdAt - a.createdAt)
}

export function getAllVouchers(): PrizeVoucher[] {
  const db = loadStandDb()
  return Object.values(db.vouchers).sort((a, b) => b.createdAt - a.createdAt)
}

export function getCurrentStock(): Record<PrizeCategoryId, number | null> {
  return { ...loadStandDb().stock }
}

export function buildVoucherUrl(voucherId: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173'
  return `${origin}/sudorin/vale/${encodeURIComponent(voucherId)}`
}

/**
 * Subscribes to live cross-tab / cross-window stand updates (BroadcastChannel + localStorage event).
 */
export function subscribeStandUpdates(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {}

  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY_DB) listener()
  }
  window.addEventListener('storage', onStorage)

  let channel: BroadcastChannel | null = null
  try {
    if ('BroadcastChannel' in window) {
      channel = new BroadcastChannel(CHANNEL_NAME)
      channel.onmessage = () => listener()
    }
  } catch {
    channel = null
  }

  return () => {
    window.removeEventListener('storage', onStorage)
    if (channel) {
      channel.close()
    }
  }
}
