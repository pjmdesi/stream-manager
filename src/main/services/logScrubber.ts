import os from 'os'
import path from 'path'
import { scrubLine } from '../../shared/logScrub'

// The scrubber of the main process: what may not stand in a log or on
// screen, taken out of a piece of text (IDEA-6).
//
// What is taken out is decided in `shared/logScrub`, which is pure. This
// module gives it what only the running app knows: the secrets the app
// holds right now, and the user's folder in every spelling.
//
// It is a module of its own, with nothing of the logs in it, because the
// log writer (`appLogs.ts`) scrubs everything it writes with it. Every
// log goes through that writer, so a new log is scrubbed without having to
// ask for it. Before 2026-12-29 each log called the scrubber itself, and
// one that did not (the conversion history) held full paths for months.
// A caller still scrubs earlier where the text is also kept in memory or
// shown (the app log's lines, the relay's error on screen): scrubbing a
// scrubbed text changes nothing.
//
// Loaded with the app console, before anything else: it must not need
// Electron or a store while it loads.

let secretSource: (() => string[]) | null = null
let secretsRead: { at: number; values: string[] } | null = null
const SECRETS_FOR_MS = 5000
// Every secret seen in this run stays on the list: a token that was just
// replaced by a fresh one still opens the account for a while, and a line
// that was on its way may still carry it.
const secretsSeen = new Set<string>()

/** Where the scrubber gets the secrets the app holds. Set once the stores
 *  can be read; until then a line is scrubbed by the shape of a secret only. */
export function setLogSecretSource(source: () => string[]): void {
  secretSource = source
  secretsRead = null
}

function currentSecrets(): string[] {
  if (!secretSource) return []
  const now = Date.now()
  if (secretsRead && now - secretsRead.at < SECRETS_FOR_MS) return secretsRead.values
  let values: string[] = []
  // Reading the stores can itself print (a store that fails to decrypt
  // warns); that line is scrubbed with what was read before.
  const before = secretsRead
  secretsRead = { at: now, values: before?.values ?? [] }
  try {
    for (const value of secretSource()) {
      if (typeof value === 'string' && value.length > 0) secretsSeen.add(value)
    }
  } catch { /* the list as it was */ }
  values = [...secretsSeen]
  secretsRead = { at: now, values }
  return values
}

/** The user's folder as it can be printed: the long path, and the short
 *  path Windows gives a name of more than eight letters (C:\Users\LONGNA~1),
 *  which is how %TEMP% is often spelled. */
const homes: string[] = (() => {
  const found = new Set<string>()
  const home = os.homedir()
  if (home) found.add(home)
  const users = home ? path.dirname(home) : ''
  for (const value of [process.env.TEMP, process.env.TMP, process.env.USERPROFILE, process.env.APPDATA, process.env.LOCALAPPDATA]) {
    if (!value || !users) continue
    const rel = path.relative(users, value)
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) continue
    found.add(path.join(users, rel.split(path.sep)[0]))
  }
  return [...found]
})()

/** The user's folder in every spelling, for the pages, which show paths
 *  without it too (APP-101, `homeFolders.ts`). */
export const homeFolders = (): readonly string[] => homes

/** A line as it may be kept, shown, or sent to another log. */
export function scrubForLog(text: string): string {
  return scrubLine(text, { secrets: currentSecrets(), homes })
}

/** The same for a history of files (the conversion history, the auto-rules
 *  log): a file's name is kept as it stands, also where it has the shape of
 *  a stream key (`keepNames` in `shared/logScrub`). */
export function scrubPathsForLog(text: string): string {
  return scrubLine(text, { secrets: currentSecrets(), homes, keepNames: true })
}
