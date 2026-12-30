import { contextBridge, ipcRenderer } from 'electron'
import { OWN_PAGE_QUESTION } from '../shared/ownPage'

// The one way a preload script hands functions to its page (APP-76).
//
// A preload script runs for whatever page its window shows. The app's
// functions are for the app's own pages only, so before anything is handed
// over the main process is asked whether this page is one of them
// (src/main/services/ownPages.ts). The lint rule in eslint.config.mjs keeps
// `contextBridge.exposeInMainWorld` out of the rest of `src`.

/** Hands `api` to the page as `window[name]`, when the page is one of the
 *  app's own. Any other page gets nothing. */
export function exposeToOwnPage(name: string, api: Record<string, unknown>): void {
  // The page's address as the preload script sees it (the preload scripts
  // are compiled without the browser's types, hence the cast).
  const address = (globalThis as unknown as { location: { href: string } }).location.href
  const own = ipcRenderer.sendSync(OWN_PAGE_QUESTION, address) === true
  if (!own) {
    console.error(`[preload] this page is not one of the app's own, so it gets no "${name}"`)
    return
  }
  // eslint-disable-next-line no-restricted-syntax -- the one place functions are handed to a page, checked above
  contextBridge.exposeInMainWorld(name, api)
}
