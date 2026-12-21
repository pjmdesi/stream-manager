import type { ReactNode } from 'react'
import { Tooltip } from './Tooltip'
import { CollapsibleLabel } from './CollapsibleLabel'
import type { FieldSize } from './field'

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  /** What the choice is. A choice whose word says it all has none. */
  tooltip?: ReactNode
  /** In front of the label, or in its place (`iconOnly`). */
  icon?: ReactNode
  /** Something square at the part's left edge, edge to edge (the gradient
   *  kinds show the current stops drawn as each kind); the label centers in
   *  the rest. */
  lead?: ReactNode
  /** The dot of something changed, in the part's corner, where it takes no
   *  room from the label (the theme editor). */
  mark?: boolean
  /** The mark of something to look at, in the part's other upper corner:
   *  a small triangle in the caution color (the theme editor, on a tab
   *  that holds text that is hard to read). */
  warn?: boolean
  /** This choice is off, and keeps its place. */
  disabled?: boolean
}

// Written out whole, so that Tailwind finds every class.
const SIZES: Record<FieldSize | 'micro', string> = { lg: 'switch-lg', sm: 'switch-sm', dense: 'switch-dense', micro: 'switch-micro' }

/**
 * A switch between a few choices (a radio): every choice is visible and one
 * click away. A longer list takes `Select`.
 *
 * It is drawn as buttons joined into one (APP-14): the chosen part is the
 * theme's Primary button, the others are Secondary. Each part keeps its
 * outline and neighbors share one line, with the chosen part on top, so its
 * outline is whole. The corners and the side borders of buttons apply to
 * the outer sides only (`switch-part` in index.css).
 *
 * The three sizes are the ones of inputs (ui/field.ts): `lg` in forms and
 * Settings, `sm` in toolbars and the stream sidebar, `dense` in the editors.
 * A fourth, `micro` (20 px), is for the header of a panel or a card: a filled
 * switch looks higher than a field of the same size, and a header has little
 * room above and below it.
 * The parts are equally wide and fill the room they get, unless the switch
 * is `fit`: then each is as wide as its word.
 */
export function SegmentedRadio<T extends string>({
  'aria-label': ariaLabel, options, value, onChange, disabled = false, size = 'dense', fit = false, iconOnly = false, collapsibleLabel, tabs = false, tooltipSide = 'top', className = '',
}: {
  'aria-label': string
  options: readonly SegmentedOption<T>[]
  /** null while the choice is still loading: no part is chosen then. */
  value: T | null
  onChange: (value: T) => void
  disabled?: boolean
  size?: FieldSize | 'micro'
  /** Every part as wide as what is in it. */
  fit?: boolean
  /** Icons alone: the labels are their names for a screen reader. */
  iconOnly?: boolean
  /** The labels slide away to the icons where there is no room: the classes
   *  that show them, as `Button` takes them (ui/CollapsibleLabel). */
  collapsibleLabel?: string
  /** The choices show one of several views: tabs, to a screen reader. */
  tabs?: boolean
  /** Where the parts' tooltips open. */
  tooltipSide?: 'top' | 'bottom' | 'left' | 'right'
  /** Appended to the group's classes, for its place in a row (`flex-1 min-w-0`). */
  className?: string
}) {
  return (
    <div role={tabs ? 'tablist' : 'radiogroup'} aria-label={ariaLabel} className={`isolate flex ${fit ? 'w-fit' : 'switch-even'} ${SIZES[size]} ${disabled ? 'opacity-50' : ''} ${className}`}>
      {options.map((o, i) => {
        const on = o.value === value
        const off = disabled || !!o.disabled
        const part = (
          <button
            type="button"
            role={tabs ? 'tab' : 'radio'}
            aria-checked={tabs ? undefined : on}
            aria-selected={tabs ? on : undefined}
            aria-label={iconOnly || collapsibleLabel ? o.label : undefined}
            disabled={off}
            onClick={() => { if (!on) onChange(o.value) }}
            // A part that is off takes no pointer, so the tooltip's own box
            // gets it and can say why.
            className={`btn-look btn-shape switch-part ${i === 0 ? 'switch-first' : ''} ${i === options.length - 1 ? 'switch-last' : ''} ${
              on ? 'btn-primary z-[1]' : 'btn-secondary hover-layer'
            } ${o.lead ? 'overflow-hidden' : 'gap-1'} flex-1 min-w-0 font-medium shadow-none btn-transition focus:outline-none focus-visible:z-[2] focus-visible:ring-2 focus-visible:ring-inset disabled:pointer-events-none ${
              o.disabled && !disabled ? 'opacity-40' : ''
            }`}
          >
            {/* As wide as the part is high, inside its outline; the part's
                own corners clip it. */}
            {o.lead && <span className="self-stretch aspect-square shrink-0 -ms-[var(--switch-pad)]" aria-hidden>{o.lead}</span>}
            {o.icon && <span className="shrink-0 flex">{o.icon}</span>}
            {iconOnly ? null : collapsibleLabel
              ? <CollapsibleLabel expandClass={collapsibleLabel} collapsedMarginStart="-ms-1">{o.label}</CollapsibleLabel>
              : <span className={`${o.lead ? 'flex-1 text-center' : ''} min-w-0 truncate`}>{o.label}</span>}
            {/* A status dot: outlined in the part's own text color, which always
                stands out from the part (the dot alone was lost on a dark
                chosen part). */}
            {o.mark && <span className="absolute top-[3px] right-[3px] w-[5px] h-[5px] status-dot bg-info-dot" />}
            {/* Outlined the same way, for the same reason. */}
            {o.warn && (
              <svg className="absolute top-[1px] left-[2px]" width="8" height="7" viewBox="0 0 8 7" aria-hidden>
                <path d="M4 1 7.2 6H0.8Z" fill="rgb(var(--c-caution-dot))" stroke="currentColor" strokeWidth="0.8" strokeLinejoin="round" />
              </svg>
            )}
          </button>
        )
        // What holds a part is the flex item, with a tooltip or without, so
        // that the parts come out equally wide.
        const holder = `${fit ? '' : 'flex-1'} min-w-0 flex ${off ? 'cursor-not-allowed' : ''}`
        return o.tooltip
          ? <Tooltip key={o.value} content={o.tooltip} side={tooltipSide} triggerClassName={holder}>{part}</Tooltip>
          : <span key={o.value} className={holder}>{part}</span>
      })}
    </div>
  )
}
