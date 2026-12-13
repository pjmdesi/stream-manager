import React, { useRef, useCallback } from 'react'

// A slider whose value can go past 1, into "overdrive", up to `max`
// (APP-14). From 0 to 1 it is an ordinary amount; past 1 the fainter steps
// of what it sets keep rising until they are full too (themeOverlay.ts,
// themeSurfaces.ts).
//
// The overdrive is not shown until it is used, so nobody lands in it by
// accident. The track is the range from 0 to 1. Dragging on past its right
// end starts the overdrive: a second bar, in the caution color, fills from
// the left over the full first one, as far as the pointer has gone past the
// end (one track's length past it is the whole overdrive).
//
// While that bar shows, the track is the overdrive: a click or a drag
// inside it moves only that bar. Dragging on past the left end takes the
// overdrive away and then pulls the first bar back, as far as the pointer
// has gone past that end; coming back in brings the overdrive back.
//
// So one drag is always one unbroken run of values. The range the drag
// began in lies on the track, and the other one beside it: the overdrive
// to the right of the track, or the range from 0 to 1 to its left.
// (A second form, with the overdrive as a marked zone at the end of one
// track, was tried beside this one on 2026-12-13 and dropped.)

const STEP = 0.01
const snap = (value: number): number => Math.round(value / STEP) * STEP

export function OverdriveSlider({ value, max, onChange, className = '' }: {
  value: number
  /** The end of the overdrive, more than 1. */
  max: number
  onChange: (value: number) => void
  className?: string
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  // Where the pointer is along the track: 0 at its left end, 1 at its right
  // end, less or more outside it.
  const along = useCallback((clientX: number): number => {
    const rect = trackRef.current?.getBoundingClientRect()
    return rect && rect.width ? (clientX - rect.left) / rect.width : 0
  }, [])

  const startDrag = useCallback((e: React.MouseEvent) => {
    if (e.button !== 0) return
    e.preventDefault()
    // Which range lies on the track for this drag: the overdrive if its bar
    // showed when the drag began, else the range from 0 to 1.
    const beganOver = value > 1
    const valueAt = (clientX: number): number => {
      const r = along(clientX)
      if (beganOver) return r >= 0 ? 1 + Math.min(1, r) * (max - 1) : Math.max(0, 1 + r)
      return r <= 1 ? Math.max(0, r) : Math.min(max, 1 + (r - 1) * (max - 1))
    }
    const set = (clientX: number): void => onChange(Math.max(0, Math.min(max, snap(valueAt(clientX)))))
    set(e.clientX)
    const onMove = (me: MouseEvent): void => set(me.clientX)
    const onUp = (me: MouseEvent): void => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      set(me.clientX)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }, [along, max, onChange, value])

  const base = Math.max(0, Math.min(1, value))
  const over = Math.max(0, Math.min(1, (value - 1) / (max - 1)))
  return (
    <div
      ref={trackRef}
      role="slider"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className={`relative flex items-center cursor-pointer h-[10px] ${className}`}
      onMouseDown={startDrag}
    >
      <div className="relative w-full h-1.5 bg-fill rounded-full overflow-hidden pointer-events-none">
        <div className="absolute h-full bg-accent-500" style={{ width: `${base * 100}%` }} />
        <div className="absolute h-full bg-caution-500" style={{ width: `${over * 100}%` }} />
      </div>
    </div>
  )
}
