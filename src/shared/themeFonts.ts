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
}

/** The app's own font, which is the default of every kind. */
export const APP_FONT = 'Recursive'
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

/** What a kind of text is when a theme says nothing about it. */
export const PLAIN_FONT: FontValue = { family: APP_FONT, size: FONT_SIZE.default, weight: FONT_WEIGHT.default, spacing: FONT_SPACING.default }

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

/** One kind of text as a theme file gives it, or what is wrong with it. A
 *  file may give the family alone, as a plain name (the first form these
 *  had), or a list of family, size, weight and spacing, and leave out any
 *  of them: `base` fills in. */
export function readFont(given: unknown, base: FontValue): FontValue | string {
  if (given === undefined) return base
  if (typeof given === 'string') return isFontName(given) ? { ...base, family: given } : 'the name of a font: letters, digits and spaces, with . _ - between them'
  if (!given || typeof given !== 'object' || Array.isArray(given)) return 'the name of a font, or a font with its family, size, weight and spacing'
  const { family, size, weight, spacing } = given as { family?: unknown; size?: unknown; weight?: unknown; spacing?: unknown }
  if (family !== undefined && !isFontName(family)) return 'a family that is the name of a font: letters, digits and spaces, with . _ - between them'
  if (size !== undefined && !isFontSize(size)) return `a size that is a whole number from ${FONT_SIZE.min} to ${FONT_SIZE.max}`
  if (weight !== undefined && !isFontWeight(weight)) return `a weight that is a whole number from ${FONT_WEIGHT.min} to ${FONT_WEIGHT.max}`
  if (spacing !== undefined && !isFontSpacing(spacing)) return `a spacing that is a number from ${FONT_SPACING.min} to ${FONT_SPACING.max}`
  return { family: family ?? base.family, size: size ?? base.size, weight: weight ?? base.weight, spacing: spacing === undefined ? base.spacing : roundSpacing(spacing) }
}

/** What `font-size-adjust` gets for a font at a size. The app's own font
 *  at 100 is left alone altogether, so the default theme is drawn exactly
 *  as it is without any of this (the bold cuts of the app's font have
 *  slightly taller small letters, which a number would scale back). */
export function fontAdjust(font: Pick<FontValue, 'family' | 'size'>): string {
  if (font.family === APP_FONT && font.size === FONT_SIZE.default) return 'none'
  return String(Math.round(APP_FONT_EX * font.size * 100) / 10000)
}

/** The fonts of a theme as CSS variables, name to value. For each kind:
 *  `--font-body`, the family name in double quotes; `--font-body-adjust`,
 *  what `font-size-adjust` takes for its size; `--font-body-weight`, the
 *  weight of regular text; `--font-body-spacing`, the space between
 *  letters with its unit. */
export function fontVariables(fonts: Record<string, unknown>): Record<string, string> {
  const vars: Record<string, string> = {}
  for (const [kind, value] of Object.entries(fonts)) {
    if (!(FONT_KINDS as readonly string[]).includes(kind)) throw new Error(`${kind} is not a kind of text a theme gives a font`)
    const font = readFont(value, PLAIN_FONT)
    if (typeof font === 'string') throw new Error(`the ${kind} font must be ${font}, got ${JSON.stringify(value)}`)
    vars[`--font-${kind}`] = `"${font.family}"`
    vars[`--font-${kind}-adjust`] = fontAdjust(font)
    vars[`--font-${kind}-weight`] = String(font.weight)
    vars[`--font-${kind}-spacing`] = `${roundSpacing(font.spacing)}px`
  }
  return vars
}
