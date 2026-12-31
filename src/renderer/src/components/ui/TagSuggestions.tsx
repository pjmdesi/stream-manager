import React from 'react'
import { TOPIC_TAG_COLOR } from '../../constants/tags'
import { paletteColor } from '../../../../shared/tagPalette'
import { Popup } from './Popup'

/** A tag's name with the typed part of it set off: bold, and in `tone`. */
function HighlightMatch({ text, query, tone }: { text: string; query: string; tone: string }) {
  const idx = text.toLowerCase().indexOf(query.toLowerCase())
  if (idx === -1) return <>{text}</>
  // One inline span, not a fragment: the chip is a flex box, and a fragment
  // hands it three flex items whose edge whitespace flex layout trims, so a
  // space next to the match disappeared ("Dead as Disco" read "Deadas
  // Disco" while typing "dead"; found 2026-09-30).
  return (
    <span>
      {text.slice(0, idx)}
      <span className={`font-semibold ${tone}`}>{text.slice(idx, idx + query.length)}</span>
      {text.slice(idx + query.length)}
    </span>
  )
}

/** The tallest the box of suggestions gets before it scrolls. */
const TALLEST = 176

/** The floating box under a field (ui/Popup.tsx): it follows the field, as
 *  wide as the field is, and goes above the field where there is no room
 *  for it below. The field decides when it is there, so a click elsewhere
 *  and Escape are the field's to act on. While the field is scrolled out of
 *  view the box is hidden: a box that stayed up would sit over whatever is
 *  at that place instead (a modal's header, for one). */
function SuggestionsPopup({ anchorRef, children }: { anchorRef: React.RefObject<HTMLElement | null>; children: React.ReactNode }) {
  return (
    <Popup anchor={anchorRef} dismiss={false} width="anchor" maxHeight={TALLEST} className="bg-panel border-line menu-shape shadow-xl overflow-hidden overflow-y-auto">
      {children}
    </Popup>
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
  /** These are topic tags: every one has the topic look. */
  topics?: boolean
  /** A line above the tags that says what they are ("Topic tags"), for a
   *  field that offers more than one kind. */
  label?: string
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
export function TagSuggestions({ anchorRef, options, query, highlightedIndex, onHighlight, onPick, tagColors, topics, label, dimmed, children }: TagSuggestionsProps) {
  return (
    <SuggestionsPopup anchorRef={anchorRef}>
      {label && options.length > 0 && (
        <p className="px-2 pt-1.5 text-[10px] uppercase tracking-wider text-muted">{label}</p>
      )}
      {options.length > 0 && (
        <div className="p-2 flex flex-wrap gap-1.5" role="listbox" aria-label={label}>
          {options.map((option, i) => {
            const color = topics ? TOPIC_TAG_COLOR : paletteColor(tagColors?.[option])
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
                {query ? <HighlightMatch text={option} query={query} tone={topics ? 'text-strong' : 'text-accent-300'} /> : option}
              </button>
            )
          })}
        </div>
      )}
      {children}
    </SuggestionsPopup>
  )
}
