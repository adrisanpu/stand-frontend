import { useEffect, useId, useRef, useState } from 'react'
import { useOperatorLanguage } from '../../core/shell/operatorLanguage'
import { renderConfigThumbnails, type ThumbnailCanvases, type ThumbnailId } from './configThumbnails'
import { CROSS_CHARACTERS, type CrossConfig } from './crossTypes'

type Props = {
  config: CrossConfig
  onChange: (field: 'character' | 'scenario', value: string) => void
}

export default function CrossConfigChoices({ config, onChange }: Props) {
  const { t } = useOperatorLanguage()
  const idPrefix = useId()
  const canvases = useRef<ThumbnailCanvases>(new Map())
  const [failures, setFailures] = useState<ThumbnailId[]>([])
  const [loading, setLoading] = useState(true)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    setLoading(true)
    const frame = requestAnimationFrame(() => {
      setFailures(renderConfigThumbnails(canvases.current))
      setLoading(false)
    })
    return () => cancelAnimationFrame(frame)
  }, [revision])

  const preview = (id: ThumbnailId, portrait = false) => <span aria-hidden="true" className={`flex w-full items-center justify-center overflow-hidden rounded-lg bg-black/20 ${portrait ? 'h-40' : 'h-28'}`}>
    <canvas ref={node => { if (node) canvases.current.set(id, node); else canvases.current.delete(id) }}
      width={portrait ? 135 : 240} height={portrait ? 240 : 180}
      className={`h-full w-full object-contain ${failures.includes(id) ? 'hidden' : ''}`} />
    {failures.includes(id) && <span className="px-2 text-center text-xs">{t('Vista previa no disponible', 'Preview unavailable')}</span>}
  </span>
  const card = (selected: boolean) => `flex min-w-0 cursor-pointer flex-col gap-2 rounded-xl border p-2 text-center text-sm transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary ${
    selected ? 'border-primary bg-primary/10' : 'border-white/10 bg-white/5'
  }`

  return <>
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm">{t('Personaje para todos los jugadores', 'Character for all players')}</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {(Object.entries(CROSS_CHARACTERS) as [CrossConfig['character'], string][]).map(([id, name]) =>
          <label key={id} className={card(config.character === id)}>
            <input className="sr-only" type="radio" name={`${idPrefix}-character`} value={id}
              checked={config.character === id} onChange={() => onChange('character', id)} />
            {preview(id)}
            <span>{id === 'blue-cube' ? t(name, 'Blue cube') : name}</span>
          </label>)}
      </div>
    </fieldset>
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm">{t('Escenario', 'Scene')}</legend>
      <div className="grid grid-cols-2 gap-2">
        {(['barcelona', 'salamandra'] as const).map(id => <label key={id} className={card(config.scenario === id)}>
          <input className="sr-only" type="radio" name={`${idPrefix}-scenario`} value={id}
            checked={config.scenario === id} onChange={() => onChange('scenario', id)} />
          {preview(id, true)}
          <span>{id === 'barcelona' ? t('Barcelona · Atardecer voxel', 'Barcelona · Voxel sunset')
            : t('Salamandra · Noche navideña', 'Salamandra · Christmas night')}</span>
        </label>)}
      </div>
    </fieldset>
    {loading && <p role="status" className="text-sm">{t('Cargando vistas previas...', 'Loading previews...')}</p>}
    {!loading && failures.length > 0 && <div role="alert" className="text-sm text-amber-300">
      {t('No se pudieron mostrar algunas vistas previas.', 'Some previews could not be displayed.')}{' '}
      <button type="button" className="underline" onClick={() => setRevision(value => value + 1)}>
        {t('Reintentar', 'Retry')}
      </button>
    </div>}
  </>
}
