// The forms of the theme file (APP-91): reading a file of an older or a
// newer format, and the fixtures that hold the app to what a saved theme is
// and draws. The rules these tests stand for are in ~style_guide.md,
// "Changing the form of the theme file". Run with `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { readThemeFile, toCurrentFormat, FORMAT_STEPS, THEME_FILE_FORMAT, NEWER_THEME_FILE, type FormatStep } from './themeFile.ts'
import { themeVariables } from './themeVariables.ts'

const slate = JSON.parse(readFileSync(new URL('../renderer/src/themes/slate.json', import.meta.url), 'utf8'))
const fixtureAt = (name: string): URL => new URL(`./themeFixtures/${name}`, import.meta.url)
const fixture = (name: string) => JSON.parse(readFileSync(fixtureAt(name), 'utf8'))
const FORMATS = Array.from({ length: THEME_FILE_FORMAT }, (_, i) => i + 1)

test('a file that names no format is read as the first form', () => {
  const result = readThemeFile(slate, { name: 'Night' })
  assert.ok(result.ok && result.file.name === 'Night')
  assert.equal(result.file.format, THEME_FILE_FORMAT)
})

test('a file of a newer format is refused, and says that an update reads it', () => {
  for (const format of [THEME_FILE_FORMAT + 1, 999, Number.MAX_SAFE_INTEGER]) {
    assert.deepEqual(readThemeFile(slate, { ...fixture(`format-${THEME_FILE_FORMAT}.json`), format }), { ok: false, error: NEWER_THEME_FILE, newer: true })
  }
})

test('a format that is not a whole number from 1 refuses the file, and not as a newer one', () => {
  for (const format of ['1', '2', 0, -1, 1.5, null, true, [1], { value: 1 }]) {
    const result = readThemeFile(slate, JSON.parse(JSON.stringify({ format })))
    assert.ok(!result.ok && !result.newer, JSON.stringify(format))
  }
})

// Steps that leave a trail, to see which ran and in which order.
const trail = (file: Record<string, unknown>): string[] => (Array.isArray(file.trail) ? file.trail as string[] : [])
const STEPS: Record<number, FormatStep> = {
  1: file => ({ ...file, trail: [...trail(file), '1 to 2'] }),
  2: file => ({ ...file, trail: [...trail(file), '2 to 3'] }),
}

test('an older file goes through every step between its format and today\'s, in order', () => {
  const from = (input: unknown) => {
    const result = toCurrentFormat(input, 3, STEPS)
    assert.ok(result.ok)
    return result.input
  }
  assert.deepEqual(from({ name: 'a' }), { name: 'a', trail: ['1 to 2', '2 to 3'] })
  assert.deepEqual(from({ name: 'a', format: 1 }).trail, ['1 to 2', '2 to 3'])
  assert.deepEqual(from({ name: 'a', format: 2 }).trail, ['2 to 3'])
  assert.deepEqual(from({ name: 'a', format: 3 }), { name: 'a', format: 3 })
  assert.deepEqual(toCurrentFormat({ format: 4 }, 3, STEPS), { ok: false, error: NEWER_THEME_FILE, newer: true })
})

test('a step that is missing, that trips over the file or that gives back no file refuses it', () => {
  const refused = (steps: Record<number, FormatStep>) => {
    const result = toCurrentFormat({ name: 'a' }, 3, steps)
    assert.ok(!result.ok && !result.newer)
  }
  refused({ 1: STEPS[1] })
  refused({ 2: STEPS[2] })
  refused({ ...STEPS, 1: () => { throw new Error('tripped') } })
  refused({ ...STEPS, 2: () => null as unknown as Record<string, unknown> })
  refused({ ...STEPS, 2: () => [] as unknown as Record<string, unknown> })
  // What every object has is no step.
  for (const input of ['null', '5', '[]', '"theme"']) assert.ok(!toCurrentFormat(JSON.parse(input), 3, STEPS).ok)
  assert.ok(!toCurrentFormat({}, 2, Object.create({ 1: STEPS[1] })).ok)
})

test('every older format has its step, and no other format has one', () => {
  assert.deepEqual(Object.keys(FORMAT_STEPS).map(Number).sort((a, b) => a - b), FORMATS.slice(0, -1))
  for (const step of Object.values(FORMAT_STEPS)) assert.equal(typeof step, 'function')
})

test('every format has a fixture: a whole saved theme, and what it draws', () => {
  for (const format of FORMATS) {
    assert.ok(existsSync(fixtureAt(`format-${format}.json`)), `format-${format}.json`)
    assert.ok(existsSync(fixtureAt(`format-${format}.variables.json`)), `format-${format}.variables.json`)
    const saved = fixture(`format-${format}.json`)
    assert.equal(saved.format, format)
  }
})

// When this fails, the form of the file has changed: a name was added or
// dropped, or a value is no longer taken as it was written.
test('a whole file of today\'s format comes back as it is', () => {
  const saved = fixture(`format-${THEME_FILE_FORMAT}.json`)
  const result = readThemeFile(slate, saved)
  assert.ok(result.ok, result.ok ? '' : result.error)
  assert.deepEqual(result.file, { ...saved, id: '' })
})

// When this fails, themes that people have saved would look different.
test('a saved theme of every format draws what it drew', () => {
  for (const format of FORMATS) {
    const result = readThemeFile(slate, fixture(`format-${format}.json`))
    assert.ok(result.ok, result.ok ? '' : result.error)
    const drawn = themeVariables(slate, result.file)
    const kept: Record<string, string> = fixture(`format-${format}.variables.json`)
    assert.ok(Object.keys(kept).length > 100)
    for (const [name, value] of Object.entries(kept)) assert.equal(drawn[name], value, `format ${format}: ${name}`)
  }
})

test('a fixture differs from the default theme in every part of the file, so the tests above see each', () => {
  const saved = fixture(`format-${THEME_FILE_FORMAT}.json`)
  for (const part of ['surfaces', 'text', 'overlay', 'colors', 'buttons', 'shapes', 'fonts', 'tags']) {
    assert.notDeepEqual(saved[part], slate[part], part)
  }
})
