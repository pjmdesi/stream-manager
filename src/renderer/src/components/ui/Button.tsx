import React from 'react'
import { CollapsibleLabel } from './CollapsibleLabel'

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** `ghost` is the quiet button: nothing at rest, the theme's hover tint
   *  under the pointer, in the corners of buttons. */
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'tools' | 'caution'
  /** `dense` is as high as a dense input (24 px), for the panels of the
   *  editors; `icon-dense` is that as a square around an icon. */
  size?: 'icon-sm' | 'icon-dense' | 'dense' | 'sm' | 'md' | 'lg'
  /** Drawn as Glass whatever the theme says for its kind: for a button on
   *  top of a picture. */
  glass?: boolean
  /** A quiet button that deletes is red at rest too. */
  tone?: 'danger'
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

// `hover-layer` (index.css): under the pointer every variant gets a tint
// on top of its own color, at the theme's hover strength. `btn-shape`
// gives every variant the corners the theme sets for buttons, and
// `btn-pad` the padding of its size (index.css). `btn-transition` fades
// what a button fades (its colors, its ring, the hover tint) and lets its
// border and padding change at once. The focus ring is drawn inside the
// button (`ring-inset`, APP-87): outside it, a container that scrolls or
// hides its overflow cut it off wherever a button stood at its edge.
const BASE = 'inline-flex items-center font-medium btn-shape btn-pad btn-transition hover-layer focus:outline-none focus:ring-2 focus:ring-inset disabled:opacity-50 disabled:cursor-not-allowed'

// The kinds a theme styles take their colors from it: `btn-look`
// draws the button (Solid or Glass, index.css) from the variables that
// `btn-<kind>` hands it, so a variant holds no color of its own.
// `btn-border` gives them the border the theme sets for buttons, which
// shows on a Glass button; the border takes its room from the padding, so
// a button keeps its size. `--btn-edge` is the one pixel of border that
// every kind but Primary has always had in its size; Primary never had
// one, and stays two pixels smaller. Ghost is the quiet button, with
// nothing at rest, no border, and no theme setting of its own.
// The focus ring of a filled button has the color of the button's own label
// at part strength (`--focus-ring-a`, index.css): a label is picked to
// stand out from its fill, so the ring does too, where the accent was lost
// on a Solid Primary button of a light theme. `btn-look` gives a themed
// button that color. The quiet button has no fill, so its ring is the
// theme's main text color, as every ring is that sits on a plain surface;
// its own dim text color was too faint at that strength (measured
// 2026-12-20).
const VARIANTS = {
  primary: 'btn-look btn-primary btn-border',
  secondary: 'btn-look btn-secondary btn-border [--btn-edge:1px]',
  ghost: 'text-secondary enabled:hover:text-primary focus:ring-primary/[var(--focus-ring-a)]',
  danger: 'btn-look btn-danger btn-border [--btn-edge:1px]',
  success: 'btn-look btn-success btn-border [--btn-edge:1px]',
  tools: 'btn-look btn-tools btn-border [--btn-edge:1px]',
  caution: 'btn-look btn-caution btn-border [--btn-edge:1px]',
} as const

// The padding of each size, as variables `btn-pad` reads (index.css).
const SIZES = {
  'icon-sm': 'btn-size-icon-sm gap-2 text-xs',
  'icon-dense': 'btn-size-dense w-6 justify-center [--btn-px:0px] text-[11px]',
  dense: 'btn-size-dense gap-1 text-[11px] leading-4',
  sm: 'btn-size-sm gap-2 text-xs',
  md: 'btn-size-md gap-2 text-sm',
  lg: 'btn-size-lg gap-2 text-base',
} as const

/** The classes of a button, for the few that have to stay a `<button>` of
 *  their own (a ref, a drag target, a child that is laid out by hand).
 *  Anything else takes `Button`. */
export function buttonClass({ variant = 'secondary', size = 'md', glass = false, tone, className = '' }: Pick<ButtonProps, 'variant' | 'size' | 'glass' | 'tone'> & { className?: string } = {}): string {
  const look = variant === 'ghost' && tone === 'danger' ? `${QUIET_DELETE} focus:ring-danger-400/[var(--focus-ring-a)]` : VARIANTS[variant]
  return `${BASE} ${look} ${glass ? 'btn-glass' : ''} ${SIZES[size]} ${className}`
}

/** The colors of a quiet button that deletes: red at rest, so that it can
 *  be told from the buttons beside it before the pointer is on it (rule,
 *  2026-12-17). For the quiet buttons that are drawn by hand. */
export const QUIET_DELETE = 'text-danger-400 enabled:hover:text-danger-300 hover-tone-danger'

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
  glass,
  tone,
  ...props
}) => {
  return (
    <button
      className={buttonClass({ variant, size, glass, tone, className })}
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
