// The shape of an element's corners (APP-14).
//
// A theme says, for each thing that has a shape (SHAPED below: buttons,
// inputs, checkboxes, tags, other tags, cards, notes, dialogs and menus), what its corners are:
// the kind of corner and its size in pixels. The kind is one of the corner
// shapes CSS has (`corner-shape`): round, squircle, bevel, scoop or notch. The size is what CSS calls the radius; for a bevel or a
// notch it is how far the cut reaches along each edge.
//
// The four corners can be alike or each its own. A theme file writes
// `{ "shape": "round", "radius": 8 }` when they are alike and
// `{ "corners": [ ... four of those ... ] }` when they are not, in the order
// CSS lists corners: top left, top right, bottom right, bottom left.
// Another built-in theme gives only what it changes; the rest is Slate's.
//
// A shape also has a border: how thick the outline is, in pixels, on all
// four sides (`"border": 1`) or on each (`"border": [1, 1, 2, 1]`, in the
// order CSS lists sides: top, right, bottom, left). On buttons it is the
// outline of the Glass look; a Solid button has none to see.
//
// A checkbox also has a mark: what a checked box shows (`"mark": "check"`).
//
// What this file gives is the CSS variables of one shaped thing
// (`--shape-button-radius-tl` and `--shape-button-corner-tl`, and so on for
// the other three corners, and `--shape-button-border-t` and so on for the
// sides). The classes that read them: `btn-shape` and `btn-border` for
// buttons, `tag-chip` for tags and `chip-shape` for the other tags
// (index.css), which keep their size whatever the border, and `<name>-shape` for the plain boxes (shapeRule).
// An input has that class and one for its size (`input-lg` and so on,
// index.css), which keeps its size too.
// tailwind.config.js uses this at build time, through themeVariables.ts,
// and the theme editor uses it while a value is being changed.

export const CORNER_SHAPES = ['round', 'squircle', 'bevel', 'scoop', 'notch'] as const
export type CornerShape = (typeof CORNER_SHAPES)[number]

/** The four corners, in the order CSS lists them, by the short name their
 *  variables carry. */
export const CORNERS = ['tl', 'tr', 'br', 'bl'] as const
export type CornerKey = (typeof CORNERS)[number]
export const CORNER_TITLES: Record<CornerKey, string> = { tl: 'Top left', tr: 'Top right', br: 'Bottom right', bl: 'Bottom left' }

/** What a theme can give a shape to, in the order the editor lists them.
 *  - button: buttons, and toggles and switches, which are drawn as buttons
 *    (a switch has the corners and the side borders at its ends only).
 *  - input: everything typed into or picked from: text, lists, numbers,
 *    colors, value bars and tag fields (`ui/field.ts`), and the box around
 *    the arrows that step through streams.
 *  - checkbox: the box of a checkbox.
 *  - tag: the colored tags of a stream.
 *  - chip: every other small tag: YouTube and Twitch tags, the merge fields
 *    of a template, the marks of the streams list (YouTube, Twitch,
 *    archived), and the badges of videos (Short, Clip, draft).
 *  - card: every box that sits on a page or in a dialog and holds something:
 *    a Settings section, a job, a recent item, a file, a list, a drop zone.
 *  - note: a status note (a warning, an error, a tip).
 *  - dialog: a window over the app.
 *  - menu: what opens beside the thing it belongs to: menus, dropdown
 *    lists, popovers and tooltips. */
export const SHAPED = ['button', 'input', 'checkbox', 'tag', 'chip', 'card', 'note', 'dialog', 'menu'] as const
export type ShapedName = (typeof SHAPED)[number]

/** The ones that are plain boxes: their class sets the corners and the
 *  border and nothing else (shapeRule). */
export const BOXES = ['input', 'checkbox', 'card', 'note', 'dialog', 'menu'] as const satisfies readonly ShapedName[]
export type BoxName = (typeof BOXES)[number]

/** The largest corner, in pixels. Past half an element's height the browser
 *  stops anyway: the corners then meet. */
export const RADIUS_MAX = 24

/** The largest corner of each shaped thing: a checkbox is 16 px wide, so at
 *  8 it is a circle and nothing changes past that. */
const RADIUS_LIMIT: Partial<Record<ShapedName, number>> = { checkbox: 8 }
export const radiusMax = (name: ShapedName): number => RADIUS_LIMIT[name] ?? RADIUS_MAX

export interface Corner {
  shape: CornerShape
  radius: number
}
/** Top left, top right, bottom right, bottom left. */
export type Corners = [Corner, Corner, Corner, Corner]

/** The four sides, in the order CSS lists them, by the short name their
 *  variables carry. */
export const SIDES = ['t', 'r', 'b', 'l'] as const
export type SideKey = (typeof SIDES)[number]
export const SIDE_TITLES: Record<SideKey, string> = { t: 'Top', r: 'Right', b: 'Bottom', l: 'Left' }

/** The thickest border, in pixels. A button keeps its size whatever its
 *  border (index.css), so the border takes its room from the padding, and
 *  the small button has 6 px of that above and below its label. At 6 a
 *  small filled button has no padding left there and its label meets the
 *  border; past 6 it would start to grow. (It was 4 for a few hours on
 *  2026-12-14, to keep some air; 6 is the most at which every size holds.) */
export const BORDER_MAX = 6

/** The thickest border of each shaped thing. A tag is smaller than a
 *  button: it has 2 px of padding above and below its text, which with the
 *  one pixel of border it has always had makes 3, and so do the other tags.
 *  (The compact tags of a tag field and the badges of videos have no such
 *  padding and grow past 1.) A checkbox has a fixed
 *  size, and past 3 the border leaves its check mark no room. The lowest
 *  input is 24 px high with a line of text of 16, so at 4 the two meet. */
const BORDER_LIMIT: Partial<Record<ShapedName, number>> = { input: 4, tag: 3, chip: 3, checkbox: 3 }
export const borderMax = (name: ShapedName): number => BORDER_LIMIT[name] ?? BORDER_MAX

/** Top, right, bottom, left, in pixels. */
export type Sides = [number, number, number, number]

/** The thinnest border of a shaped thing, where that is not 0. An empty
 *  checkbox is nothing but its border: without one it cannot be seen. */
const BORDER_FLOOR: Partial<Record<ShapedName, number>> = { checkbox: 1 }
export const borderMin = (name: ShapedName): number => BORDER_FLOOR[name] ?? 0

/** Four thicknesses, each at least the thinnest its thing may have. A file
 *  from before a floor (a checkbox at 0) is not refused: it is read, drawn
 *  and edited at the floor, and takes it on disk when it is saved. Only a
 *  thickness from 0 up to the floor is lifted: what is below 0 or no number
 *  is left as it is, for `checkBorder` to name. */
export const heldBorder = (name: ShapedName, sides: Sides): Sides =>
  sides.map(side => (typeof side === 'number' && side >= 0 && side < borderMin(name) ? borderMin(name) : side)) as Sides

/** A shape as a theme file writes it: one corner for all four, or four;
 *  and one border thickness for all four sides, or four. */
export interface ShapeValue {
  shape?: string
  radius?: number
  corners?: { shape?: string; radius?: number }[]
  border?: number | number[]
  /** A checkbox only: the mark of a checked box (CHECK_MARKS). */
  mark?: string
}

/** What a checked box can show.
 *  - check: a check mark on the filled box.
 *  - fill: the box stays empty and a block fills it, one pixel inside its
 *    border and with the box's own corners, a size smaller.
 *  - cross: an x on the filled box.
 *  - dot: a dot on the filled box. */
export const CHECK_MARKS = ['check', 'fill', 'cross', 'dot'] as const
export type CheckMark = (typeof CHECK_MARKS)[number]
export const isCheckMark = (value: unknown): value is CheckMark => (CHECK_MARKS as readonly unknown[]).includes(value)

/** The mark a file's value stands for; what it leaves out is the one it
 *  starts from. Taken as it is: `isCheckMark` says whether it is valid. */
export const resolveMark = (value: ShapeValue | undefined, base: string = 'check'): string => value?.mark ?? base

/** The mark as CSS variables: one per mark, 1 for the one in use and 0 for
 *  the others, which the marks of a box take as their opacity (index.css). */
export function markVariables(mark: string): Record<string, string> {
  if (!isCheckMark(mark)) throw new Error(`the mark of a checkbox must be one of ${CHECK_MARKS.join(', ')}, got ${String(mark)}`)
  return Object.fromEntries(CHECK_MARKS.map(name => [`--shape-checkbox-mark-${name}`, name === mark ? '1' : '0']))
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
export function checkCorners(corners: Corners, max: number = RADIUS_MAX): string | null {
  for (let i = 0; i < 4; i++) {
    const { shape, radius } = corners[i]
    if (typeof shape !== 'string' || !(CORNER_SHAPES as readonly string[]).includes(shape)) return `needs a corner shape (${CORNER_SHAPES.join(', ')})`
    if (typeof radius !== 'number' || !Number.isFinite(radius) || radius < 0 || radius > max) return `needs a radius from 0 to ${max}`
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

/** The four border thicknesses a file's value stands for, on top of the
 *  four it starts from (Slate's, or none). Taken as they are:
 *  `checkBorder` says whether they are valid. */
export function resolveBorder(value: ShapeValue | undefined, base?: Sides): Sides {
  const start: Sides = base ? [...base] : [0, 0, 0, 0]
  const border = value?.border
  if (border === undefined) return start
  if (!Array.isArray(border)) return [border, border, border, border]
  return start.map((own, i) => (border[i] === undefined ? own : border[i])) as Sides
}

/** What is wrong with a set of border thicknesses, as the end of a
 *  sentence, or null when nothing is. */
export function checkBorder(sides: Sides, max: number = BORDER_MAX): string | null {
  for (const side of sides) {
    if (typeof side !== 'number' || !Number.isFinite(side) || side < 0 || side > max) return `needs a border thickness from 0 to ${max}`
  }
  return null
}

export const sidesAlike = (sides: Sides): boolean => sides.every(side => side === sides[0])

/** Four thicknesses as a theme file writes them: one number when they are alike. */
export function borderValueOf(sides: Sides): number | number[] {
  return sidesAlike(sides) ? sides[0] : [...sides]
}

/** The border of one shaped thing as CSS variables, name to value. */
export function borderVariables(name: ShapedName, sides: Sides): Record<string, string> {
  const problem = checkBorder(sides, borderMax(name))
  if (problem) throw new Error(`the shape of ${name} ${problem}`)
  const vars: Record<string, string> = {}
  SIDES.forEach((key, i) => { vars[`--shape-${name}-border-${key}`] = `${Math.round(sides[i] * 100) / 100}px` })
  return vars
}

/** One shaped thing as CSS variables, name to value. */
export function shapeVariables(name: ShapedName, corners: Corners): Record<string, string> {
  const problem = checkCorners(corners, radiusMax(name))
  if (problem) throw new Error(`the shape of ${name} ${problem}`)
  const vars: Record<string, string> = {}
  CORNERS.forEach((key, i) => {
    // Rounded so that a dragged value does not leave a long fraction.
    vars[`--shape-${name}-radius-${key}`] = `${Math.round(corners[i].radius * 100) / 100}px`
    vars[`--shape-${name}-corner-${key}`] = corners[i].shape
  })
  return vars
}

/** The class of a plain box, `card-shape` and so on: its corners and its
 *  border, from the variables. The border adds to the size of a box, which
 *  has room to grow; only a checkbox and an input have a size of their own.
 *  tailwind.config.js puts it in the components layer, so a class on one
 *  box still wins (`border-dashed`, `border-2` on a drop zone). */
export function shapeRule(name: BoxName): Record<string, string> {
  return {
    'border-radius': CORNERS.map(key => `var(--shape-${name}-radius-${key})`).join(' '),
    'corner-shape': CORNERS.map(key => `var(--shape-${name}-corner-${key})`).join(' '),
    'border-style': 'solid',
    'border-width': SIDES.map(key => `var(--shape-${name}-border-${key})`).join(' '),
  }
}

/** How far the corner of a box around cards reaches past a card's own, in
 *  pixels: the room between the two edges. */
const AROUND = 12

/** The class `card-shape-around`, for a box that holds cards 12 px inside
 *  its edge (a stream's files): a card's corners, enlarged by that room so
 *  that the two edges run side by side. A small corner grows by less, so a
 *  square card gets a square box. */
export function aroundRule(): Record<string, string> {
  return {
    ...shapeRule('card'),
    'border-radius': CORNERS.map(key => { const own = `var(--shape-card-radius-${key})`; return `calc(${own} + min(${AROUND}px, ${own} * 1.5))` }).join(' '),
  }
}
