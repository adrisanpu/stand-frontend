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
  return <fieldset className="space-y-2 rounded-xl border border-current/15 p-3">
    <legend className="px-1 font-semibold">{t('Cómo recibe el jugador su premio / QR', 'How players receive their prize / QR')}</legend>
    {options.map(([channel, label]) => {
      const lastChecked = value[channel] && !(channel === 'play' ? value.email : value.play)
      return <label key={channel} className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={value[channel]} disabled={readOnly || lastChecked}
          onChange={event => onChange({ ...value, [channel]: event.target.checked })} />
        {label}
      </label>
    })}
    <p className="text-xs opacity-70">{t('Debe haber al menos una opción marcada.', 'At least one option must be selected.')}</p>
  </fieldset>
}
