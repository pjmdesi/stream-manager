// The fonts a theme sets (APP-88).
//
// A theme names a font for each kind of text (the theme file's `fonts`),
// and how large, how heavy and how widely spaced that kind is drawn:
// - heading: titles, and the small uppercase labels of sections,
// - body: everything that is none of the others,
// - data: what is set in the monospace form (dates, timecodes, file names,
//   ids, the numbers of number and time fields),
// - input: what is typed into a field or picked from a list,
// - tag: the small labels in a box of their own (a tag, a topic, a type,
//   a merge field).
// A font is given by its family name alone, as the system or the app knows
// it. One that is not there on a computer falls back to the app's own font,
// which the stylesheet lists after it.
//
// The size is in percent, and it scales the letters only: the stylesheet
// applies it with `font-size-adjust`, which leaves the size the layout
// counts with as it is, so no row or box changes with it. That property
// takes the height of a font's small letters in parts of the font size, so
// 100 is the height the app's own font has, whichever font is picked: a
// font with shorter small letters is drawn a little larger to match, one
// with taller ones a little smaller. That is why the range can be small.
//
// The weight is the weight of that kind's regular text, 400 in the app's
// own design. Text the app draws heavier (a title, a name) moves by the same
// amount, so the steps between regular, medium and bold stay. The spacing
// is added between the letters, in pixels, on top of what a label already
// has.
//
// A variable font can have more to set than its weight: how wide it is, how
// casual, the size its shapes are tuned for. A theme gives those as `axes`,
// a value for each axis by the font's own four-letter tag. They belong to
// the font, so they count only for the family they were set for. The weight
// has its own field, and a font's slant is what draws italic text, so those
// are not among them.
//
// A font installed on the computer is drawn by the browser as a set of
// fixed styles when it is named by its family: its weight snaps to the
// styles the font names and its other axes do nothing (measured 2026-12-20).
// The browser has to open the font itself for it to be variable, which a
// font rule with a `local()` source does. Such a rule is made for every
// installed variable font the app meets (src/shared/fontInfo.ts,
// src/renderer/src/lib/fontAlias.ts) under the name `fontAlias` gives, and
// a kind names that first and the family after it, so a family without such
// a rule is drawn as before.
//
// tailwind.config.js uses this at build time and the app uses it for a
// theme of the user's own, so both always agree.

export const FONT_KINDS = ['heading', 'body', 'data', 'input', 'tag'] as const
export type FontKind = (typeof FONT_KINDS)[number]

/** One kind of text as a theme sets it. */
export interface FontValue {
  family: string
  /** In percent of the size the app's own font has. */
  size: number
  /** The weight of regular text, 100 to 900. */
  weight: number
  /** Space added between letters, in pixels. */
  spacing: number
  /** The other axes of a variable font, by tag. Empty for most themes. */
  axes: Record<string, number>
}

/** The app's own font, which is the default of every kind. */
export const APP_FONT = 'Recursive'
/** The fonts that come with the app, the default first, so a theme can name
 *  one on any computer. Rajdhani is the font of the Cyberstream 2077 theme;
 *  its files and its license are in src/renderer/src/assets/fonts, and
 *  index.css has its font rules. */
export const BUNDLED_FONTS: readonly string[] = [APP_FONT, 'Rajdhani']
/** The height of the app font's small letters in parts of its font size, as
 *  the browser reads it from the font at the regular weight (measured
 *  2026-12-19 with `font-size-adjust: from-font`). */
export const APP_FONT_EX = 0.532

/** How far a kind of text may be scaled, in percent. */
export const FONT_SIZE = { min: 80, max: 130, default: 100 } as const
/** The weights regular text may be given. Which of them a font has is the
 *  font's matter: the browser draws the nearest one it has. */
export const FONT_WEIGHT = { min: 100, max: 900, default: 400 } as const
/** How much space may be added between letters (or taken away), in pixels. */
export const FONT_SPACING = { min: -0.5, max: 3, step: 0.05, default: 0 } as const

/** How many other axes a kind may set, and how far a value may go. The
 *  ends are wide on purpose: what an axis counts in is the font's matter
 *  (a width in percent, a size in points, 0 to 1), and the font keeps a
 *  value inside its own range. */
export const FONT_AXES = { count: 16, min: -1000, max: 1000 } as const
/** The axes a theme does not set this way: the weight has its own field,
 *  and the slant and the italic axis are moved by italic text. */
export const OWN_AXES: readonly string[] = ['wght', 'slnt', 'ital']
/** The app font's own axes as the app draws it: proportional, plain, and
 *  cursive only where it is italic. */
export const APP_FONT_AXES: Readonly<Record<string, number>> = { MONO: 0, CASL: 0, CRSV: 0.5 }

/** What a kind of text is when a theme says nothing about it. */
export const PLAIN_FONT: FontValue = { family: APP_FONT, size: FONT_SIZE.default, weight: FONT_WEIGHT.default, spacing: FONT_SPACING.default, axes: {} }

/** A family name as a theme may give it: letters and digits of any script,
 *  spaces, and . _ - between them, 64 characters at most. It is written into
 *  the stylesheet between double quotes, so nothing that could end a quoted
 *  value or a declaration is let through: no quote, no backslash, no
 *  semicolon, no brace. */
const FONT_NAME = /^[\p{L}\p{N}](?:[\p{L}\p{N} ._-]{0,62}[\p{L}\p{N}])?$/u

export const isFontName = (value: unknown): value is string => typeof value === 'string' && FONT_NAME.test(value)

export const isFontSize = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= FONT_SIZE.min && value <= FONT_SIZE.max

export const isFontWeight = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= FONT_WEIGHT.min && value <= FONT_WEIGHT.max

export const isFontSpacing = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= FONT_SPACING.min && value <= FONT_SPACING.max

/** A spacing as it is kept and written: in hundredths of a pixel. */
export const roundSpacing = (value: number): number => Math.round(value * 100) / 100

/** An axis by its tag as a font file has it: four letters or digits. It is
 *  written into the stylesheet between double quotes. */
const AXIS_TAG = /^[A-Za-z0-9]{4}$/
export const isAxisTag = (value: unknown): value is string => typeof value === 'string' && AXIS_TAG.test(value)

/** An axis value as it is kept and written: in hundredths. */
export const roundAxis = (value: number): number => Math.round(value * 100) / 100

export const isAxisValue = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= FONT_AXES.min && value <= FONT_AXES.max

/** The other axes of a kind as a theme may give them. */
export function isFontAxes(value: unknown): value is Record<string, number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const entries = Object.entries(value)
  return entries.length <= FONT_AXES.count && entries.every(([tag, n]) => isAxisTag(tag) && !OWN_AXES.includes(tag) && isAxisValue(n))
}

const roundAxes = (axes: Record<string, number>): Record<string, number> => Object.fromEntries(Object.entries(axes).map(([tag, n]) => [tag, roundAxis(n)]))

/** The name of the font rule that has the browser open an installed font
 *  itself, so that it is variable (see the top of this file). */
export const fontAlias = (family: string): string => `sm-var ${family}`

/** One kind of text as a theme file gives it, or what is wrong with it. A
 *  file may give the family alone, as a plain name (the first form these
 *  had), or a list of family, size, weight and spacing, and leave out any
 *  of them: `base` fills in. */
export function readFont(given: unknown, base: FontValue): FontValue | string {
  if (given === undefined) return base
  if (typeof given === 'string') return isFontName(given) ? { ...base, family: given, axes: given === base.family ? base.axes : {} } : 'the name of a font: letters, digits and spaces, with . _ - between them'
  if (!given || typeof given !== 'object' || Array.isArray(given)) return 'the name of a font, or a font with its family, size, weight and spacing'
  const { family, size, weight, spacing, axes } = given as { family?: unknown; size?: unknown; weight?: unknown; spacing?: unknown; axes?: unknown }
  if (family !== undefined && !isFontName(family)) return 'a family that is the name of a font: letters, digits and spaces, with . _ - between them'
  if (size !== undefined && !isFontSize(size)) return `a size that is a whole number from ${FONT_SIZE.min} to ${FONT_SIZE.max}`
  if (weight !== undefined && !isFontWeight(weight)) return `a weight that is a whole number from ${FONT_WEIGHT.min} to ${FONT_WEIGHT.max}`
  if (spacing !== undefined && !isFontSpacing(spacing)) return `a spacing that is a number from ${FONT_SPACING.min} to ${FONT_SPACING.max}`
  if (axes !== undefined && !isFontAxes(axes)) return `axes that are up to ${FONT_AXES.count} tags of four letters or digits (not ${OWN_AXES.join(', ')}), each with a number from ${FONT_AXES.min} to ${FONT_AXES.max}`
  // Axes belong to a font: the ones `base` has count only for its family.
  const own = family ?? base.family
  return { family: own, size: size ?? base.size, weight: weight ?? base.weight, spacing: spacing === undefined ? base.spacing : roundSpacing(spacing), axes: axes === undefined ? (own === base.family ? base.axes : {}) : roundAxes(axes) }
}

/** What `font-size-adjust` gets for a font at a size. The app's own font
 *  at 100 is left alone altogether, so the default theme is drawn exactly
 *  as it is without any of this (the bold cuts of the app's font have
 *  slightly taller small letters, which a number would scale back). */
export function fontAdjust(font: Pick<FontValue, 'family' | 'size'>): string {
  if (font.family === APP_FONT && font.size === FONT_SIZE.default) return 'none'
  return String(Math.round(APP_FONT_EX * font.size * 100) / 10000)
}

/** The axis values a kind of text has before a theme sets any: the app
 *  font's own as the app draws it, and for data the even-width form of a
 *  font that has one (its MONO axis). Another font is left as it is. */
export function kindAxes(kind: FontKind, family: string): Record<string, number> {
  return { ...(family === APP_FONT ? APP_FONT_AXES : {}), ...(kind === 'data' ? { MONO: 1 } : {}) }
}

/** What `font-variation-settings` gets for a kind: what the kind has by
 *  itself with the theme's axes over it. `even` is that kind where data
 *  stands (a badge inside a file name's row): the even-width form on top. */
export function fontVariation(kind: FontKind, font: Pick<FontValue, 'family' | 'axes'>, even = false): string {
  const axes = { ...kindAxes(kind, font.family), ...font.axes, ...(even && kind !== 'data' ? { MONO: 1 } : {}) }
  const list = Object.entries(axes).map(([tag, value]) => `"${tag}" ${roundAxis(value)}`)
  return list.length ? list.join(', ') : 'normal'
}

/** The fonts of a theme as CSS variables, name to value. For each kind:
 *  `--font-body`, the family name in double quotes, with the name of its
 *  font rule before it unless it is the app's own; `--font-body-adjust`,
 *  what `font-size-adjust` takes for its size; `--font-body-weight`, the
 *  weight of regular text; `--font-body-spacing`, the space between
 *  letters with its unit; `--font-body-variation`, what
 *  `font-variation-settings` takes, and `--font-body-variation-mono`, the
 *  same where data stands. */
export function fontVariables(fonts: Record<string, unknown>): Record<string, string> {
  const vars: Record<string, string> = {}
  for (const [kind, value] of Object.entries(fonts)) {
    if (!(FONT_KINDS as readonly string[]).includes(kind)) throw new Error(`${kind} is not a kind of text a theme gives a font`)
    const font = readFont(value, PLAIN_FONT)
    if (typeof font === 'string') throw new Error(`the ${kind} font must be ${font}, got ${JSON.stringify(value)}`)
    vars[`--font-${kind}`] = font.family === APP_FONT ? `"${font.family}"` : `"${fontAlias(font.family)}", "${font.family}"`
    vars[`--font-${kind}-adjust`] = fontAdjust(font)
    vars[`--font-${kind}-weight`] = String(font.weight)
    vars[`--font-${kind}-spacing`] = `${roundSpacing(font.spacing)}px`
    vars[`--font-${kind}-variation`] = fontVariation(kind as FontKind, font)
    vars[`--font-${kind}-variation-mono`] = fontVariation(kind as FontKind, font, true)
  }
  return vars
}
