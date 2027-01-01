import { ipcRenderer, type IpcRendererEvent } from 'electron'
import { HOME_FOLDERS_QUESTION, hideHome, hideHomeInErrors } from '../shared/homeFolder'

// The one door through which the main process reaches a page (APP-101).
//
// A page shows no text with the user's folder in it: `C:\Users\<name>`
// carries the name of the Windows account, often a real name, and the app is
// on screen during a stream and in screenshots. A path is shown without the
// folder by the page itself (lib/shownPath.ts). An error is another matter:
// Node, Windows, and ffmpeg name the file they failed on, and such a text is
// made in many places of the main process and shown in many places of the
// pages. Every one of them comes through here, so here is where the folder
// is taken out of it:
//  - a call that fails: the text of its error;
//  - an answer or an event: each text under a name that says what went wrong
//    (`error`, `reason`, and the others of `hideHomeInErrors`).
// Everything else passes as it is. A path in any other field is a path the
// page works with, and it needs the real one.
//
// The preload scripts call the main process through `invoke`, `on`, and
// `off` below and not through `ipcRenderer` directly, which the lint rule in
// eslint.config.mjs keeps out of the rest of `src/preload`. (`send` carries
// nothing back, so it is not here.)

/** The user's folder in every spelling Windows prints it in, asked once as
 *  the script loads. Nothing for a page that is not one of the app's own. */
export const homeFolders: string[] = (() => {
  try {
    const answer: unknown = ipcRenderer.sendSync(HOME_FOLDERS_QUESTION)
    return Array.isArray(answer) ? answer.filter((folder): folder is string => typeof folder === 'string') : []
  } catch {
    return []
  }
})()

/** What a failed call was rejected with, without the user's folder. */
function withoutHome(failure: unknown): unknown {
  if (failure instanceof Error) {
    failure.message = hideHome(failure.message, homeFolders)
    if (typeof failure.stack === 'string') failure.stack = hideHome(failure.stack, homeFolders)
    return failure
  }
  return typeof failure === 'string' ? hideHome(failure, homeFolders) : failure
}

/** `ipcRenderer.invoke`, with the user's folder taken out of the error text
 *  of what comes back. */
export function invoke(channel: string, ...args: unknown[]): Promise<any> {
  return ipcRenderer.invoke(channel, ...args).then(
    answer => hideHomeInErrors(answer, homeFolders),
    (failure: unknown) => { throw withoutHome(failure) },
  )
}

type Listener = (event: IpcRendererEvent, ...args: any[]) => void
/** A listener as it was handed to `ipcRenderer`, so that `off` finds it. */
const handed = new WeakMap<Listener, Listener>()

/** `ipcRenderer.on`, with the user's folder taken out of the error text of
 *  each event. */
export function on(channel: string, listener: Listener): void {
  let own = handed.get(listener)
  if (!own) {
    own = (event, ...args) => listener(event, ...args.map(arg => hideHomeInErrors(arg, homeFolders)))
    handed.set(listener, own)
  }
  ipcRenderer.on(channel, own)
}

/** `ipcRenderer.removeListener` for a listener added with `on`. */
export function off(channel: string, listener: Listener): void {
  ipcRenderer.removeListener(channel, handed.get(listener) ?? listener)
}
