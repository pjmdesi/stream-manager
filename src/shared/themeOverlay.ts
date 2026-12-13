// The overlay: one color that draws every line, faint fill and hover tint
// (APP-14).
//
// A theme gives one overlay color (white on a dark theme, black on a light
// one) and three numbers:
// - line and fill: an intensity from 0 to 1,
// - hover: an offset from -1 to 1. Above 0 it lightens what is under the
//   pointer, below 0 it darkens it, and its size is how much.
// From those the app works out every step it draws with: a soft, a normal
// and a strong line; a soft, a normal and a strong fill; the hover tint; and
// each fill as it looks with the hover tint on top of it.
//
// An intensity is not an opacity. The opacity is its square, which gives the
// low end, where every value in use sits, room to be set finely (0.32 is an
// opacity of about 10%). The soft and strong steps follow the normal one on
// a curve fitted to two sets tuned by hand (2026-12-12: 5, 10 and 20 percent,
// and 12, 20 and 30 percent), so the steps close up as they get stronger,
// the way they did when each was set by eye.
//
// tailwind.config.js uses this at build time and the theme editor uses it
// while a value is being changed, so both always agree.

export interface Overlay {
  /** The color of lines and fills, a six-digit hex value. */
  color: string
  line: number
  fill: number
  hover: number
}

/** One step of the overlay: a color and its opacity. */
export interface OverlayColor {
  color: string
  alpha: number
}

/** The names the app draws with, used as color classes (`border-line`,
 *  `bg-fill-soft`, `hover:bg-hover`, `hover:bg-fill-hover`). */
export const OVERLAY_NAMES = [
  'line-soft', 'line', 'line-strong',
  'fill-soft', 'fill', 'fill-strong',
  'hover', 'fill-soft-hover', 'fill-hover', 'fill-strong-hover',
] as const
export type OverlayName = (typeof OVERLAY_NAMES)[number]

const SOFT = 1.31
const STRONG = 0.72
const HEX = /^#[0-9a-f]{6}$/i

/** The opacity an intensity, or the size of a hover offset, stands for. */
export function opacityOf(intensity: number): number {
  const i = Math.min(1, Math.abs(intensity))
  return i * i
}

const round = (n: number): number => Math.round(n * 1000) / 1000

/** One translucent color drawn on top of another, as the single color that
 *  looks the same over any background. */
function over(top: OverlayColor, under: OverlayColor): OverlayColor {
  const alpha = top.alpha + under.alpha * (1 - top.alpha)
  if (alpha === 0) return { color: under.color, alpha: 0 }
  const channel = (hex: string, i: number): number => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)
  const mixed = [0, 1, 2].map(i => Math.round((channel(top.color, i) * top.alpha + channel(under.color, i) * under.alpha * (1 - top.alpha)) / alpha))
  return { color: '#' + mixed.map(v => v.toString(16).padStart(2, '0')).join(''), alpha }
}

/** Every step of the overlay, from a theme's one color and three numbers. */
export function overlayColors(overlay: Overlay): Record<OverlayName, OverlayColor> {
  if (!HEX.test(overlay.color)) throw new Error(`the overlay color must be a six-digit hex value, got ${overlay.color}`)
  for (const key of ['line', 'fill'] as const) {
    const v = overlay[key]
    if (typeof v !== 'number' || !(v >= 0 && v <= 1)) throw new Error(`the overlay's ${key} intensity must be a number from 0 to 1, got ${v}`)
  }
  if (typeof overlay.hover !== 'number' || !(overlay.hover >= -1 && overlay.hover <= 1)) throw new Error(`the overlay's hover offset must be a number from -1 to 1, got ${overlay.hover}`)

  const color = overlay.color.toLowerCase()
  const of = (alpha: number): OverlayColor => ({ color, alpha })
  const line = opacityOf(overlay.line)
  const fill = opacityOf(overlay.fill)
  const fills = { soft: of(fill ** SOFT), normal: of(fill), strong: of(fill ** STRONG) }
  // The hover tint lightens or darkens whatever the theme's overlay color is.
  const hover: OverlayColor = { color: overlay.hover >= 0 ? '#ffffff' : '#000000', alpha: opacityOf(overlay.hover) }
  const out: Record<OverlayName, OverlayColor> = {
    'line-soft': of(line ** SOFT),
    line: of(line),
    'line-strong': of(line ** STRONG),
    'fill-soft': fills.soft,
    fill: fills.normal,
    'fill-strong': fills.strong,
    hover,
    'fill-soft-hover': over(hover, fills.soft),
    'fill-hover': over(hover, fills.normal),
    'fill-strong-hover': over(hover, fills.strong),
  }
  for (const name of OVERLAY_NAMES) out[name] = { color: out[name].color, alpha: round(out[name].alpha) }
  return out
}
