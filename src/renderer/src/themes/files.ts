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
  /** The tag palette: one color per tag color, apart from `colors` so that
   *  changing a color ramp does not recolor every tag. A tag's shades are
   *  worked out from its one color and used as `tag-<name>-<shade>`. */
  tags?: Record<string, string>
}

export const SLATE: ThemeFile = slate

/** Every theme, in the order the picker shows them. The first is the default. */
export const THEME_FILES: ThemeFile[] = [slate, black]
