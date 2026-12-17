import React from 'react'
import { CollapsibleLabel } from './CollapsibleLabel'

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'success'
  /** `dense` is as high as a dense input (24 px), for the panels of the
   *  editors. */
  size?: 'icon-sm' | 'dense' | 'sm' | 'md' | 'lg'
  icon?: React.ReactNode
  loading?: boolean
  /**
   * Wraps `children` in a smoothly-animating width container that
   * collapses to icon-only at narrow widths and expands to icon+label
   * at wider widths. Pass the Tailwind class(es) that should trigger
   * expansion, e.g. `"@2xl:grid-cols-[1fr] @2xl:ms-0"`. The classes
   * MUST be statically present at the call site so Tailwind's JIT
   * picks them up.
   *
   * Replaces the `<span className="hidden @2xl:inline">Label</span>`
   * pattern: `display:none` can't be transitioned, but the `0fr`↔`1fr`
   * grid-template-columns trick CAN, so the button's width slides
   * smoothly between states.
   *
   * Implementation uses two nested spans:
   *   outer:  inline-grid grid-cols-[0fr] -ms-2  ← the negative margin
   *           cancels the button's `gap-2` while collapsed so the
   *           icon-only state has no extra whitespace.
   *   inner:  overflow-hidden whitespace-nowrap  ← clips text during
   *                                               the slide.
   * The supplied expansion class lifts `grid-cols-[0fr]→[1fr]` and
   * `-ms-2 → ms-0` in lockstep, both transitioning.
   *
   * Respects the user's disable-animations / slow-animations settings.
   *
   * Example:
   *   <Button icon={<Tags />} collapsibleLabel="@2xl:grid-cols-[1fr] @2xl:ms-0">
   *     Manage Tags
   *   </Button>
   */
  collapsibleLabel?: string
  /**
   * Pass-through to <CollapsibleLabel collapsed>. Set `true` to force
   * the label into the collapsed state regardless of the container
   * query, useful when a slide-animation needs the collapse to fire at
   * t=0 instead of waiting for the container-query crossover mid-slide.
   * Only meaningful when `collapsibleLabel` is also set.
   */
  labelCollapsed?: boolean
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  icon,
  loading,
  children,
  className = '',
  disabled,
  collapsibleLabel,
  labelCollapsed,
  ...props
}) => {
  // `hover-layer` (index.css): under the pointer every variant gets a tint
  // on top of its own color, at the theme's hover strength. `btn-shape`
  // gives every variant the corners the theme sets for buttons, and
  // `btn-pad` the padding of its size (index.css). `btn-transition` fades
  // what a button fades (its colors, its ring, the hover tint) and lets its
  // border and padding change at once.
  const baseClasses = 'inline-flex items-center font-medium btn-shape btn-pad btn-transition hover-layer focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-offset-surface-800 disabled:opacity-50 disabled:cursor-not-allowed'

  // The four kinds a theme styles take their colors from it: `btn-look`
  // draws the button (Solid or Glass, index.css) from the variables that
  // `btn-<kind>` hands it, so a variant holds no color of its own.
  // `btn-border` gives them the border the theme sets for buttons, which
  // shows on a Glass button; the border takes its room from the padding, so
  // a button keeps its size. `--btn-edge` is the one pixel of border that
  // Secondary, Danger and Success have always had in their size; Primary
  // never had one, and stays two pixels smaller. Ghost is a third kind,
  // with nothing at rest, no border, and no theme setting.
  const variantClasses = {
    primary: 'btn-look btn-primary btn-border focus:ring-accent-500',
    secondary: 'btn-look btn-secondary btn-border [--btn-edge:1px] focus:ring-accent-500/50',
    ghost: 'text-secondary enabled:hover:text-primary focus:ring-accent-500/50',
    danger: 'btn-look btn-danger btn-border [--btn-edge:1px] focus:ring-danger-500/50',
    success: 'btn-look btn-success btn-border [--btn-edge:1px] focus:ring-success-500/50'
  }

  // The padding of each size, as variables `btn-pad` reads (index.css).
  const sizeClasses = {
    'icon-sm': 'btn-size-icon-sm gap-2 text-xs',
    dense: 'btn-size-dense gap-1 text-[11px] leading-4',
    sm: 'btn-size-sm gap-2 text-xs',
    md: 'btn-size-md gap-2 text-sm',
    lg: 'btn-size-lg gap-2 text-base'
  }

  return (
    <button
      className={`${baseClasses} ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      disabled={disabled || loading}
      // data-variant lets the Modal autofocus logic distinguish
      // action buttons (primary / danger / success) from cancel-style
      // ghost/secondary ones — see Modal.tsx tryFocus().
      data-variant={variant}
      {...props}
    >
      {loading ? (
        <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
      ) : icon ? (
        <span className="shrink-0">{icon}</span>
      ) : null}
      {collapsibleLabel ? (
        <CollapsibleLabel expandClass={collapsibleLabel} collapsed={labelCollapsed}>
          {children}
        </CollapsibleLabel>
      ) : children}
    </button>
  )
}
