import React, { useState } from 'react'
import { Tag, PencilLine, Settings2, CircleDashed } from 'lucide-react'
import { RenameField } from './RenameField'
import { Tooltip } from './Tooltip'
import { TruncatedText } from './TruncatedText'
import { TRACK_NAME_SOURCE_HINT, type ResolvedTrackName } from '../../lib/trackNames'

/**
 * An audio track's name with a source icon and double-click rename
 * (PLR-23). The icon says where the name came from (renamed here, stored
 * in the recording, Settings default, or unnamed) and its tooltip carries
 * the rename hint, since the dense track rows have no room for a button.
 * Double-click opens an inline field: Enter saves, Escape cancels, an
 * empty value clears the rename so the embedded or default name returns.
 */
export function TrackNameLabel({ resolved, className = '', triggerClassName = '', onRename }: {
  resolved: ResolvedTrackName
  /** Classes for the name text (font size, color, truncate). */
  className?: string
  /** Classes for the wrapper (flex sizing in the row). */
  triggerClassName?: string
  /** Undefined clears the per-file rename. */
  onRename: (name: string | undefined) => void
}) {
  const [editing, setEditing] = useState(false)

  const Icon = resolved.source === 'override' ? PencilLine
    : resolved.source === 'embedded' ? Tag
    : resolved.source === 'default' ? Settings2
    : CircleDashed
  const iconTone = resolved.source === 'override' ? 'text-accent-300' : 'text-muted'

  return (
    <span className={`inline-flex items-center gap-1 min-w-0 ${triggerClassName}`} onDoubleClick={e => { e.stopPropagation(); setEditing(true) }}>
      <Tooltip content={TRACK_NAME_SOURCE_HINT[resolved.source]} maxWidth="max-w-xs" triggerClassName="flex shrink-0">
        <Icon size={10} className={iconTone} />
      </Tooltip>
      {editing ? (
        // Saving the name it already shows is not a rename (RenameField does
        // not report one), so the embedded or default source stays what it
        // is. An empty name clears the rename.
        <RenameField
          value={resolved.name}
          onSave={name => onRename(name || undefined)}
          onClose={() => setEditing(false)}
          allowEmpty
          inRow
          aria-label="Track name"
        />
      ) : (
        <TruncatedText text={resolved.name} className={className} triggerClassName="min-w-0 flex-1" />
      )}
    </span>
  )
}
