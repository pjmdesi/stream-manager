import { appendLogRecord, initLog, type LogScrub } from './appLogs'
import { buildRuleRecord, type RuleLogFields } from '../../shared/ruleLogRecord'

// The auto-rules log (RULE-4): `logs/sm-auto-rules.log`, the history of
// what the auto-rules did. Each file a rule takes, where it went and how
// that place was chosen, and why a rule failed. Until now that stood only
// in the Activity list of the Auto-rules page, which is gone when the app
// closes: the one trace of a move that failed was a row in a running app
// (RULE-2).
//
// A log of records like the conversion history, and kept as long: a rule
// files a few recordings a day, and the question "where did that file go"
// can come months later. What a record holds is in `shared/ruleLogRecord`.
// The file watcher (`fileWatcher.ts`) reports what happens.

const LOG_NAME = 'sm-auto-rules'
const MAX_AGE_DAYS = 365
/** A history of files: the log writer scrubs every record, and here it
 *  keeps a file's name as it stands. */
const FILES: LogScrub = { keepFileNames: true }

/** The `#` lines at the top of the file, for whoever opens it. */
const HEADER = [
  'Stream Manager auto-rules log (https://stream-manager.app)',
  'One record per event, written as indented JSON with a blank line after each.',
  'A file that a rule takes writes a "matched" record and, when the rule is',
  'done with it, a record with the outcome: "applied", "error", "cancelled", or',
  '"interrupted" when the app quit first. The two share an id. The outcome',
  'names the place the file went to and how that place was chosen ("route").',
  'A file that another program still held writes "waiting" in between. The',
  'watcher writes "watching" with the rules in force when it starts. The user',
  'folder is written as %USERPROFILE%. Times are local with their UTC offset.',
  'Records older than a year are removed when the app starts.',
]

/** Launch-time care for the log: the header, and the year's limit. */
export function initRulesLog(): void {
  initLog(LOG_NAME, { header: HEADER, maxAgeDays: MAX_AGE_DAYS, ...FILES })
}

/** Adds a record. Never throws: `appendLogRecord` reports a failed write
 *  itself, and a record that cannot be built must not stop a rule. */
export function logRule(fields: RuleLogFields): void {
  try {
    appendLogRecord(LOG_NAME, buildRuleRecord(fields), FILES)
  } catch (err) {
    console.warn('[auto-rules log] a record could not be written:', err instanceof Error ? err.message : String(err))
  }
}
