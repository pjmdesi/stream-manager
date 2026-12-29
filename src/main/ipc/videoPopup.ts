import { app, ipcMain, BrowserWindow, screen } from 'electron'
import type { BrowserWindowConstructorOptions } from 'electron'
import { join } from 'path'
import { pathToFileURL } from 'url'
import Store from 'electron-store'
import { isDev, iconPath } from '../env'
import { isPopoutPage } from '../../shared/popoutPage'

// The pop-out video (PLR-48).
//
// The pop-out is a child window of the main window: the main window opens
// the pop-out page with window.open and hands it the picture of its player
// directly, as a stream of frames that are already decoded. Until PLR-48 the
// two windows were strangers that passed the picture over a WebRTC
// connection. WebRTC opens sockets on every network address of the PC, also
// for a connection between two windows of one app, which made Windows
// Firewall ask about the app and broke the rule that the app listens for
// this PC only. A stream can only be handed to a window the sender opened,
// which is why the main window opens it and this file adopts it.

// ── Popup window state persistence ───────────────────────────────────────────
interface PopupState { x: number; y: number; width: number; height: number }
const popupStateStore = new Store<{ popupState: PopupState | null }>({
  name: 'popup-window-state',
  defaults: { popupState: null },
})

function loadPopupState(): PopupState | null {
  const state = popupStateStore.get('popupState')
  if (!state) return null
  // Discard saved position if the window would end up off all connected displays
  const onScreen = screen.getAllDisplays().some(d =>
    state.x < d.bounds.x + d.bounds.width  &&
    state.x + state.width  > d.bounds.x    &&
    state.y < d.bounds.y  + d.bounds.height &&
    state.y + state.height > d.bounds.y
  )
  return onScreen ? state : null
}

function savePopupState(win: BrowserWindow): void {
  if (win.isDestroyed()) return
  const [x, y]           = win.getPosition()
  const [width, height]  = win.getSize()
  popupStateStore.set('popupState', { x, y, width, height })
}

// ── The popup window is opened by the main window on first use and reused:
// hidden and shown rather than destroyed and recreated, so the compositor
// surface stays warm between opens.
let popupWindow: BrowserWindow | null = null
let popupPageReady = false
let senderWindow: BrowserWindow | null = null
let onSenderClosed: (() => void) | null = null
let dragStart: { screenX: number; screenY: number; winX: number; winY: number } | null = null

// Allow the real close (and app exit) when the process is actually quitting.
let appIsQuitting = false
app.on('before-quit', () => { appIsQuitting = true })

function computePopupSize(
  videoWidth: number, videoHeight: number,
  cropMode: string | undefined,
): { winW: number; winH: number; aspectRatio: number } {
  const { width: screenW, height: screenH } = screen.getPrimaryDisplay().workAreaSize
  const maxW = Math.floor(screenW * 0.85)
  const maxH = Math.floor(screenH * 0.85)

  if (cropMode === '9:16') {
    const cropAspect = 9 / 16
    const scale = Math.min(1, maxH / videoHeight, maxW / (videoHeight * cropAspect))
    const winH = Math.max(180, Math.round(videoHeight * scale))
    const winW = Math.max(101, Math.round(winH * cropAspect))
    return { winW, winH, aspectRatio: cropAspect }
  }

  const scale = Math.min(1, maxW / videoWidth, maxH / videoHeight)
  const winW = Math.max(320, Math.round(videoWidth * scale))
  const winH = Math.max(180, Math.round(videoHeight * scale))
  return { winW, winH, aspectRatio: videoWidth / videoHeight }
}

// Compute the inline CSS to position the video element within the popup window
// for a given crop mode. All values are expressed as percentages / calc() so
// the layout stays correct at any window size without needing to be recomputed.
function computeCropStyle(
  _winW: number, _winH: number,
  videoWidth: number, videoHeight: number,
  cropMode: string | undefined, cropX: number | undefined,
): string | null {
  if (cropMode === '9:16') {
    const cropAspect   = 9 / 16
    const sourceAspect = videoWidth / videoHeight
    // How much wider the video is than the window (e.g. 16/9 source ≈ 3.16× a 9:16 window)
    const widthRatio = sourceAspect / cropAspect          // e.g. 3.160...
    const overhang   = widthRatio - 1                     // fraction of window width that sticks out
    const pan        = (cropX ?? 0.5) * overhang          // how far left to shift (as fraction of window width)
    const widthPct   = (widthRatio * 100).toFixed(4)      // e.g. "316.0494"
    const leftPct    = (-pan * 100).toFixed(4)            // e.g. "-108.0247"
    return `position:absolute;top:0;height:100%;width:${widthPct}%;left:${leftPct}%;object-fit:fill;`
  }
  return null
}

// Resize win to (newW × newH) keeping its visual center in place,
// clamped so the window stays within the nearest display's work area.
function resizeAroundCenter(win: BrowserWindow, newW: number, newH: number): void {
  const [curW, curH] = win.getSize()
  const [curX, curY] = win.getPosition()
  const cx = curX + Math.round(curW / 2)
  const cy = curY + Math.round(curH / 2)
  const wa = screen.getDisplayNearestPoint({ x: cx, y: cy }).workArea
  const x  = Math.max(wa.x, Math.min(wa.x + wa.width  - newW, cx - Math.round(newW / 2)))
  const y  = Math.max(wa.y, Math.min(wa.y + wa.height - newH, cy - Math.round(newH / 2)))
  win.setBounds({ x, y, width: newW, height: newH })
}

// Compute a new (w, h) that preserves the user's current height while
// matching a new aspect ratio, clamped to min/max bounds.
function sizeFromHeight(
  currentH: number, aspectRatio: number,
  minW: number, minH: number, maxW: number,
): { w: number; h: number } {
  let h = Math.max(minH, currentH)
  let w = Math.round(h * aspectRatio)
  if (w < minW) { w = minW; h = Math.round(w / aspectRatio) }
  if (w > maxW) { w = maxW; h = Math.round(w / aspectRatio) }
  return { w, h }
}

function hidePopup() {
  if (!popupWindow || popupWindow.isDestroyed() || !popupWindow.isVisible()) return

  savePopupState(popupWindow)
  popupWindow.hide()
  // The next time it opens it shows the whole picture again (its zoom and
  // pan are for what is on screen now). Sent here as well as on opening, so
  // the window does not come up zoomed for a moment.
  popupWindow.webContents.send('popup:command', 'zoom-reset')

  // Notify the main renderer that the popup is visually dismissed.
  // Intentionally keep senderWindow and onSenderClosed intact — the main window
  // may close later while the popup is hidden, and we need the listener active
  // so the popup is destroyed and window-all-closed can fire.
  if (senderWindow && !senderWindow.isDestroyed()) {
    senderWindow.webContents.send('popup:closed')
  }
}

/** The address of the app's own pop-out page. */
function popoutPageUrl(): string {
  // On the dev server the main window's page is the server's root, so the
  // pop-out page it opens is the root's popup.html, whether or not the
  // server's address was given with a slash at its end.
  return isDev && process.env['ELECTRON_RENDERER_URL']
    ? new URL('/popup.html', process.env['ELECTRON_RENDERER_URL']).href
    : pathToFileURL(join(__dirname, '../renderer/popup.html')).href
}

/** True when a page asks to open the app's own pop-out page. The main
 *  window's open handler makes a window for this address alone. */
export function isVideoPopupUrl(url: string): boolean {
  return isPopoutPage(url, popoutPageUrl())
}

/** What the pop-out window is made with when the main window opens it. */
export function videoPopupWindowOptions(): BrowserWindowConstructorOptions {
  return {
    width: 640,
    height: 360,
    minWidth: 101,
    minHeight: 90,
    frame: false,
    roundedCorners: false,
    backgroundColor: '#000000',
    title: 'Video Pop-Up',
    icon: iconPath,
    show: false,
    // A window a page opens shares that page's process and takes most of
    // its web settings from it. The preload below is taken; a
    // backgroundThrottling setting here would not be (measured), so that one
    // is set on the window itself in adoptVideoPopup.
    webPreferences: {
      preload: join(__dirname, '../preload/popup.js'),
      sandbox: false,
      webSecurity: false,
    },
  }
}

/** Takes over the window the main window just opened for the pop-out page.
 *  It stays hidden until the main window asks for it (`popup:open`). */
export function adoptVideoPopup(win: BrowserWindow): void {
  popupWindow = win
  // A streamer's capture reads this window while another program is in
  // front of it. Without this the window stops drawing once it is covered.
  win.webContents.setBackgroundThrottling(false)
  popupPageReady = !win.webContents.isLoading()
  const onLoaded = (): void => {
    popupPageReady = true
    if (isDev) win.webContents.openDevTools({ mode: 'detach' })
  }
  if (popupPageReady) onLoaded()
  else win.webContents.once('did-finish-load', onLoaded)

  // Debounced position/size save on every move or resize
  let saveTimer: ReturnType<typeof setTimeout> | null = null
  const debouncedSave = () => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      if (!win.isDestroyed()) savePopupState(win)
    }, 500)
  }
  win.on('move',   debouncedSave)
  win.on('resize', debouncedSave)

  // Hide instead of close when the user dismisses the popup — BUT allow the real
  // close when the app is actually quitting so window-all-closed can fire.
  win.on('close', e => {
    if (!appIsQuitting) {
      e.preventDefault()
      hidePopup()
    }
  })

  win.on('closed', () => {
    if (popupWindow !== win) return
    popupWindow = null
    popupPageReady = false
    senderWindow = null
    onSenderClosed = null
  })
}

const onMouseDown = (_: Electron.IpcMainEvent, sx: number, sy: number) => {
  if (!popupWindow || popupWindow.isDestroyed()) return
  const [winX, winY] = popupWindow.getPosition()
  dragStart = { screenX: sx, screenY: sy, winX, winY }
}
const onMouseDrag = (_: Electron.IpcMainEvent, sx: number, sy: number) => {
  if (!dragStart || !popupWindow || popupWindow.isDestroyed()) return
  popupWindow.setPosition(
    dragStart.winX + (sx - dragStart.screenX),
    dragStart.winY + (sy - dragStart.screenY),
  )
}
const onMouseUp = (_: Electron.IpcMainEvent, sx: number, sy: number) => {
  if (!dragStart || !popupWindow || popupWindow.isDestroyed()) return
  const moved = Math.abs(sx - dragStart.screenX) >= 4 || Math.abs(sy - dragStart.screenY) >= 4
  dragStart = null
  if (!moved) hidePopup()
}

export function registerVideoPopupIPC(): void {
  ipcMain.on('popup:mousedown', onMouseDown)
  ipcMain.on('popup:mousedrag', onMouseDrag)
  ipcMain.on('popup:mouseup',   onMouseUp)

  // popup:open sizes, places, and shows the pop-out window. The main window
  // opened that window and handed it the picture before asking; the answer
  // is false when there is no such window to show.
  ipcMain.handle('popup:open', async (event, videoWidth: number, videoHeight: number, cropMode?: string, cropX?: number): Promise<boolean> => {
    const popup = popupWindow
    if (!popup || popup.isDestroyed()) return false

    if (popup.isVisible()) {
      // Asked again while it shows: the main window has just handed over a
      // fresh picture, so only the shape and the crop are brought up to date.
      const { aspectRatio: liveAspect } = computePopupSize(videoWidth, videoHeight, cropMode)
      popup.setAspectRatio(liveAspect)
      const [curW, curH] = popup.getSize()
      const liveCrop = computeCropStyle(curW, curH, videoWidth, videoHeight, cropMode, cropX)
      popup.webContents.send('popup:command', 'crop', liveCrop ?? null)
      popup.focus()
      return true
    }

    // Track which main window opened the popup so we can relay events back,
    // and destroy the popup (not just hide) when the main window closes so
    // window-all-closed fires and the app can exit.
    if (onSenderClosed && senderWindow && !senderWindow.isDestroyed()) {
      senderWindow.removeListener('closed', onSenderClosed)
    }
    senderWindow = BrowserWindow.fromWebContents(event.sender)
    onSenderClosed = () => {
      const pw = popupWindow
      senderWindow = null
      onSenderClosed = null
      dragStart = null
      if (pw && !pw.isDestroyed()) pw.destroy()
    }
    senderWindow?.once('closed', onSenderClosed)

    const { winW, winH, aspectRatio } = computePopupSize(videoWidth, videoHeight, cropMode)
    popup.setAspectRatio(aspectRatio)

    const savedState = loadPopupState()
    let actualW: number, actualH: number
    if (savedState) {
      // Restore from saved height; derive width from current aspect ratio so the
      // window is always the right shape regardless of crop mode at time of save.
      const { width: screenW } = screen.getPrimaryDisplay().workAreaSize
      const [minW, minH] = popup.getMinimumSize()
      actualH = Math.max(minH, savedState.height)
      actualW = Math.round(actualH * aspectRatio)
      if (actualW < minW) { actualW = minW; actualH = Math.round(actualW / aspectRatio) }
      if (actualW > Math.floor(screenW * 0.95)) { actualW = Math.floor(screenW * 0.95); actualH = Math.round(actualW / aspectRatio) }
      popup.setSize(actualW, actualH)
      popup.setPosition(savedState.x, savedState.y)
    } else {
      actualW = winW
      actualH = winH
      popup.setSize(winW, winH)
    }

    const sendLayout = () => {
      const cropStyle = computeCropStyle(actualW, actualH, videoWidth, videoHeight, cropMode, cropX)
      popup.webContents.send('popup:command', 'zoom-reset')
      popup.webContents.send('popup:command', 'crop', cropStyle ?? null)
    }

    if (popupPageReady) {
      sendLayout()
    } else {
      popup.webContents.once('did-finish-load', () => {
        popupPageReady = true
        sendLayout()
      })
    }

    popup.show()
    popup.focus()
    return true
  })

  ipcMain.handle('popup:setcrop', async (_event, videoWidth: number, videoHeight: number, cropMode: string, cropX: number) => {
    if (!popupWindow || popupWindow.isDestroyed() || !popupWindow.isVisible()) return
    const { aspectRatio } = computePopupSize(videoWidth, videoHeight, cropMode)
    const [minW, minH] = popupWindow.getMinimumSize()
    const { width: screenW } = screen.getPrimaryDisplay().workAreaSize
    const [, curH] = popupWindow.getSize()
    const { w, h } = sizeFromHeight(curH, aspectRatio, minW, minH, Math.floor(screenW * 0.95))
    resizeAroundCenter(popupWindow, w, h)
    popupWindow.setAspectRatio(aspectRatio)
    const cropStyle = computeCropStyle(w, h, videoWidth, videoHeight, cropMode, cropX)
    popupWindow.webContents.send('popup:command', 'crop', cropStyle ?? null)
  })

  ipcMain.handle('popup:close', async () => hidePopup())
  ipcMain.on('popup:close', () => hidePopup())
}
