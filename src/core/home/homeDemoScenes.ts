import { BasketSceneController } from '../../games/basket/basketScene'
import { createCrossScene } from '../../games/cross/crossScene'
import { CrossSimulation } from '../../games/cross/crossSimulation'
import { DEFAULT_CROSS_CONFIG, isCrossConfig } from '../../games/cross/crossTypes'
import { createInitialDriveState, stepDriveState } from '../../games/drive/driveLogic'
import { createDriveScene } from '../../games/drive/driveScene'
import { DEFAULT_RULETA_CONFIG, isRuletaConfig, ruletaSegments } from '../../games/ruleta/ruletaLogic'
import { createRuletaScene } from '../../games/ruleta/ruletaScene'
import { createStackSceneSession, DEFAULT_STACK_CONFIG, isStackConfig } from '../../games/stack/stackLogic'
import { createStackScene } from '../../games/stack/stackScene'
import { createT1merBombScene } from '../../games/t1mer/t1merBombScene'
import { getT1merClockView, T1MER_HIDE_AT_SECONDS, T1MER_TARGET_SECONDS } from '../../games/t1mer/t1merEngine'
import type { HomeDemoPrize } from './HomeDemo'
import type { VisualAssets, VisualScenario } from '../../games/visualScenario'

type DemoScene = {
  start: (prize?: HomeDemoPrize) => void
  frame: (seconds: number, delta: number) => boolean
  dispose: () => void
}

export function createDemoScene(host: HTMLElement, type: string, settings: unknown, fail: () => void,
  assets?: VisualAssets, scenario?: VisualScenario): DemoScene {
  const canvas = document.createElement('canvas')
  if (type !== 'DRIVE') host.append(canvas)
  switch (type) {
    case 'T1MER': {
      let ready = false
      let start = 0
      const scene = createT1merBombScene(canvas, { assets, onLoaded: () => { ready = true }, onError: fail })
      if (!scene) throw new Error('T1MER scene unavailable')
      return {
        start: () => { start = 0 },
        frame(seconds) {
          if (!ready) { start = seconds; return false }
          const elapsed = Math.min(seconds - start, T1MER_TARGET_SECONDS)
          const finished = elapsed === T1MER_TARGET_SECONDS
          const phase = finished ? 'finished' : elapsed >= T1MER_HIDE_AT_SECONDS ? 'hidden' : 'playing'
          scene.updateState({
            ...getT1merClockView(phase, elapsed, null), counting: !finished, finished,
            prizeOutcome: finished ? 'won' : 'not_applicable', paused: false, reducedMotion: false,
          })
          return finished
        },
        dispose: () => scene.dispose(),
      }
    }
    case 'RULETA': {
      const segments = ruletaSegments(isRuletaConfig(settings) ? settings : DEFAULT_RULETA_CONFIG)
      let settled = false
      const scene = createRuletaScene(canvas, {
        assets,
        segments, reducedMotion: false, accent: getComputedStyle(host).getPropertyValue('--color-accent').trim() || '#ffbe58',
        onStatus: status => { if (status === 'lost') fail() }, onError: fail, onComplete: () => { settled = true },
      })
      return {
        start(prize) {
          settled = false
          const index = segments.findIndex(panel => panel.sharedPrizeId === prize?.sharedPrizeId)
          scene.reset()
          scene.spin(Math.max(0, index))
        },
        frame: () => settled,
        dispose: () => scene.dispose(),
      }
    }
    case 'BASKET': {
      const scene = new BasketSceneController(canvas, { assets, transparentBackground: !!scenario, onContextLost: fail })
      const shot = { atMs: 0, vx: 1600, vy: 7800, vz: -7700 }
      return {
        start: () => scene.clearShot(),
        frame(seconds) {
          const ms = Math.max(0, seconds * 1000 - 800)
          scene.setElapsedMs(ms)
          if (ms > 0) scene.setActiveShot(shot, ms)
          return ms >= 2000
        },
        dispose: () => scene.dispose(),
      }
    }
    case 'STACK': {
      // Keep the event artwork but bound the replay duration even on very slow events.
      const config = isStackConfig(settings)
        ? { ...DEFAULT_STACK_CONFIG, skin: settings.skin, scenario: settings.scenario } : DEFAULT_STACK_CONFIG
      let session = createStackSceneSession(config)
      let scene: ReturnType<typeof createStackScene> | undefined
      return {
        start() {
          if (scene) {
            scene.dispose()
            session = createStackSceneSession(config)
          }
          scene = createStackScene(canvas, { config, assets, session, onContextLost: fail, onContextRestored: () => {}, onError: fail })
          scene.start()
        },
        frame() {
          const { engine } = session
          const layer = engine.moving
          if (layer && layer[engine.axis] >= engine.top[engine.axis] - 0.04) scene?.place()
          if (engine.score < 5) return false
          scene?.setPaused(true)
          return true
        },
        dispose: () => scene?.dispose(),
      }
    }
    case 'CROSS': {
      const config = isCrossConfig(settings) ? settings : DEFAULT_CROSS_CONFIG
      const background = document.createElement('canvas')
      host.prepend(background)
      const scene = createCrossScene(canvas, background, config.character, config.scenario, scenario, assets)
      let sim: CrossSimulation
      return {
        start() {
          // Replay a clear route with the same traffic and timing at any frame rate.
          sim = new CrossSimulation('home-62')
          sim.setPaused(false)
        },
        frame(seconds, delta) {
          const target = Math.min(360, Math.floor(seconds * 60))
          while (sim.tick < target && !sim.impact) {
            if (sim.tick % 30 === 0) sim.requestMove('up')
            sim.stepFixedTick()
          }
          scene.render(sim, delta, false)
          if (sim.impact) throw new Error('CROSS demo route interrupted')
          return sim.tick >= 360
        },
        dispose: () => scene.dispose(),
      }
    }
    case 'DRIVE': {
      const scene = createDriveScene(host, undefined, { onContextLost: fail }, assets)
      const observer = new ResizeObserver(() => scene.resize(host.clientWidth, host.clientHeight))
      observer.observe(host)
      let state = createInitialDriveState()
      return {
        start: () => { state = createInitialDriveState() },
        frame(_seconds, delta) {
          state = stepDriveState(state, delta, 0)
          scene.render(state, state.elapsedSeconds, true)
          if (state.crashed) throw new Error('DRIVE demo route interrupted')
          return state.distance >= 200
        },
        dispose() { observer.disconnect(); scene.dispose() },
      }
    }
    default: throw new Error(`Unknown demo scene: ${type}`)
  }
}
