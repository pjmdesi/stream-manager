import { test } from 'node:test'
import assert from 'node:assert/strict'
import { infoFromFaces, nearestWeight, type FaceFacts } from './fontInfo'

const face = (weight: number | null, more: Partial<FaceFacts> = {}): FaceFacts => ({ weight, italic: false, fixedPitch: false, axes: [], ...more })

test('a static family has the weights of its upright styles', () => {
  // Rajdhani as installed: five styles, in the order the system gives them.
  const info = infoFromFaces([face(700), face(300), face(500), face(400), face(600)])
  assert.deepEqual(info, { weights: [300, 400, 500, 600, 700], variable: false, monospace: false, italic: false, axes: [] })
  // Italics add no weight of their own, and a weight is listed once.
  assert.deepEqual(infoFromFaces([face(400), face(700), face(700, { italic: true }), face(400, { italic: true }), face(900, { italic: true })])?.weights, [400, 700])
  // A family with italic styles only is taken as it is.
  assert.deepEqual(infoFromFaces([face(300, { italic: true }), face(600, { italic: true })])?.weights, [300, 600])
  assert.deepEqual(infoFromFaces([face(400)])?.weights, [400])
})

test('a variable font has the range of its weight axis', () => {
  // Bahnschrift: every named style is the same file, weight class 400.
  const axes = [{ tag: 'wght', min: 300, max: 700 }, { tag: 'wdth', min: 75, max: 100 }]
  const info = infoFromFaces([face(400, { axes }), face(400, { axes }), face(400, { axes })])
  assert.deepEqual(info, { weights: [300, 700], variable: true, monospace: false, italic: false, axes: ['wdth'] })
  // An axis of one value is one weight.
  assert.deepEqual(infoFromFaces([face(400, { axes: [{ tag: 'wght', min: 400, max: 400 }] })]), { weights: [400], variable: false, monospace: false, italic: false, axes: [] })
})

test('a family is monospaced when every one of its files says so', () => {
  assert.equal(infoFromFaces([face(400, { fixedPitch: true }), face(700, { fixedPitch: true })])?.monospace, true)
  assert.equal(infoFromFaces([face(400, { fixedPitch: true }), face(700)])?.monospace, false)
})

test('a family has italics when a style is italic or an axis slants it', () => {
  assert.equal(infoFromFaces([face(400), face(400, { italic: true })])?.italic, true)
  assert.equal(infoFromFaces([face(400), face(700)])?.italic, false)
  assert.equal(infoFromFaces([face(400, { axes: [{ tag: 'wght', min: 300, max: 1000 }, { tag: 'slnt', min: -15, max: 0 }] })])?.italic, true)
})

test('files that say nothing usable leave one regular weight, and no files leave nothing', () => {
  assert.deepEqual(infoFromFaces([face(null), face(0), face(4000)])?.weights, [400])
  assert.equal(infoFromFaces([]), null)
})

test('a weight snaps to what the family has', () => {
  const still = infoFromFaces([face(400), face(700), face(900)])
  assert.deepEqual([100, 400, 500, 540, 560, 800, 850, 900].map(w => nearestWeight(still, w)), [400, 400, 400, 400, 700, 700, 900, 900])
  const variable = infoFromFaces([face(400, { axes: [{ tag: 'wght', min: 300, max: 700 }] })])
  assert.deepEqual([100, 300, 450, 700, 900].map(w => nearestWeight(variable, w)), [300, 300, 450, 700, 700])
  assert.equal(nearestWeight(null, 550), 550)
})
