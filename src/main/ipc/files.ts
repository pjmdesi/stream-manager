import { app, ipcMain, dialog, BrowserWindow, shell, nativeImage } from 'electron'
import fs from 'fs'
import path from 'path'
import { spawnSync, spawn, ChildProcess } from 'child_process'
import { fileWatcher, WatchRule, WatchEvent } from '../services/fileWatcher'
import { initRulesLog } from '../services/rulesLog'
import { isInFlightWrite } from '../services/inFlightWrites'
import { registerRowThumbIPC } from '../services/rowThumbs'
import { getStreamsDir } from './store'
import { OFFLINE_MASK } from '../services/cfapi'
import { logsDir } from '../services/appLogs'
import { openInBrowser } from '../services/openInBrowser'

const activeDownloadPollers = new Map<string, ReturnType<typeof setInterval>>()

/** The path if it names an existing directory, else undefined. */
function existingDir(p: string | undefined): string | undefined {
  if (!p) return undefined
  try { return fs.statSync(p).isDirectory() ? path.normalize(p) : undefined } catch { return undefined }
}

/** Where a picker opens when its caller has no better idea: the streams
 *  root, then the user's Videos folder. Shared by the open-file and
 *  open-directory dialogs (see the Electron 43 note on openFileDialog). */
function defaultDialogDir(): string {
  return existingDir(getStreamsDir()) ?? app.getPath('videos')
}

/**
 * Like checkLocalFiles but returns false (not local) on any error or uncertainty.
 * Used in download polling where a false-positive "file is ready" would be harmful.
 * Exported so other main-process modules (e.g. archive) can poll cheaply.
 */
export function isFileConfirmedLocal(filePath: string): boolean {
  if (process.platform !== 'win32') return true
  try {
    const escaped = filePath.replace(/'/g, "''")
    const script = `try { [int][System.IO.File]::GetAttributes('${escaped}') } catch { -1 }`
    const result = spawnSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command', script
    ], { encoding: 'utf8', timeout: 5000 })
    if (result.status !== 0 || !result.stdout) return false
    const val = parseInt(result.stdout.trim(), 10)
    if (isNaN(val) || val === -1) return false
    return (val & OFFLINE_MASK) === 0
  } catch {
    return false
  }
}

/**
 * Returns a boolean per path: true = file data is local, false = offline/cloud placeholder.
 * Falls back to true (assume local) on non-Windows or any error so behavior is unchanged.
 * Uses async spawn so it never blocks the main thread.
 */
export async function checkLocalFiles(filePaths: string[]): Promise<boolean[]> {
  if (process.platform !== 'win32' || filePaths.length === 0) return filePaths.map(() => true)

  // Single PowerShell process; paths streamed via stdin to avoid argv limits and
  // to amortize the ~500ms PowerShell startup over the entire batch instead of
  // paying it once per chunk. With 1000+ files this drops total time from
  // double-digit seconds (chunked spawning) to roughly the time of one spawn.
  return runAttrCheckViaStdin(filePaths)
}

function runAttrCheckViaStdin(filePaths: string[]): Promise<boolean[]> {
  return new Promise(resolve => {
    // Reads paths from stdin one per line, prints "<int>" per line in order.
    // -1 marker for paths whose attributes can't be read (file gone, etc.).
    //
    // Paths travel base64-encoded: PowerShell decodes piped stdin with the
    // OEM code page no matter what Node writes, so any non-ASCII character
    // (é, ü, an em-dash — common in game names) arrived garbled, failed
    // GetAttributes, and the -1 error mapped to "local". That silently
    // defeated the placeholder system for those files: scans ffprobed
    // cloud placeholders (triggering multi-GB Synology recalls) and the
    // renderer loaded file:// URLs for placeholder thumbnails — the exact
    // Chromium hang thumbnailLocalFlags exists to prevent. Base64 is pure
    // ASCII, so it survives any code page.
    const script = `
      $ErrorActionPreference = 'Continue'
      while (($line = [Console]::In.ReadLine()) -ne $null) {
        try {
          $p = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line))
          [int][System.IO.File]::GetAttributes($p)
        } catch { -1 }
      }
    `
    let stdout = ''
    const proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script])
    proc.stdout.on('data', (d: Buffer) => { stdout += d.toString() })
    proc.on('close', () => {
      if (!stdout) return resolve(filePaths.map(() => true))
      const lines = stdout.trim().split(/\r?\n/).map(l => l.trim()).filter(Boolean)
      resolve(filePaths.map((_, i) => {
        const val = parseInt(lines[i] ?? '-1', 10)
        if (isNaN(val) || val === -1) return true
        return (val & OFFLINE_MASK) === 0
      }))
    })
    proc.on('error', () => resolve(filePaths.map(() => true)))
    // Stream paths to PowerShell. Each path base64-encoded on its own line.
    proc.stdin.write(filePaths.map(p => Buffer.from(p, 'utf8').toString('base64')).join('\n') + '\n')
    proc.stdin.end()
  })
}

/** shell.trashItem with a short retry ladder (~5s total). Transient locks
 *  are the norm here: the renderer releases its offscreen thumbnail-decode
 *  handles right before deleting (Chromium drops them asynchronously), and
 *  AV/sync clients poke at fresh files. A single attempt turned those
 *  moments into "file in use" failures blaming the wrong program. */
export async function trashItemWithRetry(filePath: string): Promise<void> {
  // Normalize because shell.trashItem on Windows rejects mixed
  // forward/back-slash paths even though Node's fs handles them.
  const normalized = path.normalize(filePath)
  let lastErr: unknown
  for (const delayMs of [0, 250, 500, 1000, 1500, 2000]) {
    if (delayMs) await new Promise(r => setTimeout(r, delayMs))
    try {
      await shell.trashItem(normalized)
      return
    } catch (err) { lastErr = err }
  }
  throw lastErr
}

export interface FileInfo {
  name: string
  path: string
  size: number
  mtime: number
  isDirectory: boolean
  extension: string
}

export function registerFilesIPC(): void {
  // Pre-scaled row thumbnails for the streams list (STR-17).
  registerRowThumbIPC()

  // Move (default) or copy files into a stream folder — the files grid's
  // drag-drop / add-files tile. Honest per-file failures, no silent
  // overwrites and no auto-renaming (a name collision usually means the
  // user is importing a duplicate). The streams watcher sees the new files
  // like any external write and refreshes the grid — deliberately NOT a
  // self-write, that event IS the refresh path.
  ipcMain.handle('files:importIntoFolder', async (_event, paths: string[], destDir: string, mode: 'move' | 'copy') => {
    const imported: string[] = []
    const failed: { path: string; reason: string }[] = []
    let skipped = 0
    if (!Array.isArray(paths) || paths.length === 0) return { imported, failed, skipped }
    if (!destDir || !fs.existsSync(destDir)) {
      return { imported, failed: paths.map(p => ({ path: p, reason: 'Stream folder not found' })), skipped }
    }
    // One batched hydration check up front (single PowerShell spawn):
    // copying a cloud placeholder would silently recall the whole file,
    // so byte-copy paths require the source to be local.
    const localFlags = await checkLocalFiles(paths)
    for (let i = 0; i < paths.length; i++) {
      const src = paths[i]
      try {
        const st = fs.existsSync(src) ? fs.statSync(src) : null
        if (!st) { failed.push({ path: src, reason: 'Source file not found' }); continue }
        if (st.isDirectory()) { failed.push({ path: src, reason: 'Folders can\'t be imported — pick the files inside it' }); continue }
        if (path.resolve(path.dirname(src)) === path.resolve(destDir)) { skipped++; continue }
        const dest = path.join(destDir, path.basename(src))
        if (fs.existsSync(dest)) { failed.push({ path: src, reason: 'A file with this name already exists in the stream folder' }); continue }
        if (mode === 'copy') {
          if (!localFlags[i]) { failed.push({ path: src, reason: 'This file is in the cloud — download it first' }); continue }
          await fs.promises.copyFile(src, dest, fs.constants.COPYFILE_EXCL)
        } else {
          try {
            await fs.promises.rename(src, dest)
          } catch (err: unknown) {
            if ((err as NodeJS.ErrnoException)?.code !== 'EXDEV') throw err
            // Cross-volume move = copy + delete, which needs the bytes.
            if (!localFlags[i]) { failed.push({ path: src, reason: 'This file is in the cloud — download it first (moving across drives copies the data)' }); continue }
            await fs.promises.copyFile(src, dest, fs.constants.COPYFILE_EXCL)
            await fs.promises.unlink(src)
          }
        }
        imported.push(dest)
      } catch (err: unknown) {
        failed.push({ path: src, reason: (err as Error)?.message ?? String(err) })
      }
    }
    return { imported, failed, skipped }
  })

  // Since Electron 43 an open dialog with no defaultPath is forced to the
  // Downloads folder (Windows' own last-folder memory no longer applies),
  // which is wrong for almost every picker in this app. Callers that know a
  // better folder pass defaultPath; the rest fall back to the streams root,
  // then Videos. `startIn: 'downloads'` is the explicit opt-in for pickers
  // whose file genuinely lives there (a JSON the user just downloaded).
  // Save dialogs are unaffected: they always pass a file name, which counts
  // as a defaultPath, so Windows keeps remembering the last folder for them.
  ipcMain.handle('files:openFileDialog', async (event, options?: Electron.OpenDialogOptions & { startIn?: 'downloads' }) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const { startIn, ...rest } = options ?? {}
    const defaultPath = rest.defaultPath
      ? path.normalize(rest.defaultPath)
      : startIn === 'downloads' ? app.getPath('downloads') : defaultDialogDir()
    const result = await dialog.showOpenDialog(win!, {
      properties: ['openFile'],
      ...rest,
      defaultPath,
    })
    return result.filePaths
  })

  ipcMain.handle('files:saveFileDialog', async (event, options: Electron.SaveDialogOptions) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const result = await dialog.showSaveDialog(win!, options)
    return result.canceled ? null : result.filePath ?? null
  })

  // Every directory picker in the app concerns stream-related folders, so
  // when the caller has no better starting point the dialog opens at the
  // streams root, then the user's Videos folder. Needed since Electron 43:
  // dialogs with no defaultPath now open in Downloads instead of the last
  // folder Windows remembered for the app.
  ipcMain.handle('files:openDirectoryDialog', async (event, options?: { defaultPath?: string }) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const defaultPath = existingDir(options?.defaultPath) ?? defaultDialogDir()
    const result = await dialog.showOpenDialog(win!, {
      properties: ['openDirectory'],
      defaultPath,
    })
    return result.filePaths[0] || null
  })

  ipcMain.handle('files:move', async (_event, src: string, dest: string) => {
    const destDir = path.dirname(dest)
    fs.mkdirSync(destDir, { recursive: true })
    fs.renameSync(src, dest)
  })

  ipcMain.handle('files:copy', async (_event, src: string, dest: string) => {
    const destDir = path.dirname(dest)
    fs.mkdirSync(destDir, { recursive: true })
    fs.copyFileSync(src, dest)
  })

  ipcMain.handle('files:rename', async (_event, filePath: string, newName: string) => {
    const dir = path.dirname(filePath)
    const newPath = path.join(dir, newName)
    fs.renameSync(filePath, newPath)
    return newPath
  })

  ipcMain.handle('files:delete', async (_event, filePath: string) => {
    fs.unlinkSync(filePath)
  })

  // What each dropped path is, so a drop zone can expand folders and keep
  // files (CONV-13). A renderer File object says nothing reliable about
  // this: a directory arrives as a File with an empty type, as does any
  // extensionless file.
  ipcMain.handle('files:pathKinds', async (_event, paths: string[]): Promise<Array<'file' | 'dir' | 'missing'>> =>
    paths.map(p => {
      try {
        const st = fs.statSync(p)
        return st.isDirectory() ? 'dir' : 'file'
      } catch {
        return 'missing'
      }
    })
  )

  ipcMain.handle('files:list', async (_event, dir: string): Promise<FileInfo[]> => {
    if (!fs.existsSync(dir)) return []

    const entries = fs.readdirSync(dir, { withFileTypes: true })
    return entries.map(entry => {
      const entryPath = path.join(dir, entry.name)
      let size = 0
      let mtime = 0
      try {
        const stat = fs.statSync(entryPath)
        size = stat.size
        mtime = stat.mtimeMs
      } catch (_) {}

      return {
        name: entry.name,
        path: entryPath,
        size,
        mtime,
        isDirectory: entry.isDirectory(),
        extension: path.extname(entry.name).toLowerCase()
      }
    })
  })

  ipcMain.handle('files:exists', async (_event, filePath: string) => {
    return fs.existsSync(filePath)
  })

  // Recursive list — used for the player's Session Videos panel so files in
  // sub-folders (clips/, recordings/, exports/, …) appear in the flat panel
  // alongside top-level files. Skips dot/underscore-prefixed entries.
  ipcMain.handle('files:listRecursive', async (_event, dir: string, maxDepth = 4): Promise<FileInfo[]> => {
    if (!fs.existsSync(dir)) return []
    const out: FileInfo[] = []
    const walk = (current: string, depth: number) => {
      if (depth > maxDepth) return
      let entries: fs.Dirent[]
      try { entries = fs.readdirSync(current, { withFileTypes: true }) } catch { return }
      for (const entry of entries) {
        if (entry.name.startsWith('.') || entry.name.startsWith('_')) continue
        const entryPath = path.join(current, entry.name)
        if (entry.isDirectory()) { walk(entryPath, depth + 1); continue }
        // Skip encoder outputs still being written (clip exports,
        // conversions) — the Session Videos panel would list the
        // half-written file as a normal, clickable video. The converter's
        // completion event triggers a reload that reveals the finished file.
        if (isInFlightWrite(entryPath)) continue
        let size = 0, mtime = 0
        try { const stat = fs.statSync(entryPath); size = stat.size; mtime = stat.mtimeMs } catch {}
        out.push({
          name: entry.name,
          path: entryPath,
          size,
          mtime,
          isDirectory: false,
          extension: path.extname(entry.name).toLowerCase(),
        })
      }
    }
    walk(dir, 0)
    return out
  })

  ipcMain.handle('files:mkdir', async (_event, dirPath: string) => {
    fs.mkdirSync(dirPath, { recursive: true })
  })

  // A link of the app, opened in the system browser. Web addresses only.
  ipcMain.handle('files:openUrl', async (_event, url: unknown) => {
    await openInBrowser(url)
  })

  // The shared logs folder (APP-20), for the Settings button that opens it.
  ipcMain.handle('logs:getDir', async (): Promise<string> => logsDir())

  ipcMain.handle('files:openInExplorer', async (_event, filePath: string) => {
    try {
      const stat = fs.statSync(filePath)
      if (stat.isDirectory()) {
        shell.openPath(filePath)
      } else {
        shell.showItemInFolder(filePath)
      }
    } catch {
      // Path doesn't exist (e.g. a launcher item whose exe is gone) — open
      // the nearest existing ancestor so the user still lands near the
      // problem instead of nothing happening.
      let dir = path.dirname(filePath)
      while (dir && !fs.existsSync(dir)) {
        const parent = path.dirname(dir)
        if (parent === dir) return
        dir = parent
      }
      if (dir) shell.openPath(dir)
    }
  })

  ipcMain.handle('files:readFile', async (_event, filePath: string) => {
    return fs.readFileSync(filePath, 'utf-8')
  })

  ipcMain.handle('files:saveScreenshot', async (_event, destPath: string, base64Data: string) => {
    const buffer = Buffer.from(base64Data, 'base64')
    fs.writeFileSync(destPath, buffer)
    return destPath
  })

  // Batch fs.statSync across a list of paths, returning each file's size
  // in bytes (or null on stat failure). Batched because the asset panel
  // renders dozens of images at a time — N IPC round-trips would be wasteful.
  ipcMain.handle('files:getFileSizes', async (_event, paths: string[]): Promise<(number | null)[]> => {
    return paths.map(p => {
      try { return fs.statSync(p).size }
      catch { return null }
    })
  })

  // Single-file recycle-bin move. Used by per-image delete buttons (e.g.
  // carousel thumbnails) where streams:deleteStreamFiles would be too
  // broad. Errors surface to the caller so the UI can show a failure.
  ipcMain.handle('files:trashFile', async (_event, filePath: string) => {
    await trashItemWithRetry(filePath)
    // No explicit streams:changed here. This used to fire one immediately for SM
    // thumbnails so an open editor could reconcile before a quick re-save
    // resurrected the file — but the in-use guard now blocks deleting the variant
    // that's currently open, so that race is gone. Firing per-file (a thumbnail's
    // png + json = two events) also bypassed the chokidar debounce and made the
    // Streams page reload several times per delete. The watcher's single
    // debounced event now covers the refresh; the editor reconciles off that.
  })

  // Pull the OS-cached shell thumbnail for a file (the same image Explorer
  // shows). Returns a data URL the renderer can use directly as <img src>.
  // Avoids the renderer decoding full-resolution images (1920×1080+ PNGs)
  // just to display them at picker thumbnail sizes — typical bitmap is a
  // few-KB PNG instead of multi-MB. Falls back to null on platforms /
  // formats where the OS has no thumbnail, so callers can revert to a
  // direct file:// URL.
  ipcMain.handle('files:getNativeThumbnail', async (_event, filePath: string, size: number = 256): Promise<string | null> => {
    try {
      const img = await nativeImage.createThumbnailFromPath(path.normalize(filePath), { width: size, height: size })
      if (img.isEmpty()) return null
      return img.toDataURL()
    } catch {
      return null
    }
  })

  ipcMain.handle('files:checkLocalFiles', async (_event, filePaths: string[]): Promise<boolean[]> => {
    return checkLocalFiles(filePaths)
  })

  // Diagnostic: returns the raw Windows file attributes for a single path so we
  // can see exactly which cloud-provider flags it's setting. Useful for
  // troubleshooting "why is this file being treated as local when it's a
  // cloud placeholder" issues.
  ipcMain.handle('files:debugFileAttrs', async (_event, filePath: string): Promise<{
    exists: boolean
    raw: number
    hex: string
    flags: Record<string, boolean>
    isLocalByMask: boolean
  }> => {
    if (process.platform !== 'win32') {
      return { exists: fs.existsSync(filePath), raw: 0, hex: '0x0', flags: {}, isLocalByMask: true }
    }
    const escaped = filePath.replace(/'/g, "''")
    const script = `try { [int][System.IO.File]::GetAttributes('${escaped}') } catch { -1 }`
    const result = spawnSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command', script
    ], { encoding: 'utf8', timeout: 5000 })
    const raw = parseInt((result.stdout || '').trim(), 10)
    if (isNaN(raw) || raw === -1) {
      return { exists: false, raw: -1, hex: '-1', flags: {}, isLocalByMask: true }
    }
    const flags = {
      READONLY:                 (raw & 0x1)        !== 0,
      HIDDEN:                   (raw & 0x2)        !== 0,
      SYSTEM:                   (raw & 0x4)        !== 0,
      DIRECTORY:                (raw & 0x10)       !== 0,
      ARCHIVE:                  (raw & 0x20)       !== 0,
      NORMAL:                   (raw & 0x80)       !== 0,
      TEMPORARY:                (raw & 0x100)      !== 0,
      SPARSE_FILE:              (raw & 0x200)      !== 0,
      REPARSE_POINT:            (raw & 0x400)      !== 0,
      COMPRESSED:               (raw & 0x800)      !== 0,
      OFFLINE:                  (raw & 0x1000)     !== 0,
      NOT_CONTENT_INDEXED:      (raw & 0x2000)     !== 0,
      ENCRYPTED:                (raw & 0x4000)     !== 0,
      INTEGRITY_STREAM:         (raw & 0x8000)     !== 0,
      VIRTUAL:                  (raw & 0x10000)    !== 0,
      NO_SCRUB_DATA:            (raw & 0x20000)    !== 0,
      RECALL_ON_OPEN:           (raw & 0x40000)    !== 0,
      PINNED:                   (raw & 0x80000)    !== 0,
      UNPINNED:                 (raw & 0x100000)   !== 0,
      RECALL_ON_DATA_ACCESS:    (raw & 0x400000)   !== 0,
    }
    return {
      exists: true,
      raw,
      hex: '0x' + raw.toString(16),
      flags,
      isLocalByMask: (raw & OFFLINE_MASK) === 0,
    }
  })

  ipcMain.handle('files:startCloudDownload', async (event, filePath: string) => {
    if (process.platform !== 'win32') return
    // Opening the file for reading triggers Windows cloud provider (OneDrive etc.) to hydrate it
    fs.open(filePath, 'r', (err, fd) => {
      if (!err) {
        const buf = Buffer.alloc(1)
        fs.read(fd, buf, 0, 1, 0, () => fs.close(fd, () => {}))
      }
    })
    const win = BrowserWindow.fromWebContents(event.sender)
    // Clear any existing poller for this file before starting a new one
    const existing = activeDownloadPollers.get(filePath)
    if (existing) clearInterval(existing)
    // Async attribute check per tick — the old isFileConfirmedLocal was a
    // SYNCHRONOUS PowerShell spawn (up to 5s) every 2s, forever, per stuck
    // file, hard-blocking the main process. Overlap guard so a slow check
    // can't stack; stops when the window goes away (it used to outlive it)
    // or after a hard lifetime cap for downloads that will never finish
    // (sync client paused, file unpinned server-side).
    const startedAt = Date.now()
    const MAX_POLL_MS = 4 * 60 * 60 * 1000
    let checking = false
    const t = setInterval(() => {
      if (!win || win.isDestroyed() || Date.now() - startedAt > MAX_POLL_MS) {
        clearInterval(t)
        activeDownloadPollers.delete(filePath)
        return
      }
      if (checking) return
      checking = true
      checkLocalFiles([filePath])
        .then(([local]) => {
          checking = false
          if (!local) return
          clearInterval(t)
          activeDownloadPollers.delete(filePath)
          if (win && !win.isDestroyed()) {
            win.webContents.send('files:cloudDownloadDone', filePath)
          }
        })
        .catch(() => { checking = false })
    }, 2000)
    activeDownloadPollers.set(filePath, t)
  })

  ipcMain.handle('files:cancelCloudDownload', async (_event, filePath: string) => {
    const t = activeDownloadPollers.get(filePath)
    if (t) {
      clearInterval(t)
      activeDownloadPollers.delete(filePath)
    }
  })

  // Lightweight directory listing — names and type only, no stat() calls, safe for cloud-synced folders
  ipcMain.handle('files:listNames', async (_event, dirPath: string): Promise<{ name: string; isDirectory: boolean }[]> => {
    try {
      return fs.readdirSync(dirPath, { withFileTypes: true }).map(e => ({
        name: e.name,
        isDirectory: e.isDirectory()
      }))
    } catch {
      return []
    }
  })

  // Watcher
  // Its log (RULE-4): the header, and records older than the limit removed.
  initRulesLog()
  ipcMain.handle('watcher:start', async (event, rules: WatchRule[]) => {
    fileWatcher.clearCallbacks()
    fileWatcher.onFileMatched((watchEvent: WatchEvent) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      if (win && !win.isDestroyed()) {
        win.webContents.send('watcher:fileMatched', watchEvent)
      }
    })
    // streamsDir / streamMode are no longer passed in: the watcher reads
    // them live from the store on each match, so changing the streams root
    // in Settings doesn't strand a running rule on the old path.
    fileWatcher.start(rules)
    // Non-blocking: process existing files for rules that opted in
    fileWatcher.processExistingFiles()
  })

  ipcMain.handle('watcher:stop', async () => {
    fileWatcher.stop()
  })

  // Cancel one in-flight watcher operation (activity-row cancel button).
  // Returns false when the id is no longer in flight (already finished).
  ipcMain.handle('watcher:cancelEvent', async (_event, eventId: string) => {
    return fileWatcher.cancel(eventId)
  })
}
