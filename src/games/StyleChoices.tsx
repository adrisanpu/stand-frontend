import { useState, type ReactNode } from 'react'
import { useOperatorLanguage } from '../core/shell/operatorLanguage'
import { normalizeGameType } from '../core/gameTypeMap'
import { gameVisuals, type GameStyle } from './gameStyles'

export function StyleChoices<T extends string>({ legend, options, value }: {
  legend: string
  options: { id: T; label: string; preview: ReactNode }[]
  value: T
  onChange?: (id: T) => void
  slot: string
}) {
  const original = options.find(option => option.id === value)
  if (!original) throw new Error(`Unknown original style: ${value}`)
  return <fieldset className="min-w-0 space-y-2 rounded-xl border border-white/10 p-3">
    <legend className="px-1 text-sm font-medium">{legend}</legend>
    <div>{original.preview}</div>
    <p className="text-sm">{original.label}</p>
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

export function ElementStyleChoices<T extends string>({ options, value }: {
  options: { id: T; label: string; preview: ReactNode }[]
  value: T
  onChange?: (id: T) => void
}) {
  const { t } = useOperatorLanguage()
  return <StyleChoices legend={t('Elementos principales', 'Main elements')} slot="assets" options={options} value={value} />
}

export function DefaultStyleChoices({ gameType, style }: { gameType: string; style?: GameStyle }) {
  const { t } = useOperatorLanguage()
  const type = normalizeGameType(gameType)
  const visuals = gameVisuals(gameType, style)
  if (!visuals || type === 'CROSS' || type === 'STACK') return null
  return <div className="space-y-4">
    {visuals && <StyleChoices slot="scenario" legend={t('Escenario', 'Scene')} value={visuals.scenario.id}
      options={[{ id: visuals.scenario.id, label: t(...visuals.scenario.label), preview: visuals.backgroundImage
        ? <StyleImage src={visuals.backgroundImage} cover />
        : <div className="h-16 rounded-lg" style={{ background: visuals.backdrop }} /> }]} />}
    <ElementStyleChoices value="original"
      options={[{ id: 'original', label: t('Original', 'Original'), preview: <StyleImage src={visuals.thumbnail} /> }]} />
  </div>
}
