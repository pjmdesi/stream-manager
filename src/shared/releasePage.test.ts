// The page the app opens for "View release on GitHub" (APP-76). Run with
// `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { releasePage } from './releasePage.ts'

const REPO = 'pjmdesi/stream-manager'
const LATEST = 'https://github.com/pjmdesi/stream-manager/releases/latest'

test('a release page of the app\'s own repository is opened as it is', () => {
  const page = 'https://github.com/pjmdesi/stream-manager/releases/tag/v2.8.0'
  assert.equal(releasePage(page, REPO), page)
  assert.equal(releasePage('https://github.com/PJMdesi/Stream-Manager/releases/tag/v2.8.0', REPO), 'https://github.com/PJMdesi/Stream-Manager/releases/tag/v2.8.0')
})

test('anything else becomes the repository\'s latest release', () => {
  for (const answer of [
    'file:///C:/Windows/System32/calc.exe',
    'ms-settings:display',
    'https://example.com/pjmdesi/stream-manager/releases/tag/v99.0.0',
    'https://github.com.example.com/pjmdesi/stream-manager/releases/tag/v99.0.0',
    'https://github.com@example.com/pjmdesi/stream-manager/releases/tag/v99.0.0',
    'http://github.com/pjmdesi/stream-manager/releases/tag/v99.0.0',
    'https://github.com/someone-else/stream-manager/releases/tag/v99.0.0',
    'https://github.com/pjmdesi/stream-manager-fake/releases/tag/v99.0.0',
    'https://github.com/pjmdesi/stream-manager/releases',
    'https://github.com/pjmdesi/stream-manager/releasesX/tag/v1',
    'https://github.com/pjmdesi/stream-manager/issues/1',
    'https://github.com/pjmdesi/stream-manager/releases/../../../someone-else/repo',
    'https://github.com/pjmdesi/stream-manager/releases/%2e%2e/%2e%2e/%2e%2e/someone-else/repo',
    'not an address',
    '',
    null,
    undefined,
    42,
  ]) assert.equal(releasePage(answer, REPO), LATEST, String(answer))
})
