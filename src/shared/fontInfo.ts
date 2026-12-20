// What a font family can do, put together from the facts of its faces
// (APP-88). The reading of the font files is the renderer's
// (src/renderer/src/lib/fontInfo.ts); this part is kept apart so it can be
// tested.
//
// It also says how the browser is told to open an installed variable font
// itself (themeFonts.ts says why): which of the family's styles to open,
// and where on the font's axes that style stands. A family the system
// lists can be a slice of a font ("Segoe UI Variable Display" is one font
// at an optical size of 36, "Recursive Mono Casual" one at two of its axes'
// ends), and a font opened by one of its styles' names comes at the file's
// default all the same (measured 2026-12-20), so the rule has to carry the
// slice's values. With them the font is drawn exactly as the system's
// family is (checked by pixels for Bahnschrift, Segoe UI Variable, Sitka,
// Fraunces and Recursive, bold and italic included).
//
// A family that is installed both as fixed styles and as a variable font
// (JetBrains Mono, with its static files beside the variable one) gets no
// rule: the two are different files under the same names, the system draws
// the fixed ones where it has them, and a rule could open either (measured:
// a rule for such a family drew bold text regular). It stays a family of
// fixed styles, as the system draws it.

import { fontAlias, isAxisTag, isFontName, roundAxis, OWN_AXES } from './themeFonts'

/** One axis of a variable font. */
export interface FontAxis {
  tag: string
  min: number
  max: number
  /** For a family: the value its regular style has. For a file: the file's own default. */
  default: number
}

/** One face of the font rule that has the browser open a family's variable
 *  font: for upright text, or for italic text. */
export interface AliasFace {
  /** The names the installed font answers to: the style's full name and
   *  its PostScript name. */
  names: string[]
  /** The two ends of the weight axis, or null without one. */
  weight: [number, number] | null
  italic: boolean
  /** How far the font slants by itself, in degrees, when it has an axis
   *  for that and no italic style of its own. */
  slant: number | null
  /** Where the style stands on the font's other axes. */
  coords: Record<string, number>
}

export interface FontInfo {
  /** The weights the family has, lightest first. A static family: one per
   *  style. A variable font: the two ends of its weight axis, and every
   *  weight between them can be drawn. */
  weights: number[]
  /** The family has a weight axis. */
  variable: boolean
  /** Every letter is as wide as every other. */
  monospace: boolean
  /** The family has italic styles, or a variable font an axis that slants it. */
  italic: boolean
  /** The axes of a variable font other than weight (`wdth`, `slnt`,
   *  `MONO`), each with its two ends and the value the family's regular
   *  style has. */
  axes: FontAxis[]
  /** The faces of the family's font rule, or null for a family without a
   *  variable font. */
  alias: AliasFace[] | null
  /** The family is installed as fixed styles and as a variable font as
   *  well, and is drawn as the fixed styles. */
  mixed: boolean
}

/** What one font file says about its face. */
export interface FaceFacts {
  /** OS/2.usWeightClass, or null when the file has no such table. */
  weight: number | null
  italic: boolean
  /** post.isFixedPitch. */
  fixedPitch: boolean
  /** The `fvar` table's axes. */
  axes: FontAxis[]
  /** The face as the system lists it: its style ("Bold", "Display
   *  Semibold"), its full name and its PostScript name. */
  style: string
  fullName: string
  postscriptName: string
  /** The styles the file names itself (the `fvar` table's instances), each
   *  with its place on every axis. */
  instances: { name: string; coords: Record<string, number> }[]
  /** The names the file gives to places on its axes (the `STAT` table):
   *  "Display" for an optical size of 36, "Condensed" for a width of 75.
   *  `elided` marks the name a style leaves out of its own, which is the
   *  place a style has when it names none ("Regular"). */
  places: { name: string; elided: boolean; coords: Record<string, number> }[]
}

/** A name as its words, lowercase, with a space at both ends, so that one
 *  name can be looked for in another as whole words. */
const words = (text: string): string => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `

/** Where a face stands on each axis of its font. The system names a face
 *  by a style of the file's own where the file has it under that name;
 *  otherwise by the names the file gives to places on its axes, some of
 *  them in the family's name ("Fraunces 9pt") and some in the style's
 *  ("Black Italic"). An axis nothing is said about stands at the place
 *  whose name is left out, or at the file's default. */
export function faceCoords(face: FaceFacts, family: string): Record<string, number> {
  const coords: Record<string, number> = Object.fromEntries(face.axes.map(axis => [axis.tag, axis.default]))
  const style = words(face.style)
  const named = face.instances.find(instance => words(instance.name) === style)
  if (named) return { ...coords, ...named.coords }
  const said = words(`${family} ${face.style}`)
  for (const axis of face.axes) {
    const own = face.places.filter(place => axis.tag in place.coords && place.name.trim())
    // The longest name wins: "Semi Wide" before "Wide".
    const match = own.filter(place => said.includes(words(place.name))).sort((a, b) => b.name.length - a.name.length)[0] ?? own.find(place => place.elided)
    if (match) coords[axis.tag] = match.coords[axis.tag]
  }
  return coords
}

interface Placed { face: FaceFacts; coords: Record<string, number>; italic: boolean }

const isItalic = (face: FaceFacts, coords: Record<string, number>): boolean =>
  face.italic || (coords.slnt ?? 0) !== 0 || (coords.ital ?? 0) !== 0 || /\s(italic|oblique)\s/.test(words(face.style))

/** The faces of a family that come from a variable font, each with its
 *  place on the axes. */
function variableFaces(family: string, faces: FaceFacts[]): Placed[] {
  return faces.filter(face => face.axes.length).map(face => { const coords = faceCoords(face, family); return { face, coords, italic: isItalic(face, coords) } })
}

/** The style nearest to regular: weight 400 first, then the width `beside`
 *  has (or the normal one), then the one named as the family is. */
function regularOf(list: Placed[], family: string, beside?: Placed): Placed {
  const width = beside?.coords.wdth ?? 100
  const far = (p: Placed): number => Math.abs((p.coords.wght ?? p.face.weight ?? 400) - 400) * 1000 + Math.abs((p.coords.wdth ?? 100) - width) + (p.face.fullName === family ? 0 : 0.5)
  return list.reduce((best, p) => (far(p) < far(best) ? p : best))
}

/** A place on an axis as a rule carries it: finer than a theme's values,
 *  so a style is drawn exactly where the font has it. */
const exact = (value: number): number => Math.round(value * 10000) / 10000

function aliasFace(placed: Placed, italic: boolean, slant: number | null): AliasFace | null {
  // The PostScript name first: it is the one fewer other fonts share.
  const names = [...new Set([placed.face.postscriptName, placed.face.fullName])].filter(isFontName)
  if (!names.length) return null
  const wght = placed.face.axes.find(axis => axis.tag === 'wght')
  const weight: [number, number] | null = wght && wght.max > wght.min ? [Math.max(1, Math.ceil(wght.min)), Math.min(1000, Math.floor(wght.max))] : null
  // The weight is the text's to set, and so is the slant of upright text.
  const coords = Object.fromEntries(Object.entries(placed.coords).filter(([tag]) => tag !== 'wght' && isAxisTag(tag) && (italic || !OWN_AXES.includes(tag))).map(([tag, value]) => [tag, exact(value)]))
  return { names, weight, italic, slant, coords }
}

/** The faces of a family's font rule: its regular style for upright text,
 *  and its regular italic style where it has one. Null for a family
 *  without a variable font, and for one that has fixed styles as well (see
 *  the top). */
export function aliasFaces(family: string, faces: FaceFacts[]): AliasFace[] | null {
  const placed = variableFaces(family, faces)
  if (!placed.length || placed.length < faces.length) return null
  const upright = placed.filter(p => !p.italic), italic = placed.filter(p => p.italic)
  const regular = regularOf(upright.length ? upright : italic, family)
  const slnt = regular.face.axes.find(axis => axis.tag === 'slnt')
  const slant = !italic.length && slnt && slnt.min < 0 ? Math.min(90, Math.round(-slnt.min)) : null
  const out = [aliasFace(regular, false, slant)]
  if (upright.length && italic.length) out.push(aliasFace(regularOf(italic, family, regular), true, null))
  const made = out.filter((face): face is AliasFace => face !== null)
  return made.length && !made[0].italic ? made : null
}

const isRange = (value: unknown): value is [number, number] =>
  Array.isArray(value) && value.length === 2 && value.every(n => Number.isInteger(n) && n >= 1 && n <= 1000) && value[0] < value[1]

/** Faces as they were remembered from an earlier run (lib/fontAlias.ts):
 *  checked as a whole before a rule is written from them. */
export function isAliasFaces(value: unknown): value is AliasFace[] {
  return Array.isArray(value) && value.length >= 1 && value.length <= 2 && value.every(face => {
    if (!face || typeof face !== 'object') return false
    const { names, weight, italic, slant, coords } = face as Partial<AliasFace>
    return Array.isArray(names) && names.length >= 1 && names.length <= 2 && names.every(isFontName)
      && (weight === null || isRange(weight)) && typeof italic === 'boolean'
      && (slant === null || (Number.isInteger(slant) && (slant as number) >= 1 && (slant as number) <= 90))
      && !!coords && typeof coords === 'object' && !Array.isArray(coords) && Object.keys(coords).length <= 16
      && Object.entries(coords).every(([tag, n]) => isAxisTag(tag) && typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 2000)
  })
}

/** The font rule of a family as CSS text: a face for each of `faces`, under
 *  the name a kind of text asks for first (`fontAlias`). Every part is
 *  checked again here, so nothing but names, tags and numbers gets into
 *  the text; a family or faces that do not pass give no rule. The family's
 *  own name stands after the rule's in a kind's list, so text is drawn from
 *  it until the rule's font has been opened (`swap`). */
export function aliasRules(family: string, faces: AliasFace[]): string {
  if (!isFontName(family) || !isAliasFaces(faces)) return ''
  return faces.map(face => [
    `font-family:"${fontAlias(family)}"`,
    `src:${face.names.map(name => `local("${name}")`).join(',')}`,
    ...(face.weight ? [`font-weight:${face.weight[0]} ${face.weight[1]}`] : []),
    `font-style:${face.italic ? 'italic' : face.slant ? `oblique 0deg ${face.slant}deg` : 'normal'}`,
    ...(Object.keys(face.coords).length ? [`font-variation-settings:${Object.entries(face.coords).map(([tag, value]) => `"${tag}" ${exact(value)}`).join(',')}`] : []),
    'font-display:swap',
  ].join(';')).map(body => `@font-face{${body}}`).join('\n')
}

/** Puts the facts of a family's faces together, or null when there are
 *  none. A weight axis decides alone: the styles of a variable font are
 *  points on it, and each of its files gives the same weight class. */
export function infoFromFaces(faces: FaceFacts[], family = ''): FontInfo | null {
  if (!faces.length) return null
  const placed = variableFaces(family, faces)
  const mixed = placed.length > 0 && placed.length < faces.length
  const monospace = faces.every(face => face.fixedPitch)
  // Without a rule (its styles have no name a rule could use) a variable
  // font is drawn as fixed styles like any other installed font.
  const alias = aliasFaces(family, faces)
  if (alias) {
    const upright = placed.filter(p => !p.italic)
    // The other axes as the family's regular style has them.
    const regular = regularOf(upright.length ? upright : placed, family)
    const axes: FontAxis[] = regular.face.axes.filter(axis => axis.tag !== 'wght')
      .map(axis => ({ tag: axis.tag, min: roundAxis(axis.min), max: roundAxis(axis.max), default: roundAxis(regular.coords[axis.tag] ?? axis.default) }))
    const italic = placed.some(p => p.italic) || axes.some(axis => axis.tag === 'ital' || axis.tag === 'slnt')
    const wght = faces.flatMap(face => face.axes).filter(axis => axis.tag === 'wght')
    if (wght.length) {
      const min = Math.round(Math.min(...wght.map(axis => axis.min))), max = Math.round(Math.max(...wght.map(axis => axis.max)))
      return { weights: min === max ? [min] : [min, max], variable: min !== max, monospace, italic, axes, alias, mixed }
    }
    // A variable font without a weight axis has the one weight its file says.
    const one = faces.map(face => face.weight).find((w): w is number => w !== null && w >= 1 && w <= 1000) ?? 400
    return { weights: [one], variable: false, monospace, italic, axes, alias, mixed }
  }
  // Fixed styles. A style that comes from a variable font, in a family that
  // has fixed ones too, counts as the fixed style it is listed as: its
  // weight is its place on the weight axis.
  const styles = faces.map(face => {
    const at = face.axes.length ? placed.find(p => p.face === face) : undefined
    return { weight: at?.coords.wght !== undefined ? Math.round(at.coords.wght) : face.weight, italic: at ? at.italic : face.italic }
  })
  // The upright styles say what regular text can be; a family that has
  // only italic ones is taken as it is.
  const plain = styles.filter(style => !style.italic)
  const weights = [...new Set((plain.length ? plain : styles).map(style => style.weight).filter((w): w is number => w !== null && w >= 1 && w <= 1000))].sort((a, b) => a - b)
  return { weights: weights.length ? weights : [400], variable: false, monospace, italic: styles.some(style => style.italic), axes: [], alias: null, mixed }
}

/** The weight nearest to `weight` that the family has: any weight inside a
 *  variable font's range, one of a static family's own otherwise. With
 *  nothing known about the family the weight stays as it is. */
export function nearestWeight(info: FontInfo | null, weight: number): number {
  if (!info || !info.weights.length) return weight
  if (info.variable) return Math.min(info.weights[info.weights.length - 1], Math.max(info.weights[0], weight))
  return info.weights.reduce((best, w) => (Math.abs(w - weight) < Math.abs(best - weight) ? w : best))
}
