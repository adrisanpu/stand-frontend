import { useEffect, useState } from 'react'
import { publicApi } from '../../api/publicApi'
import { useParticipantLanguage } from './participantLanguage'
import PrizeCardHeader, { instagramButtonClass, InstagramIcon, prizeCardClass } from './PrizeCardHeader'
import type { GamePrize } from '../prizes'

type Props = {
  gameId: string
  playerToken: string
  entry: { mode: 'instagram' | 'automatic'; prizeName: string | null; followRequired?: boolean }
  prize?: GamePrize
  username?: string | null
}

function safeChatUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.origin === 'https://ig.me' && !url.username && !url.password
      && /^\/m\/[A-Za-z0-9._]+$/.test(url.pathname) && Boolean(url.searchParams.get('ref'))
  } catch {
    return false
  }
}

export default function ParticipantRaffleNotice({ gameId, playerToken, entry, prize, username }: Props) {
  const { language } = useParticipantLanguage()
  const t = (es: string, en: string) => language === 'en' ? en : es
  const [chatUrl, setChatUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [revision, setRevision] = useState(0)
  const [enrolled, setEnrolled] = useState(false)
  const [followStatus, setFollowStatus] = useState<string | null>(null)
  const desktop = window.matchMedia?.('(hover: hover) and (pointer: fine)')?.matches && !navigator.maxTouchPoints

  useEffect(() => {
    setEnrolled(false)
    setFollowStatus(null)
    if (entry.mode !== 'instagram') return
    let cancelled = false
    let busy = false
    const refresh = async () => {
      if (busy) return
      busy = true
      try {
        const player = await publicApi.getPlayer(playerToken, gameId)
        if (!cancelled) {
          setEnrolled(player.ok && player.gameId === gameId && player.raffleEnrollment?.enrolled === true)
          setFollowStatus(player.ok && player.gameId === gameId ? player.instagram?.status ?? null : null)
        }
      } catch {
        if (!cancelled) {
          setEnrolled(false)
          setFollowStatus(null)
        }
      } finally {
        busy = false
      }
    }
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    void refresh()
    const timer = window.setInterval(refreshIfVisible, 10000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refreshIfVisible)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refreshIfVisible)
    }
  }, [gameId, playerToken, entry.mode])

  useEffect(() => {
    if (entry.mode !== 'instagram' || desktop) return
    let cancelled = false
    setChatUrl(null)
    setFailed(false)
    publicApi.createInstagramRaffleLink(gameId, playerToken).then(url => {
      if (cancelled) return
      if (safeChatUrl(url)) setChatUrl(url)
      else setFailed(true)
    }).catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [gameId, playerToken, entry.mode, desktop, revision])

  const followNeeded = Boolean(entry.followRequired)
  const joined = entry.mode === 'instagram' && enrolled
  const profile = username && /^[A-Za-z0-9._]{1,30}$/.test(username.replace(/^@/, '')) ? username.replace(/^@/, '') : null
  const profileLink = followNeeded && profile && <a
    href={`https://www.instagram.com/${profile}/`} target="_blank" rel="noopener noreferrer"
    className="inline-block underline">{t('Seguir en Instagram', 'Follow on Instagram')} · @{profile}</a>

  return <section aria-label={t('Sorteo', 'Raffle')} className={`${prizeCardClass} text-sm`}>
    <PrizeCardHeader eyebrow={t('Sorteo', 'Raffle')} name={entry.prizeName} prize={prize} />
    {followNeeded && followStatus === 'not_following' && <div className="space-y-1">
      <p role="status" className="text-amber-300">{t('Aún no sigues la cuenta. Síguela y vuelve a comprobarlo en el chat.', 'You are not following the account yet. Follow it and check again in the chat.')}</p>
      {profileLink}
    </div>}
    {followNeeded && followStatus === 'following' && <p role="status">{t('Seguimiento verificado.', 'Follow verified.')}</p>}
    {joined && <p role="status">{followNeeded ? t(
      'Inscripción registrada, sujeta a las condiciones y a la comprobación de seguimiento al sortear.',
      'Entry registered, subject to the event conditions and a follow check when the raffle is drawn.',
    ) : t('Inscripción registrada, sujeta a las condiciones del evento.', 'Entry registered, subject to the event conditions.')}</p>}
    {entry.mode === 'automatic' ? <p className="text-textSub">{t(
      'Tu registro cuenta para el sorteo si cumples las condiciones del evento.',
      'Your registration counts for the raffle if you meet the event conditions.',
    )}</p> : joined ? null : desktop ? <p className="text-textSub">{t(
      'Abre esta página en el móvil para participar desde Instagram.',
      'Open this page on your phone to enter through Instagram.',
    )}</p> : chatUrl ? <a href={chatUrl} rel="noreferrer" className={instagramButtonClass}>
      <InstagramIcon />
      {t('Participar sorteo', 'Enter raffle')}
    </a> : failed ? <button type="button" className="underline" onClick={() => setRevision(value => value + 1)}>
      {t('No se pudo preparar el chat. Reintentar', 'Could not prepare chat. Retry')}
    </button> : <p role="status">{t('Preparando el chat…', 'Preparing chat…')}</p>}
    {entry.mode === 'instagram' && !joined && <details className="text-xs text-textSub">
      <summary aria-label={t('Ayuda del sorteo', 'Raffle help')} title={t('Ayuda del sorteo', 'Raffle help')}
        className="mx-auto flex h-8 w-8 cursor-pointer list-none items-center justify-center rounded-full border border-current/40 text-sm font-bold [&::-webkit-details-marker]:hidden">
        ?
      </summary>
      <div className="space-y-2 pt-2 text-left">
        {followNeeded && <p>{t('Para participar en el sorteo debes seguir la cuenta de Instagram.', 'You must follow the Instagram account to enter the raffle.')}</p>}
        {followStatus !== 'not_following' && profileLink}
        {!desktop && <p>{t(
          'Abre el chat y pulsa «PARTICIPAR SORTEO». Si no aparece, vuelve a abrir el chat desde aquí.',
          'Open the chat and tap “PARTICIPAR SORTEO”. If it is missing, reopen the chat from here.',
        )}</p>}
      </div>
    </details>}
  </section>
}
