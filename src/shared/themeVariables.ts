// A theme file's colors as CSS variables (APP-14).
//
// tailwind.config.js runs this at build time on the built-in themes, and the
// app runs it on a theme of the user's own when one is loaded or saved
// (src/renderer/src/themes/custom.ts), so a saved theme is drawn by the same
// code as a built-in one. It lived in tailwind.config.js until 2026-12-13.
//
// Every color the app's classes use is a CSS variable. The default theme,
// Slate, defines all of them; any other built-in theme lists only what it
// changes, and what it leaves out comes from Slate, which is why every
// function here takes Slate beside the theme.
//
// Surfaces: a set of names by what a surface is for (the theme file's
// `surfaces`): page, sidebar, panel, card, field, well, fill, chip. A surface
// takes its color from a ramp: one shade of it (`{ "ramp": "surface",
// "shade": "900" }`), optionally with its own opacity (`"alpha": 0.2`). Its
// variable points at the ramp's (`--c-page: var(--c-surface-900)`), so a
// surface follows its ramp, and the opacity is a second variable
// (`--c-fill-a`) that the class multiplies in. A color of its own, as a hex
// value or `{ "color", "alpha" }`, still works; the texture ink is written
// that way. The overlay and the strengths of text name their colors the
// same way, as a shade of a ramp.
//
// A color family is a ramp, written as three colors: its lightest, middle
// and darkest shade, from which the eleven shades are worked out
// (themeRamp.ts). Another theme that changes a ramp gives the colors it
// changes; the rest come from Slate. (Text and the accent were lists of
// shades until 2026-12-16.)
import { dotShade, generateRamp, isLightColor, isRampHandles, runsDarkToLight, tagRamp, RAMP_STOPS, type RampHandles } from './themeRamp'
import { overlayOpacities, fillOpacities, FILL_MAX } from './themeOverlay'
import { GRID_DEFAULT, gridVariables, readGrid } from './themeGrid'
import { buttonVariables, chipVariables, BUTTON_KINDS, type ButtonKind, type ButtonSetting } from './themeButtons'
import { STEPPED_SURFACES, SURFACE_MAX } from './themeSurfaces'
import { SHAPED, resolveCorners, shapeVariables, resolveBorder, heldBorder, borderVariables, resolveMark, markVariables, type ShapedName } from './themeShapes'
import { fontVariables } from './themeFonts'
import type { ThemeFile } from './themeFile'

type Variables = Record<string, string>

/** A color as it stands once Slate has filled in what a theme leaves out:
 *  a shade of a ramp, or a color of its own. */
interface Resolved {
  color?: string
  ramp?: string
  shade?: string | number
  alpha?: number
}

const channels = (hex: unknown, where: string): string => {
  if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`theme color ${where} must be a six-digit hex value, got ${String(hex)}`)
  const n = parseInt(hex.slice(1), 16)
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`
}

/** The eleven shades of a family, worked out from the three colors a theme
 *  gives it, with Slate's for the ones the theme leaves out. */
export function familyShades(slate: ThemeFile, themeId: string, family: string, value: Partial<RampHandles>): Record<string, string> {
  const base = slate.colors?.[family]
  if (!isRampHandles(base)) throw new Error(`theme ${themeId}: it sets the ramp ${family}, which the default theme does not define`)
  for (const key of Object.keys(value)) {
    if (!['from', 'mid', 'to'].includes(key)) throw new Error(`theme ${themeId}: ${family} is built from three colors (from, mid, to); ${key} is not one of them`)
  }
  return generateRamp({ ...base, ...value })
}

/** Whether a family's ramp runs from dark to light in a theme (a light
 *  theme writes its ramps that way: runsDarkToLight in themeRamp.ts), with
 *  Slate's colors for the ones the theme leaves out. */
function rampRuns(slate: ThemeFile, theme: ThemeFile, family: string): boolean {
  const handles = { ...slate.colors?.[family], ...theme.colors?.[family] }
  return isRampHandles(handles) && runsDarkToLight(handles)
}

// The tag palette has a section of its own in the theme file, `tags`: one
// color per tag color. A tag's shades are worked out from that one color
// (tagRamp), so changing a color ramp does not recolor every tag and a tag
// can never be given a ramp that swings between colors. The classes read
// `tag-<name>-<shade>`.
function tagVariables(slate: ThemeFile, theme: ThemeFile): Variables {
  const vars: Variables = {}
  // A tag has one color and no ends of its own: its shades run the way the
  // theme's surfaces do.
  const darkToLight = rampRuns(slate, theme, 'surface')
  for (const [name, color] of Object.entries(theme.tags ?? {})) {
    if (typeof color !== 'string') throw new Error(`theme ${theme.id}: tag color ${name} is one hex value`)
    for (const [shade, hex] of Object.entries(tagRamp(color, darkToLight))) vars[`--c-tag-${name}-${shade}`] = channels(hex, `${theme.id} tags.${name}`)
  }
  return vars
}

// A surface as a theme gives it, with what it leaves out. One written as a
// shade of a ramp takes the parts it does not give from Slate's.
function surfaceOf(slate: ThemeFile, theme: ThemeFile, name: string): Resolved {
  const value = theme.surfaces?.[name]
  if (typeof value === 'string') return { color: value, alpha: 1 }
  if (value && 'color' in value && value.color !== undefined) return { ...value, alpha: value.alpha ?? 1 }
  const base = slate.surfaces?.[name]
  return { alpha: 1, ...(base && typeof base === 'object' && 'ramp' in base && base.ramp !== undefined ? base : {}), ...value }
}

// The color of a surface or of the overlay, as the value of its variable:
// the variable of the ramp shade it names, or its own color's channels.
function colorOf(slate: ThemeFile, value: Resolved, where: string): string {
  if (value.ramp === undefined) return channels(value.color, where)
  if (!slate.colors?.[value.ramp] || !(RAMP_STOPS as readonly string[]).includes(String(value.shade))) throw new Error(`${where}: ${value.ramp} ${value.shade} is not a shade of a ramp`)
  return `var(--c-${value.ramp}-${value.shade})`
}

// The overlay: the lines, the hover tint and the grid of the thumbnail
// editor's canvas (the theme file's `overlay`). Each is a shade of a ramp
// and an opacity (for the lines, that of the standard border; a grid at 0
// is no grid). The steps of the lines are worked out from it
// (themeOverlay.ts), and all are used as ordinary color classes
// (border-line-soft, focus:bg-hover); the hover tint is also what the
// `hover-layer` class draws (index.css), which every pointer hover uses.
function overlayVariables(slate: ThemeFile, theme: ThemeFile): Variables {
  const vars: Variables = {}
  const overlay = theme.overlay
  if (!overlay) return vars
  // A part that gives a color of its own wins over the ramp shade it would
  // take from Slate.
  const part = (name: 'line' | 'hover' | 'grid'): Resolved & { opacity?: number } => ({ ...slate.overlay?.[name], ...overlay[name] })
  const pick = (name: 'line' | 'hover' | 'grid'): Resolved => (overlay[name]?.color !== undefined ? { color: overlay[name]?.color } : part(name))
  const opacities = overlayOpacities({ line: part('line').opacity as number, hover: part('hover').opacity as number })
  for (const [name, alpha] of Object.entries(opacities)) {
    vars[`--c-${name}`] = colorOf(slate, pick(name === 'hover' ? 'hover' : 'line'), `${theme.id} overlay ${name}`)
    vars[`--c-${name}-a`] = String(alpha)
  }
  // The canvas grid is drawn by one class (`canvas-grid`, index.css), in its
  // own shade at its own opacity, as the pattern the theme gives it
  // (themeGrid.ts).
  const grid = part('grid').opacity
  if (grid !== undefined) {
    if (typeof grid !== 'number' || !(grid >= 0 && grid <= 1)) throw new Error(`the grid's opacity must be a number from 0 to 1, got ${String(grid)}`)
    vars['--c-grid'] = colorOf(slate, pick('grid'), `${theme.id} overlay grid`)
    vars['--c-grid-a'] = String(grid)
    const pattern = readGrid({ ...slate.overlay?.grid, ...overlay.grid }, GRID_DEFAULT)
    if (typeof pattern === 'string') throw new Error(`the grid's ${pattern}`)
    Object.assign(vars, gridVariables(pattern))
  }
  return vars
}

// Fill is a surface: a see-through color with its own opacity
// (`surfaces.fill`). Its fainter and stronger steps, fill-soft and
// fill-strong, follow that opacity as the lines' steps follow theirs.
function fillVariables(slate: ThemeFile, theme: ThemeFile): Variables {
  const vars: Variables = {}
  if (theme.surfaces?.fill === undefined) return vars
  const fill = surfaceOf(slate, theme, 'fill')
  const color = colorOf(slate, fill, `${theme.id} surfaces.fill`)
  for (const [name, alpha] of Object.entries(fillOpacities(fill.alpha as number))) {
    vars[`--c-${name}`] = color
    vars[`--c-${name}-a`] = String(alpha)
  }
  return vars
}

// The plain tags are a surface too (`surfaces.chip`): one shade of a ramp
// and the opacity of their fill. Their outline and their text are worked
// out from it, as a Glass button's are (themeButtons.ts).
function plainTagVariables(slate: ThemeFile, theme: ThemeFile): Variables {
  if (theme.surfaces?.chip === undefined) return {}
  const { ramp, shade, alpha } = surfaceOf(slate, theme, 'chip')
  if (ramp === undefined) throw new Error(`theme ${theme.id}: the plain tags need a shade of a ramp`)
  return chipVariables({ ramp, shade: String(shade), alpha: alpha ?? 1 }, rampRuns(slate, theme, ramp))
}

// Buttons: a theme says how each kind of button looks (the theme file's
// `buttons`): Solid or Glass, one shade of one ramp as its color, and for
// Glass the opacity of its fill. themeButtons.ts turns that into the
// variables of that kind (`--btn-primary-fill` and so on), which point at
// the ramp's own variables. The class `btn-<kind>` hands them to a button
// and `btn-look` (index.css) draws it.
function buttonsVariables(slate: ThemeFile, theme: ThemeFile): Variables {
  const vars: Variables = {}
  for (const [kind, value] of Object.entries(theme.buttons ?? {})) {
    if (!(BUTTON_KINDS as readonly string[]).includes(kind)) throw new Error(`theme ${theme.id}: ${kind} is not a kind of button`)
    const setting = { ...slate.buttons?.[kind], ...value } as ButtonSetting
    if (!slate.colors?.[setting.ramp]) throw new Error(`theme ${theme.id}: the ${kind} button needs a ramp, and ${setting.ramp} is not one`)
    Object.assign(vars, buttonVariables(kind as ButtonKind, setting, rampRuns(slate, theme, setting.ramp)))
  }
  return vars
}

// Shapes: what has a shape (the theme file's `shapes`: buttons, checkboxes,
// tags, other tags, cards, notes, dialogs and menus): the kind of corner and its size,
// for all four corners or each on its own, and how thick the border is, for
// all four sides or each on its own. themeShapes.ts turns that into the
// variables the shape classes read (`btn-shape`, `card-shape` and so on).
function shapesVariables(slate: ThemeFile, theme: ThemeFile): Variables {
  const vars: Variables = {}
  for (const [name, value] of Object.entries(theme.shapes ?? {})) {
    if (!(SHAPED as readonly string[]).includes(name)) throw new Error(`theme ${theme.id}: ${name} is not something a theme gives a shape`)
    const base = slate.shapes?.[name]
    Object.assign(vars, shapeVariables(name as ShapedName, resolveCorners(value, base ? resolveCorners(base) : undefined)))
    Object.assign(vars, borderVariables(name as ShapedName, heldBorder(name as ShapedName, resolveBorder(value, base ? resolveBorder(base) : undefined))))
    if (name === 'checkbox') Object.assign(vars, markVariables(resolveMark(value, resolveMark(base))))
  }
  return vars
}

// Text: the strengths of text have names (the theme file's `text`): strong,
// primary, label, secondary, muted and faint. Each is one shade of a ramp,
// as a surface is, and is used as an ordinary color class (`text-secondary`,
// `hover:text-primary`, `placeholder-muted`).
function textVariables(slate: ThemeFile, theme: ThemeFile): Variables {
  const vars: Variables = {}
  for (const [name, value] of Object.entries(theme.text ?? {})) {
    if (!slate.text || !(name in slate.text)) throw new Error(`theme ${theme.id}: ${name} is not a name for text`)
    vars[`--c-${name}`] = colorOf(slate, { ...slate.text[name], ...value }, `${theme.id} text.${name}`)
  }
  return vars
}

/** A theme file's colors as CSS variables, name to value. A theme that
 *  gives only part of what Slate has gives only those variables. */
export function themeVariables(slate: ThemeFile, theme: ThemeFile): Variables {
  const vars: Variables = {}
  for (const name of Object.keys(theme.surfaces ?? {})) {
    const value = surfaceOf(slate, theme, name)
    // A surface with fainter steps may go past 1: past it the steps keep
    // rising until the faintest is full too.
    const max = name === 'fill' ? FILL_MAX : (STEPPED_SURFACES as readonly string[]).includes(name) ? SURFACE_MAX : 1
    if (typeof value.alpha !== 'number' || value.alpha < 0 || value.alpha > max) throw new Error(`theme surface ${theme.id} ${name} needs an alpha from 0 to ${max}`)
    vars[`--c-${name}`] = colorOf(slate, value, `${theme.id} surfaces.${name}`)
    vars[`--c-${name}-a`] = String(value.alpha)
  }
  for (const [family, value] of Object.entries(theme.colors ?? {})) {
    if (family.startsWith('tag-')) throw new Error(`theme ${theme.id}: ${family} belongs in the tags section`)
    for (const [shade, hex] of Object.entries(familyShades(slate, theme.id, family, value))) vars[`--c-${family}-${shade}`] = channels(hex, `${theme.id} ${family}.${shade}`)
    // The family's dot: one of its shades, by the way the ramp runs
    // (dotShade in themeRamp.ts).
    vars[`--c-${family}-dot`] = `var(--c-${family}-${dotShade(rampRuns(slate, theme, family))})`
  }
  // Whether the page is light, as a number the stylesheet can count with
  // (`--page-light`: 1 or 0, from the lightness of the page's own color at
  // one half). The checkerboards and how far a switched-off control is
  // dimmed go by it (index.css), and so does what the browser draws itself,
  // such as the list of a select box (`--color-scheme`).
  const page = surfaceOf(slate, theme, 'page')
  const pageRamp = page.ramp !== undefined ? theme.colors?.[page.ramp] : undefined
  if (theme.surfaces?.page !== undefined || pageRamp) {
    const hex = page.ramp !== undefined ? familyShades(slate, theme.id, page.ramp, pageRamp ?? {})[String(page.shade)] : page.color
    if (typeof hex !== 'string') throw new Error(`theme ${theme.id}: the page needs a color`)
    const light = isLightColor(hex)
    vars['--page-light'] = light ? '1' : '0'
    vars['--color-scheme'] = light ? 'light' : 'dark'
  }
  return { ...vars, ...textVariables(slate, theme), ...tagVariables(slate, theme), ...overlayVariables(slate, theme), ...fillVariables(slate, theme), ...plainTagVariables(slate, theme), ...buttonsVariables(slate, theme), ...shapesVariables(slate, theme), ...fontVariables(theme.fonts ?? {}) }
}

// What a variable's value may look like: a color's three channels, a
// pointer at another variable, a number, a length in pixels, a corner
// shape, `light` or `dark` (the color scheme), `initial`, `none`, `normal`,
// the name of a font between double quotes (themeFonts.ts says what a name
// may hold) with the name of its font rule before it, or a list of a font's
// axes, each a tag of four letters or digits between double quotes and a
// number.
const FONT_NAME = '[\\p{L}\\p{N}](?:[\\p{L}\\p{N} ._-]{0,62}[\\p{L}\\p{N}])?'
const AXIS = '"[A-Za-z0-9]{4}" -?\\d+(\\.\\d+)?'
const SAFE_VALUE = new RegExp(`^(\\d{1,3} \\d{1,3} \\d{1,3}|var\\(--[a-z0-9-]+\\)|\\d+(\\.\\d+)?(e-?\\d+)?|-?\\d+(\\.\\d+)?px|round|squircle|bevel|scoop|notch|light|dark|initial|none|normal|("sm-var ${FONT_NAME}", )?"${FONT_NAME}"|${AXIS}(, ${AXIS})*)$`, 'u')

/** The CSS rule that gives a theme of the user's own its colors while the
 *  app runs: its variables under `:root[data-theme="<id>"]`, as a built-in
 *  theme has them in the stylesheet. Throws if a name is not one of Slate's
 *  variables or a value is not of a kind a variable holds, so nothing from
 *  a file can reach the page as anything but a color. */
export function themeRule(slate: ThemeFile, id: string, theme: ThemeFile): string {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`${id} is not a theme id`)
  const known = themeVariables(slate, slate)
  const lines: string[] = []
  for (const [name, value] of Object.entries(themeVariables(slate, theme))) {
    if (!(name in known)) throw new Error(`the theme sets ${name}, which the default theme does not define`)
    if (!SAFE_VALUE.test(value)) throw new Error(`the theme gives ${name} a value that is not a color or a number`)
    lines.push(`${name}:${value};`)
  }
  return `:root[data-theme="${id}"]{${lines.join('')}}`
}
