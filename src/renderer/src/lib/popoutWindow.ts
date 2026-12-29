// The pop-out video window, as the main window sees it (PLR-48).
//
// The main window opens the pop-out page as its child window and hands it
// the picture of its player: a stream of frames that are already decoded,
// so the pop-out reads no file and runs no decoder of its own. A stream can
// be handed to another window only by the window that opened it, as an
// object in the same process; nothing goes over a connection. (Until PLR-48
// a WebRTC connection carried it, which opened sockets on every network
// address of the PC and compressed the picture a second time on the way.)
//
// The window is opened once and kept. The main process hides and shows it
// (src/main/ipc/videoPopup.ts), and its page offers one function to the
// window that opened it: showStream.

/** The pop-out page's window, with what its page (src/popup.ts) offers. */
export interface PopoutWindow extends Window {
  /** Shows a stream in the pop-out, or clears the picture with `null`. */
  showStream?: (stream: MediaStream | null) => void
}

/** The name of the pop-out's window, so a second open reaches the same one. */
const WINDOW_NAME = 'sm-video-popup'
/** How long the pop-out page may take to load before opening counts as failed. */
const READY_WITHIN_MS = 5000

let popout: PopoutWindow | null = null

function ready(win: PopoutWindow | null): win is PopoutWindow {
  try {
    return !!win && !win.closed && typeof win.showStream === 'function'
  } catch {
    // The window is gone, or its page is not one of the app's.
    return false
  }
}

/** The pop-out window with its page loaded: the one that is already there,
 *  or a new one. Null when it could not be opened. */
async function openPopoutWindow(): Promise<PopoutWindow | null> {
  if (ready(popout)) return popout
  // The address is relative, so it is the app's own pop-out page in a built
  // app and on the dev server alike. The main process makes a window for
  // that page and for no other.
  const opened = window.open('popup.html', WINDOW_NAME) as PopoutWindow | null
  if (!opened) return null
  const deadline = Date.now() + READY_WITHIN_MS
  while (Date.now() < deadline) {
    if (ready(opened)) {
      popout = opened
      return opened
    }
    await new Promise(resolve => setTimeout(resolve, 25))
  }
  return null
}

/** Hands the pop-out window a stream to show. False when there is no
 *  pop-out window to show it in. */
export async function showInPopout(stream: MediaStream): Promise<boolean> {
  const win = await openPopoutWindow()
  if (!win?.showStream) return false
  win.showStream(stream)
  return true
}

/** Clears the pop-out's picture. The window itself stays for the next time. */
export function clearPopout(): void {
  if (ready(popout)) popout.showStream?.(null)
}
