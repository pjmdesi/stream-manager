// What the app may hand to Windows to open in the browser (APP-76).
//
// Windows opens an address with whatever program is registered for its
// scheme. A `file:` address or a program's own scheme starts things that
// are no web page, so the app hands over web addresses only. The question
// "is this a web address?" is answered here, with tests.

/** True when `url` is a web address: `https:` or `http:`, with a host, and
 *  without a user name or a password in front of the host. */
export function isWebAddress(url: string): boolean {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return false
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false
  return parsed.hostname !== '' && parsed.username === '' && parsed.password === ''
}

/** The scheme of an address, for a log line that should not hold the
 *  address itself. */
export function schemeOf(url: string): string {
  const match = /^\s*([a-z][a-z\d+.-]*):/i.exec(url)
  return match ? `${match[1].toLowerCase()}:` : 'no scheme'
}
