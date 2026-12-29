// The packages the app's own code imports, each with what it does on a
// network (rule, APP-2). Run with `npm test`.
//
// Every call to an outside service goes through `apiFetch`, which writes it
// to the log of API calls, and lint keeps the app's own code from calling
// out any other way. A package makes its calls inside itself, where lint
// does not look. So a package comes in only after someone has looked at it:
// this test fails on an import of a package that is not in the list below.
//
// To add a package: read what it does on a network, then write it into the
// list with that. One that calls an outside service (the package of an AI
// provider, of a streaming platform) is handed `apiFetch` as its `fetch`,
// so that its calls are in the log. One that cannot take a `fetch` is not
// used for the calls: the app calls the service itself, through `apiFetch`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { builtinModules } from 'node:module'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

/** Looked at on 2026-12-29: each package's own files were searched for
 *  network calls. The packages they depend on in turn were not. */
const REVIEWED: Record<string, string> = {
  'chokidar': 'No network. Watches folders on disk.',
  'electron': 'The platform itself. Its ways out (`net`, any `.fetch`) are held by lint.',
  'electron-devtools-installer': 'Calls out, on the dev server only: it downloads the React dev tools from the Chrome Web Store. It is not in a built app.',
  'electron-store': 'No network. Reads and writes the settings files.',
  'ffmpeg-static': 'No network while the app runs: it is the path of the ffmpeg program. (Installing it downloads that program.)',
  'ffprobe-static': 'No network. The path of the ffprobe program.',
  'fluent-ffmpeg': 'No network. Starts ffmpeg for conversions, clips, and combines, on files. (The relay starts ffmpeg itself, without this package.)',
  'image-size': 'No network. Reads the size of an image from its bytes.',
  'konva': 'No network. Draws the thumbnail canvas.',
  'lucide-react': 'No network. Icons.',
  'micromatch': 'No network. Matches file names against patterns.',
  'motion': 'No network. Animation.',
  'react': 'No network.',
  'react-dom': 'No network.',
  'react-konva': 'No network. Konva as React components.',
  'use-image': 'No call of its own: it loads an image by its address through the page, as an image element does.',
  'uuid': 'No network. Makes ids.',
}

/** What the pages' bundler resolves by itself (electron.vite.config.ts). */
const ALIASES = /^@(renderer)?(\/|$)/

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** The package a specifier names: `react-dom/client` is `react-dom`,
 *  `@scope/name/part` is `@scope/name`. Nothing for a file of the app, an
 *  alias, or a module of Node itself. */
export function packageOf(specifier: string): string | null {
  if (specifier.startsWith('.') || specifier.startsWith('/') || ALIASES.test(specifier)) return null
  if (specifier.startsWith('node:') || builtinModules.includes(specifier)) return null
  const parts = specifier.split('/')
  const name = specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
  return builtinModules.includes(name) ? null : name
}

/** Every package a source text imports: `import`, `import()`, `require()`,
 *  and `export ... from`. Read by the TypeScript compiler, so that a word in
 *  a comment or a string is not taken for one. */
export function packagesIn(source: string): string[] {
  const names = ts.preProcessFile(source, true, true).importedFiles.map(file => packageOf(file.fileName))
  return [...new Set(names.filter((name): name is string => name !== null))]
}

/** Package name to the files that import it, over the app's own code. Test
 *  files are not part of the app. */
function importedPackages(): Map<string, string[]> {
  const found = new Map<string, string[]>()
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) { walk(full); continue }
      if (!/\.[mc]?[jt]sx?$/.test(entry.name) || /\.test\.[a-z]+$/.test(entry.name)) continue
      for (const name of packagesIn(fs.readFileSync(full, 'utf8'))) {
        found.set(name, [...(found.get(name) ?? []), path.relative(SRC, full).replaceAll('\\', '/')])
      }
    }
  }
  walk(SRC)
  return found
}

test('a specifier names its package, and the app\'s own files name none', () => {
  assert.equal(packageOf('react-dom/client'), 'react-dom')
  assert.equal(packageOf('@scope/name/part'), '@scope/name')
  assert.equal(packageOf('uuid'), 'uuid')
  assert.equal(packageOf('./apiLogRecord'), null)
  assert.equal(packageOf('../../shared/streamKey'), null)
  assert.equal(packageOf('@/components/ui/Button'), null)
  assert.equal(packageOf('@renderer/themes'), null)
  assert.equal(packageOf('fs'), null)
  assert.equal(packageOf('stream/promises'), null)
  assert.equal(packageOf('node:test'), null)
})

test('every way of importing is seen, and a word in a comment is not', () => {
  const source = [
    'import a from \'pkg-default\'',
    'import { b } from "pkg-named/sub"',
    'import type { C } from \'pkg-type\'',
    'import \'pkg-side-effect\'',
    'export { d } from \'pkg-reexport\'',
    'const e = await import(\'pkg-dynamic\')',
    'const f = require(\'pkg-require\')',
    '// import g from \'pkg-in-a-comment\'',
    'const text = "import h from \'pkg-in-a-string\'"',
    'import i from \'./a-file-of-the-app\'',
  ].join('\n')
  assert.deepEqual(packagesIn(source).sort(), ['pkg-default', 'pkg-dynamic', 'pkg-named', 'pkg-reexport', 'pkg-require', 'pkg-side-effect', 'pkg-type'])
})

test('every package the app imports has been looked at', () => {
  const found = importedPackages()
  const unknown = [...found.keys()].filter(name => !(name in REVIEWED)).sort()
  assert.deepEqual(unknown, [], [
    `A package that nobody has looked at is imported: ${unknown.map(name => `${name} (${found.get(name)!.join(', ')})`).join('; ')}.`,
    'Read what it does on a network, then write it into REVIEWED in src/shared/appPackages.test.ts.',
    'A package that calls an outside service is handed apiFetch as its fetch (src/main/services/apiLog.ts).',
  ].join('\n'))
})

test('the list names no package the app has stopped importing', () => {
  const found = importedPackages()
  const gone = Object.keys(REVIEWED).filter(name => !found.has(name)).sort()
  assert.deepEqual(gone, [], `Take out of REVIEWED what is no longer imported, so that it is looked at again if it returns: ${gone.join(', ')}.`)
})
