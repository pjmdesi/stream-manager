// Color ramps built from three chosen colors (APP-14).
//
// A theme writes a color ramp as its lightest shade, its middle shade and its
// darkest shade. The eleven shades a ramp has (50 to 950) are worked out from
// those three, so the shades of a ramp always belong together and a new ramp
// takes three decisions in place of eleven.
//
// The shades are placed in OKLCH, a color space in which equal steps look
// equal. Shade 50 is the first color, 500 the middle one, 950 the last, each
// exactly as given. The shades in between sit at fixed positions on the way
// from one anchor to the next. Those positions are the average of where
// hand-tuned ramps of this kind put their shades (measured 2026-12-12 on the
// fourteen color ramps the app used until then, which this formula rebuilds
// to within what an eye can tell apart, on average).
//
// tailwind.config.js uses this at build time and the theme editor uses it
// while a color is being changed, so both always agree.
//
// A tag color is built from ONE color (tagRamp, at the end of this file):
// its middle shade. Its lightest and darkest shade are worked out from that
// one, so a tag can never be given a ramp that swings between colors.
//
// The gray ramp is not built this way. It is the text ramp, its steps are
// uneven on purpose, and a theme lists its shades one by one.

export const RAMP_STOPS = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'] as const

export interface RampHandles {
  /** The lightest shade, 50. */
  from: string
  /** The middle shade, 500. The ramp is at its most colorful around here. */
  mid: string
  /** The darkest shade, 950. */
  to: string
}

const MID = 5

// How far each shade sits between its two anchors (50 and 500 for the first
// six, 500 and 950 for the rest): lightness, then colorfulness.
const LIGHTNESS = [0, 0.092, 0.244, 0.461, 0.723, 1, 0.211, 0.417, 0.587, 0.717, 1]
const CHROMA = [0, 0.167, 0.416, 0.698, 0.915, 1, 0.03, 0.214, 0.474, 0.697, 1]

/** Where each shade sits along the whole ramp, 0 at the lightest and 1 at
 *  the darkest, with the middle color at one half. For drawing a ramp. */
export const RAMP_POSITIONS: number[] = LIGHTNESS.map((t, i) => (i <= MID ? t / 2 : 0.5 + t / 2))

const HEX = /^#[0-9a-f]{6}$/i

export function isRampHandles(value: unknown): value is RampHandles {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  return typeof v.from === 'string' && typeof v.mid === 'string' && typeof v.to === 'string'
}

type Lch = [lightness: number, chroma: number, hue: number]

const toLinear = (c: number): number => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
const fromLinear = (c: number): number => {
  const v = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055
  return Math.round(Math.min(1, Math.max(0, v)) * 255)
}

function toLch(hex: string): Lch {
  const n = parseInt(hex.slice(1), 16)
  const r = toLinear((n >> 16) & 255), g = toLinear((n >> 8) & 255), b = toLinear(n & 255)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return [L, Math.hypot(A, B), Math.atan2(B, A)]
}

/** Red, green and blue as linear light. A value outside 0 to 1 means the
 *  color cannot be shown on a screen. */
function toLinearRgb([L, C, h]: Lch): [number, number, number] {
  const A = C * Math.cos(h), B = C * Math.sin(h)
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}

function toHex(color: Lch): string {
  const fits = (c: Lch): boolean => toLinearRgb(c).every(v => v >= -0.0005 && v <= 1.0005)
  // A shade too colorful for a screen keeps its lightness and hue and gives
  // up colorfulness until it fits. Cutting the channels off instead would
  // shift its hue.
  let [L, C, h] = color
  if (!fits([L, C, h])) {
    let low = 0, high = C
    for (let i = 0; i < 20; i++) { const mid = (low + high) / 2; if (fits([L, mid, h])) low = mid; else high = mid }
    C = low
  }
  return '#' + toLinearRgb([L, C, h]).map(v => fromLinear(v).toString(16).padStart(2, '0')).join('')
}

/** The shorter way around the color wheel from one hue to another. */
function mixHue(a: number, b: number, t: number): number {
  let d = b - a
  if (d > Math.PI) d -= 2 * Math.PI
  if (d < -Math.PI) d += 2 * Math.PI
  return a + d * t
}

/** The eleven shades of a ramp, 50 to 950, from its three colors. */
export function generateRamp(handles: RampHandles): Record<string, string> {
  for (const key of ['from', 'mid', 'to'] as const) {
    if (!HEX.test(handles[key])) throw new Error(`a ramp's ${key} color must be a six-digit hex value, got ${handles[key]}`)
  }
  const anchors = [toLch(handles.from), toLch(handles.mid), toLch(handles.to)]
  // A color without color (white, black, a gray) has no hue of its own: it
  // borrows its neighbor's, so the ramp does not swing through other hues.
  const GRAY = 0.002
  if (anchors[1][1] < GRAY) anchors[1][2] = anchors[0][1] >= GRAY ? anchors[0][2] : anchors[2][2]
  if (anchors[0][1] < GRAY) anchors[0][2] = anchors[1][2]
  if (anchors[2][1] < GRAY) anchors[2][2] = anchors[1][2]

  const out: Record<string, string> = {}
  RAMP_STOPS.forEach((stop, i) => {
    if (i === 0) { out[stop] = handles.from.toLowerCase(); return }
    if (i === MID) { out[stop] = handles.mid.toLowerCase(); return }
    if (i === RAMP_STOPS.length - 1) { out[stop] = handles.to.toLowerCase(); return }
    const [a, b] = i < MID ? [anchors[0], anchors[1]] : [anchors[1], anchors[2]]
    out[stop] = toHex([
      a[0] + (b[0] - a[0]) * LIGHTNESS[i],
      a[1] + (b[1] - a[1]) * CHROMA[i],
      mixHue(a[2], b[2], LIGHTNESS[i]),
    ])
  })
  return out
}

// Where a tag color's two ends sit: the lightness of each, and how much of
// the middle color's colorfulness each keeps. Both ends keep its hue. Fitted
// 2026-12-12 to the eleven hue ramps the tag palette used until then: the
// shades the palette draws with land within about one visible step of where
// they were, on average.
const TAG_LIGHTEST = { lightness: 0.98, chroma: 0.04 }
const TAG_DARKEST = { lightness: 0.28, chroma: 0.5 }

/** The eleven shades of a tag color, from the one color a theme gives it.
 *  That color is shade 500, the one a color picker shows. A color lighter
 *  than the usual lightest shade, or darker than the usual darkest, has
 *  nowhere further to go on that side, so those shades stay at the color's
 *  own lightness (a white tag has no lighter shades, a black one no darker). */
export function tagRamp(color: string): Record<string, string> {
  if (!HEX.test(color)) throw new Error(`a tag color must be a six-digit hex value, got ${color}`)
  const [L, C, h] = toLch(color)
  return generateRamp({
    from: toHex([Math.max(TAG_LIGHTEST.lightness, L), C * TAG_LIGHTEST.chroma, h]),
    mid: color,
    to: toHex([Math.min(TAG_DARKEST.lightness, L), C * TAG_DARKEST.chroma, h]),
  })
}
