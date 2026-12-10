// The app's themes. Each theme is a JSON file of hex values in this folder.
// Slate is the default and defines every color; any other theme lists only
// the colors it changes. tailwind.config.js reads the same files and writes
// them as CSS variables: Slate on :root, every other theme under
// :root[data-theme="<id>"]. A new theme is a new file, one line here and one
// line in tailwind.config.js.
import slate from './slate.json'
import black from './black.json'

export interface ThemeInfo {
  id: string
  name: string
}

/** Themes in the order the picker shows them. The first one is the default. */
export const THEMES: ThemeInfo[] = [slate, black].map(t => ({ id: t.id, name: t.name }))

export const DEFAULT_THEME_ID = slate.id

/** The theme a stored setting stands for. A value that names no theme reads
 *  as the default; that covers the 'dark' older versions stored. */
export function resolveThemeId(value: unknown): string {
  return THEMES.some(t => t.id === value) ? (value as string) : DEFAULT_THEME_ID
}

/** Switches the whole window to a theme. */
export function applyTheme(value: unknown): void {
  document.documentElement.dataset.theme = resolveThemeId(value)
}
