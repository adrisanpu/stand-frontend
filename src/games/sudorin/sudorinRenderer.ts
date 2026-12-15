import * as THREE from 'three'
import { ENGINE_DEFAULTS, SUDORIN_PALETTE } from './palette'
import { createBikeLaneTexture, createPanotTexture } from './panotTexture'

export interface SudorinRendererOptions {
  canvas: HTMLCanvasElement
  renderWidth?: number
  renderHeight?: number
  frustumWidth?: number
  cameraAzimuthDeg?: number
  cameraElevationDeg?: number
}

export interface SudorinWorldLayers {
  ground: THREE.Group
  markings: THREE.Group
  furniture: THREE.Group
  vehicles: THREE.Group
  player: THREE.Group
}

/**
 * Reusable Three.js Orthographic Voxel Renderer for «SUDORÍN · Cruces de Barcelona».
 *
 * Key architecture principles (spec section 05):
 * - Vertical 9:16 high orthographic camera with ~10-15 deg rightward lane tilt.
 * - Low-resolution internal framebuffer (216x384 default) scaled via CSS pixelated/nearest-neighbor.
 * - Low directional sunset light from upper-left casting crisp violet shadows down-right.
 * - Strictly separated scene layers (ground/panot, road markings, furniture, vehicles, player)
 *   so hiding Sudorín or moving any vehicle reveals complete pavement/road underneath.
 */
export class SudorinRenderer {
  readonly renderer: THREE.WebGLRenderer
  readonly scene: THREE.Scene
  readonly camera: THREE.OrthographicCamera
  readonly sunLight: THREE.DirectionalLight
  readonly layers: SudorinWorldLayers

  private readonly panotTexture: THREE.CanvasTexture
  private readonly bikeLaneTexture: THREE.CanvasTexture
  private readonly frustumWidth: number
  private readonly cameraOffset: THREE.Vector3
  private readonly target = new THREE.Vector3(0, 0, 0)

  constructor(options: SudorinRendererOptions) {
    const renderWidth = options.renderWidth ?? ENGINE_DEFAULTS.renderWidth
    const renderHeight = options.renderHeight ?? ENGINE_DEFAULTS.renderHeight
    this.frustumWidth = options.frustumWidth ?? ENGINE_DEFAULTS.frustumWidth

    this.renderer = new THREE.WebGLRenderer({
      canvas: options.canvas,
      antialias: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    })
    this.renderer.setPixelRatio(1)
    this.renderer.setSize(renderWidth, renderHeight, false)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.NoToneMapping
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.BasicShadowMap

    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(SUDORIN_PALETTE.backgroundHex)

    const aspect = renderWidth / renderHeight
    const halfW = this.frustumWidth / 2
    const halfH = halfW / aspect
    this.camera = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 1, 140)

    const azRad = THREE.MathUtils.degToRad(
      options.cameraAzimuthDeg ?? ENGINE_DEFAULTS.cameraAzimuthDeg,
    )
    const elRad = THREE.MathUtils.degToRad(
      options.cameraElevationDeg ?? ENGINE_DEFAULTS.cameraElevationDeg,
    )
    const dist = ENGINE_DEFAULTS.cameraDistance
    const horiz = Math.cos(elRad) * dist
    this.cameraOffset = new THREE.Vector3(
      Math.sin(azRad) * horiz,
      Math.sin(elRad) * dist,
      Math.cos(azRad) * horiz,
    )

    // Sunset lighting: low warm tangerine sun from upper-left (-X, +Y, -Z)
    // casting long violet shadows down-right (+X, +Z) across panot and asphalt.
    const hemi = new THREE.HemisphereLight(
      SUDORIN_PALETTE.hemiSkyColor,
      SUDORIN_PALETTE.hemiGroundColor,
      SUDORIN_PALETTE.hemiIntensity,
    )
    this.scene.add(hemi)

    const ambient = new THREE.AmbientLight(
      SUDORIN_PALETTE.ambientColor,
      SUDORIN_PALETTE.ambientIntensity,
    )
    this.scene.add(ambient)

    this.sunLight = new THREE.DirectionalLight(
      SUDORIN_PALETTE.sunColor,
      SUDORIN_PALETTE.sunIntensity,
    )
    this.sunLight.castShadow = true
    this.sunLight.shadow.mapSize.set(2048, 2048)
    this.sunLight.shadow.camera.near = 2
    this.sunLight.shadow.camera.far = 90
    const sBound = 28
    this.sunLight.shadow.camera.left = -sBound
    this.sunLight.shadow.camera.right = sBound
    this.sunLight.shadow.camera.top = sBound
    this.sunLight.shadow.camera.bottom = -sBound
    this.sunLight.shadow.bias = -0.0012
    this.scene.add(this.sunLight)
    this.scene.add(this.sunLight.target)

    // Modular separated layers
    this.layers = {
      ground: new THREE.Group(),
      markings: new THREE.Group(),
      furniture: new THREE.Group(),
      vehicles: new THREE.Group(),
      player: new THREE.Group(),
    }
    this.layers.ground.name = 'layer_ground'
    this.layers.markings.name = 'layer_markings'
    this.layers.furniture.name = 'layer_furniture'
    this.layers.vehicles.name = 'layer_vehicles'
    this.layers.player.name = 'layer_player'

    this.scene.add(this.layers.ground)
    this.scene.add(this.layers.markings)
    this.scene.add(this.layers.furniture)
    this.scene.add(this.layers.vehicles)
    this.scene.add(this.layers.player)

    this.panotTexture = createPanotTexture(32)
    this.bikeLaneTexture = createBikeLaneTexture(2)

    this.setCameraFocus(0, 0)
  }

  setRenderResolution(width: number, height: number): void {
    this.renderer.setSize(width, height, false)
    const aspect = width / height
    const halfW = this.frustumWidth / 2
    const halfH = halfW / aspect
    this.camera.left = -halfW
    this.camera.right = halfW
    this.camera.top = halfH
    this.camera.bottom = -halfH
    this.camera.updateProjectionMatrix()
  }

  /**
   * Positions the orthographic camera and tracks the directional shadow frustum
   * around the active focus coordinate (x, z).
   */
  setCameraFocus(focusX: number, focusZ: number): void {
    this.target.set(focusX, 0, focusZ)
    this.camera.position.copy(this.target).add(this.cameraOffset)
    this.camera.lookAt(this.target)

    // Upper-left low sun -> shadows fall cleanly toward (+X, +Z), i.e. down-right on screen
    this.sunLight.position.set(focusX - 18, 21, focusZ - 14)
    this.sunLight.target.position.set(focusX, 0, focusZ)
    this.sunLight.target.updateMatrixWorld()
  }

  /**
   * Adds a tiled Panot sidewalk/median slab spanning [rowStart..rowStart+depthRows]
   * with exact 1x1 world-unit tile alignment so joints stay locked across every row.
   */
  addSidewalkBand(zCenter: number, depthRows: number, widthUnits = 24, curbHeight = 0.14): THREE.Mesh {
    const tex = this.panotTexture.clone()
    tex.needsUpdate = true
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
    // 1 flower panot per square tile (1.0 x 1.0 unit), aligned on integer grid
    tex.repeat.set(widthUnits, depthRows)

    const topMat = new THREE.MeshLambertMaterial({
      map: tex,
      color: 0xffffff,
    })
    const sideMat = new THREE.MeshLambertMaterial({
      color: SUDORIN_PALETTE.curbSide,
      flatShading: true,
    })

    const materials = [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(widthUnits, curbHeight, depthRows),
      materials,
    )
    mesh.position.set(0, curbHeight / 2, zCenter)
    mesh.receiveShadow = true
    mesh.castShadow = true
    this.layers.ground.add(mesh)
    return mesh
  }

  /**
   * Adds a plum-asphalt traffic road band.
   */
  addRoadBand(zCenter: number, depthRows: number, widthUnits = 24): THREE.Mesh {
    const mat = new THREE.MeshLambertMaterial({
      color: SUDORIN_PALETTE.asphaltPlum,
      flatShading: true,
    })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(widthUnits, depthRows), mat)
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set(0, 0.002, zCenter)
    mesh.receiveShadow = true
    this.layers.ground.add(mesh)
    return mesh
  }

  /**
   * Adds the terracotta-red Barcelona bike lane with dashed centerline & bicycle icons.
   */
  addBikeLaneBand(zCenter: number, depthRows = 1.4, widthUnits = 24): THREE.Mesh {
    const tex = this.bikeLaneTexture.clone()
    tex.needsUpdate = true
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.ClampToEdgeWrapping
    tex.repeat.set(widthUnits / 8, 1)

    const mat = new THREE.MeshLambertMaterial({
      map: tex,
      color: 0xffffff,
    })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(widthUnits, depthRows), mat)
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set(0, 0.008, zCenter)
    mesh.receiveShadow = true
    this.layers.ground.add(mesh)
    return mesh
  }

  /**
   * Adds crisp crosswalk stripes (separate layer on top of asphalt, underneath vehicles).
   */
  addCrosswalk(xCenter: number, zCenter: number, depthRows: number, stripeCount = 5): THREE.Group {
    const group = new THREE.Group()
    const mat = new THREE.MeshLambertMaterial({
      color: SUDORIN_PALETTE.crosswalkCream,
      flatShading: true,
    })
    const stripeWidth = 1.15
    const stripeDepth = Math.min(0.24, (depthRows / stripeCount) * 0.56)
    const step = depthRows / stripeCount
    const startZ = zCenter - depthRows / 2 + step / 2

    for (let i = 0; i < stripeCount; i++) {
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(stripeWidth, stripeDepth), mat)
      bar.rotation.x = -Math.PI / 2
      bar.position.set(xCenter, 0.014, startZ + i * step)
      bar.receiveShadow = true
      group.add(bar)
    }

    this.layers.markings.add(group)
    return group
  }

  clearDynamicLayers(): void {
    const groups = [
      this.layers.ground,
      this.layers.markings,
      this.layers.furniture,
      this.layers.vehicles,
      this.layers.player,
    ]
    for (const group of groups) {
      while (group.children.length > 0) {
        const child = group.children[0]
        group.remove(child)
        child.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry.dispose()
            if (Array.isArray(obj.material)) {
              obj.material.forEach((m) => m.dispose())
            } else {
              obj.material.dispose()
            }
          }
        })
      }
    }
  }

  render(): void {
    this.renderer.render(this.scene, this.camera)
  }

  dispose(): void {
    this.clearDynamicLayers()
    this.panotTexture.dispose()
    this.bikeLaneTexture.dispose()
    this.renderer.dispose()
  }
}
