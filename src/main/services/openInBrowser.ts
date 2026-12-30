import { shell } from 'electron'
import { isWebAddress, schemeOf } from '../../shared/webAddress'

// The one way the app opens a web page in the system browser (APP-76).
//
// Windows opens an address with whatever program is registered for its
// scheme, so an address goes to Windows here only when it is a web address
// (`https:` or `http:`). Everything in the app that opens a link calls this:
// the pages through `openUrl`, a request for a new window, the sign-in. The
// lint rule in eslint.config.mjs keeps `shell.openExternal` out of the rest
// of `src`. (The Launcher starts what the user put on its list, of any kind;
// that is its job and its own call.)

/** Opens `url` in the system browser. Returns false, and opens nothing,
 *  when `url` is no web address. */
export async function openInBrowser(url: unknown): Promise<boolean> {
  if (typeof url !== 'string' || !isWebAddress(url)) {
    console.warn(`[open] not opened: only web addresses go to the browser (asked for a "${typeof url === 'string' ? schemeOf(url) : typeof url}" address)`)
    return false
  }
  // eslint-disable-next-line no-restricted-syntax -- the one place a web address is handed to Windows, checked above
  await shell.openExternal(url)
  return true
}
