import React, { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { fieldClass, GHOST_FIELD } from './field'
import { ComboTagChip } from './TagComboBox'
import { TagSuggestions } from './TagSuggestions'
import { TAG_WRAPPERS, openTagsAt, withoutOpenTag, closedTagAt, tagsOffered, type TagKind, type OpenTag } from '../../../../shared/tagSearch'

/** One kind of tag the field filters by. */
export interface TagSearchGroup {
  kind: TagKind
  /** The tags of this kind that are chips now, in the order they show. */
  chosen: string[]
  /** Every tag of this kind there is. */
  options: string[]
  onAdd: (tag: string) => void
  onRemove: (tag: string) => void
  /** The look of this kind's chip in the field: its color classes. */
  chipClass: (tag: string) => string
  chipStyle?: (tag: string) => React.CSSProperties | undefined
  /** The color of each tag that has one of its own, for the popup. */
  tagColors?: Record<string, string>
  /** Tags that are offered and cannot be picked, because picking one
   *  would leave nothing to show. */
  dimmed?: ReadonlySet<string>
}

interface TagSearchFieldProps {
  /** The typed text. The chips are the groups' own. */
  value: string
  onChange: (value: string) => void
  groups: TagSearchGroup[]
  /** The text to search for, told whenever it changes: the typed text,
   *  without the piece of an open wrapper while its popup is showing. That
   *  piece is a tag being picked, and searching for it would empty the
   *  list under the popup. */
  onSearchText?: (text: string) => void
  /** The clear button: the text and every chip go. */
  onClear: () => void
  placeholder?: string
  onFocus?: () => void
  onBlur?: () => void
  wrapperClassName?: string
  'aria-label'?: string
}

const CLOSERS = new Set(Object.values(TAG_WRAPPERS).map(w => w.close))

/** What the popup calls each kind, above its tags. */
const KIND_LABEL: Record<TagKind, string> = { type: 'Type tags', topic: 'Topic tags' }

/** A search that also filters by tag (STR-30): a `SearchField` to look at,
 *  with the tags that filter as chips in front of the typed text.
 *
 *  A tag is asked for by typing its wrapper, `(` for a Type tag and `[`
 *  for a topic tag (src/shared/tagSearch.ts). While a wrapper is open the
 *  popup of the tag fields (`TagSuggestions`) offers the tags that fit,
 *  under a line that names their kind. A click or Enter on one, or the
 *  closing character after a tag's exact name, makes the chip and takes
 *  the typed piece out of the text. Escape closes the popup and leaves the
 *  piece as plain text, and so does a wrapper that names no tag: a title
 *  may hold brackets of its own.
 *
 *  A chip goes by its own button, or by Backspace at the start of the
 *  text. The field stays one line: when the chips need more room than it
 *  has, the oldest ones slide out of sight on the left. */
export const TagSearchField = React.forwardRef<HTMLInputElement, TagSearchFieldProps>(function TagSearchField({
  value, onChange, groups, onSearchText, onClear, placeholder, onFocus, onBlur, wrapperClassName = '', 'aria-label': ariaLabel = 'Search',
}, ref) {
  const inputRef = useRef<HTMLInputElement>(null)
  useImperativeHandle(ref, () => inputRef.current as HTMLInputElement)
  const frameRef = useRef<HTMLDivElement>(null)
  const [caret, setCaret] = useState(0)
  const [focused, setFocused] = useState(false)
  /** Where the wrappers stand that Escape closed: they stay plain text. */
  const [dismissed, setDismissed] = useState<number[]>([])
  const [highlight, setHighlight] = useState(0)
  /** Where the caret goes once a change of the text made here has landed. */
  const caretAfter = useRef<number | null>(null)

  const groupOf = (kind: TagKind): TagSearchGroup | undefined => groups.find(g => g.kind === kind)
  // The wrapper the popup is for: the outermost one at the caret that has
  // a tag to offer. A name may hold the other kind's opening character
  // ("Zelda (BOTW)" typed after `[`): then two wrappers are open, and a tag
  // that fits the outer one's piece has that character in its name.
  const openAtCaret = useMemo(() => openTagsAt(value, caret), [value, caret])
  const { open, group, offered } = useMemo((): { open: OpenTag | null; group: TagSearchGroup | undefined; offered: string[] } => {
    if (focused) {
      for (const at of [...openAtCaret].reverse()) {
        const g = groupOf(at.kind)
        if (!g || dismissed.includes(at.start)) continue
        const tags = tagsOffered(g.options, new Set(g.chosen), at.query)
        if (tags.length > 0) return { open: at, group: g, offered: tags }
      }
    }
    return { open: null, group: undefined, offered: [] }
  }, [focused, openAtCaret, dismissed, groups])
  const pickable = (i: number): boolean => i >= 0 && i < offered.length && !group?.dimmed?.has(offered[i])
  const showing = !!open && !!group

  const searched = showing && open ? value.slice(0, open.start) + value.slice(caret) : value
  useEffect(() => { onSearchText?.(searched) }, [searched])

  // The first tag that can be picked is the one Enter takes.
  const offeredKey = offered.join('\n')
  useEffect(() => {
    const first = offered.findIndex((_, i) => pickable(i))
    setHighlight(first === -1 ? 0 : first)
  }, [offeredKey, open?.kind])

  // A wrapper that Escape closed stays closed while it is open at the
  // caret. Once the caret has left it, or it is gone, its mark goes too.
  useEffect(() => {
    if (dismissed.length === 0) return
    const still = dismissed.filter(start => openAtCaret.some(at => at.start === start))
    if (still.length !== dismissed.length) setDismissed(still)
  }, [openAtCaret, dismissed])

  useLayoutEffect(() => {
    if (caretAfter.current === null) return
    const at = caretAfter.current
    caretAfter.current = null
    inputRef.current?.setSelectionRange(at, at)
    setCaret(at)
  }, [value])

  const makeChip = (kind: TagKind, tag: string, text: string, at: number): void => {
    const g = groupOf(kind)
    if (g && !g.chosen.includes(tag)) g.onAdd(tag)
    caretAfter.current = at
    onChange(text)
    // The text may come out the same (the wrapper was all of it and the
    // parent already holds ''): then the layout effect above does not run.
    if (text === value) { caretAfter.current = null; inputRef.current?.setSelectionRange(at, at); setCaret(at) }
  }

  const pick = (tag: string): void => {
    if (!open) return
    const next = withoutOpenTag(value, open, caret)
    makeChip(open.kind, tag, next.text, next.caret)
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const text = e.target.value
    const at = e.target.selectionStart ?? text.length
    // A closing character typed right after a tag's exact name makes the
    // chip. A tag that cannot be picked stays text, as in the popup.
    const typed = (e.nativeEvent as InputEvent).data
    if (typed && CLOSERS.has(typed) && text[at - 1] === typed) {
      const made = closedTagAt(text, at, kind => groupOf(kind)?.options ?? [])
      if (made && !groupOf(made.kind)?.dimmed?.has(made.tag)) {
        makeChip(made.kind, made.tag, made.text, made.caret)
        return
      }
    }
    setCaret(at)
    onChange(text)
  }

  const chips = groups.flatMap(g => g.chosen.map(tag => ({ g, tag })))

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (showing) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const step = e.key === 'ArrowDown' ? 1 : -1
        for (let i = highlight + step; i >= 0 && i < offered.length; i += step) {
          if (pickable(i)) { setHighlight(i); break }
        }
        return
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        if (pickable(highlight)) pick(offered[highlight])
        return
      }
      if (e.key === 'Escape') {
        // The popup alone closes: the page's own Escape (clear and leave
        // the field) is for the next press.
        e.preventDefault()
        e.stopPropagation()
        setDismissed(openAtCaret.map(at => at.start))
        return
      }
    }
    if (e.key === 'Backspace' && chips.length > 0 && e.currentTarget.selectionStart === 0 && e.currentTarget.selectionEnd === 0) {
      e.preventDefault()
      const last = chips[chips.length - 1]
      last.g.onRemove(last.tag)
    }
  }

  return (
    <div className={wrapperClassName}>
      <div
        ref={frameRef}
        className={`${fieldClass({ size: 'sm', form: 'frame' })} items-center cursor-text`}
        onMouseDown={e => {
          // A click on the frame's own room goes to the input.
          if (e.target === e.currentTarget) { e.preventDefault(); inputRef.current?.focus() }
        }}
      >
        <span className="pl-2.5 pr-[9px] flex items-center text-secondary shrink-0 pointer-events-none">
          <Search size={13} />
        </span>
        {chips.length > 0 && (
          <div className="flex items-center justify-end gap-1 shrink-0 max-w-[60%] overflow-hidden mr-1.5">
            {chips.map(({ g, tag }) => (
              <ComboTagChip
                key={`${g.kind}:${tag}`}
                text={tag}
                chipClassName={`inline-flex items-center gap-1 shrink-0 max-w-[12rem] ${g.chipClass(tag)}`}
                textureStyle={g.chipStyle?.(tag)}
                onRemove={() => { g.onRemove(tag); inputRef.current?.focus() }}
              />
            ))}
          </div>
        )}
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onSelect={e => setCaret(e.currentTarget.selectionStart ?? 0)}
          onFocus={() => { setFocused(true); onFocus?.() }}
          onBlur={() => { setFocused(false); onBlur?.() }}
          placeholder={chips.length === 0 ? placeholder : ''}
          aria-label={ariaLabel}
          aria-autocomplete="list"
          aria-expanded={showing}
          autoComplete="off"
          spellCheck={false}
          className={`flex-1 min-w-[4rem] h-full text-ellipsis ${GHOST_FIELD}`}
        />
        <span className="pl-1 pr-2 flex items-center shrink-0">
          {(value || chips.length > 0) && (
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => { onClear(); inputRef.current?.focus() }}
              aria-label="Clear search"
              className="p-0.5 btn-shape text-muted hover:text-label hover-layer transition-colors"
            >
              <X size={12} />
            </button>
          )}
        </span>
      </div>
      {showing && group && open && (
        <TagSuggestions
          anchorRef={frameRef}
          options={offered}
          query={open.query.trim()}
          highlightedIndex={highlight}
          onHighlight={setHighlight}
          onPick={pick}
          tagColors={group.tagColors}
          topics={group.kind === 'topic'}
          label={KIND_LABEL[group.kind]}
          dimmed={group.dimmed}
        />
      )}
    </div>
  )
})
