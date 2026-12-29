/** What may not stand in the app log (IDEA-6), taken out of one line of it.
 *
 *  The log is what a user pastes into an issue or a chat when something
 *  goes wrong, so nothing in it may let a reader into an account: no stream
 *  key, no client secret, no token, no API key. ffmpeg prints the address it
 *  streams to, and for the relay that address ends in the channel's stream
 *  key; an API error can carry the request that failed. Every line goes
 *  through here before it is kept in memory, written to the file, or shown.
 *
 *  Two nets, because either alone has holes:
 *  - by value: every secret the app holds right now, wherever it turns up;
 *  - by shape: what a secret looks like where one usually sits (a stream
 *    address, a token in a request, a bearer header), which also catches a
 *    secret the app no longer holds or never stored.
 *
 *  The user's own folder goes as well (APP-101): its name is often the
 *  user's name, and a path reads the same with `%USERPROFILE%` in its
 *  place.
 *
 *  Pure: no Electron, no Node. The main process gives it the values. */

export const SECRET_MARK = '[secret]'
export const HOME_MARK = '%USERPROFILE%'

export interface ScrubRules {
  /** The secrets the app holds at the moment. Short ones are left alone:
   *  a value of a few characters would also match ordinary text. */
  secrets: readonly string[]
  /** The user's folder, in every spelling it can be printed in (the long
   *  path and, where Windows has one, the short 8.3 path). */
  homes: readonly string[]
  /** For a history of files (the conversion history, the auto-rules log):
   *  a name is kept as it stands, also where it has the shape of a stream
   *  key. `clip-0001-take-0002.mp4` is four groups of four, and a history
   *  that wrote it as [secret].mp4 could no longer say which file it was.
   *  Everything else is scrubbed as always: a key the app holds, a stream
   *  address, a token. */
  keepNames?: boolean
}

/** Below this length a value is not looked for: too likely to be a word. */
const MIN_SECRET_LENGTH = 8

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** A path as a pattern that matches it with either slash, with the
 *  backslashes doubled (as JSON prints them), and in any letter case. */
function pathPattern(folder: string): RegExp | null {
  const parts = folder.split(/[\\/]+/).filter(Boolean)
  if (parts.length < 2) return null
  return new RegExp(parts.map(escapeRegExp).join('(?:\\\\\\\\|\\\\|/)'), 'gi')
}

// A stream address: the server and the first part of its path stay, since
// they say which service and which app; what follows is the stream key.
// The marks that end a sentence stay behind it ("...key: Connection refused").
// An address with nothing behind that first part has no key in it.
const STREAM_ADDRESS = /(rtmps?:\/\/[^\s/'"<>]+\/[^\s/'"<>?]+)\/([^\s'"<>]+)/gi
const CLOSING_MARKS = /[:;,.)\]]+$/
// `name=value` and `"name": "value"` for the names that hold a credential.
const NAMED_VALUE = /((?:access_token|refresh_token|id_token|client_secret|api[_-]?key|x-api-key|authorization)["']?\s*[=:]\s*["']?)(?:Bearer\s+)?[^\s"'&,;}]+/gi
// The same in a query string, for the short names that are too common to
// look for anywhere else ("exit code: 1" has to stay readable).
const QUERY_VALUE = /([?&](?:key|code|token|sig|signature)=)[^\s"'&#]+/gi
const BEARER = /(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/g
// A YouTube stream key: four or five groups of four, joined by hyphens.
const STREAM_KEY_SHAPE = /\b[A-Za-z0-9]{4}(?:-[A-Za-z0-9]{4}){3,4}\b/g
// What the credentials of the services the app talks to begin with: a
// Google access token and refresh token, a Google client secret, and a key
// of the Claude API.
const KNOWN_PREFIX = /(?:\bya29\.|(?<![\w/])1\/\/|\bGOCSPX-|\bsk-ant-)[A-Za-z0-9._~+/=-]{10,}/g

export function scrubLine(text: string, rules: ScrubRules): string {
  let out = text
  // By value first, longest first, so that a secret which contains another
  // goes as a whole.
  const values = [...new Set(rules.secrets.filter(v => typeof v === 'string' && v.length >= MIN_SECRET_LENGTH))]
    .sort((a, b) => b.length - a.length)
  for (const value of values) {
    out = out.split(value).join(SECRET_MARK)
    const encoded = encodeURIComponent(value)
    if (encoded !== value) out = out.split(encoded).join(SECRET_MARK)
  }
  out = out
    .replace(STREAM_ADDRESS, (_all, head: string, key: string) => {
      // A key the app holds was replaced by value just above: the mark is
      // in its place already, and its own bracket is no closing mark.
      const rest = key.startsWith(SECRET_MARK) ? key.slice(SECRET_MARK.length) : key
      return `${head}/${SECRET_MARK}${CLOSING_MARKS.exec(rest)?.[0] ?? ''}`
    })
    .replace(NAMED_VALUE, `$1${SECRET_MARK}`)
    .replace(QUERY_VALUE, `$1${SECRET_MARK}`)
    .replace(BEARER, `$1${SECRET_MARK}`)
    .replace(KNOWN_PREFIX, SECRET_MARK)
  if (!rules.keepNames) out = out.replace(STREAM_KEY_SHAPE, SECRET_MARK)
  // The longest spelling first: the short path is no part of the long one,
  // but a folder inside the other would otherwise be cut in two.
  const homes = [...new Set(rules.homes.filter(Boolean))].sort((a, b) => b.length - a.length)
  for (const home of homes) {
    const pattern = pathPattern(home)
    if (pattern) out = out.replace(pattern, HOME_MARK)
  }
  return out
}

/** A record with every string in it scrubbed: the values of its fields, at
 *  any depth. Field names, numbers, and everything else stay as they are. */
export function scrubDeep<T>(value: T, scrub: (text: string) => string): T {
  if (typeof value === 'string') return scrub(value) as T
  if (Array.isArray(value)) return value.map(item => scrubDeep(item, scrub)) as T
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) out[key] = scrubDeep(item, scrub)
    return out as T
  }
  return value
}
