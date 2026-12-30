# Release process

How code moves from an idea to a published release. Adopted 2026-07-25, after v2.0.12.

## Branches & build types

| | `master` | `dev` |
|---|---|---|
| Role | Release branch — always shippable, matches (or is about to become) the published release | Integration branch — all feature work lands here |
| Direction | Receives `dev` at promotion time; receives hotfixes directly | Receives `master` immediately after every hotfix (so dev is always a superset of master) |

Three build types (terms + indicators pinned in [`~style_guide.md`](~style_guide.md)):

- **Release build** — `npm run release:*` on `master`. Clean artifact name, normal icon, **no chips**. The absence of markers is enforced by `scripts/dist.cjs` (only non-master builds get dev markers), so a marker showing up in a release exe means the build ran on the wrong branch.
- **Dev build** — `npm run dist` on any other branch. `_DEV` artifact name, yellow dev icon, accent-colored branch chip (from the shipped `dev-branch.txt`). This is the dogfooding/testing exe.
- **Dev server** — `npm run dev`. Amber `server` chip; branch chip too when off master.

Both packaged build types go through `scripts/dist.cjs`, which does one thing worth knowing about besides the dev markers: it patches electron-builder's portable launcher template in place (`node_modules/app-builder-lib/templates/nsis/portable.nsi`) before every build, injecting a running-instance pre-check (APP-32, 2026-09-08). electron-builder ignores custom scripts for the portable target, so this is the only hook. It is idempotent (marker comments, re-injected fresh each build), CI gets it because `npm ci` restores the pristine template and the script re-patches it, and a local `node_modules` simply stays patched between builds. If an app-builder-lib bump reshapes the template, the build FAILS with a pointer to the function to update; that is deliberate, do not paper over it. After any electron-builder bump, run the checklist's second-launch and launcher-fallthrough items.

## The ffmpeg binary

On Windows the shipped ffmpeg is gyan.dev's FULL build, not the "essentials" build that the `ffmpeg-static` package downloads (v2.7.0 shipped essentials, which has no SVT-AV1, so the Archive (AV1) preset could not run as written; hotfix 2.7.1). `scripts/fetch-ffmpeg.cjs` runs from `postinstall`: it downloads the pinned version from gyan's GitHub releases, checks the archive and the exe against the hashes in the script, confirms `libsvtav1` is listed, and replaces `node_modules/ffmpeg-static/ffmpeg.exe` (plus its LICENSE and README companions). `scripts/dist.cjs` refuses to package a binary without `libsvtav1`. Bumping ffmpeg means updating `VERSION` and both hashes in the fetch script and re-running the archive-preset calibration (CONV-19 has the numbers and the method).

## Daily rhythm (on `dev`)

1. Implement the item; verify with the numbered steps; `npm run typecheck` and `npm run lint` (two separate runs), and `npm test` when the change touches `src/shared`.
2. Commit (developer commits; Claude drafts the message).
3. **Append a line to [`_release-notes-draft.md`](./_release-notes-draft.md) in the same sitting.** This is what makes release notes a ten-minute edit instead of commit archaeology.

## Themed batches

[`_todo.md`](../_todo.md)'s improvement list is grouped by app area. A release batch = one theme (or a small set of related themes) worked to completion. Small themed batches are easier to regression-test, produce coherent release notes ("the thumbnail editor release"), and keep the suspect list short when something breaks. Avoid letting dev drift too many commits past master.

## Dogfooding

Between releases, periodically `npm run dist` on dev and use the `_DEV` exe as the daily driver — **especially for real streams**, which are the highest-value test environment. Packaged builds differ from the dev server (resource paths, PowerShell/cfapi, tray, single-instance), so bugs hide in that gap.

## Stabilization sweep (before promoting)

When the batch is done: stop adding features, build a fresh `_DEV` exe, and run a checklist against **the packaged build** (not the dev server). Keep the checklist as a working file in `docs` (`_release-test-checklist-<date>.md`), archive to `docs/archive/` when done — same convention as v2.

The sweep also reviews the public docs, because they rot silently between releases (the v2.6.0 review found a README two months stale: wrong Node requirement, an obsolete build note, a project tree missing whole modules, legacy merge-field names, and screenshots from before a redesign). Check `README.md` against the shipped app: the feature paragraphs (add one sentence for a new headline feature, never a list), prerequisites and versions, every link, the single hero screenshot (take it from the website's current shoot; the website owns screenshots), and the project-layout block. Give `CONTRIBUTING.md` and `PRINCIPLES.md` the same pass (the principles file has code citations that must still point at real files).

Checklist template:

```markdown
# Release test checklist — v<X.Y.0> (<date>)

Build: Stream Manager <version>_DEV.exe from dev @ <commit>

## This batch
- [ ] (re-run each new feature's verification steps in the packaged build)

## Core regression (every release)
- [ ] Relay: full lifecycle on a real or test stream — bind → ingest → live → complete; post-stream Twitch auto-update fires (60s delay)
- [ ] Watcher/auto-rules: drop a recording into the watch folder → lands in the right stream item
- [ ] New stream + New episode: correct season/episode, templates render
- [ ] YouTube: push + pull a stream's details; thumbnail push; out-of-sync panel clean afterward
- [ ] Converter: one job start→finish; pause/resume; output plays
- [ ] Player: open a video, clip draft → export
- [ ] Thumbnail editor: open, edit, export; variant creation
- [ ] Cloud: pin local + offload one item; statuses update everywhere
- [ ] Launcher: run a launch group (window + tray)
- [ ] Quit/relaunch: no orphaned processes, state restored
- [ ] Startup in the release exe (it starts slower than a dev build): with a light theme saved and with a theme of your own saved, close and start twice. The window, the splash and the first page show the saved theme's colors, with no flash of another theme

## Docs (every release)
- [ ] README.md reviewed against the shipped app (features, prerequisites, links, hero screenshot, layout block). Open the Discord invite in a browser: a dead invite still answers 200, so a status check proves nothing (caught 2026-10-05)
- [ ] CONTRIBUTING.md and PRINCIPLES.md still accurate (principles: code citations resolve)
- [ ] `npm audit` read, both ways: the full count and `npm audit --omit=dev` (what ships). Anything in the shipped set gets fixed or a written reason in the todo before promotion
- [ ] The actions of `.github/workflows/release.yml` checked for newer versions. They are pinned to exact commits, so nothing moves them but an edit of the file; its opening comment says how to take a newer one
```

## Promotion (dev → master)

Since v2.5.0 the SHIPPED exe is built by CI (`.github/workflows/release.yml`): pushing the release tag triggers a clean-environment build that attaches the exe to a draft GitHub release. The local build that `release:minor` produces is no longer what ships (the dist folder carries a marker saying so); it only exists as a byproduct of the version script.

**Docs-only exception.** GitHub renders `README.md` and the rest of the repo page from `master`, so public-facing doc changes (README, CONTRIBUTING, PRINCIPLES, LICENSE) do not have to wait for the next release. When every commit on dev since the last tag is documentation (check with `git diff --stat v<last>..dev`: no `src/`, `scripts/`, `.github/workflows/`, or `package*.json` changes), fast-forward master to dev and push it. No version bump, no tag, no CI run, and master stays identical to the released code. The moment dev carries a code change, this door closes until the next promotion.

If `.github/workflows/release.yml` changed since the last release, run it once by hand on `dev` before tagging (GitHub, Actions, release, Run workflow, branch `dev`). A manual run builds and uploads the exe as a run artifact and creates no release, so a step that fails on the runner shows up before the tag exists.

Dev must already contain master (guaranteed by the hotfix rule). Then:

```powershell
git checkout master
git merge dev                # clean merge; dev is a superset
npm run typecheck            # paranoia pass on the merged result
npm run lint
npm test                     # the same three checks the CI build gates on
npm run release:minor        # bumps X.Y.0, commits, tags vX.Y.0 (local build is a byproduct, not the artifact)
git push origin master
git push origin vX.Y.0       # THIS triggers the CI release build
```

Then on GitHub:

1. Actions: wait for the release workflow run on the tag to go green (a few minutes; typecheck + lint + tests + dist on a clean runner).
2. Releases: the workflow created a DRAFT release for the tag with the exe attached. Download that exe and smoke it: correct name, normal icon, **no chips** (a dev marker means the tag was cut from the wrong branch). Check its proof of origin too: `gh attestation verify "<the exe>" --repo pjmdesi/stream-manager` has to succeed.
3. Edit the draft: paste notes (edited from `_release-notes-draft.md`, then empty the draft file for the next cycle), mark **latest**, publish. No manual exe attach; the workflow already did it. Every release's copy ends with the "Questions and bug reports" section (Discord invite plus the issues link); when the draft is emptied, that section is re-added to the empty draft so it cannot be forgotten. The release copy has no title line (the release page already shows the name): it opens with a short plain-prose summary, with no headings, tables or images in it, followed by the `## ` sections. The Discord release announcement (`.github/workflows/discord-release.yml`, fired when the draft is published) posts that opening summary to the server and nothing from the first heading on, which stays GitHub-only.
4. Verify `releases/latest` resolves to the new version; the website's download buttons point there.

Back in the repo:

```powershell
git checkout dev
git merge master             # bring the version-bump commit back
git push
```

## Hotfixes

Bug in the published release → fix on `master`:

```powershell
git checkout master
# fix, verify, commit
npm run release:patch
git push origin master
git push origin vX.Y.Z       # triggers the CI build, same as a minor release
# wait for Actions, smoke the CI exe from the draft release, publish (marked latest)
git checkout dev
git merge master             # IMMEDIATELY — keeps dev a superset
git push
```

Never fix release bugs on dev first: master falls behind and the next promotion inherits untested drift. Hotfix notes go straight into the GitHub release, NOT into `_release-notes-draft.md` (that file is only for unreleased work), and open with the same plain-prose summary as step 3 above, since the Discord announcement posts it.

## Versioning

- **Minor** (`release:minor`) — a themed feature batch promoted from dev.
- **Patch** (`release:patch`) — hotfix on master.
- **Major** — reserved for platform-scale shifts (a v3).
