import { useEffect, useState } from 'react'
import { api } from '../../api/api'
import { toPng } from '../../api/normalizeImage'
import { uploadPresignedFile } from '../../api/presignedUpload'
import { useOperatorLanguage } from '../../core/shell/operatorLanguage'
import { newId } from './contributions'
import type { VisualScenario } from '../visualScenario'

const endpoint = '/v2/user/media?action=empareja2-styles'
type Pack = { id: string; name: string; scenario: VisualScenario; assets: { card: VisualScenario } }
type Page = { items: Pack[]; nextCursor: string | null; selectedId: string | null }
type Upload = { id: string; url: string; fields: Record<string, string> }

async function upload(file: File, slot: 'scenario' | 'card', name: string) {
  const png = new File([await toPng(file)], `${slot}.png`, { type: 'image/png' })
  const { id, url, fields } = await api.post<Upload>(endpoint, { sizeBytes: png.size })
  await uploadPresignedFile(url, fields, png)
  await api.post(endpoint, { id, name, slot })
  return id
}

function Preview({ file, url }: { file?: File; url?: string }) {
  const [local, setLocal] = useState<string>()
  useEffect(() => {
    if (!file) return
    const src = URL.createObjectURL(file)
    setLocal(src)
    return () => URL.revokeObjectURL(src)
  }, [file])
  const src = file ? local : url
  return src ? <img alt="" className="mt-2 h-40 w-full rounded-lg object-contain" src={src} /> : null
}

export default function Empareja2Styles() {
  const { t } = useOperatorLanguage()
  const [packs, setPacks] = useState<Pack[]>([])
  const [selected, setSelected] = useState('')
  const [scenario, setScenario] = useState<File>()
  const [card, setCard] = useState<File>()
  const [name, setName] = useState('')
  const [status, setStatus] = useState<'loading' | 'ready' | 'saving' | 'saved' | 'loadError' | 'saveError'>('loading')
  const current = packs.find(pack => pack.id === selected)
  const adding = selected === 'new'

  useEffect(() => {
    let cancelled = false
    async function load() {
      const items: Pack[] = []
      let page = await api.get<Page>(endpoint)
      items.push(...page.items)
      while (!cancelled && page.nextCursor) {
        page = await api.get<Page>(`${endpoint}&cursor=${encodeURIComponent(page.nextCursor)}`)
        items.push(...page.items)
      }
      if (cancelled) return
      if (page.selectedId && !items.some(item => item.id === page.selectedId)) throw new Error('Missing selected style')
      setPacks(items)
      setSelected(page.selectedId ?? '')
      setStatus('ready')
    }
    load().catch(() => { if (!cancelled) setStatus('loadError') })
    return () => { cancelled = true }
  }, [])

  async function save() {
    setStatus('saving')
    try {
      let id = selected
      if (adding) {
        if (!scenario || !card || !name.trim()) throw new Error('Incomplete style')
        const [background, texture] = await Promise.all([upload(scenario, 'scenario', name.trim()), upload(card, 'card', name.trim())])
        const pack = await api.post<Pack>(endpoint, { id: newId(), name: name.trim(), scenario: background, assets: { card: texture } })
        setPacks(previous => [...previous, pack])
        setSelected(pack.id)
        setScenario(undefined)
        setCard(undefined)
        setName('')
        id = pack.id
      }
      await api.put(endpoint, { selectedId: id || null })
      setStatus('saved')
    } catch {
      setStatus('saveError')
    }
  }

  return <section className="card min-w-0 space-y-3 p-4 sm:p-6">
    <h2>{t('Estilos privados de EMPAREJA2', 'Private EMPAREJA2 styles')}</h2>
    <p className="text-sm text-textSub">{t('Solo se aplica a partidas nuevas.', 'Applies only to new games.')}</p>
    {status === 'loadError' ? <p role="alert">{t('No se pudo cargar la biblioteca.', 'Could not load the library.')}</p>
      : <fieldset disabled={status === 'loading' || status === 'saving'} className="min-w-0 space-y-3">
        <select className="w-full" aria-label={t('Estilo predeterminado', 'Default style')} value={selected}
          onChange={e => { setSelected(e.target.value); setStatus('ready') }}>
          <option value="">{t('Original', 'Original')}</option>
          {packs.map(pack => <option key={pack.id} value={pack.id}>{pack.name}</option>)}
          <option value="new">{t('Añadir estilo…', 'Add style…')}</option>
        </select>
        {adding && <label>{t('Nombre del estilo', 'Style name')}
          <input className="w-full" maxLength={120} value={name} onChange={e => setName(e.target.value)} />
        </label>}
        {(adding || current) && <div className="grid grid-cols-2 gap-3 text-sm">
          <label>{t('Fondo', 'Background')}
            {adding && <input className="w-full" type="file" accept="image/png,image/jpeg,image/webp" onChange={e => setScenario(e.target.files?.[0])} />}
            <Preview file={adding ? scenario : undefined} url={current?.scenario.url} />
          </label>
          <label>{t('Carta', 'Card')}
            {adding && <input className="w-full" type="file" accept="image/png,image/jpeg,image/webp" onChange={e => setCard(e.target.files?.[0])} />}
            <Preview file={adding ? card : undefined} url={current?.assets.card.url} />
          </label>
        </div>}
        <button className="rounded-lg bg-primary px-3 py-2 font-medium" type="button"
          disabled={adding && (!name.trim() || !scenario || !card)} onClick={save}>
          {t('Guardar como predeterminado', 'Save as default')}
        </button>
        {status === 'saved' && <p role="status">{t('Estilo guardado.', 'Style saved.')}</p>}
        {status === 'saveError' && <p role="alert">{t('No se pudo guardar el estilo. Comprueba las imágenes (máx. 5 MB) y vuelve a intentarlo.', 'Could not save the style. Check the images (max 5 MB) and try again.')}</p>}
      </fieldset>}
  </section>
}
