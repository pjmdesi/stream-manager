// Which address the main window may open as a window of its own (PLR-48).
//
// The pop-out video is a child window of the main window: the main window
// opens the app's own pop-out page and hands it the picture of its player
// directly. Every other address a page asks to open goes to the system
// browser and gets no window. So the question "is this the pop-out page?"
// decides whether the app makes a window, and it is answered here, with
// tests, by the exact address of that page.

/** True when `url` is exactly the app's pop-out page. `popoutPage` is that
 *  page's own address: a `file:` address in a built app, the dev server's
 *  address while developing. A query or a fragment is no part of it. */
export function isPopoutPage(url: string, popoutPage: string): boolean {
  let asked: URL
  let own: URL
  try {
    asked = new URL(url)
    own = new URL(popoutPage)
  } catch {
    return false
  }
  if (asked.search || asked.hash || asked.username || asked.password) return false
  if (asked.protocol !== own.protocol || asked.host !== own.host) return false
  // Windows file names do not tell upper from lower case, and a drive letter
  // can arrive in either.
  const path = (u: URL): string => (u.protocol === 'file:' ? decodeURIComponent(u.pathname).toLowerCase() : u.pathname)
  return path(asked) === path(own)
}
