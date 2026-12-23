// The canvas grid (the theme file's `overlay.grid`, APP-99).
//
// The canvas grid is what a theme draws behind the artboard of the thumbnail
// editor and behind the video in the Player. It has no color of its own: it
// is drawn in the color of the lines (the overlay's `line`,
// themeVariables.ts). This file holds what a theme sets for it:
// - pattern: `none` (no grid), `lines` (a grid of lines), `dots` (a dot
//   where two lines would cross), or `hex` (dots in rows, every other row
//   moved over by half a spacing, so a dot has six neighbors).
// - spacing: the distance from one line to the next, or between the centers
//   of two neighboring dots, in pixels. Even values only, so that half a
//   spacing is a whole pixel.
// - thickness: how thick a line is, or the diameter of a dot, in pixels. It
//   is drawn at half of the spacing at the most. The file keeps the value
//   that was set, so a wider spacing brings it back.
// - opacity: how strong the pattern is, from 0.01 to 1. A grid that is not
//   wanted has the pattern `none`, so the opacity does not go down to 0.
//
// One class draws the pattern (`canvas-grid`, index.css), from the
// variables worked out here. tailwind.config.js uses this at build time,
// the app on a theme of the user's own, and the theme editor while a value
// is being changed, so all three agree.

export const GRID_PATTERNS = ['none', 'lines', 'dots', 'hex'] as const
export type GridPattern = (typeof GRID_PATTERNS)[number]
export const isGridPattern = (value: unknown): value is GridPattern => typeof value === 'string' && (GRID_PATTERNS as readonly string[]).includes(value)

export const GRID_SPACING = { min: 2, max: 100, step: 2 } as const
export const GRID_THICKNESS = { min: 1, max: GRID_SPACING.max / 2 } as const
export const GRID_OPACITY = { min: 0.01, max: 1 } as const

export interface GridValue {
  pattern: GridPattern
  spacing: number
  thickness: number
  opacity: number
}
export type GridKey = keyof GridValue
export const GRID_KEYS: GridKey[] = ['pattern', 'spacing', 'thickness', 'opacity']

/** What stands in if the default theme's own file gives no grid, or leaves
 *  a value of it out: no pattern. A file that leaves a value out gets the
 *  default theme's. */
export const GRID_DEFAULT: GridValue = { pattern: 'none', spacing: 32, thickness: 1, opacity: 0.1 }

const whole = (value: unknown, min: number, max: number): value is number => typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max

/** The grid's values as they are given, before they are checked. */
export interface GridGiven { pattern?: unknown; spacing?: unknown; thickness?: unknown; opacity?: unknown }

/** The grid's values as they are given, with `base` for what is left out.
 *  A value that is not valid gives a sentence's worth of what is wrong in
 *  place of the grid ("spacing must be ..."). */
export function readGrid(given: GridGiven | undefined, base: GridValue): GridValue | string {
  const pattern = given?.pattern === undefined ? base.pattern : given.pattern
  const spacing = given?.spacing === undefined ? base.spacing : given.spacing
  const thickness = given?.thickness === undefined ? base.thickness : given.thickness
  const opacity = given?.opacity === undefined ? base.opacity : given.opacity
  if (!isGridPattern(pattern)) return `pattern must be one of the patterns (${GRID_PATTERNS.join(', ')})`
  if (!whole(spacing, GRID_SPACING.min, GRID_SPACING.max) || spacing % GRID_SPACING.step !== 0) return `spacing must be an even whole number from ${GRID_SPACING.min} to ${GRID_SPACING.max}`
  if (!whole(thickness, GRID_THICKNESS.min, GRID_THICKNESS.max)) return `thickness must be a whole number from ${GRID_THICKNESS.min} to ${GRID_THICKNESS.max}`
  if (typeof opacity !== 'number' || !(opacity >= 0 && opacity <= GRID_OPACITY.max)) return `opacity must be a number from 0 to ${GRID_OPACITY.max}`
  return { opacity, pattern, spacing, thickness }
}

/** The grid of a theme's file, over the grid of the theme it builds on. A
 *  file may still give an opacity under the smallest one: that is how a
 *  grid was turned off before there was the pattern `none`. It reads as no
 *  grid, with the opacity of the theme it builds on, so that picking a
 *  pattern shows a grid again. */
export function gridOfFile(own: GridGiven | undefined, base: GridValue): GridValue | string {
  const grid = readGrid(own, base)
  if (typeof grid === 'string' || grid.opacity >= GRID_OPACITY.min) return grid
  return { ...grid, opacity: Math.max(base.opacity, GRID_OPACITY.min), pattern: 'none' }
}

/** The thickest a spacing leaves room for: half of it. */
export const thicknessMax = (spacing: number): number => Math.max(GRID_THICKNESS.min, Math.floor(spacing / 2))

/** The thickness as it is drawn and shown: the one that was set, held to
 *  half of the spacing. */
export const heldThickness = (grid: Pick<GridValue, 'spacing' | 'thickness'>): number => Math.min(Math.max(GRID_THICKNESS.min, grid.thickness), thicknessMax(grid.spacing))

/** How far apart the rows of the hex pattern are: a whole number of pixels,
 *  the nearest to what six equal neighbors would take, so that every row
 *  draws alike. */
export const hexRow = (spacing: number): number => Math.max(1, Math.round(spacing * Math.sqrt(3) / 2))

/** The grid as the variables `canvas-grid` reads (index.css), each a
 *  plain number or length, like every variable of a theme: the class puts
 *  the images together from them, in the color of the lines.
 *  - `--c-grid-a`: the opacity.
 *  - `--grid-step`: the spacing.
 *  - `--grid-thick`: the thickness, held.
 *  - `--grid-row`: how far the second row of the hex pattern is from the first.
 *  - `--grid-piece`: how high the piece of the dots is that repeats: one
 *    spacing, or two rows of the hex pattern.
 *  - `--grid-is-lines`, `--grid-is-dots`, `--grid-is-hex`: 1 for what is
 *    drawn and 0 for what is not. The hex pattern is the dots and a second
 *    dot per piece, so it has both of the last two, and `none` has none. */
export function gridVariables(grid: GridValue): Record<string, string> {
  const hex = grid.pattern === 'hex'
  const row = hexRow(grid.spacing)
  return {
    '--c-grid-a': String(grid.opacity),
    '--grid-step': `${grid.spacing}px`,
    '--grid-thick': `${heldThickness(grid)}px`,
    '--grid-row': `${row}px`,
    '--grid-piece': `${hex ? 2 * row : grid.spacing}px`,
    '--grid-is-lines': grid.pattern === 'lines' ? '1' : '0',
    '--grid-is-dots': grid.pattern === 'dots' || hex ? '1' : '0',
    '--grid-is-hex': hex ? '1' : '0',
  }
}
