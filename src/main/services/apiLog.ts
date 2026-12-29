import { appendSizedLogRecord, localIsoTime } from './appLogs'
import { scrubForLog } from './logScrubber'
import { apiServiceNames, buildApiRecord, buildPlainRecord, buildRelayStreamRecord, isServiceHost, isTextType, type ApiCall, type ApiService, type PlainRequest, type RelayStreamEvent } from '../../shared/apiLogRecord'

// The network log (APP-2, INTG-3): `logs/sm-network.log`, a record of
// everything the app sends to and receives from outside. It is there so that
// a user can hand over what a diagnosis needs, and so that anyone can see
// what the app does on the network with no tool from outside: the list of
// hosts in PRINCIPLES.md can be held against it.
//
// It has two sorts of record (`shared/apiLogRecord`):
//
// - A call to the API of a service (YouTube, Twitch, Claude, and GitHub for
//   the update check), with what was sent and what came back. Every such
//   call goes through `apiFetch`, which is `fetch` with the record written
//   on the way out. A new call to an outside service uses it too, and three
//   checks hold that:
//   - Lint (`eslint.config.mjs`) fails on a network call anywhere else in
//     `src`.
//   - The services are a list (`API_SERVICES` in `shared/apiLogRecord`). A
//     name that is not on it does not compile, and a call to a host its
//     entry does not name is refused here, before anything is sent.
//   - A package that would make its own calls cannot come in unseen:
//     `shared/appPackages.test.ts` fails on a package nobody has looked at.
// - Everything else, as a line of facts with no content. No one point sees
//   all of it, so it comes in three ways: `plainFetch` below for the
//   internet check, the request hook in `outsideLoads.ts` for what goes
//   through the browser engine (what a window loads, a favicon, a thumbnail
//   download), and the relay manager for the stream ffmpeg forwards, which
//   nothing in the app can see on the wire.
//
// What a record may hold is decided in `shared/apiLogRecord`: no request
// header, no token, no client secret, no API key, no stream key, and for
// plain traffic no query in the address and no body at all. An API record
// does hold the user's own content (titles, descriptions, the text sent to
// Claude), and it stays on the user's machine like every log.
//
// The log grows fast (a page of 50 videos is 100 KB and more), so it is
// kept by size: at about 10 MB the file becomes the previous one and a new
// one begins, 20 MB on disk at most.

const LOG_NAME = 'sm-network'
const MAX_FILE_BYTES = 10 * 1024 * 1024
const HEADER = [
  'Stream Manager network log (https://stream-manager.app)',
  'Everything the app sends to and receives from outside, one record each,',
  'written as indented JSON with a blank line after each. Each record says',
  'what it is in "kind". An "API call" is a call to',
  `${apiServiceNames('or')}: when it was sent, how long it took,`,
  'the status, what was sent, and what came back. Everything else is kept as',
  'facts with no content: the internet check, a favicon for the Launcher, a',
  'thumbnail download, an image that a window loads, and the start and end of',
  'a stream that the relay forwards. Sign-in headers are not recorded, tokens,',
  'client secrets, API keys, and stream keys are replaced by [secret], and an',
  'address outside the API calls is kept without its query. The API records',
  'do hold your own content: video titles, descriptions, and the text sent to',
  'Claude. Times are local with their UTC offset. At about 10 MB this file',
  'becomes sm-network.previous.log, in place of the one before it, and a new',
  'one begins.',
]

export type { ApiService }

/** The host of an address, for an error text. */
function hostOf(url: string): string {
  try { return new URL(url).hostname } catch { return 'an address that is no URL' }
}

function contentTypeOf(headers: RequestInit['headers']): string | null {
  if (!headers) return null
  if (headers instanceof Headers) return headers.get('content-type')
  const pairs: [string, string][] = Array.isArray(headers) ? headers as [string, string][] : Object.entries(headers as Record<string, string>)
  return pairs.find(([name]) => name.toLowerCase() === 'content-type')?.[1] ?? null
}

/** Why a call got no answer. `fetch` says only "fetch failed"; the reason
 *  (no such host, connection refused) is in its cause. */
function describeFailure(err: unknown): string {
  if (!(err instanceof Error)) return String(err)
  const cause = (err as { cause?: unknown }).cause
  const reason = cause instanceof Error
    ? ((cause as { code?: string }).code ?? cause.message)
    : typeof cause === 'string' ? cause : ''
  return reason ? `${err.message} (${reason})` : err.message
}

/** Never throws: the log must not break what it records. */
function append(build: () => Record<string, unknown>): void {
  try {
    appendSizedLogRecord(LOG_NAME, build(), { header: HEADER, maxBytes: MAX_FILE_BYTES })
  } catch (err) {
    console.warn('[network log] a record could not be written:', err)
  }
}

function write(call: ApiCall): void {
  append(() => buildApiRecord(call, scrubForLog))
}

/** Records a request that is no API call: the facts, no content. */
export function recordPlainRequest(request: PlainRequest): void {
  append(() => buildPlainRecord(request, scrubForLog))
}

/** Records that a stream the relay forwards began or ended. */
export function recordRelayStream(ev: RelayStreamEvent): void {
  append(() => buildRelayStreamRecord(ev, scrubForLog))
}

/** `fetch` for a request that is no call to a service's API and sends
 *  nothing of the user's: the internet check. The request is recorded as
 *  facts (address, status, time, size); its answer is handed back unread and
 *  nothing of it is kept. A request that fails is recorded with its reason
 *  and fails as before. */
export async function plainFetch(kind: PlainRequest['kind'], url: string, init: RequestInit = {}): Promise<Response> {
  const started = Date.now()
  const request: PlainRequest = { kind, method: (init.method ?? 'GET').toUpperCase(), url, sent: localIsoTime(started), ms: 0 }
  let res: Response
  try {
    // No service call, and recorded here: see the comment above.
    // eslint-disable-next-line no-restricted-globals
    res = await fetch(url, init)
  } catch (err) {
    recordPlainRequest({ ...request, ms: Date.now() - started, error: describeFailure(err) })
    throw err
  }
  const length = Number(res.headers.get('content-length'))
  recordPlainRequest({ ...request, ms: Date.now() - started, status: res.status, type: res.headers.get('content-type'), bytes: Number.isFinite(length) && res.headers.has('content-length') ? length : null })
  return res
}

/** `fetch`, with the call recorded in the network log. The answer is
 *  the one `fetch` gave, unread: its text is read here from a copy. A call
 *  that fails is recorded with its reason and fails as before.
 *
 *  A call to a host that the service's entry does not name is refused
 *  before anything is sent: a new service gets its own entry, with its own
 *  look at what its answers hold. */
export async function apiFetch(service: ApiService, url: string, init: RequestInit = {}): Promise<Response> {
  if (!isServiceHost(service, url)) {
    throw new Error(`apiFetch: ${hostOf(url)} is not a host of "${service}". A service the app has not called before gets its own entry in API_SERVICES (src/shared/apiLogRecord.ts).`)
  }
  const started = Date.now()
  const call: ApiCall = {
    service,
    method: (init.method ?? 'GET').toUpperCase(),
    url,
    sent: localIsoTime(started),
    ms: 0,
    requestBody: init.body,
    requestType: contentTypeOf(init.headers),
  }
  let res: Response
  try {
    // The one call out to a service in the whole app: this is the wrapper.
    // eslint-disable-next-line no-restricted-globals
    res = await fetch(url, init)
  } catch (err) {
    write({ ...call, ms: Date.now() - started, error: describeFailure(err) })
    throw err
  }
  const responseType = res.headers.get('content-type')
  let responseText: string | undefined
  let responseNote: string | undefined
  try {
    if (res.status === 204 || res.status === 205 || res.status === 304) {
      // An answer without a body.
    } else if (isTextType(responseType)) {
      responseText = await res.clone().text()
    } else {
      responseNote = `<${responseType}, ${res.headers.get('content-length') ?? 'an unknown number of'} bytes>`
    }
  } catch (err) {
    responseNote = `<not read: ${describeFailure(err)}>`
  }
  write({ ...call, ms: Date.now() - started, status: res.status, responseType, responseText, responseNote, responseHeaders: [...res.headers] })
  return res
}
