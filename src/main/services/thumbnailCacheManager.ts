import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { pathToFileURL } from 'url'
import { app } from 'electron'
import { removeTree } from './removeTree'

// Version 2: timecodes store the *actual* seeked time of each captured
// frame (rather than the requested time), and frames that landed on the
// same keyframe are deduped at generation. Older caches are silently
// invalidated so the strip regenerates without visual repeats.
const CACHE_VERSION = 2

/** Width of a cached row thumbnail (STR-17): the streams list's widest
 *  thumbnail column (170 px) at a 2.25 device pixel ratio. One size for
 *  every column width, so the column drag only CSS-scales it. Bumping this
 *  invalidates every entry through the sidecar's `width`. */
export const ROW_THUMB_WIDTH = 384

interface ThumbnailMeta {
  filePath: string
  mtime: number
  timecodes: number[]
  version?: number
  /** Bytes the strip's folder holds, recorded when the strip is finalized
   *  so that the cache limit pass reads this one file instead of asking
   *  the size of 300 frames (APP-61). Absent on a strip written before
   *  2026-11-27; the first pass that meets one measures it and records it. */
  size?: number
}

/** A strip's folder is named by `hashKey`: the md5 of its source path. */
const STRIP_DIR_RE = /^[0-9a-f]{32}$/

/** How long a strip may sit without its meta.json before it counts as
 *  abandoned. Generating one takes minutes and writes a frame every few
 *  seconds, so a day without a new file is far past any doubt. */
const ABANDONED_STRIP_MS = 24 * 60 * 60 * 1000

/** One cache entry as the shared limit sees it (services/cacheLimit.ts). */
type LimitEntry = { size: number; lastUsed: number; remove: () => void | Promise<void> }

// The listings below never block the main process: a strip folder is 300
// files and the cache holds tens of thousands, and asking each one's size
// with blocking calls froze the whole app for one to two seconds every
// time the limit was checked or Settings asked for the cache size (APP-61).
// Calls go a few at a time so the walk does not monopolize the file
// thread pool either.
const WALK_CONCURRENCY = 16

/** `fn` over every item, at most `limit` running at once; results in order. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const i = next++
      results[i] = await fn(items[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}

/** Bytes of the files directly inside `dir`; 0 for a folder that is gone. */
async function dirSize(dir: string): Promise<number> {
  let names: string[]
  try { names = await fs.promises.readdir(dir) } catch { return 0 }
  const sizes = await mapLimit(names, WALK_CONCURRENCY, async name => {
    try { return (await fs.promises.stat(path.join(dir, name))).size } catch { return 0 }
  })
  return sizes.reduce((sum, n) => sum + n, 0)
}

class ThumbnailCacheManager {
  private _cacheDir: string | null = null

  get cacheDir(): string {
    if (!this._cacheDir) {
      this._cacheDir = path.join(app.getPath('temp'), 'stream-manager', 'thumbnail-cache')
      fs.mkdirSync(this._cacheDir, { recursive: true })
    }
    return this._cacheDir
  }

  hashKey(filePath: string): string {
    return crypto.createHash('md5').update(filePath).digest('hex')
  }

  private metaPath(hash: string): string {
    return path.join(this.cacheDir, hash, 'meta.json')
  }

  private framePath(hash: string, index: number): string {
    return path.join(this.cacheDir, hash, `${String(index).padStart(4, '0')}.jpg`)
  }

  /** Returns timecodes and file:// URLs for all 200 frames if valid cache exists, null otherwise. */
  getCached(filePath: string): { timecodes: number[]; frameUrls: string[] } | null {
    const hash = this.hashKey(filePath)
    const metaFile = this.metaPath(hash)

    let meta: ThumbnailMeta
    try {
      meta = JSON.parse(fs.readFileSync(metaFile, 'utf-8'))
    } catch {
      return null
    }

    // Reject older cache formats so the strip regenerates with the
    // dedup-by-actualTime behavior introduced in v2.
    if (meta.version !== CACHE_VERSION) return null

    // Validate source file mtime
    try {
      const stat = fs.statSync(filePath)
      if (Math.floor(stat.mtimeMs) !== meta.mtime) return null
    } catch {
      return null
    }

    // Validate all frame files exist
    const frameUrls: string[] = []
    for (let i = 0; i < meta.timecodes.length; i++) {
      const fp = this.framePath(hash, i)
      if (!fs.existsSync(fp)) return null
      frameUrls.push(pathToFileURL(fp).toString())
    }

    this.touch(metaFile)
    return { timecodes: meta.timecodes, frameUrls }
  }

  /** A hit counts as use for the shared cache limit's least-recently-used
   *  order (NTFS does not maintain access times by default); the entry's
   *  sidecar carries the stamp. */
  private touch(file: string): void {
    try { const now = new Date(); fs.utimesSync(file, now, now) } catch {}
  }

  /** Write a single JPEG frame (base64 data URL) to disk. */
  saveFrame(filePath: string, index: number, dataUrl: string): void {
    const hash = this.hashKey(filePath)
    const dir = path.join(this.cacheDir, hash)
    fs.mkdirSync(dir, { recursive: true })
    const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '')
    fs.writeFileSync(this.framePath(hash, index), Buffer.from(base64, 'base64'))
  }

  /** Write meta.json once all frames are saved, with the size of what the
   *  folder now holds (the frames plus this file, near enough). */
  async finalizeMeta(filePath: string, timecodes: number[]): Promise<void> {
    const hash = this.hashKey(filePath)
    let mtime = 0
    try { mtime = Math.floor((await fs.promises.stat(filePath)).mtimeMs) } catch {}
    const metaFile = this.metaPath(hash)
    const meta: ThumbnailMeta = { filePath, mtime, timecodes, version: CACHE_VERSION }
    let frames = await dirSize(path.dirname(metaFile))
    // A regenerated strip still has its previous meta.json in the folder.
    try { frames -= (await fs.promises.stat(metaFile)).size } catch { /* first time: none to leave out */ }
    meta.size = frames + Buffer.byteLength(JSON.stringify(meta))
    await fs.promises.writeFile(metaFile, JSON.stringify(meta))
  }

  /** A finished strip's size: the one recorded in its meta.json, or, for a
   *  strip from before sizes were recorded, measured now and recorded for
   *  next time. Recording rewrites meta.json, whose modified time is the
   *  strip's last-used stamp, so the times are put back; and the rewrite is
   *  dropped if the file changed while the folder was being measured (a
   *  read touched it, or the strip was regenerated). */
  private async stripSize(dir: string, metaFile: string, st: fs.Stats): Promise<number> {
    let meta: ThumbnailMeta | null = null
    try { meta = JSON.parse(await fs.promises.readFile(metaFile, 'utf-8')) } catch { /* unreadable: measure, record nothing */ }
    if (meta && typeof meta.size === 'number') return meta.size
    const size = await dirSize(dir)
    if (!meta) return size
    const tmp = `${metaFile}.${process.pid}.tmp`
    try {
      await fs.promises.writeFile(tmp, JSON.stringify({ ...meta, size }))
      await fs.promises.utimes(tmp, st.atime, st.mtime)
      const now = await fs.promises.stat(metaFile)
      if (now.mtimeMs !== st.mtimeMs || now.size !== st.size) throw new Error('meta.json changed meanwhile')
      await fs.promises.rename(tmp, metaFile)
    } catch {
      // Not recorded this time; the next pass measures the strip again.
      try { await fs.promises.unlink(tmp) } catch { /* never written, or already renamed */ }
    }
    return size
  }

  // ── Keystone thumbnail ──────────────────────────────────────────────────
  // A single representative frame per video (used by the file grid / converter
  // rows). Stored in its own subdir so it survives the strip being flushed, but
  // still under cacheDir so it counts toward getTotalSize() and clears with the
  // rest. One-way: derived FROM the strip, never written back into it.

  private keystoneJpgPath(hash: string): string {
    return path.join(this.cacheDir, 'keystone', `${hash}.jpg`)
  }
  private keystoneMetaPath(hash: string): string {
    return path.join(this.cacheDir, 'keystone', `${hash}.json`)
  }
  private writeKeystoneMeta(filePath: string, hash: string): void {
    let mtime = 0
    try { mtime = Math.floor(fs.statSync(filePath).mtimeMs) } catch {}
    fs.writeFileSync(this.keystoneMetaPath(hash), JSON.stringify({ filePath, mtime }))
  }

  /** Returns the keystone's file:// URL if a valid (mtime-matching) one exists. */
  getKeystone(filePath: string): string | null {
    const hash = this.hashKey(filePath)
    let meta: { mtime: number }
    try { meta = JSON.parse(fs.readFileSync(this.keystoneMetaPath(hash), 'utf-8')) } catch { return null }
    try {
      const stat = fs.statSync(filePath)
      if (Math.floor(stat.mtimeMs) !== meta.mtime) return null
    } catch { return null }
    const jpg = this.keystoneJpgPath(hash)
    if (!fs.existsSync(jpg)) return null
    this.touch(this.keystoneMetaPath(hash))
    return pathToFileURL(jpg).toString()
  }

  /** Persist a freshly-generated frame (base64 JPEG data URL) as the keystone. */
  saveKeystone(filePath: string, dataUrl: string): void {
    const hash = this.hashKey(filePath)
    fs.mkdirSync(path.join(this.cacheDir, 'keystone'), { recursive: true })
    const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '')
    fs.writeFileSync(this.keystoneJpgPath(hash), Buffer.from(base64, 'base64'))
    this.writeKeystoneMeta(filePath, hash)
  }

  /** If the player's strip cache exists, copy its frame nearest the temporal
   *  midpoint into the keystone cache and return its URL. Null if no strip. */
  deriveKeystoneFromStrip(filePath: string): string | null {
    const cached = this.getCached(filePath)
    if (!cached || cached.timecodes.length === 0) return null
    const tcs = cached.timecodes
    const target = (tcs[0] + tcs[tcs.length - 1]) / 2
    let bestIdx = 0
    let bestDelta = Infinity
    for (let i = 0; i < tcs.length; i++) {
      const d = Math.abs(tcs[i] - target)
      if (d < bestDelta) { bestDelta = d; bestIdx = i }
    }
    const hash = this.hashKey(filePath)
    const dest = this.keystoneJpgPath(hash)
    try {
      fs.mkdirSync(path.dirname(dest), { recursive: true })
      fs.copyFileSync(this.framePath(hash, bestIdx), dest)
      this.writeKeystoneMeta(filePath, hash)
      return pathToFileURL(dest).toString()
    } catch { return null }
  }

  // ── Row thumbnails (STR-17) ─────────────────────────────────────────────
  // The streams list's thumbnail column shows each stream's primary
  // thumbnail (usually 1280x720) at 85 to 170 px. A pre-scaled JPEG per
  // source file lives here so the rows load a small image instead of
  // asking Chromium to downscale a large one every frame. Keyed by path
  // hash with an mtime sidecar, like the keystone frames: a re-rendered
  // thumbnail changes the mtime and the entry regenerates. Counts toward
  // the cache size and clears with the rest.

  private rowThumbJpgPath(hash: string): string {
    return path.join(this.cacheDir, 'rows', `${hash}.jpg`)
  }
  private rowThumbMetaPath(hash: string): string {
    return path.join(this.cacheDir, 'rows', `${hash}.json`)
  }

  /** The cached row thumbnail's file:// URL (with the source mtime as a
   *  cache-busting query) when it exists and matches the source's mtime. */
  getRowThumb(filePath: string, sourceMtime: number): string | null {
    const hash = this.hashKey(filePath)
    let meta: { mtime: number; width: number }
    try { meta = JSON.parse(fs.readFileSync(this.rowThumbMetaPath(hash), 'utf-8')) } catch { return null }
    if (meta.mtime !== sourceMtime || meta.width !== ROW_THUMB_WIDTH) return null
    const jpg = this.rowThumbJpgPath(hash)
    if (!fs.existsSync(jpg)) return null
    this.touch(this.rowThumbMetaPath(hash))
    return `${pathToFileURL(jpg).toString()}?m=${sourceMtime}`
  }

  /** Persist a freshly scaled row thumbnail; returns its URL. */
  saveRowThumb(filePath: string, jpeg: Buffer, sourceMtime: number): string {
    const hash = this.hashKey(filePath)
    fs.mkdirSync(path.join(this.cacheDir, 'rows'), { recursive: true })
    fs.writeFileSync(this.rowThumbJpgPath(hash), jpeg)
    fs.writeFileSync(this.rowThumbMetaPath(hash), JSON.stringify({ filePath, mtime: sourceMtime, width: ROW_THUMB_WIDTH }))
    return `${pathToFileURL(this.rowThumbJpgPath(hash)).toString()}?m=${sourceMtime}`
  }

  /** Entries for the shared cache limit (services/cacheLimit.ts): each
   *  finished strip (a hash folder with its meta.json; one still being
   *  written has none and is skipped), each keystone frame, and each row
   *  thumbnail, last used when its sidecar was last written or touched. */
  async listEntries(): Promise<LimitEntry[]> {
    const out: LimitEntry[] = []
    const pairs = async (dir: string): Promise<void> => {
      let names: string[]
      try { names = await fs.promises.readdir(dir) } catch { return }
      const found = await mapLimit(names.filter(f => f.endsWith('.json')), WALK_CONCURRENCY, async (f): Promise<LimitEntry | null> => {
        const json = path.join(dir, f)
        const jpg = path.join(dir, f.replace(/\.json$/, '.jpg'))
        try {
          const st = await fs.promises.stat(json)
          let size = st.size
          try { size += (await fs.promises.stat(jpg)).size } catch {}
          return {
            size,
            lastUsed: st.mtimeMs,
            remove: async () => { try { await fs.promises.unlink(jpg) } catch {} await fs.promises.unlink(json) },
          }
        } catch { return null }
      })
      for (const e of found) if (e) out.push(e)
    }
    let names: string[] = []
    try { names = await fs.promises.readdir(this.cacheDir) } catch {}
    for (const entry of names) {
      if (entry === 'keystone' || entry === 'rows') continue
      const dir = path.join(this.cacheDir, entry)
      const metaFile = path.join(dir, 'meta.json')
      let st: fs.Stats
      try { st = await fs.promises.stat(metaFile) } catch { continue /* no meta.json: a strip still being written, or not a strip */ }
      out.push({
        size: await this.stripSize(dir, metaFile, st),
        lastUsed: st.mtimeMs,
        remove: async () => { await fs.promises.rm(dir, { recursive: true, force: true }) },
      })
    }
    await pairs(path.join(this.cacheDir, 'keystone'))
    await pairs(path.join(this.cacheDir, 'rows'))
    return out
  }

  /** Remove the strips that never finished (APP-64). A strip has no
   *  meta.json until its last frame is saved. When the video is closed
   *  first, the frames written so far stay, and nothing ever reads them:
   *  the next generation starts again from the first frame. The limit pass
   *  cannot list such a folder (it has no last-used stamp), so it was
   *  never counted and never removed. One whose newest file is older than
   *  `maxAgeMs` is no longer being generated, and goes. Only folders named
   *  like a strip are considered, and only a meta.json that is definitely
   *  absent counts: a read error leaves the folder alone. Returns how many
   *  were removed. */
  async removeAbandonedStrips(maxAgeMs = ABANDONED_STRIP_MS): Promise<number> {
    let names: string[]
    try { names = await fs.promises.readdir(this.cacheDir) } catch { return 0 }
    let removed = 0
    for (const entry of names) {
      if (!STRIP_DIR_RE.test(entry)) continue
      const dir = path.join(this.cacheDir, entry)
      try {
        await fs.promises.stat(path.join(dir, 'meta.json'))
        continue // finished
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') continue
      }
      let files: string[]
      try { files = await fs.promises.readdir(dir) } catch { continue }
      // The folder's own time stands in for an empty one.
      const times = await mapLimit([dir, ...files.map(f => path.join(dir, f))], WALK_CONCURRENCY, async p => {
        try { return (await fs.promises.stat(p)).mtimeMs } catch { return 0 }
      })
      const newest = Math.max(...times)
      if (newest === 0 || Date.now() - newest < maxAgeMs) continue
      try {
        await fs.promises.rm(dir, { recursive: true, force: true })
        removed++
      } catch (err) {
        console.warn('[cache] could not remove an abandoned strip', dir, err)
      }
    }
    return removed
  }

  /** Bytes on disk, for Settings. A finished strip counts by its recorded
   *  size; every other folder (the keystone and row images, a strip still
   *  being written or left half-written) is measured file by file. `exact`
   *  measures every file regardless: after a clear, what matters is what
   *  is really still there, and a strip whose frames went but whose
   *  meta.json stayed would otherwise report its old size. */
  async getTotalSize(exact = false): Promise<number> {
    let names: string[] = []
    try { names = await fs.promises.readdir(this.cacheDir) } catch { return 0 }
    let total = 0
    for (const entry of names) {
      const dir = path.join(this.cacheDir, entry)
      let recorded: number | null = null
      if (!exact && entry !== 'keystone' && entry !== 'rows') {
        try {
          const meta: ThumbnailMeta = JSON.parse(await fs.promises.readFile(path.join(dir, 'meta.json'), 'utf-8'))
          if (typeof meta.size === 'number') recorded = meta.size
        } catch { /* no meta.json, or unreadable: measure */ }
      }
      total += recorded ?? await dirSize(dir)
    }
    return total
  }

  /** Remove every cached file; returns the ones that could not be removed
   *  (see removeTree). The folder is recreated lazily on the next use. */
  clearAll(): string[] {
    const failed = removeTree(this.cacheDir)
    if (failed.length === 0) this._cacheDir = null
    return failed
  }
}

export const thumbnailCacheManager = new ThumbnailCacheManager()
