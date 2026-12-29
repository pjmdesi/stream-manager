// What may not stand in the app log (IDEA-6). Run with `npm test`.
// Every value here is made up for the test.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scrubLine, SECRET_MARK, HOME_MARK } from './logScrub.ts'
import { formatLogLine } from './logLine.ts'

const none = { secrets: [], homes: [] }
const KEY = 'abcd-efgh-ijkl-mnop-qrst'

test('a secret the app holds goes wherever it stands', () => {
  const rules = { secrets: ['made-up-client-secret-0001'], homes: [] }
  assert.equal(scrubLine('token exchange failed for made-up-client-secret-0001 (400)', rules), `token exchange failed for ${SECRET_MARK} (400)`)
  // Twice in a line, and in its form inside an address.
  const odd = { secrets: ['p@ss word/with+signs'], homes: [] }
  assert.equal(scrubLine('a p@ss word/with+signs b p%40ss%20word%2Fwith%2Bsigns c', odd), `a ${SECRET_MARK} b ${SECRET_MARK} c`)
})

test('a short value is no secret to look for', () => {
  // The relay's inbound key is the word "live" by default.
  const rules = { secrets: ['live', 'abc'], homes: [] }
  assert.equal(scrubLine('the relay is live and delivering', rules), 'the relay is live and delivering')
})

test('a longer secret goes whole when a shorter one is part of it', () => {
  const rules = { secrets: ['inner-secret-value', 'outer-inner-secret-value-outer'], homes: [] }
  assert.equal(scrubLine('x outer-inner-secret-value-outer y', rules), `x ${SECRET_MARK} y`)
})

test('a stream address keeps its server and loses its key', () => {
  assert.equal(
    scrubLine(`[flv @ 0x1] Failed to open rtmp://a.rtmp.youtube.com/live2/${KEY}: Connection refused`, none),
    `[flv @ 0x1] Failed to open rtmp://a.rtmp.youtube.com/live2/${SECRET_MARK}: Connection refused`,
  )
  assert.equal(scrubLine("Output #0, flv, to 'rtmps://example.net:443/app/some/long/key?x=1':", none), `Output #0, flv, to 'rtmps://example.net:443/app/${SECRET_MARK}':`)
  // An address with nothing behind the app has no key to lose.
  assert.equal(scrubLine('listening on rtmp://127.0.0.1:1935/live', none), 'listening on rtmp://127.0.0.1:1935/live')
})

test('a stream key goes by its shape alone', () => {
  assert.equal(scrubLine(`bound key ${KEY} to the broadcast`, none), `bound key ${SECRET_MARK} to the broadcast`)
  assert.equal(scrubLine('key abcd-efgh-ijkl-mnop', none), `key ${SECRET_MARK}`)
  // A date, a UUID and a short run of groups are not keys.
  for (const text of ['2026-12-28', '550e8400-e29b-41d4-a716-446655440000', 'abcd-efgh-ijkl', 'job 1a2b-3c4d']) {
    assert.equal(scrubLine(text, none), text)
  }
})

test('a credential goes by the name in front of it', () => {
  assert.equal(scrubLine('POST https://example.net/token?client_secret=AAAAAAAAAAAA&grant_type=refresh_token', none), `POST https://example.net/token?client_secret=${SECRET_MARK}&grant_type=refresh_token`)
  assert.equal(scrubLine('{"access_token": "zzzzzzzzzzzz", "expires_in": 3600}', none), `{"access_token": "${SECRET_MARK}", "expires_in": 3600}`)
  assert.equal(scrubLine('Authorization: Bearer abcdefghijklmnop', none), `Authorization: ${SECRET_MARK}`)
  assert.equal(scrubLine('sent header Bearer abcdefghijklmnop.qrstuv', none), `sent header Bearer ${SECRET_MARK}`)
  assert.equal(scrubLine('GET https://example.net/v3/videos?part=snippet&key=AIzaMadeUpKey0001&id=5', none), `GET https://example.net/v3/videos?part=snippet&key=${SECRET_MARK}&id=5`)
})

test('the tokens of the services go by how they begin', () => {
  assert.equal(scrubLine('refreshed: ya29.a0AbCdEfGhIjKlMnOp', none), `refreshed: ${SECRET_MARK}`)
  assert.equal(scrubLine('stored 1//0gAbCdEfGhIjKlMnOp', none), `stored ${SECRET_MARK}`)
  assert.equal(scrubLine('secret GOCSPX-AbCdEfGhIjKlMnOp', none), `secret ${SECRET_MARK}`)
  assert.equal(scrubLine('key sk-ant-api03-AbCdEfGhIjKl', none), `key ${SECRET_MARK}`)
})

test('what only looks like a credential stays readable', () => {
  for (const text of [
    'ffmpeg exited with code: 1',
    'the key of this stream is 2026-12-28',
    'token count 42, error code=ENOENT',
    'http://127.0.0.1//status',
  ]) assert.equal(scrubLine(text, none), text)
})

test('the user folder goes in every spelling', () => {
  const rules = { secrets: [], homes: ['C:\\Users\\Some Person', 'C:\\Users\\SOMEPE~1'] }
  assert.equal(scrubLine('reading C:\\Users\\Some Person\\Videos\\a.mkv', rules), `reading ${HOME_MARK}\\Videos\\a.mkv`)
  assert.equal(scrubLine('reading C:/Users/Some Person/Videos/a.mkv', rules), `reading ${HOME_MARK}/Videos/a.mkv`)
  assert.equal(scrubLine('{"path":"C:\\\\Users\\\\Some Person\\\\AppData"}', rules), `{"path":"${HOME_MARK}\\\\AppData"}`)
  assert.equal(scrubLine('temp c:\\users\\somepe~1\\AppData\\Local\\Temp\\x', rules), `temp ${HOME_MARK}\\AppData\\Local\\Temp\\x`)
  // Another user's folder, and a folder that only begins the same, stay.
  assert.equal(scrubLine('C:\\Users\\Public\\Videos', rules), 'C:\\Users\\Public\\Videos')
})

test('a line of the log begins with its time, and later lines of its text are indented', () => {
  const line = { n: 1, time: '2026-12-28T15:04:05-06:00', level: 'warn' as const, from: 'main', text: 'first\nsecond\r\nthird' }
  assert.equal(formatLogLine(line), '2026-12-28T15:04:05-06:00 WARN  main   first\n    second\n    third')
  assert.equal(formatLogLine({ ...line, level: 'error', from: 'ffmpeg', text: 'x' }), '2026-12-28T15:04:05-06:00 ERROR ffmpeg x')
})

test('a key the app holds, inside a stream address, leaves one mark and no stray bracket', () => {
  const rules = { secrets: [KEY, 'maple-rocket-violin'], homes: [] }
  assert.equal(scrubLine(`Output #0, flv, to 'rtmp://a.rtmp.youtube.com/live2/${KEY}':`, rules), `Output #0, flv, to 'rtmp://a.rtmp.youtube.com/live2/${SECRET_MARK}':`)
  assert.equal(scrubLine(`Error opening output rtmp://a.rtmp.youtube.com/live2/${KEY}: Connection refused`, rules), `Error opening output rtmp://a.rtmp.youtube.com/live2/${SECRET_MARK}: Connection refused`)
  assert.equal(scrubLine("Input #0, flv, from 'rtmp://0.0.0.0:1935/sm/maple-rocket-violin':", rules), `Input #0, flv, from 'rtmp://0.0.0.0:1935/sm/${SECRET_MARK}':`)
  // What stands behind a held key in the same part of the address goes too.
  assert.equal(scrubLine(`rtmp://a.rtmp.youtube.com/live2/${KEY}extra)`, rules), `rtmp://a.rtmp.youtube.com/live2/${SECRET_MARK})`)
})
