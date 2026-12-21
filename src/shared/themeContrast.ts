// How well a theme's text reads on what it is drawn on (APP-89).
//
// The accessibility guidelines (WCAG) ask for a contrast of 4.5 to 1 between
// normal text and its background. This file works that out for a theme from
// its values alone, with no page to measure: every strength of text that is
// used for reading (strong, primary, label, secondary and muted; faint is
// for marks, not for text) on every pile of surfaces text is found on, and
// the label of every kind of button on the button.
//
// A surface can be see-through, so text sits on a pile of them: a field on
// a card on the page. The piles listed here are the ones the app has,
// counted on its pages and dialogs (2026-12-20). A theme editor that warns
// about a pile nothing is drawn on would warn for nothing, and one that
// leaves out a pile misses real text: the file cards of a stream are a
// faint Fill on a Well in the sidebar, which is where Light's muted text
// fell short while it passed everywhere else.
//
// The file also proposes how to mend a color that falls short: the nearest
// shade of its ramp that passes, or the smallest change of one of the
// ramp's three colors that lets it pass where it is.
//
// It is advice. Nothing here stops a theme from being saved.
import { generateRamp, runsDarkToLight, atLightness, lightnessOf, RAMP_STOPS, type RampHandles } from './themeRamp'
import { fillOpacities } from './themeOverlay'
import { SURFACE_STEPS } from './themeSurfaces'
import { buttonShades, BUTTON_KINDS, type ButtonKind, type ButtonSetting } from './themeButtons'
import { srgbToLinear, linearToSrgb, linearToOklab, oklabToLinear } from './oklab'
import type { ThemeFile } from './themeFile'

/** The contrast normal text should have with what it is drawn on. */
export const CONTRAST_TARGET = 4.5

/** The strengths of text that are judged, strongest first. */
export const JUDGED_TEXT = ['strong', 'primary', 'label', 'secondary', 'muted'] as const

export interface ContrastPick {
  ramp: string
  shade: string
}

/** What of a theme the contrast depends on, with nothing left out: every
 *  ramp's three colors, every surface and strength of text as a shade of a
 *  ramp, and every kind of button. */
export interface ContrastTheme {
  colors: Record<string, RampHandles>
  surfaces: Record<string, ContrastPick & { alpha: number }>
  text: Record<string, ContrastPick>
  buttons: Record<string, ButtonSetting>
}

/** One layer of a pile: a surface, or the fainter step of one. */
export type ContrastLayer = 'page' | 'sidebar' | 'panel' | 'card' | 'field' | 'well' | 'fill' | 'field-soft' | 'fill-soft'

/** The piles of surfaces text is drawn on, each from the bottom up. */
export const TEXT_STACKS: readonly (readonly ContrastLayer[])[] = [
  ['page'], ['sidebar'], ['panel'],
  ['page', 'card'], ['panel', 'card'],
  ['page', 'field'], ['page', 'card', 'field'], ['sidebar', 'field'], ['panel', 'field'],
  ['page', 'field-soft'], ['sidebar', 'field-soft'],
  ['page', 'well'], ['page', 'card', 'well'], ['sidebar', 'well'], ['panel', 'well'],
  ['page', 'fill'], ['sidebar', 'fill'], ['page', 'fill-soft'], ['sidebar', 'well', 'fill-soft'],
]

/** A full Fill marks a row that is chosen or pointed at, and what is
 *  written on one is secondary text or stronger. Muted text is found on its
 *  fainter step only (the file cards), so it is not judged on the full one:
 *  Slate's own muted text would fall short there, on a pile nothing puts it
 *  on. */
const MUTED_STACKS = TEXT_STACKS.filter(stack => stack[stack.length - 1] !== 'fill')

/** What a see-through button is drawn on. */
export const BUTTON_STACKS: readonly (readonly ContrastLayer[])[] = [['page'], ['sidebar'], ['panel'], ['page', 'card']]

/** One reading: the pile and the contrast on it. An empty pile is a
 *  button's own fill, which covers whatever is behind it. */
export interface ContrastOn {
  stack: readonly ContrastLayer[]
  ratio: number
}

/** A color's readings, weakest first. */
export interface ContrastRow {
  worst: number
  on: ContrastOn[]
}

export type ContrastRowId = { kind: 'text'; name: string } | { kind: 'button'; name: ButtonKind }

type Rgb = [number, number, number]
type Shades = Record<string, Record<string, string>>

const rgbOf = (hex: string): Rgb => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] }

/** A color at an opacity on top of another, as a browser lays it. */
const over = (top: Rgb, alpha: number, base: Rgb): Rgb => [0, 1, 2].map(i => top[i] * alpha + base[i] * (1 - alpha)) as Rgb

const luminance = (c: Rgb): number => 0.2126 * srgbToLinear(c[0] / 255) + 0.7152 * srgbToLinear(c[1] / 255) + 0.0722 * srgbToLinear(c[2] / 255)

/** The contrast of two colors, 1 to 21. */
function ratioOf(a: Rgb, b: Rgb): number {
  const x = luminance(a), y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/** The contrast of two colors given as hex values, 1 to 21. */
export const contrastRatio = (a: string, b: string): number => ratioOf(rgbOf(a), rgbOf(b))

/** Every ramp's eleven shades. */
function shadesOf(theme: ContrastTheme): Shades {
  const out: Shades = {}
  for (const [family, handles] of Object.entries(theme.colors)) out[family] = generateRamp(handles)
  return out
}

function shade(shades: Shades, pick: ContrastPick, what: string): Rgb {
  const hex = shades[pick.ramp]?.[pick.shade]
  if (!hex) throw new Error(`${what}: ${pick.ramp} ${pick.shade} is not a shade of a ramp`)
  return rgbOf(hex)
}

/** The color and the opacity of one layer. A fainter step has a share of
 *  its surface's opacity, and none is more than full (themeSurfaces.ts,
 *  themeOverlay.ts). */
function layer(theme: ContrastTheme, shades: Shades, name: ContrastLayer): { color: Rgb; alpha: number } {
  const base = name === 'field-soft' ? 'field' : name === 'fill-soft' ? 'fill' : name
  const surface = theme.surfaces[base]
  if (!surface) throw new Error(`the theme has no surface ${base}`)
  const alpha = name === 'field-soft' ? surface.alpha * SURFACE_STEPS.soft : name === 'fill-soft' ? fillOpacities(surface.alpha)['fill-soft'] : surface.alpha
  return { color: shade(shades, surface, `surface ${base}`), alpha: Math.min(1, Math.max(0, alpha)) }
}

/** What a pile of surfaces looks like, from the bottom up. Under the first
 *  there is nothing to see: page, sidebar and panel cover what is under
 *  them. */
function pile(theme: ContrastTheme, shades: Shades, stack: readonly ContrastLayer[]): Rgb {
  let seen: Rgb = [0, 0, 0]
  stack.forEach((name, i) => { const { color, alpha } = layer(theme, shades, name); seen = over(color, i === 0 ? 1 : alpha, seen) })
  return seen
}

const row = (on: ContrastOn[]): ContrastRow => {
  on.sort((a, b) => a.ratio - b.ratio)
  return { worst: on[0].ratio, on }
}

function textRow(theme: ContrastTheme, shades: Shades, name: string): ContrastRow {
  const pick = theme.text[name]
  if (!pick) throw new Error(`the theme has no text ${name}`)
  const color = shade(shades, pick, `text ${name}`)
  return row((name === 'muted' ? MUTED_STACKS : TEXT_STACKS).map(stack => ({ stack, ratio: ratioOf(color, pile(theme, shades, stack)) })))
}

function toLch(c: Rgb): [number, number, number] {
  const lab = [0, 0, 0]
  linearToOklab(srgbToLinear(c[0] / 255), srgbToLinear(c[1] / 255), srgbToLinear(c[2] / 255), lab)
  return [lab[0], Math.hypot(lab[1], lab[2]), Math.atan2(lab[2], lab[1])]
}

/** An OKLCH color as red, green and blue, each cut off at what a screen
 *  shows, which is what the browser does with a color it works out. */
function fromLch(L: number, C: number, h: number): Rgb {
  const linear = [0, 0, 0]
  oklabToLinear(L, C * Math.cos(h), C * Math.sin(h), linear)
  return linear.map(v => Math.min(255, Math.max(0, linearToSrgb(Math.min(1, Math.max(0, v))) * 255))) as Rgb
}

/** A button's label on the button. The stylesheet picks the label by how
 *  the button looks on the page (`btn-look` in index.css): its fill at its
 *  opacity over the page color is dark under an OKLCH lightness of 0.7.
 *  A Solid button then has a white label, or on a light fill a dark shade
 *  of the fill; a Glass one the lighter or the darker of its two text
 *  shades. A Solid fill covers what is behind it; a Glass one is read on
 *  every surface a button sits on. */
function buttonRow(theme: ContrastTheme, shades: Shades, kind: ButtonKind): ContrastRow {
  const setting = theme.buttons[kind]
  if (!setting) throw new Error(`the theme has no ${kind} button`)
  const handles = theme.colors[setting.ramp]
  if (!handles) throw new Error(`the ${kind} button needs a ramp, and ${setting.ramp} is not one`)
  const picks = buttonShades(setting, runsDarkToLight(handles))
  const of = (s: string): Rgb => shade(shades, { ramp: setting.ramp, shade: s }, `${kind} button`)
  const fill = of(picks.fill)
  const glass = setting.look === 'glass'
  const alpha = glass ? setting.opacity : 1
  const [L, C, h] = toLch(over(fill, alpha, pile(theme, shades, ['page'])))
  const dark = Math.min(1, Math.max(0, (0.7 - L) * 1000))
  if (!glass) return row([{ stack: [], ratio: ratioOf(fromLch(0.2 + 0.8 * dark, C * 0.4 * (1 - dark), h), fill) }])
  const label = of(dark >= 0.5 ? picks.inkLight : picks.inkDark)
  return row(BUTTON_STACKS.map(stack => ({ stack, ratio: ratioOf(label, over(fill, alpha, pile(theme, shades, stack))) })))
}

/** The readings of every judged strength of text and every kind of button. */
export interface ContrastReport {
  text: Record<string, ContrastRow>
  buttons: Record<ButtonKind, ContrastRow>
}

const reportOf = (theme: ContrastTheme, shades: Shades): ContrastReport => ({
  text: Object.fromEntries(JUDGED_TEXT.map(name => [name, textRow(theme, shades, name)])),
  buttons: Object.fromEntries(BUTTON_KINDS.map(kind => [kind, buttonRow(theme, shades, kind)])) as Record<ButtonKind, ContrastRow>,
})

export const themeContrast = (theme: ContrastTheme): ContrastReport => reportOf(theme, shadesOf(theme))

/** A theme file as what the contrast depends on, with Slate's values for
 *  what the theme leaves out. A surface with a color of its own, in place
 *  of a shade of a ramp, is not read here: none of the surfaces text is
 *  drawn on is written that way. */
export function contrastThemeOf(slate: ThemeFile, theme: ThemeFile): ContrastTheme {
  const colors: Record<string, RampHandles> = {}
  for (const family of Object.keys(slate.colors ?? {})) colors[family] = { ...slate.colors?.[family], ...theme.colors?.[family] } as RampHandles
  const surfaces: ContrastTheme['surfaces'] = {}
  for (const [name, base] of Object.entries(slate.surfaces ?? {})) {
    const own = theme.surfaces?.[name]
    if (typeof base !== 'object' || !('ramp' in base) || base.ramp === undefined) continue
    if (typeof own === 'string' || (own && 'color' in own && own.color !== undefined)) throw new Error(`theme ${theme.id}: the surface ${name} has a color of its own, which the contrast check does not read`)
    const merged = { alpha: 1, ...base, ...own } as ContrastPick & { alpha: number }
    surfaces[name] = { ramp: merged.ramp, shade: String(merged.shade), alpha: merged.alpha }
  }
  const text: ContrastTheme['text'] = {}
  for (const [name, base] of Object.entries(slate.text ?? {})) { const merged = { ...base, ...theme.text?.[name] } as ContrastPick; text[name] = { ramp: merged.ramp, shade: String(merged.shade) } }
  const buttons: ContrastTheme['buttons'] = {}
  for (const kind of BUTTON_KINDS) buttons[kind] = { ...slate.buttons?.[kind], ...theme.buttons?.[kind] } as ButtonSetting
  return { colors, surfaces, text, buttons }
}

/** Whether a reading falls short. A contrast is shown with one decimal, cut
 *  off, so that one which falls short never reads as the target. */
export const fallsShort = (ratio: number): boolean => ratio < CONTRAST_TARGET

/** A contrast as it is shown: one decimal, cut off. */
export const shownRatio = (ratio: number): string => (Math.floor(ratio * 10 + 1e-9) / 10).toFixed(1)

const rowOf = (report: ContrastReport, id: ContrastRowId): ContrastRow => (id.kind === 'text' ? report.text[id.name] : report.buttons[id.name])

/** What falls short, text first, in the order the editor lists them. */
export function shortRows(report: ContrastReport): ContrastRowId[] {
  return [
    ...JUDGED_TEXT.filter(name => fallsShort(report.text[name].worst)).map(name => ({ kind: 'text' as const, name })),
    ...BUTTON_KINDS.filter(kind => fallsShort(report.buttons[kind].worst)).map(kind => ({ kind: 'button' as const, name: kind })),
  ]
}

const pickOf = (theme: ContrastTheme, id: ContrastRowId): ContrastPick => (id.kind === 'text' ? theme.text[id.name] : theme.buttons[id.name])

/** The theme with one text or button drawn in another shade of its ramp. */
function withShade(theme: ContrastTheme, id: ContrastRowId, to: string): ContrastTheme {
  return id.kind === 'text'
    ? { ...theme, text: { ...theme.text, [id.name]: { ...theme.text[id.name], shade: to } } }
    : { ...theme, buttons: { ...theme.buttons, [id.name]: { ...theme.buttons[id.name], shade: to } } }
}

/** The nearest shade of its own ramp in which a text or a button's label
 *  passes everywhere, or null if none does. Of two that are as near, the
 *  one with more contrast. */
export function shadeFix(theme: ContrastTheme, id: ContrastRowId): string | null {
  const at = RAMP_STOPS.indexOf(pickOf(theme, id).shade as (typeof RAMP_STOPS)[number])
  if (at < 0) return null
  const shades = shadesOf(theme)
  const worst = (s: string): number => {
    const next = withShade(theme, id, s)
    return (id.kind === 'text' ? textRow(next, shades, id.name) : buttonRow(next, shades, id.name)).worst
  }
  for (let step = 1; step < RAMP_STOPS.length; step++) {
    const near = [at - step, at + step].filter(i => i >= 0 && i < RAMP_STOPS.length).map(i => ({ shade: RAMP_STOPS[i], worst: worst(RAMP_STOPS[i]) })).filter(c => !fallsShort(c.worst))
    if (near.length) return near.reduce((a, b) => (b.worst > a.worst ? b : a)).shade
  }
  return null
}

export type RampHandle = keyof RampHandles

/** A change of one of a ramp's three colors. */
export interface RampFix {
  family: string
  handle: RampHandle
  hex: string
  /** Whether the color gets lighter. */
  lighter: boolean
}

/** How finely a ramp color's lightness is tried, of the whole range 0 to 1. */
const LIGHTNESS_STEP = 0.0025

/** The smallest change of one of its ramp's three colors that lets a text
 *  or a button's label pass where it is, or null if there is none. The
 *  color keeps its hue and gets lighter or darker.
 *
 *  A shade between two of the three colors follows both. The end of the
 *  ramp is tried first, since the middle color moves every shade; the
 *  middle color is tried when the end cannot do it. A color stays on its
 *  own side of its neighbors, so the ramp keeps running the way it does.
 *  A change that would let another text or button fall short, one that
 *  passes now, is not offered. */
export function rampFix(theme: ContrastTheme, id: ContrastRowId): RampFix | null {
  const pick = pickOf(theme, id)
  const at = RAMP_STOPS.indexOf(pick.shade as (typeof RAMP_STOPS)[number])
  const handles = theme.colors[pick.ramp]
  if (at < 0 || !handles) return null
  const middle = (RAMP_STOPS.length - 1) / 2
  const order: RampHandle[] = at === 0 ? ['from'] : at === RAMP_STOPS.length - 1 ? ['to'] : at === middle ? ['mid'] : at < middle ? ['from', 'mid'] : ['to', 'mid']
  const shades = shadesOf(theme)
  const before = reportOf(theme, shades)
  const passing = [
    ...JUDGED_TEXT.filter(name => !fallsShort(before.text[name].worst)).map(name => ({ kind: 'text' as const, name })),
    ...BUTTON_KINDS.filter(kind => !fallsShort(before.buttons[kind].worst)).map(kind => ({ kind: 'button' as const, name: kind })),
  ]
  const light = { from: lightnessOf(handles.from), mid: lightnessOf(handles.mid), to: lightnessOf(handles.to) }
  for (const handle of order) {
    // How far this color may go: an end up to its own limit and up to the
    // middle color, the middle color up to either end.
    const others = handle === 'mid' ? [light.from, light.to] : [light.mid]
    const low = Math.max(0, ...others.filter(l => l < light[handle])), high = Math.min(1, ...others.filter(l => l > light[handle]))
    let found: RampFix | null = null
    for (let step = 1; !found; step++) {
      const tries = [light[handle] + step * LIGHTNESS_STEP, light[handle] - step * LIGHTNESS_STEP].filter(l => l > low && l < high)
      if (tries.length === 0) break
      for (const lightness of tries) {
        const hex = atLightness(handles[handle], lightness)
        const next: ContrastTheme = { ...theme, colors: { ...theme.colors, [pick.ramp]: { ...handles, [handle]: hex } } }
        const after = reportOf(next, { ...shades, [pick.ramp]: generateRamp(next.colors[pick.ramp]) })
        if (fallsShort(rowOf(after, id).worst) || passing.some(other => fallsShort(rowOf(after, other).worst))) continue
        found = { family: pick.ramp, handle, hex, lighter: lightness > light[handle] }
        break
      }
    }
    if (found) return found
  }
  return null
}
