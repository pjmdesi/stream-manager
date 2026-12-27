import React from 'react'
import { useAnimationConfig } from '../../hooks/useAnimationConfig'

/** The switch on its own: for a row that is the control itself (a row of
 *  the thumbnail editor's Asset sources menu). The one place that draws it.
 *
 *  It is a checkbox's box drawn wider, with a knob that slides from its left
 *  to its right, so it follows the theme as a checkbox does: the corners and
 *  the border are the theme's for checkboxes (`checkbox-shape`), and a
 *  switch that is on has the colors of a checked box (`checkbox-on`, the
 *  Primary button's). What draws the knob is in index.css (`switch-track`,
 *  `switch-knob`). The slide takes the app's animation settings: none with
 *  animations off, five times as long with the slow ones. */
export function SwitchMark({ checked, size = 'md', className = '' }: {
  checked: boolean
  size?: 'sm' | 'md'
  className?: string
}) {
  const anim = useAnimationConfig()
  return (
    <span className={`switch-track checkbox-shape group/switch ${size === 'sm' ? '[--switch-w:24px] [--switch-h:14px]' : '[--switch-w:28px] [--switch-h:16px]'} transition-colors ${
      checked ? 'checkbox-on btn-look btn-primary shadow-none' : 'border-line-strong hover:border-text-500'
    } ${className}`}>
      <span className={`switch-knob ${checked ? '' : 'bg-line-strong group-hover/switch:bg-text-500'}`} style={{ transitionDuration: `${anim.duration(150)}ms` }} />
    </span>
  )
}

interface SwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  /** Beside the switch, as a checkbox's label is. The switch has no text
   *  of its own. */
  label?: React.ReactNode
  /** As high as a checkbox of the same size, so the two swap in a row. */
  size?: 'sm' | 'md'
  /** `start` puts the switch beside the first line of a label of several lines. */
  align?: 'center' | 'start'
  disabled?: boolean
  /** What it turns on, for a switch without a label. */
  'aria-label'?: string
  className?: string
}

/**
 * An option that is on or off and stays that way: a setting of the app, of a
 * rule, of a preset, of a layer (APP-75). A checkbox is for the other two
 * jobs: picking the items an action applies to, and a choice made once in a
 * dialog for the action it is about to run.
 */
export function Switch({
  checked,
  onChange,
  label,
  size = 'md',
  align = 'center',
  disabled = false,
  'aria-label': ariaLabel,
  className = '',
}: SwitchProps) {
  const textSize = size === 'sm' ? 'text-xs' : 'text-sm'
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => !disabled && onChange(!checked)}
      disabled={disabled}
      className={`flex ${align === 'start' ? 'items-start' : 'items-center'} gap-2 select-none text-left ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'} ${className}`}
    >
      <SwitchMark checked={checked} size={size} className={align === 'start' ? 'mt-px' : ''} />
      {label && <span className={`${textSize} text-label`}>{label}</span>}
    </button>
  )
}
