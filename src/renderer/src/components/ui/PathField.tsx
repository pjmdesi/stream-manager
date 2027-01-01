import React, { useState } from 'react'
import { FolderOpen } from 'lucide-react'
import { Button } from './Button'
import { Input } from './Input'
import { realPath, shownPath } from '../../lib/shownPath'

/** A folder or a file: its path with a Browse button beside it.
 *  With `onChange` the path can be typed too. Without it the path is picked
 *  only: the field has the quieter fill, and a click on it opens the same
 *  dialog as the button. Without `onBrowse` it only shows a path.
 *  A path reads without the user's folder (APP-101, lib/shownPath.ts):
 *  `%USERPROFILE%\...`. That holds for a path that was picked with Browse or
 *  that the app put there. What the user types is left as typed, for as
 *  long as the field holds that path: a typed path is not rewritten under
 *  the hand. The short form can be typed on from, and the owner of the
 *  field is always given the real path. */
export function PathField({ value, onChange, onBrowse, label, hint, lead, placeholder, className = '', 'aria-label': ariaLabel }: {
  /** The path, or for a picked one any short name of it. */
  value: string
  onChange?: (path: string) => void
  onBrowse?: () => void
  label?: React.ReactNode
  hint?: React.ReactNode
  /** In front of the path, inside the field: a program's icon. */
  lead?: React.ReactNode
  placeholder?: string
  /** For its place in a row (`flex-1 min-w-0`). */
  className?: string
  'aria-label'?: string
}) {
  // What was typed, and the path it stands for. Once the field holds another
  // path (one that was picked, or set by its owner), this no longer counts.
  const [typed, setTyped] = useState<{ text: string; path: string } | null>(null)
  const shown = onChange && typed && typed.path === value ? typed.text : shownPath(value)
  const type = (text: string): void => {
    const path = realPath(text)
    setTyped({ text, path })
    onChange?.(path)
  }
  const field = (
    <div className="flex gap-2">
      <Input
        value={shown}
        onChange={onChange ? e => type(e.target.value) : undefined}
        readOnly={!onChange}
        quiet={!onChange}
        onClick={!onChange && onBrowse ? onBrowse : undefined}
        inputPrefix={lead}
        placeholder={placeholder}
        spellCheck={false}
        aria-label={ariaLabel}
        className={onChange ? '' : onBrowse ? 'cursor-pointer hover:border-line-strong' : 'text-secondary cursor-default'}
        wrapperClassName="flex-1 min-w-0"
      />
      {onBrowse && (
        <Button variant="secondary" size="sm" icon={<FolderOpen size={14} />} onClick={onBrowse}>
          Browse
        </Button>
      )}
    </div>
  )
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      {label && <label className="text-sm font-medium text-label">{label}</label>}
      {field}
      {hint && <p className="text-xs text-secondary">{hint}</p>}
    </div>
  )
}
