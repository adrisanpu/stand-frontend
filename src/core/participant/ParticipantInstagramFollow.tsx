import { useState } from 'react'
import { PublicApiError, publicApi, type ParticipantInstagramState } from '../../api/publicApi'
import { useParticipantLanguage } from './participantLanguage'

type Props = {
  gameId: string
  playerToken: string
  username: string | null
  state: ParticipantInstagramState | null
  onChange: (next: ParticipantInstagramState) => void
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

export default function ParticipantInstagramFollow({ gameId, playerToken, username, state, onChange }: Props) {
  const { language } = useParticipantLanguage()
  const tr = (es: string, en: string) => (language === 'en' ? en : es)
  const [busy, setBusy] = useState<'link' | 'check' | null>(null)
  const [error, setError] = useState('')

  const handle = username ? `@${username.replace(/^@/, '')}` : tr('la cuenta oficial', 'the official account')
  const status = state?.status ?? 'not_linked'
  const isFollowing = state?.isFollowing === true || status === 'following'
  const chatUrl = isSafeIgLink(state?.chatUrl) ? state.chatUrl : null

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
          {tr(`Requisito de premio: seguir a ${handle}`, `Prize requirement: follow ${handle}`)}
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
            `¡Listo! Hemos verificado que sigues a ${handle}${state?.igUsername ? ` como @${state.igUsername}` : ''}.`,
            `All set! We verified that you follow ${handle}${state?.igUsername ? ` as @${state.igUsername}` : ''}.`,
          )}
        </p>
      ) : (
        <>
          <p className="text-xs text-textSub">
            {tr(
              `Puedes jugar igualmente, pero para optar a premios con este requisito debes seguir a ${handle} antes de completar la partida o el cierre. Abre el chat de Instagram desde el móvil, sigue la cuenta y envía un saludo; después pulsa Comprobar.`,
              `You can still play, but to be eligible for prizes with this requirement you must follow ${handle} before finishing or event close. Open the Instagram chat on mobile, follow the account and send a quick message, then tap Check.`,
            )}
          </p>

          {status === 'not_following' && (
            <p role="status" className="text-xs text-amber-300">
              {tr(
                `Cuenta vinculada${state?.igUsername ? ` (@${state.igUsername})` : ''}, pero todavía no figuras siguiendo a ${handle}. Síguela y pulsa Comprobar.`,
                `Account linked${state?.igUsername ? ` (@${state.igUsername})` : ''}, but you are not following ${handle} yet. Follow the account and tap Check.`,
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
          {status === 'no_consent' && (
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

          <div className="flex flex-wrap items-center gap-2 pt-1">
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
          </div>
        </>
      )}

      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
    </section>
  )
}
