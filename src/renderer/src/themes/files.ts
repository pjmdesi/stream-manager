// The theme files, typed. Slate is the default and defines every color; any
// other theme lists only what it changes. tailwind.config.js reads the same
// files (and must list a new one too).
import slate from './slate.json'
import black from './black.json'

/** A surface is one color, optionally with an opacity of its own. */
export type SurfaceValue = string | { color: string; alpha: number }

export interface ThemeFile {
  id: string
  name: string
  base?: { text?: string }
  surfaces?: Record<string, SurfaceValue>
  /** A family is a list of shades, or three colors a ramp is built from. */
  colors?: Record<string, string | Record<string, string>>
  /** One color that draws every line, with an intensity for them (0 to 1),
   *  and a hover offset (-1 to 1; above 0 lightens, below 0 darkens). See
   *  src/shared/themeOverlay.ts. The faint fills are a surface, `fill`. */
  overlay?: { color?: string; line?: number; hover?: number }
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
