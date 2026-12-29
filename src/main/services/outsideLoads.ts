import { net, session, type Session } from 'electron'
import { recordPlainRequest } from './apiLog'
import { localIsoTime } from './appLogs'
import type { PlainRequest } from '../../shared/apiLogRecord'

// What goes out through the browser engine, into the network log (INTG-3).
//
// The app's windows load a few things from outside by themselves: the
// thumbnails of YouTube videos, straight from YouTube's image servers. And
// the main process fetches through the same engine where a site would turn
// away anything that is no browser: a favicon for the Launcher, a thumbnail
// to save into the library. None of that passes `apiFetch`. Electron lets a
// program watch every request of a session, so one hook here records them
// all, as facts with no content.
//
// What the hook does not see: Node's own `fetch` (the service calls and the
// internet check, which `apiLog.ts` records itself) and ffmpeg (the relay
// manager records its stream). That was tested on the built app,
// 2026-12-29.
//
// Electron keeps ONE listener per event and session: a second
// `webRequest.onCompleted(...)` anywhere would silently take this one's
// place. Nothing else in the app uses `webRequest`; what needs to see
// requests later is added here.

type LoadKind = Extract<PlainRequest['kind'], 'favicon' | 'thumbnail download'>

/** Only what leaves the PC. The app's own pages are files, and on the dev
 *  server they come from this PC. */
const OUTSIDE = { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }
const THIS_PC = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])

/** A request under way: when it left, and what it is for when the main
 *  process said so. Keyed by the engine's id for the request, which stays
 *  the same when the request is sent on to another address. */
const underWay = new Map<number, { at: number; kind?: LoadKind }>()
/** What the main process is about to fetch, by address, until the hook has
 *  seen the request. */
const announced = new Map<string, { kind: LoadKind; at: number }>()
const ANNOUNCED_FOR_MS = 30_000
const MAX_UNDER_WAY = 2000

function normal(url: string): string {
  try { return new URL(url).href } catch { return url }
}

function isOutside(url: string): boolean {
  try { return !THIS_PC.has(new URL(url).hostname.toLowerCase()) } catch { return false }
}

function takeAnnounced(url: string): LoadKind | undefined {
  const now = Date.now()
  for (const [key, entry] of announced) if (now - entry.at > ANNOUNCED_FOR_MS) announced.delete(key)
  const key = normal(url)
  const entry = announced.get(key)
  if (entry) announced.delete(key)
  return entry?.kind
}

function header(headers: Record<string, string[]> | undefined, name: string): string | null {
  if (!headers) return null
  for (const [key, values] of Object.entries(headers)) {
    if (key.toLowerCase() === name) return values[0] ?? null
  }
  return null
}

interface Seen {
  id: number
  url: string
  method: string
  resourceType?: string
  webContentsId?: number
  statusCode?: number
  responseHeaders?: Record<string, string[]>
  error?: string
}

function record(details: Seen, done: boolean): void {
  const began = underWay.get(details.id)
  if (done) underWay.delete(details.id)
  const now = Date.now()
  const length = Number(header(details.responseHeaders, 'content-length'))
  recordPlainRequest({
    kind: began?.kind ?? (details.webContentsId !== undefined ? 'window load' : 'app load'),
    method: details.method,
    url: details.url,
    sent: localIsoTime(began?.at ?? now),
    ms: began ? now - began.at : 0,
    status: details.statusCode,
    type: header(details.responseHeaders, 'content-type'),
    bytes: header(details.responseHeaders, 'content-length') !== null && Number.isFinite(length) ? length : null,
    resource: details.resourceType,
    // A request that completed reports the error "net::OK".
    error: details.error && details.error !== 'net::OK' ? details.error : undefined,
  })
}

/** Starts recording what the session sends outside. Called once, before the
 *  first window loads. */
export function watchOutsideLoads(ses: Session = session.defaultSession): void {
  ses.webRequest.onSendHeaders(OUTSIDE, details => {
    if (!isOutside(details.url)) return
    const before = underWay.get(details.id)
    if (underWay.size >= MAX_UNDER_WAY) underWay.clear()
    // Sent on to another address: the purpose stays, the clock starts again.
    underWay.set(details.id, { at: Date.now(), kind: before?.kind ?? takeAnnounced(details.url) })
  })
  ses.webRequest.onBeforeRedirect(OUTSIDE, details => {
    if (!isOutside(details.url) || details.fromCache) return
    record(details, false)
  })
  ses.webRequest.onCompleted(OUTSIDE, details => {
    if (!isOutside(details.url)) return
    // Answered from the cache: nothing was sent.
    if (details.fromCache) { underWay.delete(details.id); return }
    record(details, true)
  })
  ses.webRequest.onErrorOccurred(OUTSIDE, details => {
    if (!isOutside(details.url)) return
    if (details.fromCache) { underWay.delete(details.id); return }
    record(details, true)
  })
}

/** `fetch` through the browser engine, for the two things the main process
 *  loads the way a browser would: a favicon and a thumbnail image. No call
 *  to a service's API and no sign-in. The hook above records the request;
 *  this says what it is for. */
export function engineFetch(kind: LoadKind, url: string, init?: RequestInit): Promise<Response> {
  announced.set(normal(url), { kind, at: Date.now() })
  // No service call, and recorded by the hook in this file.
  // eslint-disable-next-line no-restricted-syntax
  return net.fetch(url, init)
}
