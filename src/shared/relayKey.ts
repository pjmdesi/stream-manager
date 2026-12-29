/** A new stream key for a Stream Relay that is open to the network
 *  (INTG-1): three random words joined by hyphens.
 *
 *  Words, because the key is read off one screen and typed into another
 *  device: the first format was twenty random letters and digits, and at the
 *  first real test an "l" was read as a "1".
 *
 *  Three, because the key only has to beat guessing. A guess is a sender
 *  that connects, and the relay stops and restarts its listener after every
 *  sender it refuses, so about one key a second can be tried. Three words
 *  of 7,772 are about 470 billion keys. A longer key would add nothing
 *  against someone who reads the network: RTMP is not encrypted, so they see
 *  the key whatever its length.
 *
 *  Pure: no Electron, no Node. */

import { RELAY_WORDS } from './relayWords'

export const RELAY_KEY_WORDS = 3

/** Three words of the list, each picked with the same chance.
 *
 *  `randomBytes` gives that many random bytes (the page's
 *  `crypto.getRandomValues`). Two bytes make one pick, and a pair that would
 *  favor the first words of the list over the last is thrown away. */
export function makeRelayKey(randomBytes: (count: number) => Uint8Array, words: readonly string[] = RELAY_WORDS): string {
  const limit = 65536 - (65536 % words.length)
  const picked: string[] = []
  while (picked.length < RELAY_KEY_WORDS) {
    const bytes = randomBytes(2 * RELAY_KEY_WORDS)
    for (let i = 0; i + 1 < bytes.length && picked.length < RELAY_KEY_WORDS; i += 2) {
      const value = bytes[i] * 256 + bytes[i + 1]
      if (value < limit) picked.push(words[value % words.length])
    }
  }
  return picked.join('-')
}
