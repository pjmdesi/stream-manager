// The conversion history as a list (CONV-6, CONV-34). Run with `npm test`.
// Every path, name and id is made up.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { archiveFinalPath, historyEntries } from './conversionHistory.ts'
import { expandHome } from './homeFolder.ts'

const HOME = 'C:\\Users\\someone'
const base = (id: string, more: Record<string, unknown> = {}): Record<string, unknown> => ({
  id,
  kind: 'conversion',
  stream: '2026-12-05',
  inputs: [{ path: '%USERPROFILE%\\Videos\\in.mkv', bytes: 4000, durationSec: 120, width: 1920, height: 1080, videoCodec: 'h264', fps: 60, audioTracks: 2 }],
  output: '%USERPROFILE%\\Videos\\out.mp4',
  preset: { id: 'p1', name: 'Made-up preset', builtin: true, args: '-c:v libx264' },
  encode: { args: '-c:v libx264 -c:a aac', videoEncoder: 'libx264', audioEncoder: 'aac' },
  ...more,
})
const start = (id: string, at: string, more: Record<string, unknown> = {}): Record<string, unknown> => ({ time: at, app: '9.9.9', event: 'start', ...base(id, more), startedAt: at })
const end = (id: string, from: string, at: string, more: Record<string, unknown> = {}): Record<string, unknown> => ({ time: at, app: '9.9.9', event: 'end', ...base(id, more), outcome: 'done', startedAt: from, endedAt: at, encodeSec: 61.5, speed: 1.95, outputBytes: 1000, ...more })

test('a start and its end make one entry, read from the end', () => {
  const [entry, ...rest] = historyEntries([start('a', '2026-12-29T10:00:00-06:00'), end('a', '2026-12-29T10:00:00-06:00', '2026-12-29T10:01:02-06:00')])
  assert.equal(rest.length, 0)
  assert.equal(entry.id, 'a')
  assert.equal(entry.kind, 'conversion')
  assert.equal(entry.outcome, 'done')
  assert.equal(entry.stream, '2026-12-05')
  assert.equal(entry.presetName, 'Made-up preset')
  assert.equal(entry.videoEncoder, 'libx264')
  assert.equal(entry.audioEncoder, 'aac')
  assert.equal(entry.encodeSec, 61.5)
  assert.equal(entry.speed, 1.95)
  assert.equal(entry.outputBytes, 1000)
  assert.equal(entry.inputs[0].bytes, 4000)
  assert.equal(entry.inputs[0].durationSec, 120)
  assert.equal(entry.at, Date.parse('2026-12-29T10:01:02-06:00'))
})

test('the newest job is first, whatever the order of the file', () => {
  const entries = historyEntries([
    start('old', '2026-12-01T09:00:00-06:00'), start('new', '2026-12-29T09:00:00-06:00'),
    end('new', '2026-12-29T09:00:00-06:00', '2026-12-29T09:05:00-06:00'), end('old', '2026-12-01T09:00:00-06:00', '2026-12-01T09:30:00-06:00'),
    start('mid', '2026-12-15T09:00:00-06:00'), end('mid', '2026-12-15T09:00:00-06:00', '2026-12-15T09:01:00-06:00'),
  ])
  assert.deepEqual(entries.map(e => e.id), ['new', 'mid', 'old'])
})

test('a failed job and its second try are two entries', () => {
  const entries = historyEntries([
    start('try1', '2026-12-29T10:00:00-06:00'), end('try1', '2026-12-29T10:00:00-06:00', '2026-12-29T10:00:20-06:00', { outcome: 'error', error: 'Made-up encoder error', percent: 12.5, outputBytes: undefined }),
    start('try2', '2026-12-29T10:05:00-06:00'), end('try2', '2026-12-29T10:05:00-06:00', '2026-12-29T10:07:00-06:00'),
  ])
  assert.deepEqual(entries.map(e => [e.id, e.outcome]), [['try2', 'done'], ['try1', 'error']])
  assert.equal(entries[1].error, 'Made-up encoder error')
  assert.equal(entries[1].percent, 12.5)
})

test('a start without an end is a job the app did not finish, unless it runs right now', () => {
  const records = [start('gone', '2026-12-28T10:00:00-06:00'), start('running', '2026-12-29T10:00:00-06:00')]
  const entries = historyEntries(records, new Set(['running']))
  assert.deepEqual(entries.map(e => [e.id, e.outcome]), [['gone', 'interrupted']])
  assert.equal(entries[0].endedAt, null)
  assert.equal(entries[0].at, Date.parse('2026-12-28T10:00:00-06:00'))
  // The same file after a restart: nothing runs any more.
  assert.deepEqual(historyEntries(records).map(e => e.outcome), ['interrupted', 'interrupted'])
})

test('the four outcomes and the four kinds come through', () => {
  const entries = historyEntries([
    end('1', '2026-12-29T01:00:00Z', '2026-12-29T01:01:00Z', { kind: 'clip-export' }),
    end('2', '2026-12-29T02:00:00Z', '2026-12-29T02:01:00Z', { kind: 'combine', outcome: 'cancelled', percent: 40 }),
    end('3', '2026-12-29T03:00:00Z', '2026-12-29T03:01:00Z', { kind: 'archive', outcome: 'interrupted', reason: 'app closed' }),
    end('4', '2026-12-29T04:00:00Z', '2026-12-29T04:01:00Z', { outcome: 'error', error: 'x' }),
  ])
  assert.deepEqual(entries.map(e => [e.kind, e.outcome]), [['conversion', 'error'], ['archive', 'interrupted'], ['combine', 'cancelled'], ['clip-export', 'done']])
  assert.equal(entries[1].reason, 'app closed')
})

test('the user folder is put back into the paths', () => {
  const [entry] = historyEntries([end('a', '2026-12-29T10:00:00Z', '2026-12-29T10:01:00Z')], new Set(), HOME)
  assert.equal(entry.output, 'C:\\Users\\someone\\Videos\\out.mp4')
  assert.equal(entry.inputs[0].path, 'C:\\Users\\someone\\Videos\\in.mkv')
  assert.equal(expandHome('%USERPROFILE%', HOME), HOME)
  assert.equal(expandHome('%USERPROFILE%/Videos/x.mp4', 'C:\\Users\\someone\\'), 'C:\\Users\\someone/Videos/x.mp4')
  // A path outside it, and a name that only begins like the mark, stay.
  assert.equal(expandHome('D:\\Streams\\x.mp4', HOME), 'D:\\Streams\\x.mp4')
  assert.equal(expandHome('%USERPROFILE%2\\x.mp4', HOME), '%USERPROFILE%2\\x.mp4')
  assert.equal(expandHome('%USERPROFILE%\\x.mp4', ''), '%USERPROFILE%\\x.mp4')
})

test('an archive ends up in its original\'s place', () => {
  assert.equal(archiveFinalPath('D:\\S\\2026-12-05\\rec.mkv', 'D:\\S\\2026-12-05\\rec__arc_tmp.mkv'), 'D:\\S\\2026-12-05\\rec.mkv')
  assert.equal(archiveFinalPath('D:\\S\\2026-12-05\\rec.MKV', 'D:\\S\\2026-12-05\\rec__arc_tmp.mkv'), 'D:\\S\\2026-12-05\\rec.MKV')
  assert.equal(archiveFinalPath('D:\\S\\2026-12-05\\rec.mkv', 'D:\\S\\2026-12-05\\rec__arc_tmp.mp4'), 'D:\\S\\2026-12-05\\rec.mp4')
  assert.equal(archiveFinalPath('D:\\S\\my.folder\\rec', 'D:\\S\\my.folder\\rec__arc_tmp.mp4'), 'D:\\S\\my.folder\\rec.mp4')
})

test('an archive record of an older version names its working file: the entry names the file it became', () => {
  const archive = { kind: 'archive', inputs: [{ path: 'D:\\S\\2026-12-05\\rec.mkv', bytes: 9000 }], output: 'D:\\S\\2026-12-05\\rec__arc_tmp.mp4' }
  const [entry] = historyEntries([end('a', '2026-12-29T10:00:00Z', '2026-12-29T10:30:00Z', archive)])
  assert.equal(entry.output, 'D:\\S\\2026-12-05\\rec.mp4')
  // A record of this version names it already, and any other kind keeps a name like it.
  const [now] = historyEntries([end('b', '2026-12-29T10:00:00Z', '2026-12-29T10:30:00Z', { ...archive, output: 'D:\\S\\2026-12-05\\rec.mp4' })])
  assert.equal(now.output, 'D:\\S\\2026-12-05\\rec.mp4')
  const [other] = historyEntries([end('c', '2026-12-29T10:00:00Z', '2026-12-29T10:30:00Z', { output: 'D:\\S\\x__arc_tmp.mp4' })])
  assert.equal(other.output, 'D:\\S\\x__arc_tmp.mp4')
})

test('a kept output and what became of it', () => {
  const keptEnd = end('k', '2026-12-29T10:00:00Z', '2026-12-29T10:30:00Z', { kind: 'archive', keptOriginal: true, output: 'D:\\S\\rec.mkv', outputBytes: 5000 })
  const [open] = historyEntries([keptEnd])
  assert.equal(open.keptOriginal, true)
  assert.equal(open.kept, undefined)
  const [replaced] = historyEntries([keptEnd, { time: '2026-12-29T10:40:00Z', event: 'kept', id: 'k', outcome: 'replaced', output: 'D:\\S\\rec.mp4', outputBytes: 5100 }])
  assert.equal(replaced.kept, 'replaced')
  assert.equal(replaced.output, 'D:\\S\\rec.mp4')
  assert.equal(replaced.outputBytes, 5100)
  // It stays listed by the job's end, not by the later choice.
  assert.equal(replaced.at, Date.parse('2026-12-29T10:30:00Z'))
  const [expired] = historyEntries([keptEnd, { time: '2026-12-29T10:45:00Z', event: 'kept', id: 'k', outcome: 'expired' }])
  assert.equal(expired.kept, 'expired')
  assert.equal(expired.output, 'D:\\S\\rec.mkv')
  const [closed] = historyEntries([keptEnd, { time: '2026-12-29T10:45:00Z', event: 'kept', id: 'k', outcome: 'discarded', reason: 'app closed' }])
  assert.deepEqual([closed.kept, closed.reason], ['discarded', 'app closed'])
  // A `kept` record for a job that kept nothing, or with a word of its own, changes nothing.
  assert.equal(historyEntries([end('n', '2026-12-29T10:00:00Z', '2026-12-29T10:30:00Z'), { event: 'kept', id: 'n', outcome: 'replaced' }])[0].kept, undefined)
  assert.equal(historyEntries([keptEnd, { event: 'kept', id: 'k', outcome: 'sold' }])[0].kept, undefined)
})

test('a combine keeps all of its inputs', () => {
  const [entry] = historyEntries([end('c', '2026-12-29T10:00:00Z', '2026-12-29T10:01:00Z', { kind: 'combine', inputs: [{ path: 'D:\\a.mp4', bytes: 1 }, { path: 'D:\\b.mp4', bytes: 2 }, { path: 'D:\\c.mp4' }] })])
  assert.deepEqual(entry.inputs.map(i => i.path), ['D:\\a.mp4', 'D:\\b.mp4', 'D:\\c.mp4'])
  assert.equal(entry.inputs[2].bytes, undefined)
})

test('what is no record of a job is left out, and nothing throws', () => {
  const good = end('ok', '2026-12-29T10:00:00Z', '2026-12-29T10:01:00Z')
  const entries = historyEntries([
    null, 42, 'text', [], {},
    { event: 'end', id: 'no-kind', output: 'x', endedAt: '2026-12-29T10:00:00Z' },
    { event: 'end', id: 'odd-kind', kind: 'laundry', output: 'x', endedAt: '2026-12-29T10:00:00Z' },
    { event: 'end', id: 'no-output', kind: 'conversion', endedAt: '2026-12-29T10:00:00Z' },
    { event: 'end', id: 'no-time', kind: 'conversion', output: 'x' },
    { event: 'end', kind: 'conversion', output: 'x', endedAt: '2026-12-29T10:00:00Z' },
    { event: 'note', id: 'other', kind: 'conversion', output: 'x', endedAt: '2026-12-29T10:00:00Z' },
    good,
  ])
  assert.deepEqual(entries.map(e => e.id), ['ok'])
  // Values of the wrong type are dropped, the entry stays.
  const [odd] = historyEntries([{ ...good, id: 'odd', inputs: 'none', preset: 'p', encode: 7, stream: 5, encodeSec: 'long', outputBytes: -1, outcome: 'vanished', keptOriginal: 'yes' }])
  assert.deepEqual([odd.inputs.length, odd.presetName, odd.videoEncoder, odd.stream, odd.encodeSec, odd.outputBytes, odd.outcome, odd.keptOriginal], [0, null, null, null, undefined, undefined, 'interrupted', undefined])
})
