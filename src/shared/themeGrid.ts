// The canvas grid's pattern (the theme file's `overlay.grid`, APP-99).
//
// The canvas grid is what a theme draws behind the artboard of the thumbnail
// editor and behind the video in the Player. Its color and its opacity are
// a part of the overlay (themeVariables.ts). This file holds the rest:
// - pattern: `lines` (a grid of lines), `dots` (a dot where two lines would
//   cross), or `hex` (dots in rows, every other row moved over by half a
//   spacing, so a dot has six neighbors).
// - spacing: the distance from one line to the next, or between the centers
//   of two neighboring dots, in pixels. Even values only, so that half a
//   spacing is a whole pixel.
// - thickness: how thick a line is, or the diameter of a dot, in pixels. It
//   is drawn at half of the spacing at the most. The file keeps the value
//   that was set, so a wider spacing brings it back.
//
// One class draws the pattern (`canvas-grid`, index.css), from the
// variables worked out here. tailwind.config.js uses this at build time,
// the app on a theme of the user's own, and the theme editor while a value
// is being changed, so all three agree.

export const GRID_PATTERNS = ['lines', 'dots', 'hex'] as const
export type GridPattern = (typeof GRID_PATTERNS)[number]
export const isGridPattern = (value: unknown): value is GridPattern => typeof value === 'string' && (GRID_PATTERNS as readonly string[]).includes(value)

export const GRID_SPACING = { min: 2, max: 100, step: 2 } as const
export const GRID_THICKNESS = { min: 1, max: GRID_SPACING.max / 2 } as const

export interface GridValue {
  pattern: GridPattern
  spacing: number
  thickness: number
}
export type GridKey = keyof GridValue
export const GRID_KEYS: GridKey[] = ['pattern', 'spacing', 'thickness']

/** The grid as it was before a theme could set these. It stands in only if
 *  the default theme's own file gives none: a file that leaves one out gets
 *  the default theme's value. */
export const GRID_DEFAULT: GridValue = { pattern: 'lines', spacing: 32, thickness: 1 }

const whole = (value: unknown, min: number, max: number): value is number => typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max

/** The three values as a file gives them, with `base` for what it leaves
 *  out. A value that is not valid gives a sentence's worth of what is wrong
 *  in place of the grid ("spacing must be ..."). */
export function readGrid(given: { pattern?: unknown; spacing?: unknown; thickness?: unknown } | undefined, base: GridValue): GridValue | string {
  const pattern = given?.pattern === undefined ? base.pattern : given.pattern
  const spacing = given?.spacing === undefined ? base.spacing : given.spacing
  const thickness = given?.thickness === undefined ? base.thickness : given.thickness
  if (!isGridPattern(pattern)) return `pattern must be one of the patterns (${GRID_PATTERNS.join(', ')})`
  if (!whole(spacing, GRID_SPACING.min, GRID_SPACING.max) || spacing % GRID_SPACING.step !== 0) return `spacing must be an even whole number from ${GRID_SPACING.min} to ${GRID_SPACING.max}`
  if (!whole(thickness, GRID_THICKNESS.min, GRID_THICKNESS.max)) return `thickness must be a whole number from ${GRID_THICKNESS.min} to ${GRID_THICKNESS.max}`
  return { pattern, spacing, thickness }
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

/** The pattern as the variables `canvas-grid` reads (index.css), each a
 *  plain number or length, like every variable of a theme: the class puts
 *  the images together from them.
 *  - `--grid-step`: the spacing.
 *  - `--grid-thick`: the thickness, held.
 *  - `--grid-row`: how far the second row of the hex pattern is from the first.
 *  - `--grid-piece`: how high the piece of the dots is that repeats: one
 *    spacing, or two rows of the hex pattern.
 *  - `--grid-is-lines`, `--grid-is-dots`, `--grid-is-hex`: 1 for what is
 *    drawn and 0 for what is not. The hex pattern is the dots and a second
 *    dot per piece, so it has both of the last two. */
export function gridVariables(grid: GridValue): Record<string, string> {
  const hex = grid.pattern === 'hex'
  const row = hexRow(grid.spacing)
  return {
    '--grid-step': `${grid.spacing}px`,
    '--grid-thick': `${heldThickness(grid)}px`,
    '--grid-row': `${row}px`,
    '--grid-piece': `${hex ? 2 * row : grid.spacing}px`,
    '--grid-is-lines': grid.pattern === 'lines' ? '1' : '0',
    '--grid-is-dots': grid.pattern === 'lines' ? '0' : '1',
    '--grid-is-hex': hex ? '1' : '0',
  }
}
