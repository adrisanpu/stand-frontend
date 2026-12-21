type PlayerCountry = { code: string | null; count: number }

const COUNTRY_CENTERS: Record<string, [longitude: number, latitude: number]> = {
  AL: [20, 41], AD: [1.6, 42.5], AM: [45, 40], AT: [14, 47.5], AZ: [47.5, 40.5],
  BA: [17.8, 44], BE: [4.7, 50.5], BG: [25, 42.7], BY: [28, 53], CH: [8.2, 46.8],
  CY: [33.4, 35], CZ: [15.5, 49.8], DE: [10.5, 51], DK: [9.5, 56], EE: [25.5, 58.7],
  ES: [-4, 40], FI: [26, 64], FO: [-6.9, 62], FR: [2, 46], GB: [-2, 54], GE: [43.5, 42],
  GG: [-2.6, 49.5], GI: [-5.35, 36.1], GR: [22, 39], HR: [16.4, 45.1], HU: [19.5, 47.2],
  IE: [-8, 53], IM: [-4.5, 54.2], IS: [-19, 65], IT: [12.5, 42.5], JE: [-2.1, 49.2],
  KZ: [68, 48], LI: [9.5, 47.1], LT: [24, 55.2], LU: [6.1, 49.8], LV: [24.5, 57],
  MC: [7.4, 43.7], MD: [28.5, 47], ME: [19.3, 42.7], MK: [21.7, 41.6], MT: [14.4, 35.9],
  NL: [5.3, 52], NO: [10, 62], PL: [19, 52], PT: [-8, 39.5], RO: [25, 46], RU: [100, 60],
  RS: [21, 44], SE: [16, 62], SI: [14.9, 46.1], SK: [19.5, 48.7], SM: [12.5, 43.9],
  TR: [35, 39], UA: [32, 49], VA: [12.45, 41.9], XK: [21, 42.5],
}

const CONTINENTS = [
  [[-168, 65], [-162, 67], [-155, 64], [-150, 59], [-143, 60], [-139, 57], [-134, 58],
    [-130, 55], [-127, 50], [-124, 45], [-123, 40], [-117, 33], [-112, 31], [-109, 27],
    [-105, 23], [-100, 19], [-96, 16], [-91, 16], [-88, 18], [-86, 22], [-83, 25],
    [-81, 29], [-80, 33], [-77, 35], [-75, 39], [-72, 41], [-70, 44], [-66, 45],
    [-63, 48], [-58, 51], [-55, 55], [-59, 59], [-65, 61], [-70, 59], [-75, 58],
    [-80, 57], [-84, 60], [-88, 64], [-94, 68], [-101, 72], [-110, 74], [-119, 72],
    [-127, 70], [-136, 69], [-145, 71], [-153, 72], [-160, 69]],
  [[-81, 12], [-77, 8], [-76, 2], [-78, -5], [-75, -12], [-72, -18], [-70, -23],
    [-72, -29], [-71, -35], [-74, -42], [-72, -49], [-68, -55], [-63, -54], [-58, -48],
    [-54, -39], [-50, -31], [-47, -24], [-43, -18], [-39, -12], [-35, -7], [-39, -2],
    [-46, 1], [-52, 4], [-59, 7], [-66, 10], [-73, 11]],
  [[-52, 60], [-47, 59], [-43, 61], [-40, 65], [-37, 69], [-39, 73], [-43, 77],
    [-48, 81], [-54, 83], [-59, 80], [-61, 75], [-58, 70], [-62, 66], [-58, 62]],
  [[-10, 36], [-9, 40], [-10, 44], [-7, 48], [-5, 50], [-2, 51], [2, 51], [5, 54],
    [8, 55], [10, 58], [15, 59], [19, 62], [22, 66], [27, 71], [32, 71], [35, 68],
    [40, 67], [45, 69], [52, 68], [58, 70], [65, 69], [70, 73], [78, 74], [86, 73],
    [93, 76], [103, 75], [112, 72], [121, 71], [130, 67], [137, 64], [145, 62],
    [153, 59], [160, 56], [167, 53], [174, 50], [178, 45], [171, 42], [164, 40],
    [157, 43], [150, 45], [145, 43], [141, 39], [137, 36], [132, 34], [128, 30],
    [123, 25], [120, 20], [116, 18], [112, 21], [108, 21], [105, 17], [103, 12],
    [100, 8], [103, 4], [108, 1], [110, -4], [106, -7], [101, -5], [98, 1], [95, 7],
    [91, 10], [86, 8], [82, 7], [79, 10], [77, 16], [73, 20], [69, 23], [65, 25],
    [60, 25], [56, 27], [52, 27], [49, 30], [45, 32], [42, 37], [37, 40], [33, 42],
    [29, 42], [26, 40], [23, 38], [19, 39], [16, 37], [13, 36], [10, 37], [6, 36],
    [2, 37], [-2, 36], [-6, 36]],
  [[-17, 37], [-9, 36], [-2, 36], [5, 37], [10, 36], [14, 33], [19, 32], [24, 32],
    [29, 31], [33, 28], [35, 23], [39, 17], [42, 12], [48, 11], [51, 11], [50, 5],
    [49, 1], [44, -3], [43, -9], [40, -15], [37, -20], [35, -25], [32, -29], [29, -34],
    [24, -35], [20, -34], [17, -29], [13, -23], [12, -17], [9, -10], [7, -4], [4, 2],
    [1, 5], [-4, 5], [-8, 8], [-12, 12], [-15, 17], [-17, 22], [-15, 28], [-12, 33]],
  [[112, -11], [115, -14], [120, -17], [124, -16], [129, -14], [134, -13], [139, -14],
    [145, -17], [151, -22], [153, -27], [150, -32], [146, -37], [140, -39], [135, -36],
    [130, -34], [126, -32], [122, -27], [117, -23], [114, -18]],
  [[-73, 60], [-67, 59], [-62, 58], [-57, 59], [-53, 62], [-55, 65], [-60, 67],
    [-64, 65], [-68, 64]],
  [[-11, 51], [-10, 54], [-7, 56], [-5, 58], [-3, 57], [-2, 54], [-5, 51], [-8, 50]],
  [[129, 31], [132, 33], [136, 35], [140, 40], [143, 44], [145, 43], [143, 38], [139, 34], [134, 32]],
  [[46, -13], [49, -15], [50, -20], [48, -25], [45, -24], [43, -18]],
] as const

const MAP_WIDTH = 720
const MAP_HEIGHT = 300

function project([longitude, latitude]: readonly [number, number]) {
  return {
    x: (longitude + 180) / 360 * MAP_WIDTH,
    y: (90 - latitude) / 180 * MAP_HEIGHT,
  }
}

function continentPath(points: readonly (readonly [number, number])[]) {
  return points.map((point, index) => {
    const { x, y } = project(point)
    return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ') + ' Z'
}

function graticulePath(points: readonly (readonly [number, number])[]) {
  return points.map((point, index) => {
    const { x, y } = project(point)
    return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')
}

export default function PlayerCountriesMap({ countries, countryName, percentageFormat, playerCount, t }: {
  countries: PlayerCountry[]
  countryName: (code: string) => string
  percentageFormat: Intl.NumberFormat
  playerCount: number
  t: (spanish: string, english?: string) => string
}) {
  const mappedCountries = countries.flatMap(country => {
    if (!country.code) return []
    const center = COUNTRY_CENTERS[country.code]
    return center ? [{ ...country, center, name: countryName(country.code) }] : []
  })

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <svg role="img" aria-label={t('Mapa de países de los jugadores', 'Player country map')}
        viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} className="h-44 w-full shrink-0 text-textSub sm:h-48">
        <rect width={MAP_WIDTH} height={MAP_HEIGHT} rx="12" fill="currentColor" opacity=".035" />
        {[-60, -30, 0, 30, 60].map(latitude => <path key={`lat-${latitude}`}
          d={graticulePath(Array.from({ length: 37 }, (_, index) => [-180 + index * 10, latitude] as const))}
          fill="none" stroke="currentColor" strokeOpacity=".09" strokeWidth="1" />)}
        {[-150, -120, -90, -60, -30, 0, 30, 60, 90, 120, 150].map(longitude => <path key={`lon-${longitude}`}
          d={graticulePath(Array.from({ length: 17 }, (_, index) => [longitude, -80 + index * 10] as const))}
          fill="none" stroke="currentColor" strokeOpacity=".09" strokeWidth="1" />)}
        {CONTINENTS.map((points, index) => <path key={index} d={continentPath(points)}
          fill="currentColor" opacity=".24" stroke="var(--color-background, #FAF8F4)" strokeOpacity=".38" strokeWidth="1.1" />)}
        {mappedCountries.map(({ code, count, center, name }) => {
          const { x, y } = project(center)
          const percentage = playerCount ? count / playerCount * 100 : 0
          const radius = Math.min(4 + Math.sqrt(count), 9)
          return <g key={code}>
            <circle cx={x} cy={y} r={radius + 4} fill="var(--color-primary, #FF931F)" opacity=".18" />
            <circle cx={x} cy={y} r={radius}
              fill="var(--color-primary, #FF931F)" stroke="var(--color-background, #FAF8F4)" strokeWidth="2">
              <title>{`${name}: ${count} (${percentageFormat.format(percentage)}%)`}</title>
            </circle>
          </g>
        })}
      </svg>
      <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1 text-sm">
        {countries.map(({ code, count }) => {
          const name = code ? countryName(code) : t('Desconocido', 'Unknown')
          const percentage = playerCount ? count / playerCount * 100 : 0
          return <li key={code ?? 'unknown'} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate">{name}</span>
            <span className="shrink-0 tabular-nums">
              {count} ({percentageFormat.format(percentage)}%)
            </span>
          </li>
        })}
      </ul>
    </div>
  )
}
