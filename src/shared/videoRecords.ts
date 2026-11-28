// What a stream item records about one video, and what happens to those
// records when the video gets another name (CONV-31).
//
// A stream's entry in _meta.json keeps several things per video, each tied
// to the video by its FILE NAME:
//   - videoMap[<key>].clipOf   an exported clip's source (a base name)
//   - clipDrafts[<id>]         a clip in progress: sourceName (a base name),
//                              and an id that embeds it ("<name>-clip-2")
//   - videoMarkers[<key>]      timeline markers
//   - audioSettings[<name>]    per-track mute, solo and volume
// (<key> is the videoMap key: the path relative to the stream folder with
// forward slashes, which for a top-level file is its base name.)
//
// When a file was renamed, nothing moved these. Archiving replaces X.mp4
// with X.mkv, and from then on the drafts failed to open and the markers
// and audio settings stopped showing: still in the file, under a name that
// no longer existed. Rescheduling a stream (which renames its files to the
// new date) moved videoMap and clipOf only.
//
// Two functions, both pure:
//   repointVideoRecords       the caller knows the renames (reschedule)
//   adoptOrphanedVideoRecords the scan finds records whose file is gone and
//                             hands them to the one file with the same name
//                             and another extension (an archive swap, or a
//                             conversion done outside the app). It also
//                             repairs libraries archived before this.
// Neither ever drops a draft or a marker.

export interface VideoRecordHolder {
  videoMap?: Record<string, { clipOf?: string }>
  clipDrafts?: Record<string, { id: string; sourceName: string }>
  videoMarkers?: Record<string, Array<{ id: string; time: number; name?: string }>>
  audioSettings?: Record<string, unknown>
}

/** One video's old and new videoMap key. */
export interface VideoRename { from: string; to: string }

const baseOf = (key: string): string => key.slice(key.lastIndexOf('/') + 1)
const dirOf = (key: string): string => (key.includes('/') ? key.slice(0, key.lastIndexOf('/') + 1) : '')
const stemOf = (key: string): string => {
  const base = baseOf(key)
  const dot = base.lastIndexOf('.')
  return (dot > 0 ? base.slice(0, dot) : base).toLowerCase()
}

/** A copy of `meta` in which every record that names a renamed video names
 *  its new file, and a line per record moved (empty when nothing changed,
 *  in which case `meta` itself is returned). */
export function repointVideoRecords<T extends VideoRecordHolder>(meta: T, renames: VideoRename[]): { meta: T; moved: string[] } {
  const moved: string[] = []
  const byKey = new Map<string, string>()
  const byBase = new Map<string, string>()
  const ambiguous = new Set<string>()
  for (const r of renames) {
    if (!r.from || !r.to || r.from === r.to) continue
    byKey.set(r.from, r.to)
    const fb = baseOf(r.from)
    const tb = baseOf(r.to)
    if (fb === tb) continue
    // Two files with one base name in different sub-folders: a base name
    // then does not say which one, so base-name records stay as they are.
    if (byBase.has(fb) && byBase.get(fb) !== tb) ambiguous.add(fb)
    byBase.set(fb, tb)
  }
  for (const b of ambiguous) byBase.delete(b)
  if (byKey.size === 0) return { meta, moved }
  // A record key is either a videoMap key or, for a top-level file and for
  // audio settings, a bare base name.
  const targetOf = (key: string): string | undefined => byKey.get(key) ?? (key.includes('/') ? undefined : byBase.get(key))

  const out: VideoRecordHolder = { ...meta }

  if (meta.videoMap) {
    let touched = false
    const next: NonNullable<VideoRecordHolder['videoMap']> = {}
    for (const [key, entry] of Object.entries(meta.videoMap)) {
      const to = entry.clipOf ? byBase.get(entry.clipOf) : undefined
      if (to) {
        next[key] = { ...entry, clipOf: to }
        touched = true
        moved.push(`clip source of ${key}: ${entry.clipOf} -> ${to}`)
      } else {
        next[key] = entry
      }
    }
    if (touched) out.videoMap = next
  }

  if (meta.clipDrafts) {
    let touched = false
    const next: NonNullable<VideoRecordHolder['clipDrafts']> = {}
    const drafts = Object.values(meta.clipDrafts)
    // Ids that stay as they are come first, so a renamed id never takes one.
    const taken = new Set(drafts.filter(d => !byBase.has(d.sourceName)).map(d => d.id))
    for (const draft of drafts) {
      const to = byBase.get(draft.sourceName)
      if (!to) { next[draft.id] = draft; continue }
      let id = draft.id
      const prefix = `${draft.sourceName}-clip-`
      if (id.startsWith(prefix)) {
        const newPrefix = `${to}-clip-`
        id = newPrefix + id.slice(prefix.length)
        // The new name may already have a draft with this number.
        for (let n = 1; taken.has(id); n++) id = `${newPrefix}${n}`
      }
      taken.add(id)
      next[id] = { ...draft, id, sourceName: to }
      touched = true
      moved.push(`draft ${draft.id}: ${draft.sourceName} -> ${to}`)
    }
    if (touched) out.clipDrafts = next
  }

  if (meta.videoMarkers) {
    let touched = false
    const next: NonNullable<VideoRecordHolder['videoMarkers']> = { ...meta.videoMarkers }
    for (const key of Object.keys(meta.videoMarkers)) {
      const to = targetOf(key)
      if (!to) continue
      const coming = meta.videoMarkers[key] ?? []
      const there = next[to] ?? []
      // Markers already on the new name stay; the old name's markers join
      // them unless the same marker (by id, or by time and name) is there.
      const same = (a: { id: string; time: number; name?: string }, b: { id: string; time: number; name?: string }): boolean =>
        a.id === b.id || (a.time === b.time && (a.name ?? '') === (b.name ?? ''))
      const merged = [...there, ...coming.filter(m => !there.some(t => same(t, m)))].sort((a, b) => a.time - b.time)
      next[to] = merged
      delete next[key]
      touched = true
      moved.push(`markers: ${key} -> ${to} (${coming.length})`)
    }
    if (touched) out.videoMarkers = next
  }

  if (meta.audioSettings) {
    let touched = false
    const next: Record<string, unknown> = { ...meta.audioSettings }
    for (const key of Object.keys(meta.audioSettings)) {
      const to = targetOf(key)
      if (!to) continue
      // Settings made on the new name since the rename are the newer
      // choice and win; the old name's entry is then only a leftover.
      if (next[to] === undefined) next[to] = meta.audioSettings[key]
      delete next[key]
      touched = true
      moved.push(`audio settings: ${key} -> ${to}`)
    }
    if (touched) out.audioSettings = next
  }

  return moved.length > 0 ? { meta: out as T, moved } : { meta, moved }
}

/** Hand the records of videos that are no longer in the stream to the file
 *  that replaced them: for each record whose file is missing, the ONE
 *  current video with the same name and another extension, in the same
 *  sub-folder. No such file, or more than one, and the record is left
 *  alone. `currentKeys` are the videoMap keys of the videos now in the
 *  stream. Returns `meta` itself when there is nothing to adopt. */
export function adoptOrphanedVideoRecords<T extends VideoRecordHolder>(meta: T, currentKeys: string[]): { meta: T; moved: string[] } {
  const current = new Set(currentKeys)
  const currentBases = new Set(currentKeys.map(baseOf))
  const present = (name: string): boolean => current.has(name) || (!name.includes('/') && currentBases.has(name))

  const orphans = new Set<string>()
  for (const entry of Object.values(meta.videoMap ?? {})) if (entry.clipOf && !present(entry.clipOf)) orphans.add(entry.clipOf)
  for (const draft of Object.values(meta.clipDrafts ?? {})) if (!present(draft.sourceName)) orphans.add(draft.sourceName)
  for (const key of Object.keys(meta.videoMarkers ?? {})) if (!present(key)) orphans.add(key)
  for (const key of Object.keys(meta.audioSettings ?? {})) if (!present(key)) orphans.add(key)
  if (orphans.size === 0) return { meta, moved: [] }

  const renames: VideoRename[] = []
  for (const orphan of orphans) {
    const stem = stemOf(orphan)
    const dir = dirOf(orphan)
    const candidates = currentKeys.filter(k => stemOf(k) === stem && (orphan.includes('/') ? dirOf(k) === dir : true))
    if (candidates.length !== 1) continue
    const to = candidates[0]
    // The record may hold a bare base name for a file in a sub-folder.
    renames.push({ from: dirOf(to) + baseOf(orphan), to })
  }
  return repointVideoRecords(meta, renames)
}
