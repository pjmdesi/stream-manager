// Which settings fields are stored encrypted. Run with `npm test`.
//
// A field that holds a secret has to be on SECRET_CONFIG_KEYS, or it is
// written to the settings file as it is. This test reads every field's
// name: one that sounds like a secret is on the list, or it is named below
// with the reason it is none. A new field with such a name fails here until
// someone has decided which of the two it is.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CONFIG_DEFAULTS, SECRET_CONFIG_KEYS } from './config.ts'

const SOUNDS_LIKE_A_SECRET = /key|secret|token|password|passphrase|credential|bearer|cookie/i

// Looked at, and no secret.
const NOT_A_SECRET: Record<string, string> = {
  streamRelayInboundKey: 'the key of a relay that takes a stream from this PC only: one word by default, the same for everyone, and it keeps nobody out (relayGate.ts); a sender from the network is asked for streamRelayNetworkKey',
}

const fields = Object.keys(CONFIG_DEFAULTS)
const secrets: readonly string[] = SECRET_CONFIG_KEYS

test('every field with a secret\'s name is stored encrypted, or was looked at', () => {
  const undecided = fields.filter(name => SOUNDS_LIKE_A_SECRET.test(name) && !secrets.includes(name) && !(name in NOT_A_SECRET))
  assert.deepEqual(undecided, [], `add to SECRET_CONFIG_KEYS in config.ts, or to NOT_A_SECRET in this test with the reason: ${undecided.join(', ')}`)
})

test('the secrets the app is known to hold are on the list', () => {
  for (const name of ['youtubeClientSecret', 'twitchClientSecret', 'claudeApiKey', 'streamRelayNetworkKey', 'streamRelayOutboundKey']) {
    assert.equal(secrets.includes(name), true, name)
  }
})

test('each listed secret is a text field of the settings, empty by default', () => {
  for (const name of secrets) {
    assert.equal(fields.includes(name), true, `${name} is no settings field`)
    assert.equal((CONFIG_DEFAULTS as unknown as Record<string, unknown>)[name], '', `${name} has a default that is not empty`)
  }
  assert.equal(new Set(secrets).size, secrets.length, 'a field is listed twice')
})

test('no field is on both lists, and the looked-at list holds no stale name', () => {
  for (const name of Object.keys(NOT_A_SECRET)) {
    assert.equal(secrets.includes(name), false, `${name} is on both lists`)
    assert.equal(fields.includes(name), true, `${name} is no settings field any more: take it off NOT_A_SECRET`)
  }
})
