import React from 'react'
import { Check } from 'lucide-react'
import { Tooltip } from './Tooltip'

/** Toggle pill: the second checkbox. The stream-detail sidebar's style for
 *  OVERRIDE switches that own an adjacent input (Twitch custom
 *  title/category; the Series toggle is the same look hand-rolled in
 *  its segment group), and the link modal's list filter (STR-39). Off by
 *  default; turning it ON wears the primary-button chrome, as the theme has
 *  it (`btn-look btn-primary`, the same as "New stream"), so the enabled
 *  state is unmistakable.
 *  `segment` embeds the pill as the left anchor of a bordered lockup; the
 *  standalone form is its own box, with the corners and the border the theme
 *  gives buttons. A plain yes/no setting stays Checkbox. Lived in
 *  StreamsPage.tsx until 2026-10-24.
 *  Since 2026-12-17 every toggle of the app is this one. `tone` is for a
 *  toggle whose color says something when it is on: Mute is `danger`, Solo
 *  `caution`, a tool's switch `tools`. `size` is `sm` (30 px), `dense`
 *  (24 px) or `micro` (20 px). `icon` replaces the check mark, and without
 *  a label the toggle is a square around it.
 *  A toggle that is a row of a list (the audio tracks of the Export Clip
 *  dialog, PLR-43) takes `detail`, a second and quieter line under the
 *  label, and `trailing`, what stands at its right end; the label then
 *  takes the width that is left, and `className="w-full"` makes the toggle
 *  fill its row. Their text takes the toggle's own color at less strength,
 *  so it reads on every button look a theme gives the toggle that is on. */
const ON = {
  primary: 'btn-look btn-primary shadow-none hover-layer',
  danger: 'btn-look btn-danger shadow-none hover-layer',
  caution: 'btn-look btn-caution shadow-none hover-layer',
  tools: 'btn-look btn-tools shadow-none hover-layer',
} as const
const SIZES = {
  sm: { box: 'btn-size-sm gap-2 text-xs', square: 'w-[30px]' },
  dense: { box: 'btn-size-dense gap-1 text-[11px] leading-4', square: 'w-6' },
  micro: { box: 'btn-size-micro gap-1 text-[9px] leading-3', square: 'w-5' },
} as const

/** The second line and the right end of a toggle that is a row: the
 *  toggle's own text color at less strength, in a regular weight. A caller
 *  uses it for a quiet part of the label as well. A toggle that is off is
 *  muted already, so its quiet parts give up less: at 70% they measured
 *  about 3 to 1 against the row, too faint for text of 11 px. */
export const QUIET = 'font-normal opacity-[0.85] [[aria-pressed=true]_&]:opacity-70'

/** The check of a toggle: full when it is on, faint when it is off, and in
 *  the same spot both ways. For the toggles that stay a `<button>` of their
 *  own (`toggleClass`) and show the check beside an icon of theirs, as the
 *  Video and Images filters of the files grid do (STR-74). */
export function ToggleCheck({ checked }: { checked: boolean }): React.JSX.Element {
  return <Check size={12} strokeWidth={3} className={`shrink-0 ${checked ? '' : 'opacity-30'}`} />
}

/** The classes of a toggle with its own box, for the few that have to stay
 *  a `<button>` of their own. `square` is for one around an icon alone. */
export function toggleClass({ checked, tone = 'primary', size = 'sm', square = false, className = '' }: { checked: boolean; tone?: keyof typeof ON; size?: keyof typeof SIZES; square?: boolean; className?: string }): string {
  // Off, the ring takes the color the label has under the pointer; on, the
  // toggle is a themed button and `btn-look` gives the ring its text color.
  const state = checked ? ON[tone] : 'border-line text-muted bg-field-soft hover-layer enabled:hover:text-label focus-visible:ring-primary/[var(--focus-ring-a)]'
  return `flex items-center max-w-full font-medium btn-shape btn-border ${SIZES[size].box} ${square ? `${SIZES[size].square} justify-center [--btn-px:0px]` : 'text-left'} [--btn-edge:1px] btn-pad btn-transition focus:outline-none focus-visible:ring-2 focus-visible:ring-inset disabled:dim-40 disabled:cursor-not-allowed ${state} ${className}`
}

export function TogglePill({ checked, onChange, tooltip, label, detail, trailing, segment, tone = 'primary', size = 'sm', icon, disabled, tooltipSide = 'top', className = '' }: {
  checked: boolean
  onChange: (v: boolean) => void
  /** Describes what the click does NOW (per the tooltip rule). */
  tooltip: React.ReactNode
  /** Omit for an icon-only pill (segment lockups) — the tooltip then
   *  carries the whole explanation. */
  label?: React.ReactNode
  /** A second, quieter line under the label. */
  detail?: React.ReactNode
  /** What stands at the right end of the toggle, after the label. */
  trailing?: React.ReactNode
  /** Render as the LEFT SEGMENT of a bordered lockup (the series /
   *  Twitch-override groups): no own border box — full-height, a
   *  hairline on the right, squared corners; the host group supplies
   *  the border, background, and rounding. */
  segment?: boolean
  tone?: keyof typeof ON
  size?: keyof typeof SIZES
  /** In place of the check mark; `false` for none (a letter is the label). */
  icon?: React.ReactNode | false
  disabled?: boolean
  tooltipSide?: 'top' | 'bottom' | 'left' | 'right'
  className?: string
}) {
  const stateCls = checked
    ? ON[tone]
    : `text-muted hover-layer enabled:hover:text-label focus-visible:ring-primary/[var(--focus-ring-a)]${segment ? '' : ' bg-field-soft'}`
  const mark = icon === undefined
    ? <ToggleCheck checked={checked} />
    : icon === false ? null : <span className="shrink-0 flex">{icon}</span>
  const square = label == null && !segment
  const row = detail != null || trailing != null
  return (
    <Tooltip content={tooltip} side={tooltipSide} triggerClassName={segment ? 'self-stretch flex' : undefined}>
      <button
        type="button"
        aria-pressed={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        // Focus affordance is a focus-VISIBLE inset ring, never a
        // background swap: focus:bg-* outranks the plain state bg, so a
        // just-clicked pill showed the focus tint instead of its checked
        // accent-tinted until blur — reading as a broken/mismatched state.
        className={segment
          ? `flex items-center gap-2 px-2.5 border-r border-line transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset text-left ${stateCls}`
          : toggleClass({ checked, tone, size, square, className })}
      >
        {mark}
        {label != null && (row
          ? (
            <span className="min-w-0 flex-1 flex flex-col">
              <span className="leading-tight">{label}</span>
              {detail != null && <span className={`mt-0.5 text-[11px] leading-tight ${QUIET}`}>{detail}</span>}
            </span>
          )
          : <span className="min-w-0">{label}</span>)}
        {trailing != null && <span className={`shrink-0 flex items-center gap-2 text-[11px] ${QUIET}`}>{trailing}</span>}
      </button>
    </Tooltip>
  )
}
