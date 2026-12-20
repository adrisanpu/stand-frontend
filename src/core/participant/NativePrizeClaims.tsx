import { useEffect, useState } from 'react'
import { publicApi, type NativePrizeAward, type PlayerResponse, type PrizeOutcome } from '../../api/publicApi'
import { inventoryReasonText } from '../inventoryReason'
import { PrizeImage } from '../widgets/PrizePresentation'
import QRCode from '../widgets/QRCode'
import { useParticipantLanguage } from './participantLanguage'
import PrizeEmailNotice from './PrizeEmailNotice'

export default function NativePrizeClaims({ gameId, playerToken, initialAwards, initialUnavailable = [], initialEmailOnly = false, onOutcomeChange }: {
  gameId: string; playerToken: string; initialAwards: NativePrizeAward[]
  initialUnavailable?: NonNullable<PlayerResponse['prizeUnavailable']>
  initialEmailOnly?: boolean
  onOutcomeChange?: (outcome: PrizeOutcome) => void
}) {
  const [awards, setAwards] = useState<NativePrizeAward[]>(initialAwards)
  const [unavailable, setUnavailable] = useState(initialUnavailable)
  const [emailOnly, setEmailOnly] = useState(initialEmailOnly)
  const [error, setError] = useState(false)
  useEffect(() => {
    let cancelled = false
    const refresh = async () => {
      try {
        const result = await publicApi.getPlayer(playerToken, gameId)
        if (!result.ok || result.gameId !== gameId) throw new Error('Invalid prize response')
        if (!cancelled) {
          setAwards(result.nativePrizes ?? []); setUnavailable(result.prizeUnavailable ?? []); setError(false)
          setEmailOnly(result.prizeNotification?.play === false)
          if (result.prizeOutcome) onOutcomeChange?.(result.prizeOutcome)
        }
      } catch {
        if (!cancelled) setError(true)
      }
    }
    const timer = window.setInterval(refresh, 30000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [gameId, playerToken, onOutcomeChange])
  return <NativeAwardList awards={awards} unavailable={unavailable} emailOnly={emailOnly} error={error} />
}

export function NativeAwardList({ awards, unavailable = [], emailOnly = false, error = false }: {
  awards: NativePrizeAward[]
  unavailable?: NonNullable<PlayerResponse['prizeUnavailable']>
  emailOnly?: boolean
  error?: boolean
}) {
  const { t, language } = useParticipantLanguage()
  if (!awards.length && !unavailable.length && !error) return null
  return <section aria-label={t('Tus premios')} className="space-y-3">
    <h2 className="text-lg font-bold">{t('Tus premios')}</h2>
    {error && <p role="alert">{t('No se pudieron actualizar los premios.')}</p>}
    {!error && unavailable.length > 0 && <p role="status" className="text-sm text-textSub">
      {[...new Set(unavailable.map(item => inventoryReasonText(item.reason, language)))].join(' ')}
    </p>}
    {awards.map(award => <article key={award.id} className="flex flex-col items-center gap-2 rounded-xl border border-current/20 p-3 text-center">
      <PrizeImage prize={award} animated className="h-32 w-32" />
      <h3 className="w-full font-semibold break-words">{award.name}</h3>
      {award.state === 'available' && emailOnly
        ? <PrizeEmailNotice />
        : award.state === 'available' && award.token && !error
        ? <QRCode data={award.token} size={220} alt={`QR ${award.name}`} className="!bg-white !p-3" />
        : award.state !== 'delivered' && <p>{t('No se pudieron actualizar los premios.')}</p>}
    </article>)}
    {awards.length > 0 && awards.every(award => award.state === 'delivered') && (
      <p className="text-sm text-textSub">{t('Mirad la pantalla del evento para ver el resultado en vivo.')}</p>
    )}
  </section>
}
