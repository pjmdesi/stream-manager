/** The user's own folder, taken out of a text (APP-101).
 *
 *  `C:\Users\<name>` carries the name of the Windows account, which is often
 *  a real name. The app is on screen during a stream, and its logs are what
 *  a user pastes into an issue, so neither shows that folder: a path under
 *  it reads `%USERPROFILE%\...`. Explorer and a file dialog open that as
 *  they open the full path.
 *
 *  One rule for the screen (`lib/shownPath.ts` in the pages) and for the
 *  logs (`logScrub.ts`). Pure: the caller gives the folder, in every
 *  spelling it can be printed in. */

export const HOME_MARK = '%USERPROFILE%'

/** What a preload script asks the main process as it loads: the user's
 *  folder in every spelling, for a page that shows paths. */
export const HOME_FOLDERS_QUESTION = 'app:homeFolders'

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** A folder as a pattern that matches it with either slash, with the
 *  backslashes doubled (as JSON prints them), and in any letter case. A
 *  drive alone is no folder to look for. */
function folderPattern(folder: string): RegExp | null {
  const parts = folder.split(/[\\/]+/).filter(Boolean)
  if (parts.length < 2) return null
  return new RegExp(parts.map(escapeRegExp).join('(?:\\\\\\\\|\\\\|/)'), 'gi')
}

/** A folder as a web address spells it: a space is `%20`, a letter outside
 *  the plain ones its bytes. The same as the folder where it has neither. */
function asInAddress(folder: string): string {
  try {
    return folder.split(/[\\/]+/).filter(Boolean).map(part => encodeURI(part)).join('\\')
  } catch {
    // A name that cannot be encoded (half of a surrogate pair).
    return folder
  }
}

/** `text` with the user's folder replaced by `%USERPROFILE%` wherever it
 *  stands. The text can be a path, or a sentence with paths in it (an error
 *  from Windows or from ffmpeg names the file it failed on). `homes` is the
 *  folder in every spelling: the long path and, where Windows has one, the
 *  short 8.3 path.
 *
 *  It goes wherever a path begins with it, also in the name of a folder
 *  beside it (`C:\Users\name.OLD`): that name holds the user's name too.
 *  And it goes as a web address spells it (`file:///C:/Users/Some%20Person`),
 *  which is how an error's stack names the app's own files. */
export function hideHome(text: string, homes: readonly string[]): string {
  let out = text
  const spellings = new Set<string>()
  for (const home of homes.filter(Boolean)) {
    spellings.add(home)
    spellings.add(asInAddress(home))
  }
  // The longest spelling first: the short path is no part of the long one,
  // but a folder inside the other would otherwise be cut in two.
  for (const home of [...spellings].sort((a, b) => b.length - a.length)) {
    const pattern = folderPattern(home)
    if (pattern) out = out.replace(pattern, HOME_MARK)
  }
  return out
}

/** A web address, which is no path and keeps its slashes. */
const WEB_ADDRESS = /^[A-Za-z][A-Za-z0-9+.-]*:\/\//

/** A path as a page shows it: without the user's folder, and with
 *  backslashes, as Windows writes it. Paths arrive with whichever separator
 *  built them (the main process joins with "\", a page's own joins with "/",
 *  and a path inside a stream's folder is kept with "/"), so one place could
 *  otherwise show both. That holds for a full path and for one inside a
 *  folder ("clips\a.mp4", "2026-11-10\"). */
export function pathAsShown(path: string, homes: readonly string[]): string {
  const shown = hideHome(path, homes)
  return WEB_ADDRESS.test(shown) ? shown : shown.replace(/\//g, '\\')
}

/** A path that begins with the mark, with the user's folder put back in its
 *  place: the reverse of `hideHome`, for a path that was written with the
 *  mark (a line of a log) or typed with it (a path field). A path elsewhere,
 *  and a name that only begins like the mark, come back as they are. */
export function expandHome(path: string, home: string): string {
  if (!home || !path.startsWith(HOME_MARK)) return path
  const rest = path.slice(HOME_MARK.length)
  if (rest !== '' && !/^[\\/]/.test(rest)) return path
  return home.replace(/[\\/]+$/, '') + rest
}

/** The names under which a message from the main process carries text that
 *  says what went wrong. Node, Windows, and ffmpeg name the file they failed
 *  on, so such a text can hold a path. */
const ERROR_FIELDS: ReadonlySet<string> = new Set(['error', 'errors', 'reason', 'detail', 'failed', 'message', 'stack', 'stderr'])

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (value === null || typeof value !== 'object') return false
  const proto: unknown = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

/** A message from the main process with the user's folder taken out of its
 *  error text: each text that stands under one of `ERROR_FIELDS`, or in a
 *  list under one, at any depth. Everything else stays as it is: a path in
 *  another field is a path the page works with (it opens it, sends it back),
 *  and is shown through `shownPath` where it is shown.
 *
 *  It changes the message it is given, which is why it is for a message
 *  that has just arrived and belongs to nobody else. */
export function hideHomeInErrors<T>(message: T, homes: readonly string[]): T {
  if (homes.length === 0) return message
  const walk = (value: unknown, depth: number): void => {
    // Deep enough for any message the app sends; a drawing's tree of layers
    // goes deeper and holds no error text.
    if (depth > 12) return
    if (Array.isArray(value)) {
      for (const item of value) walk(item, depth + 1)
      return
    }
    if (!isPlainObject(value)) return
    for (const key of Object.keys(value)) {
      const item = value[key]
      if (ERROR_FIELDS.has(key)) {
        if (typeof item === 'string') { value[key] = hideHome(item, homes); continue }
        if (Array.isArray(item)) {
          for (let i = 0; i < item.length; i++) {
            if (typeof item[i] === 'string') item[i] = hideHome(item[i] as string, homes)
            else walk(item[i], depth + 1)
          }
          continue
        }
      }
      walk(item, depth + 1)
    }
  }
  walk(message, 0)
  return message
}
