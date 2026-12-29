// Which address the main window may open as a window (PLR-48). Run with
// `npm test`. The paths are made up.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isPopoutPage } from './popoutPage.ts'

const BUILT = 'file:///C:/Users/someone/AppData/Local/Temp/abc123/resources/app.asar/out/renderer/popup.html'
const DEV = 'http://localhost:5173/popup.html'

test('the pop-out page itself, in a built app and on the dev server', () => {
  assert.equal(isPopoutPage(BUILT, BUILT), true)
  assert.equal(isPopoutPage(DEV, DEV), true)
})

test('a file address is the same page in another case or with an encoded space', () => {
  assert.equal(isPopoutPage(BUILT.replace('file:///C:', 'file:///c:'), BUILT), true)
  const spaced = 'file:///C:/Program Files/app/out/renderer/popup.html'
  assert.equal(isPopoutPage('file:///C:/Program%20Files/app/out/renderer/popup.html', spaced), true)
})

test('another page of the app is not the pop-out page', () => {
  assert.equal(isPopoutPage(BUILT.replace('popup.html', 'index.html'), BUILT), false)
  assert.equal(isPopoutPage(BUILT.replace('popup.html', 'log.html'), BUILT), false)
  assert.equal(isPopoutPage('http://localhost:5173/', DEV), false)
})

test('a page elsewhere with the same name is not the pop-out page', () => {
  assert.equal(isPopoutPage('https://example.com/popup.html', BUILT), false)
  assert.equal(isPopoutPage('https://example.com/popup.html', DEV), false)
  assert.equal(isPopoutPage('http://localhost:5174/popup.html', DEV), false)
  assert.equal(isPopoutPage('https://localhost:5173/popup.html', DEV), false)
  assert.equal(isPopoutPage('file:///C:/Users/someone/Downloads/popup.html', BUILT), false)
  assert.equal(isPopoutPage('file://another-pc/share/out/renderer/popup.html', BUILT), false)
  assert.equal(isPopoutPage('http://localhost:5173/popup.html', BUILT), false)
})

test('a look-alike address is not the pop-out page', () => {
  assert.equal(isPopoutPage(BUILT + '?next=https://example.com', BUILT), false)
  assert.equal(isPopoutPage(BUILT + '#x', BUILT), false)
  assert.equal(isPopoutPage(BUILT + '/more', BUILT), false)
  assert.equal(isPopoutPage(BUILT + '.bak', BUILT), false)
  assert.equal(isPopoutPage(DEV.replace('http://', 'http://user@'), DEV), false)
  assert.equal(isPopoutPage('http://localhost:5173/sub/popup.html', DEV), false)
})

test('what is no address at all is not the pop-out page', () => {
  assert.equal(isPopoutPage('', BUILT), false)
  assert.equal(isPopoutPage('popup.html', BUILT), false)
  assert.equal(isPopoutPage('about:blank', BUILT), false)
  assert.equal(isPopoutPage('javascript:alert(1)', BUILT), false)
  assert.equal(isPopoutPage(BUILT, ''), false)
})
