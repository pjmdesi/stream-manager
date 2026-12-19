import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { GripHorizontal, ChevronUp, ChevronDown } from 'lucide-react'
import { Tooltip } from './Tooltip'
import { fieldClass, GHOST_FIELD, type FieldSize, type FieldTone } from './field'

interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label?: React.ReactNode
  /** Rendered inline after the label text (e.g. a dirty-state dot). */
  labelSuffix?: React.ReactNode
  error?: string
  hint?: React.ReactNode
  /** At the right edge, inside the field (an eye, a clear button). */
  suffix?: React.ReactNode
  /** At the left edge, inside the field (a magnifier, a program's icon). */
  inputPrefix?: React.ReactNode
  /** How high it is (ui/field.ts). Large unless it says so. */
  size?: FieldSize
  /** The quieter fill: for a field that only shows its value. */
  quiet?: boolean
  /** Red or amber outline, for a value that is refused or needs care. */
  tone?: FieldTone
  /** For its place in a row (`flex-1 min-w-0`, `w-48`). */
  wrapperClassName?: string
}

// Where what sits inside the field goes, and the padding that clears it.
const PREFIX_AT: Record<FieldSize, string> = { lg: 'left-3', sm: 'left-2.5', dense: 'left-2' }
const PREFIX_PAD: Record<FieldSize, string> = { lg: 'pl-9', sm: 'pl-8', dense: 'pl-6' }
const SUFFIX_AT: Record<FieldSize, string> = { lg: 'right-3', sm: 'right-2', dense: 'right-1.5' }
const SUFFIX_PAD: Record<FieldSize, string> = { lg: 'pr-9', sm: 'pr-7', dense: 'pr-6' }

export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input({
  label,
  labelSuffix,
  error,
  hint,
  suffix,
  inputPrefix: prefix,
  size = 'lg',
  quiet,
  tone,
  className = '',
  wrapperClassName = '',
  id,
  ...props
}, ref) {
  const inputId = id || (typeof label === 'string' ? label.toLowerCase().replace(/\s+/g, '-') : undefined)

  return (
    <div className={`flex flex-col gap-1 ${wrapperClassName}`}>
      {label && (
        <label htmlFor={inputId} className="text-sm font-medium text-label">
          {label}{labelSuffix}
        </label>
      )}
      <div className="relative flex items-center">
        {prefix && (
          <span className={`absolute ${PREFIX_AT[size]} text-secondary pointer-events-none`}>
            {prefix}
          </span>
        )}
        <input
          ref={ref}
          id={inputId}
          className={`w-full text-ellipsis ${fieldClass({ size, quiet, tone: error ? 'danger' : tone })} disabled:opacity-50 disabled:cursor-not-allowed ${prefix ? PREFIX_PAD[size] : ''} ${suffix ? SUFFIX_PAD[size] : ''} ${className}`}
          {...props}
        />
        {suffix && (
          <span className={`absolute ${SUFFIX_AT[size]} flex items-center text-secondary`}>
            {suffix}
          </span>
        )}
      </div>
      {error && <p className="text-xs text-danger-400">{error}</p>}
      {hint && !error && <p className="text-xs text-secondary">{hint}</p>}
    </div>
  )
})

/**
 * Auto-resize a textarea to fit its content. Pass the controlled value
 * so the hook re-measures whenever it changes; the returned ref attaches
 * to the textarea. Also re-grows on width changes via a ResizeObserver
 * (sidebar/window resize, parent layout shifts).
 *
 * Use this on any bare <textarea> in the app that should grow with its
 * content. The shared Textarea component below applies it
 * automatically (opt-out via `autoGrow={false}`).
 */
export function useAutoGrowTextarea(value: string | undefined, enabled: boolean = true) {
  const ref = useRef<HTMLTextAreaElement>(null)

  // Resize to content. The `+ borderAdjust` covers the box-sizing:
  // border-box case (the height we set includes borders, scrollHeight
  // does not), without which there's a 1-2px scrollbar over the last
  // line of content.
  const grow = useCallback(() => {
    if (!enabled) return
    const ta = ref.current
    if (!ta) return
    ta.style.height = 'auto'
    const borderAdjust = ta.offsetHeight - ta.clientHeight
    ta.style.height = `${ta.scrollHeight + borderAdjust}px`
  }, [enabled])

  useLayoutEffect(() => { grow() }, [value, grow])

  // Re-grow on width changes. Width-only guard so writes from our own
  // grow() (which change height but not width) don't trigger a loop.
  useEffect(() => {
    if (!enabled) return
    const ta = ref.current
    if (!ta) return
    let lastWidth = ta.offsetWidth
    const obs = new ResizeObserver(() => {
      if (ta.offsetWidth === lastWidth) return
      lastWidth = ta.offsetWidth
      grow()
    })
    obs.observe(ta)
    return () => obs.disconnect()
  }, [enabled, grow])

  return ref
}

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string
  error?: string
  hint?: string
  size?: FieldSize
  /** The quieter fill: for a text that only shows. */
  quiet?: boolean
  /** Auto-resize to fit content as the user types. Defaults to true —
   *  every textarea in the app should grow to fit unless there's a
   *  specific reason not to (in which case pass `autoGrow={false}` and
   *  rely on the `rows` attribute for a fixed height). `rows` still
   *  acts as the minimum height when autoGrow is on. */
  autoGrow?: boolean
}

export const Textarea: React.FC<TextareaProps> = ({
  label,
  error,
  hint,
  className = '',
  id,
  size = 'lg',
  quiet,
  autoGrow = true,
  value,
  ...props
}) => {
  const inputId = id || label?.toLowerCase().replace(/\s+/g, '-')
  // Auto-grow is paused once the user manually drags the resize
  // handle below — their explicit choice should stick until they
  // double-click the handle to re-engage content-fitting.
  const [manuallyResized, setManuallyResized] = useState(false)
  const ref = useAutoGrowTextarea(value as string | undefined, autoGrow && !manuallyResized)

  // Drag-to-resize via a custom handle strip below the textarea. Mirrors
  // the EditableTextField pattern from the streams sidebar — full-bottom-
  // edge hit target instead of the native bottom-right corner. The
  // mousedown flips off auto-grow so subsequent content changes don't
  // fight the user's chosen height. Double-click re-enables auto-grow
  // and the useAutoGrowTextarea hook re-fires its grow() (the hook
  // re-runs when its `enabled` arg flips back on), snapping the
  // textarea back to content height.
  const handleResizeStart = useCallback((e: React.MouseEvent) => {
    if (!autoGrow) return
    e.preventDefault()
    const ta = ref.current
    if (!ta) return
    setManuallyResized(true)
    const startY = e.clientY
    const startHeight = ta.offsetHeight
    const onMove = (me: MouseEvent) => {
      const next = Math.max(40, startHeight + me.clientY - startY)
      ta.style.height = `${next}px`
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }, [autoGrow, ref])

  const handleResizeReset = useCallback(() => {
    if (!autoGrow) return
    setManuallyResized(false)
  }, [autoGrow])

  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label htmlFor={inputId} className="text-sm font-medium text-label">
          {label}
        </label>
      )}
      <div className="flex flex-col">
        <textarea
          id={inputId}
          ref={ref}
          value={value}
          className={`relative z-10 w-full resize-none ${fieldClass({ size, form: 'lines', quiet, tone: error ? 'danger' : undefined })} ${className}`}
          {...props}
        />
        {autoGrow && (
          // Tucks 8px (= the textarea's bottom corner radius) up into
          // the textarea so the handle's top edges sit BEHIND the
          // textarea's rounded bottom corners. The textarea has
          // `relative z-10` so its opaque background covers the
          // tucked top of the handle except in the rounded-corner
          // cutouts — so the hover tint only peeks through where the
          // textarea's bg ends due to the rounded shape, and the
          // visible portion of the handle continues below.
          <div
            onMouseDown={handleResizeStart}
            onDoubleClick={handleResizeReset}
            className="group relative z-0 cursor-ns-resize flex items-center justify-center h-4 rounded-b-lg hover:bg-hover transition-colors pt-[8px] mt-[-8px]"
          >
            <Tooltip content="Drag to resize · double-click to reset" side="bottom">
              <GripHorizontal size={10} className="text-muted group-hover:text-label" />
            </Tooltip>
          </div>
        )}
      </div>
      {error && <p className="text-xs text-danger-400">{error}</p>}
      {hint && !error && <p className="text-xs text-secondary">{hint}</p>}
    </div>
  )
}

interface SelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  label?: React.ReactNode
  error?: string
  hint?: React.ReactNode
  /** The entries. A list with headings (`optgroup`), or one whose entries
   *  need more than a value and a name, passes its own as children. */
  options?: { value: string; label: string }[]
  size?: FieldSize
  tone?: FieldTone
  /** Without a frame, inside a box that has one (ui/field.ts). */
  ghost?: boolean
  /** For its place in a row (`flex-1 min-w-0`, `max-w-[180px]`). */
  wrapperClassName?: string
}

// The right side leaves room for the arrow, which `select-themed`
// (index.css) draws as a background, so no element is laid over the list.
export const SELECT_PAD: Record<FieldSize, string> = { lg: 'pr-9', sm: 'pr-7', dense: 'pr-6' }

/** A list to pick from: the system's own list, drawn as a field. */
export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(function Select({
  label,
  error,
  hint,
  options,
  children,
  size = 'lg',
  tone,
  ghost = false,
  className = '',
  wrapperClassName = '',
  id,
  ...props
}, ref) {
  const inputId = id || (typeof label === 'string' ? label.toLowerCase().replace(/\s+/g, '-') : undefined)

  return (
    <div className={`flex flex-col gap-1 ${wrapperClassName}`}>
      {label && (
        <label htmlFor={inputId} className="text-sm font-medium text-label">
          {label}
        </label>
      )}
      <select
        ref={ref}
        id={inputId}
        className={`select-themed w-full min-w-0 truncate ${ghost ? `${GHOST_FIELD} text-xs pl-2` : fieldClass({ size, tone: error ? 'danger' : tone })} disabled:opacity-50 disabled:cursor-not-allowed ${SELECT_PAD[size]} ${className}`}
        {...props}
      >
        {options?.map(opt => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
        {children}
      </select>
      {error && <p className="text-xs text-danger-400">{error}</p>}
      {hint && !error && <p className="text-xs text-secondary">{hint}</p>}
    </div>
  )
})

/**
 * A time of day: the number field's form for a time, with the same frame and
 * the same digits. It has no arrows at its right: a time is typed, or
 * stepped part by part with the arrow keys, which the browser does. The
 * clock opens the browser's own list, until STR-9 replaces that.
 *
 * `lead` goes in front of the time, inside the frame: the date of a
 * broadcast, which is a button. The value is `HH:MM`, or '' when empty.
 */
export function TimeInput({ value, onChange, size = 'sm', disabled, quiet, tone, lead, className = 'w-fit', 'aria-label': ariaLabel }: {
  value: string
  onChange: (next: string) => void
  size?: FieldSize
  disabled?: boolean
  quiet?: boolean
  tone?: FieldTone
  lead?: React.ReactNode
  /** Extra classes on the frame, for its width or its place in a row. */
  className?: string
  'aria-label': string
}) {
  // The time as typed, or null when not editing. Where a change is saved
  // before it comes back as the value, the old value is set again between
  // two digits, and the browser then starts the part over: 30 minutes
  // became 00. With a draft the field shows what was typed until it is left.
  const [draft, setDraft] = useState<string | null>(null)
  return (
    // What leads stays as it is while the time is off: it works on its own.
    <div className={`${fieldClass({ size, form: 'frame', quiet, tone })} ${disabled && !lead ? 'opacity-50' : ''} ${className}`}>
      {lead && <div className="flex shrink-0 border-r border-line font-mono font-[350] tabular-nums">{lead}</div>}
      <input
        type="time"
        value={draft ?? value}
        onChange={e => { setDraft(e.target.value); onChange(e.target.value) }}
        onBlur={() => setDraft(null)}
        disabled={disabled}
        aria-label={ariaLabel}
        // color-scheme draws the clock and its list for the theme: dark, or
        // light in a light theme (`--color-scheme`).
        className={`w-full min-w-0 bg-transparent font-mono font-[350] ${size === 'lg' ? 'ps-3 pe-2' : 'ps-2 pe-1.5'} ${tone === 'danger' ? 'text-danger-400' : 'text-primary'} focus:outline-none disabled:cursor-not-allowed ${lead ? 'disabled:opacity-50' : ''} [color-scheme:var(--color-scheme,dark)]`}
      />
    </div>
  )
}

interface NumberInputProps {
  value: number
  onChange: (next: number) => void
  min?: number
  max?: number
  /** Per-click increment for the +/- buttons (and arrow keys when the
   *  input is focused). Defaults to 1. */
  step?: number
  placeholder?: string
  disabled?: boolean
  /** Extra classes on the outer flex wrapper — typically used to set
   *  width (e.g. `w-full`, `w-20`). */
  className?: string
  title?: string
  /** Small gray "(…)" note rendered inside the field's right edge (before
   *  the spinner buttons) — e.g. the effective value when the entered one
   *  is clamped by geometry. Display-only, non-interactive. */
  inlineNote?: string
  /** How high it is (ui/field.ts): dense in the editors' panels, large in
   *  a form beside other large fields. */
  size?: FieldSize
  /** Strip the field's own chrome (background, borders, rounding) so it
   *  can sit inside a composite input that provides the frame — e.g.
   *  ColorAlphaField's unified swatch|hex|opacity control. */
  frameless?: boolean
  merged?: boolean
  /** Escape pressed while the field is focused. Wired by callers that give
   *  Escape a "zero this field" meaning (e.g. ColorAlphaField's opacity).
   *  The key event is consumed, so it never reaches page-level handlers. */
  onEscape?: () => void
  /** Opt out of the Shift = ×10 stepping for tiny-range fields where a ×10
   *  jump spans most of the range (max simultaneous conversions, the relay
   *  port). Also drops the "(Shift = ×10)" note from the spinner tooltips,
   *  since a shown hint must never be wrong. APP-22 exception list. */
  disableShiftStep?: boolean
  /** Stepping lands on the next multiple of `step` instead of adding the
   *  step to a fractional value: 10.3 goes to 11, then 12 (and down to 10).
   *  The thumbnail editor's position and size fields turn this on while
   *  pixel snap is on, and its rotation field always (THU-27). Typed values
   *  are never altered by it. */
  snapToStep?: boolean
  /** Wraps or otherwise normalizes every committed value (typed, spinner,
   *  arrow key). The field keeps showing the text as typed until it loses
   *  focus, so the user can clear it, type a minus sign, or type past the
   *  range and see it fold when they are done, while the stored value is
   *  already the wrapped one (one undo entry, no second commit on blur).
   *  Angle fields pass `normalizeAngle` (style guide, "Angle fields"). */
  wrap?: (n: number) => number
  'aria-label'?: string
}

/**
 * NumberInput — number field with custom vertical +/- buttons stacked
 * on the right edge. Replaces the native Chromium number-spinner with
 * a styled control consistent with the rest of the app's inputs.
 * Pair with `min`/`max` to clamp; the buttons disable at the extremes.
 *
 * The component is a primitive: it owns no label/error/hint. Wrap it
 * in your own layout to add those. Used in the thumbnail editor's
 * properties panel (x, y, width, height, rotation, opacity, font
 * size, stroke, shadow offsets, etc.) and intended for any other
 * single-row number field that needs the +/- affordance.
 */
export const NumberInput: React.FC<NumberInputProps> = ({
  value, onChange, min, max, step = 1, placeholder, disabled, className = '', title,
  inlineNote, size = 'dense', frameless = false, merged = false, onEscape, disableShiftStep = false,
  snapToStep = false, wrap, 'aria-label': ariaLabel,
}) => {
  const clamp = (n: number) => {
    let next = n
    if (min !== undefined) next = Math.max(min, next)
    if (max !== undefined) next = Math.min(max, next)
    return wrap ? wrap(next) : next
  }
  // Step amount honors Shift for a 10× nudge — matches the convention
  // in Photoshop / Affinity / Figma's number fields. The result snaps to
  // the step's decimal precision: fractional steps (e.g. the 0.05 filter
  // nudges) would otherwise accumulate float artifacts in the field
  // (0.30000000000000004). A fractional VALUE keeps its own extra decimals
  // (two at most) unless `snapToStep` asks the step to land on the next
  // multiple instead.
  const stepDecimals = (String(step).split('.')[1] ?? '').length
  const stepBy = (dir: 1 | -1, shift: boolean) => {
    const amount = step * (shift && !disableShiftStep ? 10 : 1)
    let next: number
    if (snapToStep) {
      const eps = 1e-9
      next = dir > 0 ? Math.floor(value / amount + eps) * amount + amount : Math.ceil(value / amount - eps) * amount - amount
      next = Number(next.toFixed(stepDecimals))
    } else {
      next = Number((value + dir * amount).toFixed(Math.max(stepDecimals, 2)))
    }
    setDraft(null)
    onChange(clamp(next))
  }
  const shiftNote = disableShiftStep ? '' : ' (Shift = ×10)'
  const atMin = min !== undefined && value <= min
  const atMax = max !== undefined && value >= max
  // What the user has typed since focusing, or null when not editing. React
  // writes "0" into an EMPTY number input whenever the value prop is 0 and
  // the component re-renders, and every edit here re-renders (the parent
  // commits it), so without a draft a field sitting at 0 could never be
  // cleared to type a minus sign. While a draft exists the input shows the
  // draft verbatim; it is dropped on blur, when the parent's value shows
  // again (wrapped, if a `wrap` is set).
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft !== null ? draft : (Number.isFinite(value) ? value : '')
  const arrowSize = size === 'lg' ? 12 : 10
  const arrowWidth = size === 'lg' ? 'w-6' : 'w-4'

  const field = (
    <div className={`relative ${frameless ? 'flex items-stretch' : `${fieldClass({ size, form: 'frame' })} ${disabled ? 'opacity-50' : ''}`} ${className}`}>
      {inlineNote && (
        <span className="absolute right-5 top-1/2 -translate-y-1/2 text-[10px] text-muted tabular-nums pointer-events-none">
          ({inlineNote})
        </span>
      )}
      <input
        // eslint-disable-next-line no-restricted-syntax -- the one sanctioned raw number input: this IS the NumberInput primitive the app rule points everyone at
        type="number"
        value={shown}
        onChange={e => {
          // Typed values are clamped to min/max but NOT wrapped: wrapping
          // mid-keystroke would fold "-3" or "40" out from under the user.
          // An empty or partial entry ("", "-") keeps the draft and commits
          // nothing; the value settles on blur.
          // The draft shows the text as typed, so `wrap` CAN apply to the
          // committed value at once (-30 is stored as 330 while the field
          // still reads -30); that keeps the whole entry inside one undo
          // gesture instead of a second commit on blur.
          const text = e.target.value
          setDraft(text)
          if (text === '') return
          const n = Number(text)
          if (!Number.isFinite(n)) return
          let next = n
          if (min !== undefined) next = Math.max(min, next)
          if (max !== undefined) next = Math.min(max, next)
          onChange(wrap ? wrap(next) : next)
        }}
        // Arrow keys nudge the value (Shift → 10× step). We preventDefault
        // so the browser's native step doesn't fire alongside ours
        // (would double-step). Native step is also stripped from the
        // Chromium spinner via the arbitrary selectors below, but
        // arrow keys still trigger it on a focused number input.
        onKeyDown={e => {
          if (e.key === 'ArrowUp') {
            e.preventDefault()
            stepBy(1, e.shiftKey)
          } else if (e.key === 'ArrowDown') {
            e.preventDefault()
            stepBy(-1, e.shiftKey)
          } else if (e.key === 'Escape' && onEscape) {
            e.preventDefault()
            e.stopPropagation()
            onEscape()
          } else if (e.key === 'Enter') {
            // Enter settles the field the way leaving it does (wrap runs
            // in onBlur).
            e.currentTarget.blur()
          }
        }}
        // Canonicalize what's DISPLAYED once editing ends. React compares a
        // number input's typed string to the value prop with LOOSE equality,
        // so when they agree numerically ("0100" == 100, "1.50" == 1.5) it
        // skips the DOM write and the odd-looking text lingers even though
        // the committed value is correct. Writing the node directly is the
        // only way to override that; the value itself is already clamped in
        // onChange, so this is purely cosmetic.
        onBlur={e => {
          // Editing is over: drop the draft, so the field shows the
          // committed (and, for angles, wrapped) value; an empty field falls
          // back to the last committed value.
          setDraft(null)
          const canonical = Number.isFinite(value) ? String(value) : ''
          if (e.target.value !== canonical) e.target.value = canonical
        }}
        min={min}
        max={max}
        step={step}
        placeholder={placeholder}
        disabled={disabled}
        aria-label={ariaLabel}
        // The arbitrary selectors strip Chromium's native spin buttons
        // since we render our own vertical +/- buttons to the right.
        className={`w-full min-w-0 bg-transparent font-mono font-[350] ${merged ? 'ps-1' : size === 'lg' ? 'ps-3' : 'ps-2'} ${frameless ? 'text-xs' : ''} ${inlineNote ? 'pr-12' : ''} text-primary placeholder-muted focus:outline-none transition-colors ${frameless ? 'disabled:opacity-50' : 'disabled:cursor-not-allowed'} [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`}
      />
      <div className="flex flex-col shrink-0">
        {/* Tooltips name the actual step so a large increment (e.g. the
            cache limit's 128) reads as intended, not broken. */}
        <Tooltip content={`+${step}${shiftNote}`} side="right" triggerClassName="flex-1 flex min-h-0">
        <button
          type="button"
          tabIndex={-1}
          onClick={e => stepBy(1, e.shiftKey)}
          disabled={disabled || atMax}
          className={`flex-1 flex items-center justify-center ${arrowWidth} text-secondary hover:text-primary hover:bg-hover transition-colors disabled:dim-30 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-secondary`}
          aria-label="Increment"
        >
          <ChevronUp size={arrowSize} strokeWidth={2.5} />
        </button>
        </Tooltip>
        <Tooltip content={`-${step}${shiftNote}`} side="right" triggerClassName="flex-1 flex min-h-0">
        <button
          type="button"
          tabIndex={-1}
          onClick={e => stepBy(-1, e.shiftKey)}
          disabled={disabled || atMin}
          className={`flex-1 flex items-center justify-center ${arrowWidth} text-secondary hover:text-primary hover:bg-hover transition-colors disabled:dim-30 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-secondary`}
          aria-label="Decrement"
        >
          <ChevronDown size={arrowSize} strokeWidth={2.5} />
        </button>
        </Tooltip>
      </div>
    </div>
  )
  // The optional `title` prop is a field-level tooltip (custom Tooltip, never
  // the native title attribute — app rule).
  return title ? <Tooltip content={title} triggerClassName="block">{field}</Tooltip> : field
}
