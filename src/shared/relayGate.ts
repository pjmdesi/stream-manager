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

/** Whether a text can be the key of a relay that is open to the network:
 *  at least ten characters of lowercase letters, digits, and hyphens. That
 *  takes a key of three words as `relayKey` makes them, and one of the
 *  first format too (five groups of four letters and digits, 2026-12-29),
 *  so a relay set up with such a key goes on working. The short word of a
 *  relay on this PC does not count, nor a key edited by hand into something
 *  with a slash or a space in it, and the relay then stays on this PC. */
export function isRelayKey(text: string): boolean {
  return text.length >= 10 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(text)
}
