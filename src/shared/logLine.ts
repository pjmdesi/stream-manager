/** One line of the app log (IDEA-6), as the main process keeps it, as the
 *  log window shows it, and as the file holds it. Pure: both processes and
 *  the tests read it. */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

export interface LogLine {
  /** Counted up from the start of the app: the order of the lines, and the
   *  key of a row in the log window. */
  n: number
  /** Local time with its offset, as the other logs write it. */
  time: string
  level: LogLevel
  /** Where the line comes from: `main`, the page that sent it (`app`,
   *  `popup`), a helper (`ffmpeg`), or the log itself (`log`). */
  from: string
  text: string
}

export const LOG_LEVELS: readonly LogLevel[] = ['debug', 'info', 'warn', 'error']

/** A line as it stands in the file and as Copy puts it on the clipboard:
 *  time, level, source, text. A text of several lines keeps them, the later
 *  ones indented, so that a line of the log always begins with a time. */
export function formatLogLine(line: LogLine): string {
  const head = `${line.time} ${line.level.toUpperCase().padEnd(5)} ${line.from.padEnd(6)} `
  const [first, ...rest] = line.text.split(/\r?\n/)
  return head + first + rest.map(more => `\n    ${more}`).join('')
}
