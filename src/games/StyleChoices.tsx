import { useId, useState, type ReactNode } from 'react'
import { useOperatorLanguage } from '../core/shell/operatorLanguage'
import { gameVisuals, type GameStyle } from './gameStyles'

export function StyleChoices<T extends string>({ legend, options, value, onChange, columns = 3 }: {
  legend: string
  options: { id: T; label: string; preview: ReactNode }[]
  value: T
  onChange?: (id: T) => void
  columns?: 2 | 3
}) {
  const name = useId()
  return <fieldset className="min-w-0 space-y-2">
    <legend className="mb-2 text-sm">{legend}</legend>
    <div className={options.length === 1 ? '' : `grid grid-cols-2 gap-2 ${columns === 3 ? 'sm:grid-cols-3' : ''}`}>
      {options.map(({ id, label, preview }) => (
        <div key={id} className={`relative flex min-w-0 flex-col gap-2 rounded-xl border p-2 text-center text-sm transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary ${
          value === id ? 'border-primary bg-primary/10' : 'border-current/15 bg-surface'
        }`}>
          {preview}
          <label className={`${onChange ? 'cursor-pointer' : ''} after:absolute after:inset-0`}>
            <input className="sr-only" type="radio" name={name} value={id} checked={value === id}
              disabled={!onChange} onChange={onChange && (() => onChange(id))} />
            {label}
          </label>
        </div>
      ))}
    </div>
  </fieldset>
}

export function StyleImage({ src, cover = false }: { src: string; cover?: boolean }) {
  const { t } = useOperatorLanguage()
  const [failed, setFailed] = useState(false)
  return <div className="flex h-32 items-center justify-center overflow-hidden rounded-lg bg-black/10">
    {failed ? <span role="status" className="text-xs">{t('Vista previa no disponible', 'Preview unavailable')}</span>
      : <img src={src} alt="" loading="lazy" onError={() => setFailed(true)}
        className={`h-full w-full ${cover ? 'object-cover' : 'object-contain p-1'}`} />}
  </div>
}

export function DefaultStyleChoices({ gameType, style }: { gameType: string; style?: GameStyle }) {
  const { t } = useOperatorLanguage()
  const visuals = gameVisuals(gameType, style)
  if (!visuals) return null
  const { scenario, assets, backdrop, backgroundImage, thumbnail } = visuals
  return <div className="grid grid-cols-2 gap-3">
    <StyleChoices legend={t('Escenario', 'Scene')} value={scenario.id}
      options={[{ id: scenario.id, label: t(...scenario.label), preview: backgroundImage
        ? <StyleImage src={backgroundImage} cover />
        : <div className="h-32 rounded-lg" style={{ background: backdrop }} /> }]} />
    <StyleChoices legend={t('Elementos principales', 'Main elements')} value={assets.id}
      options={[{ id: assets.id, label: t(...assets.label), preview: <StyleImage src={thumbnail} /> }]} />
  </div>
}
