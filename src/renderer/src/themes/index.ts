// The app's themes. Each theme is a JSON file of hex values in this folder
// (see files.ts). tailwind.config.js reads the same files and writes them as
// CSS variables: Slate on :root, every other theme under
// :root[data-theme="<id>"]. A new theme is a new file, one line in files.ts
// and one line in tailwind.config.js.
import { THEME_FILES } from './files'
import { applyDraft } from './editor'

export interface ThemeInfo {
  id: string
  name: string
}

/** Themes in the order the picker shows them. The first one is the default. */
export const THEMES: ThemeInfo[] = THEME_FILES.map(t => ({ id: t.id, name: t.name }))

export const DEFAULT_THEME_ID = THEME_FILES[0].id

/** The theme a stored setting stands for. A value that names no theme reads
 *  as the default; that covers the 'dark' older versions stored. */
export function resolveThemeId(value: unknown): string {
  return THEMES.some(t => t.id === value) ? (value as string) : DEFAULT_THEME_ID
}

/** Switches the whole window to a theme, with that theme's draft on top if
 *  the theme editor (Dev Tools) left one. */
export function applyTheme(value: unknown): void {
  const id = resolveThemeId(value)
  document.documentElement.dataset.theme = id
  applyDraft(id)
}
