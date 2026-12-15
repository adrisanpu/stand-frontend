import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  DEFAULT_CHARACTER_ID,
  getCharacterById,
  type CharacterCatalogEntry,
  type CharacterId,
} from './characterCatalog'
import CharacterSelector from './CharacterSelector'
import GachaponMachine from './GachaponMachine'
import { GAMEPLAY_CONFIG, type PrizeCategoryId } from './gameConfig'
import PrizeCard from './PrizeCard'
import {
  createRunId,
  drawPrizeForRun,
  getOrCreateDeviceProfile,
  getParticipantVouchers,
  loadStandDb,
  recordRunCompletion,
  saveDeviceProfile,
  type LocalDeviceProfile,
  type PrizeVoucher,
} from './standStore'
import SudorinGameStage from './SudorinGameStage'
import './sudorin.css'

type MobilePhase = 'selector' | 'playing' | 'gachapon' | 'prize'

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  })
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReduced(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return reduced
}

/**
 * Main mobile stand entry route (`/sudorin`).
 * Flow: Character Selector -> Infinite 432x768 Voxel Crossing -> Gachapon Machine -> Prize Card with QR.
 * Recovers active unfinished capsule/prize across reloads without duplicating ranking or draw rights.
 */
export default function SudorinMobilePage() {
  const [params] = useSearchParams()
  const explicitAlias = params.get('alias')
  const explicitSeed = params.get('seed')
  const demoModeEnabled = params.get('demo') === '1'
  const reducedMotion = usePrefersReducedMotion()

  const [profile, setProfile] = useState<LocalDeviceProfile>(() =>
    getOrCreateDeviceProfile(explicitAlias),
  )

  const [selectedCharacterId, setSelectedCharacterId] = useState<CharacterId>(() =>
    profile.hasVisitedBefore ? profile.lastCharacterId : DEFAULT_CHARACTER_ID,
  )

  const [useTestSeed, setUseTestSeed] = useState(
    () => explicitSeed === GAMEPLAY_CONFIG.testCrossingSeed,
  )
  const [showVouchersModal, setShowVouchersModal] = useState(false)

  // Recover unfinished gachapon / prize state if page reloaded mid-drop or on result card
  const recovered = useMemo(() => {
    if (!profile.activeRunId) return null
    const db = loadStandDb()
    const run = db.runs[profile.activeRunId]
    if (!run) return null
    const voucher = run.voucherId ? db.vouchers[run.voucherId] ?? null : null
    return { run, voucher }
  }, [profile.activeRunId])

  const [phase, setPhase] = useState<MobilePhase>(() => {
    if (recovered) {
      return recovered.voucher && profile.activeRunOpened ? 'prize' : 'gachapon'
    }
    return 'selector'
  })

  const [activeRunId, setActiveRunId] = useState<string | null>(
    () => recovered?.run.runId ?? null,
  )
  const [lastDistanceMeters, setLastDistanceMeters] = useState<number>(
    () => recovered?.run.distanceMeters ?? 0,
  )
  const [activeVoucher, setActiveVoucher] = useState<PrizeVoucher | null>(
    () => recovered?.voucher ?? null,
  )
  const [hasSeenControlHint, setHasSeenControlHint] = useState(false)

  const selectedCharacter = useMemo(
    () => getCharacterById(selectedCharacterId),
    [selectedCharacterId],
  )

  const participantVouchers = useMemo(
    () => getParticipantVouchers(profile.participantId),
    [profile.participantId, activeVoucher, phase],
  )

  const pendingVoucherCount = useMemo(
    () => participantVouchers.filter((v) => v.redeemable && !v.redeemed).length,
    [participantVouchers],
  )

  const persistProfile = useCallback((updater: (prev: LocalDeviceProfile) => LocalDeviceProfile) => {
    setProfile((prev) => {
      const next = updater(prev)
      saveDeviceProfile(next)
      return next
    })
  }, [])

  const handleSelectCharacter = useCallback(
    (id: CharacterId) => {
      setSelectedCharacterId(id)
      persistProfile((prev) => ({
        ...prev,
        lastCharacterId: id,
        hasVisitedBefore: true,
      }))
    },
    [persistProfile],
  )

  const handleConfirmPlay = useCallback(
    (character: CharacterCatalogEntry) => {
      const nextRunId = createRunId()
      setSelectedCharacterId(character.id)
      setActiveRunId(nextRunId)
      setActiveVoucher(null)
      setLastDistanceMeters(0)
      persistProfile((prev) => ({
        ...prev,
        lastCharacterId: character.id,
        hasVisitedBefore: true,
        activeRunId: null,
        activeRunOpened: false,
      }))
      setPhase('playing')
    },
    [persistProfile],
  )

  const handleRunFinished = useCallback(
    (distanceMeters: number) => {
      const runId = activeRunId ?? createRunId()
      setActiveRunId(runId)
      setLastDistanceMeters(distanceMeters)

      // Record closure immediately so live 16:9 ranking updates even if player never touches crank!
      recordRunCompletion({
        runId,
        participantId: profile.participantId,
        alias: profile.alias,
        characterId: selectedCharacter.id,
        distanceMeters,
      })

      persistProfile((prev) => ({
        ...prev,
        localBestMeters: Math.max(prev.localBestMeters, distanceMeters),
        activeRunId: runId,
        activeRunOpened: false,
      }))
      setPhase('gachapon')
    },
    [activeRunId, profile.participantId, profile.alias, selectedCharacter.id, persistProfile],
  )

  // Voluntary exit mid-run NEVER triggers a prize draw (Section 02)
  const handleVoluntaryExit = useCallback(() => {
    setActiveRunId(null)
    setActiveVoucher(null)
    persistProfile((prev) => ({
      ...prev,
      activeRunId: null,
      activeRunOpened: false,
    }))
    setPhase('selector')
  }, [persistProfile])

  const handleRequestDraw = useCallback(
    (demoCategory?: PrizeCategoryId | null) => {
      if (!activeRunId) {
        return { ok: false, errorMessage: 'No se encontró la partida activa.' }
      }
      const res = drawPrizeForRun(activeRunId, { demoCategory: demoCategory ?? null })
      if (res.status === 'ok') {
        setActiveVoucher(res.voucher)
        return { ok: true, voucher: res.voucher }
      }
      if (res.status === 'no_eligible') {
        return { ok: false, errorMessage: res.message }
      }
      return { ok: false, errorMessage: 'Partida no localizada. Pulsa «Recuperar mi premio».' }
    },
    [activeRunId],
  )

  const handleCapsuleOpened = useCallback(
    (voucher: PrizeVoucher) => {
      setActiveVoucher(voucher)
      persistProfile((prev) => ({
        ...prev,
        activeRunId: voucher.runId,
        activeRunOpened: true,
      }))
      setPhase('prize')
    },
    [persistProfile],
  )

  const handlePlayAgain = useCallback(() => {
    setActiveRunId(null)
    setActiveVoucher(null)
    persistProfile((prev) => ({
      ...prev,
      activeRunId: null,
      activeRunOpened: false,
    }))
    setPhase('selector')
  }, [persistProfile])

  const activeSeed = explicitSeed || (useTestSeed ? GAMEPLAY_CONFIG.testCrossingSeed : undefined)

  return (
    <main className="sudorin-viewport-shell sudorin-viewport-shell--mobile">
      <div className="sudorin-stage-frame sudorin-stage-frame--mobile">
        {phase === 'selector' && (
          <CharacterSelector
            selectedId={selectedCharacterId}
            localBestMeters={profile.localBestMeters}
            pendingVoucherCount={pendingVoucherCount}
            useTestSeed={useTestSeed}
            reducedMotion={reducedMotion}
            onSelect={handleSelectCharacter}
            onConfirm={handleConfirmPlay}
            onToggleTestSeed={() => setUseTestSeed((v) => !v)}
            onOpenMyVouchers={() => setShowVouchersModal(true)}
          />
        )}

        {phase === 'playing' && (
          <SudorinGameStage
            character={selectedCharacter}
            seed={activeSeed}
            reducedMotion={reducedMotion}
            showFirstTimeHint={!hasSeenControlHint}
            onFirstMoveAccepted={() => setHasSeenControlHint(true)}
            onRunFinished={handleRunFinished}
            onVoluntaryExit={handleVoluntaryExit}
          />
        )}

        {phase === 'gachapon' && activeRunId && (
          <GachaponMachine
            runId={activeRunId}
            distanceMeters={lastDistanceMeters}
            reducedMotion={reducedMotion}
            initialVoucher={activeVoucher}
            demoModeEnabled={demoModeEnabled || true}
            onRequestDraw={handleRequestDraw}
            onCapsuleOpened={handleCapsuleOpened}
          />
        )}

        {phase === 'prize' && activeVoucher && (
          <div className="sudorin-prize-screen">
            <PrizeCard
              voucher={activeVoucher}
              showPlayAgain
              showOpenVoucherLink
              onPlayAgain={handlePlayAgain}
            />
          </div>
        )}

        {/* Drawer to keep previous pending vouchers accessible */}
        {showVouchersModal && (
          <div
            className="sudorin-pause-overlay"
            role="dialog"
            aria-modal="true"
            aria-label="Mis vales anteriores"
          >
            <div className="sudorin-pause-card sudorin-vouchers-modal">
              <h2>Mis vales</h2>
              {participantVouchers.length === 0 ? (
                <p className="sudorin-pause-card__meta">Aún no tienes vales guardados.</p>
              ) : (
                <ul className="sudorin-vouchers-list">
                  {participantVouchers.map((v) => (
                    <li key={v.voucherId} className="sudorin-vouchers-list__item">
                      <div>
                        <strong>{v.label}</strong>
                        <span className="sudorin-vouchers-list__code"> · {v.shortCode}</span>
                        <div className="sudorin-vouchers-list__status">
                          {!v.redeemable
                            ? 'Informativo'
                            : v.redeemed
                              ? 'Ya entregado'
                              : 'Pendiente de canje'}
                        </div>
                      </div>
                      <Link
                        to={`/sudorin/vale/${encodeURIComponent(v.voucherId)}`}
                        className="sudorin-art-btn"
                      >
                        Abrir
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <button
                type="button"
                className="sudorin-cta-secondary"
                onClick={() => setShowVouchersModal(false)}
              >
                Cerrar
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}
