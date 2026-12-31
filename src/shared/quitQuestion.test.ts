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

test('each kind of work holds a quit by itself, is named, and says what quitting does to it', () => {
  const cases: [Partial<QuitBlockers>, string, RegExp, RegExp][] = [
    [{ relayStreaming: true }, 'A stream is live', /^A stream is going to YouTube through the Stream Relay\.$/, /ends the stream/],
    [{ running: 1 }, 'Conversions in progress', /^1 conversion is still running\.$/, /stops all conversions/],
    [{ combining: true }, 'Combine in progress', /^A combine is still running\.$/, /started again/],
    [{ fileOps: 2 }, 'File operations in progress', /^2 auto-rule file operations are still moving or copying files\.$/, /stays where it was/],
    [{ cloudDownloads: 1 }, 'Cloud transfers in progress', /^1 cloud download is not finished\.$/, /left as they are/],
    [{ cloudOffloads: 4 }, 'Cloud transfers in progress', /^4 cloud offloads are not finished\.$/, /left as they are/],
    [{ settingsDirty: true }, 'Unsaved settings', /^The Settings page has unsaved changes\.$/, /will be discarded/],
  ]
  for (const [patch, title, what, detail] of cases) {
    const b = with_(patch)
    assert.equal(holdsQuit(b), true, JSON.stringify(patch))
    const q = quitQuestion(b)
    assert.equal(q.title, title)
    assert.equal(q.parts.length, 1)
    assert.match(q.parts[0].what, what)
    assert.match(q.parts[0].detail, detail)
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
    assert.equal(quitQuestion(b).parts.length, 1, `${key} has no part in the dialog`)
  }
})

test('a live stream leads, and everything going on has its part', () => {
  const q = quitQuestion({ running: 2, queued: 5, fileOps: 1, settingsDirty: true, relayStreaming: true, combining: true, cloudDownloads: 3, cloudOffloads: 1 })
  assert.equal(q.title, 'A stream is live')
  assert.deepEqual(q.parts.map(part => part.what), [
    'A stream is going to YouTube through the Stream Relay.',
    '2 conversions are still running (and 5 queued).',
    'A combine is still running.',
    '1 auto-rule file operation is still moving or copying files.',
    '3 cloud downloads and 1 cloud offload are not finished.',
    'The Settings page has unsaved changes.',
  ])
  // Every part says what quitting does to it, as a sentence of its own.
  for (const part of q.parts) assert.match(part.detail, /^[A-Z].*\.$/, part.what)
})

test('cloud downloads and offloads share one line', () => {
  const what = (cloudDownloads: number, cloudOffloads: number): string => quitQuestion(with_({ cloudDownloads, cloudOffloads })).parts[0].what
  assert.equal(what(1, 0), '1 cloud download is not finished.')
  assert.equal(what(0, 1), '1 cloud offload is not finished.')
  assert.equal(what(1, 1), '1 cloud download and 1 cloud offload are not finished.')
  assert.equal(what(12, 3), '12 cloud downloads and 3 cloud offloads are not finished.')
})

test('the words for conversions and Settings are the ones the dialog always had', () => {
  const q = quitQuestion(with_({ running: 1, settingsDirty: true }))
  assert.deepEqual(q.parts, [
    {
      what: '1 conversion is still running.',
      detail: 'Quitting now stops all conversions and their encoding progress will be lost. Regular conversions will be waiting in the Converter next launch. You can start them manually. Archive batches and clip exports are not restored. A partially-converted file is cleaned up and its original stays in place.',
    },
    { what: 'The Settings page has unsaved changes.', detail: 'Unsaved Settings changes will be discarded.' },
  ])
})
