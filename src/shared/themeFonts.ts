// The fonts a theme sets (APP-88).
//
// A theme names a font for each of four kinds of text (the theme file's
// `fonts`), and how large that kind is drawn:
// - heading: titles, and the small uppercase labels of sections,
// - body: everything that is none of the others,
// - data: what is set in the monospace form (dates, timecodes, file names,
//   ids, the numbers of number and time fields),
// - input: what is typed into a field or picked from a list.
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
// tailwind.config.js uses this at build time and the app uses it for a
// theme of the user's own, so both always agree.

export const FONT_KINDS = ['heading', 'body', 'data', 'input'] as const
export type FontKind = (typeof FONT_KINDS)[number]

/** One kind of text as a theme sets it. */
export interface FontValue {
  family: string
  /** In percent of the size the app's own font has. */
  size: number
}

/** The app's own font, which is the default of every kind. */
export const APP_FONT = 'Recursive'
/** The height of the app font's small letters in parts of its font size, as
 *  the browser reads it from the font at the regular weight (measured
 *  2026-12-19 with `font-size-adjust: from-font`). */
export const APP_FONT_EX = 0.532

/** How far a kind of text may be scaled, in percent. */
export const FONT_SIZE = { min: 80, max: 130, default: 100 } as const

/** A family name as a theme may give it: letters and digits of any script,
 *  spaces, and . _ - between them, 64 characters at most. It is written into
 *  the stylesheet between double quotes, so nothing that could end a quoted
 *  value or a declaration is let through: no quote, no backslash, no
 *  semicolon, no brace. */
const FONT_NAME = /^[\p{L}\p{N}](?:[\p{L}\p{N} ._-]{0,62}[\p{L}\p{N}])?$/u

export const isFontName = (value: unknown): value is string => typeof value === 'string' && FONT_NAME.test(value)

export const isFontSize = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= FONT_SIZE.min && value <= FONT_SIZE.max

/** One kind of text as a theme file gives it, or what is wrong with it. A
 *  file may give the family alone, as a plain name (the first form these
 *  had), or a family and a size, and leave out either: `base` fills in. */
export function readFont(given: unknown, base: FontValue): FontValue | string {
  if (given === undefined) return base
  if (typeof given === 'string') return isFontName(given) ? { family: given, size: base.size } : 'the name of a font: letters, digits and spaces, with . _ - between them'
  if (!given || typeof given !== 'object' || Array.isArray(given)) return 'the name of a font, or a font with its family and its size'
  const { family, size } = given as { family?: unknown; size?: unknown }
  if (family !== undefined && !isFontName(family)) return 'a family that is the name of a font: letters, digits and spaces, with . _ - between them'
  if (size !== undefined && !isFontSize(size)) return `a size that is a whole number from ${FONT_SIZE.min} to ${FONT_SIZE.max}`
  return { family: family ?? base.family, size: size ?? base.size }
}

/** What `font-size-adjust` gets for a font at a size. The app's own font
 *  at 100 is left alone altogether, so the default theme is drawn exactly
 *  as it is without any of this (the bold cuts of the app's font have
 *  slightly taller small letters, which a number would scale back). */
export function fontAdjust(font: FontValue): string {
  if (font.family === APP_FONT && font.size === FONT_SIZE.default) return 'none'
  return String(Math.round(APP_FONT_EX * font.size * 100) / 10000)
}

/** The fonts of a theme as CSS variables, name to value: for each kind
 *  `--font-body`, the family name in double quotes, and `--font-body-adjust`,
 *  what `font-size-adjust` takes for its size. */
export function fontVariables(fonts: Record<string, unknown>): Record<string, string> {
  const vars: Record<string, string> = {}
  for (const [kind, value] of Object.entries(fonts)) {
    if (!(FONT_KINDS as readonly string[]).includes(kind)) throw new Error(`${kind} is not a kind of text a theme gives a font`)
    const font = readFont(value, { family: APP_FONT, size: FONT_SIZE.default })
    if (typeof font === 'string') throw new Error(`the ${kind} font must be ${font}, got ${JSON.stringify(value)}`)
    vars[`--font-${kind}`] = `"${font.family}"`
    vars[`--font-${kind}-adjust`] = fontAdjust(font)
  }
  return vars
}
