// The typed text of the streams search (STR-50). Run with `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseSearch, searchMatches } from './searchTerms.ts'

const has = (text: string) => ({ text, not: false })
const not = (text: string) => ({ text, not: true })
const passes = (query: string, stream: string): boolean => searchMatches(parseSearch(query), stream.toLowerCase())

test('commas split what all has to hold, semicolons split alternatives', () => {
  assert.deepEqual(parseSearch('RimWorld, S2; Alters'), [[has('rimworld'), has('s2')], [has('alters')]])
  assert.deepEqual(parseSearch('  boss fight  '), [[has('boss fight')]])
  // Stray separators and empty pieces are left out.
  assert.deepEqual(parseSearch(', boss,, ;; ,'), [[has('boss')]])
  assert.deepEqual(parseSearch(''), [])
  assert.deepEqual(parseSearch(' ;, '), [])
})

test('a term that begins with ! is turned around', () => {
  assert.deepEqual(parseSearch('!boss'), [[not('boss')]])
  assert.deepEqual(parseSearch('rimworld, !s2'), [[has('rimworld'), not('s2')]])
  assert.deepEqual(parseSearch('!a; !b'), [[not('a')], [not('b')]])
  // Spaces around the ! do not matter.
  assert.deepEqual(parseSearch(' ! boss fight '), [[not('boss fight')]])
})

test('a ! counts at the start of a term only', () => {
  assert.deepEqual(parseSearch('Yu-Gi-Oh! Master'), [[has('yu-gi-oh! master')]])
  assert.deepEqual(parseSearch('we did it!'), [[has('we did it!')]])
  // Only the first one is the sign: the rest is the text to leave out.
  assert.deepEqual(parseSearch('!!discord'), [[not('!discord')]])
})

test('a ! with nothing after it is no term yet', () => {
  assert.deepEqual(parseSearch('!'), [])
  assert.deepEqual(parseSearch('boss, !'), [[has('boss')]])
  assert.deepEqual(parseSearch('boss; ! '), [[has('boss')]])
})

test('a stream passes when one alternative holds in full', () => {
  const stream = '2026-12-05 Factorio megabase, boss fight'
  assert.equal(passes('', stream), true)
  assert.equal(passes('factorio', stream), true)
  assert.equal(passes('factorio, boss', stream), true)
  assert.equal(passes('factorio, celeste', stream), false)
  assert.equal(passes('celeste; boss', stream), true)
  assert.equal(passes('celeste; chill', stream), false)
})

test('a turned term holds for a stream without the text', () => {
  const stream = '2026-12-05 Factorio megabase, boss fight'
  assert.equal(passes('!celeste', stream), true)
  assert.equal(passes('!boss', stream), false)
  assert.equal(passes('factorio, !celeste', stream), true)
  assert.equal(passes('factorio, !megabase', stream), false)
  // Either one missing is enough for the second form.
  assert.equal(passes('!factorio, !boss', stream), false)
  assert.equal(passes('!factorio; !celeste', stream), true)
  // While the word is still being typed, nothing is left out.
  assert.equal(passes('!', stream), true)
})
