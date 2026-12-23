import { useEffect, useState, type ReactNode } from 'react'
import { fetchSharedPrizeCatalog, saveSharedPrizeCatalog, type SharedPrize } from '../../api/sharedPrizeCatalog'
import PrizeModelPicker from '../widgets/PrizeModelPicker'
import { missingPrizePreview } from '../prizes'
import { useOperatorLanguage } from '../shell/operatorLanguage'
import { AdminIconButton } from './AdminIcon'

const fieldClass = 'h-9 min-w-0 rounded-lg border border-current/20 bg-surface px-3 text-sm'

type CatalogControls = {
  catalog: SharedPrize[]
  actions: (id: string) => ReactNode
  add: ReactNode
  editor?: { prizeId: string; content: ReactNode }
  busy: boolean
}

export default function SharedPrizeCatalog({ onSaved, children, disabled = false }: {
  onSaved?: () => void
  children: (controls: CatalogControls) => ReactNode
  disabled?: boolean
}) {
  const { t } = useOperatorLanguage()
  const [catalog, setCatalog] = useState<SharedPrize[]>([])
  const [revision, setRevision] = useState(0)
  const [draft, setDraft] = useState<SharedPrize | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [reload, setReload] = useState(0)
  const creating = !!draft && !catalog.some(prize => prize.id === draft.id)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    void fetchSharedPrizeCatalog().then(result => {
      if (cancelled) return
      setCatalog(result.catalog)
      setRevision(result.revision)
    }).catch(() => {
      if (!cancelled) setError(t('No se pudo cargar el catálogo general.', 'Could not load the shared catalog.'))
    }).finally(() => {
      if (!cancelled) setLoading(false)
    })
    return () => { cancelled = true }
  }, [reload, t])

  const edit = (prize?: SharedPrize) => {
    setError('')
    setMessage('')
    setDraft(prize ? { ...prize } : { id: crypto.randomUUID(), name: '', modelId: null, imageKey: null, imageUrl: null })
  }

  const save = async () => {
    if (!draft || busy || missingPrizePreview(draft)) return
    const name = draft.name.trim()
    if (!name) {
      setError(t('Escribe el nombre del premio.', 'Enter a prize name.'))
      return
    }
    if (catalog.some(prize => prize.id !== draft.id && prize.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setError(t('Ya existe un premio con ese nombre.', 'A prize with that name already exists.'))
      return
    }
    const next = catalog.some(prize => prize.id === draft.id)
      ? catalog.map(prize => prize.id === draft.id ? { ...draft, name } : prize)
      : [...catalog, { ...draft, name }]
    setBusy(true)
    setError('')
    try {
      const nextRevision = await saveSharedPrizeCatalog(next, revision)
      setCatalog(next)
      setRevision(nextRevision)
      onSaved?.()
      setDraft(null)
      setMessage(t('Premio guardado en el catálogo general.', 'Prize saved to the shared catalog.'))
    } catch (cause) {
      const code = cause instanceof Error ? cause.message : ''
      const errorCode = cause instanceof Error && 'code' in cause ? cause.code : undefined
      if (errorCode === 'SharedPrizeCatalogSyncFailed') {
        try {
          const refreshed = await fetchSharedPrizeCatalog()
          setCatalog(refreshed.catalog)
          setRevision(refreshed.revision)
          onSaved?.()
          setDraft(null)
          setMessage(t('Catálogo guardado y cambios aplicados a las partidas existentes.',
            'Catalog saved and changes applied to existing events.'))
        } catch {
          setError(t('El catálogo se guardó, pero no se pudieron actualizar todas las partidas. Recarga para reintentar.',
            'The catalog was saved, but not all events could be updated. Reload to retry.'))
        }
        return
      }
      setError(code.includes('Changed')
        ? t('El catálogo cambió en otra sesión. Recárgalo antes de guardar.', 'The catalog changed in another session. Reload before saving.')
        : t('No se pudo guardar el premio. Reintenta.', 'Could not save the prize. Try again.'))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (id: string) => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const next = catalog.filter(prize => prize.id !== id)
      const nextRevision = await saveSharedPrizeCatalog(next, revision)
      setCatalog(next)
      setRevision(nextRevision)
      onSaved?.()
      setMessage(t('Premio eliminado.', 'Prize removed.'))
    } catch (cause) {
      const code = cause instanceof Error ? cause.message : ''
      setError(code.includes('InUse')
        ? t('No se puede eliminar: está asignado a una o más partidas.', 'Cannot remove this prize while it is assigned to an event.')
        : t('No se pudo eliminar el premio. Reintenta.', 'Could not remove the prize. Try again.'))
    } finally {
      setBusy(false)
    }
  }

  const actions = (id: string) => {
    const prize = catalog.find(item => item.id === id)
    return <>
      <AdminIconButton icon="edit" label={t('Editar', 'Edit')} disabled={!prize || disabled || busy || !!draft}
        onClick={() => { if (prize) edit(prize) }} />
      <AdminIconButton icon="delete" tone="danger" label={t('Eliminar', 'Remove')} disabled={!prize || disabled || busy || !!draft}
        onClick={() => { if (prize) void remove(prize.id) }} />
    </>
  }

  const editor = draft && <form className="space-y-3 py-2"
    aria-label={t('Ficha del premio', 'Prize details')}
    onSubmit={event => { event.preventDefault(); void save() }}>
    <div className="flex flex-wrap items-end gap-2">
      <label className="min-w-[12rem] flex-1">
        <span className="sr-only">{t('Nombre del premio', 'Prize name')}</span>
        <input autoFocus className={`w-full ${fieldClass}`} value={draft.name} maxLength={120}
          placeholder={t('Nombre del premio', 'Prize name')} disabled={busy}
          onChange={event => setDraft(value => value ? { ...value, name: event.target.value } : value)} />
      </label>
      <AdminIconButton type="submit" icon="confirm" tone="primary" small label={t('Guardar', 'Save')} disabled={busy || missingPrizePreview(draft)} />
      <AdminIconButton icon="cancel" small label={t('Cancelar', 'Cancel')} disabled={busy} onClick={() => setDraft(null)} />
    </div>
      <PrizeModelPicker
        value={draft}
        name={draft.name}
        disabled={busy}
        showPreview
        onChange={visual => setDraft(value => value ? { ...value, ...visual } : value)}
      />
  </form>

  return <section aria-label={t('Catálogo e inventario de premios', 'Prize catalog and inventory')} className="mt-6">
    {loading && <p role="status">{t('Cargando catálogo…', 'Loading catalog…')}</p>}
    {error && <div role="alert" className="mb-3 flex flex-wrap items-center gap-3">
      <p>{error}</p>
      {!loading && !draft && <AdminIconButton icon="reload" small label={t('Recargar', 'Reload')}
        onClick={() => setReload(value => value + 1)} />}
    </div>}
    {message && <p role="status" className="mb-3 text-sm text-textSub">{message}</p>}
    {!loading && <>
      {creating && editor}
      {catalog.length === 0 && !draft && <p className="py-4 text-sm text-textSub">
        {t('Aún no hay premios. Añade una ficha para poder asignarla a las partidas.', 'No prizes yet. Add a prize detail to assign it to events.')}
      </p>}
      {children({ catalog, actions, busy: busy || !!draft,
        add: <AdminIconButton icon="create" tone="primary" label={t('Añadir premio', 'Add prize')}
          disabled={disabled || busy || !!draft} onClick={() => edit()} />,
        editor: draft && !creating ? { prizeId: draft.id, content: editor } : undefined })}
    </>}
  </section>
}
