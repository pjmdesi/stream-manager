import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Zap, Play, Trash2, Bookmark, File as FileIcon, FileImage, Image as ImageIcon, Film, Scissors, Smartphone, Cloud, CloudCheck, CloudDownload, FolderOpen, Loader2, Maximize2, Archive, CheckCheck, Square, ListChecks, X, Combine, ChevronDown, ChevronRight, Upload, AlertTriangle } from 'lucide-react'
import { VideoThumb, CHECKER, releaseThumbDecodes } from '../ui/VideoThumb'
import { CollapsibleLabel } from '../ui/CollapsibleLabel'
import { ThumbImage } from './ThumbImage'
import { Tooltip } from '../ui/Tooltip'
import { toggleClass, ToggleCheck } from '../ui/TogglePill'
import { TruncatedText } from '../ui/TruncatedText'
import { FileDropZone } from '../ui/FileDropZone'
import { rowActionClass } from '../ui/rowAction'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { CheckMark } from '../ui/Checkbox'
import { PathList } from '../ui/PathList'
import { RecycleBinNote } from '../ui/RecycleBinNote'
import { useCloudOps } from '../../context/CloudOpsContext'
import { useInUse } from '../../hooks/useInUse'
import { formatBytes } from '../../lib/formatBytes'
import { useAnimationConfig } from '../../hooks/useAnimationConfig'
import { getCachedHydration, rememberHydration, rememberHydrationOne, stalePaths, subscribeHydration } from '../../lib/hydrationCache'
import { videoMapKey } from '../../lib/videoMapKey'
import { formatTimecode } from '../../lib/formatTimecode'
import type { ClipDraft, StreamFolder, VideoEntry, VideoInfo } from '../../types'
import type { LooseKind } from '../../../../shared/videoKind'

function extOf(name: string): string {
  const e = name.includes('.') ? name.split('.').pop() ?? '' : ''
  return e.toUpperCase()
}

/** Variant ordinal from an SM-created thumbnail name (…_sm-thumbnail.png → 1,
 *  …_sm-thumbnail-3.png → 3); null if it isn't an SM thumbnail (not editable). */
export function parseSmThumbnailOrdinal(path: string): number | null {
  const m = path.match(/[_-]sm-thumbnail(?:-(\d+))?\.[a-z0-9]+$/i)
  if (!m) return null
  return m[1] ? parseInt(m[1], 10) : 1
}

const CARD = 'group/file relative flex gap-3 p-2 card-shape bg-fill-soft border-line-soft hover-layer transition-colors'
const ACTION_ROW = 'mt-auto flex items-center justify-end gap-0.5 opacity-0 group-hover/file:opacity-100 transition-opacity'
const TYPE_ICON = 'shrink-0 relative -top-0.5'
const META_LINE = 'text-[11px] text-secondary mt-0.5 flex items-center gap-1 min-w-0'
const META_SECONDARY = 'text-[11px] text-muted truncate'
// A tag "wraps" its thumbnail: a colored ring around the frame plus a label
// tray that pops out of the bottom edge. (Class strings are full literals so
// Tailwind's JIT picks them up — don't build them dynamically.)
// File-class tag palette: the VIDEO class is the warm family — red
// (Recording), pink (Clip), violet (Short), orange (Combined) — while
// IMAGES are cool: teal (selected thumbnail) + neutral gray (alternates).
// A plain video, one that is no recording and that the app did not make,
// has the neutral gray too, and keeps quiet (STR-63).
// Blue is deliberately unassigned (reserved for a future marker). Shorts
// use Tailwind's real `violet-*`, NOT the app's `accent-*` tokens — those
// are remapped to the slate accent and would collide with selection rings.
type TagColor = 'red' | 'pink' | 'violet' | 'orange' | 'teal' | 'blue' | 'neutral'
// 1px border in the tag color: top + sides on the thumbnail, sides + bottom on
// the tray, so together they form one outline around the grouped pair.
const TAG_BORDER_STATIC: Record<TagColor, string> = {
  red: 'border-tag-red-400/70',
  pink: 'border-tag-pink-400/70',
  violet: 'border-tag-purple-400/70',
  orange: 'border-tag-orange-400/70',
  teal: 'border-tag-teal-400/70',
  blue: 'border-tag-blue-400/70',
  neutral: 'border-strong/40',
}
const TAG_BORDER_HOVER: Record<TagColor, string> = {
  red: 'border-transparent group-hover/file:border-tag-red-400/70',
  pink: 'border-transparent group-hover/file:border-tag-pink-400/70',
  violet: 'border-transparent group-hover/file:border-tag-purple-400/70',
  orange: 'border-transparent group-hover/file:border-tag-orange-400/70',
  teal: 'border-transparent group-hover/file:border-tag-teal-400/70',
  blue: 'border-transparent group-hover/file:border-tag-blue-400/70',
  neutral: 'border-transparent group-hover/file:border-strong/40',
}
const TAG_TRAY_BG: Record<TagColor, string> = {
  red: 'bg-tag-red-500/20 text-tag-red-100',
  pink: 'bg-tag-pink-500/20 text-tag-pink-100',
  violet: 'bg-tag-purple-500/20 text-tag-purple-100',
  orange: 'bg-tag-orange-500/20 text-tag-orange-100',
  teal: 'bg-tag-teal-500/20 text-tag-teal-100',
  blue: 'bg-tag-blue-500/20 text-tag-blue-100',
  neutral: 'bg-card text-primary',
}
const TRAY_CLS = 'flex w-full items-center justify-center gap-1 px-1.5 rounded-b-md border border-t-0 font-tag text-[9px] uppercase tracking-wide leading-[15px] whitespace-nowrap'

// ── The kinds of files and their filters (STR-75) ───────────────────────────
// The six kinds the grid tells apart, in the order of their filter buttons.
// A video is a recording, a clip, a short or a combined video; an image is a
// thumbnail (one the app made, or the one the stream shows). Everything else
// is "other": a plain video, an image that is no thumbnail, and whatever kind
// of file the grid learns to show later, with no new color to find for it.
const FILE_KINDS = ['recording', 'clip', 'short', 'combined', 'thumbnail', 'other'] as const
type FileKind = typeof FILE_KINDS[number]
/** `noun` is for a tooltip ("Hide clips"), `one` and `many` for a count
 *  ("1 clip", "2 combined"), and `edge` the outline of the kind's filter
 *  button in its tag color, the one the files' cards are outlined in
 *  (TAG_BORDER_STATIC above). `edge` colors the button's border whether the
 *  filter is on or off, and the line of a button look that draws one
 *  (`--btn-line`, index.css). "Other" has no tag color and keeps the plain
 *  outline of a toggle. A small dot in the color was tried first and was
 *  too hard to tell apart across the row (2026-12-28).
 *  `Icon` is what tells the kinds apart without color, which is all there
 *  is to go by for some eyes and some screens once the names have folded.
 *  They are the icons of the files' cards, but for shorts: a card gives a
 *  short the scissors of a clip, and two buttons cannot share an icon, so
 *  the short's button has a phone, the screen a short is made for. */
const KIND_INFO: Record<FileKind, { label: string; noun: string; one: string; many: string; edge: string; Icon: typeof Film }> = {
  recording: { label: 'Recordings', noun: 'recordings', one: 'recording', many: 'recordings', edge: '!border-tag-red-400 [--btn-line:var(--c-tag-red-400)] [--btn-line-a:1]', Icon: Film },
  clip: { label: 'Clips', noun: 'clips', one: 'clip', many: 'clips', edge: '!border-tag-pink-400 [--btn-line:var(--c-tag-pink-400)] [--btn-line-a:1]', Icon: Scissors },
  short: { label: 'Shorts', noun: 'shorts', one: 'short', many: 'shorts', edge: '!border-tag-purple-400 [--btn-line:var(--c-tag-purple-400)] [--btn-line-a:1]', Icon: Smartphone },
  // "combined" reads as its own plural ("2 combined").
  combined: { label: 'Combined', noun: 'combined videos', one: 'combined', many: 'combined', edge: '!border-tag-orange-400 [--btn-line:var(--c-tag-orange-400)] [--btn-line-a:1]', Icon: Combine },
  thumbnail: { label: 'Thumbnails', noun: 'thumbnails', one: 'thumbnail', many: 'thumbnails', edge: '!border-tag-teal-400 [--btn-line:var(--c-tag-teal-400)] [--btn-line-a:1]', Icon: ImageIcon },
  other: { label: 'Other files', noun: 'other files', one: 'other file', many: 'other files', edge: '', Icon: FileIcon },
}

// Which kinds the filters hide. Kept outside the component, so the choice
// holds from one stream to the next whatever the grid does in between (it
// unmounts on a stream that has nothing to show), and the stream sidebar
// puts every kind back when it closes: a filter left on from an earlier
// visit would hide files with nothing on screen to explain it. Not stored.
let hiddenKinds: ReadonlySet<FileKind> = new Set()
const kindListeners = new Set<() => void>()
const subscribeKinds = (listener: () => void): (() => void) => {
  kindListeners.add(listener)
  return () => { kindListeners.delete(listener) }
}
const getHiddenKinds = (): ReadonlySet<FileKind> => hiddenKinds
function setHiddenKinds(next: ReadonlySet<FileKind>): void {
  hiddenKinds = next
  for (const listener of kindListeners) listener()
}
/** Shows every kind of file again. The stream sidebar calls it on closing. */
export function resetFileKindFilters(): void {
  if (hiddenKinds.size > 0) setHiddenKinds(new Set())
}

// Files-grid collapse chevron — the ROW-HEIGHT ANCHOR. Exact FilterToggle
// box recipe (py-1 + 1px border + text-[11px] line metrics via the ZWSP
// child below) so the header row keeps the same height whether the filter
// buttons render or not, expanded or collapsed — nothing below ever shifts.
const COLLAPSE_BTN = 'inline-flex items-center px-1.5 py-1 btn-shape border border-transparent text-[11px] text-secondary hover:text-primary hover-layer transition-colors'
// Zero-width space: gives the icon-only button a real text line box, so its
// content height matches the text-bearing FilterToggles exactly.
const ZWSP = <span className="w-0 overflow-hidden select-none">&#8203;</span>

/** Hydration indicator at the end of the metadata line (only when cloud sync is
 *  active). Mirrors the video-counter tooltip: CloudCheck = on disk, Cloud =
 *  offloaded. */
function CloudStatus({ isLocal, active, busy }: { isLocal: boolean | undefined; active: boolean; busy: boolean }) {
  if (!active) return null
  if (busy || isLocal === undefined) {
    return (
      <Tooltip content={busy ? 'Syncing…' : 'Checking…'} side="top">
        <Loader2 size={11} className="shrink-0 text-secondary animate-spin" />
      </Tooltip>
    )
  }
  return (
    <Tooltip content={isLocal ? 'Available on this device' : 'Offloaded to the cloud'} side="top">
      {isLocal
        ? <CloudCheck size={11} className="shrink-0 text-secondary" />
        : <Cloud size={11} className="shrink-0 text-muted" />}
    </Tooltip>
  )
}

/** Dynamic offload / pin-local action — mirrors the sidebar-footer buttons but
 *  toggles by the file's current hydration state. Icon-only; tooltip names the
 *  action. Hidden when cloud sync isn't active. */
function CloudAction({ isLocal, active, busy, onOffload, onPin, offloadBlockReason }: { isLocal: boolean | undefined; active: boolean; busy: boolean; onOffload: () => void; onPin: () => void; offloadBlockReason?: string | null }) {
  if (!active) return null
  if (busy || isLocal === undefined) {
    return (
      <Tooltip content={busy ? 'Syncing…' : 'Checking…'} side="top">
        <button disabled className={rowActionClass('gray', 'sm')}>
          <Loader2 size={12} className="animate-spin" />
        </button>
      </Tooltip>
    )
  }
  return isLocal
    ? offloadBlockReason
      ? (
        <Tooltip content={`Can't offload: ${offloadBlockReason}`} side="top">
          <button disabled className={rowActionClass('gray', 'sm')}><Cloud size={12} /></button>
        </Tooltip>
      )
      : (
      <Tooltip content="Offload to cloud" side="top">
        <button onClick={onOffload} className={rowActionClass('pink', 'sm')}><Cloud size={12} /></button>
      </Tooltip>
    )
    : (
      <Tooltip content="Pin local" side="top">
        <button onClick={onPin} className={rowActionClass('cyan', 'sm')}><CloudDownload size={12} /></button>
      </Tooltip>
    )
}

interface TagSpec {
  color: TagColor
  label: string
  icon?: React.ReactNode
  /** Ring + tray only appear on card hover (used by the "set thumbnail" affordance). */
  hoverOnly?: boolean
  tooltip?: React.ReactNode
  /** Makes the tray a button (set-as-thumbnail, or the switch between a
   *  recording and a plain video). */
  onClick?: () => void
}

/** Wraps a thumbnail with a colored border that continues into a label tray
 *  below it, grouping the two. `tag === null` renders the thumbnail bare. The
 *  thumbnail itself must be square along its bottom edge where the tray joins
 *  (the caller passes the appropriate rounding). */
function TaggedThumb({ thumb, tag, suppressHover }: { thumb: React.ReactNode; tag: TagSpec | null; suppressHover?: boolean }) {
  if (!tag) return <>{thumb}</>
  // A hover-only tag always reserves its border + tray in layout and reveals
  // them on hover. `suppressHover` (select mode) keeps that reserved layout but
  // never reveals them, so cards don't resize when toggling select mode.
  const reveal = tag.hoverOnly && !suppressHover
  const bc = !tag.hoverOnly
    ? TAG_BORDER_STATIC[tag.color]
    : reveal ? TAG_BORDER_HOVER[tag.color] : 'border-transparent'
  const vis = tag.hoverOnly ? (reveal ? 'opacity-0 group-hover/file:opacity-100 transition-opacity' : 'opacity-0') : ''
  const inner = <>{tag.icon}{tag.label}</>
  const trayCls = `${TRAY_CLS} ${bc} ${TAG_TRAY_BG[tag.color]} ${vis}`
  const trayEl = tag.onClick
    ? <button type="button" onClick={tag.onClick} className={trayCls}>{inner}</button>
    : <div className={trayCls}>{inner}</div>
  const tray = tag.tooltip
    ? <Tooltip content={tag.tooltip} side="bottom" maxWidth="max-w-[240px]" triggerClassName="block">{trayEl}</Tooltip>
    : trayEl
  return (
    <div className="w-fit">
      <div className={`rounded-t-md border border-b-0 ${bc}`}>{thumb}</div>
      {tray}
    </div>
  )
}

/** Selection checkbox overlay — top-left of a card. Only rendered while select
 *  mode is on; shows the file's selected state. Shift-click extends a range. */
function SelectBox({ checked, onToggle }: { checked: boolean; onToggle: (shiftKey: boolean) => void }) {
  return (
    <Tooltip content="Select (Shift-click for a range)" triggerClassName="absolute bottom-1 right-1 z-10">
    <button
      type="button"
      onMouseDown={e => e.stopPropagation()}
      onClick={e => { e.stopPropagation(); onToggle(e.shiftKey) }}
      className="flex"
    >
      <CheckMark checked={checked} className={checked ? '' : 'bg-field-soft'} />
    </button>
    </Tooltip>
  )
}

/** Full-card target for select mode — sits above the card's own interactions
 *  (lightbox / action buttons) so the whole card acts as a select target, like
 *  the stream rows: mousedown starts a drag-select, mouseenter extends it, a
 *  plain click toggles (range with Shift). */
function SelectOverlay({ onDragStart, onDragEnter, onClick }: {
  onDragStart: () => void
  onDragEnter: () => void
  onClick: (shiftKey: boolean) => void
}) {
  return (
    <div
      className="absolute inset-0 z-[5] cursor-pointer select-none"
      // Left button only — arming the drag machinery on right/middle
      // clicks left isDragging latched through context menus, and later
      // mouseenters silently rewrote the selection as phantom ranges.
      onMouseDown={e => { if (e.button !== 0) return; e.preventDefault(); onDragStart() }}
      onMouseEnter={onDragEnter}
      onClick={e => onClick(e.shiftKey)}
    />
  )
}

/** Draft display name: user-chosen, else "Clip N" derived from the stable
 *  "{sourceFilename}-clip-{N}" id (same default the player's panel shows). */
function draftLabel(d: ClipDraft): string {
  if (d.name?.trim()) return d.name.trim()
  const m = d.id.match(/-clip-(\d+)$/)
  return m ? `Clip ${m[1]}` : 'Clip'
}

function timeAgo(ms: number): string {
  const s = Math.max(0, Date.now() - ms) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

function VideoCard({ path, entry, probed, isLocal, cloudSyncActive, busy, archived, converted, selectMode, selected, highlighted, onSelectToggle, onDragStart, onDragEnter, onSetKind, onSendToPlayer, onSendToConverter, onOffload, onPin, onDeleteRequest, blockReason, drafts, onModifierSelect }: {
  path: string
  entry: VideoEntry | undefined
  /** Fresh ffprobe result after a hydration — fills what the placeholder lacked. */
  probed: VideoInfo | undefined
  /** undefined = hydration status not yet determined (shows a spinner). */
  isLocal: boolean | undefined
  cloudSyncActive: boolean
  busy: boolean
  /** SM stamped the archived (encoded_by) tag on the file. */
  archived: boolean
  /** The file carries one of the converter's marks: a conversion, clip,
   *  short, combine or archive stamp (STR-40). */
  converted: boolean
  selectMode: boolean
  selected: boolean
  /** Transient focus ring (streams-list tooltip row click). */
  highlighted?: boolean
  onSelectToggle: (shiftKey: boolean) => void
  onDragStart: () => void
  onDragEnter: () => void
  /** The tag of a recording or a plain video was clicked: it becomes the
   *  other kind, by hand (STR-63). */
  onSetKind: (path: string, kind: LooseKind) => void
  onSendToPlayer: (path: string) => void
  onSendToConverter: (path: string) => void
  onOffload: (path: string) => void
  onPin: (path: string) => void
  /** The trash button was clicked. The grid asks for confirmation and does
   *  the trashing itself (STR-37): one click used to delete on the spot, and
   *  a misclick on an offloaded file was painful to undo. */
  onDeleteRequest: () => void
  /** Why this file can't be deleted right now (converter / open elsewhere), or
   *  null when it's deletable. */
  blockReason: string | null
  /** Unexported clip drafts whose source is this video (newest first). */
  drafts?: ClipDraft[]
  /** Shift/Ctrl-click outside select mode: enter select mode with this file. */
  onModifierSelect: () => void
}) {
  const name = path.split(/[\\/]/).pop() ?? path
  const isShort = entry?.category === 'short'
  const isClip = !isShort && (entry?.category === 'clip' || !!entry?.clipOf)
  // Combine outputs — classified by the provenance stamp the combine run
  // writes into the file's comment tag (they'd otherwise read as
  // recordings via the size/aspect heuristic).
  const isCombined = !isShort && !isClip && entry?.category === 'combined'
  // 'full' is what the stream row's video counter counts — the keystone
  // recording file(s) of the stream item.
  const isRecording = !isShort && !isClip && !isCombined && entry?.category === 'full'
  // A video the app did not make and that is no recording (STR-63). It is
  // left out of the row's counter and of Archive.
  const isVideo = !isShort && !isClip && !isCombined && entry?.category === 'video'
  // Prefer the scanned entry, fall back to a fresh probe (offloaded files had
  // no duration/resolution/codec until they were hydrated).
  const width = entry?.width ?? probed?.width
  const height = entry?.height ?? probed?.height
  const duration = entry?.duration ?? probed?.duration
  const fps = entry?.fps ?? probed?.fps
  const codec = entry?.codec ?? probed?.videoCodec
  const res = width && height ? `${width}×${height}` : null
  const timecode = duration != null ? formatTimecode(duration) : null
  const primary = [res, timecode].filter(Boolean).join('  ·  ')
  const encoding = [codec?.toUpperCase(), fps ? `${Math.round(fps)}fps` : null].filter(Boolean).join(' ')
  const secondary = [entry?.size != null ? formatBytes(entry.size) : null, encoding || null, extOf(name) || null].filter(Boolean).join('  ·  ')

  return (
    <div
      data-fp={path}
      className={`${CARD} ${selectMode && selected ? 'ring-1 ring-accent-500/60 bg-accent-500/5' : ''} ${highlighted ? 'ring-2 ring-accent-400/80' : ''}`}
      onClick={selectMode ? undefined : (e) => {
        // Shift/Ctrl-click = quick entry into select mode with this file.
        // Buttons keep their own actions (their clicks bubble here).
        if (!(e.shiftKey || e.ctrlKey || e.metaKey)) return
        if ((e.target as HTMLElement).closest('button')) return
        onModifierSelect()
      }}
    >
      {selectMode && (<><SelectOverlay onDragStart={onDragStart} onDragEnter={onDragEnter} onClick={onSelectToggle} /><SelectBox checked={selected} onToggle={onSelectToggle} /></>)}
      <div className="shrink-0">
        <TaggedThumb
          thumb={<VideoThumb path={path} width={104} height={58} checker rounded={isShort || isClip || isCombined || isRecording || isVideo ? 'rounded-t-md' : 'rounded-md'} />}
          tag={(() => {
            // The archived marker lives in the tag tray for every kind of
            // video (same layout as the thumbnail tag's bookmark), never
            // next to the filename: one place, one meaning. A file the
            // converter wrote (a conversion, clip export or combine)
            // carries the converter's bolt in the same slot, in the tray's
            // own text color (STR-40); an archive implies it and keeps the
            // archive icon alone. strokeWidth 3: at 9px the default 2px
            // stroke rasterizes into sub-pixel smudge and the glyph stops
            // reading as a box.
            const markTag = archived
              ? { icon: <Archive size={9} strokeWidth={3} className="text-success-400" />, tooltip: 'Archived by Stream Manager' }
              : converted
                ? { icon: <Zap size={9} strokeWidth={3} />, tooltip: 'Converted by Stream Manager' }
                : {}
            // The tag of a recording or of a plain video is also the switch
            // between the two, for a wrong guess of the rule
            // (src/shared/videoKind.ts). Its tooltip says what the click
            // does, after the mark's own line, and for a plain video whose
            // file was never read, that its kind is a guess.
            const flip = (to: LooseKind): Pick<TagSpec, 'onClick' | 'tooltip'> => ({
              onClick: () => onSetKind(path, to),
              tooltip: (
                <span className="block">
                  {markTag.tooltip && <span className="block">{markTag.tooltip}</span>}
                  {to === 'full' && entry?.kindFrom === 'guess' && <span className="block">Guessed from the file name. The file is offloaded, so its contents were not checked.</span>}
                  <span className="block">{to === 'full' ? 'Click to mark as a recording.' : 'Click to mark as a video.'}</span>
                </span>
              ),
            })
            return isShort ? { color: 'violet' as const, label: 'Short', ...markTag }
              : isClip ? { color: 'pink' as const, label: 'Clip', ...markTag }
              : isCombined ? { color: 'orange' as const, label: 'Combined', ...markTag }
              : isRecording ? { color: 'red' as const, label: 'Recording', ...markTag, ...flip('video') }
              : isVideo ? { color: 'neutral' as const, label: 'Video', ...markTag, ...flip('full') }
              : null
          })()}
        />
      </div>
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="flex items-center gap-1.5 min-w-0">
          <TruncatedText text={name} className="text-xs text-primary truncate" />
        </div>
        <div className={META_LINE}>
          {isShort || isClip ? <Scissors size={11} className={TYPE_ICON} /> : isCombined ? <Combine size={11} className={TYPE_ICON} /> : <Film size={11} className={TYPE_ICON} />}
          <span className="flex-1 truncate min-w-0">{primary || '—'}</span>
          {drafts && drafts.length > 0 && (
            <Tooltip
              side="top"
              content={
                <div className="flex flex-col gap-0.5">
                  <span className="font-medium text-primary">
                    Unexported clip draft{drafts.length !== 1 ? 's' : ''} — click to open in player
                  </span>
                  {drafts.map(d => (
                    <span key={d.id} className="text-label">{draftLabel(d)} · {timeAgo(d.updatedAt)}</span>
                  ))}
                </div>
              }
            >
              <button
                onClick={() => onSendToPlayer(path)}
                className="shrink-0 inline-flex items-center gap-0.5 chip-shape chip-badge [--chip-py:1px] text-[10px] text-tag-pink-300 border-tag-pink-300/40 hover-layer hover-tone-tag-pink transition-colors"
              >
                <Scissors size={9} /> {drafts.length}
              </button>
            </Tooltip>
          )}
          <CloudStatus isLocal={isLocal} active={cloudSyncActive} busy={busy} />
        </div>
        {secondary && <p className={META_SECONDARY}>{secondary}</p>}
        <div className={`${ACTION_ROW}${selectMode ? ' invisible' : ''}`}>
          <Tooltip content="Send to player" side="top">
            <button onClick={() => onSendToPlayer(path)} className={rowActionClass('accent', 'sm')}>
              <Play size={12} />
              <CollapsibleLabel expandClass="@2xl:grid-cols-[1fr] @2xl:ms-0" collapsedMarginStart="-ms-1">Player</CollapsibleLabel>
            </button>
          </Tooltip>
          <Tooltip content="Send to converter" side="top">
            <button onClick={() => onSendToConverter(path)} className={rowActionClass('green', 'sm')}>
              <Zap size={12} />
              <CollapsibleLabel expandClass="@2xl:grid-cols-[1fr] @2xl:ms-0" collapsedMarginStart="-ms-1">Convert</CollapsibleLabel>
            </button>
          </Tooltip>
          {/* A file SM itself has in use (converter, player, thumbnail editor,
              combine) cannot be offloaded safely: the cloud gate only sees the
              sync client's bookkeeping, not SM's own readers, and dehydrating
              under the converter truncated an output (2026-10-20). Same
              reason as the delete button, so the two agree. */}
          <CloudAction isLocal={isLocal} active={cloudSyncActive} busy={busy} onOffload={() => onOffload(path)} onPin={() => onPin(path)} offloadBlockReason={blockReason ?? null} />
          <Tooltip content={blockReason ? `Can't delete: ${blockReason}` : 'Move to recycle bin'} side="top">
            <button
              disabled={!!blockReason}
              onClick={onDeleteRequest}
              className={rowActionClass('red', 'sm')}
            ><Trash2 size={12} /></button>
          </Tooltip>
        </div>
      </div>
    </div>
  )
}

function ImageCard({ path, thumbIndex, isLocal, cloudIsLocal, cloudSyncActive, busy, thumbsKey, isPreferred, eligibleForThumbnail, size, selectMode, selected, onSelectToggle, onDragStart, onDragEnter, onSetThumbnail, onDeleteThumbnail, onEditThumbnail, onOpenLightbox, onOffload, onPin, blockReason, staleReason, onModifierSelect }: {
  path: string
  thumbIndex: number
  /** Scan-flag-based local hint for rendering the image (immediate). */
  isLocal: boolean
  /** Authoritative status for the cloud icons; undefined = still checking. */
  cloudIsLocal: boolean | undefined
  cloudSyncActive: boolean
  busy: boolean
  thumbsKey: number
  isPreferred: boolean
  /** STR-10: whether this image meets the YouTube thumbnail bar (format,
   *  size, aspect, resolution). Gates the set-as-thumbnail affordance;
   *  true when the verdict is unknown (fail open). */
  eligibleForThumbnail: boolean
  size?: number
  selectMode: boolean
  selected: boolean
  onSelectToggle: (shiftKey: boolean) => void
  onDragStart: () => void
  onDragEnter: () => void
  onSetThumbnail: (path: string) => void
  onDeleteThumbnail: (path: string) => void
  onEditThumbnail: (variantOrdinal?: number) => void
  onOpenLightbox: (index: number) => void
  onOffload: (path: string) => void
  onPin: (path: string) => void
  /** Why this image can't be deleted (open in the thumbnail editor, etc.), or
   *  null when it's deletable. */
  blockReason: string | null
  /** Set when a background re-render of this SM thumbnail failed
   *  (meta.smThumbnailStale) — the PNG shows outdated merge-field values.
   *  Renders the "Could not load references" overlay. */
  staleReason?: 'assets' | 'font' | null
  /** Shift/Ctrl-click outside select mode: enter select mode with this file. */
  onModifierSelect: () => void
}) {
  const name = path.split(/[\\/]/).pop() ?? path
  const [dims, setDims] = useState<{ width: number; height: number } | null>(null)
  const ordinal = parseSmThumbnailOrdinal(path)
  const isSm = ordinal != null
  const secondary = [size != null ? formatBytes(size) : null, extOf(name) || null].filter(Boolean).join('  ·  ')

  return (
    <div
      className={`${CARD} ${selectMode && selected ? 'ring-1 ring-accent-500/60 bg-accent-500/5' : ''}`}
      onClick={selectMode ? undefined : (e) => {
        // Shift/Ctrl-click = quick entry into select mode with this file.
        if (!(e.shiftKey || e.ctrlKey || e.metaKey)) return
        if ((e.target as HTMLElement).closest('button')) return
        onModifierSelect()
      }}
    >
      {selectMode && (<><SelectOverlay onDragStart={onDragStart} onDragEnter={onDragEnter} onClick={onSelectToggle} /><SelectBox checked={selected} onToggle={onSelectToggle} /></>)}
      <div className="shrink-0">
        <TaggedThumb
          thumb={
            <div
              className={`group/thumb relative w-[104px] h-[58px] overflow-hidden cursor-pointer ${isPreferred || isSm ? 'rounded-t-md' : eligibleForThumbnail ? 'rounded-md group-hover/file:rounded-b-none' : 'rounded-md'}`}
              style={CHECKER}
              // Modifier-clicks bubble to the card's select-mode entry
              // instead of opening the lightbox.
              onClick={(e) => { if (e.shiftKey || e.ctrlKey || e.metaKey) return; onOpenLightbox(thumbIndex) }}
            >
              <ThumbImage
                path={path}
                thumbsKey={thumbsKey}
                isLocal={isLocal}
                hydrate={false}
                className="w-full h-full object-contain"
                placeholderClassName="w-full h-full"
                iconSize={16}
                onLoad={d => d && setDims(d)}
              />
              {/* Hover affordance — clicking opens the full-screen carousel. */}
              <div className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 group-hover/thumb:opacity-100 transition-opacity pointer-events-none">
                <Maximize2 size={16} className="text-white/90" />
              </div>
              {/* Background re-render failed: the PNG shows OUTDATED
                  merge-field values (e.g. the previous episode's number).
                  Named on the image itself — an honest overlay beats a
                  console line nobody sees. */}
              {staleReason && (
                <Tooltip
                  content={staleReason === 'font'
                    ? 'This thumbnail could not be re-rendered: a font it uses is not installed. The image shows outdated text until it renders again (open it in the editor to fix).'
                    : 'This thumbnail could not be re-rendered: an image it references is missing or could not be loaded (deleted, or cloud sync unavailable). The image shows outdated content until it renders again (open it in the editor to fix).'}
                  triggerClassName="absolute inset-0"
                >
                  <div className="w-full h-full flex items-center justify-center plate px-1 text-center">
                    <span className="text-[9px] leading-tight text-caution-300 font-medium">
                      <AlertTriangle size={10} className="inline mb-0.5 mr-1" />
                      Could not load references
                    </span>
                  </div>
                </Tooltip>
              )}
            </div>
          }
          tag={isPreferred
            ? { color: 'teal', label: 'Thumbnail', icon: <Bookmark size={9} className="text-caution-300" fill="currentColor" />, tooltip: 'Stream item thumbnail' }
            // SM-made alternates keep their tag ALWAYS visible so they read
            // as app files, not stray images; non-SM images keep the
            // hover-only set-as-thumbnail affordance. STR-10: images that
            // don't meet the YouTube thumbnail bar lose the affordance —
            // hidden entirely for regular images, kept but unclickable for
            // SM alternates (the tag doubles as their app-file identity).
            : eligibleForThumbnail
              ? { color: 'neutral', label: 'Thumbnail', icon: <Bookmark size={9} />, hoverOnly: !isSm, tooltip: 'Set as stream item thumbnail', onClick: () => onSetThumbnail(path) }
              : isSm
                ? { color: 'neutral', label: 'Thumbnail', icon: <Bookmark size={9} />, tooltip: "Can't be set as the stream item thumbnail: this image doesn't fit YouTube's thumbnail requirements (thumbnail-shaped aspect at 720p or larger, JPG, PNG, GIF, or WebP, 2 MB max)." }
                : null
          }
          suppressHover={selectMode}
        />
      </div>
      <div className="flex-1 min-w-0 flex flex-col">
        <TruncatedText text={name} className="text-xs text-primary truncate" />
        <div className={META_LINE}>
          {isSm ? <FileImage size={11} className={TYPE_ICON} /> : <ImageIcon size={11} className={TYPE_ICON} />}
          <span className="flex-1 truncate min-w-0">{dims ? `${dims.width}×${dims.height}` : 'Image'}</span>
          <CloudStatus isLocal={cloudIsLocal} active={cloudSyncActive} busy={busy} />
        </div>
        {secondary && <p className={META_SECONDARY}>{secondary}</p>}
        <div className={`${ACTION_ROW}${selectMode ? ' invisible' : ''}`}>
          {isSm && (
            <Tooltip content="Open in thumbnail editor" side="top" shortcut="Ctrl+Shift+T">
              <button onClick={() => onEditThumbnail(ordinal!)} className={rowActionClass('gray', 'sm')}>
                <FileImage size={12} />
                <CollapsibleLabel expandClass="@2xl:grid-cols-[1fr] @2xl:ms-0" collapsedMarginStart="-ms-1">Edit</CollapsibleLabel>
              </button>
            </Tooltip>
          )}
          <CloudAction
            isLocal={cloudIsLocal}
            active={cloudSyncActive}
            busy={busy}
            onOffload={() => onOffload(path)}
            onPin={() => onPin(path)}
            // Mirrors main-side getProtectedPaths: the displayed thumbnail is
            // excluded from offloading, so the button would silently no-op.
            // Otherwise the same in-use reason as the delete button (open in
            // the thumbnail editor), see VideoCard.
            offloadBlockReason={isPreferred ? 'the stream item thumbnail is kept pinned on this device' : (blockReason ?? null)}
          />
          <Tooltip content={blockReason ? `Can't delete: ${blockReason}` : 'Move to recycle bin'} side="top">
            <button
              disabled={!!blockReason}
              onClick={() => onDeleteThumbnail(path)}
              className={rowActionClass('red', 'sm')}
            ><Trash2 size={12} /></button>
          </Tooltip>
        </div>
      </div>
    </div>
  )
}

interface Props {
  folder: StreamFolder
  thumbsKey: number
  preferredThumbnail?: string
  cloudSyncActive: boolean
  /** The stream's _meta.json key when it differs from the folder-derived
   *  one (dump mode keys by date). Passed through to per-file meta writes
   *  such as the archived-flag backfill. */
  metaKey?: string
  onSendToPlayer: (path: string) => void
  onSendToConverter: (path: string) => void
  /** Bulk send the selected videos to the converter (one batch). */
  onSendFilesToConverter: (paths: string[]) => void
  /** Bulk send the selected videos to the combine page — lets the user pick
   *  specific files instead of sending the whole stream and pruning there. */
  onSendFilesToCombine: (paths: string[]) => void
  /** Enable the add-files tile + whole-grid drop target (move/Ctrl-copy
   *  into the stream folder). Folder-per-stream only — dump mode shares
   *  one physical folder, so per-stream imports make no sense there. */
  allowImport: boolean
  onSetThumbnail: (path: string) => void
  onDeleteThumbnail: (path: string) => void
  onEditThumbnail: (variantOrdinal?: number) => void
  onOpenLightbox: (index: number) => void
  /** Files were trashed by the grid (single or bulk). The parent removes them
   *  from folder state in place — deliberately no full reload/flash. */
  onFilesDeleted: (paths: string[]) => void
  /** File to flash with a focus ring (streams-list tooltip row click). The
   *  token re-triggers for repeat clicks on the same file. */
  highlightFile?: { path: string; token: number } | null
  /** Stream-level file ops, relocated here from the sidebar footer
   *  (sidebar-reorg phase b) so they sit with the files they act on and
   *  stay visible while the grid is collapsed. Offload/pin render only
   *  when cloud sync is active and the folder has videos — the same
   *  gating the footer buttons used. */
  onOpenFolder: () => void
  onOffloadAll: () => void
  onPinAllLocal: () => void
}

/**
 * StreamFilesGrid — a file-explorer-style grid of the stream's media (videos +
 * thumbnail images) with per-file actions: open in player / converter, set as
 * thumbnail / edit / lightbox, offload-or-pin (cloud), and trash. Hydration
 * status is detected per file and refreshes as cloud ops complete. Type-filter
 * toggles show/hide each kind. Wraps to 3 columns at the sidebar's max content
 * width (1280px), fewer as it narrows; capped to ~3 rows then scrolls.
 */
export interface FilesGridHandle {
  /** Toggle select mode (exits + clears the selection when turning off). */
  toggleSelectMode: () => void
  /** Ctrl+A: select all visible files, or clear if all are already selected. */
  selectAllOrClear: () => void
  isSelectMode: () => boolean
}

export const StreamFilesGrid = forwardRef<FilesGridHandle, Props>(function StreamFilesGrid({
  folder, thumbsKey, preferredThumbnail, cloudSyncActive,
  onSendToPlayer, onSendToConverter, onSendFilesToConverter, onSendFilesToCombine, allowImport, onSetThumbnail, onDeleteThumbnail, onEditThumbnail, onOpenLightbox, onFilesDeleted,
  highlightFile, onOpenFolder, onOffloadAll, onPinAllLocal, metaKey,
}, ref) {
  const videoMap = folder.meta?.videoMap ?? {}
  const hasVideos = folder.videos.length > 0
  const hasImages = folder.thumbnails.length > 0

  // Transient focus ring on a file card, driven by clicks in the streams
  // list's video-count tooltip. Naturally clears on the next mousedown
  // anywhere — the ring is a pointer, not a selection.
  const [ringPath, setRingPath] = useState<string | null>(null)
  useEffect(() => {
    if (!highlightFile) return
    setRingPath(highlightFile.path)
    const raf = requestAnimationFrame(() => {
      try {
        document.querySelector(`[data-fp="${CSS.escape(highlightFile.path)}"]`)
          ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      } catch { /* selector failure — the ring still renders */ }
    })
    const clear = () => setRingPath(null)
    window.addEventListener('mousedown', clear, { once: true })
    return () => { cancelAnimationFrame(raf); window.removeEventListener('mousedown', clear) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightFile?.token])

  const { enqueueOffload, enqueueHydrate, offloadItems, hydrateItems } = useCloudOps()

  // A file can't be deleted while it's in use: held by a converter job, or open
  // in the player / thumbnail editor. fileReason returns the reason (or null
  // when deletable) so the disabled control can explain itself. The click
  // handler re-checks the authoritative main-process converter state for the
  // rare just-started-job race.
  const { fileReason } = useInUse()

  // ── The kind of every file, and the kinds the filters hide (STR-75) ─────
  const hidden = useSyncExternalStore(subscribeKinds, getHiddenKinds)
  // A kind set by hand shows at once, ahead of the reload (STR-63). Declared
  // up here because the kinds below read it; what sets it is further down,
  // under "Recording or plain video, set by hand".
  const [kindPending, setKindPending] = useState<Record<string, LooseKind>>({})
  // By the same tests as the tags on the cards, so a filter and a tag never
  // disagree about a file.
  const savedVideoMap = folder.meta?.videoMap
  const kindByPath = useMemo(() => {
    const kinds = new Map<string, FileKind>()
    for (const path of folder.videos) {
      const entry = savedVideoMap?.[videoMapKey(folder.folderPath, path)]
      const category = (entry && kindPending[path]) || entry?.category
      kinds.set(path, category === 'short' ? 'short'
        : category === 'clip' || entry?.clipOf ? 'clip'
        : category === 'combined' ? 'combined'
        : category === 'full' ? 'recording'
        : 'other')
    }
    // The stream's own thumbnail is the preferred image, or the first one
    // when that names no file (as the image cards below work it out).
    const names = folder.thumbnails.map(p => p.split(/[\\/]/).pop() ?? '')
    const preferredAt = preferredThumbnail ? names.indexOf(preferredThumbnail) : -1
    folder.thumbnails.forEach((path, i) => {
      const shown = preferredAt === -1 ? i === 0 : i === preferredAt
      kinds.set(path, shown || parseSmThumbnailOrdinal(path) != null ? 'thumbnail' : 'other')
    })
    return kinds
  }, [folder.videos, folder.thumbnails, folder.folderPath, savedVideoMap, kindPending, preferredThumbnail])
  const kindCounts = useMemo(() => {
    const counts: Record<FileKind, number> = { recording: 0, clip: 0, short: 0, combined: 0, thumbnail: 0, other: 0 }
    for (const kind of kindByPath.values()) counts[kind]++
    return counts
  }, [kindByPath])
  const kindShown = (path: string): boolean => !hidden.has(kindByPath.get(path) ?? 'other')
  // A click shows or hides one kind. An Alt-click shows that kind alone, and
  // on the kind that already stands alone it brings every kind back.
  const toggleKind = (kind: FileKind, alone: boolean): void => {
    if (alone) {
      const standsAlone = !hidden.has(kind) && FILE_KINDS.every(k => k === kind || hidden.has(k))
      setHiddenKinds(standsAlone ? new Set() : new Set(FILE_KINDS.filter(k => k !== kind)))
      return
    }
    const next = new Set(hidden)
    if (next.has(kind)) next.delete(kind); else next.add(kind)
    setHiddenKinds(next)
  }

  // STR-10: only images that meet the YouTube thumbnail bar offer the
  // set-as-thumbnail affordance. Reuses the old picker's categorizer:
  // bestFit = accepted format + ≤2 MB + a thumbnail-shaped aspect at
  // ≥720px (cloud-only files are included since probing would hydrate
  // them). null = verdict unknown (still loading, or the check failed) —
  // fail OPEN so a hiccup can never lock the affordance away.
  const [thumbEligible, setThumbEligible] = useState<Set<string> | null>(null)
  useEffect(() => {
    let stale = false
    if (folder.thumbnails.length === 0) { setThumbEligible(new Set()); return }
    window.api.youtubeGetQualifyingThumbnails(folder.thumbnails)
      .then(q => { if (!stale) setThumbEligible(new Set(q.bestFit)) })
      .catch(() => { if (!stale) setThumbEligible(null) })
    return () => { stale = true }
    // thumbsKey re-runs the check when file bytes change (e.g. an SM
    // thumbnail re-render could cross the 2 MB line either way).
  }, [folder.thumbnails, thumbsKey])

  // Shared by the on-open IPC effects below to defer their work past the
  // sidebar slide (0 when animations are off — a no-op delay then).
  const anim = useAnimationConfig()

  // Image file sizes (videos already carry theirs in videoMap). Deferred past
  // the slide — non-essential metadata whose IPC reply would otherwise
  // re-render the grid mid-animation.
  const [imageSizes, setImageSizes] = useState<Record<string, number>>({})
  const thumbsJoined = folder.thumbnails.join('|')
  useEffect(() => {
    if (folder.thumbnails.length === 0) { setImageSizes({}); return }
    let cancelled = false
    const timer = setTimeout(() => {
      window.api.getFileSizes(folder.thumbnails).then(sizes => {
        if (cancelled) return
        const map: Record<string, number> = {}
        folder.thumbnails.forEach((p, i) => { const s = sizes[i]; if (s != null) map[p] = s })
        setImageSizes(map)
      }).catch(() => {})
    }, anim.duration(230))
    return () => { cancelled = true; clearTimeout(timer) }
  }, [thumbsJoined]) // eslint-disable-line react-hooks/exhaustive-deps

  // Per-file hydration status (local vs offloaded), seeded synchronously from
  // the shared cross-surface cache so a reopen paints the last-known cloud
  // icons on the FIRST frame — no spinner, no work during the slide. A file is
  // only shown as a spinner when it's genuinely unknown (never checked).
  const [localStatus, setLocalStatus] = useState<Record<string, boolean>>(
    () => getCachedHydration([...folder.videos, ...folder.thumbnails]),
  )
  const allJoined = [...folder.videos, ...folder.thumbnails].join('|')
  useEffect(() => {
    const all = [...folder.videos, ...folder.thumbnails]
    if (all.length === 0) return
    // Paint cached status immediately (covers switching streams without
    // closing — the mount-time seed above only fires once).
    const cached = getCachedHydration(all)
    if (Object.keys(cached).length) setLocalStatus(prev => ({ ...prev, ...cached }))
    // Then refresh in the background, DEFERRED past the sidebar slide:
    // checkLocalFiles' reply lands at a variable (OS-attribute-read) latency,
    // and the resulting whole-grid re-render stutters the open animation if it
    // hits mid-slide. Wait until the panel has settled, then check ONLY the
    // paths whose cached status is missing or older than the shared TTL —
    // another surface (the video-counter tooltip, a previous open) may have
    // just verified them, and re-verifying fresh entries is wasted IPC. The
    // result is written back to the shared cache. duration() is 0 when
    // animations are off, so this is a no-op delay in that case.
    let cancelled = false
    const timer = setTimeout(() => {
      const toCheck = stalePaths(all)
      if (toCheck.length === 0) return
      window.api.checkLocalFiles(toCheck).then(flags => {
        if (cancelled) return
        const updates: Record<string, boolean> = {}
        toCheck.forEach((p, i) => { updates[p] = !!flags[i] })
        rememberHydration(updates)
        setLocalStatus(prev => ({ ...prev, ...updates }))
      }).catch(() => {})
    }, anim.duration(230))
    return () => { cancelled = true; clearTimeout(timer) }
  }, [allJoined]) // eslint-disable-line react-hooks/exhaustive-deps

  // Mirror shared-cache status CHANGES into this grid's state while mounted —
  // a hydration completed anywhere (send-to-player, the player page, another
  // surface's check) flips the icons live instead of waiting for a reopen.
  useEffect(() => {
    const mine = new Set([...folder.videos, ...folder.thumbnails])
    return subscribeHydration((path, isLocal) => {
      if (!mine.has(path)) return
      setLocalStatus(prev => prev[path] === isLocal ? prev : { ...prev, [path]: isLocal })
    })
  }, [allJoined]) // eslint-disable-line react-hooks/exhaustive-deps

  // …then flipped as cloud ops for our files reach a terminal state, so the
  // button/icon update without a folder rescan.
  useEffect(() => {
    // Cache writes OUTSIDE the state updater: rememberHydrationOne
    // notifies subscribers synchronously (VideoCountTooltip setStates in
    // its listener), and React can run updaters during another
    // component's render — doing the write inside the updater produced
    // "Cannot update VideoCountTooltip while rendering StreamFilesGrid".
    // Unconditional per completed item; the cache is global truth by
    // path, so re-remembering an already-known status is a no-op.
    for (const it of offloadItems) {
      if (it.status === 'done' || it.status === 'already-offline') rememberHydrationOne(it.path, false)
    }
    for (const it of hydrateItems) {
      if (it.status === 'done' || it.status === 'already-local') rememberHydrationOne(it.path, true)
    }
    setLocalStatus(prev => {
      let changed = false
      const next = { ...prev }
      for (const it of offloadItems) {
        if (it.path in next && (it.status === 'done' || it.status === 'already-offline') && next[it.path] !== false) { next[it.path] = false; changed = true }
      }
      for (const it of hydrateItems) {
        if (it.path in next && (it.status === 'done' || it.status === 'already-local') && next[it.path] !== true) { next[it.path] = true; changed = true }
      }
      return changed ? next : prev
    })
  }, [offloadItems, hydrateItems])

  // Files with an in-flight cloud op (pending/running) — drives the spinner.
  const busyPaths = useMemo(() => {
    const s = new Set<string>()
    for (const it of offloadItems) if (it.status === 'pending' || it.status === 'running') s.add(it.path)
    for (const it of hydrateItems) if (it.status === 'pending' || it.status === 'running') s.add(it.path)
    return s
  }, [offloadItems, hydrateItems])

  const [archivedSet, setArchivedSet] = useState<Set<string>>(new Set())
  const [convertedSet, setConvertedSet] = useState<Set<string>>(new Set())

  // After a video finishes hydrating, read the metadata its placeholder lacked:
  // a fresh ffprobe for duration/resolution/codec and a thumbnail remount.
  // (Images self-heal — the isLocal flip re-loads ThumbImage.)
  const [probedMeta, setProbedMeta] = useState<Record<string, VideoInfo>>({})
  const [thumbVersion, setThumbVersion] = useState<Record<string, number>>({})
  const reReadRef = useRef<Set<string>>(new Set())
  useEffect(() => {
    for (const it of hydrateItems) {
      if (it.status !== 'done' && it.status !== 'already-local') continue
      if (!folder.videos.includes(it.path) || reReadRef.current.has(it.path)) continue
      reReadRef.current.add(it.path)
      setThumbVersion(prev => ({ ...prev, [it.path]: (prev[it.path] ?? 0) + 1 }))
      window.api.probeFile(it.path)
        .then(info => setProbedMeta(prev => ({ ...prev, [it.path]: info })))
        .catch(() => {})
      // The placeholder's videoMap entry had no archived or converted
      // verdict (it could not be probed); now that the bytes are here,
      // record them.
      window.api.backfillVideoFlags(folder.folderPath, [it.path], metaKey)
        .then(verdicts => {
          for (const v of verdicts) {
            if (v.archived) setArchivedSet(prev => new Set([...prev, v.path]))
            if (v.converted) setConvertedSet(prev => new Set([...prev, v.path]))
          }
        })
        .catch(() => {})
    }
  }, [hydrateItems, folder.videos, folder.folderPath, metaKey])

  // Archived badge (STR-20) and converter mark (STR-40): the truth is the
  // per-file `archived` and `converted` flags on the videoMap entry,
  // recorded by the scan's probe. It was a live ffprobe on every visit
  // before, which was flaky: deferred, local files only, silent on probe
  // failure, and never re-run after an archive finished because the path
  // list it keyed on did not change. Now only entries with NO verdict yet
  // (predating a flag, or cloud placeholders) get probed, and the verdicts
  // are written back so it is a one-time cost.
  useEffect(() => {
    const undetermined = folder.videos.filter(p => {
      const e = videoMap[videoMapKey(folder.folderPath, p)]
      return e?.archived === undefined || e?.converted === undefined
    })
    if (undetermined.length === 0) return
    let cancelled = false
    // Deferred past the slide: the reply would otherwise re-render the grid
    // mid-open-animation.
    const timer = setTimeout(() => {
      window.api.backfillVideoFlags(folder.folderPath, undetermined, metaKey)
        .then(verdicts => {
          if (cancelled) return
          const archivedHits = verdicts.filter(v => v.archived).map(v => v.path)
          if (archivedHits.length > 0) setArchivedSet(prev => new Set([...prev, ...archivedHits]))
          const convertedHits = verdicts.filter(v => v.converted).map(v => v.path)
          if (convertedHits.length > 0) setConvertedSet(prev => new Set([...prev, ...convertedHits]))
        })
        .catch(() => {})
    }, anim.duration(230))
    return () => { cancelled = true; clearTimeout(timer) }
  }, [folder.videos.join('|'), folder.folderPath, metaKey]) // eslint-disable-line react-hooks/exhaustive-deps
  // Reset the session overlays when the stream changes so one stream's
  // hits never bleed into the next.
  useEffect(() => { setArchivedSet(new Set()); setConvertedSet(new Set()) }, [folder.folderPath])

  const sizeOf = (path: string): number => {
    return videoMap[videoMapKey(folder.folderPath, path)]?.size ?? imageSizes[path] ?? 0
  }
  // Per-file actions surface via the widget/icons only — don't pop the modal.
  const offloadFile = (path: string) => enqueueOffload([{ path, size: sizeOf(path) }], false)
  const pinFile = (path: string) => enqueueHydrate([{ path, size: sizeOf(path) }], false)

  // ── Multi-select ──────────────────────────────────────────────────────────
  // Collapsed = just the header line with a file-count summary. One GLOBAL
  // mode (not per-stream), persisted: the point is stable field positions
  // while rapid-navigating items — the grid's variable height pushed the
  // fields below up and down. localStorage per the UI-pref pattern.
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('filesGridCollapsed') === 'true')
  const setCollapsedPersist = (next: boolean) => {
    setCollapsed(next)
    localStorage.setItem('filesGridCollapsed', String(next))
  }
  const [selectMode, setSelectMode] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const lastClickedRef = useRef<string | null>(null)
  // Visible files in display order (videos then images, honoring the filters) —
  // the order a shift-click range walks.
  const visiblePaths = useMemo(
    () => [...folder.videos, ...folder.thumbnails].filter(path => !hidden.has(kindByPath.get(path) ?? 'other')),
    [hidden, kindByPath, folder.videos, folder.thumbnails],
  )
  useEffect(() => { setSelectMode(false); setSelected(new Set()); lastClickedRef.current = null }, [folder.folderPath])
  const toggleSelect = (path: string, shiftKey: boolean) => {
    // Capture the anchor BEFORE queueing the update and BEFORE moving the
    // ref. React only runs setState updaters eagerly when the queue is
    // clean — when it defers them, a ref read inside the updater sees the
    // reassignment below (anchor === path) and the range collapses to a
    // plain toggle. That's exactly the "range works once, then never
    // again" flakiness.
    const anchor = lastClickedRef.current
    lastClickedRef.current = path
    setSelected(prev => {
      const next = new Set(prev)
      if (shiftKey && anchor && anchor !== path) {
        const a = visiblePaths.indexOf(anchor)
        const b = visiblePaths.indexOf(path)
        if (a !== -1 && b !== -1) {
          const [lo, hi] = a < b ? [a, b] : [b, a]
          for (let i = lo; i <= hi; i++) next.add(visiblePaths[i])
        } else if (next.has(path)) { next.delete(path) } else { next.add(path) }
      } else if (next.has(path)) { next.delete(path) } else { next.add(path) }
      return next
    })
  }
  const clearSelection = () => { setSelected(new Set()); lastClickedRef.current = null }
  const exitSelectMode = () => { setSelectMode(false); clearSelection() }
  // Shift/Ctrl-click on a card outside select mode: quick entry — enter
  // select mode with that file selected and anchored for shift-ranges.
  const enterSelectWith = (path: string) => {
    setSelectMode(true)
    setSelected(new Set([path]))
    lastClickedRef.current = path
  }

  // Drag-select (mirrors the stream rows): mousedown seeds the anchor + a
  // snapshot of the selection and whether we're adding or removing; mouseenter
  // on other cards extends the range; a global mouseup ends it. dragMoved makes
  // the click handler ignore the synthetic click fired at the end of a drag.
  const isDragging = useRef(false)
  const dragStartIndex = useRef<number | null>(null)
  const dragStartPath = useRef<string | null>(null)
  const dragAction = useRef<'add' | 'remove'>('add')
  const preDragRef = useRef<Set<string>>(new Set())
  const dragMoved = useRef(false)
  const startDrag = (path: string) => {
    const index = visiblePaths.indexOf(path)
    if (index === -1) return
    isDragging.current = true
    dragStartIndex.current = index
    dragStartPath.current = path
    dragAction.current = selected.has(path) ? 'remove' : 'add'
    preDragRef.current = new Set(selected)
    dragMoved.current = false
    // Deliberately NOT touching lastClickedRef here: mousedown fires
    // before the click that needs the PREVIOUS anchor, so seeding it
    // with the current card made every shift-click range collapse into
    // a plain toggle. The anchor moves in toggleSelect (plain clicks)
    // and at drag end (global mouseup below) instead.
  }
  const updateDrag = (path: string) => {
    if (!isDragging.current || dragStartIndex.current === null) return
    const index = visiblePaths.indexOf(path)
    if (index === -1) return
    dragMoved.current = true
    const lo = Math.min(dragStartIndex.current, index)
    const hi = Math.max(dragStartIndex.current, index)
    setSelected(() => {
      const next = new Set(preDragRef.current)
      for (let i = lo; i <= hi; i++) {
        if (dragAction.current === 'add') next.add(visiblePaths[i]); else next.delete(visiblePaths[i])
      }
      return next
    })
  }
  const handleCardClick = (path: string, shiftKey: boolean) => {
    if (dragMoved.current) { dragMoved.current = false; return }
    toggleSelect(path, shiftKey)
  }
  useEffect(() => {
    const onUp = () => {
      if (isDragging.current && dragMoved.current) {
        // A completed drag re-anchors future shift-ranges at its start card.
        lastClickedRef.current = dragStartPath.current
      }
      isDragging.current = false
      // Clear the click-swallow latch even when the drag ended off-card
      // (grid gap, outside the grid) and no click ever fired — a latched
      // dragMoved silently ate the NEXT legitimate card click, which is
      // exactly the "sometimes shift-select just doesn't work" flakiness.
      // The synthetic click after an on-card drag dispatches before this
      // timeout, so the normal swallow still works.
      if (dragMoved.current) setTimeout(() => { dragMoved.current = false }, 0)
    }
    document.addEventListener('mouseup', onUp)
    return () => document.removeEventListener('mouseup', onUp)
  }, [])

  // Imperative handle so the streams-page keyboard shortcuts can drive the
  // files-grid selection when the detail sidebar is open: Ctrl+Shift+A toggles
  // mode, Ctrl+A selects-all / clears.
  useImperativeHandle(ref, () => ({
    toggleSelectMode: () => {
      // Ctrl+Shift+A on a collapsed grid: expand INTO select mode rather
      // than toggling selection on a grid the user can't see.
      if (collapsed) { setCollapsedPersist(false); setSelectMode(true); return }
      if (selectMode) exitSelectMode()
      else setSelectMode(true)
    },
    selectAllOrClear: () => setSelected(prev => {
      const allSelected = visiblePaths.length > 0 && visiblePaths.every(p => prev.has(p))
      return allSelected ? new Set() : new Set(visiblePaths)
    }),
    isSelectMode: () => selectMode,
  }), [selectMode, visiblePaths, collapsed]) // eslint-disable-line react-hooks/exhaustive-deps

  const selectedPaths = useMemo(() => visiblePaths.filter(p => selected.has(p)), [visiblePaths, selected])
  // Ctrl+A toggles (select all ↔ clear when complete) via selectAllOrClear
  // above — the chip sits on whichever button the key would trigger, same
  // as the stream-row toolbar. Must mirror selectAllOrClear's predicate.
  const allVisibleSelected = visiblePaths.length > 0 && selectedPaths.length === visiblePaths.length
  const selectedVideos = useMemo(() => selectedPaths.filter(p => folder.videos.includes(p)), [selectedPaths, folder.videos])
  // Unexported clip drafts grouped by their source video's filename, newest
  // first — drives the per-card scissors badge. Data is already in meta;
  // drafts whose source file is gone simply have no card to badge.
  const draftsByVideo = useMemo(() => {
    const map = new Map<string, ClipDraft[]>()
    for (const d of Object.values(folder.meta?.clipDrafts ?? {})) {
      const list = map.get(d.sourceName) ?? []
      list.push(d)
      map.set(d.sourceName, list)
    }
    for (const list of map.values()) list.sort((a, b) => b.updatedAt - a.updatedAt)
    return map
  }, [folder.meta?.clipDrafts])
  const bulkConvert = () => { if (selectedVideos.length) { onSendFilesToConverter(selectedVideos); clearSelection() } }
  const bulkCombine = () => { if (selectedVideos.length) { onSendFilesToCombine(selectedVideos); clearSelection() } }
  const bulkOffload = () => { enqueueOffload(selectedPaths.map(p => ({ path: p, size: sizeOf(p) })), false); clearSelection() }
  const bulkPin = () => { enqueueHydrate(selectedPaths.map(p => ({ path: p, size: sizeOf(p) })), false); clearSelection() }
  const selectedHasBlocked = useMemo(() => selectedPaths.some(p => fileReason(p)), [selectedPaths, fileReason])
  // The DISPLAYED thumbnail (preferred if its file still exists, else the
  // first) is always kept pinned — main-side getProtectedPaths silently
  // skips it on offload, same logic as the cards' isPreferred.
  const displayedThumbnail = useMemo(() => {
    if (folder.thumbnails.length === 0) return null
    const pref = preferredThumbnail
      ? folder.thumbnails.find(p => (p.split(/[\\/]/).pop() ?? '') === preferredThumbnail)
      : undefined
    return pref ?? folder.thumbnails[0]
  }, [folder.thumbnails, preferredThumbnail])
  // Affected-file counts for the bulk tooltips — each verb touches a
  // different subset: convert/combine only videos, offload only files
  // that are currently local (minus the protected displayed thumbnail,
  // which offload would skip), pin only cloud-only files, delete
  // everything not blocked by in-use checks. `undefined` hydration
  // (still checking) counts as local, matching the cards' `?? true`
  // scan-flag fallback. Remote is counted independently — the protected
  // thumbnail is excluded from the offload count, not shifted across.
  const selectedLocalCount = useMemo(
    () => selectedPaths.filter(p => localStatus[p] !== false && p !== displayedThumbnail).length,
    [selectedPaths, localStatus, displayedThumbnail])
  const selectedRemoteCount = useMemo(
    () => selectedPaths.filter(p => localStatus[p] === false).length,
    [selectedPaths, localStatus])
  const selectedDeletableCount = useMemo(
    () => selectedPaths.filter(p => !fileReason(p)).length,
    [selectedPaths, fileReason])
  // Every delete from the grid asks first (STR-37): the per-file trash
  // button, and the select-mode Delete, which never confirmed either. The
  // modal names each file with its size, marks the ones kept because they
  // are in use, and calls out offloaded files, whose delete reaches the
  // cloud copy as well.
  const [deleteAsk, setDeleteAsk] = useState<{ paths: string[] } | null>(null)
  const trashPaths = async (paths: string[]) => {
    const deleted: string[] = []
    // Release in-flight thumbnail decodes only for the files that will
    // actually be trashed — cancelling one for a kept (in-use) file would
    // leave its card thumbless until remount.
    releaseThumbDecodes(paths.filter(p => !fileReason(p)))
    for (const p of paths) {
      // Skip anything that's in use — open in the player/thumbnail editor, or
      // (authoritative re-check) still held by the converter; the rest of the
      // selection is deleted normally.
      if (fileReason(p)) continue
      if (await window.api.isPathInUseByConverter(p).catch(() => false)) continue
      // Only successfully-trashed files leave the grid.
      try { await window.api.trashFile(p); deleted.push(p) } catch { /* keep */ }
    }
    if (deleted.length) onFilesDeleted(deleted)
  }
  const confirmDelete = async (paths: string[]) => {
    // A single thumbnail from its card keeps going through the parent's
    // thumbnail delete, which drops the slot optimistically and removes the
    // editor sidecar; everything else goes through the grid's own trash.
    if (!selectMode && paths.length === 1 && folder.thumbnails.includes(paths[0])) {
      await onDeleteThumbnail(paths[0])
      return
    }
    await trashPaths(paths)
    if (selectMode) clearSelection()
  }

  // ── Import files (drag-drop / add-files tile) ──────────────────────────
  // MOVE by default (matching OS drag conventions), Ctrl at drop time to
  // copy; click-to-browse moves too. Failures render inline below the
  // grid; successes surface via the watcher's normal refresh.
  const [importBusy, setImportBusy] = useState(false)
  const [importErrors, setImportErrors] = useState<{ path: string; reason: string }[]>([])

  // ── Recording or plain video, set by hand (STR-63) ─────────────────────
  // The click on a video's tag. The new kind shows at once (`kindPending`)
  // and is written to the stream's data, which no later scan takes back.
  // The entry of the reload replaces the pending one; a failed write takes
  // it back and says so under the grid. (`kindPending` itself is declared
  // with the kinds, near the top.)
  const [kindError, setKindError] = useState<string | null>(null)
  const dropPending = useCallback((path: string) => setKindPending(prev => {
    if (!(path in prev)) return prev
    const next = { ...prev }
    delete next[path]
    return next
  }), [])
  const setKind = useCallback((path: string, kind: LooseKind) => {
    const name = path.split(/[\\/]/).pop() ?? path
    setKindError(null)
    setKindPending(prev => ({ ...prev, [path]: kind }))
    window.api.setVideoKind(folder.folderPath, path, kind, metaKey)
      .then(written => {
        if (written) return
        dropPending(path)
        setKindError(`${name}: its kind could not be changed, because the app has no record of this file yet. Try again in a moment.`)
      })
      .catch((err: unknown) => {
        dropPending(path)
        setKindError(`${name}: its kind could not be saved (${err instanceof Error ? err.message : String(err)}).`)
      })
  }, [folder.folderPath, metaKey, dropPending])
  useEffect(() => {
    // The reload brought the entry that was written: the pending one goes.
    setKindPending(prev => {
      const map = folder.meta?.videoMap ?? {}
      const left = Object.entries(prev).filter(([path, kind]) => map[videoMapKey(folder.folderPath, path)]?.category !== kind)
      return left.length === Object.keys(prev).length ? prev : Object.fromEntries(left)
    })
  }, [folder.meta?.videoMap, folder.folderPath])
  useEffect(() => { setKindPending({}); setKindError(null) }, [folder.folderPath])
  const handleImportFiles = async (paths: string[], opts?: { ctrlKey: boolean }) => {
    if (!allowImport || importBusy || paths.length === 0) return
    setImportBusy(true)
    setImportErrors([])
    try {
      const res = await window.api.importFilesIntoFolder(paths, folder.folderPath, opts?.ctrlKey ? 'copy' : 'move')
      setImportErrors(res.failed)
    } catch (err) {
      setImportErrors([{ path: '', reason: err instanceof Error ? err.message : String(err) }])
    } finally {
      setImportBusy(false)
    }
  }
  const openImportDialog = async () => {
    const paths = await window.api.openFileDialog({
      filters: [{ name: 'All Files', extensions: ['*'] }],
      properties: ['openFile', 'multiSelections'],
      defaultPath: folder.folderPath,
    })
    if (paths && paths.length > 0) void handleImportFiles(paths)
  }

  // Folder-per-stream folders render even when EMPTY (metadata-only items
  // from a YouTube import) — the add-files tile is the empty state.
  if (!hasVideos && !hasImages && !allowImport) return null

  // The count of each kind of file the stream has, plus its unexported clip
  // drafts. Collapsed, the grid is a single constant-height line of chevron
  // and this summary, so the fields below sit in the same place on every
  // stream item; open, the same summary is the grid's footer (STR-75). The
  // kinds are the six of the filters, so the numbers match the buttons.
  const draftCount = Object.keys(folder.meta?.clipDrafts ?? {}).length
  const filesSummary = [
    ...FILE_KINDS.filter(kind => kindCounts[kind] > 0)
      .map(kind => `${kindCounts[kind]} ${kindCounts[kind] === 1 ? KIND_INFO[kind].one : KIND_INFO[kind].many}`),
    draftCount > 0 ? `${draftCount} clip draft${draftCount !== 1 ? 's' : ''}` : null,
  ].filter(Boolean).join(' · ') || 'No files yet'
  // What the filters keep out of sight. The footer says so: a filter stays
  // on from one stream to the next, and a file that is not there otherwise
  // looks lost.
  const hiddenCount = folder.videos.length + folder.thumbnails.length - visiblePaths.length

  // Stream-level ops — one JSX cluster rendered in BOTH header variants
  // (collapsed and expanded) so collapsing the grid never hides them.
  // Labels collapse against the SIDEBAR container (the header rows sit
  // outside the grid's own @container, which only scopes the cards).
  // Breakpoints are tuned per row so labels fold JUST before the row
  // would wrap: @[600px] fits the normal header (chevron + filter chips
  // + these ops + Select); the select-mode cluster is much wider and
  // uses @[920px] for its labels instead.
  const streamOps = (
    <div className="flex items-center gap-0.5">
      {cloudSyncActive && hasVideos && (
        <>
          <Tooltip content="Offload this stream's files to the cloud" side="top">
            <button onClick={onOffloadAll} className={rowActionClass('pink', 'sm')}><Cloud size={12} /><CollapsibleLabel expandClass="@[600px]:grid-cols-[1fr] @[600px]:ms-0" collapsedMarginStart="-ms-1">Offload</CollapsibleLabel></button>
          </Tooltip>
          <Tooltip content="Pin this stream's files on this device" side="top">
            <button onClick={onPinAllLocal} className={rowActionClass('cyan', 'sm')}><CloudDownload size={12} /><CollapsibleLabel expandClass="@[600px]:grid-cols-[1fr] @[600px]:ms-0" collapsedMarginStart="-ms-1">Pin local</CollapsibleLabel></button>
          </Tooltip>
        </>
      )}
      <Tooltip content="Open this stream's folder in Explorer" side="top">
        <button onClick={onOpenFolder} className={rowActionClass('yellow', 'sm')}><FolderOpen size={12} /><CollapsibleLabel expandClass="@[600px]:grid-cols-[1fr] @[600px]:ms-0" collapsedMarginStart="-ms-1">Open folder</CollapsibleLabel></button>
      </Tooltip>
    </div>
  )

  // The section CONTAINER (input chrome, concentric corners) wraps the
  // header controls in BOTH states — the controls read as owned by the
  // section, panel-header style. Collapsed = the box shrinks to a slim
  // bar of chevron + summary + stream ops.
  if (collapsed) {
    return (
      <div className="bg-well border-line card-shape-around px-3 py-1.5 flex items-center gap-1.5 flex-wrap">
        <Tooltip content="Expand the files grid" side="top">
          <button onClick={() => setCollapsedPersist(false)} className={COLLAPSE_BTN}>
            <ChevronRight size={14} />{ZWSP}
          </button>
        </Tooltip>
        <span className="text-[11px] text-secondary">{filesSummary}</span>
        <div className="ml-auto">{streamOps}</div>
      </div>
    )
  }

  const gridBody = (
    <div className="bg-well border-line card-shape-around p-2">
      <div className="flex items-center gap-1.5 flex-wrap px-1 pb-1.5 border-b border-line-soft">
        <Tooltip content="Collapse the files grid" side="top">
          <button
            onClick={() => { if (selectMode) exitSelectMode(); setCollapsedPersist(true) }}
            className={COLLAPSE_BTN}
          >
            <ChevronDown size={14} />{ZWSP}
          </button>
        </Tooltip>
        <div className="ml-auto flex items-center gap-0.5 flex-wrap">
          {/* Stream ops hide during select mode — the selection cluster
              brings its own bulk versions of offload/pin. */}
          {!selectMode && streamOps}
          {/* Select controls are pointless on an empty (import-only) grid. */}
          {(hasVideos || hasImages) && (!selectMode ? (
            <>
              <div className="w-px h-5 bg-line mx-1 self-center" />
              <Tooltip content="Select multiple files for bulk actions" side="top" shortcut="Ctrl+Shift+A">
                <button onClick={() => setSelectMode(true)} className={rowActionClass('gray', 'sm')}><ListChecks size={12} /><CollapsibleLabel expandClass="@[600px]:grid-cols-[1fr] @[600px]:ms-0" collapsedMarginStart="-ms-1">Select</CollapsibleLabel></button>
              </Tooltip>
            </>
          ) : (
            <>
              <span className="text-[11px] text-secondary mr-1">{selectedPaths.length} selected</span>
              {selectedVideos.length > 0 && (
                <>
                  <Tooltip content={`Send selected (${selectedVideos.length}) to converter`} side="top">
                    <button onClick={bulkConvert} className={rowActionClass('green', 'sm')}><Zap size={12} /><CollapsibleLabel expandClass="@[920px]:grid-cols-[1fr] @[920px]:ms-0" collapsedMarginStart="-ms-1">Convert</CollapsibleLabel></button>
                  </Tooltip>
                  <Tooltip content={`Send selected (${selectedVideos.length}) to combine`} side="top">
                    <button onClick={bulkCombine} className={rowActionClass('accent', 'sm')}><Combine size={12} /><CollapsibleLabel expandClass="@[920px]:grid-cols-[1fr] @[920px]:ms-0" collapsedMarginStart="-ms-1">Combine</CollapsibleLabel></button>
                  </Tooltip>
                </>
              )}
              {cloudSyncActive && selectedPaths.length > 0 && (
                <>
                  {/* Disabled at (0) — a clickable button that would affect
                      nothing is a broken promise now that the counts are in
                      the tooltips. The stream-level pair (non-select mode)
                      deliberately does NOT do this: it acts on the recursive
                      folder listing, which isn't in memory, so a visible-files
                      guess could disable a button that would do real work. */}
                  <Tooltip content={`Offload selected (${selectedLocalCount}) to cloud`} side="top">
                    <button
                      onClick={bulkOffload}
                      disabled={selectedLocalCount === 0}
                      className={rowActionClass('pink', 'sm')}
                    ><Cloud size={12} /><CollapsibleLabel expandClass="@[920px]:grid-cols-[1fr] @[920px]:ms-0" collapsedMarginStart="-ms-1">Offload</CollapsibleLabel></button>
                  </Tooltip>
                  <Tooltip content={`Pin selected (${selectedRemoteCount}) on this device`} side="top">
                    <button
                      onClick={bulkPin}
                      disabled={selectedRemoteCount === 0}
                      className={rowActionClass('cyan', 'sm')}
                    ><CloudDownload size={12} /><CollapsibleLabel expandClass="@[920px]:grid-cols-[1fr] @[920px]:ms-0" collapsedMarginStart="-ms-1">Pin local</CollapsibleLabel></button>
                  </Tooltip>
                </>
              )}
              {selectedPaths.length > 0 && (
                <Tooltip content={selectedHasBlocked ? `Move selected (${selectedDeletableCount}) to recycle bin (skips files in use)` : `Move selected (${selectedDeletableCount}) to recycle bin`} side="top">
                  <button
                    onClick={() => setDeleteAsk({ paths: selectedPaths })}
                    disabled={selectedDeletableCount === 0}
                    className={rowActionClass('red', 'sm')}
                  ><Trash2 size={12} /><CollapsibleLabel expandClass="@[920px]:grid-cols-[1fr] @[920px]:ms-0" collapsedMarginStart="-ms-1">Delete</CollapsibleLabel></button>
                </Tooltip>
              )}
              {/* Selection management + exit — grouped with dividers so they
                  wrap together, mirroring the stream-row toolbar. */}
              <div className="flex items-center gap-0.5">
                <div className="w-px h-5 bg-line mx-1 self-center" />
                <Tooltip content="Select all visible files" side="top" shortcut={allVisibleSelected ? undefined : 'Ctrl+A'}>
                  <button
                    onClick={() => setSelected(new Set(visiblePaths))}
                    disabled={selectedPaths.length === visiblePaths.length}
                    className={rowActionClass('gray', 'sm')}
                  >
                    <CheckCheck size={12} /><CollapsibleLabel expandClass="@[920px]:grid-cols-[1fr] @[920px]:ms-0" collapsedMarginStart="-ms-1">Select all</CollapsibleLabel>
                  </button>
                </Tooltip>
                <Tooltip content="Clear current selection" side="top" shortcut={allVisibleSelected ? 'Ctrl+A' : undefined}>
                  <button
                    onClick={clearSelection}
                    disabled={selectedPaths.length === 0}
                    className={rowActionClass('gray', 'sm')}
                  >
                    <Square size={12} /><CollapsibleLabel expandClass="@[920px]:grid-cols-[1fr] @[920px]:ms-0" collapsedMarginStart="-ms-1">Clear</CollapsibleLabel>
                  </button>
                </Tooltip>
                <div className="w-px h-5 bg-line mx-1 self-center" />
                <Tooltip content="Exit selection mode" side="top" shortcut="Ctrl+Shift+A">
                  <button onClick={exitSelectMode} className={rowActionClass('gray', 'sm')}><X size={12} /><CollapsibleLabel expandClass="@[920px]:grid-cols-[1fr] @[920px]:ms-0" collapsedMarginStart="-ms-1">Stop</CollapsibleLabel></button>
                </Tooltip>
              </div>
            </>
          ))}
        </div>
      </div>
      {/* The filters (STR-75): a row of their own under the header, so they
          read as part of the files and not of the header's actions. Always
          the same six toggles in the same places, whatever the stream holds:
          a filter is then a habit of the hand. A kind the stream has none of
          is disabled and keeps its place. A thin line sets the four kinds
          of video the app knows apart from the two that follow (a gap alone
          looked like a mistake). The counts are in the footer. */}
      <div className="flex items-center gap-1.5 flex-wrap px-1 pt-2">
        {FILE_KINDS.map(kind => (
          <React.Fragment key={kind}>
            {kind === 'thumbnail' && <div className="w-px h-4 bg-line mx-0.5 self-center" aria-hidden />}
            <KindFilter
              kind={kind}
              none={kindCounts[kind] === 0}
              shown={!hidden.has(kind)}
              alone={!hidden.has(kind) && hidden.size === FILE_KINDS.length - 1}
              onToggle={alone => toggleKind(kind, alone)}
            />
          </React.Fragment>
        ))}
      </div>
      {/* The container chrome notes: fields' bg/border with concentric
          corners: `card-shape-around` is a card's corner plus the 12px
          inset (themeShapes.ts), 20px in Slate;
          the inset is the container's p-2 plus this grid's p-1 ring
          breathing room, matching the inputs' px-3. The scroll lives on
          the GRID, not the container, so the scrollbar sits inset from
          the border instead of riding the corner curve. */}
      {/* @container: the card action labels collapse to icon-only via a
          container query against the GRID's width (@2xl ≈ the one-column
          threshold of this auto-fill template) — a narrow one-column card
          otherwise overflows its labeled buttons over the thumbnail. */}
      <div className="@container grid gap-3 max-h-[318px] overflow-y-auto p-1 pt-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 340px), 1fr))' }}>
        {folder.videos.map(path => {
          if (!kindShown(path)) return null
          const saved = videoMap[videoMapKey(folder.folderPath, path)]
          // A kind just set by hand shows at once, ahead of the reload.
          const entry = saved && kindPending[path] ? { ...saved, category: kindPending[path], kindFrom: 'hand' as const } : saved
          return (
            <VideoCard
              key={`${path}:${thumbVersion[path] ?? 0}`}
              path={path}
              entry={entry}
              probed={probedMeta[path]}
              isLocal={localStatus[path]}
              cloudSyncActive={cloudSyncActive}
              busy={busyPaths.has(path)}
              archived={!!entry?.archived || archivedSet.has(path)}
              converted={!!entry?.converted || convertedSet.has(path)}
              selectMode={selectMode}
              selected={selected.has(path)}
              highlighted={ringPath === path}
              onSelectToggle={(shiftKey) => handleCardClick(path, shiftKey)}
              onDragStart={() => startDrag(path)}
              onDragEnter={() => updateDrag(path)}
              onSetKind={setKind}
              onSendToPlayer={onSendToPlayer}
              onSendToConverter={onSendToConverter}
              onOffload={offloadFile}
              onPin={pinFile}
              onDeleteRequest={() => setDeleteAsk({ paths: [path] })}
              blockReason={fileReason(path)}
              drafts={draftsByVideo.get(path.split(/[\\/]/).pop() ?? '')}
              onModifierSelect={() => enterSelectWith(path)}
            />
          )
        })}
        {/* Create-thumbnail tile — dropzone-styled placeholder sitting where
            the SM thumbnail card will appear once one exists (sidebar-reorg
            phase b; covers the create case the footer's Thumbnails button
            handled). Keyed on SM-CREATED thumbnails only: an imported or
            preferred image doesn't dismiss the offer. Self-labeling like the
            add-files tile, so no tooltip; Ctrl+Shift+T still works. */}
        {!hidden.has('thumbnail') && !selectMode && !folder.thumbnails.some(p => parseSmThumbnailOrdinal(p) != null) && (
          <button
            type="button"
            onClick={() => onEditThumbnail()}
            className="flex flex-col items-center justify-center gap-1 p-2 min-h-[74px] card-shape border-2 border-dashed border-line text-secondary text-center transition-colors hover:border-accent-500/50 hover-layer hover-tone-accent hover:text-label"
          >
            <FileImage size={16} />
            <span className="text-[11px]">Create thumbnail</span>
            <span className="text-[10px] text-muted">Design one in the thumbnail editor</span>
          </button>
        )}
        {folder.thumbnails.map((path, i) => {
          if (!kindShown(path)) return null
          const name = path.split(/[\\/]/).pop() ?? ''
          // Match main-side pickDisplayed: a preferredThumbnail that no longer
          // names an existing file falls back to the first thumbnail, which is
          // what actually gets displayed and protected from offloading.
          const prefExists = !!preferredThumbnail &&
            folder.thumbnails.some(p => (p.split(/[\\/]/).pop() ?? '') === preferredThumbnail)
          const isPreferred = prefExists ? name === preferredThumbnail : i === 0
          return (
            <ImageCard
              key={path}
              path={path}
              thumbIndex={i}
              isLocal={localStatus[path] ?? folder.thumbnailLocalFlags?.[i] ?? true}
              cloudIsLocal={localStatus[path]}
              cloudSyncActive={cloudSyncActive}
              busy={busyPaths.has(path)}
              thumbsKey={thumbsKey}
              isPreferred={isPreferred}
              eligibleForThumbnail={thumbEligible === null || thumbEligible.has(path)}
              size={imageSizes[path]}
              selectMode={selectMode}
              selected={selected.has(path)}
              onSelectToggle={(shiftKey) => handleCardClick(path, shiftKey)}
              onDragStart={() => startDrag(path)}
              onDragEnter={() => updateDrag(path)}
              onSetThumbnail={onSetThumbnail}
              onDeleteThumbnail={(p) => setDeleteAsk({ paths: [p] })}
              onEditThumbnail={onEditThumbnail}
              onOpenLightbox={onOpenLightbox}
              onOffload={offloadFile}
              onPin={pinFile}
              blockReason={fileReason(path)}
              staleReason={(() => {
                const ord = parseSmThumbnailOrdinal(path)
                return ord != null ? folder.meta?.smThumbnailStale?.[String(ord)]?.reason ?? null : null
              })()}
              onModifierSelect={() => enterSelectWith(path)}
            />
          )
        })}
        {/* Add-files tile — a grid cell like the file cards, styled like the
            converter/player dropzones. The tile is the visible affordance;
            the WHOLE grid is the actual drop target (wrapper below). Fully
            self-labeling, so no tooltip (style-guide exception). */}
        {allowImport && !selectMode && (
          <button
            type="button"
            onClick={() => void openImportDialog()}
            disabled={importBusy}
            className={`flex flex-col items-center justify-center gap-1 p-2 min-h-[74px] card-shape border-2 border-dashed text-center transition-colors ${
              importBusy
                ? 'border-line text-muted cursor-default'
                : 'border-line text-secondary hover:border-accent-500/50 hover-layer hover-tone-accent hover:text-label'
            }`}
          >
            {importBusy ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
            <span className="text-[11px]">{importBusy ? 'Adding files…' : 'Drop files or click to add'}</span>
            <span className="text-[10px] text-muted">Moves into this stream's folder · hold Ctrl while dropping to copy</span>
          </button>
        )}
      </div>
      {/* The footer (STR-75): what the stream holds, kind by kind, which the
          grid showed only while it was collapsed. When a filter is on, it
          also says how many files that keeps out of sight. */}
      <p className="flex items-center gap-x-1.5 flex-wrap px-1 pt-2 mt-1 border-t border-line-soft text-[11px] text-secondary">
        <span>{filesSummary}</span>
        {hiddenCount > 0 && (
          <span className="text-caution-400">· {hiddenCount} hidden by the filters</span>
        )}
      </p>
      {/* Per-file import failures — inline and persistent until the next
          import attempt (no toasts). Inside the container: they're this
          section's feedback. */}
      {kindError && (
        <p className="text-[11px] text-danger-300 flex items-start gap-1.5 px-1 pt-1">
          <AlertTriangle size={11} className="shrink-0 mt-0.5" />
          <span className="min-w-0 break-all">{kindError}</span>
        </p>
      )}
      {importErrors.length > 0 && (
        <div className="flex flex-col gap-1 px-1 pt-1">
          {importErrors.map((f, i) => (
            <p key={i} className="text-[11px] text-danger-300 flex items-start gap-1.5">
              <AlertTriangle size={11} className="shrink-0 mt-0.5" />
              <span className="min-w-0 break-all">{f.path ? `${f.path.split(/[\\/]/).pop()} — ` : ''}{f.reason}</span>
            </p>
          ))}
        </div>
      )}
      {deleteAsk && (() => {
        const items = deleteAsk.paths.map(p => ({
          path: p,
          name: p.split(/[\\/]/).pop() ?? p,
          size: sizeOf(p),
          reason: fileReason(p),
          offloaded: localStatus[p] === false,
        }))
        const deletable = items.filter(i => !i.reason)
        const offloaded = deletable.filter(i => i.offloaded).length
        const many = deleteAsk.paths.length > 1
        return (
          <Modal
            isOpen
            onClose={() => setDeleteAsk(null)}
            title={many ? `Move ${deleteAsk.paths.length} files to Recycle Bin?` : 'Move file to Recycle Bin?'}
            width="sm"
            footer={
              <>
                <Button variant="ghost" size="sm" onClick={() => setDeleteAsk(null)}>Cancel</Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={deletable.length === 0}
                  onClick={() => {
                    const paths = deletable.map(i => i.path)
                    setDeleteAsk(null)
                    void confirmDelete(paths)
                  }}
                >
                  Move to Recycle Bin
                </Button>
              </>
            }
          >
            <p className="text-sm text-label mb-3">{many ? 'The following will be moved to the Recycle Bin:' : 'This file will be moved to the Recycle Bin:'}</p>
            <PathList
              className="mb-3"
              items={items.map(i => ({
                key: i.path,
                label: i.name,
                tooltip: i.path,
                trailing: i.reason ? 'In use' : i.size > 0 ? formatBytes(i.size) : '',
                struck: !!i.reason,
              }))}
            />
            {/* Offloaded files may never reach the local Recycle Bin: the
                note says so, in the same words as the stream delete. */}
            <RecycleBinNote total={deletable.length} offloaded={offloaded} />
          </Modal>
        )
      })()}
    </div>
  )

  return allowImport ? (
    <FileDropZone
      onFiles={(paths, opts) => void handleImportFiles(paths, opts)}
      overlayLabel="Drop to move into this stream's folder — hold Ctrl to copy"
      browseStartIn={folder.folderPath}
    >
      {gridBody}
    </FileDropZone>
  ) : gridBody
})

/** One of the six filters of the files grid (STR-75): a toggle that shows or
 *  hides a kind of file. It carries the toggle's check, the kind's icon and
 *  its name, inside an outline in the kind's tag color. The name folds away
 *  in a narrow sidebar; check and icon stay, so a filter can be told
 *  without its color. */
function KindFilter({ kind, none, shown, alone, onToggle }: {
  kind: FileKind
  /** The stream has no file of this kind: the filter is disabled. */
  none: boolean
  shown: boolean
  /** It is the only kind shown: an Alt-click then brings every kind back. */
  alone: boolean
  /** `alone` is an Alt-click. AltGr is Ctrl and Alt together and is none. */
  onToggle: (alone: boolean) => void
}) {
  const { label, noun, edge, Icon } = KIND_INFO[kind]
  const tooltip = none
    ? `This stream has no ${noun}`
    : `${shown ? 'Hide' : 'Show'} ${noun}. ${alone ? 'Alt-click to show every kind again.' : `Alt-click to show only ${noun}.`}`
  return (
    <Tooltip content={tooltip} side="top">
      <button
        onClick={e => onToggle(e.altKey && !e.ctrlKey)}
        disabled={none}
        className={toggleClass({ checked: shown, size: 'dense', className: edge })} aria-pressed={shown}
      >
        <ToggleCheck checked={shown} />
        <Icon size={12} className="shrink-0" />
        {/* The name folds against the sidebar container, before the row of
            six would have to wrap. */}
        <CollapsibleLabel expandClass="@[760px]:grid-cols-[1fr] @[760px]:ms-0" collapsedMarginStart="-ms-1">{label}</CollapsibleLabel>
      </button>
    </Tooltip>
  )
}
