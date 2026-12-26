import type { CornerShape } from '../../../../shared/themeShapes'

/** Each kind of corner as a line: the top left corner of a box, from its
 *  left edge up and around to its top edge. Turned by quarters, the same
 *  drawing stands for the other three corners. */
const CORNER_PATHS: Record<CornerShape, string> = {
  round: 'M3 14V9a6 6 0 0 1 6-6h5',
  squircle: 'M3 14v-3.5C3 4.5 4.5 3 10.5 3H14',
  bevel: 'M3 14V9l6-6h5',
  scoop: 'M3 14V9a6 6 0 0 0 6-6h5',
  notch: 'M3 14V9h6V3h5',
}

/** The name of each kind of corner, and what it is, for a switch between
 *  them (the theme editor's corners, a rectangle of the thumbnail editor). */
export const CORNER_SHAPE_TITLES: Record<CornerShape, string> = { round: 'Round', squircle: 'Squircle', bevel: 'Bevel', scoop: 'Scoop', notch: 'Notch' }
export const CORNER_SHAPE_TIPS: Record<CornerShape, string> = {
  round: 'Round: the usual rounded corner',
  squircle: 'Squircle: a rounded corner that eases into the edges',
  bevel: 'Bevel: a straight cut across the corner',
  scoop: 'Scoop: a curve cut into the corner',
  notch: 'Notch: a square step cut into the corner',
}
/** A corner of no size is square whatever its kind: what the switch says
 *  while it is off for that reason. */
export const CORNER_SQUARE_TIP = 'A corner of 0 px is square. Give it a radius to choose a shape.'

/** A kind of corner, drawn as that corner. */
export function CornerIcon({ shape, turns = 0 }: { shape: CornerShape; turns?: number }) {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ transform: `rotate(${turns * 90}deg)` }} aria-hidden>
      <path d={CORNER_PATHS[shape]} />
    </svg>
  )
}
