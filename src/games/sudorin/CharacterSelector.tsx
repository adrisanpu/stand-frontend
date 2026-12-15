import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import {
  CHARACTER_CATALOG,
  type CharacterCatalogEntry,
  type CharacterId,
} from './characterCatalog'
import { SUDORIN_PALETTE } from './palette'
import { createPanotTexture } from './panotTexture'

interface CharacterSelectorProps {
  selectedId: CharacterId
  localBestMeters: number
  pendingVoucherCount: number
  useTestSeed: boolean
  reducedMotion: boolean
  onSelect: (id: CharacterId) => void
  onConfirm: (character: CharacterCatalogEntry) => void
  onToggleTestSeed: () => void
  onOpenMyVouchers: () => void
}

/**
 * First mobile screen: «Elige tu personaje».
 * - Live 3D voxel pedestal preview with sunset amber/plum lighting & selection animation.
 * - All 5 characters accessible via portrait tabs or left/right arrows.
 * - Sudorín sits in slot 1 and is preselected on first visit.
 * - Confirm button reads "Jugar con [nombre]" and consumes the tap so gameplay starts still at 0 m.
 */
export default function CharacterSelector({
  selectedId,
  localBestMeters,
  pendingVoucherCount,
  useTestSeed,
  reducedMotion,
  onSelect,
  onConfirm,
  onToggleTestSeed,
  onOpenMyVouchers,
}: CharacterSelectorProps) {
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const selectedIndex = Math.max(
    0,
    CHARACTER_CATALOG.findIndex((c) => c.id === selectedId),
  )
  const selected = CHARACTER_CATALOG[selectedIndex]

  // Live 3D voxel character preview on a panot pedestal
  useEffect(() => {
    const canvas = previewCanvasRef.current
    if (!canvas) return

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: true,
      powerPreference: 'high-performance',
    })
    renderer.setPixelRatio(1)
    renderer.setSize(280, 280, false)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.BasicShadowMap

    const scene = new THREE.Scene()
    const camera = new THREE.OrthographicCamera(-1.35, 1.35, 1.5, -1.2, 0.1, 40)
    camera.position.set(2.4, 2.7, 5.2)
    camera.lookAt(0, 0.62, 0)

    const hemi = new THREE.HemisphereLight(
      SUDORIN_PALETTE.hemiSkyColor,
      SUDORIN_PALETTE.hemiGroundColor,
      1.1,
    )
    scene.add(hemi)

    const sun = new THREE.DirectionalLight(SUDORIN_PALETTE.sunColor, 2.05)
    sun.position.set(-4, 6, 4)
    sun.castShadow = true
    sun.shadow.mapSize.set(512, 512)
    scene.add(sun)

    // Panot pedestal tile
    const panotTex = createPanotTexture(32)
    const topMat = new THREE.MeshLambertMaterial({ map: panotTex, color: 0xffffff })
    const sideMat = new THREE.MeshLambertMaterial({
      color: SUDORIN_PALETTE.curbSide,
      flatShading: true,
    })
    const pedestal = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.22, 1.45), [
      sideMat,
      sideMat,
      topMat,
      sideMat,
      sideMat,
      sideMat,
    ])
    pedestal.position.set(0, -0.11, 0)
    pedestal.receiveShadow = true
    scene.add(pedestal)

    // Character model rotated to face camera (front view in selector, full body)
    const model = selected.createModel()
    model.rotation.y = Math.PI
    scene.add(model)

    let rafId = 0
    const start = performance.now()
    const renderFrame = (now: number) => {
      const elapsed = (now - start) / 1000
      if (!reducedMotion) {
        selected.animateSelection(model, elapsed)
      } else {
        model.rotation.y = Math.PI + 0.22
        model.position.set(0, 0, 0)
      }
      renderer.render(scene, camera)
      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(renderFrame)
      }
    }
    rafId = window.requestAnimationFrame(renderFrame)

    return () => {
      window.cancelAnimationFrame(rafId)
      panotTex.dispose()
      pedestal.geometry.dispose()
      topMat.dispose()
      sideMat.dispose()
      model.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose()
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose())
          else obj.material.dispose()
        }
      })
      renderer.dispose()
    }
  }, [selected, reducedMotion])

  const stepSelection = (delta: number) => {
    const nextIdx = (selectedIndex + delta + CHARACTER_CATALOG.length) % CHARACTER_CATALOG.length
    onSelect(CHARACTER_CATALOG[nextIdx].id)
  }

  return (
    <section
      className="sudorin-selector"
      aria-label="Elige tu personaje"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <header className="sudorin-selector__header">
        <div className="sudorin-selector__brand">SUDORÍN · CRUCES DE BARCELONA</div>
        <h1 className="sudorin-selector__title">Elige tu personaje</h1>
        {localBestMeters > 0 && (
          <div className="sudorin-selector__record">Tu récord local: {localBestMeters} m</div>
        )}
      </header>

      <div className="sudorin-selector__stage">
        <button
          type="button"
          className="sudorin-selector__arrow"
          aria-label="Personaje anterior"
          onClick={() => stepSelection(-1)}
        >
          ‹
        </button>

        <div className="sudorin-selector__preview-box">
          <canvas
            ref={previewCanvasRef}
            className="sudorin-selector__canvas"
            aria-label={`Vista previa 3D de ${selected.name}`}
          />
          {selected.provisional && (
            <span className="sudorin-selector__badge">Propuesta provisional</span>
          )}
        </div>

        <button
          type="button"
          className="sudorin-selector__arrow"
          aria-label="Siguiente personaje"
          onClick={() => stepSelection(1)}
        >
          ›
        </button>
      </div>

      <div className="sudorin-selector__info">
        <h2 className="sudorin-selector__name">{selected.name}</h2>
        <p className="sudorin-selector__narrator">«{selected.narratorLine}»</p>
      </div>

      <div className="sudorin-selector__roster" role="listbox" aria-label="Cinco personajes jugables">
        {CHARACTER_CATALOG.map((entry) => {
          const active = entry.id === selected.id
          return (
            <button
              key={entry.id}
              type="button"
              role="option"
              aria-selected={active}
              className={`sudorin-roster-chip${active ? ' sudorin-roster-chip--active' : ''}`}
              onClick={() => onSelect(entry.id)}
            >
              <span
                className="sudorin-roster-chip__dot"
                style={{
                  background: `linear-gradient(135deg, ${entry.accentHex} 55%, ${entry.secondaryHex} 55%)`,
                }}
              />
              <span className="sudorin-roster-chip__label">{entry.name}</span>
            </button>
          )
        })}
      </div>

      <button
        type="button"
        className="sudorin-cta-primary"
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          onConfirm(selected)
        }}
      >
        Jugar con {selected.name}
      </button>

      <div className="sudorin-selector__footer-tools">
        <button
          type="button"
          className={`sudorin-chip-btn${useTestSeed ? ' sudorin-chip-btn--on' : ''}`}
          onClick={onToggleTestSeed}
        >
          {useTestSeed ? 'Semilla fija: prueba-taxi (ON)' : 'Semilla prueba taxi'}
        </button>
        {pendingVoucherCount > 0 && (
          <button type="button" className="sudorin-chip-btn" onClick={onOpenMyVouchers}>
            Mis vales ({pendingVoucherCount})
          </button>
        )}
      </div>
    </section>
  )
}
