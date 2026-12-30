// Which addresses are the app's own pages (APP-76).
//
// A window of the app shows one of the app's own pages and nothing else, and
// only such a page is handed the app's functions. Both rules ask the same
// question, "is this address one of the app's own pages?". It is answered
// here, with tests, by the exact address of each page.

/** The question a preload script asks the main process before it hands its
 *  page anything: is the page at this address one of the app's own? */
export const OWN_PAGE_QUESTION = 'page:isOwn'

/** True when `url` is exactly the page at `page`: a `file:` address in a
 *  built app, the dev server's address while developing. A query, a
 *  fragment, or a user name is no part of a page's address, so an address
 *  that carries one counts as another page. */
export function isSamePage(url: string, page: string): boolean {
  try {
    const asked = new URL(url)
    const own = new URL(page)
    if (asked.search || asked.hash || asked.username || asked.password) return false
    if (asked.protocol !== own.protocol || asked.host !== own.host) return false
    // Windows file names do not tell upper from lower case, and a drive letter
    // can arrive in either.
    const path = (u: URL): string => (u.protocol === 'file:' ? decodeURIComponent(u.pathname).toLowerCase() : u.pathname)
    return path(asked) === path(own)
  } catch {
    // No address at all, or one whose encoding cannot be read.
    return false
  }
}

/** True when `url` is exactly one of `ownPages`. */
export function isOwnPage(url: string, ownPages: readonly string[]): boolean {
  return ownPages.some(page => isSamePage(url, page))
}
