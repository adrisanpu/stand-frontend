import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ENGINE_DEFAULTS } from './palette'
import { buildScene28m, type Scene28mHandles } from './scene28m'
import { SudorinRenderer } from './sudorinRenderer'
import './sudorin.css'

type ResolutionPreset = '216x384' | '324x576' | '432x768'

const RESOLUTION_MAP: Record<ResolutionPreset, [number, number]> = {
  '216x384': [216, 384],
  '324x576': [324, 576],
  '432x768': [432, 768],
}

/**
 * Reproducible 9:16 art-comparison route (`/sudorin/escena-28m`).
 * Add `?clean=1` to hide the test toolbar for pure 9:16 frame capture.
 */
export default function SudorinScene28mPage() {
  const [params] = useSearchParams()
  const cleanCapture = params.get('clean') === '1'
  const initialResParam = params.get('res') as ResolutionPreset | null
  const initialRes: ResolutionPreset =
    initialResParam && initialResParam in RESOLUTION_MAP ? initialResParam : '432x768'

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const rendererRef = useRef<SudorinRenderer | null>(null)
  const handlesRef = useRef<Scene28mHandles | null>(null)

  const [sudorinVisible, setSudorinVisible] = useState(true)
  const [taxiOffsetX, setTaxiOffsetX] = useState(0)
  const [resolution, setResolution] = useState<ResolutionPreset>(initialRes)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const [rw, rh] = RESOLUTION_MAP[initialRes]
    const engine = new SudorinRenderer({
      canvas,
      renderWidth: rw,
      renderHeight: rh,
      frustumWidth: ENGINE_DEFAULTS.frustumWidth,
    })
    const handles = buildScene28m(engine)

    rendererRef.current = engine
    handlesRef.current = handles

    return () => {
      engine.dispose()
      rendererRef.current = null
      handlesRef.current = null
    }
  }, [initialRes])

  useEffect(() => {
    handlesRef.current?.setSudorinVisible(sudorinVisible)
  }, [sudorinVisible])

  useEffect(() => {
    handlesRef.current?.setLeadTaxiOffsetX(taxiOffsetX)
  }, [taxiOffsetX])

  useEffect(() => {
    const engine = rendererRef.current
    if (!engine) return
    const [rw, rh] = RESOLUTION_MAP[resolution]
    engine.setRenderResolution(rw, rh)
    engine.render()
  }, [resolution])

  return (
    <main
      className={`sudorin-viewport-shell${cleanCapture ? ' sudorin-viewport-shell--clean' : ''}`}
    >
      <div className="sudorin-stage-frame" data-testid="sudorin-scene-28m-frame">
        <canvas ref={canvasRef} className="sudorin-canvas" />
        <div className="sudorin-hud-distance" aria-label="Distancia 28 metros">
          028<span className="sudorin-hud-distance__unit">m</span>
        </div>
      </div>

      {!cleanCapture && (
        <section className="sudorin-art-controls" aria-label="Controles de prueba visual 28 m">
          <div className="sudorin-art-controls__group">
            <button
              type="button"
              className="sudorin-art-btn"
              onClick={() => setSudorinVisible((v) => !v)}
            >
              {sudorinVisible ? 'Ocultar Sudorín' : 'Mostrar Sudorín'}
            </button>
            <button
              type="button"
              className="sudorin-art-btn sudorin-art-btn--secondary"
              onClick={() => setTaxiOffsetX((v) => (v === 0 ? 2.6 : 0))}
            >
              {taxiOffsetX === 0 ? 'Desplazar taxi' : 'Restaurar taxi'}
            </button>
          </div>

          <div className="sudorin-art-controls__group">
            <span>Resolución motor:</span>
            {(['216x384', '324x576', '432x768'] as ResolutionPreset[]).map((preset) => (
              <button
                key={preset}
                type="button"
                className={`sudorin-art-btn${resolution === preset ? '' : ' sudorin-art-btn--secondary'}`}
                onClick={() => setResolution(preset)}
              >
                {preset}
              </button>
            ))}
          </div>
        </section>
      )}
    </main>
  )
}
