// Popup player: vanilla TS, no React.
// Shows a stream that the main window hands it. The main window opens this
// window and calls showStream below (see lib/popoutWindow.ts). The main
// window's <video> element is the sole decoder; this window just shows the
// frames it produces, so there is no independent disk I/O, hardware-decoder
// cold-start, or seek lag here, and nothing goes over a connection.

import type { PopoutWindow } from './lib/popoutWindow'

declare global {
  interface Window {
    popupApi: {
      onCommand: (cb: (cmd: string, ...args: any[]) => void) => () => void
      mouseDown: (sx: number, sy: number) => void
      mouseDrag: (sx: number, sy: number) => void
      mouseUp:   (sx: number, sy: number) => void
      close:     () => void
    }
  }
}

const video = document.getElementById('video') as HTMLVideoElement

// ── Zoom and pan (PLR-15) ────────────────────────────────────────────────────
// The wheel zooms at the pointer and the middle button pans, as on the stage
// of the main window; a double middle click goes back to the whole picture.
// Nothing is drawn for it: this window is what a streamer captures. The
// offset is kept as a share of the window, so a resized window shows the
// same part of the picture.

const view = document.getElementById('view') as HTMLDivElement
const ZOOM_MAX = 6
const ZOOM_STEP = 1.15
let zoom = 1
let pan = { x: 0, y: 0 }

function setView(nextZoom: number, x: number, y: number): void {
  zoom = nextZoom
  // The zoomed picture always covers the window.
  pan = { x: Math.min(0, Math.max(1 - zoom, x)), y: Math.min(0, Math.max(1 - zoom, y)) }
  view.style.transform = zoom === 1 ? '' : `translate(${pan.x * 100}%, ${pan.y * 100}%) scale(${zoom})`
}

document.body.addEventListener('wheel', e => {
  e.preventDefault()
  if (e.deltaY === 0) return
  let next = Math.max(1, Math.min(ZOOM_MAX, zoom * (e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP)))
  // Steps out land a hair beside 1; the whole picture is exactly 1.
  if (next < 1.01) next = 1
  if (next === zoom) return
  const cx = e.clientX / window.innerWidth
  const cy = e.clientY / window.innerHeight
  const ratio = next / zoom
  setView(next, cx - (cx - pan.x) * ratio, cy - (cy - pan.y) * ratio)
}, { passive: false })

// The middle button would start the browser's own scrolling.
document.body.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault() })

// ── Pointer: pan with the middle button, move or dismiss with the others ────
// A press, a drag and a release belong to the button that started them: a
// second button pressed on the way changes nothing.

let gesture: 'window' | 'pan' | null = null
let panFrom = { x: 0, y: 0, panX: 0, panY: 0 }
let lastMiddleDown = -Infinity

const capture = (id: number): void => { try { document.body.setPointerCapture(id) } catch { /* the pointer is gone */ } }
const release = (id: number): void => { try { document.body.releasePointerCapture(id) } catch { /* it was not held */ } }

document.body.addEventListener('pointerdown', e => {
  if (gesture) return
  if (e.button === 1) {
    e.preventDefault()
    const double = e.timeStamp - lastMiddleDown < 300
    lastMiddleDown = double ? -Infinity : e.timeStamp
    if (double) { setView(1, 0, 0); return }
    if (zoom <= 1) return
    gesture = 'pan'
    panFrom = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y }
    document.body.classList.add('panning')
    capture(e.pointerId)
    return
  }
  gesture = 'window'
  capture(e.pointerId)
  window.popupApi.mouseDown(e.screenX, e.screenY)
})
document.body.addEventListener('pointermove', e => {
  if (gesture === 'pan') {
    setView(zoom, panFrom.panX + (e.clientX - panFrom.x) / window.innerWidth, panFrom.panY + (e.clientY - panFrom.y) / window.innerHeight)
    return
  }
  if (gesture !== 'window' || e.buttons === 0) return
  window.popupApi.mouseDrag(e.screenX, e.screenY)
})
const endGesture = (e: PointerEvent): void => {
  const ended = gesture
  gesture = null
  release(e.pointerId)
  document.body.classList.remove('panning')
  if (ended === 'window') window.popupApi.mouseUp(e.screenX, e.screenY)
}
document.body.addEventListener('pointerup', endGesture)
document.body.addEventListener('pointercancel', endGesture)

document.addEventListener('keydown', e => { if (e.key === 'Escape') window.popupApi.close() })

// ── The picture ──────────────────────────────────────────────────────────────
// The window that opened this one hands over the stream to show, and null
// when the pop-out is put away.

const popout: PopoutWindow = window
popout.showStream = stream => {
  video.srcObject = stream
  if (stream) video.play().catch(err => console.warn('[popup] play() failed:', err))
}

// ── Command channel ──────────────────────────────────────────────────────────

window.popupApi.onCommand((cmd, ...args) => {
  switch (cmd) {
    // A pop-out that opens shows the whole picture.
    case 'zoom-reset':
      setView(1, 0, 0)
      break

    case 'crop': {
      const style = args[0] as string | null
      if (style) {
        document.body.classList.add('cropped')
        video.setAttribute('style', style)
      } else {
        document.body.classList.remove('cropped')
        video.removeAttribute('style')
      }
      break
    }
  }
})
