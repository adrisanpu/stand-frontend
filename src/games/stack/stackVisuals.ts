import {
  BufferGeometry, DataTexture, Float32BufferAttribute, Group, LinearFilter, LinearMipmapLinearFilter,
  Mesh, MeshPhysicalMaterial, RepeatWrapping, SRGBColorSpace, type Texture,
} from 'three'
import type { StackLayer, StackRectangle, StackScenario, StackSkin } from './stackLogic'

export const STACK_BACKDROPS: Record<StackScenario, string> = {
  blocks: '/games/stack/stack-blocks-backdrop.webp',
  pizza: '/games/stack/stack-pizza-backdrop.webp',
  baklava: '/games/stack/stack-baklava-backdrop.webp',
}

type Point = { x: number; z: number }
type Color = [number, number, number]
const TEXTURE_SIZE = 256
const SIDE_TILE = 1.5
// Curated bottom-to-top studio palette inspired by the STACK logo.
const BLOCK_COLORS: Color[] = [
  [0.18, 0.48, 0.99],
  [0.54, 0.32, 0.97],
  [0.95, 0.25, 0.56],
  [0.99, 0.58, 0.14],
  [0.11, 0.79, 0.94],
  [0.16, 0.80, 0.62],
]

function seeded(seed: number) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)))
}

function bake(width: number, height: number, paint: (u: number, v: number) => number[]): DataTexture {
  const data = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const color = paint((x + 0.5) / width, (y + 0.5) / height)
      data.set([clampByte(color[0]), clampByte(color[1]), clampByte(color[2]), 255], (y * width + x) * 4)
    }
  }
  const texture = new DataTexture(data, width, height)
  texture.colorSpace = SRGBColorSpace
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

/**
 * Injects lightweight procedural bevel highlights, recessed top inlay, and bottom contact AO
 * directly into MeshPhysicalMaterial without allocating extra textures or vertices.
 */
function enhanceBlockMaterial(material: MeshPhysicalMaterial, role: 'top' | 'side'): void {
  material.customProgramCacheKey = () => `stack-block-${role}-v1`
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vStackPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStackPos = position;')

    const colorInject = role === 'top'
      ? `
        #include <color_fragment>
        float edgeX = 0.5 - abs(vStackPos.x);
        float edgeZ = 0.5 - abs(vStackPos.z);
        float edgeDist = min(edgeX, edgeZ);
        float outerChamfer = 1.0 - smoothstep(0.0, 0.068, edgeDist);
        float innerGroove = (1.0 - smoothstep(0.078, 0.095, edgeDist)) * smoothstep(0.056, 0.072, edgeDist);
        float innerRim = (1.0 - smoothstep(0.096, 0.118, edgeDist)) * smoothstep(0.082, 0.096, edgeDist);
        float satinSweep = sin((vStackPos.x * 1.15 - vStackPos.z * 0.85) * 3.14159) * 0.038;
        float centerLift = (1.0 - smoothstep(0.0, 0.55, length(vStackPos.xz))) * 0.05;
        diffuseColor.rgb *= (1.0 + satinSweep + centerLift - innerGroove * 0.095 + innerRim * 0.055);
        diffuseColor.rgb = mix(diffuseColor.rgb, min(vec3(1.0), diffuseColor.rgb * 1.24 + vec3(0.08)), outerChamfer * 0.58);
      `
      : `
        #include <color_fragment>
        float seamAo = mix(0.76, 1.0, smoothstep(-0.5, -0.18, vStackPos.y));
        float upperLip = smoothstep(0.30, 0.50, vStackPos.y);
        float lowerBevel = 1.0 - smoothstep(-0.50, -0.38, vStackPos.y);
        float verticalBand = sin(vStackPos.y * 3.14159) * 0.04;
        diffuseColor.rgb *= (seamAo + verticalBand);
        diffuseColor.rgb = mix(diffuseColor.rgb, min(vec3(1.0), diffuseColor.rgb * 1.26 + vec3(0.09)), upperLip * 0.55);
        diffuseColor.rgb *= (1.0 - lowerBevel * 0.12);
      `

    const roughnessInject = role === 'top'
      ? `
        #include <roughnessmap_fragment>
        float rEdge = min(0.5 - abs(vStackPos.x), 0.5 - abs(vStackPos.z));
        float rChamfer = 1.0 - smoothstep(0.0, 0.07, rEdge);
        float rGroove = (1.0 - smoothstep(0.078, 0.095, rEdge)) * smoothstep(0.056, 0.072, rEdge);
        roughnessFactor = clamp(roughnessFactor - rChamfer * 0.12 + rGroove * 0.18, 0.08, 0.85);
      `
      : `
        #include <roughnessmap_fragment>
        float rLip = smoothstep(0.32, 0.50, vStackPos.y);
        float rSeam = 1.0 - smoothstep(-0.50, -0.22, vStackPos.y);
        roughnessFactor = clamp(roughnessFactor - rLip * 0.12 + rSeam * 0.16, 0.10, 0.85);
      `

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vStackPos;')
      .replace('#include <color_fragment>', colorInject)
      .replace('#include <roughnessmap_fragment>', roughnessInject)
  }
}

/** Subtle contact ambient-occlusion & upper rim catchlight for textured side faces (pizza / baklava). */
function enhanceSeamAoMaterial(material: MeshPhysicalMaterial, cacheKey: string): void {
  material.customProgramCacheKey = () => cacheKey
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vStackPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStackPos = position;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vStackPos;')
      .replace(
        '#include <color_fragment>',
        `
          #include <color_fragment>
          float seamAo = mix(0.78, 1.0, smoothstep(-0.5, -0.22, vStackPos.y));
          float topEdge = smoothstep(0.34, 0.50, vStackPos.y);
          diffuseColor.rgb *= seamAo;
          diffuseColor.rgb = mix(diffuseColor.rgb, min(vec3(1.0), diffuseColor.rgb * 1.12 + vec3(0.03)), topEdge * 0.45);
        `,
      )
  }
}

/** A replaceable, canvas-free wood-fired pizza albedo baked into one small shared map. */
export function createPizzaTexture(): DataTexture {
  const pepperoni = [
    [0.24, 0.27, 0.085], [0.53, 0.23, 0.08], [0.77, 0.34, 0.087],
    [0.36, 0.53, 0.09], [0.68, 0.63, 0.087], [0.23, 0.77, 0.075], [0.5, 0.8, 0.08],
  ]
  const random = seeded(85)
  const herbs = Array.from({ length: 46 }, () => {
    const x = 0.12 + random() * 0.76
    const y = 0.12 + random() * 0.76
    const angle = random() * 6.283
    return [x, y, Math.cos(angle), Math.sin(angle)]
  })
  return bake(TEXTURE_SIZE, TEXTURE_SIZE, (u, v) => {
    const edge = Math.min(u, v, 1 - u, 1 - v)
    const grain = random()
    const sparkle = random()
    const ripple = Math.sin(u * 63 + Math.sin(v * 35)) * Math.cos(v * 49) * 0.008
    // Golden wood-fired cornicione with subtle puff highlight and leopard-spot charring.
    const crustWave = Math.sin(u * 41 + v * 37) * Math.cos(u * 29 - v * 43)
    const crustShade = 0.92 + Math.sin((edge / 0.06) * Math.PI) * 0.12
    let color: number[] = [
      (212 + grain * 20) * crustShade,
      (143 + grain * 23) * crustShade,
      (64 + grain * 15) * crustShade,
    ]
    if (edge <= 0.055 + ripple && (crustWave > 0.72 || grain > 0.93)) {
      color = [118 + grain * 28, 64 + grain * 18, 28 + grain * 10]
    }
    // Rich tomato marinara ring (keeps blue channel 33 for deterministic sauce identification).
    if (edge > 0.055 + ripple) {
      const sauceDepth = Math.sin(u * 33 - v * 27) * 8
      color = [184 + grain * 22 + sauceDepth * 0.4, 54 + grain * 15, 33]
    }
    if (edge > 0.082 + ripple) {
      // Bubbling melted mozzarella with golden-brown oven blisters & creamy pools.
      const melt = Math.sin(u * 47 + Math.cos(v * 31)) * Math.sin(v * 58 - u * 11)
      const bubble = Math.sin(u * 92 + v * 73) * Math.cos(v * 86 - u * 54)
      if (melt > 0.64) {
        const charFactor = melt > 0.84 ? 0.84 : 1.0
        color = [218 * charFactor, (148 + grain * 22) * charFactor, (54 + grain * 10) * charFactor]
      } else if (bubble > 0.58) {
        // Creamy mozzarella highlight pool
        color = [252, 232 + grain * 14, 166 + grain * 18]
      } else {
        color = [243 + grain * 10, 206 + grain * 18, 114 + grain * 15]
      }
      // Cupped pepperoni slices with crispy caramelized edge, drop shadow, and fat marbling.
      for (const [px, py, radius] of pepperoni) {
        const dx = u - px
        const dy = (v - py) * 0.83
        const distanceSquared = dx * dx + dy * dy
        const shadowDistSq = (dx - 0.008) ** 2 + (dy - 0.008) ** 2
        if (distanceSquared >= radius * radius && shadowDistSq < (radius * 1.04) ** 2) {
          color = [color[0] * 0.78, color[1] * 0.75, color[2] * 0.72]
        }
        if (distanceSquared < radius * radius) {
          const normDist = Math.sqrt(distanceSquared) / radius
          const highlight = Math.max(0, 1 - Math.hypot(dx + radius * 0.25, dy + radius * 0.25) / (radius * 0.9))
          if (normDist > 0.83) {
            color = [138 + grain * 16, 38 + grain * 10, 24]
          } else if (sparkle > 0.88) {
            color = [246, 178, 114]
          } else {
            color = [
              204 + grain * 22 + highlight * 18,
              60 + grain * 16 + highlight * 12,
              38 + grain * 8,
            ]
          }
        }
      }
      // Fresh basil leaves with soft shadow and central bright vein.
      for (const [hx, hy, cosine, sine] of herbs) {
        if (Math.abs(u - hx) > 0.017 || Math.abs(v - hy) > 0.017) continue
        const dx = (u - hx) * cosine + (v - hy) * sine
        const dy = -(u - hx) * sine + (v - hy) * cosine
        const leaf = dx * dx / 0.00014 + dy * dy / 0.000021
        if (leaf < 1) {
          const vein = Math.abs(dy) < 0.0011 ? 18 : 0
          color = [54 + vein * 0.5, 108 + grain * 26 + vein, 40 + vein * 0.3]
        }
      }
    }
    return color
  })
}

/** Syrup-glazed, crinkled phyllo with diagonal pastry scoring and a lush crushed pistachio crown. */
export function createBaklavaTopTexture(): DataTexture {
  const random = seeded(31)
  return bake(TEXTURE_SIZE, TEXTURE_SIZE, (u, v) => {
    const grain = random()
    const crumb = random()
    const edge = Math.min(u, v, 1 - u, 1 - v)
    // Contours of overlapping crinkled phyllo sheets: bright honey ridge, caramelized fold below.
    const sheets = v * 18 + Math.sin(u * 9 + v * 4) * 1.35 + Math.sin(u * 25 + v * 7) * 0.38
    const fold = sheets - Math.floor(sheets)
    const gloss = Math.sin(u * 7 + v * 5) * Math.sin(v * 6 - u * 3) * 0.5 + 0.5
    const score = Math.abs(((u + v) * 2.5) % 1 - 0.5) < 0.025 || Math.abs(((u - v + 2) * 2.5) % 1 - 0.5) < 0.025
    const light = 0.79 + fold * 0.32 + gloss * 0.14 + grain * 0.05
    let color = fold < 0.13
      ? [154 + grain * 16, 88 + grain * 10, 24]
      : [236 * light, 164 * light, 64 * light]
    if (score) color = [color[0] * 0.82, color[1] * 0.76, color[2] * 0.68]
    if (edge < 0.038 + Math.sin(sheets * 2) * 0.006) {
      color = [164 + grain * 20, 88 + grain * 14, 26]
    }
    // Crushed pistachio crown with subtle drop shadow ring and multi-tone emerald/nutty crumbs.
    const dx = (u - 0.5) * 1.5
    const dy = v - 0.5
    const angle = Math.atan2(dy, dx)
    const distance = Math.hypot(dx, dy)
    const rim = 0.265 + Math.sin(angle * 5) * 0.022 + Math.sin(angle * 11 + 1) * 0.014
    if (distance >= rim && distance < rim + 0.045) {
      color = [color[0] * 0.84, color[1] * 0.82, color[2] * 0.78]
    }
    if (distance < rim || (distance < rim + 0.095 && grain > 0.48 + (distance - rim) * 5)) {
      const moundLight = 0.9 + Math.max(0, 1 - distance / rim) * 0.18
      const baseCrumb = crumb > 0.88
        ? [198, 226, 118]
        : crumb > 0.58
          ? [148 + grain * 22, 196, 70]
          : crumb > 0.24
            ? [112, 168 + grain * 18, 50]
            : [76, 122, 34]
      color = [baseCrumb[0] * moundLight, baseCrumb[1] * moundLight, baseCrumb[2] * moundLight]
    }
    return color
  })
}

/** Layer cross-section: caramelized base, flaky mille-feuille phyllo strata, chunky pistachio filling. */
export function createBaklavaSideTexture(): DataTexture {
  const random = seeded(47)
  const texture = bake(TEXTURE_SIZE, 64, (u, v) => {
    const grain = random()
    const filling = random()
    const h = v + Math.sin(u * Math.PI * 12 + Math.sin(u * Math.PI * 6) * 1.5) * 0.012
    const sheet = (period: number) => (h / period) % 1 < 0.54
    const honeyStreak = Math.sin(u * Math.PI * 18 + v * 9) > 0.82 ? 1.09 : 1.0
    if (h < 0.1) return [132 + grain * 20, 74 + grain * 12, 24]
    if (h < 0.3) {
      const base = sheet(0.036)
        ? [232 + grain * 14, 170 + grain * 18, 72]
        : [174 + grain * 16, 108 + grain * 12, 34]
      return [base[0] * honeyStreak, base[1] * honeyStreak, base[2] * honeyStreak]
    }
    if (h < 0.56) {
      return filling > 0.86
        ? [118, 82, 40]
        : filling > 0.6
          ? [172, 208, 86]
          : [108 + grain * 22, 156 + grain * 22, 46]
    }
    const topStrata = sheet(0.024)
      ? [248, 204 + grain * 16, 114 + grain * 16]
      : [194 + grain * 16, 126 + grain * 14, 42]
    return [topStrata[0] * honeyStreak, topStrata[1] * honeyStreak, topStrata[2] * honeyStreak]
  })
  texture.wrapS = RepeatWrapping
  return texture
}

function outline(source: StackRectangle, radiusLimit: number): Point[] {
  const halfWidth = source.width / 2
  const halfDepth = source.depth / 2
  const radius = Math.max(0, Math.min(radiusLimit, source.width * 0.09, source.depth * 0.09))
  const points: Point[] = []
  for (let corner = 0; corner < 4; corner++) {
    const angle = corner * Math.PI / 2
    const cx = (corner === 0 || corner === 3 ? 1 : -1) * (halfWidth - radius)
    const cz = (corner < 2 ? 1 : -1) * (halfDepth - radius)
    for (let segment = 0; segment <= 4; segment++) {
      const theta = angle + segment * Math.PI / 8
      points.push({ x: source.x + cx + Math.cos(theta) * radius, z: source.z + cz + Math.sin(theta) * radius })
    }
  }
  return points
}

function clip(points: Point[], piece: StackRectangle): Point[] {
  for (const [axis, boundary, sign] of [
    ['x', piece.x - piece.width / 2, 1], ['x', piece.x + piece.width / 2, -1],
    ['z', piece.z - piece.depth / 2, 1], ['z', piece.z + piece.depth / 2, -1],
  ] as const) {
    const result: Point[] = []
    for (let i = 0; i < points.length; i++) {
      const a = points[i]
      const b = points[(i + 1) % points.length]
      const insideA = (a[axis] - boundary) * sign >= -1e-10
      const insideB = (b[axis] - boundary) * sign >= -1e-10
      if (insideA) result.push(a)
      if (insideA !== insideB) {
        const t = (boundary - a[axis]) / (b[axis] - a[axis])
        result.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })
      }
    }
    points = result
  }
  return points
}

function skinStyle(skin: StackSkin) {
  if (skin === 'pizza') {
    const texture = createPizzaTexture()
    const side = new MeshPhysicalMaterial({
      color: '#ffffff', vertexColors: true, roughness: 0.8, metalness: 0.02, clearcoat: 0.06, clearcoatRoughness: 0.6,
    })
    enhanceSeamAoMaterial(side, 'stack-pizza-side-v1')
    const top = new MeshPhysicalMaterial({
      map: texture, color: '#ffffff', roughness: 0.48, metalness: 0.02, clearcoat: 0.24, clearcoatRoughness: 0.36,
    })
    return {
      radius: 0.15,
      textures: [texture],
      side,
      top,
      color: (_layer: number, y: number): Color => y < 0 ? [0.46, 0.22, 0.08] : [0.91, 0.61, 0.27],
    }
  }
  if (skin === 'baklava') {
    const topTex = createBaklavaTopTexture()
    const sideTex = createBaklavaSideTexture()
    const side = new MeshPhysicalMaterial({
      map: sideTex, color: '#ffffff', roughness: 0.44, metalness: 0.03, clearcoat: 0.36, clearcoatRoughness: 0.26,
    })
    enhanceSeamAoMaterial(side, 'stack-baklava-side-v1')
    const top = new MeshPhysicalMaterial({
      map: topTex, color: '#ffffff', roughness: 0.26, metalness: 0.04, clearcoat: 0.62, clearcoatRoughness: 0.16,
    })
    return {
      radius: 0.09,
      textures: [topTex, sideTex],
      side,
      top,
      color: (): Color => [1, 1, 1],
    }
  }
  const side = new MeshPhysicalMaterial({
    color: '#ffffff', vertexColors: true, roughness: 0.26, metalness: 0.06, clearcoat: 0.44, clearcoatRoughness: 0.2,
  })
  const top = new MeshPhysicalMaterial({
    color: '#ffffff', vertexColors: true, roughness: 0.2, metalness: 0.06, clearcoat: 0.52, clearcoatRoughness: 0.16,
  })
  enhanceBlockMaterial(side, 'side')
  enhanceBlockMaterial(top, 'top')
  return {
    radius: 0.08,
    textures: [],
    side,
    top,
    color: (layer: number, y: number, isTop: boolean): Color => {
      const base = BLOCK_COLORS[((layer % BLOCK_COLORS.length) + BLOCK_COLORS.length) % BLOCK_COLORS.length]
      const shade = isTop ? 1.14 : y < 0 ? 0.64 : 0.91
      return base.map((channel) => Math.min(1, channel * shade)) as Color
    },
  }
}

export function createStackVisuals(skin: StackSkin = 'blocks') {
  const style = skinStyle(skin)
  const materials = [style.side, style.top]
  const owned = new Set<BufferGeometry>()

  function create(): Group {
    const piece = new Group()
    piece.name = 'stack-piece'
    // UVs belong to this slice. Keep its buffers fixed while pooling the mesh (no GPU buffer churn).
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(384 * 3, 3))
    geometry.setAttribute('uv', new Float32BufferAttribute(384 * 2, 2))
    geometry.setAttribute('color', new Float32BufferAttribute(384 * 3, 3))
    owned.add(geometry)
    piece.add(new Mesh(geometry, materials))
    return piece
  }

  function update(group: Group, piece: StackLayer, source: StackRectangle, layerHeight: number) {
    const geometry = (group.children[0] as Mesh).geometry
    const edge = clip(outline(source, style.radius), piece)
    const layer = Math.round(piece.y / layerHeight)
    const positions: number[] = []
    const uvs: number[] = []
    const colors: number[] = []
    // Side faces map u along the perimeter (world units) and v up the slice; caps project from above.
    const vertex = (point: Point, y: number, around?: number) => {
      positions.push((point.x - piece.x) / piece.width, y, (point.z - piece.z) / piece.depth)
      if (around === undefined) uvs.push((point.x - source.x) / source.width + 0.5, (point.z - source.z) / source.depth + 0.5)
      else uvs.push(around / SIDE_TILE, y + 0.5)
      colors.push(...style.color(layer, y, around === undefined && y > 0))
    }
    // Rounded outline remains that of the ORIGINAL piece; cut faces stay straight.
    let around = 0
    for (let i = 0; i < edge.length; i++) {
      const a = edge[i]
      const b = edge[(i + 1) % edge.length]
      const next = around + Math.hypot(b.x - a.x, b.z - a.z)
      vertex(a, -0.5, around); vertex(b, 0.5, next); vertex(b, -0.5, next)
      vertex(a, -0.5, around); vertex(a, 0.5, around); vertex(b, 0.5, next)
      around = next
    }
    for (let i = 1; i < edge.length - 1; i++) {
      vertex(edge[0], -0.5, 0); vertex(edge[i], -0.5, 0); vertex(edge[i + 1], -0.5, 0)
    }
    const body = positions.length / 3
    for (let i = 1; i < edge.length - 1; i++) {
      vertex(edge[0], 0.5); vertex(edge[i + 1], 0.5); vertex(edge[i], 0.5)
    }
    for (const [name, values] of [['position', positions], ['uv', uvs], ['color', colors]] as const) {
      const attribute = geometry.getAttribute(name)
      ;(attribute.array as Float32Array).fill(0)
      attribute.array.set(values)
      attribute.needsUpdate = true
    }
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
    geometry.clearGroups()
    geometry.addGroup(0, body, 0)
    geometry.addGroup(body, positions.length / 3 - body, 1)
    geometry.setDrawRange(0, positions.length / 3)
    group.rotation.set(0, 0, 0)
    group.scale.set(piece.width, layerHeight, piece.depth)
    group.position.set(piece.x, piece.y, piece.z)
    const mesh = group.children[0] as Mesh | undefined
    if (mesh) {
      mesh.position.set(0, 0, 0)
      mesh.rotation.set(0, 0, 0)
      mesh.scale.set(1, 1, 1)
    }
  }

  return {
    create, update,
    dispose() {
      for (const geometry of owned) geometry.dispose()
      owned.clear()
      for (const material of materials) material.dispose()
      for (const texture of style.textures as Texture[]) texture.dispose()
    },
  }
}
