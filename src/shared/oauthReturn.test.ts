// What the sign-in listener makes of a request (INTG-6). Run with `npm test`.
// Every code and state value here is made up for the test.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readOAuthReturn } from './oauthReturn.ts'

const REDIRECT = 'http://localhost:42813/oauth2callback'
const STATE = 'made-up-state-0001'
const read = (requestUrl: string | undefined, state = STATE) => readOAuthReturn(requestUrl, REDIRECT, state)

test('the service coming back with a code and this sign-in\'s state is the answer', () => {
  assert.deepEqual(read(`/oauth2callback?code=made-up-code&state=${STATE}`), { kind: 'code', code: 'made-up-code' })
  // Twitch adds the scope, Google the scope and more; the order is theirs.
  assert.deepEqual(read(`/oauth2callback?state=${STATE}&scope=a+b&code=made-up-code`), { kind: 'code', code: 'made-up-code' })
})

test('a refusal with this sign-in\'s state ends the sign-in with the service\'s word', () => {
  assert.deepEqual(read(`/oauth2callback?error=access_denied&state=${STATE}`), { kind: 'error', error: 'access_denied' })
  assert.deepEqual(read(`/oauth2callback?error=access_denied&error_description=The+user+denied+you+access&state=${STATE}`), { kind: 'error', error: 'access_denied' })
  assert.deepEqual(read(`/oauth2callback?state=${STATE}`), { kind: 'error', error: 'Authentication failed' })
})

test('a code without this sign-in\'s state is not taken', () => {
  assert.deepEqual(read('/oauth2callback?code=made-up-code'), { kind: 'not-this-sign-in' })
  assert.deepEqual(read('/oauth2callback?code=made-up-code&state=another-state'), { kind: 'not-this-sign-in' })
  assert.deepEqual(read('/oauth2callback?code=made-up-code&state='), { kind: 'not-this-sign-in' })
  assert.deepEqual(read(`/oauth2callback?code=made-up-code&state=${STATE}x`), { kind: 'not-this-sign-in' })
})

test('a refusal without this sign-in\'s state does not end the sign-in', () => {
  assert.deepEqual(read('/oauth2callback?error=access_denied'), { kind: 'not-this-sign-in' })
  assert.deepEqual(read('/oauth2callback'), { kind: 'not-this-sign-in' })
})

test('a sign-in that made no state takes nothing', () => {
  assert.deepEqual(read('/oauth2callback?code=made-up-code&state=', ''), { kind: 'not-this-sign-in' })
  assert.deepEqual(read('/oauth2callback?code=made-up-code', ''), { kind: 'not-this-sign-in' })
})

test('any other address is not found, the right state or not', () => {
  assert.deepEqual(read('/favicon.ico'), { kind: 'not-found' })
  assert.deepEqual(read('/'), { kind: 'not-found' })
  assert.deepEqual(read(`/?code=made-up-code&state=${STATE}`), { kind: 'not-found' })
  assert.deepEqual(read(`/oauth2callback/more?code=made-up-code&state=${STATE}`), { kind: 'not-found' })
  assert.deepEqual(read(`/OAuth2Callback?code=made-up-code&state=${STATE}`), { kind: 'not-found' })
  assert.deepEqual(read(undefined), { kind: 'not-found' })
  assert.deepEqual(read(''), { kind: 'not-found' })
})

test('a request that names a whole address is read by its path alone', () => {
  assert.deepEqual(read(`http://example.com/oauth2callback?code=made-up-code&state=${STATE}`), { kind: 'code', code: 'made-up-code' })
  assert.deepEqual(read('http://example.com/oauth2callback?code=made-up-code'), { kind: 'not-this-sign-in' })
  assert.deepEqual(read('http://example.com/elsewhere'), { kind: 'not-found' })
})
