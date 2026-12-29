import { useEffect, useRef, useState } from 'react'
import { publicApi, type NativePrizeAward, type PlayerResponse, type PrizeOutcome } from '../../api/publicApi'
import { inventoryReasonText } from '../inventoryReason'
import { PrizeImage } from '../widgets/PrizePresentation'
import QRCode from '../widgets/QRCode'
import { useParticipantLanguage } from './participantLanguage'
import PrizeEmailNotice from './PrizeEmailNotice'
import ParticipantInstagramFollow from './ParticipantInstagramFollow'

export default function NativePrizeClaims({ gameId, playerToken, initialAwards, initialUnavailable = [], initialEmailOnly = false, initialInstagram = null, refreshOnMount = false, onOutcomeChange, onDelivered }: {
  gameId: string; playerToken: string; initialAwards: NativePrizeAward[]
  initialUnavailable?: NonNullable<PlayerResponse['prizeUnavailable']>
  initialEmailOnly?: boolean
  initialInstagram?: PlayerResponse['instagram'] | null
  refreshOnMount?: boolean
  onOutcomeChange?: (outcome: PrizeOutcome) => void
  onDelivered?: () => void
}) {
  const [awards, setAwards] = useState<NativePrizeAward[]>(initialAwards)
  const awardsRef = useRef(awards)
  awardsRef.current = awards
  const [unavailable, setUnavailable] = useState(initialUnavailable)
  const [emailOnly, setEmailOnly] = useState(initialEmailOnly)
  const [instagram, setInstagram] = useState<PlayerResponse['instagram'] | null>(initialInstagram)
  const [instagramDm, setInstagramDm] = useState(initialAwards.some(award => award.deliveryChannels?.instagram === true))
  const [refreshVersion, setRefreshVersion] = useState(0)
  const [error, setError] = useState(false)
  useEffect(() => {
    if (awards.some(award => award.state === 'delivered')) onDelivered?.()
  }, [awards, onDelivered])
  useEffect(() => {
    let cancelled = false
    const refresh = async () => {
      try {
        const result = await publicApi.getPlayer(playerToken, gameId)
        if (!result.ok || result.gameId !== gameId) throw new Error('Invalid prize response')
        if (!cancelled) {
          setAwards(result.nativePrizes ?? []); setUnavailable(result.prizeUnavailable ?? []); setError(false)
          setEmailOnly(result.prizeNotification?.email === true && result.prizeNotification?.play === false)
          setInstagram(result.instagram ?? null)
          setInstagramDm(result.instagramDm === true)
          if (result.prizeOutcome) onOutcomeChange?.(result.prizeOutcome)
        }
      } catch {
        if (!cancelled) setError(true)
      }
    }
    if (refreshOnMount || refreshVersion > 0 || initialAwards.some(award => award.state === 'instagram_required')) void refresh()
    // The prize may be allocated a moment after validation: retry quickly until it shows up.
    let quickRetries = refreshOnMount ? 8 : 0
    const quickTimer = quickRetries > 0 ? window.setInterval(() => {
      if (quickRetries-- <= 0 || awardsRef.current.length > 0) { window.clearInterval(quickTimer); return }
      void refresh()
    }, 3000) : undefined
    const timer = window.setInterval(refresh, 30000)
    return () => { cancelled = true; window.clearInterval(timer); window.clearInterval(quickTimer) }
  }, [gameId, playerToken, onOutcomeChange, refreshVersion, refreshOnMount])
  return <NativeAwardList awards={awards} unavailable={unavailable} emailOnly={emailOnly} error={error}
    gameId={gameId} playerToken={playerToken} instagram={instagram} instagramDm={instagramDm}
    onInstagramChange={setInstagram} onRefresh={() => setRefreshVersion(version => version + 1)} />
}

export function NativeAwardList({ awards, unavailable = [], emailOnly = false, error = false,
  gameId, playerToken, instagram, instagramDm = false, onInstagramChange, onRefresh }: {
  awards: NativePrizeAward[]
  unavailable?: NonNullable<PlayerResponse['prizeUnavailable']>
  emailOnly?: boolean
  error?: boolean
  gameId?: string
  playerToken?: string
  instagram?: PlayerResponse['instagram'] | null
  instagramDm?: boolean
  onInstagramChange?: (next: NonNullable<PlayerResponse['instagram']>) => void
  onRefresh?: () => void
}) {
  const { t, language } = useParticipantLanguage()
  if (!awards.length && !unavailable.length && !error) return null
  return <section aria-label={t('Tus premios')} className="native-award-list space-y-3">
    <h2 className="text-lg font-bold">{t('Tus premios')}</h2>
    {error && <p role="alert">{t('No se pudieron actualizar los premios.')}</p>}
    {!error && unavailable.length > 0 && <p role="status" className="text-sm text-textSub">
      {[...new Set(unavailable.map(item => inventoryReasonText(item.reason, language)))].join(' ')}
    </p>}
    {gameId && playerToken && instagram && awards.some(award => award.state === 'instagram_required') &&
      <ParticipantInstagramFollow
        gameId={gameId}
        playerToken={playerToken}
        username={instagram.username}
        state={instagram}
        dm={instagramDm}
        dmStatus={instagram.status}
        onRefresh={onRefresh}
        onChange={next => onInstagramChange?.(next)}
      />}
    {awards.map(award => <article key={award.id} className="native-award-card flex flex-col items-center gap-2 rounded-xl border border-current/20 p-3 text-center">
      <PrizeImage prize={award} animated className="native-award-visual h-32 w-32" />
      <h3 className="w-full font-semibold break-words">{award.name}</h3>
      {award.state === 'instagram_required' && <p role="status">{t('Reservado. Verifica Instagram para recogerlo.')}</p>}
      {award.state === 'available' && (award.deliveryChannels ? award.deliveryChannels.email && !award.deliveryChannels.play : emailOnly)
        ? <PrizeEmailNotice />
        : award.state === 'available' && award.token && !error
        ? <QRCode data={award.token} size={220} alt={`QR ${award.name}`} className="native-award-qr !bg-white !p-3" />
        : award.state === 'available' && award.deliveryChannels?.instagram
        ? <p role="status">{award.instagramDmState === 'expired'
          ? t('La ventana de mensajes de Instagram ha caducado. Consulta al equipo del evento.')
          : award.instagramDmState === 'resolution_failed'
          ? t('No se pudo preparar el premio. Consulta al equipo del evento.')
          : t('Consulta tu premio en el chat de Instagram.')}</p>
        : award.state === 'available' && <p>{t('No se pudieron actualizar los premios.')}</p>}
    </article>)}
    {awards.length > 0 && awards.every(award => award.state === 'delivered') && (
      <p className="text-sm text-textSub">{t('Mirad la pantalla del evento para ver el resultado en vivo.')}</p>
    )}
  </section>
}
