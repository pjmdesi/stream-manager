// One record of the auto-rules log (RULE-4): what it holds.
//
// The log is the history of what the auto-rules did: which rule took which
// file, where the file went and how that place was chosen, and why a rule
// failed. Until RULE-4 that stood only in the Activity list of the
// Auto-rules page, which is held in memory and gone when the app closes.
//
// A file a rule takes writes a `matched` record and, when the rule is done
// with it, one with the outcome (`applied`, `error`, `cancelled`, or
// `interrupted` when the app quit first). The two share an `id`. A file
// that another program still holds writes `waiting` once in between. The
// watcher itself writes `watching` with the rules in force when it starts,
// and `stopped`.
//
// Paths go through the scrubber the main process hands over, which writes
// the user's folder as %USERPROFILE%, as the app log does.
//
// Pure: no Electron, no Node.

export type Scrub = (text: string) => string

/** A rule as a record names it. */
export interface RuleLogRule {
  id: string
  name: string
}

/** A rule as the `watching` record lists it. */
export interface RuleLogWatchedRule extends RuleLogRule {
  watchPath: string
  pattern: string
  action: string
  /** Where its files go: `auto`, `next-to-original`, or a folder. */
  destination: string
}

export type RuleLogFields =
  | { event: 'watching'; rules: RuleLogWatchedRule[] }
  | { event: 'stopped' }
  | { event: 'watch error'; rule?: RuleLogRule; error: string }
  | {
      event: 'matched' | 'waiting' | 'applied' | 'error' | 'cancelled' | 'interrupted'
      /** Ties the records of one file's handling together. */
      id: string
      rule: RuleLogRule
      action: string
      file: string
      /** The size of the file when the rule took it. */
      bytes?: number
      /** The full path the file gets, or got. */
      destination?: string
      /** How that place was chosen, or why none was found, in words. */
      route?: string
      error?: string
      /** From the match to this record. */
      ms?: number
      /** Tries after the first, for a file another program held. */
      retries?: number
    }

/** The record as it is written: the short facts first, a field with nothing
 *  in it left out, every path and message scrubbed. */
export function buildRuleRecord(fields: RuleLogFields, scrub: Scrub): Record<string, unknown> {
  const rule = (r: RuleLogRule): Record<string, unknown> => ({ id: r.id, name: scrub(r.name) })
  if (fields.event === 'watching') {
    return {
      event: fields.event,
      rules: fields.rules.map(r => ({ ...rule(r), watchPath: scrub(r.watchPath), pattern: r.pattern, action: r.action, destination: scrub(r.destination) })),
    }
  }
  if (fields.event === 'stopped') return { event: fields.event }
  if (fields.event === 'watch error') {
    return { event: fields.event, ...(fields.rule ? { rule: rule(fields.rule) } : {}), error: scrub(fields.error) }
  }
  const record: Record<string, unknown> = {
    event: fields.event,
    id: fields.id,
    rule: rule(fields.rule),
    action: fields.action,
    file: scrub(fields.file),
  }
  if (typeof fields.bytes === 'number' && Number.isFinite(fields.bytes)) record.bytes = fields.bytes
  if (fields.destination) record.destination = scrub(fields.destination)
  if (fields.route) record.route = scrub(fields.route)
  if (fields.error) record.error = scrub(fields.error)
  if (typeof fields.ms === 'number') record.ms = Math.round(fields.ms)
  if (fields.retries) record.retries = fields.retries
  return record
}
