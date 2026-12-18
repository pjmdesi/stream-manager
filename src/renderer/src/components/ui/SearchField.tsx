import React, { useImperativeHandle, useRef } from 'react'
import { Search, X } from 'lucide-react'
import { Input } from './Input'
import { GHOST_FIELD, type FieldSize } from './field'

interface SearchFieldProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size' | 'value' | 'onChange'> {
  value: string
  onChange: (value: string) => void
  size?: FieldSize
  /** Without a frame, for a filter at the top of its own menu: the menu is
   *  the frame. */
  ghost?: boolean
  wrapperClassName?: string
}

const ICON: Record<FieldSize, number> = { lg: 14, sm: 13, dense: 11 }

/** A search: a magnifier at the left and, once something is typed, a button
 *  at the right that clears it and keeps the focus in the field. */
export const SearchField = React.forwardRef<HTMLInputElement, SearchFieldProps>(function SearchField({
  value, onChange, size = 'sm', ghost = false, wrapperClassName = '', className = '', ...props
}, ref) {
  const inputRef = useRef<HTMLInputElement>(null)
  useImperativeHandle(ref, () => inputRef.current as HTMLInputElement)
  const glass = <Search size={ICON[size]} className="shrink-0" />
  const clear = value ? (
    <button
      type="button"
      onClick={() => { onChange(''); inputRef.current?.focus() }}
      aria-label="Clear search"
      className="p-0.5 btn-shape text-muted hover:text-label hover:bg-hover transition-colors"
    >
      <X size={12} />
    </button>
  ) : null

  if (ghost) {
    return (
      <div className={`flex items-center gap-2 px-3 py-2 text-xs text-secondary ${wrapperClassName}`}>
        {glass}
        <input ref={inputRef} value={value} onChange={e => onChange(e.target.value)} className={`flex-1 min-w-0 ${GHOST_FIELD} ${className}`} {...props} />
        {/* Its place is kept, so the field does not get narrower at the first letter. */}
        <span className="w-4 h-4 shrink-0 flex items-center justify-center">{clear}</span>
      </div>
    )
  }
  return (
    <Input
      ref={inputRef}
      type="text"
      value={value}
      onChange={e => onChange(e.target.value)}
      size={size}
      inputPrefix={glass}
      suffix={clear}
      className={className}
      wrapperClassName={wrapperClassName}
      {...props}
    />
  )
})
