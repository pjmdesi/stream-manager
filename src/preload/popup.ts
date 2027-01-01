import { ipcRenderer } from 'electron'
import { exposeToOwnPage } from './exposeApi'
import { off, on } from './door'

exposeToOwnPage('popupApi', {
  onCommand: (cb: (cmd: string, ...args: any[]) => void) => {
    const handler = (_: Electron.IpcRendererEvent, cmd: string, ...args: any[]) => cb(cmd, ...args)
    on('popup:command', handler)
    return () => off('popup:command', handler)
  },
  mouseDown: (sx: number, sy: number) => ipcRenderer.send('popup:mousedown', sx, sy),
  mouseDrag: (sx: number, sy: number) => ipcRenderer.send('popup:mousedrag', sx, sy),
  mouseUp:   (sx: number, sy: number) => ipcRenderer.send('popup:mouseup', sx, sy),
  close:     () => ipcRenderer.send('popup:close'),
})
