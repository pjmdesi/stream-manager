import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { placePopup, type PopupAlign, type PopupSide } from '../../../../shared/popupPlacement'
import { useEscapeCloses } from '../../lib/escape'

/** The window's title bar is part of the page (the `top-10` rule of the
 *  style guide): a popup stays under it. */
const TITLE_BAR = 40

/** The frames in a row on which the anchor must be out of sight before the
 *  popup closes. One such frame is not yet "gone": an anchor that is placed
 *  by state of its own (the tools under the Player's crop region) is a frame
 *  behind when the window changes size, and for that frame something else
 *  is drawn where it still says it is. */
const OUT_OF_SIGHT_FRAMES = 3

export interface PopupProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'children'> {
  /** What the popup belongs to: the element, or a ref to it. The popup
   *  follows it, and a click on it does not count as a click elsewhere, so
   *  the control that opens the popup can close it again. */
  anchor: RefObject<HTMLElement | null> | HTMLElement | null
  /** Called for a click elsewhere, for Escape, and when the anchor is no
   *  longer in sight. The caller takes the popup away. */
  onClose: () => void
  /** The sides to try, in this order (src/shared/popupPlacement.ts). */
  sides?: PopupSide[]
  /** How it lines up with the anchor below or above it. */
  align?: PopupAlign
  /** How it lines up with the anchor to its left or right. */
  sideAlign?: PopupAlign
  /** The space between the anchor and the popup. */
  gap?: number
  /** Stays off the whole panel the anchor sits in, where that panel is
   *  marked `data-popup-avoid` (the theme editor's): the rows around the
   *  anchor stay in reach. `prefer` is the side of the panel it takes when
   *  it fits there. */
  avoidPanel?: boolean
  prefer?: 'left' | 'right'
  /** `anchor`: as wide as the anchor, as a list under a field is. */
  width?: 'anchor'
  /** More that counts as inside for a click elsewhere, besides the popup,
   *  what is drawn from inside it, and the anchor. */
  inside?: RefObject<HTMLElement | null>[]
  /** Gets the focus when Escape closes the popup. */
  focusBack?: RefObject<HTMLElement | null>
  /** False for a popup whose owner closes it on a click elsewhere and on
   *  Escape itself (`usePopupDismiss`). */
  dismiss?: boolean
  /** The popup's element, for an owner that needs it. */
  popRef?: RefObject<HTMLDivElement>
  children: ReactNode
}

/**
 * THE popup: everything that opens from a control and floats beside it (a
 * menu, a list, a picker) is drawn through this (APP-39).
 *
 * - It is drawn in a portal on the page's body, so no panel it opens from
 *   can cut it off, above dialogs and panels and under tooltips.
 * - Where it goes is the one rule of src/shared/popupPlacement.ts: the first
 *   of `sides` with room, lined up as `align` says, kept inside the window
 *   and under the title bar.
 * - It follows its anchor. The anchor can move under it (a panel that
 *   scrolls or is dragged, a window that is resized, a layout that
 *   changes), so the popup looks where the anchor is on every frame. If the
 *   anchor is no longer in sight, the popup closes.
 * - A click elsewhere closes it, and so does Escape (lib/escape.ts), before
 *   a dialog it is in.
 *
 * It brings no look of its own: the caller's classes give the panel, its
 * padding, and its size, so a menu, a picker, and a list can differ. It
 * exists only while it is open; the owner draws it then and takes it away
 * in `onClose`.
 *
 * A popup with no width of its own is as wide as its content, measured
 * with nothing around it to hold it in. Rows that are plain buttons then
 * count side by side, and the popup comes out as wide as all of them in one
 * line: a menu of such rows takes `flex flex-col` (as wide as its widest
 * row) or a width.
 */
export function Popup({ anchor, onClose, sides = ['below', 'above'], align = 'start', sideAlign = 'start', gap = 4, avoidPanel = false, prefer, width, inside, focusBack, dismiss = true, popRef, className = '', style, onClick, children, ...rest }: PopupProps) {
  const ownRef = useRef<HTMLDivElement>(null)
  const ref = popRef ?? ownRef
  const [pos, setPos] = useState<{ left: number; top: number; width?: number } | null>(null)
  // What the frame loop and the listeners go by: always the newest.
  const now = useRef({ anchor, onClose, sides, align, sideAlign, gap, avoidPanel, prefer, width, inside })
  now.current = { anchor, onClose, sides, align, sideAlign, gap, avoidPanel, prefer, width, inside }
  const anchorEl = (): HTMLElement | null => {
    const a = now.current.anchor
    return a instanceof HTMLElement ? a : a?.current ?? null
  }

  useLayoutEffect(() => {
    let frame = 0
    let last = ''
    let unseen = 0
    const follow = (): void => {
      frame = requestAnimationFrame(follow)
      const el = anchorEl(), pop = ref.current
      if (!el || !pop) return
      const o = now.current
      const a = el.getBoundingClientRect()
      // Its own size to the part of a pixel: `offsetHeight` is a whole
      // number, which would leave a popup that sits above its anchor up to
      // half a pixel off.
      const own = pop.getBoundingClientRect()
      const asWide = o.width === 'anchor' ? a.width : undefined
      const place = placePopup(a, asWide ?? own.width, own.height, window.innerWidth, window.innerHeight, {
        sides: o.sides, align: o.align, sideAlign: o.sideAlign, gap: o.gap, topInset: TITLE_BAR, prefer: o.prefer,
        avoid: o.avoidPanel ? el.closest('[data-popup-avoid]')?.getBoundingClientRect() : undefined,
      })
      // Scrolled out of its panel or out of the window, or covered by
      // something that opened: whatever is at the anchor's middle is then
      // no part of the anchor, or nothing is. (The popup itself only ever
      // reaches there in a window too small for it, where it must not
      // close itself.)
      const hit = document.elementFromPoint(a.left + a.width / 2, a.top + a.height / 2)
      if (hit && (el.contains(hit) || pop.contains(hit))) unseen = 0
      else if (++unseen >= OUT_OF_SIGHT_FRAMES) { o.onClose(); return }
      const key = `${place.left},${place.top},${asWide ?? ''}`
      if (key !== last) { last = key; setPos({ left: place.left, top: place.top, width: asWide }) }
    }
    follow()
    return () => cancelAnimationFrame(frame)
  }, [ref])

  // A click elsewhere. What is drawn from inside the popup (a popup of its
  // own, in a portal of its own) is inside it for React, though not on the
  // page: a press that comes up through the popup is noted on its way and
  // is no click elsewhere.
  const pressedInside = useRef(false)
  useEffect(() => {
    if (!dismiss) return
    const onDown = (e: MouseEvent): void => {
      if (pressedInside.current) return
      const t = e.target as Node
      if (ref.current?.contains(t) || anchorEl()?.contains(t)) return
      if (now.current.inside?.some(r => r.current?.contains(t))) return
      now.current.onClose()
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [ref, dismiss])
  useEscapeCloses(dismiss, () => { now.current.onClose(); focusBack?.current?.focus() })

  return createPortal(
    <div
      {...rest}
      ref={ref}
      className={`fixed z-[10000] ${className}`}
      // Out of sight until it has been measured and placed.
      style={{ ...style, ...(pos ? { left: pos.left, top: pos.top, ...(pos.width !== undefined ? { width: pos.width } : {}) } : { left: 0, top: 0, visibility: 'hidden' }) }}
      // The note lasts for this one press: it is taken back right after, heard at the document or not.
      onMouseDownCapture={e => { pressedInside.current = true; setTimeout(() => { pressedInside.current = false }, 0); rest.onMouseDownCapture?.(e) }}
      // The popup is drawn elsewhere on the page but is a child of its
      // owner for React, whose click handler is not meant for it.
      onClick={e => { onClick?.(e); e.stopPropagation() }}
    >
      {children}
    </div>,
    document.body,
  )
}
