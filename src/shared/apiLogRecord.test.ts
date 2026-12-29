// What a record of the network log holds and what may not stand in it
// (APP-2 for the API calls, INTG-3 for the rest).
// Run with `npm test`. Every value here is made up for the test.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addressWithoutQuery, API_SERVICES, apiServiceNames, buildApiRecord, buildPlainRecord, buildRelayStreamRecord, cleanForApiLog, describeRequestBody, describeTextBody, isServiceHost, isTextType, keptHeaders, MAX_BODY_CHARS, nameList, type ApiServiceRules } from './apiLogRecord.ts'
import { scrubLine, SECRET_MARK, HOME_MARK } from './logScrub.ts'

const STREAM_KEY = 'abcd-efgh-ijkl-mnop-qrst'
const ACCESS = 'ya29.made-up-access-token-0001'
const REFRESH = '1//made-up-refresh-token-0001'
const CLIENT_SECRET = 'GOCSPX-made-up-client-secret-01'
const TWITCH_TOKEN = 'twitchmadeuptoken0000000000001'
const CLAUDE_KEY = 'sk-ant-made-up-key-000000000001'
const HOME = 'C:\\Users\\somebody'

// The scrubber as the app gives it: the secrets it holds, and the user folder.
const held = { secrets: [CLIENT_SECRET, TWITCH_TOKEN, CLAUDE_KEY], homes: [HOME] }
const scrub = (text: string): string => scrubLine(text, held)
// One that knows nothing, to show what the field names catch on their own.
const blind = (text: string): string => text

const everySecret = [STREAM_KEY, ACCESS, REFRESH, CLIENT_SECRET, TWITCH_TOKEN, CLAUDE_KEY, 'made-up-sign-in-code-0001', 'somebody']
function assertNoSecret(record: unknown): void {
  const text = JSON.stringify(record)
  for (const secret of everySecret) assert.ok(!text.includes(secret), `the record holds ${secret}`)
}

test('the stream key in YouTube\'s answer goes by its field name', () => {
  const answer = {
    kind: 'youtube#liveStreamListResponse',
    items: [{
      id: 'stream-id-1',
      snippet: { title: 'Default ingestion' },
      cdn: {
        ingestionType: 'rtmp',
        ingestionInfo: {
          streamName: STREAM_KEY,
          ingestionAddress: 'rtmp://a.rtmp.youtube.com/live2',
          backupIngestionAddress: 'rtmp://b.rtmp.youtube.com/live2?backup=1',
        },
      },
    }],
  }
  // The field name alone is enough, also for a key of a shape nobody knows.
  const odd = cleanForApiLog({ cdn: { ingestionInfo: { streamName: 'a key of no known shape' } } }, blind) as any
  assert.equal(odd.cdn.ingestionInfo.streamName, SECRET_MARK)
  const cleaned = cleanForApiLog(answer, blind) as any
  assert.equal(cleaned.items[0].cdn.ingestionInfo.streamName, SECRET_MARK)
  // What says which stream it is, stays.
  assert.equal(cleaned.items[0].id, 'stream-id-1')
  assert.equal(cleaned.items[0].cdn.ingestionInfo.ingestionAddress, 'rtmp://a.rtmp.youtube.com/live2')
  assertNoSecret(cleaned)
})

test('a sign-in request loses its code, its client secret, and its refresh token', () => {
  const exchange = new URLSearchParams({
    code: 'made-up-sign-in-code-0001',
    client_id: 'made-up-client-id.apps.example',
    client_secret: CLIENT_SECRET,
    redirect_uri: 'http://127.0.0.1:9876/callback',
    grant_type: 'authorization_code',
  })
  const sent = describeRequestBody(exchange, 'application/x-www-form-urlencoded', blind) as any
  assert.equal(sent.code, SECRET_MARK)
  assert.equal(sent.client_secret, SECRET_MARK)
  assert.equal(sent.grant_type, 'authorization_code')
  assert.equal(sent.client_id, 'made-up-client-id.apps.example')
  assertNoSecret(sent)

  const refresh = describeRequestBody(new URLSearchParams({ refresh_token: REFRESH, client_secret: CLIENT_SECRET, grant_type: 'refresh_token' }), 'application/x-www-form-urlencoded', blind) as any
  assert.equal(refresh.refresh_token, SECRET_MARK)
  assertNoSecret(refresh)

  // The same form, sent as text.
  const asText = describeRequestBody(exchange.toString(), 'application/x-www-form-urlencoded', blind) as any
  assert.equal(asText.code, SECRET_MARK)
  assertNoSecret(asText)
})

test('a sign-in answer loses its tokens and keeps the rest', () => {
  const answer = JSON.stringify({ access_token: ACCESS, refresh_token: REFRESH, id_token: 'made.up.id-token', expires_in: 3599, scope: 'https://www.googleapis.com/auth/youtube', token_type: 'Bearer' })
  const got = describeTextBody(answer, 'application/json; charset=utf-8', blind) as any
  assert.equal(got.access_token, SECRET_MARK)
  assert.equal(got.refresh_token, SECRET_MARK)
  assert.equal(got.id_token, SECRET_MARK)
  assert.equal(got.expires_in, 3599)
  assert.equal(got.token_type, 'Bearer')
  assertNoSecret(got)
  // Twitch's has the same names.
  const twitch = describeTextBody(JSON.stringify({ access_token: TWITCH_TOKEN, refresh_token: 'another-made-up-token', expires_in: 14000 }), 'application/json', blind) as any
  assert.equal(twitch.access_token, SECRET_MARK)
  assert.equal(twitch.refresh_token, SECRET_MARK)
})

test('the number of an error is not taken for a sign-in code', () => {
  const answer = JSON.stringify({ error: { code: 403, message: 'The request cannot be completed because you have exceeded your quota.', errors: [{ reason: 'quotaExceeded', domain: 'youtube.quota' }] } })
  const got = describeTextBody(answer, 'application/json', scrub) as any
  assert.equal(got.error.code, 403)
  assert.equal(got.error.errors[0].reason, 'quotaExceeded')
})

test('a secret that stands in ordinary text goes by value and by shape', () => {
  const answer = {
    error: { message: `Invalid credential ${CLIENT_SECRET} for token ${ACCESS}` },
    note: `saved under ${HOME}\\Videos\\clip.mp4`,
    echo: `Authorization: Bearer ${TWITCH_TOKEN}`,
    key: STREAM_KEY,
  }
  const got = cleanForApiLog(answer, scrub) as any
  assertNoSecret(got)
  assert.equal(got.note, `saved under ${HOME_MARK}\\Videos\\clip.mp4`)
  assert.equal(got.key, SECRET_MARK)
})

test('what the user wrote stays readable', () => {
  const body = JSON.stringify({ id: 'video-id-1', snippet: { title: 'Zelda, part 4: the code of the temple', description: 'Line one.\nLine two with a key moment at 1:02:03.', tags: ['zelda', 'botw'], categoryId: '20' } })
  const sent = describeRequestBody(body, 'application/json', scrub) as any
  assert.deepEqual(sent, JSON.parse(body))
})

test('bytes are noted by kind and size', () => {
  assert.equal(describeRequestBody(new Uint8Array(1234), 'image/png', scrub), '<image/png, 1234 bytes>')
  assert.equal(describeRequestBody(new ArrayBuffer(10), null, scrub), '<bytes, 10 bytes>')
  assert.equal(describeRequestBody(undefined, null, scrub), undefined)
  assert.equal(isTextType('image/jpeg'), false)
  assert.equal(isTextType('application/json; charset=UTF-8'), true)
  assert.equal(isTextType('application/vnd.github+json'), true)
  assert.equal(isTextType(null), true)
})

test('text that is no JSON is kept as scrubbed text', () => {
  assert.equal(describeTextBody('<html>Bad gateway</html>', 'text/html', scrub), '<html>Bad gateway</html>')
  // Called JSON by its type and not JSON: no throw, the text as it is.
  assert.equal(describeTextBody('upstream timed out', 'application/json', scrub), 'upstream timed out')
  assert.equal(describeTextBody('', 'application/json', scrub), undefined)
})

test('a body past the limit is cut and says so', () => {
  const long = 'x'.repeat(MAX_BODY_CHARS + 10)
  const got = describeTextBody(long, 'text/plain', scrub) as string
  assert.ok(got.endsWith(`[cut here: ${MAX_BODY_CHARS + 10} characters in all]`))
  assert.ok(got.length < long.length + 100)
})

test('of the answer\'s headers only the harmless few are kept', () => {
  const headers: [string, string][] = [
    ['content-type', 'application/json'],
    ['Request-Id', 'req_made_up_1'],
    ['retry-after', '12'],
    ['anthropic-ratelimit-requests-remaining', '49'],
    ['Ratelimit-Remaining', '799'],
    ['set-cookie', 'session=made-up'],
    ['authorization', `Bearer ${ACCESS}`],
  ]
  assert.deepEqual(keptHeaders(headers), {
    'request-id': 'req_made_up_1',
    'retry-after': '12',
    'anthropic-ratelimit-requests-remaining': '49',
    'ratelimit-remaining': '799',
  })
  assert.equal(keptHeaders([['content-type', 'text/plain']]), undefined)
})

test('a whole record: the facts first, nothing secret, empty fields left out', () => {
  const record = buildApiRecord({
    service: 'youtube',
    method: 'GET',
    url: 'https://www.googleapis.com/youtube/v3/liveStreams?part=id%2Ccdn&mine=true',
    sent: '2026-12-28T17:00:00-06:00',
    ms: 212,
    status: 200,
    responseType: 'application/json; charset=UTF-8',
    responseText: JSON.stringify({ items: [{ id: 's1', cdn: { ingestionInfo: { streamName: STREAM_KEY } } }] }),
    responseHeaders: [['content-type', 'application/json']],
  }, scrub)
  assert.deepEqual(Object.keys(record), ['kind', 'service', 'method', 'url', 'sent', 'ms', 'status', 'response'])
  assert.equal(record.kind, 'API call')
  assertNoSecret(record)

  // A call that got no answer.
  const failed = buildApiRecord({ service: 'claude', method: 'POST', url: 'https://api.anthropic.com/v1/messages', sent: '2026-12-28T17:00:01-06:00', ms: 30, requestType: 'application/json', requestBody: '{"model":"m","messages":[]}', error: `fetch failed (ENOTFOUND) with key ${CLAUDE_KEY}` }, scrub)
  assert.deepEqual(Object.keys(failed), ['kind', 'service', 'method', 'url', 'sent', 'ms', 'error', 'request'])
  assertNoSecret(failed)

  // A key in an address goes too.
  const keyed = buildApiRecord({ service: 'youtube', method: 'GET', url: 'https://www.googleapis.com/youtube/v3/videos?part=id&key=made-up-api-key-0001', sent: 'x', ms: 1 }, scrub)
  assert.equal(keyed.url, `https://www.googleapis.com/youtube/v3/videos?part=id&key=${SECRET_MARK}`)
})

// The list of services (`API_SERVICES`): a call goes out under a service's
// name only to that service's own hosts.

test('every address the app calls today belongs to its service', () => {
  const calls: [string, string][] = [
    ['youtube', 'https://www.googleapis.com/youtube/v3/channels?part=id&mine=true'],
    ['youtube', 'https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=video-id-1&uploadType=media'],
    ['youtube', 'https://oauth2.googleapis.com/token'],
    ['twitch', 'https://api.twitch.tv/helix/channels?broadcaster_id=1'],
    ['twitch', 'https://id.twitch.tv/oauth2/token'],
    ['claude', 'https://api.anthropic.com/v1/messages'],
    ['claude', 'https://api.anthropic.com/v1/models?limit=1000'],
    ['github', 'https://api.github.com/repos/some-owner/some-repo/releases/latest'],
  ]
  for (const [service, url] of calls) assert.equal(isServiceHost(service, url), true, `${service}: ${url}`)
})

test('a service\'s name does not carry a call to another host', () => {
  // A service the app does not know, sent under a name it does know.
  assert.equal(isServiceHost('claude', 'https://api.another-ai.example/v1/chat'), false)
  assert.equal(isServiceHost('twitch', 'https://api.another-platform.example/v1/streams'), false)
  // One known service under the name of another.
  assert.equal(isServiceHost('twitch', 'https://www.googleapis.com/youtube/v3/videos'), false)
  // A host that only looks like the right one.
  assert.equal(isServiceHost('twitch', 'https://api.twitch.tv.example.com/helix/streams'), false)
  assert.equal(isServiceHost('twitch', 'https://example.com/api.twitch.tv/helix'), false)
  assert.equal(isServiceHost('twitch', 'https://api.twitch.tv@example.com/helix'), false)
  assert.equal(isServiceHost('youtube', 'https://googleapis.com/youtube/v3/videos'), false)
  // The host is compared without regard to case, as hosts are.
  assert.equal(isServiceHost('github', 'https://API.GitHub.com/repos/a/b/releases/latest'), true)
  // A name that is not on the list, and an address that is none.
  assert.equal(isServiceHost('another-ai', 'https://api.anthropic.com/v1/messages'), false)
  assert.equal(isServiceHost('toString', 'https://api.anthropic.com/v1/messages'), false)
  assert.equal(isServiceHost('claude', 'not an address'), false)
})

test('every service names its hosts, and its credential fields are replaced', () => {
  const entries = Object.entries(API_SERVICES) as [string, ApiServiceRules][]
  for (const [name, rules] of entries) {
    assert.ok(rules.label.length > 0, `${name} has no label`)
    assert.ok(rules.hosts.length > 0, `${name} names no host`)
    for (const host of rules.hosts) assert.match(host, /^[a-z0-9.-]+$/, `${name}: a host is a bare name in lower case, not ${host}`)
    // A field one service names is replaced wherever it stands.
    for (const field of rules.secretFields) {
      const cleaned = cleanForApiLog({ outer: { [field]: 'a value of no known shape' } }, blind) as any
      assert.equal(cleaned.outer[field], SECRET_MARK, `${name}: ${field} is not replaced`)
    }
  }
  // No host stands under two names: a record then says which service it was.
  const hosts = entries.flatMap(([, rules]) => rules.hosts)
  assert.equal(new Set(hosts).size, hosts.length)
})

test('the services are named as a sentence lists them', () => {
  assert.equal(nameList(['A'], 'and'), 'A')
  assert.equal(nameList(['A', 'B'], 'and'), 'A and B')
  assert.equal(nameList(['A', 'B', 'C'], 'and'), 'A, B, and C')
  assert.equal(nameList(['A', 'B', 'C', 'D'], 'or'), 'A, B, C, or D')
  // The log file's opening lines and the Logs text in Settings say this.
  const labels = Object.values(API_SERVICES).map(rules => rules.label)
  assert.equal(apiServiceNames('and'), nameList(labels, 'and'))
  for (const label of labels) assert.ok(apiServiceNames('or').includes(label))
})

// Traffic that is no API call (INTG-3): facts only.

test('an address is kept without its query and its fragment', () => {
  assert.equal(addressWithoutQuery('https://i.ytimg.com/vi/video-id-1/mqdefault.jpg'), 'https://i.ytimg.com/vi/video-id-1/mqdefault.jpg')
  // A private video's thumbnail address is signed: the signature is the query.
  assert.equal(addressWithoutQuery('https://i9.ytimg.com/vi/video-id-1/mqdefault.jpg?sqp=made-up&rs=made-up-signature-0001'), 'https://i9.ytimg.com/vi/video-id-1/mqdefault.jpg?[not recorded]')
  assert.equal(addressWithoutQuery('https://example.com/favicon.ico#part'), 'https://example.com/favicon.ico')
  assert.equal(addressWithoutQuery('https://user:made-up-password@example.com/a?b=1'), 'https://example.com/a?[not recorded]')
  assert.equal(addressWithoutQuery('https://example.com/?'), 'https://example.com/')
  assert.equal(addressWithoutQuery('no address'), '[an address that could not be read]')
})

test('a plain request is a line of facts: no content, no query, nothing empty', () => {
  const check = buildPlainRecord({ kind: 'internet check', method: 'GET', url: 'https://cloudflare.com/cdn-cgi/trace', sent: '2026-12-29T16:00:00-06:00', ms: 41, status: 200, type: 'text/plain; charset=UTF-8', bytes: 277 }, scrub)
  assert.deepEqual(check, { kind: 'internet check', method: 'GET', url: 'https://cloudflare.com/cdn-cgi/trace', sent: '2026-12-29T16:00:00-06:00', ms: 41, status: 200, type: 'text/plain', bytes: 277 })

  const image = buildPlainRecord({ kind: 'window load', method: 'GET', url: 'https://i9.ytimg.com/vi/video-id-1/mqdefault.jpg?rs=made-up-signature-0001', sent: 'x', ms: 12, status: 200, resource: 'image', type: 'image/jpeg', bytes: null }, scrub)
  assert.deepEqual(image, { kind: 'window load', method: 'GET', url: 'https://i9.ytimg.com/vi/video-id-1/mqdefault.jpg?[not recorded]', sent: 'x', ms: 12, status: 200, resource: 'image', type: 'image/jpeg' })
  assert.ok(!JSON.stringify(image).includes('made-up-signature-0001'))

  const failed = buildPlainRecord({ kind: 'favicon', method: 'GET', url: 'https://example.invalid/favicon.ico', sent: 'x', ms: 3, error: 'net::ERR_NAME_NOT_RESOLVED' }, scrub)
  assert.deepEqual(failed, { kind: 'favicon', method: 'GET', url: 'https://example.invalid/favicon.ico', sent: 'x', ms: 3, error: 'net::ERR_NAME_NOT_RESOLVED' })
})

test('a secret in the path or the error of a plain request is scrubbed', () => {
  const record = buildPlainRecord({ kind: 'app load', method: 'GET', url: `https://example.com/${CLAUDE_KEY}/file`, sent: 'x', ms: 1, error: `failed with ${CLIENT_SECRET} in ${HOME}\\file` }, scrub)
  assertNoSecret(record)
  assert.ok(String(record.error).includes(HOME_MARK))
})

test('a stream the relay forwards: where to, when, and never the key', () => {
  const start = buildRelayStreamRecord({ event: 'start', server: 'rtmp://a.rtmp.youtube.com/live2', stream: 3 }, scrub)
  assert.deepEqual(start, { kind: 'relay stream', event: 'start', to: `rtmp://a.rtmp.youtube.com/live2/${SECRET_MARK}`, stream: 3 })
  const end = buildRelayStreamRecord({ event: 'end', server: 'rtmp://a.rtmp.youtube.com/live2', stream: 3, seconds: 3723.6, megabytes: 3349.26, ffmpegExit: 0 }, scrub)
  assert.deepEqual(end, { kind: 'relay stream', event: 'end', to: `rtmp://a.rtmp.youtube.com/live2/${SECRET_MARK}`, stream: 3, seconds: 3724, megabytes: 3349.3, ffmpegExit: 0 })
  // A caller that hands the key over by mistake: it goes all the same.
  const wrong = buildRelayStreamRecord({ event: 'start', server: `rtmp://a.rtmp.youtube.com/live2/${STREAM_KEY}`, stream: 1 }, scrub)
  assertNoSecret(wrong)
})
