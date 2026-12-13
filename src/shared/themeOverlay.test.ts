// The overlay (one color, a line intensity and a hover offset) and the steps
// of the Fill surface (APP-14). Run with `npm test` (Node's own runner).
// Excluded from the tsconfigs, which is why the import carries its extension
// for Node.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { overlayColors, fillSteps, opacityOf, OVERLAY_NAMES, FILL_STEP_NAMES } from './themeOverlay.ts'

const SLATE = { color: '#ffffff', line: 0.32, hover: 0.32 }

test('an intensity stands for its square as an opacity', () => {
  assert.equal(opacityOf(0), 0)
  assert.equal(opacityOf(1), 1)
  assert.ok(Math.abs(opacityOf(0.32) - 0.1024) < 1e-9)
  assert.equal(opacityOf(-0.5), 0.25)
})

test('the overlay gives every name the app draws with', () => {
  const out = overlayColors(SLATE)
  assert.deepEqual(Object.keys(out).sort(), [...OVERLAY_NAMES].sort())
  for (const { color, alpha } of Object.values(out)) {
    assert.match(color, /^#[0-9a-f]{6}$/)
    assert.ok(alpha >= 0 && alpha <= 1)
  }
})

test('one intensity lands on the steps that were set by hand', () => {
  // 5, 10 and 20 percent in the default theme; 12, 20 and 30 in Pure Black.
  const slate = overlayColors(SLATE)
  assert.ok(Math.abs(slate['line-soft'].alpha - 0.05) <= 0.01)
  assert.ok(Math.abs(slate.line.alpha - 0.1) <= 0.01)
  assert.ok(Math.abs(slate['line-strong'].alpha - 0.2) <= 0.01)
  const black = overlayColors({ ...SLATE, line: 0.45 })
  assert.ok(Math.abs(black['line-soft'].alpha - 0.12) <= 0.01)
  assert.ok(Math.abs(black.line.alpha - 0.2) <= 0.01)
  assert.ok(Math.abs(black['line-strong'].alpha - 0.3) <= 0.02)
})

test('a soft line is weaker than the normal one and a strong line is stronger', () => {
  for (const i of [0.1, 0.32, 0.6, 0.9]) {
    const out = overlayColors({ ...SLATE, line: i })
    assert.ok(out['line-soft'].alpha < out.line.alpha && out.line.alpha < out['line-strong'].alpha)
  }
})

test('a hover above zero lightens and one below zero darkens, by the same amount', () => {
  const up = overlayColors({ ...SLATE, hover: 0.4 })
  const down = overlayColors({ ...SLATE, hover: -0.4 })
  assert.equal(up.hover.color, '#ffffff')
  assert.equal(down.hover.color, '#000000')
  assert.equal(up.hover.alpha, down.hover.alpha)
  assert.equal(overlayColors({ ...SLATE, hover: 0 }).hover.alpha, 0)
})

test('the fainter and the stronger fill follow the Fill surface', () => {
  // White at 10 percent gives the 5 and 20 percent that were set by hand.
  const out = fillSteps({ color: '#FFFFFF', alpha: 0.1 })
  assert.deepEqual(Object.keys(out).sort(), [...FILL_STEP_NAMES].sort())
  assert.equal(out['fill-soft'].color, '#ffffff')
  assert.ok(Math.abs(out['fill-soft'].alpha - 0.05) <= 0.01)
  assert.ok(Math.abs(out['fill-strong'].alpha - 0.2) <= 0.01)
  for (const alpha of [0.03, 0.1, 0.4, 0.8]) {
    const steps = fillSteps({ color: '#336699', alpha })
    assert.equal(steps['fill-soft'].color, '#336699')
    assert.ok(steps['fill-soft'].alpha < alpha && alpha < steps['fill-strong'].alpha)
  }
  // Nothing stays nothing, and solid stays solid.
  assert.deepEqual(fillSteps({ color: '#ffffff', alpha: 0 }), { 'fill-soft': { color: '#ffffff', alpha: 0 }, 'fill-strong': { color: '#ffffff', alpha: 0 } })
  assert.equal(fillSteps({ color: '#ffffff', alpha: 1 })['fill-soft'].alpha, 1)
})

test('values outside their range are refused', () => {
  assert.throws(() => overlayColors({ ...SLATE, color: 'white' }))
  assert.throws(() => overlayColors({ ...SLATE, line: 1.2 }))
  assert.throws(() => overlayColors({ ...SLATE, hover: 2 }))
  assert.throws(() => fillSteps({ color: 'white', alpha: 0.1 }))
  assert.throws(() => fillSteps({ color: '#ffffff', alpha: 1.5 }))
})
