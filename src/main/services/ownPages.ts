import { app, ipcMain } from 'electron'
import { join } from 'path'
import { pathToFileURL } from 'url'
import { isDev } from '../env'
import { isOwnPage, OWN_PAGE_QUESTION } from '../../shared/ownPage'
import { schemeOf } from '../../shared/webAddress'

// The app's windows stay on the app's own pages (APP-76).
//
// A window of the app shows one of the app's own pages and nothing else: a
// page from anywhere else has no business in a window that holds the app's
// functions. Two things hold that, and both are set up in one place, for
// every window there is and every window that is added later:
//  - a window does not leave its page, and no frame inside it loads a page
//    from elsewhere (`keepWindowsOnOwnPages`);
//  - a preload script hands its functions only to one of the app's own
//    pages, and asks here which those are (`exposeToOwnPage` in
//    src/preload/exposeApi.ts).

/** The pages the app is made of, by file name. */
export type OwnPage = 'index.html' | 'popup.html' | 'log.html'
const PAGES: readonly OwnPage[] = ['index.html', 'popup.html', 'log.html']

/** The dev server's address while developing, nothing in a built app. */
const devServer = (): string | undefined => (isDev ? process.env['ELECTRON_RENDERER_URL'] || undefined : undefined)

/** The address of one of the app's own pages: a `file:` address in a built
 *  app, the dev server's while developing. */
export function ownPageUrl(page: OwnPage): string {
  const server = devServer()
  return server ? new URL(`/${page}`, server).href : pathToFileURL(join(__dirname, '../renderer', page)).href
}

/** Every address that is one of the app's own pages. On the dev server the
 *  main page is also the server's root. */
function ownPages(): string[] {
  const server = devServer()
  return [...PAGES.map(ownPageUrl), ...(server ? [new URL('/', server).href] : [])]
}

/** True when `url` is exactly one of the app's own pages. */
export function isOwnPageUrl(url: string): boolean {
  return isOwnPage(url, ownPages())
}

/** Call once, before the first window is made. */
export function keepWindowsOnOwnPages(): void {
  // A preload script asks this before it hands its page anything.
  ipcMain.on(OWN_PAGE_QUESTION, (event, href: unknown) => {
    event.returnValue = typeof href === 'string' && isOwnPageUrl(href)
  })

  app.on('web-contents-created', (_event, contents) => {
    // The app's windows, the pop-out video among them. The developer tools
    // are a web page of their own kind and move about freely.
    if (contents.getType() !== 'window') return
    const stay = (details: { url: string; preventDefault: () => void }): void => {
      if (isOwnPageUrl(details.url)) return
      details.preventDefault()
      console.warn(`[window] a window was asked to load a page that is not the app's own (a "${schemeOf(details.url)}" address) and stayed where it was`)
    }
    // Any frame of the window, the main one included; a reload of the
    // window's own page passes.
    contents.on('will-frame-navigate', stay)
    contents.on('will-redirect', stay)
    // A window opens no window unless it says otherwise: the main window
    // sets its own handler, for the pop-out video.
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  })
}
