// Where a popup goes beside the thing it belongs to (APP-70).
//
// The color picker opens beside its color field and may never cover it: the
// field's swatch is where the picked color and its opacity show. So the
// popup goes below the field when there is room, else above it, else to
// one side, and is then pushed along that side until it is inside the
// window. Moving it along the side it sits on cannot bring it over the
// field.
//
// A field can sit in a small panel of its own, such as the theme editor's,
// where the rows around it are the next thing the user wants (a ramp's
// other two colors). The popup is then kept off the whole panel: it goes
// beside the panel, at the field's height, when the window has room there.
//
// Kept apart from the component so the rule can be tested.

export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

export type PopupSide = 'below' | 'above' | 'left' | 'right'

export interface PopupPlace {
  left: number
  top: number
  side: PopupSide
  /** For a list that can scroll (`maxHeight` in the options): how tall it
   *  may be where it was placed. */
  maxHeight?: number
}

const clamp = (n: number, min: number, max: number): number => Math.max(min, Math.min(n, max))

/** How a popup lines up with its anchor along the side it sits on: its
 *  start edges together (left edges, or tops), its middles, or its end
 *  edges (right edges, or bottoms). */
export type PopupAlign = 'start' | 'center' | 'end'

/** How a popup lines up with its anchor when it sits to its left or right:
 *  as above, or `room`, the end of the anchor from which the window has
 *  more room. That is tops together in the upper part of the window and
 *  bottoms together in the lower part, so the popup grows to where the room
 *  is. */
export type PopupSideAlign = PopupAlign | 'room'

export interface PlaceOptions {
  /** The sides to try, in this order. The first with room is taken. */
  sides?: PopupSide[]
  /** How it lines up with the anchor when it is below or above it. */
  align?: PopupAlign
  /** How it lines up with the anchor when it is to its left or right. */
  sideAlign?: PopupSideAlign
  /** The space between the anchor and the popup. */
  gap?: number
  /** The space kept to the window's edges. */
  pad?: number
  /** Kept free at the window's top on top of `pad`: the title bar, which
   *  is part of the page in this app's window. */
  topInset?: number
  /** The panel the anchor sits in, if the popup should stay off all of it. */
  avoid?: Box
  /** The side of `avoid` it takes whenever it fits there. */
  prefer?: 'left' | 'right'
  /** For a list that can scroll: the tallest it gets, or Infinity when only
   *  the window limits it. `height` is then what the list would take with
   *  nothing holding it in, and the answer's `maxHeight` says how tall it may
   *  be where it was placed. */
  maxHeight?: number
  /** A side counts first only if the popup fits there as it lines up,
   *  without being pushed along it: a tooltip, which is centered on its
   *  control and would sooner change sides than leave the middle. Where no
   *  side takes it whole, it goes on as any popup does. */
  whole?: boolean
}

/** The top left corner of a popup of `width` by `height` at `anchor`, in a
 *  window of `viewWidth` by `viewHeight`: THE one rule for where a popup
 *  goes (APP-39). Every popup that opens from a control is placed by it.
 *
 *  The popup goes to the first of `sides` that has room for it, lined up
 *  with the anchor as `align` says, and is then pushed along that side until
 *  it is inside the window; moving it along the side it sits on cannot
 *  bring it over the anchor. If no side has room (a window smaller than the
 *  popup needs), it goes to the one of `sides` with the most room and may
 *  then reach over the anchor: that is the one case in which it can.
 *
 *  With `avoid`, the popup goes to the left or the right of that panel,
 *  whichever has more room (or `prefer`, when it fits there), at the
 *  anchor's height, and only if neither has any is it placed by the anchor
 *  alone.
 *
 *  With `maxHeight`, the popup is a list that can scroll. It is never
 *  taller than the room on its side, so it is never pushed over its anchor
 *  or out of the window: beside the anchor it stays lined up with it and is
 *  cut to the room from there. Below and above, a list with a tallest size
 *  is judged by that size and not by what it holds right now, so that it
 *  does not change sides while it is typed in; a list with none (Infinity)
 *  is judged by all it holds. */
export function placePopup(anchor: Box, width: number, height: number, viewWidth: number, viewHeight: number, options: PlaceOptions = {}): PopupPlace {
  const { sides = ['below', 'above', 'left', 'right'], align = 'end', sideAlign = 'start', gap = 6, pad = 8, topInset = 0, avoid, prefer, maxHeight, whole = false } = options
  const minTop = pad + topInset, maxBottom = viewHeight - pad
  const lined = (how: PopupAlign, from: number, to: number, size: number): number => (how === 'start' ? from : how === 'end' ? to - size : from + (to - from - size) / 2)
  const inX = (left: number): number => clamp(left, pad, Math.max(pad, viewWidth - width - pad))
  const inY = (top: number, tall: number): number => clamp(top, minTop, Math.max(minTop, maxBottom - tall))
  // Beside the anchor: the end of it the popup lines up with.
  const beside: PopupAlign = sideAlign === 'room' ? (maxBottom - anchor.top >= anchor.bottom - minTop ? 'start' : 'end') : sideAlign
  if (avoid) {
    const leftRoom = avoid.left - gap - pad - width, rightRoom = viewWidth - pad - (avoid.right + gap) - width
    if (leftRoom >= 0 || rightRoom >= 0) {
      const toLeft = prefer === 'left' && leftRoom >= 0 ? true : prefer === 'right' && rightRoom >= 0 ? false : leftRoom >= rightRoom
      const top = inY(lined(beside, anchor.top, anchor.bottom, height), height)
      return toLeft ? { left: avoid.left - gap - width, top, side: 'left' } : { left: avoid.right + gap, top, side: 'right' }
    }
  }
  // The height that is free on each side: below and above the anchor, and
  // beside it from the end the popup lines up with.
  const freeBeside = beside === 'start' ? maxBottom - Math.max(minTop, anchor.top) : beside === 'end' ? Math.min(maxBottom, anchor.bottom) - minTop : maxBottom - minTop
  const free: Record<PopupSide, number> = { below: maxBottom - (anchor.bottom + gap), above: anchor.top - gap - minTop, left: freeBeside, right: freeBeside }
  // What a side below or above must have room for.
  const want = maxHeight !== undefined && Number.isFinite(maxHeight) ? maxHeight : height
  const room: Record<PopupSide, number> = {
    below: free.below - want,
    above: free.above - want,
    left: anchor.left - gap - pad - width,
    right: viewWidth - pad - (anchor.right + gap) - width,
  }
  const at = (side: PopupSide): PopupPlace => {
    // A list is cut to the room on its side; anything else is as tall as it is.
    const cap = maxHeight === undefined ? undefined : Math.max(0, Math.min(maxHeight, free[side]))
    const tall = cap === undefined ? height : Math.min(height, cap)
    const list = cap === undefined ? {} : { maxHeight: cap }
    if (side === 'below') return { left: inX(lined(align, anchor.left, anchor.right, width)), top: anchor.bottom + gap, side, ...list }
    if (side === 'above') return { left: inX(lined(align, anchor.left, anchor.right, width)), top: anchor.top - gap - tall, side, ...list }
    const top = cap === undefined || beside === 'center' ? inY(lined(beside, anchor.top, anchor.bottom, tall), tall)
      : beside === 'start' ? Math.max(minTop, anchor.top) : Math.min(maxBottom, anchor.bottom) - tall
    return { left: side === 'left' ? anchor.left - gap - width : anchor.right + gap, top, side, ...list }
  }
  // Whether the popup, lined up as asked, is inside the window along a side.
  const unpushed = (side: PopupSide): boolean => {
    if (side === 'below' || side === 'above') { const left = lined(align, anchor.left, anchor.right, width); return left >= pad && left + width <= viewWidth - pad }
    const top = lined(beside, anchor.top, anchor.bottom, height)
    return top >= minTop && top + height <= maxBottom
  }
  const fits = (whole ? sides.find(side => room[side] >= 0 && unpushed(side)) : undefined) ?? sides.find(side => room[side] >= 0)
  if (fits) return at(fits)
  // Nowhere to go whole: the side with the most room, kept inside the window.
  const best = sides.reduce((a, b) => (room[b] > room[a] ? b : a))
  const place = at(best)
  return { ...place, left: inX(place.left), top: maxHeight === undefined ? inY(place.top, height) : place.top }
}

/** A popup beside its anchor that may never cover it (the color picker
 *  beside its color field): below when there is room, else above, else to
 *  one side. Below and above, the popup's right edge lines up with the
 *  anchor's, as a menu under a field does; beside it, the tops line up.
 *  `placePopup` with those choices. */
export function placeBeside(anchor: Box, width: number, height: number, viewWidth: number, viewHeight: number, avoid?: Box, gap = 6, pad = 8, prefer?: 'left' | 'right'): PopupPlace {
  return placePopup(anchor, width, height, viewWidth, viewHeight, { avoid, gap, pad, prefer })
}

/** Whether two boxes share any area. */
export function boxesOverlap(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
}
