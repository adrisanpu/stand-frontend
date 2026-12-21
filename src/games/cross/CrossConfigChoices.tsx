import { useEffect, useRef, useState } from 'react'
import { useOperatorLanguage } from '../../core/shell/operatorLanguage'
import { StyleChoices } from '../StyleChoices'
import { renderConfigThumbnails, type ThumbnailCanvases, type ThumbnailId } from './configThumbnails'
import { CROSS_CHARACTERS, type CrossConfig } from './crossTypes'

type Props = {
  config: CrossConfig
  onChange: (field: 'character' | 'scenario', value: string) => void
}

export default function CrossConfigChoices({ config, onChange }: Props) {
  const { t } = useOperatorLanguage()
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
  return <>
    <StyleChoices legend={t('Personaje para todos los jugadores', 'Character for all players')}
      value={config.character} onChange={id => onChange('character', id)}
      options={(Object.keys(CROSS_CHARACTERS) as CrossConfig['character'][]).map(id => ({
        id, label: id === 'blue-cube' ? t(CROSS_CHARACTERS[id], 'Blue cube') : CROSS_CHARACTERS[id], preview: preview(id),
      }))} />
    <StyleChoices legend={t('Escenario', 'Scene')} columns={2}
      value={config.scenario} onChange={id => onChange('scenario', id)}
      options={[
        { id: 'barcelona', label: t('Barcelona · Atardecer voxel', 'Barcelona · Voxel sunset'), preview: preview('barcelona', true) },
        { id: 'salamandra', label: t('Salamandra · Noche navideña', 'Salamandra · Christmas night'), preview: preview('salamandra', true) },
      ]} />
    {loading && <p role="status" className="text-sm">{t('Cargando vistas previas...', 'Loading previews...')}</p>}
    {!loading && failures.length > 0 && <div role="alert" className="text-sm text-amber-300">
      {t('No se pudieron mostrar algunas vistas previas.', 'Some previews could not be displayed.')}{' '}
      <button type="button" data-preview-retry className="underline" onClick={() => setRevision(value => value + 1)}>
        {t('Reintentar', 'Retry')}
      </button>
    </div>}
  </>
}
