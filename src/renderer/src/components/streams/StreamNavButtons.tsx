import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import ReactDOM from 'react-dom'
import { ChevronUp, ChevronDown, ChevronsUp, ChevronsDown, List } from 'lucide-react'
import { Tooltip } from '../ui/Tooltip'
import { useEscapeCloses } from '../../lib/escape'
import { TruncatedText } from '../ui/TruncatedText'
import { renderStreamTitle, isStandalone } from '../../lib/streamTitle'
import type { SeriesNav } from '../../lib/seriesNav'
import type { StreamFolder } from '../../types'

/** One set of keys on both pages: Ctrl+arrows walk streams, Ctrl+Shift
 *  walks episodes within the series. Up is next (newer), down is previous. */
export const STREAM_NAV_SHORTCUTS = {
  prevStream: 'Ctrl+↓',
  nextStream: 'Ctrl+↑',
  prevEpisode: 'Ctrl+Shift+↓',
  nextEpisode: 'Ctrl+Shift+↑',
} as const

type Variant = 'sidebar' | 'player' | 'player-rail' | 'toolbar'

// One size and look everywhere (2026-10-26): the streams page's detail
// sidebar is the reference, and the group sits on a slightly darker
// field that ties the buttons together. The variant now only
// decides the tooltip side and whether the rail's column layout is used.
const VARIANT: Record<Variant, { side: 'bottom' | 'right' }> = {
  sidebar: { side: 'bottom' },
  player: { side: 'bottom' },
  'player-rail': { side: 'right' },
  toolbar: { side: 'bottom' },
}
const ICON = 13
const BTN = 'p-1 hover-layer'
// The box is drawn as an input (APP-14): the theme's Field color in its
// quieter step, as the fields of the stream sidebar have it, with the
// corners and the border of inputs. In a row it is as high as a dense input.
const GROUP = 'input-shape bg-field-soft border-line'

const BTN_BASE = 'btn-shape text-secondary hover:text-primary transition-colors disabled:dim-30 disabled:cursor-default disabled:hover:text-secondary'

/**
 * Previous/next navigation shared by the stream-detail sidebar header, the
 * player's Selected Stream block (PLR-27), and the thumbnail editor's top
 * bar (THU-19): a stream pair (single
 * chevrons, adjacent streams in the caller's list order) and an episode
 * pair (double chevrons, neighbors within the series) with a jump-to-
 * episode picker once the series has more than two episodes. Up is next
 * (newer), down is previous, on both pairs. The caller decides what
 * "adjacent stream" means (the streams page walks its visible list, the
 * player walks streams that have a video) and what a pick does.
 *
 * Row layout: [prev stream][next stream] · [picker][prev episode][next
 * episode]. Column layout (the player's collapsed rail): picker, next
 * episode, next stream, `children` (the rail's thumbnail), previous
 * stream, previous episode, so each arrow's direction matches its place.
 */
export function StreamNavButtons({
  current, folders, prevStream, nextStream, onPickStream, series, onPickEpisode,
  isEpisodeUnavailable, variant, children, pending,
}: {
  /** Null while the caller is still resolving the open stream in its
   *  list; the buttons are drawn disabled so the group keeps its place. */
  current: StreamFolder | null
  folders: StreamFolder[]
  prevStream: StreamFolder | null
  nextStream: StreamFolder | null
  onPickStream: (f: StreamFolder) => void
  series: SeriesNav
  onPickEpisode: (f: StreamFolder) => void
  /** Episodes the caller cannot open (no video to play); they render
   *  disabled in the picker with a note. The chevrons skip them because
   *  the caller passes an already-filtered `series`. */
  isEpisodeUnavailable?: (f: StreamFolder) => boolean
  variant: Variant
  children?: React.ReactNode
  /** The caller's list has not resolved yet: every button disabled, the
   *  tooltips say so, and nothing opens. The thumbnail editor's top bar
   *  used to draw the group a second or two after the editor, once its
   *  library listing came back (2026-10-26). */
  pending?: boolean
}) {
  const v = VARIANT[variant]
  const column = variant === 'player-rail'
  const btnCls = `${BTN_BASE} ${BTN}`
  const titleOf = (f: StreamFolder) => renderStreamTitle(f, folders).trim() || f.folderName
  const loadingTip = 'Loading the stream list…'

  // Episode group: always drawn, disabled when there is nothing to walk,
  // so the stream pair keeps its place from one stream to the next (it
  // used to jump when a stream without a series hid the pair). The
  // picker only once the chevrons alone would mean many clicks.
  const showEpisodes = true
  const showPicker = !pending && series.siblings.length > 2

  // Jump-to-episode picker: click the List button, pick a row or click
  // outside to close; closes when the current stream changes so a click
  // in one stream cannot leave it open in the next. Portal-rendered so a
  // scrolling, overflow-hidden parent cannot clip it.
  const [pickerOpen, setPickerOpen] = useState(false)
  useEscapeCloses(pickerOpen, () => setPickerOpen(false))
  const anchorRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { setPickerOpen(false) }, [current?.relativePath])
  // Row layouts center the panel on the List button, as the tooltips are
  // centered on theirs (THU-42; right-aligned, the panel ran under the nav
  // rail beside the thumbnail page's top bar). The panel's width depends
  // on its titles, so the center is set once the panel exists, before
  // paint, and clamped 8 px inside the window.
  const panelRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!pickerOpen || column) return
    const el = panelRef.current
    const a = anchorRef.current
    if (!el || !a) return
    const r = a.getBoundingClientRect()
    const w = el.offsetWidth
    const left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), Math.max(8, window.innerWidth - 8 - w))
    el.style.left = `${left}px`
  }, [pickerOpen, column])

  const streamTip = (label: 'Previous' | 'Next', f: StreamFolder | null) =>
    pending ? loadingTip : f ? `${label} stream: ${f.date} · ${titleOf(f)}` : `No ${label.toLowerCase()} stream`
  const episodeTip = (label: 'Previous' | 'Next', f: StreamFolder | null) =>
    pending ? loadingTip : f ? `${label} episode (E${f.meta?.ytEpisode || '?'}): ${titleOf(f)}` : `No ${label.toLowerCase()} episode`

  const prevStreamBtn = (
    <Tooltip content={streamTip('Previous', prevStream)} maxWidth="max-w-sm" side={v.side} shortcut={!pending && prevStream ? STREAM_NAV_SHORTCUTS.prevStream : undefined}>
      <button type="button" onClick={() => prevStream && onPickStream(prevStream)} disabled={pending || !prevStream} className={btnCls} aria-label="Previous stream">
        <ChevronDown size={ICON} />
      </button>
    </Tooltip>
  )
  const nextStreamBtn = (
    <Tooltip content={streamTip('Next', nextStream)} maxWidth="max-w-sm" side={v.side} shortcut={!pending && nextStream ? STREAM_NAV_SHORTCUTS.nextStream : undefined}>
      <button type="button" onClick={() => nextStream && onPickStream(nextStream)} disabled={pending || !nextStream} className={btnCls} aria-label="Next stream">
        <ChevronUp size={ICON} />
      </button>
    </Tooltip>
  )
  const prevEpisodeBtn = showEpisodes && (
    <Tooltip content={episodeTip('Previous', series.prev)} maxWidth="max-w-sm" side={v.side} shortcut={!pending && series.prev ? STREAM_NAV_SHORTCUTS.prevEpisode : undefined}>
      <button type="button" onClick={() => series.prev && onPickEpisode(series.prev)} disabled={pending || !series.prev} className={btnCls} aria-label="Previous episode">
        <ChevronsDown size={ICON} />
      </button>
    </Tooltip>
  )
  const nextEpisodeBtn = showEpisodes && (
    <Tooltip content={episodeTip('Next', series.next)} maxWidth="max-w-sm" side={v.side} shortcut={!pending && series.next ? STREAM_NAV_SHORTCUTS.nextEpisode : undefined}>
      <button type="button" onClick={() => series.next && onPickEpisode(series.next)} disabled={pending || !series.next} className={btnCls} aria-label="Next episode">
        <ChevronsUp size={ICON} />
      </button>
    </Tooltip>
  )
  // Always drawn too, for the same reason as the episode pair: a button
  // that comes and goes between streams moves every button after it
  // (and, in a right-aligned group, the ones before it as well).
  const pickerBtn = (
    <Tooltip content={pending ? loadingTip : showPicker ? 'Jump to episode…' : 'No episodes to jump to'} side={v.side}>
      <button
        ref={anchorRef}
        type="button"
        onClick={() => setPickerOpen(o => !o)}
        disabled={!showPicker}
        className={`${btnCls} ${pickerOpen ? 'bg-fill text-primary' : ''}`}
        aria-label="Jump to episode"
      >
        <List size={ICON} />
      </button>
    </Tooltip>
  )

  // Anchored to the List button's screen rect. Row layouts drop below it
  // (flipping up from the bottom half of the viewport) and right-align to
  // it; the rail opens to the left with its top aligned. Height clamps to
  // the available space either way.
  const picker = pickerOpen && current && anchorRef.current && ReactDOM.createPortal(
    (() => {
      const r = anchorRef.current.getBoundingClientRect()
      let positionStyle: React.CSSProperties
      if (column) {
        positionStyle = {
          position: 'fixed',
          top: Math.max(8, r.top),
          right: Math.max(8, window.innerWidth - r.left + 8),
          zIndex: 61,
          maxHeight: Math.max(160, window.innerHeight - r.top - 12),
        }
      } else {
        // Centered on the button across (the layout effect above sets the
        // exact left once the panel's width is known; this first value is
        // the center for the panel's minimum width, so nothing jumps), and
        // along it opens below the button or above it from the bottom
        // half, clamped 8 px inside the window. One engine for every
        // anchored popup is APP-39; this picker is on its list.
        const dropUp = r.top > window.innerHeight / 2
        const along: React.CSSProperties = dropUp
          ? { bottom: window.innerHeight - r.top + 4, maxHeight: Math.max(160, r.top - 16) }
          : { top: r.bottom + 4, maxHeight: Math.max(160, window.innerHeight - r.bottom - 16) }
        positionStyle = { position: 'fixed', zIndex: 61, maxWidth: Math.min(320, window.innerWidth - 16), left: Math.max(8, r.left + r.width / 2 - 120), ...along }
      }
      return (
        <>
          <div className="fixed inset-0 z-[60]" onClick={() => setPickerOpen(false)} />
          <div ref={panelRef} style={positionStyle} className="bg-panel border-line menu-shape shadow-xl min-w-[240px] max-w-[320px] overflow-y-auto py-1">
            {/* Newest episode at the top, even though siblings is sorted
                ascending for the prev/next semantics; slice() so the
                reverse cannot mutate the caller's list. */}
            {series.siblings.slice().reverse().map(ep => {
              const isCurrent = ep.relativePath === current?.relativePath
              const unavailable = !isCurrent && !!isEpisodeUnavailable?.(ep)
              const disabled = isCurrent || unavailable
              const epNum = ep.meta?.ytEpisode || '?'
              const tone = isCurrent ? 'text-accent-300' : 'text-secondary'
              return (
                <button
                  key={ep.relativePath}
                  type="button"
                  onClick={() => { if (disabled) return; onPickEpisode(ep); setPickerOpen(false) }}
                  disabled={disabled}
                  className={`flex items-baseline gap-2 w-full px-3 py-1 text-xs text-left transition-colors ${
                    isCurrent ? 'bg-accent-900/25 text-accent-300 cursor-default'
                      : unavailable ? 'text-secondary cursor-default'
                      : 'text-label hover-layer'
                  }`}
                >
                  <span className={`tabular-nums shrink-0 w-6 text-right ${tone}`}>{epNum}:</span>
                  <span className={`tabular-nums shrink-0 ${tone}`}>{ep.date}</span>
                  <span className={`shrink-0 ${tone}`}>·</span>
                  <TruncatedText text={titleOf(ep)} className={`truncate ${isCurrent ? 'text-accent-300 font-medium' : unavailable ? 'text-secondary' : 'text-primary'}`} />
                  {unavailable && <span className="shrink-0 text-secondary italic">(no videos)</span>}
                </button>
              )
            })}
          </div>
        </>
      )
    })(),
    document.body,
  )

  if (column) {
    return (
      <div className={`flex flex-col items-center gap-1 p-px ${GROUP}`}>
        {pickerBtn}
        {nextEpisodeBtn}
        {nextStreamBtn}
        {children}
        {prevStreamBtn}
        {prevEpisodeBtn}
        {picker}
      </div>
    )
  }
  return (
    <div className={`input-dense input-frame gap-0.5 ${GROUP}`}>
      {prevStreamBtn}
      {nextStreamBtn}
      {showEpisodes && <span className="w-px h-3.5 bg-line mx-0.5 shrink-0 self-center" aria-hidden />}
      {pickerBtn}
      {prevEpisodeBtn}
      {nextEpisodeBtn}
      {picker}
    </div>
  )
}
