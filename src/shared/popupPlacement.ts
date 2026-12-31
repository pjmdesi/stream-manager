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
}

const clamp = (n: number, min: number, max: number): number => Math.max(min, Math.min(n, max))

/** How a popup lines up with its anchor along the side it sits on: its
 *  start edges together (left edges, or tops), its middles, or its end
 *  edges (right edges, or bottoms). */
export type PopupAlign = 'start' | 'center' | 'end'

export interface PlaceOptions {
  /** The sides to try, in this order. The first with room is taken. */
  sides?: PopupSide[]
  /** How it lines up with the anchor when it is below or above it. */
  align?: PopupAlign
  /** How it lines up with the anchor when it is to its left or right. */
  sideAlign?: PopupAlign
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
 *  alone. */
export function placePopup(anchor: Box, width: number, height: number, viewWidth: number, viewHeight: number, options: PlaceOptions = {}): PopupPlace {
  const { sides = ['below', 'above', 'left', 'right'], align = 'end', sideAlign = 'start', gap = 6, pad = 8, topInset = 0, avoid, prefer } = options
  const minTop = pad + topInset
  const lined = (how: PopupAlign, from: number, to: number, size: number): number => (how === 'start' ? from : how === 'end' ? to - size : from + (to - from - size) / 2)
  const inX = (left: number): number => clamp(left, pad, Math.max(pad, viewWidth - width - pad))
  const inY = (top: number): number => clamp(top, minTop, Math.max(minTop, viewHeight - height - pad))
  if (avoid) {
    const leftRoom = avoid.left - gap - pad - width, rightRoom = viewWidth - pad - (avoid.right + gap) - width
    if (leftRoom >= 0 || rightRoom >= 0) {
      const toLeft = prefer === 'left' && leftRoom >= 0 ? true : prefer === 'right' && rightRoom >= 0 ? false : leftRoom >= rightRoom
      const top = inY(lined(sideAlign, anchor.top, anchor.bottom, height))
      return toLeft ? { left: avoid.left - gap - width, top, side: 'left' } : { left: avoid.right + gap, top, side: 'right' }
    }
  }
  const room: Record<PopupSide, number> = {
    below: viewHeight - pad - (anchor.bottom + gap) - height,
    above: anchor.top - gap - minTop - height,
    left: anchor.left - gap - pad - width,
    right: viewWidth - pad - (anchor.right + gap) - width,
  }
  const at = (side: PopupSide): PopupPlace => {
    if (side === 'below') return { left: inX(lined(align, anchor.left, anchor.right, width)), top: anchor.bottom + gap, side }
    if (side === 'above') return { left: inX(lined(align, anchor.left, anchor.right, width)), top: anchor.top - gap - height, side }
    if (side === 'left') return { left: anchor.left - gap - width, top: inY(lined(sideAlign, anchor.top, anchor.bottom, height)), side }
    return { left: anchor.right + gap, top: inY(lined(sideAlign, anchor.top, anchor.bottom, height)), side }
  }
  const fits = sides.find(side => room[side] >= 0)
  if (fits) return at(fits)
  // Nowhere to go whole: the side with the most room, kept inside the window.
  const best = sides.reduce((a, b) => (room[b] > room[a] ? b : a))
  const place = at(best)
  return { left: inX(place.left), top: inY(place.top), side: best }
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
