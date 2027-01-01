import React from 'react'
import { FolderOpen } from 'lucide-react'
import { Button } from './Button'
import { Input } from './Input'
import { shownPath } from '../../lib/displayPath'

/** A folder or a file: its path with a Browse button beside it.
 *  With `onChange` the path can be typed too. Without it the path is picked
 *  only: the field has the quieter fill, and a click on it opens the same
 *  dialog as the button. Without `onBrowse` it only shows a path.
 *  A path that is only shown or picked reads without the user's folder
 *  (APP-101, lib/displayPath.ts); one that can be typed is the path as it is. */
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
  const field = (
    <div className="flex gap-2">
      <Input
        value={onChange ? value : shownPath(value)}
        onChange={onChange ? e => onChange(e.target.value) : undefined}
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
