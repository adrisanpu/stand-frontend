import { beforeEach, describe, expect, it } from 'vitest'
import { CHARACTER_CATALOG, DEFAULT_CHARACTER_ID } from './characterCatalog'
import { GAMEPLAY_CONFIG, type PrizeCategoryId } from './gameConfig'
import {
  drawPrizeForRun,
  getPublicLeaderboard,
  loadStandDb,
  lookupVoucher,
  recordRunCompletion,
  redeemVoucher,
  resetStandDbForTesting,
  saveStandDb,
} from './standStore'
import {
  classifyPointerGesture,
  isLaneWindowFair,
  SudorinSimulation,
} from './sudorinSimulation'

describe('SUDORÍN · Catálogo de 5 personajes', () => {
  it('incluye exactamente 5 plazas con Sudorín primero y la grafía exacta «Anot At»', () => {
    expect(CHARACTER_CATALOG).toHaveLength(5)
    expect(CHARACTER_CATALOG[0].id).toBe(DEFAULT_CHARACTER_ID)
    expect(CHARACTER_CATALOG[0].name).toBe('Sudorín')
    expect(CHARACTER_CATALOG[1].name).toBe('Anot At')
    for (const entry of CHARACTER_CATALOG) {
      const model = entry.createModel()
      expect(model.children.length).toBeGreaterThan(0)
    }
  })
})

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
      const sim = new SudorinSimulation(GAMEPLAY_CONFIG.testCrossingSeed)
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
    const safeSim = new SudorinSimulation(GAMEPLAY_CONFIG.testCrossingSeed)
    for (let i = 0; i < 110; i++) safeSim.stepFixedTick()
    expect(safeSim.requestMove('up')).toBe(true)
    for (let i = 0; i < 9; i++) safeSim.stepFixedTick()
    expect(safeSim.requestMove('up')).toBe(true)
    for (let i = 0; i < 20; i++) safeSim.stepFixedTick()

    expect(safeSim.getSnapshot().status).toBe('playing')
    expect(safeSim.getSnapshot().distanceMeters).toBe(2)

    // 2. Quedarse quieto en mitad del carril 1 recibe el siguiente taxi
    const hitSim = new SudorinSimulation(GAMEPLAY_CONFIG.testCrossingSeed)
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
    const sim = new SudorinSimulation(GAMEPLAY_CONFIG.testCrossingSeed)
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
    const sim = new SudorinSimulation(GAMEPLAY_CONFIG.testCrossingSeed)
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

    const sim = new SudorinSimulation('long-run-seed')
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

describe('SUDORÍN · Almacén atómico local, ranking, stock y canje', () => {
  beforeEach(() => {
    window.localStorage.clear()
    resetStandDbForTesting()
  })

  it('actualiza el ranking al cerrar partida sin girar la manivela, comparte empates y conserva la mejor marca', () => {
    recordRunCompletion({
      runId: 'run-a1',
      participantId: 'p1',
      alias: 'Joan',
      characterId: 'sudorin',
      distanceMeters: 42,
      finishedAt: 1000,
    })
    recordRunCompletion({
      runId: 'run-b1',
      participantId: 'p2',
      alias: 'Marta',
      characterId: 'anot-at',
      distanceMeters: 42,
      finishedAt: 2000,
    })
    recordRunCompletion({
      runId: 'run-c1',
      participantId: 'p3',
      alias: 'Pau',
      characterId: 'yaya-turbo',
      distanceMeters: 15,
      finishedAt: 3000,
    })
    // Intento peor de Joan conserva su 42 m
    recordRunCompletion({
      runId: 'run-a2',
      participantId: 'p1',
      alias: 'Joan',
      characterId: 'sudorin',
      distanceMeters: 9,
      finishedAt: 4000,
    })

    const board = getPublicLeaderboard()
    expect(board).toHaveLength(3)
    expect(board[0]).toMatchObject({ alias: 'Joan', rank: 1, bestMeters: 42 })
    expect(board[1]).toMatchObject({ alias: 'Marta', rank: 1, bestMeters: 42 })
    expect(board[2]).toMatchObject({ alias: 'Pau', rank: 3, bestMeters: 15 })
  })

  it('recupera la misma cápsula y vale ante recargas o dobles giros, y respeta stock atómico', () => {
    // Dejamos exactamente 1 agua disponible y 0 en el resto con stock
    const db = loadStandDb()
    db.stock.descuento = 0
    db.stock.chupito = 0
    db.stock.agua = 1
    saveStandDb(db, false)

    recordRunCompletion({
      runId: 'run-1',
      participantId: 'p1',
      alias: 'Uno',
      characterId: 'sudorin',
      distanceMeters: 10,
    })
    recordRunCompletion({
      runId: 'run-2',
      participantId: 'p2',
      alias: 'Dos',
      characterId: 'anot-at',
      distanceMeters: 10,
    })

    // Fuerza rng=0 para intentar adjudicar agua en ambas partidas
    const first = drawPrizeForRun('run-1', { rng: () => 0.01 })
    const repeat = drawPrizeForRun('run-1', { rng: () => 0.99 })
    expect(first.status).toBe('ok')
    expect(repeat.status).toBe('ok')
    if (first.status === 'ok' && repeat.status === 'ok') {
      expect(first.voucher.category).toBe('agua')
      expect(repeat.voucher.voucherId).toBe(first.voucher.voucherId)
      expect(repeat.alreadyAssigned).toBe(true)
    }

    // La segunda partida ya NO puede recibir la última agua
    const second = drawPrizeForRun('run-2', { rng: () => 0.01 })
    expect(second.status).toBe('ok')
    if (second.status === 'ok') {
      expect(second.voucher.category).not.toBe('agua')
    }
  })

  it('permite las 5 categorías demo; consultar nunca consume; solo canjeables admiten una única entrega', () => {
    const categories: PrizeCategoryId[] = ['descuento', 'chupito', 'agua', 'nada', 'reto']
    for (const cat of categories) {
      const runId = `demo-run-${cat}`
      recordRunCompletion({
        runId,
        participantId: 'tester',
        alias: 'Tester',
        characterId: 'sudorin',
        distanceMeters: 0,
      })
      const drawn = drawPrizeForRun(runId, { demoCategory: cat })
      expect(drawn.status).toBe('ok')
      if (drawn.status !== 'ok') continue
      expect(drawn.voucher.isDemo).toBe(true)

      // Consultar nunca consume el vale
      const read1 = lookupVoucher(drawn.voucher.shortCode)
      expect(read1?.redeemed).toBe(false)

      if (cat === 'descuento' || cat === 'chupito' || cat === 'agua') {
        const redeem1 = redeemVoucher(drawn.voucher.voucherId)
        expect(redeem1.ok).toBe(true)
        const redeem2 = redeemVoucher(drawn.voucher.voucherId)
        expect(redeem2.ok).toBe(false)
        if (!redeem2.ok) expect(redeem2.reason).toBe('already_redeemed')
      } else {
        const redeemInfo = redeemVoucher(drawn.voucher.voucherId)
        expect(redeemInfo.ok).toBe(false)
        if (!redeemInfo.ok) expect(redeemInfo.reason).toBe('not_redeemable')
      }
    }
  })
})
