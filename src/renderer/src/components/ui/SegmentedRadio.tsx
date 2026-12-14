import { Tooltip } from './Tooltip'

/**
 * A radio drawn as one framed row of segments, the kind the thumbnail
 * editor uses for a gradient's blend space: every choice is visible and one
 * click away, the chosen one is tinted. For a handful of short choices; a
 * longer list takes `Select`. Every segment has a tooltip saying what the
 * choice is.
 */
export function SegmentedRadio<T extends string>({ 'aria-label': ariaLabel, options, value, onChange, disabled = false }: {
  'aria-label': string
  options: { value: T; label: string; tooltip: string }[]
  value: T
  onChange: (value: T) => void
  disabled?: boolean
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={`flex bg-field border border-line rounded-lg overflow-hidden ${disabled ? 'opacity-40' : ''}`}>
      {options.map(o => {
        const on = o.value === value
        return (
          // The Tooltip wrapper is the flex item, so it carries flex-1.
          <Tooltip key={o.value} content={o.tooltip} triggerClassName="flex-1 min-w-0 flex">
            <button
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled}
              onClick={() => { if (!on) onChange(o.value) }}
              className={`flex-1 min-w-0 py-1 text-xs truncate transition-colors disabled:cursor-not-allowed ${
                on ? 'bg-accent-600/25 text-accent-200' : 'text-secondary enabled:hover:text-primary enabled:hover:bg-hover'
              }`}
            >
              {o.label}
            </button>
          </Tooltip>
        )
      })}
    </div>
  )
}
