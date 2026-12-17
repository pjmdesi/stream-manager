import { useRef } from 'react'
import { NumberInput } from './Input'
import { fieldClass } from './field'
import { Tooltip } from './Tooltip'

/**
 * Blender-style value bar (THU-33): one 24 px row that is the control. The
 * bar's fill is the value (from the left, like Blender, even on ranges that
 * straddle zero), the label sits inside the bar, and the number field joins
 * it in the same frame as the readout. Drag anywhere on the bar, arrow keys
 * step it, double-click resets to `defaultValue` when one is given. Used for
 * every field with an obvious range: opacity, rotation, sizes, widths,
 * blur, a shadow's offsets, the filters. Position, which has no natural
 * ends, stays a plain field. It lived in the thumbnail editor until 2026-12-13; the
 * theme editor uses it too.
 *
 * Overdrive (`overdriveMax`, APP-14): the value may go on past `max`. The
 * overdrive is not shown until it is used, so nobody lands in it by
 * accident. Dragging on past the bar's right end starts it: a second fill,
 * in the caution color, grows from the left over the full bar, one bar's
 * length for the whole overdrive. While that fill shows, the bar is the
 * overdrive: a press or a drag inside it moves only that fill. Dragging on
 * past the left end takes it away and then pulls the first fill back, and
 * coming back in brings the overdrive back. So a drag is always one
 * unbroken run of values: the range it began in lies on the bar and the
 * other one beside it. The field and the arrow keys go up to
 * `overdriveMax` as well.
 */
export function ValueBar({
  label, min, max, step, value, onChange, defaultValue, spinnerStep, wrap, fieldUnbounded = false,
  softMax = false, snapToStep = false, inlineNote, disabled = false, overdriveMax, tooltip, name = label,
}: {
  label: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void
  /** Value a double-click on the bar resets to; also drawn as a dotted
   *  marker when it sits strictly inside the range. */
  defaultValue?: number
  /** Finer step for the +/- spinners: the bar roughs the value in at
   *  `step`, the spinners refine it (e.g. Brightness bar 0.05 → spinner
   *  0.01). Defaults to the bar step. */
  spinnerStep?: number
  /** Angle fields: the bar spans one turn and never lands on `max`; the
   *  field wraps (style guide, "Angle fields"). */
  wrap?: (n: number) => number
  /** The field takes any number (the bar still spans min..max). */
  fieldUnbounded?: boolean
  /** Blender-style soft limit: the bar spans min..max and dragging stops
   *  there, but the field accepts anything above `max` (the bar then reads
   *  full). `min` stays a hard floor. */
  softMax?: boolean
  snapToStep?: boolean
  inlineNote?: string
  disabled?: boolean
  /** The end of the overdrive, above `max` (see above). */
  overdriveMax?: number
  /** What it is called in its tooltip and to a screen reader, where the
   *  label has room for a letter only. */
  name?: string
  /** What the bar's tooltip says, in place of "drag to set". */
  tooltip?: string
}) {
  const barRef = useRef<HTMLDivElement>(null)
  const decimals = (String(step).split('.')[1] ?? '').length
  const shown = wrap ? wrap(value) : value
  const pct = Math.max(0, Math.min(100, ((shown - min) / (max - min)) * 100))
  const clampBar = (v: number) => Math.min(wrap ? max - step : max, Math.max(min, v))
  const fieldMin = fieldUnbounded ? undefined : min
  const top = overdriveMax ?? max
  const fieldMax = fieldUnbounded || softMax ? undefined : top
  // With an overdrive the value runs along two bar lengths: 0 to 1 is
  // min to max, 1 to 2 is max to overdriveMax.
  const fromLap = (lap: number): number => (lap <= 1 || overdriveMax === undefined ? min + lap * (max - min) : max + (lap - 1) * (overdriveMax - max))
  const overPct = overdriveMax !== undefined && value > max ? Math.min(100, ((value - max) / (overdriveMax - max)) * 100) : 0
  // Pointer-down jumps to the clicked position; the drag then moves the
  // value relative to that point, on both axes: right or up raises it,
  // left or down lowers it, one bar width (or height of travel) per full
  // range. Along x this is the same as absolute positioning; the y axis is
  // extra reach for fine or long adjustments, a convenience the cursor and
  // tooltip do not advertise. Hard-ranged bars stop at their ends; a
  // wrapping bar (rotation) keeps turning past them, the way its spinner
  // does.
  const dragRef = useRef<{ startX: number; startY: number; startValue: number } | null>(null)
  const snap = (v: number) => Number((wrap ? wrap(Math.round(v / step) * step) : clampBar(Math.round(v / step) * step)).toFixed(decimals))
  const snapOver = (v: number) => Number(Math.min(top, Math.max(min, Math.round(v / step) * step)).toFixed(decimals))
  const setFromPointer = (clientX: number, clientY: number, phase: 'down' | 'move') => {
    const r = barRef.current?.getBoundingClientRect()
    if (!r || r.width <= 0) return
    if (overdriveMax !== undefined) {
      // The bar is the range the value is in when the press lands; the
      // drag then runs on from there, over both ranges, in bar lengths
      // (`startValue` holds that position, 0 to 2).
      if (phase === 'down' || !dragRef.current) {
        const t = Math.min(1, Math.max(0, (clientX - r.left) / r.width))
        dragRef.current = { startX: clientX, startY: clientY, startValue: value > max ? 1 + t : t }
      }
      const { startX, startY, startValue } = dragRef.current
      const travel = (clientX - startX) - (clientY - startY)
      const next = snapOver(fromLap(Math.min(2, Math.max(0, startValue + travel / r.width))))
      if (next !== value) onChange(next)
      return
    }
    if (phase === 'down' || !dragRef.current) {
      const t = Math.min(1, Math.max(0, (clientX - r.left) / r.width))
      const next = snap(min + t * (max - min))
      dragRef.current = { startX: clientX, startY: clientY, startValue: next }
      if (next !== value) onChange(next)
      return
    }
    const { startX, startY, startValue } = dragRef.current
    const travel = (clientX - startX) - (clientY - startY)
    const next = snap(startValue + (travel / r.width) * (max - min))
    if (next !== value) onChange(next)
  }
  return (
    <div className={`${fieldClass({ size: 'dense', form: 'frame' })} ${disabled ? 'opacity-50 pointer-events-none' : ''}`}>
      <Tooltip content={tooltip ?? (defaultValue !== undefined ? `${name}: drag to set, double-click to reset` : `${name}: drag to set`)} triggerClassName="flex-1 min-w-0 flex">
        <div
          ref={barRef}
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-label={name}
          aria-valuemin={min}
          aria-valuemax={top}
          aria-valuenow={shown}
          className="relative flex-1 min-w-0 flex items-center cursor-ew-resize select-none outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent-500/50"
          onPointerDown={e => {
            if (e.button !== 0) return
            e.currentTarget.setPointerCapture(e.pointerId)
            setFromPointer(e.clientX, e.clientY, 'down')
          }}
          onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) setFromPointer(e.clientX, e.clientY, 'move') }}
          onPointerUp={e => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
            dragRef.current = null
          }}
          onDoubleClick={() => { if (defaultValue !== undefined) onChange(defaultValue) }}
          onKeyDown={e => {
            const dir = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0
            if (!dir) return
            e.preventDefault()
            const amount = step * (e.shiftKey ? 10 : 1)
            // Arrow keys respect the bar's range, except that a value already
            // typed past a soft end keeps stepping from where it is.
            const stepped = value + dir * amount
            const next = wrap ? wrap(stepped)
              : fieldUnbounded && (value > max || value < min) ? stepped
              : softMax && value > max ? Math.max(min, stepped)
              : Math.min(top, Math.max(min, stepped))
            onChange(Number(next.toFixed(decimals)))
          }}
        >
          <div className="absolute inset-y-0 left-0 bg-accent-600/25 pointer-events-none" style={{ width: `${pct}%` }} />
          {/* The overdrive, over the full first fill. */}
          {overPct > 0 && <div className="absolute inset-y-0 left-0 bg-caution-500/40 pointer-events-none" style={{ width: `${overPct}%` }} />}
          {/* Default marker: a dotted hairline where the reset value sits,
              so a bar that fills from the left still shows where neutral
              is. Left out when the default is an endpoint. */}
          {defaultValue !== undefined && defaultValue > min && defaultValue < max && (
            <div
              className="absolute inset-y-0 w-px border-l border-dotted border-line-strong pointer-events-none"
              style={{ left: `${((defaultValue - min) / (max - min)) * 100}%` }}
              aria-hidden
            />
          )}
          <span className="relative min-w-0 px-2 text-[10px] text-label truncate">{label}</span>
        </div>
      </Tooltip>
      <div className="flex w-14 shrink-0 border-l border-line">
        <NumberInput
          min={fieldMin}
          max={fieldMax}
          step={spinnerStep ?? step}
          value={value}
          onChange={onChange}
          wrap={wrap}
          snapToStep={snapToStep}
          inlineNote={inlineNote}
          disabled={disabled}
          className="w-full"
          frameless
          merged
          aria-label={`${name} value`}
        />
      </div>
    </div>
  )
}
