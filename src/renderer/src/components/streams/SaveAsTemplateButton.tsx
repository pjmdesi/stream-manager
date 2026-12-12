import { useState, useEffect, useMemo, useRef } from 'react'
import { X, Check } from 'lucide-react'
import { Tooltip } from '../ui/Tooltip'

/** Inline "Save as template" text-link that expands into a name input with save/cancel. */
export function SaveAsTemplateButton({
  onSave, suggestedName, existingNames,
}: {
  onSave: (name: string) => Promise<void> | void
  suggestedName?: string
  /** Existing template names. When the typed name (case-insensitive)
   *  matches one, the save action switches to an inline overwrite
   *  confirm — first click arms, second confirms. Omit to skip the
   *  duplicate check entirely (e.g. for fields without name collisions). */
  existingNames?: string[]
}) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmOverwrite, setConfirmOverwrite] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!editing) return
    // Focus + select the suggested text so the first keystroke replaces it.
    // Done in the same effect (rather than at click time) so the value-then-
    // select order is preserved if the suggestion was empty on first render.
    inputRef.current?.focus()
    if (suggestedName) inputRef.current?.select()
  }, [editing, suggestedName])

  // Editing the name unconditionally dismisses an armed overwrite confirm
  // so the user can't end up confirming the wrong name.
  useEffect(() => { setConfirmOverwrite(false) }, [name])

  const trimmed = name.trim()
  const lowerExisting = useMemo(
    () => new Set((existingNames ?? []).map(n => n.toLowerCase())),
    [existingNames]
  )
  const isDuplicate = trimmed.length > 0 && lowerExisting.has(trimmed.toLowerCase())

  const startEditing = () => {
    setName(suggestedName ?? '')
    setEditing(true)
    setConfirmOverwrite(false)
  }
  const cancel = () => { setEditing(false); setName(''); setConfirmOverwrite(false) }
  const save = async () => {
    if (!trimmed || saving) return
    if (isDuplicate && !confirmOverwrite) { setConfirmOverwrite(true); return }
    setSaving(true)
    try { await onSave(trimmed); setEditing(false); setName(''); setConfirmOverwrite(false) }
    finally { setSaving(false) }
  }

  if (!editing) {
    return (
      <button
        type="button"
        onClick={startEditing}
        className="text-xs text-gray-400 hover:text-gray-200 transition-colors"
      >
        Save as template
      </button>
    )
  }

  return (
    <div className="flex items-center gap-1">
      {isDuplicate && (
        <span className="text-[10px] text-caution-400 mr-1 whitespace-nowrap">
          {confirmOverwrite ? 'Click ✓ again to overwrite' : 'Will overwrite'}
        </span>
      )}
      <input
        ref={inputRef}
        value={name}
        onChange={e => setName(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); save() }
          else if (e.key === 'Escape') { e.preventDefault(); cancel() }
        }}
        placeholder="Template name…"
        // `size` is in avg-char widths — grows with content so long
        // names aren't truncated, with a floor that matches the
        // placeholder width.
        size={Math.max(14, name.length + 1)}
        className={`text-xs bg-field border ${isDuplicate ? 'border-caution-500/40' : 'border-line'} text-gray-200 rounded-lg px-1.5 py-0.5 focus:outline-none focus:ring-1 ${isDuplicate ? 'focus:ring-caution-500/40' : 'focus:ring-accent-500/40'}`}
      />
      <Tooltip content={isDuplicate ? (confirmOverwrite ? 'Click to confirm overwrite' : 'A template with this name exists — click to overwrite') : 'Save'}>
      <button
        type="button"
        onClick={save}
        disabled={!trimmed || saving}
        className={`p-0.5 transition-colors disabled:text-gray-600 disabled:cursor-default ${
          isDuplicate
            ? (confirmOverwrite ? 'text-caution-300 hover:text-caution-200' : 'text-caution-400 hover:text-caution-300')
            : 'text-success-400 hover:text-success-300'
        }`}
      >
        <Check size={12} />
      </button>
      </Tooltip>
      <Tooltip content="Cancel">
      <button
        type="button"
        onClick={cancel}
        className="p-0.5 text-gray-400 hover:text-gray-300 transition-colors"
      >
        <X size={12} />
      </button>
      </Tooltip>
    </div>
  )
}
