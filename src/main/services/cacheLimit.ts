import { audioCacheManager } from './audioCacheManager'
import { thumbnailCacheManager } from './thumbnailCacheManager'
import { waveformCacheManager } from './waveformCacheManager'
import { getConfig } from '../ipc/store'

/**
 * One limit for every cache (Settings, Cache limit). Each manager lists its
 * entries with a size and a last-used time; when the total passes the
 * limit, the least recently used entries go first, whichever cache they
 * belong to, until the total fits. Reads touch their entries, so what the
 * user is looking at survives and what they have not opened in months
 * goes. Until 2026-09-29 the limit governed the extracted audio tracks
 * only; the thumbnail strips and waveforms grew without bound.
 *
 * Enforcement is debounced: a write schedules a pass a few seconds later,
 * so a burst (200 row thumbnails at startup, 200 strip frames per video)
 * costs one walk of the cache folders, not one per file.
 *
 * A pass never holds the main process (APP-61): the thumbnail cache, tens
 * of thousands of files, is listed with non-blocking calls, and removals
 * go one entry per turn of the event loop. Until 2026-11-27 the whole pass
 * was blocking calls and froze the app for one to two seconds each time.
 */

export interface CacheEntryInfo {
  size: number
  /** Milliseconds since the epoch; older evicts first. */
  lastUsed: number
  remove: () => void | Promise<void>
}

export const DEFAULT_CACHE_LIMIT_BYTES = 1_073_741_824
export const MIN_CACHE_LIMIT_BYTES = 512 * 1024 * 1024

function currentLimit(): number {
  return Math.max(MIN_CACHE_LIMIT_BYTES, getConfig().audioCacheLimit)
}

export async function enforceCacheLimit(limitBytes: number = currentLimit()): Promise<void> {
  // Strips that never finished go first, whatever the total: no listing
  // includes them, so the limit below cannot see them (APP-64).
  await thumbnailCacheManager.removeAbandonedStrips()
  // The slow listing first, so the two quick ones are read at the moment
  // the decision is made.
  const thumbnails = await thumbnailCacheManager.listEntries()
  const entries: CacheEntryInfo[] = [
    ...audioCacheManager.listEntries(),
    ...thumbnails,
    ...waveformCacheManager.listEntries(),
  ]
  let total = entries.reduce((s, e) => s + e.size, 0)
  if (total <= limitBytes) return
  entries.sort((a, b) => a.lastUsed - b.lastUsed)
  for (const e of entries) {
    if (total <= limitBytes) break
    try { await e.remove(); total -= e.size } catch (err) { console.warn('[cache] eviction failed', err) }
    // Let input and IPC through between removals.
    await new Promise<void>(resolve => setImmediate(resolve))
  }
}

let timer: ReturnType<typeof setTimeout> | null = null
// One pass at a time. A request that arrives while a pass is running is
// kept and served by one more pass afterwards, so two passes never remove
// entries from the same listing.
let running = false
let requestedWhileRunning = false

async function runPass(): Promise<void> {
  if (running) { requestedWhileRunning = true; return }
  running = true
  try {
    await enforceCacheLimit()
  } catch (err) {
    console.warn('[cache] enforcement failed', err)
  } finally {
    running = false
    if (requestedWhileRunning) {
      requestedWhileRunning = false
      scheduleCacheEnforcement()
    }
  }
}

export function scheduleCacheEnforcement(delayMs = 5000): void {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    void runPass()
  }, delayMs)
}
