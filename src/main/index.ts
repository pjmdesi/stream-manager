// First, before anything else is loaded: from here on what the app prints
// is kept in the app log (IDEA-6), the lines of the modules below included.
import { flushAppLog, logRuntimeFacts, openAppLogFile } from './services/appConsole'
import { setLogSecretSource } from './services/logScrubber'
import { app, BrowserWindow, ipcMain, screen, Tray, Menu, MenuItem, nativeImage } from 'electron'
import { join } from 'path'
import fs from 'fs'
import Store from 'electron-store'
import { isDev, iconPath } from './env'

// ── Diagnostic: trace every mkdir of a date-pattern folder ───────────────
// A phantom "2024-06-18" stream folder keeps reappearing without explicit
// user action. Monkey-patches fs.mkdir{Sync} so any call whose target
// path contains a YYYY-MM-DD segment logs to console with a stack trace,
// pinpointing the call site. Catches both the explicit date folder and
// any path nested under it. Remove once the source is identified.
const __DATE_PATH_RE = /[\\/](\d{4}-\d{2}-\d{2})(-\d+)?([\\/]|$)/
const __origMkdirSync = fs.mkdirSync.bind(fs)
const __origMkdirP = fs.promises.mkdir.bind(fs.promises)
;(fs as unknown as { mkdirSync: typeof fs.mkdirSync }).mkdirSync = ((p: fs.PathLike, opts?: fs.MakeDirectoryOptions | number | string) => {
  if (typeof p === 'string' && __DATE_PATH_RE.test(p)) {
    console.warn('[date-folder mkdirSync]', p)
    console.warn(new Error('mkdir call site').stack)
  }
  return __origMkdirSync(p, opts as fs.MakeDirectoryOptions)
}) as typeof fs.mkdirSync
;(fs.promises as unknown as { mkdir: typeof fs.promises.mkdir }).mkdir = ((p: fs.PathLike, opts?: fs.MakeDirectoryOptions | fs.Mode) => {
  if (typeof p === 'string' && __DATE_PATH_RE.test(p)) {
    console.warn('[date-folder mkdir async]', p)
    console.warn(new Error('mkdir call site').stack)
  }
  return __origMkdirP(p, opts as fs.MakeDirectoryOptions)
}) as typeof fs.promises.mkdir

// x/y are optional: absent means "no saved position" (first run) and lets
// Electron center the window. They must NOT default to 0,0 — a genuine save
// at 0,0 (window snapped to the top-left) is a real position, and the old
// `|| undefined` falsy check treated it as unsaved and re-centered on every
// restart.
interface WindowState { x?: number; y?: number; width: number; height: number; maximized: boolean; borderColor?: string; backgroundColor?: string }

// The border Windows draws around the window takes a color of the theme.
// The renderer works it out and sends it (themes/windowBorder.ts); it is
// kept with the window's state so the next start has it before the page
// has loaded. Windows takes one color without opacity.
const BORDER_COLOR = /^#[0-9a-f]{6}$/i
let borderColor: string | undefined
// The window's own background, which shows before the page has loaded and
// at the edges while the window is resized: the color the saved theme's
// splash has, sent by the renderer and kept the same way (APP-86,
// themes/startup.ts). Without one it is the default theme's.
const DEFAULT_BACKGROUND = '#131825'
let backgroundColor: string | undefined
const withBorderColor = (): { borderColor?: string; backgroundColor?: string } => ({ ...(borderColor ? { borderColor } : {}), ...(backgroundColor ? { backgroundColor } : {}) })
const windowStateStore = new Store<{ windowState: WindowState }>({
  name: 'window-state',
  defaults: { windowState: { width: 1400, height: 900, maximized: false } }
})

function loadWindowState(): WindowState {
  const state = windowStateStore.get('windowState')
  // First run (or legacy 0,0 default that was never a real save): no
  // position — leave x/y undefined so Electron centers the window.
  if (typeof state.x !== 'number' || typeof state.y !== 'number') {
    return { ...state, x: undefined, y: undefined }
  }
  // Validate that the saved position is still on a connected display.
  const displays = screen.getAllDisplays()
  const onScreen = displays.some(d =>
    state.x! < d.bounds.x + d.bounds.width &&
    state.x! + state.width > d.bounds.x &&
    state.y! < d.bounds.y + d.bounds.height &&
    state.y! + state.height > d.bounds.y
  )
  // Off-screen (display disconnected): drop the position and re-center
  // rather than pinning to 0,0.
  return onScreen ? state : { ...state, x: undefined, y: undefined }
}

function saveWindowState(win: BrowserWindow): void {
  if (win.isMaximized()) {
    windowStateStore.set('windowState', { ...windowStateStore.get('windowState'), maximized: true, ...withBorderColor() })
    return
  }
  const { x, y, width, height } = win.getBounds()
  windowStateStore.set('windowState', { x, y, width, height, maximized: false, ...withBorderColor() })
}

const electronApp = { setAppUserModelId: (id: string) => app.setAppUserModelId(id) }
const optimizer = { watchWindowShortcuts: (_win: BrowserWindow) => {} }

if (process.platform === 'win32') {
  app.setAppUserModelId('com.streammanager')
}

// Dev-only single-instance guard. Forgetting a tray-hidden dev instance and
// running `npm run dev` again left two apps fighting over the vite port,
// watcher, and relay — with the stale one still on screen looking like the
// new code. The lock only binds instances that REQUEST it, so a packaged
// build (which never asks) still runs alongside the dev app — deliberate:
// streaming on the dist build while developing is a normal workflow here.
if (!app.isPackaged) {
  if (!app.requestSingleInstanceLock()) {
    console.log('[main] Stream Manager is already running — focusing the existing instance instead. Close it first if you meant to launch fresh code.')
    app.quit()
  } else {
    app.on('second-instance', () => {
      const win = BrowserWindow.getAllWindows().find(w => !isLogWindow(w))
      if (!win || win.isDestroyed()) return
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
      win.webContents.send('app:secondInstanceBlocked')
    })
  }
}
import { registerVideoIPC } from './ipc/video'
import { registerFilesIPC } from './ipc/files'
import { registerTemplatesIPC } from './ipc/templates'
import { registerThemesIPC } from './ipc/themes'
import { registerConverterIPC, getConverterStatus, getActiveConversionCounts, prepareConverterForQuit, discardKeptOutputsForQuit } from './ipc/converter'
import { registerStoreIPC, getConfig, getConfigDecrypted, setConfigPartial, applyLoginItem, applyUiZoomToWindows, migrateConfigSecrets } from './ipc/store'
import { registerAppLogIPC, toggleLogWindow, destroyLogWindow, isLogWindow } from './ipc/logWindow'
import { getTokens as getYouTubeTokens } from './services/youtubeAuth'
import { getTokens as getTwitchTokens } from './services/twitchAuth'
import { registerStreamsIPC, backupMetaOnQuit } from './ipc/streams'
import { registerCombineIPC, isCombineRunning } from './ipc/combine'
import { registerYouTubeIPC } from './ipc/youtube'
import { registerTwitchIPC } from './ipc/twitch'
import { adoptVideoPopup, isVideoPopupUrl, registerVideoPopupIPC, videoPopupWindowOptions } from './ipc/videoPopup'
import { registerLauncherIPC, getLauncherGroups, launchGroupById } from './ipc/launcher'
import { registerClaudeIPC } from './ipc/claude'
import { registerNetIPC } from './ipc/net'
import { watchOutsideLoads } from './services/outsideLoads'
import { keepWindowsOnOwnPages } from './services/ownPages'
import { answerHomeFolders } from './services/homeFolders'
import { openInBrowser } from './services/openInBrowser'
import { registerThumbnailIPC } from './ipc/thumbnail'
import { registerCloudSyncIPC, getActiveCloudCounts } from './ipc/cloudSync'
import { registerStreamRelayIPC } from './ipc/streamRelay'
import { relayManager } from './services/streamRelay/relayManager'
import { holdsQuit, type QuitBlockers } from '../shared/quitQuestion'
import { endOpenJobLogs } from './services/conversionLog'
import { registerUpdateCheckIPC } from './services/updateCheck'
import { tempManager } from './services/tempManager'
import { fileWatcher } from './services/fileWatcher'
import { startOrphanSweep, killAllChildren, ffmpegChildCounts, trackedChildren } from './services/ffmpegChildren'

function createWindow(): BrowserWindow {
  const savedState = loadWindowState()
  borderColor = typeof savedState.borderColor === 'string' && BORDER_COLOR.test(savedState.borderColor) ? savedState.borderColor : undefined
  backgroundColor = typeof savedState.backgroundColor === 'string' && BORDER_COLOR.test(savedState.backgroundColor) ? savedState.backgroundColor : undefined

  const mainWindow = new BrowserWindow({
    x: savedState.x,
    y: savedState.y,
    width: savedState.width,
    height: savedState.height,
    minWidth: 1000,
    minHeight: 700,
    autoHideMenuBar: true,
    titleBarStyle: 'hiddenInset',
    frame: false,
    backgroundColor: backgroundColor ?? DEFAULT_BACKGROUND,
    ...(borderColor ? { accentColor: borderColor } : {}),
    icon: iconPath,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      webSecurity: false, // Required for local file:// audio/video
      allowRunningInsecureContent: false,
      // Electron's default, written out: a file or a link dropped on the
      // window loads nothing. The drop zones take their drops as before.
      navigateOnDragDrop: false,
      // Electron's built-in spell checker is on by default, but set
      // explicitly so the context-menu handler below can rely on
      // params.misspelledWord / params.dictionarySuggestions being
      // populated for editable fields.
      spellcheck: true
    }
  })

  if (savedState.maximized) mainWindow.maximize()

  // Debounced save on move/resize
  let saveTimer: ReturnType<typeof setTimeout> | null = null
  const debouncedSave = () => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => saveWindowState(mainWindow), 500)
  }
  mainWindow.on('move', debouncedSave)
  mainWindow.on('resize', debouncedSave)
  mainWindow.on('close', () => saveWindowState(mainWindow))

  // A page that asks for a new window gets none: a web address goes to the
  // system browser, and any other address is dropped (openInBrowser). The
  // one exception is the app's own pop-out video page,
  // which the main window opens as its child so that it can hand it the
  // player's picture directly (PLR-48, see ipc/videoPopup.ts).
  mainWindow.webContents.setWindowOpenHandler((details) => {
    if (isVideoPopupUrl(details.url)) {
      return { action: 'allow', overrideBrowserWindowOptions: videoPopupWindowOptions() }
    }
    void openInBrowser(details.url)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('did-create-window', (childWindow, details) => {
    if (isVideoPopupUrl(details.url)) adoptVideoPopup(childWindow)
  })

  // ── Ctrl+W and Ctrl+Q (APP-62) ───────────────────────────────────────────
  // Ctrl+W closes what the page has open (a sidebar, the Player's video, the
  // Thumbnail editor's session). The key is taken here and handed to the
  // page, which knows what that is; with nothing open it does nothing. Until
  // this, Electron's hidden default menu had the key and closed the window
  // with it (APP-106). Ctrl+Q quits through the window's `close`, so the
  // question before quitting is asked as for any quit.
  // preventDefault keeps the key from the page and from the menu. A held
  // key acts once.
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !input.control || input.alt || input.meta || input.shift) return
    const key = input.key.toLowerCase()
    if (key !== 'w' && key !== 'q') return
    event.preventDefault()
    if (input.isAutoRepeat) return
    if (key === 'w') mainWindow.webContents.send('app:closeOpen')
    else mainWindow.close()
  })

  // ── UI zoom shortcuts (Bugs #3, APP-12) ──────────────────────────────────
  // ALL zoom handling lives here now. Electron's invisible default menu
  // previously owned Ctrl+- / Ctrl+0 while the Bugs #3 fix owned only
  // zoom-in (the menu's own zoom-in accelerator "Ctrl+Plus" matches just
  // Ctrl+Shift+= on US layouts) — which left zoom changes split across two
  // authorities, unobservable and unpersisted. The shortcuts walk a
  // browser-style percent ladder; config.uiZoomPercent is the single
  // source of truth (also editable from Settings → Appearance) and every
  // change is announced to the renderer for the zoom overlay.
  // preventDefault swallows the default menu's accelerators so nothing
  // double-fires.
  const ZOOM_LADDER = [33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400]
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !input.control || input.alt || input.meta) return
    const zoomIn = input.key === '=' || input.key === '+'
    const zoomOut = input.key === '-' || input.key === '_'
    const zoomReset = input.key === '0'
    if (!zoomIn && !zoomOut && !zoomReset) return
    event.preventDefault()
    const cur = getConfig().uiZoomPercent
    const next = zoomReset ? 100
      : zoomIn ? (ZOOM_LADDER.find(p => p > cur) ?? ZOOM_LADDER[ZOOM_LADDER.length - 1])
      : ([...ZOOM_LADDER].reverse().find(p => p < cur) ?? ZOOM_LADDER[0])
    if (next === cur) {
      // At the ladder's edge (or already 100% on reset) — still flash the
      // overlay so the keypress visibly registered.
      mainWindow.webContents.send('app:zoomChanged', { percent: cur })
      return
    }
    setConfigPartial({ uiZoomPercent: next })
    applyUiZoomToWindows(next, true)
  })
  // Re-apply on every load (startup and Ctrl+R) — overrides Electron's own
  // per-origin zoom memory so the config stays the truth.
  mainWindow.webContents.on('did-finish-load', () => {
    applyUiZoomToWindows(getConfig().uiZoomPercent, false)
  })

  mainWindow.webContents.on('context-menu', (_event, params) => {
    const { isEditable, selectionText, editFlags, misspelledWord, dictionarySuggestions } = params
    const hasSelection = selectionText.trim().length > 0
    if (!isEditable && !hasSelection) return

    const menu = new Menu()

    // Spell-check section: appears at the top when the cursor is on a
    // misspelled word inside an editable field. Chromium populates
    // dictionarySuggestions automatically when spellcheck is enabled in
    // webPreferences. Up to 5 suggestions are returned; clicking one
    // replaces the misspelled word in place.
    if (isEditable && misspelledWord) {
      if (dictionarySuggestions.length > 0) {
        for (const suggestion of dictionarySuggestions) {
          menu.append(new MenuItem({
            label: suggestion,
            click: () => mainWindow.webContents.replaceMisspelling(suggestion),
          }))
        }
      } else {
        menu.append(new MenuItem({ label: 'No suggestions', enabled: false }))
      }
      menu.append(new MenuItem({ type: 'separator' }))
      menu.append(new MenuItem({
        label: 'Add to dictionary',
        click: () => mainWindow.webContents.session.addWordToSpellCheckerDictionary(misspelledWord),
      }))
      menu.append(new MenuItem({ type: 'separator' }))
    }

    if (isEditable) {
      menu.append(new MenuItem({ role: 'undo', enabled: editFlags.canUndo }))
      menu.append(new MenuItem({ role: 'redo', enabled: editFlags.canRedo }))
      menu.append(new MenuItem({ type: 'separator' }))
      menu.append(new MenuItem({ role: 'cut', enabled: editFlags.canCut }))
    }
    if (isEditable || hasSelection) {
      menu.append(new MenuItem({ role: 'copy', enabled: editFlags.canCopy || hasSelection }))
    }
    if (isEditable) {
      menu.append(new MenuItem({ role: 'paste', enabled: editFlags.canPaste }))
      menu.append(new MenuItem({ role: 'selectAll', enabled: editFlags.canSelectAll }))
    }
    menu.popup({ window: mainWindow })
  })

  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
    mainWindow.webContents.openDevTools({ mode: 'detach' })
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  // Ctrl+` opens DevTools in any build — scoped to the app window via
  // before-input-event. The old globalShortcut.register was OS-GLOBAL: it
  // stole the key from every other app (VS Code's terminal toggle) the
  // whole time SM ran, even hidden in the tray.
  mainWindow.webContents.on('before-input-event', (event, input) => {
    // NOTE: Electron's Input.type is camelCase ('keyDown'), not the DOM's
    // lowercase 'keydown' — matching the wrong casing silently never fires.
    if (
      input.type === 'keyDown' && input.code === 'Backquote' &&
      (input.control || input.meta) && !input.alt && !input.shift
    ) {
      event.preventDefault()
      mainWindow.webContents.toggleDevTools()
    }
    // Its pair, with Shift: the app log, what the main process and the
    // pages have printed (IDEA-6). By the key's place on the keyboard and
    // not by an accelerator, which matches US layouts only (the lesson of
    // the zoom keys).
    if (
      input.type === 'keyDown' && input.code === 'Backquote' &&
      (input.control || input.meta) && !input.alt && input.shift
    ) {
      event.preventDefault()
      toggleLogWindow()
    }
  })
  // The log window goes with this one: left open, it would keep the app
  // running with nothing else on screen. On `closed` and not on `close`,
  // which the quit confirmation can still call off.
  mainWindow.on('closed', () => destroyLogWindow())

  // Window control IPC
  ipcMain.on('window:minimize', () => mainWindow.minimize())
  ipcMain.on('window:maximize', () => {
    if (mainWindow.isMaximized()) mainWindow.restore()
    else mainWindow.maximize()
  })
  ipcMain.handle('window:isMaximized', () => mainWindow.isMaximized())
  mainWindow.on('maximize',   () => mainWindow.webContents.send('window:maximizeChange', true))
  mainWindow.on('unmaximize', () => mainWindow.webContents.send('window:maximizeChange', false))
  ipcMain.on('window:close', () => mainWindow.close())
  // The theme's color for the window's border. Saved with the window's
  // state the next time that is saved (a move, a resize, closing).
  ipcMain.on('window:borderColor', (_event, color: unknown) => {
    if (typeof color !== 'string' || !BORDER_COLOR.test(color) || color === borderColor) return
    borderColor = color
    if (process.platform === 'win32' && !mainWindow.isDestroyed()) mainWindow.setAccentColor(color)
  })
  // The saved theme's color for the window's own background, kept the same way.
  ipcMain.on('window:backgroundColor', (_event, color: unknown) => {
    if (typeof color !== 'string' || !BORDER_COLOR.test(color) || color === backgroundColor) return
    backgroundColor = color
    if (!mainWindow.isDestroyed()) mainWindow.setBackgroundColor(color)
  })

  // Native redo for the focused editable field. Chromium maps redo to Ctrl+Y
  // on Windows but not Ctrl+Shift+Z; the renderer detects the editable +
  // Ctrl/Cmd+Shift+Z and routes here so text inputs match the app's
  // Ctrl+Shift+Z redo convention. `sender.redo()` is the same native command
  // the right-click "Redo" menu item fires.
  ipcMain.on('edit:redo', (e) => e.sender.redo())

  return mainWindow
}

const gotLock = app.requestSingleInstanceLock()
// This copy of the app is the one that stays: its lines go into the log
// file from here. A second copy never gets this far in the file's regard.
if (gotLock) openAppLogFile()
if (!gotLock) {
  // Hard exit, not app.quit(): quit is asynchronous and the module keeps
  // executing, so the redundant instance reached the ready handler and
  // briefly became a full second app (its own window with the open
  // animation, a second tray icon, the relay spawning ffmpeg and
  // re-triggering the firewall prompt) before the quit landed. The
  // primary has already been notified (second-instance fires inside
  // requestSingleInstanceLock), so there is nothing left to do here.
  // Found during the v2.6.0 sweep, 2026-09-08.
  app.exit(0)
}

app.on('second-instance', () => {
  // The app's own window: the log window may be the first in the list.
  const win = BrowserWindow.getAllWindows().find(w => !isLogWindow(w))
  if (win) {
    if (win.isMinimized()) win.restore()
    if (!win.isVisible()) win.show()
    win.focus()
    // Flash the taskbar icon so the user gets a visual cue that their second
    // launch attempt was redirected to the existing instance. Windows stops
    // the flash automatically when the user interacts with the window.
    win.flashFrame(true)
  }
})

/** Tray-initiated group launch. Failures surface IN-APP (rule: no OS
 *  notifications, ever): bring the window up and let the renderer show the
 *  error modal — same pattern as the post-stream Twitch auto-update problem
 *  modal. Silence would just be a dishonest "Launched". */
async function launchGroupFromTray(mainWindow: BrowserWindow, groupId: string, groupName: string): Promise<void> {
  const { launched, failed } = await launchGroupById(groupId)
  if (failed.length === 0) return
  if (mainWindow.isDestroyed()) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
  mainWindow.webContents.send('launcher:groupLaunchFailed', { groupName, launched, failed })
}

function buildTrayMenu(mainWindow: BrowserWindow): Electron.Menu {
  const watcherStatus = fileWatcher.getStatus()
  const converterStatus = getConverterStatus()
  const config = getConfig()
  const launcherGroups = getLauncherGroups()

  const watcherLabel = watcherStatus.active
    ? `Watcher: Active · ${watcherStatus.ruleCount} rule${watcherStatus.ruleCount !== 1 ? 's' : ''}`
    : 'Watcher: Off'
  const converterLabel = converterStatus.active
    ? `Converter: ${converterStatus.label}`
    : 'Converter: Idle'

  // Layout: app brand at top, then rarely-touched startup toggles, then the
  // live watcher/converter status (sits right above the actions so the user
  // can glance at it before clicking), then Open + Quit at the very bottom
  // where the cursor lands when the menu pops up from the tray.
  return Menu.buildFromTemplate([
    { label: 'Stream Manager', enabled: false },
    { type: 'separator' },
    {
      label: 'Start with Windows',
      type: 'checkbox',
      checked: !!config?.startWithWindows,
      // Dev builds would register the dev-electron exe path with Windows
      // login, which is never what we want. Only allow toggling in packaged
      // builds.
      enabled: app.isPackaged,
      click: (item) => {
        applyLoginItem(item.checked)
        // Through the broadcasting helper so an open Settings page (and any
        // other consumer of the shared config state) sees the change live.
        setConfigPartial({ startWithWindows: item.checked })
      }
    },
    {
      label: 'Start Minimized',
      type: 'checkbox',
      checked: !!config?.startMinimized,
      enabled: app.isPackaged && !!config?.startWithWindows,
      click: (item) => {
        setConfigPartial({ startMinimized: item.checked })
      }
    },
    { type: 'separator' },
    { label: watcherLabel, enabled: false },
    { label: converterLabel, enabled: false },
    // Launch groups — same action as the sidebar launcher widget, reachable
    // without opening the window. Menu is rebuilt per right-click, so the
    // list always reflects the current groups. (No per-group icons — native
    // menus can't render the launcher's fetched app icons.)
    ...(launcherGroups.length > 0
      ? [
          { type: 'separator' as const },
          ...launcherGroups.map(g => ({
            label: `Launch "${g.name}"`,
            enabled: g.apps.some(a => !!a.path),
            click: () => { void launchGroupFromTray(mainWindow, g.id, g.name) },
          })),
        ]
      : []),
    { type: 'separator' },
    {
      label: 'Open', click: () => {
        mainWindow.show()
        mainWindow.focus()
      }
    },
    { label: 'Quit', click: () => app.quit() }
  ])
}

// Last-resort error traps. Without these, ANY uncaught exception or
// unhandled rejection in main (observed: a transient EPERM stat from a
// watcher's write-stability polling racing a killed ffmpeg's file-handle
// release) pops Electron's modal "JavaScript error in the main process"
// dialog — scary, stackless, and for transient fs races entirely
// pointless. Log the FULL stack instead so the next occurrence is
// actually diagnosable, and keep the app running.
process.on('uncaughtException', (err) => {
  console.error('[main] uncaught exception:', err?.stack ?? err)
})
process.on('unhandledRejection', (reason) => {
  console.error('[main] unhandled rejection:', (reason as Error)?.stack ?? reason)
})

// Before any window exists: every window stays on the app's own pages, and
// only those pages are handed the app's functions (APP-76).
keepWindowsOnOwnPages()
answerHomeFolders()

app.whenReady().then(() => {
  // Belt and braces for the single-instance exit above: should the hard
  // exit ever be deferred past ready, the redundant instance must still
  // never build a window, tray or relay.
  if (!gotLock) return

  // What the app runs on, and from here on every process of its own that
  // dies and every window that stops responding (APP-33). Before the first
  // window exists, so that it is watched too.
  logRuntimeFacts()

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // Register handlers needed immediately on startup
  registerStoreIPC()    // useStore calls getConfig on mount
  registerThemesIPC()   // a theme of the user's own is read as soon as the app shows
  // Encrypt-at-rest migration for stored secrets (safeStorage needs app
  // ready, which is why this runs here): plaintext config secrets from
  // pre-encryption builds are re-written encrypted, and reading the two
  // token stores once triggers their own migrate-on-read the same way.
  // Idempotent and cheap on every later launch.
  try {
    migrateConfigSecrets()
    getYouTubeTokens()
    getTwitchTokens()
  } catch (e) {
    console.error('[main] Secret-at-rest migration failed (non-fatal):', e)
  }
  // What the app log must never hold (IDEA-6): the secrets the app has,
  // read from the stores now that they can be decrypted, and read again as
  // they change (a token is refreshed, a key is entered). The relay's
  // inbound key is left out when it is the default word, which is no secret
  // and would be cut out of ordinary text.
  setLogSecretSource(() => {
    const config = getConfigDecrypted()
    const youtube = getYouTubeTokens()
    const twitch = getTwitchTokens()
    return [
      config.youtubeClientSecret, config.twitchClientSecret, config.claudeApiKey,
      config.streamRelayOutboundKey, config.streamRelayInboundKey, config.streamRelayNetworkKey,
      youtube?.accessToken, youtube?.refreshToken, twitch?.accessToken, twitch?.refreshToken,
    ].filter((value): value is string => typeof value === 'string' && value.length > 0)
  })
  // The log's own handlers are needed from the first render: a page sends
  // its errors here as soon as it has one.
  registerAppLogIPC(() => ({ backgroundColor: backgroundColor ?? DEFAULT_BACKGROUND, ...(borderColor ? { borderColor } : {}) }))
  registerStreamsIPC()  // default page — calls listStreams + watchStreamsDir on first render
  registerFilesIPC()   // WatcherContext may autostart the watcher on mount
  registerCloudSyncIPC()  // streams page probes cloud-sync:is-active on mount
  registerUpdateCheckIPC()

  // Re-register the startup entry on each launch to self-heal if the app
  // has been moved (applyLoginItem is a no-op in unpackaged builds).
  if (getConfig().startWithWindows) applyLoginItem(true)

  // Before the first window loads anything: what the browser engine sends
  // outside goes into the network log (INTG-3).
  watchOutsideLoads()

  const mainWindow = createWindow()

  // Dev-only: load the React DevTools browser extension so the Components +
  // Profiler tabs appear in the detached DevTools. (Verified: the extension's
  // hook has no perceptible effect on animation smoothness — the dev-build
  // sidebar-slide hitch is identical with and without it, so this stays
  // unconditional rather than behind an opt-in flag.) The dynamic import +
  // isDev guard keep this devDependency out of packaged builds (it's never
  // required in prod). Electron registers extension content scripts
  // asynchronously, so the first page load always races the install and misses
  // the DevTools hook (the tabs only worked after a manual Ctrl+R) — installing
  // before createWindow doesn't help and broke the DevTools auto-open. Instead,
  // once the install resolves, reload the page one time to automate that Ctrl+R.
  if (isDev) {
    void import('electron-devtools-installer')
      .then((mod) => {
        // CJS interop varies by how electron-vite emits the externalized import
        // (require → module.exports; dynamic import → namespace), so resolve the
        // installer fn + React id defensively from both the module.exports
        // object and any lexer-detected named export.
        const m = mod as any
        const exp = m.default ?? m
        const installExtension = typeof exp === 'function' ? exp : (exp.default ?? exp)
        const reactTools = exp.REACT_DEVELOPER_TOOLS ?? m.REACT_DEVELOPER_TOOLS
        return installExtension(reactTools, { loadExtensionOptions: { allowFileAccess: true } })
      })
      .then((res: unknown) => {
        console.log(`[devtools] React DevTools loaded: ${(res as any)?.name ?? res}`)
        const wc = mainWindow.webContents
        if (wc.isDestroyed()) return
        // Reload after the initial load settles so the two don't interleave.
        if (wc.isLoading()) wc.once('did-finish-load', () => { if (!wc.isDestroyed()) wc.reload() })
        else wc.reload()
      })
      .catch((err: unknown) => console.warn('[devtools] React DevTools failed to load:', err))
  }

  // Create system tray — always visible while app is running
  const trayIcon = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 })
  const tray = new Tray(trayIcon)
  tray.setToolTip('Stream Manager')

  tray.on('click', () => {
    if (mainWindow.isVisible()) {
      mainWindow.focus()
    } else {
      mainWindow.show()
      mainWindow.focus()
    }
  })

  tray.on('right-click', () => {
    // Build a fresh menu on every right-click and pass it directly to popUpContextMenu.
    // Passing via setContextMenu() causes Windows to cache and show the old menu before
    // the right-click event fires, resulting in stale status lines.
    tray.popUpContextMenu(buildTrayMenu(mainWindow))
  })

  // Minimize-to-tray IPC — called by the title bar button
  ipcMain.on('window:minimizeToTray', () => {
    mainWindow.hide()
  })

  // Confirm before quitting while anything is going on that a quit would cut
  // off: conversions, a combine, the file operations of auto-rules, a stream
  // going through the relay, cloud files that are not settled, or an unsaved
  // Settings draft (src/shared/quitQuestion.ts words the question, APP-107).
  // Intercepts the window's 'close' event and asks the renderer to show its
  // own styled modal; the renderer calls back via 'app:proceedQuit'. Because
  // app.quit() routes through this close event too, tray Quit and Alt+F4
  // are covered.
  let confirmedClose = false
  // Mirrored from the renderer (SettingsPage → App → here) so the close
  // path can see the draft state the in-app nav guard already tracks.
  let rendererSettingsDirty = false
  ipcMain.on('app:settingsDirty', (_event, dirty: boolean) => {
    rendererSettingsDirty = !!dirty
  })
  mainWindow.on('close', (event) => {
    if (confirmedClose) return
    const blockers: QuitBlockers = {
      ...getActiveConversionCounts(),
      fileOps: fileWatcher.getActiveFileOpCount(),
      settingsDirty: rendererSettingsDirty,
      relayStreaming: relayManager.getStatus().state === 'streaming',
      combining: isCombineRunning(),
      ...getActiveCloudCounts(),
    }
    if (!holdsQuit(blockers)) {
      // Nothing to confirm, but archive outputs kept for "Replace anyway"
      // (CONV-15) end with the app; the confirmed-quit path below covers
      // them through prepareConverterForQuit, this path has to do it here.
      discardKeptOutputsForQuit()
      return
    }
    event.preventDefault()
    if (!mainWindow.isVisible()) {
      mainWindow.show()
      mainWindow.focus()
    }
    mainWindow.webContents.send('app:confirmQuit', blockers)
  })
  ipcMain.on('app:proceedQuit', async () => {
    confirmedClose = true
    // Converter teardown: kills in-flight encodes, parks standalone jobs
    // for the next launch, and clears partial outputs (bounded
    // best-effort; still-locked files are swept next launch).
    await prepareConverterForQuit()
    // Abort in-flight watcher copies and sweep their partial destination
    // files while the process is still alive to do it.
    await fileWatcher.abortAllInFlight()
    mainWindow.close()
  })

  // Start minimized: hide the window before it's shown if both flags are
  // set. With the only-at-startup sub-option on, this applies solely to
  // launches the Windows login item made (it passes --from-autostart);
  // manual launches open the window normally (APP-9).
  if (app.isPackaged) {
    const config = getConfig()
    const launchedAtStartup = process.argv.includes('--from-autostart')
    if (
      config.startWithWindows && config.startMinimized &&
      (!config.startMinimizedOnlyAtStartup || launchedAtStartup)
    ) {
      mainWindow.once('ready-to-show', () => mainWindow.hide())
    }
  }

  // Defer page-specific handlers — only called when the user navigates there
  setImmediate(() => {
    registerVideoIPC()
    registerTemplatesIPC()
    registerConverterIPC()
    registerCombineIPC()
    registerYouTubeIPC()
    registerTwitchIPC()
    registerVideoPopupIPC()
    registerLauncherIPC()
    registerClaudeIPC()
    registerNetIPC()
    registerThumbnailIPC()
    // Stream Relay — registers IPC + auto-starts the ffmpeg child if the
    // user had it enabled when SM last quit. Deferred since the YouTube
    // integration page is the typical entry point and the relay's auto-
    // start logic looks at the saved config which is already loaded.
    registerStreamRelayIPC()
    // Periodic check that every ffmpeg child SM has spawned still has an
    // owner in SM's own state; orphans are killed (CONV-17). The handler
    // is a diagnostic: `await window.api.getFfmpegChildren()` in DevTools
    // shows what SM believes it is running.
    startOrphanSweep()
    ipcMain.handle('app:ffmpegChildren', () => ({ counts: ffmpegChildCounts(), children: trackedChildren() }))

    // Eagerly probe available GPU encoders so the preset editor's encoder
    // dropdown is instant when the user opens it. Result is cached in
    // ffmpegService for the lifetime of the process.
    import('./services/ffmpegService').then(m => m.detectAvailableEncoders().catch(() => {}))
  })

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  fileWatcher.stop()
  // Jobs still open in the conversion log end here as interrupted, so the
  // quit reads as one rather than as a crash.
  endOpenJobLogs('app closed')
  // No ffmpeg outlives the app: converter encodes the quit path has
  // already cancelled, plus Combine, the player's extractions and the
  // relay, which used to survive a quit and hold its port.
  killAllChildren('quit')
  tempManager.cleanupAll()
  // Catch the tail of the rolling _meta.json backups: writes since the last
  // interval-gated backup get one final copy before shutdown.
  backupMetaOnQuit()
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// Last guard for quits that skip window-all-closed. Idempotent: children
// already gone are no longer registered.
app.on('will-quit', () => { endOpenJobLogs('app closed'); killAllChildren('quit'); flushAppLog() })
