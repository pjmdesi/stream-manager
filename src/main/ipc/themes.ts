// Themes of the user's own (APP-14): JSON files in the `themes` folder
// beside the app's settings file, one theme per file. The file's name
// without `.json` is the theme's id.
//
// This side only moves the files. What a file holds is checked in the
// renderer (src/shared/themeFile.ts), which knows the default theme a file
// is checked against; nothing read here is trusted until then. A theme is
// never changed in place by hand here: a save writes a new file beside the
// old one and swaps them, so a crash in between leaves the old theme whole.
import { app, ipcMain, dialog, BrowserWindow } from 'electron'
import fs from 'fs'
import path from 'path'
import { trashItemWithRetry } from './files'

/** A theme's id is its file name: lowercase letters, digits and hyphens.
 *  Checked before any path is built from one, so an id cannot leave the
 *  folder. */
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/
/** A theme file is a few kilobytes. Anything this large is something else. */
const MAX_BYTES = 1024 * 1024
/** More files than this in the folder and the rest are not read. */
const MAX_FILES = 500

const themesDir = (): string => path.join(app.getPath('userData'), 'themes')

function fileOf(id: unknown): string {
  if (typeof id !== 'string' || !ID.test(id)) throw new Error('That is not the id of a theme.')
  return path.join(themesDir(), `${id}.json`)
}

/** A file's text, if it is small enough to be a theme. */
function readThemeText(filePath: string): string {
  const { size } = fs.statSync(filePath)
  if (size > MAX_BYTES) throw new Error('The file is too large to be a theme.')
  return fs.readFileSync(filePath, 'utf8')
}

const message = (err: unknown): string => (err instanceof Error ? err.message : String(err))

export interface StoredTheme {
  id: string
  text: string
}

export function registerThemesIPC(): void {
  // Every theme file in the folder, as text. A file whose name is not an id,
  // or that cannot be read, is listed by name so the app can say so.
  ipcMain.handle('themes:list', (): { dir: string; themes: StoredTheme[]; unreadable: string[] } => {
    const dir = themesDir()
    const themes: StoredTheme[] = []
    const unreadable: string[] = []
    let names: string[] = []
    try { names = fs.readdirSync(dir) } catch { /* no folder yet: no themes */ }
    for (const name of names.filter(n => n.toLowerCase().endsWith('.json')).sort().slice(0, MAX_FILES)) {
      const id = name.slice(0, -'.json'.length)
      if (!ID.test(id)) { unreadable.push(name); continue }
      try { themes.push({ id, text: readThemeText(path.join(dir, name)) }) } catch { unreadable.push(name) }
    }
    return { dir, themes, unreadable }
  })

  // Writes a theme. `replace` says whether the id is expected to exist: a
  // new theme never overwrites a file, and a save never creates one.
  ipcMain.handle('themes:write', (_event, id: string, text: string, replace: boolean): { ok: true } | { ok: false; error: string } => {
    try {
      const filePath = fileOf(id)
      if (typeof text !== 'string' || Buffer.byteLength(text, 'utf8') > MAX_BYTES) throw new Error('The theme is too large to save.')
      JSON.parse(text)
      fs.mkdirSync(themesDir(), { recursive: true })
      const exists = fs.existsSync(filePath)
      if (exists && !replace) throw new Error('A theme file with this name already exists.')
      if (!exists && replace) throw new Error('The theme\'s file is no longer there.')
      const tmpPath = `${filePath}.tmp`
      fs.writeFileSync(tmpPath, text, 'utf8')
      fs.renameSync(tmpPath, filePath)
      return { ok: true }
    } catch (err) {
      return { ok: false, error: message(err) }
    }
  })

  // Deleting a theme moves its file to the Recycle Bin.
  ipcMain.handle('themes:delete', async (_event, id: string): Promise<{ ok: true } | { ok: false; error: string }> => {
    try {
      const filePath = fileOf(id)
      if (fs.existsSync(filePath)) await trashItemWithRetry(filePath)
      return { ok: true }
    } catch (err) {
      return { ok: false, error: message(err) }
    }
  })

  // Import: the user picks a JSON file and its text goes to the renderer,
  // which checks it and, if it is a theme, saves it as a new one.
  ipcMain.handle('themes:pickImport', async (event): Promise<{ canceled: true } | { canceled: false; fileName: string; text: string } | { canceled: false; fileName: string; error: string }> => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.OpenDialogOptions = {
      title: 'Import a theme',
      properties: ['openFile'],
      filters: [{ name: 'Theme files', extensions: ['json'] }],
      defaultPath: app.getPath('downloads'),
    }
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    const filePath = result.filePaths[0]
    if (result.canceled || !filePath) return { canceled: true }
    const fileName = path.basename(filePath)
    try {
      return { canceled: false, fileName, text: readThemeText(filePath) }
    } catch (err) {
      return { canceled: false, fileName, error: message(err) }
    }
  })

  // Export: a copy of a theme's file, where the user says.
  ipcMain.handle('themes:export', async (event, id: string, suggestedName: string): Promise<{ canceled: true } | { canceled: false; path: string } | { canceled: false; error: string }> => {
    try {
      const filePath = fileOf(id)
      if (!fs.existsSync(filePath)) throw new Error('The theme\'s file is no longer there.')
      const win = BrowserWindow.fromWebContents(event.sender)
      // The suggested file name is the theme's name without the characters
      // Windows does not allow in one.
      const base = (typeof suggestedName === 'string' ? suggestedName : '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').trim().replace(/[. ]+$/, '') || id
      const options: Electron.SaveDialogOptions = {
        title: 'Export the theme',
        defaultPath: path.join(app.getPath('downloads'), `${base}.json`),
        filters: [{ name: 'Theme files', extensions: ['json'] }],
      }
      const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options)
      if (result.canceled || !result.filePath) return { canceled: true }
      fs.copyFileSync(filePath, result.filePath)
      return { canceled: false, path: result.filePath }
    } catch (err) {
      return { canceled: false, error: message(err) }
    }
  })
}
