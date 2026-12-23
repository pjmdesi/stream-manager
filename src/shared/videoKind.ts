// What kind a video is that the app did not make itself (STR-63).
//
// A stream's folder holds the stream's recording, and often other videos
// too: renders, a file somebody sent, an intro. Until 2026-12-23 every
// landscape or square one of them counted as a recording, and Archive takes
// every recording: it re-encodes the file and deletes the original. So the
// kind is more than a label, and this file is the one place that decides it.
//
// A video the app did not make is a recording (`full`) when one of these
// holds, and a plain video (`video`) otherwise:
// - its video track carries OBS's handler name. OBS writes it into an mp4
//   (read on real files: OBS 33's hybrid mp4 has it, and an archive made
//   from such a file keeps it). A recording that OBS wrote to mkv has none.
// - the app archived it: the file carries the archive stamp.
// - its name holds a recording timestamp (`2026-10-15 18-25-17`), anywhere
//   in it, which is how OBS and other recorders name their files. This is
//   what an mkv recording is known by.
//
// Clips, shorts and combined videos are the app's own and are told apart
// elsewhere (by the record of the export, or the stamp in the file). A
// portrait video counts as a short.
//
// The first two signs are inside the file. An offloaded file cannot be read
// without downloading it, which the app never does on its own, so such a
// file is judged by its name (and by what an earlier read left in its
// entry). Found to be a plain video that way, it is a guess: reading the
// file later may still find OBS's mark. The entry says how its kind came
// about (`kindFrom`), and the user can set the kind by hand, which no later
// scan takes back.

import { recordingStart } from './streamKey'

/** The kinds of video. `full` is a recording; the name is from before
 *  there was a plain video and is kept, since it is in every library's
 *  `_meta.json`. */
export type VideoCategory = 'full' | 'short' | 'clip' | 'combined' | 'video'

/** The two kinds a video can have that the app did not make. */
export type LooseKind = 'full' | 'video'

/** How an entry's kind came about:
 *  - `rule`: by the rule above, with everything that can change the answer.
 *  - `guess`: a plain video by its name alone, its file not read yet.
 *  - `hand`: set by the user.
 *  An entry without one was judged before the rule existed. */
export type KindFrom = 'rule' | 'guess' | 'hand'

/** The handler name OBS gives the video track of an mp4. */
export const OBS_VIDEO_HANDLER = 'OBS Video Handler'

/** What is known about a video when its kind is decided. */
export interface KindEvidence {
  /** The file's name (a path works too). */
  name: string
  /** The handler name of its video track, when the file was read. */
  handlerName?: string
  /** Whether it carries the app's archive stamp, when that is known. */
  archived?: boolean
}

/** Whether a name holds a recording timestamp. */
export const hasRecordingName = (name: string): boolean => recordingStart(name) !== null

const isObsHandler = (name: string | undefined): boolean => name?.trim().toLowerCase() === OBS_VIDEO_HANDLER.toLowerCase()

/** The kind of a video the app did not make, from what is known of it. */
export function looseKind(evidence: KindEvidence): LooseKind {
  if (evidence.archived === true || isObsHandler(evidence.handlerName)) return 'full'
  return hasRecordingName(evidence.name) ? 'full' : 'video'
}

/** The kind of such a video and how it came about. `read` says whether the
 *  file itself was read: without that, a plain video is a guess. */
export function judgeLoose(evidence: KindEvidence, read: boolean): { category: LooseKind; kindFrom: KindFrom } {
  const category = looseKind(evidence)
  return { category, kindFrom: category === 'video' && !read ? 'guess' : 'rule' }
}

const isLoose = (category: string | undefined): category is LooseKind => category === 'full' || category === 'video'

/** Whether an entry's kind has to be decided again: it was judged before
 *  the rule existed, or it is a guess and its file is on this PC now. A
 *  kind set by hand is never decided again. */
export function kindNeedsCheck(entry: { category?: string; kindFrom?: string }, onDisk: boolean): boolean {
  if (!isLoose(entry.category)) return false
  if (entry.kindFrom === 'hand' || entry.kindFrom === 'rule') return false
  if (entry.kindFrom === 'guess') return onDisk
  return true
}

/** Whether a kind set by hand stands for this entry. */
export const isKindByHand = (entry: { category?: string; kindFrom?: string } | undefined): entry is { category: LooseKind; kindFrom: 'hand' } =>
  entry?.kindFrom === 'hand' && isLoose(entry.category)

/** Whether Archive may take a video: a combined video, or a recording
 *  whose kind was decided by the rule or by hand. A recording from before
 *  the rule waits for its check, so that a render that still counts as
 *  one is not re-encoded in the meantime. */
export function isArchivable(entry: { category?: string; kindFrom?: string } | undefined): boolean {
  if (!entry) return false
  if (entry.category === 'combined') return true
  return entry.category === 'full' && entry.kindFrom !== undefined
}

/** Whether a recording still waits for its check (see `isArchivable`). */
export const awaitsKindCheck = (entry: { category?: string; kindFrom?: string } | undefined): boolean =>
  entry?.category === 'full' && entry.kindFrom === undefined
