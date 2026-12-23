import { useEffect, useState } from 'react'
import { useOperatorLanguage } from '../../core/shell/operatorLanguage'
import { MAX_DRAFT_PAIRS, newId, newPair, type DraftPair, type PairVisibility } from './contributions'

function Preview({ file }: { file: File | null }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!file) { setUrl(''); return }
    const next = URL.createObjectURL(file)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [file])
  return url ? <img src={url} alt="" className="h-16 w-16 rounded-lg object-cover" /> : null
}

export default function ContributionEditor({ pairs, onChange, visibility, onVisibilityChange, selectNew, onSelectNew }: {
  pairs: DraftPair[]
  onChange: (pairs: DraftPair[]) => void
  visibility: PairVisibility
  onVisibilityChange: (visibility: PairVisibility) => void
  selectNew: boolean
  onSelectNew: (value: boolean) => void
}) {
  const { t } = useOperatorLanguage()
  return (
    <div className="space-y-3">
      <p className="text-sm text-textSub">
        {t('Añade hasta 10 parejas por guardado. Por defecto se guardan en tu catálogo privado.', 'Add up to 10 pairs per save. By default they go to your private catalog.')}
      </p>
      {pairs.length > 0 && (
        <div className="space-y-2 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={visibility === 'shared'}
              onChange={(event) => onVisibilityChange(event.target.checked ? 'shared' : 'private')} />
            {t('Publicar las parejas nuevas para todos los organizadores', 'Publish new pairs for all organizers')}
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={selectNew} onChange={(event) => onSelectNew(event.target.checked)} />
            {t('Incluir las parejas nuevas en esta partida', 'Include new pairs in this game')}
          </label>
        </div>
      )}
      {pairs.map((pair, pairIndex) => (
        <fieldset key={pair.id} className="space-y-3 rounded-xl border border-current/20 p-3">
          <legend className="text-sm text-textMain">{t('Pareja nueva', 'New pair')} {pairIndex + 1}</legend>
          <div className="grid grid-cols-2 gap-3">
          {pair.characters.map((character, characterIndex) => {
            const label = `${t('Personaje', 'Character')} ${characterIndex + 1} · ${t('pareja', 'pair')} ${pairIndex + 1}`
            const update = (patch: Partial<typeof character>) => {
              const characters: DraftPair['characters'] = [...pair.characters]
              characters[characterIndex] = { ...character, ...patch }
              onChange(pairs.map((entry) => entry.id === pair.id ? { ...entry, characters } : entry))
            }
            return (
              <div key={characterIndex} className="min-w-0 space-y-2 rounded-lg border border-current/10 bg-surface p-2">
                <p className="text-xs font-medium text-textMain">{t('Personaje', 'Character')} {characterIndex + 1}</p>
                <Preview file={character.file} />
                <label className="block text-xs text-textMain">{t('Nombre', 'Name')}
                  <input value={character.name} maxLength={80} onChange={(event) => update({ name: event.target.value })}
                    aria-label={`${label} · ${t('Nombre', 'Name')}`}
                    className="mt-1 block w-full min-w-0 rounded border border-current/20 bg-surface p-2 text-sm text-textMain" />
                </label>
                <label className="block text-xs text-textMain">{t('Imagen', 'Image')}
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => update({ file: event.target.files?.[0] ?? null, uploadId: newId() })}
                    aria-label={`${label} · ${t('Imagen', 'Image')}`}
                    className="mt-1 block w-full min-w-0 text-xs" />
                </label>
              </div>
            )
          })}
          </div>
          <button type="button" className="text-sm text-red-300 underline" onClick={() => onChange(pairs.filter((entry) => entry.id !== pair.id))}>
            {t('Eliminar pareja', 'Remove pair')}
          </button>
        </fieldset>
      ))}
      <button type="button" disabled={pairs.length >= MAX_DRAFT_PAIRS} onClick={() => onChange([...pairs, newPair()])}
        className="rounded-lg border border-primary/40 bg-primary/20 px-3 py-2 text-sm font-semibold text-textMain hover:bg-primary/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50">
        {t('Añadir pareja', 'Add pair')}
      </button>
    </div>
  )
}
