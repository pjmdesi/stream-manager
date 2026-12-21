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
// Every family of a theme is built this way. Text and the accent were lists
// of eleven shades until 2026-12-16, which meant eleven decisions each to
// recolor them. The three colors Slate has for them were fitted to those
// lists: close, not exact (see _color-catalog.md). Text's darkest color is a
// neutral one, so the dark end takes the hue of its middle color.
import { srgbToLinear, linearToSrgb, linearToOklab, oklabToLinear } from './oklab'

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

// The OKLab math itself is in oklab.ts, which the color picker and the
// thumbnail editor's gradients use too.
const toLinear = (c: number): number => srgbToLinear(c / 255)
const fromLinear = (c: number): number => Math.round(Math.min(1, Math.max(0, linearToSrgb(c))) * 255)

function toLch(hex: string): Lch {
  const n = parseInt(hex.slice(1), 16)
  const lab = [0, 0, 0]
  linearToOklab(toLinear((n >> 16) & 255), toLinear((n >> 8) & 255), toLinear(n & 255), lab)
  return [lab[0], Math.hypot(lab[1], lab[2]), Math.atan2(lab[2], lab[1])]
}

/** Red, green and blue as linear light. A value outside 0 to 1 means the
 *  color cannot be shown on a screen. */
function toLinearRgb([L, C, h]: Lch): [number, number, number] {
  const rgb: [number, number, number] = [0, 0, 0]
  oklabToLinear(L, C * Math.cos(h), C * Math.sin(h), rgb)
  return rgb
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

/** Whether a color is a light one: its OKLCH lightness is in the upper
 *  half. Asked of the page's color, it says whether the theme is light
 *  (`--page-light`, themeVariables.ts). */
export function isLightColor(hex: string): boolean {
  if (!HEX.test(hex)) throw new Error(`a color must be a six-digit hex value, got ${hex}`)
  return toLch(hex)[0] >= 0.5
}

/** How light a color is, 0 to 1 (its OKLCH lightness). */
export function lightnessOf(hex: string): number {
  if (!HEX.test(hex)) throw new Error(`a color must be a six-digit hex value, got ${hex}`)
  return toLch(hex)[0]
}

/** A color made lighter or darker: the same hue at another lightness, 0 to
 *  1. It keeps its colorfulness where a screen can show that, and gives up
 *  as much as it has to where not, as a ramp's shades do. */
export function atLightness(hex: string, lightness: number): string {
  if (!HEX.test(hex)) throw new Error(`a color must be a six-digit hex value, got ${hex}`)
  const [, C, h] = toLch(hex)
  return toHex([Math.min(1, Math.max(0, lightness)), C, h])
}

/** Whether a ramp runs from dark to light: its shade 50 is darker than its
 *  shade 950. That is how a light theme writes its ramps (APP-14,
 *  2026-12-17): every shade then keeps its job, since what was a light text
 *  on a dark page is a dark text on a light one, and the hundreds of color
 *  classes with a shade in their name need no second set. Whatever works a
 *  shade out by counting steps toward "lighter" or "darker" asks this. */
export function runsDarkToLight(handles: RampHandles): boolean {
  return toLch(handles.from)[0] < toLch(handles.to)[0]
}

/** The shade a status dot takes: the one beside the ramp's main color on
 *  its light side, which is 400 in a ramp from light to dark and 600 in one
 *  from dark to light. A dot is a few pixels that have to be told by their
 *  color, so it wants the brightest shade that is still the color; shade
 *  400 of a light theme is the dark one that reads as text (a green dot in
 *  it looked black, 2026-12-18). Classes read it as `bg-success-dot`. */
export const dotShade = (darkToLight: boolean): string => (darkToLight ? '600' : '400')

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
 *  own lightness (a white tag has no lighter shades, a black one no darker).
 *  `darkToLight` is the direction of the theme's ramps (runsDarkToLight). */
export function tagRamp(color: string, darkToLight = false): Record<string, string> {
  if (!HEX.test(color)) throw new Error(`a tag color must be a six-digit hex value, got ${color}`)
  const [L, C, h] = toLch(color)
  const lightest = toHex([Math.max(TAG_LIGHTEST.lightness, L), C * TAG_LIGHTEST.chroma, h])
  const darkest = toHex([Math.min(TAG_DARKEST.lightness, L), C * TAG_DARKEST.chroma, h])
  // In a theme whose ramps run from dark to light, a tag's shades do too.
  return generateRamp(darkToLight ? { from: darkest, mid: color, to: lightest } : { from: lightest, mid: color, to: darkest })
}
