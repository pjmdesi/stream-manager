import React, { useState, useEffect, useCallback, useRef } from 'react'
import {
  GripVertical, Film, FolderOpen, Wand2, Combine,
  CheckCircle2, AlertCircle, AlertTriangle, Loader2, ListX,
  RefreshCw, Pause, Play, Ban, X, Cloud
} from 'lucide-react'
import { Button } from '../ui/Button'
import { Checkbox } from '../ui/Checkbox'
import { Tooltip } from '../ui/Tooltip'
import { VideoThumb } from '../ui/VideoThumb'
import { FileDropZone } from '../ui/FileDropZone'
import { useOpenItems } from '../../context/OpenItemsContext'
import { displayPath } from '../../lib/displayPath'
import { formatBytes } from '../../lib/formatBytes'
import { formatTimecode } from '../../lib/formatTimecode'
import { rowActionClass } from '../ui/rowAction'
import { VIDEO_EXTENSIONS, isVideoFile } from '../../../../shared/videoExts'
import { recordingStart } from '../../../../shared/streamKey'
import { useDragAutoScroll } from '../../hooks/useDragAutoScroll'
import { subscribeHydration } from '../../lib/hydrationCache'
import { usePageActivity } from '../../context/PageActivityContext'
import { useCloudOps } from '../../context/CloudOpsContext'

// ─── Types ────────────────────────────────────────────────────────────────────

interface CombineFile {
  path: string
  name: string
  duration: number | null   // seconds, null = not yet probed
  timestamp: Date | null    // parsed from filename
  /** File size in bytes (batched files:getFileSizes). null = still loading.
   *  (A stat, so it's safe on cloud placeholders.) */
  size: number | null
  /** Cloud state: false = offloaded placeholder (NOT probed — probing
   *  reads the header, which hydrates the whole file; it downloads when
   *  the job combines). null = check still in flight. */
  local: boolean | null
  /** Owning stream item when the file was sent from a stream — powers the
   *  row's title link and the group's orphan warning. Tagged PER FILE (not
   *  on the group) so cross-group moves keep their provenance. */
  stream?: { folderPath: string; label: string; date?: string }
  /** True once "delete source files" trashed THIS file after a successful
   *  combine — the row stays visible, grayed with a struck filename.
   *  Per-file (not per-run) so a partial trash failure shows honestly. */
  deleted?: boolean
  // Stream properties from the same probe — drive the compatibility gate
  // (-c copy concat needs matching streams; mismatches glitch at the joins).
  codec: string | null
  width: number | null
  height: number | null
  fps: number | null
  /** Audio layout (codec/channels/sampleRate per track). null = not yet
   *  probed. Layout drift between OBS sessions (track count, AAC↔Opus) is
   *  just as fatal to a copy-concat as a codec change — and used to pass
   *  the old advisory silently, which only compared video streams. */
  audioTracks: { codec: string; channels: number; sampleRate?: number }[] | null
}

/** One combine JOB: its own file set, output, options, and lifecycle.
 *  Stream sends group by stream item; external drops make their own group.
 *  Only one group RUNS at a time (the combine IPC is single-run), tracked
 *  page-level in `runState`. */
interface CombineGroup {
  id: number
  /** Generating stream item; undefined for external-drop groups. The
   *  "same as source" output default keeps resolving against THIS even
   *  when foreign files join the group (spec rule). */
  stream?: { folderPath: string; label: string; date?: string }
  /** Header label for external groups (the drop's common folder name). */
  label: string
  files: CombineFile[]
  outputPath: string
  deleteAfter: boolean
  /** The finished run's output — while set, the group's body shows the
   *  converter-style done row instead of file rows + options. */
  completed: { path: string; elapsedMs: number } | null
  error: string | null
  cancelledNotice: boolean
  /** A run that stopped itself after downloading its cloud sources because
   *  the freshly probed files raised a warning the user had no chance to
   *  see before the download (COMB-4). The warning banners render from
   *  the probed rows; this line says why the combine did not start. */
  holdNotice: string | null
}

interface PendingFiles {
  paths: string[]
  token: number
  stream?: { folderPath: string; label: string; date?: string }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function nameOf(p: string): string {
  return p.split(/[\\/]/).pop() ?? p
}

function dirOf(p: string): string {
  return p.replace(/[\\/][^\\/]+$/, '')
}

/** Default output for a group: "same as source". Stream groups resolve
 *  against the GENERATING stream's folder (even when foreign files have
 *  joined — spec rule); external groups against the first file's folder. */
function defaultGroupOutput(stream: CombineGroup['stream'], files: CombineFile[]): string {
  const dir = stream ? stream.folderPath.replace(/\\/g, '/') : (files.length > 0 ? dirOf(files[0].path) : '')
  if (!dir) return ''
  const folderName = dir.split(/[\\/]/).pop() ?? 'combined'
  return `${dir}/${folderName} combined.mkv`.replace(/\\/g, '/')
}

/** First non-existing variant of `p`: the path itself, else `…_2.ext`, `…_3.ext`, …
 *  Keeps a re-combined folder's default name from colliding with the previous
 *  output (main refuses to overwrite, so a colliding default would just error). */
async function uniquifyPath(p: string): Promise<string> {
  if (!p) return p
  const exists = (c: string) => window.api.fileExists(c).catch(() => false)
  if (!(await exists(p))) return p
  const m = p.match(/^(.*?)(\.[^.\\/]+)$/)
  const base = m ? m[1] : p
  const ext = m ? m[2] : ''
  for (let n = 2; n < 100; n++) {
    const candidate = `${base}_${n}${ext}`
    if (!(await exists(candidate))) return candidate
  }
  return p
}

/** An output of a previous combine run (by this page's own naming scheme).
 *  Stream sends pass folder.videos verbatim, which includes prior combined
 *  files — feeding one back in duplicates its content in the new output. */
function isCombinedOutput(name: string): boolean {
  return /\bcombined(_\d+)?\.[^.]+$/i.test(name)
}

/** Drag payload type for row reordering — a dedicated MIME so the handlers
 *  never react to other drags (OS file drops, palette swatches, …). */
const ROW_REORDER_MIME = 'application/x-sm-combine-row'

function makeCombineFile(p: string, stream?: CombineFile['stream']): CombineFile {
  const name = nameOf(p)
  return {
    path: p,
    name,
    duration: null,
    timestamp: recordingStart(name),
    size: null,
    local: null,
    stream,
    codec: null, width: null, height: null, fps: null, audioTracks: null,
  }
}

// ── Compatibility gate ────────────────────────────────────────────────────────
// A -c copy concat adapts NOTHING — mismatched video codec, resolution, or
// audio layout produces a structurally broken file (undecodable second half,
// scrambled track mapping), so those BLOCK the run. Frame-rate drift alone
// stays an amber advisory: the output is just variable-framerate and
// generally plays. Computed per GROUP: compatibility only matters within
// one combine set.

const audioSig = (f: CombineFile) =>
  (f.audioTracks ?? []).map(t => `${t.codec} ${t.channels}ch${t.sampleRate ? ' @' + t.sampleRate + 'Hz' : ''}`).join(' + ') || 'no audio'
const fpsVal = (f: CombineFile) => f.fps == null ? 'unknown' : `${Math.round(f.fps * 100) / 100} fps`

/** Hard-blocking properties as DATA (label + per-file value), shared by the
 *  gate's comparison table and the rows' red mismatch highlighting. */
const HARD_PROPS: { label: string; val: (f: CombineFile) => string }[] = [
  { label: 'Video codec', val: f => f.codec ?? 'unknown' },
  { label: 'Resolution', val: f => `${f.width ?? '?'}×${f.height ?? '?'}` },
  { label: 'Audio', val: audioSig },
]

function computeCompat(files: CombineFile[]) {
  const probed = files.filter(f => f.codec !== null)
  const mismatchedProps = probed.length >= 2
    ? HARD_PROPS.filter(p => new Set(probed.map(p.val)).size > 1)
    : []
  return {
    probed,
    mismatchedProps,
    codecMismatch: mismatchedProps.some(p => p.label === 'Video codec'),
    resMismatch: mismatchedProps.some(p => p.label === 'Resolution'),
    audioMismatch: mismatchedProps.some(p => p.label === 'Audio'),
    fpsMismatch: probed.length >= 2 && new Set(probed.map(fpsVal)).size > 1,
  }
}

// ─── Completed row ────────────────────────────────────────────────────────────

/** The finished output as ONE done row where the group's source rows were —
 *  the converter's done-job anatomy (thumb / check + name + metadata /
 *  stream link / progress bar / stats line / divider / actions); only the
 *  content differs: a single output name instead of source → output, and
 *  the output's real metadata where the converter shows its preset. */
function CompletedRow({ path, elapsedMs, stream, onNavigateToStream }: {
  path: string
  elapsedMs: number
  stream?: { folderPath: string; label: string; date?: string }
  onNavigateToStream?: (folderPath: string) => void
}) {
  const [outInfo, setOutInfo] = useState<{
    duration?: number | null; codec?: string | null; width?: number | null
    height?: number | null; fps?: number | null; size?: number | null
  } | null>(null)
  useEffect(() => {
    let cancelled = false
    void window.api.probeFile(path).then(info => {
      if (cancelled) return
      setOutInfo(prev => ({
        ...(prev ?? {}),
        duration: info.duration,
        codec: info.videoCodec ?? null,
        width: info.width ?? null,
        height: info.height ?? null,
        fps: info.fps ?? null,
      }))
    }).catch(() => {})
    void window.api.getFileSizes([path]).then(([s]) => {
      if (!cancelled) setOutInfo(prev => ({ ...(prev ?? {}), size: s ?? null }))
    }).catch(() => {})
    return () => { cancelled = true }
  }, [path])

  const outDir = dirOf(path)
  const chips = [
    outInfo?.codec ?? undefined,
    outInfo?.width != null && outInfo?.height != null ? `${outInfo.width}×${outInfo.height}` : undefined,
    outInfo?.fps != null ? `${Math.round(outInfo.fps * 100) / 100} fps` : undefined,
    outInfo?.duration != null ? formatTimecode(outInfo.duration) : undefined,
    outInfo?.size != null ? formatBytes(outInfo.size) : undefined,
  ].filter(Boolean).join(' · ')

  return (
    <div className="flex items-stretch gap-3 px-4 py-3">
      {/* Thumbnail — pulled toward the left/top/bottom edges, keeps the
          gap to the right content (converter row treatment). */}
      <div className="self-center shrink-0 -my-1 -ms-2">
        <VideoThumb path={path} />
      </div>
      {/* Status column — converter done-row parity: 20px icon in its own
          slot between the thumbnail and the text stack. */}
      <div className="self-center shrink-0 flex items-center justify-center w-6">
        <CheckCircle2 size={20} className="text-success-400 shrink-0" />
      </div>
      {/* Left: all content */}
      <div className="flex-1 min-w-0 flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <Tooltip content={path} maxWidth="max-w-md" triggerClassName="flex-1 min-w-0">
            <span className="block font-mono text-sm text-gray-200 truncate">{nameOf(path)}</span>
          </Tooltip>
          {/* Output metadata where the converter shows its preset. */}
          <span className="text-xs text-gray-400 shrink-0 tabular-nums">
            {chips || <Loader2 size={11} className="animate-spin inline" />}
          </span>
        </div>
        {stream ? (
          <Tooltip content={`Open “${stream.label}” on the streams page`} side="top" triggerClassName="block w-fit max-w-full min-w-0">
            <button
              type="button"
              onClick={() => onNavigateToStream?.(stream.folderPath)}
              className="block max-w-full truncate text-[11px] text-accent-300/90 hover:text-accent-200 hover:underline transition-colors"
            >
              {stream.label}
            </button>
          </Tooltip>
        ) : (
          /* Same slot and size as the stream link, so rows keep one height
             whether or not a stream item owns the files (COMB-6). */
          <span className="block text-[11px] text-gray-400">External files</span>
        )}
        {/* No progress element — terminal rows revert to the plain
            background, converter parity (the old full green bar lingered
            here after the row-background-fill redesign). */}
        <div className="flex items-center gap-3 text-xs text-gray-400 tabular-nums">
          <span className="whitespace-nowrap">100%</span>
          <span className="whitespace-nowrap">Elapsed: {formatTimecode(elapsedMs / 1000)}</span>
          {outInfo?.size != null && <span className="whitespace-nowrap">Final size: {formatBytes(outInfo.size)}</span>}
          <Tooltip content={`Open output folder: ${displayPath(outDir)}`} maxWidth="max-w-md" side="top" triggerClassName="ml-auto min-w-0">
            <button
              onClick={() => window.api.openInExplorer(outDir)}
              className="block max-w-full text-gray-400 hover:text-gray-300 transition-colors truncate"
            >
              {displayPath(outDir)}
            </button>
          </Tooltip>
        </div>
      </div>
      {/* No per-row actions: there's exactly one output per job, so the
          job header's Clear job covers it. */}
    </div>
  )
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export function CombinePage({ initialFiles, onNavigateToStream }: {
  initialFiles?: PendingFiles | null
  /** Open a stream's detail sidebar on the streams page — the rows' stream
   *  title links (same wiring as the converter's "from stream" link). */
  onNavigateToStream?: (folderPath: string) => void
}) {
  const [groups, setGroups] = useState<CombineGroup[]>([])
  const groupIdRef = useRef(1)
  // The page scrolls as one; a file row dragged near its top or bottom
  // edge scrolls it (style guide, drag in scrollable containers).
  const pageScrollRef = useRef<HTMLDivElement>(null)
  useDragAutoScroll(pageScrollRef)
  // The single active run (the combine IPC is single-run: one progress
  // channel, one pause, one cancel) — other groups' Combine buttons wait
  // their turn. Progress lives in ITS OWN state: it ticks ~2×/second, and
  // keeping it out of runState stops those ticks from resetting the
  // elapsed timer's effect below.
  const [runState, setRunState] = useState<{ groupId: number; paused: boolean; downloading: boolean } | null>(null)
  const [runProgress, setRunProgress] = useState(0)
  // Bytes ffmpeg has written so far in the active run (converter parity):
  // the size beside the output name and the final-size estimate.
  const [runOutputBytes, setRunOutputBytes] = useState<number | undefined>(undefined)
  const [cancelling, setCancelling] = useState(false)
  // Cancels the pre-run hydration WAIT (the downloads themselves live in
  // the cloud-ops queue and keep going — hydration has no pause, same as
  // the converter's downloading state).
  const cancelHydrateRef = useRef(false)
  // Elapsed CONVERSION time — accumulates only while not paused (matches
  // the converter's clock). The ref mirrors the state so the completion
  // handler can read the final value without a stale closure.
  const [elapsedMs, setElapsedMs] = useState(0)
  const elapsedRef = useRef(0)
  useEffect(() => {
    // No ticking while paused OR downloading — this clock measures the
    // CONVERSION, matching the converter's semantics.
    if (!runState || runState.paused || runState.downloading) return
    const t = setInterval(() => {
      elapsedRef.current += 1000
      setElapsedMs(elapsedRef.current)
    }, 1000)
    return () => clearInterval(t)
  }, [runState?.groupId, runState?.paused, runState?.downloading]) // eslint-disable-line react-hooks/exhaustive-deps
  const { setOpen } = useOpenItems()
  const { enqueueHydrate } = useCloudOps()

  // Publish "combine has content" to the nav rail's activity indicator —
  // same presence semantics as the player (has video) and thumbnails
  // (has canvas). Completed groups count: they're content waiting on the
  // page.
  const { setCombineHasFiles } = usePageActivity()
  useEffect(() => {
    setCombineHasFiles(groups.length > 0)
    return () => setCombineHasFiles(false)
  }, [groups.length, setCombineHasFiles])

  // Drag-reorder state, group-aware. `drop` is the INSERTION index within
  // ONE group (0..files.length); null = no valid/actionable target.
  // Cross-group moves are a later pass — a drag only offers markers inside
  // its own group for now.
  const dragRef = useRef<{ groupId: number; index: number } | null>(null)
  const [drop, setDrop] = useState<{ groupId: number; at: number } | null>(null)

  // Fill in sizes + stream properties for a set of paths, patching rows BY
  // PATH as results land (lists can be reordered / added-to while lookups
  // are in flight). Shared by every intake. Cloud gate at INTAKE: probing
  // reads the file's header, which makes Cloud Files hydrate the WHOLE
  // file — adding a row must not cost a multi-GB download (same probe
  // convention as the files grid and the send-to-converter modal).
  // Placeholders stay unprobed until they become local: the combine run
  // hydrates + probes them itself, and the hydration-cache listener
  // below catches hydrations from anywhere else.
  const probeAndMeasure = useCallback((paths: string[]) => {
    const patchFiles = (patch: (f: CombineFile) => CombineFile) =>
      setGroups(prev => prev.map(g => ({ ...g, files: g.files.map(patch) })))
    // Sizes are a stat — safe on placeholders.
    void window.api.getFileSizes(paths).then(sizes => {
      const byPath = new Map(paths.map((p, i) => [p, sizes[i]]))
      patchFiles(f => byPath.has(f.path) ? { ...f, size: byPath.get(f.path) ?? null } : f)
    }).catch(() => {})
    void (async () => {
      let flags: boolean[]
      try { flags = await window.api.checkLocalFiles(paths) } catch { flags = paths.map(() => true) }
      const localByPath = new Map(paths.map((p, i) => [p, flags[i]]))
      patchFiles(f => localByPath.has(f.path) ? { ...f, local: localByPath.get(f.path)! } : f)
      paths.filter((_, i) => flags[i]).forEach(async p => {
        try {
          const info = await window.api.probeFile(p)
          patchFiles(f => f.path === p ? {
            ...f,
            duration: info.duration,
            codec: info.videoCodec ?? null,
            width: info.width ?? null,
            height: info.height ?? null,
            fps: info.fps ?? null,
            audioTracks: (info.audioTracks ?? []).map(t => ({ codec: t.codec, channels: t.channels, sampleRate: t.sampleRate })),
          } : f)
        } catch (_) { /* unreadable file: row keeps its loaders */ }
      })
    })()
  }, [])

  // A file listed here can be hydrated from anywhere (the streams page's
  // pin, the cloud widget, another surface's download): fill its row in
  // the moment it lands instead of leaving it stuck as "in the cloud".
  // Watched through the shared hydration cache, which every download
  // pipeline reports to; the single-file done channel this used to watch
  // is only raised by the converter's own downloads and the legacy poller,
  // never by the cloud-ops queue (COMB-3).
  useEffect(() => {
    const unsub = subscribeHydration((fp, isLocal) => {
      if (!isLocal) return
      const listed = groupsRef.current.some(g => g.files.some(f => f.path === fp && (f.local === false || f.codec === null)))
      if (!listed) return
      setGroups(prev => prev.map(g => ({ ...g, files: g.files.map(f => f.path === fp ? { ...f, local: true } : f) })))
      probeAndMeasure([fp])
    })
    return unsub
  }, [probeAndMeasure])

  /** Set a group's output to its default, then swap in the uniquified
   *  variant (…_2.mkv) if the default already exists on disk. */
  const applyDefaultOutput = useCallback((groupId: number, stream: CombineGroup['stream'], files: CombineFile[]) => {
    const def = defaultGroupOutput(stream, files)
    setGroups(prev => prev.map(g => g.id === groupId ? { ...g, outputPath: def } : g))
    void uniquifyPath(def).then(unique => {
      if (unique === def) return
      setGroups(prev => prev.map(g => (g.id === groupId && g.outputPath === def) ? { ...g, outputPath: unique } : g))
    })
  }, [])

  /** Create a group from files (stream groups from sends, external groups
   *  from drops — labeled by the files' common folder name). */
  const createGroup = useCallback((files: CombineFile[], stream?: CombineGroup['stream']) => {
    const id = groupIdRef.current++
    const label = stream?.label ?? (files.length > 0 ? (dirOf(files[0].path).split(/[\\/]/).pop() ?? 'External files') : 'External files')
    setGroups(prev => [...prev, {
      id, stream, label, files,
      outputPath: defaultGroupOutput(stream, files),
      deleteAfter: false,
      completed: null, error: null, cancelledNotice: false, holdNotice: null,
    }])
    void uniquifyPath(defaultGroupOutput(stream, files)).then(unique => {
      const def = defaultGroupOutput(stream, files)
      if (unique === def) return
      setGroups(prev => prev.map(g => (g.id === id && g.outputPath === def) ? { ...g, outputPath: unique } : g))
    })
    probeAndMeasure(files.map(f => f.path))
    return id
  }, [probeAndMeasure])

  // Intake from the Streams page. Same stream item → merge into its
  // existing group (dedup by path); otherwise a new group.
  useEffect(() => {
    if (!initialFiles || initialFiles.paths.length === 0) return

    // Drop prior combined outputs from the incoming list — stream sends
    // pass folder.videos verbatim, so after a previous combine the old
    // output rides along as an input and would duplicate its content in
    // the new file. Only filters the bulk intake by name pattern; main
    // separately hard-errors if any input equals the chosen output path.
    const incoming = initialFiles.paths.filter(p => !isCombinedOutput(nameOf(p)))
    if (incoming.length === 0) return

    const stream = initialFiles.stream
    const sorted = incoming.map(p => makeCombineFile(p, stream)).sort((a, b) => {
      if (a.timestamp && b.timestamp) return a.timestamp.getTime() - b.timestamp.getTime()
      return a.name.localeCompare(b.name)
    })

    const existing = stream ? groupsRef.current.find(g => g.stream?.folderPath === stream.folderPath) : undefined
    if (existing) {
      // A COMPLETED job that receives files starts over: its rows were a
      // finished (possibly trashed) set — mixing new files in would make
      // a list that never combines together.
      const base = existing.completed ? [] : existing.files
      const have = new Set(base.map(f => f.path))
      const fresh = sorted.filter(f => !have.has(f.path))
      setGroups(prev => prev.map(g => g.id === existing.id
        ? {
            ...g,
            files: [...base, ...fresh],
            // A finished output / notice describes the PREVIOUS content.
            completed: null, error: null, cancelledNotice: false, holdNotice: null,
          }
        : g))
      // Refresh the default output unless the user typed their own (a
      // reset job always re-defaults — its old output now exists on disk,
      // so uniquify steps to the _2 variant).
      if (existing.completed || !existing.outputPath || existing.outputPath === defaultGroupOutput(existing.stream, base)) {
        applyDefaultOutput(existing.id, existing.stream, [...base, ...fresh])
      }
      probeAndMeasure(fresh.map(f => f.path))
    } else {
      createGroup(sorted, stream)
    }
  }, [initialFiles?.token]) // eslint-disable-line react-hooks/exhaustive-deps

  // The intake effect reads current groups without depending on them (it
  // must run only on token bumps).
  const groupsRef = useRef(groups)
  groupsRef.current = groups

  // ── Per-group mutations ────────────────────────────────────────────────────

  const patchGroup = useCallback((groupId: number, patch: (g: CombineGroup) => CombineGroup) => {
    setGroups(prev => prev.map(g => g.id === groupId ? patch(g) : g))
  }, [])

  /** Drop/browse intake for EXTERNAL files into an existing group. Appends
   *  (never re-sorts — the user may have hand-ordered the list); dedups by
   *  path; no stream tag. Prior combined outputs are NOT filtered here:
   *  an explicit drop is intentional. */
  const addFilesToGroup = useCallback((groupId: number, paths: string[]) => {
    const group = groupsRef.current.find(g => g.id === groupId)
    if (!group) return
    // Completed job → start over (see the stream-intake note).
    const base = group.completed ? [] : group.files
    const have = new Set(base.map(f => f.path))
    // Dropped paths are re-filtered here: drops bypass the browse dialog's filter.
    const fresh = paths.filter(p => isVideoFile(p) && !have.has(p))
    if (fresh.length === 0) return
    const added = fresh.map(p => makeCombineFile(p))
    patchGroup(groupId, g => ({
      ...g,
      files: [...base, ...added],
      completed: null, error: null, cancelledNotice: false, holdNotice: null,
    }))
    if (group.completed || !group.outputPath || group.outputPath === defaultGroupOutput(group.stream, base)) {
      applyDefaultOutput(groupId, group.stream, [...base, ...added])
    }
    probeAndMeasure(fresh)
  }, [patchGroup, applyDefaultOutput, probeAndMeasure])

  /** Page-level intake: every drop starts its own NEW group (a drop is one
   *  intended combine set — files can be dragged between groups after). */
  const addFilesAsNewGroup = useCallback((paths: string[]) => {
    const vids = paths.filter(isVideoFile)
    if (vids.length === 0) return
    createGroup(vids.map(p => makeCombineFile(p)))
  }, [createGroup])

  const removeFile = useCallback((groupId: number, idx: number) => {
    const group = groupsRef.current.find(g => g.id === groupId)
    if (!group) return
    const next = group.files.filter((_, i) => i !== idx)
    patchGroup(groupId, g => ({ ...g, files: next }))
    if (group.outputPath === defaultGroupOutput(group.stream, group.files)) {
      applyDefaultOutput(groupId, group.stream, next)
    }
  }, [patchGroup, applyDefaultOutput])

  const removeGroup = useCallback((groupId: number) => {
    setGroups(prev => prev.filter(g => g.id !== groupId))
  }, [])

  const autoSortGroup = useCallback((groupId: number) => {
    patchGroup(groupId, g => ({
      ...g,
      files: [...g.files].sort((a, b) => {
        if (a.timestamp && b.timestamp) return a.timestamp.getTime() - b.timestamp.getTime()
        return a.name.localeCompare(b.name)
      }),
    }))
  }, [patchGroup])

  const browseOutput = useCallback(async (groupId: number) => {
    const group = groupsRef.current.find(g => g.id === groupId)
    const result = await window.api.openFileDialog({
      defaultPath: group?.outputPath || undefined,
      filters: [{ name: 'Video', extensions: ['mkv', 'mp4', 'mov'] }],
      properties: ['showHiddenFiles'] as any
    })
    if (result && result[0]) patchGroup(groupId, g => ({ ...g, outputPath: result[0] }))
  }, [patchGroup])

  // ── Drag to reorder / move between jobs ────────────────────────────────────
  // Same rules as the thumbnail palette's swatch reorder: an insertion
  // marker line anchored INSIDE the row it precedes, no marker where
  // releasing wouldn't move anything, and each job's list container
  // accepts drops in the gaps between rows. A drag is welcome in ANY
  // droppable job — dropping in another job MOVES the file there (its
  // stream provenance travels with it, which is what drives the orphan
  // warning when a stream job's own files all leave).

  /** A job accepts dropped rows unless it's a finished record or the one
   *  currently combining. */
  const groupDroppable = (groupId: number) => {
    const g = groupsRef.current.find(x => x.id === groupId)
    return !!g && !g.completed && runState?.groupId !== groupId
  }

  const onRowDragStart = (e: React.DragEvent, groupId: number, i: number) => {
    dragRef.current = { groupId, index: i }
    e.dataTransfer.setData(ROW_REORDER_MIME, '')
    e.dataTransfer.effectAllowed = 'move'
  }
  const onRowDragOver = (e: React.DragEvent, groupId: number, i: number) => {
    if (!e.dataTransfer.types.includes(ROW_REORDER_MIME)) return
    const from = dragRef.current
    if (!from || !groupDroppable(groupId)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    const r = e.currentTarget.getBoundingClientRect()
    const at = e.clientY < r.top + r.height / 2 ? i : i + 1
    // Within the SAME job, dropping a row back onto its own position (or
    // the slot right after itself) is a no-op — offer no marker there.
    // Every position in another job is a real move.
    const noop = from.groupId === groupId && (at === from.index || at === from.index + 1)
    setDrop(noop ? null : { groupId, at })
  }
  /** Commit a drop at `at` in `targetGroupId` — a reorder when the drag
   *  started in the same job, a move otherwise. */
  const commitDrop = (targetGroupId: number, at: number) => {
    const from = dragRef.current
    dragRef.current = null
    setDrop(null)
    if (!from) return
    if (from.groupId === targetGroupId) {
      patchGroup(targetGroupId, g => {
        const next = [...g.files]
        const [moved] = next.splice(from.index, 1)
        next.splice(at - (from.index < at ? 1 : 0), 0, moved)
        return { ...g, files: next }
      })
      return
    }
    const source = groupsRef.current.find(g => g.id === from.groupId)
    const target = groupsRef.current.find(g => g.id === targetGroupId)
    const moved = source?.files[from.index]
    if (!source || !target || !moved) return
    // The same path can sit in two jobs (a stream send + an external
    // drop) — moving onto its duplicate would create a double entry.
    if (target.files.some(f => f.path === moved.path)) return
    const sourceNext = source.files.filter((_, i) => i !== from.index)
    const targetNext = [...target.files]
    targetNext.splice(at, 0, moved)
    setGroups(prev => prev.map(g => {
      if (g.id === source.id) return { ...g, files: sourceNext }
      if (g.id === target.id) return { ...g, files: targetNext }
      return g
    }))
    // Both sides' default outputs may derive from their file lists
    // (external jobs key off their first file) — refresh where the user
    // hasn't typed a custom path.
    if (source.outputPath === defaultGroupOutput(source.stream, source.files)) {
      applyDefaultOutput(source.id, source.stream, sourceNext)
    }
    if (!target.outputPath || target.outputPath === defaultGroupOutput(target.stream, target.files)) {
      applyDefaultOutput(target.id, target.stream, targetNext)
    }
  }
  const onRowDrop = (e: React.DragEvent, groupId: number) => {
    if (!e.dataTransfer.types.includes(ROW_REORDER_MIME)) return
    e.preventDefault()
    if (drop && drop.groupId === groupId) commitDrop(groupId, drop.at)
    else { dragRef.current = null; setDrop(null) }
  }
  const onDragEnd = () => { dragRef.current = null; setDrop(null) }

  // ── Combine ────────────────────────────────────────────────────────────────

  const combineGroup = useCallback(async (groupId: number) => {
    const group = groupsRef.current.find(g => g.id === groupId)
    if (!group || group.files.length < 2 || !group.outputPath) return
    if (runState !== null) return
    // Belt to the disabled button's suspenders — a copy-concat of
    // incompatible streams writes a broken file, never run one.
    if (computeCompat(group.files).mismatchedProps.length > 0) return
    setRunState({ groupId, paused: false, downloading: false })
    setRunProgress(0)
    elapsedRef.current = 0
    setElapsedMs(0)
    setRunOutputBytes(undefined)
    patchGroup(groupId, g => ({ ...g, completed: null, error: null, cancelledNotice: false, holdNotice: null }))
    setCancelling(false)
    cancelHydrateRef.current = false
    // What the user could see when they clicked Combine. Placeholders are
    // unprobed at that point, so a warning that only exists once they are
    // downloaded (different frame rates) was never on screen; the run must
    // stop after the download and let the user decide with it visible.
    const fpsWarningWasVisible = computeCompat(group.files).fpsMismatch

    const unsub = window.api.onCombineProgress(({ percent, outputBytes }) => {
      setRunProgress(percent)
      if (outputBytes !== undefined) setRunOutputBytes(outputBytes)
    })
    const sourcePaths = group.files.map(f => f.path)
    const outputPath = group.outputPath
    // Claim the sources for the run: the streams page's delete guards
    // consult open-items, so files being concatenated can't be trashed
    // out from under ffmpeg.
    setOpen('combine', sourcePaths)

    try {
      // Cloud gate BEFORE spawning ffmpeg: reading a placeholder blocks
      // ffmpeg on Cloud Files hydration at download speed — a run that
      // sits at 0% for minutes with zero feedback (a file can be offloaded
      // any time after it was probed, e.g. before a cross-job drag).
      // Instead, hydrate through the cloud-ops queue with an explicit
      // "Downloading from cloud…" phase, converter-style.
      let effectiveFiles = group.files
      let localFlags: boolean[] = []
      try { localFlags = await window.api.checkLocalFiles(sourcePaths) } catch { localFlags = sourcePaths.map(() => true) }
      const cloudPaths = sourcePaths.filter((_, i) => !localFlags[i])
      if (cloudPaths.length > 0) {
        setRunState({ groupId, paused: false, downloading: true })
        enqueueHydrate(cloudPaths.map(p => ({ path: p, size: group.files.find(f => f.path === p)?.size ?? 0 })), false)
        // Poll until everything is local; cancel aborts the WAIT (the
        // queued downloads continue — they're wanted either way).
        for (;;) {
          if (cancelHydrateRef.current) throw new Error('cancelled')
          const flags = await window.api.checkLocalFiles(cloudPaths).catch(() => cloudPaths.map(() => false))
          if (flags.every(Boolean)) break
          await new Promise(r => setTimeout(r, 2000))
        }
        // Placeholders were NOT probed at intake (probing hydrates), so
        // the click-time compatibility check couldn't see them. Probe the
        // fresh downloads now and re-run the gate before spawning ffmpeg —
        // a copy-concat of incompatible streams writes a broken file.
        const probedPairs = await Promise.all(cloudPaths.map(async p => {
          try { return [p, await window.api.probeFile(p)] as const } catch { return [p, null] as const }
        }))
        const infoByPath = new Map(probedPairs)
        const withInfo = (f: CombineFile): CombineFile => {
          const info = infoByPath.get(f.path)
          if (!info) return cloudPaths.includes(f.path) ? { ...f, local: true } : f
          return {
            ...f,
            local: true,
            duration: info.duration,
            codec: info.videoCodec ?? null,
            width: info.width ?? null,
            height: info.height ?? null,
            fps: info.fps ?? null,
            audioTracks: (info.audioTracks ?? []).map(t => ({ codec: t.codec, channels: t.channels, sampleRate: t.sampleRate })),
          }
        }
        effectiveFiles = group.files.map(withInfo)
        patchGroup(groupId, g => ({ ...g, files: g.files.map(withInfo) }))
        const post = computeCompat(effectiveFiles)
        if (post.mismatchedProps.length > 0) {
          patchGroup(groupId, g => ({ ...g, error: "The downloaded files can't be combined without re-encoding; the differences are highlighted above." }))
          return
        }
        // A warning-class difference is the user's call, and they can only
        // make it with the warning on screen. Stop here unless it was
        // already showing when they clicked Combine (COMB-4).
        if (post.fpsMismatch && !fpsWarningWasVisible) {
          patchGroup(groupId, g => ({ ...g, holdNotice: 'The download finished, but the files turned out to have different frame rates, which could not be checked while they were in the cloud. Read the note above and click Combine again if that is fine.' }))
          return
        }
        setRunState({ groupId, paused: false, downloading: false })
      }

      const totalDur = effectiveFiles.reduce((s, f) => s + (f.duration ?? 0), 0)
      await window.api.combineFiles(sourcePaths, outputPath, totalDur)
      let deleteError: string | null = null
      let deletedPaths: string[] = []
      if (group.deleteAfter) {
        // Sources are only removed once the output PROVES itself: readable,
        // and duration within tolerance of the summed inputs. A -c copy
        // concat can exit 0 with a broken file when streams mismatch, and
        // exit 0 used to permanently unlink every source anyway. Removal is
        // recycle-bin (trash), not permanent — the duration check can't
        // catch every subtle glitch at the joins, so keep an undo path.
        let verifyProblem = ''
        if (totalDur <= 0) {
          verifyProblem = 'the input durations were still loading, so the output could not be verified'
        } else {
          try {
            const outInfo = await window.api.probeFile(outputPath)
            const outDur = outInfo.duration ?? 0
            const tolerance = Math.max(5, totalDur * 0.02)
            if (Math.abs(outDur - totalDur) > tolerance) {
              verifyProblem = `its duration is ${formatTimecode(outDur)} but the inputs total ${formatTimecode(totalDur)}`
            }
          } catch {
            verifyProblem = 'the combined file could not be read back'
          }
        }
        if (verifyProblem) {
          deleteError = `Combined, but the source files were NOT deleted: ${verifyProblem}. Check the output before removing them manually.`
        } else {
          const results = await Promise.allSettled(sourcePaths.map(p => window.api.trashFile(p)))
          deletedPaths = sourcePaths.filter((_, i) => results[i].status === 'fulfilled')
          const failed = sourcePaths.length - deletedPaths.length
          if (failed > 0) {
            deleteError = `Output verified, but ${failed} of ${sourcePaths.length} source files could not be moved to the recycle bin (probably in use). They are still in the folder.`
          }
        }
      }
      // The source rows STAY visible (read-only; trashed ones grayed with
      // struck names) and the done row replaces the job's options footer.
      // Any deleteAfter problem rides along as the error line under it.
      patchGroup(groupId, g => ({
        ...g,
        files: g.files.map(f => deletedPaths.includes(f.path) ? { ...f, deleted: true } : f),
        completed: { path: outputPath, elapsedMs: elapsedRef.current },
        error: deleteError,
      }))
    } catch (e: any) {
      if (e?.message?.includes('cancelled')) {
        patchGroup(groupId, g => ({ ...g, cancelledNotice: true })) // partial output already removed by main
      } else {
        patchGroup(groupId, g => ({ ...g, error: e.message }))
      }
    } finally {
      unsub()
      setRunState(null)
      setCancelling(false)
      setOpen('combine', [])
    }
  }, [runState, patchGroup, setOpen])

  // ── Empty state ────────────────────────────────────────────────────────────

  if (groups.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4 px-8">
        <FileDropZone
          onFiles={addFilesAsNewGroup}
          accept={VIDEO_EXTENSIONS}
          label="Drop video files here to combine"
          className="w-full max-w-xl min-h-[140px]"
        />
        <p className="text-sm text-gray-400 text-center">
          You can also send a stream's videos here with the <Film size={12} className="inline mb-0.5" /> button on a stream row with multiple videos.
        </p>
      </div>
    )
  }

  const totalFiles = groups.reduce((s, g) => s + g.files.length, 0)

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header — page chrome; each job carries its own controls. */}
      <div className="flex items-center gap-3 px-6 py-4 border-b border-line-soft shrink-0">
        <div className="flex-1 min-w-0">
          <h1 className="text-lg font-semibold">Combine</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            {groups.length} job{groups.length === 1 ? '' : 's'}{totalFiles > 0 ? ` · ${totalFiles} file${totalFiles === 1 ? '' : 's'}` : ''}
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-hidden pr-2"><div ref={pageScrollRef} className="h-full overflow-y-auto px-6 py-4 flex flex-col gap-4">
        {groups.map(g => {
          const compat = computeCompat(g.files)
          const isRunning = runState?.groupId === g.id
          const paused = isRunning && runState!.paused
          const downloading = isRunning && runState!.downloading
          const anyRunning = runState !== null
          const totalDur = g.files.reduce((s, f) => s + (f.duration ?? 0), 0)
          // Spec rule: a stream group whose remaining files ALL came from
          // elsewhere has lost its identity — warn and refuse to combine.
          const orphaned = !!g.stream && g.files.length > 0 &&
            !g.files.some(f => f.stream?.folderPath === g.stream!.folderPath)
          const cloudCount = g.files.filter(f => f.local === false).length
          const isEmpty = g.files.length === 0 && !g.completed

          return (
            <div key={g.id} className="bg-card border border-line-soft rounded-lg overflow-hidden shrink-0">
              {/* Job header: identity + count + per-job actions. */}
              <div className="flex items-center gap-2 px-4 py-2 border-b border-line-soft">
                {g.stream ? (
                  <Tooltip content={`Open “${g.stream.label}” on the streams page`} side="top" triggerClassName="min-w-0">
                    <button
                      type="button"
                      onClick={() => onNavigateToStream?.(g.stream!.folderPath)}
                      className="block max-w-full truncate text-xs font-medium text-accent-300/90 hover:text-accent-200 hover:underline transition-colors"
                    >
                      {g.stream.label}
                    </button>
                  </Tooltip>
                ) : (
                  <span className="text-xs font-medium text-gray-200 truncate">{g.label}</span>
                )}
                {g.stream?.date && <span className="text-[11px] text-gray-400 shrink-0">· {g.stream.date}</span>}
                <span className="text-[11px] text-gray-400 shrink-0 tabular-nums">
                  {`· ${g.files.length} file${g.files.length === 1 ? '' : 's'}${totalDur > 0 ? ` · ${formatTimecode(totalDur)}` : ''}`}{g.completed ? ' · done' : ''}
                </span>
                <div className="ml-auto flex items-center gap-1 shrink-0">
                  {!g.completed && (
                    <Tooltip content="Reorder by recording start time (parsed from the filenames), oldest first — files without a timestamp sort by name">
                      <button
                        onClick={() => autoSortGroup(g.id)}
                        disabled={isRunning || g.files.length < 2}
                        className="inline-flex shrink-0 items-center gap-1.5 px-2 py-1 rounded-md text-[11px] text-gray-400 transition-colors hover:text-gray-200 hover:bg-hover disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-gray-400"
                      >
                        <Wand2 size={12} />
                        Auto-sort
                      </button>
                    </Tooltip>
                  )}
                  {/* The Remove tier (style guide, CONV-25): the list glyph
                      and a gray hover, since the trash can and red mean a
                      deletion; the tooltip says no file is touched. */}
                  <Tooltip content={g.completed
                    ? 'Clear this finished job from the list. Files on disk are not touched.'
                    : 'Remove this job and all its files from the list. The files themselves are not touched.'}
                  >
                    <button
                      onClick={() => removeGroup(g.id)}
                      disabled={isRunning}
                      className="inline-flex shrink-0 items-center gap-1.5 px-2 py-1 rounded-md text-[11px] text-gray-400 transition-colors hover:text-strong hover:bg-hover-strong disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-gray-400"
                    >
                      <ListX size={12} />
                      {g.completed ? 'Clear job' : 'Remove job'}
                    </button>
                  </Tooltip>
                </div>
              </div>

              {isEmpty ? (
                // Spec rule: an empty group disables everything except its
                // remove button (kept in the header above). It IS a drop
                // target though — rows dragged from other jobs (and OS
                // file drops via the zone below) refill it.
                <div
                  className={`px-4 py-4 transition-colors ${drop?.groupId === g.id ? 'bg-accent-900/20' : ''}`}
                  onDragEnter={e => {
                    if (e.dataTransfer.types.includes(ROW_REORDER_MIME)) e.preventDefault()
                  }}
                  onDragOver={e => {
                    if (!e.dataTransfer.types.includes(ROW_REORDER_MIME)) return
                    if (!dragRef.current) return
                    e.preventDefault()
                    e.dataTransfer.dropEffect = 'move'
                    setDrop({ groupId: g.id, at: 0 })
                  }}
                  onDragLeave={e => {
                    const related = e.relatedTarget as Node | null
                    if (related && e.currentTarget.contains(related)) return
                    setDrop(prev => (prev?.groupId === g.id ? null : prev))
                  }}
                  onDrop={e => {
                    if (!e.dataTransfer.types.includes(ROW_REORDER_MIME)) return
                    e.preventDefault()
                    commitDrop(g.id, 0)
                  }}
                >
                  <p className="text-[11px] text-gray-500 italic mb-2">
                    No files in this job. Drop files here to fill it, or remove it.
                  </p>
                  <FileDropZone
                    compact
                    onFiles={paths => addFilesToGroup(g.id, paths)}
                    accept={VIDEO_EXTENSIONS}
                    label="Drop or click to add files to this job"
                  />
                </div>
              ) : (
                <>
                  {/* File rows */}
                  <div
                    className="flex flex-col gap-1.5 px-4 py-3"
                    // The gaps BETWEEN rows belong to this container — without
                    // these handlers the browser shows the no-drop cursor
                    // exactly where the insertion marker is drawn. Rows
                    // preventDefault first and bubble up, so defaultPrevented
                    // distinguishes "over a row" from "over a gap". dragENTER
                    // must be canceled too or the cursor flashes no-drop at
                    // every element boundary.
                    onDragEnter={e => {
                      if (e.dataTransfer.types.includes(ROW_REORDER_MIME)) e.preventDefault()
                    }}
                    onDragOver={e => {
                      if (e.defaultPrevented) return
                      if (!e.dataTransfer.types.includes(ROW_REORDER_MIME)) return
                      if (!groupDroppable(g.id)) return
                      e.preventDefault()
                      e.dataTransfer.dropEffect = 'move'
                    }}
                    onDrop={e => {
                      if (e.defaultPrevented) return
                      if (!e.dataTransfer.types.includes(ROW_REORDER_MIME)) return
                      e.preventDefault()
                      if (drop && drop.groupId === g.id) commitDrop(g.id, drop.at)
                    }}
                  >
                    {g.files.map((f, i) => (
                      <div
                        key={f.path}
                        draggable={!isRunning && !g.completed}
                        onDragStart={e => onRowDragStart(e, g.id, i)}
                        onDragOver={e => onRowDragOver(e, g.id, i)}
                        onDrop={e => onRowDrop(e, g.id)}
                        onDragEnd={onDragEnd}
                        // Completed jobs keep their rows as a read-only
                        // record (links/tooltips still live); a file the
                        // run trashed is grayed with a struck name.
                        className={`relative flex items-center gap-3 px-3 py-2 rounded-lg border border-line-soft bg-white/[0.03] hover:bg-white/[0.06] transition-all select-none ${
                          isRunning ? 'opacity-50 pointer-events-none' : g.completed ? '' : 'cursor-grab active:cursor-grabbing'
                        } ${f.deleted ? 'opacity-50' : ''}`}
                      >
                        {/* Insertion marker — anchored INSIDE the row it
                            precedes, centered in the 6px flex gap (offsets
                            measured from the padding box, 1px inside the row
                            border — hence 5px). */}
                        {drop && drop.groupId === g.id && drop.at === i && (
                          <span className="pointer-events-none absolute -top-[5px] left-0 right-0 h-0.5 rounded bg-accent-500" />
                        )}
                        {drop && drop.groupId === g.id && drop.at === g.files.length && i === g.files.length - 1 && (
                          <span className="pointer-events-none absolute -bottom-[5px] left-0 right-0 h-0.5 rounded bg-accent-500" />
                        )}
                        {/* Drag handle — pointless on a finished job's
                            record rows, so it disappears with the run. */}
                        {!g.completed && <GripVertical size={14} className="text-gray-400 shrink-0" />}

                        {/* Order number */}
                        <span className="text-xs text-gray-400 font-mono w-5 text-right shrink-0">{i + 1}</span>

                        {/* Thumbnail — converter-row treatment. */}
                        <div className="self-center shrink-0">
                          <VideoThumb path={f.path} height={44} />
                        </div>

                        {/* Info column: filename, stream link, detail chips */}
                        <div className="flex-1 min-w-0 flex flex-col justify-center gap-0.5">
                          <Tooltip content={f.deleted ? `${f.path} (moved to the recycle bin)` : f.path} maxWidth="max-w-md" triggerClassName="block w-fit max-w-full min-w-0">
                            <span className={`block text-sm text-gray-200 truncate font-mono ${f.deleted ? 'line-through' : ''}`}>
                              {f.name}
                            </span>
                          </Tooltip>
                          {/* Owning stream item for files sent from a stream
                              (opens its detail sidebar); a plain line of the
                              same size for a dropped file, so rows keep one
                              height (COMB-6). */}
                          {f.stream ? (
                            <Tooltip content={`Open “${f.stream.label}” on the streams page`} side="top" triggerClassName="block w-fit max-w-full min-w-0">
                              <button
                                type="button"
                                onClick={() => onNavigateToStream?.(f.stream!.folderPath)}
                                className="block max-w-full truncate text-[11px] text-accent-300/90 hover:text-accent-200 hover:underline transition-colors"
                              >
                                {f.stream.label}{f.stream.date ? ` · ${f.stream.date}` : ''}
                              </button>
                            </Tooltip>
                          ) : (
                            <span className="block text-[11px] text-gray-400">External file</span>
                          )}
                          {/* Encoding + file details; segments appear as their
                              probe/size lookups land. Segments whose property
                              DIFFERS within the group turn red (amber for
                              frame rate, which is only advisory) — the
                              row-level view of the compatibility gate. */}
                          {(() => {
                            if (f.local === false) {
                              return (
                                <span className="flex items-center gap-1 text-[11px] text-cloud-300">
                                  <Cloud size={10} className="shrink-0" />
                                  In the cloud{f.size != null ? ` · ${formatBytes(f.size)}` : ''} (downloads when the job combines)
                                </span>
                              )
                            }
                            if (f.codec === null && f.size === null) {
                              return <span className="text-[11px] text-gray-400"><Loader2 size={10} className="animate-spin inline" /></span>
                            }
                            const segs: { text: string; cls?: string }[] = []
                            if (f.codec) segs.push({ text: f.codec, cls: compat.codecMismatch ? 'text-danger-400' : undefined })
                            if (f.width != null && f.height != null) segs.push({ text: `${f.width}×${f.height}`, cls: compat.resMismatch ? 'text-danger-400' : undefined })
                            if (f.fps != null) segs.push({ text: `${Math.round(f.fps * 100) / 100} fps`, cls: compat.fpsMismatch ? 'text-caution-300' : undefined })
                            if (f.audioTracks !== null) segs.push({ text: audioSig(f), cls: compat.audioMismatch ? 'text-danger-400' : undefined })
                            if (f.size != null) segs.push({ text: formatBytes(f.size) })
                            const full = segs.map(s => s.text).join(' · ')
                            return (
                              <Tooltip content={full} maxWidth="max-w-md" triggerClassName="block w-fit max-w-full min-w-0">
                                <span className="block text-[11px] text-gray-400 truncate tabular-nums">
                                  {segs.map((s, k) => (
                                    <React.Fragment key={k}>
                                      {k > 0 && ' · '}
                                      <span className={s.cls}>{s.text}</span>
                                    </React.Fragment>
                                  ))}
                                </span>
                              </Tooltip>
                            )
                          })()}
                        </div>

                        {/* Labeled time columns — an unlabeled clock next to
                            an unlabeled duration read as two mystery numbers. */}
                        {f.timestamp && (
                          <Tooltip content="Recording start time, parsed from the filename — this is the order Auto-sort uses" side="top" triggerClassName="shrink-0">
                            <div className="flex flex-col items-end">
                              <span className="text-[9px] uppercase tracking-wider text-gray-400">Started</span>
                              <span className="text-xs text-gray-400 tabular-nums">
                                {f.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                              </span>
                            </div>
                          </Tooltip>
                        )}
                        <div className="flex flex-col items-end w-16 shrink-0">
                          <span className="text-[9px] uppercase tracking-wider text-gray-400">Duration</span>
                          <span className="text-xs text-gray-400 font-mono">
                            {f.duration !== null
                              ? formatTimecode(f.duration)
                              : f.local === false
                                ? <Cloud size={11} className="inline text-cloud-300/70" />
                                : <Loader2 size={11} className="animate-spin inline" />}
                          </span>
                        </div>

                        {/* Remove (not on a completed job's record rows).
                            The list glyph, not X (X is strictly close or
                            dismiss) and not the trash can (that is a
                            deletion); style guide, Remove tier. */}
                        {!g.completed && (
                          <Tooltip content="Remove from this job. The file itself is not touched.">
                            <button
                              onClick={() => removeFile(g.id, i)}
                              className="text-gray-400 hover:text-strong transition-colors shrink-0"
                            >
                              <ListX size={13} />
                            </button>
                          </Tooltip>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Slim add-more zone for THIS job; hidden during its run
                      and on the finished record. */}
                  {!isRunning && !g.completed && (
                    <div className="px-4 pb-3">
                      <FileDropZone
                        compact
                        onFiles={paths => addFilesToGroup(g.id, paths)}
                        accept={VIDEO_EXTENSIONS}
                        label="Drop or click to add files to this job"
                      />
                    </div>
                  )}

                  {/* Completed: the done row takes the options footer's
                      place — the sources above stay as the run's record. */}
                  {g.completed ? (
                    <div className="border-t border-line-soft bg-well/30">
                      <CompletedRow
                        path={g.completed.path}
                        elapsedMs={g.completed.elapsedMs}
                        stream={g.stream}
                        onNavigateToStream={onNavigateToStream}
                      />
                      {g.error && (
                        <div className="flex items-center gap-2 px-4 pb-3 text-sm text-danger-400">
                          <AlertCircle size={14} />
                          {g.error}
                        </div>
                      )}
                    </div>
                  ) : isRunning ? (
                    /* In progress: the output file EXISTS from ffmpeg's
                       first write, so it already shows as a file row in
                       the footer slot (which becomes the done row on
                       completion). Converter active-row anatomy: status
                       column + name, progress as the row-background fill,
                       %/elapsed/ETA/output-dir line, divider, pause +
                       cancel actions. No thumbnail
                       attempt while the file is mid-write — a partial
                       decode would cache a bogus frame; the real one
                       arrives with the done row. */
                    <div className="border-t border-line-soft bg-well/30">
                      <div className="relative isolate overflow-hidden flex items-stretch gap-3 px-4 py-3">
                        {/* Progress as the row background, converter parity:
                            tinted fill growing behind the content instead of
                            an inline bar. */}
                        {(downloading || (runProgress === 0 && !paused)) ? (
                          <div aria-hidden className={`absolute inset-0 -z-10 pointer-events-none animate-pulse ${downloading ? 'bg-cloud-500/10' : 'bg-accent-500/10'}`} />
                        ) : (
                          <div
                            aria-hidden
                            className={`absolute inset-y-0 left-0 -z-10 pointer-events-none transition-[width] duration-300 ${paused ? 'bg-caution-400/10' : 'bg-accent-500/10'}`}
                            style={{ width: `${runProgress}%` }}
                          />
                        )}
                        <div className="self-center shrink-0 -my-1 -ms-2">
                          <div className="w-[100px] h-14 rounded-md bg-card border border-line-soft flex items-center justify-center">
                            <Film size={13} className="text-gray-500" />
                          </div>
                        </div>
                        {/* Status column — converter parity: doubled icon in
                            its own slot between the thumb and the text stack. */}
                        <div className="self-center shrink-0 flex items-center justify-center w-6">
                          {downloading
                            ? <Cloud size={20} className="text-cloud-400 animate-pulse shrink-0" />
                            : paused
                              ? <Pause size={20} className="text-caution-400 shrink-0" />
                              : <RefreshCw size={20} className="text-accent-400 animate-spin shrink-0" />}
                        </div>
                        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 min-w-0 flex items-baseline gap-1.5">
                              <Tooltip content={g.outputPath} maxWidth="max-w-md" triggerClassName="min-w-0">
                                <span className="block font-mono text-sm text-gray-200 truncate">{nameOf(g.outputPath)}</span>
                              </Tooltip>
                              {runOutputBytes != null && !downloading && (
                                <span className="text-[11px] text-gray-500 tabular-nums shrink-0">{formatBytes(runOutputBytes)}</span>
                              )}
                            </div>
                            <span className="text-xs text-gray-400 shrink-0">
                              Combining {g.files.length} files{g.files.every(f => f.size != null) ? ` · ${formatBytes(g.files.reduce((s, f) => s + (f.size ?? 0), 0))}` : ''}
                            </span>
                          </div>
                          {g.stream ? (
                            <Tooltip content={`Open “${g.stream.label}” on the streams page`} side="top" triggerClassName="block w-fit max-w-full min-w-0">
                              <button
                                type="button"
                                onClick={() => onNavigateToStream?.(g.stream!.folderPath)}
                                className="block max-w-full truncate text-[11px] text-accent-300/90 hover:text-accent-200 hover:underline transition-colors"
                              >
                                {g.stream.label}
                              </button>
                            </Tooltip>
                          ) : (
                            /* Same slot and size as the stream link (COMB-6). */
                            <span className="block text-[11px] text-gray-400">External files</span>
                          )}
                          <div className={`flex items-center gap-3 text-xs tabular-nums ${downloading ? 'text-cloud-300' : 'text-gray-400'}`}>
                            {/* No % / elapsed during the download — that
                                clock measures the combine, and hydration
                                progress lives in the cloud widget. */}
                            {downloading
                              ? <span>Downloading sources from the cloud… (progress in the cloud widget)</span>
                              : (
                                <>
                                  <span className="whitespace-nowrap">{runProgress}%</span>
                                  {elapsedMs > 0 && <span className="whitespace-nowrap">Elapsed: {formatTimecode(elapsedMs / 1000)}</span>}
                                  {/* Converter parity: the Remaining value stays through a
                                      pause (the elapsed clock stops, so it holds still); the
                                      status icon already says paused. */}
                                  <span className={`whitespace-nowrap ${runProgress === 0 && elapsedMs >= 15000 ? 'text-caution-300' : ''}`}>
                                    {runProgress === 0
                                        // An honest stall tell: a copy-concat
                                        // should tick within seconds, so a
                                        // silent 0% names itself instead of
                                        // pretending to start forever.
                                        ? (elapsedMs >= 15000 ? 'No progress from ffmpeg yet — it may be stuck reading an input' : 'Starting…')
                                        : `Remaining: ${elapsedMs > 0 ? formatTimecode((elapsedMs * (100 - runProgress) / runProgress) / 1000) : 'Estimating…'}`}
                                  </span>
                                  {(() => {
                                    // Converter parity: an estimate from the bytes written so
                                    // far, shown once 5 percent is done, against the summed
                                    // source sizes when every input's size is known.
                                    const total = g.files.every(f => f.size != null) ? g.files.reduce((s, f) => s + (f.size ?? 0), 0) : 0
                                    const est = runOutputBytes && runProgress >= 5 ? runOutputBytes / (runProgress / 100) : null
                                    return (
                                      <span className="whitespace-nowrap">
                                        Final size: {est ? `~${formatBytes(est)}${total ? ` (${Math.round((est / total) * 100)}% of source)` : ''}` : 'estimating…'}
                                      </span>
                                    )
                                  })()}
                                </>
                              )}
                            <Tooltip content={`Open output folder: ${displayPath(dirOf(g.outputPath))}`} maxWidth="max-w-md" side="top" triggerClassName="ml-auto min-w-0">
                              <button
                                onClick={() => window.api.openInExplorer(dirOf(g.outputPath))}
                                className="block max-w-full text-gray-400 hover:text-gray-300 transition-colors truncate"
                              >
                                {displayPath(dirOf(g.outputPath))}
                              </button>
                            </Tooltip>
                          </div>
                        </div>
                        {/* Separator */}
                        <div className="w-px self-stretch bg-line shrink-0" />
                        {/* Actions — converter scheme: pause/resume, then
                            cancel with Ban (X is strictly close/dismiss).
                            No pause during the cloud download — hydration
                            has no pause; cancel is its only control. */}
                        <div className="self-center flex flex-row items-center justify-center gap-1 shrink-0">
                          {!downloading && (
                            <Tooltip content={paused ? 'Resume the combine' : 'Pause the combine — ffmpeg is suspended until you resume'}>
                              <button
                                onClick={() => {
                                  if (paused) { void window.api.resumeCombine(); setRunState(prev => prev ? { ...prev, paused: false } : prev) }
                                  else { void window.api.pauseCombine(); setRunState(prev => prev ? { ...prev, paused: true } : prev) }
                                }}
                                className={paused ? rowActionClass('blue') : rowActionClass('yellow')}
                              >
                                {paused ? <Play size={13} /> : <Pause size={13} />}
                                {paused ? 'Resume' : 'Pause'}
                              </button>
                            </Tooltip>
                          )}
                          <Tooltip content={downloading
                            ? 'Cancel the combine — already-queued downloads continue in the cloud widget'
                            : 'Cancel — removes the partial output; sources are untouched'}
                          >
                            <button
                              onClick={() => {
                                setCancelling(true)
                                if (downloading) cancelHydrateRef.current = true
                                else void window.api.cancelCombine()
                              }}
                              disabled={cancelling}
                              className={rowActionClass('red')}
                            >
                              <Ban size={13} />
                              {cancelling ? 'Cancelling…' : 'Cancel'}
                            </button>
                          </Tooltip>
                        </div>
                      </div>
                    </div>
                  ) : (
                  /* Job options — the old page footer, per job now. */
                  <div className="px-4 py-3 border-t border-line-soft bg-well/30 flex flex-col gap-3">
                    {/* Output path */}
                    <div className="flex items-center gap-2">
                      <label className="text-xs text-gray-400 shrink-0">Output</label>
                      <input
                        value={g.outputPath}
                        onChange={e => patchGroup(g.id, gg => ({ ...gg, outputPath: e.target.value }))}
                        className="flex-1 bg-field border border-line text-gray-200 text-xs font-mono rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent-500/50"
                      />
                      <Button variant="ghost" size="sm" icon={<FolderOpen size={13} />} onClick={() => void browseOutput(g.id)} />
                    </div>

                    {g.cancelledNotice && (
                      <div className="flex items-center gap-2 text-sm text-gray-400">
                        <X size={14} />
                        Combine cancelled — no partial output was left behind; the source files are untouched.
                      </div>
                    )}

                    {/* Compatibility gate — red blocks the run (the output
                        would be a broken file), amber warns but allows (VFR
                        output plays fine). */}
                    {compat.mismatchedProps.length > 0 && (
                      <div className="flex items-start gap-2 text-xs text-danger-300 bg-danger-500/10 border border-danger-500/30 rounded-lg px-3 py-2">
                        <AlertCircle size={13} className="shrink-0 mt-0.5" />
                        <div className="flex flex-col gap-1.5 min-w-0 flex-1">
                          <span className="font-medium">These files can't be combined without re-encoding: combining copies the streams as-is, and these differences would produce a broken output.</span>
                          {/* One row per file, one column per DIFFERING
                              property — far easier to scan than prose. */}
                          <div className="overflow-x-auto">
                            <table className="text-[11px] w-full border-collapse">
                              <thead>
                                <tr className="text-left text-danger-200/70">
                                  <th className="pr-4 py-0.5 font-medium">File</th>
                                  {compat.mismatchedProps.map(p => (
                                    <th key={p.label} className="pr-4 py-0.5 font-medium whitespace-nowrap">{p.label}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="font-mono text-danger-200/90">
                                {compat.probed.map(f => (
                                  <tr key={f.path} className="border-t border-danger-500/20">
                                    <td className="pr-4 py-0.5">
                                      <Tooltip content={f.name} maxWidth="max-w-md" triggerClassName="block max-w-[260px] min-w-0">
                                        <span className="block truncate">{f.name}</span>
                                      </Tooltip>
                                    </td>
                                    {compat.mismatchedProps.map(p => (
                                      <td key={p.label} className="pr-4 py-0.5 whitespace-nowrap">{p.val(f)}</td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          <span className="text-danger-200/80">Convert the odd files out with the Converter first (same preset for all), then combine the results.</span>
                        </div>
                      </div>
                    )}
                    {compat.mismatchedProps.length === 0 && compat.fpsMismatch && (
                      <div className="flex items-start gap-2 text-xs text-caution-200 bg-caution-500/10 border border-caution-500/30 rounded-lg px-3 py-2">
                        <AlertTriangle size={13} className="shrink-0 mt-0.5" />
                        <span>
                          The files have different frame rates ({[...new Set(compat.probed.map(fpsVal))].join(', ')}). The combined file will simply switch frame rate at the joins (variable frame rate); most players handle this fine, but some editors dislike VFR input. Convert to a matching frame rate first if that matters.
                        </span>
                      </div>
                    )}

                    {/* Offloaded sources: named honestly, since their
                        compatibility can't be checked until they download
                        (probing a placeholder would hydrate it). */}
                    {cloudCount > 0 && !isRunning && (
                      <div className="flex items-start gap-2 text-xs text-info-300 bg-info-500/10 border border-info-500/30 rounded-lg px-3 py-2">
                        <Cloud size={13} className="shrink-0 mt-0.5" />
                        <span>
                          {cloudCount === 1 ? 'One file is' : `${cloudCount} files are`} in the cloud. Starting the combine downloads {cloudCount === 1 ? 'it' : 'them'} first, and compatibility is checked once {cloudCount === 1 ? 'it is' : 'they are'} local.
                        </span>
                      </div>
                    )}

                    {/* Spec rule: stream group with no files from its own
                        stream left — warn, and Combine below disables. */}
                    {orphaned && (
                      <div className="flex items-start gap-2 text-xs text-caution-200 bg-caution-500/10 border border-caution-500/30 rounded-lg px-3 py-2">
                        <AlertTriangle size={13} className="shrink-0 mt-0.5" />
                        <span>
                          No files in this combine job belong to its stream item ({g.stream!.label}). Move one of its files back in, or remove the job and start a new one for these files.
                        </span>
                      </div>
                    )}

                    {g.holdNotice && (
                      <div className="flex items-start gap-2 text-sm text-caution-200">
                        <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                        <span>{g.holdNotice}</span>
                      </div>
                    )}

                    {g.error && (
                      <div className="flex items-center gap-2 text-sm text-danger-400">
                        <AlertCircle size={14} />
                        {g.error}
                      </div>
                    )}

                    {/* Delete option + combine button */}
                    <div className="flex items-center justify-between">
                      <Checkbox
                        checked={g.deleteAfter}
                        onChange={v => patchGroup(g.id, gg => ({ ...gg, deleteAfter: v }))}
                        color="red"
                        size="sm"
                        label={<span className={g.deleteAfter ? 'text-danger-400' : 'text-gray-400'}>Delete source files after combining</span>}
                      />
                      {/* Armed only when ANOTHER job's run is the blocker —
                          otherwise the disabled state explains itself. */}
                      <Tooltip content="Another combine is already running; one runs at a time" open={anyRunning ? undefined : false}>
                        <Button
                          variant="primary"
                          icon={<Combine size={14} />}
                          onClick={() => void combineGroup(g.id)}
                          disabled={g.files.length < 2 || !g.outputPath || anyRunning || compat.mismatchedProps.length > 0 || orphaned}
                        >
                          {`Combine ${g.files.length} files`}
                        </Button>
                      </Tooltip>
                    </div>
                  </div>
                  )}
                </>
              )}
            </div>
          )
        })}

        {/* Page-level intake: a drop here starts its own NEW job. */}
        <FileDropZone
          compact
          onFiles={addFilesAsNewGroup}
          accept={VIDEO_EXTENSIONS}
          label="Drop or click to start a new combine job"
          className="shrink-0"
        />
      </div></div>
    </div>
  )
}
