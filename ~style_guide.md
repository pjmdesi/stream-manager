# Stream Manager UI/UX Style Guide

> **Status: audited 2026-09-10 (APP-24).** Every concrete claim below (token values,
> primitive props, class strings, file paths) was checked against the code that day;
> drifted claims were corrected and the open decisions were gathered into the last
> section. Sources: `tailwind.config.js`, `src/renderer/src/assets/index.css`,
> `components/ui/*`, plus accumulated design rules. Code is the source of truth; this
> doc captures intent + the judgment calls code can't enforce. Re-audit at each
> release sweep (the docs step in `_release-process.md`).

## How to use this (the 3 layers)

Consistency is held by three layers, not by this doc alone:

1. **Tokens in code**: colors/fonts/motion live in `tailwind.config.js` + `index.css`. No magic hex values or one-off sizes in components.
2. **Shared primitives**: `components/ui/*`. Compose from these for text/action buttons, fields, and modals; add a variant to the primitive rather than forking it inline. Accepted exception: icon-only chrome buttons (toolbar icons, panel-header actions, row hover actions) are raw `<button>`s in practice; they must carry a `<Tooltip>` and, in panel headers, the panel-header chrome rule below. Raw `<input type="number">` is banned by lint (APP-3): use `NumberInput` or the crop tool's sanctioned `CropNumberInput`.
3. **This doc**: the rules and "when to use which" that tokens/components can't express.

When adding UI: reach for a primitive → if it doesn't fit, extend the primitive → only then write bespoke markup, and add a rule here.

**Helpers have one home (rule, 2026-10-06).** A function or constant that two files need lives in `lib/` (pure logic), `hooks/` (stateful), or `components/ui/` (rendered), and the second file imports it; it is never copied. Before writing a small helper, grep for its name and for its distinctive line: in one cycle, private copies of the merge-key list, the byte formatter (nine of them, two different divisors) and the timecode formatter (nine, three different guards) each drifted into a visible bug. A helper that exists in one component moves to a shared home before the second component needs it, and the move is part of the change that adds the second user. Shared homes so far: `formatBytes`, `formatTimecode`, `localDate` (local `YYYY-MM-DD` and `HH:MM`), `formatScheduledTime`, `pathKey` (in-memory path identity and relative keys), `videoMapKey` (with `streamMetaKey`), `streamTitle` (title rendering plus the meta readers `isStandalone`, `resolvePrimaryGame`, `normalizeStreamTypes`, `applyMergeFields`), `lucideIcon` (with `ui/GroupIcon`), `webrtc`, `ui/PathList` (the file and folder listing inside confirm and preview modals: stream delete, files-grid delete, reschedule preview, the converter's partial-file prompt; four private copies had drifted in color, size and row shape, 2026-10-12). The same rule holds in main: `services/broadcast` (the one main-to-renderer fan-out), `services/unlinkWithRetry`, `ffmpegService.ffmpegBin` and `requireFfmpegBin` (the only place the asar path fix is applied), `store.getStreamsDir` and `getStreamMode` (instead of a private cast of the config), `env.isDev` and `env.iconPath`, and `cfapi`'s exported `OFFLINE_MASK` and concurrency limits. A value both processes need lives in `src/shared/` (`videoExts`: the one list of video containers; `config`: `AppConfig` and `CONFIG_DEFAULTS`; `streamKey`: the stream folder naming convention and every key derived from it, with `npm test` pinning its answers per layout), which both tsconfigs include and both bundles compile, so it holds pure TypeScript only: no Electron, Node, DOM or React imports. Adding a setting is one key and one default in `shared/config.ts`, a field in SettingsPage, and a reader; a key with no reader is removed.

**Public accountability doc:** `PRINCIPLES.md` (repo root, rendered at stream-manager.app/principles) makes the app-level rules below into public, falsifiable claims. It cites this file's "App-level rules" section and these source paths: `src/main/services/updateCheck.ts`, `src/main/ipc/net.ts`, `writeAllMeta` and `backupMetaOnQuit` in `src/main/ipc/streams.ts`, `src/main/services/secretStorage.ts` (with `youtubeAuth.ts`, `twitchAuth.ts` and the config store's secret fields as its call sites), `src/main/ipc/launcher.ts` (the icon fetch for website launch items), `src/renderer/src/components/pages/StreamsPage.tsx` and `src/main/services/streamRelay/relayOrchestrator.ts` (the YouTube requests that repeat on a timer), `.github/workflows/release.yml`, and `package.json` (the "no database or telemetry dependency" claims). It also enumerates every host the app contacts. Three duties follow: (1) if any of those files move or those mechanisms change, update the citations in `PRINCIPLES.md` in the same commit; (2) a new outbound host, a new stored credential, or a new dependency in the database/telemetry class updates the relevant principle in the same commit; (3) before shipping a feature that touches notifications, network requests, storage, or the build pipeline, check it against the published principles: a change that breaks one either doesn't ship or the principle is publicly amended.

---

## Foundations

### Color tokens (`src/renderer/src/themes/slate.json`)

**Where colors live (APP-14, 2026-12).** Every themed color is written once, as a hex value, in a theme file. Slate, the default theme, is `src/renderer/src/themes/slate.json`. `tailwind.config.js` turns each value into a CSS variable on `:root` (`--c-surface-900: 10 15 26`) and defines the color classes on top of those variables, so `bg-surface-900`, `text-gray-400`, `border-line` and every other themed color class follow the theme. The values below are Slate's.

- Use color classes wherever a class works.
- Where a class does not work (plain CSS, an inline style, a bracketed shadow), write `rgb(var(--c-family-shade))` or `rgb(var(--c-family-shade) / 0.5)`. A hex or `rgb()` literal of a themed color does not follow the theme.
- Canvas and Konva code takes its color strings from `src/renderer/src/theme.ts`, which reads the same theme file.
- **Ramps (2026-12-12).** A color family is written one of two ways. A color ramp (`danger`, `caution`, `info` and the others, see the table of ramps below) is three colors, `from`, `mid` and `to`: its lightest, middle and darkest shade. The eleven shades, 50 to 950, are worked out from those three (`src/shared/themeRamp.ts`), so a ramp's shades always belong together. `gray` is the text ramp and lists its shades one by one, since its steps are uneven on purpose; `surface` and, for now, `accent` are lists too. Another theme changes a three-color ramp by giving the colors it changes.
- **Tag palette (2026-12-12).** The colors a tag can have are a section of their own in the theme file, `tags`: one color per tag color (`"red": "#ef4444"`). That color is the swatch a picker shows; the tag's lighter and darker shades are worked out from it (`tagRamp` in `src/shared/themeRamp.ts`) and used as `tag-<name>-<shade>` (`bg-tag-red-900/40`). So a tag is always one color with its own light and dark, a tag can never be given a ramp of mixed colors, and changing a ramp, the accent or the text ramp never recolors a tag. `constants/tagColors.ts` is the only place that uses the classes. The theme editor lists the palette in a section of its own, between dividers: round swatches in the title row, and one color field per tag color. `ui/TagColorSwatches.tsx` is the grid of round swatches a color is picked from, two rows of eight, in one form everywhere (Manage Tags, the Player's audio track colors and its marker editor), with a specimen on the Elements page. A popup that holds it is as wide as `TAG_SWATCHES_WIDTH` plus its padding and stays inside the window.
- A service's button is a normal button: its logo, in the brand color, and its label say which service it is (the Push to YouTube and Push to Twitch buttons, 2026-12-12).
- `white`, `black`, `transparent` and the brand tokens (`twitch-*`, `youtube-*`, `claude-*`) are not themed. White is for what must stay white in every theme: text on a colored button, and text and controls over a picture or a video.
- Any other theme is a file in the same folder that lists only the colors it changes (`black.json` is Pure Black). Its values land under `:root[data-theme="<id>"]`, and the app sets `data-theme` on `<html>` from the `theme` setting. A new theme is a new file plus one line each in `src/renderer/src/themes/files.ts` and `tailwind.config.js`; a color Slate does not define stops the build.
- Dev Tools has an Elements page (`components/pages/ElementsPage.tsx`): every reusable piece of the UI with sample content, built from the real shared components. A new shared component gets a specimen there. The same Dev Tools button opens it and the theme editor.
- Dev Tools has a theme editor: a floating panel that changes the current theme's surfaces, the overlay (its color, the strength of lines and of fills, the hover offset), text colors, tag colors and ramps live. Hovering a row outlines everything on screen that uses that color, on any page and in an open dialog or menu (it goes by class names, so a color set in the stylesheet or drawn on a canvas is not marked). The outline is drawn inside the element, where no parent can cut it off, and fades in and out so the element's own border shows part of the time. A hover tint only shows under the pointer, so while its row is hovered the tint is also painted on every element that would show it; a new color of that kind needs its name in `POINTER_TINTS` (`ThemeEditorPanel.tsx`) and a rule in `index.css`. Its sections open and close and keep their state. Changes are kept as a draft per theme (in the window's local storage) until they are reset, and "Copy theme file" gives the text to paste over the theme's file.

**Surfaces (APP-14, 2026-12-11).** Backgrounds are named by what the surface is for, so a theme can set each kind on its own (Pure Black makes pages and sidebars black and lifts inputs above them, the reverse of Slate). The names are the theme file's `surfaces`, used as ordinary color classes (`bg-field`, `bg-well/40`, `ring-offset-panel`).

| Surface | What it is | Slate value |
|---|---|---|
| `page` | the main background of a page | `#0a0f1a` (as `surface-900`) |
| `sidebar` | the nav, title bars, side panels, toolbars, sticky headers on them | `#131825` (as `surface-800`) |
| `panel` | modals, menus, popovers | `#1c2333` (as `surface-700`) |
| `card` | boxes that sit on a page: cards, rows, raised tracks | `#131825` |
| `field` | inputs, selects, text areas, and controls drawn like them (segmented tracks, bordered icon buttons) | `#0a0f1a` |
| `well` | inset boxes: lists, previews, image placeholders, the widget strips in the nav | `#0a0f1a` |
| `tray` | the container around a group of small buttons | black at 20% |
| `strong` | not a background: the strongest text on a normal surface (`text-strong`), such as dialog titles and a label under the pointer | `#ffffff` |
| `texture-ink` | not a background: the ink of a tag texture drawn straight on a panel (the texture picker's swatches) | black at 50% |

- A new background takes the surface name that says what it is. Pick by job, since several names share a color in Slate.
**The overlay (APP-14, 2026-12-12).** Every border, divider, faint fill and hover tint comes from one place in the theme file, `overlay`: one color (white in a dark theme, black in a light one), an intensity from 0 to 1 for lines and one for fills, and a hover offset from -1 to 1. The steps the app draws with are worked out from those (`src/shared/themeOverlay.ts`) and used as ordinary color classes:

| Name | What it is | Slate |
|---|---|---|
| `line-soft` · `line` · `line-strong` | quiet borders and dividers · the standard border · an emphasized one (a control under the pointer, an active tab) | white at 5 · 10 · 19% |
| `fill-soft` · `fill` · `fill-strong` | the faintest resting fill (note boxes, file cards) · the usual one (a quiet button, a button that is on, slider tracks) · a stronger one (an applied state) | white at 5 · 10 · 19% |
| `hover` | the tint under the pointer or in focus, on something with no fill of its own | white at 10% |
| `fill-soft-hover` · `fill-hover` · `fill-strong-hover` | each fill with the hover tint on top of it | white at 15 · 19 · 28% |

- An intensity is not an opacity: the opacity is its square (0.32 is about 10%), and the soft and strong steps follow the normal one on a fixed curve. A hover offset above 0 lightens, below 0 darkens.
- There is one hover. Something with no fill takes `hover:bg-hover`; something that has a fill takes that fill's hover (`bg-fill hover:bg-fill-hover`), so it gets stronger under the pointer by the same tint. Never pair a fill with plain `hover:bg-hover` in one class list: at Slate's values they are the same strength and the hover would not show.
- A thin divider drawn as a filled box (`w-px`, `h-px`) is a line and takes a line name (`bg-line`).
- A white fill that is left in the code is one that must stay white: controls over a video or a picture.
- Borders use the three line names (`border-line`, `border-line-soft`, `border-line-strong`, also with `divide-` and state prefixes). A white border at another strength is for outlines that must stay light, such as swatch tiles and handles over a picture.
- A surface may carry its own opacity in the theme file (`{ "color": "#000000", "alpha": 0.2 }`), which a class modifier multiplies (`bg-tray/50` is half of the theme's value).
- About 40 backgrounds still use a `surface-*` shade directly: their Slate shade is not the one their kind of surface normally has (a popover in `surface-900`, an input in `surface-800`, placeholders in `surface-700`), so giving them the surface name would change Slate. They follow the theme's `surface` list until each is decided.

`surface-*` is the family of dark neutrals behind the surface names. Until 2026-12-12 it was two families that looked alike, `navy-*` (500 to 900) and `surface-*` (100 to 400); it keeps the five navy shades under their numbers, and the tag palette's Slate color, the only use of Tailwind's `slate-*`, takes `gray-*` shades. `accent-*` is the app's semantic accent (slate-with-extra-blue). Until APP-16 (2026-09) the accent was remapped OVER Tailwind's `purple-*` classes ("the purple hack"); that remap is gone: `purple-*` is Tailwind's real purple again and appears only where actual purple is intended (the true-purple tag color, the merge-field chip selection tint).

| Token | Use |
|---|---|
| `surface-900` `#0a0f1a` | app background (darkest) |
| `surface-800` `#131825` | elevated background |
| `surface-700` `#1c2333` | panels, **modal body** |
| `surface-600` `#283447` / `surface-500` `#34425a` | raised surfaces, borders-as-fills; `surface-600` is the secondary button fill |
| `surface-650` `#243043` | the secondary button under the pointer (a shade of its own so the button keeps its hover step) |
| `accent-950/900` `#1b273c` `#30415a` | chip fills (merge-field chips), deep accent backgrounds |
| `accent-800` `#44566f` | **primary button** bg (hover `accent-700` `#5f7491`) |
| `accent-600` `#8fa2bc` | accent fill |
| `accent-500` `#c9d5e3` | hover / slider thumb (`--color-accent`) |
| `accent-400` `#e0e7f0` | accent **text** |
| `accent-300`/`200` | highlighted/active text |
| `twitch-500/400/300` `#9146ff…` | **Twitch-only** UI, literal brand purple, never themed |
| `youtube-500/400/300/900` `#ff0000…` | **YouTube-only** UI, never themed: the logo (`youtube-400`) and the YouTube badge in the streams list. 500 is the brand red; 400 and 300 are the softer reds used on dark surfaces |
| `claude-500/400/300` `#d97757…` | **Claude-only** UI (the logo terracotta); 400/300 are white-mixed tints for hover/text |

Text ramp: `text-strong` strongest (dialog titles, a label under the pointer) · `gray-200` primary · `gray-300` field labels · `gray-400` secondary · `gray-500/600` muted/placeholder. Borders: `border-line-soft` (quiet borders, dividers) · `border-line` (standard) · `border-line-strong` (emphasis, hover).

**Color ramps are named by use (rule, 2026-12-12).** A ramp says what it is for, so a theme can make any of them any color. A new use takes the ramp whose meaning it has; a color with no meaning of its own is not a reason for a new ramp.

| Ramp | For | Slate |
|---|---|---|
| `danger-*` | errors, destructive actions, a muted track, a live broadcast | red |
| `caution-*` | warnings, limits, paused work, an expired sign-in, an update waiting, Dev Tools marks | amber |
| `success-*` | done, connected, healthy, streaming, archived, recommended | green |
| `info-*` (shown as Tools/Info) | clip mode in the Player, ready to push, the mark on a filter that is on or a setting that changed, info notes | blue |
| `cloud-*` | cloud download activity | cyan |
| `upcoming-*` | scheduled streams that have not aired | teal |
| `changed-*` | changed on YouTube (the pull direction) | orange |
| `defaults-*` | the star of a default or a favorite, and nothing else for now | yellow |
| `misc-*` | what fits nowhere else: the selected merge field, the Help link's pulse, the sync conflict mark, offload | purple |

Until 2026-12-12 the ramps carried Tailwind's color names, and a meaning could be split over several (a cloud download was blue, cyan or sky by place). Pink, violet, emerald and sky are no longer ramps. The slate `accent-*` is the primary accent. Brand colors are `youtube-*`, `twitch-*`, `claude-*` and `bmc-*`.

**A color taken from someone else's brand is written out and never themed (rule, 2026-12-12).** That covers the brand tokens above and the YouTube preview in the thumbnail editor, which copies YouTube's own interface: its colors are hex values in the code.

**Third-party services wear their real brand colors and marks (rule, 2026-09-10).** A connected service is identified by its own logo (`components/ui/BrandIcons.tsx`, paths from the simple-icons project) in its own brand color token, the way YouTube and Twitch always were. Claude joined them: the `Bot` glyph in borrowed `orange-400` became the Claude mark in `claude-500` on the Integrations card, the Settings connection status, the nav subline, and the Help entry. Generic AI *features* (the Ctrl+Space hint lines, the AI Suggestions settings section) stay vendor-neutral: gray text and the plain `Bot` icon, because they describe the feature, not the provider. When AI-2 adds other providers, the Integrations card becomes a neutral container of provider rows, each row carrying its own mark and color.

Claude's terracotta is its own token: `changed-*` (orange in Slate) means "changed on YouTube" and is never used for Claude.

Also in the config: a `wide` breakpoint (1200px) and a `roboto` font family (thumbnail-editor YouTube preview mockups only).

CSS vars in `index.css` (`--color-bg`, `--color-bg-elevated`, `--color-panel`, `--color-text`, `--color-accent`, `--color-accent-light`) are plain-CSS names for six theme colors (the page body, sliders, the playhead). They read the `--c-*` variables, so there is nothing to keep in sync.

### Typography

- Font: **Recursive** (`font-sans`), with a mono variant (`font-mono`, also Recursive). Variation axes set in `index.css`: `MONO 0/1`, `CASL 0`, `CRSV 0.5`. `code/pre/kbd` flip `MONO 1`.
- Size scale in use: `text-[8px]` (merge-field value-chip name labels only) · `text-[9px]` / `text-[11px]` (dense timeline and table chrome: marker badges, region pills, table headers) · `text-[10px]` (hints, dense metadata, tags) · `text-xs` (most field/control text) · `text-sm` (standard body, labels) · `text-lg` (page/modal titles). `tabular-nums` for counters and timecodes.
- `user-select: none` globally; only `input/textarea/select/.selectable` are selectable.

### Text contrast floor (rule)

**Minimum readable text is `text-gray-400` with NO opacity utility.** Never stack an opacity modifier on `gray-500`/`gray-600` (e.g. no `text-gray-500/70`). Below this it fails on poor displays / for low-vision users. (Audited 2026-09-10: zero violations in the renderer.)

### Spacing, radius, sizing

- Radius: `rounded-lg` (buttons, inputs, most controls) · `rounded-xl` (modal panel) · `rounded` (chips, checkboxes) · `rounded-[20px]` (the files grid's input-style container).
- Standard control padding: buttons `px-4 py-2` (md) / `px-2.5 py-1.5` (sm) / `p-2` (icon-sm); inputs `px-3 py-2`; dense controls `px-2 py-1`.
- Canonical spacing scale: still an open decision (see the last section).

### Motion (rule)

- **Default timing function is `linear`** (set in `tailwind.config.js`). Eased transitions caused drift when differently-sized elements animate together. Note: `transition-[prop]` classes still need explicit `ease-linear`.
- Shared attention animation: `@keyframes outline-pulse` in `index.css` (2px outline), driven per-use by a `--pulse-color` CSS var (uses `outline`, not `box-shadow`, so it isn't clipped by `overflow:hidden`). Named users: `.save-attention`, `.help-attention`, `.survivor-pulse`. A 1px sibling, `outline-pulse-sm`, serves the tiny mismatch dots (`.mismatch-dot-pulse`). Reuse one of these two for new attention cues rather than inventing a third.
- **Respect user settings**: `config.disableAnimations` / `config.slowAnimations` (and the OS reduced-motion preference) must gate non-trivial animation. Read them through `useAnimationConfig`, which folds all three into `noAnimation` and a duration multiplier.
- **Judge motion on a packaged build.** The dev server (`npm run dev`) renders animations far choppier than a dist of the same code (unminified renderer, source maps, HMR), and heavy pages such as the streams list amplify it. Stutter seen only on the dev server is not a finding; cut a `_DEV` dist before changing timings or structure. (Re-learned 2026-09-12 on the delete-row exit.)

---

## Components (primitives in `components/ui/`)

> Props below are the load-bearing ones; see each file for the full API.

**Directory (2026-09-10).** Documented in detail below: `Button`, `rowAction` (the row and card action-button chrome), `Input`/`Textarea`/`Select`/`NumberInput`, `Checkbox`, `TogglePill`, `Modal`, `Tooltip`. Also in `components/ui/` and worth reaching for before writing bespoke markup: `CollapsibleLabel` (icon-only ↔ icon+label via container query; Button wraps it), `Slide` (`SlideOpen`/`SlideBlock` height reveals), `TruncatedText` (truncate + full-text tooltip), `DatePicker` (popup and `inline` variants), `FileDropZone` (drop + browse, `browseStartIn` picks the dialog's folder), `TagChipEditor`, `TagComboBox`, `TopicSelect`, `TemplateBodyEditor` (merge-field chips; exports the chip classes), `BroadcastPicker`, `VideoRow`, `VideoThumb`, `RecentRow` (with `SmoothThumb`, the canvas downscaler), `BrandIcons` (YouTube/Twitch marks), and the modals `TemplatesModal`, `ManageTagsModal`, `IconPickerModal`, `TwitchCategoryRenamePrompt`. Two are effectively retired: `GhostTextArea` is used only by the parked legacy streams code, and `Slider` by one preset-editor field; both go with the legacy dead-code pass. `Kbd` (keyboard chips) lives inside `HelpModal`; move it to `ui/` the first time a second surface needs it.

### Button (`Button.tsx`)

- **Variants:** `primary` (accent, shadowed) · `secondary` (**default**, surface fill + border) · `ghost` (transparent, for low-emphasis/cancel) · `danger` (red) · `success` (green).
- **Sizes:** `icon-sm` · `sm` · `md` (**default**) · `lg`.
- `icon`, `loading` (built-in spinner), `collapsibleLabel` (animated icon-only↔icon+label via container query, see file), `labelCollapsed` (force the collapsed state, for slide animations that must start collapsed).
- Sets `data-variant`, which **Modal autofocus relies on** to find the action button. Keep action buttons as `primary`/`danger`/`success`, cancel buttons as `ghost`/`secondary`.

### Row action chrome (`rowAction.ts`, rule 2026-10-06)

- `rowActionClass(tone, size?)` is the class for the small action buttons in rows, cards and panel footers: Converter and Combine job rows, the Streams sidebar's Archive and Delete, the file cards' hover row and the files-grid toolbar. Neutral `gray-200` at rest, tone color on hover only (`green`, `red`, `yellow`, `blue`, `accent`, `gray`, `pink`, `cyan`), `opacity-40` plus `cursor-not-allowed` when disabled, with the hover color suppressed. Size `md` (default) for rows and footers, `sm` for the file cards and grid toolbar.
- The resting text is the same shade on the sidebar's lighter footer and on the darker row fills; the decision was one shade everywhere rather than a per-surface tint. Do not append disabled classes at the call site; the base owns them.
- Before this file, four private copies existed (Converter, Combine, StreamsPage, StreamFilesGrid) and had drifted in resting color, padding and disabled styling.

### Inputs (`Input.tsx`)

Shared field skin: `bg-field` · `border-line` · `rounded-lg` · focus `ring-2 ring-accent-500/50 + border-accent-500/50` · error `border-danger-500/50`. Labels `text-sm font-medium text-gray-300`. Error text `text-xs text-danger-400`; hint `text-xs text-gray-400`.

- **`Input`**: label/error/hint/prefix/suffix slots.
- **`ColorAlphaField`** (`ColorField.tsx`): the color input for the whole app (rule, 2026-12-12). One frame holds the swatch, the hex value and the opacity; `showHex` adds the hex part, `showAlpha={false}` drops the opacity for a color that has none. Values are `#rrggbb` or `#rrggbbaa`. Inside the thumbnail editor it also offers the palette and recents, which that editor provides through `PaletteContext`; elsewhere the palette button is absent. A bare `<input type="color">` is not used anywhere else.
- **`Textarea`**: auto-grows to content by default (`useAutoGrowTextarea`); custom bottom drag-handle strip (double-click resets to auto). Prefer this over bare `<textarea>`.
- **`Select`**: native select, themed; `options` array. Raw themed `<select>` + `ChevronDown` overlays still exist in 12 files (28 sites; Settings, Converter, Thumbnail editor, Streams among them). Consolidation is an open decision (see the last section); until then, new dropdowns use the primitive.
- **Native select skin (rule, APP-29).** Every `<select>` carries `select-themed` (`assets/index.css`): it removes Chromium's menulist chrome, whose built-in inner padding and arrow made select text sit further in than an Input's, and draws the chevron as a background so no wrapper is needed. Set the padding explicitly to match the neighboring fields: `pl-3 pr-9 py-2` beside Inputs (`text-sm`), `pl-2 pr-7 py-1` beside NumberInputs (`text-xs`). Do not add a ChevronDown overlay on top of it.
- **`NumberInput`**: number field with custom vertical +/− (Shift = ×10), native spinner stripped, `text-xs` mono by design (it is a dense inline control). Primitive: owns no label/error. Extras: `inlineNote`, `frameless`, `merged` (for lockups), `onEscape`, `disableShiftStep`.

**Shift = ×10 stepping (rule, APP-22).** Every input that steps with arrow keys or spinners multiplies the step by 10 while Shift is held: NumberInput's spinners, the player timecode inputs (ten of whatever segment the cursor is on: 10 frames, 10 seconds, 10 minutes; central implementation in `applyTimecodeArrow`), the crop x/y/w/h fields, the track volume %. Custom handlers must `preventDefault` so the native number-input step can't double up. Exceptions are decided case-by-case for tiny-range inputs where a ×10 jump spans most of the range: opt a NumberInput out with `disableShiftStep` (which also drops the "(Shift = ×10)" note from its spinner tooltips, a shown hint must never be wrong); current exceptions are max simultaneous conversions and the relay port. Deliberately unadvertised: no tooltip hints outside NumberInput's own spinner tooltips.

**Angle fields (rule, 2026-09-15).** Every field that holds an angle (layer rotation, gradient angle, conic start) follows one contract. Committed values are wrapped into `0 ≤ a < 360` (`normalizeAngle` in `lib/liveTransform.ts`, passed as NumberInput's `wrap` prop). The wrap applies to every commit, typed or stepped, while the field keeps showing the text as typed until it loses focus (NumberInput's draft): the user can clear the field, type a minus sign, or type 400 and see it read 40 once they leave, and the stored value was 40 all along, so the entry is one undo step. Any number field must accept any typed number and make sense of it; it must never fight the keystrokes. Spinners and arrow keys never stop at a bound: no `min`/`max` on an angle NumberInput, the wrap does the work, so stepping up from 359 lands on 0. During a canvas gesture the live readout and the live panel value show the raw accumulated angle (spin a layer twice and read 720°), and the commit on release wraps it. Display precision is two decimals, like position and size (THU-27). Fields that are angles in name only (a percentage radius, an opacity) keep their real bounds.

### Checkbox (`Checkbox.tsx`)

Custom `role="checkbox"` button (not native). Colors `accent` (**default**) · `red` · `green` · `blue`; sizes `sm`/`md`. Single check icon, `strokeWidth=3`. This is the checkbox for settings, lists, and forms: a box with a label beside it.

### TogglePill (second checkbox type; `TogglePill.tsx`)

The other checkbox. Used when the toggle OWNS an adjacent field or push behavior and the two must read as one control, so far only in the stream-detail sidebar. `aria-pressed` button, whole pill clickable, check glyph plus optional label; the tooltip is mandatory and describes what the click does NOW.

- **On:** primary Button chrome, `bg-accent-800 hover:bg-accent-700 text-white` (the same look as "New stream"). **Off:** `text-gray-500 hover:text-gray-300 hover:bg-hover`, check at 30% opacity, plus `bg-surface-900/70` when standalone.
- **Focus:** a focus-VISIBLE inset ring (`focus-visible:ring-2 ring-inset ring-accent-500/40`), never a background swap: a focus background outranked the checked state and a just-clicked pill read as unchecked.
- **Two variants.** *Standalone*: its own `rounded-lg border border-line` box (`px-2.5 py-1.5`); no current user since the thumbnail-upload toggle left with the 2026-08-30 picker removal. *Segment* (`segment` prop): the LEFT segment of a bordered lockup, no box of its own, full height, a hairline on the right, squared corners; the host group supplies the border, background and rounding. Live instances: the Series lockup [toggle | S | E] (pill + two `NumberStepperField`s), the Twitch title override (pill attached to a `TemplateBodyEditor` via its `attachLeft` prop), and the Twitch category override.
- **Choosing between the two checkboxes:** a plain yes/no setting gets `Checkbox`; a switch that enables, seeds, or takes over the field next to it gets `TogglePill` in the segment form. Do not put a square checkbox inside a field lockup.
- Moved to `components/ui/TogglePill.tsx` on 2026-10-24, when the link modal became its second user: a list filter that reads as a pressed or unpressed button (the modal's "Show already linked videos (N)") takes the standalone form; a plain yes/no setting still gets `Checkbox`.

### Gradient spine (`GradientSpine.tsx`)

The narrow vertical gradient bar with its arrow track: one ◄ per stop at the stop's exact height, linked by a thin line to the row that edits it. The caller puts the rows in a column right after it, inside one flex row, and passes `rowHeight` and `rowGap` when the rows are not `h-6` with `gap-1.5`. With `onBarClick` and the drag handlers it edits (the thumbnail editor's gradient: click the bar to add a stop, drag an arrow to move one). Without them it only shows, and `marks` adds ticks for points that are not stops (the theme editor's color ramps: three arrows for the three colors, a tick for every shade).

### Card (`Card.tsx`)

`Card` is a box on a page (`bg-card`, `border-line-soft`, `rounded-lg`); `CardHeader` is its optional top strip, which takes layout classes for an icon and a title (`flex items-center gap-2`; the title is `text-xs font-medium text-gray-400`, the icon `text-accent-400`). The content keeps its own padding, normally `px-4 py-4 flex flex-col gap-4`. The Settings sections and the Integrations cards are built from it, and both pages limit their content to `max-w-2xl`, centered, with `p-6` and `gap-6`. A control track that sits on a card uses `bg-field`.

### Modal (`Modal.tsx`)

- Props: `isOpen`, `onClose`, `title` (header text, **not** a tooltip), `width` (`sm`→`2xl`, maps to `max-w-sm`…`max-w-4xl`), `footer`, `dismissible`, `headerExtra`, `autoFocus` (`default`/`initial-only`/`none`), `noOverlay`.
- Panel: `bg-surface-700`, `rounded-xl`, header/scroll-body/footer; footer is right-aligned actions.
- **Button order (rule):** the user's **most-likely-next action sits on the RIGHT**, in the primary slot, even when that action is just *Close* after a completed operation (a finished flow's Close outranks a rarely-used Undo/retry). Lower-likelihood actions sit to its left; Cancel/dismiss ghosts leftmost. Canonical instance: the convert-to-folder-per-stream modal's done step (`Undo conversion` left, `Close` right + primary).
- **Confirmation modals are text only (2026-10-12):** the action buttons of a confirm dialog (quit, delete rule, delete draft, cancel all) carry no icons; an icon on the confirm button reads as clutter. Icons stay on page-level action buttons (Stop watcher, Close session, row Remove).
- **Overlay starts at `top-10`** (frameless titlebar rule below), backdrop `bg-black/60 backdrop-blur-sm`.
- Autofocus: focuses first input, else the rightmost action button (by `data-variant`); `default` also refocuses a primary action when it flips enabled. Use `none` for edit forms, `initial-only` for long forms.

### Tooltip (`Tooltip.tsx`)

- **ALWAYS use `<Tooltip>` instead of native `title=`** (native is slow + unstyleable). Exception: `Modal`'s `title` prop is a header, not a tooltip, leave those. (Audited 2026-09-10: zero native `title` attributes on DOM elements outside the legacy file.)
- **Every button gets a tooltip (rule).** Default assumption: a button without a `<Tooltip>` is a bug, even when its label seems self-evident. The rare exception is a button where no extra text could improve understanding (e.g. the Settings **Save** button), but err on the side of adding one. Toggle-style buttons should describe the action the click will take *now* ("Hide video files" / "Show video files"), not a static label.
- **Shortcut chips:** if a keyboard shortcut triggers the button, pass `shortcut`. When one key toggles between two buttons' actions (Ctrl+A = select-all ↔ clear-when-complete), the chip sits on whichever button the key would *currently* trigger. A shown shortcut must never be wrong.
- `side` (`top` default) with automatic fallback to a side that fits; `w-max` capped at `max-w-xs` (override via `maxWidth`); `interactive` (hoverable body, click-to-dismiss); `open`+`triggerStyle` for anchoring over non-React visuals (e.g. contenteditable chips). Portal at `z-[10001]`, `bg-surface-800`.
- **Trigger wrapper is `flex` by default (APP-27, 2026-09-10).** Block-level, so it never sits on a line box. Inside flex and grid parents, which is where almost every Tooltip lives, this is identical to the old `inline-flex`. Two cases need `triggerClassName`: a Tooltip whose parent is a plain block gets `flex w-fit` (otherwise the trigger spans the row and the bubble anchors to the row's center; sites today: the Integrations setup-guide button, the expanded Auto-Rules watcher button in the nav, the wizard's dev-only reset), and a positioned badge carries its absolute classes on the trigger itself rather than on the child (the player's zoom badge, the stale-thumbnail badge in the streams list). `inline-flex` is for a trigger inside running text; no such site exists as of the sweep. History: until 2026-09-10 the default was `inline-flex`, and inside block parents it inherited the parent's line-height as a strut, making wrapped controls 1px taller than their siblings (the crop dropdown, the marker triangles, the Split Segment button). If a control is ever again 1px off its row, check the trigger's display first.

### Drag and drop in scrollable containers (rule, 2026-09-16)

A container that holds drag sources or drop targets and can become scrollable (the layers panel, a reorderable list, the files grid) must scroll itself while a drag hovers near its top or bottom edge, faster the closer the pointer gets, so every row is reachable without dropping halfway. Chromium does not do this for overflow containers on its own. `hooks/useDragAutoScroll.ts` provides it: pass the scroll container's ref and it attaches native listeners, no changes to the rows' own handlers. Users: the layers panel, the converter and combine page scrollers, the stream detail sidebar body. Scrolling with the wheel while a drag is in progress must also stay possible. Chromium delivers no wheel events during a native `draggable` drag (confirmed 2026-09-16 on two surfaces), so a list that needs the wheel mid-drag has to use a pointer-event drag instead of `draggable` (APP-40 plans that for the long lists). Treat the wheel as the requirement when designing a new drag surface, and the edge auto-scroll as the floor every drag surface meets.

### Anchored popovers (rule)

Any floating popup anchored to a point in the UI (marker edit popup, track color picker, clip handle popups, dropdown panels) **must keep itself fully inside its clipping container before it shows**: the viewport for portalled popovers, or the nearest `overflow-hidden` ancestor for inline ones. A popover that renders half-cut at a container edge is a bug, not a cosmetic nit (codified 2026-09-05 from the marker edit popup clipping at the timeline's ends). `<Tooltip>` already does this (side fallback + fit logic); it is the default choice for hover info, including `interactive` for hoverable content. Write a bespoke popover only when it needs focusable controls (inputs, swatch grids), and give it the clamp: measure after mount in a `useLayoutEffect` and shift the panel so it fits, keeping the logical anchor position (reference implementation: `MarkerEditPopup` in PlayerPage, which clamps against the strips wrapper via a `boundsRef`). For the common case, an inline dropdown menu under a button (`absolute top-full`), `hooks/useDropdownPlacement.ts` does the check: it returns `below` or `above` from the anchor and menu refs, and the caller swaps `top-full mt-*` for `bottom-full mb-*` (first user: the Assets options menu, 2026-09-16). Several older menus (the streams page filter menus, the date picker popup) still open below unconditionally and should adopt it.

**Timeline-anchored chrome snaps to device pixels (rule, 2026-09-07).** Anything positioned from a time value on the player timeline that has visible internal detail (edge handles, attached pills, edit popups) resolves its final position in pixels and rounds it through `devicePixelRatio` (`Math.round(v * dpr) / dpr`), never a bare percent `left` with `translateX(-50%)`. Percent-plus-translate lands on arbitrary sub-pixel offsets, so a frame step at full zoom-out moves the element by a fraction of a pixel and its contents re-rasterize with different anti-aliasing (the "swatch circles jitter" symptom). Two incidents now: the clip region edge handles (blurry/uneven 2px bars, IDEA-4 polish) and the marker edit popup (shimmering swatches, this rule). `devicePixelRatio` covers both OS scaling and the app's UI zoom, so whole CSS pixels are not enough. Point markers with no internal detail (the marker triangles) are exempt.

### Chips / badges (rule)

- **Chip border color matches its text color** (e.g. `text-accent-300` → `border-accent-300/40`). Don't pair a colored text with a neutral border.
- Tag chips: `text-[10px] px-1.5 py-0.5 rounded`. Merge-field chips: see `TemplateBodyEditor` exports (`MERGE_FIELD_CHIP_CLASS`).
- **File-class colors** (files grid `TaggedThumb`, and the Short and Clip badges in the Player and in video rows): they come from the tag palette, since a file class is a category like a tag. The video classes are the warm ones (`tag-red` Recording · `tag-pink` Clip · `tag-purple` Short · `tag-orange` Combined); images are cool (`tag-teal` selected thumbnail · gray alternates). `tag-blue` is held back for a later marker. SM-made files always show their tag statically; hover-only tags are for affordances on non-SM files (e.g. set-as-thumbnail).

---

## App-level rules (hard preferences)

- **No toast/snackbar notifications, ever.** For soft outcomes, stay silent or use persistent UI (inline status, icons, modal results). [established preference]
- **No OS/system notifications either.** Errors from background- or tray-initiated actions bring the main window up (`show()` + `focus()`) and surface IN-APP as a modal, same as the post-stream Twitch auto-update problem and tray launch-group failures. SM never speaks through the Windows notification center. (Cloud-provider download notifications from Synology/OneDrive are theirs, not ours.)
- **X closes, trash removes and deletes.** Three tiers: **Delete** (a real thing such as a file or a stream item is physically removed) → `Trash2`. **Remove** (a UI element is cleared from a list or process; nothing on disk changes) → `ListX`, the `gray` row-action tone, and a tooltip that says the file or data itself is untouched; the label is Clear for a finished entry (matching the list's Clear all) and Remove for one that has not run yet. Changed 2026-10-26 (CONV-25) from `Trash2` in red: the trash can and the red hover are the delete tier's, and a button that touches no file must not look like one that does. **Close/Dismiss** (menu, modal, sidebar, message) → X. The X icon is strictly a close/dismiss affordance, never use it for deletion or removal. (Codified 2026-07-31 from the palette swatch remove button; Remove tier added 2026-08-05 from the combine job rows.)
- **No secondary modals.** Never open a modal from inside a modal, use inline editing (turn the row into an editable form with Save/Cancel) instead.
- **No accordion inside an accordion (rule, 2026-12-12)**, for the reason a modal does not open over a modal. The rule bends where nesting is plainly the clearer layout: the theme editor's Color ramps section opens, and so does each ramp row in it.
- **Close buttons live where their open buttons are.** A button that exits a mode or closes a surface renders in the same place as the button that opened it (or as near as possible), swapping in while the mode is active: the user who just found the open button already knows where the exit is, which matters most the first time they use the feature. Style the close state with the red close-button chrome (like Close Session) so it reads as an exit, not a second feature, and keep the mode's OWN icon with a small X badge at its lower-right corner (`ModeCloseIcon` in PlayerPage: 9px X, strokeWidth 3.5, `bg-surface-800 rounded-full text-danger-300` disc); the badge is what says "this now closes what it opened" when a collapsed sidebar leaves no room for the label. Canonical instances: the player sidebar's Start/Stop Clipping slot and Open/Close Multi-track Audio slot (PLR-13, 2026-09-05); the clip toolbar deliberately carries no duplicate stop button.
- **Frameless titlebar, `top-10` rule (CRITICAL).** The window is `frame:false`; the window controls sit in the top ~40px. All VISIBLE fixed overlays/backdrops/drawers MUST use `top-10` (e.g. `fixed inset-x-0 bottom-0 top-10`; the Modal overlay is the reference), **never** `inset-0`/`top-0`, or they cover the min/max/close controls. Exempt: the transparent click-away layers behind small pickers and filter menus (`fixed inset-0` with no background, six sites as of 2026-09-10). Those paint nothing, and dismissing the picker on the first click anywhere, window controls included, is the intended behavior.
- **Long writes land under a temporary name and are verified before they take their final name (rule, 2026-10-06).** Every ffmpeg output into a user folder (converter, archive swap, clip export, Combine) is written as `<final>.tmp` with the container passed explicitly, read back (`services/mediaOutput.ts`: parses, finalized, duration as expected) and only then renamed into place in one step. Sync clients skip `*.tmp` by default, so nothing half-built is ever uploaded; a failed check keeps the `.tmp` and reports. Nothing is deleted on the strength of a rename having succeeded: the archive swap removes the original only after the replacement verified. A new long-write path uses this module; a new short write (metadata, settings) uses the atomic temp-and-rename the stores already have.
- **Every ffmpeg child is registered (rule, 2026-10-12).** A spawn site calls `trackChild` (`services/ffmpegChildren.ts`) with the thing in SM's own state that wants the child running (a converter job, the Combine run, the relay) and how to ask whether it still does. The registry kills everything at quit and sweeps a child whose owner has read as gone on two checks a few seconds apart; only SM's bookkeeping is consulted, never the machine's process list. Cancel paths assume the kill can miss: fluent-ffmpeg's `kill()` is a no-op until its child exists, and a job's status is re-checked after every `await` before anything spawns (CONV-17).
- **Offload is gated by the platform's own bookkeeping (rule, 2026-10-20).** Before a dehydrate, the offload script reads the placeholder's info (`CfGetPlaceholderInfo`): a file the sync client has not finished uploading, or whose registered cloud-copy size differs from the file's length, is refused with the reason on its row and stays local; the dehydrate never runs on it, and a refusal retries only on the user's click. The converter's abort-by-dehydrate does not run the gate. The measurements behind it (Synology hydrates the whole file for any range request, so a tail check costs a download; what the placeholder fields do during a slow write) are in SYNC-8 and `scripts/probe-cf-placeholder.ps1`.
- **Logs are plain files a person can read (rule, 2026-10-23).** Everything the app writes as a log goes through `services/appLogs.ts` into `logs` under the config directory, as a `.log` file named for the app and its contents (`sm-conversion-history.log`). A log opens with a few `#` lines saying what it is, for whoever finds the file without the app, then holds indented JSON records separated by blank lines, so the file reads in a text editor and still parses record by record. Writes follow the `_meta.json` shape: every record is flushed to disk as it is appended, and the launch-time rewrite (header refresh, retention) goes through a flushed temp sibling renamed over the file. Logs stay on the user's machine.
- **Every image has a fallback (rule, 2026-10-24).** The browser's broken-image glyph never shows. An `<img>` whose source can fail (a remote URL, a cloud placeholder, a file that may be gone) renders a placeholder box in its place when it has no source or its load fails (`onError`): the same box the stream rows use when a thumbnail is missing (`ThumbImage`), or the host's own placeholder with an icon. Remote lists ask for the size they draw (a 72 px row loads the 320 px thumbnail, not the 1280 px one). Sweep ticket: APP-57.
- **Stream navigation group (rule, 2026-10-26, NAV-2)**: `StreamNavButtons` is the one component for prev and next stream, the episode picker and the episode pair, wherever they appear (the streams sidebar, the player's block and rail, the thumbnail editor's top bar, the link picker). One size and look everywhere, the sidebar's chrome as the reference, on a slightly darker rounded field; a variant sets only the tooltip side and the rail's column layout. All five buttons are always drawn, disabled when there is nothing to walk, and a caller whose list has not resolved yet passes `pending` so the group holds its place from the first frame.
- **A button clicked more than once stays where it was (rule, 2026-10-25).** Whenever possible, when a button might be clicked several times in a row, its location stays the same so the user does not have to reposition the cursor to repeat the action. A control that is sometimes unavailable renders disabled rather than disappearing, and nothing conditional sits before it in its row or group. Canonical: `StreamNavButtons` draws all five buttons (stream pair, picker, episode pair) on every stream, disabled where there is nothing to walk; the episode pair used to vanish on a stream without a series and moved the stream pair.
- **Dark theme only.** No light mode.
- **Errors surface inline**, not via toasts (consistent with no-toast rule), e.g. the AI hint lines turn red with the message.
- **Build/environment naming (rule).** Two independent axes, three terms, never say just "dev":
  - **Release build**: packaged from `master`. Ships NO markers: no `_DEV` name, normal icon, no sidebar chips. This absence is a guarantee, enforced by `scripts/dist.cjs` (only non-master builds get dev markers).
  - **Dev build**: packaged from any non-master branch (`npm run dist` on `dev`). `_DEV` artifact name, yellow dev icon, accent-colored **branch chip** (GitBranch icon + branch name, from the shipped `dev-branch.txt` marker).
  - **Dev server**: running unpackaged via `npm run dev` (electron-vite), any branch. Amber **`server` chip** (`import.meta.env.DEV`, label kept short for the collapsed sidebar); the branch chip also shows when the checkout isn't on master.
  - Chip colors are reserved: **accent = git branch**, **amber = environment**. The chips live on their own row under the version line (they made the version row too wide inline); each chip carries its own explanatory tooltip, and the About modal spells out both states.

---

## Recurring patterns

- **Page header**: match the streams page: `text-lg font-semibold` `h1` (icons and status chips inline with `flex items-center gap-2`) + `text-xs text-gray-400` subtitle, in a `px-6 py-4 border-b border-white/5` band. Reference: the `Streams` header in `StreamsPage.tsx` (search for the `h1`); all ten pages use the same two class strings, so read the live one rather than a pasted copy that would drift.
- **Bulleted/numbered lists**: `list-disc list-outside ps-4` (plus a `marker:` color), never `list-inside`: inside markers make wrapped lines return flush left instead of hanging under the text (codified 2026-09-06 from the setup wizard's lists). (Audited 2026-09-10: zero `list-inside` in the renderer.)
- **Loading states**: spinner (`Loader2 animate-spin`) + reserved height (min-height to prevent content jump), never a bare "Loading…" text node.
- **Empty states**: no unified standard yet (open decision, last section). Current practice: centered `text-gray-400 text-sm` message, with an icon and a CTA button where an action exists.
- **AI suggestion hint line**: `text-[10px] text-gray-400`, states: idle "Ctrl+Space for AI suggestion" / loading spinner+"Generating…" / "Tab to accept · Esc to dismiss" / error (red, `AlertTriangle` + message). Pattern lives in `useFieldSuggestion` + `TemplateBodyEditor`.
- **Platform icons by field label**: `<Youtube size={11} className="text-youtube-400/70" />`, `<Twitch size={11} className="text-twitch-400/70" />` to mark which platform a field targets.
- **Collapsible panels/sections (rule)**: the collapse chevron sits on the **LEFT, before the panel title/content** (ChevronDown = expanded, ChevronRight = collapsed), never on the right. Collapsed keeps a constant-height header; include a summary line where it's useful (e.g. the files grid's file-class counts). Collapse state is a persisted UI pref (`localStorage`), global rather than per-item. Two size variants: **in a control row** (files grid), the button matches its sibling buttons' box exactly (it's the row-height anchor); **in a panel header** (Assets panel), it fills the row's FULL height, flush to the left edge, square aspect, no rounded corners: an easy large hit target. Header gotcha: if the header's bottom border is conditional on collapse, keep it always present and swap to `border-transparent` when collapsed; removing it changes the border-box and nudges the full-height chevron by 1px.
- **Panel-header icon buttons (rule)**: action buttons in a panel header (asset sources, palette edit/add) get REAL button chrome so they don't read as decorative icons: `p-1 rounded-md border` with idle `bg-surface-900 border-white/10 text-gray-400` and hover `text-gray-200 border-white/25 bg-hover`; glyph ~13px. An active/toggled state may recolor the whole treatment (e.g. the palette pencil's amber edit-mode state) but keeps the same box. Purely decorative panel icons (the 11px icon next to the title) stay bare; the chrome is what separates "button" from "label icon". Segmented controls in headers (Layers' Edit/Preview) already carry `bg-surface-900 border` chrome and are consistent by construction.
- **Sidebar governor toggles (rule)**: in the stream-detail sidebar, a checkbox that OWNS an adjacent field or push behavior (Series numbering, Twitch title/category overrides) renders as a `TogglePill` in its segment form, not a square checkbox. Chrome, variants and the choosing rule are in the TogglePill entry under Components.
- **Duplicating user-named items (rule, LNCH-2)**: a Duplicate action copies the item's content exactly (children get FRESH internal ids so per-child state never cross-links original and copy), names the copy `<source name> - Copy` (plain hyphen, matching Windows' own convention; repeatable: duplicating a copy appends again), inserts it immediately after its source in the list, and selects/opens it. Selection-adjacent state that points AT an item (a pin, a default) is not copied. Applies to launcher groups, template/tag duplicates (STR-12), and future duplicate buttons. Known exception: thumbnail variants keep their fixed generated name regardless.
- **Local z-index ladders get `isolate`**: a component that stacks many internal layers (the player timeline: hit areas, region chrome, marker layer, popups) puts `isolate` on its positioned container so those z values order elements INSIDE it only. Without it they compete in the root stacking context and can outrank app-level overlays (the Modal overlay is z-50; timeline markers at z-65 rendered above a modal backdrop, codified 2026-09-06). Rule of thumb: any z value above 50 inside page content is a bug unless an `isolate` ancestor contains it.
- **Persistent vs conditional pages**: Streams, Player, Converter, Combine and Thumbnails stay mounted behind a `hidden` wrapper to preserve state and receive an `isVisible` prop; Templates, Rules, Launcher, Integrations and Settings are conditionally rendered. Gotcha for the mounted five: anything that needs focus or real layout size (canvas resamples, autofocus, measurements) must key off `isVisible`, not mount. All pages sit inside `PageErrorBoundary` (App.tsx).
- **Files grid archived marker (rule, 2026-10-16)**: the emerald `Archive` icon for a file that carries the archive tag lives in the thumbnail's tag tray (the Recording / Clip / Short / Combined badge) for every kind of video, with the tooltip "Archived by Stream Manager"; never beside the filename. One place, one meaning. A file the converter wrote (a conversion, clip export or combine) carries the converter's `Zap` bolt in the same slot, in the tray's own text color, tooltip "Converted by Stream Manager"; an archived file keeps the archive icon alone, since the archive implies the conversion (STR-40, 2026-10-26). The verdict comes from the file's container tags at probe time and is recorded on its videoMap entry in `_meta.json`, so an offloaded placeholder keeps its mark.
- **Conversion row stats (2026-10-16)**: converter and Combine rows read `N%  Elapsed: m:ss  Remaining: m:ss  Final size: ~X (Y% of source)`; "Final size: estimating…" below 5 percent; the source size sits beside the source name and the growing output size beside the output name, both `text-[11px] text-gray-500 tabular-nums shrink-0` so they survive name truncation; a pause holds the values rather than replacing them with a word.
- **Streams list columns**: `table-fixed`; the thumbnail column is user-resizable via the drag handle on any thumbnail cell (85 to 170px, persisted as `config.listThumbWidth`); video count `w-[44px]`; date `w-[220px]`; then container-query columns that reveal as the list widens: type `min-w-[120px]` at `@xl`, topics `min-w-[120px]` at `@3xl`, notes `min-w-[100px]` at `@5xl`, actions `min-w-[160px]` (label at `@xl`). Cells `px-2 py-2 align-middle`. The detail sidebar OVERLAYS the list rather than shrinking it, so hidden columns keep their cell boxes and only hide their contents.

---

## Open decisions (re-verified 2026-09-10)

Still true in the code; each needs a call, then a small alignment pass. A recommendation is attached where the audit suggested one.

1. **Placeholder color:** `Input`/`Textarea`/`Select` use `placeholder-gray-600`; `NumberInput` uses `placeholder-gray-500`. Recommendation: `gray-500` everywhere (the contrast-floor rule already treats `gray-600` as the last stop).
2. **Focus treatment:** `Input`/`Textarea`/`Select` use `focus:ring-2 ring-accent-500/50 + border`; `NumberInput` is border-only. Recommendation: keep border-only for NumberInput when it is a segment of a lockup (a ring would overlap its neighbors) and add the ring when it stands alone; document that as the rule.
3. **Field text size:** standard fields `text-sm`; `NumberInput` `text-xs`. Recommendation: accept as intentional (dense inline control), already noted in its entry above; close this item.
4. **Field label color:** primitive labels are `text-gray-300`; many page/sidebar labels use `text-gray-400`. Recommendation: `gray-300` for labels of editable fields, `gray-400` for read-only metadata labels; audit the sidebar `MetaRow` labels against that.
5. **Select usage:** the `Select` primitive vs raw themed `<select>` + `ChevronDown` (28 sites in 12 files). Recommendation: give the primitive whatever the raw sites needed (compact size, inline variant), then migrate; ties in with APP-29 (dropdown padding mismatch).
6. **Button default variant** is `secondary`. Confirmed by usage: every primary action passes `variant="primary"` explicitly. Recommendation: keep, close this item.
7. **Canonical spacing scale** (gap-1/2/3 per layout context): not yet decided.
8. **Empty-state standard** (icon + message + optional CTA): not yet unified across thumbnails, launcher and streams.
9. **Tooltip trigger default**: resolved 2026-09-10 (APP-27), the default is `flex`; see the Tooltip entry. Kept here until the change has been through a release sweep.
