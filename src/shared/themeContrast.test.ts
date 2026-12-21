// How well a theme's text reads (APP-89). Run with `npm test` (Node's own
// runner). Excluded from the tsconfigs, which is why the imports carry their
// extension for Node.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CONTRAST_TARGET, JUDGED_TEXT, contrastRatio, contrastThemeOf, themeContrast, shortRows, shadeFix, rampFix, shownRatio, fallsShort, type ContrastTheme, type ContrastRowId } from './themeContrast.ts'
import { BUTTON_KINDS } from './themeButtons.ts'
import { RAMP_STOPS, generateRamp } from './themeRamp.ts'

const read = (id: string) => JSON.parse(readFileSync(new URL(`../renderer/src/themes/${id}.json`, import.meta.url), 'utf8'))
const slate = read('slate')
const BUILT_IN = ['slate', 'light', 'black', 'cyberstream']
const themeOf = (id: string): ContrastTheme => contrastThemeOf(slate, read(id))
const worstOf = (theme: ContrastTheme, id: ContrastRowId): number => { const report = themeContrast(theme); return (id.kind === 'text' ? report.text[id.name] : report.buttons[id.name]).worst }
const withRamp = (theme: ContrastTheme, family: string, change: Record<string, string>): ContrastTheme => ({ ...theme, colors: { ...theme.colors, [family]: { ...theme.colors[family], ...change } } })
const MUTED: ContrastRowId = { kind: 'text', name: 'muted' }

test('the contrast of two colors is the guideline\'s: 21 for black on white, 1 for a color on itself', () => {
  assert.equal(Math.round(contrastRatio('#000000', '#ffffff') * 100) / 100, 21)
  assert.equal(contrastRatio('#336699', '#336699'), 1)
  assert.equal(contrastRatio('#123456', '#fedcba'), contrastRatio('#fedcba', '#123456'))
})

test('a contrast is shown cut off, so one that falls short never reads as the target', () => {
  assert.equal(shownRatio(4.49), '4.4')
  assert.equal(shownRatio(4.5), '4.5')
  assert.equal(shownRatio(3.999), '3.9')
  assert.equal(shownRatio(21), '21.0')
  assert.equal(fallsShort(4.4999), true)
  assert.equal(fallsShort(CONTRAST_TARGET), false)
})

test('every built-in theme passes: its text that is read, and the label of every button', () => {
  for (const id of BUILT_IN) {
    const report = themeContrast(themeOf(id))
    assert.deepEqual(shortRows(report), [], `${id} has text that falls short`)
    for (const name of JUDGED_TEXT) assert.ok(report.text[name].on.length > 10, `${id} ${name} is read on every pile`)
    for (const kind of BUTTON_KINDS) assert.ok(report.buttons[kind].worst >= CONTRAST_TARGET)
  }
})

test('the readings are the ones measured in the app (2026-12-20)', () => {
  const near = (got: number, want: number): void => assert.ok(Math.abs(got - want) < 0.02, `${got} is not ${want}`)
  const on = (id: string, name: string, stack: string): number => themeContrast(themeOf(id)).text[name].on.find(o => o.stack.join('>') === stack)!.ratio
  // Slate's Primary button is Solid: a white label on its fill.
  near(themeContrast(themeOf('slate')).buttons.primary.worst, 7.34)
  near(themeContrast(themeOf('light')).buttons.primary.worst, 7.71)
  // A Glass button is read on what it sits on.
  near(themeContrast(themeOf('slate')).buttons.secondary.on.find(o => o.stack.join('>') === 'page')!.ratio, 10.24)
  near(on('black', 'muted', 'page'), 8.27)
  // The file cards, a faint Fill on a Well in the sidebar: where Light's
  // muted text fell short with the ramp it had.
  near(worstOf(withRamp(themeOf('light'), 'text', { mid: '#5d6d84' }), MUTED), 4.38)
  assert.equal(themeContrast(withRamp(themeOf('light'), 'text', { mid: '#5d6d84' })).text.muted.on[0].stack.at(-1), 'fill-soft')
})

test('muted text is not judged on a full Fill, where nothing puts it', () => {
  const report = themeContrast(themeOf('slate'))
  assert.ok(report.text.muted.on.every(o => o.stack[o.stack.length - 1] !== 'fill'))
  assert.ok(report.text.secondary.on.some(o => o.stack[o.stack.length - 1] === 'fill'))
})

test('Slate as it was: muted text falls short, and both ways to mend it pass', () => {
  const before = withRamp(themeOf('slate'), 'text', { to: '#010101' })
  assert.deepEqual(shortRows(themeContrast(before)), [MUTED])
  // The next shade that passes is the lighter neighbor.
  assert.equal(shadeFix(before, MUTED), '500')
  // The ramp: its dark end gets lighter, just far enough.
  const fix = rampFix(before, MUTED)
  assert.ok(fix)
  assert.deepEqual({ family: fix.family, handle: fix.handle, lighter: fix.lighter }, { family: 'text', handle: 'to', lighter: true })
  const after = worstOf(withRamp(before, 'text', { [fix.handle]: fix.hex }), MUTED)
  assert.ok(after >= CONTRAST_TARGET && after < CONTRAST_TARGET + 0.06, `passes by a little: ${after}`)
})

test('Light as it was: muted text is the ramp\'s middle color, which gets darker', () => {
  const before = withRamp(themeOf('light'), 'text', { mid: '#64748b' })
  assert.deepEqual(shortRows(themeContrast(before)), [MUTED])
  const fix = rampFix(before, MUTED)
  assert.ok(fix)
  assert.deepEqual({ handle: fix.handle, lighter: fix.lighter }, { handle: 'mid', lighter: false })
  const after = worstOf(withRamp(before, 'text', { mid: fix.hex }), MUTED)
  assert.ok(after >= CONTRAST_TARGET && after < CONTRAST_TARGET + 0.06, `passes by a little: ${after}`)
  // In a ramp from dark to light the shade that passes is the darker one.
  assert.equal(shadeFix(before, MUTED), '400')
})

test('a mended ramp never lets another text or button fall short', () => {
  for (const id of BUILT_IN) {
    for (const name of JUDGED_TEXT) {
      const theme = themeOf(id)
      const pick = theme.text[name]
      // Pull the text's own shade toward the page: its ramp's nearer end
      // becomes the page color.
      const page = theme.surfaces.page
      const pageHex = generateRamp(theme.colors[page.ramp])[page.shade]
      const end = RAMP_STOPS.indexOf(pick.shade as (typeof RAMP_STOPS)[number]) <= 5 ? 'from' : 'to'
      const broken = withRamp(theme, pick.ramp, { [end]: pageHex })
      const before = themeContrast(broken)
      const id2: ContrastRowId = { kind: 'text', name }
      if (!fallsShort(before.text[name].worst)) continue
      const fix = rampFix(broken, id2)
      if (!fix) continue
      const after = themeContrast(withRamp(broken, fix.family, { [fix.handle]: fix.hex }))
      assert.ok(!fallsShort(after.text[name].worst), `${id} ${name} passes once mended`)
      for (const other of JUDGED_TEXT) if (!fallsShort(before.text[other].worst)) assert.ok(!fallsShort(after.text[other].worst), `${id}: mending ${name} let ${other} fall short`)
      for (const kind of BUTTON_KINDS) if (!fallsShort(before.buttons[kind].worst)) assert.ok(!fallsShort(after.buttons[kind].worst), `${id}: mending ${name} let the ${kind} button fall short`)
    }
  }
})

test('a button in any shade: where its label falls short, the shade offered passes', () => {
  for (const id of BUILT_IN) {
    for (const kind of BUTTON_KINDS) {
      for (const look of ['solid', 'glass'] as const) {
        for (const shade of RAMP_STOPS) {
          const base = themeOf(id)
          const theme: ContrastTheme = { ...base, buttons: { ...base.buttons, [kind]: { ...base.buttons[kind], look, shade } } }
          const row: ContrastRowId = { kind: 'button', name: kind }
          if (!fallsShort(worstOf(theme, row))) continue
          const to = shadeFix(theme, row)
          if (to === null) continue
          assert.ok(!fallsShort(worstOf({ ...theme, buttons: { ...theme.buttons, [kind]: { ...theme.buttons[kind], shade: to } } }, row)), `${id} ${look} ${kind} ${shade} -> ${to}`)
        }
      }
    }
  }
})

test('text in the page\'s own color has no shade that passes', () => {
  const theme = themeOf('slate')
  const page = '#0a0f1a'
  const flat = withRamp(theme, 'text', { from: page, mid: page, to: page })
  assert.equal(shadeFix(flat, MUTED), null)
})
