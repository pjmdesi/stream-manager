// Where the color picker's popup goes beside its field (APP-70). Run with
// `npm test` (Node's own runner). Excluded from the tsconfigs, which is why
// the imports carry their extension for Node.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { placeBeside, placePopup, boxesOverlap, type Box, type PopupSide } from './popupPlacement.ts'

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

// ── placePopup: the one rule for every popup (APP-39) ───────────────────────

const VIEW = [1200, 800] as const
const button: Box = { left: 500, top: 300, right: 620, bottom: 324 }

test('a popup lines up with its anchor as it is told: start, middle, or end', () => {
  const at = (align: 'start' | 'center' | 'end') => placePopup(button, 200, 100, ...VIEW, { sides: ['below', 'above'], align, gap: 4 })
  assert.deepEqual(at('start'), { left: 500, top: 328, side: 'below' })
  assert.deepEqual(at('end'), { left: 420, top: 328, side: 'below' })
  assert.deepEqual(at('center'), { left: 460, top: 328, side: 'below' })
})

test('with no room below it opens above, and the other way round', () => {
  const low: Box = { left: 500, top: 740, right: 620, bottom: 764 }
  assert.deepEqual(placePopup(low, 200, 100, ...VIEW, { sides: ['below', 'above'], align: 'start', gap: 4 }), { left: 500, top: 636, side: 'above' })
  const high: Box = { left: 500, top: 60, right: 620, bottom: 84 }
  assert.deepEqual(placePopup(high, 200, 100, ...VIEW, { sides: ['above', 'below'], align: 'start', gap: 4 }), { left: 500, top: 88, side: 'below' })
})

test('only the sides it is given are tried', () => {
  // No room below or above, plenty to the right: a menu that may only go
  // below or above still does, on the side with more room, inside the window.
  const tall = placePopup(button, 200, 700, ...VIEW, { sides: ['below', 'above'], align: 'start', gap: 4 })
  assert.equal(tall.side, 'below')
  assert.equal(tall.left, 500)
  assert.equal(tall.top, 800 - 700 - 8)
})

test('it is pushed along its side until it is inside the window', () => {
  const atRight: Box = { left: 1150, top: 300, right: 1190, bottom: 324 }
  assert.equal(placePopup(atRight, 300, 100, ...VIEW, { sides: ['below'], align: 'start' }).left, 1200 - 300 - 8)
  const atLeft: Box = { left: 4, top: 300, right: 40, bottom: 324 }
  assert.equal(placePopup(atLeft, 300, 100, ...VIEW, { sides: ['below'], align: 'end' }).left, 8)
})

test('the title bar is kept free', () => {
  const nearTop: Box = { left: 500, top: 130, right: 620, bottom: 154 }
  // 100 high above a button at 130: it would fit under the window's edge, but not under a title bar of 40.
  assert.equal(placePopup(nearTop, 200, 100, ...VIEW, { sides: ['above', 'below'], gap: 4 }).side, 'above')
  assert.equal(placePopup(nearTop, 200, 100, ...VIEW, { sides: ['above', 'below'], gap: 4, topInset: 40 }).side, 'below')
  // And a popup at a side never reaches into it.
  const atTop: Box = { left: 500, top: 10, right: 620, bottom: 34 }
  assert.equal(placePopup(atTop, 200, 100, ...VIEW, { sides: ['right'], topInset: 40 }).top, 48)
})

test('beside a panel it stays off, it lines up with the anchor as told', () => {
  const panel: Box = { left: 300, top: 100, right: 700, bottom: 600 }
  assert.deepEqual(placePopup(button, 200, 100, ...VIEW, { avoid: panel, sideAlign: 'start' }), { left: 706, top: 300, side: 'right' })
  assert.deepEqual(placePopup(button, 200, 100, ...VIEW, { avoid: panel, sideAlign: 'center' }), { left: 706, top: 262, side: 'right' })
})

// Lists that scroll (APP-39, third batch): a tallest size, and never more than the room.
test('a list is as tall as its tallest size where there is room for that', () => {
  assert.deepEqual(placePopup(button, 200, 900, ...VIEW, { sides: ['below', 'above'], align: 'start', gap: 4, maxHeight: 300 }), { left: 500, top: 328, side: 'below', maxHeight: 300 })
})

test('a list with a tallest size goes by that size, so typing in it does not move it to the other side', () => {
  // 200 free below the button, 600 above it. Long or narrowed down to a few rows, the list is above.
  const low: Box = { left: 500, top: 564, right: 620, bottom: 588 }
  const long = placePopup(low, 200, 900, ...VIEW, { sides: ['below', 'above'], align: 'start', gap: 4, topInset: 40, maxHeight: 300 })
  assert.deepEqual(long, { left: 500, top: 564 - 4 - 300, side: 'above', maxHeight: 300 })
  const short = placePopup(low, 200, 90, ...VIEW, { sides: ['below', 'above'], align: 'start', gap: 4, topInset: 40, maxHeight: 300 })
  assert.deepEqual(short, { left: 500, top: 564 - 4 - 90, side: 'above', maxHeight: 300 })
})

test('with room for its tallest size on neither side, a list takes the side with more and is cut to it', () => {
  const mid: Box = { left: 500, top: 400, right: 620, bottom: 424 }
  // Below: 800 - 8 - 428 = 364. Above: 400 - 4 - 48 = 348.
  assert.deepEqual(placePopup(mid, 200, 900, ...VIEW, { sides: ['below', 'above'], align: 'start', gap: 4, topInset: 40, maxHeight: 500 }), { left: 500, top: 428, side: 'below', maxHeight: 364 })
})

test('a list that only the window limits goes by all it holds, and is cut to the room on its side', () => {
  const opts = { sides: ['below', 'above'] as const, align: 'start' as const, gap: 4, topInset: 40, maxHeight: Infinity }
  const low: Box = { left: 500, top: 564, right: 620, bottom: 588 }
  // 150 high: it fits in the 200 below. 400 high: only above. 900 high: nowhere, so above, cut to the 512 there.
  assert.deepEqual(placePopup(low, 200, 150, ...VIEW, { ...opts, sides: [...opts.sides] }), { left: 500, top: 592, side: 'below', maxHeight: 200 })
  assert.deepEqual(placePopup(low, 200, 400, ...VIEW, { ...opts, sides: [...opts.sides] }), { left: 500, top: 564 - 4 - 400, side: 'above', maxHeight: 512 })
  assert.deepEqual(placePopup(low, 200, 900, ...VIEW, { ...opts, sides: [...opts.sides] }), { left: 500, top: 48, side: 'above', maxHeight: 512 })
})

test('beside its anchor a list stays lined up with it and is cut to the room from there', () => {
  // Tops together: it is not pushed up to fit, as a popup that cannot scroll is.
  const beside = placePopup(button, 200, 900, ...VIEW, { sides: ['left'], gap: 8, topInset: 40, maxHeight: Infinity })
  assert.deepEqual(beside, { left: 500 - 8 - 200, top: 300, side: 'left', maxHeight: 800 - 8 - 300 })
  assert.equal(placePopup(button, 200, 900, ...VIEW, { sides: ['left'], gap: 8, topInset: 40 }).top, 48)
})

test('lined up by room, a list beside its anchor grows to where the room is', () => {
  const opts = { sides: ['right'] as PopupSide[], sideAlign: 'room' as const, gap: 4, topInset: 40, maxHeight: Infinity }
  // In the upper part of the window: tops together, it grows down.
  const high: Box = { left: 0, top: 100, right: 208, bottom: 144 }
  assert.deepEqual(placePopup(high, 288, 276, ...VIEW, opts), { left: 212, top: 100, side: 'right', maxHeight: 800 - 8 - 100 })
  // At the foot of the window: bottoms together, it grows up.
  const low: Box = { left: 0, top: 700, right: 208, bottom: 744 }
  assert.deepEqual(placePopup(low, 288, 276, ...VIEW, opts), { left: 212, top: 744 - 276, side: 'right', maxHeight: 744 - 48 })
  // And a list longer than the room there ends under the title bar.
  assert.equal(placePopup(low, 288, 2000, ...VIEW, opts).top, 48)
})

// A tooltip (APP-39, fourth batch): centered on its control, and on a side only where it fits there whole.
test('a tooltip changes sides before it leaves the middle of its control', () => {
  const tip = { sides: ['above', 'left', 'right', 'below'] as PopupSide[], align: 'center' as const, sideAlign: 'center' as const, gap: 8, whole: true }
  // In the open it is above, centered.
  assert.deepEqual(placePopup(button, 200, 40, ...VIEW, tip), { left: 460, top: 300 - 8 - 40, side: 'above' })
  // At the window's right edge, centered above would run out of the window: it goes to the left, centered there.
  const atRight: Box = { left: 1150, top: 300, right: 1190, bottom: 324 }
  assert.deepEqual(placePopup(atRight, 200, 40, ...VIEW, tip), { left: 1150 - 8 - 200, top: 292, side: 'left' })
  // The same popup that does not ask for a side whole stays above and is pushed in.
  assert.deepEqual(placePopup(atRight, 200, 40, ...VIEW, { ...tip, whole: false }), { left: 1200 - 8 - 200, top: 252, side: 'above' })
})

test('a tooltip that no side takes whole goes to the first with room and is pushed in', () => {
  const tip = { sides: ['above', 'left', 'right', 'below'] as PopupSide[], align: 'center' as const, sideAlign: 'center' as const, gap: 8, whole: true }
  // A wide tooltip over a button in the window's lower right corner: too wide for a side beside it, no room below.
  const corner: Box = { left: 1100, top: 760, right: 1190, bottom: 790 }
  assert.deepEqual(placePopup(corner, 1120, 40, ...VIEW, tip), { left: 1200 - 8 - 1120, top: 760 - 8 - 40, side: 'above' })
})
