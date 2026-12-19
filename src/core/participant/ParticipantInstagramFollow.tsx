import { useEffect, useState } from 'react'
import { PublicApiError, publicApi, type ParticipantInstagramState } from '../../api/publicApi'
import { useParticipantLanguage } from './participantLanguage'

type Props = {
  gameId: string
  playerToken: string
  username: string | null
  state: ParticipantInstagramState | null
  onChange: (next: ParticipantInstagramState) => void
  dm?: boolean
  dmStatus?: ParticipantInstagramState['status'] | null
  onRefresh?: () => void
}

function isSafeIgLink(url: string | null | undefined): url is string {
  if (!url) return false
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' && parsed.hostname.toLowerCase() === 'ig.me'
  } catch {
    return false
  }
}

export default function ParticipantInstagramFollow({ gameId, playerToken, username, state, onChange, dm, dmStatus, onRefresh }: Props) {
  const { language } = useParticipantLanguage()
  const tr = (es: string, en: string) => (language === 'en' ? en : es)
  const [busy, setBusy] = useState<'link' | 'check' | null>(null)
  const [error, setError] = useState('')

  const handle = username ? `@${username.replace(/^@/, '')}` : tr('la cuenta oficial', 'the official account')
  const status = (dm ? dmStatus : state?.status) ?? 'not_linked'
  const isFollowing = !dm && (state?.isFollowing === true || status === 'following')
  const chatUrl = isSafeIgLink(state?.chatUrl) ? state.chatUrl : null
  const [dmLink, setDmLink] = useState<string | null>(null)
  const [linkFailed, setLinkFailed] = useState(false)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    if (!dm) return
    let cancelled = false
    setDmLink(null)
    setLinkFailed(false)
    // A real anchor keeps the app handoff inside the original tap on mobile.
    publicApi.createInstagramLink(gameId, playerToken).then(next => {
      if (cancelled) return
      if (isSafeIgLink(next.chatUrl)) setDmLink(next.chatUrl)
      else setLinkFailed(true)
    }).catch(() => { if (!cancelled) setLinkFailed(true) })
    return () => { cancelled = true }
  }, [dm, gameId, playerToken, revision])

  useEffect(() => {
    if (!dm || !onRefresh) return
    const refresh = () => { if (document.visibilityState === 'visible') onRefresh() }
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [dm, onRefresh])

  const openInstagramChat = async () => {
    if (busy) return
    setBusy('link')
    setError('')
    try {
      const next = await publicApi.createInstagramLink(gameId, playerToken)
      onChange(next)
      if (isSafeIgLink(next.chatUrl)) {
        window.open(next.chatUrl, '_blank', 'noopener,noreferrer')
      }
    } catch {
      setError(tr(
        'No se pudo preparar el enlace de Instagram. Inténtalo de nuevo.',
        'Could not prepare the Instagram link. Please try again.',
      ))
    } finally {
      setBusy(null)
    }
  }

  const verifyFollow = async () => {
    if (busy) return
    setBusy('check')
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
      setBusy(null)
    }
  }

  return (
    <section
      aria-label={tr('Verificación de Instagram', 'Instagram verification')}
      className="w-full rounded-xl border border-white/15 bg-white/5 p-3 text-left text-sm space-y-2"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-semibold">
          {tr(`Sigue a ${handle} para recoger tu premio`, `Follow ${handle} to claim your prize`)}
        </p>
        {isFollowing && (
          <span role="status" className="shrink-0 rounded-full bg-green-500/20 px-2 py-0.5 text-xs font-medium text-green-300">
            {tr('Verificado', 'Verified')}
          </span>
        )}
      </div>

      {isFollowing ? (
        <p className="text-xs text-green-200/90">
          {tr(
            'Seguimiento verificado.',
            'Follow verified.',
          )}
        </p>
      ) : (
        <>
          {dm ? <div className="space-y-2">
            <p>{tr('Abre el chat en la app de Instagram y envía ', 'Open the chat in the Instagram app and send ')}<strong>PREMIO</strong>.</p>
            <p>{tr(
              `Si aún no sigues a ${handle}, toca el nombre del chat, sigue la cuenta y vuelve para pulsar «Ya sigo».`,
              `If you don’t follow ${handle} yet, tap the chat name, follow the account and return to tap “Ya sigo”.`,
            )}</p>
            <p className="text-xs text-textSub">{tr(
              'Verificaremos el seguimiento automáticamente. Recibirás el QR en el chat y también podrás verlo aquí.',
              'We’ll verify your follow automatically. Your QR will be available in the chat and here.',
            )}</p>
          </div> : <p className="text-xs text-textSub">
            {tr(
              'Envía un mensaje por el chat y pulsa Comprobar.',
              'Send a chat message, then tap Check.',
            )}
          </p>}

          {!dm && status === 'not_following' && (
            <p role="status" className="text-xs text-amber-300">
              {tr(
                `Aún no sigues a ${handle}. Síguela y vuelve a comprobar.`,
                `You are not following ${handle} yet. Follow and check again.`,
              )}
            </p>
          )}
          {status === 'conflict' && (
            <p role="alert" className="text-xs text-red-300">
              {tr(
                'Esa cuenta de Instagram ya está vinculada a otro participante en este evento.',
                'That Instagram account is already linked to another participant in this event.',
              )}
            </p>
          )}
          {dm && status === 'no_consent' && (
            <p role="status" className="text-xs text-amber-300">
              {tr('Instagram no ha permitido la comprobación. Tu premio sigue reservado.',
                'Instagram did not allow verification. Your prize is still reserved.')}
            </p>
          )}
          {!dm && status === 'no_consent' && (
            <p role="status" className="text-xs text-amber-300">
              {tr(
                'Abre el chat oficial de Instagram y envía un mensaje para poder verificar tu seguimiento.',
                'Open the official Instagram chat and send a message so we can verify your follow.',
              )}
            </p>
          )}
          {status === 'account_disconnected' && (
            <p role="status" className="text-xs text-amber-300">
              {tr(
                'La verificación de Instagram no está disponible temporalmente.',
                'Instagram verification is temporarily unavailable.',
              )}
            </p>
          )}

          {dm ? <div className="space-y-2 pt-1">
            {dmLink ? (
              <a href={dmLink} target="_blank" rel="noopener noreferrer"
                className="block rounded-xl bg-primary px-4 py-3 text-center font-semibold text-black">
                {tr('Abrir chat en Instagram', 'Open Instagram chat')}
              </a>
            ) : linkFailed ? (
              <button type="button" className="underline" onClick={() => setRevision(value => value + 1)}>
                {tr('No se pudo preparar el chat. Reintentar', 'Could not prepare chat. Retry')}
              </button>
            ) : <p role="status">{tr('Preparando el chat…', 'Preparing chat…')}</p>}
            <p className="text-xs text-textSub">{tr(
              'Si no recibes respuesta, vuelve a abrir el chat desde aquí y envía PREMIO. Si persiste, avisa al equipo.',
              'No response? Reopen the chat here and send PREMIO. If it persists, contact staff.',
            )}</p>
            {onRefresh && <button type="button" className="underline" onClick={onRefresh}>
              {tr('Actualizar mis premios', 'Refresh my prizes')}
            </button>}
          </div> : <div className="flex flex-wrap items-center gap-2 pt-1">
            {chatUrl ? (
              <a
                href={chatUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border border-primary/40 bg-primary/20 px-3 py-1.5 text-xs font-medium hover:bg-primary/30"
              >
                {tr('Abrir chat en Instagram', 'Open Instagram chat')}
              </a>
            ) : (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void openInstagramChat()}
                className="rounded-lg border border-primary/40 bg-primary/20 px-3 py-1.5 text-xs font-medium hover:bg-primary/30 disabled:opacity-50"
              >
                {busy === 'link'
                  ? tr('Abriendo enlace…', 'Preparing link…')
                  : tr('Abrir chat en Instagram', 'Open Instagram chat')}
              </button>
            )}
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void verifyFollow()}
              className="rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium hover:bg-white/15 disabled:opacity-50"
            >
              {busy === 'check'
                ? tr('Comprobando…', 'Checking…')
                : tr('Ya lo sigo · Comprobar', 'I follow · Check')}
            </button>
          </div>}
        </>
      )}

      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
    </section>
  )
}
