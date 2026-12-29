// The stream key of a Stream Relay that is open to the network (INTG-1).
// Run with `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeRelayKey, RELAY_KEY_WORDS } from './relayKey.ts'
import { RELAY_WORDS } from './relayWords.ts'
import { isRelayKey, relayListen, NETWORK_LISTEN_HOST } from './relayGate.ts'
import { scrubLine, SECRET_MARK } from './logScrub.ts'

/** Bytes that give these picks, two bytes a pick. */
const bytesFor = (...picks: number[]) => (): Uint8Array => Uint8Array.from(picks.flatMap(pick => [pick >> 8, pick & 255]))

test('the list is what a key can be built from', () => {
  assert.equal(RELAY_WORDS.length, 7772)
  assert.equal(new Set(RELAY_WORDS).size, RELAY_WORDS.length)
  for (const word of RELAY_WORDS) assert.match(word, /^[a-z]{3,9}$/, `not a plain word: ${word}`)
  // The first and the last of the published list.
  assert.equal(RELAY_WORDS[0], 'abacus')
  assert.equal(RELAY_WORDS[RELAY_WORDS.length - 1], 'zoom')
})

test('a new key is three words of the list, joined by hyphens', () => {
  const key = makeRelayKey(bytesFor(0, 1, 7771))
  assert.equal(key, `${RELAY_WORDS[0]}-${RELAY_WORDS[1]}-${RELAY_WORDS[7771]}`)
  assert.equal(key.split('-').length, RELAY_KEY_WORDS)
  // Other bytes, another key.
  assert.notEqual(makeRelayKey(bytesFor(10, 20, 30)), key)
})

test('every key it makes is one the relay takes', () => {
  // The shortest and the longest a key can get, and a spread between.
  const short = RELAY_WORDS.filter(word => word.length === 3).slice(0, 3)
  const long = RELAY_WORDS.filter(word => word.length === 9).slice(0, 3)
  for (const key of [short.join('-'), long.join('-'), makeRelayKey(bytesFor(123, 4567, 7000))]) {
    assert.equal(isRelayKey(key), true, key)
    assert.equal(relayListen({ allowNetwork: true, networkKey: key }).host, NETWORK_LISTEN_HOST)
  }
})

test('every word has the same chance: a pick past the last whole round is thrown away', () => {
  const words = ['one', 'two', 'three']
  // 65536 = 21845 rounds of three and one left over, so the pick 65535 would
  // give 'one' a little more often. It is skipped, and the next one is taken.
  let round = 0
  const source = (): Uint8Array => { round++; return round === 1 ? Uint8Array.from([255, 255, 0, 1, 0, 2]) : Uint8Array.from([0, 0, 0, 0, 0, 0]) }
  assert.equal(makeRelayKey(source, words), 'two-three-one')
  assert.equal(round, 2)
})

test('a key in a line of a log is taken out, as a secret the app holds', () => {
  const key = makeRelayKey(bytesFor(3000, 4000, 5000))
  const line = `[rtmp @ 000001] Unexpected stream wrong-words-here, expecting ${key}`
  const scrubbed = scrubLine(line, { secrets: [key], homes: [] })
  assert.ok(!scrubbed.includes(key), 'the key is still in the line')
  assert.ok(scrubbed.includes(SECRET_MARK))
})
