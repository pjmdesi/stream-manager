// Tags typed into the streams search (STR-30). Run with `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openTagAt, withoutPiece, withoutOpenTag, tagNamed, closedTagAt, tagsOffered } from './tagSearch.ts'

const topics = ['Beat Saber', 'Chill', 'Zelda (BOTW)', 'Factorio']
const types = ['games', 'Just Chatting', 'IRL']
const optionsOf = (kind: 'topic' | 'type'): string[] => (kind === 'topic' ? topics : types)

test('a wrapper is open from its opening character to the caret', () => {
  assert.deepEqual(openTagAt('(', 1), { kind: 'topic', start: 0, query: '' })
  assert.deepEqual(openTagAt('(Beat', 5), { kind: 'topic', start: 0, query: 'Beat' })
  assert.deepEqual(openTagAt('boss fight, [Just', 17), { kind: 'type', start: 12, query: 'Just' })
  // Only what stands before the caret counts.
  assert.deepEqual(openTagAt('(Beat Saber', 3), { kind: 'topic', start: 0, query: 'Be' })
  assert.equal(openTagAt('(Beat', 0), null)
  assert.equal(openTagAt('boss fight', 10), null)
  assert.equal(openTagAt('', 0), null)
})

test('a wrapper that was closed is no longer open', () => {
  assert.equal(openTagAt('(Chill)', 7), null)
  assert.equal(openTagAt('[S4E9] finale', 13), null)
  // A closing character of the other kind ends it as well: it is text then.
  assert.equal(openTagAt('(Chill] more', 12), null)
  // After a closed one, a new one opens.
  assert.deepEqual(openTagAt('[S4E9] (Fac', 11), { kind: 'topic', start: 7, query: 'Fac' })
})

test('a tag with a bracket in its name is still found by what follows the inner one', () => {
  const open = openTagAt('(Zelda (BO', 10)
  assert.deepEqual(open, { kind: 'topic', start: 7, query: 'BO' })
  assert.deepEqual(tagsOffered(topics, new Set(), open?.query ?? ''), ['Zelda (BOTW)'])
})

test('the piece that became a chip leaves the text, and two spaces that meet become one', () => {
  assert.deepEqual(withoutPiece('(Beat', 0, 5), { text: '', caret: 0 })
  assert.deepEqual(withoutPiece('boss (Beat fight', 5, 10), { text: 'boss fight', caret: 5 })
  assert.deepEqual(withoutPiece('boss, (Beat', 6, 11), { text: 'boss, ', caret: 6 })
  assert.deepEqual(withoutPiece('(Beat) fight', 0, 6), { text: 'fight', caret: 0 })
})

test('a pick takes the open piece out, with a closing character that already follows the caret', () => {
  const text = 'boss (Bea) fight'
  const open = openTagAt(text, 9)
  assert.deepEqual(open, { kind: 'topic', start: 5, query: 'Bea' })
  assert.deepEqual(withoutOpenTag(text, open!, 9), { text: 'boss fight', caret: 5 })
  // Without one, only up to the caret: what follows was not part of it.
  const open2 = openTagAt('boss (Bea fight', 9)
  assert.deepEqual(withoutOpenTag('boss (Bea fight', open2!, 9), { text: 'boss fight', caret: 5 })
})

test('the closing character after a tag\'s exact name makes the chip, whatever the case', () => {
  assert.deepEqual(closedTagAt('(beat saber)', 12, optionsOf), { kind: 'topic', tag: 'Beat Saber', text: '', caret: 0 })
  assert.deepEqual(closedTagAt('boss, [irl] fight', 11, optionsOf), { kind: 'type', tag: 'IRL', text: 'boss, fight', caret: 6 })
  assert.deepEqual(closedTagAt('( Chill )', 9, optionsOf), { kind: 'topic', tag: 'Chill', text: '', caret: 0 })
})

test('a wrapper around anything else stays plain text', () => {
  // A title's own brackets.
  assert.equal(closedTagAt('[S4E9]', 6, optionsOf), null)
  // Part of a name is not the name.
  assert.equal(closedTagAt('(Beat)', 6, optionsOf), null)
  // A topic's name in the Type wrapper, and the other way around.
  assert.equal(closedTagAt('[Chill]', 7, optionsOf), null)
  assert.equal(closedTagAt('(IRL)', 5, optionsOf), null)
  // The wrong closing character, an empty wrapper, and no wrapper at all.
  assert.equal(closedTagAt('(Chill]', 7, optionsOf), null)
  assert.equal(closedTagAt('()', 2, optionsOf), null)
  assert.equal(closedTagAt('Chill)', 6, optionsOf), null)
})

test('a tag is named by its whole name only', () => {
  assert.equal(tagNamed(topics, 'factorio'), 'Factorio')
  assert.equal(tagNamed(topics, '  Factorio '), 'Factorio')
  assert.equal(tagNamed(topics, 'Fact'), undefined)
  assert.equal(tagNamed(topics, ''), undefined)
})

test('the tags offered hold what was typed and are not chips already', () => {
  assert.deepEqual(tagsOffered(topics, new Set(), ''), topics)
  assert.deepEqual(tagsOffered(topics, new Set(['Chill']), ''), ['Beat Saber', 'Zelda (BOTW)', 'Factorio'])
  assert.deepEqual(tagsOffered(topics, new Set(), 'be'), ['Beat Saber'])
  assert.deepEqual(tagsOffered(topics, new Set(), 'A'), ['Beat Saber', 'Zelda (BOTW)', 'Factorio'])
  assert.deepEqual(tagsOffered(topics, new Set(['Beat Saber']), 'be'), [])
  assert.deepEqual(tagsOffered(types, new Set(), 'xyz'), [])
})
