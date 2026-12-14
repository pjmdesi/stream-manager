// The theme files, typed. Slate is the default and defines every color; any
// other built-in theme lists only what it changes. tailwind.config.js reads
// the same files (and must list a new one too). The built-in themes are part
// of the app: they are compiled into its stylesheet and cannot be changed
// from inside it. A theme of the user's own is a file on their PC, read
// while the app runs (custom.ts), and this file keeps the list of those too.
import slate from './slate.json'
import black from './black.json'
import { generateRamp, isRampHandles } from '../../../shared/themeRamp'
import { isRampPick, type RampPick, type SurfaceValue, type ThemeFile } from '../../../shared/themeFile'

// The shape of a theme file lives in src/shared/themeFile.ts, beside the
// check a theme of the user's own goes through.
export { isRampPick }
export type { RampPick, SurfaceValue, ThemeFile }

export const SLATE: ThemeFile = slate

/** The built-in themes, in the order the picker shows them. The first is
 *  the default. Each must pass the check a theme of the user's own goes
 *  through, since saving a copy of one is how such a theme starts
 *  (src/shared/themeFile.test.ts runs the check on every file listed here;
 *  a new theme is added there too). */
export const THEME_FILES: ThemeFile[] = [slate, black]

/** Themes that are planned and not built yet. The picker shows them
 *  switched off, and a theme of the user's own cannot take one's name. */
export const COMING_THEME_NAMES = ['Light', 'Clown Vomit', 'Cyberstream 2077']

// Themes of the user's own. custom.ts reads them from the themes folder and
// sets the list; each is a whole file (it gives every value) with an id
// that starts with `custom-`.
let customFiles: ThemeFile[] = []
const listeners = new Set<() => void>()

/** The user's own themes, by name. The same list until it changes. */
export const customThemeFiles = (): ThemeFile[] => customFiles
export function setCustomThemeFiles(files: ThemeFile[]): void {
  customFiles = files
  for (const listener of listeners) listener()
}
export const subscribeThemeFiles = (listener: () => void): (() => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }

/** A theme's file by id, built-in or the user's own. */
export const themeFileOf = (id: string): ThemeFile | undefined => THEME_FILES.find(t => t.id === id) ?? customFiles.find(t => t.id === id)
export const isBuiltInTheme = (id: string): boolean => THEME_FILES.some(t => t.id === id)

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
