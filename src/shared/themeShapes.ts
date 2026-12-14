// The shape of an element's corners (APP-14).
//
// A theme says, for each thing that has a shape (buttons, for now), what
// its corners are: the kind of corner and its size in pixels. The kind is
// one of the corner shapes CSS has (`corner-shape`): round, squircle, bevel,
// scoop or notch. The size is what CSS calls the radius; for a bevel or a
// notch it is how far the cut reaches along each edge.
//
// The four corners can be alike or each its own. A theme file writes
// `{ "shape": "round", "radius": 8 }` when they are alike and
// `{ "corners": [ ... four of those ... ] }` when they are not, in the order
// CSS lists corners: top left, top right, bottom right, bottom left.
// Another built-in theme gives only what it changes; the rest is Slate's.
//
// What this file gives is the CSS variables of one shaped thing
// (`--shape-button-radius-tl` and `--shape-button-corner-tl`, and so on for
// the other three corners). The class `btn-shape` (index.css) reads them.
// tailwind.config.js uses this at build time, through themeVariables.ts,
// and the theme editor uses it while a value is being changed.

export const CORNER_SHAPES = ['round', 'squircle', 'bevel', 'scoop', 'notch'] as const
export type CornerShape = (typeof CORNER_SHAPES)[number]

/** The four corners, in the order CSS lists them, by the short name their
 *  variables carry. */
export const CORNERS = ['tl', 'tr', 'br', 'bl'] as const
export type CornerKey = (typeof CORNERS)[number]
export const CORNER_TITLES: Record<CornerKey, string> = { tl: 'Top left', tr: 'Top right', br: 'Bottom right', bl: 'Bottom left' }

/** What a theme can give a shape to. */
export const SHAPED = ['button'] as const
export type ShapedName = (typeof SHAPED)[number]

/** The largest corner, in pixels. Past half an element's height the browser
 *  stops anyway: the corners then meet. */
export const RADIUS_MAX = 24

export interface Corner {
  shape: CornerShape
  radius: number
}
/** Top left, top right, bottom right, bottom left. */
export type Corners = [Corner, Corner, Corner, Corner]

/** A shape as a theme file writes it: one corner for all four, or four. */
export interface ShapeValue {
  shape?: string
  radius?: number
  corners?: { shape?: string; radius?: number }[]
}

const FALLBACK: Corner = { shape: 'round', radius: 0 }

/** The four corners a file's value stands for, on top of the four it
 *  starts from (Slate's, or nothing). The values are taken as they are:
 *  `checkCorners` says whether they are valid. */
export function resolveCorners(value: ShapeValue | undefined, base?: Corners): Corners {
  const start: Corners = base ? [{ ...base[0] }, { ...base[1] }, { ...base[2] }, { ...base[3] }] : [{ ...FALLBACK }, { ...FALLBACK }, { ...FALLBACK }, { ...FALLBACK }]
  if (!value) return start
  const over = (corner: Corner, own: { shape?: string; radius?: number } | undefined): Corner => ({
    shape: own?.shape !== undefined ? (own.shape as CornerShape) : corner.shape,
    radius: own?.radius !== undefined ? own.radius : corner.radius,
  })
  // One corner for all four first, then any corner given on its own.
  const all = start.map(corner => over(corner, value)) as Corners
  if (!Array.isArray(value.corners)) return all
  return all.map((corner, i) => over(corner, value.corners?.[i])) as Corners
}

/** What is wrong with a set of corners, as the end of a sentence that
 *  begins with where they are, or null when nothing is. */
export function checkCorners(corners: Corners): string | null {
  for (let i = 0; i < 4; i++) {
    const { shape, radius } = corners[i]
    if (typeof shape !== 'string' || !(CORNER_SHAPES as readonly string[]).includes(shape)) return `needs a corner shape (${CORNER_SHAPES.join(', ')})`
    if (typeof radius !== 'number' || !Number.isFinite(radius) || radius < 0 || radius > RADIUS_MAX) return `needs a radius from 0 to ${RADIUS_MAX}`
  }
  return null
}

export const sameCorner = (a: Corner, b: Corner): boolean => a.shape === b.shape && a.radius === b.radius
export const cornersAlike = (corners: Corners): boolean => corners.every(corner => sameCorner(corner, corners[0]))

/** Four corners as a theme file writes them: the short form when they are
 *  alike. */
export function shapeValueOf(corners: Corners): ShapeValue {
  return cornersAlike(corners)
    ? { shape: corners[0].shape, radius: corners[0].radius }
    : { corners: corners.map(corner => ({ shape: corner.shape, radius: corner.radius })) }
}

/** One shaped thing as CSS variables, name to value. */
export function shapeVariables(name: ShapedName, corners: Corners): Record<string, string> {
  const problem = checkCorners(corners)
  if (problem) throw new Error(`the shape of ${name} ${problem}`)
  const vars: Record<string, string> = {}
  CORNERS.forEach((key, i) => {
    // Rounded so that a dragged value does not leave a long fraction.
    vars[`--shape-${name}-radius-${key}`] = `${Math.round(corners[i].radius * 100) / 100}px`
    vars[`--shape-${name}-corner-${key}`] = corners[i].shape
  })
  return vars
}
