import React, { useState, useEffect, useRef } from 'react'
import { Popup } from '../ui/Popup'
import { VideoRow } from '../ui/VideoRow'
import { getCachedHydration, rememberHydration, stalePaths, subscribeHydration } from '../../lib/hydrationCache'
import { videoMapKey } from '../../lib/videoMapKey'
import { shownPath } from '../../lib/shownPath'

export function VideoCountTooltip({ videos, videoMap, folderPath, cloudSyncActive, onVideoClick, children }: { videos: string[]; videoMap?: Record<string, import('../../types').VideoEntry>; folderPath: string; cloudSyncActive: boolean; onVideoClick?: (path: string) => void; children: React.ReactNode }) {
  const [visible, setVisible] = useState(false)
  // Per-file hydration, re-checked on every hover (a cached duration says
  // nothing about a file's *current* local/offloaded state). VideoRow handles
  // its own duration/encoding probing from here. Seeded from the shared
  // cross-surface cache so a re-hover (or a hover after the stream's been
  // opened) shows the last-known cloud icons immediately instead of re-spinning.
  const [localStatus, setLocalStatus] = useState<Record<string, boolean>>(() => getCachedHydration(videos))
  const anchorRef = useRef<HTMLDivElement>(null)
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

  const show = async () => {
    if (!anchorRef.current) return
    cancelClose()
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

  if (videos.length === 0) return <>{children}</>

  return (
    <>
      <div ref={anchorRef} onMouseEnter={show} onMouseLeave={scheduleClose}>
        {children}
      </div>
      {visible && (
        // A card under the count, their left edges together (ui/Popup.tsx):
        // above it when all its rows have room only there, pushed to the
        // left where it would run out of the window, and cut to the room it
        // has, with a scroll, when it fits on neither side. It shows on
        // hover, so a click elsewhere and Escape are not what closes it.
        // (A click in it does not reach the stream row it hangs from, which
        // would toggle the sidebar: the popup keeps its clicks.)
        <Popup
          anchor={anchorRef}
          dismiss={false}
          onClose={() => setVisible(false)}
          gap={6}
          maxHeight="room"
          className="bg-panel border-line menu-shape shadow-xl p-1.5 min-w-[320px] max-w-[460px] flex flex-col gap-0.5 overflow-y-auto"
          onMouseEnter={cancelClose}
          onMouseLeave={scheduleClose}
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
            const display = relKey.includes('/') ? shownPath(relKey) : name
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
        </Popup>
      )}
    </>
  )
}
