// Tags typed into the streams search (STR-30).
//
// The search bar of the Streams page is also where the list is filtered by
// tag. A tag is asked for with a wrapper: `(` for a Type tag, `[` for a
// topic tag. While a wrapper is open the bar offers the tags that fit what
// was typed after it, and a pick, or the closing character after a tag's
// exact name, turns the typed piece into a chip in front of the text. The
// chips are the filter: every one of them has to match, as a whole tag.
//
// Titles are searched too and hold brackets of their own (`[S4E9]`), so a
// wrapper that names no tag stays plain text and is searched as typed.
//
// A `!` right in front of a wrapper turns the tag around (STR-50): the
// chip then leaves out the streams that have the tag. It is the same sign,
// in the same place, as in front of a word (src/shared/searchTerms.ts), and
// like there it counts at the start only: after the start of the text, a
// space, a comma, or a semicolon. The `!` that ends a word ("wow!(") is
// text.
//
// This file is the part without a screen: which wrappers are open at the
// caret, what the text is once a piece of it became a chip, and which tags
// are offered.

import { NEGATE } from './searchTerms'

/** The two kinds of tag a stream has. */
export type TagKind = 'topic' | 'type'

/** The characters that open and close each kind. */
export const TAG_WRAPPERS: Record<TagKind, { open: string; close: string }> = {
  type: { open: '(', close: ')' },
  topic: { open: '[', close: ']' },
}

const KINDS = Object.keys(TAG_WRAPPERS) as TagKind[]
const kindOpenedBy = (char: string): TagKind | undefined => KINDS.find(kind => TAG_WRAPPERS[kind].open === char)
const kindClosedBy = (char: string): TagKind | undefined => KINDS.find(kind => TAG_WRAPPERS[kind].close === char)

/** A wrapper that is open at the caret. */
export interface OpenTag {
  kind: TagKind
  /** Where its opening character stands. */
  start: number
  /** What was typed after that character, up to the caret. */
  query: string
  /** A `!` stands in front of it: the tag asked for is one to leave out. */
  negated: boolean
  /** Where its piece of the text begins: at that `!` if there is one,
   *  otherwise at the opening character. */
  from: number
}

/** Whether the opening character at `start` has a `!` in front of it that
 *  counts: one that itself stands at a start. */
function negatedAt(text: string, start: number): boolean {
  if (text[start - 1] !== NEGATE) return false
  return start - 1 === 0 || /[\s,;]/.test(text[start - 2])
}

/** Every wrapper that is open at the caret, the innermost first: each
 *  opening character before the caret that no closing character of its own
 *  kind answers. A pair that is whole is passed over, so a tag whose name
 *  holds brackets ("Zelda (BOTW)") can be typed out inside its wrapper.
 *
 *  More than one can be open, since a name may hold the other kind's
 *  opening character: after `[Zelda (BO` the Type wrapper is the inner one
 *  and the topic wrapper, which is the one meant, the outer. The search bar
 *  takes the outermost one that has a tag to offer: its piece holds the
 *  inner opening character, so a tag that fits it has that character in
 *  its name. */
export function openTagsAt(text: string, caret: number): OpenTag[] {
  const open: OpenTag[] = []
  const answered: Record<TagKind, number> = { topic: 0, type: 0 }
  for (let i = Math.min(caret, text.length) - 1; i >= 0; i--) {
    const closed = kindClosedBy(text[i])
    if (closed) { answered[closed]++; continue }
    const kind = kindOpenedBy(text[i])
    if (!kind) continue
    if (answered[kind] > 0) { answered[kind]--; continue }
    const negated = negatedAt(text, i)
    open.push({ kind, start: i, query: text.slice(i + 1, caret), negated, from: negated ? i - 1 : i })
  }
  return open
}

/** The text with the piece from `start` to `end` taken out, and where the
 *  caret stands then. Two spaces that meet where the piece was become one. */
export function withoutPiece(text: string, start: number, end: number): { text: string; caret: number } {
  const before = text.slice(0, start)
  let after = text.slice(end)
  if (after.startsWith(' ') && (before === '' || before.endsWith(' '))) after = after.slice(1)
  return { text: before + after, caret: before.length }
}

/** The text once the open wrapper's piece became a chip: everything from
 *  where the piece begins to the caret goes, and its closing character too
 *  when that already stands right after the caret. */
export function withoutOpenTag(text: string, open: OpenTag, caret: number): { text: string; caret: number } {
  const closed = text[caret] === TAG_WRAPPERS[open.kind].close
  return withoutPiece(text, open.from, caret + (closed ? 1 : 0))
}

/** The tag of `options` with this name, whatever its case and the spaces
 *  around it. */
export function tagNamed(options: readonly string[], name: string): string | undefined {
  const wanted = name.trim().toLowerCase()
  return wanted ? options.find(option => option.toLowerCase() === wanted) : undefined
}

/** What a closing character that was just typed does. `caret` stands right
 *  after it. It answers the nearest open wrapper of its own kind. If what
 *  stands between the two is a tag's exact name, that tag, whether it is
 *  one to leave out, and the text without the wrapped piece; otherwise
 *  null, and the text stays as typed. */
export function closedTagAt(
  text: string,
  caret: number,
  optionsOf: (kind: TagKind) => readonly string[],
): { kind: TagKind; tag: string; negated: boolean; text: string; caret: number } | null {
  const kind = kindClosedBy(text[caret - 1] ?? '')
  if (!kind) return null
  const open = openTagsAt(text, caret - 1).find(at => at.kind === kind)
  if (!open) return null
  const tag = tagNamed(optionsOf(kind), open.query)
  if (!tag) return null
  return { kind, tag, negated: open.negated, ...withoutPiece(text, open.from, caret) }
}

/** The tags offered for an open wrapper: those that hold what was typed,
 *  whatever its case, without the ones that are chips already. With
 *  nothing typed yet, all of the rest. The order of `options` is kept. */
export function tagsOffered(options: readonly string[], chosen: ReadonlySet<string>, query: string): string[] {
  const wanted = query.trim().toLowerCase()
  return options.filter(option => !chosen.has(option) && (wanted === '' || option.toLowerCase().includes(wanted)))
}
