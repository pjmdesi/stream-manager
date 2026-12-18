/**
 * The look of an input, in one place (APP-14). Everything typed into or
 * picked from is drawn with these classes: the shared inputs (Input, Select,
 * NumberInput, SearchField and the rest), and the few spots that have to
 * draw one themselves.
 *
 * A theme sets the corners and the border of all of them (`input-shape`).
 * The sizes are in index.css: `lg` is as high as a normal button and is for
 * forms, dialogs and Settings; `sm` is as high as a small button and is for
 * toolbars and the stream sidebar; `dense` is as high as a value bar and is
 * for the editors and for rows of files.
 *
 * An input without a frame (a timecode that reads as text until it is
 * clicked, a filter at the top of its menu) is a ghost: the box it sits in
 * carries the look and only the value shows. It takes `GHOST_FIELD`.
 */
export type FieldSize = 'lg' | 'sm' | 'dense'
export type FieldTone = 'danger' | 'caution'

const SIZES: Record<FieldSize, string> = { lg: 'input-lg', sm: 'input-sm', dense: 'input-dense' }
const FORMS = { line: 'input-line', lines: 'input-lines', frame: 'input-frame' }
// Written out whole, so that Tailwind finds every class. A plain field's
// ring and focused border have the color of its text at part strength
// (`--focus-ring-a`, index.css); a toned field keeps its tone.
const FOCUS: Record<FieldTone | 'plain', string> = {
  plain: 'focus:border-primary/[var(--focus-ring-a)] focus:ring-primary/[var(--focus-ring-a)]',
  danger: 'focus:border-danger-500/50 focus:ring-danger-500/40',
  caution: 'focus:border-caution-500/50 focus:ring-caution-500/40',
}
const FOCUS_WITHIN: Record<FieldTone | 'plain', string> = {
  plain: 'focus-within:border-primary/[var(--focus-ring-a)] focus-within:ring-primary/[var(--focus-ring-a)]',
  danger: 'focus-within:border-danger-500/50 focus-within:ring-danger-500/40',
  caution: 'focus-within:border-caution-500/50 focus-within:ring-caution-500/40',
}
const REST: Record<FieldTone | 'plain', string> = { plain: 'border-line', danger: 'border-danger-500/50', caution: 'border-caution-500/50' }

export const GHOST_FIELD = 'bg-transparent font-input text-primary placeholder-muted focus:outline-none'

export function fieldClass({ size = 'lg', form = 'line', within = false, quiet = false, strong = false, tone }: {
  size?: FieldSize
  /** `line`: one line of text. `lines`: several, or tags that wrap.
   *  `frame`: a box around several parts side by side. */
  form?: keyof typeof FORMS
  /** The focus is on something inside it. A frame always is; a tag field
   *  (`lines`) says so. */
  within?: boolean
  /** The quieter fill: for a field of the stream sidebar until it has the
   *  focus, and for one that only shows its value. */
  quiet?: boolean
  /** The stronger line, for a field whose template is in use. */
  strong?: boolean
  tone?: FieldTone
} = {}): string {
  const inside = within || form === 'frame'
  const fill = !quiet ? 'bg-field' : inside ? 'bg-field-soft focus-within:bg-field' : 'bg-field-soft focus:bg-field'
  // Inside the field, where no container can cut it off (APP-87).
  const ring = inside ? `focus-within:ring-inset ${size === 'dense' ? 'focus-within:ring-1' : 'focus-within:ring-2'}` : `focus:ring-inset ${size === 'dense' ? 'focus:ring-1' : 'focus:ring-2'}`
  const rest = tone ? REST[tone] : strong ? 'border-line-strong' : REST.plain
  return [
    'input-shape', SIZES[size], FORMS[form], fill, rest, 'font-input text-primary placeholder-muted transition-colors',
    inside ? '' : 'focus:outline-none', ring, (inside ? FOCUS_WITHIN : FOCUS)[tone ?? 'plain'],
  ].filter(Boolean).join(' ')
}
