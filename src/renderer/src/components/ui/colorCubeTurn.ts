import {
  CUBE_SIZE, CUBE_SPACES, dimPixel, renderSlice, tipMatrix, turnMatrix,
  type CubeSlice, type CubeSpaceId, type CubeTurn, type CubeView, type Mat3, type Vec3,
} from '../../../../shared/colorCube'

// How the cube color picker draws itself out of the flat (APP-70): in a
// turn, and when the view is tipped (while the depth is scrolled, or by a
// drag with the middle button).
//
// The picker's face is a cut through the color space. There are three such
// cuts through the picked color, one across each dimension, and they cross
// at that color. At rest one of them faces the viewer and the other two are
// seen from their edge, where they show nothing. A turn rotates the three
// around the middle of the cube, drawn without perspective: the plane that
// faced the viewer folds down to a line and another one unfolds, each where
// the color's own values put it. A faint outline of the cube turns with
// them; at rest it is the face's own border.
//
// Without perspective a turn around one axis reads as a squeeze, so the
// view tips a little toward the viewer in the middle of the turn, and the
// whole thing shrinks a little there, since a cube seen across its corner
// is wider than its face.
//
// A tipped view shows the same three planes at an angle: scrolling the
// depth then visibly moves the facing plane through the cube, and a drag
// with the middle button turns the view toward another plane. A frame
// marks the plane the picker works on, or the one such a drag would
// bring to the front.
//
// Out of the flat, each dimension is named beside the cube: one name per
// dimension, on an edge of the cube's outline that nothing covers. The
// names fade out as the view comes to rest on a plane.
//
// Drawn on a 2D canvas: without perspective a turned plane is its picture
// under an affine transform. The planes cut through each other, so each is
// drawn in the pieces the others cut it into, from the back to the front.

/** Space around the face that the turning cube may reach into, in pixels. */
export const TURN_MARGIN = 24
/** How far the view tips in the middle of a turn. */
const TILT = (15 * Math.PI) / 180
/** How much of the cube's growing width the shrink takes back (1 would hold
 *  the width of the face, 0 would not shrink at all). Enough that the cube
 *  leaves room for the names of its dimensions inside TURN_MARGIN, however
 *  it is turned. */
const SHRINK = 0.87
const HALF = CUBE_SIZE / 2

/** The cut across each dimension, drawn with the other two rising to the
 *  right and upward, and what each canvas holds at the moment. */
export interface PlaneSet {
  canvases: [HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement]
  holds: [string, string, string]
}

export interface CubeScene {
  planes: PlaneSet['canvases']
  /** The picked color along each dimension, in pixels of a face. */
  at: Vec3
  /** The names of the three dimensions, written beside the cube. */
  names: [string, string, string]
  look: SceneLook
}

/** The colors and the font a scene is drawn with, read from the theme. */
export interface SceneLook {
  /** The color of the face's border, which the cube's outline takes. */
  line: string
  /** The color and the font of the dimensions' names. */
  text: string
  font: string
}

export function paintSlice(canvas: HTMLCanvasElement | null, slice: CubeSlice): void {
  const ctx = canvas?.getContext('2d')
  if (!ctx) return
  const image = ctx.createImageData(slice.size, slice.size)
  image.data.set(slice.pixels)
  ctx.putImageData(image, 0, 0)
}

// The two dimensions that lie in the plane across dimension k.
const IN_PLANE: [[1, 2], [0, 2], [0, 1]] = [[1, 2], [0, 2], [0, 1]]

export function newPlaneSet(): PlaneSet {
  const canvas = (): HTMLCanvasElement => {
    const c = document.createElement('canvas')
    c.width = CUBE_SIZE
    c.height = CUBE_SIZE
    return c
  }
  return { canvases: [canvas(), canvas(), canvas()], holds: ['', '', ''] }
}

/** The three planes through a position, ready to draw. A plane whose cut
 *  has not moved since the set was last used is not painted again. */
export function buildScene(space: CubeSpaceId, values: Vec3, look: SceneLook, set: PlaneSet = newPlaneSet()): CubeScene {
  for (const k of [0, 1, 2] as const) {
    const key = `${space}:${values[k]}`
    if (set.holds[k] === key) continue
    const [i, j] = IN_PLANE[k]
    paintSlice(set.canvases[k], renderSlice(space, {
      across: { dim: i, rising: true }, up: { dim: j, rising: true }, depth: { dim: k, rising: true },
    }, values[k]))
    set.holds[k] = key
  }
  return {
    planes: set.canvases,
    at: [dimPixel(space, 0, values[0]), dimPixel(space, 1, values[1]), dimPixel(space, 2, values[2])],
    // "a (green to red)" is "a" here: there is room for a word.
    names: CUBE_SPACES[space].dims.map(d => d.label.split(' (')[0]) as [string, string, string],
    look,
  }
}

/** One frame of a turn, `t` from 0 (the view it starts from) to 1 (the
 *  turned view). */
export function drawTurn(ctx: CanvasRenderingContext2D, scene: CubeScene, view: CubeView, turn: CubeTurn, t: number, dpr: number): void {
  drawScene(ctx, scene, turnMatrix(view, turn, (Math.PI / 2) * t, TILT * Math.sin(Math.PI * t)), dpr, 1 - turnBacking(t))
}

/**
 * The view tipped by a yaw and a pitch (see tipMatrix). A view turned
 * around one axis alone looks flat without perspective, so each angle
 * lifts the other a little, the way a turn tips: most at half of a quarter
 * turn, not at all when flat or at a full quarter, so a view that ends on a
 * plane ends square on it.
 */
export function drawTipped(ctx: CanvasRenderingContext2D, scene: CubeScene, view: CubeView, yaw: number, pitch: number, dpr: number, frame: PlaneFrame): void {
  const lift = (angle: number): number => TILT * Math.sin(2 * Math.min(Math.PI / 2, Math.abs(angle)))
  drawScene(ctx, scene, tipMatrix(view, yaw + lift(pitch), pitch + lift(yaw)), dpr, frame.strength, frame)
}

/** A frame drawn around one plane, to say which one the picker works on. */
export interface PlaneFrame {
  /** The dimension the plane lies across. */
  plane: 0 | 1 | 2
  color: string
  /** 0 to 1. */
  strength: number
}

/**
 * The three planes, the cube's outline, the names of the dimensions and the
 * marker under a view matrix (see viewMatrix). `out` says how far out of
 * the flat the view is, 0 to 1: the names fade in with it. The canvas is the face plus TURN_MARGIN on every side,
 * in CSS pixels; `dpr` is how many canvas pixels one of those has.
 */
function drawScene(ctx: CanvasRenderingContext2D, scene: CubeScene, m: Mat3, dpr: number, out: number, frame?: PlaneFrame): void {
  const full = CUBE_SIZE + 2 * TURN_MARGIN
  const reach = Math.max(Math.abs(m[0]) + Math.abs(m[1]) + Math.abs(m[2]), Math.abs(m[3]) + Math.abs(m[4]) + Math.abs(m[5]))
  const scale = Math.pow(1 / Math.max(1, reach), SHRINK)
  const center = full / 2
  // A point of the cube (measured from its middle, along the dimensions)
  // on the canvas.
  const sx = (q: number[]): number => center + scale * (m[0] * q[0] + m[1] * q[1] + m[2] * q[2])
  const sy = (q: number[]): number => center - scale * (m[3] * q[0] + m[4] * q[1] + m[5] * q[2])
  // The picked color, as such a point: a pixel's middle is half a pixel in.
  const p = [scene.at[0] - (HALF - 0.5), scene.at[1] - (HALF - 0.5), scene.at[2] - (HALF - 0.5)]

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, full, full)

  // A piece of the plane across dimension k: all of it, or only what lies
  // on one side (+1 above, -1 below) of the planes across the other two.
  const piece = (k: 0 | 1 | 2, sides: [number, number, number]): void => {
    const [i, j] = IN_PLANE[k]
    // The picture runs right along i and down against j.
    const cutU = p[i] + HALF, cutV = HALF - p[j]
    // Half a pixel past each cut, so no seam shows between two pieces.
    const u0 = sides[i] > 0 ? cutU - 0.5 : 0, u1 = sides[i] < 0 ? cutU + 0.5 : CUBE_SIZE
    const v0 = sides[j] < 0 ? cutV - 0.5 : 0, v1 = sides[j] > 0 ? cutV + 0.5 : CUBE_SIZE
    const a = Math.max(0, u0), b = Math.max(0, v0), w = Math.min(CUBE_SIZE, u1) - a, h = Math.min(CUBE_SIZE, v1) - b
    if (w <= 0 || h <= 0) return
    const origin = [0, 0, 0]
    origin[i] = -HALF; origin[j] = HALF; origin[k] = p[k]
    ctx.setTransform(
      dpr * scale * m[i], -dpr * scale * m[3 + i],
      -dpr * scale * m[j], dpr * scale * m[3 + j],
      dpr * sx(origin), dpr * sy(origin),
    )
    ctx.drawImage(scene.planes[k], a, b, w, h, a, b, w, h)
  }

  // Back to front. The plane that faces the viewer most is drawn whole, with
  // what lies behind it before and what lies in front of it after; each of
  // those halves is ordered the same way around the second plane.
  const order = ([0, 1, 2] as const).slice().sort((x, y) => Math.abs(m[6 + y]) - Math.abs(m[6 + x]))
  const [first, second, third] = order
  // The side of a plane that is farther from the viewer.
  const far = (k: number): number => (m[6 + k] > 0 ? 1 : -1)
  const side = (pairs: [number, number][]): [number, number, number] => {
    const out: [number, number, number] = [0, 0, 0]
    for (const [k, s] of pairs) out[k] = s
    return out
  }
  for (const s1 of [far(first), -far(first)]) {
    piece(third, side([[first, s1], [second, far(second)]]))
    piece(second, side([[first, s1]]))
    piece(third, side([[first, s1], [second, -far(second)]]))
    if (s1 === far(first)) piece(first, [0, 0, 0])
  }

  // The cube's outline: where the face's border is at rest.
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.strokeStyle = scene.look.line
  ctx.lineWidth = 1
  ctx.beginPath()
  const r = HALF + 0.5
  for (let axis = 0; axis < 3; axis++) {
    for (const s1 of [-r, r]) {
      for (const s2 of [-r, r]) {
        const from = [0, 0, 0], to = [0, 0, 0]
        from[axis] = -r; to[axis] = r
        from[(axis + 1) % 3] = to[(axis + 1) % 3] = s1
        from[(axis + 2) % 3] = to[(axis + 2) % 3] = s2
        ctx.moveTo(sx(from), sy(from))
        ctx.lineTo(sx(to), sy(to))
      }
    }
  }
  ctx.stroke()

  if (frame && frame.strength > 0) {
    const [i, j] = IN_PLANE[frame.plane]
    const corner = (a: number, b: number): [number, number] => {
      const q = [0, 0, 0]
      q[i] = a; q[j] = b; q[frame.plane] = p[frame.plane]
      return [sx(q), sy(q)]
    }
    ctx.globalAlpha = Math.min(1, frame.strength)
    ctx.strokeStyle = frame.color
    ctx.lineWidth = 2
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(...corner(-r, -r))
    ctx.lineTo(...corner(r, -r))
    ctx.lineTo(...corner(r, r))
    ctx.lineTo(...corner(-r, r))
    ctx.closePath()
    ctx.stroke()
    ctx.globalAlpha = 1
  }

  // The names. Each dimension runs along four edges of the cube; its name
  // goes beside one that lies on the cube's outline as seen from here (one
  // of its two sides faces the viewer, the other faces away), so nothing
  // of the cube is in front of it. Of the two such edges, the lower one,
  // or the left one. A dimension seen from its end has no length to name.
  if (out > 0) {
    ctx.font = scene.look.font
    ctx.fillStyle = scene.look.text
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const k of [0, 1, 2] as const) {
      const [i, j] = IN_PLANE[k]
      const length = 2 * r * scale * Math.hypot(m[k], m[3 + k])
      const shows = Math.min(1, out, (length - 24) / 40)
      if (shows <= 0) continue
      let best: number[] | null = null, bestScore = -Infinity
      for (const si of [-1, 1]) {
        for (const sj of [-1, 1]) {
          // A side faces the viewer when it looks out of the screen.
          const outline = (si * m[6 + i] < 0) !== (sj * m[6 + j] < 0)
          const q = [0, 0, 0]
          q[i] = si * r; q[j] = sj * r
          const score = (outline ? 1000 : 0) + sy(q) - 0.5 * sx(q)
          if (score > bestScore) { bestScore = score; best = q }
        }
      }
      if (!best) continue
      // Well past the edge's middle, toward the end where the dimension's
      // values rise: the middles of the outline are where the arrows sit.
      best[k] = 0.6 * r
      // Written along the edge, the way a chart names its axes, on the
      // side away from the cube: beside an upright edge there is no room
      // for a word lying flat. Turned so that it never stands on its head,
      // and an upright one reads from the bottom to the top.
      const dx = m[k], dy = -m[3 + k]
      const run = Math.hypot(dx, dy) || 1
      let nx = -dy / run, ny = dx / run
      if (nx * (sx(best) - center) + ny * (sy(best) - center) < 0) { nx = -nx; ny = -ny }
      let angle = Math.atan2(dy, dx)
      if (angle > (80 * Math.PI) / 180) angle -= Math.PI
      else if (angle < (-100 * Math.PI) / 180) angle += Math.PI
      const x = Math.min(full - 7, Math.max(7, sx(best) + nx * 10))
      const y = Math.min(full - 7, Math.max(7, sy(best) + ny * 10))
      ctx.globalAlpha = shows
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(angle)
      ctx.fillText(scene.names[k], 0, 0)
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }

  // The marker, on the picked color, facing the viewer.
  const mx = sx(p), my = sy(p)
  ctx.lineWidth = 3
  ctx.strokeStyle = 'rgb(0 0 0 / 0.6)'
  ctx.beginPath(); ctx.arc(mx, my, 6, 0, Math.PI * 2); ctx.stroke()
  ctx.fillStyle = 'rgb(0 0 0 / 0.6)'
  ctx.fillRect(mx - 1.5, my - 1.5, 3, 3)
  ctx.lineWidth = 1
  ctx.strokeStyle = '#ffffff'
  ctx.beginPath(); ctx.arc(mx, my, 6, 0, Math.PI * 2); ctx.stroke()
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(mx - 0.5, my - 0.5, 1, 1)
}

/** How much of the face's backing shows during a turn: it fades out as the
 *  turn begins and back in as it ends, so the planes turn in the open. */
export function turnBacking(t: number): number {
  return Math.max(0, 1 - 5 * t, 1 - 5 * (1 - t))
}

/** The same for a tipped view: gone once the view is a few degrees out. */
export function tippedBacking(yaw: number, pitch: number): number {
  return Math.max(0, 1 - (Math.abs(yaw) + Math.abs(pitch)) / 0.09)
}
