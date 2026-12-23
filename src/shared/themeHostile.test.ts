// A theme file from somewhere else, made to do harm (APP-14, 2026-12-18).
//
// A theme of the user's own can be imported from any JSON file. These are
// the files someone might hand over to get more than colors onto the page:
// a value that closes the rule and opens another, an address to fetch, a
// name that is markup, a key that reaches for the prototype of every object.
// Each is read the way the app reads it (as text, through JSON.parse) and
// has to end one of two ways: refused, or as a rule that holds nothing but
// the default theme's variables with values of the kinds a variable holds.
// Run with `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { completeThemeFile, readThemeFile, THEME_NAME_MAX, THEME_FILE_FORMAT } from './themeFile.ts'
import { themeVariables, themeRule } from './themeVariables.ts'

const slate = JSON.parse(readFileSync(new URL('../renderer/src/themes/slate.json', import.meta.url), 'utf8'))
const KNOWN = new Set(Object.keys(themeVariables(slate, slate)))

// One declaration of a theme's rule: a variable and a value that is three
// color channels, a pointer at another variable, a number, a length in
// pixels, or one of a few words.
// Two values are in quotes. A font's name: letters, digits, spaces and
// . _ -, with the name of its font rule before it. And the axes of a font:
// tags of four letters or digits, each with a number.
const NAME = '"[\\p{L}\\p{N}](?:[\\p{L}\\p{N} ._-]{0,62}[\\p{L}\\p{N}])?"'
const FONT = `(?:"sm-var ${NAME.slice(1)}, )?${NAME}`
const AXIS = '"[A-Za-z0-9]{4}" -?\\d+(?:\\.\\d+)?'
const AXES = `${AXIS}(?:, ${AXIS})*`
const DECLARATION = new RegExp(`^(--[a-z0-9-]+):(\\d{1,3} \\d{1,3} \\d{1,3}|var\\(--[a-z0-9-]+\\)|\\d+(\\.\\d+)?(e-?\\d+)?|-?\\d+(\\.\\d+)?px|round|squircle|bevel|scoop|notch|light|dark|initial|none|normal|${FONT}|${AXES})$`, 'u')

/** What became of a file: refused, or a rule that was checked to be
 *  harmless. Throws when it is neither. */
function fate(text: string): 'refused' | 'harmless' {
  let parsed: unknown
  try { parsed = JSON.parse(text) } catch { return 'refused' }
  const made = readThemeFile(slate, parsed)
  if (!made.ok) return 'refused'
  assert.equal(made.file.id, '', 'the id is never taken from the file')
  assert.equal(made.file.format, THEME_FILE_FORMAT, 'the format is the app\'s own')
  assert.equal(typeof made.file.name, 'string')
  assert.ok(made.file.name.length <= THEME_NAME_MAX)
  const rule = themeRule(slate, 'custom-hostile', made.file)
  const open = ':root[data-theme="custom-hostile"]{'
  assert.ok(rule.startsWith(open) && rule.endsWith('}'), 'one rule under the theme\'s id')
  const body = rule.slice(open.length, -1)
  // A font's name and its axes are checked as a whole below; outside of those, no quote at all.
  assert.ok(!/[{}@\\<>"']/.test(body.replace(new RegExp(`:(?:${FONT}|${AXES});`, 'gu'), ':;')), 'nothing that could close the rule, open another, or start markup')
  for (const declaration of body.split(';').filter(Boolean)) {
    const match = DECLARATION.exec(declaration)
    assert.ok(match, `not a plain declaration: ${declaration.slice(0, 80)}`)
    assert.ok(KNOWN.has(match[1]), `not a variable of the default theme: ${match[1]}`)
  }
  return 'harmless'
}

const untouched = (): void => {
  const probe: Record<string, unknown> = {}
  assert.equal(probe.polluted, undefined, 'the prototype of every object was changed')
  assert.equal(Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted'), false)
}

// Strings that try to end a value and go on as CSS, markup or an address.
const BREAKOUTS = [
  '#ffffff;} body{display:none} :root{--x:',
  '#ffffff}',
  '#ffffff /*',
  '#ffffff\n} * { color: red',
  'url(https://example.com/a.png)',
  'var(--c-page); background: url(https://example.com/a.png)',
  'expression(alert(1))',
  '</style><script>window.__pwned=1</script>',
  'javascript:alert(1)',
  '#fff',
  '#12345g',
  '#1234567',
  ' #ffffff',
  '#ffffff ',
  '\uff03ffffff',
  'red',
  'rgb(0 0 0)',
  '0 0 0',
  'initial',
]

test('a color that is anything but six hex digits refuses the file, wherever a color goes', () => {
  for (const value of BREAKOUTS) {
    const v = JSON.stringify(value)
    assert.equal(fate(`{"colors":{"accent":{"mid":${v}}}}`), 'refused', `a ramp color: ${value}`)
    assert.equal(fate(`{"tags":{"red":${v}}}`), 'refused', `a tag color: ${value}`)
    assert.equal(fate(`{"surfaces":{"texture-ink":${v}}}`), 'refused', `the texture ink: ${value}`)
    assert.equal(fate(`{"surfaces":{"texture-ink":{"color":${v}}}}`), 'refused', `the texture ink's color: ${value}`)
  }
  untouched()
})

test('a name where one of a fixed list belongs refuses the file', () => {
  for (const value of [...BREAKOUTS, '__proto__', 'constructor', 'toString', 'hasOwnProperty', 'surface ', 'Surface', '']) {
    const v = JSON.stringify(value)
    assert.equal(fate(`{"surfaces":{"page":{"ramp":${v},"shade":"900"}}}`), 'refused', `a surface's ramp: ${value}`)
    assert.equal(fate(`{"surfaces":{"page":{"ramp":"surface","shade":${v}}}}`), 'refused', `a surface's shade: ${value}`)
    assert.equal(fate(`{"text":{"primary":{"ramp":${v}}}}`), 'refused', `a text's ramp: ${value}`)
    assert.equal(fate(`{"overlay":{"line":{"shade":${v}}}}`), 'refused', `the line's shade: ${value}`)
    assert.equal(fate(`{"buttons":{"primary":{"look":${v}}}}`), 'refused', `a button's look: ${value}`)
    assert.equal(fate(`{"buttons":{"primary":{"ramp":${v}}}}`), 'refused', `a button's ramp: ${value}`)
    assert.equal(fate(`{"shapes":{"button":{"shape":${v}}}}`), 'refused', `a corner shape: ${value}`)
    assert.equal(fate(`{"shapes":{"button":{"corners":[{"shape":${v}},{},{},{}]}}}`), 'refused', `one corner's shape: ${value}`)
    assert.equal(fate(`{"shapes":{"checkbox":{"mark":${v}}}}`), 'refused', `the check mark: ${value}`)
    assert.equal(fate(`{"overlay":{"grid":{"pattern":${v}}}}`), 'refused', `the grid's pattern: ${value}`)
  }
  untouched()
})

test('a number that is no number, or out of range, refuses the file', () => {
  // 1e999 is how JSON writes a number too large to hold: it reads as Infinity.
  for (const v of ['"0.2;} body{display:none"', '"0.2"', '1e999', '-1e999', '-0.1', '7', '[0.2]', '{"valueOf":1}', 'true', 'null']) {
    assert.equal(fate(`{"surfaces":{"fill":{"alpha":${v}}}}`), 'refused', `a surface's opacity: ${v}`)
    assert.equal(fate(`{"overlay":{"hover":{"opacity":${v}}}}`), 'refused', `the hover's opacity: ${v}`)
    assert.equal(fate(`{"buttons":{"primary":{"opacity":${v}}}}`), 'refused', `a button's opacity: ${v}`)
    assert.equal(fate(`{"shapes":{"button":{"radius":${v}}}}`), v === '7' ? 'harmless' : 'refused', `a radius: ${v}`)
    assert.equal(fate(`{"shapes":{"button":{"border":[1,1,1,${v}]}}}`), 'refused', `one side of a border: ${v}`)
    assert.equal(fate(`{"overlay":{"grid":{"spacing":${v}}}}`), 'refused', `the grid's spacing: ${v}`)
    assert.equal(fate(`{"overlay":{"grid":{"thickness":${v}}}}`), v === '7' ? 'harmless' : 'refused', `the grid's thickness: ${v}`)
    assert.equal(fate(`{"overlay":{"grid":{"opacity":${v}}}}`), 'refused', `the grid's opacity: ${v}`)
  }
  // The grid has no color of its own: a ramp, a shade or a color for it are
  // names the file does not have, left out whatever they hold.
  assert.equal(fate('{"overlay":{"grid":{"ramp":"surface;} body{display:none","shade":"50;}","color":"red;} body{display:none"}}}'), 'harmless')
  for (const v of ['"8px"', '"8px;}"', '1e999', '-3', '9999', '[8]']) assert.equal(fate(`{"shapes":{"button":{"radius":${v}}}}`), 'refused', `a radius: ${v}`)
  for (const v of ['"2px"', '99', '-1', '[1,2]', '[1,2,3,4,5]', '{"length":4}']) assert.equal(fate(`{"shapes":{"button":{"border":${v}}}}`), 'refused', `a border: ${v}`)
  for (const v of ['{"length":4}', '[1,2,3,4]', '[{},{},{}]', '"round"']) assert.equal(fate(`{"shapes":{"button":{"corners":${v}}}}`), 'refused', `corners: ${v}`)
})

test('a key that reaches for the prototype of every object changes nothing', () => {
  const reach = '{"polluted":true,"page":{"ramp":"accent","shade":"50"},"mid":"#ff0000","primary":{"look":"glass"}}'
  for (const key of ['__proto__', 'constructor', 'prototype']) {
    for (const text of [
      `{"${key}":${reach}}`,
      `{"${key}":{"prototype":${reach}}}`,
      `{"surfaces":{"${key}":${reach}},"colors":{"${key}":${reach}},"buttons":{"${key}":${reach}},"shapes":{"${key}":${reach}},"tags":{"${key}":"#ff0000"},"text":{"${key}":${reach}},"overlay":{"${key}":${reach}}}`,
      `{"surfaces":{"page":{"${key}":${reach}}},"colors":{"accent":{"${key}":${reach}}},"buttons":{"primary":{"${key}":${reach}}},"shapes":{"button":{"${key}":${reach},"corners":[{"${key}":${reach}},{},{},{}]}}}`,
    ]) {
      assert.equal(fate(text), 'harmless')
      untouched()
      // Nothing of it reached the theme either: it draws as the default theme does.
      const made = completeThemeFile(slate, JSON.parse(text))
      assert.ok(made.ok)
      assert.deepEqual(themeVariables(slate, made.file), themeVariables(slate, slate))
    }
  }
})

test('a font is a plain name, and anything else refuses the file', () => {
  for (const name of ['Rajdhani', 'JetBrains Mono', 'Source Sans 3', 'M PLUS 1p', 'Noto Sans JP', 'Yu Gothic UI', '游ゴシック', 'A']) {
    const made = completeThemeFile(slate, JSON.parse(JSON.stringify({ fonts: { body: name } })))
    assert.ok(made.ok, name)
    assert.equal(themeVariables(slate, made.file)['--font-body'], `"sm-var ${name}", "${name}"`)
    assert.equal(fate(JSON.stringify({ fonts: { body: name, heading: name, data: name, input: name } })), 'harmless')
  }
  for (const name of [...BREAKOUTS, 'Rajdhani"; } body { display: none } :root { --x: "', "Rajdhani', serif; color: red", 'Raj\\dhani', 'Rajdhani;', '"Rajdhani"', ' Rajdhani', 'Rajdhani ', 'a,b', 'x'.repeat(65), '']) {
    if (/^[\p{L}\p{N}](?:[\p{L}\p{N} ._-]{0,62}[\p{L}\p{N}])?$/u.test(name)) continue // a plain word among the break-outs is a font's name
    assert.equal(fate(JSON.stringify({ fonts: { heading: name } })), 'refused', `a font: ${name}`)
  }
  for (const v of ['5', 'null', '["Rajdhani"]', 'true', '{"family":5}', '{"family":"a;b"}', '{"size":"110"}', '{"size":79}', '{"size":131}', '{"size":100.5}', '{"size":1e999}', '{"family":"Rajdhani","size":"calc(1)"}']) assert.equal(fate(`{"fonts":{"data":${v}}}`), 'refused', `a font: ${v}`)
  // A size comes out as a plain number for `font-size-adjust`, and the app's own font at 100 as `none`.
  const sized = completeThemeFile(slate, JSON.parse('{"fonts":{"body":{"family":"Rajdhani","size":115},"data":{"size":90},"input":{"family":"Rajdhani"},"heading":"Rajdhani"}}'))
  assert.ok(sized.ok)
  const sizedVars = themeVariables(slate, sized.file)
  assert.deepEqual([sizedVars['--font-body'], sizedVars['--font-body-adjust']], ['"sm-var Rajdhani", "Rajdhani"', '0.6118'])
  assert.deepEqual([sizedVars['--font-data'], sizedVars['--font-data-adjust']], ['"Recursive"', '0.4788'])
  assert.deepEqual([sizedVars['--font-input-adjust'], sizedVars['--font-heading-adjust']], ['0.532', '0.532'])
  assert.equal(themeVariables(slate, slate)['--font-body-adjust'], 'none')
  // A weight and a spacing come out as a whole number and a length in pixels, and nothing else gets in.
  const heavy = completeThemeFile(slate, JSON.parse('{"fonts":{"body":{"weight":500,"spacing":0.25},"tag":{"size":120,"spacing":-0.5},"heading":{"spacing":0.333}}}'))
  assert.ok(heavy.ok)
  const heavyVars = themeVariables(slate, heavy.file)
  assert.deepEqual([heavyVars['--font-body-weight'], heavyVars['--font-body-spacing']], ['500', '0.25px'])
  assert.deepEqual([heavyVars['--font-tag-adjust'], heavyVars['--font-tag-weight'], heavyVars['--font-tag-spacing']], ['0.6384', '400', '-0.5px'])
  assert.equal(heavyVars['--font-heading-spacing'], '0.33px')
  assert.equal(fate('{"fonts":{"body":{"weight":500,"spacing":-0.25},"tag":{"size":120,"spacing":3}}}'), 'harmless')
  for (const v of ['{"weight":"bold"}', '{"weight":99}', '{"weight":901}', '{"weight":450.5}', '{"weight":"400; color: red"}', '{"spacing":"1px"}', '{"spacing":-0.51}', '{"spacing":3.01}', '{"spacing":null}', '{"spacing":"calc(1px)"}', '{"spacing":1e999}']) assert.equal(fate(`{"fonts":{"tag":${v}}}`), 'refused', `a font: ${v}`)
  // The other axes of a font come out as a list of tags and numbers. The app's
  // own font keeps what the app sets for it, data keeps its even-width form,
  // and where data stands every kind takes that form.
  const plain = themeVariables(slate, slate)
  assert.deepEqual([plain['--font-body-variation'], plain['--font-body-variation-mono']], ['"MONO" 0, "CASL" 0, "CRSV" 0.5', '"MONO" 1, "CASL" 0, "CRSV" 0.5'])
  assert.deepEqual([plain['--font-data-variation'], plain['--font-data-variation-mono']], ['"MONO" 1, "CASL" 0, "CRSV" 0.5', '"MONO" 1, "CASL" 0, "CRSV" 0.5'])
  const varied = completeThemeFile(slate, JSON.parse('{"fonts":{"body":{"axes":{"CASL":1}},"heading":{"family":"Bahnschrift","axes":{"wdth":82.456}},"tag":{"family":"Rajdhani"},"data":{"family":"Consolas"},"input":{"axes":{"MONO":0.5,"CRSV":1}}}}'))
  assert.ok(varied.ok)
  const variedVars = themeVariables(slate, varied.file)
  assert.equal(variedVars['--font-body-variation'], '"MONO" 0, "CASL" 1, "CRSV" 0.5')
  assert.deepEqual([variedVars['--font-heading-variation'], variedVars['--font-heading-variation-mono']], ['"wdth" 82.46', '"wdth" 82.46, "MONO" 1'])
  assert.deepEqual([variedVars['--font-tag-variation'], variedVars['--font-tag-variation-mono']], ['normal', '"MONO" 1'])
  assert.equal(variedVars['--font-data-variation'], '"MONO" 1')
  assert.deepEqual([variedVars['--font-input-variation'], variedVars['--font-input-variation-mono']], ['"MONO" 0.5, "CASL" 0, "CRSV" 1', '"MONO" 1, "CASL" 0, "CRSV" 1'])
  assert.equal(fate('{"fonts":{"body":{"axes":{"CASL":1,"wdth":-20.5,"GRAD":1000}},"data":{"family":"Consolas","axes":{}}}}'), 'harmless')
  // The axes of the default theme's font do not pass to another family.
  const other = completeThemeFile({ ...slate, fonts: { ...slate.fonts, body: { family: 'Recursive', size: 100, weight: 400, spacing: 0, axes: { CASL: 1 } } } }, JSON.parse('{"fonts":{"body":"Rajdhani"}}'))
  assert.ok(other.ok)
  assert.deepEqual(other.file.fonts?.body, { family: 'Rajdhani', size: 100, weight: 400, spacing: 0, axes: {} })
  for (const v of ['{"axes":5}', '{"axes":[1]}', '{"axes":"CASL 1"}', '{"axes":{"CASL":"1"}}', '{"axes":{"CASL":null}}', '{"axes":{"CAS":1}}', '{"axes":{"CASUAL":1}}', '{"axes":{"CA L":1}}', '{"axes":{"wght":700}}', '{"axes":{"slnt":-10}}', '{"axes":{"ital":1}}', '{"axes":{"CASL":1001}}', '{"axes":{"CASL":-1001}}', '{"axes":{"CASL":1e999}}', '{"axes":{"\"; }":1}}', '{"axes":{"a\"b;":1}}', '{"axes":{"A001":1,"A002":1,"A003":1,"A004":1,"A005":1,"A006":1,"A007":1,"A008":1,"A009":1,"A010":1,"A011":1,"A012":1,"A013":1,"A014":1,"A015":1,"A016":1,"A017":1}}']) assert.equal(fate(`{"fonts":{"body":${v}}}`), 'refused', `axes: ${v}`)
  // A kind of text the default theme does not have is left out.
  const made = completeThemeFile(slate, JSON.parse('{"fonts":{"title":"Rajdhani","__proto__":{"body":"Rajdhani"}}}'))
  assert.ok(made.ok)
  assert.deepEqual(themeVariables(slate, made.file), themeVariables(slate, slate))
  untouched()
})

test('a name that is markup, a path or far too long stays a short piece of text', () => {
  for (const name of ['<img src=x onerror="window.__pwned=1">', '"><script>window.__pwned=1</script>', '..\\..\\..\\Windows\\evil', '../../evil', 'con', 'x'.repeat(100000), '\u202egnp.exe', '']) {
    const made = completeThemeFile(slate, JSON.parse(JSON.stringify({ name })))
    assert.ok(made.ok)
    assert.equal(made.file.name, name.trim().slice(0, THEME_NAME_MAX))
    assert.equal(fate(JSON.stringify({ name })), 'harmless')
  }
  // A name that is no text is no name.
  for (const name of [5, null, ['a'], { toString: 'x' }]) {
    const made = completeThemeFile(slate, JSON.parse(JSON.stringify({ name })))
    assert.ok(made.ok && made.file.name === '')
  }
})

test('the id a file claims is not taken from it, and a format that is no format gets the file refused', () => {
  for (const id of ['slate', 'black', '../../x', 'custom-x"] body{display:none} :root[data-theme="y']) {
    const made = readThemeFile(slate, JSON.parse(JSON.stringify({ id })))
    assert.ok(made.ok && made.file.id === '' && made.file.format === THEME_FILE_FORMAT)
  }
  for (const format of ['999', '"1"', '-1', '0.5', '1e400', 'null', '[1]', '{"valueOf":1}', '"__proto__"', '"constructor"', '"</style><script>window.__pwned=1</script>"']) {
    assert.equal(fate(`{"format":${format}}`), 'refused', format)
  }
  // Checking a file in today's form does not look at the format it names.
  const made = completeThemeFile(slate, JSON.parse('{"format":999}'))
  assert.ok(made.ok && made.file.format === THEME_FILE_FORMAT)
  untouched()
})

test('a file of the wrong build is refused or ignored, however large or deep', () => {
  for (const text of ['null', '5', '"theme"', '[]', '[{"surfaces":{}}]', 'true']) assert.equal(fate(text), 'refused', text)
  for (const section of ['surfaces', 'text', 'overlay', 'colors', 'buttons', 'shapes', 'fonts', 'tags']) {
    for (const v of ['[]', '5', '"x"', 'true']) assert.equal(fate(`{"${section}":${v}}`), 'refused', `${section}: ${v}`)
    assert.equal(fate(`{"${section}":null}`), 'refused', `${section}: null`)
  }
  // Deeper than the reader goes: it cannot be read.
  const deep = 200000
  assert.equal(fate('['.repeat(deep) + ']'.repeat(deep)), 'refused')
  // Deep inside a name the default theme has: what is in there is not read,
  // since only a surface's own few values are, and the page stays Slate's.
  assert.equal(fate('{"surfaces":' + '{"page":'.repeat(5000) + '1' + '}'.repeat(5000) + '}'), 'harmless')
  // A hundred thousand names the default theme does not have are left out.
  const many = Object.fromEntries(Array.from({ length: 100000 }, (_, i) => [`evil-${i}`, { from: '#000000', mid: 'url(x)', to: '}' }]))
  assert.equal(fate(JSON.stringify({ colors: many, tags: many, surfaces: many })), 'harmless')
  untouched()
})
