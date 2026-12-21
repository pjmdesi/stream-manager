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

/** The top left corner of a popup of `width` by `height` beside `anchor`, in
 *  a window of `viewWidth` by `viewHeight`. `gap` is the space between the
 *  two and `pad` the space kept to the window's edges.
 *
 *  Below and above, the popup's right edge lines up with the anchor's, as a
 *  menu under a field does; beside it, the tops line up. If no side has
 *  room (a window smaller than the popup needs), it goes to the side with
 *  the most room and may then reach over the anchor: that is the one case
 *  in which it can.
 *
 *  `avoid` is the panel the anchor sits in, if the popup should stay off
 *  all of it: the popup then goes to the left or the right of that panel,
 *  whichever has more room, and only if neither has any is it placed by the
 *  anchor alone. `prefer` names the side of the panel it takes whenever it
 *  fits there, with more room on the other side or not: a popup opened by
 *  something at the panel's right edge belongs on the right. */
export function placeBeside(anchor: Box, width: number, height: number, viewWidth: number, viewHeight: number, avoid?: Box, gap = 6, pad = 8, prefer?: 'left' | 'right'): PopupPlace {
  const along = { left: clamp(anchor.right - width, pad, Math.max(pad, viewWidth - width - pad)), top: clamp(anchor.top, pad, Math.max(pad, viewHeight - height - pad)) }
  if (avoid) {
    const leftRoom = avoid.left - gap - pad - width, rightRoom = viewWidth - pad - (avoid.right + gap) - width
    if (leftRoom >= 0 || rightRoom >= 0) {
      const toLeft = prefer === 'left' && leftRoom >= 0 ? true : prefer === 'right' && rightRoom >= 0 ? false : leftRoom >= rightRoom
      return toLeft ? { left: avoid.left - gap - width, top: along.top, side: 'left' } : { left: avoid.right + gap, top: along.top, side: 'right' }
    }
  }
  const room: Record<PopupSide, number> = {
    below: viewHeight - pad - (anchor.bottom + gap) - height,
    above: anchor.top - gap - pad - height,
    left: anchor.left - gap - pad - width,
    right: viewWidth - pad - (anchor.right + gap) - width,
  }
  const at = (side: PopupSide): PopupPlace => {
    if (side === 'below') return { left: along.left, top: anchor.bottom + gap, side }
    if (side === 'above') return { left: along.left, top: anchor.top - gap - height, side }
    if (side === 'left') return { left: anchor.left - gap - width, top: along.top, side }
    return { left: anchor.right + gap, top: along.top, side }
  }
  const order: PopupSide[] = ['below', 'above', 'left', 'right']
  const fits = order.find(side => room[side] >= 0)
  if (fits) return at(fits)
  // Nowhere to go whole: the side with the most room, kept inside the window.
  const best = order.reduce((a, b) => (room[b] > room[a] ? b : a))
  const place = at(best)
  return { left: clamp(place.left, pad, Math.max(pad, viewWidth - width - pad)), top: clamp(place.top, pad, Math.max(pad, viewHeight - height - pad)), side: best }
}

/** Whether two boxes share any area. */
export function boxesOverlap(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
}
