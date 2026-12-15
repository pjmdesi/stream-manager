import { Tooltip } from './Tooltip'

/**
 * A radio drawn as one framed row of segments: every choice is visible and
 * one click away, the chosen one is tinted. For a handful of short choices;
 * a longer list takes `Select`. Every segment has a tooltip saying what the
 * choice is. Used by the color picker for its color spaces and by the
 * thumbnail editor for a gradient's blend space and kind and a text's case.
 *
 * `size="compact"` is the lower form for a tight row: 24 px segments, 10 px
 * text, a smaller corner radius. A segment's `lead` is something square to
 * show at its left edge, edge to edge (the gradient kinds show the current
 * stops drawn as each kind); the label centers in the rest. A segment's
 * `icon` shows in place of its label, which then is its name for a screen
 * reader (the theme editor's corner shapes). A segment's `mark` puts the
 * dot of something changed after its label (the theme editor's sections).
 */
export function SegmentedRadio<T extends string>({ 'aria-label': ariaLabel, options, value, onChange, disabled = false, size = 'default', className = '' }: {
  'aria-label': string
  options: { value: T; label: string; tooltip: string; lead?: React.ReactNode; icon?: React.ReactNode; mark?: boolean }[]
  value: T
  onChange: (value: T) => void
  disabled?: boolean
  size?: 'default' | 'compact'
  /** Appended to the group's classes, for its place in a row (`flex-1 min-w-0`). */
  className?: string
}) {
  const compact = size === 'compact'
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={`flex bg-field border border-line ${compact ? 'rounded-md' : 'rounded-lg'} overflow-hidden ${disabled ? 'opacity-40' : ''} ${className}`}>
      {options.map(o => {
        const on = o.value === value
        return (
          // The Tooltip wrapper is the flex item, so it carries flex-1.
          <Tooltip key={o.value} content={o.tooltip} triggerClassName="flex-1 min-w-0 flex">
            <button
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={o.icon ? o.label : undefined}
              disabled={disabled}
              onClick={() => { if (!on) onChange(o.value) }}
              className={`flex-1 min-w-0 transition-colors disabled:cursor-not-allowed ${
                compact ? `relative h-6 ${o.lead ? 'pl-6' : ''} flex items-center justify-center text-[10px]` : 'py-1 text-xs truncate'
              } ${
                on ? 'bg-accent-600/25 text-accent-200' : 'text-secondary enabled:hover:text-primary enabled:hover:bg-hover'
              }`}
            >
              {compact ? (
                <>
                  {/* The lead fills the segment's left side as a square, with
                      no padding; the group's rounded corners clip the outer
                      ones. */}
                  {o.lead && <span className="absolute inset-y-0 left-0 w-6" aria-hidden>{o.lead}</span>}
                  {o.icon ?? <span className="truncate px-0.5">{o.label}</span>}
                </>
              ) : (o.icon ?? o.label)}
              {o.mark && <span className="inline-block w-1.5 h-1.5 rounded-full bg-info-400 ml-1 align-middle" />}
            </button>
          </Tooltip>
        )
      })}
    </div>
  )
}
