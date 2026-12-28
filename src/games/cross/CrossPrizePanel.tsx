import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { isDistanceAssignment, publicApi, type PlayerResponse, type PrizeOutcome } from '../../api/publicApi'
import { usePrefersReducedMotion } from '../../core/gameRuntime/OverlayGameHost'
import { NativeAwardList } from '../../core/participant/NativePrizeClaims'
import { useParticipantLanguage } from '../../core/participant/participantLanguage'
import StackAwardList, { StackWallet } from '../stack/StackAwardList'
import Gachapon from './Gachapon'

type PrizeData = Pick<PlayerResponse, 'rewardSummary' | 'nativePrizes' | 'prizeUnavailable' | 'prizeNotification' | 'prizeOutcome' | 'instagram' | 'instagramDm'>

export function confirmedAwardIds(data: PrizeData) {
  const shared = data.rewardSummary?.awards ?? []
  return [...shared.filter(award => award.source === 'kivly'
    ? award.state === 'confirmed' : award.state === 'available' || award.state === 'delivered'),
    ...(data.nativePrizes ?? []).filter(award => award.state === 'available' || award.state === 'delivered'),
  ].map(award => award.id)
}

function readSeen(key?: string): string[] {
  if (!key) return []
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    if (Array.isArray(ids) && ids.every(id => typeof id === 'string')) return ids
  } catch {
    console.warn('CROSS: cannot read local capsule history')
  }
  return []
}

export function CapsuleReveal({ ids, historyKey, children }: {
  ids: string[]; historyKey?: string; children: ReactNode
}) {
  const reduced = usePrefersReducedMotion()
  const [seen, setSeen] = useState(() => new Set(readSeen(historyKey)))
  const unseen = useMemo(() => ids.filter(id => !seen.has(id)), [ids, seen])
  const reveal = useCallback(() => {
    const next = new Set([...seen, ...unseen])
    setSeen(next)
    if (!historyKey) return
    try { localStorage.setItem(historyKey, JSON.stringify([...next])) }
    catch { console.warn('CROSS: capsule history only available in memory') }
  }, [historyKey, unseen, seen])
  useEffect(() => { if (reduced && unseen.length) reveal() }, [reduced, unseen, reveal])
  if (!reduced && unseen.length) return <Gachapon key={seen.size} onReveal={reveal} />
  return <>{children}</>
}

export default function CrossPrizePanel({ gameId, playerId, playerToken, onOutcomeChange }: {
  gameId: string; playerId: number; playerToken: string; onOutcomeChange: (outcome: PrizeOutcome) => void
}) {
  const { t } = useParticipantLanguage()
  const [data, setData] = useState<PrizeData | null>(null)
  const [failed, setFailed] = useState(false)
  const requests = useRef({ version: 0 })
  const refresh = useCallback(async () => {
    const request = ++requests.current.version
    try {
      const player = await publicApi.getPlayer(playerToken, gameId)
      if (request !== requests.current.version) return
      if (!player.ok || player.gameId !== gameId || !isDistanceAssignment(player.assignment)
        || player.assignment.gameType !== 'CROSS' || player.assignment.playerId !== playerId) {
        throw new Error('Invalid CROSS player response')
      }
      const { rewardSummary, nativePrizes, prizeNotification, prizeUnavailable, prizeOutcome, instagram, instagramDm } = player
      setData({ rewardSummary, nativePrizes, prizeNotification, prizeUnavailable, prizeOutcome, instagram, instagramDm })
      if (prizeOutcome) onOutcomeChange(prizeOutcome)
      setFailed(false)
    } catch {
      if (request === requests.current.version) setFailed(true)
    }
  }, [gameId, playerId, playerToken, onOutcomeChange])

  useEffect(() => {
    const active = requests.current
    const check = () => { if (!document.hidden) void refresh() }
    check()
    const timer = window.setInterval(check, 30000)
    document.addEventListener('visibilitychange', check)
    return () => {
      active.version++
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [refresh])

  if (failed) return <p role="alert">{t('No se pudieron actualizar los premios.')} <button type="button"
    className="underline" onClick={() => void refresh()}>{t('Reintentar actualización de premios')}</button></p>
  if (!data) return <p role="status">{t('Premios pendientes de confirmación')}</p>
  const shared = data.rewardSummary
  const emailOnly = data.prizeNotification?.play === false
  const sharedIds = new Set(shared?.awards.map(award => award.id))
  return <CapsuleReveal ids={confirmedAwardIds(data)} historyKey={`stand_cross_capsules:${gameId}:${playerId}`}>
    {(data.prizeOutcome === 'pending' || shared?.finalPrizesPending || shared?.pending)
      && <p role="status">{t('Premios pendientes de confirmación')}</p>}
    {shared && <>
      <StackWallet url={shared.walletUrl} expected={shared.walletExpected} />
      <StackAwardList data={shared} gameId={gameId} playerToken={playerToken} emailOnly={emailOnly} onRefresh={refresh} />
    </>}
    <NativeAwardList awards={data.nativePrizes?.filter(award => !sharedIds.has(award.id)) ?? []}
      unavailable={data.prizeUnavailable} emailOnly={emailOnly} gameId={gameId} playerToken={playerToken}
      instagram={data.instagram} instagramDm={data.instagramDm} onRefresh={refresh}
      onInstagramChange={instagram => setData(previous => previous ? { ...previous, instagram } : previous)} />
  </CapsuleReveal>
}
