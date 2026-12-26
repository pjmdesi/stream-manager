import type { ThumbnailLayer } from '../types'

/**
 * The corners of a rectangle in the thumbnail editor (THU-57): round, or cut
 * straight (a bevel). The corner radius is the size of both: a bevel cuts
 * from where the round corner would leave one edge to where it would meet
 * the next, as `corner-shape: bevel` does in the app's own boxes.
 *
 * Polygons and arrows have round corners only. An older version of the app
 * ignores the field and draws the rectangle round.
 */
export type RectCornerShape = 'round' | 'bevel'

export function rectCornerShapeOf(layer: ThumbnailLayer): RectCornerShape {
  return layer.cornerShape === 'bevel' ? 'bevel' : 'round'
}

/** The largest corner a rectangle can carry: half its short side. */
export function rectMaxCornerRadius(w: number, h: number): number {
  return Math.max(0, Math.min(w, h) / 2)
}

/** Trace the rectangle's outline in its own space (0..w, 0..h). `radius` is
 *  clamped to what the box can carry; 0 draws square corners. */
export function traceRectPath(
  ctx: { beginPath(): void; moveTo(x: number, y: number): void; lineTo(x: number, y: number): void; arcTo(x1: number, y1: number, x2: number, y2: number, r: number): void; closePath(): void },
  w: number,
  h: number,
  radius: number,
  shape: RectCornerShape,
): void {
  const r = Math.max(0, Math.min(radius, rectMaxCornerRadius(w, h)))
  ctx.beginPath()
  if (r <= 0) {
    ctx.moveTo(0, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h); ctx.lineTo(0, h)
  } else if (shape === 'bevel') {
    ctx.moveTo(r, 0)
    ctx.lineTo(w - r, 0); ctx.lineTo(w, r)
    ctx.lineTo(w, h - r); ctx.lineTo(w - r, h)
    ctx.lineTo(r, h); ctx.lineTo(0, h - r)
    ctx.lineTo(0, r)
  } else {
    ctx.moveTo(r, 0)
    ctx.arcTo(w, 0, w, h, r)
    ctx.arcTo(w, h, 0, h, r)
    ctx.arcTo(0, h, 0, 0, r)
    ctx.arcTo(0, 0, w, 0, r)
  }
  ctx.closePath()
}
