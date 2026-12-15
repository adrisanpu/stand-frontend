import * as THREE from 'three'
import { duel3Audio } from './duel3Audio'
import {
  createPaperModel,
  createRockModel,
  createScissorsModel,
  createStudioEnvironment,
  preloadDuel3Models,
  subscribeDuel3AssetsLoaded,
  type PaperModelHandle,
  type RockModelHandle,
  type ScissorsModelHandle,
} from './duel3Models'
import { createDuel3TextureSet } from './duel3Textures'
import type { RoundWinner, RpsMove, StagePhase } from './duel3Types'

export interface Duel3SceneVisualState {
  phase: StagePhase
  selectedMove: RpsMove | null
  /** Monotonically incremented when the user taps a choice, allowing instant re-triggering */
  selectionNonce?: number
  locked: boolean
  reducedMotion: boolean
  clash?: {
    key: string
    myMove: RpsMove
    rivalMove: RpsMove
    winner: RoundWinner
    mySide: 'p1' | 'p2'
  } | null
}

export interface Duel3SceneController {
  updateState: (state: Duel3SceneVisualState) => void
  dispose: () => void
}

export interface Duel3SceneCallbacks {
  onError?: (error: Error) => void
  /** Fires at the exact impact/resolution moment of a clash so HUD score updates in sync */
  onClashResolve?: (clashKey: string) => void
}

type FighterHandles = {
  root: THREE.Group
  rock: RockModelHandle
  paper: PaperModelHandle
  scissors: ScissorsModelHandle
}

function createFighterHandles(
  namePrefix: string,
  textures: ReturnType<typeof createDuel3TextureSet>,
): FighterHandles {
  const root = new THREE.Group()
  root.name = namePrefix
  const rock = createRockModel(textures)
  const paper = createPaperModel(textures)
  const scissors = createScissorsModel(textures)
  rock.group.visible = false
  paper.group.visible = false
  scissors.group.visible = false
  root.add(rock.group, paper.group, scissors.group)
  return { root, rock, paper, scissors }
}

function resetFighterVisuals(f: FighterHandles): void {
  f.root.position.set(0, 0, 0)
  f.root.rotation.set(0, 0, 0)
  f.root.scale.set(1, 1, 1)

  f.rock.group.visible = false
  f.rock.group.position.set(0, 0, 0)
  f.rock.group.rotation.set(0, 0, 0)
  f.rock.group.scale.set(1, 1, 1)
  f.rock.coreMesh.scale.set(1, 1, 1)
  f.rock.shockwaveRing.visible = false
  f.rock.shockwaveRing.scale.set(1, 1, 1)
  f.rock.shockwaveMat.opacity = 0
  for (const s of f.rock.shards) {
    s.visible = false
    s.position.set(0, 0, 0)
  }

  f.paper.group.visible = false
  f.paper.group.position.set(0, 0, 0)
  f.paper.group.rotation.set(0, 0, 0)
  f.paper.group.scale.set(1, 1, 1)
  f.paper.sheetGroup.visible = true
  f.paper.sheetGroup.position.set(0, 0, 0)
  f.paper.sheetGroup.rotation.set(0, 0, 0)
  f.paper.sheetGroup.scale.set(1, 1, 1)
  f.paper.updateSheetPose('rest', 1)
  f.paper.splitGroup.visible = false
  f.paper.halfA.position.set(0, 0, 0)
  f.paper.halfA.rotation.set(0, 0, 0)
  f.paper.halfB.position.set(0, 0, 0)
  f.paper.halfB.rotation.set(0, 0, 0)
  for (const sc of f.paper.scraps) {
    sc.visible = false
    sc.position.set(0, 0, 0)
  }

  f.scissors.group.visible = false
  f.scissors.group.position.set(0, 0, 0)
  f.scissors.group.rotation.set(0, 0, 0)
  f.scissors.group.scale.set(1, 1, 1)
  f.scissors.upperPivot.rotation.set(0, 0, 0)
  f.scissors.lowerPivot.rotation.set(0, 0, 0)
  f.scissors.setOpenAngle(0.28)
}

function showSingleMove(f: FighterHandles, move: RpsMove): void {
  f.rock.group.visible = move === 'rock'
  f.paper.group.visible = move === 'paper'
  f.scissors.group.visible = move === 'scissors'
}

function easeOutCubic(t: number): number {
  const k = 1 - Math.max(0, Math.min(1, t))
  return 1 - k * k * k
}

function easeInOutQuad(t: number): number {
  const x = Math.max(0, Math.min(1, t))
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.max(0, Math.min(1, t))
}

function disposeTree(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
      child.geometry.dispose()
      if (Array.isArray(child.material)) {
        child.material.forEach((m) => m.dispose())
      } else {
        child.material.dispose()
      }
    }
  })
}

export function createDuel3Scene(
  canvas: HTMLCanvasElement,
  callbacks: Duel3SceneCallbacks = {},
): Duel3SceneController | null {
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    })
  } catch (err) {
    callbacks.onError?.(err instanceof Error ? err : new Error('WebGL unavailable'))
    return null
  }

  renderer.setClearColor(0x000000, 0)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.2
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap

  const scene = new THREE.Scene()

  // High-contrast dark studio environment reflections
  const envRT = createStudioEnvironment(renderer)
  scene.environment = envRT.texture
  if ('environmentIntensity' in scene) {
    const envScene = scene as THREE.Scene & { environmentIntensity?: number }
    envScene.environmentIntensity = 1.28
  }

  const textures = createDuel3TextureSet()

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 48)
  const baseCamPos = new THREE.Vector3(0, 1.95, 5.85)
  const baseLookAt = new THREE.Vector3(0, 0.12, 0.1)
  camera.position.copy(baseCamPos)
  camera.lookAt(baseLookAt)

  // Midnight-blue + cobalt rim studio lighting matching reference contrast
  const hemi = new THREE.HemisphereLight(0xc2daff, 0x040d24, 0.46)
  scene.add(hemi)

  const keyLight = new THREE.DirectionalLight(0xf6f9ff, 2.75)
  keyLight.position.set(-4.2, 6.8, 5.2)
  keyLight.castShadow = true
  keyLight.shadow.mapSize.set(1024, 1024)
  keyLight.shadow.camera.near = 1
  keyLight.shadow.camera.far = 22
  keyLight.shadow.camera.left = -4.2
  keyLight.shadow.camera.right = 4.2
  keyLight.shadow.camera.top = 4.2
  keyLight.shadow.camera.bottom = -4.2
  keyLight.shadow.bias = -0.0007
  scene.add(keyLight)

  const cobaltRim = new THREE.DirectionalLight(0x287dff, 3.2)
  cobaltRim.position.set(4.8, 3.2, -3.6)
  scene.add(cobaltRim)

  const floorGlowLight = new THREE.PointLight(0x2072ff, 1.5, 7, 2)
  floorGlowLight.position.set(0, -0.58, 1.2)
  scene.add(floorGlowLight)

  // Compact studio caustic reflection pool directly underneath piece (dark outside)
  const floorMat = new THREE.MeshStandardMaterial({
    map: textures.floorCaustics,
    roughness: 0.28,
    metalness: 0.16,
    transparent: true,
    depthWrite: false,
  })
  const floor = new THREE.Mesh(new THREE.CircleGeometry(3.4, 48), floorMat)
  floor.rotation.x = -Math.PI / 2
  floor.position.set(0, -0.92, 0.25)
  floor.receiveShadow = true
  scene.add(floor)

  // Crisp flash sparks for snip / crush impact
  const sparkGroup = new THREE.Group()
  sparkGroup.visible = false
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xebf5ff })
  const sparkBits: Array<{ mesh: THREE.Mesh; vx: number; vy: number; vz: number }> = []
  for (let i = 0; i < 12; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.032, 0.16), sparkMat)
    const ang = (i / 12) * Math.PI * 2
    sparkGroup.add(m)
    sparkBits.push({
      mesh: m,
      vx: Math.cos(ang) * 2.6,
      vy: 0.6 + (i % 3) * 0.7,
      vz: Math.sin(ang) * 2.2,
    })
  }
  scene.add(sparkGroup)

  let playerFighter = createFighterHandles('player_fighter', textures)
  let rivalFighter = createFighterHandles('rival_fighter', textures)
  scene.add(playerFighter.root, rivalFighter.root)

  let currentState: Duel3SceneVisualState = {
    phase: 'choosing',
    selectedMove: 'rock',
    selectionNonce: 0,
    locked: false,
    reducedMotion: false,
    clash: null,
  }

  let activeClashKey: string | null = null
  let clashResolvedNotified = false
  let clashStartMs = 0
  let sfxPlayed = { fold: false, hit: false }

  let lastPreviewMove: RpsMove | null = null
  let lastSelectionNonce = -1
  let gestureStartMs = performance.now()
  let gestureSfxPlayed = false
  let previewSpin = 0
  let lastFrameMs = performance.now()
  let rafId = 0
  let disposed = false

  const getAspectZoomOut = () => {
    const asp = Math.max(0.45, Math.min(1.5, camera.aspect || 0.75))
    return asp < 0.96 ? 1 + (0.96 - asp) * 0.65 : 1.0
  }

  const renderFrame = (nowMs: number, dt: number) => {
    if (currentState.phase === 'clash' && currentState.clash) {
      animateClash(nowMs)
    } else {
      animatePreview(nowMs, dt)
    }
    renderer.render(scene, camera)
  }

  // Hot-swap sculpted Blender GLB meshes once preload completes
  const unsubAssets = subscribeDuel3AssetsLoaded(() => {
    if (disposed) return
    scene.remove(playerFighter.root, rivalFighter.root)
    disposeTree(playerFighter.root)
    disposeTree(rivalFighter.root)
    playerFighter = createFighterHandles('player_fighter', textures)
    rivalFighter = createFighterHandles('rival_fighter', textures)
    scene.add(playerFighter.root, rivalFighter.root)
    renderFrame(performance.now(), 0.016)
  })
  void preloadDuel3Models()

  const resize = () => {
    if (disposed) return
    const rect = canvas.getBoundingClientRect()
    const w = Math.max(1, Math.floor(rect.width))
    const h = Math.max(1, Math.floor(rect.height))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderFrame(performance.now(), 0.016)
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
  ro?.observe(canvas)

  const onContextLost = (e: Event) => {
    e.preventDefault()
    callbacks.onError?.(new Error('WebGL context lost'))
  }
  canvas.addEventListener('webglcontextlost', onContextLost)

  const animatePreview = (nowMs: number, dt: number) => {
    resetFighterVisuals(playerFighter)
    resetFighterVisuals(rivalFighter)
    sparkGroup.visible = false
    floor.position.set(0, -0.92, 0.52)
    floor.scale.setScalar(1)
    floorGlowLight.intensity = 1.5

    const move = currentState.selectedMove
    if (!move) return

    showSingleMove(playerFighter, move)

    const zoomOut = getAspectZoomOut()
    const lockZoom = currentState.locked ? 0.94 : 1.0
    camera.position.set(
      baseCamPos.x,
      baseCamPos.y * zoomOut * lockZoom,
      baseCamPos.z * zoomOut * lockZoom,
    )
    camera.lookAt(0, 0.14, 0.58)

    const pieceScale =
      move === 'rock' ? 0.96 : move === 'paper' ? 0.92 : 0.78
    const gestureDur = currentState.reducedMotion ? 160 : 420
    const gT = Math.min(1, (nowMs - gestureStartMs) / gestureDur)

    playerFighter.root.position.set(0, 0.16, 1.05)
    playerFighter.root.scale.setScalar(pieceScale * (currentState.locked ? 1.05 : 1.0))

    if (!currentState.reducedMotion) {
      previewSpin += dt * (currentState.locked ? 0.22 : 0.5)
    }

    if (move === 'rock') {
      // Heavy drop onto studio floor + caustic reflection vibration on touchdown
      if (!currentState.reducedMotion && gT < 1) {
        if (gT < 0.55) {
          const drop = gT / 0.55
          playerFighter.root.position.y = lerp(2.35, 0.08, drop * drop)
        } else {
          const bounceT = (gT - 0.55) / 0.45
          const bounce = Math.sin(bounceT * Math.PI) * 0.12 * (1 - bounceT)
          playerFighter.root.position.y = 0.16 + bounce
          const vib = Math.sin(bounceT * Math.PI * 6) * (1 - bounceT) * 0.11
          floor.scale.set(1 + vib, 1 + vib, 1)
          floorGlowLight.intensity = 2.4 + vib * 8
          if (!gestureSfxPlayed) {
            gestureSfxPlayed = true
            duel3Audio.playRockCrush()
          }
        }
      }
      playerFighter.root.rotation.set(
        0.14,
        0.38 + (currentState.reducedMotion ? 0 : Math.sin(previewSpin) * 0.25),
        -0.06,
      )
    } else if (move === 'paper') {
      // 3/4 oblique floating vellum sheet showing lifted corner & shadow depth
      const unfoldT = currentState.reducedMotion ? 1 : easeOutCubic(gT)
      playerFighter.paper.updateSheetPose(unfoldT < 1 ? 'unfold' : 'rest', unfoldT)
      if (!gestureSfxPlayed && gT > 0.12 && !currentState.reducedMotion) {
        gestureSfxPlayed = true
        duel3Audio.playPaperWhoosh()
      }
      playerFighter.root.rotation.set(
        -0.58,
        0.42 + (currentState.reducedMotion ? 0 : Math.sin(previewSpin) * 0.22),
        -0.3,
      )
      playerFighter.root.position.y =
        0.2 + (currentState.reducedMotion ? 0 : Math.sin(previewSpin * 1.4) * 0.04)
    } else {
      // Heroic 45° front-facing diagonal showing both cobalt loops, steel blades & central screw
      const snipT = currentState.reducedMotion ? 1 : gT
      let openAng = 0.28
      if (!currentState.reducedMotion && snipT < 1) {
        if (snipT < 0.35) {
          openAng = lerp(0.54, 0.03, easeOutCubic(snipT / 0.35))
        } else {
          if (!gestureSfxPlayed) {
            gestureSfxPlayed = true
            duel3Audio.playSnip()
          }
          openAng = lerp(0.03, 0.3, easeOutCubic((snipT - 0.35) / 0.65))
        }
      }
      playerFighter.scissors.setOpenAngle(openAng)
      playerFighter.root.rotation.set(
        0.14,
        -0.18 + (currentState.reducedMotion ? 0 : Math.sin(previewSpin) * 0.2),
        0.64,
      )
      playerFighter.root.position.set(
        0.04,
        0.24 + (currentState.reducedMotion ? 0 : Math.sin(previewSpin * 1.4) * 0.04),
        1.05,
      )
    }
  }

  const placeSparks = (x: number, y: number, z: number, localSec: number) => {
    if (localSec < 0 || localSec > 0.4 || currentState.reducedMotion) {
      sparkGroup.visible = false
      return
    }
    sparkGroup.visible = true
    sparkGroup.position.set(x, y, z)
    for (const bit of sparkBits) {
      bit.mesh.position.set(
        bit.vx * localSec,
        Math.max(-0.55, bit.vy * localSec - 3.6 * localSec * localSec),
        bit.vz * localSec,
      )
      bit.mesh.rotation.x = localSec * 14
      bit.mesh.scale.setScalar(Math.max(0.01, 1 - localSec * 2.5))
    }
  }

  const animateClash = (nowMs: number) => {
    const clash = currentState.clash
    if (!clash) return

    const duration = currentState.reducedMotion ? 950 : 3050
    const linearP = Math.min(1, (nowMs - clashStartMs) / duration)

    if (!clashResolvedNotified && linearP >= 0.52) {
      clashResolvedNotified = true
      callbacks.onClashResolve?.(clash.key)
    }

    resetFighterVisuals(playerFighter)
    resetFighterVisuals(rivalFighter)
    sparkGroup.visible = false
    floor.position.set(0, -0.92, 0.15)
    floor.scale.setScalar(1)
    floorGlowLight.intensity = 1.65

    const pMove = clash.myMove
    const rMove = clash.rivalMove
    const zoomOut = getAspectZoomOut()
    const playerStart = new THREE.Vector3(-0.95, 0.14, 1.35)
    const rivalStart = new THREE.Vector3(0.95, 0.14, -1.35)

    const iWon =
      (clash.winner === 'p1' && clash.mySide === 'p1') ||
      (clash.winner === 'p2' && clash.mySide === 'p2')
    const isTie = clash.winner === 'tie'

    const winF = iWon ? playerFighter : rivalFighter
    const loseF = iWon ? rivalFighter : playerFighter
    const winStart = iWon ? playerStart : rivalStart
    const loseStart = iWon ? rivalStart : playerStart
    const winMove = iWon ? pMove : rMove
    const loseMove = iWon ? rMove : pMove

    const camPos = new THREE.Vector3(
      baseCamPos.x,
      baseCamPos.y * zoomOut,
      baseCamPos.z * zoomOut,
    )
    const camLook = baseLookAt.clone()

    if (isTie) {
      showSingleMove(playerFighter, pMove)
      showSingleMove(rivalFighter, rMove)

      if (pMove === 'paper') {
        const glide = easeInOutQuad(linearP)
        playerFighter.paper.updateSheetPose('rest', 1)
        rivalFighter.paper.updateSheetPose('rest', 1)
        playerFighter.root.position.set(
          lerp(-0.95, 0.95, glide) - Math.sin(glide * Math.PI) * 0.45,
          0.25 + Math.sin(glide * Math.PI) * 0.72,
          lerp(1.3, -1.25, glide),
        )
        rivalFighter.root.position.set(
          lerp(0.95, -0.95, glide) + Math.sin(glide * Math.PI) * 0.45,
          0.25 + Math.sin(glide * Math.PI) * 0.42,
          lerp(-1.3, 1.25, glide),
        )
        playerFighter.root.rotation.set(-0.52, 0.35, -0.25 + Math.sin(glide * Math.PI) * 0.25)
        rivalFighter.root.rotation.set(-0.52, -0.35, 0.25 - Math.sin(glide * Math.PI) * 0.25)
        if (!sfxPlayed.fold && linearP >= 0.2) {
          sfxPlayed.fold = true
          duel3Audio.playPaperWhoosh()
        }
      } else {
        const approach =
          linearP < 0.5
            ? easeInOutQuad(linearP / 0.5)
            : 1 - easeOutCubic((linearP - 0.5) / 0.5) * 0.76
        playerFighter.root.position.lerpVectors(
          playerStart,
          new THREE.Vector3(-0.56, 0.14, 0.16),
          approach,
        )
        rivalFighter.root.position.lerpVectors(
          rivalStart,
          new THREE.Vector3(0.56, 0.14, -0.16),
          approach,
        )
        if (pMove === 'scissors') {
          playerFighter.root.scale.setScalar(0.75)
          rivalFighter.root.scale.setScalar(0.75)
          playerFighter.root.rotation.set(0.14, 0.35, -0.58)
          rivalFighter.root.rotation.set(0.14, Math.PI - 0.35, -0.58)
          const ang = linearP < 0.5 ? 0.48 : 0.06
          playerFighter.scissors.setOpenAngle(ang)
          rivalFighter.scissors.setOpenAngle(ang)
        } else {
          playerFighter.root.rotation.y = Math.PI * 0.84
          rivalFighter.root.rotation.y = -Math.PI * 0.16
        }
        if (!sfxPlayed.hit && linearP >= 0.48) {
          sfxPlayed.hit = true
          if (pMove === 'rock') duel3Audio.playRockCrush()
          else duel3Audio.playClang()
        }
        if (linearP >= 0.48) {
          placeSparks(0, 0.32, 0, (linearP - 0.48) * 2.5)
        }
      }

      camera.position.copy(camPos)
      camera.lookAt(camLook)
      return
    }

    // --- 1. TIJERA GANA A PAPEL: hoja entra entre cuchillas -> cierre en tornillo central -> 2 mitades caen ---
    if (winMove === 'scissors' && loseMove === 'paper') {
      showSingleMove(loseF, 'paper')
      showSingleMove(winF, 'scissors')

      const cutCenter = new THREE.Vector3(-0.08, 0.24, 0.12)

      if (linearP < 0.48) {
        if (!sfxPlayed.fold && linearP >= 0.12) {
          sfxPlayed.fold = true
          duel3Audio.playPaperWhoosh()
        }
        const fly = easeInOutQuad(linearP / 0.48)
        loseF.paper.sheetGroup.visible = true
        loseF.paper.splitGroup.visible = false
        loseF.paper.updateSheetPose('rest', 1)
        loseF.root.position.lerpVectors(loseStart, cutCenter, fly)
        loseF.root.rotation.set(-0.48, lerp(0.42, 0.22, fly), -0.25)

        // Heroic diagonal XY scissors sweep across frame open around the sheet (loops top-right, blades bottom-left)
        const scIn = easeOutCubic(linearP / 0.48)
        winF.root.position.lerpVectors(winStart, new THREE.Vector3(0.08, 0.28, 0.34), scIn)
        winF.root.rotation.set(0.14, -0.18, 0.64)
        winF.root.scale.setScalar(0.84)
        winF.scissors.setOpenAngle(lerp(0.28, 0.62, scIn))

        camPos.lerp(new THREE.Vector3(0.18, 1.65 * zoomOut, 4.95 * zoomOut), scIn)
        camLook.lerp(cutCenter, scIn * 0.55)
      } else {
        const afterCut = (linearP - 0.48) / 0.52
        const snipClose = easeOutCubic(Math.min(1, afterCut / 0.14))

        winF.root.position.set(0.08, 0.28, 0.34)
        winF.root.rotation.set(0.14, -0.18, 0.64)
        winF.root.scale.setScalar(0.86)
        winF.scissors.setOpenAngle(lerp(0.62, 0.04, snipClose))

        if (!sfxPlayed.hit) {
          sfxPlayed.hit = true
          duel3Audio.playSnip()
        }
        placeSparks(-0.18, 0.26, 0.24, (linearP - 0.48) * 2.5)
        floorGlowLight.intensity = 2.6

        loseF.paper.sheetGroup.visible = false
        loseF.paper.splitGroup.visible = true
        loseF.root.position.copy(cutCenter)
        loseF.root.rotation.set(-0.46, 0.2, -0.3)

        const fall = Math.max(0, (afterCut - 0.04) / 0.96)
        const fallEase = easeInOutQuad(fall)
        loseF.paper.halfA.position.set(
          -fallEase * 0.85 - Math.sin(fall * Math.PI) * 0.24,
          fallEase * 0.36 - fallEase * fallEase * 0.55,
          -fallEase * 0.22,
        )
        loseF.paper.halfA.rotation.set(-0.2 + fallEase * 0.4, -0.25 * fallEase, 0.35 * fallEase)

        loseF.paper.halfB.position.set(
          fallEase * 0.78 + Math.sin(fall * Math.PI) * 0.2,
          -fallEase * 0.68,
          fallEase * 0.3,
        )
        loseF.paper.halfB.rotation.set(0.22 + fallEase * 0.5, 0.38 * fallEase, -0.45 * fallEase)

        loseF.paper.scraps.forEach((sc, idx) => {
          sc.visible = !currentState.reducedMotion
          const ang = (idx / loseF.paper.scraps.length) * Math.PI * 2
          const t = Math.max(0, afterCut - 0.03)
          sc.position.set(
            Math.cos(ang) * t * 1.3,
            Math.sin(Math.min(1, t * 2.2) * Math.PI) * 0.38 - t * 1.0,
            Math.sin(ang) * t * 1.0,
          )
          sc.rotation.set(t * 7 + idx, t * 5, t * 8)
        })

        camPos.set(0.18 * (1 - afterCut * 0.5), 1.65 * zoomOut, 4.95 * zoomOut)
        camLook.lerp(cutCenter, 0.55)
      }

      camera.position.copy(camPos)
      camera.lookAt(camLook)
      return
    }

    // --- 2. PAPEL GANA A PIEDRA: la hoja cae sobre la corona de la roca y la envuelve dejando ver sus facetas ---
    if (winMove === 'paper' && loseMove === 'rock') {
      showSingleMove(loseF, 'rock')
      showSingleMove(winF, 'paper')

      const rockCenter = new THREE.Vector3(0, -0.04, 0.08)
      loseF.root.position.lerpVectors(
        loseStart,
        rockCenter,
        easeOutCubic(Math.min(1, linearP / 0.38)),
      )
      loseF.root.rotation.set(0.14, 0.38, -0.05)
      loseF.root.scale.setScalar(0.96)

      winF.paper.sheetGroup.visible = true
      winF.paper.splitGroup.visible = false

      if (linearP < 0.44) {
        if (!sfxPlayed.fold && linearP >= 0.12) {
          sfxPlayed.fold = true
          duel3Audio.playPaperWhoosh()
        }
        const fly = easeInOutQuad(linearP / 0.44)
        winF.paper.updateSheetPose('rest', 1)
        winF.root.position.lerpVectors(winStart, new THREE.Vector3(0, 0.72, 0.38), fly)
        winF.root.position.y += Math.sin(fly * Math.PI) * 0.4
        winF.root.rotation.set(-0.55, 0.25 * (1 - fly), -0.18)
        camPos.lerp(new THREE.Vector3(0, 1.85 * zoomOut, 5.1 * zoomOut), fly * 0.65)
      } else {
        if (!sfxPlayed.hit) {
          sfxPlayed.hit = true
          duel3Audio.playLock()
        }
        const wrapT = easeOutCubic(Math.min(1, (linearP - 0.44) / 0.34))
        winF.paper.updateSheetPose('wrap', wrapT)
        winF.root.position.set(0, 0.02, 0.02)
        winF.root.rotation.set(0.28, 0.24 * wrapT, -0.16)
        winF.root.scale.setScalar(1.04)

        if (!currentState.reducedMotion && linearP > 0.74) {
          const rem = (linearP - 0.74) / 0.26
          const wobble = Math.sin(rem * Math.PI * 5) * (1 - rem) * 0.065
          loseF.root.position.x = wobble
          winF.root.position.x = wobble * 0.85
        }
        camPos.lerp(new THREE.Vector3(0, 1.75 * zoomOut, 4.95 * zoomOut), wrapT)
      }

      camera.position.copy(camPos)
      camera.lookAt(camLook)
      return
    }

    // --- 3. PIEDRA GANA A TIJERA: tijeras abiertas en el suelo -> roca cristalina cae encima y las aplasta ---
    if (winMove === 'rock' && loseMove === 'scissors') {
      showSingleMove(winF, 'rock')
      showSingleMove(loseF, 'scissors')

      const impactSpot = new THREE.Vector3(0.24, -0.44, 0.42)
      loseF.root.position.lerpVectors(
        loseStart,
        impactSpot,
        easeOutCubic(Math.min(1, linearP / 0.35)),
      )
      loseF.root.rotation.set(-1.18, 0.16, -0.52)
      loseF.root.scale.setScalar(0.8)

      if (linearP < 0.32) {
        loseF.scissors.setOpenAngle(0.3 + Math.abs(Math.sin(linearP * 22)) * 0.34)
        const prep = easeInOutQuad(linearP / 0.32)
        winF.root.position.lerpVectors(winStart, new THREE.Vector3(-0.08, 0.08, 0.04), prep * 0.55)
        winF.root.scale.set(0.96 * (1 + prep * 0.06), 0.96 * (1 - prep * 0.1), 0.96 * (1 + prep * 0.06))
      } else if (linearP < 0.52) {
        const air = (linearP - 0.32) / 0.2
        if (air < 0.52) {
          const up = easeOutCubic(air / 0.52)
          winF.root.position.set(lerp(winStart.x * 0.35, -0.1, up), lerp(0.1, 2.75, up), 0.02)
        } else {
          const down = (air - 0.52) / 0.48
          const slam = down * down * down
          winF.root.position.set(-0.1, lerp(2.75, 0.06, slam), 0.02)
        }
        winF.root.scale.setScalar(0.95)
        camPos.lerp(new THREE.Vector3(0, 1.95 * zoomOut, 5.2 * zoomOut), air * 0.65)
      } else {
        if (!sfxPlayed.hit) {
          sfxPlayed.hit = true
          duel3Audio.playRockCrush()
        }
        const after = (linearP - 0.52) / 0.48
        winF.root.position.set(-0.1, 0.04, 0.02)
        winF.root.rotation.set(0.16, 0.36, -0.06)
        winF.root.scale.setScalar(0.95)
        loseF.scissors.setCrushed(1)
        loseF.root.position.copy(impactSpot)
        loseF.root.rotation.set(-1.22, 0.18, -0.52)
        loseF.root.scale.setScalar(0.8)

        placeSparks(0, -0.35, 0.18, (linearP - 0.52) * 2.8)
        floorGlowLight.intensity = 2.8 - after * 1.2

        winF.rock.shockwaveRing.visible = !currentState.reducedMotion
        const ringT = Math.min(1, after * 2.2)
        winF.rock.shockwaveRing.scale.setScalar(0.8 + ringT * 3.4)
        winF.rock.shockwaveMat.opacity = Math.max(0, 0.6 * (1 - ringT))

        winF.rock.shards.forEach((s, idx) => {
          s.visible = !currentState.reducedMotion
          const ang = (idx / winF.rock.shards.length) * Math.PI * 2
          const dist = easeOutCubic(Math.min(1, after * 1.5)) * 2.15
          s.position.set(
            Math.cos(ang) * dist,
            Math.max(-0.72, Math.sin(Math.min(1, after * 1.8) * Math.PI) * 1.1 - 0.38),
            Math.sin(ang) * dist,
          )
          s.rotation.x = after * 10 + idx
        })

        if (!currentState.reducedMotion && after < 0.28) {
          const decay = (1 - after / 0.28) * 0.14
          camPos.set(
            camPos.x + Math.sin(after * 95) * decay,
            camPos.y + Math.cos(after * 110) * decay,
            camPos.z,
          )
        } else {
          camPos.lerp(new THREE.Vector3(0, 1.85 * zoomOut, 5.0 * zoomOut), Math.min(1, after * 1.5))
        }
      }

      camera.position.copy(camPos)
      camera.lookAt(camLook)
    }
  }

  const tick = (nowMs: number) => {
    if (disposed) return
    const dt = Math.min(0.08, Math.max(0.001, (nowMs - lastFrameMs) / 1000))
    lastFrameMs = nowMs

    renderFrame(nowMs, dt)
    rafId = window.requestAnimationFrame(tick)
  }

  resize()
  rafId = window.requestAnimationFrame(tick)

  return {
    updateState: (next) => {
      const nonce = next.selectionNonce ?? 0
      if (
        next.selectedMove &&
        (next.selectedMove !== lastPreviewMove || nonce !== lastSelectionNonce)
      ) {
        lastPreviewMove = next.selectedMove
        lastSelectionNonce = nonce
        gestureStartMs = performance.now()
        gestureSfxPlayed = false
      }
      if (next.phase === 'clash' && next.clash && next.clash.key !== activeClashKey) {
        activeClashKey = next.clash.key
        clashResolvedNotified = false
        clashStartMs = performance.now()
        sfxPlayed = { fold: false, hit: false }
      } else if (next.phase !== 'clash') {
        activeClashKey = null
        clashResolvedNotified = false
      }
      currentState = next
    },
    dispose: () => {
      disposed = true
      unsubAssets()
      window.cancelAnimationFrame(rafId)
      ro?.disconnect()
      canvas.removeEventListener('webglcontextlost', onContextLost)
      disposeTree(scene)
      textures.dispose()
      envRT.dispose()
      renderer.dispose()
    },
  }
}
