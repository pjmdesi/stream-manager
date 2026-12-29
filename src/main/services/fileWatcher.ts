import chokidar, { FSWatcher } from 'chokidar'
import micromatch from 'micromatch'
import path from 'path'
import fs from 'fs'
import { pipeline } from 'stream/promises'
import { createReadStream, createWriteStream } from 'fs'
import { Transform } from 'stream'
import { getStreamsDir, getStreamMode } from '../ipc/store'
import { isInFlightWrite } from './inFlightWrites'
import { unlinkWithRetry } from './unlinkWithRetry'
import { isStreamFolderName, streamFolderDate, streamFolderIndex, dateInName, recordingStart } from '../../shared/streamKey'
import { logRule } from './rulesLog'

const PROGRESS_THROTTLE_MS = 250

async function copyWithProgress(
  src: string,
  dest: string,
  onProgress: (pct: number) => void,
  signal?: AbortSignal
): Promise<void> {
  const { size } = await fs.promises.stat(src)
  let transferred = 0
  let lastEmit = 0

  const tracker = new Transform({
    transform(chunk, _enc, cb) {
      transferred += chunk.length
      const now = Date.now()
      if (now - lastEmit >= PROGRESS_THROTTLE_MS) {
        lastEmit = now
        onProgress(size > 0 ? Math.round((transferred / size) * 100) : 0)
      }
      cb(null, chunk)
    }
  })

  onProgress(0)
  await pipeline(createReadStream(src), tracker, createWriteStream(dest), { signal })
  onProgress(100)
}

/** Walk streamsDir recursively (capped depth) and return the absolute path
 *  of the stream folder matching `date`. Handles arbitrary intermediate
 *  layers (year, year/month, etc.) by recursing into any directory whose
 *  name doesn't itself look like a stream folder.
 *  Prefers the base folder (e.g. `2026-04-01`) over suffixed variants
 *  (`2026-04-01-2`, …) so new files land with the day's primary stream. */
function findDatedFolderRecursive(streamsDir: string, date: string, maxDepth = 5, pick: 'base' | 'latest' = 'base'): string | null {
  const matches: { path: string; idx: number }[] = []
  const walk = (dir: string, depth: number) => {
    if (depth > maxDepth) return
    let entries: fs.Dirent[]
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      if (!e.isDirectory()) continue
      if (e.name.startsWith('_') || e.name.startsWith('.')) continue
      const full = path.join(dir, e.name)
      if (isStreamFolderName(e.name)) {
        if (streamFolderDate(e.name) === date) {
          matches.push({ path: full, idx: streamFolderIndex(e.name) })
        }
        // Don't recurse into stream folders looking for nested stream folders.
        continue
      }
      walk(full, depth + 1)
    }
  }
  walk(streamsDir, 0)
  if (matches.length === 0) return null
  // 'base' picks the day's primary stream (2026-04-01 over 2026-04-01-2);
  // 'latest' picks the day's LAST stream — the cross-midnight fallback
  // wants the session that was still running when the day rolled over.
  matches.sort((a, b) => pick === 'latest' ? b.idx - a.idx : a.idx - b.idx)
  return matches[0].path
}

// ── Cross-midnight overflow ──────────────────────────────────────────────────
// A session that runs past 00:00 produces a second recording stamped with
// the NEW date (OBS names files by recording start). Auto-date matching
// used to look for a stream item on that new date, find nothing, and fail
// — the file belongs to the PREVIOUS day's session. Recordings that start
// in the small hours fall back to the previous day's stream item when
// their own date has none. An existing item for the new date always wins
// (a deliberate small-hours stream keeps its own item).

/** Local-time hour before which a recording start counts as overflow of
 *  the previous day's session rather than a new day's stream. */
const OVERNIGHT_CUTOFF_HOUR = 6

/** ISO date minus one calendar day. */
function prevIsoDay(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  dt.setDate(dt.getDate() - 1)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`
}

/** True when the recording STARTED before the overnight cutoff. The start
 *  time is parsed from the filename right after the date (OBS-style
 *  "2026-07-14 00-05-12" and similar), falling back to the file's creation
 *  time when the name carries no time — and only trusting that when it
 *  lands on the file's own named date. */
function startedBeforeCutoff(filePath: string, isoDate: string): boolean {
  const start = recordingStart(path.basename(filePath))
  if (start) return start.getHours() < OVERNIGHT_CUTOFF_HOUR
  try {
    const bt = fs.statSync(filePath).birthtime
    const pad = (n: number) => String(n).padStart(2, '0')
    const btIso = `${bt.getFullYear()}-${pad(bt.getMonth() + 1)}-${pad(bt.getDate())}`
    return btIso === isoDate && bt.getHours() < OVERNIGHT_CUTOFF_HOUR
  } catch { return false }
}

export interface WatchRule {
  id: string
  enabled: boolean
  name?: string
  watchPath: string
  pattern: string
  action: 'move' | 'copy' | 'rename' | 'convert'
  destinationMode?: 'static' | 'auto' | 'next-to-original'
  destination?: string
  autoMatchDate?: boolean
  namePattern?: string
  onlyNewFiles?: boolean
  conversionPresetId?: string
  startImmediately?: boolean
}

export interface WatchEvent {
  id: string
  ruleId: string
  ruleName: string
  filePath: string
  action: WatchRule['action']
  destination?: string
  timestamp: number
  lastChecked?: number
  progress?: number
  status: 'matched' | 'applied' | 'error' | 'waiting' | 'cancelled'
  error?: string
}

type EventCallback = (event: WatchEvent) => void

/** One in-flight rule execution: a copy/move/rename mid-transfer, a waiting
 *  EBUSY retry, or a convert handoff. Keyed by event id (`ruleId:filePath`)
 *  so a second chokidar fire, a processExistingFiles pass, or a watcher
 *  restart can never start a parallel operation on the same file —
 *  overlapping copies truncate each other's destination and interleave
 *  their progress onto a single activity row. */
interface InFlightOp {
  controller: AbortController
  /** Destination currently being written — non-null only while its content
   *  is unverified. This is the cleanup target for cancel and app-quit;
   *  it MUST be nulled the moment the destination becomes the real file. */
  destPath: string | null
  retryTimer: ReturnType<typeof setTimeout> | null
  attemptRunning: boolean
  cancelled: boolean
  event: WatchEvent
  // For the auto-rules log (RULE-4).
  /** Ties this file's records together. */
  logId: string
  startedAt: number
  /** The size of the file when the rule took it. */
  bytes?: number
  /** The full path the file gets, once the rule has worked it out. */
  target?: string
  /** How the destination was chosen, or why none was found, in words. */
  route?: string
  /** Tries after the first, for a file another program held. */
  retries: number
}

/** Where a rule sends a file, with how that was decided. */
interface Route {
  folder: string | null
  route: string
}

let logCount = 0
/** A short id for the records of one file's handling. */
function nextLogId(): string {
  return `${Date.now().toString(36)}-${(++logCount).toString(36)}`
}

class FileWatcher {
  private watcher: FSWatcher | null = null
  private rules: WatchRule[] = []
  private callbacks: EventCallback[] = []
  private inFlight = new Map<string, InFlightOp>()

  // Read streamsDir / streamMode live from the store on each rule firing
  // rather than caching them at start() time. Without this, changing the
  // streams root in Settings while the watcher was running left the
  // 'auto' destinationMode targeting the previous root.
  private get streamsDir(): string { return getStreamsDir() }
  private get streamMode(): string { return getStreamMode() }

  start(rules: WatchRule[]): void {
    this.stop()
    this.rules = rules.filter(r => r.enabled)

    if (this.rules.length === 0) return

    const watchPaths = [...new Set(this.rules.map(r => r.watchPath))]
    logRule({
      event: 'watching',
      rules: this.rules.map(r => ({
        id: r.id,
        name: r.name || r.watchPath,
        watchPath: r.watchPath,
        pattern: r.pattern,
        action: r.action,
        destination: r.action === 'rename' ? 'in place' : r.destinationMode === 'auto' || r.destinationMode === 'next-to-original' ? r.destinationMode : (r.destination ?? ''),
      })),
    })

    this.watcher = chokidar.watch(watchPaths, {
      ignoreInitial: true,
      persistent: true,
      awaitWriteFinish: {
        stabilityThreshold: 2000,
        pollInterval: 500
      },
      // Never track a file the converter is actively writing: a rule
      // acting on a half-encoded output would move/copy garbage, and the
      // write-stability stat-polling can race a cancelled job's handle
      // release into EPERM errors. (Via the inFlightWrites registry — the
      // old lazy `require('../ipc/converter')` here always threw in the
      // bundled main process, so this guard was silently dead.)
      ignored: (p: string) => isInFlightWrite(p),
    })

    this.watcher.on('add', (filePath) => {
      this.handleFile(filePath)
    })

    this.watcher.on('error', (err) => {
      console.error('Watcher error:', err)
      logRule({ event: 'watch error', error: err instanceof Error ? err.message : String(err) })
    })
  }

  stop(): void {
    if (this.watcher) {
      this.watcher.close()
      this.watcher = null
      logRule({ event: 'stopped' })
    }
    // Waiting retries die with the watcher (as before). An actively-copying
    // op keeps running to completion and STAYS registered, so a restart's
    // processExistingFiles pass can't start a duplicate writer on it.
    for (const [id, op] of this.inFlight) {
      if (op.retryTimer) { clearTimeout(op.retryTimer); op.retryTimer = null }
      if (!op.attemptRunning) this.inFlight.delete(id)
    }
  }

  /** Cancel an in-flight or waiting operation. Aborts the active copy (its
   *  error path removes the partial destination), kills any pending retry,
   *  and emits a terminal 'cancelled' event. The source file is never
   *  touched — move only deletes it after a verified copy. */
  cancel(eventId: string): boolean {
    const op = this.inFlight.get(eventId)
    if (!op || op.cancelled) return false
    op.cancelled = true
    if (op.retryTimer) { clearTimeout(op.retryTimer); op.retryTimer = null }
    op.controller.abort()
    // A running attempt cleans up and deregisters itself when the abort
    // lands in its catch; a waiting op has nothing running — finish here.
    if (!op.attemptRunning) this.inFlight.delete(eventId)
    this.logOutcome(op, 'cancelled')
    this.emit({ ...op.event, status: 'cancelled' })
    return true
  }

  /** Abort every in-flight operation (app quit). Each aborted pipeline's
   *  error path removes its own partial; the post-abort sweep here catches
   *  any the event loop didn't get to before shutdown. Await this before
   *  closing the window so write handles have a beat to release. */
  async abortAllInFlight(): Promise<void> {
    const partials: string[] = []
    for (const [id, op] of this.inFlight) {
      // The app is closing with this file under way: said in the log, so
      // that a match with no outcome is not taken for a crash.
      if (!op.cancelled) this.logOutcome(op, 'interrupted')
      op.cancelled = true
      if (op.retryTimer) { clearTimeout(op.retryTimer); op.retryTimer = null }
      op.controller.abort()
      if (op.destPath) partials.push(op.destPath)
      if (!op.attemptRunning) this.inFlight.delete(id)
    }
    if (partials.length === 0) return
    await new Promise(r => setTimeout(r, 250))
    for (const p of partials) {
      try { fs.unlinkSync(p) } catch { /* best-effort — may already be gone */ }
    }
  }

  /** In-flight move/copy/rename count for the quit guard. Convert handoffs
   *  are excluded — those run as converter jobs and are already counted by
   *  getActiveConversionCounts. */
  getActiveFileOpCount(): number {
    let n = 0
    for (const op of this.inFlight.values()) if (op.event.action !== 'convert') n++
    return n
  }

  getStatus(): { active: boolean; ruleCount: number } {
    return { active: this.watcher !== null, ruleCount: this.rules.length }
  }

  async processExistingFiles(): Promise<void> {
    for (const rule of this.rules) {
      if (rule.onlyNewFiles) continue
      try {
        const entries = fs.readdirSync(rule.watchPath, { withFileTypes: true })
        for (const entry of entries) {
          if (!entry.isFile()) continue
          if (!micromatch.isMatch(entry.name, rule.pattern)) continue
          await this.handleFile(path.join(rule.watchPath, entry.name))
        }
      } catch (err) {
        // Watch path inaccessible: nothing to process, and said in the log.
        logRule({ event: 'watch error', rule: { id: rule.id, name: rule.name || rule.watchPath }, error: `the watch folder could not be read: ${err instanceof Error ? err.message : String(err)}` })
      }
    }
  }

  onFileMatched(callback: EventCallback): void {
    this.callbacks.push(callback)
  }

  removeCallback(callback: EventCallback): void {
    this.callbacks = this.callbacks.filter(cb => cb !== callback)
  }

  clearCallbacks(): void {
    this.callbacks = []
  }

  private emit(event: WatchEvent): void {
    this.callbacks.forEach(cb => cb(event))
  }

  /** One record of a file's handling in the auto-rules log (RULE-4). */
  private logOutcome(op: InFlightOp, event: 'matched' | 'waiting' | 'applied' | 'error' | 'cancelled' | 'interrupted', error?: string): void {
    logRule({
      event,
      id: op.logId,
      rule: { id: op.event.ruleId, name: op.event.ruleName },
      action: op.event.action,
      file: op.event.filePath,
      bytes: event === 'matched' ? op.bytes : undefined,
      destination: op.target,
      route: op.route,
      error,
      ms: event === 'matched' ? undefined : Date.now() - op.startedAt,
      retries: op.retries,
    })
  }

  private async handleFile(filePath: string): Promise<void> {
    for (const rule of this.rules) {
      // Separator-aware containment — a raw prefix check let a rule on
      // D:\Rec swallow files landing in D:\Recordings.
      const root = rule.watchPath.replace(/[\\/]+$/, '')
      if (!(filePath.startsWith(root + path.sep) || filePath.startsWith(root + '/'))) continue

      const fileName = path.basename(filePath)
      if (!micromatch.isMatch(fileName, rule.pattern)) continue

      const resolvedDestination = rule.destinationMode === 'auto'
        ? (this.resolveAutoDestination(rule, filePath) ?? rule.destination)
        : rule.destination

      const eventId = `${rule.id}:${filePath}`
      // In-flight guard: whatever fired us (chokidar, processExistingFiles,
      // a watcher restart), this rule+file is already being handled.
      if (this.inFlight.has(eventId)) continue

      const event: WatchEvent = {
        id: eventId,
        ruleId: rule.id,
        ruleName: rule.name || rule.watchPath,
        filePath,
        action: rule.action,
        destination: resolvedDestination,
        timestamp: Date.now(),
        status: 'matched'
      }

      const op: InFlightOp = {
        controller: new AbortController(),
        destPath: null,
        retryTimer: null,
        attemptRunning: false,
        cancelled: false,
        event,
        logId: nextLogId(),
        startedAt: Date.now(),
        retries: 0,
      }
      try { op.bytes = fs.statSync(filePath).size } catch { /* the rule reports a file that is gone */ }
      this.inFlight.set(eventId, op)
      this.logOutcome(op, 'matched')
      this.emit({ ...event, status: 'matched' })

      // The cancelled gate stops a throttled tracker tick that lands after
      // the abort from flipping the row back out of its 'cancelled' state.
      const onProgress = (pct: number) => {
        if (!op.cancelled) this.emit({ ...event, status: 'matched', progress: pct })
      }

      op.attemptRunning = true
      try {
        await this.applyRule(rule, filePath, onProgress, op)
        this.inFlight.delete(eventId)
        this.logOutcome(op, 'applied')
        this.emit({ ...event, status: 'applied' })
      } catch (err: any) {
        if (op.cancelled) {
          this.inFlight.delete(eventId) // cancel() already emitted + cleaned up
        } else if (err.code === 'EBUSY') {
          // Said once: the tries that follow are counted in the outcome.
          this.logOutcome(op, 'waiting', err.message)
          this.emit({ ...event, status: 'waiting' })
          this.scheduleRetry(rule, filePath, op)
        } else {
          this.inFlight.delete(eventId)
          this.logOutcome(op, 'error', err.message)
          this.emit({ ...event, status: 'error', error: err.message })
        }
      } finally {
        op.attemptRunning = false
      }
    }
  }

  /** Sequential EBUSY retry: the next attempt is armed only after the
   *  current one fully finishes. The previous setInterval version re-entered
   *  applyRule every 30s regardless of whether the last attempt was still
   *  running — a minutes-long cross-drive copy accumulated concurrent
   *  writers that truncated each other's destination and interleaved their
   *  progress onto one activity row. */
  private scheduleRetry(rule: WatchRule, filePath: string, op: InFlightOp): void {
    op.retryTimer = setTimeout(async () => {
      op.retryTimer = null
      if (op.cancelled) return
      const onRetryProgress = (pct: number) => {
        if (!op.cancelled) this.emit({ ...op.event, status: 'waiting', lastChecked: Date.now(), progress: pct })
      }
      op.attemptRunning = true
      op.retries++
      try {
        await this.applyRule(rule, filePath, onRetryProgress, op)
        this.inFlight.delete(op.event.id)
        this.logOutcome(op, 'applied')
        this.emit({ ...op.event, status: 'applied', lastChecked: Date.now() })
      } catch (err: any) {
        if (op.cancelled) {
          this.inFlight.delete(op.event.id)
        } else if (err.code === 'EBUSY') {
          this.emit({ ...op.event, status: 'waiting', lastChecked: Date.now() })
          this.scheduleRetry(rule, filePath, op)
        } else {
          this.inFlight.delete(op.event.id)
          this.logOutcome(op, 'error', err.message)
          this.emit({ ...op.event, status: 'error', error: err.message, lastChecked: Date.now() })
        }
      } finally {
        op.attemptRunning = false
      }
    }, 30_000)
  }

  private resolveAutoDestination(rule: WatchRule, filePath: string): string | null {
    return this.findAutoDestination(rule, filePath).folder
  }

  /** The stream folder an automatic destination means for a file, with how
   *  it was found or why there is none. The words go into the auto-rules
   *  log (RULE-4): a file that landed somewhere unexpected, or nowhere, can
   *  then be explained afterwards. */
  private findAutoDestination(rule: WatchRule, filePath: string): Route {
    if (!rule.autoMatchDate) return { folder: null, route: 'automatic, but matching by date is off in the rule' }
    const date = dateInName(path.basename(filePath))
    if (!date) return { folder: null, route: 'automatic: the file name holds no date' }
    if (!this.streamsDir) return { folder: null, route: 'automatic: no streams folder is set' }
    // Dump mode: the streams root IS the destination — no per-date folders exist.
    if (this.streamMode === 'dump-folder') return { folder: this.streamsDir, route: 'automatic: the streams folder itself (the library is one folder)' }
    // Folder-per-stream: walk recursively so nested layouts (year, year/month, …) work too.
    const exact = findDatedFolderRecursive(this.streamsDir, date)
    if (exact) return { folder: exact, route: `automatic: the stream folder for ${date}, the date in the file name` }
    // Cross-midnight overflow → the previous day's LAST session.
    if (startedBeforeCutoff(filePath, date)) {
      const dayBefore = prevIsoDay(date)
      const previous = findDatedFolderRecursive(this.streamsDir, dayBefore, 5, 'latest')
      return previous
        ? { folder: previous, route: `automatic: no stream folder for ${date}; the recording began before ${OVERNIGHT_CUTOFF_HOUR}:00, so the last stream folder of ${dayBefore}` }
        : { folder: null, route: `automatic: no stream folder for ${date}, and none for ${dayBefore} either (the recording began before ${OVERNIGHT_CUTOFF_HOUR}:00)` }
    }
    return { folder: null, route: `automatic: no stream folder for ${date}, the date in the file name` }
  }

  /** Where a rule sends a file: the folder, and how it was decided. The one
   *  place both the move or copy and the convert of a rule ask. */
  private routeFor(rule: WatchRule, filePath: string): Route {
    let chosen: Route
    if (rule.destinationMode === 'auto') chosen = this.findAutoDestination(rule, filePath)
    else if (rule.destinationMode === 'next-to-original') chosen = { folder: path.dirname(filePath), route: 'next to the original file' }
    else chosen = rule.destination ? { folder: rule.destination, route: 'the folder set in the rule' } : { folder: null, route: 'no folder is set in the rule' }
    if (!chosen.folder) return chosen
    const folder = this.resolveFolderPerStreamDestination(chosen.folder, filePath)
    return folder === chosen.folder
      ? chosen
      : { folder, route: `${chosen.route}, which is the streams folder: sent on to the stream folder that fits the date in the file name` }
  }

  /**
   * When stream mode is folder-per-stream and the rule's destination points at the
   * streams root directory, attempt to route the file into the dated stream folder
   * instead. Walks recursively so nested layouts work; falls back to the original
   * destination if no matching folder exists.
   */
  private resolveFolderPerStreamDestination(destination: string, filePath: string): string {
    if (this.streamMode !== 'folder-per-stream') return destination
    if (!this.streamsDir) return destination
    // Only intercept when destination is exactly the streams root
    if (path.resolve(destination) !== path.resolve(this.streamsDir)) return destination

    const date = dateInName(path.basename(filePath))
    if (!date) return destination
    const exact = findDatedFolderRecursive(this.streamsDir, date)
    if (exact) return exact
    // Cross-midnight overflow → the previous day's LAST session.
    if (startedBeforeCutoff(filePath, date)) {
      const prev = findDatedFolderRecursive(this.streamsDir, prevIsoDay(date), 5, 'latest')
      if (prev) return prev
    }
    return destination
  }

  /** Copy with abort support and dirty-failure cleanup: registers dest as
   *  the op's cleanup target and removes the partial on any failure,
   *  including a cancel/quit abort. On success dest stays registered as
   *  unverified — the caller nulls op.destPath once it accepts the file. */
  private async runTrackedCopy(
    src: string,
    dest: string,
    onProgress: ((pct: number) => void) | undefined,
    op: InFlightOp | undefined
  ): Promise<void> {
    if (op) op.destPath = dest
    try {
      await copyWithProgress(src, dest, onProgress ?? (() => {}), op?.controller.signal)
    } catch (err) {
      await unlinkWithRetry(dest)
      if (op) op.destPath = null
      throw err
    }
  }

  /** Cross-device move fallback: copy, verify the destination byte count
   *  against the source, and only then delete the original. A truncated or
   *  aborted copy can never cost the source file. */
  private async crossDeviceMove(
    src: string,
    dest: string,
    onProgress: ((pct: number) => void) | undefined,
    op: InFlightOp | undefined
  ): Promise<void> {
    await this.runTrackedCopy(src, dest, onProgress, op)
    const [srcStat, destStat] = await Promise.all([fs.promises.stat(src), fs.promises.stat(dest)])
    if (op?.cancelled || destStat.size !== srcStat.size) {
      await unlinkWithRetry(dest)
      if (op) op.destPath = null
      throw op?.cancelled
        ? new Error('Cancelled')
        : new Error(`Copy verification failed: destination is ${destStat.size} of ${srcStat.size} bytes — the original was not deleted`)
    }
    if (op) op.destPath = null
    await fs.promises.unlink(src)
  }

  private async applyRule(
    rule: WatchRule,
    filePath: string,
    onProgress?: (pct: number) => void,
    op?: InFlightOp
  ): Promise<void> {
    const fileName = path.basename(filePath)
    const ext = path.extname(fileName)
    const nameWithoutExt = path.basename(fileName, ext)

    let newName = fileName
    if (rule.namePattern) {
      newName = applyNamePattern(rule.namePattern, nameWithoutExt, ext)
    }

    if (rule.action === 'move' || rule.action === 'copy') {
      const { folder: destination, route } = this.routeFor(rule, filePath)
      if (op) op.route = route

      if (!destination) throw new Error(
        rule.destinationMode === 'auto'
          ? 'Could not find a matching stream folder for the date in the filename'
          : 'No destination configured'
      )

      await fs.promises.mkdir(destination, { recursive: true })
      const destPath = path.join(destination, newName)
      if (op) op.target = destPath

      if (rule.action === 'move') {
        try {
          await fs.promises.rename(filePath, destPath)
        } catch (err: any) {
          if (err.code === 'EXDEV') {
            await this.crossDeviceMove(filePath, destPath, onProgress, op)
          } else {
            throw err
          }
        }
      } else {
        await this.runTrackedCopy(filePath, destPath, onProgress, op)
        if (op?.cancelled) {
          await unlinkWithRetry(destPath)
          op.destPath = null
          throw new Error('Cancelled')
        }
        if (op) op.destPath = null
      }
    } else if (rule.action === 'rename') {
      const dir = path.dirname(filePath)
      const destPath = path.join(dir, newName)
      if (op) { op.target = destPath; op.route = 'renamed where it is' }
      try {
        await fs.promises.rename(filePath, destPath)
      } catch (err: any) {
        if (err.code === 'EXDEV') {
          await this.crossDeviceMove(filePath, destPath, onProgress, op)
        } else {
          throw err
        }
      }
    } else if (rule.action === 'convert') {
      if (!rule.conversionPresetId) throw new Error('No conversion preset configured')
      const { getPresetById, enqueueRunnableJob, addPendingJob } = await import('../ipc/converter')
      const preset = getPresetById(rule.conversionPresetId)
      if (!preset) throw new Error(`Conversion preset not found: ${rule.conversionPresetId}`)

      const { folder: destination, route } = this.routeFor(rule, filePath)
      if (op) op.route = route
      if (!destination) throw new Error(
        rule.destinationMode === 'auto'
          ? 'Could not find a matching stream folder for the date in the filename'
          : 'No destination configured'
      )
      await fs.promises.mkdir(destination, { recursive: true })

      // Replace the matched file's extension with the preset's output extension
      const baseName = path.basename(newName, path.extname(newName))
      const outputPath = path.join(destination, `${baseName}.${preset.outputExtension}`)
      if (op) {
        op.target = outputPath
        op.route = `${route}; ${rule.startImmediately ? 'converted right away' : 'put into the Converter\'s queue for a manual start'}`
      }
      const jobStub = { id: '', inputFile: filePath, outputFile: outputPath, preset, status: 'queued' as const, progress: 0 }

      if (rule.startImmediately) {
        // Through the scheduler (CONV-2): the job may wait for a free
        // encode slot; `done` settles when the conversion itself finishes
        // (or the job is cancelled/removed while waiting).
        const { done } = enqueueRunnableJob(jobStub, onProgress)
        await done
      } else {
        // Add to converter queue for manual start; rule is 'applied' as soon as the job is queued.
        addPendingJob(jobStub)
      }
    }
  }
}

export function applyNamePattern(pattern: string, name: string, ext: string): string {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')

  return pattern
    .replace('{name}', name)
    .replace('{ext}', ext.replace('.', ''))
    .replace('{date}', `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`)
    .replace('{year}', String(now.getFullYear()))
    .replace('{month}', pad(now.getMonth() + 1))
    .replace('{day}', pad(now.getDate()))
    .replace('{time}', `${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`)
}

export const fileWatcher = new FileWatcher()
