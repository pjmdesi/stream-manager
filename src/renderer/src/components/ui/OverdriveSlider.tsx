import React, { useRef, useCallback } from 'react'

// A slider whose value can go past 1, into "overdrive", up to `max`
// (APP-14). From 0 to 1 it is an ordinary amount; past 1 the fainter steps
// of what it sets keep rising until they are full too (themeOverlay.ts,
// themeSurfaces.ts).
//
// ON TRIAL in two forms, shown one above the other in the theme editor, so
// they can be compared by hand. One of them goes, or both do.
//
// - `lap`: the track is the range from 0 to 1. Dragging on past its right
//   end starts the overdrive: a second bar, in the caution color, fills
//   from the left over the full first one, as far as the pointer has gone
//   past the end (one track's length past it is the whole overdrive). While
//   that bar shows, a click or a drag inside the track moves only it.
//   Dragging out past the left end leaves the overdrive: the value rests at
//   1 until the button is let go, and the next drag moves the first bar
//   again.
// - `zone`: one track holds both ranges. The first part is 0 to 1 and the
//   rest, past a mark, is the overdrive, filled in the caution color.

const STEP = 0.01
/** How much of the `zone` track the range from 0 to 1 takes. */
const ZONE_SPLIT = 0.7

const snap = (value: number): number => Math.round(value / STEP) * STEP

export function OverdriveSlider({ value, max, onChange, variant, className = '' }: {
  value: number
  /** The end of the overdrive, more than 1. */
  max: number
  onChange: (value: number) => void
  variant: 'lap' | 'zone'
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
    // `lap` only: the drag began with the overdrive bar showing, and whether
    // it has since left it past the left end.
    const beganOver = value > 1
    let left = false
    const valueAt = (clientX: number): number => {
      const r = along(clientX)
      if (variant === 'zone') {
        const p = Math.max(0, Math.min(1, r))
        return p <= ZONE_SPLIT ? p / ZONE_SPLIT : 1 + ((p - ZONE_SPLIT) / (1 - ZONE_SPLIT)) * (max - 1)
      }
      if (beganOver) {
        if (left) return 1
        if (r < 0) { left = true; return 1 }
        return 1 + Math.min(1, r) * (max - 1)
      }
      if (r <= 1) return Math.max(0, r)
      return Math.min(max, 1 + (r - 1) * (max - 1))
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
  }, [along, max, onChange, value, variant])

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
        {variant === 'lap' ? (
          <>
            <div className="absolute h-full bg-accent-500" style={{ width: `${base * 100}%` }} />
            <div className="absolute h-full bg-caution-500" style={{ width: `${over * 100}%` }} />
          </>
        ) : (
          <>
            <div className="absolute h-full bg-accent-500" style={{ width: `${base * ZONE_SPLIT * 100}%` }} />
            <div className="absolute h-full bg-caution-500" style={{ left: `${ZONE_SPLIT * 100}%`, width: `${over * (1 - ZONE_SPLIT) * 100}%` }} />
            {/* The mark where 1 is and the overdrive begins. */}
            <div className="absolute h-full w-px bg-strong" style={{ left: `${ZONE_SPLIT * 100}%` }} />
          </>
        )}
      </div>
    </div>
  )
}
