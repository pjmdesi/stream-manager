import { ipcMain, BrowserWindow, app } from 'electron'
import fs from 'fs'
import path from 'path'
import os from 'os'
import { v4 as uuidv4 } from 'uuid'
import { getStore, getConfig, getStreamsDir, getStreamMode } from './store'
import { readAllMeta, writeAllMeta } from './streams'
import { streamKeyOfFile } from '../../shared/streamKey'
import { archiveFinalPath } from '../../shared/conversionHistory'
import { HYDRATE_CONCURRENCY } from '../services/cfapi'
import { registerInFlightWritePredicate } from '../services/inFlightWrites'
import { expectSelfWrite } from '../services/selfWrites'
import { broadcast } from '../services/broadcast'
import { tempOutputPath, muxerForPath, verifyFinishedOutput, commitOutput } from '../services/mediaOutput'
import { requestOrphanSweep, type ChildOwner } from '../services/ffmpegChildren'
import {
  openJobLog, dropJobLog, startJobLog, endJobLog, noteDownloadStart, noteDownloadEnd,
  noteJobPaused, noteJobResumed, noteJobProgress, initConversionLog, noteKeptOutput, readConversionHistory,
  type JobLogFields, type JobLogProbe,
} from '../services/conversionLog'
import type { VideoInfo } from '../services/ffmpegService'

/** Where ffmpeg actually writes a job's output: `<outputFile>.tmp`, invisible
 *  to sync clients until the finished file is verified and renamed into
 *  place (services/mediaOutput). `job.outputFile` stays the name the UI
 *  shows and the file ends up under. */
function writePathOf(job: Pick<ConversionJob, 'outputFile'>): string {
  return tempOutputPath(job.outputFile)
}

/** `-f <muxer>` for a `.tmp` output when the preset does not set one. */
function withExplicitMuxer(args: string, finalPath: string): string {
  if (/(?:^|\s)-f\s/.test(args)) return args
  const muxer = muxerForPath(finalPath)
  return muxer ? `${args} -f ${muxer}` : args
}

/** Form state for the simplified custom-preset editor. Stored on the preset so
 *  the user can re-open and edit it in form mode later, and so exports preserve
 *  enough metadata for a recipient to do the same. Absent for raw-text presets
 *  (and HandBrake-imported presets) — those open in Advanced mode only. */
export interface CustomPresetForm {
  container: 'mp4' | 'mkv' | 'mov' | 'webm'
  video: {
    codec: 'h264' | 'h265' | 'av1' | 'copy'
    /** Only meaningful when codec !== 'copy'. */
    encoder: 'cpu' | 'nvenc' | 'qsv' | 'amf'
    /** 0 (fastest, lower quality) → 100 (slowest, highest quality). Combined
     *  with the codec/encoder choice this controls both the CRF/CQ value AND
     *  the speed preset — they're tied together because a slower preset always
     *  produces better quality at the same numeric CRF. */
    quality: number
  }
  audio: {
    codec: 'aac' | 'mp3' | 'opus' | 'copy' | 'none'
    /** kbps. Ignored when codec is 'copy' or 'none'. */
    bitrate: number
    channels: 'original' | 'stereo' | 'mono'
    /** When true, every audio track in the input is preserved (re-encoded
     *  with the same codec/bitrate, or copied if codec='copy'). When false
     *  (default), ffmpeg's default behavior applies: only the first audio
     *  stream is included. Most useful for OBS multi-track recordings. */
    keepAllTracks?: boolean
  }
}

export interface ConversionPreset {
  id: string
  name: string
  description?: string
  ffmpegArgs: string
  outputExtension: string
  isBuiltin: boolean
  /** Where this preset came from. 'imported' = HandBrake JSON; 'custom' =
   *  built in the simplified editor. Only set for non-builtin presets. */
  source?: 'imported' | 'custom'
  /** Snapshot of the form state when the preset was authored in the simplified
   *  editor. Lets the user re-open and edit in form mode. Absent when the
   *  preset was authored in Advanced (raw-args) mode or imported from HandBrake. */
  customForm?: CustomPresetForm
}

/** Hook fired by the converter once every job in a group has succeeded. The
 *  main process owns this so it survives renderer reloads and isn't subject to
 *  IPC race conditions. Each variant carries the data needed to do the action. */
export type GroupCompletionHook =
  | {
      type: 'archiveMarkAsArchived'
      streamsDir: string
      date: string
      /** Forward-slash relative path of the folder under streamsDir.
       *  Optional for back-compat with jobs persisted before this field
       *  existed; new submissions always include it. */
      metaKey?: string
    }

/** An archive whose output came out no smaller than its original (CONV-15):
 *  the original was kept and the output waits as the job's `.tmp` for
 *  "Replace anyway" until `expiresAt`, then is discarded. */
export interface KeptOriginal {
  inputBytes: number
  outputBytes: number
  /** When the waiting output is discarded, ms since epoch. */
  expiresAt: number
  /** Unset while the output waits; set once the user or the clock decided. */
  resolved?: 'replaced' | 'discarded' | 'expired'
}

export interface ConversionJob {
  id: string
  inputFile: string
  outputFile: string
  preset: ConversionPreset
  status: 'queued' | 'downloading' | 'running' | 'replacing' | 'paused' | 'done' | 'error' | 'cancelled'
  progress: number
  error?: string
  /** Logical size of the input file in bytes, captured at queue/start. */
  inputSize?: number
  /** Optional logical grouping (used by archive — one group per stream folder).
   *  Renderer renders these together with collective controls; main process
   *  fires the completion hook when all jobs in the group succeed. */
  groupId?: string
  /** Display label for the group (e.g. "Archive · 2026-04-26"). */
  groupLabel?: string
  /** When true, the job's outputFile is a temp file alongside the input that
   *  replaces the input on success (unlink original → rename temp). Used for
   *  in-place archive operations. */
  replaceInput?: boolean
  /** Final output size in bytes, set when the job finishes (CONV-15). */
  outputSize?: number
  /** Set when an archive output was kept aside instead of replacing the
   *  original; see KeptOriginal (CONV-15). */
  keptOriginal?: KeptOriginal
  /** Fired in the main process once every job sharing this groupId has reached
   *  status 'done'. Skipped if any job in the group failed or was cancelled. */
  groupCompletionHook?: GroupCompletionHook
  /** For audio-extraction presets: the 0-based audio-stream index to extract
   *  (prepends `-map 0:a:<index>` to the args). Undefined keeps ffmpeg's
   *  default selection. */
  audioTrackIndex?: number
  /** Marks a QUEUED standalone job as runnable by the global scheduler
   *  (CONV-2). Every "start this" path (converter page start, manual
   *  Start on a queued row, auto-rules with start-immediately) sets this
   *  instead of launching the encode directly, so the concurrency cap is
   *  enforced in exactly one place: scheduleNext(). Grouped jobs don't
   *  need it — a groupId is its own scheduling eligibility. */
  autoStart?: boolean
  /** True on clip/Short export jobs. Their pipeline parameters (regions,
   *  crops, bleeps, track mixes) exist only in memory, so these jobs are
   *  excluded from pending-queue persistence and quit-parking — a
   *  restored entry would re-run as a plain whole-file conversion. */
  isClipExport?: boolean
}

// All video presets begin with `-map 0:v? -map 0:a?` so EVERY audio track
// in the source is preserved. Without explicit -map, ffmpeg's default
// stream selection picks ONE audio track (the highest-bitrate) and
// silently drops the rest — a data-loss bug for any source with multiple
// tracks (game audio, mic, music, etc.). The `?` qualifier makes each
// mapping optional so the preset still runs against pure-video or
// pure-audio sources. Archive presets also map subtitles since MKV is
// permissive enough to stream-copy any subtitle format.
const BUILTIN_PRESETS: ConversionPreset[] = [
  {
    id: 'youtube-h264',
    name: 'YouTube Ready (H.264)',
    description: 'Compress to 8Mbps H.264/AAC for YouTube upload. Preserves all audio tracks.',
    ffmpegArgs: '-map 0:v? -map 0:a? -c:v libx264 -b:v 8M -maxrate 8M -bufsize 16M -c:a aac -b:a 192k -movflags +faststart',
    outputExtension: 'mp4',
    isBuiltin: true
  },
  {
    id: 'compress-h265',
    name: 'Compress VOD (H.265)',
    description: 'Compress to 4Mbps H.265/AAC for smaller file size. Preserves all audio tracks.',
    ffmpegArgs: '-map 0:v? -map 0:a? -c:v libx265 -b:v 4M -maxrate 4M -bufsize 8M -c:a aac -b:a 128k -tag:v hvc1',
    outputExtension: 'mp4',
    isBuiltin: true
  },
  {
    id: 'extract-audio',
    name: 'Extract Audio',
    description: 'Extract one audio track to stereo MP3 (pick which track per file in the queue when there are several). MP3 is single-track so only the selected track is kept — use a video preset to keep them all.',
    ffmpegArgs: '-vn -c:a libmp3lame -b:a 320k -ac 2',
    outputExtension: 'mp3',
    isBuiltin: true
  },
  {
    id: 'fast-preview',
    name: 'Fast Web Preview',
    description: 'Low bitrate quick preview version for web. Preserves all audio tracks.',
    ffmpegArgs: '-map 0:v? -map 0:a? -c:v libx264 -b:v 1M -maxrate 1M -bufsize 2M -c:a aac -b:a 96k -preset ultrafast -movflags +faststart',
    outputExtension: 'mp4',
    isBuiltin: true
  },
  {
    id: 'lossless-copy',
    name: 'Lossless Copy (Remux to MP4)',
    description: 'Stream copy to MP4 container (no re-encoding). Preserves all audio tracks.',
    ffmpegArgs: '-map 0:v? -map 0:a? -c:v copy -c:a copy',
    outputExtension: 'mp4',
    isBuiltin: true
  },
  // The two archive presets name their software encoder and quality (what
  // runs on a machine without a usable GPU encoder). With a GPU encoder the
  // codec is swapped and the quality number is translated to that encoder's
  // own scale (applyGpuAcceleration); the number is not carried over as is,
  // which v2.7.0 did and which made hardware archives near-lossless and
  // barely smaller than the originals.
  {
    id: 'archive-av1',
    name: 'Archive (AV1)',
    description: 'Cold storage archive at about a third to two thirds of the original size, depending on the recording. SVT-AV1 CRF 29 on the CPU; a GPU with an AV1 encoder (NVIDIA RTX 40 and 50, AMD RX 7000, Intel Arc) encodes at a matching quality level many times faster. Keeps all audio tracks and subtitles.',
    ffmpegArgs: '-map 0:v? -map 0:a? -map 0:s? -c:v libsvtav1 -crf 29 -preset 6 -c:a aac -b:a 128k -c:s copy',
    outputExtension: 'mkv',
    isBuiltin: true
  },
  {
    id: 'archive-h265',
    name: 'Archive (H.265)',
    description: 'Cold storage archive, widely compatible, at about half to two thirds of the original size. x265 CRF 23 on the CPU; a GPU H.265 encoder runs at a matching quality level when available. Keeps all audio tracks and subtitles.',
    ffmpegArgs: '-map 0:v? -map 0:a? -map 0:s? -c:v libx265 -crf 23 -c:a aac -b:a 128k -c:s copy',
    outputExtension: 'mkv',
    isBuiltin: true
  }
]

// Job statuses that mean a job still holds its input file — deleting that file
// (or its stream folder) mid-flight would corrupt the conversion, so deletes are
// blocked while any matching job is in one of these states. The terminal states
// (done/error/cancelled) release the file.
const IN_USE_STATUSES: ReadonlySet<ConversionJob['status']> = new Set([
  'queued', 'downloading', 'running', 'replacing', 'paused',
])

// Job registry
const jobs = new Map<string, ConversionJob>()
const cancellers = new Map<string, () => void>()
const pausers   = new Map<string, () => void>()
const resumers  = new Map<string, () => void>()
// Set when a job is in the cloud-download wait so the renderer-driven cancel
// can flip the flag and let the poll loop exit promptly. Per job id.
const downloadCancelFlags = new Map<string, { cancelled: boolean }>()
// Tracks job IDs whose pre-encode hydrate task has already been kicked off.
// Prevents duplicate hydrate loops if addQueuedGroup is somehow called twice
// for overlapping job sets, or if a job that already finished hydrating in
// background later gets picked up by startConversionJob's inline hydrate.
const hydrateInFlight = new Set<string>()

// Cap how many cloud-hydrate probes run at once (the provider-wide limit from
// cfapi). Without this, bulk-archiving many cloud-synced folders fires an
// ensureHydrated() for every file at the same instant: a storm of PowerShell
// checkLocalFiles calls and file touches that contributes to the start-up
// freeze.
const hydrateQueue: string[] = []
let hydrateActive = 0
function pumpHydrate(): void {
  while (hydrateActive < HYDRATE_CONCURRENCY && hydrateQueue.length > 0) {
    const jobId = hydrateQueue.shift() as string
    hydrateActive++
    ensureHydrated(jobId)
      .catch(() => { /* per-task errors handled inside ensureHydrated */ })
      .finally(() => { hydrateActive--; pumpHydrate() })
  }
}
function enqueueHydrate(jobId: string): void {
  hydrateQueue.push(jobId)
  pumpHydrate()
}

/** Broadcast an IPC event to every renderer window. Module-scoped so
 *  helpers outside startConversionJob can notify status changes too. */
/** Update a job's status in the registry and notify renderers. No-op when
 *  the job has been removed from the registry (e.g. cancelled + cleared). */
function setJobStatus(jobId: string, status: ConversionJob['status']): void {
  const cur = jobs.get(jobId)
  if (!cur) return
  jobs.set(jobId, { ...cur, status })
  // Keep the persisted pending queue truthful across the queued boundary
  // in BOTH directions — a queued job moving to 'downloading' used to
  // leave its stale snapshot in the store, which resurrected removed jobs
  // after a restart.
  if (cur.status === 'queued' || status === 'queued') persistPendingJobs()
  broadcast('converter:jobStatus', { jobId, status })
}

/** Statuses that occupy an encode slot. 'downloading' deliberately does
 *  NOT count — hydration runs in parallel and holds no slot. */
function isActiveJob(j: ConversionJob): boolean {
  return j.status === 'running' || j.status === 'replacing' || j.status === 'paused'
}

/** Owner handle for the ffmpeg-children registry (ffmpegChildren.ts): a
 *  job's child is wanted only while the job holds an encode slot. A child
 *  still alive once the job has ended is an orphan and gets swept. */
function jobOwner(id: string): ChildOwner {
  return { id: `job:${id}`, isLive: () => { const j = jobs.get(id); return !!j && isActiveJob(j) } }
}

/** What the conversion log records a job as (services/conversionLog.ts):
 *  its kind, the stream that owns its input, the files and the preset. */
function jobLogFields(job: ConversionJob): JobLogFields {
  const streamsDir = getStreamsDir()
  const stream = streamsDir && getStreamMode() !== 'dump-folder'
    ? (streamKeyOfFile(streamsDir, job.inputFile) ?? streamKeyOfFile(streamsDir, job.outputFile))
    : null
  const kind: JobLogFields['kind'] = job.isClipExport
    ? 'clip-export'
    : job.replaceInput || job.groupCompletionHook?.type === 'archiveMarkAsArchived'
      ? 'archive'
      : 'conversion'
  const preset = job.preset
  return {
    kind,
    stream,
    inputs: [{ path: job.inputFile, bytes: job.inputSize }],
    // An archive that takes its original's place is written to a working
    // file first; the record names the file it becomes (CONV-34).
    output: job.replaceInput ? finalPathForReplace(job) : job.outputFile,
    preset: preset
      ? { id: preset.id, name: preset.name, builtin: preset.isBuiltin, source: preset.source, args: preset.ffmpegArgs }
      : null,
  }
}

/** The probe facts the log keeps about an input. */
function probeForLog(info: VideoInfo | null): JobLogProbe | null {
  if (!info) return null
  return {
    durationSec: Number(info.duration) || undefined,
    width: info.width || undefined,
    height: info.height || undefined,
    videoCodec: info.videoCodec,
    fps: info.fps ? Math.round(info.fps * 100) / 100 : undefined,
    audioTracks: info.audioTracks?.length,
  }
}

// ── Job-completion waiters ────────────────────────────────────────────────
// The `done` promise handed to callers (auto-rules awaits it to mark a rule
// applied) is keyed by JOB ID and survives re-queues: a job that bounces
// back to 'queued' (its inline hydrate finished while every encode slot was
// taken) settles the SAME waiter when its later run completes. Progress
// callbacks ride along for the same reason. Cancellation RESOLVES (a user
// action is not an error), matching the pre-existing done semantics.
type JobWaiter = {
  promise: Promise<void>
  resolve: () => void
  reject: (err: Error) => void
  progress: Set<(pct: number) => void>
}
const jobWaiters = new Map<string, JobWaiter>()
function getJobWaiter(id: string): JobWaiter {
  let w = jobWaiters.get(id)
  if (!w) {
    let resolve!: () => void
    let reject!: (err: Error) => void
    const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej })
    // Fire-and-forget callers never await — pre-attach a no-op catch so a
    // rejection is never "unhandled" (real awaiters still see it).
    promise.catch(() => {})
    w = { promise, resolve, reject, progress: new Set() }
    jobWaiters.set(id, w)
  }
  return w
}
function notifyJobProgress(id: string, pct: number): void {
  const w = jobWaiters.get(id)
  if (w) for (const cb of w.progress) cb(pct)
}
function settleJobDone(id: string): void {
  const w = jobWaiters.get(id)
  if (w) { w.resolve(); jobWaiters.delete(id) }
}
function settleJobError(id: string, err: Error): void {
  const w = jobWaiters.get(id)
  if (w) { w.reject(err); jobWaiters.delete(id) }
}

// ── Cloud-sync event bridge (CONV-1) ─────────────────────────────────────
// Converter hydrations run through the shared wait in cloudHydrateWait.ts
// (cancel-friendly, hears provider errors, re-nudges stalls) but SPEAK the
// same cloud-sync event protocol the pin flow uses: a synthetic
// single-file batch on 'cloud-sync:progress' (the
// CloudOps context creates rows for externally-initiated batches, which
// lights the widget, the files grid icons/spinners, and the shared
// hydration cache), plus 'files:cloudDownloadDone' on success (the
// VideoThumb post-hydration fill-in listens for it).
function converterHydrateEvents(jobId: string, filePath: string, size?: number) {
  const batchId = `converter-${jobId}-${Date.now().toString(36)}`
  const base = { direction: 'hydrate' as const, batchId }
  broadcast('cloud-sync:progress', {
    type: 'init', ...base, eligible: [filePath], skippedProtected: [],
    external: { source: 'converter', files: [{ path: filePath, size: size ?? 0 }] },
  })
  broadcast('cloud-sync:progress', { type: 'item', ...base, path: filePath, status: 'running' })
  return {
    done() {
      broadcast('cloud-sync:progress', { type: 'item', ...base, path: filePath, status: 'done' })
      broadcast('cloud-sync:progress', { type: 'complete', ...base, ok: 1, failed: 0, alreadyLocal: 0, cancelled: false })
      broadcast('files:cloudDownloadDone', filePath)
    },
    cancelled() {
      broadcast('cloud-sync:progress', { type: 'complete', ...base, ok: 0, failed: 0, alreadyLocal: 0, cancelled: true })
    },
    failed(reason: string) {
      broadcast('cloud-sync:progress', { type: 'item', ...base, path: filePath, status: 'failed', reason })
      broadcast('cloud-sync:progress', { type: 'complete', ...base, ok: 0, failed: 1, alreadyLocal: 0, cancelled: false })
    },
  }
}

// Deferred clip-export pipelines keyed by job id — registered 'queued' and
// invoked by scheduleNext() when an encode slot frees, so exports obey the
// concurrency cap like every other job. Their parameters (regions, crop,
// bleeps, mixes) exist only in memory, which is also why these jobs are
// excluded from pending-queue persistence: a restored entry would re-run
// as a plain whole-file conversion.
const clipRunners = new Map<string, () => void>()

/**
 * Pre-encode hydrate task. Runs in parallel for every job in a group so the
 * second/third/etc. files don't sit idle as 'queued' while the first one
 * downloads — they all start hydrating at the same time (capped via the
 * hydrate queue). The encode phase is governed by the global scheduleNext()
 * scheduler: at most the configured cap across all groups, with the next
 * slot going to the group that has the fewest encodes in flight.
 *
 * Lifecycle:
 *   queued → 'downloading' → (poll) → 'queued' (hydrated, ready to encode)
 *
 * Cancellation flips the same flag startConversionJob's inline hydrate uses,
 * so the existing cancel IPC works without changes.
 */
async function ensureHydrated(jobId: string): Promise<void> {
  const job = jobs.get(jobId)
  if (!job) return
  if (hydrateInFlight.has(jobId)) return
  hydrateInFlight.add(jobId)
  try {
    const { checkLocalFiles } = await import('./files')
    // Cheap upfront check — if the file is already local, no work to do.
    if ((await checkLocalFiles([job.inputFile]))[0]) return
    // Don't kick off if the job has already been advanced past 'queued'
    // (e.g. cancelled before this task got scheduled).
    const cur = jobs.get(jobId)
    if (!cur || cur.status !== 'queued') return

    setJobStatus(jobId, 'downloading')
    // The log takes the job on here: a download that fails or is cancelled
    // is work the app did for it, and the record says so.
    openJobLog(jobId, jobLogFields(job))
    noteDownloadStart(jobId)
    const flag = { cancelled: false }
    downloadCancelFlags.set(jobId, flag)
    cancellers.set(jobId, () => { flag.cancelled = true })
    const hydEv = converterHydrateEvents(jobId, job.inputFile, jobs.get(jobId)?.inputSize)

    // Shared wait (see cloudHydrateWait.ts): a live hydrate request hears
    // provider errors, an attribute poll sees completion, and an on-disk
    // growth watch re-nudges a stalled transfer and ends a dead one.
    const { waitForCloudFile } = await import('../services/cloudHydrateWait')
    const waited = await waitForCloudFile(job.inputFile, { isCancelled: () => flag.cancelled })

    downloadCancelFlags.delete(jobId)
    cancellers.delete(jobId)
    noteDownloadEnd(jobId)

    if (waited.outcome === 'failed') {
      // The download itself failed (provider error or no progress). Fail
      // the job the way an encode failure would: red row with the reason,
      // group hook short-circuited, scheduler kicked so siblings continue.
      const cur2 = jobs.get(jobId)
      if (cur2) {
        jobs.set(jobId, { ...cur2, status: 'error', error: `Cloud download failed: ${waited.reason}` })
        broadcast('converter:jobError', { jobId, error: `Cloud download failed: ${waited.reason}` })
      }
      endJobLog(jobId, 'error', { error: `Cloud download failed: ${waited.reason}` })
      hydEv.failed(waited.reason)
      maybeFireGroupHook(jobId)
      scheduleNext()
      return
    }

    if (waited.outcome === 'cancelled') {
      // Cancelled mid-hydrate. Mark the job and let the group orchestrator
      // pick the next one (cancel doesn't short-circuit the rest of the
      // group, matching the "errors don't abort the whole batch" pattern).
      const cur2 = jobs.get(jobId)
      if (cur2) {
        jobs.set(jobId, { ...cur2, status: 'cancelled' })
        broadcast('converter:jobStatus', { jobId, status: 'cancelled' })
        endJobLog(jobId, 'cancelled')
        // NO jobError here — cancelling is a user action, and the error
        // event overwrote the row's 'cancelled' state with a red error,
        // losing the Requeue affordance.
      }
      hydEv.cancelled()
      scheduleNext()
      return
    }

    // Hydrate finished — drop back to 'queued' so the scheduler can pick it
    // up when an encode slot is free (kicks immediately if one is).
    hydEv.done()
    setJobStatus(jobId, 'queued')
    scheduleNext()
  } finally {
    hydrateInFlight.delete(jobId)
  }
}

// ── Pending-queue persistence ─────────────────────────────────────────────
// Only PARKED queued jobs (no groupId — auto-rules with start-immediately
// disabled) survive restarts. In-flight work and group (archive) queues
// are deliberately forgotten: quitting mid-archive already shows the quit
// warning, and the user expects to redo the archive on relaunch — while
// persisting a PARTIAL group (its running member's ffmpeg state is
// unrecoverable) risked the group completion hook later stamping a stream
// "archived" with one file never actually converted.
const PENDING_JOBS_KEY = 'pendingJobs'

function persistPendingJobs(): void {
  const parked = [...jobs.values()].filter(j => j.status === 'queued' && !j.groupId && !j.isClipExport)
  getStore().set(PENDING_JOBS_KEY, parked)
}

/** Called on a confirmed quit while conversions are in flight: standalone
 *  jobs that are running/paused/downloading/replacing are written into the
 *  persisted pending queue as PARKED entries (queued, progress 0, manual
 *  start), so the work the quit killed comes back visible on the next
 *  launch instead of silently vanishing while the merely-waiting jobs
 *  survive. Groups stay deliberately forgotten (see the persistence note
 *  above), and clip exports cannot survive (memory-only parameters). */
export function parkInFlightJobsForQuit(): void {
  for (const j of jobs.values()) {
    if (j.groupId || j.isClipExport) continue
    if (j.status === 'running' || j.status === 'downloading' || j.status === 'replacing' || j.status === 'paused') {
      jobs.set(j.id, { ...j, status: 'queued', progress: 0, autoStart: undefined })
    }
  }
  persistPendingJobs()
}

// Partial conversion outputs a quit could strand. The quit path deletes
// them best-effort within a short window, but a sync client (Synology
// analyzing the file SM just stopped writing) can hold a lock longer than
// a closing app can wait — so the list persists and the NEXT launch sweeps
// the stragglers with the full retry ladder.
const QUIT_PARTIALS_KEY = 'quitPartialOutputs'

/** Quit-time conversion teardown. The snapshot, the kills, the parking,
 *  and the partials-list persist all happen SYNCHRONOUSLY in one tick —
 *  a killed ffmpeg's close event fires no earlier than the next tick, so
 *  statuses can't flip to 'error' under the park. Only the bounded
 *  best-effort deletion of partial outputs awaits; anything a sync
 *  client still holds locked stays in the persisted list for the next
 *  launch's sweep. */
export async function prepareConverterForQuit(timeoutMs = 4000): Promise<void> {
  const encoding = [...jobs.values()].filter(j =>
    j.status === 'running' || j.status === 'replacing' || j.status === 'paused')
  for (const j of encoding) {
    const cancel = cancellers.get(j.id)
    try { cancel?.() } catch { /* dying process — best effort */ }
  }
  // Downloads die with the process; flip their flags anyway so any loop
  // that gets a tick before close exits cleanly.
  for (const flag of downloadCancelFlags.values()) flag.cancelled = true
  parkInFlightJobsForQuit()
  // Archive outputs waiting for "Replace anyway" (CONV-15) end with the app:
  // the row that offers the choice does not survive a restart.
  const kept = [...jobs.values()].filter(j => j.keptOriginal && !j.keptOriginal.resolved)
  for (const j of kept) clearKeptOutputTimer(j.id)
  const partials = [...new Set([...encoding, ...kept].filter(j => j.outputFile).map(j => writePathOf(j)))]
  if (partials.length === 0) return
  // Persist FIRST so a lock (or anything else) can't lose the list.
  getStore().set(QUIT_PARTIALS_KEY, partials)
  const deadline = Date.now() + timeoutMs
  const remaining: string[] = []
  for (const p of partials) {
    // Swallow the unlink's watcher echo — reduces shutdown-time stat noise
    // on a file a sync client may still be poking at.
    expectSelfWrite(p)
    let deleted = false
    while (Date.now() < deadline) {
      try {
        if (!fs.existsSync(p)) { deleted = true; break }
        fs.unlinkSync(p)
        deleted = true
        break
      } catch {
        await new Promise(r => setTimeout(r, 250))
      }
    }
    if (!deleted) remaining.push(p)
  }
  getStore().set(QUIT_PARTIALS_KEY, remaining)
}

/** Next-launch half of the quit cleanup: sweep partials a closing app
 *  could not delete (sync-client locks release long before this runs). */
function sweepQuitPartials(): void {
  const leftovers = (getStore().get(QUIT_PARTIALS_KEY, []) as string[]) || []
  if (leftovers.length === 0) return
  getStore().set(QUIT_PARTIALS_KEY, [])
  for (const p of leftovers) {
    expectSelfWrite(p)
    deleteWithRetry(p, 'quit-stranded partial output')
  }
}

export function restorePendingJobs(): void {
  const persisted = (getStore().get(PENDING_JOBS_KEY, []) as ConversionJob[]) || []
  let dropped = 0
  for (const job of persisted) {
    if (job.status !== 'queued') continue
    // Belt and braces: a clip export must never restore (its pipeline
    // parameters died with the process); persistence already excludes
    // them, this guards against entries from older versions.
    if (job.isClipExport) { dropped++; continue }
    // Drop entries whose source no longer exists — the job would fail anyway.
    if (!fs.existsSync(job.inputFile)) { dropped++; continue }
    // Restored jobs always come back PARKED (autoStart stripped): a job
    // that was waiting for a slot at quit must not start encoding
    // unattended at the next launch.
    jobs.set(job.id, { ...job, progress: 0, autoStart: undefined })
  }
  if (dropped > 0) {
    console.warn(`[converter] dropped ${dropped} pending job(s) — input file missing`)
    persistPendingJobs()
  }
}

// ── HandBrake JSON → ffmpeg args translation ───────────────────────────────

const VIDEO_CODEC_MAP: Record<string, string> = {
  nvenc_h265:  'hevc_nvenc',
  nvenc_h264:  'h264_nvenc',
  x264:        'libx264',
  x265:        'libx265',
  qsv_h264:    'h264_qsv',
  qsv_h265:    'hevc_qsv',
  vce_h264:    'h264_amf',
  vce_h265:    'hevc_amf',
  theora:      'libtheora',
  VP8:         'libvpx',
  VP9:         'libvpx-vp9',
  ffv1:        'ffv1',
}

const AUDIO_CODEC_MAP: Record<string, string> = {
  av_aac:    'aac',
  fdk_aac:   'libfdk_aac',
  mp3:       'libmp3lame',
  vorbis:    'libvorbis',
  opus:      'libopus',
  ac3:       'ac3',
  eac3:      'eac3',
  flac16:    'flac',
  flac24:    'flac',
}

const MIXDOWN_CHANNELS: Record<string, number> = {
  mono:     1,
  stereo:   2,
  '5point1': 6,
  '6point1': 7,
  '7point1': 8,
}

const FORMAT_TO_EXT: Record<string, string> = {
  av_mp4:  'mp4',
  av_mkv:  'mkv',
  av_webm: 'webm',
}

function hbPresetToFfmpegArgs(p: any): string {
  const args: string[] = []

  // ── Video codec ────────────────────────────────────────────────────────────
  const videoCodec = VIDEO_CODEC_MAP[p.VideoEncoder] ?? p.VideoEncoder ?? 'libx264'
  args.push(`-c:v ${videoCodec}`)

  // Quality
  if (p.VideoQualityType === 2) {
    const q = p.VideoQualitySlider ?? 23
    // NVENC / hardware encoders use -cq; software encoders use -crf
    if (videoCodec.includes('nvenc') || videoCodec.includes('qsv') || videoCodec.includes('amf')) {
      args.push(`-cq ${q}`)
    } else {
      args.push(`-crf ${q}`)
    }
  } else if (p.VideoQualityType === 1 && p.VideoAvgBitrate) {
    args.push(`-b:v ${p.VideoAvgBitrate}k`)
  }

  // Encoder speed preset
  if (p.VideoPreset && p.VideoPreset !== 'none') {
    args.push(`-preset ${p.VideoPreset}`)
  }

  // Tune (x264/x265)
  if (p.VideoTune && p.VideoTune !== '' && p.VideoTune !== 'none') {
    args.push(`-tune ${p.VideoTune}`)
  }

  // Extra encoder options ("key=value:key2=value2")
  if (p.VideoOptionExtra) {
    for (const pair of p.VideoOptionExtra.split(/[:;]/)) {
      const eq = pair.indexOf('=')
      if (eq > 0) {
        args.push(`-${pair.slice(0, eq).trim()}`, pair.slice(eq + 1).trim())
      } else if (pair.trim()) {
        args.push(`-${pair.trim()}`)
      }
    }
  }

  // ── Audio codec ────────────────────────────────────────────────────────────
  const audioList: any[] = p.AudioList ?? []
  const a = audioList[0]

  if (a) {
    const isCopy = a.AudioEncoder?.startsWith('copy')
    const audioCodec = isCopy ? 'copy' : (AUDIO_CODEC_MAP[a.AudioEncoder] ?? 'aac')

    // Map all audio tracks when the preset requests it
    if (p.AudioTrackSelectionBehavior === 'all') {
      args.push('-map', '0:v:0', '-map', '0:a')
    }

    args.push(`-c:a ${audioCodec}`)

    if (!isCopy) {
      if (a.AudioBitrate) args.push(`-b:a ${a.AudioBitrate}k`)
      const ch = MIXDOWN_CHANNELS[a.AudioMixdown]
      if (ch) args.push(`-ac ${ch}`)
    }
  }

  // Web optimization (faststart for MP4)
  if (p.Optimize) args.push('-movflags +faststart')

  return args.join(' ')
}

function parseHBJson(jsonContent: string, id: string): ConversionPreset {
  const data = JSON.parse(jsonContent)
  const p = data.PresetList?.[0] ?? {}

  const name: string = p.PresetName || 'Imported Preset'
  const outputExtension: string = FORMAT_TO_EXT[p.FileFormat] ?? 'mp4'
  const ffmpegArgs = hbPresetToFfmpegArgs(p)

  // Human-readable description
  const codec = VIDEO_CODEC_MAP[p.VideoEncoder] ?? p.VideoEncoder ?? 'unknown'
  const qualityStr = p.VideoQualityType === 2 ? `CQ/CRF ${p.VideoQualitySlider}` : ''
  const description = [codec, qualityStr, p.VideoPreset].filter(Boolean).join(', ')

  return { id, name, description, ffmpegArgs, outputExtension, isBuiltin: false }
}

// ── Preset storage ─────────────────────────────────────────────────────────

function getPresetsDir(): string {
  const dir = path.join(app.getPath('userData'), 'hb-presets')
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

// ── IPC handlers ───────────────────────────────────────────────────────────

/** Broadcast a job-added event so any renderer window (e.g. ConverterPage) appends it to local state. */
function broadcastJobAdded(job: ConversionJob): void {
  broadcast('converter:jobAdded', job)
}

/** Add a job in the queued state WITHOUT running it. Used by auto-rules when the user has
 * opted out of "start immediately" — the user manually starts it from the ConverterPage. */
/** Stamp the input file's logical size onto the job if not already set.
 *  Cloud placeholders report their full logical size via fs.stat (not the
 *  on-disk footprint), which matches what the user expects to see. Errors
 *  (file missing, permission, etc.) are tolerated — the field stays
 *  undefined and the renderer just hides the size label. */
function withInputSize(job: ConversionJob): ConversionJob {
  if (typeof job.inputSize === 'number') return job
  try {
    const stat = fs.statSync(job.inputFile)
    return { ...job, inputSize: stat.size }
  } catch {
    return job
  }
}

export function addPendingJob(job: ConversionJob): string {
  const id = job.id || uuidv4()
  const queuedJob: ConversionJob = { ...withInputSize(job), id, status: 'queued', progress: 0 }
  jobs.set(id, queuedJob)
  persistPendingJobs()
  broadcastJobAdded(queuedJob)
  return id
}

/** Enqueue a job as runnable by the scheduler. This is the ONLY sanctioned
 *  way for user/auto actions to request an encode (CONV-2): the job enters
 *  'queued' with autoStart and scheduleNext() decides when it actually
 *  runs, so the concurrency cap is a real cap on every path. (It used to
 *  govern only archive groups — the converter page's Start, manual starts
 *  on queued rows, and auto-rules all barged straight into
 *  startConversionJob.) Placeholder inputs begin hydrating immediately
 *  (hydration holds no encode slot); the job becomes schedulable once
 *  local. Returns the id plus a `done` promise that settles when the
 *  encode eventually finishes, however long it waited for a slot. */
export function enqueueRunnableJob(
  job: ConversionJob,
  onProgress?: (pct: number) => void
): { id: string; done: Promise<void> } {
  const id = job.id || uuidv4()
  const queuedJob: ConversionJob = { ...withInputSize(job), id, status: 'queued', progress: 0, autoStart: true }
  jobs.set(id, queuedJob)
  persistPendingJobs()
  broadcastJobAdded(queuedJob)
  const waiter = getJobWaiter(id)
  if (onProgress) waiter.progress.add(onProgress)
  enqueueHydrate(id)
  scheduleNext()
  return { id, done: waiter.promise }
}

/** Configured cap on how many conversions the auto-scheduler runs at once.
 *  Clamped to a minimum of 1. */
function getMaxConcurrentConversions(): number {
  const raw = getConfig().maxConcurrentConversions
  const n = Number.isFinite(raw) ? Math.floor(raw) : 2
  return Math.max(1, n)
}

/** Global encode scheduler — the ONE place encodes are allowed to start
 *  (CONV-2). Starts queued jobs up to the configured concurrency cap:
 *
 *  - GROUP jobs (archive batches) auto-schedule. Groups used to be held
 *    to one active encode each, which left slots idle whenever a single
 *    multi-file archive was the only work; now a group may use every
 *    free slot. Fairness across groups comes from the pick order instead:
 *    the next job comes from the group with the fewest encodes in flight,
 *    so bulk-archiving several streams still advances all of them.
 *  - STANDALONE jobs are schedulable only once flagged autoStart (set by
 *    the converter page's Start, manual Start on a queued row, and
 *    auto-rules with "start immediately"). Un-flagged standalone jobs
 *    (auto-rules with it off) wait for the user's Start.
 *  - The cap applies to EVERY start. It used to govern automatic group
 *    scheduling only, with manual paths calling startConversionJob
 *    directly — that was the CONV-2 leak.
 *
 *  'downloading' is NOT counted as active — hydrate runs in parallel and
 *  shouldn't tie up an encode slot; startConversionJob re-checks the cap
 *  when its inline hydrate finishes. Re-invoked on job end, submission,
 *  hydrate completion, and cancellation. */
function scheduleNext(): void {
  const all = [...jobs.values()]
  let free = getMaxConcurrentConversions() - all.filter(isActiveJob).length
  if (free <= 0) return
  // Encodes in flight per group, so the pick below can favor the group
  // with the fewest. Standalone jobs each count as their own group.
  const laneOf = (j: ConversionJob) => j.groupId ?? `job:${j.id}`
  const inFlight = new Map<string, number>()
  for (const j of all) if (isActiveJob(j)) inFlight.set(laneOf(j), (inFlight.get(laneOf(j)) ?? 0) + 1)
  // Map iteration preserves submission order, so within a group (and
  // among ties) it is first-queued-first-started.
  const eligible = all.filter(j => j.status === 'queued' && (j.groupId || j.autoStart))
  while (free > 0 && eligible.length > 0) {
    let pick = 0
    for (let i = 1; i < eligible.length; i++) {
      if ((inFlight.get(laneOf(eligible[i])) ?? 0) < (inFlight.get(laneOf(eligible[pick])) ?? 0)) pick = i
    }
    const [j] = eligible.splice(pick, 1)
    inFlight.set(laneOf(j), (inFlight.get(laneOf(j)) ?? 0) + 1)
    const clipRunner = clipRunners.get(j.id)
    if (clipRunner) {
      // Clip exports carry their own deferred pipeline (parameters live
      // only in memory) — dispatch it instead of the generic encoder.
      clipRunners.delete(j.id)
      clipRunner()
    } else {
      startConversionJob(j).catch(() => { /* error broadcast separately */ })
    }
    free--
  }
}

/** Best-effort delete of a file that may be temporarily locked. Aimed at temp
 *  files left by killed/failed ffmpeg processes — Windows can take longer than
 *  expected to release file handles after process termination, especially when
 *  cloud-sync clients (Synology Drive, OneDrive) or AV products are scanning.
 *
 *  Strategy: ~30s window with a slowly-escalating retry. If after that the
 *  file is still locked, log a warning so the user knows (we can't cleanly
 *  recover — they'll need to remove it manually). */
function deleteWithRetry(filePath: string, label: string, onDeleted?: () => void): void {
  if (!filePath) return
  // Delays in ms — about 30s total before giving up.
  const delays = [250, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 5000, 5000]
  let attempt = 0
  const tryOnce = () => {
    if (!fs.existsSync(filePath)) { onDeleted?.(); return }
    try {
      fs.unlinkSync(filePath)
      onDeleted?.()
    } catch (err: any) {
      attempt++
      if (attempt < delays.length) {
        setTimeout(tryOnce, delays[attempt])
      } else {
        console.warn(`[converter] could not delete ${label} after ${delays.length} attempts:`, filePath, err?.message)
      }
    }
  }
  setTimeout(tryOnce, delays[0])
}

/** deleteWithRetry's sibling for preserving files instead: renames with the
 *  same ~30s ladder, for when the source is briefly locked (sync client/AV).
 *  Gives up with a warn — the file stays at its old (watcher-ignored) name. */
function renameWithRetry(fromPath: string, toPath: string, label: string): void {
  if (!fromPath || !toPath) return
  const delays = [250, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 5000, 5000]
  let attempt = 0
  const tryOnce = () => {
    if (!fs.existsSync(fromPath)) return
    try {
      fs.renameSync(fromPath, toPath)
    } catch (err: any) {
      attempt++
      if (attempt < delays.length) {
        setTimeout(tryOnce, delays[attempt])
      } else {
        console.warn(`[converter] could not rename ${label} after ${delays.length} attempts:`, fromPath, err?.message)
      }
    }
  }
  setTimeout(tryOnce, delays[0])
}

/** Resolve a preset by id from builtins or the user's imported presets store. */
export function getPresetById(id: string): ConversionPreset | null {
  const builtin = BUILTIN_PRESETS.find(p => p.id === id)
  if (builtin) return builtin
  const imported = getStore().get('importedPresets', []) as ConversionPreset[]
  return imported.find(p => p.id === id) ?? null
}

/** Start a conversion job. Broadcasts progress/complete/error events to all renderer windows so
 * the ConversionWidget stays in sync regardless of which process triggered the job. Returns the
 * job id immediately and a `done` promise that resolves on completion (or rejects on error).
 * Used by both the `converter:addToQueue` IPC and auto-rules (fileWatcher).
 *
 * Now also handles two extra modes:
 *   - cloud-placeholder inputs: detected via Windows attribute mask; the job
 *     enters status='downloading', triggers the OS cloud-sync hydrate, and
 *     polls until the file is local (or the cancel flag fires) before ffmpeg
 *     starts. Avoids long ffmpeg blocking on a syscall that can't be cleanly
 *     cancelled.
 *   - replaceInput: the configured outputFile is treated as a temp path next
 *     to the input; on successful encode we unlink the input and rename the
 *     temp into place. Used by archive jobs.
 */
export async function startConversionJob(
  job: ConversionJob,
  onProgress?: (pct: number) => void
): Promise<{ id: string; done: Promise<void> }> {
  const id = job.id || uuidv4()
  const newJob: ConversionJob = { ...withInputSize(job), id, status: 'running', progress: 0 }
  jobs.set(id, newJob)
  openJobLog(id, jobLogFields(newJob))
  // The renderer's row for this job may be its own optimistic entry, made
  // before the input was ever stat'ed; push the record so the row carries
  // the input size (the source size beside the name, the "% of source").
  broadcastJob(id)
  // If this job was previously queued, drop it from the persisted queue now that it's running.
  persistPendingJobs()

  const setStatus = (status: ConversionJob['status']) => {
    const cur = jobs.get(id)
    if (!cur) return
    jobs.set(id, { ...cur, status })
    broadcast('converter:jobStatus', { jobId: id, status })
  }
  broadcast('converter:jobProgress', { jobId: id, percent: 0 })

  const handleProgress = (percent: number, outputBytes?: number) => {
    const j = jobs.get(id)
    if (j) jobs.set(id, { ...j, progress: percent })
    broadcast('converter:jobProgress', { jobId: id, percent, outputBytes })
    notifyJobProgress(id, percent)
    noteJobProgress(id, percent)
  }

  // Completion settles through the id-keyed waiter so the `done` promise
  // survives a re-queue: when the inline hydrate below finishes with every
  // encode slot taken, the job falls back to 'queued' and a LATER
  // startConversionJob run for the same id settles the SAME promise.
  // `resolve`/`reject` keep their old names so the body reads unchanged.
  const waiter = getJobWaiter(id)
  if (onProgress) waiter.progress.add(onProgress)
  const done = waiter.promise
  const resolve = () => settleJobDone(id)
  const reject = (err: Error) => settleJobError(id, err)
  {
    // The input's duration, set where the input is probed below and read by
    // handleComplete's verification. 0 means "do not compare" (unknown, or
    // the preset trims).
    let expectedDurationSec = 0
    const handleComplete = () => { void (async () => {
      const cur = jobs.get(id)!
      const writePath = writePathOf(job)
      // Read the result back before anything is renamed or removed. ffmpeg's
      // exit code says the encoder finished; it does not say the file on
      // disk is whole. A failed check leaves the `.tmp` where it is (out of
      // the library, invisible to sync clients) and the row says why.
      const check = await verifyFinishedOutput(writePath, expectedDurationSec)
      if (!check.ok) {
        handleError(new Error(
          `Output check failed: ${check.reason}. The file was kept as "${path.basename(writePath)}" for inspection; nothing else was changed.`
        ), { keepOutput: true })
        return
      }
      // For replaceInput jobs the verified temp is swapped into the input's
      // place before declaring success. If the preset's output extension
      // differs from the input's (e.g. archiving a .mp4 with an mkv-output
      // preset), the final file takes the new extension so the container
      // matches the actual content.
      //
      // Swap order matters: (1) rename the original aside as a backup,
      // (2) rename the temp into the final name, (3) delete the backup only
      // after 2 succeeded. Every failure leaves the original recoverable:
      // step 1 failing touches nothing, step 2 failing renames the backup
      // straight back. The old unlink-then-rename order permanently lost
      // BOTH copies when a sync client/AV held a handle at the wrong moment:
      // the unlink succeeded (no recycle bin), the rename failed, and the
      // error path then deleted the finished temp too.
      // Where the archive's output ended up, for the size bookkeeping below.
      let replacedPath: string | null = null
      if (job.replaceInput) {
        // CONV-15 size guard: an output that is not smaller than its original
        // is not an archive. Keep the original, park the output as the job's
        // `.tmp` for "Replace anyway", and let the clock discard it.
        const inputBytes = fileSizeOrZero(job.inputFile)
        const outputBytes = fileSizeOrZero(writePath)
        if (inputBytes > 0 && outputBytes >= inputBytes) {
          keepOriginalForLargerOutput(id, inputBytes, outputBytes)
          scheduleNext()
          resolve()
          return
        }
        setStatus('replacing')
        const swap = swapReplaceInput(job, writePath)
        if (!swap.ok) {
          handleError(new Error(swap.message), { keepOutput: true })
          return
        }
        replacedPath = swap.finalPath
      } else {
        // Everything else: the verified temp takes its final name. Replacing
        // an existing file keeps the semantics the old `-y` write had (a
        // re-export under the same clip name), moved from the start of the
        // job to its verified end.
        try {
          await commitOutput(writePath, job.outputFile, { replaceExisting: true })
        } catch (e: any) {
          handleError(new Error(
            `The finished file could not be renamed into place (${e.message}). It was kept as "${path.basename(writePath)}"; rename it to "${path.basename(job.outputFile)}" to finish.`
          ), { keepOutput: true })
          return
        }
      }
      const outputSize = fileSizeOrZero(replacedPath ?? job.outputFile)
      jobs.set(id, { ...cur, status: 'done', progress: 100, outputSize })
      endJobLog(id, 'done', { outputBytes: outputSize })
      cancellers.delete(id)
      pausers.delete(id)
      resumers.delete(id)
      downloadCancelFlags.delete(id)
      broadcast('converter:jobComplete', { jobId: id, outputPath: job.outputFile, outputSize })
      // Replace-in-place jobs land on the ORIGINAL path; everything else on
      // the output path.
      notifyStreamOutput(job.replaceInput ? job.inputFile : job.outputFile)
      // Group bookkeeping — fire completion hook if this is the last successful
      // job in the group (and no group siblings have failed/cancelled).
      maybeFireGroupHook(id)
      // Advance the group: start the next queued job in the same group.
      scheduleNext()
      resolve()
    })() }
    const handleError = (err: Error, opts?: { keepOutput?: boolean }) => {
      jobs.set(id, { ...jobs.get(id)!, status: 'error', error: err.message })
      endJobLog(id, 'error', { error: err.message })
      // Into the app log (IDEA-6): the message carries the last lines of
      // ffmpeg's own output.
      console.error(`[converter] job ${id} failed: ${err.message}`)
      cancellers.delete(id)
      pausers.delete(id)
      resumers.delete(id)
      downloadCancelFlags.delete(id)
      broadcast('converter:jobError', { jobId: id, error: err.message })
      // Clean up the `.tmp` a failed encode wrote; a half-written file is
      // garbage and would otherwise accumulate. Swap, check and rename
      // failures pass keepOutput: their encode FINISHED and the file was
      // kept under a name the message gives.
      if (job.outputFile && !opts?.keepOutput) {
        deleteWithRetry(writePathOf(job), 'failed output (error path)')
      }
      // Group bookkeeping — a failure short-circuits the hook for the whole group.
      maybeFireGroupHook(id)
      // Group continues despite errors (preserves the prior archive behavior
      // of trying every file in the folder even if some fail).
      scheduleNext()
      reject(err)
    }
    // Each await in the path below is a window in which a cancel can land
    // with nothing yet to kill: the job's status is the record of it.
    // Checked before every side effect (a status flip, the spawn), so a
    // job cancelled while this path was still preparing never starts an
    // encoder it has no row for (CONV-17). A quit parks running jobs back
    // to 'queued', which reads as "not wanted" here too.
    const stillWanted = () => {
      const s = jobs.get(id)?.status
      return s === 'running' || s === 'downloading'
    }
    ;(async () => {
      try {
        // ── Cloud-hydrate wait ──────────────────────────────────────────────
        // If the input is a cloud placeholder, kick the OS into hydrating it
        // and poll until it's local. Cancel-aware — the cancel IPC flips the
        // flag, the next poll iteration sees it and aborts. Uses the ASYNC
        // attribute check: the old isFileConfirmedLocal was a synchronous
        // PowerShell spawn (up to 5s) every 2s for the whole download,
        // hard-blocking the main process.
        const { checkLocalFiles } = await import('./files')
        const inputIsLocal = async () => (await checkLocalFiles([job.inputFile]))[0]
        if (!(await inputIsLocal())) {
          if (!stillWanted()) return
          setStatus('downloading')
          noteDownloadStart(id)
          const flag = { cancelled: false }
          downloadCancelFlags.set(id, flag)
          // Cancel handler available during the download wait — the cancel IPC
          // looks up cancellers.get(id) and calls it. Cancel is the ONLY
          // control here: cloud hydration has no pause (neither CFAPI nor
          // Synology offer one).
          cancellers.set(id, () => { flag.cancelled = true })
          const hydEv = converterHydrateEvents(id, job.inputFile, jobs.get(id)?.inputSize)
          // Shared wait (see cloudHydrateWait.ts). It replaces the old
          // touch-and-poll plus a flat 6-hour timeout: a live hydrate
          // request hears provider errors, an attribute poll sees
          // completion, and an on-disk growth watch re-nudges a stalled
          // transfer and fails a dead one, so a slow multi-hour recall
          // still passes while a cancelled one no longer sits forever.
          const { waitForCloudFile } = await import('../services/cloudHydrateWait')
          const waited = await waitForCloudFile(job.inputFile, { isCancelled: () => flag.cancelled })
          downloadCancelFlags.delete(id)
          noteDownloadEnd(id)
          if (waited.outcome === 'failed') {
            hydEv.failed(waited.reason)
            handleError(new Error(`Cloud download failed: ${waited.reason}`))
            return
          }
          if (waited.outcome === 'cancelled') {
            // Cancelled is a user action, not an error — handleError painted
            // the row red and lost the Requeue affordance.
            jobs.set(id, { ...jobs.get(id)!, status: 'cancelled' })
            cancellers.delete(id)
            pausers.delete(id)
            resumers.delete(id)
            broadcast('converter:jobStatus', { jobId: id, status: 'cancelled' })
            endJobLog(id, 'cancelled')
            // Abort the OS-level recall too — a dehydrate command cancels
            // an in-progress hydration (the only control CFAPI offers;
            // there is no pause). The streams watcher MUST be paused
            // around the call: its directory handles make Synology reject
            // CfDehydratePlaceholder with 0x80070187 "file in use" — an
            // earlier version skipped the pause and the abort silently
            // failed. Short retries cover the transfer's own transient
            // handles. Best-effort throughout.
            void (async () => {
              try {
                const { pauseStreamsWatcher } = await import('./streams')
                const { dehydratePaths } = await import('../services/cfapi')
                const restartWatcher = await pauseStreamsWatcher()
                try {
                  for (const delay of [0, 1000, 3000]) {
                    if (delay) await new Promise(r => setTimeout(r, delay))
                    const res = await dehydratePaths([job.inputFile], () => {}, () => false)
                    if (res.ok.length > 0 || res.skippedAlreadyOffline.length > 0) return
                  }
                  console.warn('[converter] could not abort hydration for', job.inputFile)
                } finally {
                  restartWatcher()
                }
              } catch (err) {
                console.warn('[converter] hydration abort failed:', err)
              }
            })()
            hydEv.cancelled()
            maybeFireGroupHook(id)
            scheduleNext()
            resolve()
            return
          }
          hydEv.done()
          // Hydrated — re-check the cap before encoding (CONV-2). This
          // job's slot was up for grabs while it sat in 'downloading'
          // (hydration deliberately holds no encode slot), so other jobs
          // may have filled the lanes; barging into 'running' here was
          // the cap leak behind over-cap archive batches. Fall back into
          // the queue as an autoStart job — the scheduler starts it when
          // a slot frees, and the SAME waiter settles the original
          // caller's done promise then.
          if ([...jobs.values()].filter(j => j.id !== id && isActiveJob(j)).length >= getMaxConcurrentConversions()) {
            const cur = jobs.get(id)
            if (cur) {
              jobs.set(id, { ...cur, status: 'queued', autoStart: true })
              persistPendingJobs()
              broadcast('converter:jobStatus', { jobId: id, status: 'queued', autoStart: true })
            }
            cancellers.delete(id)
            // Nothing ran: the log forgets the job until it starts again.
            dropJobLog(id)
            scheduleNext()
            return
          }
          setStatus('running')
        }

        const { runConversion, applyGpuAcceleration, probeFile, parseClipProvenance, conversionProvenanceComment } = await import('../services/ffmpegService')
        let gpuArgs = await applyGpuAcceleration(job.preset.ffmpegArgs)
        // Audio-extraction track selection: prepend an explicit stream map so
        // ffmpeg extracts the chosen audio track rather than its default pick.
        if (job.audioTrackIndex != null) {
          gpuArgs = `-map 0:a:${job.audioTrackIndex} ${gpuArgs}`
        }
        // Stamp archive outputs with a provenance tag in the file's container
        // metadata so the file itself remembers it's been archived (survives
        // moves/renames/_meta.json loss). Detection looks for "Archived
        // Stream" — a generic marker that survives any product-name change.
        if (job.groupCompletionHook?.type === 'archiveMarkAsArchived') {
          const { app } = await import('electron')
          // Quote the whole key=value token: parseArgsString strips only a
          // token's outer quotes, so `encoded_by="..."` shipped the opening
          // quote inside the tag value (seen in a v2.7.0 archive).
          gpuArgs = `${gpuArgs} -metadata "encoded_by=Archived Stream — Stream Manager v${app.getVersion()}"`
        }
        const probed = await probeFile(job.inputFile).catch(() => null)
        // Every other conversion is stamped as the converter's output in the
        // `comment` tag (STR-40), the slot the clip and combine stamps use:
        // MP4 drops `encoded_by`, the archive's tag, and the archive presets
        // write MKV. An input that already carries a clip, short or combine
        // marker keeps it, since that marker already says the app made the
        // file and a converted clip is still a clip; the output inherits it.
        if (job.groupCompletionHook?.type !== 'archiveMarkAsArchived' && !parseClipProvenance(probed?.comment)) {
          gpuArgs = `${gpuArgs} -metadata "comment=${conversionProvenanceComment(app.getVersion())}"`
        }
        const duration = Number(probed?.duration) || 0
        // The output should run as long as the input unless the preset
        // trims (a custom `-t`, `-to`, `-ss` or frame cap); then only the
        // finalized-file checks apply.
        const presetTrims = /(?:^|\s)-(?:t|to|ss|frames(?::\w+)?|fs)\s/.test(gpuArgs)
        expectedDurationSec = presetTrims ? 0 : duration
        // Written as `<output>.tmp` with the container named explicitly; the
        // verified file is renamed into place in handleComplete.
        if (!stillWanted()) return
        const writePath = writePathOf(job)
        const finalArgs = withExplicitMuxer(gpuArgs, job.outputFile)
        startJobLog(id, { encodeArgs: finalArgs, probe: probeForLog(probed), durationSec: duration })
        const result = runConversion(job.inputFile, writePath, finalArgs, duration, handleProgress, handleComplete, handleError, jobOwner(id))
        cancellers.set(id, result.cancel)
        pausers.set(id, result.pause)
        resumers.set(id, result.resume)
      } catch (err: any) {
        handleError(err instanceof Error ? err : new Error(String(err)))
      }
    })()
  }

  return { id, done }
}

/** Group-completion bookkeeping. When all jobs sharing a groupId have
 *  finished AND every one succeeded, fire the configured hook. Any failure
 *  or cancellation short-circuits the hook for the whole group. */
function maybeFireGroupHook(jobId: string): void {
  const job = jobs.get(jobId)
  if (!job?.groupId) return
  const groupJobs = [...jobs.values()].filter(j => j.groupId === job.groupId)
  const finalStates: ConversionJob['status'][] = ['done', 'error', 'cancelled']
  if (groupJobs.some(j => !finalStates.includes(j.status))) return
  // All done — but only fire if every one succeeded.
  // An archive whose output was kept aside (CONV-15) did not replace its
  // file, so it does not count until "Replace anyway" lands: the stream's
  // archived mark is provenance, not a wish.
  const allSucceeded = groupJobs.every(j => j.status === 'done' && (!j.keptOriginal || j.keptOriginal.resolved === 'replaced'))
  if (!allSucceeded) return
  // Find the hook on any job in the group (we copy it onto every group job at
  // submission, so any of them works).
  const hook = groupJobs.find(j => j.groupCompletionHook)?.groupCompletionHook
  if (!hook) return
  fireGroupCompletionHook(hook).catch(err =>
    console.error('[converter] group completion hook failed:', err)
  )
}

// ── CONV-15: archive outputs no smaller than their original ──────────────
// The guard in handleComplete parks such an output as the job's `.tmp`
// (invisible to the files grid and to sync clients) and the row offers
// "Replace anyway" for a window; then the output is discarded. The window
// also ends with the row (removeJob) and with the app
// (prepareConverterForQuit): finished rows do not survive a restart.
const keptOutputTimers = new Map<string, NodeJS.Timeout>()

function keptOutputWindowMs(): number {
  const cfg = getStore().get('config') as { keptLargerOutputMinutes?: number } | undefined
  const minutes = Number(cfg?.keptLargerOutputMinutes)
  return (Number.isFinite(minutes) && minutes > 0 ? minutes : 120) * 60_000
}

function clearKeptOutputTimer(id: string): void {
  const t = keptOutputTimers.get(id)
  if (t) clearTimeout(t)
  keptOutputTimers.delete(id)
}

function fileSizeOrZero(p: string): number {
  try { return fs.statSync(p).size } catch { return 0 }
}

/** Pushes a job's whole record to the renderer, for changes that are more
 *  than a status (kept-original state, final size). */
function broadcastJob(id: string): void {
  const j = jobs.get(id)
  if (j) broadcast('converter:jobUpdated', j)
}

/** The path an archive's output takes over: the input's own path, or the
 *  input renamed to the preset's extension when the container changes
 *  (archiving an .mp4 with an mkv-output preset). */
function finalPathForReplace(job: Pick<ConversionJob, 'inputFile' | 'outputFile'>): string {
  return archiveFinalPath(job.inputFile, job.outputFile)
}

/** Swap a verified archive output into its original's place.
 *
 *  Swap order matters: (1) rename the original aside as a backup, (2) rename
 *  the temp into the final name, (3) delete the backup only after 2
 *  succeeded. Every failure leaves the original recoverable: step 1 failing
 *  touches nothing, step 2 failing renames the backup straight back. The old
 *  unlink-then-rename order permanently lost BOTH copies when a sync
 *  client/AV held a handle at the wrong moment: the unlink succeeded (no
 *  recycle bin), the rename failed, and the error path then deleted the
 *  finished temp too.
 *
 *  On a failure the encode itself SUCCEEDED and verified, which is
 *  potentially hours of work, so instead of deleting the finished output it
 *  is kept as a visible "<name>-archived.<ext>" sibling the user can swap in
 *  manually (or just delete); the returned message says so. Replaces any
 *  previous preserve of the same input; repeat failures would produce the
 *  same content anyway. */
function swapReplaceInput(job: Pick<ConversionJob, 'inputFile' | 'outputFile'>, writePath: string): { ok: true; finalPath: string } | { ok: false; message: string } {
  const outputExt = (job.outputFile.match(/\.[^.]+$/)?.[0] ?? '').toLowerCase()
  const finalPath = finalPathForReplace(job)
  const backupPath = job.inputFile + '.smbak'
  const preserveOutput = (): string => {
    const preservedPath = job.inputFile.replace(/\.[^.]+$/, '') + `-archived${outputExt}`
    try {
      fs.renameSync(writePath, preservedPath)
      return `The finished conversion was kept as "${path.basename(preservedPath)}". Delete the original and rename it to finish manually, without re-encoding.`
    } catch {
      // Temp itself locked: leave it in place and keep trying in the
      // background; it stays a `.tmp` until then.
      renameWithRetry(writePath, preservedPath, 'preserved archive output')
      return `The finished conversion is being kept as "${path.basename(preservedPath)}" (rename pending, the file is still locked).`
    }
  }
  try {
    fs.renameSync(job.inputFile, backupPath)
  } catch (e: any) {
    return { ok: false, message: `Replace failed (original untouched): ${e.message}. ${preserveOutput()}` }
  }
  try {
    fs.renameSync(writePath, finalPath)
  } catch (e: any) {
    try {
      fs.renameSync(backupPath, job.inputFile)
    } catch (restoreErr: any) {
      // Both renames failing back-to-back means the folder is hard locked.
      // Nothing has been deleted: the original is intact under the backup
      // name, so say exactly that.
      return { ok: false, message: `Replace failed and the original could not be renamed back. It is intact as "${path.basename(backupPath)}" in the stream folder. (${e.message}; restore: ${restoreErr.message}) ${preserveOutput()}` }
    }
    return { ok: false, message: `Replace failed: ${e.message}. ${preserveOutput()}` }
  }
  // Success: the replacement is verified and in place, the backup is a
  // duplicate, and archiving exists to reclaim space, so it's a permanent
  // delete (with retries for transient handles). Worst case a .smbak
  // lingers: costs disk, never data.
  deleteWithRetry(backupPath, 'replace-original backup')
  return { ok: true, finalPath }
}

/** The size guard's outcome: the job finishes as 'done' with the original
 *  untouched, the output parked, and the clock running. */
function keepOriginalForLargerOutput(id: string, inputBytes: number, outputBytes: number): void {
  const cur = jobs.get(id)
  if (!cur) return
  const expiresAt = Date.now() + keptOutputWindowMs()
  jobs.set(id, { ...cur, status: 'done', progress: 100, outputSize: outputBytes, keptOriginal: { inputBytes, outputBytes, expiresAt } })
  endJobLog(id, 'done', { outputBytes, keptOriginal: true })
  cancellers.delete(id)
  pausers.delete(id)
  resumers.delete(id)
  downloadCancelFlags.delete(id)
  broadcast('converter:jobComplete', { jobId: id, outputPath: cur.outputFile, outputSize: outputBytes })
  broadcastJob(id)
  clearKeptOutputTimer(id)
  keptOutputTimers.set(id, setTimeout(() => discardKeptOutput(id, 'expired'), expiresAt - Date.now()))
  // Counts as not archived for the stream mark (see maybeFireGroupHook).
  maybeFireGroupHook(id)
}

/** Quit path for a window with no running encode (no confirm dialog, so
 *  prepareConverterForQuit never runs): the kept archive outputs still have
 *  to go, synchronously, because the process is about to end. Anything
 *  locked is left for the next launch's sweep. */
export function discardKeptOutputsForQuit(): void {
  const kept = [...jobs.values()].filter(j => j.keptOriginal && !j.keptOriginal.resolved)
  if (kept.length === 0) return
  const leftovers = (getStore().get(QUIT_PARTIALS_KEY, []) as string[]) || []
  for (const j of kept) {
    clearKeptOutputTimer(j.id)
    const p = writePathOf(j)
    expectSelfWrite(p)
    try { if (fs.existsSync(p)) fs.unlinkSync(p) } catch { leftovers.push(p) }
    noteKeptOutput(j.id, 'discarded', { reason: 'app closed' })
  }
  getStore().set(QUIT_PARTIALS_KEY, [...new Set(leftovers)])
}

function discardKeptOutput(id: string, reason: 'discarded' | 'expired'): void {
  clearKeptOutputTimer(id)
  const j = jobs.get(id)
  if (!j?.keptOriginal || j.keptOriginal.resolved) return
  deleteWithRetry(writePathOf(j), 'kept larger archive output')
  jobs.set(id, { ...j, keptOriginal: { ...j.keptOriginal, resolved: reason } })
  noteKeptOutput(id, reason)
  broadcastJob(id)
}

/** "Replace anyway": the parked output takes the original's place after all. */
function replaceKeptOutput(id: string): void {
  const j = jobs.get(id)
  const kept = j?.keptOriginal
  if (!j || !kept || kept.resolved) return
  clearKeptOutputTimer(id)
  const writePath = writePathOf(j)
  const fail = (message: string): void => {
    jobs.set(id, { ...j, status: 'error', error: message, keptOriginal: { ...kept, resolved: 'discarded' } })
    noteKeptOutput(id, 'discarded', { reason: message })
    broadcast('converter:jobError', { jobId: id, error: message })
    broadcastJob(id)
  }
  if (!fs.existsSync(writePath)) { fail('The kept file is gone; nothing was changed.'); return }
  jobs.set(id, { ...j, status: 'replacing' })
  broadcast('converter:jobStatus', { jobId: id, status: 'replacing' })
  const swap = swapReplaceInput(j, writePath)
  if (!swap.ok) { fail(swap.message); return }
  const replacedBytes = fileSizeOrZero(swap.finalPath)
  jobs.set(id, { ...j, status: 'done', progress: 100, outputSize: replacedBytes, keptOriginal: { ...kept, resolved: 'replaced' } })
  noteKeptOutput(id, 'replaced', { output: swap.finalPath, outputBytes: replacedBytes })
  broadcast('converter:jobStatus', { jobId: id, status: 'done' })
  broadcastJob(id)
  notifyStreamOutput(j.inputFile)
  maybeFireGroupHook(id)
}

async function fireGroupCompletionHook(hook: GroupCompletionHook): Promise<void> {
  if (hook.type === 'archiveMarkAsArchived') {
    // Mark the stream's _meta.json entry as archived. Use metaKey (the
    // folder's relative path) as the canonical key — bare `date` only works
    // for flat layouts without same-day suffixes, and using it elsewhere
    // resurrected a phantom entry at the wrong key on every archive.
    //
    // Skip entirely when no entry exists at the target key. This handles
    // the case where the user deleted the stream while archive jobs were
    // still in flight: their delete should stay deleted, not get
    // resurrected by a late hook firing.
    const { streamsDir, metaKey, date } = hook
    const key = metaKey ?? date
    const allMeta = readAllMeta(streamsDir)
    if (!allMeta[key]) {
      console.log(`[archiveMarkAsArchived] no meta entry at "${key}" — skipping (stream was deleted before archive finished)`)
      return
    }
    allMeta[key] = { ...allMeta[key], archived: true }
    try {
      writeAllMeta(streamsDir, allMeta)
    } catch (err) {
      // Fire-and-forget hook: a failed swap leaves _meta.json intact, so the
      // only casualty is the archived flag. Never let it take the queue down.
      console.error('[archiveMarkAsArchived] meta write failed:', err)
      return
    }
    // Tell the renderer to refresh the streams page. The tmp→final
    // rename's chokidar echo is dropped per-path — notifyStreamOutput
    // announced the final file via expectSelfWrite when the job
    // completed. Scoped to the archived stream in folder mode — the
    // hook's metaKey IS the stream key.
    const scoped = getStreamMode() !== 'dump-folder' && hook.metaKey
      ? { streamKeys: [hook.metaKey] }
      : undefined
    broadcast('streams:changed', scoped)
  }
}

/** Reveal a finished output to the streams UI. While a job runs, its
 *  output is hidden everywhere (inFlightWrites) and its chokidar events are
 *  ignored — which also means the file-close settle events can't be relied
 *  on to announce the finished file. This is the deterministic reveal:
 *  swallow the close echo (expectSelfWrite) and send a streams:changed
 *  scoped to the owning stream (full event for root-level outputs; no-op
 *  for outputs outside the streams dir, which the watcher never covered).
 */
function notifyStreamOutput(finalPath: string): void {
  if (!finalPath) return
  const dir = getStreamsDir()
  if (!dir) return
  const rel = path.relative(path.resolve(dir), path.resolve(finalPath))
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return
  expectSelfWrite(finalPath)
  const key = getStreamMode() !== 'dump-folder' ? streamKeyOfFile(dir, finalPath) : null
  broadcast('streams:changed', key ? { streamKeys: [key] } : undefined)
}

export function getConverterStatus(): { active: boolean; percent: number; label: string } {
  const running = [...jobs.values()].filter(j => j.status === 'running' || j.status === 'queued')
  if (running.length === 0) return { active: false, percent: 0, label: 'Idle' }
  const current = running.find(j => j.status === 'running') ?? running[0]
  const name = current.outputFile.split(/[\\/]/).pop() ?? ''
  const queued = running.length - 1
  const label = queued > 0 ? `${Math.round(current.progress ?? 0)}% — ${name} (+${queued} queued)` : `${Math.round(current.progress ?? 0)}% — ${name}`
  return { active: true, percent: current.progress ?? 0, label }
}

/** True when `filePath` is the OUTPUT of a conversion that is currently
 *  writing (running or mid archive-swap). Both file watchers consult this
 *  (via the inFlightWrites registry) in their ignore functions: watching a
 *  growing ffmpeg output is pure churn, and the write-stability
 *  stat-polling can race a cancelled job's file-handle release into EPERM
 *  errors. */
export function isConverterWritingPath(filePath: string): boolean {
  const target = filePath.replace(/\\/g, '/').toLowerCase()
  for (const j of jobs.values()) {
    // 'paused' counts: the ffmpeg child is suspended but its partial output
    // sits on disk mid-write — listing it surfaced the half-written clip
    // the moment a job was paused. 'downloading' counts for completeness
    // (output usually doesn't exist yet, but the job owns the path).
    const writing = j.status === 'running' || j.status === 'replacing' ||
      j.status === 'paused' || j.status === 'downloading'
    if (!writing) continue
    if (!j.outputFile) continue
    // Both the `.tmp` being written and the final name it will take.
    if (j.outputFile.replace(/\\/g, '/').toLowerCase() === target) return true
    if (writePathOf(j).replace(/\\/g, '/').toLowerCase() === target) return true
  }
  return false
}
registerInFlightWritePredicate(isConverterWritingPath)

export function getActiveConversionCounts(): { running: number; queued: number } {
  let running = 0, queued = 0
  for (const j of jobs.values()) {
    // "Running" for quit-confirm purposes = any job that dying would
    // strand mid-work: encoding, downloading its input, mid archive-swap,
    // or paused (a suspended ffmpeg child dies with the app, leaving
    // __arc_tmp partials). Counting only 'running' let quits kill these
    // silently.
    if (j.status === 'running' || j.status === 'downloading' || j.status === 'replacing' || j.status === 'paused') running++
    else if (j.status === 'queued') queued++
  }
  return { running, queued }
}

/** Where a cancelled job's partial lands when partials are kept: the
 *  output's own name when nothing is there, else a "-partial" sibling. The
 *  rename must never land on an existing file: a re-export under a name
 *  that already exists would otherwise replace the finished file with the
 *  half-written one. */
function keptPartialPath(outputFile: string): string {
  if (!fs.existsSync(outputFile)) return outputFile
  const ext = path.extname(outputFile)
  const base = outputFile.slice(0, outputFile.length - ext.length)
  for (let n = 1; ; n++) {
    const candidate = `${base}-partial${n > 1 ? `-${n}` : ''}${ext}`
    if (!fs.existsSync(candidate)) return candidate
  }
}

/** Cancel a set of jobs as one operation (CONV-17). Every target is marked
 *  cancelled and its process killed BEFORE the scheduler runs, so a slot
 *  freed by the first cannot be handed to a sibling that is about to be
 *  cancelled too; that hand-off was one way cancelling a list left an
 *  encoder running with no row. Jobs that have already ended are skipped.
 *  Returns, per job, the path its partial output was kept under (for the
 *  renderer's delete-the-partial prompt); absent when nothing was kept. */
function cancelJobs(jobIds: string[]): Map<string, string> {
  const kept = new Map<string, string>()
  const targets: ConversionJob[] = []
  for (const jobId of jobIds) {
    const j = jobs.get(jobId)
    const cancel = cancellers.get(jobId)
    if (cancel) {
      try { cancel() } catch (err) { console.warn('[converter] cancel threw:', err) }
      cancellers.delete(jobId)
    }
    pausers.delete(jobId)
    resumers.delete(jobId)
    // Flip the download-wait flag too, in case the job is mid-cloud-hydrate.
    const dlFlag = downloadCancelFlags.get(jobId)
    if (dlFlag) dlFlag.cancelled = true
    if (!j || j.status === 'done' || j.status === 'cancelled' || j.status === 'error') continue
    jobs.set(jobId, { ...j, status: 'cancelled' })
    endJobLog(jobId, 'cancelled')
    // Settle any done-waiter (cancel resolves, it is a user action, not
    // an error) — essential for jobs cancelled while still QUEUED, whose
    // startConversionJob paths never ran to settle it. No-op if the
    // running path already settled. A clip export cancelled while
    // waiting also drops its deferred pipeline.
    settleJobDone(jobId)
    clipRunners.delete(jobId)
    broadcast('converter:jobStatus', { jobId, status: 'cancelled' })
    targets.push(j)
  }
  if (targets.length === 0) return kept
  persistPendingJobs()
  const config = getConfig()
  for (const j of targets) {
    if (!j.outputFile) continue
    // The renderer surfaces (session videos, files grid) hide the output
    // while the job is writing — on cancel the job leaves that state, so
    // tell them to reconcile. When the partial is being auto-deleted,
    // notify AFTER the unlink lands (ffmpeg's handle release can take a
    // few retries) so the rescan sees the file gone rather than briefly
    // listing the dead partial. Scoped to the owning stream when the
    // output lives inside one.
    const notifyStreamsChanged = () => {
      const streamsDir = getStreamsDir()
      const key = streamsDir && getStreamMode() !== 'dump-folder'
        ? streamKeyOfFile(streamsDir, j.outputFile)
        : null
      broadcast('streams:changed', key ? { streamKeys: [key] } : undefined)
    }
    const writePath = writePathOf(j)
    if (j.replaceInput) {
      // For replaceInput jobs the temp output is internal — clean it up
      // unconditionally so we don't leave archive temps behind.
      deleteWithRetry(writePath, 'archive temp file (cancel)')
    } else if (config.autoDeletePartialOnCancel) {
      // Swallow the unlink echo — the callback below is the notify.
      expectSelfWrite(writePath)
      deleteWithRetry(writePath, 'cancelled output', notifyStreamsChanged)
    } else if (fs.existsSync(writePath)) {
      // Partial kept (by config): give the `.tmp` a visible name so the
      // user can find it, then show it. Unverified by design; the user
      // asked for it. A job cancelled before its encoder wrote anything
      // (queued, downloading, or caught in the pre-spawn window) has no
      // partial and nothing to offer.
      const keptPath = keptPartialPath(j.outputFile)
      kept.set(j.id, keptPath)
      renameWithRetry(writePath, keptPath, 'kept partial output')
      notifyStreamsChanged()
    }
  }
  for (const j of targets) maybeFireGroupHook(j.id)
  // Cancellation frees slots — let the scheduler fill them from any group.
  scheduleNext()
  // A kill that missed its target (the cancel landed before the spawn) is
  // caught by the registry's sweep.
  requestOrphanSweep()
  return kept
}

export function registerConverterIPC(): void {
  // Restore queued jobs persisted from a previous session
  restorePendingJobs()
  // Delete partial outputs the previous quit could not (sync-client locks).
  sweepQuitPartials()
  // The conversion log (CONV-4): created, and pruned, before any job can
  // write to it.
  initConversionLog()

  // The History panel of the Converter page (CONV-6): the conversion log as
  // one entry per job, and which of a few files are still where the log
  // says. Looking does not download a file the cloud holds.
  ipcMain.handle('conversionHistory:list', async () => readConversionHistory())
  ipcMain.handle('conversionHistory:exists', async (_event, paths: unknown): Promise<Record<string, boolean>> => {
    const found: Record<string, boolean> = {}
    if (!Array.isArray(paths)) return found
    for (const p of paths.slice(0, 200)) {
      if (typeof p === 'string' && p) found[p] = fs.existsSync(p)
    }
    return found
  })

  ipcMain.handle('converter:getBuiltinPresets', async () => BUILTIN_PRESETS)

  /** Probe the given files for the archive-provenance tag we write into the
   *  container metadata (`encoded_by` containing "Archived Stream").
   *  Returns the subset of paths that are tagged. Cloud placeholders are
   *  excluded — probing them would force a hydrate, which we never want for
   *  a pre-flight check. */
  ipcMain.handle('converter:checkAlreadyArchived', async (_event, paths: string[]): Promise<string[]> => {
    if (!Array.isArray(paths) || paths.length === 0) return []
    const { checkLocalFiles } = await import('./files')
    const localFlags = await checkLocalFiles(paths)
    const eligible = paths.filter((_, i) => localFlags[i])
    if (eligible.length === 0) return []
    const { probeArchiveTag } = await import('../services/ffmpegService')
    // Cap concurrency so a 60-probe pre-flight doesn't overwhelm the system.
    const CONCURRENCY = 4
    const tagged: string[] = []
    let cursor = 0
    const workers = Array.from({ length: Math.min(CONCURRENCY, eligible.length) }, async () => {
      while (cursor < eligible.length) {
        const idx = cursor++
        const p = eligible[idx]
        try {
          const tag = await probeArchiveTag(p)
          if (tag && tag.includes('Archived Stream')) tagged.push(p)
        } catch { /* skip files that fail to probe */ }
      }
    })
    await Promise.all(workers)
    return tagged
  })

  ipcMain.handle('converter:checkEncoderAvailable', async (_event, name: string) => {
    const { checkEncoderAvailable } = await import('../services/ffmpegService')
    return checkEncoderAvailable(name)
  })

  /** The video encoder a preset's arguments resolve to on this machine
   *  (after the hardware swap), so the presets UI can say what will run. */
  ipcMain.handle('converter:describeEncoder', async (_event, ffmpegArgs: string) => {
    const { describeEncoder } = await import('../services/ffmpegService')
    return describeEncoder(ffmpegArgs)
  })

  /** Returns the set of GPU encoder names that actually work on this machine
   *  (probed by invoking each one against a synthetic frame). Differs from
   *  checkEncoderAvailable, which only tells you whether the encoder is
   *  compiled into the binary. */
  ipcMain.handle('converter:detectAvailableEncoders', async (): Promise<string[]> => {
    const { detectAvailableEncoders } = await import('../services/ffmpegService')
    return [...await detectAvailableEncoders()]
  })

  ipcMain.handle('converter:importPreset', async (_event, srcPath: string) => {
    const content = fs.readFileSync(srcPath, 'utf-8')
    const data = JSON.parse(content)
    if (!data.PresetList || !Array.isArray(data.PresetList) || data.PresetList.length === 0) {
      throw new Error('Not a valid HandBrake preset file (no PresetList found).')
    }

    const uid = uuidv4()
    const destPath = path.join(getPresetsDir(), `${uid}.json`)
    fs.copyFileSync(srcPath, destPath)

    const preset = parseHBJson(content, `hb-${uid}`)

    const store = getStore()
    const existing: ConversionPreset[] = store.get('importedPresets', []) as ConversionPreset[]
    store.set('importedPresets', [...existing, preset])

    return preset
  })

  ipcMain.handle('converter:getImportedPresets', async () => {
    const store = getStore()
    const presets = store.get('importedPresets', []) as ConversionPreset[]

    // Heal any stored presets that have empty ffmpegArgs by re-translating from their source JSON
    let changed = false
    const healed = presets.map(p => {
      if (p.ffmpegArgs) return p
      const uid = p.id.replace(/^hb-/, '')
      const jsonPath = path.join(getPresetsDir(), `${uid}.json`)
      try {
        const content = fs.readFileSync(jsonPath, 'utf-8')
        const fresh = parseHBJson(content, p.id)
        changed = true
        return { ...p, ffmpegArgs: fresh.ffmpegArgs, outputExtension: fresh.outputExtension }
      } catch (_) {
        return p
      }
    })

    if (changed) store.set('importedPresets', healed)
    return healed
  })

  ipcMain.handle('converter:deleteImportedPreset', async (_event, id: string) => {
    const store = getStore()
    const presets: ConversionPreset[] = store.get('importedPresets', []) as ConversionPreset[]
    // Clean up the stored JSON file (id = "hb-{uuid}")
    const uid = id.replace(/^hb-/, '')
    const jsonPath = path.join(getPresetsDir(), `${uid}.json`)
    try { fs.unlinkSync(jsonPath) } catch (_) {}
    store.set('importedPresets', presets.filter(p => p.id !== id))
  })

  ipcMain.handle('converter:renameImportedPreset', async (_event, id: string, newName: string) => {
    const store = getStore()
    const presets: ConversionPreset[] = store.get('importedPresets', []) as ConversionPreset[]
    store.set('importedPresets', presets.map(p => p.id === id ? { ...p, name: newName.trim() } : p))
  })

  /** Save a preset built in the simplified editor. Stored alongside imported
   *  presets — same store key, distinguished by `source: 'custom'`. */
  ipcMain.handle('converter:saveCustomPreset', async (_event, preset: ConversionPreset): Promise<string> => {
    const id = preset.id || `custom-${uuidv4()}`
    const stored: ConversionPreset = {
      ...preset,
      id,
      isBuiltin: false,
      source: 'custom',
    }
    const store = getStore()
    const existing = store.get('importedPresets', []) as ConversionPreset[]
    // If an id was provided and already exists, treat as edit (replace in
    // place, preserving order).
    const idx = existing.findIndex(p => p.id === id)
    const next = idx >= 0 ? existing.map((p, i) => i === idx ? stored : p) : [...existing, stored]
    store.set('importedPresets', next)
    return id
  })

  ipcMain.handle('converter:addToQueue', async (_event, job: ConversionJob) => {
    // Through the scheduler, never straight into startConversionJob — the
    // concurrency cap applies to every path (CONV-2). The renderer gets
    // completion via the broadcast 'converter:jobComplete' event as before.
    const { id } = enqueueRunnableJob(job)
    return id
  })

  // Add a batch of jobs (all sharing a groupId) and let the global scheduler
  // start them up to the concurrency cap. The rest enter 'queued' state and
  // start as slots free (handleComplete/handleError → scheduleNext). Used by
  // the archive flow so many files/folders don't all fight for ffmpeg / GPU
  // at once.
  ipcMain.handle('converter:addQueuedGroup', async (_event, jobsList: ConversionJob[]): Promise<string[]> => {
    const ids: string[] = []
    for (const j of jobsList) ids.push(addPendingJob(j))
    // Queue hydrate for every job (capped, so a big batch doesn't storm the
    // cloud-sync probe). Files needing download start hydrating ahead of the
    // encoder; each ensureHydrated fires scheduleNext() on completion. The
    // scheduleNext() below kicks encoding for any already-local files now,
    // up to the concurrency cap (the rest stay queued).
    for (const id of ids) enqueueHydrate(id)
    scheduleNext()
    return ids
  })

  // Start a job that was previously added in the 'queued' state (e.g. from an auto-rule
  // with "Start conversion immediately" unchecked).
  ipcMain.handle('converter:startQueued', async (_event, jobId: string) => {
    const existing = jobs.get(jobId)
    if (!existing || existing.status !== 'queued') return
    // Mark runnable and let the scheduler start it when a slot is free
    // (immediately, if one is) — a direct startConversionJob here was one
    // of the CONV-2 cap bypasses. The autoStart flag also flips the
    // renderer row from its Start button to the waiting state.
    jobs.set(jobId, { ...existing, autoStart: true })
    persistPendingJobs()
    broadcast('converter:jobStatus', { jobId, status: 'queued', autoStart: true })
    enqueueHydrate(jobId)
    scheduleNext()
  })

  ipcMain.handle('converter:addClipToQueue', async (event, params: {
    job: ConversionJob
    clipRegions: Array<{ id: string; inPoint: number; outPoint: number; cropX?: number; cropY?: number; cropScale?: number }>
    cropAspect: 'off' | 'original' | '16:9' | '1:1' | '9:16'
    cropX: number
    videoWidth: number
    videoHeight: number
    bleepRegions: Array<{ id: string; start: number; end: number }>
    bleepVolume: number
    /** Source audio track indices to include in the clip's audio mix.
     *  Omitted / empty / invalid = use every track on the source (the
     *  legacy behavior). Index 0 is the video's first audio track. */
    audioTrackIndices?: number[]
    /** Per-track volume scalar (0–1+ with 1 = unity). Mirrors what the
     *  user set in the audio-controls row during editing. Missing
     *  entries default to 1. Applied via amix weights when multiple
     *  tracks are mixed, or a `volume=` filter for single-track export. */
    audioTrackVolumes?: Record<number, number>
  }) => {
    const { job, clipRegions, cropAspect, cropX, videoWidth, videoHeight, bleepRegions, bleepVolume, audioTrackIndices, audioTrackVolumes } = params
    if (clipRegions.length === 0) return
    const id = job.id || uuidv4()

    const totalDuration = clipRegions.reduce((acc, r) => acc + (r.outPoint - r.inPoint), 0)
    const hasCrop  = cropAspect !== 'off'
    const hasBleep = bleepRegions.length > 0
    const n = clipRegions.length

    const { extractSegmentToFile, runClipConversion, probeFile, applyGpuAcceleration, clipProvenanceComment } = await import('../services/ffmpegService')
    const fileInfo = await probeFile(job.inputFile).catch(() => null)
    const audioTrackCount = fileInfo?.audioTracks?.length ?? 1

    // Resolve which source audio tracks actually feed the clip's mix.
    // Filter out negative / out-of-range entries, dedupe, sort. Empty
    // selection falls back to "every track" so a buggy caller doesn't
    // accidentally produce a silent clip.
    const requestedAudio = (audioTrackIndices ?? []).filter(
      i => Number.isInteger(i) && i >= 0 && i < audioTrackCount,
    )
    const dedupedAudio = Array.from(new Set(requestedAudio)).sort((a, b) => a - b)
    const selectedAudioIndices = dedupedAudio.length > 0
      ? dedupedAudio
      : Array.from({ length: audioTrackCount }, (_, i) => i)
    const hasMultiTrack = selectedAudioIndices.length > 1

    // Resolve the target aspect ratio (width / height). 'original' uses the video's native ratio.
    const videoAspect = videoWidth / videoHeight
    const ar =
      cropAspect === '16:9' ? 16 / 9 :
      cropAspect === '9:16' ? 9 / 16 :
      cropAspect === '1:1'  ? 1 :
      videoAspect  // 'original' / 'off'

    // Max crop box at scale=1 — snugly fits within the video, limited by whichever dim matches the aspect.
    let maxCropW: number, maxCropH: number
    if (ar > videoAspect) { maxCropW = videoWidth;  maxCropH = videoWidth / ar }
    else                  { maxCropH = videoHeight; maxCropW = videoHeight * ar }

    // Compute per-region crop geometry.
    const regionCrops = clipRegions.map(r => {
      const rCropX = r.cropX ?? cropX
      const rCropY = r.cropY ?? 0.5
      const rScale = r.cropScale ?? 1
      const rCropW = Math.floor(maxCropW * rScale / 2) * 2
      const rCropH = Math.floor(maxCropH * rScale / 2) * 2
      const rOffsetX = Math.floor(rCropX * (videoWidth - rCropW) / 2) * 2
      const rOffsetY = Math.floor(rCropY * (videoHeight - rCropH) / 2) * 2
      return { cropW: rCropW, cropH: rCropH, offsetX: rOffsetX, offsetY: rOffsetY }
    })
    // Unified output dims = largest cropped size (i.e. scale=1 region if any exists). Other segments
    // get upscaled to match. This keeps all segments the same resolution for concat.
    const outW = regionCrops.length > 0 ? Math.max(...regionCrops.map(c => c.cropW)) : Math.floor(maxCropW / 2) * 2
    const outH = regionCrops.length > 0 ? Math.max(...regionCrops.map(c => c.cropH)) : Math.floor(maxCropH / 2) * 2
    const sampleRate  = fileInfo?.audioTracks?.[0]?.sampleRate ?? 48000

    // Honor the selected preset's ffmpeg args. The clip pipeline runs every
    // segment through a filter_complex (trim, optional crop, optional bleep,
    // concat) which produces decoded [vout]/[aout] streams — those can only
    // be encoded, never stream-copied. So a preset that asks for `-c:v copy`
    // or `-c:a copy` is fundamentally incompatible here and we surface a
    // clear error instead of silently falling back. Audio-only presets
    // (`-vn`) are also rejected since the filter graph always emits a video
    // output. When no preset is selected the previous hardcoded defaults
    // (libx264 CRF 18 + AAC 192k) apply as a sensible baseline.
    //
    // -bf 0: disable B-frames — prevents DTS/PTS ordering confusion at concat boundaries.
    // -g 60: keyframe every 60 frames — simpler than `expr:` and works on GPU encoders.
    // Both are appended after the preset args so they win against any
    // preset-supplied values (last writer wins in ffmpeg arg parsing).
    const DEFAULT_CLIP_CODEC_ARGS = '-c:v libx264 -crf 18 -preset fast -c:a aac -b:a 192k -ac 2'
    const CONCAT_SAFETY_ARGS = '-bf 0 -g 60'
    const presetArgsRaw = (job.preset?.ffmpegArgs ?? '').trim()
    // Strip `-map ...` directives — the filter_complex outputs are explicit
    // and we always map [vout] + [aout]. Any -map in the preset would be a
    // duplicate or, worse, a reference to nonexistent input streams (since
    // the input files are now temp MKVs in tempDir, not the source).
    const stripMapDirectives = (args: string): string => {
      const toks = args.split(/\s+/).filter(Boolean)
      const out: string[] = []
      for (let i = 0; i < toks.length; i++) {
        if (toks[i] === '-map') { i++; continue }
        out.push(toks[i])
      }
      return out.join(' ')
    }
    const presetArgs = stripMapDirectives(presetArgsRaw)
    const hasVideoCopy = /(?:^|\s)(?:-c:v|-vcodec)\s+copy(?:\s|$)/.test(presetArgs)
    const hasAudioCopy = /(?:^|\s)(?:-c:a|-acodec)\s+copy(?:\s|$)/.test(presetArgs)
    const isAudioOnly  = /(?:^|\s)-vn(?:\s|$)/.test(presetArgs)
    const baseCodecArgs = presetArgs || DEFAULT_CLIP_CODEC_ARGS
    const rawCodecArgs = `${baseCodecArgs} ${CONCAT_SAFETY_ARGS}`
    const gpuCodecArgs = await applyGpuAcceleration(rawCodecArgs)
    const outputArgs = ['-map', '[vout]', '-map', '[aout]', ...gpuCodecArgs.split(/\s+/).filter(Boolean)]
    // Stamp a clip-provenance marker into the output's `comment` container tag
    // so the file is still recognizable as an app-exported clip/short after a
    // move out of its folder or loss of _meta.json — the fallback identifier the
    // size/aspect classifier reads when there's no clipOf entry. Category mirrors
    // clip:tagExport (9:16 crop → short, otherwise clip).
    const clipCategory: 'clip' | 'short' = cropAspect === '9:16' ? 'short' : 'clip'
    outputArgs.push('-metadata', `comment=${clipProvenanceComment(clipCategory, app.getVersion())}`)

    // Register queued + runnable so it appears in the UI immediately and
    // the SCHEDULER decides when it runs (CONV-2 follow-up: clip exports
    // used to start instantly regardless of the concurrency cap). The
    // pipeline below is wrapped as a deferred runner that scheduleNext()
    // invokes when a slot is free.
    const newJob: ConversionJob = { ...withInputSize(job), id, status: 'queued', progress: 0, autoStart: true, isClipExport: true }
    jobs.set(id, newJob)
    broadcastJobAdded(newJob)

    const win = BrowserWindow.fromWebContents(event.sender)

    // outputBytes: what the encoder has written so far, for the size beside
    // the output name and the row's final-size estimate. A clip export
    // reported neither, so its row said "estimating…" until the end and
    // showed no size once done (CONV-32).
    const sendProgress = (percent: number, outputBytes?: number) => {
      const j = jobs.get(id)
      if (j) jobs.set(id, { ...j, progress: percent })
      if (win && !win.isDestroyed()) win.webContents.send('converter:jobProgress', { jobId: id, percent, outputBytes })
      noteJobProgress(id, percent)
    }
    const onComplete = () => {
      const outputSize = fileSizeOrZero(job.outputFile)
      jobs.set(id, { ...jobs.get(id)!, status: 'done', progress: 100, outputSize })
      endJobLog(id, 'done', { outputBytes: outputSize })
      cancellers.delete(id); pausers.delete(id); resumers.delete(id)
      if (win && !win.isDestroyed()) win.webContents.send('converter:jobComplete', { jobId: id, outputPath: job.outputFile, outputSize })
      notifyStreamOutput(job.outputFile)
      // Free the slot for whatever's waiting — finished exports never used
      // to kick the scheduler, leaving queued jobs sitting.
      scheduleNext()
    }
    const onError = (err: Error) => {
      jobs.set(id, { ...jobs.get(id)!, status: 'error', error: err.message })
      endJobLog(id, 'error', { error: err.message })
      // Into the app log (IDEA-6), as a failed conversion is.
      console.error(`[converter] clip export ${id} failed: ${err.message}`)
      cancellers.delete(id); pausers.delete(id); resumers.delete(id)
      if (win && !win.isDestroyed()) win.webContents.send('converter:jobError', { jobId: id, error: err.message })
      scheduleNext()
    }

    // Reject incompatible presets after onError is wired so the user sees
    // the failure in the converter page exactly like any other job error.
    if (hasVideoCopy || hasAudioCopy) {
      onError(new Error(
        `Stream-copy presets (-c:v copy / -c:a copy) can't be used for clip exports — clips are always re-encoded because of trim/crop/bleep filters. Pick an encoding preset instead.`
      ))
      return id
    }
    if (isAudioOnly) {
      onError(new Error(
        `Audio-only presets (-vn) aren't supported for clip exports. Pick a video-capable preset.`
      ))
      return id
    }

    // Everything below is the actual pipeline, deferred until the scheduler
    // grants an encode slot (the body keeps its original indentation to
    // keep the wrap reviewable). Skips silently if the job was cancelled
    // or removed while waiting.
    const runClipJob = async () => {
    const atStart = jobs.get(id)
    if (!atStart || atStart.status !== 'queued') return
    jobs.set(id, { ...atStart, status: 'running' })
    broadcast('converter:jobStatus', { jobId: id, status: 'running' })
    win?.webContents.send('converter:jobProgress', { jobId: id, percent: 0 })
    // The log's start line covers both phases: the segment copies below
    // and the encode that joins them.
    openJobLog(id, jobLogFields(atStart))
    startJobLog(id, { encodeArgs: outputArgs.join(' '), probe: probeForLog(fileInfo), durationSec: totalDuration })

    // Temp directory — one MKV per segment will be stream-copied here
    const tempDir = path.join(os.tmpdir(), `sm-clip-${id}`)
    fs.mkdirSync(tempDir, { recursive: true })

    const cleanup = () => {
      try { fs.rmSync(tempDir, { recursive: true, force: true }) } catch (_) {}
    }

    let cancelled = false
    let currentKill: () => void = () => {}

    // Install canceller early so the user can cancel during extraction
    const installCanceller = (kill: () => void) => {
      currentKill = kill
      cancellers.set(id, () => {
        cancelled = true
        currentKill()
        cleanup()
        const j = jobs.get(id)
        if (j) jobs.set(id, { ...j, status: 'cancelled' })
        endJobLog(id, 'cancelled')
        cancellers.delete(id); pausers.delete(id); resumers.delete(id)
        scheduleNext()
      })
    }
    installCanceller(() => {})
    pausers.set(id, () => {})  // no-op during extraction phase
    resumers.set(id, () => {}) // no-op during extraction phase

    // ── Phase 1: Stream-copy each segment to a temp file (I/O speed) ─────────
    // After extraction we probe each temp file to get its actual start_time.
    // FFmpeg subtracts start_time from all PTS values before passing them to the
    // filtergraph, so trim/atrim must use (absTime - tempStartTime), not absTime.
    const tempFiles: string[] = []
    const tempStartTimes: number[] = []
    try {
      for (let i = 0; i < n; i++) {
        if (cancelled) { cleanup(); return }
        const { inPoint, outPoint } = clipRegions[i]
        const tempFile = path.join(tempDir, `seg_${i}.mkv`)
        tempFiles.push(tempFile)

        const { promise, kill } = extractSegmentToFile(job.inputFile, tempFile, inPoint, outPoint, jobOwner(id))
        installCanceller(kill)
        await promise
        installCanceller(() => {})

        // Probe the temp file to get the actual container start_time
        const tempInfo = await probeFile(tempFile).catch(() => null)
        tempStartTimes.push(tempInfo?.startTime ?? 0)
      }
    } catch (err) {
      if (!cancelled) { cleanup(); onError(err as Error) }
      return
    }

    if (cancelled) { cleanup(); return }

    // ── Build filter_complex (after Phase 1 so tempStartTimes are known) ─────
    const fcParts: string[] = []

    for (let i = 0; i < n; i++) {
      const { inPoint, outPoint } = clipRegions[i]
      const ts = tempStartTimes[i]
      const trimStart = Math.max(0, inPoint - ts)
      const trimEnd   = outPoint - ts

      let vChain = `[${i}:v]trim=start=${trimStart}:end=${trimEnd},setpts=PTS-STARTPTS`
      if (hasCrop) {
        const rc = regionCrops[i]
        vChain += `,crop=${rc.cropW}:${rc.cropH}:${rc.offsetX}:${rc.offsetY}`
        // Normalize all segments to the same output dims so the concat filter accepts them
        if (rc.cropW !== outW || rc.cropH !== outH) {
          vChain += `,scale=${outW}:${outH}`
        }
        // Force square pixels — scale/crop can leave inherited SAR values that don't match
        // between segments, which would fail concat even when width/height agree.
        vChain += ',setsar=1'
      }
      fcParts.push(`${vChain}[v${i}]`)

      // Build the per-segment audio source. Single selected track →
      // map it directly; multiple → amix the chosen subset (not every
      // track on the source, so unchecked tracks really are excluded).
      // Per-track volume is applied via amix `weights=` when mixing, or
      // a `volume=` filter when a single track is exported alone. A
      // missing entry in the volume map defaults to 1.0 (unity).
      const volFor = (idx: number) => {
        const v = audioTrackVolumes?.[idx]
        return typeof v === 'number' && isFinite(v) ? Math.max(0, v) : 1
      }
      let audioIn: string
      if (hasMultiTrack) {
        const trackInputs = selectedAudioIndices.map(t => `[${i}:a:${t}]`).join('')
        const weights = selectedAudioIndices.map(t => volFor(t).toFixed(4)).join(' ')
        // weights= preserves relative loudness between tracks; normalize=0
        // keeps the mix from being scaled down by inputs count.
        fcParts.push(`${trackInputs}amix=inputs=${selectedAudioIndices.length}:weights=${weights}:normalize=0:duration=first[amix${i}]`)
        audioIn = `[amix${i}]`
      } else {
        const t = selectedAudioIndices[0]
        const v = volFor(t)
        if (Math.abs(v - 1) < 0.001) {
          audioIn = `[${i}:a:${t}]`
        } else {
          fcParts.push(`[${i}:a:${t}]volume=${v.toFixed(4)}[vol${i}]`)
          audioIn = `[vol${i}]`
        }
      }

      let aChain = `${audioIn}atrim=start=${trimStart}:end=${trimEnd},asetpts=PTS-STARTPTS`

      const segDur    = outPoint - inPoint
      const segBleeps = bleepRegions.filter(b => b.end > inPoint && b.start < outPoint)
      if (hasBleep && segBleeps.length > 0) {
        const betweenExpr = segBleeps
          .map(b => `between(t,${Math.max(0, b.start - inPoint).toFixed(3)},${Math.min(outPoint - inPoint, b.end - inPoint).toFixed(3)})`)
          .join('+')
        const notExpr = `not(${betweenExpr})`
        const bExpr   = `${bleepVolume.toFixed(4)}*(${betweenExpr})`
        fcParts.push(`${aChain}[atrimmed${i}]`)
        fcParts.push(`[atrimmed${i}]volume=volume='${notExpr}':eval=frame[muted${i}]`)
        // Explicit sample_rate and duration so the sine source exactly matches
        // the segment audio — prevents sample-count drift that causes a freeze at the cut point
        fcParts.push(`sine=frequency=1000:sample_rate=${sampleRate}:duration=${segDur.toFixed(3)}[sine${i}]`)
        fcParts.push(`[sine${i}]volume=volume='${bExpr}':eval=frame[bleep${i}]`)
        // duration=first: output ends when muted (atrim-derived, exact duration) ends
        fcParts.push(`[muted${i}][bleep${i}]amix=inputs=2:normalize=0:duration=first[a${i}]`)
      } else {
        fcParts.push(`${aChain}[a${i}]`)
      }
    }

    const concatInputs = Array.from({ length: n }, (_, i) => `[v${i}][a${i}]`).join('')
    fcParts.push(`${concatInputs}concat=n=${n}:v=1:a=1[vout][aout]`)
    const filterComplex = fcParts.join(';')

    if (cancelled) { cleanup(); return }

    // ── Phase 2: Encode using filter_complex on the small temp files ──────────
    // Written as `<output>.tmp` with the container named explicitly, read
    // back against the expected length, then renamed into place (replacing
    // a previous export of the same name, as the old `-y` write did).
    const clipWritePath = writePathOf(job)
    const clipMuxer = muxerForPath(job.outputFile)
    const result = runClipConversion({
      inputFiles: tempFiles,
      outputFile: clipWritePath,
      filterComplex,
      outputArgs: clipMuxer ? [...outputArgs, '-f', clipMuxer] : outputArgs,
      totalDuration,
      onProgress: sendProgress,
      onComplete: () => { void (async () => {
        cleanup()
        const check = await verifyFinishedOutput(clipWritePath, totalDuration)
        if (!check.ok) {
          onError(new Error(`Output check failed: ${check.reason}. The file was kept as "${path.basename(clipWritePath)}" for inspection.`))
          return
        }
        try {
          await commitOutput(clipWritePath, job.outputFile, { replaceExisting: true })
        } catch (e: any) {
          onError(new Error(`The finished clip could not be renamed into place (${e.message}). It was kept as "${path.basename(clipWritePath)}".`))
          return
        }
        onComplete()
      })() },
      onError:    (err) => { cleanup(); deleteWithRetry(clipWritePath, 'failed clip export'); onError(err) },
      owner: jobOwner(id),
    })

    // Update canceller and pause/resume to control the encoding process
    installCanceller(result.cancel)
    pausers.set(id, result.pause)
    resumers.set(id, result.resume)
    }

    clipRunners.set(id, () => {
      runClipJob().catch(err => onError(err instanceof Error ? err : new Error(String(err))))
    })
    scheduleNext()
    return id
  })

  ipcMain.handle('converter:cancelJob', async (_event, jobId: string): Promise<string | null> => {
    return cancelJobs([jobId]).get(jobId) ?? null
  })

  // Cancel every job belonging to a group. Useful for the archive-batch UI's
  // single "Cancel all" button so the user doesn't have to hit cancel N times.
  ipcMain.handle('converter:cancelGroup', async (_event, groupId: string) => {
    cancelJobs([...jobs.values()].filter(j => j.groupId === groupId).map(j => j.id))
  })

  // Cancel everything that has not ended: the Converting card's Cancel all
  // (CONV-17). A job mid archive-swap ('replacing') is left to finish: the
  // swap is a few renames, and interrupting it is how originals get lost.
  ipcMain.handle('converter:cancelAll', async (): Promise<number> => {
    const ids = [...jobs.values()]
      .filter(j => j.status === 'queued' || j.status === 'downloading' || j.status === 'running' || j.status === 'paused')
      .map(j => j.id)
    cancelJobs(ids)
    return ids.length
  })

  ipcMain.handle('converter:pauseJob', async (_event, jobId: string) => {
    pausers.get(jobId)?.()
    const j = jobs.get(jobId)
    if (j) {
      jobs.set(jobId, { ...j, status: 'paused' })
      noteJobPaused(jobId)
      // Broadcast the change — "Pause all" loops this IPC with no local
      // state update of its own, so without the event nothing in the UI
      // moved even though the jobs were genuinely suspended.
      broadcast('converter:jobStatus', { jobId, status: 'paused' })
    }
  })

  ipcMain.handle('converter:resumeJob', async (_event, jobId: string) => {
    resumers.get(jobId)?.()
    const j = jobs.get(jobId)
    if (j) {
      jobs.set(jobId, { ...j, status: 'running' })
      noteJobResumed(jobId)
      broadcast('converter:jobStatus', { jobId, status: 'running' })
    }
  })

  ipcMain.handle('converter:getJobs', async () => Array.from(jobs.values()))

  // Delete guards: report whether a file (or anything under a stream folder) is
  // currently held by an in-flight conversion job, so the Streams page can block
  // its deletion the way the OS refuses to delete an open file. The main-process
  // jobs Map is the source of truth (the renderer's ConversionContext copy can
  // lag), so these are the authoritative pre-delete check.
  const inUse = (job: ConversionJob): boolean => IN_USE_STATUSES.has(job.status)
  const norm = (p: string): string => p.replace(/\\/g, '/').replace(/\/+$/, '')
  ipcMain.handle('converter:isPathInUse', async (_event, filePath: string): Promise<boolean> => {
    const target = norm(filePath)
    return Array.from(jobs.values()).some(j => inUse(j) && norm(j.inputFile) === target)
  })
  ipcMain.handle('converter:isFolderInUse', async (_event, folderPath: string): Promise<boolean> => {
    const root = norm(folderPath)
    const prefix = root + '/'
    return Array.from(jobs.values()).some(j => {
      if (!inUse(j)) return false
      const inp = norm(j.inputFile)
      return inp === root || inp.startsWith(prefix)
    })
  })

  // Forget a job entirely — drops it from the in-memory map (which survives
  // renderer reloads) and the persisted pending queue, so a removed job doesn't
  // reappear after a Ctrl+R / restart. Refuses to remove a job that's still in
  // flight; the caller should cancel it first.
  // CONV-15: settle an archive output kept because it was no smaller than
  // its original. 'replace' swaps it in now; 'discard' deletes it.
  ipcMain.handle('converter:resolveKeptOutput', async (_event, jobId: string, action: 'replace' | 'discard') => {
    if (action === 'discard') discardKeptOutput(jobId, 'discarded')
    else replaceKeptOutput(jobId)
  })

  ipcMain.handle('converter:removeJob', async (_event, jobId: string) => {
    const j = jobs.get(jobId)
    if (!j) return
    if (j.status === 'running' || j.status === 'downloading' || j.status === 'replacing' || j.status === 'paused') return
    // A kept archive output (CONV-15) goes with its row.
    if (j.keptOriginal && !j.keptOriginal.resolved) discardKeptOutput(jobId, 'discarded')
    jobs.delete(jobId)
    cancellers.delete(jobId)
    pausers.delete(jobId)
    resumers.delete(jobId)
    downloadCancelFlags.delete(jobId)
    // A removed queued job will never run — settle any done-waiter so an
    // auto-rule (or other caller) awaiting it doesn't hang forever, and
    // drop any deferred clip pipeline.
    settleJobDone(jobId)
    clipRunners.delete(jobId)
    // Unconditional: the persisted queue must reflect every removal (a
    // job removed as 'cancelled' could still have a stale queued snapshot
    // in the store from before its downloading transition — the ghost-job
    // bug where removed items reappeared after a restart).
    persistPendingJobs()
  })
}
