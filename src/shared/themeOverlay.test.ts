// The overlay: one color, two intensities and a hover offset (APP-14). Run
// with `npm test` (Node's own runner). Excluded from the tsconfigs, which is
// why the import carries its extension for Node.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { overlayColors, opacityOf, OVERLAY_NAMES } from './themeOverlay.ts'

const SLATE = { color: '#ffffff', line: 0.32, fill: 0.32, hover: 0.32 }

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

test('soft is weaker than normal and strong is stronger, for lines and fills', () => {
  for (const i of [0.1, 0.32, 0.6, 0.9]) {
    const out = overlayColors({ ...SLATE, line: i, fill: i })
    assert.ok(out['line-soft'].alpha < out.line.alpha && out.line.alpha < out['line-strong'].alpha)
    assert.ok(out['fill-soft'].alpha < out.fill.alpha && out.fill.alpha < out['fill-strong'].alpha)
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

test('a fill under the pointer is the hover tint on top of the fill', () => {
  const out = overlayColors(SLATE)
  // Same color on top of itself: the opacities add up the way layers do.
  const layered = out.hover.alpha + out.fill.alpha * (1 - out.hover.alpha)
  assert.ok(Math.abs(out['fill-hover'].alpha - layered) < 0.002)
  assert.equal(out['fill-hover'].color, '#ffffff')
  assert.ok(out['fill-hover'].alpha > out.fill.alpha)
  // A dark tint over a white fill comes out gray, and with no hover the fill is unchanged.
  const dark = overlayColors({ ...SLATE, hover: -0.5 })
  assert.notEqual(dark['fill-hover'].color, '#ffffff')
  assert.notEqual(dark['fill-hover'].color, '#000000')
  assert.deepEqual(overlayColors({ ...SLATE, hover: 0 })['fill-hover'], overlayColors({ ...SLATE, hover: 0 }).fill)
})

test('values outside their range are refused', () => {
  assert.throws(() => overlayColors({ ...SLATE, color: 'white' }))
  assert.throws(() => overlayColors({ ...SLATE, line: 1.2 }))
  assert.throws(() => overlayColors({ ...SLATE, fill: -0.1 }))
  assert.throws(() => overlayColors({ ...SLATE, hover: 2 }))
})
