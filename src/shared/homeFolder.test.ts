// The user's folder, out of what is shown or logged (APP-101). Run with `npm test`.
// Every name here is made up for the test.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { expandHome, hideHome, hideHomeInErrors, HOME_MARK, pathAsShown } from './homeFolder.ts'

const HOMES = ['C:\\Users\\Some Person', 'C:\\Users\\SOMEPE~1']

test('a path under the user folder reads with the mark in its place', () => {
  assert.equal(hideHome('C:\\Users\\Some Person\\Videos\\Streams\\2026-11-10\\a.mkv', HOMES), `${HOME_MARK}\\Videos\\Streams\\2026-11-10\\a.mkv`)
  assert.equal(hideHome('C:\\Users\\Some Person', HOMES), HOME_MARK)
  assert.equal(hideHome('C:\\Users\\Some Person\\', HOMES), `${HOME_MARK}\\`)
})

test('either slash, any letter case, and the short spelling', () => {
  assert.equal(hideHome('C:/Users/Some Person/Videos/a.mkv', HOMES), `${HOME_MARK}/Videos/a.mkv`)
  assert.equal(hideHome('c:\\users\\some person\\Videos\\a.mkv', HOMES), `${HOME_MARK}\\Videos\\a.mkv`)
  assert.equal(hideHome('C:\\Users\\SOMEPE~1\\AppData\\Local\\Temp\\x.png', HOMES), `${HOME_MARK}\\AppData\\Local\\Temp\\x.png`)
  assert.equal(hideHome('{"path":"C:\\\\Users\\\\Some Person\\\\AppData"}', HOMES), `{"path":"${HOME_MARK}\\\\AppData"}`)
})

test('a sentence with paths in it loses the folder in each of them', () => {
  const error = 'ENOENT: no such file or directory, rename \'C:\\Users\\Some Person\\Videos\\a.mkv\' -> \'C:\\Users\\Some Person\\Videos\\Streams\\a.mkv\''
  assert.equal(hideHome(error, HOMES), `ENOENT: no such file or directory, rename '${HOME_MARK}\\Videos\\a.mkv' -> '${HOME_MARK}\\Videos\\Streams\\a.mkv'`)
})

test('the folder as a web address spells it goes too', () => {
  assert.equal(hideHome('at render (file:///C:/Users/Some%20Person/AppData/Local/Temp/app/out/renderer/index.js:10:5)', HOMES), `at render (file:///${HOME_MARK}/AppData/Local/Temp/app/out/renderer/index.js:10:5)`)
  assert.equal(hideHome('file:///C:/Users/Ren%C3%A9e/x.js', ['C:\\Users\\Renée']), `file:///${HOME_MARK}/x.js`)
  assert.equal(hideHome('file:///C:/Users/ren%c3%a9e/x.js', ['C:\\Users\\Renée']), `file:///${HOME_MARK}/x.js`)
})

test('a path elsewhere stays as it is', () => {
  for (const path of ['D:\\Streaming\\_Live Streams\\2026-11-10', 'C:\\Users\\Public\\Videos\\a.mkv', 'C:\\Program Files\\obs-studio\\bin\\64bit\\obs64.exe', '2026-11-10/clip.mp4', 'a.mkv']) {
    assert.equal(hideHome(path, HOMES), path)
  }
})

test('a folder beside the user folder that begins with its name loses the name too', () => {
  assert.equal(hideHome('C:\\Users\\Some Person.OLD\\Videos\\a.mkv', HOMES), `${HOME_MARK}.OLD\\Videos\\a.mkv`)
})

test('no folder to look for, or a drive alone, changes nothing', () => {
  assert.equal(hideHome('C:\\Users\\Some Person\\a.mkv', []), 'C:\\Users\\Some Person\\a.mkv')
  assert.equal(hideHome('C:\\Users\\Some Person\\a.mkv', ['', 'C:\\']), 'C:\\Users\\Some Person\\a.mkv')
})

test('a name with signs of a pattern in it is taken as it stands', () => {
  assert.equal(hideHome('C:\\Users\\a.b (c)+d\\x', ['C:\\Users\\a.b (c)+d']), `${HOME_MARK}\\x`)
  assert.equal(hideHome('C:\\Users\\aXb (c)+d\\x', ['C:\\Users\\a.b (c)+d']), 'C:\\Users\\aXb (c)+d\\x')
})

test('the mark at the start of a path is put back as the folder', () => {
  const home = 'C:\\Users\\Some Person'
  assert.equal(expandHome('%USERPROFILE%\\Videos\\a.mkv', home), 'C:\\Users\\Some Person\\Videos\\a.mkv')
  assert.equal(expandHome('%USERPROFILE%', home), home)
  // What was hidden comes back as it was.
  for (const path of ['C:\\Users\\Some Person\\Videos\\a.mkv', 'C:\\Users\\Some Person']) assert.equal(expandHome(hideHome(path, [home]), home), path)
  // A path elsewhere, a name that only begins like the mark, and the mark in the middle of a text stay.
  for (const path of ['D:\\Streams\\a.mkv', '%USERPROFILE%2\\a.mkv', 'in %USERPROFILE%\\a.mkv', '']) assert.equal(expandHome(path, home), path)
  assert.equal(expandHome('%USERPROFILE%\\a.mkv', ''), '%USERPROFILE%\\a.mkv')
})

test('a message loses the folder in its error text and nowhere else', () => {
  const file = 'C:\\Users\\Some Person\\Videos\\a.mkv'
  const message = {
    jobId: 'made-up',
    outputFile: file,
    error: `EPERM: operation not permitted, rename '${file}.tmp' -> '${file}'`,
    failed: [{ path: file, reason: `ENOENT: no such file or directory, open '${file}'` }],
    status: { error: `spawn C:\\Users\\SOMEPE~1\\AppData\\Local\\app\\ffmpeg.exe ENOENT`, running: false, port: 1935 },
  }
  const got = hideHomeInErrors(message, HOMES)
  assert.equal(got, message)
  assert.equal(got.outputFile, file)
  assert.equal(got.failed[0].path, file)
  assert.equal(got.error, `EPERM: operation not permitted, rename '${HOME_MARK}\\Videos\\a.mkv.tmp' -> '${HOME_MARK}\\Videos\\a.mkv'`)
  assert.equal(got.failed[0].reason, `ENOENT: no such file or directory, open '${HOME_MARK}\\Videos\\a.mkv'`)
  assert.equal(got.status.error, `spawn ${HOME_MARK}\\AppData\\Local\\app\\ffmpeg.exe ENOENT`)
  assert.equal(got.status.port, 1935)
})

test('a list of texts under an error name loses the folder in each', () => {
  const got = hideHomeInErrors({ failed: ['C:\\Users\\Some Person\\AppData\\Local\\Temp\\x.wav: EBUSY', 'D:\\cache\\y.wav: EBUSY'], remaining: 2 }, HOMES)
  assert.deepEqual(got, { failed: [`${HOME_MARK}\\AppData\\Local\\Temp\\x.wav: EBUSY`, 'D:\\cache\\y.wav: EBUSY'], remaining: 2 })
})

test('what is no plain message is left alone', () => {
  const bytes = new Uint8Array([1, 2, 3]), when = new Date(0)
  assert.equal(hideHomeInErrors(bytes, HOMES), bytes)
  assert.equal(hideHomeInErrors('C:\\Users\\Some Person\\a.mkv', HOMES), 'C:\\Users\\Some Person\\a.mkv')
  assert.equal(hideHomeInErrors(null, HOMES), null)
  assert.equal(hideHomeInErrors(undefined, HOMES), undefined)
  const held = { error: when, list: [bytes], failed: 3 }
  assert.deepEqual(hideHomeInErrors(held, HOMES), { error: when, list: [bytes], failed: 3 })
  // No folder to look for: nothing is walked.
  const same = { error: 'C:\\Users\\Some Person\\a.mkv' }
  assert.equal(hideHomeInErrors(same, []).error, 'C:\\Users\\Some Person\\a.mkv')
})

test('a full path is shown with backslashes, whatever built it', () => {
  assert.equal(pathAsShown('D:/Streams/2026-11-10/clip.mp4', HOMES), 'D:\\Streams\\2026-11-10\\clip.mp4')
  assert.equal(pathAsShown('D:\\Streams\\2026-11-10/clips/a.mp4', HOMES), 'D:\\Streams\\2026-11-10\\clips\\a.mp4')
  assert.equal(pathAsShown('C:/Users/Some Person/Videos/a.mkv', HOMES), `${HOME_MARK}\\Videos\\a.mkv`)
  assert.equal(pathAsShown('C:\\Users\\Some Person', HOMES), HOME_MARK)
  assert.equal(pathAsShown('//nas/share/streams/a.mkv'.replace(/\//g, '\\'), HOMES), '\\\\nas\\share\\streams\\a.mkv')
})

test('a path inside a folder is shown with backslashes too', () => {
  assert.equal(pathAsShown('clips/a.mp4', HOMES), 'clips\\a.mp4')
  assert.equal(pathAsShown('2026-11-10/', HOMES), '2026-11-10\\')
  assert.equal(pathAsShown('recordings/2026-11-10 18-25-17.mkv', HOMES), 'recordings\\2026-11-10 18-25-17.mkv')
  assert.equal(pathAsShown('a/b → a/c', HOMES), 'a\\b → a\\c')
})

test('a name and a web address are shown as they are', () => {
  for (const text of ['clip.mp4', 'a → b', '', 'https://example.com/watch?v=made-up', 'file:///D:/Streams/a.mp4']) assert.equal(pathAsShown(text, HOMES), text)
})
