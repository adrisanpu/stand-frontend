import { useId } from 'react'
import { useOperatorLanguage } from '../shell/operatorLanguage'

export type PrizeNotification = { play: boolean; email: boolean; instagram?: boolean }
export const DEFAULT_PRIZE_NOTIFICATION: PrizeNotification = { play: true, email: false }

export default function PrizeNotificationSettings({ value, onChange, readOnly = false, instagramAvailable = false }: {
  value: PrizeNotification
  onChange: (value: PrizeNotification) => void
  readOnly?: boolean
  instagramAvailable?: boolean
}) {
  const { t } = useOperatorLanguage()
  const group = useId()
  const options: [keyof PrizeNotification, string][] = [
    ['play', t('En la pantalla del juego (/play), debajo del juego', 'On the game screen (/play), below the game')],
    ['email', t('Por email', 'By email')],
  ]
  return <fieldset className="min-w-0 space-y-2">
    <legend className="font-semibold">{t('Cómo recibe el jugador su premio / QR', 'How players receive their prize / QR')}</legend>
    {options.map(([channel, label]) => {
      return <label key={channel} className="flex min-h-11 items-center gap-3 rounded-xl bg-surface px-3 py-2 text-sm">
        <input type="radio" name={group} className="h-4 w-4 shrink-0" checked={value[channel] === true} disabled={readOnly}
          onChange={() => onChange({ play: channel === 'play', email: channel === 'email' })} />
        {label}
      </label>
    })}
    <label className="flex min-h-11 items-center gap-3 rounded-xl bg-surface px-3 py-2 text-sm">
      <input type="radio" name={group} className="h-4 w-4 shrink-0" checked={value.instagram === true}
        disabled={readOnly || !instagramAvailable}
        onChange={() => onChange({ play: false, email: false, instagram: true })} />
      {t('Por Instagram DM', 'By Instagram DM')}
    </label>
    <p className="text-xs text-textSub">{t('Selecciona una vía de entrega.', 'Select one delivery channel.')}</p>
  </fieldset>
}
