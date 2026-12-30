// What the app may hand to Windows to open in the browser (APP-76). Run
// with `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isWebAddress, schemeOf } from './webAddress.ts'

test('a web address is one, with a path, a query, or a port', () => {
  for (const url of [
    'https://github.com/pjmdesi/stream-manager',
    'https://studio.youtube.com/video/abc123/edit',
    'https://www.youtube.com/watch?v=abc123&t=10s',
    'http://example.com/',
    'https://example.com:8443/path#part',
    'HTTPS://EXAMPLE.COM/',
  ]) assert.equal(isWebAddress(url), true, url)
})

test('an address of another scheme is no web address', () => {
  for (const url of [
    'file:///C:/Windows/System32/calc.exe',
    'file://server/share/program.exe',
    'ms-settings:display',
    'steam://rungameid/1',
    'made-up-scheme://anything',
    'javascript:alert(1)',
    'data:text/html,hello',
    'blob:https://example.com/1234',
    'about:blank',
    'mailto:someone@example.com',
    'ftp://example.com/file',
    'ws://example.com/',
  ]) assert.equal(isWebAddress(url), false, url)
})

test('what is no full address is no web address', () => {
  for (const url of ['', 'example.com', 'www.example.com/page', '//example.com/', 'C:\\Windows\\System32\\calc.exe', '\\\\server\\share\\program.exe', 'https://']) {
    assert.equal(isWebAddress(url), false, url)
  }
})

test('a web address with a user name in front of the host is refused', () => {
  assert.equal(isWebAddress('https://github.com@example.com/'), false)
  assert.equal(isWebAddress('https://someone:word@example.com/'), false)
})

test('the scheme alone, for a log line', () => {
  assert.equal(schemeOf('https://example.com/secret?key=1'), 'https:')
  assert.equal(schemeOf('FILE:///C:/x'), 'file:')
  assert.equal(schemeOf('  ms-settings:display'), 'ms-settings:')
  assert.equal(schemeOf('example.com'), 'no scheme')
  assert.equal(schemeOf(''), 'no scheme')
})
