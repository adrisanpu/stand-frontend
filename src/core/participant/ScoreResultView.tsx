import type { ReactNode } from 'react'
import type { PublicRankingEntry } from '../../api/publicApi'
import { useParticipantLanguage } from './participantLanguage'
import ProfileAvatar from '../widgets/ProfileAvatar'

export interface CenteredRankingRow {
  key: string
  rank: number
  username: string
  valueLabel: string
  isCurrentPlayer: boolean
}

export function buildCenteredRankingWindow(
  ranking: PublicRankingEntry[] | undefined,
  current: {
    displayName: string
    rank?: number | null
    time?: number | null
    score?: number | null
    scoreSuffix?: string
  },
  neighbors = 2,
): CenteredRankingRow[] {
  if (!Array.isArray(ranking) || ranking.length === 0) return []

  const sorted = [...ranking].sort((a, b) => a.rank - b.rank)
  const suffix = current.scoreSuffix ?? ''
  const formatEntry = (entry: PublicRankingEntry) =>
    typeof entry.timer === 'number'
      ? `${entry.timer.toFixed(3)} s`
      : `${entry.score}${suffix}`

  let meIndex = -1
  if (current.rank != null) {
    meIndex = sorted.findIndex(
      (entry) =>
        entry.rank === current.rank
        && (!entry.username || entry.username.toLowerCase() === current.displayName.toLowerCase()),
    )
    if (meIndex === -1) {
      meIndex = sorted.findIndex((entry) => entry.rank === current.rank)
    }
  }
  if (current.rank != null && meIndex === -1) {
    meIndex = sorted.findIndex(
      (entry) => entry.username && entry.username.toLowerCase() === current.displayName.toLowerCase(),
    )
  }

  const rows: CenteredRankingRow[] = sorted.map((entry) => ({
    key: `${entry.playerId}-${entry.rank}`,
    rank: entry.rank,
    username: entry.username || 'Jugador',
    valueLabel: formatEntry(entry),
    isCurrentPlayer: false,
  }))

  if (meIndex >= 0) {
    rows[meIndex] = { ...rows[meIndex], isCurrentPlayer: true }
  } else if (current.rank != null) {
    const valueLabel =
      typeof current.time === 'number'
        ? `${current.time.toFixed(3)} s`
        : current.score != null
        ? `${current.score}${suffix}`
        : '—'
    const myRow: CenteredRankingRow = {
      key: `me-${current.rank}`,
      rank: current.rank,
      username: current.displayName,
      valueLabel,
      isCurrentPlayer: true,
    }
    const insertAt = rows.findIndex((r) => r.rank > current.rank!)
    if (insertAt === -1) {
      rows.push(myRow)
      meIndex = rows.length - 1
    } else {
      rows.splice(insertAt, 0, myRow)
      meIndex = insertAt
    }
  } else {
    return []
  }

  const start = Math.max(0, meIndex - neighbors)
  const end = Math.min(rows.length, meIndex + neighbors + 1)
  return rows.slice(start, end)
}

type Props = {
  title: string
  displayName: string
  profilePicUrl?: string | null
  rank?: number | null
  ranking?: PublicRankingEntry[]
  provisional?: boolean
  playerTime?: number | null
  playerScore?: number | null
  scoreSuffix?: string
  notice: string | null
  children: ReactNode
}

export default function ScoreResultView({
  title,
  displayName,
  profilePicUrl,
  rank,
  ranking,
  provisional,
  playerTime,
  playerScore,
  scoreSuffix,
  notice,
  children,
}: Props) {
  const { t } = useParticipantLanguage()
  const rankingWindow = buildCenteredRankingWindow(ranking, {
    displayName,
    rank,
    time: playerTime,
    score: playerScore,
    scoreSuffix,
  })

  return (
    <div className="text-center space-y-4">
      <div className="flex flex-col items-center gap-2">
        <ProfileAvatar profilePicUrl={profilePicUrl} username={displayName} size="lg" />
        <h2 className="text-2xl font-bold">{title}</h2>
        <p className="text-sm text-textSub truncate max-w-full">{displayName}</p>
      </div>
      {children}
      {rank != null && (
        <p className="text-lg">
          {t('Posición: ')}<span className="font-bold">#{rank}</span>
          {provisional && ' · Provisional'}
        </p>
      )}
      {rankingWindow.length > 0 && (
        <section aria-label={t('Tu posición en el ranking')} className="overlay-game-host__ranking text-left">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-textSub pb-2">
            {t('Ranking')}
          </h3>
          <table className="w-full border-collapse text-sm">
            <tbody>
              {rankingWindow.map((row) => (
                <tr
                  key={row.key}
                  aria-current={row.isCurrentPlayer ? 'true' : undefined}
                  className={
                    row.isCurrentPlayer
                      ? 'overlay-game-host__ranking-current font-semibold'
                      : 'text-textSub'
                  }
                >
                  <td className="py-2 pl-2.5 pr-2 font-mono text-xs tabular-nums">#{row.rank}</td>
                  <td className="py-2 pr-2 truncate max-w-[10rem]">
                    {row.username}
                  </td>
                  <td className="py-2 pl-2 pr-2.5 text-right font-mono text-xs tabular-nums">
                    {row.valueLabel}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {notice && <p className="text-sm text-textSub">{notice}</p>}
    </div>
  )
}
