import { useEffect, useState } from 'react'
import { publicApi } from '../../api/publicApi'
import { useParticipantLanguage } from './participantLanguage'

type Props = {
  gameId: string
  playerToken: string
  entry: { mode: 'instagram' | 'automatic'; prizeName: string | null }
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

export default function ParticipantRaffleNotice({ gameId, playerToken, entry }: Props) {
  const { language } = useParticipantLanguage()
  const t = (es: string, en: string) => language === 'en' ? en : es
  const [chatUrl, setChatUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [revision, setRevision] = useState(0)
  const [enrolled, setEnrolled] = useState(false)
  const desktop = window.matchMedia?.('(hover: hover) and (pointer: fine)')?.matches && !navigator.maxTouchPoints

  useEffect(() => {
    setEnrolled(false)
    if (entry.mode !== 'instagram') return
    let cancelled = false
    let busy = false
    const refresh = async () => {
      if (busy) return
      busy = true
      try {
        const player = await publicApi.getPlayer(playerToken, gameId)
        if (!cancelled) setEnrolled(player.ok && player.gameId === gameId && player.raffleEnrollment?.enrolled === true)
      } catch {
        if (!cancelled) setEnrolled(false)
      } finally {
        busy = false
      }
    }
    void refresh()
    const timer = window.setInterval(() => { void refresh() }, 10000)
    window.addEventListener('focus', refresh)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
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

  return <section aria-label={t('Sorteo', 'Raffle')} className="w-full space-y-2 rounded-xl border border-white/15 bg-white/5 p-3 text-left text-sm">
    <p className="font-semibold">{entry.prizeName
      ? t(`Hay un sorteo: ${entry.prizeName}`, `There is a raffle: ${entry.prizeName}`)
      : t('Hay un sorteo', 'There is a raffle')}</p>
    {entry.mode === 'instagram' && enrolled && <p role="status">{t(
      'Inscripción registrada, sujeta a las condiciones y a la comprobación de seguimiento al sortear.',
      'Entry registered, subject to the event conditions and a follow check when the raffle is drawn.',
    )}</p>}
    {entry.mode === 'automatic' ? <p>{t(
      'Tu registro cuenta para el sorteo si cumples las condiciones del evento.',
      'Your registration counts for the raffle if you meet the event conditions.',
    )}</p> : desktop ? <p>{t(
      'Abre esta página en el móvil para participar desde Instagram.',
      'Open this page on your phone to enter through Instagram.',
    )}</p> : <>
      <p>{t(
        'Abre el chat y pulsa «PARTICIPAR SORTEO». Si no aparece, envía SORTEO.',
        'Open the chat and tap “PARTICIPAR SORTEO”. If it is missing, send SORTEO.',
      )}</p>
      {chatUrl ? <a href={chatUrl} rel="noreferrer" className="block rounded-xl bg-primary px-4 py-3 text-center font-semibold text-black">
        {t('Abrir chat para participar', 'Open chat to enter')}
      </a> : failed ? <button type="button" className="underline" onClick={() => setRevision(value => value + 1)}>
        {t('No se pudo preparar el chat. Reintentar', 'Could not prepare chat. Retry')}
      </button> : <p role="status">{t('Preparando el chat…', 'Preparing chat…')}</p>}
    </>}
  </section>
}
