// The color math of the cube color picker (APP-70).
//
// The picker shows a color space as a cube: its three dimensions are the
// cube's three edges. One face is visible at a time. It is a cut through the
// cube at the current value of the hidden dimension (the depth), so every
// color of the space can be reached: two dimensions by pointing at the face,
// the third by moving the cut.
//
// A face is CUBE_SIZE pixels wide and high. Pixel 0 is a dimension's lowest
// value and the last pixel its highest, so in RGB a pixel is exactly one of
// the 256 values of a channel.
//
// In Lab and OKLCH part of the cube holds colors no screen can show. Those
// pixels stay empty, so a face of such a space is the outline of what can be
// shown at that depth. Their dimensions end where the colors of a screen
// (sRGB) end, so the shape reaches every wall of the cube somewhere.
//
// Pure TypeScript, no DOM: the picker component draws with it and `npm test`
// pins its answers.

export type CubeSpaceId = 'hsl' | 'hsv' | 'rgb' | 'lab' | 'oklch'
export type Vec3 = [number, number, number]

export interface CubeDim {
  label: string
  min: number
  max: number
  /** One step of the value bar, the arrow keys and the scroll wheel. */
  step: number
  /** Decimals a value is shown with. */
  decimals: number
}

/** One edge of the view: which dimension runs along it, and whether its
 *  values rise in the edge's own direction (to the right, upward, into the
 *  screen). A cube seen from behind shows a dimension falling. */
export interface CubeAxis { dim: 0 | 1 | 2; rising: boolean }
export interface CubeView { across: CubeAxis; up: CubeAxis; depth: CubeAxis }
export type CubeTurn = 'left' | 'right' | 'up' | 'down'

export interface CubeSpace {
  id: CubeSpaceId
  label: string
  dims: [CubeDim, CubeDim, CubeDim]
  /** The view a space opens in. */
  view: CubeView
  /** Part of the cube cannot be shown on a screen. */
  bounded: boolean
}

export const CUBE_SIZE = 256

const dim = (label: string, min: number, max: number, step: number, decimals: number): CubeDim => ({ label, min, max, step, decimals })
const view = (across: 0 | 1 | 2, up: 0 | 1 | 2, depth: 0 | 1 | 2): CubeView => ({
  across: { dim: across, rising: true }, up: { dim: up, rising: true }, depth: { dim: depth, rising: true },
})

// Where the colors of a screen end in Lab and OKLCH, rounded outward. The
// tests measure the real ends and fail if these drift from them.
const LAB_A: [number, number] = [-80, 94]
const LAB_B: [number, number] = [-113, 94]
const OKLCH_C_MAX = 0.323

export const CUBE_SPACES: Record<CubeSpaceId, CubeSpace> = {
  hsl: {
    id: 'hsl', label: 'HSL', bounded: false, view: view(1, 2, 0),
    dims: [dim('Hue', 0, 360, 1, 1), dim('Saturation', 0, 100, 1, 1), dim('Lightness', 0, 100, 1, 1)],
  },
  hsv: {
    id: 'hsv', label: 'HSV', bounded: false, view: view(1, 2, 0),
    dims: [dim('Hue', 0, 360, 1, 1), dim('Saturation', 0, 100, 1, 1), dim('Value', 0, 100, 1, 1)],
  },
  rgb: {
    id: 'rgb', label: 'RGB', bounded: false, view: view(0, 1, 2),
    dims: [dim('Red', 0, 255, 1, 0), dim('Green', 0, 255, 1, 0), dim('Blue', 0, 255, 1, 0)],
  },
  lab: {
    id: 'lab', label: 'Lab', bounded: true, view: view(1, 2, 0),
    dims: [dim('Lightness', 0, 100, 1, 1), dim('a (green to red)', LAB_A[0], LAB_A[1], 1, 1), dim('b (blue to yellow)', LAB_B[0], LAB_B[1], 1, 1)],
  },
  oklch: {
    id: 'oklch', label: 'OKLCH', bounded: true, view: view(1, 0, 2),
    dims: [dim('Lightness', 0, 1, 0.01, 3), dim('Chroma', 0, OKLCH_C_MAX, 0.005, 3), dim('Hue', 0, 360, 1, 1)],
  },
}

export const CUBE_SPACE_IDS: CubeSpaceId[] = ['hsl', 'hsv', 'rgb', 'lab', 'oklch']

// --- sRGB and its linear light ---------------------------------------------

const decode = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const encode = (v: number): number => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)

// A color can be shown when each channel rounds to one of the 256 values
// without being cut off: half a value of room at each end.
const LOW = -(0.5 / 255) / 12.92
const HIGH = decode(255.5 / 255)

export type Mat3 = [number, number, number, number, number, number, number, number, number]

const mul = (a: Mat3, b: Mat3): Mat3 => [
  a[0] * b[0] + a[1] * b[3] + a[2] * b[6], a[0] * b[1] + a[1] * b[4] + a[2] * b[7], a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
  a[3] * b[0] + a[4] * b[3] + a[5] * b[6], a[3] * b[1] + a[4] * b[4] + a[5] * b[7], a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
  a[6] * b[0] + a[7] * b[3] + a[8] * b[6], a[6] * b[1] + a[7] * b[4] + a[8] * b[7], a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
]

function invert(m: Mat3): Mat3 {
  const [a, b, c, d, e, f, g, h, i] = m
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g
  const det = a * A + b * B + c * C
  return [
    A / det, -(b * i - c * h) / det, (b * f - c * e) / det,
    B / det, (a * i - c * g) / det, -(a * f - c * d) / det,
    C / det, -(a * h - b * g) / det, (a * e - b * d) / det,
  ]
}

// --- Lab (CIELAB with the D50 white, as CSS lab() has it) -------------------

// Linear sRGB to XYZ under D65, then the Bradford adaptation to D50 (both
// from CSS Color 4). The way back is worked out from these two, so the two
// directions cannot disagree.
const RGB_TO_XYZ_D65: Mat3 = [
  0.41239079926595934, 0.357584339383878, 0.1804807884018343,
  0.21263900587151027, 0.715168678767756, 0.07219231536073371,
  0.01933081871559182, 0.11919477979462598, 0.9505321522496607,
]
const D65_TO_D50: Mat3 = [
  1.0479297925449969, 0.022946870601609652, -0.05019226628920524,
  0.02962780877005599, 0.9904344267538799, -0.017073799063418826,
  -0.009243040646204504, 0.015055191490298152, 0.7518742814281371,
]
const RGB_TO_XYZ: Mat3 = mul(D65_TO_D50, RGB_TO_XYZ_D65)
const XYZ_TO_RGB: Mat3 = invert(RGB_TO_XYZ)
// The white is what the matrix makes of white, so a gray is exactly a = b = 0.
const WHITE: Vec3 = [
  RGB_TO_XYZ[0] + RGB_TO_XYZ[1] + RGB_TO_XYZ[2],
  RGB_TO_XYZ[3] + RGB_TO_XYZ[4] + RGB_TO_XYZ[5],
  RGB_TO_XYZ[6] + RGB_TO_XYZ[7] + RGB_TO_XYZ[8],
]
const LAB_E = 216 / 24389
const LAB_K = 24389 / 27
const labF = (t: number): number => (t > LAB_E ? Math.cbrt(t) : (LAB_K * t + 16) / 116)
const labFInv = (f: number): number => (f ** 3 > LAB_E ? f ** 3 : (116 * f - 16) / LAB_K)

// --- The conversions --------------------------------------------------------

// Scratch for the per-pixel loops, so drawing a face allocates nothing.
const lin: Vec3 = [0, 0, 0]

function labToLinear(L: number, a: number, b: number): void {
  const fy = (L + 16) / 116
  const x = labFInv(fy + a / 500) * WHITE[0], y = labFInv(fy) * WHITE[1], z = labFInv(fy - b / 200) * WHITE[2]
  lin[0] = XYZ_TO_RGB[0] * x + XYZ_TO_RGB[1] * y + XYZ_TO_RGB[2] * z
  lin[1] = XYZ_TO_RGB[3] * x + XYZ_TO_RGB[4] * y + XYZ_TO_RGB[5] * z
  lin[2] = XYZ_TO_RGB[6] * x + XYZ_TO_RGB[7] * y + XYZ_TO_RGB[8] * z
}

// OKLab, with the numbers src/shared/themeRamp.ts uses for the theme ramps.
function oklchToLinear(L: number, C: number, hueDeg: number): void {
  const h = (hueDeg * Math.PI) / 180
  const A = C * Math.cos(h), B = C * Math.sin(h)
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3
  lin[0] = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s
  lin[1] = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s
  lin[2] = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
}

function hueToRgb(h: number, out: number[]): void {
  // The fully saturated color of a hue, 0 to 1 per channel.
  const x = (((h % 360) + 360) % 360) / 60
  out[0] = Math.min(1, Math.max(0, Math.abs(x - 3) - 1))
  out[1] = Math.min(1, Math.max(0, 2 - Math.abs(x - 2)))
  out[2] = Math.min(1, Math.max(0, 2 - Math.abs(x - 4)))
}

/**
 * A position in a space as sRGB, 0 to 1 per channel, written to `out`.
 * Returns whether a screen can show it; when it cannot, `out` holds the
 * color with its channels cut off at their ends.
 */
export function cubeToSrgb(space: CubeSpaceId, v0: number, v1: number, v2: number, out: number[]): boolean {
  switch (space) {
    case 'rgb':
      out[0] = v0 / 255; out[1] = v1 / 255; out[2] = v2 / 255
      return true
    case 'hsl': {
      const s = v1 / 100, l = v2 / 100
      const c = (1 - Math.abs(2 * l - 1)) * s, m = l - c / 2
      hueToRgb(v0, out)
      out[0] = out[0] * c + m; out[1] = out[1] * c + m; out[2] = out[2] * c + m
      return true
    }
    case 'hsv': {
      const s = v1 / 100, v = v2 / 100
      hueToRgb(v0, out)
      out[0] = v * (1 - s + s * out[0]); out[1] = v * (1 - s + s * out[1]); out[2] = v * (1 - s + s * out[2])
      return true
    }
    case 'lab': labToLinear(v0, v1, v2); break
    case 'oklch': oklchToLinear(v0, v1, v2); break
  }
  const shown = lin[0] >= LOW && lin[0] <= HIGH && lin[1] >= LOW && lin[1] <= HIGH && lin[2] >= LOW && lin[2] <= HIGH
  out[0] = encode(Math.min(1, Math.max(0, lin[0])))
  out[1] = encode(Math.min(1, Math.max(0, lin[1])))
  out[2] = encode(Math.min(1, Math.max(0, lin[2])))
  return shown
}

/**
 * An sRGB color (0 to 1 per channel) as a position in a space. Where the
 * color leaves a dimension open (a gray has no hue, black no saturation),
 * that dimension is taken from `keep`, the position the picker was at, so
 * the marker does not jump.
 */
export function cubeFromSrgb(space: CubeSpaceId, r: number, g: number, b: number, keep?: Vec3): Vec3 {
  const dims = CUBE_SPACES[space].dims
  const fit = (v: Vec3): Vec3 => [
    Math.min(dims[0].max, Math.max(dims[0].min, v[0])),
    Math.min(dims[1].max, Math.max(dims[1].min, v[1])),
    Math.min(dims[2].max, Math.max(dims[2].min, v[2])),
  ]
  if (space === 'rgb') return fit([r * 255, g * 255, b * 255])
  if (space === 'hsl' || space === 'hsv') {
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
    let h = keep ? keep[0] : 0
    if (d > 1e-9) {
      h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
      h = ((h * 60) + 360) % 360
      // A hue kept at the far end of the circle stays there: 360 and 0 are
      // the same color at the two ends of the dimension.
      if (h === 0 && keep && keep[0] === 360) h = 360
    }
    if (space === 'hsv') {
      const s = max <= 1e-9 ? (keep ? keep[1] : 0) : (d / max) * 100
      return fit([h, s, max * 100])
    }
    const l = (max + min) / 2
    const open = l <= 1e-9 || l >= 1 - 1e-9
    const s = open ? (keep ? keep[1] : 0) : (d / (1 - Math.abs(2 * l - 1))) * 100
    return fit([h, s, l * 100])
  }
  const lr = decode(r), lg = decode(g), lb = decode(b)
  if (space === 'lab') {
    const fx = labF((RGB_TO_XYZ[0] * lr + RGB_TO_XYZ[1] * lg + RGB_TO_XYZ[2] * lb) / WHITE[0])
    const fy = labF((RGB_TO_XYZ[3] * lr + RGB_TO_XYZ[4] * lg + RGB_TO_XYZ[5] * lb) / WHITE[1])
    const fz = labF((RGB_TO_XYZ[6] * lr + RGB_TO_XYZ[7] * lg + RGB_TO_XYZ[8] * lb) / WHITE[2])
    return fit([116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)])
  }
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  const C = Math.hypot(A, B)
  const hue = C < 1e-4 ? (keep ? keep[2] : 0) : ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360
  return fit([L, C < 1e-4 ? 0 : C, hue])
}

const HEX = /^#[0-9a-f]{6}$/i

/** `#rrggbb` as sRGB, 0 to 1 per channel; null when it is not such a value. */
export function hexToSrgb(hex: string): Vec3 | null {
  if (!HEX.test(hex)) return null
  const n = parseInt(hex.slice(1), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

const byte = (c: number): number => Math.round(Math.min(1, Math.max(0, c)) * 255)

export function srgbToHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map(c => byte(c).toString(16).padStart(2, '0')).join('')
}

// --- Views and turns --------------------------------------------------------

const flip = (axis: CubeAxis): CubeAxis => ({ dim: axis.dim, rising: !axis.rising })

/**
 * The view after the cube is turned by a quarter. Turning it left moves the
 * visible face off to the left and brings the cube's right side to the
 * front, and so on for the other three. These are real turns of a real
 * cube: the side that arrives carries the depth dimension along its edge,
 * and the dimension that left the face now runs into the screen. Turning
 * twice the same way shows the first face from behind, mirrored.
 */
export function turnView(v: CubeView, turn: CubeTurn): CubeView {
  switch (turn) {
    case 'left': return { across: v.depth, up: v.up, depth: flip(v.across) }
    case 'right': return { across: flip(v.depth), up: v.up, depth: v.across }
    case 'up': return { across: v.across, up: flip(v.depth), depth: v.up }
    case 'down': return { across: v.across, up: v.depth, depth: flip(v.up) }
  }
}

/**
 * A view as a matrix. Its three rows say how far a step along each
 * dimension moves a point to the right, upward and into the screen.
 */
export function viewMatrix(v: CubeView): Mat3 {
  const m: Mat3 = [0, 0, 0, 0, 0, 0, 0, 0, 0]
  m[v.across.dim] = v.across.rising ? 1 : -1
  m[3 + v.up.dim] = v.up.rising ? 1 : -1
  m[6 + v.depth.dim] = v.depth.rising ? 1 : -1
  return m
}

/**
 * The view part of the way through a turn, as a matrix like viewMatrix's.
 * `angle` runs from 0 to a quarter turn (in radians), where the matrix is
 * that of the turned view. `tilt` tips the whole thing toward the viewer
 * across the turn's own axis (seen a little from above in a turn to the
 * side, a little from the right in a turn up or down), so a turn drawn
 * without perspective still reads as a solid turning.
 */
export function turnMatrix(v: CubeView, turn: CubeTurn, angle: number, tilt: number): Mat3 {
  const sideways = turn === 'left' || turn === 'right'
  const a = turn === 'left' || turn === 'up' ? angle : -angle
  const c = Math.cos(a), s = Math.sin(a), tc = Math.cos(tilt), ts = Math.sin(tilt)
  const spin: Mat3 = sideways ? [c, 0, s, 0, 1, 0, -s, 0, c] : [1, 0, 0, 0, c, -s, 0, s, c]
  const tip: Mat3 = sideways ? [1, 0, 0, 0, tc, ts, 0, -ts, tc] : [tc, 0, ts, 0, 1, 0, -ts, 0, tc]
  return mul(tip, mul(spin, viewMatrix(v)))
}

/**
 * A view tipped out of the flat, as a matrix like viewMatrix's: by `yaw` as
 * if seen from the right (what lies deeper moves to the right) and by
 * `pitch` as if seen from above (what lies deeper moves up), in radians.
 * Negative angles tip the other way.
 */
export function tipMatrix(v: CubeView, yaw: number, pitch: number): Mat3 {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch)
  return mul([1, 0, 0, 0, cp, sp, 0, -sp, cp], mul([cy, 0, sy, 0, 1, 0, -sy, 0, cy], viewMatrix(v)))
}

export function viewKey(v: CubeView): string {
  const part = (a: CubeAxis): string => `${a.dim}${a.rising ? '+' : '-'}`
  return part(v.across) + part(v.up) + part(v.depth)
}

// Pixel `i` of `last + 1` along an edge, as a value. Multiplied before it is
// divided, so a whole value (an RGB channel) comes out whole.
const along = (d: CubeDim, rising: boolean, i: number, last: number): number => d.min + ((rising ? i : last - i) * (d.max - d.min)) / last
const share = (d: CubeDim, rising: boolean, value: number): number => {
  const t = (value - d.min) / (d.max - d.min)
  return rising ? t : 1 - t
}

/** Where a value sits along its dimension, in pixels of a face: 0 at the
 *  dimension's lowest value, the last pixel at its highest. */
export function dimPixel(space: CubeSpaceId, dimIndex: 0 | 1 | 2, value: number, size = CUBE_SIZE): number {
  return share(CUBE_SPACES[space].dims[dimIndex], true, value) * (size - 1)
}

/** The position a pixel of the face stands for, at a depth. Pixel 0, 0 is
 *  the face's top left corner. */
export function sliceValues(space: CubeSpaceId, v: CubeView, px: number, py: number, depth: number, size = CUBE_SIZE): Vec3 {
  const dims = CUBE_SPACES[space].dims
  const out: Vec3 = [0, 0, 0]
  out[v.across.dim] = along(dims[v.across.dim], v.across.rising, px, size - 1)
  out[v.up.dim] = along(dims[v.up.dim], v.up.rising, size - 1 - py, size - 1)
  out[v.depth.dim] = depth
  return out
}

/** Where a position sits on the face, in pixels (not rounded). */
export function slicePosition(space: CubeSpaceId, v: CubeView, values: Vec3, size = CUBE_SIZE): { x: number; y: number } {
  const dims = CUBE_SPACES[space].dims
  return {
    x: share(dims[v.across.dim], v.across.rising, values[v.across.dim]) * (size - 1),
    y: (1 - share(dims[v.up.dim], v.up.rising, values[v.up.dim])) * (size - 1),
  }
}

// --- Drawing a face ---------------------------------------------------------

export interface CubeSlice {
  /** RGBA, four bytes a pixel, rows from the top. A pixel that cannot be
   *  shown has an alpha of 0. */
  pixels: Uint8ClampedArray
  size: number
  /** How many pixels can be shown. */
  count: number
}

/** The face of a view at a depth: every pixel's color. */
export function renderSlice(space: CubeSpaceId, v: CubeView, depth: number, size = CUBE_SIZE): CubeSlice {
  const dims = CUBE_SPACES[space].dims
  const pixels = new Uint8ClampedArray(size * size * 4)
  const pos: Vec3 = [0, 0, 0]
  const rgb = [0, 0, 0]
  const acrossDim = dims[v.across.dim], upDim = dims[v.up.dim]
  pos[v.depth.dim] = depth
  let count = 0
  for (let py = 0, i = 0; py < size; py++) {
    pos[v.up.dim] = along(upDim, v.up.rising, size - 1 - py, size - 1)
    for (let px = 0; px < size; px++, i += 4) {
      pos[v.across.dim] = along(acrossDim, v.across.rising, px, size - 1)
      if (!cubeToSrgb(space, pos[0], pos[1], pos[2], rgb)) continue
      pixels[i] = Math.round(rgb[0] * 255)
      pixels[i + 1] = Math.round(rgb[1] * 255)
      pixels[i + 2] = Math.round(rgb[2] * 255)
      pixels[i + 3] = 255
      count++
    }
  }
  return { pixels, size, count }
}

/** The pixel that can be shown and lies nearest to a point of the face;
 *  null when the face is empty. */
export function nearestShown(slice: CubeSlice, x: number, y: number): { px: number; py: number } | null {
  const { pixels, size } = slice
  if (slice.count === 0) return null
  const cx = Math.min(size - 1, Math.max(0, Math.round(x))), cy = Math.min(size - 1, Math.max(0, Math.round(y)))
  if (pixels[(cy * size + cx) * 4 + 3] !== 0) return { px: cx, py: cy }
  let best = Infinity, bx = 0, by = 0
  for (let py = 0; py < size; py++) {
    const dy = (py - y) * (py - y)
    if (dy >= best) continue
    for (let px = 0, i = py * size * 4 + 3; px < size; px++, i += 4) {
      if (pixels[i] === 0) continue
      const d = dy + (px - x) * (px - x)
      if (d < best) { best = d; bx = px; by = py }
    }
  }
  return { px: bx, py: by }
}

export interface CubePick {
  /** The position of the color that is picked. */
  values: Vec3
  hex: string
  /** Its pixel on the face. */
  px: number
  py: number
}

/**
 * The color the picker has for a position it was asked for. In a space
 * where every position can be shown, that is the position itself. In Lab
 * and OKLCH a position outside the shape gives the nearest color of the
 * face that can be shown; the position asked for is kept by the caller, so
 * the color comes back when the shape grows again. Null when nothing of
 * the face can be shown.
 */
export function resolvePick(space: CubeSpaceId, v: CubeView, want: Vec3, slice: CubeSlice): CubePick | null {
  const { size, pixels } = slice
  const at = slicePosition(space, v, want, size)
  const rgb = [0, 0, 0]
  const exact = cubeToSrgb(space, want[0], want[1], want[2], rgb)
  const cx = Math.min(size - 1, Math.max(0, Math.round(at.x))), cy = Math.min(size - 1, Math.max(0, Math.round(at.y)))
  if (exact) return { values: [want[0], want[1], want[2]], hex: srgbToHex(rgb[0], rgb[1], rgb[2]), px: cx, py: cy }
  const near = nearestShown(slice, at.x, at.y)
  if (!near) return null
  const i = (near.py * size + near.px) * 4
  return {
    values: sliceValues(space, v, near.px, near.py, want[v.depth.dim], size),
    hex: srgbToHex(pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255),
    px: near.px,
    py: near.py,
  }
}
