import { useEffect, useRef, useState } from 'react'
import { useEscapeCloses } from '../../lib/escape'
import { Tooltip } from './Tooltip'
import { fieldClass } from './field'

/** A name changed in place: the field takes the place of the text it
 *  changes, with the text selected. Enter or leaving it saves, Escape keeps
 *  the old name. A name that is refused turns the field red, with the reason
 *  in a tooltip, and the field stays open.
 *
 *  It is always 24 px high. `inRow` takes that much off its margins again,
 *  so a row of text does not grow while its name is being changed. */
export function RenameField({ value, onSave, onClose, check, allowEmpty = false, inRow = false, placeholder, className = '', 'aria-label': ariaLabel }: {
  value: string
  /** The new name, trimmed. Returning a sentence refuses it. Not called
   *  for a name that is the same as before. */
  onSave: (name: string) => string | void | Promise<string | void>
  /** Close the field; also called after a save. */
  onClose: () => void
  /** What is wrong with a name, before it is saved. */
  check?: (name: string) => string | null | undefined
  /** An empty name means something here (the file's own name shows again).
   *  Elsewhere it keeps the old one. */
  allowEmpty?: boolean
  inRow?: boolean
  placeholder?: string
  className?: string
  'aria-label'?: string
}) {
  const [draft, setDraft] = useState(value)
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  // Set once the field is done: Enter saves and closes it, and the blur that
  // follows must not save a second time.
  const done = useRef(false)
  useEffect(() => { inputRef.current?.focus(); inputRef.current?.select() }, [])

  const close = (): void => { done.current = true; onClose() }
  // Escape keeps the old name: the field was opened to change a value in
  // place, so the key cancels it (lib/escape.ts).
  useEscapeCloses(true, close)
  const save = async (): Promise<void> => {
    if (done.current) return
    const next = draft.trim()
    if (next === value || (!next && !allowEmpty)) { close(); return }
    const wrong = check?.(next)
    if (wrong) { setError(wrong); return }
    done.current = true
    const refused = await onSave(next)
    if (typeof refused === 'string') { done.current = false; setError(refused); return }
    onClose()
  }

  return (
    // The tooltip is always there and only its `open` changes, so the field
    // is never mounted anew, which would cost it the focus.
    <Tooltip content={error} open={!!error} triggerClassName={`flex min-w-0 ${inRow ? '-my-1' : ''} ${className || 'flex-1'}`}>
      <input
        ref={inputRef}
        value={draft}
        onChange={e => { setDraft(e.target.value); if (error) setError('') }}
        onKeyDown={e => {
          e.stopPropagation()
          if (e.key === 'Enter') { e.preventDefault(); void save() }
        }}
        onBlur={() => { void save() }}
        onClick={e => e.stopPropagation()}
        onDoubleClick={e => e.stopPropagation()}
        placeholder={placeholder}
        aria-label={ariaLabel}
        spellCheck={false}
        className={`w-full min-w-0 ${fieldClass({ size: 'dense', tone: error ? 'danger' : undefined })}`}
      />
    </Tooltip>
  )
}
