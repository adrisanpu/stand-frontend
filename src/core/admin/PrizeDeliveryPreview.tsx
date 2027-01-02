import { useEffect, useId, useState } from 'react'
import { fetchUserMedia, resolveUserSelectedLogoUrl } from '../../api/userMedia'
import ScratchCard from '../../games/empareja2/ScratchCard'
import { prizePreviewUrl } from '../prizes'
import ParticipantPhonePreview, { type ParticipantPhoneFrame } from '../participant/ParticipantPhonePreview'
import PrizeEmailNotice from '../participant/PrizeEmailNotice'
import RafflePreview from '../participant/RafflePreview'
import { PrizeImage } from '../widgets/PrizePresentation'
import { useOperatorLanguage } from '../shell/operatorLanguage'
import type { PrizeNotification } from './PrizeNotificationSettings'
import type { PrizePreviewState, PreviewPrize } from './prizePreviewTypes'
import ConfigurationPhonePreview, { type ConfigurationPhoneTargets } from './ConfigurationPhonePreview'

function ExampleQr({ compact = false }: { compact?: boolean }) {
  const { t } = useOperatorLanguage()
  return <div className={`mx-auto flex ${compact ? 'h-24 w-24' : 'h-36 w-36'} max-w-full items-center justify-center border border-dashed border-gray-400 bg-white p-3 text-center text-sm text-gray-700`}>
    {t('Ejemplo de QR — no válido', 'Example QR — not valid')}
  </div>
}

function EmailPreview({ prize, logoUrl }: { prize: PreviewPrize; logoUrl?: string | null }) {
  const preview = prizePreviewUrl(prize)
  return <div style={{ background: '#f4f1ed', color: '#171717', fontFamily: 'Arial, Helvetica, sans-serif', padding: '24px 12px' }}>
    <div style={{ maxWidth: 440, margin: 'auto', background: '#fff', border: '1px solid #e8e3dd', borderRadius: 16, textAlign: 'center' }}>
      <div style={{ padding: '28px 24px' }}>
        {logoUrl && <img src={logoUrl} alt="Logo" style={{ display: 'block', maxWidth: '100%', width: 180, margin: '0 auto 16px' }} />}
        <h3 style={{ fontSize: 22, margin: '18px 0 8px' }}>Tu premio te espera</h3>
        <p style={{ fontSize: 14, margin: '0 0 20px' }}>Hola, [nombre].</p>
        <div style={{ background: '#f7f3ed', padding: '22px 14px', borderRadius: 12 }}>
          <p style={{ fontSize: 11, letterSpacing: 2, color: '#666', margin: '0 0 10px' }}>TU PREMIO</p>
          {preview && <img src={preview} alt="" style={{ display: 'block', width: 180, maxWidth: '100%', margin: '0 auto 14px' }} />}
          <p style={{ fontSize: 24, fontWeight: 'bold', margin: 0 }}>{prize.name}</p>
        </div>
        <p style={{ fontSize: 14, lineHeight: 1.6, margin: '18px 0 0' }}>Muestra este QR al personal del evento para recoger tu premio.</p>
        <p style={{ fontSize: 14, lineHeight: 1.6, margin: '18px 0 0' }}>Show this QR code to event staff to collect your reward.</p>
        <p style={{ fontSize: 14, fontWeight: 'bold', margin: '24px 0 12px' }}>Tu QR personal / Your reward QR</p>
        <ExampleQr />
      </div>
      <div style={{ padding: '16px 20px', borderTop: '1px solid #eeeae5', fontSize: 11, lineHeight: 1.6, color: '#777' }}>
        El email no refleja cambios posteriores en el estado del premio.<br />
        This email does not reflect later reward status changes.
      </div>
    </div>
  </div>
}

export default function PrizeDeliveryPreview({ state, channels, gameType, frame, frameStatus, language, phonePreview }: {
  state: PrizePreviewState
  channels: PrizeNotification | null
  gameType: string
  frame: ParticipantPhoneFrame
  frameStatus: 'loading' | 'ready' | 'error'
  language: 'es' | 'en'
  phonePreview?: ConfigurationPhoneTargets
}) {
  const { t } = useOperatorLanguage()
  const [revealedId, setRevealedId] = useState<string | null>(null)
  const [selected, setSelected] = useState('')
  const [tab, setTab] = useState<'phone' | 'email'>('phone')
  const [emailLogo, setEmailLogo] = useState<{ status: 'loading' | 'ready' | 'error'; url: string | null }>({ status: 'loading', url: null })
  const [logoAttempt, setLogoAttempt] = useState(0)
  const tabId = useId()
  const prize = state.prizes.find(item => item.id === selected) ?? state.prizes[0]
  const scratch = gameType === 'EMPAREJA2' && prize
  const raffle = state.status === 'ready' ? state.raffle : undefined
  useEffect(() => {
    if (!channels?.email) setTab('phone')
  }, [channels?.email])
  useEffect(() => {
    if (!channels?.email || tab !== 'email') return
    let active = true
    setEmailLogo({ status: 'loading', url: null })
    void fetchUserMedia().then(media => {
      if (!media?.ok || !media.logo || !Array.isArray(media.logo.items)) throw new Error('Invalid user media')
      const selected = media.logo.items.find(item => item.id === media.logo.selectedId) ?? media.logo.selected
      const url = resolveUserSelectedLogoUrl(media)
      if (media.logo.selectedId && (!selected || selected.contentType !== 'image/png' || !url))
        throw new Error('Selected email logo is unavailable or not PNG')
      if (active) setEmailLogo({ status: 'ready', url })
    }).catch(() => {
      if (active) setEmailLogo({ status: 'error', url: null })
    })
    return () => { active = false }
  }, [channels?.email, tab, logoAttempt])
  const controls = <>
      {state.status === 'ready' && prize && <>
      <label className="space-y-1 text-sm">
        <span className="block">{t('Premio', 'Prize')}</span>
        <select className="w-full rounded-lg border border-current/20 bg-surface p-2 text-textMain"
          value={prize.id} onChange={event => { setSelected(event.target.value); setRevealedId(null) }}>
          {state.prizes.map(item => <option key={item.id} value={item.id}>{item.name}{item.source === 'kivly' ? ' (Kivly)' : ''}</option>)}
        </select>
      </label>
      {prize.source !== 'kivly' && channels?.email && <div role="tablist" aria-label={t('Canal de vista previa', 'Preview channel')} className="flex gap-2"
            onKeyDown={event => {
              const next = event.key === 'Home' ? 'phone' : event.key === 'End' ? 'email'
                : event.key === 'ArrowLeft' || event.key === 'ArrowRight' ? (tab === 'phone' ? 'email' : 'phone') : null
              if (!next) return
              event.preventDefault()
              setTab(next)
              event.currentTarget.querySelector<HTMLButtonElement>(`[data-preview-tab="${next}"]`)?.focus()
            }}>
            {(['phone', 'email'] as const).map(item => <button key={item} type="button" role="tab" aria-selected={tab === item}
              id={`${tabId}-${item}`} data-preview-tab={item} aria-controls={`${tabId}-panel`} tabIndex={tab === item ? 0 : -1}
              className={`min-h-11 rounded-xl px-3 py-2 text-sm ${tab === item ? 'bg-primary font-semibold text-black' : 'bg-surface text-textMain'}`}
              onClick={() => setTab(item)}>{item === 'phone' ? t('Móvil', 'Phone') : t('Email', 'Email')}</button>)}
          </div>}
      </>}
  </>
  const content = <>
    {state.status === 'loading' && <p role="status">{t('Cargando premios…', 'Loading prizes…')}</p>}
    {state.status === 'error' && <p role="alert">{t('No se pudieron cargar los premios para la vista previa.', 'Could not load prizes for the preview.')}</p>}
    {state.status === 'ready' && !prize && !raffle && <p>{t('Asigna un premio a una condición para previsualizarlo.', 'Assign a prize to a condition to preview it.')}</p>}
    {state.status === 'ready' && (prize || raffle) && (prize?.source === 'kivly'
      ? <p role="status">{t('La vista previa de premios Kivly no está disponible.', 'Preview is not available for Kivly prizes.')}</p>
      : !channels ? <p role="status">{t('Esperando los canales de entrega…', 'Waiting for delivery channels…')}</p>
        : <>
          <div id={`${tabId}-panel`} className={phonePreview ? 'h-full' : undefined} role={channels.email ? 'tabpanel' : undefined}
            aria-labelledby={channels.email ? `${tabId}-${tab}` : undefined}>
          {tab === 'email' && channels.email && prize ? <>
            {emailLogo.status === 'loading' && <p role="status">{t('Cargando logo del correo…', 'Loading email logo…')}</p>}
            {emailLogo.status === 'error' && <div role="alert">
              <p>{t('No se pudo cargar el logo seleccionado para el correo; debe estar disponible en PNG.', 'Could not load the selected email logo; it must be available as a PNG.')}</p>
              <button type="button" className="underline" onClick={() => setLogoAttempt(value => value + 1)}>{t('Reintentar', 'Retry')}</button>
            </div>}
            {emailLogo.status === 'ready' && <EmailPreview prize={prize} logoUrl={emailLogo.url} />}
          </> : <>
            {frameStatus === 'loading' && <p role="status">{t('Cargando apariencia…', 'Loading appearance…')}</p>}
            {frameStatus === 'error' && <p role="alert">{t('No se pudo cargar la apariencia de la partida. Recarga el formulario desde Registro.', 'Could not load the event appearance. Reload the form from Registration.')}</p>}
            {frameStatus === 'ready' && <ParticipantPhonePreview gameType={gameType} screen="play" language={language} {...frame}
                label={t('Vista previa del premio en móvil', 'Phone prize preview')}>
                <section className="space-y-3">
                  {scratch && prize ? <>
                    <ScratchCard key={prize.id} english={language === 'en'} prizeName={prize.name} preview
                      message={channels.play ? undefined : channels.email
                        ? t('Revisa tu correo para ver tu premio.', 'Check your email for your prize.')
                        : t('Sigue la cuenta y abre el chat para recibir tu premio.', 'Follow the account and open the chat to receive your prize.')}
                      revealed={revealedId === prize.id} onReveal={() => setRevealedId(prize.id)} />
                    {revealedId === prize.id && <button type="button" className="underline" onClick={() => setRevealedId(null)}>
                      {t('Repetir rasca', 'Try scratching again')}
                    </button>}
                  </> : <>
                  <h2 className="text-lg font-bold">{language === 'es' ? 'Tus premios' : 'Your prizes'}</h2>
                  {prize && <article className={`flex flex-col items-center gap-2 rounded-xl border p-3 text-center ${
                    ['STACK', 'BASKET', 'DRIVE', 'CROSS'].includes(gameType) ? 'border-white/10 bg-black/20' : 'border-current/20'
                  }`}>
                    <PrizeImage prize={prize} animated className={raffle ? 'h-20 w-20' : 'h-28 w-28'} />
                    <h3 className="w-full break-words font-semibold">{prize.name}</h3>
                    {channels.play ? <ExampleQr compact={!!raffle} /> : channels.email ? <PrizeEmailNotice />
                      : <p>{t('Sigue la cuenta y abre el chat para recibir tu premio.', 'Follow the account and open the chat to receive your prize.')}</p>}
                  </article>}
                  </>}
                  {raffle && <RafflePreview prize={raffle} instagram={channels.instagram === true} language={language} />}
                </section>
              </ParticipantPhonePreview>}
          </>}
          </div>
        </>)}
  </>
  const footer = <p className="text-xs text-textSub">{raffle
    ? t('Vista previa: no genera premios ni inscripciones reales.', 'Preview: no real prizes or entries are generated.')
    : t('Ejemplo de un premio adjudicado; no genera ni entrega premios reales.', 'Example of an awarded prize; no real prizes are generated or delivered.')}</p>
  if (phonePreview) return <ConfigurationPhonePreview targets={phonePreview} controls={controls} footer={footer}>{content}</ConfigurationPhonePreview>
  return <aside aria-label={t('Vista previa de entrega', 'Delivery preview')}
    className="configuration-panel flex flex-col gap-3 lg:overflow-y-auto">
    <h3 className="font-semibold">{t('Vista previa de entrega', 'Delivery preview')}</h3>
    {footer}
    {controls}
    {content}
  </aside>
}
