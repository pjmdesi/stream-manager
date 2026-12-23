import React from 'react'
import ReactDOM from 'react-dom'
import { getTagColor } from '../../constants/tagColors'
import { useAnchorRect } from '../../hooks/useAnchorRect'

/** A tag's name with the typed part of it set off. */
function HighlightMatch({ text, query }: { text: string; query: string }) {
  const idx = text.toLowerCase().indexOf(query.toLowerCase())
  if (idx === -1) return <>{text}</>
  // One inline span, not a fragment: the chip is a flex box, and a fragment
  // hands it three flex items whose edge whitespace flex layout trims, so a
  // space next to the match disappeared ("Dead as Disco" read "Deadas
  // Disco" while typing "dead"; found 2026-09-30).
  return (
    <span>
      {text.slice(0, idx)}
      <span className="font-semibold text-accent-300">{text.slice(idx, idx + query.length)}</span>
      {text.slice(idx + query.length)}
    </span>
  )
}

/** The floating box under a field: it follows the field, as wide as the
 *  field is, and is gone while the field is scrolled out of view
 *  (hooks/useAnchorRect.ts says why). */
function SuggestionsPortal({ anchorRef, children }: { anchorRef: React.RefObject<HTMLElement | null>; children: React.ReactNode }) {
  const rect = useAnchorRect(anchorRef)
  if (!rect) return null
  return ReactDOM.createPortal(
    <div
      style={{ position: 'fixed', top: rect.bottom + 4, left: rect.left, width: rect.width, zIndex: 9999 }}
      className="bg-panel border-line menu-shape shadow-xl overflow-hidden max-h-44 overflow-y-auto"
    >
      {children}
    </div>,
    document.body
  )
}

interface TagSuggestionsProps {
  /** The field the popup hangs under. */
  anchorRef: React.RefObject<HTMLElement | null>
  /** The tags offered, in the order they are shown. */
  options: string[]
  /** What was typed: the part of each name that matches it is set off. */
  query: string
  highlightedIndex: number
  onHighlight: (index: number) => void
  onPick: (tag: string) => void
  /** The color of each tag that has one of its own (Type tags). */
  tagColors?: Record<string, string>
  /** Tags that are shown and cannot be picked: picking one would leave
   *  nothing to show. */
  dimmed?: ReadonlySet<string>
  /** A row under the tags (the tag field's "Add ..."). */
  children?: React.ReactNode
}

/** The popup of tags under a field that takes tags: the tag fields of the
 *  stream sidebar (`TagComboBox`) and the search of the streams list
 *  (`TagSearchField`). Each tag is a chip to click; the highlighted one,
 *  which Enter picks, has a ring. A click keeps the focus in the field. */
export function TagSuggestions({ anchorRef, options, query, highlightedIndex, onHighlight, onPick, tagColors, dimmed, children }: TagSuggestionsProps) {
  return (
    <SuggestionsPortal anchorRef={anchorRef}>
      {options.length > 0 && (
        <div className="p-2 flex flex-wrap gap-1.5" role="listbox">
          {options.map((option, i) => {
            const color = getTagColor(tagColors?.[option])
            const off = dimmed?.has(option) ?? false
            const highlighted = i === highlightedIndex && !off
            return (
              <button
                key={option}
                type="button"
                role="option"
                aria-selected={highlighted}
                aria-disabled={off}
                onMouseDown={e => { e.preventDefault(); if (!off) onPick(option) }}
                onMouseEnter={() => { if (!off) onHighlight(i) }}
                className={`inline-flex items-center tag-chip text-xs transition ${color.chip} ${color.text} ${
                  off ? 'opacity-30 cursor-default'
                    : highlighted ? `ring-2 ${color.ring} ring-offset-1 ring-offset-panel` : 'opacity-70 hover:opacity-100'
                }`}
              >
                {query ? <HighlightMatch text={option} query={query} /> : option}
              </button>
            )
          })}
        </div>
      )}
      {children}
    </SuggestionsPortal>
  )
}
