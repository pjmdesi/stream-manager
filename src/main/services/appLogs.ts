import { app } from 'electron'
import fs from 'fs'
import path from 'path'
import { scrubDeep } from '../../shared/logScrub'
import { scrubForLog, scrubPathsForLog } from './logScrubber'

// The one place the app writes logs (APP-20): `logs` under the config
// directory, one `.log` file per log, and nothing writes into that folder
// but this module. A log opens with a few `#` lines that say what it is,
// for whoever finds the file without the app. After them it takes one of
// two forms, each with its own rule for what is kept:
//
// - A log of records (`initLog`, `appendLogRecord`): a history. A run of
//   JSON records, each printed over several lines with a two-space indent
//   and followed by a blank line, so the file reads in any text editor and
//   still parses: a record opens with `{` at the start of a line and closes
//   with `}` at the start of a line, and the indent gives nothing else that
//   shape. Every record is stamped with `time` and the app version here, so
//   pruning can read any log the same way. Kept by age; or by size, like a
//   log of lines, when it grows too fast to be read whole at every launch
//   (`appendSizedLogRecord`).
// - A log of lines (`appendLogLines`): a console, many short lines read by
//   eye. Kept by size.
//
// Everything written here is scrubbed here (rule, 2026-12-29): every string
// of a record and every line goes through the scrubber before it reaches
// the file, so no log can hold a stream key, a token, or the user's folder
// because its own code forgot to ask. There is no way to write a log
// unscrubbed. A history of files says `keepFileNames`, which keeps a file's
// name as it stands where it happens to look like a stream key; everything
// else is taken out all the same.
//
// Local only: nothing in this folder is sent anywhere.

/** How a log is scrubbed. Every log is; this only picks the kind. */
export interface LogScrub {
  /** For a history of files (the conversion history, the auto-rules log):
   *  a file's name is kept as it stands, also where it has the shape of a
   *  stream key (`keepNames` in `shared/logScrub`). */
  keepFileNames?: boolean
}

function scrubberOf(opts?: LogScrub): (text: string) => string {
  return opts?.keepFileNames ? scrubPathsForLog : scrubForLog
}

export function logsDir(): string {
  const dir = path.join(app.getPath('userData'), 'logs')
  try { fs.mkdirSync(dir, { recursive: true }) } catch { /* the write reports */ }
  return dir
}

export function logFilePath(name: string): string {
  return path.join(logsDir(), `${name}.log`)
}

/** Local time with its UTC offset (`2026-10-23T14:05:11-04:00`): reads as
 *  the user's clock in the file and still parses with Date. */
export function localIsoTime(ms = Date.now()): string {
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  const offset = -d.getTimezoneOffset()
  const sign = offset >= 0 ? '+' : '-'
  const abs = Math.abs(offset)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
}

/** Launch-time care for one log: the file exists with the current header
 *  (so the folder is never empty and a reader knows what the file is),
 *  records older than maxAgeDays are gone, and so is any text that is
 *  not a whole record (a write the app did not live to finish). Every
 *  record that stays goes through the log's scrubber, so one written
 *  before a rule about what a record may hold is brought to today's form;
 *  the file is rewritten only when that changed a record. A rewrite
 *  goes through a temp sibling that is flushed and then renamed over the
 *  log (the shape of the _meta.json write), so a crash mid-rewrite leaves
 *  either the old file or the new one. Synchronous and meant for launch,
 *  before anything can append to the log. */
export function initLog(
  name: string,
  opts: { header: string[]; maxAgeDays: number } & LogScrub
): void {
  const file = logFilePath(name)
  let text = ''
  try { text = fs.readFileSync(file, 'utf-8') } catch { /* a new log */ }
  const { header, records, dropped } = parseLogRecords(text)
  const cutoff = Date.now() - opts.maxAgeDays * 86_400_000
  let kept = records.filter(r => {
    const t = typeof r.time === 'string' ? Date.parse(r.time) : NaN
    return !Number.isFinite(t) || t >= cutoff
  })
  let cleaned = false
  const scrub = scrubberOf(opts)
  kept = kept.map(record => {
    // A record that cannot be cleaned stays as it is: the log is kept.
    let next = record
    try { next = scrubDeep(record, scrub) } catch { return record }
    if (JSON.stringify(next) !== JSON.stringify(record)) cleaned = true
    return next
  })
  const headerCurrent = header.join('\n') === opts.header.join('\n')
  if (text && headerCurrent && dropped === 0 && kept.length === records.length && !cleaned) return
  const tmp = `${file}.tmp`
  try {
    const fd = fs.openSync(tmp, 'w')
    try {
      fs.writeSync(fd, formatHeader(opts.header) + kept.map(formatRecord).join(''), null, 'utf-8')
      fs.fsyncSync(fd)
    } finally {
      fs.closeSync(fd)
    }
    fs.renameSync(tmp, file)
  } catch (err) {
    console.warn(`[logs] could not write ${name}.log:`, err)
    try { fs.unlinkSync(tmp) } catch { /* nothing to clean */ }
  }
}

/** Appends one record, scrubbed, flushed to disk before the call returns.
 *  Never throws: a log must not take down the job it describes, so a failed
 *  write is a console warning. */
export function appendLogRecord(name: string, record: Record<string, unknown>, opts?: LogScrub): void {
  try {
    const text = formatRecord(scrubDeep({ time: localIsoTime(), app: app.getVersion(), ...record }, scrubberOf(opts)))
    const fd = fs.openSync(logFilePath(name), 'a')
    try {
      fs.writeSync(fd, text, null, 'utf-8')
      fs.fsyncSync(fd)
    } finally {
      fs.closeSync(fd)
    }
  } catch (err) {
    console.warn(`[logs] could not write ${name}.log:`, err)
  }
}

/** The file a log of lines becomes when it is full. */
export function previousLogFilePath(name: string): string {
  return logFilePath(`${name}.previous`)
}

/** Appends whole lines to a log of lines, each scrubbed. A file that this
 *  write would take past maxBytes becomes `<name>.previous.log` first, in
 *  place of the one before it, so a log holds twice maxBytes at most; a file
 *  that is begun gets the header. The size is read from the disk each time,
 *  so a file the user has deleted while the app runs begins again as a new
 *  one. THROWS when the write fails and prints nothing: the app log is what
 *  the console prints, so a warning from here would be written into the log
 *  that just failed. The caller says it, in its own way. */
export function appendLogLines(name: string, text: string, opts: { header: string[]; maxBytes: number } & LogScrub): void {
  const scrub = scrubberOf(opts)
  writeLines(name, text.split('\n').map(line => (line === '' ? line : scrub(line))).join('\n'), opts)
}

/** The write of `appendLogLines`, for text that is scrubbed already: a
 *  record is scrubbed value by value before it becomes text, and its text
 *  must not be scrubbed again as lines (a line of JSON reads `"name": null`
 *  where a line of a console reads `name=value`). Not exported: nothing
 *  outside this file writes into a log without the scrubber. */
function writeLines(name: string, text: string, opts: { header: string[]; maxBytes: number }): void {
  const file = logFilePath(name)
  let size = 0
  try { size = fs.statSync(file).size } catch { /* a new log */ }
  if (size > 0 && size + Buffer.byteLength(text, 'utf-8') > opts.maxBytes) {
    const previous = previousLogFilePath(name)
    try { fs.rmSync(previous, { force: true }) } catch { /* the rename then reports */ }
    fs.renameSync(file, previous)
    size = 0
  }
  fs.appendFileSync(file, (size === 0 ? formatHeader(opts.header) : '') + text, 'utf-8')
}

/** Appends one record to a log of records that is kept by size: a log
 *  that grows fast (the calls to outside services), where reading the
 *  whole file at every launch to drop old records would cost too much.
 *  The record is stamped like every record and the file is kept like a
 *  log of lines (`<name>.previous.log`), so it needs no `initLog`. Never
 *  throws: a failed write is a console warning. */
export function appendSizedLogRecord(name: string, record: Record<string, unknown>, opts: { header: string[]; maxBytes: number } & LogScrub): void {
  try {
    writeLines(name, formatRecord(scrubDeep({ time: localIsoTime(), app: app.getVersion(), ...record }, scrubberOf(opts))), opts)
  } catch (err) {
    console.warn(`[logs] could not write ${name}.log:`, err)
  }
}

/** Reads a log back as records. A record the file cuts off (a write the
 *  app did not live to finish) is left out; the others still read. */
export function readLogRecords(name: string): Record<string, unknown>[] {
  let text: string
  try { text = fs.readFileSync(logFilePath(name), 'utf-8') } catch { return [] }
  return parseLogRecords(text).records
}

/** The header as it sits in the file: each line behind `# `, then a blank
 *  line. */
function formatHeader(lines: string[]): string {
  return lines.length ? lines.map(l => `# ${l}`).join('\n') + '\n\n' : ''
}

/** One record as it sits in the file: indented JSON and a blank line. */
function formatRecord(record: Record<string, unknown>): string {
  return JSON.stringify(record, null, 2) + '\n\n'
}

/** Splits a log's text into its header lines (the `#` lines outside any
 *  record, without the marker) and its records: each is the lines from a
 *  `{` at the start of a line through the next `}` at the start of a
 *  line. Text that is neither (a cut-off write, a stray line) is counted
 *  in `dropped`. */
export function parseLogRecords(text: string): { header: string[]; records: Record<string, unknown>[]; dropped: number } {
  const header: string[] = []
  const records: Record<string, unknown>[] = []
  let dropped = 0
  let chunk: string[] | null = null
  for (const line of text.split(/\r?\n/)) {
    if (line === '{') {
      // A record opening while another is still open: the earlier one
      // was cut off.
      if (chunk !== null) dropped++
      chunk = [line]
      continue
    }
    if (chunk === null) {
      if (line.startsWith('#')) header.push(line.replace(/^#\s?/, ''))
      else if (line.trim()) dropped++
      continue
    }
    chunk.push(line)
    if (line === '}') {
      try { records.push(JSON.parse(chunk.join('\n'))) } catch { dropped++ }
      chunk = null
    }
  }
  if (chunk !== null) dropped++
  return { header, records, dropped }
}
