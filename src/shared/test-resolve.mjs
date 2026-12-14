// Loaded before every test file by `npm test` (package.json).
//
// The modules in this folder import their neighbors without an extension,
// as the app's bundler wants it. Node, which runs the tests on the source
// files directly, needs one, so it is added here for an import that names
// no extension and finds no file.
import { registerHooks } from 'node:module'

registerHooks({
  resolve(specifier, context, nextResolve) {
    try { return nextResolve(specifier, context) } catch (err) {
      if (specifier.startsWith('.') && !/\.[a-z]+$/.test(specifier)) return nextResolve(`${specifier}.ts`, context)
      throw err
    }
  },
})
