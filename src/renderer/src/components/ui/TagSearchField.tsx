import React, { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Ban, Search, X } from 'lucide-react'
import { fieldClass, GHOST_FIELD } from './field'
import { ComboTagChip } from './TagComboBox'
import { TagSuggestions } from './TagSuggestions'
import { TAG_WRAPPERS, openTagsAt, withoutOpenTag, closedTagAt, tagsOffered, type TagKind, type OpenTag } from '../../../../shared/tagSearch'

/** A tag the list is filtered by, which the field shows as a chip: a tag
 *  a stream has to have, or with `negated`, one whose streams are left out. */
export interface TagSearchChip {
  kind: TagKind
  tag: string
  negated: boolean
}

/** One kind of tag the field filters by. */
export interface TagSearchGroup {
  kind: TagKind
  /** Every tag of this kind there is. */
  options: string[]
  /** The look of this kind's chip in the field: its color classes. */
  chipClass: (tag: string) => string
  chipStyle?: (tag: string) => React.CSSProperties | undefined
  /** The color of each tag that has one of its own, for the popup. */
  tagColors?: Record<string, string>
  /** Tags that are offered and cannot be picked, because picking one
   *  would leave nothing to show. */
  dimmed?: ReadonlySet<string>
  /** The same for a tag to leave out. */
  dimmedExcluded?: ReadonlySet<string>
}

interface TagSearchFieldProps {
  /** The typed text. */
  value: string
  onChange: (value: string) => void
  /** The chips, in the order they were made, which is the order they show. */
  chips: TagSearchChip[]
  /** A tag was asked for. It may be a chip of the other sort already: then
   *  that chip changes sides where it stands. */
  onAddChip: (chip: TagSearchChip) => void
  onRemoveChip: (chip: TagSearchChip) => void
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

/** The tags of a group that cannot be picked, for the sort asked for. */
const dimmedOf = (g: TagSearchGroup | undefined, negated: boolean): ReadonlySet<string> | undefined =>
  (negated ? g?.dimmedExcluded : g?.dimmed)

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
 *  A `!` right in front of the wrapper asks for a tag to leave out
 *  (STR-50): its chip has a slashed circle in front of the name, and the
 *  streams that have the tag are hidden.
 *
 *  The chips stand in the order they were made, whatever their kind and
 *  sort. A chip goes by its own button, or by Backspace at the start of
 *  the text.
 *
 *  The chips and the text wrap: the field grows with them up to three
 *  lines, and scrolls from there. Every line is 1.5rem high, a line of
 *  chips as much as a line of text, so three lines end on a whole line.
 *  The text is a textarea that is as large as what it holds (a hidden copy
 *  of the text in the same grid cell sizes it): it stands after the last
 *  chip while it fits there, moves to a line of its own when it does not,
 *  and wraps when it is longer than a line. It never holds a line break. */
export const TagSearchField = React.forwardRef<HTMLTextAreaElement, TagSearchFieldProps>(function TagSearchField({
  value, onChange, chips, onAddChip, onRemoveChip, groups, onSearchText, onClear, placeholder, onFocus, onBlur, wrapperClassName = '', 'aria-label': ariaLabel = 'Search',
}, ref) {
  const inputRef = useRef<HTMLTextAreaElement>(null)
  useImperativeHandle(ref, () => inputRef.current as HTMLTextAreaElement)
  const frameRef = useRef<HTMLDivElement>(null)
  const linesRef = useRef<HTMLDivElement>(null)
  const [caret, setCaret] = useState(0)
  const [focused, setFocused] = useState(false)
  /** Where the wrappers stand that Escape closed: they stay plain text. */
  const [dismissed, setDismissed] = useState<number[]>([])
  const [highlight, setHighlight] = useState(0)
  /** Where the caret goes once a change of the text made here has landed. */
  const caretAfter = useRef<number | null>(null)

  const groupOf = (kind: TagKind): TagSearchGroup | undefined => groups.find(g => g.kind === kind)
  /** The chip of this tag, of either sort. */
  const chipOf = (kind: TagKind, tag: string): TagSearchChip | undefined => chips.find(c => c.kind === kind && c.tag === tag)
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
        const tags = tagsOffered(g.options, new Set(chips.filter(c => c.kind === at.kind).map(c => c.tag)), at.query)
        if (tags.length > 0) return { open: at, group: g, offered: tags }
      }
    }
    return { open: null, group: undefined, offered: [] }
  }, [focused, openAtCaret, dismissed, groups, chips])
  const dimmed = dimmedOf(group, open?.negated ?? false)
  const pickable = (i: number): boolean => i >= 0 && i < offered.length && !dimmed?.has(offered[i])
  const showing = !!open && !!group

  const searched = showing && open ? value.slice(0, open.from) + value.slice(caret) : value
  useEffect(() => { onSearchText?.(searched) }, [searched])

  // The first tag that can be picked is the one Enter takes.
  const offeredKey = offered.join('\n')
  useEffect(() => {
    const first = offered.findIndex((_, i) => pickable(i))
    setHighlight(first === -1 ? 0 : first)
  }, [offeredKey, open?.kind, open?.negated])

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

  const makeChip = (kind: TagKind, tag: string, negated: boolean, text: string, at: number): void => {
    if (chipOf(kind, tag)?.negated !== negated) onAddChip({ kind, tag, negated })
    caretAfter.current = at
    onChange(text)
    // The text may come out the same (the wrapper was all of it and the
    // parent already holds ''): then the layout effect above does not run.
    if (text === value) { caretAfter.current = null; inputRef.current?.setSelectionRange(at, at); setCaret(at) }
  }

  const pick = (tag: string): void => {
    if (!open) return
    const next = withoutOpenTag(value, open, caret)
    makeChip(open.kind, tag, open.negated, next.text, next.caret)
  }

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>): void => {
    // A pasted line break becomes a space: the search is one line of text,
    // however many lines it takes to show.
    const oneLine = (raw: string): string => raw.replace(/\s*[\r\n]+\s*/g, ' ')
    const text = oneLine(e.target.value)
    const at = oneLine(e.target.value.slice(0, e.target.selectionStart ?? e.target.value.length)).length
    if (text !== e.target.value && text !== value) caretAfter.current = at
    // A closing character typed right after a tag's exact name makes the
    // chip. A tag that cannot be picked stays text, as in the popup. One
    // that is a chip of the other sort changes sides: the popup does not
    // offer it, and what was typed says plainly what is wanted.
    const typed = (e.nativeEvent as InputEvent).data
    if (typed && CLOSERS.has(typed) && text[at - 1] === typed) {
      const made = closedTagAt(text, at, kind => groupOf(kind)?.options ?? [])
      const g = made ? groupOf(made.kind) : undefined
      if (made && g) {
        const has = chipOf(made.kind, made.tag)
        const otherSort = !!has && has.negated !== made.negated
        if (otherSort || !dimmedOf(g, made.negated)?.has(made.tag)) {
          makeChip(made.kind, made.tag, made.negated, made.text, made.caret)
          return
        }
      }
    }
    setCaret(at)
    onChange(text)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>): void => {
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
    // No line break is typed into the text.
    if (e.key === 'Enter') { e.preventDefault(); return }
    if (e.key === 'Backspace' && chips.length > 0 && e.currentTarget.selectionStart === 0 && e.currentTarget.selectionEnd === 0) {
      e.preventDefault()
      onRemoveChip(chips[chips.length - 1])
    }
  }

  // Past three lines the view rests on whole lines. A scroll can end
  // between two: the wheel, or the browser bringing the caret into view,
  // which stops as soon as the caret itself shows. Once it has ended, the
  // view settles on the nearest line (1.5rem each, see the markup).
  useEffect(() => {
    const lines = linesRef.current
    if (!lines) return
    const settle = (): void => {
      const line = 1.5 * parseFloat(getComputedStyle(document.documentElement).fontSize)
      const to = Math.min(lines.scrollHeight - lines.clientHeight, Math.round(lines.scrollTop / line) * line)
      if (Math.abs(to - lines.scrollTop) > 0.5) lines.scrollTop = to
    }
    lines.addEventListener('scrollend', settle)
    return () => lines.removeEventListener('scrollend', settle)
  }, [])

  // A new chip stands at the end, right in front of the text: with more
  // than three lines, that end is brought into view.
  const chipCount = chips.length
  const chipCountBefore = useRef(chipCount)
  useLayoutEffect(() => {
    if (chipCount > chipCountBefore.current && linesRef.current) linesRef.current.scrollTop = linesRef.current.scrollHeight
    chipCountBefore.current = chipCount
  }, [chipCount])

  return (
    <div className={wrapperClassName}>
      <div
        ref={frameRef}
        className={`${fieldClass({ size: 'sm', form: 'lines', within: true })} [--input-py:0.125rem] flex items-start cursor-text`}
        onMouseDown={e => {
          // A click on the frame's own room goes to the text.
          if (e.target === e.currentTarget) { e.preventDefault(); inputRef.current?.focus() }
        }}
      >
        <span className="h-6 pl-0.5 pr-[9px] flex items-center text-secondary shrink-0 pointer-events-none">
          <Search size={13} />
        </span>
        <div
          ref={linesRef}
          className="flex-1 min-w-0 max-h-[4.5rem] overflow-y-auto flex flex-wrap items-center gap-x-1"
          onMouseDown={e => {
            if (e.target === e.currentTarget) { e.preventDefault(); inputRef.current?.focus() }
          }}
        >
          {chips.map(chip => {
            const g = groupOf(chip.kind)
            return (
              // The cell is what gives a line of chips its height.
              <span key={`${chip.kind}:${chip.tag}`} className="h-6 inline-flex items-center min-w-0 max-w-full">
                <ComboTagChip
                  text={chip.tag}
                  chipClassName={`inline-flex items-center gap-1 min-w-0 max-w-[min(12rem,100%)] ${g?.chipClass(chip.tag) ?? ''}`}
                  textureStyle={g?.chipStyle?.(chip.tag)}
                  sign={chip.negated ? <><Ban size={10} className="shrink-0" aria-hidden /><span className="sr-only">Without</span></> : undefined}
                  note={chip.negated ? 'Streams with this tag are hidden.' : undefined}
                  onRemove={() => { onRemoveChip(chip); inputRef.current?.focus() }}
                />
              </span>
            )
          })}
          {/* The text and its hidden copy share one grid cell, so the cell,
              and the textarea in it, is as large as the text. The textarea
              itself asks for no width (`w-0`) and takes the cell's. */}
          <div
            data-value={`${value} `}
            className="grid flex-auto min-w-[4rem] max-w-full font-input leading-6 after:invisible after:content-[attr(data-value)] after:[grid-area:1/1] after:whitespace-pre-wrap after:[overflow-wrap:anywhere]"
          >
            <textarea
              ref={inputRef}
              rows={1}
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
              className={`[grid-area:1/1] w-0 min-w-full resize-none overflow-hidden whitespace-pre-wrap [overflow-wrap:anywhere] p-0 ${GHOST_FIELD}`}
            />
          </div>
        </div>
        <span className="h-6 pl-1 flex items-center shrink-0">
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
          label={open.negated ? `${KIND_LABEL[group.kind]} to exclude` : KIND_LABEL[group.kind]}
          dimmed={dimmed}
        />
      )}
    </div>
  )
})
