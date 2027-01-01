import { expandHome, pathAsShown } from '../../../shared/homeFolder'

// How a path is SHOWN. Display only: what is stored, what a click opens,
// what a copy button copies, and what is passed to IPC is the real path.
//
// The user's folder is not shown (APP-101). `C:\Users\<name>` carries the
// name of the Windows account, which is often a real name, and the app is
// on screen during a stream. A path under it reads `%USERPROFILE%\...`,
// which Explorer and a file dialog open as they open the full path. So
// every path a page shows goes through `shownPath`. (An error text that
// names a path has lost the folder before it reaches a page: see
// src/preload/door.ts.)
//
// A path is shown with backslashes, as Windows writes it, whether it is a
// full path or one inside a stream's folder ("clips\a.mp4"). The rule for
// both is `pathAsShown` (src/shared/homeFolder.ts, with tests).

/** The user's folder in every spelling, told by the main process as the
 *  page loaded (src/main/services/homeFolders.ts). The first is the one
 *  Windows itself gives. */
const homes = (): readonly string[] => window.api?.homeFolders ?? []

/** A path as it is shown: without the user's folder, and with backslashes.
 *  A name comes back as it is, and so does a web address. */
export function shownPath(path: string): string {
  return pathAsShown(path, homes())
}

/** The path that a shown path stands for: the user's folder put back in
 *  place of its mark. For a field a path is typed into, where the user can
 *  type on from the short form. */
export function realPath(shown: string): string {
  return expandHome(shown, homes()[0] ?? '')
}
