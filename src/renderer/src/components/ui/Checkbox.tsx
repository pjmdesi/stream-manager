import React from 'react'
import { Check, X } from 'lucide-react'

/** Which button a checked box is colored like. */
type CheckVariant = 'primary' | 'danger' | 'success'

// Written out, since Tailwind only keeps classes it finds as literal text.
const CHECKED_LOOK: Record<CheckVariant, string> = {
  primary: 'btn-look btn-primary shadow-none',
  danger: 'btn-look btn-danger shadow-none',
  success: 'btn-look btn-success shadow-none',
}

/** The box of a checkbox on its own: for a row that is the control itself,
 *  with the box as its mark (a selectable stream, a track to export). The
 *  one place that draws it, so every checkbox follows the theme: its corners
 *  and border are the theme's for checkboxes (`checkbox-shape`), and a
 *  checked box is colored like a button of its kind (`btn-look`, without the
 *  button's shadow). What a checked box shows is the theme's too (its
 *  `shapes.checkbox.mark`): all four marks are in the box and the theme's
 *  variables show one of them (`check-mark` in index.css). `className` is
 *  for its place and, where it sits on a picture, a background. */
export function CheckMark({ checked, variant = 'primary', size = 'md', className = '' }: {
  checked: boolean
  variant?: CheckVariant
  size?: 'sm' | 'md'
  className?: string
}) {
  return (
    <span className={`checkbox-shape relative ${size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4'} flex items-center justify-center transition-colors shrink-0 ${
      checked ? `checkbox-on ${CHECKED_LOOK[variant]}` : 'border-line-strong hover:border-text-500'
    } ${className}`}>
      {checked && (
        <>
          <Check size={size === 'sm' ? 10 : 11} strokeWidth={3} className="check-mark check-mark-check" />
          <X size={size === 'sm' ? 10 : 11} strokeWidth={3} className="check-mark check-mark-cross" />
          <span className="check-mark check-mark-dot" />
          <span className="check-mark check-mark-fill" />
        </>
      )}
    </span>
  )
}

interface CheckboxProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label?: React.ReactNode
  /** The button whose color a checked box takes: Primary, or Danger for a
   *  choice that deletes something, or Success for one that marks work done. */
  variant?: CheckVariant
  size?: 'sm' | 'md'
  /** `start` puts the box beside the first line of a label of several lines. */
  align?: 'center' | 'start'
  disabled?: boolean
  className?: string
}

export function Checkbox({
  checked,
  onChange,
  label,
  variant = 'primary',
  size = 'md',
  align = 'center',
  disabled = false,
  className = '',
}: CheckboxProps) {
  const textSize = size === 'sm' ? 'text-xs' : 'text-sm'

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={() => !disabled && onChange(!checked)}
      disabled={disabled}
      className={`flex ${align === 'start' ? 'items-start' : 'items-center'} gap-2 select-none text-left ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'} ${className}`}
    >
      <CheckMark checked={checked} variant={variant} size={size} className={align === 'start' ? 'mt-px' : ''} />
      {label && <span className={`${textSize} text-label`}>{label}</span>}
    </button>
  )
}
