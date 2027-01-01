import React, { useState, useEffect, useRef } from 'react'
import { useConversionJobs } from '../../context/ConversionContext'
import { XCircle, Zap, Check, CheckCircle, AlertCircle, AlertTriangle, Clock, RefreshCw, Trash2, ListX, Archive, Ban, Pause, Play, Cloud, SlidersHorizontal, ChevronDown, RotateCcw, Loader2, GripVertical, ShieldCheck } from 'lucide-react'
import { v4 as uuidv4 } from 'uuid'
import type { ConversionPreset, ConversionJob, AudioTrackInfo } from '../../types'
import { Button } from '../ui/Button'
import { Select } from '../ui/Input'
import { FileDropZone } from '../ui/FileDropZone'
import { Modal } from '../ui/Modal'
import { PathList } from '../ui/PathList'
import { Tooltip } from '../ui/Tooltip'
import { useStore } from '../../hooks/useStore'
import { useDragAutoScroll } from '../../hooks/useDragAutoScroll'
import { formatBytes } from '../../lib/formatBytes'
import { formatTimecode } from '../../lib/formatTimecode'
import { PresetsModal } from '../preset-editor/PresetsModal'
import { CollapsibleLabel } from '../ui/CollapsibleLabel'
import { VideoThumb } from '../ui/VideoThumb'
import { subscribeHydration } from '../../lib/hydrationCache'
import { displayPath, shownPath } from '../../lib/displayPath'
import { HOME_MARK } from '../../../../shared/homeFolder'
import { renderStreamTitle } from '../../lib/streamTitle'
import { CLOUD_WAIT_HINT, CLOUD_WAIT_HINT_MS, formatWait } from '../CloudOpsModal'
import { resolveTrackName } from '../../lib/trackNames'
import { rowActionClass } from '../ui/rowAction'
import { VIDEO_EXTENSIONS } from '../../../../shared/videoExts'
import { CollapsibleSidebar } from '../ui/CollapsibleSidebar'
import { ConversionHistory } from '../converter/ConversionHistory'
import { useAnimationConfig } from '../../hooks/useAnimationConfig'
import type { AudioTrackSetting } from '../../types'

/** Shorten an output directory for the per-file dropdown so the drive letter
 *  and the final directory stay visible (native selects clip the END, hiding
 *  exactly what matters), e.g. `D:\…older\subfolder`. A folder under the
 *  user's folder starts from `%USERPROFILE%` in place of a drive, as every
 *  shown path does (lib/displayPath.ts). */
function shortenDir(dir: string): string {
  const norm = shownPath(dir).replace(/[\\/]+$/, '')
  const start = norm.startsWith(HOME_MARK) ? HOME_MARK : norm.match(/^[a-zA-Z]:/)?.[0]
  if (!start) return norm
  const rest = norm.slice(start.length).replace(/^[\\/]/, '')
  const MAX = 20
  if (rest.length <= MAX) return norm
  return `${start}\\…${rest.slice(rest.length - MAX)}`
}

// The ready list's two per-file dropdowns, shared with the header's
// "Set all" group so the header reads as the same controls applied to
// every row.
function PresetSelect({ value, onChange, builtinPresets, importedPresets }: {
  value: string
  onChange: (presetId: string) => void
  builtinPresets: ConversionPreset[]
  importedPresets: ConversionPreset[]
}) {
  return (
    <Select size="dense" value={value} onChange={e => onChange(e.target.value)} aria-label="Preset" wrapperClassName="min-w-0 max-w-[180px]">
        <optgroup label="Built-in">
          {builtinPresets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </optgroup>
        {importedPresets.length > 0 && (
          <optgroup label="Custom &amp; imported">
            {importedPresets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </optgroup>
        )}
    </Select>
  )
}

/** Output directory dropdown. '' = next to the original. `pickedDir` is the
 *  last directory chosen through the picker, kept as an option so it stays
 *  selectable after switching back to "Next to original". "Choose location"
 *  opens the picker; cancelling it leaves the current value in place. */
function OutputDirSelect({ value, pickedDir, onChange }: {
  value: string
  pickedDir: string
  /** `picked` is true when the value came from the picker (so the caller
   *  can remember it as the row's pickedDir). */
  onChange: (dir: string, picked: boolean) => void
}) {
  return (
    <Select
        size="dense"
        aria-label="Output folder"
        wrapperClassName="min-w-0 max-w-[220px]"
        value={value || ''}
        onChange={async e => {
          const v = e.target.value
          if (v === '__choose__') {
            const dir = await window.api.openDirectoryDialog({ defaultPath: value || undefined })
            if (dir) onChange(dir, true)
            else onChange(value, false) // cancel: reset the controlled value
          } else {
            onChange(v, false)
          }
        }}
      >
        <option value="">Next to original</option>
        {pickedDir && <option value={pickedDir}>{shortenDir(pickedDir)}</option>}
        <option value="__choose__">Choose location…</option>
    </Select>
  )
}

// Drag-to-reorder for the ready list (CONV-11), the Combine page's
// pattern: native HTML drag with a private MIME type so file drops from
// Explorer never read as a reorder, a half-row threshold to pick the
// insertion slot, and a marker line drawn inside the row the slot
// precedes.
const CONVERTER_ROW_MIME = 'application/x-sm-converter-row'

function useRowReorder(onMove: (from: number, to: number) => void) {
  const dragRef = useRef<number | null>(null)
  const [drop, setDrop] = useState<number | null>(null)
  const onDragStart = (e: React.DragEvent, index: number) => {
    dragRef.current = index
    e.dataTransfer.setData(CONVERTER_ROW_MIME, '')
    e.dataTransfer.effectAllowed = 'move'
  }
  const onDragOver = (e: React.DragEvent, index: number) => {
    if (!e.dataTransfer.types.includes(CONVERTER_ROW_MIME)) return
    const from = dragRef.current
    if (from === null) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    const r = e.currentTarget.getBoundingClientRect()
    const at = e.clientY < r.top + r.height / 2 ? index : index + 1
    // Dropping a row back onto its own slot (or the one right after it)
    // changes nothing, so no marker there.
    setDrop(at === from || at === from + 1 ? null : at)
  }
  const onDrop = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes(CONVERTER_ROW_MIME)) return
    e.preventDefault()
    const from = dragRef.current
    dragRef.current = null
    setDrop(null)
    if (from === null || drop === null) return
    onMove(from, drop - (from < drop ? 1 : 0))
  }
  const onDragEnd = () => { dragRef.current = null; setDrop(null) }
  /** Marker lines for the unit at `index` in a list of `count` units. */
  const markers = (index: number, count: number) => (
    <>
      {drop === index && <span className="pointer-events-none absolute top-0 left-0 right-0 h-0.5 z-10 bg-accent-500" />}
      {drop === count && index === count - 1 && <span className="pointer-events-none absolute bottom-0 left-0 right-0 h-0.5 z-10 bg-accent-500" />}
    </>
  )
  return { drop, onDragStart, onDragOver, onDrop, onDragEnd, markers }
}

function moveItem<T>(list: T[], from: number, to: number): T[] {
  const next = [...list]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  return next
}

/** The drag handle shown on rows that can be reordered. */
function DragHandle({ className = '' }: { className?: string }) {
  return (
    <Tooltip content="Drag to change the order" side="top" triggerClassName={`flex self-center shrink-0 cursor-grab active:cursor-grabbing ${className}`}>
      <GripVertical size={14} className="text-secondary" />
    </Tooltip>
  )
}

/** A single-line text span that shows a Tooltip (above) with the full text
 *  only when the text is actually truncated. Re-measures on resize. */
function TruncText({ text, className = '' }: { text: string; className?: string }) {
  const [truncated, setTruncated] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const check = () => setTruncated(el.scrollWidth > el.clientWidth + 1)
    check()
    const obs = new ResizeObserver(check)
    obs.observe(el)
    return () => obs.disconnect()
  }, [text])
  // Always render the same structure — the Tooltip wrapper stays mounted and we
  // just arm/disarm it via `open`. Wrapping/unwrapping on the truncation toggle
  // would remount the measured span and make detection order-dependent.
  return (
    <Tooltip content={text} side="top" open={truncated ? undefined : false} triggerClassName="block min-w-0 truncate">
      <span ref={ref} className={`block truncate min-w-0 ${className}`}>{text}</span>
    </Tooltip>
  )
}

/** Output extensions that mean "audio-only" — the presets that get a per-file
 *  audio-track picker in the queue. */
const AUDIO_OUTPUT_EXTS = new Set(['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'opus', 'wma'])
function isAudioPreset(preset: ConversionPreset | null | undefined): boolean {
  return !!preset && AUDIO_OUTPUT_EXTS.has(preset.outputExtension.toLowerCase())
}
/** Compact label for an audio track in the picker, e.g. "Track 1 — Mic · aac · 2ch".
 *  The name follows the shared resolution (PLR-23): per-file rename, the
 *  recording's own title, the Settings default; with none of those the
 *  language tag stands in when the file has one. */
function audioTrackLabel(t: AudioTrackInfo, defaults: readonly string[] | undefined, override: string | undefined): string {
  const resolved = resolveTrackName(t.index, t.title, override, defaults)
  const desc = resolved.source === 'fallback' ? t.language : resolved.name
  const meta = [t.codec, t.channels ? `${t.channels}ch` : ''].filter(Boolean).join(' · ')
  return `Track ${t.index + 1}${desc ? ` — ${desc}` : ''}${meta ? ` · ${meta}` : ''}`
}

/** The status icon's text color, shared with the progress figure under it
 *  so the two read as one mark. A kept original (CONV-15) is amber in
 *  both of its states; only an actual replacement is green. */
function statusColorClass(status: ConversionJob['status'], kept?: ConversionJob['keptOriginal']): string {
  if (status === 'done' && kept && kept.resolved !== 'replaced') return 'text-caution-300'
  if (status === 'done')        return 'text-success-400'
  if (status === 'error')       return 'text-danger-400'
  if (status === 'downloading') return 'text-cloud-400'
  if (status === 'running')     return 'text-accent-400'
  if (status === 'replacing')   return 'text-accent-300'
  if (status === 'paused')      return 'text-caution-400'
  if (status === 'cancelled')   return 'text-secondary'
  return 'text-info-300'
}

function StatusIcon({ status, kept, size = 14 }: { status: ConversionJob['status']; kept?: ConversionJob['keptOriginal']; size?: number }) {
  const cls = `${statusColorClass(status, kept)} shrink-0`
  // A kept original (CONV-15) is not a success tick: an amber caution
  // triangle while the larger output waits for a decision, an amber shield
  // once it is gone and the original stands. Only an actual replacement
  // earns the green check. (The clock below means queued, so it is not
  // reused here.)
  if (status === 'done' && kept && kept.resolved !== 'replaced') {
    return kept.resolved
      ? <ShieldCheck size={size} className={cls} />
      : <AlertTriangle size={size} className={cls} />
  }
  if (status === 'done')        return <CheckCircle size={size} className={cls} />
  if (status === 'error')       return <AlertCircle size={size} className={cls} />
  if (status === 'downloading') return <Cloud size={size} className={`${cls} animate-pulse`} />
  if (status === 'running')     return <RefreshCw size={size} className={`${cls} animate-spin`} />
  if (status === 'replacing')   return <RefreshCw size={size} className={`${cls} animate-spin`} />
  if (status === 'paused')      return <Pause size={size} className={cls} />
  if (status === 'cancelled')   return <XCircle size={size} className={cls} />
  return <Clock size={size} className={cls} />
}

/** Progress rendered as the row's own background: a tinted fill that grows
 *  left-to-right behind the content. The tint is a tenth of its color times
 *  --wash, which makes it stronger on a light page (index.css). Only in-flight states paint — terminal
 *  rows (done/cancelled/error) revert to the plain row background. The host
 *  row needs `relative isolate overflow-hidden` so the -z-10 fill stays
 *  inside it. */
function RowProgressFill({ percent, status, tint }: { percent: number; status: ConversionJob['status']; tint: string }) {
  const colorClass =
    status === 'paused'      ? 'bg-caution-400/[calc(0.1*var(--wash))]' :
    status === 'downloading' ? 'bg-cloud-500/[calc(0.1*var(--wash))] animate-pulse' :
    status === 'replacing'   ? `${tint} animate-pulse` :
    status === 'running' && percent === 0 ? `${tint} animate-pulse` :
    status === 'running'     ? tint :
    null

  if (!colorClass) return null
  const isIndeterminate =
    status === 'downloading' ||
    status === 'replacing' ||
    (status === 'running' && percent === 0)
  const pct = Number.isFinite(percent) ? Math.min(Math.max(percent, 0), 100) : 0
  return (
    <div
      aria-hidden
      className={`absolute inset-y-0 left-0 -z-10 pointer-events-none transition-[width] duration-300 ${colorClass}`}
      style={{ width: isIndeterminate ? '100%' : `${pct}%` }}
    />
  )
}

/** "in 1 h 58 min", "in 12 min", "in under a minute": the kept-output countdown (CONV-15). */
function formatRemaining(ms: number): string {
  const minutes = Math.ceil(ms / 60_000)
  if (minutes < 1) return 'in under a minute'
  if (minutes < 60) return `in ${minutes} min`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m === 0 ? `in ${h} h` : `in ${h} h ${m} min`
}

function getOutputPath(inputFile: string, preset: ConversionPreset, outputDir: string, trackSuffix = ''): string {
  const inputDir = inputFile.replace(/[\\/][^\\/]+$/, '')
  const base = inputFile.replace(/[\\/]/g, '/').split('/').pop()!.replace(/\.[^.]+$/, '')
  const dir = outputDir || inputDir
  // Builtins have clean ids; imported presets use a slug of the name
  const suffix = preset.isBuiltin
    ? preset.id
    : preset.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return `${dir}/${base}_${suffix}${trackSuffix}.${preset.outputExtension}`
}

/** " - Track N - Name" output-filename suffix for an audio-extraction job —
 *  empty unless it's an audio preset on a multi-track file. Mirrors exactly when
 *  ConversionJob.audioTrackIndex gets set, so the filename matches the extracted
 *  track (and distinct tracks from one source don't collide). */
function audioTrackOutputSuffix(
  preset: ConversionPreset | null | undefined,
  tracks: AudioTrackInfo[] | undefined,
  audioTrackIndex: number | undefined,
  defaults: readonly string[] | undefined,
  override: string | undefined,
): string {
  if (!isAudioPreset(preset) || (tracks?.length ?? 0) <= 1) return ''
  const idx = audioTrackIndex ?? 0
  const t = tracks!.find(x => x.index === idx) ?? tracks![0]
  const resolved = resolveTrackName(t.index, t.title, override, defaults)
  const raw = resolved.source === 'fallback' ? (t.language || '') : resolved.name
  const name = raw.replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim()
  return name ? ` - Track ${t.index + 1} - ${name}` : ` - Track ${t.index + 1}`
}

interface PendingConverter { paths: string[]; token: number; stream?: { folderPath: string; label: string } }

export function ConverterPage({ pending, onNavigateToStream, onOpenStreamByKey }: {
  pending?: PendingConverter | null
  onNavigateToStream?: (folderPath: string) => void
  /** The History knows a job's stream by its key, as the log holds it. */
  onOpenStreamByKey?: (streamKey: string) => void
}) {
  const { config, updateConfig } = useStore()
  const anim = useAnimationConfig()
  // The page scrolls as one; a ready-list row dragged near its top or
  // bottom edge scrolls it (style guide, drag in scrollable containers).
  const pageScrollRef = useRef<HTMLDivElement>(null)
  useDragAutoScroll(pageScrollRef)
  const [builtinPresets, setBuiltinPresets] = useState<ConversionPreset[]>([])
  const [importedPresets, setImportedPresets] = useState<ConversionPreset[]>([])
  const [recommendedArchiveId, setRecommendedArchiveId] = useState<string | null>(null)
  const { jobs, setJobs, jobEtas, jobElapsed, jobFinalElapsed } = useConversionJobs()
  // outputDir: '' = next to the original; otherwise an explicit directory.
  // pickedDir: the last directory the user chose via the picker — kept so the
  // option stays in the dropdown even after switching back to "Next to original".
  const [queuedFiles, setQueuedFiles] = useState<Array<{ path: string; presetId: string; outputDir: string; pickedDir: string; audioTrackIndex?: number; stream?: { folderPath: string; label: string } }>>([])
  // Probed audio-track lists keyed by file path — drives the per-file audio-track
  // picker for audio-extraction presets. Probed lazily as files are queued.
  const [audioTracksByPath, setAudioTracksByPath] = useState<Record<string, AudioTrackInfo[]>>({})
  // Cloud-placeholder tracking for the ready list. true/false once checked;
  // absent = unknown. Extract-audio presets need ffprobe (which needs the
  // bytes), so picking that preset on a cloud file deliberately triggers a
  // hydration — hydratingReadyPaths drives the row's downloading indicator
  // and holds its Start button until the file lands.
  const [localByPath, setLocalByPath] = useState<Record<string, boolean>>({})
  const [hydratingReadyPaths, setHydratingReadyPaths] = useState<Set<string>>(new Set())
  // Source-stream origin keyed by file path, kept separately from queuedFiles
  // so the "from stream" link survives the file moving into an active job.
  const [streamOrigins, setStreamOrigins] = useState<Record<string, { folderPath: string; label: string }>>({})
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState('')
  const [presetsModalOpen, setPresetsModalOpen] = useState(false)
  const [deleteDialog, setDeleteDialog] = useState<{ jobId: string; outputFile: string } | null>(null)
  // CONV-15: an archive output kept because it was no smaller than its
  // original waits for "Replace anyway" behind this confirmation, and its
  // row counts down; a 30-second tick keeps the countdown honest while any
  // such row exists.
  const [replaceDialog, setReplaceDialog] = useState<ConversionJob | null>(null)
  const [nowTick, setNowTick] = useState(() => Date.now())
  const anyKeptPending = jobs.some(j => j.keptOriginal && !j.keptOriginal.resolved)
  useEffect(() => {
    if (!anyKeptPending) return
    setNowTick(Date.now())
    const t = setInterval(() => setNowTick(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [anyKeptPending])
  const [cancelAllDialog, setCancelAllDialog] = useState(false)

  const autoDeletePartial = !!config.autoDeletePartialOnCancel

  // Derive a job's source stream from its input path: file lives under a
  // stream folder → that folder is the origin, labeled by its folder name.
  // Slices the ORIGINAL path string so the folderPath keeps the same
  // separators as folder.folderPath (the navigate matcher compares
  // verbatim). Dump mode is excluded — a bare folder path is ambiguous
  // there (every stream shares the dump folder).
  const deriveStreamOrigin = (filePath: string): { folderPath: string; label: string } | undefined => {
    const dir = config.streamsDir
    if (!dir || config.streamMode === 'dump-folder') return undefined
    const norm = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '')
    const root = norm(dir)
    const file = norm(filePath)
    // Case-insensitive: Windows paths from different producers disagree
    // on casing (drive letters especially), and clip exports arrive via
    // the player rather than the streams page.
    if (!file.toLowerCase().startsWith(root.toLowerCase() + '/')) return undefined
    const rel = file.slice(root.length + 1)
    const seg = rel.split('/')[0]
    // A file sitting directly at the library root belongs to no stream.
    if (!seg || rel === seg) return undefined
    return { folderPath: filePath.slice(0, root.length + 1 + seg.length), label: seg }
  }

  // folderPath (normalized, lowercased) → rendered stream title, so the
  // rows' stream links show the item's TITLE when it has one and fall back
  // to the folder name/date otherwise. Loaded on mount and refreshed with
  // a debounce on streams:changed — this page stays mounted for the app's
  // lifetime, so the reload must not run per-event.
  const [streamTitles, setStreamTitles] = useState<Record<string, string>>({})
  // The same titles by stream key, for the History (CONV-6).
  const [streamTitlesByKey, setStreamTitlesByKey] = useState<Record<string, string>>({})
  // Per-file track renames from each stream's metadata (PLR-23), keyed by
  // normalized folder path, then filename, then track index. Lets the
  // audio-track picker and the output file name show the same names the
  // player shows for files that live in a stream folder.
  const [trackNameOverrides, setTrackNameOverrides] = useState<Record<string, Record<string, Record<number, AudioTrackSetting>>>>({})
  const trackOverrideFor = (filePath: string, index: number): string | undefined => {
    const norm = filePath.replace(/\\/g, '/')
    const cut = norm.lastIndexOf('/')
    if (cut < 0) return undefined
    const dir = norm.slice(0, cut).toLowerCase()
    const name = norm.slice(cut + 1)
    return trackNameOverrides[dir]?.[name]?.[index]?.name
  }
  useEffect(() => {
    const dir = config.streamsDir
    if (!dir || config.streamMode === 'dump-folder') return
    let timer: ReturnType<typeof setTimeout> | null = null
    let disposed = false
    const load = () => {
      // The light list: this page reads titles and audio settings from it,
      // nothing a thumbnail cloud check would add (STR-55).
      window.api.listStreams(dir, 'folder-per-stream', { light: true }).then(folders => {
        if (disposed) return
        const map: Record<string, string> = {}
        const byKey: Record<string, string> = {}
        const overrides: Record<string, Record<string, Record<number, AudioTrackSetting>>> = {}
        for (const f of folders) {
          const key = f.folderPath.replace(/\\/g, '/').toLowerCase()
          if (f.meta?.audioSettings) overrides[key] = f.meta.audioSettings
          if (!(f.meta?.ytTitle?.trim() || f.meta?.twitchTitle?.trim())) continue
          const title = renderStreamTitle(f, folders).trim()
          if (title) {
            map[key] = title
            byKey[f.relativePath.replace(/\\/g, '/').toLowerCase()] = title
          }
        }
        setStreamTitles(map)
        setStreamTitlesByKey(byKey)
        setTrackNameOverrides(overrides)
      }).catch(() => {})
    }
    load()
    const unsub = window.api.onStreamsChanged(() => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(load, 3000)
    })
    return () => { disposed = true; if (timer) clearTimeout(timer); unsub() }
  }, [config.streamsDir, config.streamMode])

  // The default preset (★ in the Presets modal; falls back to the first
  // built-in) is assigned to each file as it's added — so changing the default
  // later only affects newly-added files. Each row can override it via its
  // dropdown.
  const allPresets = [...builtinPresets, ...importedPresets]
  const defaultPreset =
    allPresets.find(p => p.id === config.defaultConversionPresetId) ?? builtinPresets[0] ?? null
  // Resolve a queued file's chosen preset, falling back to the current default
  // if its id is missing (assigned before presets loaded, or preset deleted).
  const presetForId = (id: string) => allPresets.find(p => p.id === id) ?? defaultPreset

  useEffect(() => {
    if (!pending) return
    const { paths, stream } = pending
    if (stream) setStreamOrigins(prev => {
      const next = { ...prev }
      for (const p of paths) next[p] = stream
      return next
    })
    setQueuedFiles(prev => {
      const existing = new Set(prev.map(f => f.path))
      const additions = paths
        .filter(p => !existing.has(p))
        .map(path => ({ path, presetId: defaultPreset?.id ?? '', outputDir: '', pickedDir: '', stream }))
      return additions.length ? [...prev, ...additions] : prev
    })
  }, [pending?.token]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    Promise.all([
      window.api.getBuiltinPresets(),
      window.api.getImportedPresets(),
      // The encoders that actually RUN here (probed), not the ones compiled
      // into ffmpeg: every GPU encoder is compiled in, so the old
      // checkEncoderAvailable test recommended AV1 on every machine.
      window.api.detectAvailableEncoders().catch(() => [] as string[]),
    ]).then(([builtin, imported, working]) => {
      setBuiltinPresets(builtin)
      setImportedPresets(imported)
      // AV1 when a hardware AV1 encoder exists (20 to 30% smaller than
      // hardware H.265 at the same quality, measured 2026-10-12). With a
      // hardware H.265 encoder but no AV1 one, H.265: the GPU finishes a
      // multi-hour stream in minutes where SVT-AV1 on the CPU takes hours.
      // On a CPU-only machine AV1 again: SVT-AV1 gives more per bit than
      // x265 at comparable speed.
      const hasHwAv1 = working.some(e => e.startsWith('av1_'))
      const hasHwHevc = working.some(e => e.startsWith('hevc_'))
      setRecommendedArchiveId(hasHwAv1 || !hasHwHevc ? 'archive-av1' : 'archive-h265')
    })
  }, [])

  // Probe newly-queued files for their audio tracks so audio-extraction presets
  // can offer a per-file track picker. Reuses the same probe the player uses;
  // failures fall back to an empty list (no picker, default first-track behavior).
  useEffect(() => {
    const missing = queuedFiles.map(f => f.path).filter(p => !(p in audioTracksByPath))
    if (missing.length === 0) return
    let cancelled = false
    ;(async () => {
      // Probe only files whose bytes are LOCAL. ffprobe reads the file,
      // which makes Windows recall a cloud placeholder — merely ADDING an
      // offloaded file to the ready list kicked off a multi-GB download
      // before the user ever pressed Convert. Cloud files skip the probe;
      // picking the Extract Audio preset is the deliberate hydration
      // trigger (effect below), and other presets hydrate when the
      // conversion actually starts.
      const localFlags = await window.api.checkLocalFiles(missing)
      if (cancelled) return
      setLocalByPath(prev => {
        const next = { ...prev }
        missing.forEach((p, i) => { next[p] = localFlags[i] })
        return next
      })
      const probeable = missing.filter((_, i) => localFlags[i])
      if (probeable.length === 0) return
      const probed = await Promise.all(probeable.map(async p => {
        try { const info = await window.api.probeFile(p); return [p, info.audioTracks ?? []] as const }
        catch { return [p, [] as AudioTrackInfo[]] as const }
      }))
      if (cancelled) return
      setAudioTracksByPath(prev => {
        const next = { ...prev }
        for (const [p, tracks] of probed) next[p] = tracks
        return next
      })
    })()
    return () => { cancelled = true }
  }, [queuedFiles, audioTracksByPath])

  // Deliberate hydration for the Extract Audio preset: its track picker
  // needs ffprobe, and ffprobe needs the bytes. Picking the preset IS the
  // user's intent signal — start the cloud download, show it on the row,
  // and hold that row's Start until the file lands. Other presets never
  // trigger recalls from the ready list.
  useEffect(() => {
    for (const f of queuedFiles) {
      if (!isAudioPreset(presetForId(f.presetId))) continue
      if (localByPath[f.path] !== false) continue // local, or not checked yet
      if (hydratingReadyPaths.has(f.path)) continue
      setHydratingReadyPaths(prev => new Set(prev).add(f.path))
      void window.api.startCloudDownload(f.path)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queuedFiles, localByPath, hydratingReadyPaths])
  // Download landed: mark local, clear the row's downloading state, and
  // probe the tracks the picker was waiting for. Watched through the shared
  // hydration cache so a download from any pipeline counts (the converter's
  // own downloads and a pin from the streams page report on different
  // channels; the cache hears both, see COMB-3).
  //
  // Only for a file this page is waiting on: in the ready list and last
  // seen offloaded. The cache also reports every file whose state it learns
  // for the first time, so without this test each video the Streams page
  // showed was probed here and the answer thrown away, one ffprobe start
  // per video on every first visit to a stream (STR-58). The listener
  // subscribes once, so it reads the current list through refs.
  const queuedFilesRef = useRef(queuedFiles)
  queuedFilesRef.current = queuedFiles
  const localByPathRef = useRef(localByPath)
  localByPathRef.current = localByPath
  useEffect(() => {
    const off = subscribeHydration((filePath, isLocal) => {
      if (!isLocal) return
      if (localByPathRef.current[filePath] !== false) return
      if (!queuedFilesRef.current.some(f => f.path === filePath)) return
      setLocalByPath(prev => (prev[filePath] === true ? prev : { ...prev, [filePath]: true }))
      setHydratingReadyPaths(prev => {
        if (!prev.has(filePath)) return prev
        const next = new Set(prev)
        next.delete(filePath)
        return next
      })
      window.api.probeFile(filePath)
        .then(info => setAudioTracksByPath(prev => ({ ...prev, [filePath]: info.audioTracks ?? [] })))
        .catch(() => {})
    })
    return off
  }, [])

  // Note: IPC job listeners and the 1Hz ETA tick now live in
  // ConversionContext so the sidebar widget keeps getting fresh data
  // regardless of which page is mounted.

  const importPreset = async () => {
    setImportError('')
    const paths = await window.api.openFileDialog({ filters: [{ name: 'JSON Preset', extensions: ['json'] }], startIn: 'downloads' })
    if (!paths?.length) return
    setImporting(true)
    try {
      const preset = await window.api.importPreset(paths[0])
      setImportedPresets(prev => [...prev, preset])
    } catch (err: any) {
      setImportError(err.message ?? 'Failed to import preset')
    }
    setImporting(false)
  }

  const savePreset = async (preset: ConversionPreset) => {
    await window.api.saveCustomPreset(preset)
    setImportedPresets(prev => {
      const idx = prev.findIndex(p => p.id === preset.id)
      return idx >= 0 ? prev.map((p, i) => i === idx ? preset : p) : [...prev, preset]
    })
  }

  const deleteImported = async (id: string) => {
    await window.api.deleteImportedPreset(id)
    setImportedPresets(prev => prev.filter(p => p.id !== id))
    // Clear the default / archive-default pointers if they referenced it so
    // they fall back gracefully instead of dangling.
    if (config.defaultConversionPresetId === id) updateConfig({ defaultConversionPresetId: '' })
    if (config.archivePresetId === id) updateConfig({ archivePresetId: '' })
  }

  const removeFile = (p: string) => setQueuedFiles(prev => prev.filter(f => f.path !== p))
  const addFiles = (paths: string[]) => setQueuedFiles(prev => {
    const existing = new Set(prev.map(f => f.path))
    const assignId = defaultPreset?.id ?? ''
    const additions = paths.filter(p => !existing.has(p)).map(path => ({ path, presetId: assignId, outputDir: '', pickedDir: '' }))
    return additions.length ? [...prev, ...additions] : prev
  })
  const setFilePreset = (p: string, presetId: string) =>
    setQueuedFiles(prev => prev.map(f => f.path === p ? { ...f, presetId } : f))
  const setFileOutputDir = (p: string, outputDir: string) =>
    setQueuedFiles(prev => prev.map(f => f.path === p ? { ...f, outputDir } : f))
  const setFileAudioTrack = (p: string, audioTrackIndex: number) =>
    setQueuedFiles(prev => prev.map(f => f.path === p ? { ...f, audioTrackIndex } : f))

  // "Set all" group in the ready-list header (CONV-9): one preset and one
  // output location that Apply writes into every listed file. Rows keep
  // their own controls for per-file overrides afterwards, and files added
  // later take the normal defaults, not these values. The preset id stays
  // '' until the user picks one so the control tracks the default preset
  // while presets are still loading.
  // Reorder (CONV-11). The ready list is the place to set the order: it is
  // renderer state, and its order is the order Start all submits jobs in.
  // The Converting card deliberately does not reorder; with running,
  // downloading, and grouped rows in the same list it read as noise.
  const readyReorder = useRowReorder((from, to) => setQueuedFiles(prev => moveItem(prev, from, to)))

  const [setAllPresetId, setSetAllPresetId] = useState('')
  const [setAllOutputDir, setSetAllOutputDir] = useState('')
  const [setAllPickedDir, setSetAllPickedDir] = useState('')
  const setAllPreset = presetForId(setAllPresetId)
  const applyToAll = () => {
    const presetId = setAllPreset?.id ?? ''
    setQueuedFiles(prev => prev.map(f => ({
      ...f,
      presetId,
      outputDir: setAllOutputDir,
      // A picked directory must also become the row's remembered option,
      // or the row's controlled select would have no option to show it.
      pickedDir: setAllOutputDir || f.pickedDir,
    })))
  }

  /** Collision-proof output path. `<base>_<preset>.<ext>` collides whenever
   *  the output already exists on disk (silently overwritten via -y) or
   *  another queued/active job produces the same name — two LIVE jobs then
   *  interleave writes into ONE file and corrupt it. Bumps a `-2` style
   *  suffix until the candidate is free; `claimed` accumulates within a
   *  batch so its own jobs can't collide with each other either. */
  const uniqueOutputPath = async (candidate: string, claimed: Set<string>): Promise<string> => {
    const norm = (p: string) => p.replace(/\\/g, '/').toLowerCase()
    const dot = candidate.lastIndexOf('.')
    const stem = candidate.slice(0, dot)
    const ext = candidate.slice(dot)
    let out = candidate
    let n = 2
    while (claimed.has(norm(out)) || await window.api.fileExists(out)) {
      out = `${stem}-${n}${ext}`
      n++
    }
    claimed.add(norm(out))
    return out
  }
  /** Outputs already claimed by jobs still in flight (any state that can
   *  still write, plus done rows whose file is on disk anyway — covered
   *  by the fileExists check, so only in-flight states matter here). */
  const claimedOutputs = () => new Set(
    jobs
      .filter(j => j.status === 'queued' || j.status === 'downloading' || j.status === 'running' || j.status === 'replacing' || j.status === 'paused')
      .map(j => j.outputFile.replace(/\\/g, '/').toLowerCase())
  )

  /** Queue one ready file as a conversion job, then drop it from the ready list. */
  const startOne = async (file: { path: string; presetId: string; outputDir: string; audioTrackIndex?: number }) => {
    const preset = presetForId(file.presetId)
    if (!preset) return
    const outputFile = await uniqueOutputPath(
      getOutputPath(file.path, preset, file.outputDir, audioTrackOutputSuffix(preset, audioTracksByPath[file.path], file.audioTrackIndex, config.defaultAudioTrackNames, trackOverrideFor(file.path, file.audioTrackIndex ?? 0))),
      claimedOutputs(),
    )
    const job: ConversionJob = {
      id: uuidv4(),
      inputFile: file.path,
      outputFile,
      preset,
      status: 'queued',
      progress: 0,
      // Explicit track only when the picker is shown (audio preset + >1 track),
      // so the chosen track is mapped exactly; single-track keeps the default.
      audioTrackIndex: isAudioPreset(preset) && (audioTracksByPath[file.path]?.length ?? 0) > 1
        ? (file.audioTrackIndex ?? 0)
        : undefined,
      // Started-by-the-user jobs are scheduler-runnable from birth; the flag
      // must be on the OPTIMISTIC row too, since the jobAdded broadcast
      // dedupes against it (the row would otherwise show a Start button
      // while genuinely waiting for a slot).
      autoStart: true,
    }
    // Update the UI synchronously — add to Converting and drop from the ready
    // list in the same tick — before awaiting the IPC, so the row never shows
    // in both panels during the round-trip.
    setJobs(prev => [...prev, job])
    removeFile(file.path)
    await window.api.addToQueue(job)
  }

  const startAll = async () => {
    if (queuedFiles.length === 0) return

    // Build every job up front so the UI can update in one tick — add them all
    // to Converting and clear the started files from the ready list — before
    // firing the IPC calls, so nothing lingers in both panels during the loop.
    const newJobs: ConversionJob[] = []
    const startedPaths = new Set<string>()
    const claimed = claimedOutputs()
    for (const file of queuedFiles) {
      const preset = presetForId(file.presetId)
      if (!preset) continue
      // Still downloading for the track picker — leave it in the ready list.
      if (isAudioPreset(preset) && localByPath[file.path] === false) continue
      newJobs.push({
        id: uuidv4(),
        inputFile: file.path,
        outputFile: await uniqueOutputPath(
          getOutputPath(file.path, preset, file.outputDir, audioTrackOutputSuffix(preset, audioTracksByPath[file.path], file.audioTrackIndex, config.defaultAudioTrackNames, trackOverrideFor(file.path, file.audioTrackIndex ?? 0))),
          claimed,
        ),
        preset,
        status: 'queued',
        progress: 0,
        audioTrackIndex: isAudioPreset(preset) && (audioTracksByPath[file.path]?.length ?? 0) > 1
          ? (file.audioTrackIndex ?? 0)
          : undefined,
        autoStart: true,
      })
      startedPaths.add(file.path)
    }
    if (newJobs.length === 0) return

    setJobs(prev => [...prev, ...newJobs])
    setQueuedFiles(prev => prev.filter(f => !startedPaths.has(f.path)))
    for (const job of newJobs) await window.api.addToQueue(job)
  }

  const removeJob = (id: string) => {
    setJobs(prev => prev.filter(j => j.id !== id))
    jobEtas.delete(id)
    jobElapsed.delete(id)
    jobFinalElapsed.delete(id)
    // Also drop it from the main process's job map / persisted queue, or it
    // reappears on the next renderer reload (getJobs re-hydrates from there).
    window.api.removeJob(id).catch(() => {})
  }

  /** Move a cancelled job back to the ready list so its preset / output can be
   *  tweaked and the conversion run again. Reconstructs the output choice from
   *  the job's paths ('' when it was next-to-original) and keeps the stream
   *  origin so the "from stream" link survives. */
  const requeueJob = (job: ConversionJob) => {
    const inputDir = job.inputFile.replace(/[\\/][^\\/]+$/, '')
    const outDir = job.outputFile.replace(/[\\/][^\\/]+$/, '')
    const outputDir = outDir === inputDir ? '' : outDir
    const presetId = allPresets.some(p => p.id === job.preset.id) ? job.preset.id : (defaultPreset?.id ?? '')
    setQueuedFiles(prev => prev.some(f => f.path === job.inputFile)
      ? prev
      : [...prev, { path: job.inputFile, presetId, outputDir, pickedDir: outputDir, audioTrackIndex: job.audioTrackIndex, stream: streamOrigins[job.inputFile] }])
    removeJob(job.id)
  }

  const cancelJob = async (id: string) => {
    // The main process owns the partial: it deletes the `.tmp` when the
    // setting says so, or keeps it under a name that is free (never over
    // a finished file of the same name) and reports that name. Only then
    // is there something to offer to delete. Deleting the output's final
    // name from here was wrong once writes moved to `.tmp`: on a re-export
    // it hit the previous, complete file.
    const keptPartial = await window.api.cancelJob(id)
    setJobs(prev => prev.map(j => j.id === id ? { ...j, status: 'cancelled' } : j))
    jobEtas.delete(id)
    jobElapsed.delete(id)
    if (keptPartial) setDeleteDialog({ jobId: id, outputFile: keptPartial })
  }

  // Cancel all (CONV-17): one confirm, then every unfinished job at once.
  // No per-job partial prompts; the modal says what happens to partials.
  const cancelAllJobs = async () => {
    setCancelAllDialog(false)
    const targetIds = new Set(convertingJobs.filter(j => j.status !== 'replacing').map(j => j.id))
    await window.api.cancelAllJobs().catch(() => {})
    setJobs(prev => prev.map(j => targetIds.has(j.id) && !isTerminal(j) && j.status !== 'replacing' ? { ...j, status: 'cancelled' } : j))
    for (const id of targetIds) { jobEtas.delete(id); jobElapsed.delete(id) }
  }

  const pauseJob = async (id: string) => {
    await window.api.pauseJob(id)
    setJobs(prev => prev.map(j => j.id === id ? { ...j, status: 'paused' } : j))
  }

  const resumeJob = async (id: string) => {
    await window.api.resumeJob(id)
    setJobs(prev => prev.map(j => j.id === id ? { ...j, status: 'running' } : j))
  }

  // Ended jobs get their own Finished card below Converting (CONV-10). A
  // job has ended in a terminal state (done, error, cancelled); an archive
  // group is one unit and counts as ended only when every member has, so
  // a group with one finished and one encoding member stays whole in
  // Converting with the finished member checked off inside it.
  const isTerminal = (j: ConversionJob) => j.status === 'done' || j.status === 'error' || j.status === 'cancelled'
  const liveGroupIds = new Set(jobs.filter(j => j.groupId && !isTerminal(j)).map(j => j.groupId as string))
  const hasEnded = (j: ConversionJob) => j.groupId ? !liveGroupIds.has(j.groupId) : isTerminal(j)
  const convertingJobs = jobs.filter(j => !hasEnded(j))
  const finishedJobs = jobs.filter(hasEnded)

  // Cancel all asks about what is in the list now. When the last job ends
  // while the question is open (a short copy finishing, a cancel from its
  // row), there is nothing left to confirm, so the modal closes itself
  // instead of offering to cancel nothing.
  useEffect(() => {
    if (cancelAllDialog && !convertingJobs.some(j => j.status !== 'replacing')) setCancelAllDialog(false)
  }, [cancelAllDialog, convertingJobs])

  const clearFinished = () => {
    // Clears exactly what the Finished card shows: whole ended units. A
    // finished member of a still-running group stays put with its group.
    // (Transient states like 'downloading' and 'replacing' were once
    // cleared by an allow-list mistake, which made in-flight cloud
    // archives vanish mid-wait; the terminal-state test avoids that.)
    // A row whose larger archive output still waits for a decision
    // (CONV-15) stays, and so does the rest of its group, so a Clear all
    // never discards a file without saying so.
    const pendingGroups = new Set(finishedJobs.filter(j => j.keptOriginal && !j.keptOriginal.resolved).map(j => j.groupId ?? j.id))
    const clearable = finishedJobs.filter(j => !pendingGroups.has(j.groupId ?? j.id))
    const clearedIds = new Set(clearable.map(j => j.id))
    setJobs(prev => prev.filter(j => !clearedIds.has(j.id)))
    // Evict from the main process too, or getJobs re-hydrates them on reload.
    clearable.forEach(j => {
      jobEtas.delete(j.id)
      jobElapsed.delete(j.id)
      jobFinalElapsed.delete(j.id)
      window.api.removeJob(j.id).catch(() => {})
    })
  }

  /** Render a single job row — extracted so both the ungrouped queue and
   *  group-block bodies use the same markup. `indented=true` adds a left
   *  inset so grouped rows visually attach to the group header above. */
  const renderJobRow = (job: ConversionJob, indented: boolean) => {
    const isActive = job.status === 'running' || job.status === 'paused'
    const isDone = job.status === 'done'
    const isCancelled = job.status === 'cancelled'
    const isError = job.status === 'error'
    const isDownloading = job.status === 'downloading'
    const isReplacing = job.status === 'replacing'
    const isWorking = isActive || isDownloading || isReplacing
    const elapsed = jobElapsed.get(job.id) ?? 0
    const finalElapsed = jobFinalElapsed.get(job.id) ?? 0
    const eta = jobEtas.get(job.id) ?? null
    // CONV-15: estimated final size from the bytes written so far, held back
    // until 5 percent because a stream's opening minutes are not
    // representative; the final size and ratio once the job is done; and
    // the kept-original note with its countdown.
    // A clip export's source is the whole recording, of which the clip is a
    // few minutes, so its share of the source says nothing (it reads "0%")
    // and is left out (CONV-32).
    const sourceBytesForShare = job.isClipExport ? undefined : job.inputSize
    const sizeEstimate = (() => {
      if (!isActive || !job.outputBytes || !Number.isFinite(job.progress) || job.progress < 5) return null
      const est = job.outputBytes / (job.progress / 100)
      const ratio = sourceBytesForShare ? ` (${Math.round((est / sourceBytesForShare) * 100)}% of source)` : ''
      return `~${formatBytes(est)}${ratio}`
    })()
    const finalSizeText = isDone && job.outputSize && !job.keptOriginal
      ? `${formatBytes(job.outputSize)}${sourceBytesForShare ? ` (${Math.round((job.outputSize / sourceBytesForShare) * 100)}% of source)` : ''}`
      : null
    const kept = job.keptOriginal
    const keptText = kept ? (() => {
      const sizes = `${formatBytes(kept.outputBytes)} against ${formatBytes(kept.inputBytes)}`
      if (kept.resolved === 'replaced') return `Replaced with the larger file (${sizes}).`
      const lead = `Original kept: the archive would have been larger (${sizes}).`
      if (kept.resolved === 'expired') return `${lead} The larger file was discarded when its time ran out.`
      if (kept.resolved === 'discarded') return `${lead} The larger file was discarded.`
      return `${lead} The larger file is discarded ${formatRemaining(kept.expiresAt - nowTick)} unless you replace the original with it.`
    })() : null
    // The size beside the output name: the bytes written so far while the
    // encoder runs, the final size once done, nothing once a kept larger
    // file has been discarded (it no longer exists).
    const outputBytesNow = (isActive || isReplacing)
      ? job.outputBytes
      : isDone && !(kept?.resolved && kept.resolved !== 'replaced')
        ? job.outputSize
        : undefined
    // The progress figure, drawn under the status icon in its color. Guard:
    // ffmpeg's first progress events can carry NaN before a real timemark
    // lands, so a running row shows 0% instead of "NaN%".
    const percentText = isActive
      ? `${(Number.isFinite(job.progress) ? job.progress : 0).toFixed(1)}%`
      : isDone
        ? '100%'
        : (isCancelled || isError)
          ? `${job.progress.toFixed(1)}%`
          : null
    const outputDir = job.outputFile.replace(/[\\/][^\\/]+$/, '')
    const outputName = job.outputFile.split(/[\\/]/).pop()
    // The raw dir keeps whichever separators built it ("\" from main's
    // path.join, "/" from clip exports) — display normalizes to "/"
    // (displayPath); openInExplorer still gets the raw path.
    const outputDirText = displayPath(outputDir)
    // Stream link: prefer the explicit origin captured when the file was
    // sent from a stream (session state, nicest label), else DERIVE it
    // from the path — any input inside a stream folder gets the link.
    // Session-only origins were why the link appeared inconsistently:
    // archive jobs, clip exports, and jobs restored after a reload had no
    // entry. External files outside the library correctly get none.
    const streamOrigin = streamOrigins[job.inputFile] ?? deriveStreamOrigin(job.inputFile)
    // Label preference: the stream's rendered TITLE (from the titles map)
    // over whatever label the origin carried (usually the folder name).
    const streamOriginLabel = streamOrigin
      ? (streamTitles[streamOrigin.folderPath.replace(/\\/g, '/').toLowerCase()] ?? streamOrigin.label)
      : undefined

    return (
      <div key={job.id} className={`@container relative isolate overflow-hidden px-4 py-3 border-b border-line-soft last:border-0 flex items-stretch gap-3 ${indented ? 'pl-7' : ''}`}>
        {/* Progress paints as the row background — the app's accent tint,
            growing behind the content. */}
        <RowProgressFill percent={job.progress} status={job.status} tint="bg-accent-500/[calc(0.1*var(--wash))]" />
        {/* Thumbnail — pulled toward the left/top/bottom edges, keeps the
            gap to the right content. */}
        <div className="self-center shrink-0 -my-1 -ms-2">
          <VideoThumb path={job.inputFile} />
        </div>
        {/* Status column — between the thumbnail and the text stack so the
            state reads at a glance without hunting inside the filename row. */}
        <div className="relative self-center shrink-0 flex items-center justify-center w-6">
          <StatusIcon status={job.status} kept={job.keptOriginal} size={20} />
          {/* The progress figure under the icon, in the icon's color, placed
              absolutely so the icon stays centered exactly where it was
              (moved off the stats line 2026-10-26 to give that line room). */}
          {percentText && (
            <span className={`absolute top-full left-1/2 -translate-x-1/2 mt-1 text-xs leading-none tabular-nums whitespace-nowrap ${statusColorClass(job.status, job.keptOriginal)}`}>
              {percentText}
            </span>
          )}
        </div>
        {/* Left: all content */}
        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
          {/* Filenames row. In a narrow row (the History beside the page
              takes 288 of it) the preset's name drops to a line of its own
              under the names, so the names keep the room. */}
          <div className="flex flex-wrap @[700px]:flex-nowrap items-center gap-x-2 gap-y-1">
            {/* Each name carries its size in small text: the source's logical
                size, and the output as it grows or its final size once done. */}
            <div className="shrink-0 max-w-[30%] min-w-0 flex items-baseline gap-1.5">
              <div className="min-w-0"><TruncText text={job.inputFile.split(/[\\/]/).pop() ?? job.inputFile} className="font-mono text-sm text-secondary" /></div>
              {typeof job.inputSize === 'number' && (
                <span className="text-[11px] text-muted tabular-nums shrink-0">{formatBytes(job.inputSize)}</span>
              )}
            </div>
            <span className="text-sm text-secondary shrink-0">→</span>
            {/* Hide the temp-file name for replaceInput jobs — they're invisible
                to the user; show the input file's name instead so the row reads
                as "input → input (replaced in place)". */}
            <div className="flex-1 min-w-0 flex items-baseline gap-1.5">
              <div className="min-w-0"><TruncText text={(job.replaceInput ? job.inputFile.split(/[\\/]/).pop() : outputName) ?? ''} className="font-mono text-sm text-primary" /></div>
              {outputBytesNow != null && (
                <span className="text-[11px] text-muted tabular-nums shrink-0">{formatBytes(outputBytesNow)}</span>
              )}
            </div>
            <span className="text-xs text-secondary shrink-0 basis-full @[700px]:basis-auto">{job.preset.name}</span>
          </div>

          {/* Link back to the source stream (only for files sent from one). */}
          {streamOrigin && (
            <Tooltip content={`Open “${streamOriginLabel}” on the streams page`} side="top" triggerClassName="block w-fit max-w-full min-w-0">
              <button
                type="button"
                onClick={() => onNavigateToStream?.(streamOrigin.folderPath)}
                className="block max-w-full truncate text-[11px] text-accent-300/90 hover:text-accent-200 hover:underline transition-colors"
              >
                {streamOriginLabel}
              </button>
            </Tooltip>
          )}

          {isDownloading && (() => {
            // No Elapsed here — that clock measures the CONVERSION and
            // doesn't tick during the cloud download. Past the wait
            // threshold the row shows how long it has waited instead,
            // with the shared hint (APP-37): a request made while the
            // sync client is paused is held silently by the OS.
            const waited = job.downloadingSince ? Date.now() - job.downloadingSince : 0
            return (
              <div className="flex items-center gap-3 text-xs text-cloud-300 tabular-nums">
                {waited >= CLOUD_WAIT_HINT_MS
                  ? (
                    <Tooltip content={`Waiting on the cloud download for ${formatWait(waited)}. ${CLOUD_WAIT_HINT}`} side="top" triggerClassName="flex w-fit">
                      <span>Downloading from cloud… · {formatWait(waited)}</span>
                    </Tooltip>
                  )
                  : <span>Downloading from cloud…</span>}
              </div>
            )
          })()}

          {isReplacing && (
            <div className="flex items-center gap-3 text-xs text-accent-200 tabular-nums">
              <span>Replacing original…</span>
              {elapsed > 0 && <span className="text-secondary">Elapsed: {formatTimecode(elapsed / 1000)}</span>}
            </div>
          )}

          {/* One line in a wide row: the figures keep their order, the folder
              link stays on the same line, truncating first, and whatever
              still does not fit is clipped at the column's edge rather than
              run under the buttons (seen 2026-10-26 at about 800 px). In a
              narrow row the figures wrap, and the row grows with them. */}
          {isActive && (
            <div className="flex flex-wrap @[700px]:flex-nowrap items-center gap-x-3 gap-y-0.5 overflow-hidden text-xs text-secondary tabular-nums">
              {elapsed > 0 && <span className="whitespace-nowrap">Elapsed: {formatTimecode(elapsed / 1000)}</span>}
              <span className="whitespace-nowrap">
                {job.progress === 0
                  ? 'Starting…'
                  : `Remaining: ${eta !== null && eta > 0 ? formatTimecode(eta / 1000) : 'Estimating…'}`}
              </span>
              {/* The longest figure: in a narrow row it may break in two
                  rather than be cut at the column's edge. */}
              <Tooltip content="Estimated final size, from what the encoder has written so far; shown once 5 percent is done" side="top" triggerClassName="flex min-w-0">
                <span className="@[700px]:whitespace-nowrap cursor-default">Final size: {sizeEstimate ?? 'estimating…'}</span>
              </Tooltip>
              {!job.replaceInput && (
                <Tooltip content={`Open output folder: ${outputDirText}`} maxWidth="max-w-md" side="top" triggerClassName="min-w-0 @[700px]:ml-auto">
                  <button
                    onClick={() => window.api.openInExplorer(outputDir)}
                    className="block max-w-full text-secondary hover:text-label transition-colors truncate"
                  >
                    {outputDirText}
                  </button>
                </Tooltip>
              )}
            </div>
          )}

          {isDone && (
            <div className="flex flex-wrap @[700px]:flex-nowrap items-center gap-x-3 gap-y-0.5 overflow-hidden text-xs text-secondary tabular-nums">
              {finalElapsed > 0 && <span className="whitespace-nowrap">Elapsed: {formatTimecode(finalElapsed / 1000)}</span>}
              {finalSizeText && <span className="@[700px]:whitespace-nowrap">Final size: {finalSizeText}</span>}
              {!job.replaceInput && (
                <Tooltip content={`Open output folder: ${outputDirText}`} maxWidth="max-w-md" side="top" triggerClassName="min-w-0 @[700px]:ml-auto">
                  <button
                    onClick={() => window.api.openInExplorer(outputDir)}
                    className="block max-w-full text-secondary hover:text-label transition-colors truncate"
                  >
                    {outputDirText}
                  </button>
                </Tooltip>
              )}
            </div>
          )}

          {kept && (
            <div className="flex flex-col gap-1.5 text-xs">
              <span className={kept.resolved === 'replaced' ? 'text-secondary' : 'text-caution-300'}>{keptText}</span>
              {!kept.resolved && (
                <div className="flex items-center gap-1">
                  <Tooltip content="Delete the original recording and put the larger file in its place" side="top">
                    <button onClick={() => setReplaceDialog(job)} className={rowActionClass('red')}>Replace anyway</button>
                  </Tooltip>
                  <Tooltip content="Delete the larger file now and keep the original" side="top">
                    <button onClick={() => window.api.resolveKeptOutput(job.id, 'discard').catch(() => {})} className={rowActionClass('blue')}>Discard now</button>
                  </Tooltip>
                </div>
              )}
            </div>
          )}

          {isCancelled && (
            <div className="flex flex-wrap @[700px]:flex-nowrap items-center gap-x-3 gap-y-0.5 overflow-hidden text-xs text-secondary tabular-nums">
              <span className="whitespace-nowrap">Conversion cancelled</span>
              {/* A kept partial is a file in the output folder, so the folder
                  link stays; it goes only when the setting deletes partials
                  (and for archive swaps, whose temp is always removed). */}
              {!job.replaceInput && !autoDeletePartial && (
                <Tooltip content={`Open output folder: ${outputDirText}`} maxWidth="max-w-md" side="top" triggerClassName="min-w-0 @[700px]:ml-auto">
                  <button
                    onClick={() => window.api.openInExplorer(outputDir)}
                    className="block max-w-full text-secondary hover:text-label transition-colors truncate"
                  >
                    {outputDirText}
                  </button>
                </Tooltip>
              )}
            </div>
          )}

          {isError && (
            <div className="flex items-center gap-3 text-xs tabular-nums">
              <span className="text-danger-400 whitespace-pre-wrap">{job.error}</span>
            </div>
          )}
        </div>

        {/* Separator */}
        <div className="w-px self-stretch bg-line shrink-0" />
        {/* Right: action buttons — same scheme as the ready-files rows (neutral
            at rest, color on hover, label collapses to icon-only as it narrows). */}
        <div className="self-center flex flex-row items-center justify-center gap-1 shrink-0">
          {job.status === 'queued' && !job.autoStart && (
            <button onClick={() => window.api.startQueuedJob(job.id)} className={rowActionClass('green')}>
              <Play size={13} />
              <CollapsibleLabel expandClass="@[900px]:grid-cols-[1fr] @[900px]:ms-0" collapsedMarginStart="-ms-1.5">Start</CollapsibleLabel>
            </button>
          )}
          {job.status === 'queued' && job.autoStart && (
            <Tooltip content="Waiting for a free conversion slot (max simultaneous conversions in Settings). Starts automatically when one frees up." side="top">
              <span className="inline-flex shrink-0 min-w-max items-center gap-1.5 px-2 py-1.5 rounded-md text-[11px] text-secondary cursor-default">
                <Clock size={13} />
                <CollapsibleLabel expandClass="@[900px]:grid-cols-[1fr] @[900px]:ms-0" collapsedMarginStart="-ms-1.5">Waiting</CollapsibleLabel>
              </span>
            </Tooltip>
          )}
          {isActive && (
            <button
              onClick={() => job.status === 'paused' ? resumeJob(job.id) : pauseJob(job.id)}
              className={job.status === 'paused' ? rowActionClass('blue') : rowActionClass('yellow')}
            >
              {job.status === 'paused' ? <Play size={13} /> : <Pause size={13} />}
              <CollapsibleLabel expandClass="@[900px]:grid-cols-[1fr] @[900px]:ms-0" collapsedMarginStart="-ms-1.5">{job.status === 'paused' ? 'Resume' : 'Pause'}</CollapsibleLabel>
            </button>
          )}
          {isWorking && (
            <button onClick={() => cancelJob(job.id)} className={rowActionClass('red')}>
              <Ban size={13} />
              <CollapsibleLabel expandClass="@[900px]:grid-cols-[1fr] @[900px]:ms-0" collapsedMarginStart="-ms-1.5">Cancel</CollapsibleLabel>
            </button>
          )}
          {isCancelled && (
            <button onClick={() => requeueJob(job)} className={rowActionClass('blue')}>
              <RotateCcw size={13} />
              <CollapsibleLabel expandClass="@[900px]:grid-cols-[1fr] @[900px]:ms-0" collapsedMarginStart="-ms-1.5">Requeue</CollapsibleLabel>
            </button>
          )}
          {(isDone || isCancelled || isError || job.status === 'queued') && (() => {
            // A finished row is cleared from the list, a queued one removed
            // from the queue; neither touches a file. The button says so:
            // the list glyph and the gray tone, not the trash can and the
            // red that mean deletion elsewhere, and a tooltip that spells
            // it out (CONV-25).
            const queued = job.status === 'queued'
            const label = queued ? 'Remove' : 'Clear'
            const hint = queued
              ? 'Remove this job from the queue. Files on disk are not touched.'
              : 'Clear this job from the list. Files on disk are not touched.'
            return kept && !kept.resolved ? (
              // Removing the row would discard the larger file without saying
              // so; the decision comes first (CONV-15).
              <Tooltip content="Decide on the larger file first: Replace anyway or Discard now" side="top">
                <button disabled className={rowActionClass('gray')}>
                  <ListX size={13} />
                  <CollapsibleLabel expandClass="@[900px]:grid-cols-[1fr] @[900px]:ms-0" collapsedMarginStart="-ms-1.5">{label}</CollapsibleLabel>
                </button>
              </Tooltip>
            ) : (
              <Tooltip content={hint} side="top">
                <button onClick={() => removeJob(job.id)} className={rowActionClass('gray')}>
                  <ListX size={13} />
                  <CollapsibleLabel expandClass="@[900px]:grid-cols-[1fr] @[900px]:ms-0" collapsedMarginStart="-ms-1.5">{label}</CollapsibleLabel>
                </button>
              </Tooltip>
            )
          })()}
        </div>
      </div>
    )
  }

  return (
    <>
    <div className="flex h-full overflow-hidden">
    {/* Left column: the header and the lists. The History sidebar at the
        right spans the page's full height, as the other pages' sidebars do. */}
    <div className="flex flex-col flex-1 min-w-0 h-full overflow-hidden">
      {/* Header */}
      <div className="px-6 py-4 border-b border-line-soft flex items-center gap-3 shrink-0">
        <h1 className="text-lg font-semibold flex-1">Converter</h1>
        <Button variant="secondary" size="sm" icon={<SlidersHorizontal size={14} />} onClick={() => setPresetsModalOpen(true)}>
          Manage presets
        </Button>
      </div>

        <div className="flex-1 overflow-hidden pr-2"><div ref={pageScrollRef} className="h-full overflow-y-auto p-4 flex flex-col gap-4">
          <div className="bg-card border-line-soft card-shape overflow-hidden shrink-0">
              {/* A container, so that the header can tell a narrow card from
                  a wide one: the History beside the page takes 288 of it. */}
              <div className="@container border-b border-line-soft">
              <div className="flex items-center flex-wrap gap-x-3 gap-y-2 px-4 py-2">
                <span className="order-1 font-heading text-xs font-medium text-secondary whitespace-nowrap">{queuedFiles.length} file(s) ready</span>
                {/* Set all: left-aligned after the count so its dropdowns line
                    up over the rows' own. In a narrow card it takes a line of
                    its own under the count, and its dropdowns stack there
                    when even that line is too short for them. Start all is
                    at the right of the first line at every width: beside
                    the count in a narrow card, after the group in a wide
                    one, where the group takes the room between and wraps
                    inside it before it would push the button down. Under
                    760 both buttons show their icon alone. */}
                <div className="order-1 hidden @[640px]:block w-px h-4 bg-line shrink-0" />
                <div className="order-3 basis-full @[640px]:order-2 @[640px]:basis-0 @[640px]:flex-1 min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1.5">
                  <span className="text-[11px] text-muted whitespace-nowrap shrink-0">Set all</span>
                  <Tooltip content="Encode preset to apply to every file in the list" side="top">
                    <PresetSelect
                      value={setAllPreset?.id ?? ''}
                      onChange={setSetAllPresetId}
                      builtinPresets={builtinPresets}
                      importedPresets={importedPresets}
                    />
                  </Tooltip>
                  <Tooltip content="Output location to apply to every file in the list" side="top">
                    <OutputDirSelect
                      value={setAllOutputDir}
                      pickedDir={setAllPickedDir}
                      onChange={(dir, picked) => {
                        setSetAllOutputDir(dir)
                        if (picked) setSetAllPickedDir(dir)
                      }}
                    />
                  </Tooltip>
                  <Tooltip content="Apply this preset and output location to every file in the list. Each row can still be changed afterwards." side="top">
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<Check size={12} />}
                      collapsibleLabel="@[760px]:grid-cols-[1fr] @[760px]:ms-0"
                      onClick={applyToAll}
                      disabled={!setAllPreset || queuedFiles.length === 0}
                    >
                      Apply
                    </Button>
                  </Tooltip>
                </div>
                <Tooltip content="Queue every ready file for conversion" side="top" triggerClassName="order-2 ml-auto @[640px]:order-3 @[640px]:ml-0 flex">
                  <Button
                    variant="success"
                    size="sm"
                    icon={<Zap size={12} />}
                    collapsibleLabel="@[760px]:grid-cols-[1fr] @[760px]:ms-0"
                    onClick={startAll}
                    disabled={!defaultPreset || queuedFiles.length === 0}
                  >
                    Start all
                  </Button>
                </Tooltip>
              </div>
              </div>
              {queuedFiles.length === 0 && jobs.length === 0 && (
                <div className="px-4 py-6 text-center text-xs text-secondary">No files queued</div>
              )}
              {queuedFiles.map((file, index) => {
                const { path, outputDir, pickedDir, stream } = file
                const preset = presetForId(file.presetId)
                const sourceName = path.split(/[\\/]/).pop() ?? path
                const destName = preset ? getOutputPath(path, preset, outputDir, audioTrackOutputSuffix(preset, audioTracksByPath[path], file.audioTrackIndex, config.defaultAudioTrackNames, trackOverrideFor(path, file.audioTrackIndex ?? 0))).split(/[\\/]/).pop() ?? '' : ''
                return (
                  <div
                    key={path}
                    draggable={queuedFiles.length > 1}
                    onDragStart={e => readyReorder.onDragStart(e, index)}
                    onDragOver={e => readyReorder.onDragOver(e, index)}
                    onDrop={readyReorder.onDrop}
                    onDragEnd={readyReorder.onDragEnd}
                    className="@container relative flex items-stretch gap-3 px-4 py-2.5 border-b border-line-soft last:border-0"
                  >
                    {readyReorder.markers(index, queuedFiles.length)}
                    {queuedFiles.length > 1 && <DragHandle className="-ms-2" />}
                    {/* Thumbnail — pulled toward the left/top/bottom edges
                        (negative margins), but keeps the gap-3 to the right. */}
                    <div className="self-center shrink-0 -my-1 -ms-2">
                      <VideoThumb path={path} />
                    </div>
                    {/* Info column: filenames on top, controls below */}
                    <div className="flex-1 min-w-0 flex flex-col justify-center gap-1.5">
                      <div className="flex items-center gap-1.5 text-xs min-w-0">
                        <TruncText text={sourceName} className="text-secondary" />
                        {preset && (
                          <>
                            <span className="shrink-0 text-secondary">→</span>
                            <TruncText text={destName} className="text-label" />
                          </>
                        )}
                      </div>
                      {/* Link back to the source stream (only for files sent
                          from a stream). Opens its detail sidebar on the
                          streams page. */}
                      {stream && (
                        <Tooltip content={`Open “${stream.label}” on the streams page`} side="top" triggerClassName="block w-fit max-w-full min-w-0">
                          <button
                            type="button"
                            onClick={() => onNavigateToStream?.(stream.folderPath)}
                            className="block max-w-full truncate text-[11px] text-accent-300/90 hover:text-accent-200 hover:underline transition-colors"
                          >
                            {stream.label}
                          </button>
                        </Tooltip>
                      )}
                      {/* The dropdowns stack when the row has no room for them
                          side by side, and the row grows with them. */}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 min-w-0">
                        <PresetSelect
                          value={preset?.id ?? ''}
                          onChange={id => setFilePreset(path, id)}
                          builtinPresets={builtinPresets}
                          importedPresets={importedPresets}
                        />
                        <OutputDirSelect
                          value={outputDir}
                          pickedDir={pickedDir}
                          onChange={(dir, picked) => {
                            if (picked) setQueuedFiles(prev => prev.map(f => f.path === path ? { ...f, outputDir: dir, pickedDir: dir } : f))
                            else setFileOutputDir(path, dir)
                          }}
                        />
                        {/* Cloud file + Extract Audio: hydration in flight —
                            the track picker (and this row's Start) unlock
                            once the file lands. The disabled placeholder
                            dropdown shows WHERE the picker will appear. */}
                        {isAudioPreset(preset) && localByPath[path] === false && (
                          <>
                            {/* Dropdown first — it sits exactly where the real
                                track picker appears once the download lands. */}
                            <Tooltip content="The audio track list becomes available once the download finishes." side="top">
                              <Select size="dense" disabled aria-label="Audio track" wrapperClassName="min-w-0 max-w-[200px]">
                                <option>Audio track…</option>
                              </Select>
                            </Tooltip>
                            <span className="flex items-center gap-1.5 text-[11px] text-cloud-300 whitespace-nowrap min-w-0">
                              <Loader2 size={12} className="animate-spin shrink-0" /> Downloading from cloud…
                            </span>
                          </>
                        )}
                        {/* Audio-track picker — only for audio-extraction presets
                            on files with more than one audio track. */}
                        {isAudioPreset(preset) && (audioTracksByPath[path]?.length ?? 0) > 1 && (
                          <Select
                            size="dense"
                            value={String(file.audioTrackIndex ?? 0)}
                            onChange={e => setFileAudioTrack(path, Number(e.target.value))}
                            options={audioTracksByPath[path].map(t => ({ value: String(t.index), label: audioTrackLabel(t, config.defaultAudioTrackNames, trackOverrideFor(path, t.index)) }))}
                            aria-label="Audio track"
                            wrapperClassName="min-w-0 max-w-[200px]"
                          />
                        )}
                      </div>
                    </div>
                    {/* Separator */}
                    <div className="w-px self-stretch bg-line shrink-0" />
                    {/* Buttons column — match the sidebar-footer buttons: ghost
                        Button with a label that smoothly collapses to icon-only
                        as the row narrows. */}
                    <div className="shrink-0 self-center flex items-center gap-1">
                      <Tooltip
                        content="Waiting for the download to finish so an audio track can be picked."
                        open={isAudioPreset(preset) && localByPath[path] === false ? undefined : false}
                      >
                      <button
                        onClick={() => startOne(file)}
                        disabled={!preset || (isAudioPreset(preset) && localByPath[path] === false)}
                        className={rowActionClass('green')}
                      >
                        <Zap size={13} />
                        <CollapsibleLabel expandClass="@2xl:grid-cols-[1fr] @2xl:ms-0" collapsedMarginStart="-ms-1.5">Start</CollapsibleLabel>
                      </button>
                      </Tooltip>
                      {/* Takes the file out of the ready list, nothing more
                          (CONV-25): the list glyph, gray, and a tooltip. */}
                      <Tooltip content="Remove this file from the queue. The file itself is not touched." side="top">
                        <button onClick={() => removeFile(path)} className={rowActionClass('gray')}>
                          <ListX size={13} />
                          <CollapsibleLabel expandClass="@2xl:grid-cols-[1fr] @2xl:ms-0" collapsedMarginStart="-ms-1.5">Remove</CollapsibleLabel>
                        </button>
                      </Tooltip>
                    </div>
                  </div>
                )
              })}
              {/* When something's converting, hide the big drop zone below and
                  offer a slim "add more" zone as the last queue item instead. */}
              {jobs.length > 0 && (
                <FileDropZone
                  compact
                  onFiles={addFiles}
                  accept={VIDEO_EXTENSIONS}
                  label="Drop or click to add files"
                  className="m-2"
                />
              )}
          </div>

          {convertingJobs.length > 0 && (
            <div className="bg-card border-line-soft card-shape overflow-hidden shrink-0">
              <div className="flex items-center justify-between gap-2 px-4 py-2 border-b border-line-soft">
                <span className="font-heading text-xs font-medium text-secondary">Converting ({convertingJobs.length})</span>
                <div className="flex items-center gap-1">
                  {(() => {
                    // Both buttons can show at once (mixed running + paused),
                    // styled to match the per-row pause/resume actions.
                    // Downloading jobs are NOT pause targets — cloud
                    // hydration has no pause; cancel is its only control.
                    const anyRunning = jobs.some(j => j.status === 'running')
                    const anyPaused = jobs.some(j => j.status === 'paused')
                    return (
                      <>
                        {anyRunning && (
                          <Tooltip content="Pause every running conversion" side="top">
                            <button
                              onClick={async () => {
                                const targets = jobs.filter(j => j.status === 'running')
                                await Promise.all(targets.map(j => window.api.pauseJob(j.id).catch(() => {})))
                              }}
                              className={rowActionClass('yellow')}
                            >
                              <Pause size={13} />
                              Pause all
                            </button>
                          </Tooltip>
                        )}
                        {anyPaused && (
                          <Tooltip content="Resume every paused conversion" side="top">
                            <button
                              onClick={async () => {
                                const targets = jobs.filter(j => j.status === 'paused')
                                await Promise.all(targets.map(j => window.api.resumeJob(j.id).catch(() => {})))
                              }}
                              className={rowActionClass('blue')}
                            >
                              <Play size={13} />
                              Resume all
                            </button>
                          </Tooltip>
                        )}
                        <Tooltip content="Cancel every conversion in this list, running and queued (asks first)" side="top">
                          <button onClick={() => setCancelAllDialog(true)} className={rowActionClass('red')}>
                            <Ban size={13} />
                            Cancel all
                          </button>
                        </Tooltip>
                      </>
                    )
                  })()}
                </div>
              </div>
              {renderJobList(convertingJobs)}
            </div>
          )}

          {finishedJobs.length > 0 && (
            <div className="bg-card border-line-soft card-shape overflow-hidden shrink-0">
              <div className="flex items-center justify-between gap-2 px-4 py-2 border-b border-line-soft">
                <span className="font-heading text-xs font-medium text-secondary">
                  Finished ({finishedJobs.length})
                  {(() => {
                    const failed = finishedJobs.filter(j => j.status === 'error').length
                    const cancelled = finishedJobs.filter(j => j.status === 'cancelled').length
                    return (
                      <>
                        {failed > 0 && <span className="text-danger-400 font-normal tabular-nums"> · {failed} failed</span>}
                        {cancelled > 0 && <span className="font-normal tabular-nums"> · {cancelled} cancelled</span>}
                      </>
                    )
                  })()}
                </span>
                <Tooltip content="Remove every finished job from this list. Files on disk are not touched." side="top">
                  <Button variant="ghost" size="sm" onClick={clearFinished}>Clear all</Button>
                </Tooltip>
              </div>
              {renderJobList(finishedJobs)}
            </div>
          )}

          {jobs.length === 0 && (
            <>
              <FileDropZone
                onFiles={addFiles}
                accept={VIDEO_EXTENSIONS}
                label="Drop video files here to convert"
                className="min-h-[100px] shrink-0"
              />
              <p className="text-xs text-secondary px-1">You can also send videos here from the Streams page using the action buttons on each row.</p>
            </>
          )}
        </div></div>
    </div>

    {/* History (CONV-6): what was converted, archived, exported and combined,
        from the conversion log. It folds to a rail like the Streams page's
        sidebar, and the page remembers which way it was left. */}
    <CollapsibleSidebar
      label="History"
      collapsed={!!config.converterHistoryCollapsed}
      onToggle={() => { void updateConfig({ converterHistoryCollapsed: !config.converterHistoryCollapsed }) }}
      durationMs={anim.duration(200)}
    >
      <ConversionHistory
        streamTitleOf={key => streamTitlesByKey[key.replace(/\\/g, '/').toLowerCase()]}
        onOpenStream={onOpenStreamByKey}
      />
    </CollapsibleSidebar>
    </div>

    <Modal
      isOpen={!!deleteDialog}
      onClose={() => setDeleteDialog(null)}
      title="Delete partial file?"
      width="sm"
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-label">
          The conversion was cancelled. Do you want to delete the partial output file?
        </p>
        {deleteDialog && (
          <PathList items={[{ key: deleteDialog.outputFile, label: deleteDialog.outputFile.replace(/.*[\\/]/, ''), tooltip: deleteDialog.outputFile }]} />
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={() => setDeleteDialog(null)}>
            Keep file
          </Button>
          <Button
            variant="danger"
            size="sm"
            icon={<Trash2 size={13} />}
            onClick={() => {
              if (deleteDialog) window.api.deleteFile(deleteDialog.outputFile).catch(() => {})
              setDeleteDialog(null)
            }}
          >
            Delete file
          </Button>
        </div>
      </div>
    </Modal>

    <Modal
      isOpen={!!replaceDialog}
      onClose={() => setReplaceDialog(null)}
      title="Replace the original?"
      width="sm"
    >
      {replaceDialog && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-label">
            The archive is larger than the original ({formatBytes(replaceDialog.keptOriginal?.outputBytes ?? 0)} against {formatBytes(replaceDialog.keptOriginal?.inputBytes ?? 0)}). Replacing deletes the original recording, and that cannot be undone.
          </p>
          <PathList items={[{ key: replaceDialog.inputFile, label: replaceDialog.inputFile.replace(/.*[\\/]/, ''), tooltip: replaceDialog.inputFile }]} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setReplaceDialog(null)}>Keep the original</Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                window.api.resolveKeptOutput(replaceDialog.id, 'replace').catch(() => {})
                setReplaceDialog(null)
              }}
            >
              Replace anyway
            </Button>
          </div>
        </div>
      )}
    </Modal>

    <Modal
      isOpen={cancelAllDialog}
      onClose={() => setCancelAllDialog(false)}
      title="Cancel all conversions?"
      width="sm"
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-label">
          {(() => {
            // One line: what stops. What happens to partial files follows
            // the setting the user already chose, as it does for a single
            // Cancel, so it is not repeated here.
            const working = convertingJobs.filter(j => j.status === 'running' || j.status === 'paused' || j.status === 'downloading').length
            const queued = convertingJobs.filter(j => j.status === 'queued').length
            return working > 0 && queued > 0
              ? `Stops ${working} in progress and cancels ${queued} queued.`
              : working > 0 ? `Stops ${working} in progress.` : `Cancels ${queued} queued.`
          })()}
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={() => setCancelAllDialog(false)}>
            Keep converting
          </Button>
          <Button variant="danger" size="sm" onClick={cancelAllJobs}>
            Cancel all
          </Button>
        </div>
      </div>
    </Modal>

    {/* Presets management — list + inline create/edit form + import + the
        default / archive-default / recommended markers. Replaces the old
        left sidebar. */}
    <PresetsModal
      isOpen={presetsModalOpen}
      onClose={() => setPresetsModalOpen(false)}
      builtinPresets={builtinPresets}
      importedPresets={importedPresets}
      recommendedId={recommendedArchiveId}
      onSavePreset={savePreset}
      onDeletePreset={deleteImported}
      onImport={importPreset}
      importing={importing}
      importError={importError}
    />
    </>
  )

  /** Render a job list for one card. Group rows are emitted at the position
   *  of their first member; subsequent members are skipped (the group block
   *  renders all members itself). Ungrouped jobs render as plain rows. The
   *  list always holds whole groups (see hasEnded), so member lookups stay
   *  within it. */
  function renderJobList(list: ConversionJob[]): React.ReactNode {
    const seenGroups = new Set<string>()
    const items: React.ReactNode[] = []
    for (const job of list) {
      if (job.groupId) {
        if (seenGroups.has(job.groupId)) continue
        seenGroups.add(job.groupId)
        const groupJobs = list.filter(j => j.groupId === job.groupId)
        const total = groupJobs.length
        const keptN = groupJobs.filter(j => j.status === 'done' && j.keptOriginal && j.keptOriginal.resolved !== 'replaced').length
        const doneN = groupJobs.filter(j => j.status === 'done').length - keptN
        const errN = groupJobs.filter(j => j.status === 'error').length
        const cancelledN = groupJobs.filter(j => j.status === 'cancelled').length
        const finishedN = doneN + keptN + errN + cancelledN
        const aggregatePct = (groupJobs.reduce((sum, j) =>
          sum + (j.status === 'done' ? 100 : (j.status === 'cancelled' || j.status === 'error') ? 0 : (j.progress ?? 0)), 0) / total)
        const groupActive = groupJobs.some(j =>
          j.status === 'queued' || j.status === 'downloading' || j.status === 'running' ||
          j.status === 'replacing' || j.status === 'paused')
        const groupSummary =
          finishedN === total
            ? `${doneN}/${total} complete${keptN > 0 ? `, ${keptN} original kept` : ''}${errN > 0 ? `, ${errN} failed` : ''}${cancelledN > 0 ? `, ${cancelledN} cancelled` : ''}`
            : `${finishedN}/${total} done`
        items.push(
          <div key={`g:${job.groupId}`} className="border-b border-line-soft last:border-0">
            <div className="relative isolate overflow-hidden flex items-center gap-2 px-4 py-2 bg-success-500/5 border-l-2 border-success-500/40">
              {/* Aggregate progress as the header background — a
                  stronger green fill over the resting green tint.
                  Gone once the group settles, like the job rows. */}
              {groupActive && (
                <div
                  aria-hidden
                  className="absolute inset-y-0 left-0 -z-10 pointer-events-none transition-[width] duration-300 bg-success-500/[calc(0.15*var(--wash))]"
                  style={{ width: `${aggregatePct}%` }}
                />
              )}
              <Archive size={13} className="text-success-400 shrink-0" />
              <span className="text-xs font-semibold text-primary shrink-0">{job.groupLabel ?? 'Group'}</span>
              <span className="text-[11px] text-secondary shrink-0 tabular-nums">· {groupSummary}</span>
              <div className="flex-1" />
              {groupActive && (
                <Tooltip content="Cancel all jobs in this group">
                  <button
                    onClick={() => window.api.cancelJobGroup(job.groupId!)}
                    className="p-1 text-secondary hover:text-danger-400 transition-colors shrink-0"
                  >
                    <Ban size={13} />
                  </button>
                </Tooltip>
              )}
            </div>
            <div className="border-l-2 border-success-500/20">
              {groupJobs.map(gj => renderJobRow(gj, true))}
            </div>
          </div>
        )
      } else {
        items.push(renderJobRow(job, false))
      }
    }
    return items
  }
}
