import { ipcRenderer } from 'electron'
import { exposeToOwnPage } from './exposeApi'

// The bridge of the log window (IDEA-6): what its page may ask of the main
// process, and nothing of the app's own bridge.
exposeToOwnPage('logApi', {
  /** The lines kept in memory, and whether the file is being written. */
  get: () => ipcRenderer.invoke('log:get'),
  /** Each line as it is added. Returns the function that stops it. */
  onLine: (cb: (line: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, line: unknown): void => cb(line)
    ipcRenderer.on('log:line', listener)
    return () => { ipcRenderer.removeListener('log:line', listener) }
  },
  // Through the main process: the clipboard as a preload script reaches it
  // took nothing in the built app (found 2026-12-28).
  copy: (text: string) => ipcRenderer.send('log:copy', text),
  showFile: () => ipcRenderer.send('log:showFile'),
  close: () => ipcRenderer.send('log:window', 'close'),
  minimize: () => ipcRenderer.send('log:window', 'minimize'),
  /** This window's own errors, into the log it shows. */
  report: (level: string, text: string) => ipcRenderer.send('log:fromPage', { level, text }),
})
