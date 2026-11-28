# Release test checklist: v2.8.0 (2026-10-27)

Build: Stream Manager 2.7.1_DEV.exe from dev @ cec4e33 (the APP-28 commit). Fixes found during the sweep get a fresh build and an updated hash here.

Sweep fixes so far (each needs a fresh build; update the hash above when cut):

- 2026-10-27: the thumbnail editor fell to the error page (React error 185, a state update loop) while layers were being moved on the 2026-11-1 stream; the page recovered on reopening the thumbnail, nothing lost. The stack ends in the layer actions tab's measurement, which re-measures whenever the selection or the layers change. The last action was a click and drag on the canvas at a loose text layer with effects and a gradient; the same steps did not bring it back. Filed as THU-47 with the reading so far; a dev-server run for the full error if it recurs.
- 2026-11-03: a broadcast deleted in YouTube Studio stayed linked and alive-looking until a relaunch (STR-52). Cause: the sidebar's by-id refresh dropped YouTube's empty answer, and the stale pool entry kept the deleted flag suppressed. Fixed the same day: that refresh now drops the id from the pools and marks it missing. Needs a fresh build; check: delete a linked scheduled broadcast in Studio, keep its stream open, and within five minutes the footer shows the gone state with Unlink.
- 2026-11-03: the Link a YouTube video picker never listed regular uploads (STR-53); its list came from the completed live broadcasts alone. Fixed the same day: the list is walked from the uploads playlist, with regular videos behind a Show regular videos pill, off by default. Needs a fresh build; check: open the picker on a past stream, the pill at the right of the status row shows the count of regular videos, turning it on lists them with the Upload mark, and the first open after the build walks the whole channel once (the old cache is replaced). Round 1: a row multiplied on every toggle of the linked pill (a video listed twice by the playlist); the walk and the cache load now keep one entry per id.
- 2026-11-10: a YouTube link set on a stream cleared by itself on a refresh, twice (2026-11-09 after Create broadcast, 2026-10-29 during a check); linking again stuck (STR-54). Cause, read from the code: a reload that started before the link answers with what it read at its start and replaces the page's entry, and if that reload also pruned a missing video it writes its old copy of the metadata file back. Fixed the same day: both lists prune and save before their wait, and the page lays its own edits made during a reload back over the reload's answer. Reproduced and confirmed in the app the same day with a temporary delay on the list's answer and the driver: without the page fix a link made during a reload vanished when the reload answered and came back on the next one, with it the link stayed. Needs a fresh build; then watch that a link made right after a change (a title edit on a stream with a template thumbnail, a new stream, a reschedule, Create broadcast) stays through the refreshes that follow.
- 2026-11-10: one change reloaded the stream list three times, and New stream reloaded every thumbnail on the page about a second and a half after Create, with a stall (STR-55). Launch scanned three times as well: the Streams, Converter and Player pages each asked. Fixed the same day and measured in the app before and after: launch, New stream and delete are down to one full scan each, New stream reloads no thumbnail, and a thumbnail save runs no full scan. Needs a fresh build; check by feel: New stream, delete, reschedule and a thumbnail save settle at once, with no page-wide thumbnail flash, and the Converter and Thumbnails pages still show a new or renamed stream when opened.
- 2026-11-10: a burst of about five refreshes in two seconds behind the files grid's delete dialog, flashing across the interface (STR-56). Open, not reproduced: the dialog starts no work, and a driven run showed nothing. A recorder for the dev console (.claude/flash-watch.js) is ready for the next sighting.
- 2026-11-10: cause of STR-56 and of a five-second hang found from the first capture: Windows moves a file's last-access time when it is read (at most once an hour per file), and the library watcher reports that as a change, so viewing a stream reloads it a few seconds later and opening the Thumbnails page reloads every thumbnail on the Streams page. Confirmed by the file times, a controlled read on the same drive, and the watcher module itself in a throwaway folder. Fixed the same day: the watcher drops an event that is only a read (told from the file's own time stamps) and ignores the thumbnail editor's assets folder; eighteen cases pass on the watcher module. Needs a fresh build; check: selecting a stream not opened in the last hour no longer reloads it a few seconds later, opening the Thumbnails page and coming back no longer reloads every thumbnail, and real changes still show (a file dropped into a stream's folder from Explorer, a thumbnail saved in the editor, a file offloaded or pinned by the sync client).
- 2026-11-18: STR-56 reopened. The fix does not hold inside the synced library, where a read moves a file's change time as well as its access time (the test of 2026-11-10 ran outside it). A second capture and a driven run show it: selecting a stream brings a change event for it two seconds later, the stream reloads, and the description editor loses a text highlight on any reload. Fixed the same day in three parts: the editor keeps a selection, a reload that finds nothing new changes nothing (thumbnails load again only when their own file was overwritten), and the watcher compares a change event against what the scan saw. Proved in the app inside the library. Needs a fresh build; check: go through episodes editing descriptions as before, highlight text right after selecting an episode not opened today; then confirm real changes still show (a thumbnail saved in the editor, an image replaced from Explorer under the same name, a file offloaded or pinned, a file dropped into a stream's folder).
- 2026-11-18: with the STR-56 fix the highlight holds, but freezes of several seconds follow every move to another stream (STR-58). Cause found from a capture of the flow done by hand: in the portable build, which is what the Dist button launches, every start of ffprobe or ffmpeg holds the main process for 0.7 to 1.8 s, and a first visit to a stream probes its videos. The build runs from a new folder under %TEMP%, where an executable costs 360 ms to start on this machine against 5 ms from the repo folder. Not caused by the STR-56 fix; it is what APP-56 was after. Found on the way: the cache limit pass freezes the app for 1.3 s a minute after every launch and after anything new is cached (APP-61). No fix built yet.
- 2026-11-19: the freezes after a move fixed (STR-58). The probes on a visit were an accident: the hidden Converter page probed every file the Streams page reported as local, screenshots and thumbnails included (27 ffprobe starts over three streams, about 0.8 s each in the portable build). The Converter now acts only on files in its own list. Counted on a rebuilt portable exe: no ffprobe start on a visit. Needs a fresh build; check: go through episodes editing descriptions as before, with no freeze after a move; in the Converter, an offloaded video with the Extract Audio preset still downloads and then shows its track picker; a video pinned from the Streams page while it sits in the Converter's list turns local there. Still open in STR-58: helper starts at launch, in the Player and in the Converter stay slow in the portable build.
- 2026-11-19: helper copy built (STR-58): the portable build keeps ffmpeg and ffprobe (189 MB) in %LOCALAPPDATA%stream-managerfmpeg and starts them from there, since every start from its own folder under %TEMP% held the app for 0.85 s or more. Counted on the portable exe, three launches each way: the window is usable 11 s after launch against 18 s, and ffmpeg and ffprobe start in 6 to 21 ms. A first build with the copy inside the app's data folder gained nothing: starts from there are as slow as from %TEMP%. Needs a fresh build; check: the app is usable sooner after launch; Settings, Cache section, shows an "ffmpeg copy" block with the folder and its size, and a click on the path opens the folder; a video opens in the Player, a conversion runs and the relay goes live as before. Still open: the relay listener's start holds the app about 2 s at every launch.
- 2026-11-27: the cache limit pass no longer freezes the app (APP-61). It listed the thumbnail cache, about 20,000 files, with blocking calls a minute after every launch and five seconds after anything new was cached, and Settings did the same walk for its cache size. The listing no longer blocks, and a finished strip records its size so that later passes read one file per strip. Measured on the portable exe: the stall a minute after launch went from 1.9 s to none, and opening Settings no longer holds the app (1.95 s before). Removal of the least recently used entries and Clear cache were run against a scratch cache, not the real one. Needs a fresh build; check: no freeze around a minute after launch; Settings opens without a hitch and its Cache section shows the size in use; a video left open in the Player until its frame strip is complete shows the strip at once when reopened.
- 2026-11-27: unfinished player strips are now removed (APP-64). A strip whose video was closed before its last frame was saved stayed in the thumbnail cache for good: nothing reads it, and the limit pass could not see it. The pass now removes one once its newest file is older than a day. Tested against a scratch cache (an old unfinished strip went; a fresh one and a folder that is not a strip stayed), then on the real cache: 38 folders and 20.8 MB removed, the 53 finished strips untouched. Needs a fresh build; check: open a video in the Player and close it before the frame strip finishes, then open it again later: the strip generates again from the start as before, and finished strips still show at once.
- 2026-11-27: a video's drafts, markers and audio settings now follow it to a new name (CONV-31), and a draft is saved in its own video's stream (PLR-40). Found from a clip draft that would not open: archiving replaces X.mp4 with X.mkv and left every record under the old name, and a draft had been saved into the stream the Player was showing instead of its video's. The scan now re-attaches a record to the same-named file with another extension, rescheduling carries them along, and a missing video is reported by name. Checked on a throwaway library (records re-attached, a reschedule followed, unrelated records left alone); not checked: an archive run end to end, and the Player's draft save in the app. Needs a fresh build; check: after the first launch, "Clip 1" on the 2026-09-16 recording opens, the markers on the 2026-09-02 recording show again, and an exported clip in 2026-09-24 reopens in the clip editor; mark a clip region and move to another stream at once, the draft shows only under its own video; archive a video that has a draft and a marker, both are still on it afterwards; reschedule a stream that has a draft, it is still there.

FROZEN 2026-10-26: the queue is fully built. Code changes from here are limited to bugs and fixes found during this sweep.

Batch: no single theme. A converter safety round (temporary names for every write, one list of ffmpeg processes, the archive that would come out larger), the YouTube link picker with its best match, the files grid's converter mark, the player's zoom bar and per-frame time, a thumbnail editor fix round, the dump-folder retirement notice, one look for the stream navigation group, and the dependency update to Electron 44.5.1.

Every item below is checked in the packaged build, not the dev server. An item that fails gets a line under "Sweep fixes so far" with the date, the cause once known, and the commit of the fix.

## This batch

### Under the hood (APP-43, APP-41, APP-21, APP-48, APP-49, APP-51)

- [x] The installed app carries one ffprobe build, the Windows 64-bit one (checked 2026-10-27 in dist/win-unpacked: only win32/x64/ffprobe.exe under ffprobe-static).
- [x] Nothing looks or behaves differently for the Electron 44.5.1 update across a normal session: launch, tray, the window controls, a stream night's relay lifecycle (covered again under Core regression).
- [x] Two-launch check: with the app in the tray, double-click the exe again; the running instance comes to the front, no second tray icon, no window flash.

### Converter (CONV-15, CONV-16, CONV-17, CONV-18, CONV-13, CONV-4, CONV-25)

- [x] Archive a recording the preset cannot shrink (a short, already small file): the original stays, the row says the result was larger and is kept for two hours, Replace anyway asks before replacing, Discard now removes the larger file, and the stream is marked archived only after a real replacement.
- [x] A converting row shows the source size beside the source name, the output size growing beside the output name, an estimated final size with its share of the source from 5 percent on, and the time remaining; the Combine page shows the same while it runs.
- [x] Every conversion, archive, clip export and combine lands in the log on this PC: Settings, under System, Open logs folder; the records carry the files, the preset and its settings, the timings and how it ended.
- [x] A finished row's button reads Clear, a queued row's and the ready list's read Remove, all with the list icon and a gray hover; each tooltip says the files on disk are not touched; the Combine page's Clear job, Remove job and per-file remove read the same way.
- [x] A converting row at a narrow window: the percentage sits under the status icon in the icon's color, the figures stay on one line with the folder link visible, and the buttons collapse to icons below about 900 px of row width.
- [x] While a job runs, the output folder holds a temporary name; the final name appears only when the job ends. Cancel a job mid-write: no half-written file under the final name, and the kept partial is a "-partial" sibling that never takes an existing file's name.
- [x] Cancel a job in the moment after Start: no ffmpeg process lingers in Task Manager; the Converting list's Cancel all asks first and stops every job; quit the app with jobs running and the relay bound: no ffmpeg or relay process survives.
- [x] Drop a folder with subfolders on the Converter, the Combine page and the Player: the video files inside come in, other files are left out and the drop zone says what it skipped; the browse dialog behaves the same.

### Streams (STR-39, STR-42, STR-40, STR-41, STR-37, STR-47, STR-51, STR-20)

- [x] Link a video: the picker opens in place of the old menu with the stream and its current link at the top, a search field, and the channel's videos as rows with a thumbnail, the date, the privacy, livestream or upload, and the id; the privacy opens the video, the id opens it in Studio, each with a copy button; videos linked to another stream stay behind the filter; the stream and episode arrows work inside the picker; a second open lists at once from the kept list and picks up only newer videos.
- [x] For a stream with no link the picker leads with a Best match row and its reasons (length, title, tags, date, or the uploaded file's name); a linked stream shows no best match.
- [x] The sidebar footer shows the linked video as the picker's row with the date, privacy and id, and the Broadcast options under it; Link, Change and Unlink sit on the heading; for an upcoming stream with no link, Push to YouTube creates the broadcast with the chosen privacy, date and time and pushes the details, category and thumbnail included.
- [x] Convert a recording with a regular preset: the result's badge in the files grid carries the bolt, hover reads "Converted by Stream Manager"; an archived file keeps the green archive icon alone; a clip export and a combined file get the bolt after their first visit; offload the converted file and the placeholder keeps the bolt; a conversion from before this build shows none.
- [x] Import a YouTube video for a day that already has a stream: the summary row says so with the folder name, the heading counts it, a free date shows no notice, and two videos from one day in one run mark only the second.
- [x] Delete a file from the files grid: the dialog names the file and its size, says when the file is offloaded, and the select-mode Delete asks the same way.
- [x] Turn on select mode and tick rows, then open a stream item from the converter's link or the player's Selected Stream block: the item opens with select mode off and nothing ticked.
- [x] Widen the window until the streams page's buttons show labels, visit the player and come back: the labels are in place at once, no slide; an open detail sidebar is there at full opacity, no fade; a real resize still animates the labels.
- [x] New stream on a date that has one: the dialog says so, names the folder it will get, and creates it alongside; a dump library says it holds one stream per date instead.
- [x] The archived marker sits inside the Recording, Clip or Combined badge for every kind of video, never beside the name.

### Player (PLR-31, PLR-35, PLR-26, PLR-30, PLR-32, PLR-38)

- [x] Move to a previous or next stream whose videos are all in the cloud: no download starts on its own and no error shows; the stream opens with its videos and their cloud status, a click downloads one, a second click opens it once it has landed.
- [x] Session Videos fills in at once when a video opens or the stream changes, with each file's cloud status following a moment later, never the previous stream's files.
- [x] Click the Selected Stream title or thumbnail, in the open panel and in the collapsed rail: the Streams page opens on that stream; the prev, next and jump controls still change the player's stream and never leave the page.
- [x] Drag a track's volume slider, release, press Space or an arrow: the player responds, not the slider; the same when the drag ends off the slider; a slider reached with Tab keeps the arrow keys until a click elsewhere.
- [x] The clip toolbar ends with Export Clip and shows no timecodes or zoom readout; the zoom bar's handles read their bound and the zoom on hover, the thumb its visible length, the needle the playhead time; each tooltip stays up through its own drag and follows the handle; while one part is dragged the others show neither tooltip nor hover tint, and the cursor keeps the drag's shape; the markers show as ticks in their colors above the thumb and under the needle; the needle and the timeline's playhead move in step with the cursor; the 0 key still resets the zoom.
- [x] Zoom the video stage to the maximum in clip mode with a crop on: the percentage badge stays above the crop controls and resets the zoom on click.
- [x] Play at 1x: the timecode's frame digits count every frame and both playheads move continuously; at 2x and 0.25x the same; at 8x one playhead, moving steadily, with the decoder's own hiccups only.

### Combine (COMB-6)

- [ ] A file dropped from outside a stream shows an "External file" line where a stream's name would be, and every row has the same height.

### Cloud sync (SYNC-8, SYNC-9)

- [ ] Offload a file the sync client has not finished uploading, or whose cloud copy the client registered at another size: the file stays and its row in the Cloud sync window says why; retry after the client has caught up and it offloads.
- [ ] In a dump-folder library, Offload and Pin local on one stream act on that stream's files only.

### Thumbnail editor (THU-40, THU-42, THU-45, NAV-1, THU-35, THU-43, STR-39's nav)

- [ ] The flip buttons in the floating alignment panel flip the right way: horizontal mirrors left to right, vertical top to bottom.
- [ ] The episode picker in the top bar opens centered under its List button, fully visible beside the rail; in the streams sidebar it is centered under its button too; from the bottom half of the window it opens upward.
- [ ] With a thumbnail open, use the arrows to reach a stream with no thumbnail and pick a template with images: the editor stays open and the stream folder holds the PNG and JSON within a few seconds; Start blank stays open and writes nothing until the first edit; arrow onward and back and the canvas reopens with its layers; delete a saved thumbnail's PNG and JSON in Explorer while it is open and the editor returns to the overview.
- [ ] Reach a stream whose title uses merge fields through the arrows: the Thumbnails entry in the navigation and the recents row show the rendered title, not the template.
- [ ] Paste an image and press Ctrl+Z: the layer goes and the layer panel's toolbar goes with it; Ctrl+Y brings the layer back unselected; undo of an edit that removes nothing keeps the selection.
- [ ] Select three layers with gaps and press Ctrl+] repeatedly: they close up as they climb and stop at the top as a block; Ctrl+[ walks them back; Ctrl+Shift+] with two selected puts both at the top of their parent in order; drag one of two selected rows to a new spot and both land there in order; drag an unselected row and only it moves; two shapes dragged onto a mask slot do nothing, one shape still drops in.
- [ ] The navigation group is there the moment the editor opens, grayed for the second the stream list takes, then live; a single stream in the library shows the arrows disabled, never hidden.

### Across the app (NAV-2, APP-41 sweep)

- [ ] The prev and next stream buttons, the episode picker and the episode pair look the same in the streams sidebar, the player's Selected Stream block, the player's collapsed rail, the thumbnail editor's top bar and the link picker: same size and icons, each group on a slightly darker field.
- [ ] The small action buttons in converter and combine rows, file cards and the files-grid toolbar are brighter at rest and a disabled one stands apart from its neighbors.
- [ ] The Converter, Combine and Player accept a WMV, an M4V and an M2TS from their drop zones and open dialogs.

### Settings (APP-55, APP-28, the thumbnail defaults, Default Watch Directory, episode numbering)

- [ ] The three removed thumbnail settings are gone; a new thumbnail starts in the built-in editor; a file made elsewhere is added to a stream like any other file.
- [ ] Change a setting: its blue dot reads "Changed, not saved yet. Save applies it." on hover, the section chip reads "Unsaved changes in this section. Save applies them.", a clean chip shows nothing, and Save clears both.
- [ ] Set Default Watch Directory, add an auto-rule: the rule starts with that folder filled in.
- [ ] Number episodes automatically off: a new episode starts with an empty episode number; on: it fills in the next number for the topic and season.
- [ ] In this _DEV build, Settings shows the yellow Dev Tools section with Reset onboarding first, then Reset one-time notices; press it and the first-archive notice returns at the next archive.

### Dump-folder libraries (APP-54)

- [ ] On a test library in the dump layout, first launch of this build: the retirement notice shows once; Not now leaves a yellow strip at the top of the Streams page; Convert on the strip opens the conversion modal; after converting, the strip is gone and the library opens as folder-per-stream.
- [ ] Settings in dump mode shows the retirement line beside Convert to folder-per-stream and the button opens the same modal.
- [ ] Settings, run setup again on a folder of dated files: one banner with the stream count, "Dump folder detected" and the retirement line; no mode cards; Next opens the Convert step with the same banner, Update structure (Recommended) stacked on two lines, and Skip for now as the way past it; a folder-per-stream library sets up with no mention of modes.
- [ ] A folder-per-stream library shows no notice and no strip anywhere.

## Core regression (every release)

- [ ] Relay: full lifecycle on a real or test stream, bind, ingest, live, complete; post-stream Twitch auto-update fires (60 s delay) and the Twitch channel panel reflects it.
- [ ] Watcher/auto-rules: drop a recording into the watch folder; it lands in the right stream item.
- [ ] New stream + New episode: correct season and episode, templates render.
- [ ] YouTube: push and pull a stream's details; thumbnail push; out-of-sync panel clean afterward.
- [ ] Converter: one job start to finish; pause and resume; output plays.
- [ ] Player: open a video, clip draft, export.
- [ ] Thumbnail editor: open, edit, export; variant creation; a saved canvas from v2.7.1 opens unchanged.
- [ ] Cloud: pin local and offload one item; statuses update everywhere.
- [ ] Launcher: run a launch group (window and tray).
- [ ] Quit/relaunch: no orphaned processes, state restored.

## Docs (every release)

- [ ] README.md reviewed against the shipped app (features, prerequisites, links, hero screenshot, layout block). Open the Discord invite in a browser: a dead invite still answers 200, so a status check proves nothing.
- [ ] CONTRIBUTING.md and PRINCIPLES.md still accurate (principles: code citations resolve).
- [ ] `npm audit` read, both ways: the full count and `npm audit --omit=dev` (what ships). Anything in the shipped set gets fixed or a written reason in the todo before promotion.
- [ ] Style guide: the rules added this cycle (logs, every image has a fallback, stable button positions, the Remove tier, the stream navigation group, the files grid converter mark) describe what shipped.
- [ ] Website: the Get started page's dump-folder sentence is updated with the website instance before the release is announced.

## Promotion (after the sweep is green)

1. Release notes: edit `_release-notes-draft.md` into the GitHub copy. Plain category titles, modest scope claims, user vocabulary, no emojis, no em-dashes. The dump-folder retirement gets its own short section, since it is the one line users must read.
2. New screenshots land on the website first (the website owns them); the README hero comes from that shoot.
3. Merge dev into master, `npm run release:minor` (v2.8.0), push master and the tag; wait for the release workflow; smoke the CI exe (name, icon, no chips, the two-launch check); paste notes, mark latest, publish; confirm the release page. Read the CI exe's size against 2.7.1's 226.6 MB and set the release note's figure from it; a local _DEV exe says nothing here, since APP-51 builds it without compression.
4. Coordinate the website deploy with the website instance (ask before opening a new conversation there); merge master back into dev.
5. Archive this file to `archive/`.
