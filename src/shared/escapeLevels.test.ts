// The order of the levels one press of Escape goes through (escapeLevels.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nextEscapeStep, closeKeyMayAct, type EscapeLevelInfo, type EscapeRank } from './escapeLevels.ts'

let opened = 0
const level = (id: number, rank: EscapeRank, order = 0): EscapeLevelInfo => ({ id, rank, order, opened: ++opened })

test('with nothing open and nothing focused the key does nothing', () => {
  assert.deepEqual(nextEscapeStep([], false), { take: 'nothing' })
})

test('whatever shows the focus is left before a page level acts', () => {
  const sidebar = level(1, 'page', 2)
  assert.deepEqual(nextEscapeStep([sidebar], true), { take: 'focus' })
  assert.deepEqual(nextEscapeStep([sidebar], false), { take: 'level', id: 1 })
})

test('a dialog closes at once, whatever has the focus', () => {
  const sidebar = level(1, 'page', 2)
  const dialog = level(2, 'dialog')
  assert.deepEqual(nextEscapeStep([sidebar, dialog], true), { take: 'level', id: 2 })
})

test('a popup, a suggestion, or a field changed in place goes before the dialog it is in', () => {
  const dialog = level(1, 'dialog')
  const picker = level(2, 'inner')
  assert.deepEqual(nextEscapeStep([dialog, picker], true), { take: 'level', id: 2 })
  // Also when the two opened in the other order: a part of a dialog that is
  // there from the start registers before the dialog does.
  const field = level(3, 'inner')
  const later = level(4, 'dialog')
  assert.deepEqual(nextEscapeStep([field, later], true), { take: 'level', id: 3 })
})

test('of two that are open, the one opened last goes first', () => {
  const calendar = level(1, 'inner')
  const suggestion = level(2, 'inner')
  assert.deepEqual(nextEscapeStep([calendar, suggestion], true), { take: 'level', id: 2 })
  const dialog = level(3, 'dialog')
  const lightbox = level(4, 'dialog')
  assert.deepEqual(nextEscapeStep([dialog, lightbox], false), { take: 'level', id: 4 })
})

test('the levels of the Streams page go in their order, one a press', () => {
  // The select mode of the files, the sidebar, the search, the select mode
  // of the list, whatever order they came about in.
  const search = level(1, 'page', 3)
  const sidebar = level(2, 'page', 2)
  const files = level(3, 'page', 1)
  let open = [search, sidebar, files]
  const taken: number[] = []
  for (;;) {
    const step = nextEscapeStep(open, false)
    if (step.take !== 'level') break
    taken.push(step.id)
    open = open.filter(l => l.id !== step.id)
  }
  assert.deepEqual(taken, [3, 2, 1])
})

test('a stream open, the search focused and filled: leave the field, close the sidebar, clear the search', () => {
  const search = level(1, 'page', 3)
  const sidebar = level(2, 'page', 2)
  assert.deepEqual(nextEscapeStep([search, sidebar], true), { take: 'focus' })
  assert.deepEqual(nextEscapeStep([search, sidebar], false), { take: 'level', id: 2 })
  assert.deepEqual(nextEscapeStep([search], false), { take: 'level', id: 1 })
  assert.deepEqual(nextEscapeStep([], false), { take: 'nothing' })
})

test('the key that closes what a page has open stands down for a dialog only', () => {
  assert.equal(closeKeyMayAct([level(1, 'page', 2)]), true)
  assert.equal(closeKeyMayAct([level(1, 'page', 2), level(2, 'inner')]), true)
  assert.equal(closeKeyMayAct([level(1, 'page', 2), level(2, 'dialog')]), false)
})
