// The app's themes.
//
// A built-in theme is a JSON file of hex values in this folder (see
// files.ts). tailwind.config.js reads the same files and writes them as CSS
// variables: Slate on :root, every other theme under
// :root[data-theme="<id>"]. A new built-in theme is a new file, one line in
// files.ts and one line in tailwind.config.js.
//
// A theme of the user's own is a file of the same shape on their PC. It is
// read while the app runs and given its variables under the same kind of
// rule (custom.ts).
import { useSyncExternalStore } from 'react'
import { THEME_FILES, customThemeFiles, subscribeThemeFiles, themeFileOf, type ThemeFile } from './files'
import { applyDraft, fontValue, getDraft, setThemeEditorOpen } from './editor'
import { BUNDLED_FONTS, FONT_KINDS } from '../../../shared/themeFonts'
import { wantFontInfo } from '../hooks/useInstalledFonts'

export { COMING_THEME_NAMES, isBuiltInTheme } from './files'

export interface ThemeInfo {
  id: string
  name: string
}

/** The built-in themes in the order the picker shows them. The first one is the default. */
export const THEMES: ThemeInfo[] = THEME_FILES.map(t => ({ id: t.id, name: t.name }))

export const DEFAULT_THEME_ID = THEME_FILES[0].id

/** The user's own themes, by name. Redraws when one is saved, imported or deleted. */
export function useCustomThemes(): ThemeFile[] {
  return useSyncExternalStore(subscribeThemeFiles, customThemeFiles)
}

/** The theme a stored setting stands for. A value that names no theme reads
 *  as the default; that covers the 'dark' older versions stored, and a theme
 *  of the user's own whose file is gone (or not read yet, in the first
 *  moment after the app starts). */
export function resolveThemeId(value: unknown): string {
  return typeof value === 'string' && themeFileOf(value) ? value : DEFAULT_THEME_ID
}

/** Switches the whole window to a theme, with that theme's unsaved changes
 *  on top if the theme editor has any. Unsaved changes are only ever shown
 *  with the editor open, so that a theme never looks changed without a
 *  sign of why: if the theme has some (the page was reloaded with the
 *  editor open; closing the app drops them), the editor opens with them. */
export function applyTheme(value: unknown): void {
  const id = resolveThemeId(value)
  document.documentElement.dataset.theme = id
  applyDraft(id)
  if (Object.keys(getDraft(id)).length) setThemeEditorOpen(true)
  // A font of the theme may be a variable font, which needs a font rule to
  // be drawn as one (lib/fontAlias.ts). The rules of an earlier run are
  // there already; this brings them up to date with what is installed now.
  wantFontInfo([...new Set(FONT_KINDS.map(kind => fontValue(id, kind).family))].filter(family => !BUNDLED_FONTS.includes(family)))
}
