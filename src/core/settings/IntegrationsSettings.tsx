import IconButton from '../ui/IconButton'
import { useCallback, useEffect, useRef, useState } from 'react'
import { kivlyApi, type KivlyAccountConnection, type KivlyClubSettings } from '../../api/kivlyApi'
import { instagramApi, type InstagramConnection } from '../../api/instagramApi'
import { useOperatorLanguage } from '../shell/operatorLanguage'
import { PRIVACY_POLICY_URL } from '../ui/gameLegalCopy'
import SaveButton from '../ui/SaveButton'

type Props = { onBack: () => void; onClose: () => void; embedded?: boolean }

function defaultClub(connection: KivlyAccountConnection): KivlyClubSettings {
  return {
    clubName: connection.clubSettings?.clubName || connection.locations[0]?.name || '',
    privacyUrl: connection.clubSettings?.privacyUrl || new URL(PRIVACY_POLICY_URL, window.location.origin).href,
    termsUrl: connection.clubSettings?.termsUrl || new URL('/pages/legal.html', window.location.origin).href,
    ...(connection.clubSettings?.storefrontUrl !== undefined ? { storefrontUrl: connection.clubSettings.storefrontUrl } : {}),
  }
}

function connectionError(cause: unknown, t: (spanish: string, english?: string) => string) {
  const status = cause && typeof cause === 'object' && 'status' in cause ? cause.status : undefined
  if (status === 404) return t(
    'La ruta de Kivly no está disponible en el backend. Despliega la versión del backend que incluye /v2/kivly.',
    'The Kivly endpoint is not available on the backend. Deploy the backend version that includes /v2/kivly.',
  )
  if (status === 401 || status === 403) return t(
    'Tu sesión no está autorizada. Vuelve a iniciar sesión e inténtalo de nuevo.',
    'Your session is not authorized. Sign in again and retry.',
  )
  return t('No se pudo comprobar la conexión con Kivly. Vuelve a intentarlo.', 'Could not check the Kivly connection. Try again.')
}

export default function IntegrationsSettings({ onBack, onClose, embedded = false }: Props) {
  const { t } = useOperatorLanguage()
  const text = useRef(t)
  text.current = t
  const [connection, setConnection] = useState<KivlyAccountConnection | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')
  const [confirmDisconnect, setConfirmDisconnect] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [club, setClub] = useState<KivlyClubSettings | null>(null)
  const generation = useRef(0)

  const [igConn, setIgConn] = useState<InstagramConnection | null>(null)
  const [igLoading, setIgLoading] = useState(true)
  const [igBusy, setIgBusy] = useState(false)
  const [igOpen, setIgOpen] = useState(false)
  const [igSelectedId, setIgSelectedId] = useState('')
  const [igConfirmDisconnect, setIgConfirmDisconnect] = useState(false)
  const [igMessage, setIgMessage] = useState('')
  const [igError, setIgError] = useState('')
  const igGeneration = useRef(0)
  const igCallbackHandled = useRef(false)

  const refreshInstagram = useCallback(async () => {
    const current = ++igGeneration.current
    setIgLoading(true)
    try {
      const next = await instagramApi.getConnection()
      if (current !== igGeneration.current) return null
      setIgConn(next)
      setIgSelectedId(next.igAccountId || next.accounts[0]?.id || '')
      setIgError('')
      return next
    } catch {
      if (current === igGeneration.current) {
        setIgError(text.current(
          'No se pudo comprobar la conexión con Instagram. Vuelve a intentarlo.',
          'Could not check the Instagram connection. Try again.',
        ))
      }
      return null
    } finally {
      if (current === igGeneration.current) setIgLoading(false)
    }
  }, [])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const code = params.get('code')
    const state = params.get('state')
    if (code && state && !igCallbackHandled.current) {
      igCallbackHandled.current = true
      setIgOpen(true)
      setIgBusy(true)
      setIgError('')
      setIgMessage('')
      params.delete('code')
      params.delete('state')
      const cleanSearch = params.toString()
      window.history.replaceState({}, '', `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`)
      void instagramApi.completeConnect(code, state).then(({ connection: next, warning }) => {
        setIgConn(next)
        setIgSelectedId(next.igAccountId || next.accounts[0]?.id || '')
        setIgLoading(false)
        setIgMessage(
          next.status === 'pending_selection'
            ? text.current('Selecciona la cuenta profesional de Instagram que deseas conectar.', 'Select the professional Instagram account you want to connect.')
            : text.current('Instagram conectado correctamente.', 'Instagram connected successfully.')
              + (warning ? ` ${text.current('No se pudo confirmar la suscripción automática al webhook.', 'Automatic webhook subscription could not be confirmed.')}` : ''),
        )
      }).catch(() => {
        setIgError(text.current(
          'No se pudo completar la conexión con Instagram. Vuelve a intentarlo.',
          'Could not complete the Instagram connection. Please try again.',
        ))
        void refreshInstagram()
      }).finally(() => setIgBusy(false))
      return () => { igGeneration.current += 1 }
    }
    void refreshInstagram()
    return () => { igGeneration.current += 1 }
  }, [refreshInstagram])

  const startInstagramConnect = async () => {
    if (igBusy) return
    setIgBusy(true)
    setIgError('')
    setIgMessage('')
    try {
      const authorizeUrl = await instagramApi.startConnect()
      window.location.assign(authorizeUrl)
    } catch {
      setIgError(text.current(
        'No se pudo iniciar la conexión con Instagram. Comprueba la configuración de Meta en el backend.',
        'Could not start Instagram connection. Check the Meta configuration on the backend.',
      ))
      setIgBusy(false)
    }
  }

  const saveInstagramAccount = async () => {
    if (igBusy || !igSelectedId) return
    setIgBusy(true)
    setIgError('')
    setIgMessage('')
    try {
      const next = await instagramApi.selectAccount(igSelectedId)
      setIgConn(next)
      setIgMessage(text.current('Cuenta de Instagram seleccionada.', 'Instagram account selected.'))
    } catch {
      setIgError(text.current(
        'No se pudo guardar la cuenta de Instagram seleccionada.',
        'Could not save the selected Instagram account.',
      ))
    } finally {
      setIgBusy(false)
    }
  }

  const disconnectInstagram = async () => {
    if (igBusy) return
    setIgBusy(true)
    setIgError('')
    setIgMessage('')
    try {
      const { connection: next, warning } = await instagramApi.disconnect()
      setIgConn(next)
      setIgConfirmDisconnect(false)
      setIgMessage(text.current('Instagram desconectado.', 'Instagram disconnected.')
        + (warning ? ` ${text.current('La limpieza de la credencial anterior requiere soporte.', 'Cleanup of the previous credential requires support.')}` : ''))
    } catch {
      setIgError(text.current(
        'No se pudo desconectar Instagram. Comprueba el estado antes de reintentar.',
        'Could not disconnect Instagram. Check its state before retrying.',
      ))
    } finally {
      setIgBusy(false)
    }
  }

  const refresh = useCallback(async () => {
    const current = ++generation.current
    setLoading(true)
    try {
      const next = await kivlyApi.getAccountConnection()
      if (current !== generation.current) return null
      setConnection(next)
      setClub(defaultClub(next))
      setError('')
      return next
    } catch (cause) {
      if (current === generation.current) setError(connectionError(cause, text.current))
      return null
    } finally {
      if (current === generation.current) setLoading(false)
    }
  }, [])
  useEffect(() => {
    void refresh()
    return () => { generation.current += 1 }
  }, [refresh])

  const updateConnection = async (disconnect: boolean) => {
    if (busy) return
    if (!disconnect && (!clientId.trim() || !clientSecret.trim())) {
      setError(t('Introduce client_id y client_secret.', 'Enter client_id and client_secret.'))
      return
    }
    setBusy(true)
    setError('')
    setMessage('')
    const id = clientId.trim()
    const secret = clientSecret
    setClientId('')
    setClientSecret('')
    try {
      const warning = disconnect ? await kivlyApi.disconnectAccount() : await kivlyApi.connectAccount(id, secret)
      const next = await refresh()
      if (!next) return
      if (next.connected !== !disconnect) {
        setError(t('El estado de conexión no coincide con el cambio solicitado. Compruébalo antes de reintentar.',
          'Connection state does not match the requested change. Check it before retrying.'))
        return
      }
      if (!disconnect) {
        try {
          const defaults = defaultClub(next)
          await kivlyApi.saveClubSettings(defaults)
          setClub(defaults)
        } catch {
          setError(t('Kivly está conectado, pero no se pudo guardar la configuración del club. Pulsa «Guardar web del club» para reintentar.',
            'Kivly is connected, but club settings could not be saved. Press “Save club website” to retry.'))
          return
        }
      }
      setConfirmDisconnect(false)
      setMessage(t('Conexión actualizada.', 'Connection updated.')
        + (warning ? ` ${t('La limpieza de la credencial anterior requiere soporte.', 'Cleanup of the previous credential requires support.')}` : ''))
    } catch {
      setError(t('No se pudo actualizar la conexión con Kivly. Comprueba el estado antes de reintentar.',
        'Could not update the Kivly connection. Check its state before retrying.'))
    } finally { setBusy(false) }
  }

  const saveClub = async () => {
    if (!club || busy) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const saved = { ...club, storefrontUrl: club.storefrontUrl?.trim() ?? '' }
      await kivlyApi.saveClubSettings(saved)
      setClub(saved)
      setMessage(t('Web del club guardada para todos tus STACK.', 'Club website saved for all your STACK games.'))
    } catch {
      setError(t('No se pudo guardar la web del club. Usa el origen HTTPS de tu negocio en kivly.store.',
        'Could not save the club website. Use your business HTTPS origin on kivly.store.'))
    } finally { setBusy(false) }
  }
  const field = 'w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm'
  const action = 'rounded-xl border border-primary/30 bg-primary/20 px-3 py-2 text-sm hover:bg-primary/30 disabled:opacity-50'

  const kivlyPanel = (
    <div className={embedded ? 'card w-full p-4 flex flex-col' : 'flex flex-col'}>
      <details className="rounded-xl border border-white/10" onToggle={(event) => {
        if (!event.currentTarget.open) { setClientId(''); setClientSecret(''); setConfirmDisconnect(false) }
      }}>
        <summary className="cursor-pointer p-3">
          <span className="inline-flex items-center gap-3 align-middle">
            <img src="/images/kivly-logo.svg" alt="Kivly" className="h-6 w-auto" />
            {loading ? <span role="status" className="text-xs">{t('Comprobando...', 'Checking...')}</span>
              : connection && <span role="status" className={`text-xs ${connection.connected ? 'text-green-300' : 'text-textSub'}`}>
                <span aria-hidden="true">{connection.connected ? '● ' : '○ '}</span>{connection.connected ? t('Conectado', 'Connected') : t('Desconectado', 'Not connected')}
              </span>}
            {embedded && <span className="w-full text-sm text-textSub">
              {t('Gestiona la conexión y la web de tu club para STACK.', 'Manage your club connection and website for STACK.')}
            </span>}
          </span>
        </summary>
        <div className="space-y-3 border-t border-white/10 p-3">
          {!loading && connection && !connection.connected && <form onSubmit={(event) => { event.preventDefault(); void updateConnection(false) }}>
            <fieldset disabled={busy} className="space-y-3">
              <label className="block text-xs">client_id
                <input className={field} autoComplete="off" value={clientId} onChange={(event) => setClientId(event.target.value)} required />
              </label>
              <label className="block text-xs">client_secret
                <input className={field} type="password" autoComplete="new-password" value={clientSecret} onChange={(event) => setClientSecret(event.target.value)} required />
              </label>
              <button type="submit" className={action}>{t('Conectar Kivly', 'Connect Kivly')}</button>
            </fieldset>
          </form>}
          {!loading && connection?.connected && <>
            <p className="text-sm font-medium">{connection.locations.find((item) => item.id === connection.locationId)?.name}</p>
            <button type="button" disabled={busy} className="text-sm text-red-300 underline" onClick={() => setConfirmDisconnect(true)}>
              {t('Desconectar', 'Disconnect')}
            </button>
            <a href="https://getkivly.com/auth/login" target="_blank" rel="noopener noreferrer" className="block text-sm text-primary underline">
              {t('Acceder a Kivly', 'Open Kivly')}
            </a>
            {club && <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); void saveClub() }}>
              <label className="block text-xs">{t('Web oficial del club Kivly', 'Official Kivly club website')}
                <input type="url" disabled={busy} className={field} placeholder="https://tu-negocio.kivly.store"
                  value={club.storefrontUrl ?? ''} onChange={(event) => setClub({ ...club, storefrontUrl: event.target.value })} />
              </label>
              <p className="text-xs text-textSub">{t('Compartida por todos tus STACK. Solo el origen, sin rutas ni identificadores.', 'Shared by all your STACK games. Origin only, without paths or identifiers.')}</p>
              <SaveButton type="submit" disabled={busy}>{t('Guardar web del club', 'Save club website')}</SaveButton>
            </form>}
          </>}
          {confirmDisconnect && <div className="space-y-2 text-sm">
            <p>{t('Desconectar afecta a todos tus juegos STACK y no revoca las credenciales en Kivly.', 'Disconnecting affects all your STACK games and does not revoke credentials in Kivly.')}</p>
            <button type="button" disabled={busy} className="text-red-300 underline" onClick={() => void updateConnection(true)}>{t('Confirmar desconexión', 'Confirm disconnection')}</button>
            <button type="button" disabled={busy} className="ml-3 underline" onClick={() => setConfirmDisconnect(false)}>{t('Cancelar', 'Cancel')}</button>
          </div>}
        </div>
      </details>
      {busy && <p role="status" className="mt-2 text-sm">{t('Procesando Kivly...', 'Processing Kivly...')}</p>}
      {message && <p role="status" className="mt-2 text-sm">{message}</p>}
      {error && <div role="alert" className="mt-2 text-sm text-red-300">
        <p>{error}</p>
        <button type="button" disabled={busy} className="underline" onClick={() => void refresh()}>{t('Comprobar conexión', 'Check connection')}</button>
      </div>}
    </div>
  )

  const instagramError = igError && <div role="alert" className="mt-2 text-sm text-red-300">
    <p>{igError}</p>
    <button type="button" disabled={igBusy || igLoading} className="underline" onClick={() => void refreshInstagram()}>
      {t('Comprobar conexión de Instagram', 'Check Instagram connection')}
    </button>
  </div>

  const instagramPanel = (
    <div className={embedded ? 'card w-full p-4 flex flex-col' : 'flex flex-col'}>
      <details
        open={igOpen}
        className="rounded-xl border border-white/10"
        onToggle={(event) => {
          setIgOpen(event.currentTarget.open)
          if (!event.currentTarget.open) setIgConfirmDisconnect(false)
        }}
      >
        <summary className="cursor-pointer p-3">
          <span className="inline-flex items-center gap-3 align-middle">
            <img src="/images/instagram-logo.svg" alt="Instagram" className="h-6 w-6 shrink-0" />
            <span className="text-sm font-semibold">Instagram</span>
            {igLoading ? (
              <span role="status" className="text-xs">{t('Comprobando...', 'Checking...')}</span>
            ) : igConn && (
              <span role="status" className={`text-xs ${igConn.connected ? 'text-green-300' : igConn.status === 'pending_selection' ? 'text-amber-300' : 'text-textSub'}`}>
                <span aria-hidden="true">{igConn.connected ? '● ' : '○ '}</span>
                {igConn.connected
                  ? `${t('Conectado', 'Connected')}${igConn.username ? ` (@${igConn.username})` : ''}`
                  : igConn.status === 'pending_selection'
                    ? t('Pendiente de seleccionar cuenta', 'Account selection required')
                    : t('Desconectado', 'Not connected')}
              </span>
            )}
            {embedded && <span className="w-full text-sm text-textSub">
              {t('Verifica seguidores para los premios y consulta su evolución.', 'Verify followers for prizes and track follower growth.')}
            </span>}
          </span>
        </summary>
        {igOpen && <div className="space-y-3 border-t border-white/10 p-3">
          <p className="text-xs text-textSub">
            {t(
              'Conecta tu cuenta profesional de Instagram (Empresa o Creador) para exigir seguimiento verificado en premios de STACK, BASKET, DRIVE y CROSS, y ver la evolución de seguidores en cada evento.',
              'Connect your professional Instagram account (Business or Creator) to require verified follows on STACK, BASKET, DRIVE and CROSS prizes, and track follower growth per event.',
            )}
          </p>
          {!igLoading && igConn && !igConn.configured && !igConn.connected && (
            <p className="text-xs text-amber-300">
              {t(
                'La integración de Meta aún no está configurada en el backend.',
                'The Meta integration is not configured on the backend yet.',
              )}
            </p>
          )}
          {!igLoading && igConn && !igConn.connected && igConn.status === 'disconnected' && (
            <button
              type="button"
              disabled={igBusy || !igConn.configured}
              className={action}
              onClick={() => void startInstagramConnect()}
            >
              {t('Conectar Instagram', 'Connect Instagram')}
            </button>
          )}
          {!igLoading && igConn?.status === 'pending_selection' && (
            <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void saveInstagramAccount() }}>
              <label className="block text-xs">
                {t('Selecciona una cuenta profesional de Instagram', 'Select a professional Instagram account')}
                <select
                  className={`${field} mt-1`}
                  disabled={igBusy}
                  value={igSelectedId}
                  onChange={(event) => setIgSelectedId(event.target.value)}
                >
                  {igConn.accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.username ? `@${account.username}` : account.id}
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit" disabled={igBusy || !igSelectedId} className={action}>
                {t('Guardar cuenta', 'Save account')}
              </button>
            </form>
          )}
          {!igLoading && igConn?.connected && (
            <div className="space-y-2">
              <p className="text-sm font-medium">
                {igConn.username ? `@${igConn.username}` : igConn.igAccountId}
              </p>
              <p className="text-xs text-textSub">
                {igConn.webhookSubscribed
                  ? t('Webhook activo para verificar seguidores en tiempo real.', 'Webhook active for real-time follower verification.')
                  : t('Webhook pendiente de suscripción. Reconecta para reintentar.', 'Webhook subscription pending. Reconnect to retry.')}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={igBusy || !igConn.configured}
                  className={action}
                  onClick={() => void startInstagramConnect()}
                >
                  {t('Reconectar', 'Reconnect')}
                </button>
                <button
                  type="button"
                  disabled={igBusy}
                  className="text-sm text-red-300 underline"
                  onClick={() => setIgConfirmDisconnect(true)}
                >
                  {t('Desconectar', 'Disconnect')}
                </button>
              </div>
            </div>
          )}
          {igConfirmDisconnect && (
            <div className="space-y-2 text-sm">
              <p>
                {t(
                  'Desconectar impide verificar nuevos seguidores de Instagram en tus eventos activos. Los premios ya adjudicados no se modifican.',
                  'Disconnecting stops verifying new Instagram followers on active events. Previously awarded prizes remain unchanged.',
                )}
              </p>
              <button type="button" disabled={igBusy} className="text-red-300 underline" onClick={() => void disconnectInstagram()}>
                {t('Confirmar desconexión', 'Confirm disconnection')}
              </button>
              <button type="button" disabled={igBusy} className="ml-3 underline" onClick={() => setIgConfirmDisconnect(false)}>
                {t('Cancelar', 'Cancel')}
              </button>
            </div>
          )}
          {igBusy && <p role="status" className="text-sm">{t('Procesando Instagram...', 'Processing Instagram...')}</p>}
          {igMessage && <p role="status" className="text-sm">{igMessage}</p>}
          {!embedded && instagramError}
        </div>}
      </details>
      {embedded && instagramError}
    </div>
  )

  if (embedded) {
    return (
      <div role="region" aria-label={t('Conexiones disponibles', 'Available connections')}
        className="admin-connections mx-auto grid max-w-5xl items-start gap-5 lg:grid-cols-2">
        {kivlyPanel}
        {instagramPanel}
      </div>
    )
  }

  return <div role="dialog" aria-modal={true}
    aria-labelledby="integrations-title" className="fixed inset-0 z-50 flex items-center justify-center p-6">
    <div className="absolute inset-0 bg-black/70" onClick={() => { if (!busy) onClose() }} aria-hidden="true" />
    <div className="relative card w-full p-4 flex flex-col max-w-3xl max-h-[90vh]">
      <header className="flex items-center gap-2 mb-3">
        <button type="button" disabled={busy} onClick={onBack} className="p-2 rounded-full hover:bg-white/10" aria-label={t('Volver', 'Back')}>←</button>
        <h2 id="integrations-title" className="text-xl font-semibold">{t('Integraciones', 'Integrations')}</h2>
        <IconButton icon="remove" label={t('Cerrar configuración', 'Close settings')} type="button" disabled={busy} onClick={onClose} className="ml-auto" />
      </header>
      <div className="overflow-y-auto grid gap-4 sm:grid-cols-2 items-start">
        {kivlyPanel}
        {instagramPanel}
      </div>
    </div>
  </div>
}
