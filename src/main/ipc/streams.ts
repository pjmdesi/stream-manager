import { ipcMain, BrowserWindow, app, type IpcMainInvokeEvent } from 'electron'
import { createHash } from 'crypto'
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { spawnSync } from 'child_process'
import { startStreamsWatcher, type StreamsWatcher } from '../services/streamsWatcher'
import { getStore, getStreamsDir, getStreamMode } from './store'
import type { ConversionPreset } from './converter'
import { checkLocalFiles, isFileConfirmedLocal, trashItemWithRetry } from './files'
import { probeFile, parseClipProvenance, probeContainerTags, isArchiveTag, isConverterOutput } from '../services/ffmpegService'
import { isInFlightWrite } from '../services/inFlightWrites'
import { broadcast } from '../services/broadcast'
import { isVideoExtension } from '../../shared/videoExts'
import { DATE_IN_NAME_RE, isStreamFolderName, streamFolderDate, streamFolderIndex, relativeKey, streamKeyOfFolder, streamKeyOfFile, isThumbnailAssetsPath } from '../../shared/streamKey'
import { adoptOrphanedVideoRecords, repointVideoRecords } from '../../shared/videoRecords'
import { judgeLoose, kindNeedsCheck, isKindByHand, type VideoCategory, type KindFrom, type LooseKind } from '../../shared/videoKind'
import { nextClipDraftId } from '../../shared/clipDraftId'
import { consumeSelfWrite, expectSelfWrite } from '../services/selfWrites'

export type { VideoCategory }

export interface VideoEntry {
  size: number
  mtime: number
  duration?: number
  width?: number
  height?: number
  fps?: number
  codec?: string
  category: VideoCategory
  /** How a kind of `full` (a recording) or `video` (a plain video) came
   *  about: by the rule, as a guess from the name of a file that could not
   *  be read, or by hand (src/shared/videoKind.ts, STR-63). Undefined on
   *  the app's own kinds, and on a `full` from before the rule, which the
   *  next scan judges. */
  kindFrom?: KindFrom
  // Set when this file was produced by the clip exporter. Enables "reopen in clip editor".
  clipOf?: string
  clipState?: unknown
  /** True when the file carries SM's archive marker (`encoded_by` tag written
   *  by the archive preset). Recorded at probe time so the files grid's
   *  archived badge reads from metadata instead of re-probing on every visit
   *  (STR-20). Undefined = not determined yet (never probed, or a cloud
   *  placeholder that cannot be probed without hydrating). */
  archived?: boolean
  /** True when the file carries one of the app's converter markers (a
   *  conversion, clip, short, combine or archive stamp), read at probe
   *  time like `archived` (STR-40). Sticky: once a file is known to be
   *  the converter's output, no later probe takes it back, so an
   *  offloaded placeholder keeps the mark. Undefined = not determined. */
  converted?: boolean
}

export interface ClipDraft {
  id: string
  sourceName: string
  state: unknown  // ClipState — opaque on the main side (main never inspects it)
  thumbnailDataUrl?: string
  name?: string
  createdAt: number
  updatedAt: number
}

export interface VideoMarker {
  id: string
  time: number
  name?: string
  color?: string
  chapterOf?: number
  createdAt: number
  updatedAt: number
}

export interface AudioTrackSetting {
  muted?: boolean
  solo?: boolean
  volume?: number
  /** A key of the tag palette (src/shared/tagPalette.ts). */
  color?: string
}

export interface StreamMeta {
  date: string
  streamType: string[]
  games: string[]
  comments: string
  archived?: boolean
  ytVideoId?: string
  /** sha1 of the thumbnail bytes last pushed to YouTube — compared against the
   *  current thumbnail to detect an out-of-sync thumbnail. (The full set of YT
   *  sync fields lives on the renderer's StreamMeta; the main process only
   *  needs the ones it reads/writes directly.) */
  ytThumbnailPushedHash?: string
  preferredThumbnail?: string
  videoMap?: Record<string, VideoEntry>
  clipDrafts?: Record<string, ClipDraft>
  // Player timeline markers keyed by videoMap-style relative path.
  videoMarkers?: Record<string, VideoMarker[]>
  // Multi-track audio settings keyed by filename → trackIndex → settings.
  // Persisted so reopening a file restores the user's M/S/volume choices.
  audioSettings?: Record<string, Record<number, AudioTrackSetting>>
}

export interface DetectedStructure {
  /** Best guess at the user's organizational mode. Empty when nothing was detected. */
  suggestedMode: 'folder-per-stream' | 'dump-folder' | ''
  /** Shape of the detected layout, for UI labelling.
   *  - 'flat'    → date folders sit directly inside the chosen dir
   *  - 'nested'  → date folders sit under intermediate grouping (e.g. year/month)
   *  - 'dump'    → dated files in the chosen dir, no date subfolders
   *  - 'unknown' → nothing recognizable */
  layoutKind: 'flat' | 'nested' | 'dump' | 'unknown'
  /** For folder-per-stream: 0 = direct child, 1 = under one grouping level, etc. */
  nestingDepth: number
  /** Total stream sessions found. */
  sessionCount: number
  /** First few sessions for the preview, newest first. */
  samples: { date: string; relativePath: string; games: string[] }[]
  /** Up to 3 example grouping prefixes (e.g. '2026/03-March') so the UI can describe the structure. */
  groupingHints: string[]
  /** True when the folder has no user content at all (ignoring _-prefixed system files).
   *  Lets the onboarding UI treat 'starting fresh' differently from 'unrecognised contents'. */
  isEmpty: boolean
}

export interface StreamFolder {
  /** Last path segment of the stream folder. Same as relativePath for flat layouts. */
  folderName: string
  /** Absolute filesystem path to the stream folder. */
  folderPath: string
  /** Path from the streams root to this folder, forward-slash normalized.
   *  Used as the canonical key in _meta.json so deeply-nested layouts
   *  (e.g. year/month/stream-folder) and same-named folders in different
   *  hierarchy branches stay distinct. */
  relativePath: string
  date: string
  meta: StreamMeta | null
  hasMeta: boolean
  detectedGames: string[]
  thumbnails: string[]
  /** Parallel to `thumbnails`. Each entry is true if the file's data is
   *  resident on disk; false if it's a cloud-provider placeholder. The
   *  renderer skips loading non-local thumbnails to avoid hanging on a bad
   *  cloud-sync state, and offers an on-demand hydrate from the lightbox. */
  thumbnailLocalFlags?: boolean[]
  /** Parallel to `thumbnails`: each file's modified time and size as this
   *  scan read them (see stampFolder). The page compares them between
   *  reloads; unset on a light list. */
  thumbnailStamps?: string[]
  videoCount: number
  videos: string[]
  isMissing?: boolean
}

// The folder-name convention and the stream keys live in shared/streamKey
// (APP-48): isStreamFolderName, streamFolderDate, streamFolderIndex,
// DATE_IN_NAME_RE, relativeKey (videoMap keys), streamKeyOfFolder (the
// _meta.json key) and streamKeyOfFile (which stream owns a path).
const META_FILENAME = '_meta.json'
const OLD_META_FILENAME = 'stream-meta.json'
const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif'])

/**
 * Returns the next available folder name for a given calendar date.
 * First stream on a day → 'YYYY-MM-DD', second → 'YYYY-MM-DD-2', etc.
 */
function nextFolderName(parentDir: string, calDate: string): string {
  let siblings: string[] = []
  try {
    siblings = fs.readdirSync(parentDir, { withFileTypes: true })
      .filter(e => e.isDirectory() && streamFolderDate(e.name) === calDate && isStreamFolderName(e.name))
      .map(e => e.name)
  } catch {}
  if (siblings.length === 0) return calDate
  const maxIdx = Math.max(...siblings.map(streamFolderIndex))
  return `${calDate}-${maxIdx + 1}`
}

function todayISO(): string {
  // LOCAL calendar date — toISOString() is UTC, which flagged tonight's
  // dump-mode stream as "missing" every evening in western timezones.
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Extract game names from a list of file paths (dump folder mode). */
function detectGamesFromFiles(filePaths: string[]): string[] {
  const games: string[] = []
  for (const filePath of filePaths) {
    if (!filePath.toLowerCase().endsWith('.mkv')) continue
    const match = path.basename(filePath).match(/\(([^)]+)\)\.mkv$/i)
    if (match) {
      const game = match[1].trim()
      if (!games.includes(game)) games.push(game)
    }
  }
  return games
}

/** All files in a dump dir whose name contains a given date string. */
function filesForDate(dir: string, date: string): string[] {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter(e => !e.isDirectory() && e.name.includes(date))
      .map(e => path.join(dir, e.name))
  } catch {
    return []
  }
}

/**
 * Sort key for thumbnail files.
 * - Contains "thumbnail" with no trailing number → rank 0  (e.g. "2026-03-29 thumbnail")
 * - Contains "thumbnail - N"                     → rank N  (e.g. "2026-03-29 thumbnail - 1")
 * - No "thumbnail" in name                       → rank Infinity
 * Ties within a rank are broken alphabetically.
 */
function thumbnailSortKey(filename: string): [number, string] {
  const base = path.basename(filename, path.extname(filename))

  // SM-generated thumbnail has highest priority
  if (/sm-thumbnail$/i.test(base)) return [-1, base]

  const numbered = base.match(/thumbnail\s*[-–]\s*(\d+)/i)
  if (numbered) return [parseInt(numbered[1]), base]

  if (/thumbnail/i.test(base)) return [0, base]

  return [Infinity, base]
}

/** Return absolute paths of image files in the folder, thumbnail-first.
 *  Walks sub-folders so users can keep `thumbnails/` (or any other nested
 *  layout) and still have the app find their thumbnails. */
function detectThumbnails(folderPath: string): string[] {
  return collectStreamFiles(folderPath).thumbnails.sort((a, b) => {
    const [rankA, nameA] = thumbnailSortKey(path.basename(a))
    const [rankB, nameB] = thumbnailSortKey(path.basename(b))
    if (rankA !== rankB) return rankA - rankB
    return nameA.localeCompare(nameB)
  })
}

/** Walk a directory recursively up to maxDepth, returning every video and
 *  image file. Used to support nested layouts inside a stream folder
 *  (e.g. clips/, recordings/, exports/, thumbnails/). */
function collectStreamFiles(folderPath: string, maxDepth = 4): {
  videos: string[]
  thumbnails: string[]
} {
  const videos: string[] = []
  const thumbnails: string[] = []
  const walk = (dir: string, depth: number) => {
    if (depth > maxDepth) return
    let entries: fs.Dirent[]
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name.startsWith('_')) continue
      const full = path.join(dir, e.name)
      if (e.isDirectory()) { walk(full, depth + 1); continue }
      // Skip encoder outputs still being written (clip exports, conversions):
      // listing them makes a half-written file look like a normal video —
      // thumbnail probes fire against it and every action button operates on
      // garbage. The converter's completion event rescans and reveals the
      // finished file with its clip provenance in place.
      if (isInFlightWrite(full)) continue
      const ext = path.extname(e.name).toLowerCase()
      if (isVideoExtension(ext)) videos.push(full)
      else if (IMAGE_EXTS.has(ext)) thumbnails.push(full)
    }
  }
  walk(folderPath, 0)
  return { videos, thumbnails }
}

/** Walk streamsDir recursively (up to maxDepth) and return absolute paths
 *  of every directory whose name matches the date-folder pattern. These are
 *  the user's stream folders — possibly nested under year/month/etc. */
function findStreamFolders(streamsDir: string, maxDepth = 5): string[] {
  const out: string[] = []
  const walk = (dir: string, depth: number) => {
    if (depth > maxDepth) return
    let entries: fs.Dirent[]
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      if (!e.isDirectory()) continue
      if (e.name.startsWith('_') || e.name.startsWith('.')) continue
      const full = path.join(dir, e.name)
      if (isStreamFolderName(e.name)) {
        out.push(full)
        // Don't recurse into a stream folder — its contents (including any
        // nested clips/recordings/exports/thumbnails) are gathered separately
        // by collectStreamFiles when the stream is read.
        continue
      }
      walk(full, depth + 1)
    }
  }
  walk(streamsDir, 0)
  return out
}

/** Detect game names from MKV filenames anywhere inside a stream folder
 *  (including nested sub-folders like clips/ or recordings/). */
function detectGamesFromFolderRecursive(folderPath: string): string[] {
  const { videos } = collectStreamFiles(folderPath)
  const games: string[] = []
  for (const v of videos) {
    if (!v.toLowerCase().endsWith('.mkv')) continue
    const m = path.basename(v).match(/\(([^)]+)\)\.mkv$/i)
    if (m) {
      const game = m[1].trim()
      if (!games.includes(game)) games.push(game)
    }
  }
  return games
}

function metaFilePath(streamsDir: string): string {
  return path.join(streamsDir, META_FILENAME)
}

/** Ensure allMeta[key] exists so callers can safely read/write subfields like
 *  videoMap or clipDrafts. The stub uses empty user-meaningful fields; the
 *  app treats it as "no real metadata" via isMeaningfulMeta(). */
function ensureMetaEntry(allMeta: Record<string, StreamMeta>, key: string, date: string): StreamMeta {
  if (!allMeta[key]) {
    allMeta[key] = { date, streamType: [], games: [], comments: '' }
  }
  return allMeta[key]
}

/** True if a meta entry has any user-meaningful content. videoMap and
 *  clipDrafts are app-managed caches — their presence alone does NOT count
 *  as the user having added metadata, so the "missing metadata" warning
 *  still surfaces for streams whose only entry is a cached videoMap. */
function isMeaningfulMeta(m: StreamMeta | null | undefined): boolean {
  if (!m) return false
  // Explicit creation stamp (New stream / New episode) — a deliberately
  // created stream counts even when every other field is still empty.
  // Cache stubs (ensureMetaEntry) never carry it, so in dump mode a bare
  // new stream gets its meta-only row instead of vanishing as a "stub".
  if ((m as { createdAt?: number }).createdAt) return true
  if (m.streamType?.length) return true
  if (m.games?.length) return true
  if (m.comments?.trim()) return true
  if (m.archived) return true
  if (m.ytVideoId) return true
  if (m.preferredThumbnail) return true
  // smThumbnail flags — the user has at least started a built-in thumbnail
  if ((m as { smThumbnail?: boolean }).smThumbnail) return true
  if ((m as { smThumbnailTemplate?: string }).smThumbnailTemplate) return true
  return false
}

/** Resolve the streams root from app config — used by IPC handlers that only
 *  receive a folderPath but need to compute its key relative to the root. */
// ── _meta.json health ─────────────────────────────────────────────────────
// When a read of an EXISTING _meta.json fails (locked or unparseable), the
// store enters a failed state: readAllMeta throws instead of returning {},
// and writeAllMeta refuses to write, so a bad read can never be laundered
// into a "save" that wipes the library. Cleared by the next successful read.
// Global rather than per-dir — the app runs against one streams root at a
// time, and a false-positive lockout on a secondary dir only pauses edits.
export type MetaHealth =
  | { ok: true; note?: { kind: 'restored'; from: string; at: string } }
  | { ok: false; kind: 'locked' | 'corrupt'; detail: string }

let metaHealth: MetaHealth = { ok: true }
// Corrupt originals already preserved this session (one copy per file, so a
// render-loop of failing reads doesn't spray copies).
const corruptCopySaved = new Set<string>()

function setMetaHealth(next: MetaHealth): void {
  const changed = JSON.stringify(metaHealth) !== JSON.stringify(next)
  metaHealth = next
  if (!changed) return
  broadcast('streams:metaHealth', metaHealth)
}

export function readAllMeta(streamsDir: string): Record<string, StreamMeta> {
  const filePath = metaFilePath(streamsDir)
  const tmpPath = filePath + '.tmp'

  // Read with brief retries — sync clients (Synology Drive) can hold the
  // file for a moment while uploading it.
  let raw: string | null = null
  let lastErr: unknown = null
  for (const delayMs of [0, 100, 250, 500]) {
    if (delayMs) sleepSync(delayMs)
    try {
      raw = fs.readFileSync(filePath, 'utf-8')
      break
    } catch (err) {
      if ((err as { code?: string }).code === 'ENOENT') {
        // Missing file = legitimately empty library (fresh root). Never to
        // be confused with an unreadable EXISTING file, which is a failure.
        // Preserves an active 'restored' note (ok stays ok).
        setMetaHealth(metaHealth.ok ? metaHealth : { ok: true })
        return {}
      }
      lastErr = err
    }
  }

  if (raw === null) {
    // Exists but unreadable after retries. Do NOT return {} — that used to
    // let the next write commit an empty library over the real one.
    setMetaHealth({ ok: false, kind: 'locked', detail: (lastErr as Error)?.message ?? String(lastErr) })
    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr))
  }

  try {
    const parsed = JSON.parse(raw) as Record<string, StreamMeta>
    // Healthy read clears a failed state but preserves a 'restored' note —
    // the user dismisses that one explicitly (streams:dismissMetaNote).
    setMetaHealth(metaHealth.ok ? metaHealth : { ok: true })
    // A leftover temp sibling means a previous swap didn't complete (that
    // write's caller already saw the error). The main file parses, so it is
    // the truth — drop the stale temp so it can never be mistaken for
    // recovery data later.
    try { fs.unlinkSync(tmpPath) } catch { /* usually ENOENT */ }
    return parsed
  } catch {
    // Exists and reads but doesn't parse: torn by a crash on a pre-swap
    // build, or mangled by a sync conflict. Preserve the evidence once…
    if (!corruptCopySaved.has(filePath)) {
      corruptCopySaved.add(filePath)
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      try { fs.copyFileSync(filePath, path.join(streamsDir, `_meta.corrupt-${stamp}.json`)) }
      catch (copyErr) { console.error('[readAllMeta] failed to preserve corrupt copy:', copyErr) }
    }
    // …then try the temp sibling: a crash BETWEEN the temp fsync and the
    // rename leaves the new, already-verified data in the temp, so
    // completing that swap is the correct recovery.
    let recovered: Record<string, StreamMeta> | null = null
    try { recovered = JSON.parse(fs.readFileSync(tmpPath, 'utf-8')) as Record<string, StreamMeta> } catch { /* no temp / also bad */ }
    if (recovered !== null) {
      setMetaHealth({ ok: true }) // before writeAllMeta so the lockout doesn't trip on our own heal
      try {
        writeAllMeta(streamsDir, recovered)
        console.warn('[readAllMeta] _meta.json was corrupt; recovered from the temp sibling')
      } catch (healErr) {
        // Memory is good even if the disk heal failed — the next successful
        // write repairs the file. Health stays ok: we HAVE the data.
        console.warn('[readAllMeta] recovered from temp, but rewriting _meta.json failed (next write retries):', healErr)
      }
      return recovered
    }
    // …then the rolling backups, newest parseable first. Restoring loses
    // whatever changed after that backup was taken, so a successful restore
    // carries a 'restored' note that the renderer surfaces until dismissed.
    for (const backupPath of listMetaBackups(streamsDir)) {
      let restored: Record<string, StreamMeta> | null = null
      try { restored = JSON.parse(fs.readFileSync(backupPath, 'utf-8')) as Record<string, StreamMeta> } catch { continue }
      let takenAt = ''
      try { takenAt = fs.statSync(backupPath).mtime.toISOString() } catch { /* stamp stays empty */ }
      setMetaHealth({ ok: true, note: { kind: 'restored', from: path.basename(backupPath), at: takenAt } })
      try {
        writeAllMeta(streamsDir, restored)
        console.warn(`[readAllMeta] _meta.json was corrupt; restored from backup ${path.basename(backupPath)}`)
      } catch (healErr) {
        console.warn('[readAllMeta] restored from backup, but rewriting _meta.json failed (next write retries):', healErr)
      }
      return restored
    }
    setMetaHealth({
      ok: false, kind: 'corrupt',
      detail: 'The file is not valid JSON and no usable backup was found. A copy was preserved next to it as _meta.corrupt-*.json.',
    })
    throw new Error('_meta.json is damaged (not valid JSON) and no usable backup was found. Metadata edits are paused; the damaged file was preserved as _meta.corrupt-*.json.')
  }
}

/** Synchronous sleep for writeAllMeta's rename retries. The write path must
 *  stay fully synchronous: every caller is a read-modify-write sequence, and
 *  an await between the read and the write would let two IPC handlers
 *  interleave and clobber each other's changes. */
function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

// streamsDirs whose _meta.json has had the legacy hidden attribute stripped
// this session (see step 3 in writeAllMeta).
const hiddenAttrStripped = new Set<string>()

/** Crash-safe _meta.json write: write a temp sibling, verify its shape, then
 *  atomically rename it over the real file. At no point is _meta.json itself
 *  in a partially-written state — any failure (including a crash or power
 *  loss mid-write) leaves the previous version intact on disk, with the temp
 *  file beside it. Throws on failure; callers' IPC rejections surface it. */
export function writeAllMeta(streamsDir: string, allMeta: Record<string, StreamMeta>): void {
  // Refuse to write while the store is in a failed-read state — the caller's
  // in-memory map may be empty or stale, and committing it would make a
  // transient read failure permanent. Synchronous callers can't get here
  // (their own readAllMeta already threw); this catches detached async
  // writers holding a pre-failure snapshot (e.g. refreshVideoMaps' .then).
  if (!metaHealth.ok) {
    throw new Error(`_meta.json write refused: the last read failed (${metaHealth.kind}). ${metaHealth.detail}`)
  }

  const filePath = metaFilePath(streamsDir)
  const tmpPath = filePath + '.tmp'

  // 1. Write the temp sibling and flush it to disk before the swap.
  const fd = fs.openSync(tmpPath, 'w')
  try {
    fs.writeSync(fd, JSON.stringify(allMeta, null, 2), null, 'utf-8')
    fs.fsyncSync(fd)
  } finally {
    fs.closeSync(fd)
  }

  // 2. Shape check before the swap: parseable, and the same entry count as
  //    memory. Catches truncated/garbled writes without a byte-for-byte diff.
  const readBack = JSON.parse(fs.readFileSync(tmpPath, 'utf-8')) as Record<string, unknown>
  const expected = Object.keys(allMeta).length
  const actual = Object.keys(readBack).length
  if (actual !== expected) {
    throw new Error(`_meta.json verify failed: temp file has ${actual} entries, memory has ${expected}`)
  }

  // 3. Legacy migration: _meta.json used to carry the Windows hidden
  //    attribute, which makes overwrite AND rename-over fail with EPERM. The
  //    file is no longer hidden — strip the attribute once per session so
  //    pre-existing libraries swap cleanly.
  if (process.platform === 'win32' && !hiddenAttrStripped.has(filePath)) {
    if (fs.existsSync(filePath)) {
      try { spawnSync('attrib', ['-H', filePath], { timeout: 2000 }) } catch {}
    }
    hiddenAttrStripped.add(filePath)
  }

  // 4. Atomic swap. The rename can transiently fail while a sync client
  //    (Synology Drive) holds the target for upload — retry briefly, then
  //    give up with BOTH files intact (old data in place, new data in .tmp).
  let lastErr: unknown = null
  for (const delayMs of [0, 100, 250]) {
    if (delayMs) sleepSync(delayMs)
    try {
      fs.renameSync(tmpPath, filePath)
      maybeBackupMeta(streamsDir)
      return
    } catch (err) {
      lastErr = err
      const code = (err as { code?: string }).code
      if (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES') break
    }
  }
  throw lastErr
}

// ── _meta.json rolling backups ──────────────────────────────────────────────
// Copies of the verified on-disk file, kept OUTSIDE the streams root — and so
// outside the sync client's scope — in userData/meta-backups/<dir-hash>/.
// Cadence: at most one per 30 minutes of active editing (piggybacked on
// writes, so every backup is a copy of a just-verified file), plus one at
// quit when writes happened since the last one. Newest BACKUP_KEEP kept.
// readAllMeta restores from these (newest parseable first) when _meta.json
// is corrupt and the temp sibling can't help.
const BACKUP_INTERVAL_MS = 30 * 60_000
const BACKUP_KEEP = 10
const lastBackupAt = new Map<string, number>()
const dirtySinceBackup = new Set<string>()

function metaBackupDir(streamsDir: string): string {
  // Hash the normalized root path so libraries never share a backup folder —
  // restoring library A's backup into library B would itself be data loss.
  const hash = createHash('sha1')
    .update(path.resolve(streamsDir).toLowerCase().split(path.sep).join('/'))
    .digest('hex').slice(0, 8)
  return path.join(app.getPath('userData'), 'meta-backups', hash)
}

/** Existing backups for this library, newest first (ISO stamps in the names
 *  make lexicographic order chronological). */
function listMetaBackups(streamsDir: string): string[] {
  try {
    return fs.readdirSync(metaBackupDir(streamsDir))
      .filter(n => /^_meta-.*\.json$/.test(n))
      .sort((a, b) => b.localeCompare(a))
      .map(n => path.join(metaBackupDir(streamsDir), n))
  } catch {
    return []
  }
}

function backupMeta(streamsDir: string): void {
  const filePath = metaFilePath(streamsDir)
  try {
    if (!fs.existsSync(filePath)) return
    const dir = metaBackupDir(streamsDir)
    fs.mkdirSync(dir, { recursive: true })
    // Human breadcrumb for manual recovery — says which library these
    // hashed-folder backups belong to.
    const marker = path.join(dir, 'location.txt')
    if (!fs.existsSync(marker)) {
      try { fs.writeFileSync(marker, streamsDir, 'utf-8') } catch { /* cosmetic */ }
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    fs.copyFileSync(filePath, path.join(dir, `_meta-${stamp}.json`))
    lastBackupAt.set(filePath, Date.now())
    dirtySinceBackup.delete(filePath)
    for (const old of listMetaBackups(streamsDir).slice(BACKUP_KEEP)) {
      try { fs.unlinkSync(old) } catch { /* next prune retries */ }
    }
  } catch (err) {
    // Backups are best-effort — never let one fail a save.
    console.warn('[backupMeta] backup failed (non-fatal):', err)
  }
}

/** Called after every successful writeAllMeta swap: back up at most once per
 *  interval, otherwise just remember there's unsaved-to-backup work so the
 *  quit hook can catch the tail. */
function maybeBackupMeta(streamsDir: string): void {
  const filePath = metaFilePath(streamsDir)
  if (Date.now() - (lastBackupAt.get(filePath) ?? 0) >= BACKUP_INTERVAL_MS) backupMeta(streamsDir)
  else dirtySinceBackup.add(filePath)
}

/** One last backup of the active library at shutdown, only when writes
 *  happened since the previous backup. Called from main/index.ts. */
export function backupMetaOnQuit(): void {
  const streamsDir = getStreamsDir()
  if (streamsDir && dirtySinceBackup.has(metaFilePath(streamsDir))) backupMeta(streamsDir)
}

/**
 * Absolute paths of files the streams UI reads on every render and would
 * promptly re-hydrate if evicted. Mirrors the displayed-thumbnail logic from
 * the streams listing (`streams:list`):
 *   1. The thumbnail set per stream is sorted by `thumbnailSortKey`.
 *   2. If meta.preferredThumbnail is set, it gets moved to position 0.
 *   3. The streams page renders thumbnails[0] — that's the protected file.
 *
 * Without this fallback, streams whose meta has no preferredThumbnail get
 * their default-displayed thumbnail offloaded, then immediately re-hydrated
 * by the next render — defeating the purpose.
 *
 * Consumed by the cloud-sync offload IPC to silently skip these files.
 */
export function getProtectedPaths(streamsDir: string): Set<string> {
  const protectedSet = new Set<string>()
  if (!streamsDir) return protectedSet
  const allMeta = readAllMeta(streamsDir)
  // '' (before onboarding) behaves as folder-per-stream, as every other
  // reader treats it.
  const mode = getStreamMode()

  const pickDisplayed = (sortedThumbs: string[], pref?: string): string | null => {
    if (sortedThumbs.length === 0) return null
    if (pref) {
      const match = sortedThumbs.find(t => path.basename(t) === pref)
      if (match) return match
    }
    return sortedThumbs[0]
  }

  if (mode === 'dump-folder') {
    // Group by date in filename — same shape the streams listing uses.
    let entries: fs.Dirent[]
    try { entries = fs.readdirSync(streamsDir, { withFileTypes: true }) } catch { return protectedSet }
    const groups = new Map<string, string[]>()
    for (const entry of entries) {
      if (entry.isDirectory()) continue
      const m = entry.name.match(DATE_IN_NAME_RE)
      if (!m) continue
      const ext = path.extname(entry.name).toLowerCase()
      if (!IMAGE_EXTS.has(ext)) continue
      const date = m[1]
      const list = groups.get(date) ?? []
      list.push(path.join(streamsDir, entry.name))
      groups.set(date, list)
    }
    for (const [date, thumbnails] of groups) {
      const sorted = [...thumbnails].sort((a, b) => {
        const [ra, na] = thumbnailSortKey(path.basename(a))
        const [rb, nb] = thumbnailSortKey(path.basename(b))
        return ra !== rb ? ra - rb : na.localeCompare(nb)
      })
      const chosen = pickDisplayed(sorted, allMeta[date]?.preferredThumbnail)
      if (chosen) protectedSet.add(chosen)
    }
  } else {
    for (const folderPath of findStreamFolders(streamsDir)) {
      const key = streamKeyOfFolder(streamsDir, folderPath)
      const sorted = detectThumbnails(folderPath)
      const chosen = pickDisplayed(sorted, allMeta[key]?.preferredThumbnail)
      if (chosen) protectedSet.add(chosen)
    }
  }

  return protectedSet
}

/** One-time migration: absorb per-folder stream-meta.json files into root _meta.json. */
function migrateMeta(streamsDir: string): void {
  const store = getStore()
  if (store.get('metaMigrated', false)) return

  // Already migrated by a prior run (e.g. fresh install that never had per-folder files)
  if (fs.existsSync(metaFilePath(streamsDir))) {
    store.set('metaMigrated', true)
    return
  }

  const allMeta: Record<string, StreamMeta> = {}
  try {
    for (const entry of fs.readdirSync(streamsDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || !isStreamFolderName(entry.name)) continue
      const oldFile = path.join(streamsDir, entry.name, OLD_META_FILENAME)
      try {
        allMeta[entry.name] = JSON.parse(fs.readFileSync(oldFile, 'utf-8'))
      } catch {}
    }
  } catch {}

  if (Object.keys(allMeta).length > 0) writeAllMeta(streamsDir, allMeta)
  store.set('metaMigrated', true)
}

// ─── Video classification ─────────────────────────────────────────────────────

const CLOUD_SIZE_THRESHOLD = 2 * 1024 * 1024 * 1024  // 2 GB

/** How many streams a probe run may name in its change event before the
 *  event goes out unscoped (one reload of the whole list). */
const SCOPED_RELOAD_MAX = 12

function classifyVideo(
  width: number | undefined,
  height: number | undefined,
  size: number,
  isLocal: boolean,
): VideoCategory {
  // Local, probeable videos: portrait → short, otherwise full. (Clip
  // auto-detection by duration was removed — app-produced clips are
  // force-categorized by the caller via `clipOf`.)
  if (isLocal && width !== undefined && height !== undefined) {
    return height > width ? 'short' : 'full'
  }
  // Cloud placeholders / probe failures can't be measured — fall back to
  // the size heuristic.
  return size < CLOUD_SIZE_THRESHOLD ? 'clip' : 'full'
}

/**
 * Probes uncached/stale video files and records the results into `allMeta`
 * in-place. Returns true if anything changed.
 *
 * IMPORTANT: `allMeta` is the caller's scan-time snapshot and this can run
 * for minutes — by completion the snapshot is stale, so it is SCRATCH SPACE
 * for the probe results, never to be persisted wholesale. The streams:list
 * caller re-reads the current _meta.json and merges only the per-file
 * videoMap entries computed here. Removals are not this function's job
 * either — see pruneStaleVideoMapEntries (applied synchronously at scan
 * time).
 */
// Returns the set of stream keys whose videoMap actually changed — NOT a
// blanket "something changed" boolean. The scoped streams:changed pipeline
// forwards these keys to the renderer, and over-reporting is expensive:
// claiming every scanned stream as touched made the renderer fetch
// listOne for the whole library after launch (a PowerShell hydration
// check per stream, all timing out in parallel).
//
// The value of each key is the set of that stream's files (their videoMap
// keys) whose entries this run wrote. The callers merge those entries
// alone into the current _meta.json, so an entry this run did not touch
// keeps whatever another writer gave it in the meantime (a kind set by
// hand, a clip's export record).
async function refreshVideoMaps(
  entries: Array<{ key: string; folderPath: string; date: string; videos: string[] }>,
  allMeta: Record<string, StreamMeta>,
): Promise<Map<string, Set<string>>> {
  const allPaths: string[] = []
  const pathKey: Map<string, string> = new Map()
  const pathDate: Map<string, string> = new Map()
  // Maps an absolute video path to its forward-slash key relative to its
  // stream folder. For flat layouts this equals the basename — backward
  // compatible with legacy videoMap entries.
  const pathRelKey: Map<string, string> = new Map()

  for (const { key, folderPath, date, videos } of entries) {
    for (const v of videos) {
      allPaths.push(v)
      pathKey.set(v, key)
      pathDate.set(v, date)
      pathRelKey.set(v, relativeKey(folderPath, v))
    }
  }
  if (allPaths.length === 0) return new Map()

  const localFlags = await checkLocalFiles(allPaths)

  // Stat all files for size + mtime
  const stats = allPaths.map(p => { try { return fs.statSync(p) } catch { return null } })

  const changedKeys = new Map<string, Set<string>>()
  const touched = (key: string, relKey: string): void => {
    const set = changedKeys.get(key) ?? new Set<string>()
    set.add(relKey)
    changedKeys.set(key, set)
  }
  // A video that is no clip, short or combined video is a recording or a
  // plain video (src/shared/videoKind.ts). `sized` is what its size alone
  // says, for a file that could not be read: under 2 GB it stays a clip,
  // as before the rule.
  const byName = (p: string, sized: VideoCategory, archived: boolean | undefined): Pick<VideoEntry, 'category' | 'kindFrom'> =>
    sized === 'full' ? judgeLoose({ name: path.basename(p), archived }, false) : { category: sized }
  const toProbe: Array<{ p: string; idx: number }> = []

  for (let i = 0; i < allPaths.length; i++) {
    const p = allPaths[i]
    const key = pathKey.get(p)!
    const relKey = pathRelKey.get(p)!
    const stat = stats[i]
    if (!stat) continue

    const existing = allMeta[key]?.videoMap?.[relKey]
    const isLocal = localFlags[i]

    if (isLocal) {
      // Re-probe if missing, mtime or size changed, or the cached entry is a stat-only fallback
      // (no duration) from a previous probe failure, which gives it a chance to upgrade on retry.
      // Size is compared too so a file rewritten by a tool that restores the
      // modified time is still noticed (STR-58).
      // A recording or a plain video whose kind is from before the rule,
      // or was a guess while the file was offloaded, is read too (STR-63).
      if (!existing || existing.mtime !== stat.mtimeMs || existing.size !== stat.size || existing.duration === undefined || kindNeedsCheck(existing, true)) {
        toProbe.push({ p, idx: i })
      }
    } else if (!existing) {
      // Cloud placeholder — record size-only entry immediately
      const entry: VideoEntry = {
        size: stat.size,
        mtime: stat.mtimeMs,
        ...byName(p, classifyVideo(undefined, undefined, stat.size, false), undefined),
      }
      const meta = ensureMetaEntry(allMeta, key, pathDate.get(p)!)
      if (!meta.videoMap) meta.videoMap = {}
      meta.videoMap[relKey] = entry
      touched(key, relKey)
    } else if (kindNeedsCheck(existing, false)) {
      // A placeholder whose kind is from before the rule. It is not
      // downloaded for this: its name decides, and the archive stamp if an
      // earlier read found one.
      const meta = ensureMetaEntry(allMeta, key, pathDate.get(p)!)
      if (!meta.videoMap) meta.videoMap = {}
      meta.videoMap[relKey] = { ...existing, ...judgeLoose({ name: path.basename(p), archived: existing.archived }, false) }
      touched(key, relKey)
    }
  }

  if (toProbe.length > 0) {
    // Cap parallelism — too many concurrent ffprobe child processes can hit Windows resource
    // limits and cause silent failures on a subset of files.
    const PROBE_CONCURRENCY = 4
    const PROBE_TIMEOUT_MS = 20_000
    const probeOne = async ({ p, idx }: { p: string; idx: number }) => {
      const key = pathKey.get(p)!
      const relKey = pathRelKey.get(p)!
      const stat = stats[idx]!
      const prev = allMeta[key]?.videoMap?.[relKey]
      try {
        // Wrap probeFile in a timeout — a single hanging ffprobe shouldn't stall the whole batch.
        const info = await Promise.race([
          probeFile(p),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('probe timeout')), PROBE_TIMEOUT_MS)),
        ])
        // App-produced clips (have clipOf) keep a hard-coded category based on their saved crop,
        // overriding the automatic classifier so 'vid' can't leak back in after a re-probe.
        let category: VideoEntry['category']
        let kindFrom: KindFrom | undefined
        if (prev?.clipOf) {
          const cropAspect = (prev.clipState as { cropAspect?: string } | undefined)?.cropAspect
          category = cropAspect === '9:16' ? 'short' : 'clip'
        } else {
          // Fallback: a clip that lost its _meta.json clipOf entry (moved out of
          // its folder, meta deleted) still carries an SM clip marker in its
          // container metadata — trust that over the size/aspect heuristic.
          category = parseClipProvenance(info.comment) ?? classifyVideo(info.width, info.height, stat.size, true)
          // What the shape calls `full` is a recording or a plain video
          // (STR-63). A kind the user set by hand stands; otherwise the
          // rule decides, with the file's own marks now that it was read.
          if (category === 'full') {
            if (isKindByHand(prev)) { category = prev.category; kindFrom = 'hand' }
            else ({ category, kindFrom } = judgeLoose({ name: path.basename(p), handlerName: info.handlerName, archived: isArchiveTag(info.encodedBy) }, true))
          }
        }
        const entry: VideoEntry = {
          size: stat.size,
          mtime: stat.mtimeMs,
          duration: info.duration,
          width: info.width,
          height: info.height,
          fps: info.fps,
          codec: info.videoCodec,
          category,
          ...(kindFrom ? { kindFrom } : {}),
          // Preserve clip-export tagging across re-probes
          clipOf: prev?.clipOf,
          clipState: prev?.clipState,
          // The probe read the container tags, so this is a definite answer
          // either way (an archived file that gets re-encoded loses it).
          archived: isArchiveTag(info.encodedBy),
          converted: prev?.converted || isConverterOutput(info),
        }
        const meta = ensureMetaEntry(allMeta, key, pathDate.get(p)!)
        if (!meta.videoMap) meta.videoMap = {}
        meta.videoMap[relKey] = entry
        touched(key, relKey)
      } catch (err) {
        // Probe failed (corrupt file, locked by another process, ffprobe timeout, etc.).
        // Record a stat-only entry so the file isn't invisible to the count and tooltip;
        // a future load will retry the probe (mtime check) and upgrade the entry.
        console.warn(`[refreshVideoMaps] probe failed for ${p}:`, err)
        if (!prev) {
          const entry: VideoEntry = {
            size: stat.size,
            mtime: stat.mtimeMs,
            ...byName(p, classifyVideo(undefined, undefined, stat.size, true), undefined),
          }
          const meta = ensureMetaEntry(allMeta, key, pathDate.get(p)!)
          if (!meta.videoMap) meta.videoMap = {}
          meta.videoMap[relKey] = entry
          touched(key, relKey)
        } else if (kindNeedsCheck(prev, true)) {
          // The file was to be read for its kind and could not be. The
          // kind is decided all the same, by the name and by what the
          // entry already knows, so that a recording does not wait for a
          // check that keeps failing (Archive holds back for one that
          // waits). A plain video found this way is a guess, and the next
          // scan tries the read again.
          const meta = ensureMetaEntry(allMeta, key, pathDate.get(p)!)
          if (!meta.videoMap) meta.videoMap = {}
          meta.videoMap[relKey] = { ...prev, ...judgeLoose({ name: path.basename(p), archived: prev.archived }, false) }
          touched(key, relKey)
        }
      }
    }
    // Run probes in batches of PROBE_CONCURRENCY to avoid overwhelming ffprobe.
    for (let i = 0; i < toProbe.length; i += PROBE_CONCURRENCY) {
      await Promise.all(toProbe.slice(i, i + PROBE_CONCURRENCY).map(probeOne))
    }
  }

  return changedKeys
}

/** Lays the entries one probe run wrote for a stream (`relKeys`, out of
 *  the run's scratch copy `computed`) over the stream's current videoMap,
 *  and says whether any was laid. Every other entry stays as it is now. A
 *  kind the user set by hand while the run was under way stands: the run
 *  judged from the entry as it was when the run began. */
function mergeProbedEntries(target: StreamMeta, computed: Record<string, VideoEntry> | undefined, relKeys: Set<string> | undefined): boolean {
  if (!computed || !relKeys) return false
  const videoMap = { ...(target.videoMap ?? {}) }
  let merged = false
  for (const relKey of relKeys) {
    const entry = computed[relKey]
    if (!entry) continue
    const current = videoMap[relKey]
    const loose = entry.category === 'full' || entry.category === 'video'
    videoMap[relKey] = loose && isKindByHand(current) ? { ...entry, category: current.category, kindFrom: 'hand' } : entry
    merged = true
  }
  if (merged) target.videoMap = videoMap
  return merged
}

/**
 * Remove videoMap entries whose files are no longer in their folder — renames
 * and deletes done outside the app (or via converter rename). Pure scan-time
 * bookkeeping (no probing), so streams:list applies + persists it
 * synchronously BEFORE kicking off the async probe; see the call site for why
 * it must not be deferred. Returns true if anything was removed.
 */
function pruneStaleVideoMapEntries(
  entries: Array<{ key: string; folderPath: string; videos: string[] }>,
  allMeta: Record<string, StreamMeta>,
): boolean {
  let changed = false
  for (const { key, folderPath, videos } of entries) {
    const map = allMeta[key]?.videoMap
    if (!map) continue
    const currentNames = new Set(videos.map(v => relativeKey(folderPath, v)))
    for (const name of Object.keys(map)) {
      if (!currentNames.has(name)) {
        delete map[name]
        changed = true
      }
    }
  }
  return changed
}

/**
 * Hand the records of a video that is no longer in its stream to the file
 * that replaced it (CONV-31): clip drafts, exported clips' source links,
 * markers and audio settings are tied to a video by its file name, and
 * archiving replaces X.mp4 with X.mkv. Each such record moves to the one
 * current video with the same name and another extension; anything else is
 * left alone (shared/videoRecords spells out the rules). Scan-time
 * bookkeeping like the prune above, and it runs right beside it, in the
 * same read, change and write step. Returns true if anything moved.
 */
function adoptOrphanedRecords(
  entries: Array<{ key: string; folderPath: string; videos: string[] }>,
  allMeta: Record<string, StreamMeta>,
): boolean {
  let changed = false
  for (const { key, folderPath, videos } of entries) {
    const entry = allMeta[key]
    if (!entry) continue
    const { meta, moved } = adoptOrphanedVideoRecords(entry, videos.map(v => relativeKey(folderPath, v)))
    if (moved.length === 0) continue
    allMeta[key] = meta
    changed = true
    console.log(`[streams] ${key}: records followed their renamed videos:`, moved)
  }
  return changed
}

// ── What a scan saw of each file (STR-56) ──────────────────────────────
// Inside a cloud sync folder a file being READ gets a new change time as
// well as a new access time (measured 2026-11-18 in a Synology Drive
// library; outside the sync root only the access time moves). The watcher
// cannot tell that from an attribute change, so merely showing a stream's
// thumbnails came back two seconds later as a change to that stream. The
// scan therefore notes, for every file it lists, the size, the modified
// time and whether the data is on disk, and the watcher drops a change
// event for a file that still matches: nothing the list shows has moved.
// `hydrated` reads from the same stat: an offloaded placeholder has no
// blocks allocated (in that library all 497 offloaded files had none and
// all 1,265 local ones had some), so an offload or a download, which moves
// neither the size nor the modified time, still gets through.
interface FileStamp { size: number; mtimeMs: number; hydrated: boolean }
const knownFiles = new Map<string, FileStamp>()
const stampKey = (p: string): string => p.replace(/\\/g, '/').toLowerCase()
function stampFile(p: string): FileStamp | null {
  try {
    const st = fs.statSync(p)
    const stamp: FileStamp = { size: st.size, mtimeMs: st.mtimeMs, hydrated: st.blocks > 0 }
    knownFiles.set(stampKey(p), stamp)
    return stamp
  } catch {
    knownFiles.delete(stampKey(p))
    return null
  }
}
/** Notes every thumbnail and video of a stream, and gives the entry its
 *  thumbnail stamps, which the page compares between reloads. A stat
 *  reads no file data: about 40 microseconds a file, 70 ms for a library
 *  of 1,766 listed files. */
function stampFolder(folder: StreamFolder): void {
  if (folder.isMissing) return
  folder.thumbnailStamps = folder.thumbnails.map(p => {
    const st = stampFile(p)
    return st ? `${st.mtimeMs}:${st.size}` : ''
  })
  for (const v of folder.videos) stampFile(v)
}

/** Assemble one folder-mode StreamFolder from disk + the meta store.
 *  Shared by the full streams:list scan and the scoped streams:listOne
 *  fetch so the two can never drift. (Dump mode has its own grouping
 *  logic and never goes through here.) */
function buildStreamFolder(folderPath: string, relativePath: string, allMeta: Record<string, StreamMeta>): StreamFolder {
  const folderName = path.basename(folderPath)
  const meta = allMeta[relativePath] ?? null
  // Filename game-detection removed — see the dump-mode scan.
  const thumbnails = detectThumbnails(folderPath)
  if (meta?.preferredThumbnail) {
    const idx = thumbnails.findIndex(t => path.basename(t) === meta.preferredThumbnail)
    if (idx > 0) { const [item] = thumbnails.splice(idx, 1); thumbnails.unshift(item) }
  }
  const videos = collectStreamFiles(folderPath).videos
  return {
    folderName,
    folderPath,
    relativePath,
    date: streamFolderDate(folderName),
    meta,
    hasMeta: isMeaningfulMeta(meta),
    detectedGames: [],
    thumbnails,
    videoCount: videos.length,
    videos,
  }
}

// ─────────────────────────────────────────────────────────────────────────────

export function registerStreamsIPC(): void {
  // Current _meta.json health for late-mounting renderers; transitions are
  // pushed via the 'streams:metaHealth' event (see setMetaHealth).
  ipcMain.handle('streams:getMetaHealth', () => metaHealth)

  // Clear the restored-from-backup note once the user has acknowledged it.
  ipcMain.handle('streams:dismissMetaNote', () => {
    if (metaHealth.ok) setMetaHealth({ ok: true })
  })

  // Last successful cloud-locality answer per thumbnail path — the
  // streams:list failure fallback serves these so a timed-out sweep
  // degrades to stale-but-real flags instead of an all-cloud library.
  const lastKnownThumbLocal = new Map<string, boolean>()

  // The library scan behind streams:list. `light` is the listing alone:
  // folders, files and the stored metadata, read and returned in one
  // synchronous pass. It skips the thumbnail cloud check (a PowerShell
  // run, nearly all of a full scan's second), the videoMap prune and the
  // probe, so it writes nothing, sends nothing and leaves
  // thumbnailLocalFlags unset. For callers that draw no row thumbnails
  // from it: the Converter reads titles and audio settings, the
  // Thumbnails page its navigation and asset lists (STR-55).
  const scanStreams = async (event: IpcMainInvokeEvent, dir: string, mode: 'folder-per-stream' | 'dump-folder', light: boolean): Promise<StreamFolder[]> => {
    if (!dir || !fs.existsSync(dir)) return []

    migrateMeta(dir)

    const allMeta = readAllMeta(dir)
    const folders: StreamFolder[] = []
    const today = todayISO()

    if (mode === 'dump-folder') {
      // ── Dump folder scan ──────────────────────────────────────────────────
      const entries = fs.readdirSync(dir, { withFileTypes: true })

      // Group files by date found in filename
      const groups = new Map<string, { videos: string[]; thumbnails: string[] }>()
      for (const entry of entries) {
        if (entry.isDirectory()) continue
        const match = entry.name.match(DATE_IN_NAME_RE)
        if (!match) continue
        const date = match[1]
        if (!groups.has(date)) groups.set(date, { videos: [], thumbnails: [] })
        const ext = path.extname(entry.name).toLowerCase()
        const filePath = path.join(dir, entry.name)
        // Same in-flight-output skip as collectStreamFiles (folder mode).
        if (isInFlightWrite(filePath)) continue
        if (isVideoExtension(ext)) groups.get(date)!.videos.push(filePath)
        else if (IMAGE_EXTS.has(ext)) groups.get(date)!.thumbnails.push(filePath)
      }

      const seenDates = new Set<string>()

      for (const [date, { videos, thumbnails }] of groups) {
        seenDates.add(date)
        const sortedThumbnails = [...thumbnails].sort((a, b) => {
          const [rankA, nameA] = thumbnailSortKey(path.basename(a))
          const [rankB, nameB] = thumbnailSortKey(path.basename(b))
          if (rankA !== rankB) return rankA - rankB
          return nameA.localeCompare(nameB)
        })
        const meta = allMeta[date] ?? null
        if (meta?.preferredThumbnail) {
          const idx = sortedThumbnails.findIndex(t => path.basename(t) === meta.preferredThumbnail)
          if (idx > 0) { const [item] = sortedThumbnails.splice(idx, 1); sortedThumbnails.unshift(item) }
        }
        folders.push({
          folderName: date,
          folderPath: dir,
          relativePath: date,
          date,
          meta,
          hasMeta: isMeaningfulMeta(meta),
          // Filename game-detection removed — games are assigned explicitly,
          // not guessed from filenames (kept on the type as an empty array so
          // the meta.games-or-detected fallbacks downstream simply no-op).
          detectedGames: [],
          thumbnails: sortedThumbnails,
          videoCount: videos.length,
          videos,
        })
      }

      // Meta entries with no files: isMissing only if date is strictly in the past
      for (const [date, meta] of Object.entries(allMeta)) {
        if (seenDates.has(date)) continue
        // Skip stub entries (only videoMap/clipDrafts) — they're caches, not
        // user-meaningful, and shouldn't surface as orphans on missing files.
        if (!isMeaningfulMeta(meta)) continue
        folders.push({
          folderName: date,
          folderPath: dir,
          relativePath: date,
          date,
          meta,
          hasMeta: true,
          detectedGames: [],
          videoCount: 0,
          videos: [],
          thumbnails: [],
          isMissing: date < today,
        })
      }
    } else {
      // ── Folder-per-stream scan ────────────────────────────────────────────
      // Walks recursively so users can group streams under year/month/etc.
      // Each found stream folder may itself contain sub-folders for organization
      // (clips, recordings, exports, …); collectStreamFiles flattens those.
      const streamFolderPaths = findStreamFolders(dir)
      const seenKeys = new Set<string>()

      for (const folderPath of streamFolderPaths) {
        const relativePath = streamKeyOfFolder(dir, folderPath)
        seenKeys.add(relativePath)
        folders.push(buildStreamFolder(folderPath, relativePath, allMeta))
      }

      // Orphaned meta entries (folder gone) — always isMissing in folder mode.
      // Reconstruct the absolute path from the relative key so deep entries
      // also surface as missing rather than silently disappearing.
      for (const [key, meta] of Object.entries(allMeta)) {
        if (seenKeys.has(key)) continue
        // Skip stub entries (only videoMap/clipDrafts) — they're caches, not
        // user-meaningful, and shouldn't surface as orphans on missing folders.
        if (!isMeaningfulMeta(meta)) continue
        const folderName = key.includes('/') ? key.slice(key.lastIndexOf('/') + 1) : key
        if (!isStreamFolderName(folderName)) continue
        const folderPath = path.join(dir, ...key.split('/'))
        folders.push({
          folderName,
          folderPath,
          relativePath: key,
          date: streamFolderDate(folderName),
          meta,
          hasMeta: true,
          detectedGames: [],
          videoCount: 0,
          videos: [],
          thumbnails: [],
          isMissing: true,
        })
      }
    }

    // Sort by calendar date descending; same-day streams descending by index (later streams first)
    folders.sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date)
      if (dateCmp !== 0) return dateCmp
      return streamFolderIndex(b.folderName) - streamFolderIndex(a.folderName)
    })

    // Attach the cached _meta.json entry to each folder so the response carries
    // any cached videoMap and clipDrafts. This intentionally runs even for
    // folders that don't have user-meaningful metadata yet — refreshVideoMaps
    // creates stub entries on first scan, and the renderer needs to read the
    // cached videoMap from them. hasMeta stays governed by isMeaningfulMeta().
    for (const folder of folders) {
      const cached = allMeta[folder.relativePath]
      if (cached && !folder.meta) folder.meta = cached
    }

    // Note what every listed file looks like right now (STR-56): the page
    // compares the thumbnail stamps between reloads, and the watcher's
    // baseline comes from here. A light list is for callers that neither
    // draw thumbnails nor compare, so it skips the stats.
    if (!light) for (const folder of folders) stampFolder(folder)

    // Keys are paths relative to each stream folder (forward-slash); for flat layouts
    // this equals the bare filename, so legacy maps are still valid.
    const videoEntries = folders
      .filter(f => f.videos.length > 0 && !f.isMissing)
      .map(f => ({ key: f.relativePath, folderPath: f.folderPath, date: f.date, videos: f.videos }))

    // Prune videoMap entries for files that no longer exist (renames/deletes
    // done outside the app). This needs only scan-time data, so it runs, and
    // persists, right here: BEFORE the first await of this handler, so the
    // read of _meta.json above, the prune and the write are one synchronous
    // step that nothing can interleave. It used to sit after the thumbnail
    // cloud check below, a wait of a second or more (fifteen at worst), and
    // wrote the start-of-scan copy back whole: any edit saved during that
    // wait, a YouTube link among them, was erased from disk (STR-54). It
    // must NOT ride along with the async probe further down either: prune
    // decisions from a minutes-old file listing applied to a fresh future
    // _meta.json could wrongly delete entries for files that appeared in
    // the meantime (e.g. a clip exported mid-probe).
    if (!light) {
      // Both always run; `||` on the calls themselves would skip the second.
      const pruned = pruneStaleVideoMapEntries(videoEntries, allMeta)
      const adopted = adoptOrphanedRecords(videoEntries, allMeta)
      if (pruned || adopted) {
        try { writeAllMeta(dir, allMeta) }
        catch (err) { console.error('[streams:list] prune write failed:', err) }
      }
    }

    // Compute thumbnail local-flags so the renderer can skip rendering an <img>
    // for cloud-placeholder thumbnails (avoids hanging Chromium's network thread
    // on a cloud provider that's stuck or unreachable).
    const allThumbs = light ? [] : folders.flatMap(f => f.thumbnails)
    if (allThumbs.length > 0) {
      try {
        const t0 = Date.now()
        const flags = await Promise.race([
          checkLocalFiles(allThumbs),
          new Promise<boolean[]>((_, reject) =>
            setTimeout(() => reject(new Error('thumbnail localFiles check timeout')), 15000)
          ),
        ])
        let i = 0
        for (const f of folders) {
          f.thumbnailLocalFlags = flags.slice(i, i + f.thumbnails.length)
          i += f.thumbnails.length
        }
        // Remember per-file results — the failure fallback below serves
        // these instead of blanket-false when a later sweep times out.
        allThumbs.forEach((p, k) => lastKnownThumbLocal.set(p, flags[k]))
        const localCount = flags.filter(Boolean).length
        const cloudCount = flags.length - localCount
        console.log(`[streams:list] thumbnails classified in ${Date.now() - t0}ms: ${localCount} local, ${cloudCount} cloud (of ${flags.length} total)`)
      } catch (err) {
        console.warn('[streams:list] thumbnail localFiles check failed:', err)
        // SAFETY NET, degraded honestly: when classification fails (the
        // 15s timeout under CPU/IO contention — a Blender render or the
        // stream-day OBS encode is enough — or a PowerShell error), fall
        // back to each file's LAST KNOWN flag instead of marking the whole
        // library non-local. The old all-false fallback dumped every row
        // to a cloud placeholder whenever one sweep ran long. Files never
        // classified before stay false (cloud icon: ugly but safe — a
        // file:// load against a stuck provider can hang Chromium).
        for (const f of folders) {
          f.thumbnailLocalFlags = f.thumbnails.map(p => lastKnownThumbLocal.get(p) ?? false)
        }
      }
    }

    // Probe when video files APPEARED since the last cache (the prune
    // above already applied removals, so a delete-only change no longer
    // spins up the probe pipeline at all) — or when a file was
    // OVERWRITTEN IN PLACE: a clip re-export (-y) changes content
    // without changing the name set, and gating on names alone meant
    // the stale entry (old duration/size) survived every restart
    // because refreshVideoMaps' mtime-mismatch re-probe never ran.
    // The mtime drift check is stat-only — cheap next to the directory
    // walk that just happened; ffprobe still only runs inside
    // refreshVideoMaps for the files that actually changed.
    const videoSetChanged = !light && videoEntries.some(({ key, folderPath, videos }) => {
      const cached = allMeta[key]?.videoMap
      if (!cached) return videos.length > 0
      const currentNames = videos.map(v => relativeKey(folderPath, v))
      const cachedNames = new Set(Object.keys(cached))
      if (cachedNames.size !== currentNames.length) return true
      for (const name of currentNames) if (!cachedNames.has(name)) return true
      for (let i = 0; i < videos.length; i++) {
        const entry = cached[currentNames[i]]
        if (!entry) continue
        try {
          const st = fs.statSync(videos[i])
          if (st.mtimeMs !== entry.mtime) return true
          // A recording whose kind is from before the rule, or a plain
          // video that was a guess and whose file is on this PC now, is
          // judged once (STR-63). An offloaded placeholder has no blocks
          // (see FileStamp), so this costs no more than the stat.
          if (kindNeedsCheck(entry, st.blocks > 0)) return true
        } catch { /* unreadable right now — the prune/placeholder paths own it */ }
      }
      return false
    })
    if (videoSetChanged) {
      refreshVideoMaps(videoEntries, allMeta)
        .then(changedKeys => {
          if (changedKeys.size === 0) return
          // The probe can run for minutes (first scan, big import), so by
          // now `allMeta` is a stale scan-time snapshot. Never write it
          // back: re-read the CURRENT file and merge in only what the probe
          // computed (per-file videoMap entries). The read-merge-write is
          // synchronous, so nothing can interleave — metadata edits,
          // deletions, and clip exports made while probing all survive.
          // Only streams the probe actually CHANGED are merged/announced —
          // over-reporting made the renderer refetch the entire library.
          const touchedKeys: string[] = []
          try {
            const fresh = readAllMeta(dir)
            for (const { key, folderPath, date } of videoEntries) {
              if (!changedKeys.has(key)) continue
              const computed = allMeta[key]?.videoMap
              if (!computed || Object.keys(computed).length === 0) continue
              let target = fresh[key]
              if (!target) {
                // Entry vanished while probing. A deleted stream (folder
                // gone) stays deleted; a folder that still exists just has
                // no meta yet — recreate the cache stub. (Dump mode's shared
                // folderPath always exists, matching its pre-existing
                // stub-resurrection behavior for cache-only entries.)
                if (!fs.existsSync(folderPath)) continue
                target = ensureMetaEntry(fresh, key, date)
              }
              // Per-file overlay of what this run wrote: every other entry,
              // and files that appeared after the scan, keep whatever a
              // concurrent writer gave them.
              if (!mergeProbedEntries(target, computed, changedKeys.get(key))) continue
              touchedKeys.push(key)
            }
            if (touchedKeys.length === 0) return
            writeAllMeta(dir, fresh)
          } catch (err) {
            // Meta locked/corrupt right now — drop the merge. The probed
            // entries were never persisted, so the next scan simply
            // re-probes them.
            console.error('[streams:list] videoMap merge failed:', err)
            return
          }
          // Notify the renderer so it re-fetches with the freshly-written
          // videoMap entries (e.g. categories for newly-arrived files). The
          // watcher's _meta.* ignore rule means our own _meta.json write
          // doesn't trigger a streams:changed event automatically. Scoped to the
          // touched streams (folder mode) and quiet in either mode — new
          // files have new paths, so nothing needs a thumbnail cache-bust.
          // A run that touched many streams at once (the first scan after
          // an update that judges every recording again, STR-63) is
          // announced unscoped: one reload of the list, where a scoped
          // event would have the page fetch each of those streams.
          const win = BrowserWindow.fromWebContents(event.sender)
          if (win && !win.isDestroyed()) {
            win.webContents.send('streams:changed',
              mode === 'folder-per-stream' && touchedKeys.length <= SCOPED_RELOAD_MAX
                ? { quiet: true, streamKeys: touchedKeys }
                : { quiet: true })
          }
        })
        .catch(err => console.error('[streams:list] refreshVideoMaps failed:', err))
    }

    return folders
  }

  // Full scans run one at a time per library. Several pages ask for the
  // list around the same moment (three at launch, more after a change),
  // and each full scan pays the cloud check, so scans that overlapped
  // each paid it and slowed one another: three at once took two seconds
  // where one takes one (measured 2026-11-10, STR-55). A request that
  // arrives while a scan is running gets the FOLLOW-UP scan, which starts
  // when the running one ends and is shared by everyone who asked in the
  // meantime: a burst costs two scans at most, and no caller is handed a
  // scan that started before it asked, which the Streams page relies on
  // (its reloads follow its own changes, and STR-54 lays its edits over
  // an answer by the moment of the request). `join` is for a caller that
  // only wants a current list and holds no edits of its own (the Player):
  // it takes the scan already running when there is one.
  interface FullScanSlot {
    running: Promise<StreamFolder[]>
    next: { promise: Promise<StreamFolder[]>; start: () => void } | null
  }
  const fullScans = new Map<string, FullScanSlot>()
  const startFullScan = (key: string, event: IpcMainInvokeEvent, dir: string, mode: 'folder-per-stream' | 'dump-folder'): FullScanSlot => {
    const slot: FullScanSlot = { running: scanStreams(event, dir, mode, false), next: null }
    fullScans.set(key, slot)
    const settled = (): void => {
      if (slot.next) slot.next.start()
      else if (fullScans.get(key) === slot) fullScans.delete(key)
    }
    slot.running.then(settled, settled)
    return slot
  }
  ipcMain.handle('streams:list', (event, dir: string, mode: 'folder-per-stream' | 'dump-folder' = 'folder-per-stream', opts?: { light?: boolean; join?: boolean }): Promise<StreamFolder[]> => {
    if (opts?.light) return scanStreams(event, dir, mode, true)
    const key = `${mode}|${dir}`
    const slot = fullScans.get(key)
    if (!slot) return startFullScan(key, event, dir, mode).running
    if (opts?.join) return slot.running
    if (!slot.next) {
      let start: () => void = () => {}
      const promise = new Promise<StreamFolder[]>((resolve, reject) => {
        start = () => { startFullScan(key, event, dir, mode).running.then(resolve, reject) }
      })
      slot.next = { promise, start }
    }
    return slot.next.promise
  })

  // Scoped single-stream fetch — the data source for targeted
  // `streams:changed { streamKeys }` events (todo #43). Folder-per-stream
  // mode only; dump mode always full-scans. Returns:
  //   - the assembled StreamFolder when the folder exists
  //   - an isMissing entry when the folder is gone but meaningful meta
  //     remains (mirrors the full scan's orphan handling)
  //   - null when nothing remains (the renderer splices the row out)
  ipcMain.handle('streams:listOne', async (event, dir: string, streamKey: string): Promise<StreamFolder | null> => {
    if (!dir || !streamKey || !fs.existsSync(dir)) return null
    const allMeta = readAllMeta(dir)
    const folderPath = path.join(dir, ...streamKey.split('/'))

    if (!fs.existsSync(folderPath)) {
      const meta = allMeta[streamKey]
      if (!meta || !isMeaningfulMeta(meta)) return null
      const folderName = streamKey.includes('/') ? streamKey.slice(streamKey.lastIndexOf('/') + 1) : streamKey
      if (!isStreamFolderName(folderName)) return null
      return {
        folderName,
        folderPath,
        relativePath: streamKey,
        date: streamFolderDate(folderName),
        meta,
        hasMeta: true,
        detectedGames: [],
        videoCount: 0,
        videos: [],
        thumbnails: [],
        isMissing: true,
      }
    }

    const folder = buildStreamFolder(folderPath, streamKey, allMeta)
    stampFolder(folder)

    // The videoMap prune, before the first await for the reason spelled out
    // in streams:list: read, prune and write as one synchronous step, so the
    // write never carries a copy that an edit has since overtaken (STR-54).
    const videoEntry = !folder.isMissing && folder.videos.length > 0
      ? { key: folder.relativePath, folderPath: folder.folderPath, date: folder.date, videos: folder.videos }
      : null
    if (videoEntry) {
      const pruned = pruneStaleVideoMapEntries([videoEntry], allMeta)
      const adopted = adoptOrphanedRecords([videoEntry], allMeta)
      if (pruned || adopted) {
        try { writeAllMeta(dir, allMeta) }
        catch (err) { console.error('[streams:listOne] prune write failed:', err) }
      }
    }

    // Thumbnail cloud classification for just this folder — same safety net
    // as the full scan: on failure mark everything non-local so the renderer
    // shows cloud icons instead of risking a hung file:// load.
    if (folder.thumbnails.length > 0) {
      try {
        const flags = await Promise.race([
          checkLocalFiles(folder.thumbnails),
          new Promise<boolean[]>((_, reject) =>
            setTimeout(() => reject(new Error('thumbnail localFiles check timeout')), 15000)
          ),
        ])
        folder.thumbnailLocalFlags = flags
      } catch (err) {
        console.warn('[streams:listOne] thumbnail localFiles check failed:', err)
        folder.thumbnailLocalFlags = folder.thumbnails.map(() => false)
      }
    }

    // Folder-scoped videoMap maintenance: the same probe / merge pipeline
    // streams:list runs, restricted to this one stream (its prune ran above,
    // before the cloud check). The merge notify is scoped and quiet for the
    // same reasons as the full scan's.
    if (videoEntry) {
      const entry = videoEntry
      const cached = allMeta[entry.key]?.videoMap
      const currentNames = entry.videos.map(v => relativeKey(entry.folderPath, v))
      const videoSetChanged = !cached
        ? entry.videos.length > 0
        : (() => {
            const cachedNames = new Set(Object.keys(cached))
            if (cachedNames.size !== currentNames.length) return true
            for (const name of currentNames) if (!cachedNames.has(name)) return true
            for (let i = 0; i < entry.videos.length; i++) {
              const e = cached[currentNames[i]]
              if (!e) continue
              try {
                const st = fs.statSync(entry.videos[i])
                if (st.mtimeMs !== e.mtime) return true
                // See the same check in streams:list (STR-63).
                if (kindNeedsCheck(e, st.blocks > 0)) return true
              } catch { /* unreadable right now — the prune/placeholder paths own it */ }
            }
            return false
          })()
      if (videoSetChanged) {
        refreshVideoMaps([entry], allMeta)
          .then(changedKeys => {
            if (changedKeys.size === 0) return
            try {
              const fresh = readAllMeta(dir)
              const computed = allMeta[entry.key]?.videoMap
              if (!computed || Object.keys(computed).length === 0) return
              let target = fresh[entry.key]
              if (!target) {
                if (!fs.existsSync(entry.folderPath)) return
                target = ensureMetaEntry(fresh, entry.key, entry.date)
              }
              if (!mergeProbedEntries(target, computed, changedKeys.get(entry.key))) return
              writeAllMeta(dir, fresh)
            } catch (err) {
              console.error('[streams:listOne] videoMap merge failed:', err)
              return
            }
            const win = BrowserWindow.fromWebContents(event.sender)
            if (win && !win.isDestroyed()) {
              win.webContents.send('streams:changed', { quiet: true, streamKeys: [entry.key] })
            }
          })
          .catch(err => console.error('[streams:listOne] refreshVideoMaps failed:', err))
      }
    }

    return folder
  })

  // For each meta-touching IPC: an explicit `metaKeyOverride` lets the renderer
  // pass the canonical key (folder.relativePath). Necessary in dump mode where
  // every stream shares the same folderPath (= the dump dir) and key derivation
  // can't tell them apart. Falls back to deriving from folderPath when omitted.

  // Set of YouTube video ids already linked to a local stream — lets the
  // "Import from YouTube" picker flag / skip already-imported videos.
  ipcMain.handle('streams:getLinkedYouTubeIds', async (): Promise<string[]> => {
    const streamsDir = getStreamsDir()
    if (!streamsDir) return []
    const allMeta = readAllMeta(streamsDir)
    const ids = new Set<string>()
    for (const m of Object.values(allMeta)) { if (m?.ytVideoId) ids.add(m.ytVideoId) }
    return [...ids]
  })

  ipcMain.handle('streams:writeMeta', async (_event, folderPath: string, meta: StreamMeta, metaKeyOverride?: string) => {
    const streamsDir = getStreamsDir() || path.dirname(folderPath)
    const key = metaKeyOverride || streamKeyOfFolder(streamsDir, folderPath)
    const allMeta = readAllMeta(streamsDir)
    // Preserve tracking fields the metadata UIs don't own — videoMap
    // (holds clipOf parent↔clip relationships), clipDrafts (in-progress
    // clip work), and audioSettings (per-track M/S/volume preferences).
    // These are managed by dedicated IPCs (clip:tagExport, clipDraft:*,
    // streams:updateMeta partial writes from the player), and any caller
    // that builds `meta` from scratch — e.g. the MetaModal save path —
    // would otherwise silently wipe them on every save. Callers that
    // spread `{...f.meta!, ...}` already include these so this is a no-op
    // for them; only the from-scratch paths benefit.
    const existing = allMeta[key] ?? ({} as StreamMeta)
    allMeta[key] = {
      ...meta,
      videoMap: meta.videoMap ?? existing.videoMap,
      clipDrafts: meta.clipDrafts ?? existing.clipDrafts,
      audioSettings: meta.audioSettings ?? existing.audioSettings,
    }
    writeAllMeta(streamsDir, allMeta)
  })

  // Merge a partial meta update into the existing entry. Safe for callers that only own a subset
  // of fields (e.g. the thumbnail editor's smThumbnail flags) — preserves any fields edited
  // concurrently from other UI paths.
  ipcMain.handle('streams:updateMeta', async (_event, folderPath: string, partial: Partial<StreamMeta>, metaKeyOverride?: string) => {
    const streamsDir = getStreamsDir() || path.dirname(folderPath)
    const key = metaKeyOverride || streamKeyOfFolder(streamsDir, folderPath)
    const allMeta = readAllMeta(streamsDir)
    const existing = allMeta[key] ?? ({} as StreamMeta)
    allMeta[key] = { ...existing, ...partial }
    writeAllMeta(streamsDir, allMeta)
  })

  // One-time backfill: stamp `ytThumbnailPushedHash` on linked streams that
  // predate the thumbnail-sync-snapshot feature so their (already up-to-date)
  // thumbnails stop reading as an out-of-sync push. Resolves the displayed
  // thumbnail exactly the way streams:list does, then sha1-hashes it (the same
  // hash the mismatch check compares against). Only touches LINKED entries
  // (`ytVideoId`) that LACK the hash — never overwrites a real push snapshot.
  // The caller vouches that local thumbnails already match YouTube.
  ipcMain.handle('streams:backfillThumbnailHashes', async (
    _event,
    dir: string,
    mode: 'folder-per-stream' | 'dump-folder' = 'folder-per-stream',
  ): Promise<{ updated: number; skippedNoThumb: number }> => {
    const streamsDir = dir || getStreamsDir()
    if (!streamsDir || !fs.existsSync(streamsDir)) return { updated: 0, skippedNoThumb: 0 }
    const allMeta = readAllMeta(streamsDir)

    // key → displayed thumbnail path (thumbnails[0] after preferredThumbnail),
    // mirroring the two scan modes in streams:list.
    const thumbByKey = new Map<string, string>()
    const promotePreferred = (sorted: string[], preferred?: string) => {
      if (!preferred) return
      const idx = sorted.findIndex(t => path.basename(t) === preferred)
      if (idx > 0) { const [item] = sorted.splice(idx, 1); sorted.unshift(item) }
    }
    if (mode === 'dump-folder') {
      const groups = new Map<string, string[]>()
      for (const entry of fs.readdirSync(streamsDir, { withFileTypes: true })) {
        if (entry.isDirectory()) continue
        const match = entry.name.match(DATE_IN_NAME_RE)
        if (!match) continue
        if (!IMAGE_EXTS.has(path.extname(entry.name).toLowerCase())) continue
        const arr = groups.get(match[1]) ?? []
        arr.push(path.join(streamsDir, entry.name))
        groups.set(match[1], arr)
      }
      for (const [date, thumbs] of groups) {
        const sorted = thumbs.sort((a, b) => {
          const [rA, nA] = thumbnailSortKey(path.basename(a))
          const [rB, nB] = thumbnailSortKey(path.basename(b))
          return rA !== rB ? rA - rB : nA.localeCompare(nB)
        })
        promotePreferred(sorted, allMeta[date]?.preferredThumbnail)
        if (sorted[0]) thumbByKey.set(date, sorted[0])
      }
    } else {
      for (const folderPath of findStreamFolders(streamsDir)) {
        const key = streamKeyOfFolder(streamsDir, folderPath)
        const thumbs = detectThumbnails(folderPath)
        promotePreferred(thumbs, allMeta[key]?.preferredThumbnail)
        if (thumbs[0]) thumbByKey.set(key, thumbs[0])
      }
    }

    let updated = 0, skippedNoThumb = 0
    for (const [key, meta] of Object.entries(allMeta)) {
      if (!meta?.ytVideoId || meta.ytThumbnailPushedHash) continue
      const thumbPath = thumbByKey.get(key)
      if (!thumbPath) { skippedNoThumb++; continue }
      try {
        const buf = fs.readFileSync(thumbPath)
        allMeta[key] = { ...meta, ytThumbnailPushedHash: crypto.createHash('sha1').update(buf).digest('hex') }
        updated++
      } catch { skippedNoThumb++ }
    }
    if (updated > 0) writeAllMeta(streamsDir, allMeta)
    return { updated, skippedNoThumb }
  })

  // Insert or update a single clip draft in the folder's meta, preserving other drafts.
  // Server-side merge avoids races between concurrent draft edits on different videos in the folder.
  // Coalesce clip-draft notifications per stream key. The player AUTOSAVES
  // drafts on a debounce while the user adjusts clip regions — announcing
  // every save would fire a renderer refetch (listOne + hydration check)
  // per tweak. One trailing event per key once the edits settle is enough
  // for the files grid's draft badge to feel immediate.
  const clipDraftNotifyTimers = new Map<string, NodeJS.Timeout>()
  const notifyClipDraftChange = (key: string): void => {
    const existing = clipDraftNotifyTimers.get(key)
    if (existing) clearTimeout(existing)
    clipDraftNotifyTimers.set(key, setTimeout(() => {
      clipDraftNotifyTimers.delete(key)
      // Meta self-writes are invisible to the watcher (expectSelfWrite),
      // so out-of-watcher writers announce their own scoped change.
      broadcast('streams:changed', { streamKeys: [key] })
    }, 1000))
  }

  ipcMain.handle('clipDraft:save', async (_event, folderPath: string, draft: ClipDraft, metaKeyOverride?: string) => {
    const streamsDir = getStreamsDir() || path.dirname(folderPath)
    const key = metaKeyOverride || streamKeyOfFolder(streamsDir, folderPath)
    const allMeta = readAllMeta(streamsDir)
    const existing = allMeta[key] ?? ({} as StreamMeta)
    const drafts = { ...(existing.clipDrafts ?? {}), [draft.id]: draft }
    allMeta[key] = { ...existing, clipDrafts: drafts }
    writeAllMeta(streamsDir, allMeta)
    notifyClipDraftChange(key)
  })

  // A draft saved before it has a number: this side picks the next free one
  // from the stream's own records, in the same step as the write (read,
  // number, write, with no await between them), and returns the id it gave.
  // The Player uses it for a clip session's first save when its panel has
  // already moved to another stream, where its own list of drafts and
  // exported clips is that other stream's and cannot give a free number
  // (PLR-40). The key always comes from the caller: the draft's home is
  // worked out from its source video's path.
  ipcMain.handle('clipDraft:saveNew', async (_event, folderPath: string, draft: Omit<ClipDraft, 'id'>, metaKeyOverride?: string): Promise<string> => {
    const streamsDir = getStreamsDir() || path.dirname(folderPath)
    const key = metaKeyOverride || streamKeyOfFolder(streamsDir, folderPath)
    const allMeta = readAllMeta(streamsDir)
    const existing = allMeta[key] ?? ({} as StreamMeta)
    const exported = Object.entries(existing.videoMap ?? {})
      .filter(([, entry]) => entry.clipOf === draft.sourceName)
      .map(([relKey]) => relKey.split(/[\\/]/).pop() ?? relKey)
    const id = nextClipDraftId(draft.sourceName, Object.keys(existing.clipDrafts ?? {}), exported)
    allMeta[key] = { ...existing, clipDrafts: { ...(existing.clipDrafts ?? {}), [id]: { ...draft, id } } }
    writeAllMeta(streamsDir, allMeta)
    notifyClipDraftChange(key)
    return id
  })

  ipcMain.handle('clipDraft:delete', async (_event, folderPath: string, draftId: string, metaKeyOverride?: string) => {
    const streamsDir = getStreamsDir() || path.dirname(folderPath)
    const key = metaKeyOverride || streamKeyOfFolder(streamsDir, folderPath)
    const allMeta = readAllMeta(streamsDir)
    const existing = allMeta[key]
    if (!existing?.clipDrafts?.[draftId]) return
    const drafts = { ...existing.clipDrafts }
    delete drafts[draftId]
    allMeta[key] = { ...existing, clipDrafts: drafts }
    writeAllMeta(streamsDir, allMeta)
    // Mirror of clipDraft:save — the badge also clears promptly on delete.
    // (Drafts consumed by an export clear via the converter's scoped send.)
    notifyClipDraftChange(key)
  })

  // Replace one video's marker list in the folder's meta, preserving other
  // videos' markers. Server-side merge mirrors clipDraft:save. Marker
  // mutations are individual user actions (add / edit / delete — no
  // autosave stream), and nothing outside the player renders markers yet,
  // so no streams:changed announcement is needed.
  ipcMain.handle('videoMarkers:save', async (_event, folderPath: string, videoKey: string, markers: VideoMarker[], metaKeyOverride?: string) => {
    const streamsDir = getStreamsDir() || path.dirname(folderPath)
    const key = metaKeyOverride || streamKeyOfFolder(streamsDir, folderPath)
    const allMeta = readAllMeta(streamsDir)
    const existing = allMeta[key] ?? ({} as StreamMeta)
    const all = { ...(existing.videoMarkers ?? {}) }
    if (markers.length > 0) all[videoKey] = markers
    else delete all[videoKey]
    allMeta[key] = { ...existing, videoMarkers: all }
    writeAllMeta(streamsDir, allMeta)
  })

  // Backfill the per-file `archived` and `converted` flags for videoMap
  // entries that predate them (STR-20, STR-40). New probes record both as
  // part of refreshVideoMaps; this covers entries the scan will not
  // re-probe (mtime unchanged) and files that just hydrated. Only local
  // files are probed, never placeholders, so a cloud file stays
  // undetermined until it lands. Returns one verdict per PROBED path; the
  // renderer merges them in.
  ipcMain.handle('videoMap:backfillFlags', async (_event, folderPath: string, videoPaths: string[], metaKeyOverride?: string): Promise<Array<{ path: string; archived: boolean; converted: boolean }>> => {
    if (!Array.isArray(videoPaths) || videoPaths.length === 0) return []
    const localFlags = await checkLocalFiles(videoPaths)
    const eligible = videoPaths.filter((_, i) => localFlags[i])
    if (eligible.length === 0) return []
    const verdicts: Array<{ path: string; archived: boolean; converted: boolean }> = []
    const CONCURRENCY = 4
    let cursor = 0
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, eligible.length) }, async () => {
      while (cursor < eligible.length) {
        const p = eligible[cursor++]
        const tags = await probeContainerTags(p)
        // A failed probe answers undefined and the entry stays
        // undetermined rather than recording false; a probe that read the
        // container and found no marker is a definite no.
        if (tags === undefined) continue
        verdicts.push({ path: p, archived: isArchiveTag(tags.encodedBy), converted: isConverterOutput(tags) })
      }
    }))
    if (verdicts.length === 0) return []
    const streamsDir = getStreamsDir() || path.dirname(folderPath)
    const key = metaKeyOverride || streamKeyOfFolder(streamsDir, folderPath)
    try {
      const allMeta = readAllMeta(streamsDir)
      const existing = allMeta[key]
      if (existing?.videoMap) {
        const videoMap = { ...existing.videoMap }
        let touched = false
        for (const v of verdicts) {
          const relKey = relativeKey(folderPath, v.path)
          const entry = videoMap[relKey]
          if (!entry) continue
          // `converted` is sticky: a known output stays one.
          const converted = entry.converted || v.converted
          if (entry.archived !== v.archived || entry.converted !== converted) { videoMap[relKey] = { ...entry, archived: v.archived, converted }; touched = true }
        }
        if (touched) {
          allMeta[key] = { ...existing, videoMap }
          writeAllMeta(streamsDir, allMeta)
          // Tell the renderer so its in-memory stream picks up the flags;
          // otherwise every visit would find them undetermined and probe
          // again. Scoped to this stream in folder mode (the key IS the
          // stream key); dump mode has no per-stream key, so a full reload.
          const payload = getStreamMode() !== 'dump-folder' ? { streamKeys: [key] } : undefined
          broadcast('streams:changed', payload)
        }
      }
    } catch (err) {
      // The verdicts still go back to the renderer for this session; the
      // next backfill retries the write.
      console.warn('[videoMap:backfillFlags] meta write skipped:', err)
    }
    return verdicts
  })

  // Sets by hand whether a video is a recording or a plain video (STR-63):
  // the click on the tag of a file card, for a wrong guess of the rule in
  // src/shared/videoKind.ts. Only between those two kinds: a clip, a short
  // and a combined video are the app's own and not changed here. The entry
  // says it was set by hand, so no later scan decides it again. Answers
  // whether an entry was written.
  ipcMain.handle('videoMap:setKind', async (_event, folderPath: string, videoPath: string, kind: LooseKind, metaKeyOverride?: string): Promise<boolean> => {
    if (kind !== 'full' && kind !== 'video') return false
    const streamsDir = getStreamsDir() || path.dirname(folderPath)
    const key = metaKeyOverride || streamKeyOfFolder(streamsDir, folderPath)
    const allMeta = readAllMeta(streamsDir)
    const existing = allMeta[key]
    const relKey = relativeKey(folderPath, videoPath)
    const entry = existing?.videoMap?.[relKey]
    if (!existing || !entry || (entry.category !== 'full' && entry.category !== 'video')) return false
    allMeta[key] = { ...existing, videoMap: { ...existing.videoMap, [relKey]: { ...entry, category: kind, kindFrom: 'hand' } } }
    writeAllMeta(streamsDir, allMeta)
    // The watcher ignores _meta.json, so the pages are told here. Scoped to
    // this stream in folder mode; dump mode has no per-stream key.
    broadcast('streams:changed', getStreamMode() !== 'dump-folder' ? { streamKeys: [key] } : undefined)
    return true
  })

  // Tag an exported clip's videoMap entry with clipOf + clipState so the user can reopen it
  // in the clip editor later. Also removes the originating draft if provided. Server-side merge
  // keeps concurrent edits (e.g. refreshVideoMaps) safe.
  ipcMain.handle('clip:tagExport', async (_event, folderPath: string, outputFilename: string, sourceName: string, clipState: unknown, draftId?: string | null, metaKeyOverride?: string) => {
    const streamsDir = getStreamsDir() || path.dirname(folderPath)
    const key = metaKeyOverride || streamKeyOfFolder(streamsDir, folderPath)
    const allMeta = readAllMeta(streamsDir)
    const existing = allMeta[key] ?? ({} as StreamMeta)
    const videoMap = { ...(existing.videoMap ?? {}) }
    const outputPath = path.join(folderPath, outputFilename)
    let stat: fs.Stats | null = null
    try { stat = fs.statSync(outputPath) } catch { /* file not written yet — create minimal entry */ }
    const current = videoMap[outputFilename]
    // App-produced clips always get their category forced: '9:16' crop → 'short', otherwise 'clip'.
    // Overrides anything refreshVideoMaps/classifyVideo may have written.
    const cropAspect = (clipState as { cropAspect?: string } | null)?.cropAspect
    const forcedCategory: VideoEntry['category'] = cropAspect === '9:16' ? 'short' : 'clip'
    // Base: existing entry if present, otherwise minimal stat-derived entry so the VideoEntry
    // contract (size/mtime/category required) is always satisfied.
    const base: VideoEntry = current ?? {
      size: stat?.size ?? 0,
      mtime: stat?.mtimeMs ?? Date.now(),
      category: forcedCategory,
    }
    videoMap[outputFilename] = {
      ...base,
      // Re-exports overwrite the file in place (-y): refresh the size
      // from the NEW stat so the grid shows it immediately. The mtime is
      // deliberately NOT refreshed — the stale mtime is exactly what
      // marks this entry dirty to the listStreams probe gate, which
      // re-probes and heals duration/dimensions on the next scan.
      // Copying the fresh mtime here would declare the stale duration
      // "current" forever.
      ...(stat ? { size: stat.size } : {}),
      category: forcedCategory,
      clipOf: sourceName,
      clipState: clipState as any,
    } as VideoEntry
    const clipDrafts = { ...(existing.clipDrafts ?? {}) }
    if (draftId && clipDrafts[draftId]) delete clipDrafts[draftId]
    allMeta[key] = { ...existing, videoMap, clipDrafts }
    writeAllMeta(streamsDir, allMeta)
  })

  ipcMain.handle('streams:detectStructure', async (_event, dir: string): Promise<DetectedStructure> => {
    const blank = (isEmpty = false): DetectedStructure => ({
      suggestedMode: '', layoutKind: 'unknown', nestingDepth: 0,
      sessionCount: 0, samples: [], groupingHints: [], isEmpty,
    })
    if (!dir || !fs.existsSync(dir)) return blank()
    let isDir = false
    try { isDir = fs.statSync(dir).isDirectory() } catch {}
    if (!isDir) return blank()

    // Treat the folder as empty when it has no user-visible content (system/hidden
    // entries prefixed with _ or . don't count). Lets the UI auto-apply the default
    // mode for fresh-start folders instead of bothering the user with a picker.
    let isEmpty = true
    try {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.name.startsWith('_') || e.name.startsWith('.')) continue
        isEmpty = false
        break
      }
    } catch {}

    const streamFolderPaths = findStreamFolders(dir)

    // Per-stream wins if we found any date-named folders.
    if (streamFolderPaths.length > 0) {
      const depths = streamFolderPaths.map(fp => {
        const rel = path.relative(dir, fp)
        return rel.split(path.sep).length - 1
      })
      const maxDepth = Math.max(...depths)
      const groupingSet = new Set<string>()
      for (const fp of streamFolderPaths) {
        const rel = path.relative(dir, fp)
        const segments = rel.split(path.sep)
        if (segments.length > 1) groupingSet.add(segments.slice(0, -1).join('/'))
      }
      const samples = streamFolderPaths
        .slice()
        .sort((a, b) => path.basename(b).localeCompare(path.basename(a)))
        .slice(0, 5)
        .map(fp => ({
          date: streamFolderDate(path.basename(fp)),
          relativePath: streamKeyOfFolder(dir, fp),
          games: detectGamesFromFolderRecursive(fp),
        }))
      return {
        suggestedMode: 'folder-per-stream',
        layoutKind: maxDepth === 0 ? 'flat' : 'nested',
        nestingDepth: maxDepth,
        sessionCount: streamFolderPaths.length,
        samples,
        groupingHints: [...groupingSet].sort().slice(0, 3),
        isEmpty: false,
      }
    }

    // No date folders → look for dated files in the root (dump layout).
    const groups = new Map<string, { videos: string[]; thumbnails: string[] }>()
    try {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.isDirectory()) continue
        const m = e.name.match(DATE_IN_NAME_RE)
        if (!m) continue
        const date = m[1]
        if (!groups.has(date)) groups.set(date, { videos: [], thumbnails: [] })
        const ext = path.extname(e.name).toLowerCase()
        const filePath = path.join(dir, e.name)
        if (isVideoExtension(ext)) groups.get(date)!.videos.push(filePath)
        else if (IMAGE_EXTS.has(ext)) groups.get(date)!.thumbnails.push(filePath)
      }
    } catch {}

    if (groups.size > 0) {
      const samples = [...groups.entries()]
        .sort(([a], [b]) => b.localeCompare(a))
        .slice(0, 5)
        .map(([date, g]) => ({
          date,
          relativePath: date,
          games: detectGamesFromFiles(g.videos),
        }))
      return {
        suggestedMode: 'dump-folder',
        layoutKind: 'dump',
        nestingDepth: 0,
        sessionCount: groups.size,
        samples,
        groupingHints: [],
        isEmpty: false,
      }
    }

    return blank(isEmpty)
  })

  // (The `streams:listTemplates` handler that listed a `_Templates` folder
  // of external thumbnail source files, and the copy of one into each new
  // stream, were removed 2026-10-05. Thumbnails start in the built-in
  // editor; files made in an outside tool are added like any other file.)

  /** Pick which of the previous episode's thumbnail-ish files carry to a
   *  new episode: ONLY the primary (the stream item's selected thumbnail,
   *  resolved by the renderer and passed as `sourceThumbName`), plus its
   *  canvas .json when it's an SM thumbnail. Copying every variant used to
   *  pile unused alternates through a whole season. Fallback order when no
   *  name arrives (legacy callers): the base SM thumbnail, else the first
   *  candidate. Copies rename the date prefix AND normalize an SM variant
   *  ordinal to the base name — the new episode starts with ONE thumbnail,
   *  its variant 1. */
  const pickEpisodeThumbFiles = (files: string[], sourceThumbName?: string): string[] => {
    const isThumbFile = (f: string) => /thumbnail/i.test(path.basename(f, path.extname(f)))
    const candidates = files.filter(f => isThumbFile(f) && !f.toLowerCase().endsWith('.json'))
    const primary =
      (sourceThumbName && candidates.find(f => f === sourceThumbName)) ||
      candidates.find(f => /_sm-thumbnail\.[^.]+$/i.test(f)) ||
      candidates[0]
    if (!primary) return []
    const picked = [primary]
    const sm = primary.match(/^(.*_sm-thumbnail(?:-\d+)?)\.[^.]+$/i)
    if (sm) {
      const json = `${sm[1]}.json`
      if (files.includes(json)) picked.push(json)
    }
    return picked
  }
  const episodeThumbNewName = (file: string, date: string): string =>
    file.replace(/^\d{4}-\d{2}-\d{2}/, date).replace(/_sm-thumbnail-\d+\./i, '_sm-thumbnail.')

  ipcMain.handle('streams:createFolder', async (
    _event,
    parentDir: string,
    date: string,
    meta?: StreamMeta,
    prevEpisodeFolderPath?: string,
    mode: 'folder-per-stream' | 'dump-folder' = 'folder-per-stream',
    sourceThumbName?: string
  ): Promise<string> => {
    const effectiveMode = mode || getStreamMode() || 'folder-per-stream'

    if (effectiveMode === 'dump-folder') {
      // In dump mode: just write the meta entry (and carry the previous
      // episode's primary thumbnail, below); there is no folder to create.
      if (meta) {
        const allMeta = readAllMeta(parentDir)
        allMeta[date] = meta
        writeAllMeta(parentDir, allMeta)
      }
      if (prevEpisodeFolderPath && fs.existsSync(prevEpisodeFolderPath)) {
        // Copy the PRIMARY thumbnail from the prev episode folder (or dump
        // dir if the prev episode is in dump mode).
        const prevDir = fs.statSync(prevEpisodeFolderPath).isDirectory() ? prevEpisodeFolderPath : parentDir
        // Only files belonging to the prev episode date (dump dir is shared).
        const files = fs.readdirSync(prevDir).filter(f => {
          if (prevDir === parentDir && !f.startsWith(path.basename(prevEpisodeFolderPath))) return false
          try { return fs.statSync(path.join(prevDir, f)).isFile() } catch { return false }
        })
        for (const file of pickEpisodeThumbFiles(files, sourceThumbName)) {
          const dest = path.join(parentDir, episodeThumbNewName(file, date))
          expectSelfWrite(dest)
          fs.copyFileSync(path.join(prevDir, file), dest)
        }
      }
      broadcast('streams:changed', { quiet: true })
      return parentDir
    }

    // Folder-per-stream mode — auto-assign suffix for same-day streams
    const folderName = nextFolderName(parentDir, date)
    const folderPath = path.join(parentDir, folderName)
    // The app's own folder, announced the way its file writes are, so the
    // watcher drops the echo. Unannounced, the new folder came back 1.4 s
    // later as a foreign structural change: a second full scan, and every
    // thumbnail on the Streams page re-stamped and reloaded, which is the
    // flash and the stall after New stream (STR-55). The one quiet event at
    // the end tells the other pages there is a new stream; the page that
    // asked reloads on its own and skips this one.
    expectSelfWrite(folderPath)
    fs.mkdirSync(folderPath, { recursive: true })
    if (meta) {
      const allMeta = readAllMeta(parentDir)
      allMeta[folderName] = meta
      writeAllMeta(parentDir, allMeta)
    }
    if (prevEpisodeFolderPath && fs.existsSync(prevEpisodeFolderPath)) {
      const files = fs.readdirSync(prevEpisodeFolderPath).filter(f => {
        try { return fs.statSync(path.join(prevEpisodeFolderPath, f)).isFile() } catch { return false }
      })
      for (const file of pickEpisodeThumbFiles(files, sourceThumbName)) {
        const dest = path.join(folderPath, episodeThumbNewName(file, date))
        expectSelfWrite(dest)
        fs.copyFileSync(path.join(prevEpisodeFolderPath, file), dest)
      }
    }
    broadcast('streams:changed', { quiet: true })
    return folderPath
  })

  ipcMain.handle('streams:listFilesForDate', async (_event, dir: string, date: string): Promise<string[]> => {
    return filesForDate(dir, date)
  })

  // Library size summary for the streams page header (STR-2). Walks every
  // stream folder (or the dump folder's dated files), sizes each file, and
  // buckets it: videos (full, combined), clips (clip, short), images, and
  // everything else. Video categories come from the videoMap when known,
  // else the same size heuristic the scanner uses for unprobed files. With
  // a cloud sync root, one attribute pass marks which files are local so
  // the on-disk figure can be reported beside the logical one. Async stats
  // in chunks so a large library does not stall the main thread.
  ipcMain.handle('streams:librarySize', async (
    _event,
    dir: string,
    mode: 'folder-per-stream' | 'dump-folder' = 'folder-per-stream',
    cloud = false,
  ): Promise<{
    cloud: boolean
    total: { count: number; bytes: number; onDisk: number }
    recordings: { count: number; bytes: number; onDisk: number }
    otherVideos: { count: number; bytes: number; onDisk: number }
    clips: { count: number; bytes: number; onDisk: number }
    images: { count: number; bytes: number; onDisk: number }
    other: { count: number; bytes: number; onDisk: number }
  }> => {
    const bucket = () => ({ count: 0, bytes: 0, onDisk: 0 })
    const out = { cloud, total: bucket(), recordings: bucket(), otherVideos: bucket(), clips: bucket(), images: bucket(), other: bucket() }
    if (!dir || !fs.existsSync(dir)) return out

    const allMeta = readAllMeta(dir)
    // Every file with the stream key and folder that owns it (for the
    // videoMap lookup).
    const files: Array<{ path: string; key: string; folderPath: string }> = []

    if (mode === 'dump-folder') {
      let entries: fs.Dirent[] = []
      try { entries = await fs.promises.readdir(dir, { withFileTypes: true }) } catch { return out }
      for (const entry of entries) {
        if (entry.isDirectory()) continue
        if (entry.name.startsWith('.') || entry.name.startsWith('_')) continue
        const match = entry.name.match(DATE_IN_NAME_RE)
        if (!match) continue
        const full = path.join(dir, entry.name)
        if (isInFlightWrite(full)) continue
        files.push({ path: full, key: match[1], folderPath: dir })
      }
    } else {
      for (const folderPath of findStreamFolders(dir)) {
        const key = streamKeyOfFolder(dir, folderPath)
        const walk = async (d: string, depth: number) => {
          if (depth > 4) return
          let entries: fs.Dirent[] = []
          try { entries = await fs.promises.readdir(d, { withFileTypes: true }) } catch { return }
          for (const e of entries) {
            if (e.name.startsWith('.') || e.name.startsWith('_')) continue
            const full = path.join(d, e.name)
            if (e.isDirectory()) { await walk(full, depth + 1); continue }
            if (isInFlightWrite(full)) continue
            files.push({ path: full, key, folderPath })
          }
        }
        await walk(folderPath, 0)
      }
    }
    if (files.length === 0) return out

    const sizes = new Array<number>(files.length).fill(0)
    const CHUNK = 64
    for (let i = 0; i < files.length; i += CHUNK) {
      await Promise.all(files.slice(i, i + CHUNK).map(async (f, j) => {
        try { sizes[i + j] = (await fs.promises.stat(f.path)).size } catch { sizes[i + j] = 0 }
      }))
    }
    // One batched attribute pass; outside a sync root every file is local.
    const localFlags = cloud ? await checkLocalFiles(files.map(f => f.path)) : files.map(() => true)

    files.forEach((f, i) => {
      const size = sizes[i]
      const local = localFlags[i]
      const ext = path.extname(f.path).toLowerCase()
      let slot: 'recordings' | 'otherVideos' | 'clips' | 'images' | 'other'
      if (isVideoExtension(ext)) {
        // Recordings, with the combined videos that stand in for them, apart
        // from the videos that are no recording (STR-63). A file the scan
        // has no entry for yet goes by its size, and what the size calls a
        // recording by its name, as the scan itself would have it.
        const known = allMeta[f.key]?.videoMap?.[relativeKey(f.folderPath, f.path)]?.category
        const sized = known ?? classifyVideo(undefined, undefined, size, false)
        const category = known ?? (sized === 'full' ? judgeLoose({ name: path.basename(f.path) }, false).category : sized)
        slot = (category === 'clip' || category === 'short') ? 'clips' : category === 'video' ? 'otherVideos' : 'recordings'
      } else if (IMAGE_EXTS.has(ext)) {
        slot = 'images'
      } else {
        slot = 'other'
      }
      for (const b of [out[slot], out.total]) {
        b.count++
        b.bytes += size
        if (local) b.onDisk += size
      }
    })
    return out
  })

  ipcMain.handle('streams:deleteStreamFiles', async (_event, dir: string, date: string): Promise<void> => {
    // Trash FIRST, metadata second — the same order streams:deleteFolder
    // uses. The old order wrote the meta removal up front and swallowed
    // every trash failure, so a file locked by an external app kept the
    // files on disk while the stream's games/comments/YT link were already
    // destroyed, silently.
    const failed: string[] = []
    for (const filePath of filesForDate(dir, date)) {
      try { await trashItemWithRetry(filePath) } catch { failed.push(path.basename(filePath)) }
    }
    if (failed.length > 0) {
      const shown = failed.slice(0, 3).join(', ')
      throw new Error(
        `Could not move ${failed.length} file${failed.length === 1 ? '' : 's'} to the recycle bin (probably in use by another program): ${shown}${failed.length > 3 ? ', …' : ''}. The stream's metadata was left untouched — close whatever is using the file${failed.length === 1 ? '' : 's'} and delete again.`
      )
    }
    const allMeta = readAllMeta(dir)
    delete allMeta[date]
    writeAllMeta(dir, allMeta)
  })


  /** Substitute the FIRST occurrence of oldDate inside a basename. Returns null
   *  if oldDate isn't present (so callers can skip files that have nothing to
   *  do with this stream). Defensive: filenames like '…-2026-04-01-clip-of-
   *  2026-03-15.mp4' have only their primary date bumped. */
  const replaceFirstDate = (name: string, oldDate: string, newDate: string): string | null => {
    const i = name.indexOf(oldDate)
    if (i === -1) return null
    return name.slice(0, i) + newDate + name.slice(i + oldDate.length)
  }

  /** Walk folderPath recursively. Each returned plan is one file's rename
   *  intent — fromAbs/toAbs absolute paths, plus their videoMap-relative keys. */
  const collectFileRenames = (
    folderPath: string,
    oldDate: string,
    newDate: string,
  ): { fromAbs: string; toAbs: string; fromRelKey: string; toRelKey: string }[] => {
    const out: { fromAbs: string; toAbs: string; fromRelKey: string; toRelKey: string }[] = []
    const walk = (dir: string) => {
      let entries: fs.Dirent[]
      try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
      for (const e of entries) {
        if (e.name.startsWith('_') || e.name.startsWith('.')) continue
        const full = path.join(dir, e.name)
        if (e.isDirectory()) { walk(full); continue }
        const renamed = replaceFirstDate(e.name, oldDate, newDate)
        if (renamed === null) continue
        const toAbs = path.join(dir, renamed)
        out.push({
          fromAbs: full,
          toAbs,
          fromRelKey: relativeKey(folderPath, full),
          toRelKey: relativeKey(folderPath, toAbs),
        })
      }
    }
    walk(folderPath)
    return out
  }

  ipcMain.handle('streams:previewReschedule', async (
    _event,
    folderPath: string,
    oldDate: string,
    newDate: string,
  ): Promise<{
    isDump: boolean
    folderConflict: boolean
    folderRename: { from: string; to: string } | null
    filesToRename: { from: string; to: string; collision: boolean }[]
    hasCollisions: boolean
  }> => {
    const streamsDir = getStreamsDir() || path.dirname(folderPath)
    const isDump = path.resolve(folderPath) === path.resolve(streamsDir)

    let folderConflict = false
    let folderRename: { from: string; to: string } | null = null
    if (!isDump) {
      const oldFolderName = path.basename(folderPath)
      const parent = path.dirname(folderPath)
      const newFolderName = nextFolderName(parent, newDate)
      folderConflict = fs.existsSync(path.join(parent, newFolderName))
      folderRename = { from: oldFolderName, to: newFolderName }
    }

    const fileRenames = collectFileRenames(folderPath, oldDate, newDate)
    // A "collision" is a target path that already exists AND isn't itself one of
    // the sources we're about to rename away (otherwise A→B + B→C wouldn't
    // chain through the temp state).
    const sourceSet = new Set(fileRenames.map(r => r.fromAbs.toLowerCase()))
    const filesToRename = fileRenames
      .filter(r => r.fromAbs !== r.toAbs)
      .map(r => ({
        from: path.relative(folderPath, r.fromAbs).split(path.sep).join('/'),
        to: path.relative(folderPath, r.toAbs).split(path.sep).join('/'),
        collision: fs.existsSync(r.toAbs) && !sourceSet.has(r.toAbs.toLowerCase()),
      }))
    const hasCollisions = filesToRename.some(f => f.collision)

    return { isDump, folderConflict, folderRename, filesToRename, hasCollisions }
  })

  ipcMain.handle('streams:reschedule', async (
    _event,
    folderPath: string,
    oldDate: string,
    newDate: string,
  ): Promise<{ newFolderPath: string; newMetaKey: string; renamedCount: number; skippedCount: number }> => {
    const streamsDir = getStreamsDir() || path.dirname(folderPath)
    const isDump = path.resolve(folderPath) === path.resolve(streamsDir)

    // ── 1. File renames ─────────────────────────────────────────────────────
    const plans = collectFileRenames(folderPath, oldDate, newDate)
    const sourceSet = new Set(plans.map(r => r.fromAbs.toLowerCase()))
    const performed: typeof plans = []
    let skipped = 0
    for (const r of plans) {
      if (r.fromAbs === r.toAbs) continue
      // Skip collisions: a target that exists and isn't itself a source we'll move first.
      if (fs.existsSync(r.toAbs) && !sourceSet.has(r.toAbs.toLowerCase())) { skipped++; continue }
      try {
        fs.renameSync(r.fromAbs, r.toAbs)
        performed.push(r)
      } catch (err) {
        console.warn(`[reschedule] rename failed ${r.fromAbs} → ${r.toAbs}:`, err)
        skipped++
      }
    }

    // ── 2. Rename the stream folder (folder-per-stream only) ────────────────
    // Done BEFORE meta update so we can roll back the file renames cleanly if
    // the folder rename fails. Pause our own watcher first: a Windows
    // ReadDirectoryChangesW handle under the root has been enough on its own
    // to make a directory rename fail with EPERM. Cloud-sync clients
    // (Synology Drive, OneDrive) can also briefly lock the folder, so we
    // still retry a few times.
    // Folder NAMES are basenames; meta KEYS are root-relative (metaKey —
    // the same keys listStreams hands out as relativePath). The old code
    // used basenames for both, so in nested layouts (year/month/stream)
    // the meta lookup below missed entirely: the folder renamed on disk
    // while its meta entry (title, YT link, videoMap) stayed orphaned
    // under the old key. Flat layouts were unaffected because basename
    // and relative path coincide there.
    const oldName = path.basename(folderPath)
    const newName = isDump ? oldName : nextFolderName(path.dirname(folderPath), newDate)
    const newFolderPathPlanned = isDump ? folderPath : path.join(path.dirname(folderPath), newName)
    const oldKey = isDump ? oldDate : streamKeyOfFolder(streamsDir, folderPath)
    const newKey = isDump ? newDate : streamKeyOfFolder(streamsDir, newFolderPathPlanned)
    const needsFolderRename = !isDump && oldName !== newName
    let finalFolderPath = folderPath
    if (needsFolderRename) {
      const newFolderPath = newFolderPathPlanned
      const restartWatcher = await pauseDirWatcher()
      let lastErr: unknown = null
      try {
        // Short escalating retries cover the cloud-sync window. Total ≈ 5s.
        for (const delayMs of [200, 500, 1000, 1500, 2000]) {
          await new Promise(r => setTimeout(r, delayMs))
          try {
            fs.renameSync(folderPath, newFolderPath)
            finalFolderPath = newFolderPath
            lastErr = null
            break
          } catch (err) {
            lastErr = err
            // EPERM/EBUSY are the lock cases; anything else (ENOENT, EEXIST)
            // is permanent — abort the retry loop immediately.
            const code = (err as { code?: string }).code
            if (code !== 'EPERM' && code !== 'EBUSY') break
          }
        }
      } finally {
        restartWatcher()
      }
      if (lastErr) {
        // Roll back file renames in reverse order so chained renames unwind safely.
        console.warn('[reschedule] folder rename failed, rolling back file renames:', lastErr)
        for (let i = performed.length - 1; i >= 0; i--) {
          const r = performed[i]
          try { fs.renameSync(r.toAbs, r.fromAbs) }
          catch (rollbackErr) { console.error(`[reschedule] rollback failed ${r.toAbs} → ${r.fromAbs}:`, rollbackErr) }
        }
        throw lastErr
      }
    }

    // ── 3. Update _meta.json ────────────────────────────────────────────────
    // Only reached if the folder rename succeeded (or wasn't needed). Safe to
    // commit the new key here knowing the folder name on disk matches.
    const allMeta = readAllMeta(streamsDir)
    const entry = allMeta[oldKey]
    if (entry) {
      let updated: StreamMeta = { ...entry, date: newDate }
      // Re-key videoMap entries for renamed files + repoint clipOf refs.
      if (entry.videoMap) {
        const remap = new Map(performed.map(r => [r.fromRelKey, r.toRelKey]))
        const basenameRemap = new Map(performed.map(r => [path.basename(r.fromAbs), path.basename(r.toAbs)]))
        const newVideoMap: NonNullable<StreamMeta['videoMap']> = {}
        for (const [k, v] of Object.entries(entry.videoMap)) {
          const targetKey = remap.get(k) ?? k
          const newClipOf = v.clipOf && basenameRemap.get(v.clipOf)
          newVideoMap[targetKey] = newClipOf ? { ...v, clipOf: newClipOf } : { ...v }
        }
        updated.videoMap = newVideoMap
      }
      // Clip drafts, markers and audio settings name their video too, and
      // used to be left on the old names here (CONV-31). clipOf was already
      // repointed above; a second pass over it finds nothing.
      updated = repointVideoRecords(updated, performed.map(r => ({ from: r.fromRelKey, to: r.toRelKey }))).meta
      // Rewrite preferredThumbnail to track its rename — the file on
      // disk was renamed (date prefix updated), so the stored basename
      // would otherwise point at a non-existent file and the row +
      // sidebar would fall back to whatever happens to sort first in
      // folder.thumbnails. That fallback is what produces the "wrong
      // stream's thumbnail" symptom after back-to-back reschedules.
      if (entry.preferredThumbnail) {
        const renamed = replaceFirstDate(entry.preferredThumbnail, oldDate, newDate)
        if (renamed !== null) updated.preferredThumbnail = renamed
      }
      if (oldKey !== newKey) delete allMeta[oldKey]
      allMeta[newKey] = updated
      writeAllMeta(streamsDir, allMeta)
    }

    if (needsFolderRename) {
      return { newFolderPath: finalFolderPath, newMetaKey: newKey, renamedCount: performed.length, skippedCount: skipped }
    }
    return { newFolderPath: folderPath, newMetaKey: newKey, renamedCount: performed.length, skippedCount: skipped }
  })

  ipcMain.handle('streams:deleteFolder', async (_event, folderPath: string) => {
    // path.dirname is wrong for nested layouts (streams root may be 2+ levels up);
    // pull the canonical streams root from config so the meta key + write target
    // resolve correctly.
    const streamsDir = getStreamsDir() || path.dirname(folderPath)
    const key = streamKeyOfFolder(streamsDir, folderPath)

    // Pause our watcher first: an open ReadDirectoryChangesW handle under
    // the root has made shell.trashItem fail on Windows (IFileOperation
    // needs exclusive access, same constraint as rename).
    const restartWatcher = await pauseDirWatcher()
    try {
      await trashItemWithRetry(folderPath)
    } finally {
      restartWatcher()
    }

    // Only clear meta if the trash actually succeeded — keeps state consistent
    // if e.g. a cloud-sync lock prevented the trash and the folder is still on disk.
    const allMeta = readAllMeta(streamsDir)
    delete allMeta[key]
    writeAllMeta(streamsDir, allMeta)
  })

  ipcMain.handle('streams:removeOrphans', async (_event, streamsDir: string, folderNames: string[]) => {
    const allMeta = readAllMeta(streamsDir)
    for (const name of folderNames) delete allMeta[name]
    writeAllMeta(streamsDir, allMeta)
  })

  interface ConvertMove { from: string; to: string }
  interface ConvertResult {
    moved: number
    skipped: number
    manifest: { moves: ConvertMove[]; createdFolders: string[] }
  }

  ipcMain.handle('streams:convertDumpFolder', async (_event, dirPath: string): Promise<ConvertResult> => {
    let skipped = 0

    const entries = fs.readdirSync(dirPath, { withFileTypes: true })

    // Group files by detected date, skip subdirectories
    const groups = new Map<string, string[]>()
    for (const entry of entries) {
      if (entry.isDirectory()) continue
      const match = entry.name.match(DATE_IN_NAME_RE)
      if (!match) { skipped++; continue }
      const date = match[1]
      if (!groups.has(date)) groups.set(date, [])
      groups.get(date)!.push(entry.name)
    }

    const moves: ConvertMove[] = []
    const createdFolders: string[] = []

    // Create date folders and move files into them
    for (const [date, files] of groups) {
      const folderPath = path.join(dirPath, date)
      const folderExisted = fs.existsSync(folderPath)
      if (!folderExisted) {
        fs.mkdirSync(folderPath)
        createdFolders.push(folderPath)
      }
      for (const file of files) {
        const from = path.join(dirPath, file)
        const to = path.join(folderPath, file)
        fs.renameSync(from, to)
        moves.push({ from, to })
      }
    }

    return { moved: moves.length, skipped, manifest: { moves, createdFolders } }
  })

  ipcMain.handle('streams:undoConvertDumpFolder', async (_event, manifest: { moves: { from: string; to: string }[]; createdFolders: string[] }): Promise<void> => {
    // Move files back to their original locations
    for (const { from, to } of manifest.moves) {
      if (fs.existsSync(to)) fs.renameSync(to, from)
    }
    // Remove only the folders the conversion created, and only if now empty
    for (const folder of manifest.createdFolders) {
      try {
        const remaining = fs.readdirSync(folder)
        if (remaining.length === 0) fs.rmdirSync(folder)
      } catch { /* folder already gone or not empty — leave it */ }
    }
  })

  // ── Directory watcher ──────────────────────────────────────────────────────
  let dirWatcher: StreamsWatcher | null = null
  // Captured so the watcher can be transparently restarted with the same config
  // after operations that need exclusive folder access (reschedule renames a
  // stream folder, delete moves one to the Recycle Bin, offload dehydrates
  // files). The watcher is a single recursive handle on the root now
  // (services/streamsWatcher, see STR-23), so a restart costs one open and
  // touches no file; the pause is kept because the sync client has rejected
  // dehydration while any directory handle under the root was open.
  let currentWatchConfig: { dir: string; mode: 'folder-per-stream' | 'dump-folder'; win: BrowserWindow } | null = null
  // Debounce rapid bursts (e.g. multiple files landing at once) into one event
  let debounceTimer: ReturnType<typeof setTimeout> | null = null
  const DEBOUNCE_MS = 800

  // Stream keys accumulated during the current debounce window. `null`
  // means at least one event in the burst was structural (date-folder
  // add/remove, root-level file, unresolvable path) — the whole burst
  // escalates to a full reload. Reset to a fresh Set on every fire.
  let pendingScopedKeys: Set<string> | null = new Set()

  function notifyChange(win: BrowserWindow, scope: string | null) {
    // scope: the stream key the event resolved to, or null for
    // structural/unresolvable changes (and everything in dump mode).
    //
    // Echo handling note: this used to consult a GLOBAL suppression
    // window (suppressChokidarFireFor) that deferred EVERY fire — echo
    // or genuine external change alike — for ~3s after any app-side
    // write. That role moved to the per-path selfWrites registry: the
    // watcher's event handlers drop announced echoes outright before
    // ever reaching here, so real events fire promptly and nothing
    // unrelated is held hostage by someone else's write.
    if (scope === null) pendingScopedKeys = null
    else if (pendingScopedKeys) pendingScopedKeys.add(scope)
    if (debounceTimer) clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => {
      const keys = pendingScopedKeys
      pendingScopedKeys = new Set()
      if (!win.isDestroyed()) {
        win.webContents.send('streams:changed',
          keys && keys.size > 0 ? { streamKeys: [...keys] } : undefined)
      }
    }, DEBOUNCE_MS)
  }

  // Generation counter guarding the pause/restart dance: a restart closure
  // from pauseDirWatcher only fires if no NEWER watcher lifecycle event
  // (watchDir, unwatchDir, another pause) happened since. Without it, a
  // watchDir call landing mid-pause created a second watcher and the
  // stale restart then stacked a third over it — leaking the second's
  // ReadDirectoryChangesW handles forever, after which every delete /
  // reschedule / offload failed EPERM until an app restart.
  let watchGeneration = 0

  function startDirWatcher(dir: string, mode: 'folder-per-stream' | 'dump-folder', win: BrowserWindow) {
    // Never stack: close whatever is running before overwriting the ref.
    if (dirWatcher) { dirWatcher.close(); dirWatcher = null }
    const isDump = mode === 'dump-folder'
    dirWatcher = startStreamsWatcher({
      dir,
      // dump: root files only. folder: deep enough to cover year/month grouping
      // above the stream folder PLUS sub-org (clips/, recordings/, ...) below it.
      // 6 covers root, year, month, stream, sub-folder, file.
      depth: isDump ? 0 : 6,
      stabilityMs: 1000,
      pollMs: 300,
      // What the last scan saw of a file, so that a change event for one
      // that still looks the same (it was only read) is dropped (STR-56).
      baseline: (p: string) => knownFiles.get(stampKey(p)),
      // Ignore files the app writes itself, otherwise the watcher fires
      // 'change' events for every internal write and the renderer re-runs
      // loadFolders and refreshVideoMaps in a tight feedback loop:
      //   - _meta.* family: the metadata store itself (saved on every edit),
      //     writeAllMeta's atomic-swap sibling (_meta.json.tmp, written and
      //     renamed away on every save, so it would fire a phantom add/unlink
      //     pair each time), and readAllMeta's preserved corrupt copies
      //     (_meta.corrupt-*.json)
      //   - *.tmp: every in-progress ffmpeg output (converter, archive swap,
      //     clip export, combine) is written as `<final>.tmp` and renamed
      //     into place once verified (services/mediaOutput). ffmpeg writes
      //     incrementally, so 'change' events would otherwise fire through
      //     a multi-hour run and thrash thumbnails; the user only needs to
      //     see the final state. The older `*__arc_tmp.<ext>` archive temp
      //     name is kept for jobs persisted before the change.
      //   - in-flight converter outputs: watching a growing ffmpeg output
      //     is churn, and the write-stability stat-polling can race a
      //     cancelled job's file-handle release into an EPERM. The
      //     completion/cancel paths fire their own explicit events, so
      //     nothing is missed. (Via the inFlightWrites registry.)
      //   - the thumbnail editor's assets folder (_thumbnail-assets:
      //     templates and cached images). It holds no stream, so its files
      //     resolve to no stream key, and a write there (saving a template,
      //     caching an image) used to escalate to a full reload that
      //     rescanned the library and reloaded every thumbnail on the
      //     Streams page for a change nothing on that page shows (STR-56).
      ignored: (p: string) => {
        if (path.basename(p).startsWith('_meta.') || /\.tmp$/i.test(p) || /__arc_tmp\.[^.]+$/.test(p)) return true
        if (isThumbnailAssetsPath(dir, p)) return true
        return isInFlightWrite(p)
      },
      // File events resolve to the owning stream folder so the renderer can
      // reload just that stream; anything else (dump mode, root-level files,
      // paths outside a stream folder) escalates the burst to a full reload.
      // Echoes of the app's own writes (thumbnail saves, converter outputs,
      // announced via expectSelfWrite) are dropped outright.
      onFile: (p) => {
        if (consumeSelfWrite(p)) return
        notifyChange(win, isDump ? null : streamKeyOfFile(dir, p))
      },
      // Directory events are structural (a date-named dir appearing or
      // vanishing is a stream create/delete/reschedule): full reload.
      onDir: (p, kind) => {
        // The app's own folder creation, announced like its file writes
        // (New stream): not a foreign change, and its creator has already
        // told the pages (STR-55).
        if (consumeSelfWrite(p)) return
        // Diagnostic: surface every date-named folder appearing in or
        // leaving the streams root, with timestamp. Helps pin down the
        // phantom "2024-06-18" reappearance. The mkdir monkey-patch in
        // main/index catches what the app does; this catches anything else
        // (cloud sync, manual creation). Remove once root cause is found.
        if (isStreamFolderName(path.basename(p))) {
          console.warn(`[streams-watcher ${kind}] ${new Date().toISOString()} ${p}`)
        }
        notifyChange(win, null)
      },
      // The change buffer overflowed during a burst and events were lost:
      // one full reload reconciles whatever landed.
      onOverflow: () => notifyChange(win, null),
      onError: err => console.warn('[streams:watchDir] watcher error:', err),
    })
  }

  /** Briefly close the directory watcher so no ReadDirectoryChangesW handle
   *  under the root is open while we mutate it. Returns a function to restart
   *  the watcher with the original config (call it from a finally block).
   *  Cheap now: the restart re-opens one directory handle and reads no file. */
  pauseDirWatcher = async (): Promise<() => void> => {
    if (!dirWatcher || !currentWatchConfig) return () => {}
    const config = currentWatchConfig
    dirWatcher.close()
    dirWatcher = null
    const gen = ++watchGeneration
    return () => {
      // A newer watchDir/unwatchDir superseded this pause — restarting
      // with the stale config would stack a watcher over the new one.
      if (gen !== watchGeneration) return
      startDirWatcher(config.dir, config.mode, config.win)
      // FS events during the pause were simply lost (nothing rescans on
      // resume) — nudge one QUIET reconcile so anything that landed
      // mid-pause (OBS finishing a recording during an offload drain)
      // shows up without waiting for an unrelated event or flashing
      // the thumbnails.
      if (!config.win.isDestroyed()) {
        config.win.webContents.send('streams:changed', { quiet: true })
      }
    }
  }

  ipcMain.handle('streams:watchDir', async (event, dir: string, mode: 'folder-per-stream' | 'dump-folder' = 'folder-per-stream') => {
    watchGeneration++
    if (dirWatcher) { dirWatcher.close(); dirWatcher = null }
    if (!dir || !fs.existsSync(dir)) { currentWatchConfig = null; return }

    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return

    currentWatchConfig = { dir, mode, win }
    startDirWatcher(dir, mode, win)
  })

  ipcMain.handle('streams:unwatchDir', async () => {
    watchGeneration++
    if (dirWatcher) { dirWatcher.close(); dirWatcher = null }
    if (debounceTimer) { clearTimeout(debounceTimer); debounceTimer = null }
    currentWatchConfig = null
  })
}

// Set inside registerStreamsIPC so the reschedule handler can pause its own
// watcher around the folder rename. Module-scoped so the assignment
// inside the closure is visible to other handlers in the same module — and
// re-exported for outside modules (cloudSync) that need the same pause/restart
// dance around CFAPI dehydrate calls.
let pauseDirWatcher: () => Promise<() => void> = async () => () => {}

/** Pause the streams watcher; returns a restart fn. Module-private
 *  module-let pattern is closed-over by registerStreamsIPC, so callers must
 *  import this wrapper rather than the variable directly. */
export const pauseStreamsWatcher = (): Promise<() => void> => pauseDirWatcher()

// The global suppression window that used to live here
// (suppressNextStreamsChokidarFire) is retired: writers announce their
// exact paths via services/selfWrites.expectSelfWrite and the watcher
// drops those echoes per-path, instead of deferring every event,
// including genuinely external ones, behind a shared timer.
