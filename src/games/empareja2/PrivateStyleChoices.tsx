import { useEffect, useState } from 'react'
import { api } from '../../api/api'
import { useOperatorLanguage } from '../../core/shell/operatorLanguage'
import { StyleImage } from '../StyleChoices'
import type { VisualAsset, VisualAssets, VisualScenario } from '../visualScenario'

type Pack = { id: string; name: string; scenario: VisualScenario; assets: { card: VisualAsset } }
type Page = { items: Pack[]; nextCursor: string | null }

const endpoint = '/v2/user/media?action=empareja2-styles'

export default function PrivateStyleChoices({
  selectedScenarioPackId, selectedElementsPackId, disabled, onSelectionChange,
}: {
  selectedScenarioPackId: string | null
  selectedElementsPackId: string | null
  disabled: boolean
  onSelectionChange: (
    scenarioPackId: string | null, elementsPackId: string | null, scenario?: VisualScenario, assets?: VisualAssets,
  ) => void
}) {
  const { t } = useOperatorLanguage()
  const [packs, setPacks] = useState<Pack[]>([])
  const [scenarioChoice, setScenarioChoice] = useState(selectedScenarioPackId ?? '')
  const [elementsChoice, setElementsChoice] = useState(selectedElementsPackId ?? '')
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  useEffect(() => { setScenarioChoice(selectedScenarioPackId ?? '') }, [selectedScenarioPackId])
  useEffect(() => { setElementsChoice(selectedElementsPackId ?? '') }, [selectedElementsPackId])
  useEffect(() => {
    let cancelled = false
    async function load() {
      const all: Pack[] = []
      let cursor: string | null = null
      do {
        const page: Page = await api.get(`${endpoint}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)
        all.push(...page.items)
        cursor = page.nextCursor
      } while (cursor && !cancelled)
      if (!cancelled) { setPacks(all); setStatus('ready') }
    }
    void load().catch(error => {
      console.error('Could not load private EMPAREJA2 styles', error)
      if (!cancelled) setStatus('error')
    })
    return () => { cancelled = true }
  }, [])
  const selectedScenario = packs.find(pack => pack.id === scenarioChoice)
  const selectedElements = packs.find(pack => pack.id === elementsChoice)
  useEffect(() => {
    if (status === 'ready') {
      onSelectionChange(
        scenarioChoice || null,
        elementsChoice || null,
        selectedScenario?.scenario,
        selectedElements ? { card: selectedElements.assets.card } : undefined,
      )
    }
  }, [status, scenarioChoice, elementsChoice, selectedScenario, selectedElements, onSelectionChange])
  return <fieldset disabled={disabled || status !== 'ready'} className="min-w-0 space-y-3">
    <label className="block text-sm">{t('Escenario', 'Scene')}
      <select className="mt-1 w-full" value={scenarioChoice} onChange={event => setScenarioChoice(event.target.value)}>
        <option value="">{t('Original', 'Original')}</option>
        {packs.map(pack => <option key={pack.id} value={pack.id}>{pack.name}</option>)}
      </select>
    </label>
    {selectedScenario
      ? <StyleImage src={selectedScenario.scenario.url} cover />
      : <div className="flex h-32 items-center justify-center rounded-lg"
        style={{ background: 'radial-gradient(circle at 50% 24%, #fcfaf4 0%, #f5efe2 55%, #ebe2cf 100%)' }}>
        <span className="text-sm">{t('Escenario original', 'Original scene')}</span>
      </div>}
    <label className="block text-sm">{t('Elementos', 'Elements')}
      <select className="mt-1 w-full" value={elementsChoice} onChange={event => setElementsChoice(event.target.value)}>
        <option value="">{t('Original', 'Original')}</option>
        {packs.map(pack => <option key={pack.id} value={pack.id}>{pack.name}</option>)}
      </select>
    </label>
    {selectedElements
      ? <StyleImage src={selectedElements.assets.card.url} />
      : <StyleImage src="/games/empareja2/elements.webp" />}
    {status === 'error' && <p role="alert">{t('No se pudieron cargar los estilos privados.', 'Could not load private styles.')}</p>}
  </fieldset>
}
