import { useCallback, useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { type CharacterCatalogEntry } from './characterCatalog'
import { GAMEPLAY_CONFIG } from './gameConfig'
import { ENGINE_DEFAULTS, SUDORIN_PALETTE } from './palette'
import { sudorinAudio } from './sudorinAudio'
import { SudorinRenderer } from './sudorinRenderer'
import {
  classifyPointerGesture,
  SudorinSimulation,
  type MoveDirection,
  type PropKind,
  type VehicleKind,
  type WorldRow,
} from './sudorinSimulation'
import {
  createBenchModel,
  createBicingRackModel,
  createBollardModel,
  createBusModel,
  createCarModel,
  createCyclistModel,
  createHedgeModel,
  createKioskModel,
  createMopedModel,
  createPlanterModel,
  createTaxiModel,
  createTrafficLightModel,
  createTreeModel,
  createVanModel,
} from './voxelModels'

interface SudorinGameStageProps {
  character: CharacterCatalogEntry
  seed?: string
  reducedMotion: boolean
  showFirstTimeHint: boolean
  onFirstMoveAccepted: () => void
  onRunFinished: (distanceMeters: number) => void
  onVoluntaryExit: () => void
}

interface RowVisualHandle {
  row: number
  group: THREE.Group
  vehicleMeshes: Map<string, THREE.Group>
  signalHandle: ReturnType<typeof createTrafficLightModel> | null
}

function createPropMesh(kind: PropKind): THREE.Group {
  switch (kind) {
    case 'tree':
      return createTreeModel(0.92)
    case 'bench':
      return createBenchModel()
    case 'planter':
      return createPlanterModel(1.0)
    case 'hedge':
      return createHedgeModel(1)
    case 'bollard':
      return createBollardModel()
    case 'kiosk':
      return createKioskModel()
    case 'bicing':
      return createBicingRackModel()
  }
}

function createVehicleMesh(kind: VehicleKind, variant: number): THREE.Group {
  switch (kind) {
    case 'taxi':
      return createTaxiModel()
    case 'bus':
      return createBusModel()
    case 'car_blue':
      return createCarModel('blue')
    case 'car_green':
      return createCarModel('green')
    case 'car_red':
      return createCarModel('red')
    case 'car_purple':
      return createCarModel('purple')
    case 'van':
      return createVanModel()
    case 'moped':
      return createMopedModel()
    case 'cyclist':
      return createCyclistModel(
        variant % 2 === 0 ? 0xf6d33b : 0xe33d35,
        variant % 2 === 0 ? 0x4b77d6 : 0x3b86e6,
      )
  }
}

function disposeObjectTree(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose()
      if (Array.isArray(child.material)) {
        child.material.forEach((m) => m.dispose())
      } else {
        child.material.dispose()
      }
    }
  })
}

/**
 * Playable vertical 9:16 Three.js voxel stage at 432x768 internal resolution.
 * Driven by the deterministic 60 Hz `SudorinSimulation` engine.
 */
export default function SudorinGameStage({
  character,
  seed,
  reducedMotion,
  showFirstTimeHint,
  onFirstMoveAccepted,
  onRunFinished,
  onVoluntaryExit,
}: SudorinGameStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const simRef = useRef<SudorinSimulation | null>(null)
  const finishDispatchedRef = useRef(false)
  const activePointerRef = useRef<{ id: number; startX: number; startY: number } | null>(null)

  const [distanceMeters, setDistanceMeters] = useState(0)
  const [paused, setPaused] = useState(false)
  const [inactivityWarning, setInactivityWarning] = useState(false)
  const [hintVisible, setHintVisible] = useState(showFirstTimeHint)
  const [impactFlash, setImpactFlash] = useState(false)
  const [muted, setMuted] = useState(sudorinAudio.isMuted())
  const [runKey, setRunKey] = useState(0)

  const applyMove = useCallback(
    (dir: MoveDirection) => {
      const sim = simRef.current
      if (!sim) return
      const hadMovedBefore = sim.hasMovedOnce
      const accepted = sim.requestMove(dir)
      if (accepted) {
        sudorinAudio.playHop()
        if (!hadMovedBefore && sim.hasMovedOnce) {
          setHintVisible(false)
          onFirstMoveAccepted()
        }
      } else if (sim.status === 'ready' || sim.status === 'playing') {
        sudorinAudio.playBlocked()
      }
    },
    [onFirstMoveAccepted],
  )

  const handlePauseToggle = useCallback((nextPaused: boolean) => {
    setPaused(nextPaused)
    simRef.current?.setPaused(nextPaused)
  }, [])

  const handleRestart = useCallback(() => {
    finishDispatchedRef.current = false
    setPaused(false)
    setDistanceMeters(0)
    setInactivityWarning(false)
    setImpactFlash(false)
    setRunKey((k) => k + 1)
  }, [])

  // Keyboard controls (Arrows + WASD, ignoring auto-repeat; Escape/P for pause)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return
      if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
        e.preventDefault()
        setPaused((prev) => {
          const next = !prev
          simRef.current?.setPaused(next)
          return next
        })
        return
      }
      if (paused) return

      const key = e.key.toLowerCase()
      if (key === 'arrowup' || key === 'w' || key === ' ') {
        e.preventDefault()
        applyMove('up')
      } else if (key === 'arrowdown' || key === 's') {
        e.preventDefault()
        applyMove('down')
      } else if (key === 'arrowleft' || key === 'a') {
        e.preventDefault()
        applyMove('left')
      } else if (key === 'arrowright' || key === 'd') {
        e.preventDefault()
        applyMove('right')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [applyMove, paused])

  // Auto-pause when tab becomes hidden
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && simRef.current && simRef.current.status !== 'impact' && simRef.current.status !== 'finished') {
        handlePauseToggle(true)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [handlePauseToggle])

  // Main Three.js + Fixed-Timestep 60 Hz Game Loop
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    finishDispatchedRef.current = false
    const sim = new SudorinSimulation(seed)
    simRef.current = sim

    const engine = new SudorinRenderer({
      canvas,
      renderWidth: ENGINE_DEFAULTS.renderWidth,
      renderHeight: ENGINE_DEFAULTS.renderHeight,
      frustumWidth: ENGINE_DEFAULTS.frustumWidth,
    })

    const tanAz = Math.tan(THREE.MathUtils.degToRad(ENGINE_DEFAULTS.cameraAzimuthDeg))
    const sidewalkY = 0.14
    const rowVisuals = new Map<number, RowVisualHandle>()

    // Create player avatar + ground-projected shadow disc
    const avatar = character.createModel()
    engine.layers.player.add(avatar)

    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.32, 12),
      new THREE.MeshBasicMaterial({
        color: SUDORIN_PALETTE.shadowViolet,
        transparent: true,
        opacity: 0.45,
      }),
    )
    shadowDisc.rotation.x = -Math.PI / 2
    engine.layers.player.add(shadowDisc)

    // Impact voxel dust particles (hidden until collision)
    const dustGroup = new THREE.Group()
    dustGroup.visible = false
    const dustCubes: Array<{ mesh: THREE.Mesh; vx: number; vy: number; vz: number }> = []
    const dustMat = new THREE.MeshBasicMaterial({ color: 0xffe4c4 })
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), dustMat)
      dustGroup.add(m)
      dustCubes.push({
        mesh: m,
        vx: (Math.cos((i / 8) * Math.PI * 2) * 2.4),
        vy: 1.5 + (i % 3) * 0.7,
        vz: Math.sin((i / 8) * Math.PI * 2) * 1.4,
      })
    }
    engine.layers.player.add(dustGroup)

    const syncWorldRows = () => {
      const activeRows = sim.getRows()
      const activeIds = new Set<number>()

      for (const rowData of activeRows) {
        activeIds.add(rowData.row)
        let handle = rowVisuals.get(rowData.row)
        if (!handle) {
          handle = createRowVisual(engine, rowData, sidewalkY)
          rowVisuals.set(rowData.row, handle)
        }
        // Update vehicles positions & traffic signal
        for (const v of rowData.vehicles) {
          const mesh = handle.vehicleMeshes.get(v.id)
          if (mesh) {
            mesh.position.x = v.x
          }
        }
        if (handle.signalHandle && rowData.signal) {
          handle.signalHandle.setLight(rowData.signal.phase)
        }
      }

      // Dispose recycled rows no longer in simulation
      for (const [rowNum, handle] of rowVisuals.entries()) {
        if (!activeIds.has(rowNum)) {
          engine.layers.ground.remove(handle.group)
          disposeObjectTree(handle.group)
          rowVisuals.delete(rowNum)
        }
      }
    }

    let rafId = 0
    let lastTimeMs = performance.now()
    let accumulatorSec = 0
    let smoothCameraRow = 0
    let impactElapsedMs = 0
    let impactTimeoutTriggered = false

    const tickFrame = (nowMs: number) => {
      const rawDt = Math.min(0.1, Math.max(0, (nowMs - lastTimeMs) / 1000))
      lastTimeMs = nowMs

      if (sim.status !== 'paused' && sim.status !== 'finished') {
        accumulatorSec += rawDt
        while (accumulatorSec >= GAMEPLAY_CONFIG.fixedDtSec) {
          sim.stepFixedTick()
          accumulatorSec -= GAMEPLAY_CONFIG.fixedDtSec
        }
      }

      const snap = sim.getSnapshot()
      syncWorldRows()

      // Position player avatar & ground-projected shadow
      const playerRowData = sim.getRow(Math.round(snap.player.zRow))
      const baseGroundY = playerRowData && playerRowData.kind === 'sidewalk' ? sidewalkY : 0.02
      const worldZ = -snap.player.zRow

      // Handle impact knockback & dust burst (~320 ms) before transitioning to gachapon machine
      if (snap.status === 'impact' && snap.impact) {
        if (impactElapsedMs === 0) {
          sudorinAudio.playImpact()
          setImpactFlash(true)
          if (!reducedMotion) {
            dustGroup.visible = true
            dustGroup.position.set(snap.player.x, baseGroundY + 0.25, worldZ)
            for (const p of dustCubes) {
              p.mesh.position.set(0, 0, 0)
            }
          }
        }

        impactElapsedMs += rawDt * 1000
        const tSec = impactElapsedMs / 1000

        if (!reducedMotion) {
          const knockX = snap.impact.knockDirX * Math.min(1.1, tSec * 4.8)
          avatar.position.set(snap.player.x + knockX, baseGroundY + 0.05, worldZ)
          avatar.scale.set(1.25, 0.45, 1.25)
          avatar.rotation.z = snap.impact.knockDirX * -0.55
          for (const p of dustCubes) {
            p.mesh.position.set(
              (p.vx + snap.impact.knockDirX * 1.6) * tSec,
              Math.max(0, p.vy * tSec - 4.2 * tSec * tSec),
              p.vz * tSec,
            )
            p.mesh.scale.setScalar(Math.max(0.01, 1 - tSec * 2.4))
          }
        } else {
          avatar.position.set(snap.player.x, baseGroundY, worldZ)
        }

        if (impactElapsedMs >= GAMEPLAY_CONFIG.impactDelayMs && !impactTimeoutTriggered) {
          impactTimeoutTriggered = true
          sim.markFinished()
          if (!finishDispatchedRef.current) {
            finishDispatchedRef.current = true
            onRunFinished(snap.distanceMeters)
          }
        }
      } else {
        const jumpY = reducedMotion ? 0 : snap.player.jumpHeight
        avatar.position.set(snap.player.x, baseGroundY + jumpY, worldZ)
        if (!reducedMotion) {
          avatar.scale.set(snap.player.scaleX, snap.player.scaleY, snap.player.scaleZ)
        } else {
          avatar.scale.set(1, 1, 1)
        }
        avatar.rotation.z = 0
        // Subtle facing turn (up = 0 / back to camera, left = +PI/2, right = -PI/2, down = PI)
        const targetYaw =
          snap.player.facing === 'up'
            ? 0
            : snap.player.facing === 'left'
              ? Math.PI * 0.42
              : snap.player.facing === 'right'
                ? -Math.PI * 0.42
                : Math.PI
        avatar.rotation.y = targetYaw
      }

      shadowDisc.position.set(snap.player.x, baseGroundY + 0.015, worldZ)
      const shadowScale = Math.max(0.65, 1 - snap.player.jumpHeight * 0.9)
      shadowDisc.scale.setScalar(shadowScale)

      // Smooth orthographic camera tracking forward so player stays in lower third (~73%)
      // with several crossings visible ahead.
      const targetCamRow = Math.max(snap.cameraLeadRow, snap.player.zRow)
      smoothCameraRow += (targetCamRow - smoothCameraRow) * Math.min(1, rawDt * 8.5)
      const focusZ = -(smoothCameraRow + 6.8)
      const focusX = snap.player.x * 0.25 + (focusZ + smoothCameraRow) * tanAz
      engine.setCameraFocus(focusX, focusZ)

      engine.render()

      setDistanceMeters((prev) => (prev === snap.distanceMeters ? prev : snap.distanceMeters))
      setInactivityWarning((prev) => (prev === snap.inactivityWarning ? prev : snap.inactivityWarning))

      rafId = window.requestAnimationFrame(tickFrame)
    }

    syncWorldRows()
    rafId = window.requestAnimationFrame(tickFrame)

    return () => {
      window.cancelAnimationFrame(rafId)
      for (const handle of rowVisuals.values()) {
        engine.layers.ground.remove(handle.group)
        disposeObjectTree(handle.group)
      }
      rowVisuals.clear()
      engine.dispose()
      simRef.current = null
    }
  }, [character, seed, reducedMotion, onRunFinished, runKey])

  // Touch / pointer gesture handler (first pointer only, resolved once on release)
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (paused) return
    if (activePointerRef.current !== null) return
    activePointerRef.current = { id: e.pointerId, startX: e.clientX, startY: e.clientY }
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // Ignore capture errors on synthetic events
    }
  }

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const active = activePointerRef.current
    if (!active || active.id !== e.pointerId) return
    activePointerRef.current = null
    if (paused) return
    const dir = classifyPointerGesture(e.clientX - active.startX, e.clientY - active.startY)
    applyMove(dir)
  }

  const onPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current?.id === e.pointerId) {
      activePointerRef.current = null
    }
  }

  const formattedMeters = String(distanceMeters).padStart(3, '0')

  return (
    <div
      className="sudorin-game-board"
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      role="application"
      aria-label="Tablero de juego Sudorín Cruces de Barcelona"
    >
      <canvas ref={canvasRef} className="sudorin-canvas" />

      {impactFlash && <div className="sudorin-impact-flash" aria-hidden="true" />}

      {/* Top HUD (crisp screen resolution) */}
      <div className="sudorin-hud-distance" aria-live="polite" data-testid="sudorin-distance-hud">
        {formattedMeters}
        <span className="sudorin-hud-distance__unit">m</span>
      </div>

      <div
        className="sudorin-hud-actions"
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="sudorin-hud-icon-btn"
          aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
          onClick={() => {
            const next = !muted
            sudorinAudio.setMuted(next)
            setMuted(next)
          }}
        >
          {muted ? '🔇' : '🔊'}
        </button>
        <button
          type="button"
          className="sudorin-hud-icon-btn"
          aria-label="Pausar partida"
          onClick={() => handlePauseToggle(true)}
        >
          ⏸
        </button>
      </div>

      {/* First-time control hint on starting sidewalk */}
      {hintVisible && !paused && (
        <div className="sudorin-first-hint" role="status">
          Toca para avanzar. Desliza para moverte
        </div>
      )}

      {/* Inactivity lag warning bar at bottom edge (appears at 8 s) */}
      {inactivityWarning && !paused && (
        <div className="sudorin-lag-warning" role="alert">
          ¡Avanza! El tráfico y la cámara te alcanzan
        </div>
      )}

      {/* Pause Overlay (consumes all gestures & freezes simulation) */}
      {paused && (
        <div
          className="sudorin-pause-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Juego en pausa"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
        >
          <div className="sudorin-pause-card">
            <h2>Pausa</h2>
            <p className="sudorin-pause-card__meta">
              {character.name} · {distanceMeters} m
            </p>
            <button
              type="button"
              className="sudorin-cta-primary"
              onClick={() => handlePauseToggle(false)}
            >
              Continuar
            </button>
            <button
              type="button"
              className="sudorin-cta-secondary"
              onClick={handleRestart}
            >
              Reiniciar
            </button>
            <button
              type="button"
              className="sudorin-cta-ghost"
              onClick={onVoluntaryExit}
            >
              Cambiar personaje (sin premio)
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function createRowVisual(
  engine: SudorinRenderer,
  rowData: WorldRow,
  sidewalkY: number,
): RowVisualHandle {
  const group = new THREE.Group()
  group.name = `world_row_${rowData.row}`
  const z = -rowData.row
  const bandWidth = 30

  // Ground surface
  if (rowData.kind === 'sidewalk') {
    const slab = engine.addSidewalkBand(z, 1, bandWidth, sidewalkY)
    engine.layers.ground.remove(slab)
    group.add(slab)
  } else if (rowData.kind === 'bike_lane') {
    const lane = engine.addBikeLaneBand(z, 1, bandWidth)
    engine.layers.ground.remove(lane)
    group.add(lane)
  } else {
    const road = engine.addRoadBand(z, 1, bandWidth)
    engine.layers.ground.remove(road)
    group.add(road)
  }

  // Optional crosswalk stripes for readability on road lanes
  if (rowData.kind === 'road' && rowData.crosswalkCol !== null) {
    const cw = engine.addCrosswalk(rowData.crosswalkCol, z, 0.92, 2)
    engine.layers.markings.remove(cw)
    group.add(cw)
  }

  // Sidewalk props (blocking obstacles)
  for (const prop of rowData.props) {
    const mesh = createPropMesh(prop.kind)
    mesh.position.set(prop.col, sidewalkY, z)
    group.add(mesh)
  }

  // Vehicles
  const vehicleMeshes = new Map<string, THREE.Group>()
  for (const v of rowData.vehicles) {
    const mesh = createVehicleMesh(v.kind, v.variant)
    mesh.position.set(v.x, 0.01, z)
    mesh.rotation.y = rowData.dir === 1 ? 0 : Math.PI
    group.add(mesh)
    vehicleMeshes.set(v.id, mesh)
  }

  // Lateral traffic signal post (50-79 m)
  let signalHandle: ReturnType<typeof createTrafficLightModel> | null = null
  if (rowData.signal) {
    signalHandle = createTrafficLightModel()
    signalHandle.group.position.set(rowData.signal.postX, 0.02, z - 0.36)
    signalHandle.setLight(rowData.signal.phase)
    group.add(signalHandle.group)
  }

  engine.layers.ground.add(group)
  return {
    row: rowData.row,
    group,
    vehicleMeshes,
    signalHandle,
  }
}
