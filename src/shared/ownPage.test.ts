// Which addresses are the app's own pages (APP-76). Run with `npm test`.
// The paths are made up.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isOwnPage, isSamePage } from './ownPage.ts'

const ROOT = 'file:///C:/Users/someone/AppData/Local/Temp/abc123/resources/app.asar/out/renderer/'
const BUILT = ['index.html', 'popup.html', 'log.html'].map(name => ROOT + name)
const DEV = ['http://localhost:5173/', 'http://localhost:5173/index.html', 'http://localhost:5173/popup.html', 'http://localhost:5173/log.html']

test('each page of the app is its own, in a built app and on the dev server', () => {
  for (const page of BUILT) assert.equal(isOwnPage(page, BUILT), true, page)
  for (const page of DEV) assert.equal(isOwnPage(page, DEV), true, page)
  // The dev server's root, as Electron is given it: without the slash.
  assert.equal(isOwnPage('http://localhost:5173', DEV), true)
})

test('a file address is the same page in another case or with an encoded space', () => {
  assert.equal(isOwnPage(BUILT[0].replace('file:///C:', 'file:///c:'), BUILT), true)
  const spaced = ['file:///C:/Users/Some One/app/out/renderer/index.html']
  assert.equal(isOwnPage('file:///C:/Users/Some%20One/app/out/renderer/index.html', spaced), true)
  // A short name of Windows stays as it is on both sides.
  const short = ['file:///C:/Users/SOMEON~1/AppData/Local/Temp/abc/out/renderer/index.html']
  assert.equal(isOwnPage('file:///C:/Users/SOMEON~1/AppData/Local/Temp/abc/out/renderer/index.html', short), true)
})

test('a page elsewhere is not the app\'s own, whatever its name', () => {
  for (const url of [
    'https://example.com/',
    'https://example.com/index.html',
    'http://localhost:5174/index.html',
    'http://127.0.0.1:5173/index.html',
    'https://localhost:5173/index.html',
    'file:///C:/Users/someone/Downloads/index.html',
    'file:///C:/Users/someone/AppData/Local/Temp/abc123/resources/app.asar/out/renderer/other.html',
    'file:///C:/Users/someone/AppData/Local/Temp/abc123/resources/app.asar/out/renderer/sub/index.html',
    'file://example.com/C:/Users/someone/AppData/Local/Temp/abc123/resources/app.asar/out/renderer/index.html',
  ]) {
    assert.equal(isOwnPage(url, BUILT), false, url)
    assert.equal(isOwnPage(url, DEV), false, url)
  }
})

test('a built app does not take the dev server for its own, nor the other way round', () => {
  for (const page of DEV) assert.equal(isOwnPage(page, BUILT), false, page)
  for (const page of BUILT) assert.equal(isOwnPage(page, DEV), false, page)
})

test('an address that carries a query, a fragment, or a user name is another page', () => {
  assert.equal(isOwnPage(BUILT[0] + '?x=1', BUILT), false)
  assert.equal(isOwnPage(BUILT[0] + '#part', BUILT), false)
  assert.equal(isOwnPage('http://someone@localhost:5173/index.html', DEV), false)
  assert.equal(isOwnPage('http://someone:word@localhost:5173/index.html', DEV), false)
})

test('a path that climbs out of the app\'s folder is read as where it ends', () => {
  assert.equal(isOwnPage(ROOT + '../renderer/index.html', BUILT), true)
  assert.equal(isOwnPage(ROOT + '../../index.html', BUILT), false)
  assert.equal(isOwnPage(ROOT + 'index.html/../../../../evil.html', BUILT), false)
})

test('what is no address, or cannot be read, is no page of the app', () => {
  for (const url of ['', 'about:blank', 'index.html', 'javascript:void(0)', 'data:text/html,hello', 'blob:null/1234', 'devtools://devtools/bundled/inspector.html']) {
    assert.equal(isOwnPage(url, BUILT), false, url)
  }
  // A broken encoding in a file path must not throw.
  assert.equal(isSamePage('file:///C:/a/%E0%A4%A/index.html', BUILT[0]), false)
  assert.equal(isSamePage(BUILT[0], 'not an address'), false)
  assert.equal(isOwnPage(BUILT[0], []), false)
})
