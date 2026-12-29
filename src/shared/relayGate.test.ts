// Who may send a stream into the Stream Relay (INTG-1). Run with `npm test`.
// Every key here is made up for the test.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isRelayKey, LOCAL_LISTEN_HOST, LOCAL_RELAY_KEY, makeRelayKey, NETWORK_LISTEN_HOST, relayListen, sentWithWrongKey } from './relayGate.ts'
import { scrubLine, SECRET_MARK } from './logScrub.ts'

// What ffmpeg 6.1.1 printed in the test of 2026-12-29, the addresses apart.
const WRONG_APP = "[rtmp @ 0000020fae4235c0] App field don't match up: other-app <-> sm\n"
const WRONG_KEY = '[rtmp @ 0000020fae4235c0] Unexpected stream wrong-key-0001, expecting abcd-efgh-ijkl-mnop-qrst\n'
const STARTED = [
  "Input #0, flv, from 'rtmp://0.0.0.0:1935/sm/abcd-efgh-ijkl-mnop-qrst':",
  '  Duration: 00:00:00.00, start: 0.000000, bitrate: N/A',
  '  Stream #0:0: Video: h264 (High), yuv420p(progressive), 1280x720, 2500 kb/s, 30 fps, 30 tbr, 1k tbn',
  "Output #0, flv, to 'rtmp://a.rtmp.youtube.com/live2/made-up-out-key':",
  'Stream mapping:',
  '  Stream #0:0 -> #0:0 (copy)',
  'frame=   30 fps=0.0 q=-1.0 size=     310kB time=00:00:00.96 bitrate=2637.5kbits/s speed=1.9x',
].join('\n')

test('a sender with another key or another app is told apart by ffmpeg\'s own lines', () => {
  assert.equal(sentWithWrongKey(WRONG_KEY), true)
  assert.equal(sentWithWrongKey(WRONG_APP), true)
  assert.equal(sentWithWrongKey(WRONG_APP + WRONG_KEY), true)
})

test('a sender with the right key prints neither line', () => {
  assert.equal(sentWithWrongKey(''), false)
  assert.equal(sentWithWrongKey(STARTED), false)
  // Words that only look alike do not count.
  assert.equal(sentWithWrongKey('[flv @ 000001] Unexpected end of stream\n'), false)
  assert.equal(sentWithWrongKey('[rtmp @ 000001] App field matches\n'), false)
})

test('a line that arrives in two pieces is seen once the pieces are together', () => {
  const cut = WRONG_KEY.indexOf('stream')
  const first = WRONG_KEY.slice(0, cut)
  const second = WRONG_KEY.slice(cut)
  assert.equal(sentWithWrongKey(first), false)
  assert.equal(sentWithWrongKey(first + second), true)
})

test('the relay listens on this PC unless the switch is on and there is a key', () => {
  const key = 'abcd-efgh-ijkl-mnop-qrst'
  assert.deepEqual(relayListen({}), { host: LOCAL_LISTEN_HOST, key: LOCAL_RELAY_KEY, requireKey: false })
  assert.deepEqual(relayListen({ allowNetwork: false, networkKey: key }), { host: LOCAL_LISTEN_HOST, key: LOCAL_RELAY_KEY, requireKey: false })
  assert.deepEqual(relayListen({ allowNetwork: true, networkKey: key }), { host: NETWORK_LISTEN_HOST, key, requireKey: true })
  // The switch on with no key, or with a key that is none: this PC only.
  assert.equal(relayListen({ allowNetwork: true, networkKey: '' }).host, LOCAL_LISTEN_HOST)
  assert.equal(relayListen({ allowNetwork: true, networkKey: 'live' }).host, LOCAL_LISTEN_HOST)
  assert.equal(relayListen({ allowNetwork: true, networkKey: 'abcd-efgh/ijkl-mnop-qrst' }).host, LOCAL_LISTEN_HOST)
  // The key of a relay on this PC is the one in the settings.
  assert.equal(relayListen({ localKey: 'mine' }).key, 'mine')
  assert.equal(LOCAL_LISTEN_HOST, '127.0.0.1')
})

test('a new key has the shape of a stream key and uses what it is given', () => {
  let calls = 0
  const counting = (count: number): Uint8Array => { calls++; return Uint8Array.from({ length: count }, (_, i) => (i * 7 + calls * 13) % 256) }
  const key = makeRelayKey(counting)
  assert.match(key, /^[a-z0-9]{4}(-[a-z0-9]{4}){4}$/)
  assert.equal(isRelayKey(key), true)
  // Other bytes, another key.
  const other = makeRelayKey(count => Uint8Array.from({ length: count }, (_, i) => (i * 11 + 5) % 256))
  assert.notEqual(other, key)
  // Bytes that would favor some characters are skipped, so it asks again.
  let round = 0
  const mostlyTooHigh = (count: number): Uint8Array => { round++; return new Uint8Array(count).fill(round < 3 ? 255 : 1) }
  assert.equal(makeRelayKey(mostlyTooHigh), 'bbbb-bbbb-bbbb-bbbb-bbbb')
  assert.equal(round, 3)
  assert.equal(isRelayKey('live'), false)
  assert.equal(isRelayKey('ABCD-EFGH-IJKL-MNOP-QRST'), false)
})

test('the log scrubber takes a relay key out by its shape alone', () => {
  const key = makeRelayKey(count => Uint8Array.from({ length: count }, (_, i) => (i * 17 + 3) % 256))
  const line = `[relay] Unexpected stream wrong, expecting ${key}`
  const scrubbed = scrubLine(line, { secrets: [], homes: [] })
  assert.ok(!scrubbed.includes(key), 'the key is still in the line')
  assert.ok(scrubbed.includes(SECRET_MARK))
})
