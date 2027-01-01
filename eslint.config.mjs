import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'

/**
 * Minimal, app-rule-only lint config. Deliberately NO preset rulesets —
 * TypeScript already covers correctness, and this file exists purely to
 * make the project's hard UI/architecture rules machine-enforced so they
 * can't regress. Add new rules here as they're ratified (see the todo).
 */

// App rule (APP-2): every call to an outside service goes through `apiFetch`
// (src/main/services/apiLog.ts), which writes the call to the network log.
// A network call made any other way would be missing from that log, so none
// may stand anywhere in `src`: the main process, the preload scripts, the
// shared modules, and the pages. The wrapper itself and the two ways around
// it carry an inline eslint-disable comment and a line that says why: the
// internet check (`plainFetch`, recorded where it is made) and what the main
// process loads through the browser engine (`engineFetch`, recorded by the
// request hook in src/main/services/outsideLoads.ts).
// A package that makes its own calls is out of lint's sight: the test in
// src/shared/appPackages.test.ts holds that side.
const NETWORK_MESSAGE = 'A direct network call is banned (app rule, APP-2). Call an outside service through apiFetch (src/main/services/apiLog.ts), so that the call is in the network log.'

// App rule (PLR-48): a WebRTC connection opens sockets on every network
// address of the PC, also when both of its ends are windows of this app, so
// Windows Firewall asks about the app and the rule "what the app listens on
// is for this PC only" is broken. No setting keeps it to this PC. A stream
// goes to another window of the app as an object: the page opens that window
// and hands the stream over, as the pop-out video does.
const WEBRTC_MESSAGE = 'A WebRTC connection is banned (app rule, PLR-48): it opens sockets on every network address of the PC. To show a stream in another window of the app, open that window from the page and hand it the stream (src/renderer/src/lib/popoutWindow.ts).'

const networkGlobals = [
  ...['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource'].map(name => ({ name, message: NETWORK_MESSAGE })),
  ...['RTCPeerConnection', 'webkitRTCPeerConnection'].map(name => ({ name, message: WEBRTC_MESSAGE })),
]

// Node's own network modules. `http` stays importable for the local server
// that takes the sign-in answer; its ways out are banned below.
const NETWORK_MODULES = '/^(node:)?(https|http2|net|tls|dgram)$/'

// App rule (INTG-6): what the app listens on is for this PC only unless the
// user opens it. A listener started without an address takes every network
// interface. So a port is opened in one place, listenOnThisPc, which names
// the two addresses of this PC, and a `.listen(` call anywhere else in `src`
// is an error. (The Stream Relay's listener belongs to ffmpeg; the tests of
// src/shared/relayGate.ts hold its address.)
const LISTEN_MESSAGE = 'Opening a port here is banned (app rule, INTG-6). Start a listener through listenOnThisPc (src/main/services/localListener.ts), so that only this PC can reach it.'

// App rule (APP-76): a link of the app opens in the system browser through
// openInBrowser, which hands Windows web addresses only. Windows opens an
// address with whatever program is registered for its scheme, so a direct
// `shell.openExternal` anywhere else in `src` is an error. (The Launcher
// starts what the user put on its list and carries the one exception.)
const OPEN_MESSAGE = 'Handing an address to Windows here is banned (app rule, APP-76). Open a link through openInBrowser (src/main/services/openInBrowser.ts), so that only web addresses are opened.'

// App rule (APP-76): the app's functions are for the app's own pages only.
// A preload script hands them over through exposeToOwnPage, which asks the
// main process whether the page is one of the app's own, so a direct
// `contextBridge.exposeInMainWorld` anywhere else in `src` is an error.
const EXPOSE_MESSAGE = 'Handing functions to a page here is banned (app rule, APP-76). Use exposeToOwnPage (src/preload/exposeApi.ts), so that only the app\'s own pages get them.'

const windowSyntax = [
  { selector: "CallExpression[callee.type='MemberExpression'][callee.property.name='openExternal']", message: OPEN_MESSAGE },
  { selector: "CallExpression[callee.type='MemberExpression'][callee.property.name='exposeInMainWorld']", message: EXPOSE_MESSAGE },
]

const networkSyntax = [
  { selector: "CallExpression[callee.type='MemberExpression'][callee.property.name='listen']", message: LISTEN_MESSAGE },
  // net.fetch, session.fetch, and any other `.fetch(...)`.
  { selector: "CallExpression[callee.type='MemberExpression'][callee.property.name='fetch']", message: NETWORK_MESSAGE },
  // net.request, http.request, http.get, https.request, https.get.
  { selector: "CallExpression[callee.type='MemberExpression'][callee.object.name=/^(net|https?|http2)$/][callee.property.name=/^(request|get|connect)$/]", message: NETWORK_MESSAGE },
  { selector: "CallExpression[callee.property.name='sendBeacon']", message: NETWORK_MESSAGE },
  { selector: `ImportDeclaration[source.value=${NETWORK_MODULES}]`, message: NETWORK_MESSAGE },
  { selector: `ImportExpression[source.value=${NETWORK_MODULES}]`, message: NETWORK_MESSAGE },
  { selector: `CallExpression[callee.name='require'][arguments.0.value=${NETWORK_MODULES}]`, message: NETWORK_MESSAGE },
  { selector: "ImportDeclaration[source.value=/^(node:)?http$/] > ImportSpecifier[imported.name=/^(request|get)$/]", message: NETWORK_MESSAGE },
]

const TAG_CLASS = '/\\btag-[a-z]+-(\\d{2,3}|chip|name)\\b/'
const TAG_CLASS_MESSAGE = 'A class of the tag palette is banned in a page (app rule, APP-19). Take the look from paletteColor() or fileKindLook() (src/shared/tagPalette.ts), so that a color is written in one place.'

const uiSyntax = [
  {
    // App rule: ALL tooltips go through the custom <Tooltip> component,
    // never the native title attribute (slow to appear, unstylable).
    // Targets lowercase (DOM) elements only, so component props like
    // <Modal title="…"> (a dialog header, not a tooltip) stay legal.
    selector: "JSXOpeningElement[name.name=/^[a-z]/] > JSXAttribute[name.name='title']",
    message: 'Native title= tooltips are banned (app rule). Use <Tooltip content={…}> — or <TruncatedText> for truncated one-line labels.',
  },
  {
    // App rule (APP-3): ALL number fields go through the NumberInput
    // primitive (ui/Input.tsx) — consistent spinners, Shift = ×10,
    // clamping, canonical display — never a raw native number input.
    // The two sanctioned raw inputs (inside NumberInput itself, and
    // the deliberately-compact CropNumberInput in PlayerPage) carry
    // inline eslint-disable comments naming this rule.
    selector: "JSXOpeningElement[name.name='input'] > JSXAttribute[name.name='type'][value.value='number']",
    message: 'Raw <input type="number"> is banned (app rule). Use the NumberInput primitive (ui/Input.tsx); for the player crop toolbar use CropNumberInput.',
  },
  {
    // App rule (APP-92): a pointer hover is the hover layer. The plain
    // form replaces a background where the layer lies over it, and it
    // would be a second way to draw a hover that a later change could
    // miss. A tint in another state (`focus:bg-hover`,
    // `group-hover/nav:bg-hover`) stays a color class.
    selector: "Literal[value=/(^|\\s)hover:bg-hover(\\s|$)/]",
    message: 'hover:bg-hover is banned (app rule). Use the class hover-layer.',
  },
  {
    selector: "TemplateElement[value.raw=/(^|\\s)hover:bg-hover(\\s|$)/]",
    message: 'hover:bg-hover is banned (app rule). Use the class hover-layer.',
  },
  // App rule (APP-19): the colors of the tag palette are drawn from one list
  // (src/shared/tagPalette.ts), which also tells Tailwind which classes to
  // keep. A `tag-<name>-<shade>` class written in a page would be a second
  // home for a color, and one the list knows nothing of.
  { selector: `Literal[value=${TAG_CLASS}]`, message: TAG_CLASS_MESSAGE },
  { selector: `TemplateElement[value.raw=${TAG_CLASS}]`, message: TAG_CLASS_MESSAGE },
]

// App rule (APP-62): the Escape key has one listener (src/renderer/src/
// lib/escape.ts), which goes back one level per press. A dialog, a popup, a
// field, or a page says what Escape closes through that file's hooks, and
// the listener picks the one level a press acts on. A second listener for
// the key would be a second thing one press does, so the key's name
// anywhere else in the pages is an error. The pop-out video is a window of
// its own with nothing but the video in it, and closes on the key itself.
const ESCAPE_MESSAGE = 'Listening for Escape here is banned (app rule, APP-62). Say what Escape closes with a hook of src/renderer/src/lib/escape.ts (useEscapeCloses, useEscapeClosesDialog, usePageEscapeLevel), so that one press does one thing.'
const escapeSyntax = [
  { selector: "Literal[value='Escape']", message: ESCAPE_MESSAGE },
]

// App rule (APP-39): one popup. What opens from a control and floats beside
// it (a menu, a list, a picker, a tooltip, a card that shows on hover) is
// drawn with ui/Popup.tsx, the one place that draws through a portal: it
// places by the one rule (src/shared/popupPlacement.ts), follows its
// control, and closes. A portal anywhere else in the pages would be a popup
// with a placement of its own. The theme editor's panel is the one other
// user: a panel that floats over the whole app and belongs to no control.
const PORTAL_MESSAGE = 'Drawing through a portal here is banned (app rule, APP-39). What opens from a control and floats beside it is drawn with <Popup> (ui/Popup.tsx), and a tooltip with <Tooltip>.'
const portalSyntax = [
  { selector: "CallExpression[callee.name='createPortal']", message: PORTAL_MESSAGE },
  { selector: "CallExpression[callee.property.name='createPortal']", message: PORTAL_MESSAGE },
]

// App rule (APP-101): a page shows no path with the user's folder in it.
// `C:\Users\<name>` carries the name of the Windows account, often a real
// name, and the app is on screen during a stream. A path is drawn through
// shownPath (src/renderer/src/lib/shownPath.ts), which writes
// `%USERPROFILE%` in the folder's place, so a path drawn as it is stored
// is an error. Lint cannot know what a value holds, so the rule goes
// by its name: one that ends in path, dir, folder, root, or location, where
// it is what gets drawn (text between tags, or a tooltip, a label, and the
// like), alone, in a template, or on the shown side of a choice. A field
// the user types a path into is no part of this (`value`): it holds the
// path as it is.
const PATH_NAME = '/(?:[Pp]ath|[Dd]ir|[Ff]older|Root|[Ll]ocation)$/'
const PATH_MESSAGE = 'A path is drawn through shownPath (src/renderer/src/lib/shownPath.ts), which takes the user\'s folder out of it (app rule, APP-101). The rule goes by the name of what is drawn: give a value that is no path another name.'
const SHOWN_ATTRIBUTE = '/^(content|title|placeholder|aria-label|label|tooltip|text|hint|message|detail|description|subtitle|note)$/'
const pathSyntax = (() => {
  const values = [`Identifier[name=${PATH_NAME}]`, `MemberExpression[computed=false][property.name=${PATH_NAME}]`]
  const as = (value, field) => value.replace('[', `.${field}[`)
  // Where a value is what gets drawn.
  const spots = value => [
    value,
    `TemplateLiteral > ${value}`,
    `ConditionalExpression > ${as(value, 'consequent')}`,
    `ConditionalExpression > ${as(value, 'alternate')}`,
    `ConditionalExpression > TemplateLiteral.consequent > ${value}`,
    `ConditionalExpression > TemplateLiteral.alternate > ${value}`,
    `LogicalExpression > ${as(value, 'right')}`,
    `LogicalExpression[operator=/^(\\|\\||\\?\\?)$/] > ${as(value, 'left')}`,
    `LogicalExpression > TemplateLiteral.right > ${value}`,
  ]
  const holders = ['JSXElement > JSXExpressionContainer', 'JSXFragment > JSXExpressionContainer', `JSXAttribute[name.name=${SHOWN_ATTRIBUTE}] > JSXExpressionContainer`]
  return holders.flatMap(holder => values.flatMap(value => spots(value).map(spot => ({ selector: `${holder} > ${spot}`, message: PATH_MESSAGE }))))
})()

// App rule (APP-101): no error text reaches a page with the user's folder
// in it. Every answer and every event of the main process comes through
// src/preload/door.ts, which takes the folder out of the text of a failed
// call and of each error field. A preload script that called or listened
// through `ipcRenderer` itself would be a way around that door.
const DOOR_MESSAGE = 'Calling or listening through ipcRenderer here is banned (app rule, APP-101). Use invoke, on, and off of src/preload/door.ts, which take the user\'s folder out of error text on its way to a page.'
const doorSyntax = [
  { selector: "CallExpression[callee.object.name='ipcRenderer'][callee.property.name=/^(invoke|on|once|addListener|removeListener|off|removeAllListeners)$/]", message: DOOR_MESSAGE },
]

export default [
  {
    // Everything the app is built from.
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    // An unused directive is not reported: see the pages' block below.
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: {
      'no-restricted-globals': ['error', { globals: networkGlobals, checkGlobalObject: true, globalObjects: ['globalThis', 'window', 'self', 'global'] }],
      'no-restricted-syntax': ['error', ...networkSyntax, ...windowSyntax],
    },
  },
  {
    // The preload scripts reach the main process through the one door.
    files: ['src/preload/**/*.ts'],
    rules: {
      'no-restricted-syntax': ['error', ...networkSyntax, ...windowSyntax, ...doorSyntax],
    },
  },
  {
    // The door itself (see DOOR_MESSAGE above).
    files: ['src/preload/door.ts'],
    rules: {
      'no-restricted-syntax': ['error', ...networkSyntax, ...windowSyntax],
    },
  },
  {
    files: ['src/renderer/**/*.{ts,tsx}'],
    // Registered (but off) so the codebase's existing
    // `eslint-disable-line react-hooks/exhaustive-deps` comments — written for
    // editor tooling — don't error as references to an unknown rule. Unused
    // directives aren't reported for the same reason: those comments are
    // intentional documentation of deliberate dependency choices.
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/exhaustive-deps': 'off',
      // A hook placed after an early return changes the component's hook
      // count between renders and throws React error 300 at runtime, on
      // whatever render happens to take the early path. Lint catches it at
      // the desk instead (enabled 2026-09-19 after ThumbImage shipped one).
      'react-hooks/rules-of-hooks': 'error',
      // A block's list replaces the one before it, so the selectors of the
      // block above are named again here beside the pages' own.
      'no-restricted-syntax': ['error', ...networkSyntax, ...windowSyntax, ...uiSyntax, ...escapeSyntax, ...portalSyntax, ...pathSyntax],
    },
  },
  {
    // The two homes of the Escape key (see ESCAPE_MESSAGE above).
    files: ['src/renderer/src/lib/escape.ts', 'src/renderer/src/popup.ts'],
    rules: {
      'no-restricted-syntax': ['error', ...networkSyntax, ...windowSyntax, ...uiSyntax, ...portalSyntax, ...pathSyntax],
    },
  },
  {
    // The two that draw through a portal (see PORTAL_MESSAGE above).
    files: ['src/renderer/src/components/ui/Popup.tsx', 'src/renderer/src/components/ThemeEditorPanel.tsx'],
    rules: {
      'no-restricted-syntax': ['error', ...networkSyntax, ...windowSyntax, ...uiSyntax, ...escapeSyntax, ...pathSyntax],
    },
  },
]
