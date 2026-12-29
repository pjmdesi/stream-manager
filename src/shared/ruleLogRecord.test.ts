// What a record of the auto-rules log holds (RULE-4). Run with `npm test`.
// Every path and name here is made up for the test.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildRuleRecord } from './ruleLogRecord.ts'
import { scrubDeep, scrubLine, HOME_MARK } from './logScrub.ts'

const HOME = 'C:\\Users\\somebody'
// The log writer scrubs every string of a record before it writes it; the
// tests do the same, with the scrubber of a history of files.
const scrub = (text: string): string => scrubLine(text, { secrets: [], homes: [HOME], keepNames: true })
const written = (fields: Parameters<typeof buildRuleRecord>[0]): Record<string, unknown> => scrubDeep(buildRuleRecord(fields), scrub)
const RULE = { id: 'rule-1', name: 'Recordings to their stream' }

test('a file a rule took: the facts first, nothing empty', () => {
  const record = written({ event: 'matched', id: 'a1', rule: RULE, action: 'move', file: 'D:\\OBS\\2026-11-25 23-39-59.mp4', bytes: 1234567 })
  assert.deepEqual(record, { event: 'matched', id: 'a1', rule: RULE, action: 'move', file: 'D:\\OBS\\2026-11-25 23-39-59.mp4', bytes: 1234567 })
  assert.deepEqual(Object.keys(record), ['event', 'id', 'rule', 'action', 'file', 'bytes'])
})

test('the outcome: where the file went, how that was chosen, and how long it took', () => {
  const record = written({
    event: 'applied', id: 'a1', rule: RULE, action: 'move',
    file: 'D:\\OBS\\2026-11-26 00-10-00.mp4',
    destination: 'D:\\Streams\\2026-11-25\\2026-11-26 00-10-00.mp4',
    route: 'automatic: no stream folder for 2026-11-26; the recording began before 6:00, so the last stream folder of 2026-11-25',
    ms: 1520.4, retries: 0,
  })
  assert.deepEqual(Object.keys(record), ['event', 'id', 'rule', 'action', 'file', 'destination', 'route', 'ms'])
  assert.equal(record.ms, 1520)
})

test('a failure keeps its reason and the way that led to it', () => {
  const record = written({
    event: 'error', id: 'a2', rule: RULE, action: 'move', file: 'D:\\OBS\\2026-11-25 23-39-59.mp4',
    route: 'automatic: no stream folder for 2026-11-25, the date in the file name',
    error: 'Could not find a matching stream folder for the date in the filename', ms: 12,
  })
  assert.equal(record.error, 'Could not find a matching stream folder for the date in the filename')
  assert.equal(record.route, 'automatic: no stream folder for 2026-11-25, the date in the file name')
  assert.equal('destination' in record, false)
})

test('a file another program held: the number of tries after the first is kept', () => {
  const record = written({ event: 'applied', id: 'a3', rule: RULE, action: 'copy', file: 'D:\\OBS\\a.mp4', destination: 'E:\\Backup\\a.mp4', ms: 61000, retries: 2 })
  assert.equal(record.retries, 2)
})

test('the user folder is written as %USERPROFILE% in every path and message', () => {
  const record = written({
    event: 'error', id: 'a4', rule: { id: 'rule-2', name: `Watch ${HOME}\\Videos` }, action: 'move',
    file: `${HOME}\\Videos\\OBS\\2026-11-25 23-39-59.mp4`,
    destination: `${HOME}\\Streams\\2026-11-25\\x.mp4`,
    route: `the folder set in the rule (${HOME}\\Streams)`,
    error: `EPERM: operation not permitted, rename '${HOME}\\Videos\\OBS\\x.mp4'`,
  })
  const text = JSON.stringify(record)
  assert.ok(!text.includes('somebody'), text)
  assert.equal(record.file, `${HOME_MARK}\\Videos\\OBS\\2026-11-25 23-39-59.mp4`)
  assert.equal((record.rule as { name: string }).name, `Watch ${HOME_MARK}\\Videos`)
})

test('the watcher starting lists the rules in force, and stopping is one word', () => {
  const record = written({ event: 'watching', rules: [
    { ...RULE, watchPath: `${HOME}\\Videos\\OBS`, pattern: '*.mp4', action: 'move', destination: 'auto' },
    { id: 'rule-2', name: 'Clips', watchPath: 'D:\\Clips', pattern: '*.mov', action: 'convert', destination: 'D:\\Converted' },
  ] })
  assert.deepEqual(record, { event: 'watching', rules: [
    { ...RULE, watchPath: `${HOME_MARK}\\Videos\\OBS`, pattern: '*.mp4', action: 'move', destination: 'auto' },
    { id: 'rule-2', name: 'Clips', watchPath: 'D:\\Clips', pattern: '*.mov', action: 'convert', destination: 'D:\\Converted' },
  ] })
  assert.deepEqual(written({ event: 'stopped' }), { event: 'stopped' })
})

test('a fault of the watcher itself names the rule when there is one', () => {
  assert.deepEqual(written({ event: 'watch error', error: 'EPERM: watch D:\\OBS' }), { event: 'watch error', error: 'EPERM: watch D:\\OBS' })
  assert.deepEqual(written({ event: 'watch error', rule: RULE, error: `the watch folder could not be read: ${HOME}\\Videos` }), { event: 'watch error', rule: RULE, error: `the watch folder could not be read: ${HOME_MARK}\\Videos` })
})

test('a file whose name looks like a stream key keeps its name, as the app hands the scrubber over', () => {
  const record = written({ event: 'matched', id: 'a9', rule: RULE, action: 'move', file: `${HOME}\\Videos\\clip-0001-take-0002.mp4` })
  assert.equal(record.file, `${HOME_MARK}\\Videos\\clip-0001-take-0002.mp4`)
})
