import { useState } from 'react'
import { EncounterVideo } from './PairEncounter'
import { encounterForNames } from './storyCards'
import type { PlayerPrize } from '../../api/publicApi'
import type { PrizeOutcome } from '../../core/gameRuntime/contract'
import { useParticipantLanguage } from '../../core/participant/participantLanguage'
import type { PrizeCatalog } from '../../core/prizes'
import PrizePresentation from '../../core/widgets/PrizePresentation'
import QRCode from '../../core/widgets/QRCode'
import type { Empareja2StageResult } from './empareja2Types'

const PRIZE_LABEL: Record<string, string> = {
  validation: 'Premio por pareja',
  raffle: 'Premio del sorteo',
}

export interface Empareja2ParticipantResultProps {
  result: Empareja2StageResult
  autoPlayEncounter?: boolean
  prizeOutcome: PrizeOutcome
  prizes?: PlayerPrize[]
  prizeCatalog?: PrizeCatalog
  loading?: boolean
  loadError?: boolean
  onRetryRefresh?: () => void
}

/**
 * Minimalist result card rendered inside OverlayGameHost for EMPAREJA2.
 * Displays only server-confirmed pair validation and verifiable backend prizes (no ranking or scores).
 */
export default function Empareja2ParticipantResult({
  result,
  autoPlayEncounter = false,
  prizeOutcome,
  prizes = [],
  prizeCatalog,
  loading = false,
  loadError = false,
  onRetryRefresh,
}: Empareja2ParticipantResultProps) {
  const { t, language } = useParticipantLanguage()
  const { yourCharacterName, partnerCharacterName } = result
  const clip = result.validated && encounterForNames(yourCharacterName, partnerCharacterName)
  const [video, setVideo] = useState<'open' | 'closed' | 'failed'>(autoPlayEncounter ? 'open' : 'closed')
  const english = language === 'en'
  const pending = prizes.filter((p) => !p.delivered)
  const delivered = prizes.filter((p) => p.delivered)

  return (
    <div className="text-center space-y-3" data-testid="empareja2-result-card">
      <h2 className="flex items-center justify-center gap-2 text-2xl font-bold text-textMain">
        <span className="text-emerald-500" aria-hidden="true">✓</span>
        {t('¡Pareja válida!')}
      </h2>

      {clip && (
        <div className="space-y-1">
          {video === 'open' && (
            <EncounterVideo
              clip={clip}
              label={english
                ? `${yourCharacterName} meets ${partnerCharacterName}`
                : `Encuentro de ${yourCharacterName} y ${partnerCharacterName}`}
              className="mx-auto max-h-[28dvh] w-full rounded-xl bg-black object-contain"
              autoPlay
              onError={() => setVideo('failed')}
              onEnded={() => setVideo('closed')}
            />
          )}
          {video === 'failed' && (
            <p role="status" className="text-sm text-textSub">
              {english ? 'Video unavailable' : 'No se pudo cargar el vídeo'}
            </p>
          )}
          <button type="button" className="min-h-11 px-4 text-sm text-primary underline"
            onClick={() => setVideo(video === 'open' ? 'closed' : 'open')}>
            {video === 'open'
              ? (english ? 'Skip video' : 'Saltar vídeo')
              : (english ? 'Watch encounter' : 'Ver encuentro')}
          </button>
        </div>
      )}

      {pending.length === 0 && delivered.length > 0 && (
        <p className="text-sm text-textSub">
          {t('Mirad la pantalla del evento para ver el resultado en vivo.')}
        </p>
      )}

      {loading && prizes.length === 0 && (
        <p className="text-sm text-textSub">{t('Cargando premios...')}</p>
      )}

      {loadError && (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-red-400">
            {t('No se pudieron actualizar los premios.')}
          </p>
          {onRetryRefresh && (
            <button
              type="button"
              onClick={onRetryRefresh}
              className="text-xs underline text-primary"
            >
              {t('Comprobar estado')}
            </button>
          )}
        </div>
      )}

      {pending.map((p) => (
        <div key={p.kind} className="space-y-2">
          <p className="text-sm font-medium">{t(PRIZE_LABEL[p.kind] || p.kind)}</p>
          <PrizePresentation prize={prizeCatalog?.[p.kind]} />
          <QRCode
            data={p.token}
            size={220}
            alt={`QR ${t(PRIZE_LABEL[p.kind] || p.kind)}`}
            className="!bg-white !p-3"
          />
        </div>
      ))}

      {delivered.length > 0 && pending.length === 0 && (
        <div className="space-y-3">
          {delivered.map((prize) => (
            <PrizePresentation key={prize.kind} prize={prizeCatalog?.[prize.kind]} />
          ))}
        </div>
      )}

      {!loading && pending.length === 0 && delivered.length === 0 && (
        <>
          {prizeOutcome === 'lost' && (
            <p className="text-sm text-textSub">
              {t('No quedan premios disponibles para esta ronda. ¡Gracias por participar!')}
            </p>
          )}
          {prizeOutcome === 'pending' && (
            <p className="text-sm text-textSub">
              {t('Comprobando el estado de tu premio...')}
            </p>
          )}
          {prizeOutcome === 'not_applicable' && (
            <p className="text-sm text-textSub">
              {t('Pareja validada correctamente. ¡Gracias por participar!')}
            </p>
          )}
        </>
      )}
    </div>
  )
}
