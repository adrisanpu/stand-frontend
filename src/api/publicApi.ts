import type { StackConfig, StackPlacement } from '../games/stack/stackLogic'
import type { CrossConfig } from '../games/cross/crossTypes'
import { gameVisuals, type GameStyle } from '../games/gameStyles'
import { isVisualAssets, isVisualScenario, type VisualAssets, type VisualScenario } from '../games/visualScenario'
import type { BasketConfig, BasketShot } from '../games/basket/basketLogic'
import type { ParticipantAppearance } from '../core/theme/appearance'
import type { FormConfig } from '../core/formConfig'
import type { GamePrize, PrizeCatalog, PrizeVisual } from '../core/prizes'
import { isRuletaResult, type RuletaSettings, type RuletaResult, type RuletaAssignment } from '../games/ruleta/ruletaLogic'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL

export class PublicApiError extends Error {
  constructor(message: string, public readonly status: number, public readonly code?: string, public readonly retryAfter?: number, public readonly requestId?: string) {
    super(message)
    this.name = 'PublicApiError'
  }
}

async function publicRequest<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const url = endpoint.startsWith('http') ? endpoint : `${API_BASE_URL}${endpoint}`
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    },
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const code = (data as { code?: string; error?: string }).code ?? (data as { error?: string }).error
    const msg = typeof code === 'string' && code.startsWith('Kivly')
      ? 'No se pudo confirmar tu registro en el club. Consulta al equipo del evento.'
      : (data as { error?: string; message?: string; reason?: string }).message
      || (data as { error?: string }).error
      || (data as { reason?: string }).reason
      || `HTTP ${response.status}`
    const retryAfter = Number(response.headers?.get('Retry-After') ?? (data as { retryAfter?: number }).retryAfter)
    throw new PublicApiError(msg, response.status, code, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined, data.requestId)
  }
  return data as T
}

const publicEvent = (gameId: string) => `/v2/public/events/${encodeURIComponent(gameId)}`
const participantHeaders = (token: string) => ({ Authorization: `Bearer ${token}` })

function participantPost<T>(path: string, { playerToken, ...body }: { playerToken: string; [field: string]: unknown }): Promise<T> {
  return publicRequest<T>(path, {
    method: 'POST',
    headers: participantHeaders(playerToken),
    body: JSON.stringify(body),
  })
}

type AttemptRequest = { gameId: string; playerToken: string; attemptId: string }

function startAttempt<T>(body: AttemptRequest) {
  return participantPost<T>(`${publicEvent(body.gameId)}/me/attempts`, { ...body, action: 'start' })
}

function finishAttempt<T>(body: AttemptRequest) {
  return participantPost<T>(`${publicEvent(body.gameId)}/me/attempts/${encodeURIComponent(body.attemptId)}/finish`, {
    ...body, action: 'finish',
  })
}

function isSafeWalletUrl(value: string | null | undefined): boolean {
  if (value == null) return true
  try {
    const url = new URL(value)
    const host = url.hostname.toLowerCase()
    return url.protocol === 'https:' && !url.username && !url.password
      && (!url.port || url.port === '443')
      && (host === 'pay.google.com' || host === 'wallet.google.com'
        || host === 'getkivly.com' || host.endsWith('.getkivly.com')
        || host === 'kivly.com' || host.endsWith('.kivly.com'))
  } catch {
    return false
  }
}

export type OptionalParticipantField = 'address' | 'company' | 'sex' | 'jobTitle' | 'birthDate'
export type ParticipantProfile = Partial<Record<OptionalParticipantField, string>>
export type ParticipantFieldsConfig = {
  email?: { required?: boolean }
  phone?: { required?: boolean; enabled?: boolean }
  profilePhoto?: { enabled?: boolean }
} & Partial<Record<OptionalParticipantField, { enabled?: boolean; required?: boolean }>>

export type PublicRankingEntry = {
  playerId: number
  username?: string
  profilePicUrl?: string | null
  timer?: number
  score: number
  rank: number
}

export type LetrasConfig = {
  objectiveWord: string
  primaryColor?: string
  accentColor?: string
}

export type PublicGameResponse = {
  ok: boolean
  gameStyle?: GameStyle
  visualScenario?: VisualScenario
  visualAssets?: VisualAssets
  gameId: string
  gameName?: string
  clientLogoUrl?: string | null
  appearance?: ParticipantAppearance
  formConfig?: FormConfig
  formLogoUrl?: string | null
  formBannerUrl?: string | null
  gameType: string
  isActive: boolean
  lifecycleState?: 'active' | 'closing' | 'inactive'
  playMode?: 'master' | 'mobile'
  joinChannel?: string
  participantFields?: ParticipantFieldsConfig
  loyalty?: {
    clubName: string
    privacyUrl: string
    termsUrl: string
    consentVersion: string
  }
  prizeCatalog?: PrizeCatalog
  raffleEntry?: { mode: 'instagram' | 'automatic'; prizeName: string | null; followRequired?: boolean }
  playerCount: number
  validatedCount: number
  recentPairs: Array<{ label: string; characterNames: string[]; validatedAt: string }>
  ranking?: PublicRankingEntry[]
  provisional?: boolean
  stackConfig?: StackConfig
  basketConfig?: BasketConfig
  driveConfig?: DriveConfig
  crossConfig?: CrossConfig
  ruletaConfig?: RuletaSettings
  letrasConfig?: LetrasConfig
  kivlyReward?: { name: string }
  stackStartSnapshot?: boolean
  stackFinishSupported?: boolean
  basketStartSnapshot?: boolean
  basketFinishSupported?: boolean
  driveStartSnapshot?: boolean
  driveFinishSupported?: boolean
  rewardState?: 'open' | 'closing' | 'closed'
  rewardRules?: import('./stackPrizes').StackPrizePromotion[]
  autoCloseAt?: number
  instagram?: {
    required: boolean
    username: string | null
  }
  joinUrl: string
}

export type Empareja2PublicCharacter = {
  name: string
  imageUrl?: string | null
}

export type Empareja2PublicPair = {
  characters: [Empareja2PublicCharacter, Empareja2PublicCharacter] | Empareja2PublicCharacter[]
}

export type Empareja2PublicCatalogResponse = {
  ok: boolean
  demo?: 'home'
  pairs: Empareja2PublicPair[]
  total: number
  offset: number
  limit: number
  hasMore: boolean
  expiresIn: number
}

export type Empareja2Assignment = {
  playerId: number
  participantName?: string
  characterId: number
  characterName: string
  partnerCharacterName: string
  profilePicUrl?: string | null
  characterImageUrl?: string | null
  partnerCharacterImageUrl?: string | null
  validationCode: number
  validated: boolean
}

export type T1merAssignment = {
  playerId: number
  displayName: string
  validationCode?: number
  validated: boolean
  profilePicUrl?: string | null
  /** Present when the player already submitted their one score. */
  score?: number
  timer?: number
}

export type StackAttempt = {
  attemptId: string
  status: 'started' | 'finished' | 'excluded'
  startedAt: string
  configVersion: '1'
  finishedAt?: string
}

export type StackAssignment = {
  gameType: 'STACK'
  playerId: number
  displayName: string
  profilePicUrl?: string | null
  attempt: StackAttempt | null
  score?: number
  rank?: number | null
}

export type BasketAttempt = {
  attemptId: string
  status: 'started' | 'finished' | 'expired'
  startedAt: string
  configVersion: '1'
  configSnapshot: BasketConfig
  expiresAt: string
  serverNow: string
  finishedAt?: string
}

export type BasketAssignment = {
  gameType: 'BASKET'
  playerId: number
  displayName?: string
  profilePicUrl?: string | null
  attempt: BasketAttempt | null
  score?: number
  rank?: number | null
  scoreUpdatedAt?: string
}

export type DriveConfig = {
  configVersion: '1'
}

export type DriveAttempt = {
  attemptId: string
  status: 'started' | 'finished' | 'expired' | 'excluded'
  startedAt: string
  configVersion: '1'
  finishedAt?: string
  finishReason?: 'collision' | 'offroad' | 'lag' | 'interrupted'
  configSnapshot?: DriveConfig | CrossConfig
}

export type DistanceAssignment = {
  gameType: 'DRIVE' | 'CROSS'
  validationCode?: number
  playerId: number
  displayName?: string
  profilePicUrl?: string | null
  attempt: DriveAttempt | null
  score?: number
  rank?: number | null
  scoreUpdatedAt?: string
}

export type KivlyCompletionReward = {
  status: 'none' | 'pending' | 'confirmed'
  name?: string
  appleWalletUrl?: string | null
  googleWalletUrl?: string | null
}

export type ImpostorParticipantState = {
  phase: 'lobby' | 'word_round' | 'voting' | 'result' | 'finished'
  round: number
  inRound: boolean
  role: 'impostor' | 'crew' | null
  word: string | null
  currentTurn: { isMine: boolean; name: string } | null
  winner: 'impostor' | 'crew' | null
  won: boolean | null
}

export type ImpostorAssignment = T1merAssignment & {
  impostor?: ImpostorParticipantState
}

export type MobileGameType = 'LETRAS'
export type MobilePlayState = {
  revision: number
  phase: 'idle' | 'collecting' | 'expired' | 'quiz' | 'finished'
  word?: string
  slots?: (string | null)[]
  expiresAt?: number
  serverNow?: number
  strikes?: number
  roundIndex?: number
  lastCorrect?: boolean
  result?: 'won' | 'lost'
  participants?: string[]
}
export type MobileAssignment = {
  gameType: MobileGameType
  playerId: number
  displayName: string
  validationCode?: number
  validated: boolean
  letter?: string
  statusLabel?: string
  play: MobilePlayState
}
export type LetrasAssignment = MobileAssignment & { gameType: 'LETRAS' }
export type MobileMove = {
  move: 'code' | 'reset' | 'pair' | 'ready' | 'answer'
  code?: string
  answer?: string | null
}
export function isMobileAssignment(assignment: PlayerAssignment | null): assignment is MobileAssignment {
  return Boolean(assignment && 'gameType' in assignment
    && assignment.gameType === 'LETRAS' && 'play' in assignment)
}

export type PlayerAssignment = Empareja2Assignment | T1merAssignment | StackAssignment | BasketAssignment | DistanceAssignment | ImpostorAssignment | RuletaAssignment | MobileAssignment

export function isStackAssignment(assignment: PlayerAssignment): assignment is StackAssignment {
  return 'gameType' in assignment && assignment.gameType === 'STACK'
}

export function isBasketAssignment(assignment: PlayerAssignment | null): assignment is BasketAssignment {
  return Boolean(assignment && 'gameType' in assignment && assignment.gameType === 'BASKET')
}

export function isDistanceAssignment(assignment: PlayerAssignment | null): assignment is DistanceAssignment {
  return Boolean(assignment && 'gameType' in assignment && (assignment.gameType === 'DRIVE' || assignment.gameType === 'CROSS'))
}

export type DriveStartResponse = {
  ok: true
  gameId: string
  playerId: number
  attemptId: string
  status: 'started'
  configVersion: '1'
  startedAt: string
  configSnapshot: DriveConfig | CrossConfig
}

export type DriveFinishResponse = {
  ok: true
  gameId: string
  playerId: number
  attemptId: string
  status: 'finished'
  configVersion: '1'
  score: number
  rank: number | null
  scoreUpdatedAt: string
  finishedAt: string
}

export type BasketStartResponse = {
  ok: true
  gameId: string
  playerId: number
  attemptId: string
  status: 'started'
  configVersion: '1'
  startedAt: string
  serverNow: string
  expiresAt: string
  configSnapshot: BasketConfig
}

export type BasketFinishResponse = {
  ok: true
  gameId: string
  playerId: number
  attemptId: string
  status: 'finished'
  configVersion: '1'
  score: number
  rank: number | null
  scoreUpdatedAt: string
  finishedAt: string
}

export type StackStartResponse = {
  ok: true
  gameId: string
  playerId: number
  attemptId: string
  status: 'started'
  configVersion: '1'
  startedAt: string
  configSnapshot: StackConfig
}

export type StackFinishResponse = {
  ok: true
  gameId: string
  playerId: number
  attemptId: string
  status: 'finished'
  configVersion: '1'
  score: number
  scoreUpdatedAt: string
  rank: number | null
}

export type JoinResponse = {
  ok: boolean
  gameId: string
  gameType: string
  playerToken: string
  assignment: PlayerAssignment
  alreadyJoined?: boolean
}

type ParticipantPhotoUploadUrlResponse = {
  ok: true
  uploadUrl: string
  uploadFields: Record<string, string>
  photoKey: string
}

type ParticipantPhotoCompleteResponse = {
  ok: true
  profilePicUrl: string
}

const PARTICIPANT_PHOTO_MAX_BYTES = 5 * 1024 * 1024
const PARTICIPANT_PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

async function uploadParticipantPhoto(file: File, playerToken: string): Promise<string> {
  if (!PARTICIPANT_PHOTO_TYPES.has(file.type) || file.size <= 0 || file.size > PARTICIPANT_PHOTO_MAX_BYTES) {
    throw new Error('La foto debe ser JPG, PNG o WebP y no superar 5 MB.')
  }

  const upload = await participantPost<ParticipantPhotoUploadUrlResponse>('/v2/public/me/photo', {
    action: 'upload-url',
    playerToken,
    contentType: file.type,
    sizeBytes: file.size,
  })
  const formData = new FormData()
  for (const [name, value] of Object.entries(upload.uploadFields)) formData.append(name, value)
  formData.append('file', file)
  const response = await fetch(upload.uploadUrl, { method: 'POST', body: formData })
  if (!response.ok) throw new Error(`No se pudo subir la foto (HTTP ${response.status}).`)

  const completed = await participantPost<ParticipantPhotoCompleteResponse>('/v2/public/me/photo', {
    action: 'complete', playerToken, photoKey: upload.photoKey,
  })
  return completed.profilePicUrl
}

export type EmailRegistration = ParticipantProfile & {
  gameId: string
  email?: string
  username: string
  phone?: string
  consent: boolean
  loyaltyConsentVersion?: string
  language?: 'es' | 'en'
}

export type EmailChallengeResponse = {
  ok: true
  challengeId: string
  emailMasked: string
  expiresAt: string
  resendAvailableAt: string
}

export type ResumeEmailRequest = ParticipantProfile & {
  mode: 'resume'
  gameId: string
  email: string
  username?: string
  phone?: string
  consent?: boolean
  loyaltyConsentVersion?: string
  language?: 'es' | 'en'
}

export type EmailDetailsResponse = {
  ok: true
  detailsRequired: true
  existingPlayer: boolean
  /** Email already verified in another game of the same operator. */
  knownClient?: boolean
  fields: { username: boolean; phone: boolean; consent: boolean; loyaltyConsent: boolean }
    & Partial<Record<OptionalParticipantField, boolean>>
}

export type JoinRequest =
  | (Omit<EmailRegistration, 'language'> & { challengeId?: never; code?: never })
  | { gameId: string; challengeId: string; code: string; consent?: boolean; email?: never; username?: never; phone?: never }

export type ValidateResponse = {
  valid: boolean
  gameId: string
  message?: string
  players?: Array<{
    playerId: number
    username?: string
    characterName?: string
    characterImageUrl?: string | null
  }>
}

export type PrizeKind = 'validation' | 'raffle' | 'ranking'

export type PlayerPrize = {
  kind: PrizeKind
  token: string
  delivered: boolean
}

export type PrizeNotification = { play: boolean; email: boolean; instagram?: boolean }

export type PrizeOutcome = 'pending' | 'won' | 'lost' | 'not_applicable'

export type NativePrizeAward = PrizeVisual & {
  id: string
  condition?: string
  name: string
  imageUrl?: string | null
  state: 'available' | 'delivered' | 'instagram_required'
  instagramFollowRequired?: boolean
  token?: string | null
  deliveryChannels?: PrizeNotification
  instagramDmState?: 'pending' | 'accepted' | 'expired' | 'resolution_failed' | 'failed' | 'uncertain'
  emailState?: 'pending' | 'sending' | 'accepted' | 'failed' | 'reconciliation_required' | null
  emailError?: string | null
}

export type ParticipantQuizState = {
  moment: 'disabled' | 'after_registration' | 'after_game' | 'prize' | 'raffle'
  completed: boolean
  finished: boolean
  prizePending?: boolean
  revision: string
  questions: import('../core/formConfig').FormQuestion[]
}

export type ParticipantInstagramState = {
  claimButtonEnabled?: boolean
  required: boolean
  username: string | null
  status: 'not_linked' | 'linked_unverified' | 'following' | 'not_following' | 'conflict' | 'no_consent' | 'account_disconnected'
  isFollowing: boolean
  linked: boolean
  igUsername: string | null
  chatUrl: string | null
  verifiedAt: string | null
  checkedAt: string | null
}

export type PlayerResponse = {
  ok: boolean
  gameId: string
  gameType: string
  playerToken: string
  assignment: PlayerAssignment | null
  prizes: PlayerPrize[]
  raffleEnrollment?: { enrolled: boolean }
  prizeCatalog?: PrizeCatalog
  rewardSummary?: import('./stackPrizes').StackPlayerPrizes
  nativePrizes?: NativePrizeAward[]
  prizeNotification?: PrizeNotification
  prizeOutcome?: PrizeOutcome
  prizeUnavailable?: { condition: string; reason: string }[]
  quiz?: ParticipantQuizState
  instagram?: ParticipantInstagramState
  instagramDm?: boolean
}

export type RedeemResponse = {
  ok: boolean
  gameId: string
  playerId: number
  kind: PrizeKind | 'award'
  delivered: boolean
  label?: string
  prize?: GamePrize | null
  error?: string
}

export type PublicScoreResponse = {
  ok: boolean
  gameId?: string
  playerId?: number
  timer?: number
  score?: number
  rank?: number | null
  error?: string
  message?: string
}

export const publicApi = {
  walletPassUrl(token: string, platform: 'apple' | 'google'): string {
    const base = (API_BASE_URL ?? '').replace(/\/+$/, '')
    return `${base}/v2/public/wallet/pass?${new URLSearchParams({ token, platform })}`
  },
  async retryRewardEmail(gameId: string, playerToken: string, awardId: string): Promise<void> {
    const data = await participantPost<{ ok: boolean }>(`${publicEvent(gameId)}/me/reward-email/retry`, { gameId, playerToken, awardId })
    if (data?.ok !== true) throw new Error('Reward email retry not confirmed')
  },
  async completionReward(gameId: string, playerToken: string): Promise<KivlyCompletionReward> {
    const data = await participantPost<{ ok: boolean; reward: KivlyCompletionReward }>(
      `${publicEvent(gameId)}/me/kivly/reward`, { gameId, playerToken })
    if (data?.ok !== true || !data.reward
      || !['none', 'pending', 'confirmed'].includes(data.reward.status)
      || (data.reward.status !== 'none' && typeof data.reward.name !== 'string')
      || !isSafeWalletUrl(data.reward.appleWalletUrl)
      || !isSafeWalletUrl(data.reward.googleWalletUrl)) {
      throw new Error('Invalid Kivly completion reward response')
    }
    return data.reward
  },
  async spinRuleta(gameId: string, playerToken: string): Promise<RuletaResult> {
    const response = await participantPost<{ ok?: boolean; result?: unknown }>(
      `${publicEvent(gameId)}/me/play/spin`, { gameId, playerToken })
    if (response.ok !== true || !isRuletaResult(response.result)) throw new Error('Invalid RULETA result')
    return response.result
  },
  async getGame(gameId: string) {
    const game = await publicRequest<PublicGameResponse>(publicEvent(gameId))
    if (game.gameStyle !== undefined) gameVisuals(game.gameType, game.gameStyle)
    if (game.visualScenario !== undefined && !isVisualScenario(game.visualScenario)) throw new Error('Invalid visual scenario')
    if (game.visualAssets !== undefined && !isVisualAssets(game.visualAssets)) throw new Error('Invalid visual assets')
    return game
  },

  getEmpareja2Catalog: (gameId: string, options: { offset?: number; limit?: number; demo?: 'home' } = {}) => {
    const params = new URLSearchParams()
    if (options.demo) params.set('demo', options.demo)
    if (options.offset != null) params.set('offset', String(options.offset))
    if (options.limit != null) params.set('limit', String(options.limit))
    return publicRequest<Empareja2PublicCatalogResponse>(`${publicEvent(gameId)}/catalog${params.size ? `?${params}` : ''}`)
  },

  requestEmailCode: (body: EmailRegistration) =>
    publicRequest<EmailChallengeResponse>(`${publicEvent(body.gameId)}/email/request`, { method: 'POST', body: JSON.stringify(body) }),

  resumeEmailRegistration: (body: ResumeEmailRequest) =>
    publicRequest<EmailChallengeResponse | EmailDetailsResponse>(`${publicEvent(body.gameId)}/email/request`, { method: 'POST', body: JSON.stringify(body) }),

  join: (body: JoinRequest) =>
    publicRequest<JoinResponse>(`${publicEvent(body.gameId)}/sessions`, { method: 'POST', body: JSON.stringify(body) }),

  uploadParticipantPhoto,

  validate: (body: { gameId: string; playerToken: string; codes: string[] }) =>
    participantPost<ValidateResponse>(`${publicEvent(body.gameId)}/me/play/validate`, body),

  score: (body: { gameId: string; playerToken: string; timer: string; score: number }) =>
    participantPost<PublicScoreResponse>(`${publicEvent(body.gameId)}/me/play/score`, body),

  startStackAttempt: startAttempt<StackStartResponse>,

  startBasketAttempt: startAttempt<BasketStartResponse>,

  finishBasketAttempt: (body: AttemptRequest & { shots: readonly BasketShot[] }) => finishAttempt<BasketFinishResponse>(body),

  finishStackAttempt: (body: AttemptRequest & { placements: readonly StackPlacement[] }) => finishAttempt<StackFinishResponse>(body),

  startDriveAttempt: startAttempt<DriveStartResponse>,

  finishDriveAttempt: (body: AttemptRequest & {
    distance: number
    reason?: DriveAttempt['finishReason']
  }) => finishAttempt<DriveFinishResponse>(body),

  getPlayer: (playerToken: string, gameId?: string) =>
    publicRequest<PlayerResponse>(gameId ? `${publicEvent(gameId)}/me` : '/v2/public/me', {
      method: 'GET', headers: participantHeaders(playerToken),
    }),

  async createInstagramLink(gameId: string, playerToken: string): Promise<ParticipantInstagramState> {
    const data = await participantPost<{ ok: boolean; instagram: ParticipantInstagramState }>(
      `${publicEvent(gameId)}/me/instagram/link`, { gameId, playerToken })
    if (data?.ok !== true || !data.instagram) throw new Error('Invalid Instagram link response')
    return data.instagram
  },

  async createInstagramRaffleLink(gameId: string, playerToken: string): Promise<string> {
    const data = await participantPost<{ ok: boolean; chatUrl: string }>(
      `${publicEvent(gameId)}/me/instagram/link`, { gameId, playerToken, purpose: 'raffle' })
    if (data?.ok !== true || typeof data.chatUrl !== 'string') throw new Error('Invalid Instagram raffle link response')
    return data.chatUrl
  },

  async checkInstagramFollow(gameId: string, playerToken: string): Promise<ParticipantInstagramState> {
    const data = await participantPost<{ ok: boolean; instagram: ParticipantInstagramState }>(
      `${publicEvent(gameId)}/me/instagram/check`, { gameId, playerToken })
    if (data?.ok !== true || !data.instagram) throw new Error('Invalid Instagram check response')
    return data.instagram
  },

  submitQuiz: (gameId: string, playerToken: string, answers: import('../core/formConfig').QuizAnswers, revision: string) =>
    participantPost<PlayerResponse>(`${publicEvent(gameId)}/me/quiz`, { gameId, playerToken, action: 'quiz', answers, revision }),

  play: (gameId: string, playerToken: string, revision: number, requestId: string, move: MobileMove) =>
    participantPost<PlayerResponse>(`${publicEvent(gameId)}/me/play/play`, { gameId, playerToken, action: 'play', revision, requestId, ...move }),

  redeem: async (prizeToken: string, gameId?: string): Promise<RedeemResponse> => {
    const url = `${API_BASE_URL}/v2/public/redeem`
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prizeToken, ...(gameId ? { gameId } : {}) }),
    })
    const data = (await response.json().catch(() => ({}))) as RedeemResponse & { code?: string; message?: string; requestId?: string }
    if (!response.ok) {
      const code = data.code ?? data.error
      throw new PublicApiError(code || data.message || `HTTP ${response.status}`, response.status, code, undefined, data.requestId)
    }
    return data
  },
}
