// What counts as a recording (STR-63). Archive takes what this says is one,
// re-encodes it and deletes the original, so every answer is pinned. Run
// with `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { looseKind, judgeLoose, kindNeedsCheck, isKindByHand, isArchivable, awaitsKindCheck, hasRecordingName, OBS_VIDEO_HANDLER } from './videoKind.ts'

test('a video with OBS\'s mark, the archive stamp, or a recording timestamp in its name is a recording', () => {
  assert.equal(looseKind({ name: 'stream.mp4', handlerName: OBS_VIDEO_HANDLER }), 'full')
  // Matroska keeps the tag's text; only its key is in capitals. Case and
  // spaces around it do not matter.
  assert.equal(looseKind({ name: 'stream.mkv', handlerName: ' obs video handler ' }), 'full')
  assert.equal(looseKind({ name: 'The Art of Reflection.mkv', archived: true }), 'full')
  assert.equal(looseKind({ name: '2026-12-22 16-59-31.mp4' }), 'full')
  // A recording that OBS wrote to mkv carries no mark: its name is all it has.
  assert.equal(looseKind({ name: '2025-12-23 18-00-01.mkv', handlerName: undefined, archived: false }), 'full')
})

test('any other video is a plain video', () => {
  assert.equal(looseKind({ name: 'final render v3.mp4' }), 'video')
  assert.equal(looseKind({ name: 'intro.mov', handlerName: 'VideoHandler', archived: false }), 'video')
  assert.equal(looseKind({ name: 'intro.mov', handlerName: 'OBS Audio Handler' }), 'video')
  // A date without a time is no recording timestamp.
  assert.equal(looseKind({ name: '2026-11-20 recording.mkv' }), 'video')
  assert.equal(looseKind({ name: '20261015_182517.mp4' }), 'video')
  assert.equal(looseKind({ name: '' }), 'video')
})

test('a recording timestamp counts anywhere in a name, and in a path', () => {
  assert.equal(hasRecordingName('Replay 2026-10-15 18-25-17.mp4'), true)
  assert.equal(hasRecordingName('2026-10-15_18-25.mkv'), true)
  assert.equal(hasRecordingName('2026-10-15 18-25-17_archive-av1.mkv'), true)
  assert.equal(hasRecordingName('D:/Streams/2026-10-15/renders/cut 2026-10-15 18-25-17.mp4'), true)
  assert.equal(hasRecordingName('2026-10-15.mkv'), false)
  assert.equal(hasRecordingName('episode 12.mp4'), false)
})

test('a plain video whose file was not read is a guess; anything else is settled', () => {
  assert.deepEqual(judgeLoose({ name: 'render.mp4' }, false), { category: 'video', kindFrom: 'guess' })
  assert.deepEqual(judgeLoose({ name: 'render.mp4' }, true), { category: 'video', kindFrom: 'rule' })
  // A recording by its name stays one whatever is in the file.
  assert.deepEqual(judgeLoose({ name: '2026-12-22 16-59-31.mp4' }, false), { category: 'full', kindFrom: 'rule' })
  assert.deepEqual(judgeLoose({ name: 'renamed.mkv', archived: true }, false), { category: 'full', kindFrom: 'rule' })
  assert.deepEqual(judgeLoose({ name: 'renamed.mp4', handlerName: OBS_VIDEO_HANDLER }, true), { category: 'full', kindFrom: 'rule' })
})

test('a kind is decided again when it is from before the rule, or a guess whose file is here now', () => {
  // From before the rule: every such entry says `full` and nothing else.
  assert.equal(kindNeedsCheck({ category: 'full' }, true), true)
  assert.equal(kindNeedsCheck({ category: 'full' }, false), true)
  assert.equal(kindNeedsCheck({ category: 'video', kindFrom: 'guess' }, false), false)
  assert.equal(kindNeedsCheck({ category: 'video', kindFrom: 'guess' }, true), true)
  assert.equal(kindNeedsCheck({ category: 'full', kindFrom: 'rule' }, true), false)
  assert.equal(kindNeedsCheck({ category: 'video', kindFrom: 'rule' }, true), false)
  // A kind set by hand is never decided again.
  assert.equal(kindNeedsCheck({ category: 'video', kindFrom: 'hand' }, true), false)
  assert.equal(kindNeedsCheck({ category: 'full', kindFrom: 'hand' }, false), false)
  // The app's own kinds are not this rule's business.
  for (const category of ['clip', 'short', 'combined', undefined]) assert.equal(kindNeedsCheck({ category }, true), false, String(category))
})

test('a kind set by hand stands only for a recording or a plain video', () => {
  assert.equal(isKindByHand({ category: 'video', kindFrom: 'hand' }), true)
  assert.equal(isKindByHand({ category: 'full', kindFrom: 'hand' }), true)
  assert.equal(isKindByHand({ category: 'clip', kindFrom: 'hand' }), false)
  assert.equal(isKindByHand({ category: 'video', kindFrom: 'rule' }), false)
  assert.equal(isKindByHand(undefined), false)
})

test('Archive takes a combined video and a recording that today\'s rule or the user decided', () => {
  assert.equal(isArchivable({ category: 'combined' }), true)
  assert.equal(isArchivable({ category: 'full', kindFrom: 'rule' }), true)
  assert.equal(isArchivable({ category: 'full', kindFrom: 'hand' }), true)
  // A recording from before the rule waits for its check: it may be a render.
  assert.equal(isArchivable({ category: 'full' }), false)
  assert.equal(awaitsKindCheck({ category: 'full' }), true)
  assert.equal(awaitsKindCheck({ category: 'full', kindFrom: 'rule' }), false)
  // A plain video is never taken, however it came about.
  for (const kindFrom of ['rule', 'guess', 'hand', undefined]) assert.equal(isArchivable({ category: 'video', kindFrom }), false, String(kindFrom))
  for (const category of ['clip', 'short', undefined]) assert.equal(isArchivable({ category }), false, String(category))
  assert.equal(isArchivable(undefined), false)
})
