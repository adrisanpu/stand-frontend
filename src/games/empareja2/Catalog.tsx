import { useEffect, useState } from 'react'
import { api } from '../../api/api'
import { useOperatorLanguage } from '../../core/shell/operatorLanguage'

type Character = { id: number; name: string; imageUrl: string }
type Pair = { id: string; characters: Character[] }

export default function Catalog({ gameId, selected, selectedIds, onSelection, revision = 0, onPublishedCount }: {
  gameId?: string | null
  selected: number | null
  selectedIds?: string[] | null
  onSelection?: (ids: string[]) => void
  revision?: number
  onPublishedCount?: (count: number) => void
}) {
  const { t } = useOperatorLanguage()
  const [catalog, setCatalog] = useState<{ pairs: Pair[]; privatePairs?: Pair[] } | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    if (!gameId) return
    let cancelled = false
    setCatalog(null)
    setError(false)
    api.get<{ ok: boolean; pairs: Pair[]; privatePairs?: Pair[] }>(`/v2/events/${encodeURIComponent(gameId)}/catalog?includePrivate=true`)
      .then((response) => {
        if (!response.ok || !Array.isArray(response.pairs)) throw new Error('Invalid catalog response')
        if (!cancelled) {
          setCatalog(response)
          if (revision > 0) onPublishedCount?.(response.pairs.length)
        }
      })
      .catch(() => { if (!cancelled) setError(true) })
    return () => { cancelled = true }
  }, [gameId, revision, onPublishedCount])

  if (!gameId) return null
  const active = new Set(selectedIds ?? catalog?.pairs.slice(0, selected ?? 0).map(pair => pair.id))
  const loading = selected == null && selectedIds == null
  const sections = [
    { name: t('Mis parejas privadas', 'My private pairs'), pairs: catalog?.privatePairs },
    { name: t('Parejas compartidas', 'Shared pairs'), pairs: catalog?.pairs },
  ]
  return (
    <section aria-label={t('Catálogo de parejas', 'Pairs catalog')} className="space-y-3 border-t border-current/10 pt-4">
      <h3 className="text-sm font-medium text-textMain">{t('Catálogo de parejas', 'Pairs catalog')}</h3>
      {error && <p role="alert" className="text-sm text-red-300">{t('No se pudo cargar el catálogo de parejas.', 'Could not load the pairs catalog.')}</p>}
      {!catalog && !error && <p role="status" className="text-sm text-textSub">{t('Cargando parejas...', 'Loading pairs...')}</p>}
      {onSelection && catalog && <p className="text-sm text-textSub">
        {t('Marca las parejas para esta partida. Los participantes también verán las privadas que elijas.', 'Check pairs for this game. Participants will also see the private pairs you select.')}
      </p>}
      {sections.map(({ name, pairs }) => pairs && (
        <section key={name} aria-label={name} className="space-y-2">
          <h4 className="text-sm font-medium">{name}</h4>
          {pairs.length === 0 && <p className="text-sm text-textSub">{t('No hay parejas disponibles.', 'There are no pairs available.')}</p>}
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {pairs.map(pair => (
            <li key={pair.id} className={`rounded-xl border p-2 transition-colors ${
              active.has(pair.id) ? 'border-primary/30 bg-primary/20' : 'border-current/10 bg-surface opacity-50 hover:opacity-100 focus-within:opacity-100'
            }`}>
              {onSelection && <label className="mb-2 flex items-center gap-2 text-xs">
                <input type="checkbox" disabled={loading || pair.characters.length !== 2} checked={active.has(pair.id)}
                  onChange={(event) => onSelection(event.target.checked
                    ? [...active, pair.id] : [...active].filter(id => id !== pair.id))} />
                <span className="break-words">{pair.characters.map(character => character.name).join(' + ')}</span>
              </label>}
              <span className="sr-only">
                {loading
                  ? t('Cargando dificultad...', 'Loading difficulty...')
                  : active.has(pair.id) ? t('Disponible para repartir', 'Available for assignment') : t('Fuera del límite', 'Outside limit')}
              </span>
              <div className="grid grid-cols-2 gap-2">
                {pair.characters.map((character) => (
                  <div key={character.id} tabIndex={0} aria-label={character.name}
                    className="group relative flex min-w-0 justify-center rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                    <img src={character.imageUrl} alt="" className="h-12 w-12 rounded-lg object-cover" loading="lazy" />
                    <span aria-hidden="true" className="pointer-events-none absolute bottom-0 left-1/2 z-10 hidden max-w-full -translate-x-1/2 translate-y-full break-words rounded bg-surface px-2 py-1 text-center text-xs text-textMain shadow-lg group-hover:block group-focus:block">
                      {character.name}
                    </span>
                  </div>
                ))}
              </div>
            </li>
          ))}
          </ul>
        </section>
      ))}
    </section>
  )
}
