// A theme file, typed, and the check a theme of the user's own goes through
// (APP-14).
//
// A built-in theme is a JSON file in src/renderer/src/themes that the build
// reads. A theme of the user's own is a file of the same shape in the
// `themes` folder beside the app's settings, read while the app runs. It can
// come from anywhere (an import, an edit by hand), so nothing of it is
// trusted: `completeThemeFile` takes it apart and puts together a file that
// holds only names the default theme has, each with a value of the kind the
// default theme has there. That file is whole (it gives every value), so a
// later change to the default theme does not move a saved one.
//
// The file says which form it has (`format`). A file from outside comes in
// through `readThemeFile`, which refuses one of a newer form than the app
// knows and brings an older one to today's form first (APP-91). The rules
// for changing the form are in ~style_guide.md, "Changing the form of the
// theme file".
import type { RampHandles } from './themeRamp'
import { LINE_MAX, FILL_MAX } from './themeOverlay'
import { GRID_DEFAULT, gridOfFile } from './themeGrid'
import { BUTTON_KINDS, BUTTON_LOOKS, BUTTON_SHADES } from './themeButtons'
import { STEPPED_SURFACES, SURFACE_MAX } from './themeSurfaces'
import { FONT_KINDS, PLAIN_FONT, readFont, type FontValue } from './themeFonts'
import { SHAPED, CHECK_MARKS, isCheckMark, resolveMark, resolveCorners, checkCorners, radiusMax, shapeValueOf, resolveBorder, heldBorder, checkBorder, borderValueOf, borderMax, type ShapeValue } from './themeShapes'

/** A color named as one shade of a ramp (`{ ramp: 'surface', shade: '900' }`). */
export interface RampPick {
  ramp: string
  shade: string
}

/** A surface takes its color from a ramp, optionally with an opacity of its
 *  own. A color of its own (a hex value, or one with an opacity) still
 *  works: the texture ink is written that way. A built-in theme other than
 *  Slate may give only the parts of a pick it changes. */
export type SurfaceValue = string | { color: string; alpha: number } | (Partial<RampPick> & { alpha?: number })

export const isRampPick = (value: unknown): value is Partial<RampPick> & { alpha?: number } =>
  !!value && typeof value === 'object' && !('color' in value)

/** A part of the overlay: a shade of a ramp (or a color of its own) and an
 *  opacity. */
export type OverlayValue = Partial<RampPick> & { color?: string; opacity?: number }

export interface ThemeFile {
  id: string
  name: string
  /** Written into a theme of the user's own: which form of the file it is,
   *  so a version of the app can tell an older file from one it does not
   *  know yet. A file without it is of the first form. */
  format?: number
  surfaces?: Record<string, SurfaceValue>
  /** The strengths of text by name (strong, primary, label, secondary,
   *  muted, faint), each one shade of a ramp. Used as color classes
   *  (`text-secondary`). */
  text?: Record<string, Partial<RampPick>>
  /** The color ramps: each is three colors, its lightest, its middle and
   *  its darkest shade, from which all eleven shades are worked out
   *  (themeRamp.ts). A built-in theme other than Slate may give only the
   *  ones it changes. */
  colors?: Record<string, Partial<RampHandles>>
  /** The lines and the hover tint: each a shade of a ramp (or a `color` of
   *  its own) and an `opacity`: that of the standard border for the lines
   *  (it may go past 1), and from 0 to 1 for the hover. See
   *  src/shared/themeOverlay.ts. The faint fills are a surface, `fill`.
   *  The canvas grid is drawn in the color of the lines, and has an
   *  opacity of its own, a pattern, a spacing and a thickness
   *  (src/shared/themeGrid.ts). */
  overlay?: Partial<Record<'line' | 'hover', OverlayValue>> & { grid?: { opacity?: number; pattern?: string; spacing?: number; thickness?: number } }
  /** The tag palette: one color per tag color, apart from `colors` so that
   *  changing a color ramp does not recolor every tag. A tag's shades are
   *  worked out from its one color and used as `tag-<name>-<shade>`. */
  tags?: Record<string, string>
  /** How each kind of button looks (primary, secondary, danger, success):
   *  `look` is solid or glass, `ramp` and `shade` name its color, and
   *  `opacity` (0 to 1) is how much of that color a Glass button's fill has.
   *  See src/shared/themeButtons.ts. */
  buttons?: Record<string, { look?: string; ramp?: string; shade?: string; opacity?: number }>
  /** The shape of what has one (buttons, inputs, checkboxes, tags, other tags, cards, notes,
   *  dialogs and menus): the kind of corner and its size in pixels, for all four corners or each on its own, and how
   *  thick the border is, for all four sides or each on its own. See
   *  src/shared/themeShapes.ts. */
  shapes?: Record<string, ShapeValue>
  /** The font of each kind of text (heading, body, data, input, tag): its
   *  family name, its size in percent, the weight of its regular text and
   *  the space between its letters. A file may give the name alone.
   *  See src/shared/themeFonts.ts. */
  fonts?: Record<string, Partial<FontValue> | string>
}

/** The form of the file this version of the app writes. */
export const THEME_FILE_FORMAT = 1

/** The longest name a theme may have. */
export const THEME_NAME_MAX = 60

/** How far a surface's opacity can go: past 1 where it has fainter steps,
 *  which then keep rising until they are full too. */
export const surfaceAlphaMax = (name: string): number =>
  name === 'fill' ? FILL_MAX : (STEPPED_SURFACES as readonly string[]).includes(name) ? SURFACE_MAX : 1

/** `newer` marks a file that is whole but of a form this version of the app
 *  does not know yet, so the caller can say that an update reads it. */
export type ThemeFileResult = { ok: true; file: ThemeFile } | { ok: false; error: string; newer?: true }

const HEX = /^#[0-9a-f]{6}$/i
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)

class Invalid extends Error {}
const bad = (where: string, need: string): never => { throw new Invalid(`${where} must be ${need}`) }

function hexAt(value: unknown, where: string): string {
  if (typeof value !== 'string' || !HEX.test(value)) return bad(where, 'a six-digit hex color, such as #1c2434')
  return value
}

function numberAt(value: unknown, where: string, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max) return bad(where, `a number from 0 to ${max}`)
  return value
}

function sectionAt(input: Record<string, unknown>, name: string): Record<string, unknown> | undefined {
  const value = input[name]
  if (value === undefined) return undefined
  if (!isObject(value)) return bad(name, 'a list of named values')
  return value
}

/** One step between two forms of the file: it is given what a file of
 *  format `n` holds and gives it back as format `n + 1`. What it is given
 *  is an object and nothing more is known about it (the check comes after
 *  the steps), so a step looks before it reads, and leaves alone what it
 *  does not change. */
export type FormatStep = (file: Record<string, unknown>) => Record<string, unknown>

/** The steps from every older form of the file to today's, by the format a
 *  step starts from. There is none yet: the first form is the only one. A
 *  step stays for good once files of its format exist, since a file of the
 *  first form has to pass through all of them. */
export const FORMAT_STEPS: Readonly<Record<number, FormatStep>> = {}

export const NEWER_THEME_FILE = 'The theme was made with a newer version of Stream Manager. Update the app to use it.'
const NOT_A_THEME = 'The file does not hold a theme.'

export type ThemeFormatResult = { ok: true; input: Record<string, unknown> } | { ok: false; error: string; newer?: true }

/** What a file holds, brought to today's form: a file of a newer format is
 *  refused, one of an older format goes through the steps between its
 *  format and today's, in order. A file that names no format is of the
 *  first one. `current` and `steps` are the app's own; the tests give
 *  others. */
export function toCurrentFormat(input: unknown, current: number = THEME_FILE_FORMAT, steps: Readonly<Record<number, FormatStep>> = FORMAT_STEPS): ThemeFormatResult {
  if (!isObject(input)) return { ok: false, error: NOT_A_THEME }
  const format = input.format === undefined ? 1 : input.format
  if (typeof format !== 'number' || !Number.isInteger(format) || format < 1) return { ok: false, error: 'format must be a whole number, 1 or higher.' }
  if (format > current) return { ok: false, error: NEWER_THEME_FILE, newer: true }
  let file = input
  for (let n = format; n < current; n++) {
    // A step that is missing or that trips over the file: the file cannot
    // be read. The tests see to it that every older format has its step.
    try {
      const next = Object.hasOwn(steps, n) ? steps[n](file) : null
      if (!isObject(next)) return { ok: false, error: NOT_A_THEME }
      file = next
    } catch {
      return { ok: false, error: NOT_A_THEME }
    }
  }
  return { ok: true, input: file }
}

/** A theme file that comes from outside the running app (the themes
 *  folder, the note of the last run, an import): brought to today's form,
 *  then checked and made whole. */
export function readThemeFile(slate: ThemeFile, input: unknown): ThemeFileResult {
  const current = toCurrentFormat(input)
  return current.ok ? completeThemeFile(slate, current.input) : current
}

/** A theme in today's form, checked and made whole against the default
 *  theme: every name the default theme has, with the file's value where it
 *  gives a valid one and the default theme's where it gives none. A value
 *  that is not valid refuses the whole file, with a sentence that says
 *  which one. Names the default theme does not have are left out. `id` is
 *  left empty: the caller knows which file this is. The format the input
 *  names is not looked at: a file from outside goes through
 *  `readThemeFile`. */
export function completeThemeFile(slate: ThemeFile, input: unknown): ThemeFileResult {
  try {
    if (!isObject(input)) return { ok: false, error: NOT_A_THEME }

    // The ramps a color can be picked from.
    const ramps = new Set(Object.keys(slate.colors ?? {}))
    const pickAt = (value: Record<string, unknown>, where: string): RampPick => {
      if (typeof value.ramp !== 'string' || !ramps.has(value.ramp)) return bad(`${where}.ramp`, `one of the ramps (${[...ramps].join(', ')})`)
      const shade = typeof value.shade === 'number' ? String(value.shade) : value.shade
      if (typeof shade !== 'string' || !(BUTTON_SHADES as readonly string[]).includes(shade)) return bad(`${where}.shade`, `one of the shades (${BUTTON_SHADES.join(', ')})`)
      return { ramp: value.ramp, shade }
    }

    const surfaces: Record<string, SurfaceValue> = {}
    const givenSurfaces = sectionAt(input, 'surfaces')
    for (const [name, base] of Object.entries(slate.surfaces ?? {})) {
      const where = `surfaces.${name}`
      const own = givenSurfaces?.[name]
      const max = surfaceAlphaMax(name)
      // A surface has the form the default theme gives it: a shade of a
      // ramp, or (the texture ink) a color of its own. The editor shows a
      // surface as a shade of a ramp, so a color of its own could not be
      // shown or changed there.
      if (isRampPick(base)) {
        if (own !== undefined && !isObject(own)) return bad(where, 'a ramp and a shade')
        if (isObject(own) && own.color !== undefined) return bad(where, 'a ramp and a shade, not a color of its own')
        const merged: Record<string, unknown> = { ...base, ...own }
        surfaces[name] = { ...pickAt(merged, where), ...(merged.alpha !== undefined ? { alpha: numberAt(merged.alpha, `${where}.alpha`, max) } : {}) }
        continue
      }
      const baseColor = typeof base === 'string' ? { color: base, alpha: 1 } : base
      if (own === undefined) { surfaces[name] = { ...baseColor }; continue }
      if (typeof own === 'string') { surfaces[name] = { color: hexAt(own, where), alpha: 1 }; continue }
      if (!isObject(own)) return bad(where, 'a color')
      surfaces[name] = {
        color: own.color === undefined ? baseColor.color : hexAt(own.color, `${where}.color`),
        alpha: own.alpha === undefined ? baseColor.alpha : numberAt(own.alpha, `${where}.alpha`, max),
      }
    }

    const text: Record<string, RampPick> = {}
    const givenText = sectionAt(input, 'text')
    for (const [name, base] of Object.entries(slate.text ?? {})) {
      const own = givenText?.[name]
      if (own !== undefined && !isObject(own)) return bad(`text.${name}`, 'a ramp and a shade')
      text[name] = pickAt({ ...base, ...own }, `text.${name}`)
    }

    const overlay: NonNullable<ThemeFile['overlay']> = {}
    const givenOverlay = sectionAt(input, 'overlay')
    for (const part of ['line', 'hover'] as const) {
      const own = givenOverlay?.[part]
      if (own !== undefined && !isObject(own)) return bad(`overlay.${part}`, 'a ramp, a shade and an opacity')
      if (isObject(own) && own.color !== undefined) return bad(`overlay.${part}`, 'a ramp and a shade, not a color of its own')
      const merged: Record<string, unknown> = { ...slate.overlay?.[part], ...own }
      overlay[part] = { ...pickAt(merged, `overlay.${part}`), opacity: numberAt(merged.opacity, `overlay.${part}.opacity`, part === 'line' ? LINE_MAX : 1) }
    }
    // The canvas grid (themeGrid.ts): its opacity, its pattern, its spacing
    // and its thickness. What a file leaves out is the default theme's. A
    // ramp and a shade, which the grid had of its own until 2026-12-23, are
    // names the file no longer has: they are left out like any other.
    const slateGrid = gridOfFile(slate.overlay?.grid, GRID_DEFAULT)
    if (typeof slateGrid === 'string') throw new Error(`the default theme's grid is not valid: ${slateGrid}`)
    const ownGrid = givenOverlay?.grid
    if (ownGrid !== undefined && !isObject(ownGrid)) return bad('overlay.grid', 'an opacity, a pattern, a spacing and a thickness')
    const grid = gridOfFile(ownGrid, slateGrid)
    if (typeof grid === 'string') throw new Invalid(`overlay.grid.${grid}`)
    overlay.grid = grid

    const colors: NonNullable<ThemeFile['colors']> = {}
    const givenColors = sectionAt(input, 'colors')
    for (const [family, base] of Object.entries(slate.colors ?? {})) {
      const where = `colors.${family}`
      const own = givenColors?.[family]
      if (own !== undefined && !isObject(own)) return bad(where, 'three colors: from, mid and to')
      // Only the keys the default theme has there: the ramp's three colors.
      const out: Record<string, string> = {}
      for (const [key, value] of Object.entries(base)) out[key] = own?.[key] === undefined ? value : hexAt(own[key], `${where}.${key}`)
      colors[family] = out
    }

    const buttons: NonNullable<ThemeFile['buttons']> = {}
    const givenButtons = sectionAt(input, 'buttons')
    for (const kind of BUTTON_KINDS) {
      const base = slate.buttons?.[kind]
      if (!base) continue
      const where = `buttons.${kind}`
      const own = givenButtons?.[kind]
      if (own !== undefined && !isObject(own)) return bad(where, 'a look, a ramp, a shade and an opacity')
      const merged: Record<string, unknown> = { ...base, ...own }
      if (typeof merged.look !== 'string' || !(BUTTON_LOOKS as readonly string[]).includes(merged.look)) return bad(`${where}.look`, BUTTON_LOOKS.join(' or '))
      buttons[kind] = { look: merged.look, ...pickAt(merged, where), opacity: numberAt(merged.opacity, `${where}.opacity`, 1) }
    }

    const shapes: Record<string, ShapeValue> = {}
    const givenShapes = sectionAt(input, 'shapes')
    for (const name of SHAPED) {
      const base = slate.shapes?.[name]
      if (!base) continue
      const where = `shapes.${name}`
      const own = givenShapes?.[name]
      if (own !== undefined && !isObject(own)) return bad(where, 'a corner shape and a radius')
      if (isObject(own) && own.corners !== undefined && (!Array.isArray(own.corners) || own.corners.length !== 4 || !own.corners.every(isObject))) return bad(`${where}.corners`, 'four corners: top left, top right, bottom right, bottom left')
      if (isObject(own) && own.border !== undefined && typeof own.border !== 'number' && !(Array.isArray(own.border) && own.border.length === 4)) return bad(`${where}.border`, 'one thickness, or four: top, right, bottom, left')
      const corners = resolveCorners(own as ShapeValue | undefined, resolveCorners(base))
      const sides = heldBorder(name, resolveBorder(own as ShapeValue | undefined, resolveBorder(base)))
      const problem = checkCorners(corners, radiusMax(name)) ?? checkBorder(sides, borderMax(name))
      if (problem) throw new Invalid(`${where} ${problem}`)
      shapes[name] = { ...shapeValueOf(corners), border: borderValueOf(sides) }
      if (name === 'checkbox') {
        const mark = resolveMark(own as ShapeValue | undefined, resolveMark(base))
        if (!isCheckMark(mark)) return bad(`${where}.mark`, `one of the marks (${CHECK_MARKS.join(', ')})`)
        shapes[name].mark = mark
      }
    }

    // A theme file from before fonts could be set gets the default theme's.
    const fonts: Record<string, FontValue> = {}
    const givenFonts = sectionAt(input, 'fonts')
    for (const kind of FONT_KINDS) {
      if (slate.fonts?.[kind] === undefined) continue
      const base = readFont(slate.fonts[kind], PLAIN_FONT)
      if (typeof base === 'string') throw new Error(`the default theme's ${kind} font is not valid`)
      const own = readFont(givenFonts?.[kind], base)
      if (typeof own === 'string') return bad(`fonts.${kind}`, own)
      fonts[kind] = own
    }

    const tags: Record<string, string> = {}
    const givenTags = sectionAt(input, 'tags')
    for (const [name, base] of Object.entries(slate.tags ?? {})) tags[name] = givenTags?.[name] === undefined ? base : hexAt(givenTags[name], `tags.${name}`)

    const name = typeof input.name === 'string' ? input.name.trim().slice(0, THEME_NAME_MAX) : ''
    return { ok: true, file: { id: '', name, format: THEME_FILE_FORMAT, surfaces, text, overlay, colors, buttons, shapes, fonts, tags } }
  } catch (err) {
    if (err instanceof Invalid) return { ok: false, error: `${err.message}.` }
    throw err
  }
}
