import React, { useLayoutEffect, useRef, useState } from 'react'

/**
 * A floating control strip attached to a rectangle inside a container:
 * centered under the rectangle's bottom edge, flipped INSIDE the rectangle
 * when the container has no room below, and clamped fully into the
 * container when the rectangle's edges run out of view. Measures itself
 * after every render, since both its content and the anchor move (drags,
 * zoom, pan). Used by the player's crop controls and the thumbnail
 * editor's selection tools (THU-28).
 *
 * It keeps clear of what else lies along the container's lower edge
 * (`avoid`: the Player's zoom control and its frame grab buttons, each in a
 * corner): where one of them is in the panel's column, the panel's floor is
 * that thing's top edge and not the container's, so the panel sits above it.
 * Only a container too low for both lets them meet, and there the caller's
 * z-indexes decide which is on top.
 *
 * Its corners and its border are the theme's for what opens beside the
 * thing it belongs to (`menu-shape`); the caller gives the border its color
 * (`border-line`, or the color of the tool the panel belongs to).
 */
export function AnchoredPanel({ anchor, boundsW, boundsH, gap = 6, avoid, className = '', onMouseDown, children }: {
  /** The anchor rect in CONTAINER coordinates (already mapped through any
   *  zoom/pan transform the content sits under). */
  anchor: { x: number; y: number; w: number; h: number }
  boundsW: number
  boundsH: number
  /** Space between the anchor's edge and the panel. */
  gap?: number
  /** Elements along the container's lower edge that the panel stays above
   *  (see the header). They may sit outside the panel's own container, as
   *  long as they are drawn over it; one that is not there yet is `null`. */
  avoid?: readonly (HTMLElement | null)[]
  /** Appended to the panel's base classes: the border's color and the
   *  spacing. No `border` and no `rounded-*`, which the shape gives. */
  className?: string
  /** The panel is usually a SIBLING of a zoom/pan wrapper, so stage
   *  gestures do not bubble to it naturally; callers forward middle-click
   *  here to keep panning available from anywhere on the stage. */
  onMouseDown?: (e: React.MouseEvent) => void
  children: React.ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: 8, top: 8 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const gw = el.offsetWidth
    const gh = el.offsetHeight
    const PAD = 8
    // X: centered on the anchor, clamped into the container.
    let left = anchor.x + anchor.w / 2 - gw / 2
    left = Math.max(PAD, Math.min(left, boundsW - gw - PAD))
    // The floor: the container's lower edge, or the top of whatever in
    // `avoid` stands in the panel's column (measured on the screen, and
    // brought into the container's coordinates).
    let floor = boundsH - PAD
    const host = el.offsetParent
    if (host && avoid) {
      const origin = host.getBoundingClientRect()
      for (const thing of avoid) {
        const box = thing?.getBoundingClientRect()
        if (!box || box.width === 0 || box.height === 0) continue
        const x = box.left - origin.left - host.clientLeft
        const y = box.top - origin.top - host.clientTop
        if (left < x + box.width + gap && left + gw > x - gap) floor = Math.min(floor, y - gap)
      }
    }
    // Y: below the anchor's bottom edge; flip to INSIDE the anchor when
    // there is no room above the floor; the final clamp snaps it to the
    // floor (still anchor-centered in X) when the anchor's bottom edge
    // itself is out of view.
    let top = anchor.y + anchor.h + gap
    if (top + gh > floor) top = anchor.y + anchor.h - gap - gh
    top = Math.max(PAD, Math.min(top, floor - gh))
    setPos(p => (Math.abs(p.left - left) < 0.5 && Math.abs(p.top - top) < 0.5 ? p : { left, top }))
  })
  return (
    <div
      ref={ref}
      className={`absolute z-20 flex items-center menu-shape bg-panel/95 shadow-xl ${className}`}
      style={{ left: pos.left, top: pos.top }}
      onMouseDown={onMouseDown}
    >
      {children}
    </div>
  )
}
