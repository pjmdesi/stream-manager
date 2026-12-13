// The overlay (the lines and the hover tint, each an intensity) and the steps
// of the Fill surface (APP-14). Run with `npm test` (Node's own runner).
// Excluded from the tsconfigs, which is why the import carries its extension
// for Node.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { overlayOpacities, fillOpacities, opacityOf, OVERLAY_NAMES, FILL_STEP_NAMES } from './themeOverlay.ts'

const SLATE = { line: 0.32, hover: 0.32 }

test('an intensity stands for its square as an opacity', () => {
  assert.equal(opacityOf(0), 0)
  assert.equal(opacityOf(1), 1)
  assert.ok(Math.abs(opacityOf(0.32) - 0.1024) < 1e-9)
})

test('the overlay gives every name the app draws with', () => {
  const out = overlayOpacities(SLATE)
  assert.deepEqual(Object.keys(out).sort(), [...OVERLAY_NAMES].sort())
  for (const alpha of Object.values(out)) assert.ok(alpha >= 0 && alpha <= 1)
})

test('one intensity lands on the steps that were set by hand', () => {
  // 5, 10 and 20 percent in the default theme; 12, 20 and 30 in Pure Black.
  const slate = overlayOpacities(SLATE)
  assert.ok(Math.abs(slate['line-soft'] - 0.05) <= 0.01)
  assert.ok(Math.abs(slate.line - 0.1) <= 0.01)
  assert.ok(Math.abs(slate['line-strong'] - 0.2) <= 0.01)
  const black = overlayOpacities({ ...SLATE, line: 0.45 })
  assert.ok(Math.abs(black['line-soft'] - 0.12) <= 0.01)
  assert.ok(Math.abs(black.line - 0.2) <= 0.01)
  assert.ok(Math.abs(black['line-strong'] - 0.3) <= 0.02)
})

test('a soft line is weaker than the normal one and a strong line is stronger', () => {
  for (const line of [0.1, 0.32, 0.6, 0.9]) {
    const out = overlayOpacities({ ...SLATE, line })
    assert.ok(out['line-soft'] < out.line && out.line < out['line-strong'])
  }
})

test('the hover has the opacity of its own intensity, whatever the line has', () => {
  assert.equal(overlayOpacities({ line: 0.9, hover: 0.4 }).hover, 0.16)
  assert.equal(overlayOpacities({ line: 0.1, hover: 0.4 }).hover, 0.16)
  assert.equal(overlayOpacities({ ...SLATE, hover: 0 }).hover, 0)
  assert.equal(overlayOpacities({ ...SLATE, hover: 1 }).hover, 1)
})

test('the fainter and the stronger fill follow the Fill surface', () => {
  // 10 percent gives the 5 and 20 percent that were set by hand.
  const out = fillOpacities(0.1)
  assert.deepEqual(Object.keys(out).sort(), [...FILL_STEP_NAMES].sort())
  assert.ok(Math.abs(out['fill-soft'] - 0.05) <= 0.01)
  assert.ok(Math.abs(out['fill-strong'] - 0.2) <= 0.01)
  for (const alpha of [0.03, 0.1, 0.4, 0.8]) {
    const steps = fillOpacities(alpha)
    assert.ok(steps['fill-soft'] < alpha && alpha < steps['fill-strong'])
  }
  // Nothing stays nothing, and solid stays solid.
  assert.deepEqual(fillOpacities(0), { 'fill-soft': 0, 'fill-strong': 0 })
  assert.equal(fillOpacities(1)['fill-soft'], 1)
})

test('values outside their range are refused', () => {
  assert.throws(() => overlayOpacities({ ...SLATE, line: 1.2 }))
  assert.throws(() => overlayOpacities({ ...SLATE, hover: -0.3 }))
  assert.throws(() => fillOpacities(1.5))
})
