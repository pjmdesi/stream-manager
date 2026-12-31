// The question before quitting (APP-107). A quit ends everything the app is
// doing, so the app asks first whenever that would cut something off: the
// main process gathers what is going on (`QuitBlockers`), and where anything
// holds the quit, the page shows the question this file words.
//
// A new kind of work that a quit would cut off gets a field here, its lines
// in `quitQuestion`, and its count where the window's close is handled
// (src/main/index.ts). Work that runs ffmpeg is also listed by its purpose in
// src/main/services/ffmpegChildren.ts, where each purpose has to say how this
// question covers it.

export interface QuitBlockers {
  /** Conversions a quit would strand: running, downloading their input,
   *  replacing a file, or paused. */
  running: number
  /** Conversions waiting in the queue. They are named beside the running
   *  ones and do not hold a quit by themselves. */
  queued: number
  /** Files an auto-rule is moving or copying. */
  fileOps: number
  /** The Settings page holds changes that were not saved. */
  settingsDirty: boolean
  /** The Stream Relay is carrying a stream to YouTube. */
  relayStreaming: boolean
  /** A combine is running, or paused. */
  combining: boolean
  /** Files asked from the cloud that are not there yet: waiting or on
   *  their way. */
  cloudDownloads: number
  /** Files to offload to the cloud that are not offloaded yet. */
  cloudOffloads: number
}

export const NO_QUIT_BLOCKERS: QuitBlockers = {
  running: 0,
  queued: 0,
  fileOps: 0,
  settingsDirty: false,
  relayStreaming: false,
  combining: false,
  cloudDownloads: 0,
  cloudOffloads: 0,
}

/** Whether a quit has to ask first. */
export function holdsQuit(b: QuitBlockers): boolean {
  return b.relayStreaming || b.running > 0 || b.combining || b.fileOps > 0 || b.cloudDownloads > 0 || b.cloudOffloads > 0 || b.settingsDirty
}

export interface QuitQuestion {
  title: string
  /** What is going on, one part for each kind of work: a line that says
   *  it, and under it what quitting now does to it. */
  parts: { what: string; detail: string }[]
}

const isAre = (n: number): string => (n === 1 ? ' is' : 's are')

/** The dialog's words for what holds a quit. The title names the first of
 *  them, in the order of how much a quit would cost. */
export function quitQuestion(b: QuitBlockers): QuitQuestion {
  const titles: [boolean, string][] = [
    [b.relayStreaming, 'A stream is live'],
    [b.running > 0, 'Conversions in progress'],
    [b.combining, 'Combine in progress'],
    [b.fileOps > 0, 'File operations in progress'],
    [b.cloudDownloads > 0 || b.cloudOffloads > 0, 'Cloud transfers in progress'],
    [b.settingsDirty, 'Unsaved settings'],
  ]
  const parts: QuitQuestion['parts'] = []
  if (b.relayStreaming) parts.push({
    what: 'A stream is going to YouTube through the Stream Relay.',
    detail: 'Quitting now ends the stream.',
  })
  if (b.running > 0) parts.push({
    what: `${b.running} conversion${isAre(b.running)} still running${b.queued > 0 ? ` (and ${b.queued} queued)` : ''}.`,
    detail: 'Quitting now stops all conversions and their encoding progress will be lost. Regular conversions will be waiting in the Converter next launch. You can start them manually. Archive batches and clip exports are not restored. A partially-converted file is cleaned up and its original stays in place.',
  })
  if (b.combining) parts.push({
    what: 'A combine is still running.',
    detail: 'The combine is stopped and has to be started again.',
  })
  // What a quit does to a file an auto-rule is moving or copying
  // (`abortAllInFlight` in src/main/services/fileWatcher.ts): the copy is
  // stopped and removed, and a move deletes the original only after a
  // copy that was checked.
  if (b.fileOps > 0) parts.push({
    what: `${b.fileOps} auto-rule file operation${isAre(b.fileOps)} still moving or copying files.`,
    detail: 'A file that is being moved or copied stays where it was, and its unfinished copy is removed.',
  })
  if (b.cloudDownloads > 0 || b.cloudOffloads > 0) {
    const kinds = [
      b.cloudDownloads > 0 ? `${b.cloudDownloads} cloud download${b.cloudDownloads === 1 ? '' : 's'}` : '',
      b.cloudOffloads > 0 ? `${b.cloudOffloads} cloud offload${b.cloudOffloads === 1 ? '' : 's'}` : '',
    ].filter(Boolean)
    parts.push({
      what: `${kinds.join(' and ')} ${b.cloudDownloads + b.cloudOffloads === 1 ? 'is' : 'are'} not finished.`,
      detail: 'Cloud files that have not started are left as they are, and a transfer that is already running may still finish on its own.',
    })
  }
  if (b.settingsDirty) parts.push({
    what: 'The Settings page has unsaved changes.',
    detail: 'Unsaved Settings changes will be discarded.',
  })
  return { title: titles.find(([applies]) => applies)?.[1] ?? '', parts }
}
