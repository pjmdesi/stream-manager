// The user's folder, out of what is shown or logged (APP-101). Run with `npm test`.
// Every name here is made up for the test.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hideHome, HOME_MARK } from './homeFolder.ts'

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
