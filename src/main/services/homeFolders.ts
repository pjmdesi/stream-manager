import { ipcMain } from 'electron'
import { HOME_FOLDERS_QUESTION } from '../../shared/homeFolder'
import { homeFolders } from './logScrubber'
import { isOwnPageUrl } from './ownPages'

// The user's folder, for the pages (APP-101).
//
// A page shows a path without the user's folder: `C:\Users\<name>` reads
// `%USERPROFILE%` (src/shared/homeFolder.ts). To do that it has to know the
// folder, in every spelling Windows prints it in, and the main process is
// the one that can find those (`logScrubber.ts`, which hides the same
// folder in the logs). The preload script asks as it loads and waits for
// the answer, so the page has it before it draws anything.

/** Call once, before the first window is made. */
export function answerHomeFolders(): void {
  ipcMain.on(HOME_FOLDERS_QUESTION, event => {
    // Told to the app's own pages only, as everything else is.
    event.returnValue = isOwnPageUrl(event.senderFrame?.url ?? '') ? [...homeFolders()] : []
  })
}
