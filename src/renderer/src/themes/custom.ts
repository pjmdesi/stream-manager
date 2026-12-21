// Themes of the user's own (APP-14): loading them, and saving, importing,
// exporting and deleting one.
//
// A theme of the user's own is a JSON file in the themes folder beside the
// app's settings (src/main/ipc/themes.ts moves the files). Its id is
// `custom-` and the file's name. Whatever a file holds is checked and made
// whole first (src/shared/themeFile.ts); what does not pass is not a theme
// and is listed as unreadable, and a file of a newer form than this version
// of the app knows is listed apart, since an update reads it. A file of an
// older form is brought to today's in memory and takes the new form on disk
// when it is saved: every copy of the app reads the same folder, an older
// one included. A theme that passed gets its colors the way a
// built-in theme has them in the stylesheet: as CSS variables under
// `:root[data-theme="<id>"]`, worked out by the code the build uses
// (src/shared/themeVariables.ts) and kept in a stylesheet of their own.
import { useSyncExternalStore } from 'react'
import { completeThemeFile, readThemeFile, THEME_NAME_MAX, type ThemeFile, type ThemeFileResult } from '../../../shared/themeFile'
import { themeRule } from '../../../shared/themeVariables'
import { SLATE, THEME_FILES, COMING_THEME_NAMES, customThemeFiles, setCustomThemeFiles, subscribeThemeFiles, themeFileOf, isBuiltInTheme } from './files'
import { exportThemeFile, resetDraft } from './editor'
import { applyTheme } from './index'
import { syncWindowBorder } from './windowBorder'
import { themeColorsChanged } from './liveColors'

const PREFIX = 'custom-'
const slugOfId = (id: string): string => id.slice(PREFIX.length)

export type ThemeSaved = { ok: true; id: string } | { ok: false; error: string }

// The files in the themes folder that are not themes, by file name, so
// Settings can say that they were left out.
let unreadable: string[] = []
const NONE: string[] = []
export function useUnreadableThemeFiles(): string[] {
  return useSyncExternalStore(subscribeThemeFiles, () => (unreadable.length ? unreadable : NONE))
}

// The files in the themes folder that a newer version of the app wrote, in
// a form this one does not know: left out as well, with a note of their own.
let newer: string[] = []
export function useNewerThemeFiles(): string[] {
  return useSyncExternalStore(subscribeThemeFiles, () => (newer.length ? newer : NONE))
}

// The stylesheet the user's themes have their variables in. It is built
// through the CSS object model, so its text never passes through markup.
let sheet: CSSStyleSheet | null = null

/** Makes the given themes the user's themes: writes their rules and sets
 *  the list. One whose rule cannot be written is left out. */
function register(files: ThemeFile[], notThemes: string[]): void {
  const kept: ThemeFile[] = []
  const rules: string[] = []
  const left = [...notThemes]
  for (const file of files) {
    try { rules.push(themeRule(SLATE, file.id, file)); kept.push(file) } catch { left.push(`${slugOfId(file.id)}.json`) }
  }
  if (!sheet) {
    sheet = new CSSStyleSheet()
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
  }
  sheet.replaceSync(rules.join('\n'))
  // The theme on show may be one of these, whose rule has only now arrived.
  syncWindowBorder()
  themeColorsChanged()
  unreadable = left
  setCustomThemeFiles(kept.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })))
}

// Whether the themes folder has been read (or could not be). Until then a
// setting that names a theme of the user's own cannot be shown, so the
// splash stays up for it (App.tsx).
let folderRead = false
export function useCustomThemesRead(): boolean {
  return useSyncExternalStore(subscribeThemeFiles, () => folderRead)
}

/** Reads the themes folder. Called once when the app starts. */
export async function loadCustomThemes(): Promise<void> {
  try {
    const listed = await window.api.listThemes()
    const files: ThemeFile[] = []
    const notThemes = [...listed.unreadable]
    const tooNew: string[] = []
    for (const { id, text } of listed.themes) {
      let result: ThemeFileResult
      try { result = readThemeFile(SLATE, JSON.parse(text)) } catch { result = { ok: false, error: '' } }
      if (!result.ok) { (result.newer ? tooNew : notThemes).push(`${id}.json`); continue }
      files.push({ ...result.file, id: PREFIX + id, name: result.file.name || id })
    }
    folderRead = true
    newer = tooNew
    register(files, notThemes)
  } finally {
    // A folder that could not be read is done with as well: tell whoever waits.
    if (!folderRead) { folderRead = true; setCustomThemeFiles(customThemeFiles()) }
  }
}

/** Makes the theme the last run was saved with a theme again before the
 *  folder has been read, so the app can start in it (startup.ts). The file
 *  is what that run kept, and it goes through the same check as one from
 *  the folder. False when it is not a theme. */
export function registerRemembered(id: string, file: unknown): boolean {
  if (!id.startsWith(PREFIX) || !/^[a-z0-9-]+$/.test(id) || folderRead) return false
  let result: ThemeFileResult
  try { result = readThemeFile(SLATE, file) } catch { return false }
  if (!result.ok) return false
  register([{ ...result.file, id, name: result.file.name || slugOfId(id) }], [])
  return themeFileOf(id) !== undefined
}

const fileText = (file: ThemeFile): string => JSON.stringify(file, null, 2) + '\n'

const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase()

/** The names a theme of the user's own cannot take: those of the built-in
 *  themes and of the themes that are planned. */
export const RESERVED_THEME_NAMES: string[] = [...THEME_FILES.map(t => t.name), ...COMING_THEME_NAMES]
const isReserved = (name: string): boolean => RESERVED_THEME_NAMES.some(n => sameName(n, name))

/** A file name for a theme, from its name: lowercase letters, digits and
 *  hyphens, which is all the main process takes as an id. */
function slugOf(name: string): string {
  const slug = name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/, '') || 'theme'
  // Windows keeps a few names for devices; a file cannot have one.
  return /^(con|prn|aux|nul|com\d|lpt\d)$/.test(slug) ? `${slug}-theme` : slug
}

/** A file name no file in the themes folder has yet. */
function freeSlug(name: string): string {
  const taken = new Set([...customThemeFiles().map(t => slugOfId(t.id)), ...[...unreadable, ...newer].map(f => f.replace(/\.json$/i, '').toLowerCase())])
  const base = slugOf(name)
  let slug = base
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`
  return slug
}

/** A theme as it stands in the editor right now, its unsaved changes
 *  included, as a whole file. */
function asItStands(themeId: string): ThemeFileResult {
  return completeThemeFile(SLATE, JSON.parse(exportThemeFile(themeId)))
}

/** Saves a theme's unsaved changes into its own file. Only a theme of the
 *  user's own can be saved this way: a built-in theme cannot be changed. */
export async function saveTheme(themeId: string): Promise<ThemeSaved> {
  const own = themeFileOf(themeId)
  if (!own || isBuiltInTheme(themeId)) return { ok: false, error: 'A built-in theme cannot be changed.' }
  const made = asItStands(themeId)
  if (!made.ok) return made
  const file: ThemeFile = { ...made.file, id: themeId, name: own.name }
  const written = await window.api.writeTheme(slugOfId(themeId), fileText(file), true)
  if (!written.ok) return written
  // The theme's rule now holds the changes, so taking the draft off the
  // page changes nothing on screen.
  register([...customThemeFiles().filter(t => t.id !== themeId), file], unreadable)
  resetDraft(themeId)
  return { ok: true, id: themeId }
}

/** Saves a theme as it stands, unsaved changes included, as a theme of the
 *  user's own under a name, and shows it. A name another of the user's
 *  themes has saves over that theme (the caller asks first). The theme it
 *  was made from loses its unsaved changes: they are in the new one. */
export async function saveThemeAs(sourceId: string, name: string): Promise<ThemeSaved> {
  const clean = name.trim().slice(0, THEME_NAME_MAX)
  if (!clean) return { ok: false, error: 'A theme needs a name.' }
  if (isReserved(clean)) return { ok: false, error: 'A built-in theme has that name.' }
  const made = asItStands(sourceId)
  if (!made.ok) return made
  const existing = customThemeFiles().find(t => sameName(t.name, clean))
  const slug = existing ? slugOfId(existing.id) : freeSlug(clean)
  const file: ThemeFile = { ...made.file, id: PREFIX + slug, name: clean }
  const written = await window.api.writeTheme(slug, fileText(file), !!existing)
  if (!written.ok) return written
  register([...customThemeFiles().filter(t => t.id !== file.id), file], unreadable)
  // The new theme goes on screen before the old one's changes come off, so
  // the colors do not jump back for a moment in between.
  applyTheme(file.id)
  if (sourceId !== file.id) resetDraft(sourceId)
  resetDraft(file.id)
  return { ok: true, id: file.id }
}

/** Deletes a theme of the user's own: its file goes to the Recycle Bin. */
export async function deleteCustomTheme(themeId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!themeFileOf(themeId) || isBuiltInTheme(themeId)) return { ok: false, error: 'A built-in theme cannot be deleted.' }
  const deleted = await window.api.deleteTheme(slugOfId(themeId))
  if (!deleted.ok) return deleted
  resetDraft(themeId)
  register(customThemeFiles().filter(t => t.id !== themeId), unreadable)
  return { ok: true }
}

/** Lets the user pick a theme file and adds it as a theme of their own. A
 *  name that is taken gets a number after it. */
export async function importTheme(): Promise<{ canceled: true } | ThemeSaved> {
  const picked = await window.api.pickThemeImport()
  if (picked.canceled) return { canceled: true }
  const notATheme = (why: string): ThemeSaved => ({ ok: false, error: `${picked.fileName} could not be imported: ${why}` })
  if ('error' in picked) return notATheme(picked.error)
  let parsed: unknown
  try { parsed = JSON.parse(picked.text) } catch { return notATheme('it is not a JSON file.') }
  const made = readThemeFile(SLATE, parsed)
  if (!made.ok) return notATheme(made.newer ? 'it was made with a newer version of Stream Manager. Update the app to use it.' : made.error)
  const base = (made.file.name || picked.fileName.replace(/\.json$/i, '')).trim().slice(0, THEME_NAME_MAX - 6) || 'Theme'
  const taken = (name: string): boolean => isReserved(name) || customThemeFiles().some(t => sameName(t.name, name))
  let name = base
  for (let n = 2; taken(name); n++) name = `${base} (${n})`
  const slug = freeSlug(name)
  const file: ThemeFile = { ...made.file, id: PREFIX + slug, name }
  const written = await window.api.writeTheme(slug, fileText(file), false)
  if (!written.ok) return written
  register([...customThemeFiles(), file], unreadable)
  return { ok: true, id: file.id }
}

/** Saves a copy of a theme's file where the user says. */
export async function exportCustomTheme(themeId: string): Promise<{ canceled: true } | { ok: true; path: string } | { ok: false; error: string }> {
  const own = themeFileOf(themeId)
  if (!own || isBuiltInTheme(themeId)) return { ok: false, error: 'Only a theme of your own can be exported as a file.' }
  const result = await window.api.exportTheme(slugOfId(themeId), own.name)
  if (result.canceled) return { canceled: true }
  return 'error' in result ? { ok: false, error: result.error } : { ok: true, path: result.path }
}
