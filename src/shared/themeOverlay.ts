// The overlay: one color that draws every line, and the hover tint (APP-14).
//
// A theme gives one overlay color (a light one on a dark theme, a dark one
// on a light theme; it names it as a shade of a ramp, which the callers of
// this file turn into the color) and two numbers:
// - line: an intensity from 0 to 1,
// - hover: an offset from -1 to 1. Above 0 it lightens what is under the
//   pointer, below 0 it darkens it, and its size is how much.
// From those the app works out a soft, a normal and a strong line, and the
// hover tint, which is drawn as a layer on top of whatever is under the
// pointer (`hover-layer` in index.css).
//
// An intensity is not an opacity. The opacity is its square, which gives the
// low end, where every value in use sits, room to be set finely (0.32 is an
// opacity of about 10%). The soft and strong steps follow the normal one on
// a curve fitted to two sets tuned by hand (2026-12-12: 5, 10 and 20 percent,
// and 12, 20 and 30 percent), so the steps close up as they get stronger,
// the way they did when each was set by eye.
//
// The faint fills use the same curve, from another place: Fill is one of
// the theme's surfaces, a see-through color with its own opacity, and its
// fainter and stronger steps follow that opacity (fillSteps).
//
// tailwind.config.js uses this at build time and the theme editor uses it
// while a value is being changed, so both always agree.

export interface Overlay {
  /** The color of lines, a six-digit hex value. */
  color: string
  line: number
  hover: number
}

/** A color and its opacity. */
export interface OverlayColor {
  color: string
  alpha: number
}

/** The names the app draws with, used as color classes (`border-line`,
 *  `border-line-soft`, `hover:bg-hover`). */
export const OVERLAY_NAMES = ['line-soft', 'line', 'line-strong', 'hover'] as const
export type OverlayName = (typeof OVERLAY_NAMES)[number]

/** The steps that follow the Fill surface (`bg-fill-soft`, `bg-fill-strong`). */
export const FILL_STEP_NAMES = ['fill-soft', 'fill-strong'] as const
export type FillStepName = (typeof FILL_STEP_NAMES)[number]

const SOFT = 1.31
const STRONG = 0.72
const HEX = /^#[0-9a-f]{6}$/i

/** The opacity an intensity, or the size of a hover offset, stands for. */
export function opacityOf(intensity: number): number {
  const i = Math.min(1, Math.abs(intensity))
  return i * i
}

const round = (n: number): number => Math.round(n * 1000) / 1000

/** Every step of the overlay, from a theme's one color and two numbers. */
export function overlayColors(overlay: Overlay): Record<OverlayName, OverlayColor> {
  if (!HEX.test(overlay.color)) throw new Error(`the overlay color must be a six-digit hex value, got ${overlay.color}`)
  if (typeof overlay.line !== 'number' || !(overlay.line >= 0 && overlay.line <= 1)) throw new Error(`the overlay's line intensity must be a number from 0 to 1, got ${overlay.line}`)
  if (typeof overlay.hover !== 'number' || !(overlay.hover >= -1 && overlay.hover <= 1)) throw new Error(`the overlay's hover offset must be a number from -1 to 1, got ${overlay.hover}`)

  const color = overlay.color.toLowerCase()
  const line = opacityOf(overlay.line)
  return {
    'line-soft': { color, alpha: round(line ** SOFT) },
    line: { color, alpha: round(line) },
    'line-strong': { color, alpha: round(line ** STRONG) },
    // The hover tint lightens or darkens, whatever the overlay color is.
    hover: { color: overlay.hover >= 0 ? '#ffffff' : '#000000', alpha: round(opacityOf(overlay.hover)) },
  }
}

/** The fainter and the stronger fill, from the Fill surface's color and
 *  opacity. */
export function fillSteps(fill: OverlayColor): Record<FillStepName, OverlayColor> {
  if (!HEX.test(fill.color)) throw new Error(`the fill color must be a six-digit hex value, got ${fill.color}`)
  if (typeof fill.alpha !== 'number' || !(fill.alpha >= 0 && fill.alpha <= 1)) throw new Error(`the fill's opacity must be a number from 0 to 1, got ${fill.alpha}`)
  const color = fill.color.toLowerCase()
  return {
    'fill-soft': { color, alpha: round(fill.alpha ** SOFT) },
    'fill-strong': { color, alpha: round(fill.alpha ** STRONG) },
  }
}
