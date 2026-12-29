// What the relay log keeps of ffmpeg's output (INTG-3). Run with `npm test`.
// Every key here is made up for the test.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ffmpegLineForLog, isProgressLine, megabytesWritten, takeLines } from './relayLogLines.ts'
import { scrubLine, SECRET_MARK } from './logScrub.ts'

const OUT_KEY = 'abcd-efgh-ijkl-mnop-qrst'
const NET_KEY = 'maple-rocket-violin'
// The scrubber as the app gives it: both keys are secrets it holds.
const scrub = (text: string): string => scrubLine(text, { secrets: [OUT_KEY, NET_KEY], homes: [] })
const forLog = (line: string): string => scrub(ffmpegLineForLog(line))

// What ffmpeg 6.1.1 printed in the tests of 2026-12-29, the keys apart.
const PROGRESS = 'frame=  123 fps= 30 q=-1.0 size=    1024kB time=00:00:04.10 bitrate=2046.0kbits/s speed=   1x'

test('pieces are put back together into whole lines', () => {
  let state = takeLines('', "Input #0, flv, from 'rtmp://127.0.0.1:1935/sm/li")
  assert.deepEqual(state.lines, [])
  state = takeLines(state.pending, "ve':\n  Duration: 00:00:00.00, start: 0.000000, bitrate: N/A\nStream map")
  assert.deepEqual(state.lines, ["Input #0, flv, from 'rtmp://127.0.0.1:1935/sm/live':", '  Duration: 00:00:00.00, start: 0.000000, bitrate: N/A'])
  state = takeLines(state.pending, 'ping:\r\n')
  assert.deepEqual(state.lines, ['Stream mapping:'])
  assert.equal(state.pending, '')
})

test('a progress line ends with a carriage return and is a line too', () => {
  const state = takeLines('', `${PROGRESS}\r${PROGRESS}\rframe=  2`)
  assert.deepEqual(state.lines, [PROGRESS, PROGRESS])
  assert.equal(state.pending, 'frame=  2')
})

test('empty lines are left out, and a line with no end is cut off', () => {
  assert.deepEqual(takeLines('', '\n\n  \nPress [q] to stop\n\n').lines, ['Press [q] to stop'])
  const long = 'x'.repeat(5000)
  const state = takeLines('', long)
  assert.deepEqual(state.lines, [long])
  assert.equal(state.pending, '')
})

test('a stream key cut in two pieces is scrubbed once the line is whole', () => {
  const first = takeLines('', `Output #0, flv, to 'rtmp://a.rtmp.youtube.com/live2/${OUT_KEY.slice(0, 9)}`)
  assert.deepEqual(first.lines, [])
  const second = takeLines(first.pending, `${OUT_KEY.slice(9)}':\n`)
  assert.equal(second.lines.length, 1)
  const kept = forLog(second.lines[0])
  assert.equal(kept, `Output #0, flv, to 'rtmp://a.rtmp.youtube.com/live2/${SECRET_MARK}':`)
})

test('progress lines are told from the rest', () => {
  assert.equal(isProgressLine(PROGRESS), true)
  assert.equal(isProgressLine('size=    2048kB time=00:02:00.00 bitrate= 139.8kbits/s speed=1x'), true)
  assert.equal(isProgressLine('  Stream #0:0: Video: h264 (High), yuv420p(progressive), 1280x720, 2500 kb/s, 30 fps'), false)
  assert.equal(isProgressLine('Stream mapping:'), false)
  assert.equal(isProgressLine("Input #0, flv, from 'rtmp://127.0.0.1:1935/sm/live':"), false)
  assert.equal(megabytesWritten(PROGRESS), 1)
  assert.equal(megabytesWritten('frame= 9 fps=30 q=-1.0 size= 3429765kB time=01:02:03.60 bitrate=7545.2kbits/s speed=1x'), 3429765 / 1024)
  assert.equal(megabytesWritten('frame= 9 fps=30 q=-1.0 size=N/A time=00:00:00.00 bitrate=N/A speed=N/A'), null)
})

test('the lines ffmpeg prints at the start of a stream hold no key in the log', () => {
  const lines = [
    `Input #0, flv, from 'rtmp://0.0.0.0:1935/sm/${NET_KEY}':`,
    '  Metadata:',
    '    encoder         : obs-output module (libobs version 31.0.0)',
    '  Stream #0:0: Video: h264 (High), yuv420p(progressive), 1280x720, 2500 kb/s, 30 fps, 30 tbr, 1k tbn',
    `Output #0, flv, to 'rtmp://a.rtmp.youtube.com/live2/${OUT_KEY}':`,
    'Stream mapping:',
    '  Stream #0:0 -> #0:0 (copy)',
  ]
  const kept = lines.map(forLog)
  for (const line of kept) {
    assert.ok(!line.includes(OUT_KEY), line)
    assert.ok(!line.includes(NET_KEY), line)
  }
  assert.equal(kept[0], `Input #0, flv, from 'rtmp://0.0.0.0:1935/sm/${SECRET_MARK}':`)
  assert.equal(kept[2], lines[2])
  assert.equal(kept[3], lines[3])
})

test('a sender with another key: neither key is kept, the mistyped one included', () => {
  // The sender typed a 1 for the l of the relay's key.
  const mistyped = 'map1e-rocket-violin'
  const line = `[rtmp @ 0000020fae4235c0] Unexpected stream ${mistyped}, expecting ${NET_KEY}`
  const kept = forLog(line)
  assert.ok(!kept.includes(mistyped), kept)
  assert.ok(!kept.includes(NET_KEY), kept)
  assert.ok(kept.startsWith('[rtmp @ 0000020fae4235c0] Unexpected stream: the sender carried another stream key'))
  // The line about the app name holds no key and stays as it is.
  const app = "[rtmp @ 0000020fae4235c0] App field don't match up: other-app <-> sm"
  assert.equal(forLog(app), app)
})

test('an error that names the address YouTube refused holds no key', () => {
  const line = `[out#0/flv @ 000001] Error opening output rtmp://a.rtmp.youtube.com/live2/${OUT_KEY}: Connection refused`
  assert.equal(forLog(line), `[out#0/flv @ 000001] Error opening output rtmp://a.rtmp.youtube.com/live2/${SECRET_MARK}: Connection refused`)
})
