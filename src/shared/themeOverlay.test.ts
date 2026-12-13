// The overlay (the lines and the hover tint) and the steps of the Fill
// surface (APP-14). Run with `npm test` (Node's own runner). Excluded from
// the tsconfigs, which is why the import carries its extension for Node.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { overlayOpacities, fillOpacities, opacityOf, OVERLAY_NAMES, FILL_STEP_NAMES, LINE_MAX, FILL_MAX } from './themeOverlay.ts'

const SLATE = { line: 0.1, hover: 0.32 }

test('a hover intensity stands for its square as an opacity', () => {
  assert.equal(opacityOf(0), 0)
  assert.equal(opacityOf(1), 1)
  assert.ok(Math.abs(opacityOf(0.32) - 0.1024) < 1e-9)
})

test('the overlay gives every name the app draws with', () => {
  const out = overlayOpacities(SLATE)
  assert.deepEqual(Object.keys(out).sort(), [...OVERLAY_NAMES].sort())
  for (const alpha of Object.values(out)) assert.ok(alpha >= 0 && alpha <= 1)
})

test('a quiet border has half the standard one and an emphasized one twice as much', () => {
  // 5, 10 and 20 percent in the default theme, as they were set by hand.
  assert.deepEqual(overlayOpacities(SLATE), { 'line-soft': 0.05, line: 0.1, 'line-strong': 0.2, hover: 0.102 })
  const black = overlayOpacities({ ...SLATE, line: 0.2 })
  assert.deepEqual([black['line-soft'], black.line, black['line-strong']], [0.1, 0.2, 0.4])
  assert.deepEqual(Object.values(overlayOpacities({ line: 0, hover: 0 })), [0, 0, 0, 0])
})

test('no step goes past full, and past 1 the quiet border keeps rising until it is full too', () => {
  const at = (line: number): number[] => { const o = overlayOpacities({ ...SLATE, line }); return [o['line-soft'], o.line, o['line-strong']] }
  assert.deepEqual(at(0.5), [0.25, 0.5, 1])
  assert.deepEqual(at(1), [0.5, 1, 1])
  assert.deepEqual(at(1.5), [0.75, 1, 1])
  assert.deepEqual(at(LINE_MAX), [1, 1, 1])
  assert.equal(LINE_MAX, 2)
})

test('the hover has the opacity of its own intensity, whatever the line has', () => {
  assert.equal(overlayOpacities({ line: 0.9, hover: 0.4 }).hover, 0.16)
  assert.equal(overlayOpacities({ line: 0.1, hover: 0.4 }).hover, 0.16)
  assert.equal(overlayOpacities({ ...SLATE, hover: 0 }).hover, 0)
  assert.equal(overlayOpacities({ ...SLATE, hover: 1 }).hover, 1)
})

test('the fainter and the stronger fill are half and twice the Fill surface', () => {
  // 10 percent gives the 5 and 20 percent that were set by hand.
  const out = fillOpacities(0.1)
  assert.deepEqual(Object.keys(out).sort(), [...FILL_STEP_NAMES].sort())
  assert.deepEqual(out, { 'fill-soft': 0.05, 'fill-strong': 0.2 })
  assert.deepEqual(fillOpacities(0.8), { 'fill-soft': 0.4, 'fill-strong': 1 })
  assert.deepEqual(fillOpacities(FILL_MAX), { 'fill-soft': 1, 'fill-strong': 1 })
  assert.deepEqual(fillOpacities(0), { 'fill-soft': 0, 'fill-strong': 0 })
})

test('values outside their range are refused', () => {
  assert.throws(() => overlayOpacities({ ...SLATE, line: LINE_MAX + 0.1 }))
  assert.throws(() => overlayOpacities({ ...SLATE, hover: 1.2 }))
  assert.throws(() => overlayOpacities({ ...SLATE, hover: -0.3 }))
  assert.throws(() => fillOpacities(FILL_MAX + 0.5))
})
