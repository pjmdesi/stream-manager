// The typed text of the streams search.
//
// The text is a list of alternatives, split at `;`, and each alternative a
// list of terms that all have to hold, split at `,`: "rimworld, s2; alters"
// finds a stream with both "rimworld" and "s2", or one with "alters". A
// term is looked for anywhere in what a stream is searched by, whatever
// its case.
//
// A term that begins with `!` is turned around (STR-50): it holds for a
// stream that does not have the text. The `!` counts at the start of a term
// only, so one inside a title ("Yu-Gi-Oh! Master Duel") is searched as
// typed. A `!` with nothing after it is no term yet: taken as one, it would
// empty the list while the rest is being typed. Text that itself begins
// with `!` is found without it, since a term is found anywhere.

/** The character that turns a term of the search, or a tag, around. */
export const NEGATE = '!'

/** One term: text a stream has to have, or with `not`, must not have. */
export interface SearchTerm {
  text: string
  not: boolean
}

function termOf(raw: string): SearchTerm | null {
  const term = raw.trim()
  if (!term.startsWith(NEGATE)) return term ? { text: term, not: false } : null
  const text = term.slice(NEGATE.length).trim()
  return text ? { text, not: true } : null
}

/** The typed text as alternatives of terms, in lowercase. Empty pieces and
 *  stray separators are left out, so text that holds nothing to look for
 *  gives no alternatives at all. */
export function parseSearch(query: string): SearchTerm[][] {
  return query
    .toLowerCase()
    .split(';')
    .map(group => group.split(',').map(termOf).filter((term): term is SearchTerm => term !== null))
    .filter(group => group.length > 0)
}

/** Whether a stream passes, given the text it is searched by in lowercase:
 *  one alternative has to hold in full. With no alternatives every stream
 *  passes. */
export function searchMatches(groups: SearchTerm[][], haystack: string): boolean {
  return groups.length === 0 || groups.some(group => group.every(term => haystack.includes(term.text) !== term.not))
}
