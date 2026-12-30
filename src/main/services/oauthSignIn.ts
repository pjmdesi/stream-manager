import { randomBytes } from 'crypto'
import type { ServerResponse } from 'http'
import { openInBrowser } from './openInBrowser'
import { listenOnThisPc, type LocalListener } from './localListener'
import { oauthResultPage } from './oauthCallbackPage'
import { readOAuthReturn } from '../../shared/oauthReturn'

// The browser part of a YouTube or Twitch sign-in, shared by both (INTG-6).
//
// The app opens the service's sign-in page in the system browser and waits
// for the browser to come back to a listener on this PC with a code. Two
// things keep that return honest: the listener takes requests from this PC
// only (localListener.ts), and the return has to carry the one-time value
// this sign-in put into the address (src/shared/oauthReturn.ts). A request
// without it gets a page and changes nothing, so a stray or made-up request
// can neither finish a sign-in nor end one.

/** How long a sign-in waits for the browser to come back. */
const WAIT_MS = 5 * 60 * 1000

export interface BrowserSignIn {
  service: 'YouTube' | 'Twitch'
  /** The address the service sends the browser back to. It is registered in
   *  the user's own Google project or Twitch app, so it never changes. */
  redirectUri: string
  /** The service's sign-in address for this sign-in's one-time value. */
  authUrl: (state: string) => string
}

/** Opens the service's sign-in page in the browser and resolves with the
 *  code the service sends back. Rejects when the service refuses, when the
 *  listener's port is taken, and when nothing comes back in time. */
export function signInThroughBrowser(signIn: BrowserSignIn): Promise<string> {
  const { service, redirectUri } = signIn
  const state = randomBytes(32).toString('base64url')
  const port = Number(new URL(redirectUri).port)

  return new Promise<string>((resolve, reject) => {
    let listener: LocalListener | null = null
    let done = false
    const finish = (settle: () => void): void => {
      if (done) return
      done = true
      clearTimeout(timer)
      listener?.close()
      settle()
    }
    const timer = setTimeout(() => finish(() => reject(new Error('OAuth timed out'))), WAIT_MS)

    const page = (res: ServerResponse, status: number, html: string): void => {
      // The browser keeps no connection open, so a closed listener is gone.
      res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' })
      res.end(html)
    }

    listenOnThisPc(port, (req, res) => {
      const answer = done ? { kind: 'not-found' as const } : readOAuthReturn(req.url, redirectUri, state)
      switch (answer.kind) {
        case 'code':
          page(res, 200, oauthResultPage({ ok: true, service }))
          finish(() => resolve(answer.code))
          break
        case 'error':
          page(res, 200, oauthResultPage({ ok: false, service }))
          finish(() => reject(new Error(answer.error)))
          break
        case 'not-this-sign-in':
          page(res, 400, oauthResultPage({ ok: false, service, notThisSignIn: true }))
          break
        default:
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', Connection: 'close' })
          res.end('Not found')
      }
    }).then(
      started => {
        listener = started
        if (done) started.close()
        else void openInBrowser(signIn.authUrl(state))
      },
      err => finish(() => reject(err)),
    )
  })
}
