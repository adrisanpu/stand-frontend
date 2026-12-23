import { prizeModelLabel } from '../prizeModels'
import type { PrizeVisual } from '../prizes'
import { useOperatorLanguage } from '../shell/operatorLanguage'
import { PrizeImage } from './PrizePresentation'

type Props = {
  value: PrizeVisual
  name: string
  label?: string
  disabled?: boolean
  showPreview?: boolean
  onChange: (visual: PrizeVisual) => void
}

export default function PrizeModelPicker({ value, name, label }: Props) {
  const { t } = useOperatorLanguage()
  return <fieldset className="min-w-0 space-y-2.5" data-testid="prize-model-picker">
    <legend className="text-sm">{label ?? t('Estilo del premio', 'Prize style')}</legend>
    <PrizeImage prize={{ modelId: value.modelId, name }} animated className="h-24 w-24 rounded-xl bg-black/20" />
    <p className="text-sm">{prizeModelLabel(value.modelId, t)}</p>
  </fieldset>
}
