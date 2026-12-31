# Color catalog | Stream Manager

Every use of color in the app, sorted by what the color is for. This is the groundwork for themes (APP-15, feeding APP-14). It describes the app as it is and changes nothing.

Scanned 2026-12-09, after the old streams page file (`legacyStreamsShared.tsx`, mostly dead code) was removed: the renderer, main, preload and shared sources (194 files; 78 of them hold color). Counts come from a script that reads Tailwind color classes, bracketed class values, hex values, `rgb()` and `rgba()` values, CSS variables and named colors. Meanings were read from the lines themselves; for the large hues a sample of the lines was read, not every one.

## At a glance

| What | Count |
|---|---|
| Color uses in total | 4,643 |
| Tailwind color classes | 4,420 |
| Distinct pairs of property and color (for example `border-white/10`) | 519 |
| Pairs used 20 times or more | 30, covering 3,230 uses (73%) |
| Pairs used exactly once | 279 |
| Values written outside Tailwind classes (hex, `rgb()`, bracketed classes) | about 175 |

By state: 3,593 resting, 718 hover, 92 focus, 17 other.

Where the color lives: `ThumbnailPage.tsx` 748, `StreamsPage.tsx` 608, `PlayerPage.tsx` 502, `IntegrationsPage.tsx` 177, `tagColors.ts` 152, `SettingsPage.tsx` 146, `App.tsx` 134, `LauncherPage.tsx` 132, `ManageTagsModal.tsx` 130. The other 69 files hold under 130 each.

### By color family

Counts leave out the tag palette (`constants/tagColors.ts` then, `src/shared/tagPalette.ts` since 2026-12-31), which is user content and listed under "Not themed".

| Family | Uses | Files | Mostly used as |
|---|---|---|---|
| `gray` | 1,655 | 64 | text (the whole neutral text ramp). Since 2026-12-13 the ramp is `text`, and text draws with the names of its strengths (`text-strong`, `text-primary`, `text-label`, `text-secondary`, `text-muted`, `text-faint`), so every `text-gray-N` below reads as one of those in the code. Since 2026-12-16 the ramp is built from three colors; its `400` to `700` became `500` to `800` in the few places that use a shade directly |
| `white` | 797 | 57 | borders (416) and translucent fills (321), with alpha |
| `accent` (own token) | 516 | 50 | text, fills, borders, focus rings. Since 2026-12-16 the ramp is built from three colors: 500 as it was, 800 (the primary button) within 3 of 255 per channel, the rest within 14 except 950, which no class uses any more |
| `red` | 289 | 39 | danger |
| `navy` (own token) | 262 | 51 | backgrounds |
| `amber` | 203 | 24 | warnings |
| `blue` | 158 | 19 | info, push direction, clip regions |
| `green` | 88 | 27 | success |
| `yellow` | 83 | 16 | paused, warning icons, Dev Tools |
| `transparent` | 70 | 17 | resets and placeholders |
| `black` | 50 | 9 | scrims over media, shadows |
| `teal` | 28 | 6 | upcoming streams |
| `orange` | 24 | 5 | changed on YouTube, combined files, locked clip region |
| `twitch` (own token) | 16 | 5 | Twitch brand |
| `pink` | 14 | 6 | clip files, offload, live |
| `cyan` | 11 | 4 | cloud download activity |
| `emerald` | 6 | 3 | recommended, archived |
| `violet` | 4 | 1 | short files |
| `surface` (own token) | 3 | 2 | secondary button fill |
| `claude` (own token) | 2 | 2 | Claude brand |
| `sky` | 1 | 1 | one Converter label |

The app's own tokens (`navy`, `surface`, `accent`) carry 781 of the 4,280 classes outside the tag palette, about 18%. The neutral text is Tailwind's `gray`, and the borders and hover tints are `white` with alpha.

## Roles

### Surfaces

Since 2026-12-12 `navy` and the old `surface` shades are one family, `surface` (500 to 900; a shade 650 held the secondary button's hover until the buttons took the hover layer the same day), so every `navy-N` below reads `surface-N` in the code. Since 2026-12-13 that family is a ramp built from three colors with all eleven shades (500 as it was, 600 to 900 within 3 of 255 per channel), and the buttons take their colors from the theme's `buttons` settings, so the button rows below show what Slate's settings produce. The named surfaces and the overlay color are shades of that ramp too (page is Surfaces 900, the lines are Surfaces 50), so the whites and blacks at an opacity below are those shades now; and the tag palette's Slate color, the only use of `slate`, takes `gray` shades. Since 2026-12-11 these surfaces have names of their own (`page`, `sidebar`, `panel`, `card`, `field`, `well`, `tray`; see the style guide), and 226 of the 266 `navy` uses carry one. The table is the list as scanned.

Later the same day all of these became steps of one overlay (a color, a line intensity, a fill intensity, a hover offset; see the style guide), the two hover strengths became one, and the in-between white fills took names. The shared Button then took the hover as a layer over its own color (`hover-layer`, see the style guide), so its variants no longer swap to a hover color of their own; the same evening the hand-written hover colors followed (91 class lists), Fill moved from the overlay to the surfaces as a see-through color, and the three fill-hover names went away. Before that: since 2026-12-12 the hover tints and resting fills at exactly 5% and 10% are four named colors (`hover`, `hover-strong`, `fill`, `fill-soft`; see the style guide), and thin dividers drawn as fills use the line names. Other strengths are still white. The table is the list as scanned.

| Role | Carried by | Uses |
|---|---|---|
| App background | `bg-navy-900` | 129 |
| Form field fill | `bg-navy-900` again | about four in ten of the lines above |
| Elevated background (sidebars, bars) | `bg-navy-800` | 55 |
| Panel, modal body | `bg-navy-700` | 26 |
| Raised surface | `bg-navy-600` 2, `bg-surface-100` 2, `bg-surface-200` 1 | 5 |
| See-through navy (sticky headers, covers over content) | `navy-900/70` 16, `navy-900/50` 5, `navy-700/80` 3, and more steps | 44 |
| Hover tint | `hover:bg-white/5` 127, `hover:bg-white/10` 66, and others | 208 |
| Faint resting fill (chips, wells, rows) | `bg-white/10` 58, `bg-white/5` 34, `white/[0.03]` 6, `white/[0.04]` 5, and others | 113 |

### Text

| Role | Carried by | Uses |
|---|---|---|
| Secondary text and most icons | `text-gray-400` | 860 |
| Primary text | `text-gray-200` | 337 (130 as a hover target) |
| Labels | `text-gray-300` | 300 |
| Muted, placeholder, disabled | `text-gray-500` 79, `text-gray-600` 17 | 96 |
| Strong text | `text-gray-100` 35, `text-white` 53 | 88 |
| Accent text (active, highlighted, links) | `accent-300` 71, `accent-200` 52, `accent-400` 37, with a few alpha steps | 176 |

Since 2026-12-12 the strong-text uses (18) are `text-strong`, a named color; the uses on a solid color and over media stay `text-white`, and white itself is no longer a theme color. As scanned: `text-white` does three jobs: about 23 uses sit on a solid color (check marks, the primary button, toggle pills), about 15 sit over media or a black badge, and about 15 are the strongest text on a normal surface (modal titles, hover on gray text). A light theme needs the three told apart.

### Borders and dividers

Since 2026-12-12 the white borders up to 30% are three named colors (`line`, `line-soft`, `line-strong`; see the style guide). The table is the list as scanned.

| Role | Carried by | Uses |
|---|---|---|
| Standard border | `border-white/10` | 231 |
| Subtle border, dividers | `border-white/5` | 130 |
| Stronger or hover border | `white/20` 24, `white/15` 6, `white/25` 6, `white/50` 6, `white/30` 4 | 55 |
| Accent border (focus, selected) | `accent-500/50` 26, `accent-500` 8, `accent-700` 7, and many alpha steps | 90 |
| Status border | `red-500/30` 14, `amber-500/30` 13, `blue-400/40` 8, and many more | 159 |

Borders hold a long tail: 131 distinct colors across 730 uses (tag palette included).

### Focus rings

`ring-accent-500/50` 54 and `ring-accent-500/40` 10 are the focus ring. `ring-red-500/40` 3 is the danger variant. 96 ring uses in total.

### Accent

| Role | Carried by |
|---|---|
| Primary button | `bg-accent-800`, hover `accent-700`, `text-white`, `shadow-accent-900/30` |
| Selected or active fill | `accent-600/30` 19, `accent-600/25` 18, `accent-600/20` 15, `accent-600/15` 8 |
| Solid marks (drop indicators, progress, resize edge) | `bg-accent-500` 19 |
| Native control tint | `accent-accent-500` 4, `accent-accent-600` 4 |
| Sliders and the playhead | values in `assets/index.css` (see "Values outside Tailwind") |

### Hues and what they mean

| Hue | Meaning in the app |
|---|---|
| red | Danger: errors, destructive actions, the close-button hover. Also YouTube's brand color (`red-400`) and the Recording file class |
| amber | Warning: cautions, things that need attention, an unhealthy status dot, a limit reached |
| yellow | Paused work, warning icons, "Sync failed", and the Dev Tools marker (`yellow-600`) |
| green | Success: done, healthy, connected |
| emerald | Recommended encoder, "archived by Stream Manager", the onboarding "ok" note |
| blue | Info notes, the push direction ("ready to push"), clip regions in the player (75 of its uses), checked filter boxes, cloud download in progress |
| teal | Upcoming streams (scheduled, not aired yet), and the selected thumbnail image in the files grid |
| cyan | Cloud download activity |
| pink | The Clip file class, offload, live |
| orange | Changed on YouTube (the pull direction), the Combined file class, a locked clip region |
| violet | The Short file class |
| sky | One Converter label |

A status color usually arrives as a set: light text (`red-300`, `amber-200`), a dark see-through fill (`red-900/30`, `amber-500/10`) and a see-through border (`red-500/30`). The set assumes a dark background.

The files grid has its own small palette for file classes (`streams/StreamFilesGrid.tsx`): red for a Recording, pink for a Clip, violet for a Short, orange for a Combined file, teal for the selected thumbnail image, neutral for the other images. Blue is held back there for a later marker. Since 2026-12-31 these colors are one map in `src/shared/tagPalette.ts`, which the files grid and the video rows share.

### Uses by purpose (sorted 2026-12-12)

Since the same day the ramps are named by these purposes: `danger` (red), `caution` (amber, with yellow's warnings, paused and Dev Tools marks), `success` (green, emerald), `info` (blue, shown as Tools/Info), `cloud` (cyan, sky and the downloads that were blue), `upcoming` (teal), `changed` (orange), `defaults` (yellow, the stars only) and `misc` (purple, with offload). Live is `danger`. The file classes and the Short and Clip badges use tag palette colors. Pink, violet, emerald and sky are gone as ramps. The tables above and below name the colors as they were when scanned.

Every use of a color ramp outside the tag palette, read line by line and sorted by what it means. Counts are classes and are approximate where a line carries several. This is the basis for naming the ramps by use (APP-14).

| Purpose | Drawn with today | Uses |
|---|---|---|
| Danger: errors, destructive actions, a muted track, the close button under the pointer | red | about 270 |
| Caution: warnings, limits, starting or offline states, an update waiting, unsaved marks | amber, and yellow for the same job | about 195 + 50 |
| Success: done, connected, healthy, streaming, archived, recommended | green, emerald | 92 + 6 |
| Info notes, Imported | blue | about 12 |
| Clip mode in the Player, clip counts, the short kind | blue | about 80 |
| Ready to push (changed here since the last sync) | blue | about 15 |
| Marks for on or changed: an active filter, a checked box, a changed-setting dot, the current or suggested choice | blue | about 19 |
| Today's stream that has not aired yet (row tint) | blue | 6 |
| Cloud download in progress | blue, cyan and sky, by place | about 15 + 12 + 1 |
| Offload | pink | about 4 |
| Upcoming: scheduled, not aired yet | teal | about 20 |
| Changed on YouTube (pull), and a locked clip region | orange | about 17 + 2 |
| Live | pink | 3 |
| Paused work | yellow | about 9 |
| Stars: default, favorite, startup page | yellow and amber, by place | about 6 + 5 |
| Dev Tools marks | yellow | about 8 |
| File classes in the files grid: Recording, Clip, Short, Combined, selected thumbnail, one held back | red, pink, violet, orange, teal, blue | 4 each |
| Merge-field selection, the Help pulse, the conflict pulse (plain CSS and inline) | purple | 7 |

Things the sort brought out: a cloud download is blue in some places, cyan in others and sky in one; a warning is amber or yellow depending on the file; a Short is violet in the files grid and blue in the Player and the video rows; pink means a Clip, live and offload; and blue does six unrelated jobs.

### Over media

Controls and badges that sit on a video frame or a thumbnail: 44 `bg-black` uses (`black/60` 17, `black/50` 6, `black/70` 4, solid black as the video letterbox) with white text or icons on top. These read the same in any theme, since the picture underneath does not change.

The modal backdrop is `bg-black/60 backdrop-blur-sm`, in `Modal.tsx` and written out again in four more places (three in `ThumbnailPage.tsx`, one in `streams/Lightbox.tsx`).

### Shadows

46 shadows use Tailwind's default black (`shadow-lg` and friends), 8 name a color (`shadow-black/50`, `shadow-accent-900/30`), and 5 are bracketed glows in the player.

## Not themed

These hold color that belongs to the user's content or to someone else's brand.

- **Tag palette** (`constants/tagColors.ts` at the time of the count, 152 uses): tag chips, audio track colors, waveform fills. Since APP-19 (2026-12-31) the one list of its colors and of their looks is `src/shared/tagPalette.ts`. Until 2026-12-12 it drew on the color ramps, the accent and the text ramp, so it did follow a theme; since then its colors are a section of their own in the theme file (`tags`, one color per tag color, its shades worked out from that color and used as `tag-<name>-<shade>`).
- **Thumbnail editor content**: layer fills and strokes, the swatch list, the gradient tool, and the YouTube preview mockups, which copy YouTube's own colors (`#0f0f0f`, `#606060`, `#aaaaaa`).
- **Brand colors**: `twitch-*` (16), `claude-*` (2), YouTube red, and the logo gradient in the splash screen. YouTube's red was the themed `red-400` until 2026-12-12; it is `youtube-*` now, fixed like the other two.
- **Video surfaces**: the black behind a video, in the player, the pop-out window and `popup.html`.
- **The sign-in result page** (`src/main/services/oauthCallbackPage.ts`): it opens in the user's browser and carries its own copy of the navy colors. It stays dark and does not follow the theme (decided 2026-12-21).
- **The API quota color** (`lib/quotaColor.ts`): computed from a number.

## Values outside Tailwind

Each of these needs its own line of attention when the tokens become switchable, since no class change reaches them. The table is the list as scanned.

Since the token step (2026-12-09) these read theme variables: every `assets/index.css` row, `theme.ts` (it takes its values from the theme file), the `PlayerPage.tsx` and `StreamsPage.tsx` rows, and the white in `ui/VideoThumb.tsx`. Still literal after the token step: the splash screen, the window background, `#171c2b` in `ui/VideoThumb.tsx`, the gray chevron drawn into `.select-themed`, and every `ThumbnailPage.tsx` row. Since then (state 2026-12-21): the splash and the window background take the saved theme's colors (APP-86), `ui/VideoThumb.tsx` holds no literal color, the chevron is drawn from the theme's secondary text color (APP-92), and the checkerboards follow a light or a dark page. What is left in `ThumbnailPage.tsx` is the user's content and the tools drawn on it.

| Where | Value | What it is |
|---|---|---|
| `assets/index.css` 59 to 64 | six variables (`--color-bg`, `--color-bg-elevated`, `--color-panel`, `--color-text`, `--color-accent`, `--color-accent-light`) | the base colors for plain CSS |
| `src/renderer/src/theme.ts` | the same six, as strings | for canvas drawing; only `ThumbnailPage.tsx` imports it |
| `src/renderer/index.html` 12, 13, 42, 68, 78, 79 | two of the six again, plus grays and a red | the splash screen, shown before the app's CSS loads |
| `src/main/index.ts` 136 | `#1a1a2e` | the window's background before the page paints |
| `assets/index.css` 100, 104, 131, 239 | white at 10 to 20% | scrollbars, slider track, one more faint fill |
| `assets/index.css` 149, 163 to 166, 200 | `#c9d5e3`, `rgba(224, 231, 240, …)` | slider thumb, the playhead line, the save button's attention outline (accent-500 and accent-400) |
| `assets/index.css` 182, 186, 292 | yellow, white and purple pulse colors | the pulsing dot animation |
| `assets/index.css` 249 to 298 | `rgb()` copies of gray-500, purple-800/400/100, red-800/400/100, gray-200/100 | merge-field chips in the template editor |
| `PlayerPage.tsx` 5473 | `#c9d5e3` and white at 10% | the filled part of a slider in the player |
| `PlayerPage.tsx` 4791, 5764, 5779 | bracketed shadows | a white glow, the blue edge glow of a clip region |
| `StreamsPage.tsx` 7949, 9677, 10405 | blue, orange, purple, gray at 70% | the pulse colors of the sync dots, the same four values in three places |
| `ui/VideoThumb.tsx` 31 to 34 | `#171c2b` and white at 6% | the placeholder pattern behind a missing thumbnail |
| `ThumbnailPage.tsx` 305, 306, 10861 | `#13131f`, `#1c1c28` | the transparency checkerboard |
| `ThumbnailPage.tsx` 2427 | `#3d4257`, `#23283c` | a second checkerboard |
| `ThumbnailPage.tsx` 3672, 3673 | `rgb(0,161,255)` | the selection outline on the canvas |
| `ThumbnailPage.tsx` 1596, 4769, 8966, 8864 | amber, violet, white at 12% | helper outlines on the canvas, the canvas edge line, the missing-font marker |

## What this means for themes

1. **The Tailwind config carries the whole change.** `gray`, `white` and each hue are defined there through CSS variables, the same way as `navy` and `accent`, so the classes in the 78 files follow a theme without being edited (`black` stays literal). Done in the token step (2026-12-09): the built stylesheet came out the same, rule for rule.
2. **A theme defines ramps, not single colors.** In use today: `navy` 5 shades, `accent` 10, `gray` 7 (100 to 700), plus white, black and a dozen hues with up to 10 shades each.
3. **Some classes do more than one job.** `bg-navy-900` is the page and the form field. `text-white` is on-color text, over-media text and strong text. `white/10` is a border and a fill. `text-gray-400` is text and icons. Where a theme needs the jobs to differ, the class has to be split first.
4. **Dark is assumed in many places.** White overlays for borders and fills (737 uses) disappear on a light background, and the status sets pair light text with dark fills.
5. **The tail is long.** 279 pairs appear once, many of them one more alpha step of a color that already has several (`accent-500/25`, `/35`, `/45`). They can stay as they are for the token step.

## Mismatches met on the way

Found while reading. They are handled inside the theme work (APP-14); the state on 2026-12-21 is in brackets.

- The window background in `src/main/index.ts` (`#1a1a2e`) does not match the app background (`#0a0f1a`). [resolved by APP-86: the window takes the saved theme's color]
- The thumbnail editor's checkerboards use values from before the current slate palette. [resolved: one checkerboard, in a dark and a light form that follows the page]
- `text-twitch-200` in `PostStreamTwitchModal.tsx` names a shade the config does not define, so the class does nothing. [fixed 2026-12-21: `text-twitch-300`]
- The style guide listed `surface-100` to `surface-400` as the button and input fills. In the code they sit on secondary buttons only; inputs use `navy-900`. [style guide corrected]
- Yellow and amber both carry warnings. [resolved: no class names either; warnings are `caution`]
- The six base colors were written in three files, and the sync dot pulse colors in three places of one file. [`index.css` and `theme.ts` now read the theme file, and the pulse colors read theme variables; the splash screen keeps its own copy]
- The `theme` setting in `src/shared/config.ts` is read by nothing. [resolved: it is the theme picker's setting]
