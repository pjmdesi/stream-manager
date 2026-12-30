// The conversion history as a list (CONV-6).
//
// The conversion log (src/main/services/conversionLog.ts) holds two records
// for every job the app ran, a `start` and an `end` with the same id, and a
// third, `kept`, when an output that came out larger than its original was
// kept beside it and that was settled later (CONV-34). This turns those
// records into one entry per job, newest first, for the History panel of
// the Converter page. Pure, with tests: the log is a plain file a person
// can edit, so nothing in a record is taken on trust.

import { HOME_MARK } from './logScrub'

export type HistoryKind = 'conversion' | 'archive' | 'clip-export' | 'combine'
/** How a job ended. `interrupted`: the app closed, or did not live to
 *  write the job's end. */
export type HistoryOutcome = 'done' | 'error' | 'cancelled' | 'interrupted'
/** What became of an output that was kept beside its original. */
export type KeptOutcome = 'replaced' | 'discarded' | 'expired'

export interface HistoryInput {
  path: string
  bytes?: number
  durationSec?: number
  width?: number
  height?: number
  videoCodec?: string
  fps?: number
  audioTracks?: number
}

export interface HistoryEntry {
  id: string
  kind: HistoryKind
  outcome: HistoryOutcome
  /** The key of the stream the job's file belongs to, when it has one. */
  stream: string | null
  inputs: HistoryInput[]
  /** Where the result is, or was to be. */
  output: string
  presetName: string | null
  videoEncoder: string | null
  audioEncoder: string | null
  /** The moment the entry is listed by: the job's end, or its start when
   *  it has no end. Milliseconds. */
  at: number
  startedAt: string | null
  endedAt: string | null
  error?: string
  reason?: string
  /** How far a job that did not finish got. */
  percent?: number
  encodeSec?: number
  pausedSec?: number
  downloadSec?: number
  /** Media seconds per encoder second. */
  speed?: number
  outputBytes?: number
  /** The output came out larger than the original, so the original stayed. */
  keptOriginal?: boolean
  /** What became of that output, once it was settled. */
  kept?: KeptOutcome
}

const KINDS: readonly string[] = ['conversion', 'archive', 'clip-export', 'combine']
const OUTCOMES: readonly string[] = ['done', 'error', 'cancelled', 'interrupted']
const KEPT: readonly string[] = ['replaced', 'discarded', 'expired']

const text = (v: unknown): string | undefined => (typeof v === 'string' && v !== '' ? v : undefined)
const count = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined)
const part = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {})
const moment = (v: unknown): number | undefined => {
  const t = typeof v === 'string' ? Date.parse(v) : NaN
  return Number.isFinite(t) ? t : undefined
}

/** Where an archive's result ends up: in its original's place, under the
 *  original's name with the result's extension. The one rule for it, used
 *  by the converter when it swaps the files and here for records that an
 *  older version wrote with the temporary file's name. */
export function archiveFinalPath(inputPath: string, outputPath: string): string {
  const inputExt = (inputPath.match(/\.[^.\\/]+$/)?.[0] ?? '').toLowerCase()
  const outputExt = (outputPath.match(/\.[^.\\/]+$/)?.[0] ?? '').toLowerCase()
  if (inputExt === outputExt) return inputPath
  return inputExt ? inputPath.slice(0, -inputExt.length) + outputExt : inputPath + outputExt
}

/** True for the name the Streams page gives an archive's working file. */
const isArchiveWorkFile = (path: string): boolean => /__arc_tmp\.[^.\\/]+$/i.test(path)

/** A path of the log with the user's folder put back in place of its mark. */
export function expandHome(path: string, home: string): string {
  if (!home || !path.startsWith(HOME_MARK)) return path
  const rest = path.slice(HOME_MARK.length)
  if (rest !== '' && !/^[\\/]/.test(rest)) return path
  return home.replace(/[\\/]+$/, '') + rest
}

function inputsOf(v: unknown): HistoryInput[] {
  if (!Array.isArray(v)) return []
  const inputs: HistoryInput[] = []
  for (const item of v) {
    const r = part(item)
    const path = text(r.path)
    if (!path) continue
    inputs.push({
      path,
      bytes: count(r.bytes),
      durationSec: count(r.durationSec),
      width: count(r.width),
      height: count(r.height),
      videoCodec: text(r.videoCodec),
      fps: count(r.fps),
      audioTracks: count(r.audioTracks),
    })
  }
  return inputs
}

/** One entry per job from the log's records, newest first. `running` holds
 *  the ids of jobs that are under way right now: they have a start and no
 *  end yet, and are no history. `home` is the user's folder, put back into
 *  the paths. */
export function historyEntries(records: readonly unknown[], running: ReadonlySet<string> = new Set(), home = ''): HistoryEntry[] {
  const starts = new Map<string, Record<string, unknown>>()
  const ends = new Map<string, Record<string, unknown>>()
  const kepts = new Map<string, Record<string, unknown>>()
  const order: string[] = []
  for (const record of records) {
    const r = part(record)
    const id = text(r.id)
    if (!id) continue
    const into = r.event === 'start' ? starts : r.event === 'end' ? ends : r.event === 'kept' ? kepts : null
    if (!into) continue
    if (!starts.has(id) && !ends.has(id) && !kepts.has(id)) order.push(id)
    into.set(id, r)
  }

  const entries: HistoryEntry[] = []
  for (const id of order) {
    const start = starts.get(id)
    const end = ends.get(id)
    // The end repeats what the start said, so it reads on its own.
    const told = end ?? start
    if (!told) continue
    if (!end && running.has(id)) continue
    if (typeof told.kind !== 'string' || !KINDS.includes(told.kind)) continue
    const output = text(told.output)
    if (!output) continue
    const kind = told.kind as HistoryKind
    const outcome: HistoryOutcome = end && typeof end.outcome === 'string' && OUTCOMES.includes(end.outcome) ? end.outcome as HistoryOutcome : 'interrupted'
    const inputs = inputsOf(told.inputs)
    const at = moment(end?.endedAt) ?? moment(end?.time) ?? moment(start?.startedAt) ?? moment(start?.time)
    if (at === undefined) continue
    const preset = part(told.preset)
    const encode = part(told.encode)
    const firstInput = inputs[0]?.path

    const entry: HistoryEntry = {
      id,
      kind,
      outcome,
      stream: text(told.stream) ?? null,
      inputs,
      // An older version wrote an archive's working file here.
      output: kind === 'archive' && firstInput && isArchiveWorkFile(output) ? archiveFinalPath(firstInput, output) : output,
      presetName: text(preset.name) ?? null,
      videoEncoder: text(encode.videoEncoder) ?? null,
      audioEncoder: text(encode.audioEncoder) ?? null,
      at,
      startedAt: text(told.startedAt) ?? text(start?.startedAt) ?? null,
      endedAt: text(end?.endedAt) ?? null,
    }
    if (end) {
      entry.error = text(end.error)
      entry.reason = text(end.reason)
      entry.percent = count(end.percent)
      entry.encodeSec = count(end.encodeSec)
      entry.pausedSec = count(end.pausedSec)
      entry.downloadSec = count(end.downloadSec)
      entry.speed = count(end.speed)
      entry.outputBytes = count(end.outputBytes)
      if (end.keptOriginal === true) entry.keptOriginal = true
    }
    const kept = kepts.get(id)
    if (kept && entry.keptOriginal && typeof kept.outcome === 'string' && KEPT.includes(kept.outcome)) {
      entry.kept = kept.outcome as KeptOutcome
      if (entry.kept === 'replaced') {
        entry.output = text(kept.output) ?? entry.output
        entry.outputBytes = count(kept.outputBytes) ?? entry.outputBytes
      }
      entry.reason = text(kept.reason) ?? entry.reason
    }
    if (home) {
      entry.output = expandHome(entry.output, home)
      entry.inputs = entry.inputs.map(input => ({ ...input, path: expandHome(input.path, home) }))
    }
    entries.push(entry)
  }
  // Newest first; jobs of the same moment keep the order of the file.
  return entries.map((entry, i) => ({ entry, i })).sort((a, b) => b.entry.at - a.entry.at || a.i - b.i).map(x => x.entry)
}
