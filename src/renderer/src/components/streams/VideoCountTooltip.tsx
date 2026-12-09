import React, { useState, useEffect, useRef, useLayoutEffect } from 'react'
import ReactDOM from 'react-dom'
import { VideoRow } from '../ui/VideoRow'
import { getCachedHydration, rememberHydration, stalePaths, subscribeHydration } from '../../lib/hydrationCache'
import { videoMapKey } from '../../lib/videoMapKey'

export function VideoCountTooltip({ videos, videoMap, folderPath, cloudSyncActive, onVideoClick, children }: { videos: string[]; videoMap?: Record<string, import('../../types').VideoEntry>; folderPath: string; cloudSyncActive: boolean; onVideoClick?: (path: string) => void; children: React.ReactNode }) {
  const [visible, setVisible] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number; maxHeight?: number; maxWidth?: number }>({ top: 0, left: 0 })
  // Per-file hydration, re-checked on every hover (a cached duration says
  // nothing about a file's *current* local/offloaded state). VideoRow handles
  // its own duration/encoding probing from here. Seeded from the shared
  // cross-surface cache so a re-hover (or a hover after the stream's been
  // opened) shows the last-known cloud icons immediately instead of re-spinning.
  const [localStatus, setLocalStatus] = useState<Record<string, boolean>>(() => getCachedHydration(videos))
  const anchorRef = useRef<HTMLDivElement>(null)
  const tooltipRef = useRef<HTMLDivElement>(null)
  // Grace timer for crossing the 6px anchor→tooltip gap. The old instant
  // close on mouseleave made the tooltip's click rows nearly unreachable —
  // leaving the anchor killed it before the pointer arrived.
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const cancelClose = () => {
    if (closeTimerRef.current) { clearTimeout(closeTimerRef.current); closeTimerRef.current = null }
  }
  const scheduleClose = () => {
    cancelClose()
    closeTimerRef.current = setTimeout(() => { setVisible(false); closeTimerRef.current = null }, 150)
  }
  useEffect(() => cancelClose, [])

  // Mirror shared-cache status changes into this tooltip's state while mounted
  // — the files grid's check (or a completed download) keeps our icons honest
  // without a hover-time re-check.
  useEffect(() => {
    const mine = new Set(videos)
    return subscribeHydration((path, isLocal) => {
      if (!mine.has(path)) return
      setLocalStatus(prev => prev[path] === isLocal ? prev : { ...prev, [path]: isLocal })
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videos.join('|')])

  // Initial position: just below the anchor. useLayoutEffect repositions if it overflows.
  const show = async () => {
    if (!anchorRef.current) return
    cancelClose()
    const rect = anchorRef.current.getBoundingClientRect()
    setPos({ top: rect.bottom + 6, left: rect.left })
    setVisible(true)

    if (videos.length === 0) return
    // Adopt whatever the shared cache already knows (the sidebar's grid may
    // have just verified these), then re-check only the paths whose status is
    // missing or older than the shared TTL — hovering right after opening the
    // sidebar shouldn't repeat the exact check the grid just ran.
    const cached = getCachedHydration(videos)
    if (Object.keys(cached).length) setLocalStatus(prev => ({ ...prev, ...cached }))
    const toCheck = stalePaths(videos)
    if (toCheck.length === 0) return
    const localFlags = await window.api.checkLocalFiles(toCheck)
    const updates: Record<string, boolean> = {}
    toCheck.forEach((v, i) => { updates[v] = !!localFlags[i] })
    rememberHydration(updates)
    setLocalStatus(prev => ({ ...prev, ...updates }))
  }

  // After the tooltip renders, fit it inside the viewport. Vertically: flip
  // above the anchor if there's no room below; cap height + scroll if neither
  // side has enough. Horizontally: the tooltip grows with its content (no
  // hard cap on width), but if the natural width pushes it off-screen we
  // shift it leftward and impose a maxWidth that triggers filename
  // truncation only as a last resort.
  useLayoutEffect(() => {
    if (!visible || !anchorRef.current || !tooltipRef.current) return
    const anchor = anchorRef.current.getBoundingClientRect()
    // Use scrollHeight/scrollWidth, not getBoundingClientRect, for the
    // cap decisions. The bounding rect returns the *clamped* size when
    // maxHeight/maxWidth is already applied — using it caused an
    // infinite update loop on tall tooltips:
    //   iter 1: natural height 800 > space 600 → apply maxHeight=600
    //   iter 2: rect height now 600, fits in space → drop maxHeight
    //   iter 3: natural height 800 again → re-apply cap → loop
    // scrollHeight/scrollWidth always report the natural content size
    // regardless of the cap, so the decision stays stable.
    const tipNaturalHeight = tooltipRef.current.scrollHeight
    const tipNaturalWidth = tooltipRef.current.scrollWidth
    const vw = window.innerWidth
    const vh = window.innerHeight
    const GAP = 6
    const PAD = 8

    // Vertical
    const spaceBelow = vh - anchor.bottom - GAP - PAD
    const spaceAbove = anchor.top - GAP - PAD
    const next: { top: number; left: number; maxHeight?: number; maxWidth?: number } = { top: anchor.bottom + GAP, left: anchor.left }
    if (tipNaturalHeight <= spaceBelow) {
      next.top = anchor.bottom + GAP
    } else if (tipNaturalHeight <= spaceAbove) {
      next.top = anchor.top - tipNaturalHeight - GAP
    } else if (spaceBelow >= spaceAbove) {
      next.top = anchor.bottom + GAP
      next.maxHeight = Math.max(80, spaceBelow)
    } else {
      next.maxHeight = Math.max(80, spaceAbove)
      next.top = anchor.top - next.maxHeight - GAP
    }

    // Horizontal — clamp left so the tooltip stays on-screen, then cap
    // width if there still isn't enough room. The filename column inside
    // is `1fr` with `truncate`, so it only ellipsises when the grid is
    // forced narrower than its natural content width.
    const maxAvailWidth = vw - PAD * 2
    if (tipNaturalWidth > maxAvailWidth) next.maxWidth = maxAvailWidth
    const effectiveWidth = Math.min(tipNaturalWidth, next.maxWidth ?? tipNaturalWidth)
    if (anchor.left + effectiveWidth > vw - PAD) {
      next.left = Math.max(PAD, vw - effectiveWidth - PAD)
    }

    if (
      next.top !== pos.top ||
      next.left !== pos.left ||
      next.maxHeight !== pos.maxHeight ||
      next.maxWidth !== pos.maxWidth
    ) setPos(next)
  }, [visible, videos.length, localStatus, pos.top, pos.left, pos.maxHeight, pos.maxWidth])

  if (videos.length === 0) return <>{children}</>

  return (
    <>
      <div ref={anchorRef} onMouseEnter={show} onMouseLeave={scheduleClose}>
        {children}
      </div>
      {visible && ReactDOM.createPortal(
        <div
          ref={tooltipRef}
          style={{
            position: 'fixed',
            top: pos.top,
            left: pos.left,
            zIndex: 9999,
            maxHeight: pos.maxHeight,
            maxWidth: pos.maxWidth,
            overflowY: pos.maxHeight ? 'auto' : undefined,
          }}
          className="bg-navy-700 border border-white/10 rounded-lg shadow-xl p-1.5 min-w-[320px] max-w-[460px] flex flex-col gap-0.5"
          onMouseEnter={cancelClose}
          onMouseLeave={scheduleClose}
          // Portals bubble through the REACT tree, not the DOM — without this
          // stop, a row click inside the tooltip also fired the stream row's
          // own click handler and toggled the sidebar.
          onClick={e => e.stopPropagation()}
        >
          {/* Each video is a shared VideoRow (thumbnail + filename + encoding /
              timecode / size + hydration). Clicking a row hands the path to
              onVideoClick (streams page: open the sidebar + flash the file in
              the media grid) — direct file access stays behind the sidebar's
              Open Folder button by design. */}
          {videos.map(v => {
            const name = v.split(/[\\/]/).pop() ?? v
            const relKey = videoMapKey(folderPath, v)
            // For nested files (clips/, recordings/, …), show the sub-folder
            // path so the user can tell which file is which.
            const display = relKey.includes('/') ? relKey : name
            return (
              <VideoRow
                key={v}
                path={v}
                displayName={display}
                entry={videoMap?.[relKey]}
                isLocal={localStatus[v]}
                cloudSyncActive={cloudSyncActive}
                onClick={onVideoClick ? () => { setVisible(false); onVideoClick(v) } : undefined}
              />
            )
          })}
        </div>,
        document.body
      )}
    </>
  )
}
