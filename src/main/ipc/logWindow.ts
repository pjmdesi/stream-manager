import { BrowserWindow, clipboard, ipcMain, screen, shell } from 'electron'
import { join } from 'path'
import Store from 'electron-store'
import { isDev, iconPath } from '../env'
import { addLogLine, getLogLines, onLogLine } from '../services/appConsole'
import { LOG_LEVELS, type LogLevel } from '../../shared/logLine'

// The log window (IDEA-6): the app log, live, in a window of its own.
//
// A window and not a dialog, for two reasons. A dialog would block the app
// while it is open, and a log is watched while the thing that goes wrong is
// done again. And a window of its own still opens when a page of the app
// has crashed. It is opened with Ctrl+Shift+Backquote (the pair to
// Ctrl+Backquote, which opens DevTools) or from Settings, and the same keys
// close it.
//
// The window has its own page (`log.html`) and its own small bridge
// (`preload/log.ts`). Log lines are sent to this window alone, not
// broadcast: every other window would get every line the app prints.

interface Bounds { x?: number; y?: number; width: number; height: number }
const stateStore = new Store<{ bounds: Bounds }>({
  name: 'log-window-state',
  defaults: { bounds: { width: 900, height: 520 } },
})

let logWindow: BrowserWindow | null = null
let stopLines: (() => void) | null = null
let saveTimer: ReturnType<typeof setTimeout> | null = null
/** The colors the main window was given by the theme, so that this one
 *  opens in them before its page has loaded. */
let chromeOf: () => { backgroundColor: string; borderColor?: string } = () => ({ backgroundColor: '#131825' })

function loadBounds(): Bounds {
  const saved = stateStore.get('bounds')
  if (typeof saved.x !== 'number' || typeof saved.y !== 'number') return { width: saved.width, height: saved.height }
  // A place on a display that is no longer connected is dropped.
  const onScreen = screen.getAllDisplays().some(d =>
    saved.x! < d.bounds.x + d.bounds.width && saved.x! + saved.width > d.bounds.x &&
    saved.y! < d.bounds.y + d.bounds.height && saved.y! + saved.height > d.bounds.y)
  return onScreen ? saved : { width: saved.width, height: saved.height }
}

function saveBounds(): void {
  if (!logWindow || logWindow.isDestroyed() || logWindow.isMinimized() || logWindow.isMaximized()) return
  stateStore.set('bounds', logWindow.getBounds())
}

function createLogWindow(): BrowserWindow {
  const { backgroundColor, borderColor } = chromeOf()
  const win = new BrowserWindow({
    ...loadBounds(),
    minWidth: 480,
    minHeight: 240,
    frame: false,
    backgroundColor,
    ...(borderColor ? { accentColor: borderColor } : {}),
    title: 'App log',
    icon: iconPath,
    show: false,
    // navigateOnDragDrop is Electron's default, written out: a drop on the
    // window loads nothing.
    webPreferences: { preload: join(__dirname, '../preload/log.js'), sandbox: false, navigateOnDragDrop: false },
  })
  if (isDev && process.env['ELECTRON_RENDERER_URL']) win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/log.html`)
  else win.loadFile(join(__dirname, '../renderer/log.html'))
  win.once('ready-to-show', () => win.show())

  // Each new line goes to this window as it is added.
  stopLines = onLogLine(line => {
    if (!win.isDestroyed()) win.webContents.send('log:line', line)
  })

  win.webContents.on('before-input-event', (event, input) => {
    // Electron's Input.type is camelCase ('keyDown').
    if (input.type !== 'keyDown' || input.code !== 'Backquote' || !(input.control || input.meta) || input.alt) return
    event.preventDefault()
    // The key that opened the window closes it; without Shift it opens this
    // window's own DevTools, as it does in the app's window.
    if (input.shift) win.close()
    else win.webContents.toggleDevTools()
  })

  const saveSoon = (): void => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(saveBounds, 500)
  }
  win.on('move', saveSoon)
  win.on('resize', saveSoon)
  win.on('close', () => {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null }
    saveBounds()
  })
  win.on('closed', () => {
    stopLines?.()
    stopLines = null
    logWindow = null
  })
  return win
}

/** Opens the log window, or brings it to the front. */
export function openLogWindow(): void {
  if (logWindow && !logWindow.isDestroyed()) {
    if (logWindow.isMinimized()) logWindow.restore()
    logWindow.show()
    logWindow.focus()
    return
  }
  logWindow = createLogWindow()
}

/** The shortcut in the app's window: opens the log window, and closes it
 *  when it is already open. */
export function toggleLogWindow(): void {
  if (logWindow && !logWindow.isDestroyed()) logWindow.close()
  else openLogWindow()
}

/** Takes the log window down with the app's window: left open, it would
 *  keep the app running with nothing else on screen. */
export function destroyLogWindow(): void {
  if (logWindow && !logWindow.isDestroyed()) logWindow.destroy()
}

/** True for the log window: the places that take "the first window" for the
 *  app's own have to pass it over. */
export function isLogWindow(win: BrowserWindow): boolean {
  return win === logWindow
}

const MAX_PAGE_TEXT = 20_000

export function registerAppLogIPC(chrome: () => { backgroundColor: string; borderColor?: string }): void {
  chromeOf = chrome

  // What a page has to say (its errors and warnings) joins the same log.
  // The line names the window it came from; the text is the page's.
  ipcMain.on('log:fromPage', (event, payload: { level?: unknown; text?: unknown }) => {
    const level = LOG_LEVELS.includes(payload?.level as LogLevel) ? payload.level as LogLevel : 'error'
    if (typeof payload?.text !== 'string' || !payload.text) return
    const url = event.sender.getURL()
    const from = url.includes('popup.html') ? 'popup' : url.includes('log.html') ? 'logwin' : 'app'
    const text = payload.text.length > MAX_PAGE_TEXT ? `${payload.text.slice(0, MAX_PAGE_TEXT)} (cut)` : payload.text
    addLogLine(level, from, text)
  })

  ipcMain.on('log:open', () => openLogWindow())
  ipcMain.handle('log:get', () => getLogLines())
  ipcMain.on('log:showFile', () => shell.showItemInFolder(getLogLines().file))
  // Copy, from the log window only. The lines are the scrubbed ones.
  ipcMain.on('log:copy', (event, text: unknown) => {
    if (BrowserWindow.fromWebContents(event.sender) === logWindow && typeof text === 'string') clipboard.writeText(text)
  })
  // The log window's own title bar. The app's `window:*` channels act on
  // the app's window whoever sends them, so this window has its own.
  ipcMain.on('log:window', (event, action: unknown) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win || win !== logWindow) return
    if (action === 'close') win.close()
    else if (action === 'minimize') win.minimize()
  })
}
