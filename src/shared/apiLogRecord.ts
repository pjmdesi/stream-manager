/** One record of the log of API calls (APP-2): what it holds, and what it
 *  must not.
 *
 *  The log is for the day a call to YouTube, Twitch, Claude, or GitHub does
 *  not do what it should: it keeps what was sent and what came back. That
 *  is also where every secret of the app travels, so a record is cleaned
 *  before it is written, by three nets:
 *
 *  - No request header is recorded at all: that is where the token and the
 *    API key ride. Of the answer's headers a short list is kept (the
 *    request id a service's support asks for, and the rate limits).
 *  - By field name: a field that holds a credential is replaced whole,
 *    whatever its value looks like. The sign-in calls send the client
 *    secret, the sign-in code, and the refresh token, and get tokens back;
 *    YouTube's answer about the ingest stream holds the stream key
 *    (`cdn.ingestionInfo.streamName`).
 *  - Every string that is left goes through the scrubber of the app log
 *    (`logScrub`), by value and by shape, which also takes the user folder
 *    out.
 *
 *  A body that is no text (the bytes of a thumbnail upload) is noted by
 *  kind and size only.
 *
 *  The services themselves are listed here too (`API_SERVICES`): the log
 *  takes a call only under a name from that list, and only to that
 *  service's own hosts.
 *
 *  Pure: no Electron, no Node. The main process gives it the scrubber. */

import { SECRET_MARK } from './logScrub'

export type Scrub = (text: string) => string

/** What the log has to know about one outside service. */
export interface ApiServiceRules {
  /** Its name as a sentence holds it. The opening lines of the log file and
   *  the Logs text in Settings are built from these. */
  label: string
  /** The hosts its calls go to. `apiFetch` sends nothing to another host
   *  under this name, so a new service cannot ride on an old entry. */
  hosts: readonly string[]
  /** The fields of its requests and answers that hold a credential and are
   *  not in `COMMON_SECRET_FIELDS`. Written out for every service, empty
   *  when it has none: this is where the question is asked. A name listed
   *  here is replaced in the records of every service. */
  secretFields: readonly string[]
}

/** Every outside service the app calls (rule, APP-2).
 *
 *  A new service (another AI provider, another streaming platform) starts
 *  with its entry here. `apiFetch` takes no name that is not a key of this
 *  list, and refuses a host that its entry does not name. Before the entry
 *  is written, read the service's answers for credentials: a stream key, a
 *  token, a signed address. Each such field goes into `secretFields`, with a
 *  test in `apiLogRecord.test.ts`. */
export const API_SERVICES = {
  youtube: {
    label: 'YouTube',
    hosts: ['www.googleapis.com', 'oauth2.googleapis.com'],
    // The stream key, in the answer about the ingest stream.
    secretFields: ['streamName'],
  },
  twitch: {
    label: 'Twitch',
    hosts: ['api.twitch.tv', 'id.twitch.tv'],
    // Its stream key field, `stream_key`, is one of the common names.
    secretFields: [],
  },
  claude: {
    label: 'Claude',
    hosts: ['api.anthropic.com'],
    secretFields: [],
  },
  github: {
    label: 'GitHub',
    hosts: ['api.github.com'],
    secretFields: [],
  },
} as const satisfies Record<string, ApiServiceRules>

export type ApiService = keyof typeof API_SERVICES

/** Whether a call to this address may go out under this service's name. */
export function isServiceHost(service: string, url: string): boolean {
  if (!Object.prototype.hasOwnProperty.call(API_SERVICES, service)) return false
  const rules: ApiServiceRules = API_SERVICES[service as ApiService]
  try {
    return rules.hosts.includes(new URL(url).hostname.toLowerCase())
  } catch {
    return false
  }
}

/** Names as a sentence lists them: "A", "A and B", "A, B, and C". */
export function nameList(names: readonly string[], joiner: 'and' | 'or'): string {
  if (names.length <= 2) return names.join(` ${joiner} `)
  return `${names.slice(0, -1).join(', ')}, ${joiner} ${names[names.length - 1]}`
}

/** The services of the list, as a sentence names them. */
export function apiServiceNames(joiner: 'and' | 'or'): string {
  return nameList(Object.values(API_SERVICES).map(rules => rules.label), joiner)
}

/** Fields that hold a credential wherever they stand in a body, whatever
 *  the service. */
const COMMON_SECRET_FIELDS = /^(access_token|refresh_token|id_token|client_secret|device_code|api[_-]?key|x-api-key|authorization|stream[_-]?key)$/i
/** More of them in a sign-in form, where `code` is the one-time sign-in
 *  code. In an answer `code` is the number of an error and has to stay. */
const FORM_ONLY_SECRET_FIELDS = /^(code|code_verifier)$/i
/** The fields the services name for themselves, in lower case. */
const SERVICE_SECRET_FIELDS: ReadonlySet<string> = new Set(
  Object.values(API_SERVICES).flatMap((rules: ApiServiceRules) => rules.secretFields.map(name => name.toLowerCase()))
)

type IsSecretField = (name: string) => boolean
const isSecretField: IsSecretField = name => COMMON_SECRET_FIELDS.test(name) || SERVICE_SECRET_FIELDS.has(name.toLowerCase())
const isFormSecretField: IsSecretField = name => isSecretField(name) || FORM_ONLY_SECRET_FIELDS.test(name)

/** The answer's headers worth keeping: none of them carries a credential. */
const KEPT_HEADERS = /^(request-id|x-request-id|x-github-request-id|retry-after|ratelimit-|x-ratelimit-|anthropic-ratelimit-)/i

/** More than this of one body is not kept: the first part, and a note of
 *  how long the whole was. A page of 50 videos is a tenth of it. */
export const MAX_BODY_CHARS = 2_000_000

/** A body with its credentials replaced and every string scrubbed. */
export function cleanForApiLog(value: unknown, scrub: Scrub, isSecret: IsSecretField = isSecretField): unknown {
  if (typeof value === 'string') return scrub(value)
  if (Array.isArray(value)) return value.map(item => cleanForApiLog(item, scrub, isSecret))
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      const empty = item === null || item === undefined || item === ''
      out[key] = isSecret(key) && !empty ? SECRET_MARK : cleanForApiLog(item, scrub, isSecret)
    }
    return out
  }
  return value
}

const isJsonType = (type: string | null): boolean => !!type && /json/i.test(type)
const isFormType = (type: string | null): boolean => !!type && /x-www-form-urlencoded/i.test(type)

/** Whether an answer of this type is text worth reading into the log. */
export function isTextType(type: string | null): boolean {
  return !type || /json|^text\/|x-www-form-urlencoded|xml/i.test(type)
}

/** A body that arrived or left as text, as the record holds it: parsed
 *  when it is JSON or a form, so that it reads as fields and is cleaned by
 *  field name; as scrubbed text otherwise. */
export function describeTextBody(text: string, type: string | null, scrub: Scrub): unknown {
  if (text === '') return undefined
  if (text.length > MAX_BODY_CHARS) {
    return `${scrub(text.slice(0, MAX_BODY_CHARS))}\n[cut here: ${text.length} characters in all]`
  }
  if (isFormType(type)) return cleanForApiLog(formFields(new URLSearchParams(text)), scrub, isFormSecretField)
  const trimmed = text.trimStart()
  if (isJsonType(type) || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try { return cleanForApiLog(JSON.parse(text), scrub) } catch { /* no JSON after all */ }
  }
  return scrub(text)
}

function formFields(params: URLSearchParams): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, value] of params) out[key] = value
  return out
}

/** What a request sends, as the record holds it. */
export function describeRequestBody(body: unknown, type: string | null, scrub: Scrub): unknown {
  if (body === null || body === undefined) return undefined
  if (typeof body === 'string') return describeTextBody(body, type, scrub)
  if (body instanceof URLSearchParams) return cleanForApiLog(formFields(body), scrub, isFormSecretField)
  if (body instanceof ArrayBuffer) return `<${type ?? 'bytes'}, ${body.byteLength} bytes>`
  if (ArrayBuffer.isView(body)) return `<${type ?? 'bytes'}, ${body.byteLength} bytes>`
  return '<a body that is not recorded>'
}

/** The headers of an answer that the record keeps. */
export function keptHeaders(headers: Iterable<[string, string]>): Record<string, string> | undefined {
  const out: Record<string, string> = {}
  for (const [name, value] of headers) {
    if (KEPT_HEADERS.test(name)) out[name.toLowerCase()] = value
  }
  return Object.keys(out).length > 0 ? out : undefined
}

export interface ApiCall {
  /** A key of `API_SERVICES`. */
  service: ApiService
  method: string
  url: string
  /** When the request left, as local time with its offset. */
  sent: string
  /** From the request leaving to the answer being read, or to the failure. */
  ms: number
  requestBody?: unknown
  requestType?: string | null
  status?: number
  responseType?: string | null
  /** The answer's text, when it was text and was read. */
  responseText?: string
  /** What stands in for an answer that was not read (kind and size). */
  responseNote?: string
  responseHeaders?: Iterable<[string, string]>
  /** A call that got no answer: what went wrong. */
  error?: string
}

/** The record as it is written: the short facts first, then the bodies.
 *  A field with nothing in it is left out. */
export function buildApiRecord(call: ApiCall, scrub: Scrub): Record<string, unknown> {
  const record: Record<string, unknown> = {
    service: call.service,
    method: call.method,
    url: scrub(call.url),
    sent: call.sent,
    ms: call.ms,
  }
  if (call.status !== undefined) record.status = call.status
  if (call.error !== undefined) record.error = scrub(call.error)
  const request = describeRequestBody(call.requestBody, call.requestType ?? null, scrub)
  if (request !== undefined) record.request = request
  const headers = call.responseHeaders ? keptHeaders(call.responseHeaders) : undefined
  if (headers) record.headers = headers
  const response = call.responseText !== undefined
    ? describeTextBody(call.responseText, call.responseType ?? null, scrub)
    : call.responseNote
  if (response !== undefined) record.response = response
  return record
}
