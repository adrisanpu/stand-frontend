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
    return parsed.origin === 'https://ig.me' && !parsed.username && !parsed.password
      && /^\/m\/[A-Za-z0-9._]+$/.test(parsed.pathname) && Boolean(parsed.searchParams.get('ref'))
  } catch {
    return false
  }
}

export default function ParticipantInstagramFollow({ gameId, playerToken, username, state, onChange, dm, dmStatus, onRefresh }: Props) {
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
      ) : desktop ? (
        <p role="status" className="text-sm text-textSub">
          {tr(
            'Abre la página de tu premio en el móvil para continuar en la app de Instagram. El enlace al chat no funciona en Instagram Web.',
            'Open your prize page on your phone to continue in the Instagram app. The chat link does not work on Instagram Web.',
          )}
        </p>
      ) : (
        <>
          {dm ? <p>
            {claimButtons ? <>
              {tr('Pulsa el botón para recoger tu premio en el chat. Si no aparece, envía ',
                'Tap the prize claim button in the chat. If it is missing, send ')}
              <strong>PREMIO</strong>.
            </> : <>
              {tr('Envía ', 'Send ')}<strong>PREMIO</strong>
              {tr(' por el chat y recibe allí tu premio.', ' in the chat to receive your prize there.')}
            </>}
          </p> : <p className="text-xs text-textSub">
            {tr(
              'Envía un mensaje por el chat y pulsa Comprobar.',
              'Send a chat message, then tap Check.',
            )}
          </p>}

          {status === 'not_following' && (
            <p role="status" className="text-xs text-amber-300">
              {dm ? tr(
                'Premio reservado. Sigue la cuenta y pulsa «Ya sigo» en el chat.',
                'Prize reserved. Follow the account and tap “Ya sigo” in the chat.',
              ) : tr(
                'Sigue la cuenta y vuelve a comprobar.',
                'Follow the account and check again.',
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

          <div className="space-y-2 pt-1">
            {chatUrl ? (
              <a href={chatUrl} rel="noreferrer"
                className="block rounded-xl bg-primary px-4 py-3 text-center font-semibold text-black">
                {tr('Abrir chat en Instagram', 'Open Instagram chat')}
              </a>
            ) : linkFailed ? (
              <button type="button" className="underline" onClick={() => setRevision(value => value + 1)}>
                {tr('No se pudo preparar el chat. Reintentar', 'Could not prepare chat. Retry')}
              </button>
            ) : <p role="status">{tr('Preparando el chat…', 'Preparing chat…')}</p>}
            {dm && <details className="text-xs text-textSub">
              <summary className="cursor-pointer">{tr('¿Necesitas ayuda?', 'Need help?')}</summary>
              <p className="pt-1">{tr(
                'Para seguir la cuenta, toca el nombre del chat. Si no recibes respuesta, vuelve a abrirlo desde aquí y envía PREMIO. Si persiste, avisa al equipo.',
                'To follow the account, tap the chat name. No response? Reopen the chat here and send PREMIO. If it persists, contact staff.',
              )}</p>
            </details>}
            {dm && onRefresh && <button type="button" className="underline" onClick={onRefresh}>
              {tr('Actualizar mis premios', 'Refresh my prizes')}
            </button>}
            {!dm && <button
              type="button"
              disabled={checking}
              onClick={() => void verifyFollow()}
              className="rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium hover:bg-white/15 disabled:opacity-50"
            >
              {checking
                ? tr('Comprobando…', 'Checking…')
                : tr('Ya lo sigo · Comprobar', 'I follow · Check')}
            </button>}
          </div>
        </>
      )}

      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
    </section>
  )
}
