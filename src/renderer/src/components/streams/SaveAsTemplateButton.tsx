import { useState } from 'react'
import { SaveNameRow } from '../ui/SaveNameRow'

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

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="text-xs text-secondary hover:text-primary transition-colors"
      >
        Save as template
      </button>
    )
  }

  // The name field itself is shared (ui/SaveNameRow), since the theme
  // editor saves a theme under a name the same way.
  return <SaveNameRow onSave={onSave} onClose={() => setEditing(false)} suggestedName={suggestedName} existingNames={existingNames} />
}
