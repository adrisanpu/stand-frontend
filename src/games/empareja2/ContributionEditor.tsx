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
  return url ? <img src={url} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" /> : null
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
        {t('Añade una pareja por guardado. Por defecto se guarda en tu catálogo privado.', 'Add one pair per save. By default it is saved to your private catalog.')}
      </p>
      {pairs.length > 0 && (
        <div className="space-y-2 text-sm">
          <label className={`flex cursor-pointer items-center gap-3 rounded-xl p-3 ${visibility === 'shared' ? 'bg-primary/10' : 'bg-surface'}`}>
            <span className="relative inline-flex shrink-0 items-center">
              <input type="checkbox" className="peer sr-only" checked={visibility === 'shared'}
                onChange={(event) => onVisibilityChange(event.target.checked ? 'shared' : 'private')} />
              <span aria-hidden="true" className="relative h-6 w-11 rounded-full bg-[#77736c] transition-colors peer-checked:bg-primary peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary peer-disabled:opacity-50" />
              <span aria-hidden="true" className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
            </span>
            <span className="font-medium text-textMain">{t('Publicar las parejas nuevas para todos los organizadores', 'Publish new pairs for all organizers')}</span>
          </label>
          <label className={`flex cursor-pointer items-center gap-3 rounded-xl p-3 ${selectNew ? 'bg-primary/10' : 'bg-surface'}`}>
            <span className="relative inline-flex shrink-0 items-center">
              <input type="checkbox" className="peer sr-only" checked={selectNew} onChange={(event) => onSelectNew(event.target.checked)} />
              <span aria-hidden="true" className="relative h-6 w-11 rounded-full bg-[#77736c] transition-colors peer-checked:bg-primary peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary peer-disabled:opacity-50" />
              <span aria-hidden="true" className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
            </span>
            <span className="font-medium text-textMain">{t('Incluir las parejas nuevas en esta partida', 'Include new pairs in this game')}</span>
          </label>
        </div>
      )}
      {pairs.map((pair, pairIndex) => (
        <fieldset key={pair.id} className="space-y-4 rounded-xl border border-current/20 bg-primary/10 p-4">
          <legend className="px-1 text-sm font-semibold text-textMain">{t('Pareja nueva', 'New pair')} {pairIndex + 1}</legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {pair.characters.map((character, characterIndex) => {
            const label = `${t('Personaje', 'Character')} ${characterIndex + 1} · ${t('pareja', 'pair')} ${pairIndex + 1}`
            const update = (patch: Partial<typeof character>) => {
              const characters: DraftPair['characters'] = [...pair.characters]
              characters[characterIndex] = { ...character, ...patch }
              onChange(pairs.map((entry) => entry.id === pair.id ? { ...entry, characters } : entry))
            }
            return (
              <div key={characterIndex} className="min-w-0 space-y-3 rounded-xl bg-surface p-3">
                <p className="text-sm font-semibold text-textMain">{t('Personaje', 'Character')} {characterIndex + 1}</p>
                <label className="block text-xs font-medium text-textMain">{t('Nombre', 'Name')}
                  <input value={character.name} maxLength={80} onChange={(event) => update({ name: event.target.value })}
                    aria-label={`${label} · ${t('Nombre', 'Name')}`}
                    className="mt-1 block min-h-10 w-full min-w-0 rounded-lg border border-current/20 bg-surface px-3 text-sm text-textMain focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" />
                </label>
                <div className="space-y-1">
                  <p className="text-xs font-medium text-textMain">{t('Imagen', 'Image')}</p>
                  <div className="flex min-w-0 items-center gap-3">
                    <Preview file={character.file} />
                    <div className="min-w-0">
                      <label className="inline-flex min-h-10 cursor-pointer items-center rounded-lg border border-primary/40 bg-primary/20 px-3 text-sm font-medium text-textMain hover:bg-primary/30 focus-within:outline focus-within:outline-2 focus-within:outline-primary [&:has(input:disabled)]:cursor-not-allowed [&:has(input:disabled)]:opacity-50">
                        {character.file ? t('Cambiar imagen', 'Change image') : t('Seleccionar imagen', 'Select image')}
                        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => update({ file: event.target.files?.[0] ?? null, uploadId: newId() })}
                          aria-label={`${label} · ${t('Imagen', 'Image')}`} className="sr-only" />
                      </label>
                      {character.file && <p className="mt-1 truncate text-xs text-textSub" title={character.file.name}>{character.file.name}</p>}
                    </div>
                  </div>
                  <p className="text-xs text-textSub">{t('PNG, JPEG, WebP · 5 MB máx.', 'PNG, JPEG, WebP · 5 MB max.')}</p>
                </div>
              </div>
            )
          })}
          </div>
          <button type="button" className="rounded-lg border border-red-500/40 px-3 py-2 text-sm font-medium text-red-500 hover:bg-red-500/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-500" onClick={() => onChange(pairs.filter((entry) => entry.id !== pair.id))}>
            {t('Eliminar pareja', 'Remove pair')}
          </button>
        </fieldset>
      ))}
      <button type="button" disabled={pairs.length >= MAX_DRAFT_PAIRS} onClick={() => onChange([...pairs, newPair()])}
        className="rounded-lg border border-primary/40 bg-primary/20 px-3 py-2 text-sm font-semibold text-textMain hover:bg-primary/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50">
        {t('Añadir pareja', 'Add pair')}
      </button>
      {pairs.length >= MAX_DRAFT_PAIRS && <p className="text-xs text-textSub">
        {t('Guarda o elimina esta pareja antes de añadir otra.', 'Save or remove this pair before adding another.')}
      </p>}
    </div>
  )
}
