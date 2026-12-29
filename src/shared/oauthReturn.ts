// What a request to the sign-in listener is (INTG-6).
//
// A YouTube or Twitch sign-in happens in the user's browser. The service
// sends the browser back to a small listener of the app with a code, and the
// app trades that code for the connection. The listener only takes requests
// from this PC, but a page open in the user's own browser can still make the
// browser ask it for anything. So the app puts a one-time value (`state`)
// into the sign-in address, the service hands it back with the code, and a
// request that does not carry it is no part of the sign-in that is waiting.
// Both services return `state` with the code and with a refusal.

export type OAuthReturn =
  /** The service's answer to this sign-in: the code to trade in. */
  | { kind: 'code'; code: string }
  /** The service's answer to this sign-in: it was refused or went wrong. */
  | { kind: 'error'; error: string }
  /** The sign-in address, but not for the sign-in that is waiting: an old
   *  tab, or a request someone made up. The sign-in keeps waiting. */
  | { kind: 'not-this-sign-in' }
  /** Any other address, a browser's request for a page icon for one. */
  | { kind: 'not-found' }

/** Reads one request to the sign-in listener. `requestUrl` is what the
 *  browser asked for (path and query), `redirectUri` the address the service
 *  sends the browser back to, `expectedState` the value this sign-in sent. */
export function readOAuthReturn(requestUrl: string | undefined, redirectUri: string, expectedState: string): OAuthReturn {
  if (!requestUrl) return { kind: 'not-found' }
  let url: URL
  try { url = new URL(requestUrl, redirectUri) } catch { return { kind: 'not-found' } }
  if (url.pathname !== new URL(redirectUri).pathname) return { kind: 'not-found' }
  // An empty expected value never matches, so a caller that forgot to make
  // one lets nothing through.
  if (!expectedState || url.searchParams.get('state') !== expectedState) return { kind: 'not-this-sign-in' }
  const code = url.searchParams.get('code')
  if (code) return { kind: 'code', code }
  return { kind: 'error', error: url.searchParams.get('error') || 'Authentication failed' }
}
