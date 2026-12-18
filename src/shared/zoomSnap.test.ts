import { test } from 'node:test'
import assert from 'node:assert/strict'
import { snapZoom } from './zoomSnap'

const STOPS = [0.68, 1, 1.5, 2, 4]

test('a turn of the wheel that passes a stop lands on it', () => {
  assert.equal(snapZoom(0.9, 1.035, STOPS), 1)
  assert.equal(snapZoom(1.6, 1.39, STOPS), 1.5)
})

test('a turn that passes no stop lands where it was going', () => {
  assert.equal(snapZoom(1.1, 1.265, STOPS), 1.265)
  assert.equal(snapZoom(3, 2.6, STOPS), 2.6)
})

test('the stop the zoom is on does not hold it', () => {
  assert.equal(snapZoom(1, 1.15, STOPS), 1.15)
  assert.equal(snapZoom(1, 0.87, STOPS), 0.87)
  // Also when it sits a hair beside the stop.
  assert.equal(snapZoom(1.0004, 1.15, STOPS), 1.15)
})

test('with two stops in one turn, the first one passed wins', () => {
  assert.equal(snapZoom(0.6, 1.2, STOPS), 0.68)
  assert.equal(snapZoom(1.2, 0.6, STOPS), 1)
})

test('landing on a stop counts as passing it', () => {
  assert.equal(snapZoom(1.74, 2.0004, STOPS), 2)
})

test('a turn that goes nowhere stays', () => {
  assert.equal(snapZoom(4, 4, STOPS), 4)
})

test('a stop right beside the zoom is not somewhere to go', () => {
  // The whole picture fits at 74.6% and a step sits at 75%.
  const stops = [0.5, 0.75, 1, 0.746]
  assert.equal(snapZoom(0.746, 0.8355, stops), 0.8355)
  assert.equal(snapZoom(0.75, 0.6696, stops), 0.6696)
  // Coming from further away, the first of the two is still a stop.
  assert.equal(snapZoom(0.67, 0.7504, stops), 0.746)
})
