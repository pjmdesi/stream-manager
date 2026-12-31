// The question before quitting (quitQuestion.ts): what holds a quit, and the
// words the dialog has for it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { holdsQuit, quitQuestion, NO_QUIT_BLOCKERS, type QuitBlockers } from './quitQuestion.ts'

const with_ = (patch: Partial<QuitBlockers>): QuitBlockers => ({ ...NO_QUIT_BLOCKERS, ...patch })

test('with nothing going on a quit asks nothing', () => {
  assert.equal(holdsQuit(NO_QUIT_BLOCKERS), false)
  // Conversions that only wait are named beside running ones, and hold
  // nothing by themselves.
  assert.equal(holdsQuit(with_({ queued: 3 })), false)
})

test('each kind of work holds a quit by itself and is named', () => {
  const cases: [Partial<QuitBlockers>, string, RegExp][] = [
    [{ relayStreaming: true }, 'A stream is live', /stream is going to YouTube through the Stream Relay/],
    [{ running: 1 }, 'Conversions in progress', /^1 conversion is still running\.$/],
    [{ combining: true }, 'Combine in progress', /combine is still running/],
    [{ fileOps: 2 }, 'File operations in progress', /^2 auto-rule file operations are still moving or copying files\.$/],
    [{ cloudDownloads: 1 }, 'Cloud transfers in progress', /^1 cloud download is not finished\.$/],
    [{ cloudOffloads: 4 }, 'Cloud transfers in progress', /^4 cloud offloads are not finished\.$/],
    [{ settingsDirty: true }, 'Unsaved settings', /Settings page has unsaved changes/],
  ]
  for (const [patch, title, line] of cases) {
    const b = with_(patch)
    assert.equal(holdsQuit(b), true, JSON.stringify(patch))
    const q = quitQuestion(b)
    assert.equal(q.title, title)
    assert.equal(q.what.length, 1)
    assert.match(q.what[0], line)
    // Whatever holds a quit also says what quitting does to it.
    assert.ok(q.consequences.length >= 1, `${title} says nothing about what quitting does`)
  }
})

test('every field of the blockers is known to the question', () => {
  // A field added to QuitBlockers and forgotten in holdsQuit or in the
  // dialog's words would be work that a quit cuts off without asking, or
  // asks about without naming it.
  for (const key of Object.keys(NO_QUIT_BLOCKERS) as (keyof QuitBlockers)[]) {
    if (key === 'queued') continue
    const b = with_({ [key]: typeof NO_QUIT_BLOCKERS[key] === 'number' ? 1 : true } as Partial<QuitBlockers>)
    assert.equal(holdsQuit(b), true, `${key} does not hold a quit`)
    assert.equal(quitQuestion(b).what.length, 1, `${key} has no line in the dialog`)
  }
})

test('a live stream leads, and everything going on is listed', () => {
  const q = quitQuestion({ running: 2, queued: 5, fileOps: 1, settingsDirty: true, relayStreaming: true, combining: true, cloudDownloads: 3, cloudOffloads: 1 })
  assert.equal(q.title, 'A stream is live')
  assert.equal(q.what.length, 7)
  assert.equal(q.what[1], '2 conversions are still running (and 5 queued).')
  assert.match(q.consequences.join(' '), /ends the stream\..*started again\..*stops all conversions.*Cloud files.*Unsaved Settings changes will be discarded\.$/)
})

test('the words for conversions, file operations, and Settings are the ones the dialog always had', () => {
  const q = quitQuestion(with_({ running: 1, fileOps: 1, settingsDirty: true }))
  assert.deepEqual(q.what, [
    '1 conversion is still running.',
    '1 auto-rule file operation is still moving or copying files.',
    'The Settings page has unsaved changes.',
  ])
  assert.deepEqual(q.consequences, [
    'Quitting now stops all conversions and their encoding progress will be lost. Regular conversions will be waiting in the Converter next launch. You can start them manually. Archive batches and clip exports are not restored. A partially-converted file is cleaned up and its original stays in place.',
    'Unsaved Settings changes will be discarded.',
  ])
})
