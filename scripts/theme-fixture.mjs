// The fixtures of the theme file's formats (src/shared/themeFixtures): a
// whole saved theme of each format, and what it draws. The tests hold the
// app to them (src/shared/themeFormat.test.ts). When each of these is the
// right thing to run is in ~style_guide.md, "Changing the form of the theme
// file".
//
//   npm run theme:fixture -- whole
//     Writes today's fixture again as the app completes it, after a name
//     was added to the theme file, so that the fixture stays whole.
//   npm run theme:fixture -- drawing <format>
//     Writes down what the fixture of that format draws today. Only when a
//     change to how a saved theme draws is meant.
import { readFileSync, writeFileSync } from 'node:fs'
import { readThemeFile, THEME_FILE_FORMAT } from '../src/shared/themeFile.ts'
import { themeVariables } from '../src/shared/themeVariables.ts'

const at = path => new URL(path, import.meta.url)
const read = path => JSON.parse(readFileSync(at(path), 'utf8'))
const write = (path, value) => writeFileSync(at(path), JSON.stringify(value, null, 2) + '\n', 'utf8')
const fixturePath = format => `../src/shared/themeFixtures/format-${format}.json`

const slate = read('../src/renderer/src/themes/slate.json')
const [mode, formatArg] = process.argv.slice(2)
const format = mode === 'whole' ? THEME_FILE_FORMAT : Number(formatArg)
if ((mode !== 'whole' && mode !== 'drawing') || !Number.isInteger(format) || format < 1 || format > THEME_FILE_FORMAT) {
  console.error('Usage: npm run theme:fixture -- whole | drawing <format>')
  process.exit(1)
}

const fixture = read(fixturePath(format))
const made = readThemeFile(slate, fixture)
if (!made.ok) {
  console.error(`The fixture of format ${format} is not read as a theme: ${made.error}`)
  process.exit(1)
}

if (mode === 'whole') {
  write(fixturePath(format), { ...made.file, id: fixture.id, name: fixture.name })
  console.log(`Wrote the fixture of format ${format} again, whole.`)
} else {
  write(`../src/shared/themeFixtures/format-${format}.variables.json`, themeVariables(slate, made.file))
  console.log(`Wrote down what the fixture of format ${format} draws.`)
}
