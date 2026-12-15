import { PRIZE_MODELS, resolvePrizeModelId, type PrizeModelId } from '../prizeModels'
import { useOperatorLanguage } from '../shell/operatorLanguage'
import PrizeModelViewer from './PrizeModelViewer'

export interface PrizeModelPickerProps {
  value?: PrizeModelId | string | null
  onChange: (modelId: PrizeModelId | null) => void
  disabled?: boolean
  showPreview?: boolean
  compact?: boolean
  label?: string
}

export default function PrizeModelPicker({
  value,
  onChange,
  disabled = false,
  showPreview = false,
  compact = false,
  label,
}: PrizeModelPickerProps) {
  const { t } = useOperatorLanguage()
  const selected = resolvePrizeModelId(value)

  return (
    <div className="space-y-2.5" data-testid="prize-model-picker">
      {label && <p className="text-xs font-medium text-textSub">{label}</p>}
      <div className={`grid gap-2 ${compact ? 'grid-cols-3 sm:grid-cols-6' : 'grid-cols-3 sm:grid-cols-6'}`}>
        <button
          type="button"
          disabled={disabled}
          aria-pressed={selected === null}
          onClick={() => onChange(null)}
          className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-center transition ${
            selected === null
              ? 'border-primary bg-primary/15 text-textMain ring-1 ring-primary/40'
              : 'border-white/10 bg-surface text-textSub hover:border-white/25 hover:text-textMain'
          } disabled:cursor-not-allowed disabled:opacity-50`}
        >
          <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-lg border border-dashed border-white/20 text-xs text-textSub">
            —
          </span>
          <span className="text-[11px] font-medium leading-tight">{t('Sin modelo', 'No model')}</span>
        </button>

        {PRIZE_MODELS.map((model) => {
          const active = selected === model.id
          return (
            <button
              key={model.id}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              onClick={() => onChange(model.id)}
              className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-center transition ${
                active
                  ? 'border-primary bg-primary/15 text-textMain ring-1 ring-primary/40'
                  : 'border-white/10 bg-surface text-textSub hover:border-white/25 hover:text-textMain'
              } disabled:cursor-not-allowed disabled:opacity-50`}
            >
              <img
                src={model.previewUrl}
                alt=""
                className="h-10 w-10 object-contain"
              />
              <span className="text-[11px] font-medium leading-tight">{t(model.labelEs, model.labelEn)}</span>
            </button>
          )
        })}
      </div>

      {showPreview && selected && (
        <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-surface/60 px-3 py-2">
          <PrizeModelViewer
            modelId={selected}
            alt={t('Vista previa 3D del premio', '3D prize preview')}
            className="h-24 w-24 shrink-0 rounded-xl bg-black/20"
          />
          <div className="min-w-0 text-xs text-textSub">
            <p className="font-semibold text-textMain">{t('Vista previa 3D animada', 'Animated 3D preview')}</p>
            <p>{t('Se mostrará animado en móvil y como imagen estática en tablas y correos.', 'Shown animated on mobile and as a static image in tables and emails.')}</p>
          </div>
        </div>
      )}
    </div>
  )
}
