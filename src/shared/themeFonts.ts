// The fonts a theme sets (APP-88).
//
// A theme names a font for each of four kinds of text (the theme file's
// `fonts`):
// - heading: titles, and the small uppercase labels of sections,
// - body: everything that is none of the others,
// - data: what is set in the monospace form (dates, timecodes, file names,
//   ids, the numbers of number and time fields),
// - input: what is typed into a field or picked from a list.
// A font is given by its family name alone, as the system or the app knows
// it. One that is not there on a computer falls back to the app's own font,
// which the stylesheet lists after it.
//
// tailwind.config.js uses this at build time and the app uses it for a
// theme of the user's own, so both always agree.

export const FONT_KINDS = ['heading', 'body', 'data', 'input'] as const
export type FontKind = (typeof FONT_KINDS)[number]

/** A family name as a theme may give it: letters and digits of any script,
 *  spaces, and . _ - between them, 64 characters at most. It is written into
 *  the stylesheet between double quotes, so nothing that could end a quoted
 *  value or a declaration is let through: no quote, no backslash, no
 *  semicolon, no brace. */
const FONT_NAME = /^[\p{L}\p{N}](?:[\p{L}\p{N} ._-]{0,62}[\p{L}\p{N}])?$/u

export const isFontName = (value: unknown): value is string => typeof value === 'string' && FONT_NAME.test(value)

/** The fonts of a theme as CSS variables, name to value: `--font-body` and
 *  so on, each the family name in double quotes. */
export function fontVariables(fonts: Record<string, unknown>): Record<string, string> {
  const vars: Record<string, string> = {}
  for (const [kind, name] of Object.entries(fonts)) {
    if (!(FONT_KINDS as readonly string[]).includes(kind)) throw new Error(`${kind} is not a kind of text a theme gives a font`)
    if (!isFontName(name)) throw new Error(`the ${kind} font must be the name of a font, got ${String(name)}`)
    vars[`--font-${kind}`] = `"${name}"`
  }
  return vars
}
