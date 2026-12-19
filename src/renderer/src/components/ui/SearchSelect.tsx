import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { SearchField } from './SearchField'
import { SELECT_PAD } from './Input'
import { fieldClass, type FieldSize, type FieldTone } from './field'
import { useAnchorRect } from '../../hooks/useAnchorRect'

export interface SearchSelectOption {
  value: string
  /** What the row and the closed field show, and what the search looks
   *  in. The value itself when left out. */
  label?: string
  /** Shown at the right end of the row, such as a sample of the option. */
  aside?: ReactNode
  /** Options are in groups when they name one: a line is drawn where the
   *  group changes from one row to the next. Not while searching, when the
   *  rows are in the order of how well they match. */
  group?: string
}

interface SearchSelectProps {
  value: string
  onChange: (value: string) => void
  options: SearchSelectOption[]
  size?: FieldSize
  tone?: FieldTone
  'aria-label': string
  /** What the search box says while it is empty. */
  searchPlaceholder?: string
  /** What the list says when the search finds nothing. */
  emptyLabel?: string
  disabled?: boolean
  className?: string
}

const ROW: Record<FieldSize, string> = {
  lg: 'px-3 py-2 [contain-intrinsic-size:auto_2rem]',
  sm: 'px-3 py-1.5 [contain-intrinsic-size:auto_1.75rem]',
  dense: 'px-2 py-1 [contain-intrinsic-size:auto_1.5rem]',
}
/** The space between the field and its list, the space kept to the window's
 *  edges, the tallest the list of options gets, what the search row takes,
 *  and the narrowest the list is. */
const GAP = 4, PAD = 8, LIST_MAX = 280, SEARCH_ROW = 34, MIN_WIDTH = 220
/** How many options Page Up and Page Down move by. */
const PAGE = 8

/**
 * A select with a search: for picking one of many, where a plain list is
 * too long to scroll (fonts, first of all).
 *
 * Closed, it is drawn as the `Select` is. Open, it is a search box over the
 * list of options, which typing narrows: the options that begin with what
 * was typed come first, then the ones that hold it anywhere. The arrow
 * keys, Page Up and Page Down move through the list, Enter picks, Escape
 * and Tab close it. With the focus on the closed field, typing a letter
 * opens the list with that letter searched for.
 *
 * The list is drawn in a portal, so a scrolling panel does not cut it off,
 * below the field or above it when there is more room there, and it stays
 * with the field while the panel scrolls. Rows that are not on screen are
 * not laid out, so a long list whose rows each show something costly (a
 * sample in its own font) opens at once.
 */
export function SearchSelect({
  value, onChange, options, size = 'lg', tone, 'aria-label': ariaLabel,
  searchPlaceholder = 'Search', emptyLabel = 'Nothing found', disabled = false, className = '',
}: SearchSelectProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  /** The next scroll to the marked row centers it (on opening) instead of
   *  moving just far enough. */
  const center = useRef(false)
  const listId = useId()
  const rect = useAnchorRect(triggerRef, open)

  const chosen = options.find(o => o.value === value)
  const needle = query.trim().toLowerCase()
  const shown = useMemo(() => {
    if (!needle) return options
    const starts: SearchSelectOption[] = [], holds: SearchSelectOption[] = []
    for (const option of options) {
      const text = (option.label ?? option.value).toLowerCase()
      if (text.startsWith(needle)) starts.push(option)
      else if (text.includes(needle)) holds.push(option)
    }
    return [...starts, ...holds]
  }, [options, needle])

  const openList = (search = ''): void => {
    if (disabled) return
    setQuery(search)
    setActive(search ? 0 : Math.max(0, options.findIndex(o => o.value === value)))
    center.current = true
    setOpen(true)
  }
  const close = (refocus: boolean): void => {
    setOpen(false)
    if (refocus) triggerRef.current?.focus()
  }
  const pick = (option: SearchSelectOption | undefined): void => {
    if (!option) return
    if (option.value !== value) onChange(option.value)
    close(true)
  }

  // A press outside the field and its list closes the list.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent): void => {
      const target = e.target as Node
      if (!triggerRef.current?.contains(target) && !panelRef.current?.contains(target)) setOpen(false)
    }
    // Escape is taken before anything else gets it, so the one press that
    // closes the list does not also close the dialog the field is in.
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      e.preventDefault()
      setOpen(false)
      triggerRef.current?.focus()
    }
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  // The field scrolled out of its panel: the list goes with it.
  const placed = useRef(false)
  useEffect(() => {
    if (!open) { placed.current = false; return }
    if (rect) placed.current = true
    else if (placed.current) setOpen(false)
  }, [open, rect])

  // Keeps the marked row in view.
  useLayoutEffect(() => {
    if (!open || !rect) return
    const row = listRef.current?.querySelector<HTMLElement>('[data-active="true"]')
    row?.scrollIntoView({ block: center.current ? 'center' : 'nearest' })
    center.current = false
    // `rect` is in the list so the first scroll happens once the list is drawn.
  }, [open, active, needle, rect === null]) // eslint-disable-line react-hooks/exhaustive-deps

  const move = (by: number): void => setActive(i => Math.min(shown.length - 1, Math.max(0, i + by)))

  let panel: ReactNode = null
  if (open && rect) {
    const below = window.innerHeight - rect.bottom - GAP - PAD, above = rect.top - GAP - PAD
    const up = below < Math.min(LIST_MAX, 180) + SEARCH_ROW && above > below
    const width = Math.max(rect.width, MIN_WIDTH)
    const left = Math.max(PAD, Math.min(rect.left, window.innerWidth - PAD - width))
    panel = createPortal(
      <div
        ref={panelRef}
        style={{ position: 'fixed', left, width, zIndex: 9999, ...(up ? { bottom: window.innerHeight - rect.top + GAP } : { top: rect.bottom + GAP }) }}
        className="bg-panel border-line menu-shape shadow-xl overflow-hidden flex flex-col"
        onKeyDown={e => {
          const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : e.key === 'PageDown' ? PAGE : e.key === 'PageUp' ? -PAGE : 0
          if (by) move(by)
          else if (e.key === 'Enter') pick(shown[active])
          else if (e.key === 'Tab') close(true)
          else return
          e.preventDefault()
          e.stopPropagation()
        }}
      >
        <SearchField
          ghost
          autoFocus
          value={query}
          onChange={next => { setQuery(next); setActive(0) }}
          placeholder={searchPlaceholder}
          aria-label={`${ariaLabel}, search`}
          aria-controls={listId}
          aria-activedescendant={shown[active] ? `${listId}-${active}` : undefined}
          wrapperClassName="border-b border-line shrink-0"
        />
        <div
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={ariaLabel}
          className="overflow-y-auto"
          style={{ maxHeight: Math.max(72, Math.min(LIST_MAX, (up ? above : below) - SEARCH_ROW)) }}
          // The search box keeps the focus while the list is used with the mouse.
          onMouseDown={e => e.preventDefault()}
        >
          {shown.length === 0 && <p className="px-3 py-2 text-xs text-secondary italic">{emptyLabel}</p>}
          {shown.map((option, i) => (
            <div
              key={option.value}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={option.value === value}
              data-active={i === active}
              onMouseMove={() => { if (i !== active) setActive(i) }}
              onClick={() => pick(option)}
              className={`flex items-center gap-2 text-xs cursor-default [content-visibility:auto] ${ROW[size]} ${!needle && i > 0 && option.group !== shown[i - 1].group ? 'border-t border-line' : ''} ${
                option.value === value ? 'text-accent-300 bg-accent-600/20' : i === active ? 'text-primary bg-hover' : 'text-label'
              } ${option.value === value && i === active ? 'bg-accent-600/30' : ''}`}
            >
              <span className="flex-1 min-w-0 truncate">{option.label ?? option.value}</span>
              {option.aside}
            </div>
          ))}
        </div>
      </div>,
      document.body,
    )
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => (open ? close(false) : openList())}
        onKeyDown={e => {
          if (open) return
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); openList() }
          // A letter typed on the closed field is the start of a search.
          else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); openList(e.key) }
        }}
        className={`select-themed block w-full min-w-0 truncate text-left ${fieldClass({ size, tone })} disabled:opacity-50 disabled:cursor-not-allowed ${SELECT_PAD[size]} ${className}`}
      >
        {chosen ? (chosen.label ?? chosen.value) : value}
      </button>
      {panel}
    </>
  )
}
