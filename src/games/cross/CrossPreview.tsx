import { useRef, useState } from 'react'
import { GAME_MODULE_CONTRACT_VERSION, type PrizeOutcome } from '../../core/gameRuntime/contract'
import { usePrefersReducedMotion } from '../../core/gameRuntime/OverlayGameHost'
import { useParticipantLanguage } from '../../core/participant/participantLanguage'
import { useOperatorLanguage } from '../../core/shell/operatorLanguage'
import DriveParticipantResult from '../drive/DriveParticipantResult'
import StackAwardList from '../stack/StackAwardList'
import CrossStage from './CrossStage'
import { CapsuleReveal } from './CrossPrizePanel'
import type { CrossConfig, CrossResult } from './crossTypes'

export default function CrossPreview({ config }: { config: CrossConfig }) {
  const { t } = useOperatorLanguage()
  const { language } = useParticipantLanguage()
  const reducedMotion = usePrefersReducedMotion()
  const frame = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<'ready' | 'playing' | 'finished'>('ready')
  const [result, setResult] = useState<CrossResult | null>(null)
  const [outcome, setOutcome] = useState<PrizeOutcome>('pending')
  const [count, setCount] = useState(0)
  const [reset, setReset] = useState(0)
  const awards = Array.from({ length: count }, (_, index) => ({
    id: `demo-${index}`, condition: 'completed' as const, source: 'stand' as const,
    name: `${t('Premio de prueba', 'Demo prize')} ${index + 1}`, state: 'delivered' as const,
  }))
  return <div ref={frame} className="relative h-full w-full">
    <CrossStage contractVersion={GAME_MODULE_CONTRACT_VERSION} phase={phase} paused={false}
      reducedMotion={reducedMotion} player={{ displayName: 'Alex' }}
      theme={{ primary: '#f59e0b', accent: '#fb7185', background: '#16111f', surface: '#211b33',
        textMain: '#ffffff', textSub: '#e5d5c5', mode: 'dark' }}
      config={{ ...config, language, resetNonce: reset }} result={result} prizeOutcome={outcome}
      onStart={() => setPhase('playing')} onComplete={value => { setResult(value); setPhase('finished') }} />
    {phase === 'playing' && <button type="button"
      className="absolute left-2 top-16 z-10 rounded-lg bg-black/80 px-2 py-1 text-xs text-white"
      onClick={() => frame.current?.querySelector('.cross-stage__world canvas')?.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))}>
      {t('Simular fallo 3D', 'Simulate 3D failure')}
    </button>}
    {result && <div className="absolute inset-0 z-20 overflow-auto space-y-3 bg-black/80 p-4 text-center text-white">
      <p>{t('Resultado simulado', 'Simulated result')}</p>
      <DriveParticipantResult displayName="Alex" distance={result.distance} rank={1} finishReason={result.finishReason} />
      <CapsuleReveal key={count > 0 ? 'awards' : 'empty'} ids={awards.map(a => a.id)}>
        {count > 0 && <StackAwardList data={{ awards, state: 'open', finalPrizesPending: false, walletUrl: null }} />}
        <div className="flex flex-wrap justify-center gap-2">
          {(['pending', 'lost', 'not_applicable', 'won'] as const).map(value => <button key={value}
            type="button" aria-pressed={outcome === value} className="rounded-xl border p-2 text-xs aria-pressed:bg-white/20"
            onClick={() => { setOutcome(value); setCount(n => value === 'won' ? n + 1 : 0) }}>
            {value === 'won' ? t('Nueva tanda', 'New batch') : value === 'lost' ? t('Sin premio', 'No prize')
              : value === 'pending' ? t('Pendiente', 'Pending') : t('Sin premios configurados', 'No prizes configured')}
          </button>)}
        </div>
      </CapsuleReveal>
      <button type="button" className="underline" onClick={() => {
        setPhase('ready'); setResult(null); setOutcome('pending'); setCount(0); setReset(n => n + 1)
      }}>{t('Jugar otra vez', 'Play again')}</button>
    </div>}
  </div>
}
