// Where a turn of the mouse wheel lands when a view has zooms that matter
// (PLR-25): the steps of the zoom control and Fit (ui/ZoomControl.tsx), on
// the thumbnail editor's canvas and on the Player's stage.

/** Two zooms this close are the same zoom. */
export const SAME_ZOOM = 0.001

/** A stop this close to where the zoom is counts as where it is: a share of
 *  the zoom. A turn of the wheel is 12 to 15 percent, and a turn that moves
 *  the picture by a hair (Fit at 74.6% and a step at 75%) reads as a wheel
 *  that did nothing. */
const NEAR = 0.03

/** The zoom a turn of the wheel lands on: `to`, or the first of `stops` the
 *  zoom passes on its way there from `from`. Landing on a stop counts as
 *  passing it. A stop the zoom is on already, or right beside, does not hold
 *  it, so the next turn moves on. All in one unit, whichever the caller
 *  counts zoom in. */
export function snapZoom(from: number, to: number, stops: readonly number[]): number {
  const up = to > from
  const passed = stops.filter(stop => (up
    ? stop > from * (1 + NEAR) && stop <= to + SAME_ZOOM
    : stop < from * (1 - NEAR) && stop >= to - SAME_ZOOM))
  if (passed.length === 0) return to
  return up ? Math.min(...passed) : Math.max(...passed)
}
