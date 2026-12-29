// What the relay log keeps of ffmpeg's own output (INTG-3).
//
// The relay's ffmpeg prints to its error stream in pieces that end anywhere:
// a line can arrive in two pieces, and a piece can hold several lines. A
// line is scrubbed as a whole (a stream key cut in two would pass), so the
// pieces are put back together into lines here first.
//
// While a stream runs, ffmpeg prints its progress about twice a second, and
// ends each of those lines with a carriage return so that a terminal writes
// the next one over it. The log keeps one of them a minute.
//
// Pure: no Electron, no Node.

/** More than this of a line with no end in sight is cut off as a line. */
const MAX_PENDING = 4000

/** Adds a piece of output to what was left over and gives back the whole
 *  lines in it. What follows the last line end waits for the next piece. */
export function takeLines(pending: string, piece: string): { lines: string[]; pending: string } {
  const parts = (pending + piece).split(/\r\n|\n|\r/)
  let rest = parts.pop() ?? ''
  const lines = parts.map(line => line.trimEnd()).filter(line => line.trim() !== '')
  if (rest.length > MAX_PENDING) {
    lines.push(rest)
    rest = ''
  }
  return { lines, pending: rest }
}

/** A progress line of ffmpeg, as it prints one while it forwards a stream:
 *  `frame= 123 fps= 30 q=-1.0 size= 1024kB time=00:00:04.10 bitrate=...`
 *  or, for sound alone, `size= 1024kB time=...`. */
export function isProgressLine(line: string): boolean {
  return /^(frame=|size=)\s*\S/.test(line.trimStart()) && /\btime=/.test(line)
}

/** What ffmpeg says it has written so far, in megabytes, from a progress
 *  line. Null when the line names no size. */
export function megabytesWritten(line: string): number | null {
  const m = /\bsize=\s*(\d+)\s*(kB|KiB)\b/i.exec(line)
  return m ? Number(m[1]) / 1024 : null
}

/** A line of ffmpeg as the relay log keeps it. One line is rewritten: where
 *  a sender carries another stream key, ffmpeg prints that key and the one
 *  it expected. The expected one is the relay's own, and the other is often
 *  the same key with one character mistyped, so neither is kept. */
export function ffmpegLineForLog(line: string): string {
  if (/Unexpected stream /.test(line)) {
    return line.replace(/Unexpected stream .*$/, 'Unexpected stream: the sender carried another stream key (keys not recorded)')
  }
  return line
}
