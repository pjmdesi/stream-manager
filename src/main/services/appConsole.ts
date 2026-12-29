import { app } from 'electron'
import os from 'os'
import path from 'path'
import util from 'util'
import { scrubLine } from '../../shared/logScrub'
import { formatLogLine, type LogLevel, type LogLine } from '../../shared/logLine'
import { appendLogLines, localIsoTime, logFilePath } from './appLogs'

// The app log (IDEA-6): everything the app prints, kept.
//
// A packaged app has no console for its main process, so what that process
// printed was lost, and with it the one account of what went wrong. From
// here on every `console.*` call of the main process also lands in a list
// in memory (the last few thousand lines, for the log window) and in a file
// in the logs folder (for when the app is too broken to show a window, and
// for a user to send). The page's errors are forwarded into the same log,
// and so are the last lines of an ffmpeg that failed.
//
// Every line is scrubbed first (`shared/logScrub`): no stream key, secret or
// token, and no user folder, in memory, in the file or on screen.
//
// The file is plain lines and not the JSON records of the other logs in the
// folder (`appLogs`): those are a history written a record at a time and
// flushed each time, and this is a console, many short lines that are read
// by eye. It is kept small: at about 1 MB the file becomes the previous one
// (`sm-app.previous.log`, which replaces the one before it) and a new one
// is begun. That rule and the file's opening lines are the helper's
// (`appendLogLines`); this module hands it the lines.
//
// Imported first by `index.ts`, and it starts capturing as it loads, so the
// lines other modules print while they load are in the log too. The FILE is
// not touched until `index.ts` says so (`openAppLogFile`): a second copy of
// the app runs all of its module code before it learns that it is one and
// exits, and it must not write into the log of the copy that stays.

const LOG_NAME = 'sm-app'
const MAX_FILE_BYTES = 1024 * 1024
const HEADER = [
  'Stream Manager app log (https://stream-manager.app)',
  'What the app printed while it ran, one line per message: the time (local,',
  'with its UTC offset), the level, where the line came from, and the text.',
  'Stream keys, secrets, and tokens are taken out before a line is written,',
  'and the user folder is written as %USERPROFILE%. At about 1 MB this file',
  'becomes sm-app.previous.log, in place of the one before it, and a new',
  'one begins.',
]
const MAX_LINES_IN_MEMORY = 3000
const FLUSH_MS = 100

const lines: LogLine[] = []
let count = 0
const listeners = new Set<(line: LogLine) => void>()

// The console as it was, for what this module has to say itself: a failed
// write reported through the captured console would write again.
const original = {
  debug: console.debug.bind(console),
  log: console.log.bind(console),
  info: console.info.bind(console),
  warn: console.warn.bind(console),
  error: console.error.bind(console),
}

// ── Scrubbing ───────────────────────────────────────────────────────────────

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

// ── The file ────────────────────────────────────────────────────────────────

let pending: string[] = []
let timer: ReturnType<typeof setTimeout> | null = null
let fileFailed = false
// False until this copy of the app is known to be the one that stays.
let fileOpen = false

function writePending(): void {
  if (timer) { clearTimeout(timer); timer = null }
  if (!fileOpen || pending.length === 0) return
  const text = pending.join('')
  pending = []
  try {
    appendLogLines(LOG_NAME, text, { header: HEADER, maxBytes: MAX_FILE_BYTES })
    fileFailed = false
  } catch (err) {
    // Said once, on the console as it was: the list in memory still has
    // the lines, and the log window says that the file is not written.
    if (!fileFailed) original.warn('[log] the app log could not be written:', err)
    fileFailed = true
  }
}

function queueForFile(line: LogLine): void {
  const text = formatLogLine(line) + '\n'
  pending.push(text)
  if (fileOpen && !timer) timer = setTimeout(writePending, FLUSH_MS)
}

/** From here on the lines go into the file, the ones kept so far first.
 *  Called once this copy of the app holds the single-instance lock. */
export function openAppLogFile(): void {
  if (fileOpen) return
  fileOpen = true
  if (pending.length > 0 && !timer) timer = setTimeout(writePending, FLUSH_MS)
}

/** Writes what is still waiting, at once. For the moments after which
 *  nothing may run again: the app quitting, a crash. */
export function flushAppLog(): void {
  writePending()
}

// ── Lines ───────────────────────────────────────────────────────────────────

/** Adds one line to the log. `from` says where it comes from: `main`, the
 *  page (`app`, `popup`), or a helper (`ffmpeg`). */
export function addLogLine(level: LogLevel, from: string, text: string): void {
  const line: LogLine = { n: ++count, time: localIsoTime(), level, from, text: scrubForLog(text) }
  lines.push(line)
  if (lines.length > MAX_LINES_IN_MEMORY) lines.splice(0, lines.length - MAX_LINES_IN_MEMORY)
  queueForFile(line)
  for (const listener of listeners) {
    try { listener(line) } catch { /* a closed window */ }
  }
}

/** The lines in memory, oldest first, and whether the file is being written. */
export function getLogLines(): { lines: LogLine[]; fileFailed: boolean; file: string } {
  return { lines: [...lines], fileFailed, file: logFilePath(LOG_NAME) }
}

export function onLogLine(listener: (line: LogLine) => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

// ── Capturing the console ───────────────────────────────────────────────────

const LEVEL_OF: Record<keyof typeof original, LogLevel> = { debug: 'debug', log: 'info', info: 'info', warn: 'warn', error: 'error' }
let capturing = false

function capture(): void {
  if (capturing) return
  capturing = true
  for (const method of Object.keys(original) as (keyof typeof original)[]) {
    console[method] = (...args: unknown[]): void => {
      original[method](...args)
      try {
        // As the console would print it: `%s` and the like filled in, an
        // error with its stack, an object spelled out.
        addLogLine(LEVEL_OF[method], 'main', util.format(...args))
      } catch { /* a line that cannot be printed is not worth a crash */ }
    }
  }
  // What ends the process: said in the log first, and the log written out.
  process.on('uncaughtExceptionMonitor', (err, origin) => {
    try {
      addLogLine('error', 'main', `${origin === 'unhandledRejection' ? 'Unhandled rejection' : 'Uncaught exception'}: ${err instanceof Error ? (err.stack ?? err.message) : util.format(err)}`)
      writePending()
    } catch { /* nothing more can be done here */ }
  })
  process.on('exit', () => { try { writePending() } catch { /* the process is going */ } })
  addLogLine('info', 'log', `--- ${app.getName()} ${app.getVersion()} started (${os.type()} ${os.release()}, ${process.arch}${app.isPackaged ? '' : ', not packaged'}) ---`)
}

capture()

// ── What a later look at a problem needs (APP-33) ───────────────────────────

/** The file a page was loaded from, without its folder. */
function pageOf(url: string): string {
  try { return path.basename(new URL(url).pathname) || url } catch { return url || 'a page' }
}

/** Puts into the log what the app runs on and, from then on, every process
 *  of its own that dies and every window that stops responding. A window
 *  once painted black with no error anywhere, no crash event, and every
 *  process alive (APP-33): nothing was left to go by. These lines are what
 *  the next such episode leaves behind. Called once, when the app is ready
 *  and before its first window exists. */
export function logRuntimeFacts(): void {
  addLogLine('info', 'log', `Electron ${process.versions.electron}, Chromium ${process.versions.chrome}, Node ${process.versions.node}`)

  // The state of the graphics features, once the graphics process has
  // reported it and whenever it changes after that. Asked before the first
  // report, every feature reads as running in software, which says nothing
  // of the machine (seen 2026-12-28); so the first line waits for a report,
  // and for five seconds at most, after which what is known is written.
  let lastGraphics = ''
  const graphics = (): void => {
    let text: string
    try {
      text = Object.entries(app.getGPUFeatureStatus()).map(([feature, state]) => `${feature} ${state}`).join(', ')
    } catch (err) {
      text = `not readable (${err instanceof Error ? err.message : String(err)})`
    }
    if (text === lastGraphics) return
    lastGraphics = text
    addLogLine('info', 'log', `Graphics features: ${text}`)
  }
  app.on('gpu-info-update', graphics)
  setTimeout(graphics, 5000)

  // A helper process of the app that is gone (the graphics process, the
  // network service, a utility). One that left in order is no finding.
  app.on('child-process-gone', (_event, details) => {
    const level: LogLevel = details.reason === 'clean-exit' ? 'info' : details.reason === 'killed' ? 'warn' : 'error'
    const name = details.name ?? details.serviceName
    addLogLine(level, 'log', `A helper process is gone: ${details.type}${name ? ` (${name})` : ''}, reason ${details.reason}, exit code ${details.exitCode}`)
  })
  // The process of a page: the app's window, the pop-out video, the log.
  app.on('render-process-gone', (_event, contents, details) => {
    const level: LogLevel = details.reason === 'clean-exit' ? 'info' : details.reason === 'killed' ? 'warn' : 'error'
    addLogLine(level, 'log', `The process of ${pageOf(contents.getURL())} is gone: reason ${details.reason}, exit code ${details.exitCode}`)
    writePending()
  })
  // A window whose page no longer answers, and its coming back.
  app.on('browser-window-created', (_event, win) => {
    win.on('unresponsive', () => addLogLine('warn', 'log', `The window of ${pageOf(win.webContents.getURL())} stopped responding`))
    win.on('responsive', () => addLogLine('info', 'log', `The window of ${pageOf(win.webContents.getURL())} responds again`))
  })
}
