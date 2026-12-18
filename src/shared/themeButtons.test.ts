// The look of each kind of button (APP-14). Run with `npm test` (Node's own
// runner). Excluded from the tsconfigs, which is why the imports carry
// their extension for Node.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buttonShades, buttonVariables, buttonKindRule, BUTTON_SHADES, BUTTON_PARTS, type ButtonSetting } from './themeButtons.ts'
import { RAMP_STOPS } from './themeRamp.ts'

const glass = (shade: string, opacity = 0.3): ButtonSetting => ({ look: 'glass', ramp: 'danger', shade, opacity })

test('a button picks from the same eleven shades a ramp has', () => {
  assert.deepEqual([...BUTTON_SHADES], [...RAMP_STOPS])
})

test('the Danger button of 2026-12: fill 900 at 30%, outline 800 at 50%, text 400', () => {
  assert.deepEqual(buttonVariables('danger', glass('900')), {
    '--btn-danger-fill': 'var(--c-danger-900)',
    '--btn-danger-a': '0.3',
    '--btn-danger-line': 'var(--c-danger-800)',
    '--btn-danger-line-a': '0.5',
    '--btn-danger-ink-light': 'var(--c-danger-400)',
    '--btn-danger-ink-dark': 'var(--c-danger-950)',
    '--btn-danger-shadow': 'var(--c-danger-950)',
    '--btn-danger-shadow-a': '0',
    '--btn-danger-glass-a': '0.3',
    '--btn-danger-glass-line-a': '0.5',
    '--btn-danger-glass-ink-light': 'var(--c-danger-400)',
    '--btn-danger-glass-ink-dark': 'var(--c-danger-950)',
  })
})

test('a Solid button has a full fill, no outline, a shadow, and leaves its text to the stylesheet', () => {
  assert.deepEqual(buttonVariables('primary', { look: 'solid', ramp: 'accent', shade: '800', opacity: 0.3 }), {
    '--btn-primary-fill': 'var(--c-accent-800)',
    '--btn-primary-a': '1',
    '--btn-primary-line': 'var(--c-accent-700)',
    '--btn-primary-line-a': '0',
    '--btn-primary-ink-light': 'initial',
    '--btn-primary-ink-dark': 'initial',
    '--btn-primary-shadow': 'var(--c-accent-900)',
    '--btn-primary-shadow-a': '0.3',
    // What it is drawn with where it has to be Glass (on a picture).
    '--btn-primary-glass-a': '0.3',
    '--btn-primary-glass-line-a': '0.5',
    '--btn-primary-glass-ink-light': 'var(--c-accent-300)',
    '--btn-primary-glass-ink-dark': 'var(--c-accent-950)',
  })
})

test('the outline of a Glass button is never the shade of its fill', () => {
  for (const shade of BUTTON_SHADES) {
    const shades = buttonShades(glass(shade))
    assert.notEqual(shades.line, shades.fill, `shade ${shade}`)
  }
})

test('the outline is the next lighter shade, and the next darker one for the three lightest', () => {
  assert.equal(buttonShades(glass('50')).line, '100')
  assert.equal(buttonShades(glass('100')).line, '200')
  assert.equal(buttonShades(glass('200')).line, '300')
  assert.equal(buttonShades(glass('300')).line, '200')
  assert.equal(buttonShades(glass('600')).line, '500')
  assert.equal(buttonShades(glass('950')).line, '900')
})

test('the outline is stronger than the fill and stops at full strength', () => {
  assert.equal(buttonVariables('danger', glass('900', 0))['--btn-danger-line-a'], '0.2')
  assert.equal(buttonVariables('danger', glass('900', 0.9))['--btn-danger-line-a'], '1')
  assert.equal(buttonVariables('danger', glass('900', 1))['--btn-danger-line-a'], '1')
})

test('the two text shades sit five shades from the fill and stop at the ends of the ramp', () => {
  assert.deepEqual([buttonShades(glass('600')).inkLight, buttonShades(glass('600')).inkDark], ['100', '950'])
  assert.deepEqual([buttonShades(glass('300')).inkLight, buttonShades(glass('300')).inkDark], ['50', '800'])
  assert.deepEqual([buttonShades(glass('50')).inkLight, buttonShades(glass('50')).inkDark], ['50', '500'])
})

test('a shade, a look or an opacity that does not exist is refused', () => {
  assert.throws(() => buttonVariables('danger', glass('550')), /shade/)
  assert.throws(() => buttonVariables('danger', { ...glass('900'), look: 'flat' as never }), /look/)
  assert.throws(() => buttonVariables('danger', glass('900', 1.2)), /opacity/)
})

test('the class of a kind hands every part to the button', () => {
  const rule = buttonKindRule('secondary')
  assert.deepEqual(Object.keys(rule), BUTTON_PARTS.map(part => `--btn-${part}`))
  assert.equal(rule['--btn-fill'], 'var(--btn-secondary-fill)')
  assert.equal(rule['--btn-ink-light'], 'var(--btn-secondary-ink-light)')
})

test('in a ramp that runs from dark to light, lighter and darker keep their meaning', () => {
  const setting: ButtonSetting = { look: 'glass', ramp: 'danger', shade: '700', opacity: 0.3 }
  // Shade 700 is the fourth lightest there (950 is the lightest).
  const shades = buttonShades(setting, true)
  assert.equal(shades.fill, '700')
  assert.equal(shades.line, '800')     // the next lighter shade
  assert.equal(shades.shadow, '600')   // the next darker shade
  assert.equal(shades.inkDark, '200')  // five shades darker: the text on a light fill
  assert.equal(shades.inkLight, '950') // lighter, as far as the ramp goes
  // The same shade the usual way round.
  assert.equal(buttonShades(setting).inkDark, '950')
  assert.equal(buttonShades(setting).inkLight, '200')
  assert.equal(buttonVariables('danger', setting, true)['--btn-danger-ink-dark'], 'var(--c-danger-200)')
})
