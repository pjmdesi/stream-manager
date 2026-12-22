import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ChevronLeft, ChevronRight, ChevronUp, ChevronDown, MoveRight, MoveLeft, MoveUp, MoveDown, MoveUpRight, MoveDownLeft,
} from 'lucide-react'
import {
  CUBE_SPACES, CUBE_SPACE_IDS, CUBE_SIZE, cubeFromSrgb, cubeToSrgb, hexToSrgb, renderSlice, resolvePick, sliceValues,
  turnView, viewKey,
  type CubePick, type CubeSlice, type CubeSpaceId, type CubeTurn, type CubeView, type Vec3,
} from '../../../../shared/colorCube'
import {
  TURN_MARGIN, buildScene, drawTipped, drawTurn, newPlaneSet, paintSlice, tippedBacking, turnBacking,
  type CubeScene, type PlaneSet, type SceneLook,
} from './colorCubeTurn'
import { useAnimationConfig } from '../../hooks/useAnimationConfig'
import { SegmentedRadio } from './SegmentedRadio'
import { ValueBar } from './ValueBar'
import { Tooltip } from './Tooltip'

/**
 * The cube color picker (APP-70). A color space is a cube; one face shows at
 * a time, and it is a cut through the cube at the value of the dimension
 * that runs into the screen (the depth). So two dimensions are set by
 * pointing at the face and the third by moving the cut: with the scroll
 * wheel over the face, or with that dimension's value bar.
 *
 * The arrows around the face move the viewer around the cube by a quarter,
 * like a camera in orbit: the right arrow shows the cube's right side, so
 * the cube itself turns to the left. That brings another pair of dimensions
 * to the front. They are the turns of a real cube, so the far side shows a
 * dimension mirrored. The turn itself shows the three cuts through the
 * picked color turning as three crossing planes (colorCubeTurn.ts).
 *
 * The same three planes show whenever the view is tipped out of the flat:
 * while the depth is scrolled or a value bar is dragged, so the cut that
 * moves is seen moving through the cube,
 * and during a drag with the middle button, which turns the view the way
 * the drag goes. A frame marks the plane the picker works on. Dragged past
 * half of a quarter turn, the frame moves to the plane that is coming to
 * the front, and a release there finishes the turn; a release before it
 * lets the view fall back. The wheel does nothing during such a drag, so a
 * slip of the finger on the wheel does not move the cut.
 *
 * Out of the flat, the three dimensions are named beside the cube.
 *
 * In Lab and OKLCH the face is the outline of the colors a screen can show
 * at that depth. A position outside it gives the nearest color on it; the
 * position asked for is remembered while the view stays, so moving the
 * depth slides the marker along the outline and lets it return.
 *
 * The face is 256 by 256 pixels and each pixel is one position, drawn with
 * the color a pick on it gives. Over the face the pointer is a crosshair.
 * While a button is held the pointer hides and the marker moves at three
 * quarters of the mouse's speed, one whole pixel at a time.
 *
 * The color is `#rrggbb`. An opacity is separate (`alpha` with
 * `onAlphaChange`) and does not change the face.
 */

/** How much of the mouse's movement the marker follows during a drag. */
const DRAG_SPEED = 0.75
const TURN_MS = 420
const DEG = Math.PI / 180
/** While the depth is scrolled or a value bar is dragged the view is tipped this far, both to the
 *  side and from above (it shows as about 11 degrees each, since each angle
 *  lifts the other, see drawTipped), and stays so this long after the last
 *  notch. */
const SCROLL_TIP = 7.5 * DEG
const SCROLL_HOLD_MS = 700
/** A drag with the middle button turns the view by this much per pixel, up
 *  to a quarter turn either way. Past PEEK_SNAP a release finishes the turn. */
const PEEK_PER_PX = 0.5 * DEG
const PEEK_MAX = 90 * DEG
const PEEK_SNAP = 45 * DEG

/** The turn a view tipped this far is on its way to, if it is past the
 *  point where a release finishes it. The larger of the two angles
 *  decides. Seen from the right is the cube turned left, and so on. */
function peekTurn(yaw: number, pitch: number): CubeTurn | null {
  const side = Math.abs(yaw), rise = Math.abs(pitch)
  if (Math.max(side, rise) < PEEK_SNAP) return null
  return side >= rise ? (yaw > 0 ? 'left' : 'right') : (pitch > 0 ? 'down' : 'up')
}
/** How fast the view tips and falls back, per millisecond. */
const TIP_SPEED = (15 * DEG) / 150

// An arrow says where the viewer goes; the cube turns the other way.
const ARROW_TURN: Record<CubeTurn, CubeTurn> = { left: 'right', right: 'left', up: 'down', down: 'up' }
const ARROW_VIEW: Record<CubeTurn, string> = { left: 'from the left', right: 'from the right', up: 'from above', down: 'from below' }

const SPACE_OPTIONS: { value: CubeSpaceId; label: string; tooltip: string }[] = [
  { value: 'hsl', label: 'HSL', tooltip: 'HSL: hue, saturation, lightness' },
  { value: 'hsv', label: 'HSV', tooltip: 'HSV: hue, saturation, value (brightness)' },
  { value: 'rgb', label: 'RGB', tooltip: 'RGB: red, green, blue, 0 to 255 each' },
  { value: 'lab', label: 'Lab', tooltip: 'Lab: lightness, green to red, blue to yellow. Renders only what a screen can show.' },
  { value: 'oklch', label: 'OKLCH', tooltip: 'OKLCH: lightness, chroma, hue, in steps that look even. For the adventurous! Renders only what a screen can show.' },
]

const DEFAULT_VIEWS = Object.fromEntries(CUBE_SPACE_IDS.map(id => [id, CUBE_SPACES[id].view])) as Record<CubeSpaceId, CubeView>

// The last few faces drawn, so the handler that changes the depth and the
// render that follows it draw the face once between them.
const sliceCache = new Map<string, CubeSlice>()
function sliceAt(space: CubeSpaceId, view: CubeView, depth: number): CubeSlice {
  const key = `${space}:${viewKey(view)}:${depth}`
  const hit = sliceCache.get(key)
  if (hit) return hit
  const slice = renderSlice(space, view, depth)
  sliceCache.set(key, slice)
  if (sliceCache.size > 6) sliceCache.delete(sliceCache.keys().next().value as string)
  return slice
}

const normalizeHex = (value: string): string => (hexToSrgb(value) ? value.toLowerCase() : '#000000')

function positionOf(space: CubeSpaceId, hex: string, keep?: Vec3): Vec3 {
  const rgb = hexToSrgb(hex) ?? [0, 0, 0]
  return cubeFromSrgb(space, rgb[0], rgb[1], rgb[2], keep)
}

interface CubeState {
  space: CubeSpaceId
  /** Each space keeps the view it was left in. */
  views: Record<CubeSpaceId, CubeView>
  /** The position asked for, in the space's own numbers. */
  want: Vec3
  /** The color that position gives. */
  hex: string
}

/** The circle with a dot in its middle. Its middle pixel is the pixel the
 *  color is taken from. White with a dark edge, so it shows on any color. */
function Marker({ px, py }: { px: number; py: number }) {
  const edge = '0 0 0 1px rgb(0 0 0 / 0.6)'
  return (
    <div className="absolute pointer-events-none" style={{ left: px - 6, top: py - 6, width: 13, height: 13 }} aria-hidden>
      <div className="absolute inset-0 rounded-full border border-white" style={{ boxShadow: `${edge}, inset ${edge}` }} />
      <div className="absolute bg-white" style={{ left: 6, top: 6, width: 1, height: 1, boxShadow: edge }} />
    </div>
  )
}

export function ColorCube({ value, onChange, alpha, onAlphaChange }: {
  /** `#rrggbb`. */
  value: string
  onChange: (hex: string) => void
  /** 0 to 1. Give it with `onAlphaChange` for a color that has an opacity. */
  alpha?: number
  onAlphaChange?: (alpha: number) => void
}) {
  const anim = useAnimationConfig()
  const [state, setState] = useState<CubeState>(() => {
    const hex = normalizeHex(value)
    return { space: 'hsl', views: DEFAULT_VIEWS, want: positionOf('hsl', hex), hex }
  })
  // A color that arrives from outside (typed into the field, a swatch) moves
  // the picker to it. The picker's own color coming back changes nothing, so
  // the position it was asked for survives the rounding of a hex value.
  const incoming = normalizeHex(value)
  if (incoming !== state.hex) setState({ ...state, want: positionOf(state.space, incoming, state.want), hex: incoming })

  const { space, views, want } = state
  const spec = CUBE_SPACES[space]
  const view = views[space]
  const depthDim = view.depth.dim
  const slice = sliceAt(space, view, want[depthDim])
  const pick: CubePick = resolvePick(space, view, want, slice)
    ?? { values: want, hex: state.hex, px: 0, py: 0 }

  /** Take a new position. False when nothing of its face can be shown. */
  const commit = (nextSpace: CubeSpaceId, nextViews: Record<CubeSpaceId, CubeView>, nextWant: Vec3): boolean => {
    const nextView = nextViews[nextSpace]
    const next = resolvePick(nextSpace, nextView, nextWant, sliceAt(nextSpace, nextView, nextWant[nextView.depth.dim]))
    if (!next) return false
    setState({ space: nextSpace, views: nextViews, want: nextWant, hex: next.hex })
    if (next.hex !== state.hex) onChange(next.hex)
    return true
  }

  /** Move the cut. The other two numbers stay as asked for, so a marker
   *  pushed along the outline returns when the shape grows back. Where the
   *  cube holds nothing at all near its wall, the cut stops at the last
   *  face that has a color. */
  const setDepth = (target: number): void => {
    const d = spec.dims[depthDim]
    const to = Math.min(d.max, Math.max(d.min, target))
    const at = (depth: number): Vec3 => { const w: Vec3 = [want[0], want[1], want[2]]; w[depthDim] = depth; return w }
    if (commit(space, views, at(to))) return
    let good = want[depthDim], bad = to
    for (let i = 0; i < 8; i++) {
      const mid = (good + bad) / 2
      if (sliceAt(space, view, mid).count > 0) good = mid; else bad = mid
    }
    if (good !== want[depthDim]) commit(space, views, at(good))
  }

  const setValue = (dimIndex: 0 | 1 | 2, v: number): void => {
    if (dimIndex === depthDim) { setDepth(v); return }
    const next: Vec3 = [pick.values[0], pick.values[1], pick.values[2]]
    next[dimIndex] = v
    commit(space, views, next)
  }

  const setSpace = (next: CubeSpaceId): void => {
    // Through the exact color, not its hex value, so nothing is rounded.
    const rgb = [0, 0, 0]
    cubeToSrgb(space, pick.values[0], pick.values[1], pick.values[2], rgb)
    setTurn(null)
    commit(next, views, cubeFromSrgb(next, rgb[0], rgb[1], rgb[2], positionOf(next, state.hex)))
  }

  // --- Turning ---------------------------------------------------------------

  const [turn, setTurn] = useState<{ id: number; scene: CubeScene; view: CubeView; dir: CubeTurn } | null>(null)
  const turnSeq = useRef(0)
  const turnCanvasRef = useRef<HTMLCanvasElement>(null)
  const backingRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  /** What the canvas draws with, from the theme as it is now: the outline
   *  takes the color of the face's border, the frame around a plane the
   *  face's own text color (an accent), the names the backing's. */
  const readLook = (): { look: SceneLook; ink: string } => {
    const face = faceRef.current ? getComputedStyle(faceRef.current) : null
    const backing = backingRef.current ? getComputedStyle(backingRef.current) : null
    return {
      look: { line: face?.borderTopColor ?? '', text: backing?.color ?? '', font: `500 10px ${face?.fontFamily ?? 'sans-serif'}` },
      ink: face?.color ?? '',
    }
  }

  const doTurn = (dir: CubeTurn): void => {
    // The turn starts from the color that shows, so the new face always
    // holds it.
    if (!commit(space, { ...views, [space]: turnView(view, dir) }, pick.values)) return
    stopTip()
    turnSeq.current += 1
    if (anim.noAnimation || !faceRef.current) { setTurn(null); return }
    setTurn({ id: turnSeq.current, scene: buildScene(space, pick.values, readLook().look), view, dir })
  }

  useLayoutEffect(() => { paintSlice(canvasRef.current, slice) }, [slice])

  const turnId = turn?.id
  const turnMs = anim.duration(TURN_MS)
  useLayoutEffect(() => {
    const canvas = turnCanvasRef.current, backing = backingRef.current
    const ctx = canvas?.getContext('2d')
    if (!turn || !canvas || !ctx) return
    const dpr = window.devicePixelRatio || 1
    const full = CUBE_SIZE + 2 * TURN_MARGIN
    canvas.width = Math.round(full * dpr)
    canvas.height = Math.round(full * dpr)
    const frame = (t: number): void => {
      drawTurn(ctx, turn.scene, turn.view, turn.dir, t, canvas.width / full)
      if (backing) backing.style.opacity = String(turnBacking(t))
    }
    // The first frame is drawn before the browser paints, so the turn
    // takes over from the face without a gap.
    frame(0)
    // Time is read from performance.now() throughout, never from the time
    // a frame callback is handed: in the portable build the two clocks are
    // seconds apart (measured 2026-12-14: 4.3 s, constant), and a start
    // taken from one with progress taken from the other ended every turn
    // on its first frame.
    const started = performance.now()
    let raf = requestAnimationFrame(function step() {
      const t = Math.min(1, (performance.now() - started) / Math.max(1, turnMs))
      if (t >= 1) { setTurn(at => (at && at.id === turn.id ? null : at)); return }
      frame(t)
      raf = requestAnimationFrame(step)
    })
    return () => {
      cancelAnimationFrame(raf)
      if (backing) backing.style.opacity = ''
    }
    // One run per turn: `turn` only changes together with its id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnId])

  // --- Tipping the view ------------------------------------------------------

  const [tipped, setTipped] = useState(false)
  const [peeking, setPeeking] = useState(false)
  const tip = useRef({ yaw: 0, pitch: 0 })
  const tipGoal = useRef({ yaw: 0, pitch: 0 })
  const tipRaf = useRef(0)
  const tipTimer = useRef(0)
  const tipPlanes = useRef<PlaneSet | null>(null)
  const tipLook = useRef<{ look: SceneLook; ink: string } | null>(null)
  /** The turn a released drag is finishing. */
  const landing = useRef<CubeTurn | null>(null)
  const peek = useRef<{ clientX: number; clientY: number; yaw: number; pitch: number } | null>(null)

  const drawTip = (): void => {
    const canvas = turnCanvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || turn) return
    const full = CUBE_SIZE + 2 * TURN_MARGIN
    const width = Math.round(full * (window.devicePixelRatio || 1))
    if (canvas.width !== width) { canvas.width = width; canvas.height = width }
    tipPlanes.current ??= newPlaneSet()
    tipLook.current ??= readLook()
    const scene = buildScene(space, pick.values, tipLook.current.look, tipPlanes.current)
    const { yaw, pitch } = tip.current
    // The frame: around the plane that faces the viewer, or around the one
    // a release would bring to the front.
    const to = landing.current ?? peekTurn(yaw, pitch)
    const plane = !to ? depthDim : to === 'left' || to === 'right' ? view.across.dim : view.up.dim
    const backing = tippedBacking(yaw, pitch)
    drawTipped(ctx, scene, view, yaw, pitch, canvas.width / full, { plane, color: tipLook.current.ink, strength: 1 - backing })
    if (backingRef.current) backingRef.current.style.opacity = String(backing)
  }
  // The loop below outlives the render it was started in, so it draws
  // through this, which always holds the newest color and view. A tipped
  // view is also drawn again after every render: that is how a scrolled
  // depth shows.
  const drawTipRef = useRef(drawTip)
  /** A released drag has reached the next plane: that plane is the face now. */
  const land = (dir: CubeTurn): void => {
    commit(space, { ...views, [space]: turnView(view, dir) }, pick.values)
    stopTip()
  }
  const landRef = useRef(land)
  useLayoutEffect(() => {
    drawTipRef.current = drawTip
    landRef.current = land
    if (turn) return
    if (tipped) drawTip()
    else if (backingRef.current) backingRef.current.style.opacity = ''
  })

  /** Back to the flat face at once. */
  const stopTip = (): void => {
    cancelAnimationFrame(tipRaf.current)
    tipRaf.current = 0
    window.clearTimeout(tipTimer.current)
    tip.current = { yaw: 0, pitch: 0 }
    tipGoal.current = { yaw: 0, pitch: 0 }
    landing.current = null
    setTipped(false)
  }
  const tipSpeed = TIP_SPEED / anim.animMult
  const runTip = (): void => {
    if (tipRaf.current) return
    let last = performance.now()
    // One clock only, as in the turn above.
    const step = (): void => {
      const now = performance.now()
      const reach = tipSpeed * Math.max(0, now - last)
      last = now
      const at = tip.current, goal = tipGoal.current
      const toward = (from: number, to: number): number => (Math.abs(to - from) <= reach ? to : from + Math.sign(to - from) * reach)
      at.yaw = toward(at.yaw, goal.yaw)
      at.pitch = toward(at.pitch, goal.pitch)
      const there = at.yaw === goal.yaw && at.pitch === goal.pitch
      if (there && landing.current) { tipRaf.current = 0; landRef.current(landing.current); return }
      if (there && goal.yaw === 0 && goal.pitch === 0) { tipRaf.current = 0; setTipped(false); return }
      drawTipRef.current()
      tipRaf.current = there ? 0 : requestAnimationFrame(step)
    }
    tipRaf.current = requestAnimationFrame(step)
  }
  /** Tip the view (see tipMatrix); 0 and 0 is the flat face. `atOnce` skips
   *  the way there, for a drag, which is its own motion. */
  const tipTo = (yaw: number, pitch: number, atOnce = false): void => {
    const flat = yaw === 0 && pitch === 0
    if (flat && (atOnce || anim.noAnimation)) { stopTip(); return }
    // Flat already and asked to be flat: nothing to draw.
    if (flat && tip.current.yaw === 0 && tip.current.pitch === 0 && !tipRaf.current) return
    // Read again each time the view leaves the flat, so a theme changed
    // in between shows.
    if (!tipped) tipLook.current = readLook()
    tipGoal.current = { yaw, pitch }
    setTipped(true)
    if (atOnce || anim.noAnimation) {
      cancelAnimationFrame(tipRaf.current)
      tipRaf.current = 0
      tip.current = { yaw, pitch }
      drawTipRef.current()
      return
    }
    runTip()
  }
  useEffect(() => () => { cancelAnimationFrame(tipRaf.current); window.clearTimeout(tipTimer.current) }, [])

  /** Tip the view the way the wheel and the value bars do, so the plane
   *  that moves is seen moving through the cube, and keep it so until
   *  letGoTip. A setting that turns animations off keeps the face flat. */
  const holdTip = (): void => {
    if (anim.noAnimation || turn || landing.current || peek.current) return
    window.clearTimeout(tipTimer.current)
    tipTo(SCROLL_TIP, SCROLL_TIP)
  }
  /** Let the view fall back a moment from now, unless it is held again. */
  const letGoTip = (): void => {
    if (anim.noAnimation) return
    window.clearTimeout(tipTimer.current)
    tipTimer.current = window.setTimeout(() => tipTo(0, 0), SCROLL_HOLD_MS * anim.animMult)
  }
  // A value bar under the pointer: tipped from the press to the release.
  // The number field beside the bar is typed into, and leaves the face flat.
  const barHeld = useRef(false)
  const onBar = (target: EventTarget): boolean => target instanceof Element && target.closest('[role="slider"]') !== null
  const endBarHold = (): void => {
    if (!barHeld.current) return
    barHeld.current = false
    letGoTip()
  }

  // --- Pointing at the face --------------------------------------------------

  const [dragging, setDragging] = useState(false)
  const drag = useRef<{ clientX: number; clientY: number; x: number; y: number; scale: number } | null>(null)
  const faceRef = useRef<HTMLDivElement>(null)

  const pickAt = (x: number, y: number): void => {
    const px = Math.min(CUBE_SIZE - 1, Math.max(0, Math.round(x))), py = Math.min(CUBE_SIZE - 1, Math.max(0, Math.round(y)))
    commit(space, views, sliceValues(space, view, px, py, want[depthDim]))
  }
  const endDrag = (): void => {
    drag.current = null
    setDragging(false)
    if (peek.current) {
      peek.current = null
      setPeeking(false)
      // Past the halfway point the release finishes the turn.
      const to = peekTurn(tip.current.yaw, tip.current.pitch)
      if (!to) { tipTo(0, 0); return }
      if (anim.noAnimation) { land(to); return }
      landing.current = to
      tipGoal.current = { yaw: to === 'left' ? PEEK_MAX : to === 'right' ? -PEEK_MAX : 0, pitch: to === 'down' ? PEEK_MAX : to === 'up' ? -PEEK_MAX : 0 }
      runTip()
    }
  }

  // The wheel moves the cut and must not scroll the page under the picker,
  // which takes a listener that is not passive (React's own are).
  const onWheel = (e: WheelEvent): void => {
    e.preventDefault()
    // Not during a drag with the middle button either: the wheel sits under
    // that button, and a slip on it must not move the cut.
    if (turn || landing.current || peek.current) return
    // With Shift held the browser reports the wheel as a sideways scroll.
    const delta = e.deltaY || e.deltaX
    if (!delta) return
    // A wheel notch is one step; the small deltas of a touchpad add up to one.
    let notches = 0
    if (e.deltaMode !== 0 || Math.abs(delta) >= 50) notches = Math.sign(delta)
    else {
      wheelRest.current += delta
      notches = Math.trunc(wheelRest.current / 100)
      wheelRest.current -= notches * 100
    }
    if (!notches) return
    const d = spec.dims[depthDim]
    // Away from the hand is into the screen.
    const into = -notches * (view.depth.rising ? 1 : -1)
    setDepth(Number((want[depthDim] + into * d.step * (e.shiftKey ? 10 : 1)).toFixed(6)))
    // Tipped while the wheel turns, so the cut is seen moving through the
    // cube.
    holdTip()
    letGoTip()
  }
  const wheelRest = useRef(0)
  const onWheelRef = useRef(onWheel)
  useEffect(() => { onWheelRef.current = onWheel })
  useEffect(() => {
    const el = faceRef.current
    if (!el) return
    const handler = (e: WheelEvent): void => onWheelRef.current(e)
    el.addEventListener('wheel', handler, { passive: false })
    return () => el.removeEventListener('wheel', handler)
  }, [])

  // --- What the arrows and the marks say -------------------------------------

  const arrowTip = (side: CubeTurn): string => {
    const to = turnView(view, ARROW_TURN[side])
    const sideways = side === 'left' || side === 'right'
    const axis = sideways ? to.across : to.up
    const where = sideways ? (axis.rising ? 'to the right' : 'to the left') : (axis.rising ? 'toward the top' : 'toward the bottom')
    return `View ${ARROW_VIEW[side]}: ${spec.dims[axis.dim].label} rises ${where}.`
  }
  const arrow = (side: CubeTurn, icon: React.ReactNode, cell: string): React.ReactNode => (
    <Tooltip content={arrowTip(side)} side={side === 'up' ? 'top' : side === 'down' ? 'bottom' : side} triggerClassName={`flex ${cell}`}>
      <button
        type="button"
        aria-label={`View the cube ${ARROW_VIEW[side]}`}
        onClick={() => doTurn(ARROW_TURN[side])}
        className="flex-1 flex items-center justify-center btn-shape text-secondary hover:text-primary hover-layer transition-colors"
      >
        {icon}
      </button>
    </Tooltip>
  )
  const mark = (dimIndex: number): React.ReactNode => {
    const name = spec.dims[dimIndex].label
    if (dimIndex === view.across.dim) {
      const Icon = view.across.rising ? MoveRight : MoveLeft
      return <Tooltip content={`${name} runs across the face and rises to the ${view.across.rising ? 'right' : 'left'}.`} side="left"><Icon size={14} className="text-accent-400" /></Tooltip>
    }
    if (dimIndex === view.up.dim) {
      const Icon = view.up.rising ? MoveUp : MoveDown
      return <Tooltip content={`${name} runs up the face and rises toward the ${view.up.rising ? 'top' : 'bottom'}.`} side="left"><Icon size={14} className="text-accent-400" /></Tooltip>
    }
    const Icon = view.depth.rising ? MoveUpRight : MoveDownLeft
    return <Tooltip content={`${name} is the depth and rises ${view.depth.rising ? 'into the screen' : 'toward you'}. Scroll over the face to move through it.`} side="left"><Icon size={14} className="text-muted" /></Tooltip>
  }

  const shown = (dimIndex: number): number => Number(pick.values[dimIndex].toFixed(spec.dims[dimIndex].decimals))
  const hasAlpha = alpha !== undefined && onAlphaChange !== undefined

  return (
    <div className="flex flex-col gap-2" style={{ width: CUBE_SIZE + 48 }}>
      <SegmentedRadio aria-label="Color space" options={SPACE_OPTIONS} value={space} onChange={setSpace} />

      <div className="grid" style={{ gridTemplateColumns: `24px ${CUBE_SIZE}px 24px`, gridTemplateRows: `24px ${CUBE_SIZE}px 24px` }}>
        {arrow('up', <ChevronUp size={16} />, 'col-start-2 row-start-1')}
        {arrow('left', <ChevronLeft size={16} />, 'col-start-1 row-start-2')}
        {arrow('right', <ChevronRight size={16} />, 'col-start-3 row-start-2')}
        {arrow('down', <ChevronDown size={16} />, 'col-start-2 row-start-3')}

        {/* The view. At rest it is the flat face alone, so its pixels are
            exact. During a turn, and while the view is tipped, the face is
            hidden and a canvas over it, reaching out over the arrows, draws
            the three planes. */}
        <div className={`col-start-2 row-start-2 relative ${turn ? 'pointer-events-none' : ''}`}>
          <div ref={backingRef} className="absolute inset-0 bg-well text-secondary" />
          {(turn || tipped) && (
            <canvas
              ref={turnCanvasRef}
              className="absolute z-10 pointer-events-none"
              style={{ left: -TURN_MARGIN, top: -TURN_MARGIN, width: CUBE_SIZE + 2 * TURN_MARGIN, height: CUBE_SIZE + 2 * TURN_MARGIN }}
            />
          )}
          <div>
            <div
              ref={faceRef}
              // Hidden by its opacity while the canvas draws the view, so it
              // still takes the wheel and the pointer.
              className={`absolute inset-0 border-0 border-line text-accent-400 ring-1 ring-line touch-none ${turn || tipped ? 'opacity-0' : ''} ${dragging ? 'cursor-none' : peeking ? 'cursor-grabbing' : 'cursor-crosshair'}`}
              // The middle button would start the browser's own scrolling.
              onMouseDown={e => { if (e.button === 1) e.preventDefault() }}
              onPointerDown={e => {
                if (turn) return
                if (e.button === 1) {
                  e.preventDefault()
                  e.currentTarget.setPointerCapture(e.pointerId)
                  window.clearTimeout(tipTimer.current)
                  // A drag takes over from whatever the view was doing.
                  cancelAnimationFrame(tipRaf.current)
                  tipRaf.current = 0
                  landing.current = null
                  peek.current = { clientX: e.clientX, clientY: e.clientY, yaw: tip.current.yaw, pitch: tip.current.pitch }
                  setPeeking(true)
                  return
                }
                if (e.button !== 0) return
                if (tipped) stopTip()
                const r = e.currentTarget.getBoundingClientRect()
                if (r.width <= 0) return
                const scale = CUBE_SIZE / r.width
                // The pixel under the pointer: its middle is half a pixel in.
                const x = (e.clientX - r.left) * scale - 0.5, y = (e.clientY - r.top) * scale - 0.5
                e.currentTarget.setPointerCapture(e.pointerId)
                drag.current = { clientX: e.clientX, clientY: e.clientY, x, y, scale }
                setDragging(true)
                pickAt(x, y)
              }}
              onPointerMove={e => {
                const p = peek.current
                if (p) {
                  // As if the face were taken hold of: dragged to the right
                  // it shows what is on its left, dragged down what is on top.
                  const within = (a: number): number => Math.min(PEEK_MAX, Math.max(-PEEK_MAX, a))
                  tipTo(within(p.yaw - (e.clientX - p.clientX) * PEEK_PER_PX), within(p.pitch + (e.clientY - p.clientY) * PEEK_PER_PX), true)
                  return
                }
                const d = drag.current
                if (!d) return
                // Step by step and held at the edges, so the marker turns
                // around the moment the mouse does.
                d.x = Math.min(CUBE_SIZE - 1, Math.max(0, d.x + (e.clientX - d.clientX) * d.scale * DRAG_SPEED))
                d.y = Math.min(CUBE_SIZE - 1, Math.max(0, d.y + (e.clientY - d.clientY) * d.scale * DRAG_SPEED))
                d.clientX = e.clientX
                d.clientY = e.clientY
                pickAt(d.x, d.y)
              }}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onLostPointerCapture={endDrag}
            >
              <canvas ref={canvasRef} width={CUBE_SIZE} height={CUBE_SIZE} className="block" />
              <Marker px={pick.px} py={pick.py} />
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        {spec.dims.map((d, i) => (
          <div
            key={`${space}-${i}`}
            className="flex items-center gap-1.5"
            onPointerDownCapture={e => {
              if (e.button !== 0 || !onBar(e.target)) return
              barHeld.current = true
              holdTip()
            }}
            onPointerUp={endBarHold}
            onPointerCancel={endBarHold}
            onLostPointerCapture={endBarHold}
            // The bar's arrow keys step the value: tipped for a moment, like a wheel notch.
            onKeyDownCapture={e => {
              if (!e.key.startsWith('Arrow') || !onBar(e.target)) return
              holdTip()
              letGoTip()
            }}
          >
            <span className="w-4 shrink-0 flex justify-center">{mark(i)}</span>
            <div className="flex-1 min-w-0">
              <ValueBar label={d.label} min={d.min} max={d.max} step={d.step} value={shown(i)} onChange={v => setValue(i as 0 | 1 | 2, v)} />
            </div>
          </div>
        ))}
        {hasAlpha && (
          <div className="flex items-center gap-1.5">
            <span className="w-4 shrink-0" />
            <div className="flex-1 min-w-0">
              <ValueBar label="Opacity %" min={0} max={100} step={1} value={Math.round(alpha * 100)} onChange={v => onAlphaChange(v / 100)} defaultValue={100} />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
