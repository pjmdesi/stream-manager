import { Tooltip } from './Tooltip'

/** The vertical gradient bar with its arrow track: a narrow preview bar
 *  ("spine"), and beside it one ◄ per stop at the stop's exact height, each
 *  linked by a thin line to the row that edits it.
 *
 *  It renders the bar and the track as two siblings; the rows are the
 *  caller's, in a column right after them inside the same flex row:
 *
 *    <div className="flex">
 *      <GradientSpine … />
 *      <div className="flex flex-col …">…one row per stop…</div>
 *    </div>
 *
 *  The thumbnail editor passes the click and drag handlers (click the bar to
 *  add a stop, drag an arrow to move one). Without them the spine only shows:
 *  the theme editor uses it that way for a color ramp, with `marks` for the
 *  shades the ramp produces. */

export interface SpineStop {
  key: React.Key
  /** Where the stop sits on the bar: 0 is the top, 1 the bottom. */
  pos: number
  /** Which row, counted from the top, edits this stop. */
  row: number
}

export function GradientSpine({
  barStyle, barClassName, triggerClassName, tooltip, stops, rowHeight = 24, rowGap = 6, marks,
  onBarClick, onDragStart, onDrag, onDragEnd,
}: {
  /** The bar's background: the gradient, usually over a checker. */
  barStyle: React.CSSProperties
  barClassName: string
  /** Classes for the wrapper that sizes and places the bar. */
  triggerClassName: string
  tooltip: React.ReactNode
  /** In the order the caller keeps them, which must stay stable while one is
   *  dragged: a moved node would lose the pointer. */
  stops: SpineStop[]
  /** Height of one row and the gap between rows, in pixels. They decide how
   *  tall the track is and where each link line ends. */
  rowHeight?: number
  rowGap?: number
  /** Small ticks on the track, 0 to 1 from the top, for points of interest
   *  that are not stops. */
  marks?: number[]
  onBarClick?: (pos: number) => void
  onDragStart?: (index: number) => void
  onDrag?: (index: number, pos: number) => void
  onDragEnd?: (index: number, pos: number) => void
}) {
  const rowCount = Math.max(1, ...stops.map(s => s.row + 1))
  const trackH = rowCount * rowHeight + (rowCount - 1) * rowGap
  // Triangle occupies 0..6; the link line gets the remaining 3px (halved
  // from 6, tuned by eye).
  const TRACK_W = 9
  const draggable = !!onDrag
  const posFromEvent = (e: React.PointerEvent<SVGRectElement>): number | null => {
    const svg = e.currentTarget.ownerSVGElement
    if (!svg) return null
    const r = svg.getBoundingClientRect()
    if (r.height <= 0) return null
    return Math.round(Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) * 100) / 100
  }
  return (
    <>
      <Tooltip content={tooltip} side="top" triggerClassName={triggerClassName}>
        <div
          className={barClassName}
          style={barStyle}
          onClick={onBarClick ? e => {
            const r = e.currentTarget.getBoundingClientRect()
            if (r.height > 0) onBarClick((e.clientY - r.top) / r.height)
          } : undefined}
        />
      </Tooltip>
      {/* Arrow track: each ◄ rides the bar at its stop's EXACT position
          (top = 0, bottom = 1), and a link line runs from the triangle's
          right edge to its row's left edge, diagonal whenever the stop
          position and its row don't align. */}
      <svg
        className="shrink-0 text-strong/50"
        width={TRACK_W}
        height={trackH}
        viewBox={`0 0 ${TRACK_W} ${trackH}`}
        style={{ overflow: 'visible' }}
      >
        {marks?.map((m, i) => {
          // A tick is one pixel thick, so it is drawn on a whole pixel row:
          // the middle of a row is a half coordinate. Between rows it would
          // smear over two and look fainter than its neighbors.
          const y = Math.min(trackH - 1, Math.max(0, Math.round(Math.min(1, Math.max(0, m)) * trackH - 0.5))) + 0.5
          return <line key={`mark-${i}`} x1={0} y1={y} x2={5} y2={y} stroke="currentColor" strokeWidth={1} shapeRendering="crispEdges" />
        })}
        {stops.map((st, index) => {
          const ay = Math.min(1, Math.max(0, st.pos)) * trackH
          const ry = st.row * (rowHeight + rowGap) + rowHeight / 2
          return (
            <g key={st.key}>
              <line x1={6} y1={ay} x2={TRACK_W} y2={ry} stroke="currentColor" strokeWidth={1} />
              <path d={`M0 ${ay} L6 ${ay - 5} L6 ${ay + 5} Z`} fill="currentColor" />
              {/* Invisible widened hit area so the 6px triangle drags
                  without pixel hunting (THU-7). Pointer capture keeps the
                  drag alive off the track. */}
              {draggable && (
                <rect
                  x={-3}
                  y={ay - 8}
                  width={TRACK_W + 3}
                  height={16}
                  fill="transparent"
                  style={{ cursor: 'ns-resize' }}
                  onPointerDown={e => {
                    e.stopPropagation()
                    onDragStart?.(index)
                    e.currentTarget.setPointerCapture(e.pointerId)
                  }}
                  onPointerMove={e => {
                    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
                    const pos = posFromEvent(e)
                    if (pos === null || pos === st.pos) return
                    onDrag?.(index, pos)
                  }}
                  onPointerUp={e => {
                    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
                    e.currentTarget.releasePointerCapture(e.pointerId)
                    onDragEnd?.(index, posFromEvent(e) ?? st.pos)
                  }}
                />
              )}
            </g>
          )
        })}
      </svg>
    </>
  )
}
