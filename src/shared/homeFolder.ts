/** The user's own folder, taken out of a text (APP-101).
 *
 *  `C:\Users\<name>` carries the name of the Windows account, which is often
 *  a real name. The app is on screen during a stream, and its logs are what
 *  a user pastes into an issue, so neither shows that folder: a path under
 *  it reads `%USERPROFILE%\...`. Explorer and a file dialog open that as
 *  they open the full path.
 *
 *  One rule for the screen (`lib/displayPath.ts` in the pages) and for the
 *  logs (`logScrub.ts`). Pure: the caller gives the folder, in every
 *  spelling it can be printed in. */

export const HOME_MARK = '%USERPROFILE%'

/** What a preload script asks the main process as it loads: the user's
 *  folder in every spelling, for a page that shows paths. */
export const HOME_FOLDERS_QUESTION = 'app:homeFolders'

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** A folder as a pattern that matches it with either slash, with the
 *  backslashes doubled (as JSON prints them), and in any letter case. A
 *  drive alone is no folder to look for. */
function folderPattern(folder: string): RegExp | null {
  const parts = folder.split(/[\\/]+/).filter(Boolean)
  if (parts.length < 2) return null
  return new RegExp(parts.map(escapeRegExp).join('(?:\\\\\\\\|\\\\|/)'), 'gi')
}

/** A folder as a web address spells it: a space is `%20`, a letter outside
 *  the plain ones its bytes. The same as the folder where it has neither. */
function asInAddress(folder: string): string {
  try {
    return folder.split(/[\\/]+/).filter(Boolean).map(part => encodeURI(part)).join('\\')
  } catch {
    // A name that cannot be encoded (half of a surrogate pair).
    return folder
  }
}

/** `text` with the user's folder replaced by `%USERPROFILE%` wherever it
 *  stands. The text can be a path, or a sentence with paths in it (an error
 *  from Windows or from ffmpeg names the file it failed on). `homes` is the
 *  folder in every spelling: the long path and, where Windows has one, the
 *  short 8.3 path.
 *
 *  It goes wherever a path begins with it, also in the name of a folder
 *  beside it (`C:\Users\name.OLD`): that name holds the user's name too.
 *  And it goes as a web address spells it (`file:///C:/Users/Some%20Person`),
 *  which is how an error's stack names the app's own files. */
export function hideHome(text: string, homes: readonly string[]): string {
  let out = text
  const spellings = new Set<string>()
  for (const home of homes.filter(Boolean)) {
    spellings.add(home)
    spellings.add(asInAddress(home))
  }
  // The longest spelling first: the short path is no part of the long one,
  // but a folder inside the other would otherwise be cut in two.
  for (const home of [...spellings].sort((a, b) => b.length - a.length)) {
    const pattern = folderPattern(home)
    if (pattern) out = out.replace(pattern, HOME_MARK)
  }
  return out
}
