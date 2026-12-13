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
  base?: { text?: string }
  surfaces?: Record<string, SurfaceValue>
  /** A family is a list of shades, or three colors a ramp is built from. */
  colors?: Record<string, string | Record<string, string>>
  /** One color that draws every line, named as a shade of a ramp (or as a
   *  `color` of its own), with an intensity for the lines (0 to 1) and a
   *  hover offset (-1 to 1; above 0 lightens, below 0 darkens). See
   *  src/shared/themeOverlay.ts. The faint fills are a surface, `fill`. */
  overlay?: { ramp?: string; shade?: string; color?: string; line?: number; hover?: number }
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

/** A surface's color in the default theme, as a hex value, for places that
 *  cannot read a CSS variable (canvas fills). */
export function slateSurface(name: string): string {
  const value = SLATE.surfaces?.[name]
  const hex = typeof value === 'string' ? value : value && 'color' in value ? value.color : value?.ramp && value.shade ? slateShade(value.ramp, value.shade) : undefined
  if (!hex) throw new Error(`the default theme has no surface ${name}`)
  return hex
}
