// The overlay: the lines and the hover tint (APP-14).
//
// A theme gives each of the two a color, named as one shade of a ramp, and
// a number:
// - line: the color and the opacity of every border and divider,
// - hover: the tint drawn as a layer on top of whatever is under the pointer
//   (`hover-layer` in index.css). A light shade lightens what is under it, a
//   dark shade darkens it.
// This file works out the opacities; the colors are the ramp shades the
// theme names, which the callers of this file write as variables.
//
// Steps are shares (2026-12-13). The line's number is the opacity of the
// standard border. A quiet border has half of it and an emphasized one
// twice as much, and none goes past full: at 0.1 they are 5, 10 and 20
// percent. The number may go past 1 ("overdrive", up to LINE_MAX): the
// standard border is full from 1 on, and the quiet one keeps rising until
// it is full as well, at 2. The Fill surface's fainter and stronger steps
// follow its opacity the same way. (Until that date the steps sat on a
// curve, which brought them together as the value rose, and the line's
// number was an intensity whose square was the opacity.)
//
// The hover's number is still an intensity: its opacity is the square
// (0.32 is about 10 percent), which gives the low end room to be set
// finely. It has no steps.
//
// The fainter steps of Card, Field and Well are shares too
// (themeSurfaces.ts).
//
// tailwind.config.js uses this at build time and the theme editor uses it
// while a value is being changed, so both always agree.

/** The names the app draws with, used as color classes (`border-line`,
 *  `border-line-soft`, `hover:bg-hover`). */
export const OVERLAY_NAMES = ['line-soft', 'line', 'line-strong', 'hover'] as const
export type OverlayName = (typeof OVERLAY_NAMES)[number]

/** The steps that follow the Fill surface (`bg-fill-soft`, `bg-fill-strong`). */
export const FILL_STEP_NAMES = ['fill-soft', 'fill-strong'] as const
export type FillStepName = (typeof FILL_STEP_NAMES)[number]

/** The share of the number each step has. */
const SOFT = 0.5
const STRONG = 2

/** How far the line's number and the Fill surface's opacity can go: at
 *  this value the faintest step is full too. */
export const LINE_MAX = 1 / SOFT
export const FILL_MAX = 1 / SOFT

/** The opacity a hover intensity stands for. */
export function opacityOf(intensity: number): number {
  const i = Math.min(1, Math.abs(intensity))
  return i * i
}

const round = (n: number): number => Math.round(n * 1000) / 1000
/** A step: its share of the number, and never more than full. */
const step = (share: number, amount: number): number => round(Math.min(1, share * amount))
const within = (n: unknown, max: number): n is number => typeof n === 'number' && n >= 0 && n <= max

/** The opacity of every step of the overlay, from the line's opacity and
 *  the hover's intensity. */
export function overlayOpacities({ line, hover }: { line: number; hover: number }): Record<OverlayName, number> {
  if (!within(line, LINE_MAX)) throw new Error(`the line's opacity must be a number from 0 to ${LINE_MAX}, got ${String(line)}`)
  if (!within(hover, 1)) throw new Error(`the hover's intensity must be a number from 0 to 1, got ${String(hover)}`)
  return {
    'line-soft': step(SOFT, line),
    line: step(1, line),
    'line-strong': step(STRONG, line),
    hover: round(opacityOf(hover)),
  }
}

/** The opacity of the fainter and of the stronger fill, from the Fill
 *  surface's own opacity. */
export function fillOpacities(alpha: number): Record<FillStepName, number> {
  if (!within(alpha, FILL_MAX)) throw new Error(`the fill's opacity must be a number from 0 to ${FILL_MAX}, got ${String(alpha)}`)
  return {
    'fill-soft': step(SOFT, alpha),
    'fill-strong': step(STRONG, alpha),
  }
}
