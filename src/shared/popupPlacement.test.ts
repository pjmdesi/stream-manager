// Where the color picker's popup goes beside its field (APP-70). Run with
// `npm test` (Node's own runner). Excluded from the tsconfigs, which is why
// the imports carry their extension for Node.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { placeBeside, boxesOverlap, type Box } from './popupPlacement.ts'

// The picker's popup and the app's smallest window.
const W = 330, H = 490, VIEW_W = 1000, VIEW_H = 700
const field = (left: number, top: number, width = 200, height = 24): Box => ({ left, top, right: left + width, bottom: top + height })
const boxOf = (place: { left: number; top: number }): Box => ({ left: place.left, top: place.top, right: place.left + W, bottom: place.top + H })

test('below the field when there is room, its right edge on the field\'s', () => {
  const anchor = field(600, 100)
  const place = placeBeside(anchor, W, H, VIEW_W, VIEW_H)
  assert.equal(place.side, 'below')
  assert.equal(place.top, anchor.bottom + 6)
  assert.equal(place.left + W, anchor.right)
})

test('above the field when there is no room below', () => {
  const anchor = field(600, 640)
  const place = placeBeside(anchor, W, H, VIEW_W, VIEW_H)
  assert.equal(place.side, 'above')
  assert.equal(place.top + H, anchor.top - 6)
})

test('to a side when the field sits in the middle of a low window', () => {
  const right = placeBeside(field(100, 340), W, H, VIEW_W, VIEW_H)
  assert.equal(right.side, 'right')
  const left = placeBeside(field(700, 340), W, H, VIEW_W, VIEW_H)
  assert.equal(left.side, 'left')
  assert.equal(left.left + W, 700 - 6)
})

test('a popup under a field at the window\'s left edge is pushed inside', () => {
  const place = placeBeside(field(20, 100, 120), W, H, VIEW_W, VIEW_H)
  assert.equal(place.side, 'below')
  assert.equal(place.left, 8)
})

test('it never covers the field, wherever the field is in the smallest window', () => {
  for (const width of [120, 224, 300]) {
    for (let left = 0; left + width <= VIEW_W; left += 20) {
      for (let top = 40; top + 24 <= VIEW_H; top += 12) {
        const anchor = field(left, top, width)
        const place = placeBeside(anchor, W, H, VIEW_W, VIEW_H)
        const box = boxOf(place)
        assert.ok(!boxesOverlap(box, anchor), `covers a ${width} px field at ${left}, ${top} (${place.side})`)
        assert.ok(box.left >= 0 && box.top >= 0 && box.right <= VIEW_W && box.bottom <= VIEW_H, `outside the window for a field at ${left}, ${top} (${place.side})`)
      }
    }
  }
})

test('in a window too small for any side it stays inside the window', () => {
  const place = placeBeside(field(100, 200), W, H, 520, 520)
  const box = boxOf(place)
  assert.ok(box.left >= 8 && box.top >= 8 && box.right <= 520 - 8 && box.bottom <= 520 - 8)
})

test('beside the panel the field sits in, on the side with more room, at the field\'s height', () => {
  const panel: Box = { left: 636, top: 56, right: 976, bottom: 617 }
  const anchor = field(752, 280, 178)
  const place = placeBeside(anchor, W, H, VIEW_W, VIEW_H, panel)
  assert.equal(place.side, 'left')
  assert.equal(place.left + W, panel.left - 6)
  assert.ok(!boxesOverlap(boxOf(place), panel))
  // Pushed up so it ends inside the window: the tops no longer line up.
  assert.equal(place.top, VIEW_H - 8 - H)
  const leftPanel: Box = { left: 20, top: 56, right: 360, bottom: 617 }
  const other = placeBeside(field(136, 100, 178), W, H, VIEW_W, VIEW_H, leftPanel)
  assert.equal(other.side, 'right')
  assert.equal(other.left, leftPanel.right + 6)
  assert.equal(other.top, 100)
})

test('a panel with no room on either side is not avoided, the field still is', () => {
  const panel: Box = { left: 250, top: 56, right: 750, bottom: 617 }
  const anchor = field(400, 100)
  const place = placeBeside(anchor, W, H, VIEW_W, VIEW_H, panel)
  assert.equal(place.side, 'below')
  assert.ok(!boxesOverlap(boxOf(place), anchor))
})

test('boxes that only touch do not overlap', () => {
  assert.ok(!boxesOverlap({ left: 0, top: 0, right: 10, bottom: 10 }, { left: 10, top: 0, right: 20, bottom: 10 }))
  assert.ok(boxesOverlap({ left: 0, top: 0, right: 10, bottom: 10 }, { left: 9, top: 9, right: 20, bottom: 20 }))
})

test('a preferred side of the panel is taken when it fits, and the other side when not', () => {
  // More room on the left, and the right asked for: it fits there, so it goes there.
  const panel: Box = { left: 380, top: 56, right: 640, bottom: 617 }
  const anchor = field(600, 280, 30)
  assert.equal(placeBeside(anchor, W, H, VIEW_W, VIEW_H, panel).side, 'left')
  const right = placeBeside(anchor, W, H, VIEW_W, VIEW_H, panel, 6, 8, 'right')
  assert.equal(right.side, 'right')
  assert.equal(right.left, panel.right + 6)
  assert.ok(!boxesOverlap(boxOf(right), panel))
  // A panel at the window's right edge has no room on its right: the left then.
  const atEdge: Box = { left: 636, top: 56, right: 976, bottom: 617 }
  assert.equal(placeBeside(field(930, 280, 20), W, H, VIEW_W, VIEW_H, atEdge, 6, 8, 'right').side, 'left')
  // And the same the other way around.
  const atLeft: Box = { left: 20, top: 56, right: 360, bottom: 617 }
  assert.equal(placeBeside(field(136, 100, 178), W, H, VIEW_W, VIEW_H, atLeft, 6, 8, 'left').side, 'right')
})
