import { hideHome } from '../../../shared/homeFolder'

// How a path is SHOWN. Display only: what is stored, what a click opens,
// what a copy button copies, and what is passed to IPC is the real path.
//
// The user's folder is not shown (APP-101). `C:\Users\<name>` carries the
// name of the Windows account, which is often a real name, and the app is
// on screen during a stream. A path under it reads `%USERPROFILE%\...`,
// which Explorer and a file dialog open as they open the full path. So
// every path a page shows goes through `shownPath` (or `displayPath`), and
// every text that can hold one (an error from Windows or from ffmpeg names
// the file it failed on) through `shownText`. The one exception is a field
// the user types a path into, which holds the path as it is.

/** The user's folder in every spelling, told by the main process as the
 *  page loaded (src/main/services/homeFolders.ts). */
const homes = (): readonly string[] => window.api?.homeFolders ?? []

/** A path as it is shown: without the user's folder. */
export function shownPath(path: string): string {
  return hideHome(path, homes())
}

/** A text that can hold paths (an error message, a sentence with a path in
 *  it) as it is shown: each path in it without the user's folder. */
export function shownText(text: string): string {
  return hideHome(text, homes())
}

/** A path as it is shown, with every separator a "/".
 *  Paths arrive with whichever separator built them (main's path.join gives
 *  "\" on Windows, renderer-side string joins give "/"), so the same UI
 *  surface could show both styles: the converter's output-folder link did,
 *  depending on whether the row was a regular conversion or a clip export.
 *  "/" is the app-wide display choice. Display only: pass the ORIGINAL
 *  path to IPC (openInExplorer, fs calls), never this. */
export function displayPath(p: string): string {
  return shownPath(p).replace(/\\/g, '/')
}
