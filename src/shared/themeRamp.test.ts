// Color ramps built from three colors (APP-14). Run with `npm test` (Node's
// own runner). Excluded from the tsconfigs, which is why the import carries
// its extension for Node.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateRamp, isRampHandles, runsDarkToLight, tagRamp, RAMP_STOPS } from './themeRamp.ts'

const RED = { from: '#fef2f2', mid: '#ef4444', to: '#450a0a' }

// Perceived lightness, 0 to 1, enough to tell lighter from darker.
const lightness = (hex: string): number => {
  const n = parseInt(hex.slice(1), 16)
  const lin = (c: number): number => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
}

test('a ramp has the eleven shades, each a six-digit hex value', () => {
  const ramp = generateRamp(RED)
  assert.deepEqual(Object.keys(ramp), [...RAMP_STOPS])
  for (const hex of Object.values(ramp)) assert.match(hex, /^#[0-9a-f]{6}$/)
})

test('the three chosen colors are shades 50, 500 and 950, exactly as given', () => {
  const ramp = generateRamp({ from: '#FEF2F2', mid: '#EF4444', to: '#450A0A' })
  assert.equal(ramp['50'], '#fef2f2')
  assert.equal(ramp['500'], '#ef4444')
  assert.equal(ramp['950'], '#450a0a')
})

test('every shade is darker than the one before it', () => {
  const shades = Object.values(generateRamp(RED)).map(lightness)
  for (let i = 1; i < shades.length; i++) assert.ok(shades[i] < shades[i - 1], `shade ${RAMP_STOPS[i]} is not darker than ${RAMP_STOPS[i - 1]}`)
})

test('the same three colors always give the same ramp', () => {
  assert.deepEqual(generateRamp(RED), generateRamp({ ...RED }))
})

test('a ramp from white through a color to black stays in that color', () => {
  const ramp = generateRamp({ from: '#ffffff', mid: '#3b82f6', to: '#000000' })
  // blue stays the strongest channel in every shade that has a color at all
  for (const stop of ['100', '300', '500', '700', '900']) {
    const n = parseInt(ramp[stop].slice(1), 16)
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255
    assert.ok(b >= r && b >= g, `shade ${stop} (${ramp[stop]}) left the blue of its middle color`)
  }
})

test('a value that is not a six-digit hex color is refused', () => {
  assert.throws(() => generateRamp({ from: '#fff', mid: '#ef4444', to: '#450a0a' }))
  assert.throws(() => generateRamp({ from: 'red', mid: '#ef4444', to: '#450a0a' }))
})

test('three colors are told apart from a list of shades', () => {
  assert.equal(isRampHandles(RED), true)
  assert.equal(isRampHandles({ '50': '#fef2f2', '500': '#ef4444' }), false)
  assert.equal(isRampHandles('#ffffff'), false)
  assert.equal(isRampHandles({ from: '#fef2f2', mid: '#ef4444' }), false)
})

test('a tag color is shade 500 of its ramp, and the ramp runs from light to dark', () => {
  const ramp = tagRamp('#3B82F6')
  assert.deepEqual(Object.keys(ramp), [...RAMP_STOPS])
  assert.equal(ramp['500'], '#3b82f6')
  const stops = [...RAMP_STOPS]
  for (let i = 1; i < stops.length; i++) assert.ok(lightness(ramp[stops[i]]) < lightness(ramp[stops[i - 1]]), `${stops[i]} is not darker than ${stops[i - 1]}`)
})

test('a tag ramp stays close to the hand-made ramp of the same color', () => {
  // Red as the tag palette had it until 2026-12-12, at the shades a tag chip draws with.
  const was = generateRamp(RED)
  const now = tagRamp(RED.mid)
  const channels = (hex: string): number[] => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
  for (const shade of ['300', '400', '600', '900']) {
    const gap = Math.max(...channels(was[shade]).map((v, i) => Math.abs(v - channels(now[shade])[i])))
    assert.ok(gap <= 12, `red ${shade} moved by ${gap} of 255`)
  }
})

test('white and black tag colors give whole ramps that never get lighter on the way down', () => {
  // Shades that share a lightness may differ by one step of rounding.
  const ROUNDING = 0.001
  for (const color of ['#ffffff', '#f3f4f6', '#030712', '#000000']) {
    const ramp = tagRamp(color)
    for (const hex of Object.values(ramp)) assert.match(hex, /^#[0-9a-f]{6}$/)
    const stops = [...RAMP_STOPS]
    for (let i = 1; i < stops.length; i++) assert.ok(lightness(ramp[stops[i]]) <= lightness(ramp[stops[i - 1]]) + ROUNDING, `${color}: ${stops[i]} is lighter than ${stops[i - 1]}`)
  }
})

test('a tag color that is not a hex value is refused', () => {
  assert.throws(() => tagRamp('red'))
})

test('a ramp can run from dark to light, which is how a light theme writes its ramps', () => {
  assert.equal(runsDarkToLight(RED), false)
  assert.equal(runsDarkToLight({ from: RED.to, mid: RED.mid, to: RED.from }), true)
})

test('a tag color turns around with the theme, and keeps its middle shade', () => {
  const dark = tagRamp('#ef4444'), light = tagRamp('#ef4444', true)
  assert.equal(light['500'], dark['500'])
  assert.equal(light['50'], dark['950'])
  assert.equal(light['950'], dark['50'])
})
