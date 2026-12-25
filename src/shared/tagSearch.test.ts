// Tags typed into the streams search (STR-30). Run with `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openTagsAt, withoutPiece, withoutOpenTag, tagNamed, closedTagAt, tagsOffered } from './tagSearch.ts'

const topics = ['Beat Saber', 'Chill', 'Zelda (BOTW)', 'Factorio']
const types = ['games', 'Just Chatting', 'IRL', 'Co-op [2P]']
const optionsOf = (kind: 'topic' | 'type'): string[] => (kind === 'topic' ? topics : types)
/** A wrapper that is open, as `openTagsAt` reports it. */
const open = (kind: 'topic' | 'type', start: number, query: string, negated = false) =>
  ({ kind, start, query, negated, from: negated ? start - 1 : start })

test('a wrapper is open from its opening character to the caret', () => {
  assert.deepEqual(openTagsAt('[', 1), [open('topic', 0, '')])
  assert.deepEqual(openTagsAt('[Beat', 5), [open('topic', 0, 'Beat')])
  assert.deepEqual(openTagsAt('boss fight, (Just', 17), [open('type', 12, 'Just')])
  // Only what stands before the caret counts.
  assert.deepEqual(openTagsAt('[Beat Saber', 3), [open('topic', 0, 'Be')])
  assert.deepEqual(openTagsAt('[Beat', 0), [])
  assert.deepEqual(openTagsAt('boss fight', 10), [])
  assert.deepEqual(openTagsAt('', 0), [])
})

test('a wrapper that was closed is no longer open', () => {
  assert.deepEqual(openTagsAt('[Chill]', 7), [])
  assert.deepEqual(openTagsAt('[S4E9] finale', 13), [])
  // After a closed one, a new one opens.
  assert.deepEqual(openTagsAt('[S4E9] (IR', 10), [open('type', 7, 'IR')])
  // Only its own closing character closes it.
  assert.deepEqual(openTagsAt('[Chill) more', 12), [open('topic', 0, 'Chill) more')])
})

test('a whole pair inside a wrapper is part of what was typed', () => {
  assert.deepEqual(openTagsAt('[Zelda (BOTW)', 13), [open('topic', 0, 'Zelda (BOTW)')])
  assert.deepEqual(openTagsAt('(Co-op [2P]', 11), [open('type', 0, 'Co-op [2P]')])
  // The same kind of pair too.
  assert.deepEqual(openTagsAt('[a [b] c', 8), [open('topic', 0, 'a [b] c')])
})

test('more than one wrapper can be open, the innermost first', () => {
  // A topic's name with a parenthesis in it, half typed: the parenthesis
  // opens the Type wrapper, and the topic wrapper around it stays open.
  const both = openTagsAt('[Zelda (BO', 10)
  assert.deepEqual(both, [
    open('type', 7, 'BO'),
    open('topic', 0, 'Zelda (BO'),
  ])
  // The search bar shows the outermost one that has a tag to offer: here
  // the topic wrapper, whose piece fits the topic with the parenthesis.
  assert.deepEqual(tagsOffered(topics, new Set(), both[1].query), ['Zelda (BOTW)'])
  // Right after the parenthesis the inner one would offer every Type tag,
  // and the outer one still has its topic.
  const atParen = openTagsAt('[Zelda (', 8)
  assert.deepEqual(tagsOffered(types, new Set(), atParen[0].query), types)
  assert.deepEqual(tagsOffered(topics, new Set(), atParen[1].query), ['Zelda (BOTW)'])
  // An opening character left behind in the text offers nothing, so a
  // wrapper typed after it is the one shown.
  const afterStray = openTagsAt('(part one [Fac', 14)
  assert.deepEqual(tagsOffered(types, new Set(), afterStray[1].query), [])
  assert.deepEqual(tagsOffered(topics, new Set(), afterStray[0].query), ['Factorio'])
})

test('the piece that became a chip leaves the text, and two spaces that meet become one', () => {
  assert.deepEqual(withoutPiece('[Beat', 0, 5), { text: '', caret: 0 })
  assert.deepEqual(withoutPiece('boss [Beat fight', 5, 10), { text: 'boss fight', caret: 5 })
  assert.deepEqual(withoutPiece('boss, [Beat', 6, 11), { text: 'boss, ', caret: 6 })
  assert.deepEqual(withoutPiece('[Beat] fight', 0, 6), { text: 'fight', caret: 0 })
})

test('a pick takes the open piece out, with a closing character that already follows the caret', () => {
  const text = 'boss [Bea] fight'
  const [open1] = openTagsAt(text, 9)
  assert.deepEqual(open1, open('topic', 5, 'Bea'))
  assert.deepEqual(withoutOpenTag(text, open1, 9), { text: 'boss fight', caret: 5 })
  // Without one, only up to the caret: what follows was not part of it.
  const [open2] = openTagsAt('boss [Bea fight', 9)
  assert.deepEqual(withoutOpenTag('boss [Bea fight', open2, 9), { text: 'boss fight', caret: 5 })
  // The other kind's closing character is not its own.
  const [open3] = openTagsAt('boss [Bea) fight', 9)
  assert.deepEqual(withoutOpenTag('boss [Bea) fight', open3, 9), { text: 'boss ) fight', caret: 5 })
})

test('the closing character after a tag\'s exact name makes the chip, whatever the case', () => {
  assert.deepEqual(closedTagAt('[beat saber]', 12, optionsOf), { kind: 'topic', tag: 'Beat Saber', negated: false, text: '', caret: 0 })
  assert.deepEqual(closedTagAt('boss, (irl) fight', 11, optionsOf), { kind: 'type', tag: 'IRL', negated: false, text: 'boss, fight', caret: 6 })
  assert.deepEqual(closedTagAt('[ Chill ]', 9, optionsOf), { kind: 'topic', tag: 'Chill', negated: false, text: '', caret: 0 })
})

test('a name with brackets of its own is closed by the last one', () => {
  // The name's own closing character names no tag and stays text.
  assert.equal(closedTagAt('[Zelda (BOTW)', 13, optionsOf), null)
  assert.deepEqual(closedTagAt('[Zelda (BOTW)]', 14, optionsOf), { kind: 'topic', tag: 'Zelda (BOTW)', negated: false, text: '', caret: 0 })
  assert.equal(closedTagAt('(Co-op [2P]', 11, optionsOf), null)
  assert.deepEqual(closedTagAt('boss (co-op [2p])', 17, optionsOf), { kind: 'type', tag: 'Co-op [2P]', negated: false, text: 'boss ', caret: 5 })
})

test('a wrapper around anything else stays plain text', () => {
  // A title's own brackets.
  assert.equal(closedTagAt('[S4E9]', 6, optionsOf), null)
  // Part of a name is not the name.
  assert.equal(closedTagAt('[Beat]', 6, optionsOf), null)
  // A topic's name in the Type wrapper, and the other way around.
  assert.equal(closedTagAt('(Chill)', 7, optionsOf), null)
  assert.equal(closedTagAt('[IRL]', 5, optionsOf), null)
  // The wrong closing character, an empty wrapper, and no wrapper at all.
  assert.equal(closedTagAt('[Chill)', 7, optionsOf), null)
  assert.equal(closedTagAt('[]', 2, optionsOf), null)
  assert.equal(closedTagAt('Chill]', 6, optionsOf), null)
})

test('a ! right in front of a wrapper asks for a tag to leave out', () => {
  assert.deepEqual(openTagsAt('![', 2), [open('topic', 1, '', true)])
  assert.deepEqual(openTagsAt('!(Just', 6), [open('type', 1, 'Just', true)])
  // After a space, a comma, or a semicolon it counts too.
  assert.deepEqual(openTagsAt('boss ![Fac', 10), [open('topic', 6, 'Fac', true)])
  assert.deepEqual(openTagsAt('boss,!(IR', 9), [open('type', 6, 'IR', true)])
  assert.deepEqual(openTagsAt('boss;![Fac', 10), [open('topic', 6, 'Fac', true)])
  // The ! that ends a word is text, and so is one with a space after it.
  assert.deepEqual(openTagsAt('wow![Fac', 8), [open('topic', 4, 'Fac')])
  assert.deepEqual(openTagsAt('! [Fac', 6), [open('topic', 2, 'Fac')])
  assert.deepEqual(openTagsAt('!![Fac', 6), [open('topic', 2, 'Fac')])
  // A name with a parenthesis of its own: the outer wrapper is the turned one.
  assert.deepEqual(openTagsAt('![Zelda (BO', 11), [open('type', 8, 'BO'), open('topic', 1, 'Zelda (BO', true)])
})

test('the ! leaves the text with the piece that became a chip', () => {
  const [picked] = openTagsAt('boss ![Fac fight', 10)
  assert.deepEqual(withoutOpenTag('boss ![Fac fight', picked, 10), { text: 'boss fight', caret: 5 })
  assert.deepEqual(closedTagAt('![factorio]', 11, optionsOf), { kind: 'topic', tag: 'Factorio', negated: true, text: '', caret: 0 })
  assert.deepEqual(closedTagAt('boss, !(irl) fight', 12, optionsOf), { kind: 'type', tag: 'IRL', negated: true, text: 'boss, fight', caret: 6 })
  assert.deepEqual(closedTagAt('![Zelda (BOTW)]', 15, optionsOf), { kind: 'topic', tag: 'Zelda (BOTW)', negated: true, text: '', caret: 0 })
  // No tag by that name: it stays text, and the ! with it.
  assert.equal(closedTagAt('![S4E9]', 7, optionsOf), null)
  // A ! that does not count leaves a plain chip and stays in the text.
  assert.deepEqual(closedTagAt('wow![chill]', 11, optionsOf), { kind: 'topic', tag: 'Chill', negated: false, text: 'wow!', caret: 4 })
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
