/**
 * Smooth color ramp for YouTube API quota usage.
 *
 * The text color stays neutral while usage is low, then ramps through
 * yellow/orange and into red as the daily quota fills up, matching the
 * urgency of the situation:
 *   0–50%  : neutral (gray)
 *   50–75% : neutral → yellow/orange (pure yellow/orange at 75%)
 *   75–90% : yellow/orange → red (pure red at 90%)
 *   90%+   : red
 *
 * Returns a CSS color for an inline `color` / `background` style: the
 * interpolation can't be expressed with discrete Tailwind classes. The three
 * colors are the theme's (Label text, Caution 400, Danger 400), mixed by the
 * browser, so the number reads in every theme. (Until 2026-12-17 they were
 * three fixed light colors, which a light page swallowed.)
 */

const NEUTRAL = 'rgb(var(--c-label))'
const WARN = 'rgb(var(--c-caution-400))'
const DANGER = 'rgb(var(--c-danger-400))'

/** `t` of the way from one color to the other. */
const mix = (from: string, to: string, t: number): string => `color-mix(in oklab, ${to} ${Math.round(t * 100)}%, ${from})`

/** Color for a 0–1 usage ratio (used / limit). */
export function quotaColor(ratio: number): string {
  const r = Math.max(0, Math.min(1, ratio))
  if (r <= 0.5) return NEUTRAL
  if (r <= 0.75) return mix(NEUTRAL, WARN, (r - 0.5) / 0.25)
  if (r <= 0.9) return mix(WARN, DANGER, (r - 0.75) / 0.15)
  return DANGER
}
