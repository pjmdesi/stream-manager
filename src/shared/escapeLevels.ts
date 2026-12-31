// What one press of Escape does (APP-62). The key goes back one level per
// press, and this file is the order of the levels, apart from the page so
// that it can be tested:
//
//   1. inner:  a popup that was opened on purpose (a calendar, a color
//              picker, the list of a select, a menu), an AI suggestion on
//              offer, or a field that was opened to change a value in place
//              (a rename), which is canceled. The one opened last goes first.
//   2. dialog: the open dialog closes, whatever has the focus in it. A dialog
//              that needs an answer holds the key and does nothing with it.
//   3. focus:  whatever shows the focus is left, and a field that saves by
//              itself saves. A button that a click focused shows no focus
//              and is no level.
//   4. page:   the page's own levels, in the order the page gives them
//              (the Streams page: the select mode of the files, the sidebar,
//              the search, the select mode of the list).
//
// A list of suggestions that shows only while its field is being typed in
// (tags) is no level: it goes with the press that leaves the field.
//
// The page side is src/renderer/src/lib/escape.ts, which holds the one
// listener for the key. No component listens for Escape itself: the linter
// refuses the key's name anywhere else in the pages.

export type EscapeRank = 'inner' | 'dialog' | 'page'

export interface EscapeLevelInfo {
  id: number
  rank: EscapeRank
  /** For a page's levels: the lower number goes first. */
  order: number
  /** A count that grows with every level that opens: the later, the higher. */
  opened: number
}

export type EscapeStep =
  | { take: 'level'; id: number }
  | { take: 'focus' }
  | { take: 'nothing' }

/** Which level one press of Escape acts on: the levels that are open now,
 *  and whether something shows the focus. */
export function nextEscapeStep(levels: EscapeLevelInfo[], focusShows: boolean): EscapeStep {
  const latest = (rank: EscapeRank): EscapeLevelInfo | undefined =>
    levels.filter(level => level.rank === rank).sort((a, b) => b.opened - a.opened)[0]
  const top = latest('inner') ?? latest('dialog')
  if (top) return { take: 'level', id: top.id }
  if (focusShows) return { take: 'focus' }
  const page = levels.filter(level => level.rank === 'page').sort((a, b) => a.order - b.order || b.opened - a.opened)[0]
  return page ? { take: 'level', id: page.id } : { take: 'nothing' }
}

/** Whether the key that closes what a page has open (Ctrl+W) may act: it
 *  stands down while a dialog is open, which Escape or its buttons close. */
export function closeKeyMayAct(levels: EscapeLevelInfo[]): boolean {
  return !levels.some(level => level.rank === 'dialog')
}
