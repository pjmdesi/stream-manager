import { appendLogLines, localIsoTime } from '../appLogs'
import { scrubForLog } from '../appConsole'

// The relay log (INTG-3): `logs/sm-relay.log`, what the Stream Relay did.
//
// A stream that goes wrong leaves little behind: the relay showed its state
// on screen and printed three lines in all, so the stages of a run, what
// YouTube refused, and how ffmpeg ended were written down nowhere (LIVE-4).
// This log holds them, a line per event, from three voices:
//
// - `relay`: the relay manager. Switched on and off, its ffmpeg starting and
//   ending, a stream arriving and ending, a sender it refused.
// - `youtube`: the orchestrator. Each stage of a broadcast (binding, going
//   live, completing) and what YouTube refused on the way. The full request
//   and answer of each call are in the network log.
// - `ffmpeg`: what ffmpeg printed, whole lines, with one progress line a
//   minute (`shared/relayLogLines`).
//
// It is a log of lines like the app log, kept by size, and a file of its
// own because the relay will grow more to say.
//
// No stream key in it: every line goes through the scrubber of the app log
// (`scrubForLog`), which knows the keys the app holds and the shape of a
// stream address, and the one line of ffmpeg that prints two keys side by
// side is rewritten before it comes here.

const LOG_NAME = 'sm-relay'
const MAX_FILE_BYTES = 1024 * 1024
const HEADER = [
  'Stream Manager relay log (https://stream-manager.app)',
  'What the Stream Relay did, one line per event: the time (local, with its',
  'UTC offset), who says it, and the text. "relay" is the relay itself: it',
  'was switched on or off, its ffmpeg started or ended, a stream arrived or',
  'ended, a sender was refused. "youtube" is each step it asked of YouTube',
  'for the broadcast and what YouTube refused; the full requests are in',
  'sm-network.log. "ffmpeg" is what ffmpeg printed, with one progress line a',
  'minute. Stream keys are taken out before a line is written. At about 1 MB',
  'this file becomes sm-relay.previous.log, in place of the one before it,',
  'and a new one begins.',
]

export type RelayLogVoice = 'relay' | 'youtube' | 'ffmpeg'

// An ffmpeg that repeats a warning can print thousands of lines a minute.
const FFMPEG_LINES_A_MINUTE = 120
let minute = 0
let ffmpegLines = 0
let notKept = 0

function write(voice: RelayLogVoice, text: string): void {
  const stamp = localIsoTime()
  const body = text
    .split(/\r?\n/)
    .filter(line => line.trim() !== '')
    .map(line => `${stamp}  ${voice.padEnd(7)}  ${scrubForLog(line.trimEnd())}\n`)
    .join('')
  if (body) appendLogLines(LOG_NAME, body, { header: HEADER, maxBytes: MAX_FILE_BYTES })
}

/** Adds a line to the relay log. Never throws: the log must not take down
 *  the stream it describes. */
export function relayLog(voice: RelayLogVoice, text: string): void {
  try {
    if (voice === 'ffmpeg') {
      const now = Math.floor(Date.now() / 60_000)
      if (now !== minute) {
        if (notKept > 0) write('ffmpeg', `(${notKept} more lines in that minute were not kept)`)
        minute = now
        ffmpegLines = 0
        notKept = 0
      }
      if (ffmpegLines >= FFMPEG_LINES_A_MINUTE) { notKept++; return }
      ffmpegLines++
    }
    write(voice, text)
  } catch (err) {
    console.warn('[relay log] a line could not be written:', err instanceof Error ? err.message : String(err))
  }
}
