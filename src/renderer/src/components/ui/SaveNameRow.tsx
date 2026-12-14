import { useState, useEffect, useMemo, useRef } from 'react'
import { X, Check } from 'lucide-react'
import { Tooltip } from './Tooltip'

/** A name field with a confirm and a cancel button, for saving something
 *  under a name: a template, a theme. It shows in place of whatever opened
 *  it and goes away again through `onClose`, after a save or a cancel. Enter
 *  saves and Escape cancels. The suggested name is selected, so the first
 *  key replaces it. */
export function SaveNameRow({
  onSave, onClose, suggestedName, existingNames, refusedNames, refusedTooltip, overwriteTooltip, placeholder = 'Template name…', maxLength, fill,
}: {
  /** Saves under the name. A string it returns is the reason it could not:
   *  the row then stays and shows it. */
  onSave: (name: string) => Promise<string | void> | string | void
  onClose: () => void
  suggestedName?: string
  /** Names that are taken. When the typed name (case-insensitive) matches
   *  one, the save action switches to an inline overwrite confirm: the
   *  first click arms, the second confirms. Omit to skip the check. */
  existingNames?: string[]
  /** Names that cannot be used at all, such as those of the built-in
   *  themes. The save action is switched off while the typed name
   *  (case-insensitive) matches one. */
  refusedNames?: string[]
  /** Why a refused name is refused, as the save action's tooltip. */
  refusedTooltip?: string
  /** The save action's tooltip while the name is taken and not yet armed. */
  overwriteTooltip?: string
  placeholder?: string
  maxLength?: number
  /** Fills the row it sits in: the field takes the width that is left and
   *  the two actions are the size of a panel's icon buttons. Without it the
   *  row is as small as the text link it replaces, and the field grows with
   *  the name. */
  fill?: boolean
}) {
  const [name, setName] = useState(suggestedName ?? '')
  const [saving, setSaving] = useState(false)
  const [confirmOverwrite, setConfirmOverwrite] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    // Focus + select the suggested text so the first keystroke replaces it.
    inputRef.current?.focus()
    if (suggestedName) inputRef.current?.select()
  }, [suggestedName])

  // Editing the name unconditionally dismisses an armed overwrite confirm
  // so the user can't end up confirming the wrong name.
  useEffect(() => { setConfirmOverwrite(false); setError(null) }, [name])

  const trimmed = name.trim()
  const lowerExisting = useMemo(() => new Set((existingNames ?? []).map(n => n.toLowerCase())), [existingNames])
  const lowerRefused = useMemo(() => new Set((refusedNames ?? []).map(n => n.toLowerCase())), [refusedNames])
  const isRefused = trimmed.length > 0 && lowerRefused.has(trimmed.toLowerCase())
  const isDuplicate = !isRefused && trimmed.length > 0 && lowerExisting.has(trimmed.toLowerCase())

  const save = async () => {
    if (!trimmed || saving || isRefused) return
    if (isDuplicate && !confirmOverwrite) { setConfirmOverwrite(true); return }
    setSaving(true)
    try {
      const failed = await onSave(trimmed)
      if (typeof failed === 'string') { setError(failed); setConfirmOverwrite(false); return }
      onClose()
    } finally { setSaving(false) }
  }

  const icon = fill ? 14 : 12
  const action = fill ? 'p-1.5 rounded hover:bg-hover' : 'p-0.5'
  const row = (
    <div className={`flex items-center gap-1 ${fill ? 'w-full' : ''}`}>
      {isDuplicate && (
        <span className="text-[10px] text-caution-400 mr-1 whitespace-nowrap">
          {confirmOverwrite ? 'Click ✓ again to overwrite' : 'Will overwrite'}
        </span>
      )}
      {isRefused && <span className="text-[10px] text-danger-400 mr-1 whitespace-nowrap">Name taken</span>}
      <input
        ref={inputRef}
        value={name}
        onChange={e => setName(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); void save() }
          else if (e.key === 'Escape') { e.preventDefault(); onClose() }
        }}
        placeholder={placeholder}
        maxLength={maxLength}
        // `size` is in average character widths: the field grows with the
        // name, so a long one is not cut off, with a floor that matches
        // the placeholder's width.
        size={fill ? undefined : Math.max(14, name.length + 1)}
        className={`text-xs bg-field border ${isDuplicate ? 'border-caution-500/40' : isRefused ? 'border-danger-500/40' : 'border-line'} text-primary rounded-lg ${fill ? 'flex-1 min-w-0 px-2 py-1' : 'px-1.5 py-0.5'} focus:outline-none focus:ring-1 ${isDuplicate ? 'focus:ring-caution-500/40' : isRefused ? 'focus:ring-danger-500/40' : 'focus:ring-accent-500/40'}`}
      />
      <Tooltip content={isRefused ? (refusedTooltip ?? 'This name cannot be used') : isDuplicate ? (confirmOverwrite ? 'Click to confirm overwrite' : (overwriteTooltip ?? 'A template with this name exists — click to overwrite')) : 'Save'}>
      <button
        type="button"
        onClick={() => { void save() }}
        disabled={!trimmed || saving || isRefused}
        aria-label="Save"
        className={`${action} transition-colors disabled:text-faint disabled:cursor-default ${
          isDuplicate
            ? (confirmOverwrite ? 'text-caution-300 hover:text-caution-200' : 'text-caution-400 hover:text-caution-300')
            : 'text-success-400 hover:text-success-300'
        }`}
      >
        <Check size={icon} />
      </button>
      </Tooltip>
      <Tooltip content="Cancel">
      <button
        type="button"
        onClick={onClose}
        aria-label="Cancel"
        className={`${action} text-secondary hover:text-label transition-colors`}
      >
        <X size={icon} />
      </button>
      </Tooltip>
    </div>
  )
  if (!error) return row
  return (
    <div className={`flex flex-col gap-1 ${fill ? 'w-full' : ''}`}>
      {row}
      <span role="alert" className="text-[11px] text-danger-400">{error}</span>
    </div>
  )
}
