import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { placePopup, type PopupAlign, type PopupPlace, type PopupSide, type PopupSideAlign } from '../../../../shared/popupPlacement'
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

interface PopupBase extends Omit<React.HTMLAttributes<HTMLDivElement>, 'children'> {
  /** What the popup belongs to: the element, or a ref to it. The popup
   *  follows it, and a click on it does not count as a click elsewhere, so
   *  the control that opens the popup can close it again. */
  anchor: RefObject<HTMLElement | null> | HTMLElement | null
  /** The sides to try, in this order (src/shared/popupPlacement.ts). */
  sides?: PopupSide[]
  /** How it lines up with the anchor below or above it. */
  align?: PopupAlign
  /** How it lines up with the anchor to its left or right; `room` is the
   *  end of the anchor from which the window has more room. */
  sideAlign?: PopupSideAlign
  /** The space between the anchor and the popup. */
  gap?: number
  /** Stays off the whole panel the anchor sits in, where that panel is
   *  marked `data-popup-avoid` (the theme editor's): the rows around the
   *  anchor stay in reach. `prefer` is the side of the panel it takes when
   *  it fits there. */
  avoidPanel?: boolean
  prefer?: 'left' | 'right'
  /** `anchor`: as wide as the anchor, as a list under a field is (a
   *  `minWidth` in `style` still holds). */
  width?: 'anchor'
  /** For a list that can scroll: the tallest it gets in pixels, or `room`
   *  when only the window limits it. The popup is then never taller than
   *  the room on its side. What scrolls is the caller's choice: the popup
   *  itself (`overflow-y-auto`), or a part of it (the popup a column, that
   *  part `min-h-0 overflow-y-auto`). */
  maxHeight?: number | 'room'
  /** A side counts first only if the popup fits there without being pushed
   *  along it (a tooltip, centered on its control). */
  whole?: boolean
  /** May lie over the window's title bar, as a tooltip does, which takes
   *  no clicks. */
  overTitleBar?: boolean
  /** How the popup knows that its anchor is still in sight, when the rule
   *  below does not fit it: by default, whatever is at the anchor's middle
   *  is a part of the anchor. (A tooltip goes by what is under the pointer:
   *  the middle of what it is on can be covered while the pointer is on
   *  another part of it.) */
  seen?: (anchor: HTMLElement, popup: HTMLElement) => boolean
  /** The part of the anchor the popup is placed by, when that is not all of
   *  it: given the anchor's box, the box to go by. Asked on every frame. (A
   *  tooltip on the long edge of a panel goes by where the pointer is on
   *  that edge.) `onPlace` is told this box. */
  anchorPart?: (anchor: DOMRect) => DOMRect
  /** Called with each new place, for a popup that draws something that
   *  depends on it (a tooltip's arrow). */
  onPlace?: (place: PopupPlace, anchor: DOMRect, popup: HTMLElement) => void
  /** More that counts as inside for a click elsewhere, besides the popup,
   *  what is drawn from inside it, and the anchor. */
  inside?: RefObject<HTMLElement | null>[]
  /** Gets the focus when Escape closes the popup. */
  focusBack?: RefObject<HTMLElement | null>
  /** The popup's element, for an owner that needs it. */
  popRef?: RefObject<HTMLDivElement>
  children: ReactNode
}

export type PopupProps = PopupBase & ({
  /** Called for a click elsewhere, for Escape, and when the anchor is no
   *  longer in sight. The caller takes the popup away. */
  onClose: () => void
  dismiss?: true
} | {
  /** False for a popup whose owner decides when it is there: a click
   *  elsewhere and Escape are the owner's to act on (a tooltip, a card that
   *  shows on hover, a field that shows the popup while it is typed in). */
  dismiss: false
  /** Called when the anchor is no longer in sight. Left out, the popup is
   *  hidden for as long and is back when the anchor is. */
  onClose?: () => void
})

/**
 * THE popup: everything that opens from a control and floats beside it (a
 * menu, a list, a picker) is drawn through this (APP-39).
 *
 * - It is drawn in a portal on the page's body, so no panel it opens from
 *   can cut it off, above dialogs and panels and under tooltips.
 * - Where it goes is the one rule of src/shared/popupPlacement.ts: the first
 *   of `sides` with room, lined up as `align` says, kept inside the window
 *   and under the title bar. A list that can scroll (`maxHeight`) is cut to
 *   the room on its side.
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
export function Popup({ anchor, onClose, sides = ['below', 'above'], align = 'start', sideAlign = 'start', gap = 4, avoidPanel = false, prefer, width, maxHeight, whole, overTitleBar, seen, anchorPart, onPlace, inside, focusBack, dismiss = true, popRef, className = '', style, onClick, children, ...rest }: PopupProps) {
  const ownRef = useRef<HTMLDivElement>(null)
  const ref = popRef ?? ownRef
  // What the frame loop and the listeners go by: always the newest.
  const now = useRef({ anchor, onClose, sides, align, sideAlign, gap, avoidPanel, prefer, width, maxHeight, whole, overTitleBar, seen, anchorPart, onPlace, inside })
  now.current = { anchor, onClose, sides, align, sideAlign, gap, avoidPanel, prefer, width, maxHeight, whole, overTitleBar, seen, anchorPart, onPlace, inside }
  const anchorEl = (): HTMLElement | null => {
    const a = now.current.anchor
    return a instanceof HTMLElement ? a : a?.current ?? null
  }

  // Its place is written to the element itself, on the frame it is found,
  // and not through React's state, which draws a frame later: a popup above
  // its anchor would trail its own height while a list in it is typed in,
  // and every popup its anchor while a panel scrolls. React is given none
  // of these style properties after the first draw, so it does not take
  // them back.
  useLayoutEffect(() => {
    const pop = ref.current
    if (!pop) return
    const written: Record<string, string> = {}
    const write = (key: 'left' | 'top' | 'width' | 'maxHeight' | 'opacity' | 'visibility', value: string): boolean => {
      if (written[key] === value) return false
      written[key] = value
      pop.style[key] = value
      return true
    }
    // Until it has a place it is see-through (and not hidden, which would
    // refuse the focus to a field in it).
    write('opacity', '0')
    let frame = 0
    let unseen = 0
    let told = ''
    const follow = (): void => {
      frame = requestAnimationFrame(follow)
      const el = anchorEl()
      if (!el) return
      const o = now.current
      const box = el.getBoundingClientRect()
      // Scrolled out of its panel or out of the window, or covered by
      // something that opened: whatever is at the anchor's middle is then
      // no part of the anchor, or nothing is. (The popup itself only ever
      // reaches there in a window too small for it, where it must not
      // close itself.)
      const inSight = (): boolean => {
        if (o.seen) return o.seen(el, pop)
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
        return !!hit && (el.contains(hit) || pop.contains(hit))
      }
      if (inSight()) unseen = 0
      else if (++unseen >= OUT_OF_SIGHT_FRAMES) {
        if (o.onClose) o.onClose()
        else write('visibility', 'hidden')
        return
      }
      if (o.width === 'anchor') write('width', `${box.width}px`)
      // What it is placed by: the anchor, or the part of it that was asked for.
      const a = o.anchorPart ? o.anchorPart(box) : box
      const list = o.maxHeight !== undefined
      const place = (): PopupPlace => {
        // Its own size to the part of a pixel: `offsetHeight` is a whole
        // number, which would leave a popup that sits above its anchor up
        // to half a pixel off. A list that scrolls itself is measured by
        // all it holds, whatever it is cut to at the moment.
        const own = pop.getBoundingClientRect()
        return placePopup(a, own.width, own.height + (list ? pop.scrollHeight - pop.clientHeight : 0), window.innerWidth, window.innerHeight, {
          sides: o.sides, align: o.align, sideAlign: o.sideAlign, gap: o.gap, topInset: o.overTitleBar ? 0 : TITLE_BAR, prefer: o.prefer, whole: o.whole,
          avoid: o.avoidPanel ? el.closest('[data-popup-avoid]')?.getBoundingClientRect() : undefined,
          maxHeight: o.maxHeight === 'room' ? Infinity : o.maxHeight,
        })
      }
      let at = place()
      // A list is cut to the room on its side first, and placed by the
      // height it then has (a list of which a part scrolls only shows its
      // height once it is cut).
      if (at.maxHeight !== undefined && write('maxHeight', `${at.maxHeight}px`)) at = place()
      write('left', `${at.left}px`)
      write('top', `${at.top}px`)
      if (o.onPlace) {
        const key = `${at.left},${at.top},${at.side},${a.left},${a.top},${a.width},${a.height}`
        if (key !== told) { told = key; o.onPlace(at, a, pop) }
      }
      write('opacity', '')
      write('visibility', '')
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
      now.current.onClose?.()
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [ref, dismiss])
  useEscapeCloses(dismiss, () => { now.current.onClose?.(); focusBack?.current?.focus() })

  return createPortal(
    <div
      {...rest}
      ref={ref}
      className={`fixed z-[10000] ${className}`}
      // The window's corner until it has been measured and placed, where
      // nothing holds its size in.
      style={{ left: 0, top: 0, ...style }}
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
