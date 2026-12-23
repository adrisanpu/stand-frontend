import { useOperatorLanguage } from '../shell/operatorLanguage'

export type PrizeNotification = { play: boolean; email: boolean }
export const DEFAULT_PRIZE_NOTIFICATION: PrizeNotification = { play: true, email: false }

export default function PrizeNotificationSettings({ value, onChange, readOnly = false }: {
  value: PrizeNotification
  onChange: (value: PrizeNotification) => void
  readOnly?: boolean
}) {
  const { t } = useOperatorLanguage()
  const options: [keyof PrizeNotification, string][] = [
    ['play', t('En la pantalla del juego (/play), debajo del juego', 'On the game screen (/play), below the game')],
    ['email', t('Por email', 'By email')],
  ]
  return <fieldset className="min-w-0 space-y-2">
    <legend className="font-semibold">{t('Cómo recibe el jugador su premio / QR', 'How players receive their prize / QR')}</legend>
    {options.map(([channel, label]) => {
      const lastChecked = value[channel] && !(channel === 'play' ? value.email : value.play)
      return <label key={channel} className="flex min-h-11 items-center gap-3 rounded-xl bg-surface px-3 py-2 text-sm">
        <input type="checkbox" className="h-4 w-4 shrink-0" checked={value[channel]} disabled={readOnly || lastChecked}
          onChange={event => onChange({ ...value, [channel]: event.target.checked })} />
        {label}
      </label>
    })}
    <p className="text-xs text-textSub">{t('Debe haber al menos una opción marcada.', 'At least one option must be selected.')}</p>
  </fieldset>
}
