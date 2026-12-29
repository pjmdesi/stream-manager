import { appendSizedLogRecord, localIsoTime } from './appLogs'
import { scrubForLog } from './appConsole'
import { apiServiceNames, buildApiRecord, isServiceHost, isTextType, type ApiCall, type ApiService } from '../../shared/apiLogRecord'

// The log of API calls (APP-2): `logs/sm-api-calls.log`, one record for
// every call the app makes to a service outside: YouTube, Twitch, Claude,
// and GitHub (the update check). It is for the day one of them does not do
// what it should: what was sent, what came back, how long it took.
//
// Every such call goes through `apiFetch`, which is `fetch` with the record
// written on the way out. A new call to an outside service uses it too, and
// three checks hold that:
// - Lint (`eslint.config.mjs`) fails on a network call anywhere else in
//   `src`. The few calls that are no service call (the internet check,
//   favicons, an image download) each carry a comment that says so.
// - The services are a list (`API_SERVICES` in `shared/apiLogRecord`). A
//   name that is not on it does not compile, and a call to a host its entry
//   does not name is refused here, before anything is sent.
// - A package that would make its own calls cannot come in unseen:
//   `shared/appPackages.test.ts` fails on a package nobody has looked at.
//
// What a record may hold is decided in `shared/apiLogRecord`: no request
// header, no token, no client secret, no API key, no stream key. It does
// hold the user's own content (titles, descriptions, the text sent to
// Claude), and it stays on the user's machine like every log.
//
// The log grows fast (a page of 50 videos is 100 KB and more), so it is
// kept by size: at about 10 MB the file becomes the previous one and a new
// one begins, 20 MB on disk at most.

const LOG_NAME = 'sm-api-calls'
const MAX_FILE_BYTES = 10 * 1024 * 1024
const HEADER = [
  'Stream Manager API calls (https://stream-manager.app)',
  `One record per call to ${apiServiceNames('or')}, written as`,
  'indented JSON with a blank line after each: when it was sent, how long it',
  'took, the status, what was sent, and what came back. Sign-in headers are',
  'not recorded, and tokens, client secrets, API keys, and stream keys are',
  'replaced by [secret]. The records do hold your own content: video titles,',
  'descriptions, and the text sent to Claude. Times are local with their UTC',
  'offset. At about 10 MB this file becomes sm-api-calls.previous.log, in',
  'place of the one before it, and a new one begins.',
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

/** Never throws: the log must not break the call it records. */
function write(call: ApiCall): void {
  try {
    appendSizedLogRecord(LOG_NAME, buildApiRecord(call, scrubForLog), { header: HEADER, maxBytes: MAX_FILE_BYTES })
  } catch (err) {
    console.warn('[api log] a call could not be recorded:', err)
  }
}

/** `fetch`, with the call recorded in the log of API calls. The answer is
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
