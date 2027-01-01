# Release notes draft (next release from `dev`)

> Running draft, maintained ON `dev`. When a feature lands, append a line to the right section in the same sitting. At promotion time this gets edited into the GitHub-release copy (trim, reword, reorder headline-first; see `archive/_release-notes-v2.md` for the section structure, but NO emojis anywhere and no "# Stream Manager vX.Y.Z" title line: the release copy opens with a short plain-prose summary, then the `## ` sections, because the Discord release announcement posts that summary and nothing after the first heading) and the file is emptied for the next cycle. Wording here is working-quality, not final. Fixes that already shipped in a hotfix release do NOT belong here. Style lessons from the v2.5.0 edit: plain category titles, modest scope claims, user vocabulary only, no micro-detail.

Target: TBD · emptied 2026-12-07 after the v2.8.0 release. The "Questions and bug reports" section at the bottom is standing copy: it stays through every emptying and closes every release.

## Themes

- Settings has a theme picker at the top of Appearance. The first new theme is Pure Black, for OLED screens. (In progress.)
- The app starts in your theme: the window, the loading screen and the first page all show its colors, where a light theme used to start with a dark flash.
- You can make your own themes. The Create/Edit Theme button under the theme picker opens the theme editor, a floating panel that changes the app's colors while you look at them. Save as keeps the result as a theme of your own, which then shows under Custom in the picker. The built-in themes stay as they are.
- Your themes can be exported as a JSON file and imported on another PC, and deleted from Settings.
- A theme file made with a newer version of Stream Manager is left out, and Settings says to update the app to use it.
- A theme reaches more of the app: every menu, every tooltip and the dialogs of the thumbnail editor have the theme's panel color, placeholders for a missing picture its well color, and the arrow of a list field its text color. A few lines, frames and marks that were white in every theme now follow it, so they show in a light theme: the line under the header of the streams list, the frames of color swatches, and the White tag's waveform among them. The corners follow the theme everywhere too: rows, small buttons, the tabs of Settings, notes and the window's own buttons have the shapes the theme gives.
- A theme can also set the shape of buttons and of the switches made of them: round, squircle, bevel, scoop or notch corners, how large they are, and each corner on its own if you like. The outline of outlined buttons can be made thicker or thinner, per side too. Tags have the same settings: any corner in place of the pill, and a thicker outline. The small YouTube and Twitch tags and the template fields have their own corners, outline and color. So do checkboxes, cards, status notes, dialogs, and menus and tooltips.

- A theme can pick what a checked box shows: a check, a filled block, a cross or a dot.
- A theme can set fonts: one each for headings, body text, data (dates, timecodes, file names), input fields and tags, picked from the fonts installed on your computer, each with its own size, weight and letter spacing (Style, Fonts). The weight offers what the picked font really has, and an (i) beside each font says what it can do. A variable font can be set to any weight in its range, and Advanced options shows what else it can vary, such as its width. (In progress.)
- The font list of the thumbnail editor can be searched: open it and type a part of the name.
- The border around the app's window takes the theme's line color.
- A theme can draw a faint grid on the background of the thumbnail editor and of the Player's video, and each built-in theme has one. It can be lines, dots, or dots in a hex pattern, with a spacing, a thickness, and an opacity, or there can be none (Style, Canvas grid). It takes the color of the theme's borders. The Player's video area has the theme's page color, like the thumbnail editor.
- Light is the second new theme. (In progress: a first draft.)
- Dim text is easier to read: file details, hints and the placeholders of empty fields now meet the accessibility guideline's contrast (4.5 to 1) in every built-in theme.
- The theme editor says when text is hard to read: a strength of text or a button's label that falls short of that contrast gets a mark, and its note shows where it falls short and offers two ways to fix it. It is advice, and a theme can be saved as it is.
- Cyberstream 2077 is the third new theme: a red and cyan look with cut corners and its own typeface, which comes with the app.
- Buttons and text that lie over a picture or a video sit on a plate in the theme's page color, so they stay readable in a light theme: in the picture viewer, on the Player's video and on the asset tiles of the thumbnail editor.
- Buttons no longer cast a shadow.
- The area around the artboard in the thumbnail editor has the theme's page color now. It was dark blue in every theme.
- Fields have the same settings: text, lists, numbers, colors and tag fields can take any corner and a thicker or thinner outline.
- Slate and Light have softer corners: buttons, fields, tags, cards, dialogs and menus are squircles now, a rounded corner that eases into its edges.

## Fields

- Every field has one of three heights now, the same as the buttons next to it. Before, there were fifteen.
- Every search has a magnifier and a button that clears it.
- A folder that can only be picked looks different from one you can type, and a click on it opens the folder dialog.
- Renaming works the same everywhere: Enter or clicking away saves, Escape keeps the old name. This includes the Launcher, clip drafts, audio tracks, layers and tags.
- Buttons follow the theme everywhere now, also the small ones in the Player, the thumbnail editor and a stream's files. Push to all in a stream's sidebar does too, with the line around its two platform buttons. Two new kinds can be set in the theme editor: Tools, for clip mode, and Caution.
- A button that deletes is red before the pointer is on it.
- Everything that is reached with the keyboard shows the app's own focus ring. The browser's yellow ring is gone. Buttons that only show under the pointer show while they have the keyboard focus.
- The focus ring of a button or a field is drawn inside it, in the color of its text, so the edge of a list no longer cuts it off and it shows on every kind of button. The same goes for the pulsing outline of the tag that is kept when tags are combined.
- Volume, bleep volume and preset quality are set with the same bar as the other numbers.
- Every switch between a few choices looks and works the same now: joined buttons, with the chosen one filled. This includes the theme and the first day of the week in Settings, the privacy of a broadcast, and the switches of the thumbnail editor.
- The thumbnail editor sets a shadow's X and Y offset with a bar, like its blur, and a gradient's angle and style in one field. The Add stop button looks like the other buttons.
- Fixed: the lists in Import from YouTube and in Link existing streams to YouTube had no arrow.
- Fixed: typing the minutes of a broadcast's time in the stream sidebar could lose the first digit.
- Fixed: in the Launcher's Add to Group, switching from App to Website put the app's path and name in the website's fields.

## Colors

- Close buttons, such as Close sidebar and Close session, are no longer red. Red is kept for what deletes or cannot be undone. In the Player, Stop Clipping and Close Multi-track Audio are amber while their mode is on.
- Colors mean one thing each now. A cloud download is the same color everywhere, every star is the same gold, and a Short or a Clip has the same color in the Player as in a stream's files. Some warnings that were yellow are amber.
- In lists of videos a recording's badge reads REC and is red, like its tag in a stream's files. A combined video has a badge of its own, in orange.
- Hovering is consistent: buttons, rows and menu items get the same tint under the pointer, drawn on top of their own color. A filled button gets lighter, and an outlined one, such as Delete, gets more of its color.
- A new color picker replaces the Windows color dialog, in the thumbnail editor and the theme editor. It shows a color space two dimensions at a time and can be turned to show another pair. It works in HSL, HSV, RGB, Lab or OKLCH, sets the opacity too, and slows the cursor while you drag, for fine picks.

## Streams

- The search bar of the Streams page filters by tag too. Type ( for a Type tag or [ for a topic tag and pick one: it becomes a chip in the bar, and every chip has to match. The bar grows up to three lines when chips and text need the room. The filter menus in the headers of the Type and Topics / Games columns are gone; the search bar is the one place to filter.
- The tags in the list of streams are filter buttons. Click a tag to filter by it and click it again to clear it; Alt-click hides the streams with that tag. Each click adds or removes a chip in the search bar.
- The search of the Streams page can leave things out. Put ! in front of a word or a tag to hide the streams that match, as in !boss, !( for a Type tag, or ![ for a topic tag.
- A topic tag looks the same everywhere now: in the list, in a stream's sidebar, in Edit Tags, and in Manage Tags.
- The Push to YouTube and Push to Twitch buttons are plain buttons now. Their logos keep the brand colors.
- Edit Tags has the same Add Tags / Remove Tags switch as the rest of the app, so it follows the theme.
- The header of the stream sidebar holds everything that acts on the stream in one row: Reschedule, New episode, Archive, and Delete, after the navigation. The date has a line of its own under the title.
- A stream's recording is told apart from other videos in its folder, such as a render. A recording is a file that OBS wrote, a file with a recording time in its name, or one the app archived; any other video shows as Video. Archive converts recordings only, and the video counter of a stream's row counts them only. If the app got one wrong, click the file's tag in Files to switch it. The first start after the update checks the videos of a library once and downloads nothing for it. The library size in the Streams header lists recordings and other videos apart.
- The Archived checkbox is gone. An archived stream shows the archive mark beside its date, and the mark can be set or taken off by hand in the archive dialog (Mark only).
- A stream's files can be filtered by kind: Recordings, Clips, Shorts, Combined, Thumbnails, and Other files. The six buttons have a row of their own above the files, each with an icon and an outline in the color of its kind. Click one to hide or show that kind, or Alt-click it to see that kind alone. The filters stay while you move between streams and reset when the sidebar closes. They replace the Video and Images buttons.
- The files of a stream have a footer that lists what the stream holds, kind by kind, and says how many files a filter is hiding.

## Player

- The Player's video has the zoom control of the thumbnail editor, bottom left: 100%, 150%, 200%, 400% and Fit, where 100% is the video's real size. It shows while the pointer is on the video and stays while the video is zoomed. It replaces the percentage badge. The mouse wheel stops on each of these zooms as it passes them, in the thumbnail editor too.
- The pop-out video window can zoom: the mouse wheel zooms at the pointer, a middle-click drag moves the zoomed picture, and a double middle-click shows the whole picture again. Handy for showing a detail on stream.
- The crop controls on the video keep clear of the zoom control and of the frame grab and pop-out buttons in the lower corners. They used to land on each other.
- In the Export Clip dialog, the audio tracks to include are toggle buttons now: a track that is on is filled and shows a check.
- The prompt for a video with more than one audio track says correctly which tracks an exported clip gets, and its buttons no longer wrap.
- The pop-out video gets its picture straight from the player now, without being compressed again on the way. Opening it no longer makes Windows Firewall ask about Stream Manager.
- The tooltips of the timeline's zoom bar name the zoom level ("2.5× zoom") on a line of its own, under the time. A bare "2.5×" beside a time could be read as a playback speed.

## Thumbnail editor

- The Assets panel says why it has nothing to show: on a new blank canvas or a template it showed a loading sign that never ended. It also says so when a stream's files are gone or the streams folder cannot be reached, and a list that could not be read shows the reason with a Try again button.
- The color rows of a gradient stay with their card when a card above it in the editor's sidebar is opened or closed. They used to glide to their new place on their own.
- A rectangle can have beveled corners: a switch above its corner radius chooses between round corners and corners cut straight.
- The selection tools under a selected layer keep clear of the zoom control in the lower left corner. They could cover it.

## Converter

- The Converter page has a History at its right: everything the app converted, archived, exported as a clip, or combined in the last year, newest first. It is still there after a restart and after the Finished list is cleared. An item opens to show its files, its stream, the preset, and how long it took, and a file's name opens its folder while the file is still there. The History folds away to a rail, like the sidebar of the Streams page.
- The conversion history names the file an archive became. It named a temporary file that is gone once the archive is done. It also records what became of a converted file that was kept beside its original because it came out larger.
- The Converter page keeps everything in view in a narrow window, where the open History takes part of its width: the dropdowns of the ready list stack under each other, the Converting and Finished rows put the preset's name and their figures on lines of their own, and Start all and Apply show their icon alone. Start all keeps its place at the top right at every width.
- Paths are written with backslashes everywhere, as Windows writes them. The Converter, its History, and Combine showed a folder with forward slashes, and so did a file inside a stream's folder in the list of a stream's videos and in the delete list.

## Settings

- Options that are turned on or off are switches now: every option in Settings, the calendar's settings, the Enable of a section in the thumbnail editor, and a rule that is on, among others. Checkboxes stay where you pick items or confirm a choice in a dialog. A theme shapes the switches with its settings for checkboxes.
- Each Settings section is now a card, like the Integrations page, so the sections are easy to tell apart while scrolling. Appearance moved up to second place, right after Profile.
- The Integrations page keeps its content to the same width as Settings.
- In a narrow window the row of tabs in Settings scrolls along with the page, so the tab of the section you are in stays in view.

## Integrations

- The sign-in for YouTube and Twitch can be reached from this PC only. Before, another device on your network could reach it for the few minutes a sign-in was open. Windows Firewall no longer asks about Stream Manager during a sign-in.
- The YouTube setup guide describes Google's new "Google hasn't verified this app" screen, where the way on is a link in a red box that ends in "(unsafe)".
- The warning before a key or secret is shown is easier to read, and its last line now says to hide the field again when you are done. It spoke of closing a view, and there is none to close.
- The dialog that offers to update Twitch after a stream names the right place for its setting: Integrations, under Twitch.

## Stream Relay

- The Stream Relay takes a stream from this PC only. Before, any device on your network could send one to it, and the Stream Key shown in the card was not checked. If your streaming software runs on this PC, nothing changes.
- For streaming software on a second PC, the Stream Relay card has a new switch, "Allow a stream from another device on my network". It gives the relay a stream key of its own (three random words, easy to type on another device), shows the address the second PC has to use, and refuses a stream that does not carry the key. If you had the relay on before this version, a notice at the first launch tells you about the change.

## Menus and pickers

- Menus and pickers that open from a button now stay with it and inside the window. They open above when there is no room below, follow their button when its panel scrolls, and close on Escape, on a click elsewhere, and on a second click on their button. A long list is never taller than the room it has, and scrolls. This covers the template lists in a stream's sidebar, the episode list, the tag suggestions, the font list, the Stream Relay's list of broadcasts, the month grid and the settings of the Streams calendar, the month grid of the date dialogs, the color, texture, and link pickers of Manage Tags, the Launcher's list of items, the Player's track color picker and Crop menu, and in the Thumbnail editor the thumbnail picker, the Asset sources menu, the palette popups, and the mask menu. Before, most of them always opened on one side and could run off the window or be cut off by their panel, and several came loose from their button on a scroll.
- Tooltips follow what they belong to, and go when it scrolls away from under the pointer. A tooltip with no room on any side could be drawn outside the window, as the one of Show in Explorer in the Player was with a long path; it now stays inside.
- The list of a stream's videos that shows on its video count no longer reaches over the title bar; a long one scrolls.
- The tooltip of the line that folds a sidebar (the navigation, the Streams and Converter sidebars, the Player's panel) shows at the pointer's height and follows it along the line. Before, it sat at the middle of the line, which could be far from the pointer.

## Keyboard

- Escape goes back one step per press, everywhere in the app. It first closes what is open (a popup, a menu, a dialog), then leaves the field you are in, which saves it, and then goes through the page's own steps. On the Streams page those are the files' select mode, the detail sidebar, the search, and the list's select mode. Before, one press sometimes did two things, and several popups did not answer to the key.
- Ctrl+W closes what the page has open: the sidebar on the Streams page and in the Launcher, the video in the Player, and the session in the Thumbnail editor. With nothing open it does nothing. Before, it closed the app.
- Ctrl+Q quits the app.
- In the Thumbnail editor, Escape deselects the selected layers.
- In a color field, Escape no longer sets the color to black. It leaves the field, and Ctrl+Backspace clears the color.
- In the search of the Streams page, Escape leaves the field first and clears the search on a later press. Before, it cleared what you had typed at once.

## Quitting

- The app now also asks before it quits while a stream is going through the Stream Relay, while a combine is running, and while cloud downloads or offloads are not finished. Before, it asked only for conversions, auto-rule file operations, and unsaved Settings.

## Privacy

- Paths shown in the app no longer show your Windows user folder. A path under it reads `%USERPROFILE%\...` (for example `%USERPROFILE%\Videos\Streams`), so the name of your Windows account stays off screen while the app is visible on a stream. Explorer opens such a path as it opens the full one. An error message that names a file reads the same way. In a field for a folder, a folder picked with Browse reads short, and what you type stays as you typed it.

## Security

- A download can be checked from this version on: the release exe carries a proof that it was built from the public repository, and a published release can no longer be changed. The repository's new Security page says how to check a file, and how to report a flaw privately.
- Hardening: the app's windows only ever show the app's own pages, and links from the app only open web addresses.
- The Stream Relay's YouTube stream key is now stored encrypted, like the app's other keys and tokens. A key saved by an older version is converted the first time this version starts.

## Troubleshooting

- The app keeps a log of what it prints while it runs, and Ctrl+Shift+` opens it in a window of its own: live, with a filter for warnings and errors and a Copy button. Settings has a button for it beside Open logs folder. Errors on a page, and the last lines of a conversion that failed, are in it too. Keys, tokens, and the name of your user folder are taken out of every line, so a copied log is safe to share when you report a problem.
- The app log starts with the versions the app runs on and the state of the graphics features, and it notes when one of the app's own processes dies or a window stops responding.
- The app records everything it sends to and receives from outside in a file in the logs folder (`sm-network.log`), about 20 MB at most. Its calls to YouTube, Twitch, Claude, and GitHub are kept with what was sent, what came back, and any error. Everything else is kept as an address and a status: the internet check, a favicon for the Launcher, a thumbnail image, and the start and end of a stream the relay forwards. Keys and tokens are left out. The file stays on your machine.
- The Stream Relay keeps a log of its own (`sm-relay.log`): when a stream arrived and ended, each step it asked of YouTube for the broadcast and what YouTube refused, and what ffmpeg printed. Stream keys are left out.
- The conversion history writes your user folder as %USERPROFILE%, as the other logs do. The records already in it are changed the first time the app starts.
- The auto-rules keep a log (`sm-auto-rules.log`): each file a rule took, where it went and how that place was chosen, and why a rule failed. Until now that stood only in the Activity list, which is empty again after a restart. It is kept for a year.
- Fixed: when the stream relay failed, the error shown in the app could include the stream address with your stream key. The key is now taken out of it.

## About

- The About dialog lists its open source libraries by what they are for, and is a little wider. The tooltip of the version link in the sidebar names the dialog it opens.

## Questions and bug reports

- Ask in the Discord server at https://discord.gg/MMjuHe6ZM2, or open an issue at https://github.com/pjmdesi/stream-manager/issues. A bug report is most useful with the Stream Manager version, your Windows version, and the steps that led to it.
