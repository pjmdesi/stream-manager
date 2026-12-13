/** Chrome for the small action buttons that sit in rows, cards and panel
 *  footers: the Converter and Combine job rows, the Streams sidebar's
 *  Archive and Delete, the file cards' hover row and the files-grid toolbar.
 *  Neutral at rest and dimmed when disabled. Under the pointer the label
 *  takes the tone's color and the button gets the hover tint in that color
 *  (`hover-layer` with a `hover-tone-*`). These are raw `<button>`s wearing this class, and each
 *  carries a `<Tooltip>`.
 *
 *  `shrink-0` keeps the button from shrinking as a flex item of its row,
 *  and `min-w-max` forces its intrinsic width to its full max-content.
 *  Together these stop an inner CollapsibleLabel's `min-w-0` (needed for
 *  its 0fr/1fr collapse animation) from propagating up through the
 *  inline-grid and letting Chromium size the button to "just the icon",
 *  which rendered the label outside the button's box. */

export type RowActionTone = 'green' | 'red' | 'yellow' | 'blue' | 'accent' | 'gray' | 'pink' | 'cyan'
/** `md` for row and footer buttons; `sm` for the file cards and the
 *  files-grid toolbar, whose CollapsibleLabels use `-ms-1` to match the
 *  tighter gap. */
export type RowActionSize = 'md' | 'sm'

const BASE = 'inline-flex shrink-0 min-w-max items-center rounded-md text-[11px] text-gray-200 transition-colors hover-layer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:text-gray-200'

const SIZE: Record<RowActionSize, string> = {
  md: 'gap-1.5 px-2 py-1.5',
  sm: 'gap-1 px-1.5 py-1',
}

const TONE: Record<RowActionTone, string> = {
  green: 'hover:text-success-400 hover-tone-success',
  red: 'hover:text-danger-400 hover-tone-danger',
  yellow: 'hover:text-caution-400 hover-tone-caution',
  blue: 'hover:text-info-400 hover-tone-info',
  accent: 'hover:text-accent-300 hover-tone-accent',
  gray: 'hover:text-strong',
  pink: 'hover:text-misc-400 hover-tone-misc',
  cyan: 'hover:text-cloud-400 hover-tone-cloud',
}

export function rowActionClass(tone: RowActionTone, size: RowActionSize = 'md'): string {
  return `${BASE} ${SIZE[size]} ${TONE[tone]}`
}
