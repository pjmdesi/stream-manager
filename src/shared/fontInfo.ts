// What a font family can do, put together from the facts of its faces
// (APP-88). The reading of the font files is the renderer's
// (src/renderer/src/lib/fontInfo.ts); this part is kept apart so it can be
// tested.

export interface FontInfo {
  /** The weights the family has, lightest first. A static family: one per
   *  style. A variable font: the two ends of its weight axis, and every
   *  weight between them can be drawn. */
  weights: number[]
  /** The family has a weight axis. */
  variable: boolean
  /** Every letter is as wide as every other. */
  monospace: boolean
  /** The family has italic styles, or a variable font an axis that slants it. */
  italic: boolean
  /** The axes of a variable font other than weight, by their tags (`wdth`,
   *  `slnt`, `MONO`). */
  axes: string[]
}

/** What one font file says about its face. */
export interface FaceFacts {
  /** OS/2.usWeightClass, or null when the file has no such table. */
  weight: number | null
  italic: boolean
  /** post.isFixedPitch. */
  fixedPitch: boolean
  /** The `fvar` table's axes. */
  axes: { tag: string; min: number; max: number }[]
}

/** Puts the facts of a family's faces together, or null when there are
 *  none. A weight axis decides alone: the styles of a variable font are
 *  points on it, and each of its files gives the same weight class. */
export function infoFromFaces(faces: FaceFacts[]): FontInfo | null {
  if (!faces.length) return null
  const wght = faces.flatMap(face => face.axes).filter(axis => axis.tag === 'wght')
  const axes = [...new Set(faces.flatMap(face => face.axes).map(axis => axis.tag).filter(t => t !== 'wght'))]
  const monospace = faces.every(face => face.fixedPitch)
  const italic = faces.some(face => face.italic) || axes.includes('ital') || axes.includes('slnt')
  if (wght.length) {
    const min = Math.round(Math.min(...wght.map(axis => axis.min))), max = Math.round(Math.max(...wght.map(axis => axis.max)))
    return { weights: min === max ? [min] : [min, max], variable: min !== max, monospace, italic, axes }
  }
  // The upright styles say what regular text can be; a family that has
  // only italic ones is taken as it is.
  const upright = faces.filter(face => !face.italic)
  const weights = [...new Set((upright.length ? upright : faces).map(face => face.weight).filter((w): w is number => w !== null && w >= 1 && w <= 1000))].sort((a, b) => a - b)
  return { weights: weights.length ? weights : [400], variable: false, monospace, italic, axes }
}

/** The weight nearest to `weight` that the family has: any weight inside a
 *  variable font's range, one of a static family's own otherwise. With
 *  nothing known about the family the weight stays as it is. */
export function nearestWeight(info: FontInfo | null, weight: number): number {
  if (!info || !info.weights.length) return weight
  if (info.variable) return Math.min(info.weights[info.weights.length - 1], Math.max(info.weights[0], weight))
  return info.weights.reduce((best, w) => (Math.abs(w - weight) < Math.abs(best - weight) ? w : best))
}
