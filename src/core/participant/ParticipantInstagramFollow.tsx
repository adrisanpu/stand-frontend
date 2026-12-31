import { useEffect, useState } from 'react'
import { PublicApiError, publicApi, type ParticipantInstagramState } from '../../api/publicApi'
import { useParticipantLanguage } from './participantLanguage'
import { instagramButtonClass, InstagramIcon } from './PrizeCardHeader'

type Props = {
  gameId: string
  playerToken: string
  username: string | null
  state: ParticipantInstagramState | null
  onChange: (next: ParticipantInstagramState) => void
  dm?: boolean
  followRequired?: boolean
  dmStatus?: ParticipantInstagramState['status'] | null
  onRefresh?: () => void
}

function isSafeIgLink(url: string | null | undefined): url is string {
  if (!url) return false
  try {
    const parsed = new URL(url)
    return parsed.origin === 'https://ig.me' && !parsed.username && !parsed.password
      && /^\/m\/[A-Za-z0-9._]+$/.test(parsed.pathname) && Boolean(parsed.searchParams.get('ref'))
  } catch {
    return false
  }
}

export default function ParticipantInstagramFollow({ gameId, playerToken, username, state, onChange, dm, dmStatus, onRefresh, followRequired = true }: Props) {
  const { language } = useParticipantLanguage()
  const tr = (es: string, en: string) => (language === 'en' ? en : es)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')

  const handle = username ? `@${username.replace(/^@/, '')}` : tr('la cuenta oficial', 'the official account')
  const status = (dm ? dmStatus : state?.status) ?? 'not_linked'
  const claimButtons = dm && state?.claimButtonEnabled === true
  const isFollowing = !dm && (state?.isFollowing === true || status === 'following')
  const desktop = window.matchMedia?.('(hover: hover) and (pointer: fine)')?.matches && !navigator.maxTouchPoints
  const existingLink = isSafeIgLink(state?.chatUrl) ? state.chatUrl : null
  const [preparedLink, setPreparedLink] = useState<string | null>(null)
  const chatUrl = existingLink ?? preparedLink
  const [linkFailed, setLinkFailed] = useState(false)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    if (desktop || isFollowing || existingLink) return
    let cancelled = false
    setPreparedLink(null)
    setLinkFailed(false)
    // A real anchor keeps the app handoff inside the original tap on mobile.
    publicApi.createInstagramLink(gameId, playerToken).then(next => {
      if (cancelled) return
      if (isSafeIgLink(next.chatUrl)) setPreparedLink(next.chatUrl)
      else setLinkFailed(true)
    }).catch(() => { if (!cancelled) setLinkFailed(true) })
    return () => { cancelled = true }
  }, [desktop, isFollowing, existingLink, gameId, playerToken, revision])

  useEffect(() => {
    if (!dm || !onRefresh) return
    const refresh = () => { if (document.visibilityState === 'visible') onRefresh() }
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [dm, onRefresh])

  const verifyFollow = async () => {
    if (checking) return
    setChecking(true)
    setError('')
    try {
      const next = await publicApi.checkInstagramFollow(gameId, playerToken)
      onChange(next)
    } catch (cause) {
      if (cause instanceof PublicApiError && cause.status === 429) {
        setError(tr(
          'Espera unos segundos antes de volver a comprobar.',
          'Wait a few seconds before checking again.',
        ))
      } else {
        setError(tr(
          'No se pudo comprobar tu seguimiento ahora mismo. Vuelve a intentarlo en unos segundos.',
          'Could not verify your follow right now. Please try again in a few seconds.',
        ))
      }
    } finally {
      setChecking(false)
    }
  }

  const notice = desktop && !isFollowing
    ? { tone: 'text-textSub', text: tr(
      'Abre esta página en el móvil para reclamar tu premio.',
      'Open this page on your phone to claim your prize.') }
    : status === 'conflict'
    ? { tone: 'text-red-300', text: tr(
      'Esa cuenta de Instagram ya está vinculada a otro participante en este evento.',
      'That Instagram account is already linked to another participant in this event.') }
    : status === 'not_following'
    ? { tone: 'text-amber-300', text: dm
      ? tr('Sigue la cuenta y pulsa «Ya sigo» en el chat.', 'Follow the account and tap “Ya sigo” in the chat.')
      : tr('Sigue la cuenta y vuelve a comprobar.', 'Follow the account and check again.') }
    : status === 'no_consent'
    ? { tone: 'text-amber-300', text: dm
      ? tr('Instagram no ha permitido la comprobación. Tu premio sigue reservado.',
        'Instagram did not allow verification. Your prize is still reserved.')
      : tr('Envía un mensaje en el chat oficial para poder verificar tu seguimiento.',
        'Send a message in the official chat so we can verify your follow.') }
    : status === 'account_disconnected'
    ? { tone: 'text-amber-300', text: tr(
      'La verificación de Instagram no está disponible temporalmente.',
      'Instagram verification is temporarily unavailable.') }
    : null

  return (
    <section
      aria-label={tr('Verificación de Instagram', 'Instagram verification')}
      className="w-full space-y-2 text-center text-sm"
    >
      {!dm && !isFollowing && followRequired && (
        <p className="font-semibold">{tr(`Sigue a ${handle} para recoger tu premio`, `Follow ${handle} to claim your prize`)}</p>
      )}
      {isFollowing ? (
        <p role="status" className="text-green-300">{tr('Seguimiento verificado.', 'Follow verified.')}</p>
      ) : (
        <>
          {notice && <p role={status === 'conflict' && !desktop ? 'alert' : 'status'} className={notice.tone}>{notice.text}</p>}
          {!desktop && (chatUrl ? (
            <a href={chatUrl} rel="noreferrer" className={instagramButtonClass}>
              <InstagramIcon />
              {tr('Reclamar premio', 'Claim prize')}
            </a>
          ) : linkFailed ? (
            <button type="button" className="underline" onClick={() => setRevision(value => value + 1)}>
              {tr('No se pudo preparar el chat. Reintentar', 'Could not prepare chat. Retry')}
            </button>
          ) : <p role="status">{tr('Preparando el chat…', 'Preparing chat…')}</p>)}
          {!desktop && !dm && (
            <button
              type="button"
              disabled={checking}
              onClick={() => void verifyFollow()}
              className="rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium hover:bg-white/15 disabled:opacity-50"
            >
              {checking
                ? tr('Comprobando…', 'Checking…')
                : tr('Ya lo sigo · Comprobar', 'I follow · Check')}
            </button>
          )}
          <details className="text-xs text-textSub">
            <summary aria-label={tr('Ayuda', 'Help')} title={tr('Ayuda', 'Help')}
              className="mx-auto flex h-8 w-8 cursor-pointer list-none items-center justify-center rounded-full border border-current/40 text-sm font-bold [&::-webkit-details-marker]:hidden">
              ?
            </summary>
            <div className="space-y-2 pt-2 text-left">
              {dm && followRequired && (
                <p>{tr(`Sigue a ${handle} para recoger tu premio. Toca el nombre del chat para seguir la cuenta.`,
                  `Follow ${handle} to claim your prize. Tap the chat name to follow the account.`)}</p>
              )}
              <p>
                {!dm ? tr('Envía un mensaje por el chat y pulsa Comprobar.', 'Send a chat message, then tap Check.')
                  : claimButtons
                  ? tr('Pulsa el botón para recoger tu premio en el chat. Si no aparece, vuelve a abrir el chat desde aquí.',
                    'Tap the prize claim button in the chat. If it is missing, reopen the chat from here.')
                  : tr('Envía PREMIO por el chat y recibe allí tu premio.',
                    'Send PREMIO in the chat to receive your prize there.')}
              </p>
              <p>{tr('¿Sin respuesta? Vuelve a abrir el chat desde aquí. Si persiste, avisa al equipo.',
                'No response? Reopen the chat from here. If it persists, contact staff.')}</p>
              {dm && onRefresh && <button type="button" className="underline" onClick={onRefresh}>
                {tr('Actualizar mis premios', 'Refresh my prizes')}
              </button>}
            </div>
          </details>
        </>
      )}

      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
    </section>
  )
}
