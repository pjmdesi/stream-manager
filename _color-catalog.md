# Color catalog | Stream Manager

Every use of color in the app, sorted by what the color is for. This is the groundwork for themes (APP-15, feeding APP-14). It describes the app as it is and changes nothing.

Scanned 2026-12-09 at commit 6c3b3e0: the renderer, main, preload and shared sources (188 files; 73 of them hold color). Counts come from a script that reads Tailwind color classes, bracketed class values, hex values, `rgb()` and `rgba()` values, CSS variables and named colors. Meanings were read from the lines themselves; for the large hues a sample of the lines was read, not every one.

## At a glance

| What | Count |
|---|---|
| Color uses in total | 5,393 |
| Tailwind color classes | 5,169 |
| Distinct pairs of property and color (for example `border-white/10`) | 552 |
| Pairs used 20 times or more | 35, covering 3,848 uses (74%) |
| Pairs used exactly once | 275 |
| Values written outside Tailwind classes (hex, `rgb()`, bracketed classes) | about 175 |

By state: 4,175 resting, 866 hover, 111 focus, 17 other.

Where the color lives: `legacyStreamsShared.tsx` 860, `ThumbnailPage.tsx` 748, `StreamsPage.tsx` 608, `PlayerPage.tsx` 502, `IntegrationsPage.tsx` 177, `tagColors.ts` 152, `SettingsPage.tsx` 146, `App.tsx` 134. The other 65 files hold under 135 each.

### By color family

Counts leave out the tag palette (`constants/tagColors.ts`), which is user content and listed under "Not themed".

| Family | Uses | Files | Mostly used as |
|---|---|---|---|
| `gray` | 1,938 | 60 | text (the whole neutral text ramp) |
| `white` | 927 | 53 | borders (486) and translucent fills (372), with alpha |
| `accent` (own token) | 593 | 47 | text, fills, borders, focus rings |
| `red` | 368 | 37 | danger |
| `navy` (own token) | 311 | 48 | backgrounds |
| `amber` | 214 | 24 | warnings |
| `blue` | 183 | 20 | info, push direction, clip regions |
| `green` | 109 | 27 | success |
| `yellow` | 96 | 16 | paused, warning icons, Dev Tools |
| `transparent` | 83 | 17 | resets and placeholders |
| `black` | 61 | 9 | scrims over media, shadows |
| `teal` | 51 | 7 | upcoming streams |
| `orange` | 24 | 5 | changed on YouTube, combined files, locked clip region |
| `twitch` (own token) | 22 | 6 | Twitch brand |
| `pink` | 16 | 7 | clip files, offload, live |
| `cyan` | 13 | 5 | cloud download activity |
| `surface` (own token) | 7 | 3 | secondary button fill |
| `emerald` | 6 | 3 | recommended, archived |
| `violet` | 4 | 1 | short files |
| `claude` (own token) | 2 | 2 | Claude brand |
| `sky` | 1 | 1 | one Converter label |

The app's own tokens (`navy`, `surface`, `accent`) carry 911 of the 5,029 classes outside the tag palette, about 18%. The neutral text is Tailwind's `gray`, and the borders and hover tints are `white` with alpha.

## Roles

### Surfaces

| Role | Carried by | Uses |
|---|---|---|
| App background | `bg-navy-900` | 156 |
| Form field fill | `bg-navy-900` again | about half of the lines above |
| Elevated background (sidebars, bars) | `bg-navy-800` | 55 |
| Panel, modal body | `bg-navy-700` | 32 |
| Raised surface | `bg-navy-600` 4, `bg-surface-100` 4, `bg-surface-200` 3 | 11 |
| See-through navy (sticky headers, covers over content) | `navy-900/70` 16, `navy-700/80` 7, `navy-900/50` 5, `navy-700/60` 5, and more steps | 58 |
| Hover tint | `hover:bg-white/5` 154, `hover:bg-white/10` 68, and others | 240 |
| Faint resting fill (chips, wells, rows) | `bg-white/10` 63, `bg-white/5` 39, `white/[0.03]` 6, `white/[0.04]` 5, and others | 132 |

### Text

| Role | Carried by | Uses |
|---|---|---|
| Secondary text and most icons | `text-gray-400` | 1,039 |
| Primary text | `text-gray-200` | 379 (135 as a hover target) |
| Labels | `text-gray-300` | 340 |
| Muted, placeholder, disabled | `text-gray-500` 84, `text-gray-600` 22 | 106 |
| Strong text | `text-gray-100` 38, `text-white` 63 | 101 |
| Accent text (active, highlighted, links) | `accent-300` 83, `accent-200` 56, `accent-400` 50, with a few alpha steps | about 210 |

`text-white` does three jobs: about 27 uses sit on a solid color (check marks, the primary button, toggle pills), about 20 sit over media or a black badge, and about 17 are the strongest text on a normal surface (modal titles, hover on gray text). A light theme needs the three told apart.

### Borders and dividers

| Role | Carried by | Uses |
|---|---|---|
| Standard border | `border-white/10` | 274 |
| Subtle border, dividers | `border-white/5` | 145 |
| Stronger or hover border | `white/20` 30, `white/15` 10, `white/25` 7, `white/30` 6, `white/50` 6 | about 70 |
| Accent border (focus, selected) | `accent-500/50` 26, `accent-700` 9, `accent-500` 8, and many alpha steps | 105 |
| Status border | `red-500/30` 17, `amber-500/30` 14, `blue-400/40` 8, `green-400/40` 7, `teal-400/40` 6 | about 190 |

Borders hold a long tail: 145 distinct colors across 857 uses (tag palette included).

### Focus rings

`ring-accent-500/50` 57 and `ring-accent-500/40` 23 are the focus ring. `ring-red-500/40` 6 is the danger variant. 116 ring uses in total.

### Accent

| Role | Carried by |
|---|---|
| Primary button | `bg-accent-800`, hover `accent-700`, `text-white`, `shadow-accent-900/30` |
| Selected or active fill | `accent-600/30` 22, `accent-600/25` 20, `accent-600/20` 17, `accent-600/15` 8 |
| Solid marks (drop indicators, progress, resize edge) | `bg-accent-500` 20 |
| Native control tint | `accent-accent-500` 5, `accent-accent-600` 4 |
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

The files grid has its own small palette for file classes (`streams/StreamFilesGrid.tsx`): red for a Recording, pink for a Clip, violet for a Short, orange for a Combined file, teal for the selected thumbnail image, neutral for the other images. Blue is held back there for a later marker.

### Over media

Controls and badges that sit on a video frame or a thumbnail: 55 `bg-black` uses (`black/60` 21, `black/70` 8, `black/50` 8, solid black as the video letterbox) with white text or icons on top. These read the same in any theme, since the picture underneath does not change.

The modal backdrop is `bg-black/60 backdrop-blur-sm`, in `Modal.tsx` and written out again in five more places (three in `ThumbnailPage.tsx`, two in `legacyStreamsShared.tsx`).

### Shadows

56 shadows use Tailwind's default black (`shadow-lg` and friends), 8 name a color (`shadow-black/50`, `shadow-accent-900/30`), and 5 are bracketed glows in the player.

## Not themed

These hold color that belongs to the user's content or to someone else's brand.

- **Tag palette** (`constants/tagColors.ts`, 152 uses): tag chips, audio track colors, waveform fills. APP-19 covers its future.
- **Thumbnail editor content**: layer fills and strokes, the swatch list, the gradient tool, and the YouTube preview mockups, which copy YouTube's own colors (`#0f0f0f`, `#606060`, `#aaaaaa`).
- **Brand colors**: `twitch-*` (22), `claude-*` (2), YouTube red, and the logo gradient in the splash screen.
- **Video surfaces**: the black behind a video, in the player, the pop-out window and `popup.html`.
- **The sign-in result page** (`src/main/services/oauthCallbackPage.ts`): it opens in the user's browser and carries its own copy of the navy colors. Whether it follows the theme is open.
- **The API quota color** (`lib/quotaColor.ts`): computed from a number.

## Values outside Tailwind

Each of these needs its own line of attention when the tokens become switchable, since no class change reaches them.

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
| `StreamsPage.tsx` 7943, 9671, 10399 | blue, orange, purple, gray at 70% | the pulse colors of the sync dots, the same four values in three places |
| `ui/VideoThumb.tsx` 31 to 34 | `#171c2b` and white at 6% | the placeholder pattern behind a missing thumbnail |
| `ThumbnailPage.tsx` 305, 306, 10861 | `#13131f`, `#1c1c28` | the transparency checkerboard |
| `ThumbnailPage.tsx` 2427 | `#3d4257`, `#23283c` | a second checkerboard |
| `ThumbnailPage.tsx` 3672, 3673 | `rgb(0,161,255)` | the selection outline on the canvas |
| `ThumbnailPage.tsx` 1596, 4769, 8966, 8864 | amber, violet, white at 12% | helper outlines on the canvas, the canvas edge line, the missing-font marker |

## What this means for themes

1. **The Tailwind config can carry the whole change.** `gray`, `white`, `black` and each hue can be defined there through CSS variables, the same way as `navy` and `accent`, so the classes in the 73 files can follow a theme without being edited. This is the plan for the next step and is not proven yet.
2. **A theme defines ramps, not single colors.** In use today: `navy` 5 shades, `accent` 10, `gray` 7 (100 to 700), plus white, black and a dozen hues with up to 10 shades each.
3. **Some classes do more than one job.** `bg-navy-900` is the page and the form field. `text-white` is on-color text, over-media text and strong text. `white/10` is a border and a fill. `text-gray-400` is text and icons. Where a theme needs the jobs to differ, the class has to be split first.
4. **Dark is assumed in many places.** White overlays for borders and fills (858 uses) disappear on a light background, and the status sets pair light text with dark fills.
5. **The tail is long.** 275 pairs appear once, many of them one more alpha step of a color that already has several (`accent-500/25`, `/35`, `/45`). They can stay as they are for the token step.

## Mismatches met on the way

Found while reading, left untouched.

- The window background in `src/main/index.ts` (`#1a1a2e`) does not match the app background (`#0a0f1a`).
- The thumbnail editor's checkerboards use values from before the current slate palette.
- `text-twitch-200` in `PostStreamTwitchModal.tsx` names a shade the config does not define, so the class does nothing.
- The style guide lists `surface-100` to `surface-400` as the button and input fills. In the code they appear 7 times, on secondary buttons; inputs use `navy-900`.
- Yellow and amber both carry warnings.
- The six base colors are written in three files, and the sync dot pulse colors in three places of one file.
- The `theme` setting in `src/shared/config.ts` is read by nothing.
