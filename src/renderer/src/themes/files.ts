// The theme files, typed. Slate is the default and defines every color; any
// other theme lists only what it changes. tailwind.config.js reads the same
// files (and must list a new one too).
import slate from './slate.json'
import black from './black.json'
import { generateRamp, isRampHandles } from '../../../shared/themeRamp'

/** A color named as one shade of a ramp (`{ ramp: 'surface', shade: '900' }`). */
export interface RampPick {
  ramp: string
  shade: string
}

/** A surface takes its color from a ramp, optionally with an opacity of its
 *  own. A color of its own (a hex value, or one with an opacity) still
 *  works: the strongest text and the texture ink are written that way. A
 *  theme other than Slate may give only the parts of a pick it changes. */
export type SurfaceValue = string | { color: string; alpha: number } | (Partial<RampPick> & { alpha?: number })

export const isRampPick = (value: unknown): value is Partial<RampPick> & { alpha?: number } =>
  !!value && typeof value === 'object' && !('color' in value)

export interface ThemeFile {
  id: string
  name: string
  surfaces?: Record<string, SurfaceValue>
  /** The strengths of text by name (strong, primary, label, secondary,
   *  muted, faint), each one shade of a ramp. Used as color classes
   *  (`text-secondary`). */
  text?: Record<string, Partial<RampPick>>
  /** A family is a list of shades, or three colors a ramp is built from. */
  colors?: Record<string, string | Record<string, string>>
  /** The lines and the hover tint: each a shade of a ramp (or a `color` of
   *  its own) and a number, the `opacity` of the standard border for the
   *  lines (it may go past 1) and an `intensity` from 0 to 1 for the hover.
   *  See src/shared/themeOverlay.ts. The faint fills are a surface, `fill`. */
  overlay?: { line?: Partial<RampPick> & { color?: string; opacity?: number }; hover?: Partial<RampPick> & { color?: string; intensity?: number } }
  /** The tag palette: one color per tag color, apart from `colors` so that
   *  changing a color ramp does not recolor every tag. A tag's shades are
   *  worked out from its one color and used as `tag-<name>-<shade>`. */
  tags?: Record<string, string>
  /** How each kind of button looks (primary, secondary, danger, success):
   *  `look` is solid or glass, `ramp` and `shade` name its color, and
   *  `opacity` (0 to 1) is how much of that color a Glass button's fill has.
   *  See src/shared/themeButtons.ts. */
  buttons?: Record<string, { look?: string; ramp?: string; shade?: string; opacity?: number }>
}

export const SLATE: ThemeFile = slate

/** Every theme, in the order the picker shows them. The first is the default. */
export const THEME_FILES: ThemeFile[] = [slate, black]

/** One shade of a family as the default theme's file gives it: worked out
 *  for a ramp built from three colors, read off for a listed one. */
export function slateShade(family: string, shade: string): string | undefined {
  const value = SLATE.colors?.[family]
  if (value === undefined || typeof value === 'string') return undefined
  return isRampHandles(value) ? generateRamp(value)[shade] : value[shade]
}

/** A strength of text in the default theme, as a hex value. */
export function slateText(name: string): string {
  const pick = SLATE.text?.[name]
  const hex = pick?.ramp && pick.shade ? slateShade(pick.ramp, pick.shade) : undefined
  if (!hex) throw new Error(`the default theme has no text named ${name}`)
  return hex
}

/** A surface's color in the default theme, as a hex value, for places that
 *  cannot read a CSS variable (canvas fills). */
export function slateSurface(name: string): string {
  const value = SLATE.surfaces?.[name]
  const hex = typeof value === 'string' ? value : value && 'color' in value ? value.color : value?.ramp && value.shade ? slateShade(value.ramp, value.shade) : undefined
  if (!hex) throw new Error(`the default theme has no surface ${name}`)
  return hex
}
