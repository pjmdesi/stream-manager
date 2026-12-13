// The overlay: the lines and the hover tint (APP-14).
//
// A theme gives each of the two a color, named as one shade of a ramp, and
// an intensity from 0 to 1:
// - line: the color and the strength of every border and divider,
// - hover: the tint drawn as a layer on top of whatever is under the pointer
//   (`hover-layer` in index.css). A light shade lightens what is under it, a
//   dark shade darkens it.
// From the line's intensity the app works out a soft, a normal and a strong
// line. This file works out the opacities; the colors are the ramp shades
// the theme names, which the callers of this file write as variables.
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
// fainter and stronger steps follow that opacity (fillOpacities).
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

const SOFT = 1.31
const STRONG = 0.72

/** The opacity an intensity stands for. */
export function opacityOf(intensity: number): number {
  const i = Math.min(1, Math.abs(intensity))
  return i * i
}

const round = (n: number): number => Math.round(n * 1000) / 1000
const inRange = (n: unknown): n is number => typeof n === 'number' && n >= 0 && n <= 1

/** The opacity of every step of the overlay, from the two intensities. */
export function overlayOpacities({ line, hover }: { line: number; hover: number }): Record<OverlayName, number> {
  if (!inRange(line)) throw new Error(`the line's intensity must be a number from 0 to 1, got ${String(line)}`)
  if (!inRange(hover)) throw new Error(`the hover's intensity must be a number from 0 to 1, got ${String(hover)}`)
  const normal = opacityOf(line)
  return {
    'line-soft': round(normal ** SOFT),
    line: round(normal),
    'line-strong': round(normal ** STRONG),
    hover: round(opacityOf(hover)),
  }
}

/** The opacity of the fainter and of the stronger fill, from the Fill
 *  surface's own opacity. */
export function fillOpacities(alpha: number): Record<FillStepName, number> {
  if (!inRange(alpha)) throw new Error(`the fill's opacity must be a number from 0 to 1, got ${String(alpha)}`)
  return {
    'fill-soft': round(alpha ** SOFT),
    'fill-strong': round(alpha ** STRONG),
  }
}
