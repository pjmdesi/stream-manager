/** Who may send a stream into the Stream Relay (INTG-1).
 *
 *  The relay is ffmpeg listening for one RTMP sender. By default it listens
 *  on this PC only. A user whose streaming software runs on a second PC can
 *  open it to the network, and then the stream key is what keeps other
 *  devices out.
 *
 *  ffmpeg does not check that key. A sender that names another app or
 *  another key gets a warning line in ffmpeg's output and is taken all the
 *  same (tested 2026-12-29). So the relay reads those lines itself and stops
 *  ffmpeg on them. They come during the sender's first exchange, well before
 *  ffmpeg has read enough of the stream to connect to YouTube: in the same
 *  test, the first connection out came about 0.9 seconds after the warning,
 *  and with the stop on the warning nothing went out in eight runs of eight.
 *
 *  Pure: no Electron, no Node. */

/** Every interface of the PC, for a sender on another device. */
export const NETWORK_LISTEN_HOST = '0.0.0.0'
/** This PC only. The Integrations page shows it as `localhost`. */
export const LOCAL_LISTEN_HOST = '127.0.0.1'
/** The key of a relay that takes a stream from this PC only. It is the same
 *  for everyone and keeps nobody out: nothing off this PC reaches the port. */
export const LOCAL_RELAY_KEY = 'live'

/** The two lines ffmpeg's listener prints for a sender it should not have
 *  taken: one for another app name than `sm`, one for another stream key. */
const WRONG_SENDER = /App field don't match up: |Unexpected stream /

/** Whether what ffmpeg has printed so far says that the sender did not
 *  carry the relay's app name and stream key. The caller hands over the
 *  output gathered since ffmpeg began, not one chunk of it: a line can
 *  arrive in two pieces. */
export function sentWithWrongKey(outputSoFar: string): boolean {
  return WRONG_SENDER.test(outputSoFar)
}

export interface RelayListen {
  /** The address ffmpeg listens on. */
  host: string
  /** The stream key a sender has to carry. */
  key: string
  /** Whether a sender without that key is refused. */
  requireKey: boolean
}

/** Where the relay listens and what it asks of a sender, from the settings.
 *  The network is open only with the switch on AND a key to ask for: with
 *  no key there would be nothing to refuse by, so it stays on this PC. */
export function relayListen(settings: { allowNetwork?: boolean; networkKey?: string; localKey?: string }): RelayListen {
  const networkKey = (settings.networkKey ?? '').trim()
  if (settings.allowNetwork && isRelayKey(networkKey)) {
    return { host: NETWORK_LISTEN_HOST, key: networkKey, requireKey: true }
  }
  return { host: LOCAL_LISTEN_HOST, key: (settings.localKey ?? '').trim() || LOCAL_RELAY_KEY, requireKey: false }
}

const KEY_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'
const KEY_GROUPS = 5
const KEY_GROUP_LENGTH = 4
const KEY_SHAPE = /^[a-z0-9]{4}(-[a-z0-9]{4}){4}$/

/** Whether a text is a key as `makeRelayKey` makes them. A key edited by
 *  hand into something short or with a slash in it does not count, and the
 *  relay then stays on this PC. */
export function isRelayKey(text: string): boolean {
  return KEY_SHAPE.test(text)
}

/** A new stream key for a relay that is open to the network: five groups of
 *  four letters and digits (about 100 bits). The shape is the one of a
 *  YouTube stream key on purpose: the log scrubber takes that shape out of
 *  every line, also where it does not know the value.
 *
 *  `randomBytes` gives that many random bytes (the page's
 *  `crypto.getRandomValues`). A byte that would favor some characters over
 *  others is thrown away. */
export function makeRelayKey(randomBytes: (count: number) => Uint8Array): string {
  const wanted = KEY_GROUPS * KEY_GROUP_LENGTH
  const limit = 256 - (256 % KEY_ALPHABET.length)
  let chars = ''
  while (chars.length < wanted) {
    for (const byte of randomBytes(wanted)) {
      if (byte < limit && chars.length < wanted) chars += KEY_ALPHABET[byte % KEY_ALPHABET.length]
    }
  }
  const groups: string[] = []
  for (let i = 0; i < wanted; i += KEY_GROUP_LENGTH) groups.push(chars.slice(i, i + KEY_GROUP_LENGTH))
  return groups.join('-')
}
