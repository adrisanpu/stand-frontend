import { describe, expect, it } from 'vitest'
import { GAMEPLAY_CONFIG } from './crossRules'
import {
  classifyPointerGesture,
  isLaneWindowFair,
  CrossSimulation,
} from './crossSimulation'

describe('SUDORÍN · Reglas de gestos, simulación 60 Hz y semilla fija', () => {
  it('clasifica toques (<20px), deslizamientos cardinales y desempate vertical', () => {
    expect(classifyPointerGesture(0, 0)).toBe('up')
    expect(classifyPointerGesture(12, 10)).toBe('up')
    expect(classifyPointerGesture(35, 5)).toBe('right')
    expect(classifyPointerGesture(-35, 5)).toBe('left')
    expect(classifyPointerGesture(4, 35)).toBe('down')
    // Empate exacto entre ejes prioriza el vertical
    expect(classifyPointerGesture(30, 30)).toBe('down')
    expect(classifyPointerGesture(30, -30)).toBe('up')
  })

  it('produce exactamente la misma trayectoria e impacto independientemente de la cadencia 30 vs 60 FPS', () => {
    const runSequence = (ticksPerFrame: number) => {
      const sim = new CrossSimulation(GAMEPLAY_CONFIG.testCrossingSeed)
      const schedule = new Map<number, 'up' | 'left' | 'right' | 'down'>([
        [95, 'up'],
        [105, 'up'],
        [130, 'right'],
        [150, 'up'],
      ])
      for (let t = 0; t < 240; t += ticksPerFrame) {
        for (let k = 0; k < ticksPerFrame; k++) {
          const tick = t + k
          const dir = schedule.get(tick)
          if (dir) sim.requestMove(dir)
          sim.stepFixedTick()
        }
      }
      return sim.getSnapshot()
    }

    const snap60 = runSequence(1)
    const snap30 = runSequence(2)
    expect(snap30.distanceMeters).toBe(snap60.distanceMeters)
    expect(snap30.player.col).toBe(snap60.player.col)
    expect(snap30.player.row).toBe(snap60.player.row)
    expect(snap30.impact?.tick).toBe(snap60.impact?.tick)
  })

  it('semilla fija «prueba-taxi»: cruzar tras el taxi llega a la mediana; esperar en el carril provoca atropello', () => {
    // 1. Esperar a que pase el primer taxi (pasa por col=0 alrededor de t=0.9s -> ~100 ticks) y cruzar dos pasos hasta fila 2
    const safeSim = new CrossSimulation(GAMEPLAY_CONFIG.testCrossingSeed)
    for (let i = 0; i < 110; i++) safeSim.stepFixedTick()
    expect(safeSim.requestMove('up')).toBe(true)
    for (let i = 0; i < 9; i++) safeSim.stepFixedTick()
    expect(safeSim.requestMove('up')).toBe(true)
    for (let i = 0; i < 20; i++) safeSim.stepFixedTick()

    expect(safeSim.getSnapshot().status).toBe('playing')
    expect(safeSim.getSnapshot().distanceMeters).toBe(2)

    // 2. Quedarse quieto en mitad del carril 1 recibe el siguiente taxi
    const hitSim = new CrossSimulation(GAMEPLAY_CONFIG.testCrossingSeed)
    for (let i = 0; i < 110; i++) hitSim.stepFixedTick()
    expect(hitSim.requestMove('up')).toBe(true)
    for (let i = 0; i < 300; i++) {
      hitSim.stepFixedTick()
      if (hitSim.status === 'impact') break
    }
    expect(hitSim.status).toBe('impact')
    expect(hitSim.impact?.reason).toBe('vehicle')
    expect(hitSim.impact?.vehicleKind).toBe('taxi')
  })

  it('reentrar en una fila ya superada no suma metros adicionales', () => {
    const sim = new CrossSimulation(GAMEPLAY_CONFIG.testCrossingSeed)
    for (let i = 0; i < 110; i++) sim.stepFixedTick()
    sim.requestMove('up')
    for (let i = 0; i < 9; i++) sim.stepFixedTick()
    sim.requestMove('up')
    for (let i = 0; i < 9; i++) sim.stepFixedTick()
    expect(sim.bestRow).toBe(2)

    // Retroceder a fila 1 (seguro tras el taxi) y volver a fila 2 mantiene 2 m
    sim.requestMove('down')
    for (let i = 0; i < 9; i++) sim.stepFixedTick()
    sim.requestMove('up')
    for (let i = 0; i < 9; i++) sim.stepFixedTick()
    expect(sim.bestRow).toBe(2)
  })

  it('pausa congela simulación y vacía la orden en cola; esperar en acera inicial no mata y tras mover sí activa rezago', () => {
    const sim = new CrossSimulation(GAMEPLAY_CONFIG.testCrossingSeed)
    // 15 segundos quieto en fila 0 antes del primer paso -> nunca mata
    for (let i = 0; i < 60 * 15; i++) sim.stepFixedTick()
    expect(sim.status).toBe('ready')
    expect(sim.getSnapshot().inactivityWarning).toBe(false)

    // Pausa en medio de un paso vacía cola y congela tick
    sim.requestMove('left')
    sim.requestMove('up') // queda en cola
    const tickBeforePause = sim.tick
    sim.setPaused(true)
    expect(sim.player.queuedDirection).toBeNull()
    for (let i = 0; i < 30; i++) sim.stepFixedTick()
    expect(sim.tick).toBe(tickBeforePause)
    sim.setPaused(false)

    // Tras moverse, esperar 8.5s activa aviso de rezago y esperar más termina por rezago
    for (let i = 0; i < 60 * 9; i++) sim.stepFixedTick()
    expect(sim.getSnapshot().inactivityWarning).toBe(true)

    for (let i = 0; i < 60 * 10; i++) {
      sim.stepFixedTick()
      if (sim.status === 'impact') break
    }
    expect(sim.status).toBe('impact')
    expect(sim.impact?.reason).toBe('lag')
  })

  it('valida ventanas transitables con margen >= 350 ms y mantiene acotado el número de filas activas', () => {
    expect(isLaneWindowFair(3.0, 2.0, 5.0)).toBe(true)
    expect(isLaneWindowFair(5.0, 3.0, 1.0)).toBe(false)

    const sim = new CrossSimulation('long-run-seed')
    // Simula avance de cámara hasta 120 m y verifica reciclaje de filas viejas
    sim.bestRow = 120
    sim.cameraLeadRow = 120
    sim.lagBackRow = 114
    sim.player.row = 120
    sim.player.zRow = 120
    sim.requestMove('left')
    expect(sim.getRows().length).toBeLessThan(65)
  })
})
