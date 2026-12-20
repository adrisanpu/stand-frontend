/**
 * Eyedropper-calibrated sunset Barcelona palette & camera constants
 * tuned against rendered captures of «Sudorín corre entre panots al atardecer.png».
 */

export const SUDORIN_PALETTE = {
  // Base albedo colors calibrated so post-Lambert lit pixels hit the 5 PNG eyedropper targets:
  // Panot sunlit ~#F88B52, Asphalt center ~#4D263E, Shadow violet ~#502246,
  // Taxi yellow door ~#FAC110, Sudorin pink ~#FA456E / #EC2C63.
  panotLit: 0xffa66b,
  panotLitCss: '#FFA970',
  panotGrooveCss: '#C95A33',
  panotHighlightCss: '#FFC894',
  panotRimCss: '#DD7343',
  curbSide: 0xd96e49,

  asphaltPlum: 0x673452,
  asphaltEdge: 0x522540,
  shadowViolet: 0x502246,

  taxiYellow: 0xffd11a,
  taxiBody: 0x2d2233,
  taxiSign: 0xffe44d,

  sudorinPink: 0xff3b73,
  sudorinPinkDark: 0xd91c58,
  sudorinFeet: 0x6f1a3c,

  // Road markings & bike lane
  crosswalkCream: 0xffcca0,
  bikeLaneRed: 0xcf463c,
  bikeLaneMark: 0xffe0be,

  // Vehicles
  busCream: 0xffd5ad,
  busRedStripe: 0xdb453c,
  busWindow: 0x2b2038,

  carBlue: 0x5b86eb,
  carBlueRoof: 0x80a6ff,
  carGreen: 0x9ac088,
  carGreenRoof: 0xbad9a8,
  carRed: 0xf45242,
  carRedRoof: 0xff7361,
  carPurple: 0x9285e0,
  carPurpleRoof: 0xb1a6f5,
  vanCargo: 0xffdbc2,
  vanCab: 0xf56642,
  mopedBlue: 0x597ce8,
  wheelDark: 0x221728,
  windowDark: 0x2a1f36,
  headlightWarm: 0xffef9e,
  taillightRed: 0xff4238,

  // Street furniture & Barcelona landmarks
  treeFoliageLight: 0xd5de30,
  treeFoliageMid: 0xaab81e,
  treeFoliageDark: 0x7a8a18,
  treeTrunk: 0xdc772e,
  hedgeLight: 0xb0c222,
  hedgeDark: 0x7e9118,
  benchTop: 0xebb594,
  benchLegs: 0x7f4c54,
  planterBox: 0xc9694c,
  planterGrass: 0x93a81e,
  flowerPink: 0xff5488,
  bollardDark: 0x452940,
  bicingRed: 0xeb423a,
  bicingPost: 0xc46b54,
  kioskGreen: 0x366052,
  kioskGreenRoof: 0x4d7e68,
  kioskGlow: 0xffcc59,
  buildingOchre: 0xf5a656,
  buildingTrim: 0xffca7a,
  buildingShadow: 0xa85545,
  buildingWindow: 0x351e33,

  // Sunset lighting: warm golden-tangerine sun from upper-left + rich luminous violet shadow fill
  sunColor: 0xffdfb8,
  sunIntensity: 2.15,
  hemiSkyColor: 0xffc499,
  hemiGroundColor: 0x6c2e64,
  hemiIntensity: 1.05,
  ambientColor: 0x78336c,
  ambientIntensity: 0.55,
  backgroundHex: 0x4d253d,
} as const

export const ENGINE_DEFAULTS = {
  /** Base pixel-art internal render resolution (9:16 vertical, approved at 432x768) */
  renderWidth: 432,
  renderHeight: 768,
  /** Aspect ratio 9:16 */
  aspect: 9 / 16,
  /** Playable grid columns (col -5..+5) */
  playableColumns: 11,
  /**
   * World units horizontally visible in the orthographic frustum.
   * Calibrated so Sudorín is ~6% of frame height, Taxi is ~16% of frame width,
   * and the full upper crossing + taxi below "028 m" fit cleanly in 9:16.
   */
  frustumWidth: 13.6,
  /**
   * Orthographic camera direction:
   * azimuth ~14.8 deg (camera offset +X) and elevation ~44.5 deg (camera offset +Y/+Z)
   * produces ~10.4 deg downward-right street tilt with strictly vertical uprights.
   */
  cameraAzimuthDeg: 14.8,
  cameraElevationDeg: 44.5,
  cameraDistance: 50,
} as const
