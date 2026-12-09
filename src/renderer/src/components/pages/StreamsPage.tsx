import { Fragment, memo, useState, useEffect, useCallback, useLayoutEffect, useMemo, useRef } from 'react'
import { useAdaptivePoll } from '../../hooks/useAdaptivePoll'
import ReactDOM from 'react-dom'
import { useAnimationConfig } from '../../hooks/useAnimationConfig'
import {
  Radio, ChevronRight, ChevronLeft, ChevronUp, ChevronDown, X,
  Film, Zap, CopyPlus, Cloud, CloudDownload, FolderOpen, Archive, Trash2, PencilLine, Plus,
  Image as ImageIcon, AlertTriangle, Loader2, ImageOff, Unlink2, ListFilter, GripHorizontal, Clapperboard, Square, CheckCheck, Check, ListChecks, Scissors, Tags, SquareDashedText, RefreshCw, Settings as SettingsIcon, ListRestart, Eye, WifiOff, CloudOff, ThumbsUp, ThumbsDown,
} from 'lucide-react'
import { Youtube as LucideYoutube, Twitch as LucideTwitch } from '../ui/BrandIcons'
import { Tooltip } from '../ui/Tooltip'
import { TruncatedText } from '../ui/TruncatedText'
import { Button } from '../ui/Button'
import { CollapsibleLabel } from '../ui/CollapsibleLabel'
import { Checkbox } from '../ui/Checkbox'
import { TagComboBox } from '../ui/TagComboBox'
import { TopicSelect } from '../ui/TopicSelect'
import { Modal } from '../ui/Modal'
import { DumpRetirementStrip } from '../DumpRetirement'
import { PathList } from '../ui/PathList'
import { RecycleBinNote } from '../ui/RecycleBinNote'
import { getCachedHydration, rememberHydration, stalePaths } from '../../lib/hydrationCache'
import { useStore } from '../../hooks/useStore'
import { formatBytes } from '../../lib/formatBytes'
import { useThumbnailEditor } from '../../context/ThumbnailEditorContext'
import { useCloudOps } from '../../context/CloudOpsContext'
import { useConversionJobs } from '../../context/ConversionContext'
import { useOpenItems, blockReasonText, type OpenSource } from '../../context/OpenItemsContext'
import { useInUse } from '../../hooks/useInUse'
import { useDragAutoScroll } from '../../hooks/useDragAutoScroll'
import { useRelayPrompt } from '../../context/RelayPromptContext'
import { usePageActivity } from '../../context/PageActivityContext'
import { PresetPickerModal } from '../streams/PresetPickerModal'
import { VideoCountTooltip } from '../streams/VideoCountTooltip'
import { BulkTagModal } from '../streams/BulkTagModal'
import { SaveAsTemplateButton } from '../streams/SaveAsTemplateButton'
import { Lightbox } from '../streams/Lightbox'
import { DisplayTagChip } from '../streams/DisplayTagChip'
import { ClampedComment } from '../streams/ClampedComment'
import { CloudDownloadModal, type CloudDownloadDestination } from '../streams/CloudDownloadModal'
import { YouTubeImportModal } from '../streams/YouTubeImportModal'
import { pickColorForNewTag } from '../../constants/tagColors'
import { ManageTagsModal } from '../ui/ManageTagsModal'
import { TemplatesModal } from '../ui/TemplatesModal'
import { TagChipEditor } from '../ui/TagChipEditor'
import { DatePicker, type DateMark } from '../ui/DatePicker'
import { TemplateBodyEditor, MergeFieldPicker, MERGE_FIELD_CHIP_CLASS } from '../ui/TemplateBodyEditor'
import { TwitchCategoryRenamePrompt } from '../ui/TwitchCategoryRenamePrompt'
import { v4 as uuidv4 } from 'uuid'
import type { ConversionPreset, ConversionJob, LiveBroadcast } from '../../types'
import { BroadcastLinkRef } from '../ui/BroadcastPicker'
import { LinkVideoModal, type VodListState } from '../streams/LinkVideoModal'
import { mergeStreamList, sameStreamFolder, thumbnailOverwritten } from '../../lib/streamListMerge'
import { VideoRow, bustThumbUrl } from '../streams/VideoRow'
import { TogglePill } from '../ui/TogglePill'
import { Globe, Lock, Link as LinkIcon, Link2, Unlink } from 'lucide-react'
import { useFieldSuggestion } from '../../hooks/useFieldSuggestion'
import { getTagColor, getTagTextureStyle } from '../../constants/tagColors'
import { videoMapKey, streamMetaKey } from '../../lib/videoMapKey'
import { streamFolderIndex } from '../../../../shared/streamKey'
import { rowActionClass } from '../ui/rowAction'
import { localDateString, localTimeString, localDateFromIso } from '../../lib/localDate'
import { ThumbImage, friendlyDate } from '../streams/ThumbImage'
import { SendToConverterModal } from '../streams/SendToConverterModal'
import { isAnyModalOpen, isTypingTarget } from '../../lib/shortcuts'
import { releaseThumbDecodes } from '../ui/VideoThumb'
import { StreamFilesGrid, parseSmThumbnailOrdinal, type FilesGridHandle } from '../streams/StreamFilesGrid'
import { toTwitchCompatibleTags, TWITCH_TAG_MAX_COUNT } from '../../lib/twitchTags'
import { YT_TAG_CHAR_LIMIT } from '../../lib/ytTagCount'
import { renderStreamTitle, displayWrapTitle, isPrimaryGameOf, detectTotalEpisodes, highestEpisodeNumber, TITLE_MERGE_KEYS, TITLE_KNOWN_KEYS, isStandalone, resolvePrimaryGame, applyMergeFields, normalizeStreamTypes } from '../../lib/streamTitle'
import { computeBroadcastMismatch, classifyMismatch, buildPullUpdate, outOfSyncSignature, type OutOfSyncItem } from '../../lib/broadcastMismatch'
import { OutOfSyncPanel } from '../streams/OutOfSyncPanel'
import { TwitchChannelPanel } from '../streams/TwitchChannelPanel'
import { StreamNavButtons } from '../streams/StreamNavButtons'
import { seriesNavFor } from '../../lib/seriesNav'
import type { StreamFolder, StreamMeta, AiSuggestField, LibrarySize, LibrarySizeBucket } from '../../types'

/** 1234 → "1.2K", 1500000 → "1.5M"; below a thousand the plain number. */
function compactCount(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, '')}M`
  if (n >= 1e3) return `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1).replace(/\.0$/, '')}K`
  return String(n)
}

/** "412 GB / 1.2 TB" when the library is cloud-synced (on disk / total),
 *  else just the total. */
function formatBucketSize(b: LibrarySizeBucket, cloud: boolean): string {
  return cloud ? `${formatBytes(b.onDisk)} / ${formatBytes(b.bytes)}` : formatBytes(b.bytes)
}

/** Header stat for the library's size (STR-2): the total beside the item
 *  count, with a per-type breakdown in the tooltip. */
function LibrarySizeStat({ size }: { size: LibrarySize }) {
  const rows: Array<[string, LibrarySizeBucket]> = [
    ['Videos', size.videos],
    ['Clips', size.clips],
    ['Images', size.images],
  ]
  if (size.other.count > 0) rows.push(['Other', size.other])
  return (
    <Tooltip
      side="bottom"
      maxWidth="max-w-sm"
      content={
        <div className="flex flex-col gap-1.5">
          <div className="text-gray-400">
            {size.cloud
              ? 'Space used on this PC / full size of the library. Offloaded files count toward the full size only.'
              : 'Disk space used by every file in the stream library.'}
          </div>
          <table className="tabular-nums">
            <tbody>
              {rows.map(([label, b]) => (
                <tr key={label}>
                  <td className="pr-3 text-gray-300">{label}</td>
                  <td className="pr-3 text-right text-gray-400">{b.count} file{b.count === 1 ? '' : 's'}</td>
                  <td className="text-right">{formatBucketSize(b, size.cloud)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      }
      triggerClassName="inline-flex"
    >
      <span className="tabular-nums">{formatBucketSize(size.total, size.cloud)}</span>
    </Tooltip>
  )
}

/** How long the out-of-sync check trusts just-pushed values over what the
 *  YouTube API returns (its read-after-write lag is usually seconds, but
 *  tag reads through videos.list have been observed stale for minutes).
 *  Within this window a genuine Studio-side edit to a just-pushed video
 *  goes unnoticed — acceptable, the next check after expiry catches it. */
const PUSH_OVERLAY_TTL_MS = 5 * 60 * 1000

// Categories with an extra Studio-only field the Data API can neither read
// nor write (verified against the videos resource docs 2026-09-03) —
// Gaming's "Game" picker, Education's detail fields. Drives the transient
// post-push banner AND the persistent studioFieldReminder task (STR-14).
const STUDIO_REMINDER_FRAGMENTS: Record<string, string> = {
  '20': 'the Game',                 // Gaming
  '27': 'the education details',    // Education
}
// Quiet window before the persistent reminder row appears — the field is
// usually set right after the push; only nag when it plausibly slipped.
const STUDIO_REMINDER_DELAY_MS = 10 * 60 * 1000

/** Caps for the per-stream rejected-AI-suggestions memory
 *  (meta.aiRejectedSuggestions): each field's list drops oldest entries
 *  past its cap, and a single entry stores at most AI_REJECT_ENTRY_MAX_CHARS
 *  characters — enough for the model to recognize "that suggestion" (only
 *  whole rejected descriptions ever hit it) without bloating _meta.json or
 *  the prompt. */
const AI_REJECT_LIST_MAX: Record<AiSuggestField, number> = {
  title: 10, description: 5, tagline: 10, tags: 10, 'twitch-tags': 10,
}
const AI_REJECT_ENTRY_MAX_CHARS = 400

/** Strip line breaks, tabs, and plain spaces from the EDGES of a stored
 *  title body. Interior whitespace — and exotic spaces like U+00A0 even at
 *  the edges — is deliberately preserved: creators use unusual spacing in
 *  titles for visual effect, and platforms only reliably strip ASCII
 *  whitespace at the edges. Exists because the contenteditable title editor
 *  can leave a leading newline in the body (found via todo streams #12:
 *  that newline plus nbsp runs made Twitch's normalized copy byte-differ
 *  forever). Applied on title save and by the load-time cleanup sweep. */
const sanitizeTitleBody = (s: string): string => s.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, '')

/** The stream item's "main" thumbnail (what a YT push uploads): preferred
 *  thumbnail basename → matching path → first thumbnail. Mirrors the sidebar's
 *  resolvedStreamItemThumb. */
function resolveStreamThumb(folder: StreamFolder): string | null {
  if (folder.thumbnails.length === 0) return null
  const preferredName = folder.meta?.preferredThumbnail
  if (preferredName) {
    const match = folder.thumbnails.find(p => (p.split(/[\\/]/).pop() ?? '') === preferredName)
    if (match) return match
  }
  return folder.thumbnails[0]
}

/** Twitch category for a stream. In "Pick Topic / Game tag" mode it's the
 *  chosen tag (`twitchGameName` when it's still one of the stream's topic
 *  tags) else the primary topic; in override mode (`syncGame === false`)
 *  it's the free-text `twitchGameName`. The pick is independent of the
 *  title's `{topic}`, so switching the live Twitch category never moves the
 *  YouTube/Twitch title. A stale free-text `twitchGameName` left on a stream
 *  in pick mode is ignored (not a current tag) so the push matches the
 *  dropdown, which shows the primary in that case. */
function resolveTwitchGame(meta: StreamMeta | null | undefined): string {
  const tag = meta?.twitchGameName?.trim() ?? ''
  if (meta?.syncGame === false) return tag
  return tag && (meta?.games ?? []).includes(tag) ? tag : resolvePrimaryGame(meta)
}

/** Today's date in local YYYY-MM-DD form. */
function todayStr(): string {
  return localDateString(new Date())
}

/** Known YouTube-title merge fields, shared with the Templates modal through
 *  lib/streamTitle so the two surfaces cannot drift: the picker keys, and
 *  every key the engine recognizes (picker keys plus legacy aliases), which
 *  drives chip rendering and the sidebar's preview detector (the preview
 *  only surfaces when one of these tokens appears verbatim in the field). */
const YT_TITLE_MERGE_KEYS = TITLE_MERGE_KEYS
const YT_TITLE_KNOWN_KEYS = TITLE_KNOWN_KEYS

/** Platform title length limits, counted against the *resolved* title
 *  (merge fields substituted). YouTube truncates video titles past 100
 *  chars; Twitch caps stream titles at 140. Drives the character
 *  counter under each title field. */
const YT_TITLE_CHAR_LIMIT = 100
const YT_DESCRIPTION_CHAR_LIMIT = 5000
const TWITCH_TITLE_CHAR_LIMIT = 140

/** Build the merge-field map for a single stream — same shape the
 *  sidebar's mergeFields useMemo produces, but available outside the
 *  React tree so push handlers can resolve title bodies before
 *  sending to YouTube / Twitch. */
function buildYtTitleMergeFields(
  meta: StreamMeta | null | undefined,
  folder: StreamFolder,
  folders: StreamFolder[],
): Record<string, string> {
  const m = meta
  // `{game}` resolves directly from the Topics / Games tag selection —
  // primary tag first, then falls back to games[0] or folder-detected
  // games. The standalone ytGameTitle input was retired; legacy meta
  // values stay on disk but no longer feed merge resolution so the
  // Topic/Game tag is the single source of truth.
  const primaryGame = resolvePrimaryGame(m) || m?.games?.[0] || folder.detectedGames?.[0] || ''
  // Series-specific keys collapse to '' on standalone streams so
  // templates that reference them render cleanly.
  const standalone = isStandalone(m)
  const allTopics = (m?.games ?? []).join(' ')
  return {
    // `topic`/`topics` are canonical; `game`/`games` stay as aliases so
    // templates authored before the rename keep resolving.
    topic: primaryGame,
    topics: allTopics,
    game: primaryGame,
    games: allTopics,
    season: standalone ? '' : (m?.ytSeason ?? '1'),
    episode: standalone ? '' : (m?.ytEpisode ?? ''),
    tagline: m?.ytCatchyTitle ?? '',
    title: m?.ytCatchyTitle ?? '',
    total_episodes: standalone ? '' : String(detectTotalEpisodes(folders, primaryGame, m?.ytSeason || '1')),
  }
}

/** Resolve `meta.ytTitle` (a raw template body) against the stream's
 *  current merge fields. Returns the final string that should be
 *  pushed to YouTube + displayed in the broadcast picker etc. */
function resolveYtTitle(
  meta: StreamMeta | null | undefined,
  folder: StreamFolder,
  folders: StreamFolder[],
): string {
  return applyMergeFields(meta?.ytTitle ?? '', buildYtTitleMergeFields(meta, folder, folders))
}

/** Resolve `meta.twitchTitle` (a raw template body) against the same
 *  merge fields the YT title uses. Only meaningful when the user has
 *  unchecked "Same as YouTube title"; otherwise the YT-resolved title
 *  is used for Twitch too. */
function resolveTwitchTitle(
  meta: StreamMeta | null | undefined,
  folder: StreamFolder,
  folders: StreamFolder[],
): string {
  return applyMergeFields(meta?.twitchTitle ?? '', buildYtTitleMergeFields(meta, folder, folders))
}

// Twitch comparison normalizers, shared by the sidebar's Push to Twitch
// in-sync check and the page-level "which stream does the channel show"
// match (STR-18). Twitch canonicalizes a few fields:
//   • Game name: the push resolves a search term to a game_id and the
//     channel API returns the platform-canonical name, so case and
//     whitespace may differ from the local meta.
//   • Title whitespace: Twitch collapses non-breaking spaces and stray
//     newlines to single spaces server-side; a byte comparison false-flags
//     such a title forever. Case stays significant (Twitch preserves it).
const twTitleKey = (s: string) => s.replace(/\s+/g, ' ').trim()
const twNormalize = (s: string) => s.trim().toLowerCase()
const twTagKey = (arr: string[]) => arr.slice().map(twNormalize).sort().join(',')

/** The values a Push to Twitch would send for this stream: the YouTube
 *  title when the sync flag is on (else the dedicated Twitch title), the
 *  resolved category, and the Twitch-compatible tags. */
function twitchEffectiveValues(folder: StreamFolder, folders: StreamFolder[]): { title: string; game: string; tags: string[] } {
  const meta = folder.meta
  const title = meta?.syncTitle !== false ? resolveYtTitle(meta, folder, folders) : resolveTwitchTitle(meta, folder, folders)
  return { title, game: resolveTwitchGame(meta), tags: toTwitchCompatibleTags(meta?.twitchTags ?? []).compat }
}

/** True when the Twitch channel currently shows this stream's details:
 *  the live channel values match what a push would send, or the stream's
 *  last-pushed snapshot matches while the channel still reflects that push
 *  (the fuzzy game-name case). Empty game or tags count as matching, the
 *  way the push preserves them. A stream with no title never matches. */
function streamMatchesTwitchChannel(
  folder: StreamFolder,
  folders: StreamFolder[],
  channel: { title: string; gameName: string; tags: string[] },
): boolean {
  const meta = folder.meta
  if (!meta) return false
  const { title, game, tags } = twitchEffectiveValues(folder, folders)
  if (!twTitleKey(title)) return false
  const titleInSync = twTitleKey(title) === twTitleKey(channel.title)
  const gameInSync = !game.trim() || twNormalize(game) === twNormalize(channel.gameName)
  const tagsInSync = tags.length === 0 || twTagKey(tags) === twTagKey(channel.tags)
  if (titleInSync && gameInSync && tagsInSync) return true
  if (meta.twitchLastPushedTitle === undefined) return false
  const snapshotStillReflectsTwitch = twTitleKey(channel.title) === twTitleKey(meta.twitchLastPushedTitle)
  return snapshotStillReflectsTwitch
    && twTitleKey(title) === twTitleKey(meta.twitchLastPushedTitle)
    && game.trim() === (meta.twitchLastPushedGame ?? '').trim()
    && twTagKey(tags) === twTagKey(meta.twitchLastPushedTags ?? [])
}

/** True when the given text contains at least one known YT title merge
 *  field token. Used by the sidebar to decide whether to show the
 *  rendered preview underneath the title field. */
function hasYtTitleMergeFields(text: string): boolean {
  return YT_TITLE_KNOWN_KEYS.some(k => text.includes(`{${k}}`))
}


/** Next episode number for (game, season) — one past the highest ytEpisode
 *  assigned to a stream strictly before `beforeDate` in the series. Reads
 *  the numbers the user actually assigned rather than counting rows: a
 *  series' numbering can include episodes streamed as secondary segments
 *  of OTHER streams (which live in a different series' rows), so counting
 *  rows undershoots — and manual corrections must win. Streams without a
 *  numeric ytEpisode still raise the floor via the row count, so an
 *  unnumbered series keeps the old count+1 behavior. Treats ytSeason `''`
 *  / undefined as '1' to match every other place that defaults the first
 *  season. The caller is expected to exclude the current folder from
 *  `allFolders`. */
function detectEpisodeNumber(allFolders: StreamFolder[], gameName: string, season: string, beforeDate?: string): number {
  if (!gameName) return 1
  const s = season || '1'
  // Primary-game membership only (isPrimaryGameOf): a stream carrying the
  // game as a SECONDARY tag belongs to a different series — counting it
  // here handed out duplicate episode numbers (the 2-game "Alters pt 1 +
  // Beat Saber pt 10" stream registered as Alters episode 10).
  const series = allFolders.filter(f =>
    !f.isMissing &&
    !isStandalone(f.meta) &&
    isPrimaryGameOf(f, gameName) &&
    (f.meta?.ytSeason || '1') === s &&
    (!beforeDate || f.date < beforeDate)
  )
  return Math.max(highestEpisodeNumber(series), series.length) + 1
}

/** Multi-line link list for the `{season_links}` description merge field.
 *  Format: `Episode N: Title - https://youtu.be/<id>` per line, newest
 *  previous episode first. Eligibility: same first-game tag, same season,
 *  date strictly before the current stream, AND has `ytVideoId` (no link =
 *  nothing to share). Title resolution: ytCatchyTitle → ytTitle → YT API
 *  fetch (blocking, only for episodes missing both stored titles). */
async function computeSeasonLinks(
  allFolders: StreamFolder[],
  game: string,
  season: string,
  currentDate: string,
): Promise<string> {
  if (!game) return ''
  const s = season || '1'
  const previous = allFolders.filter(f =>
    !f.isMissing &&
    !isStandalone(f.meta) &&
    isPrimaryGameOf(f, game) &&
    (f.meta?.ytSeason || '1') === s &&
    f.date < currentDate &&
    !!f.meta?.ytVideoId
  )
  if (previous.length === 0) return ''

  const chronological = [...previous].sort((a, b) => a.date.localeCompare(b.date))
  const positionByPath = new Map<string, number>()
  chronological.forEach((f, i) => positionByPath.set(f.folderPath, i + 1))

  const needsApi = previous.filter(f => !(f.meta?.ytCatchyTitle || f.meta?.ytTitle))
  const fetchedTitles = new Map<string, string>()
  if (needsApi.length > 0) {
    await Promise.all(needsApi.map(async f => {
      const id = f.meta?.ytVideoId
      if (!id) return
      try {
        const video = await window.api.youtubeGetVideoById(id)
        if (video?.snippet?.title) fetchedTitles.set(f.folderPath, video.snippet.title)
      } catch { /* missing title → falls through to placeholder */ }
    }))
  }

  const ordered = [...previous].sort((a, b) => b.date.localeCompare(a.date))
  return ordered.map(f => {
    const ep = f.meta?.ytEpisode || String(positionByPath.get(f.folderPath) ?? '?')
    // ytTitle is a raw template body — RENDER it (episodes without a
    // tagline used to put literal "{game} [PART {episode}]" markers into
    // pushed descriptions).
    const title = f.meta?.ytCatchyTitle
      || (f.meta?.ytTitle ? renderStreamTitle(f, allFolders) : '')
      || fetchedTitles.get(f.folderPath)
      || '(unknown)'
    const url = `https://youtu.be/${f.meta?.ytVideoId}`
    return `Episode ${ep}: ${title} - ${url}`
  }).join('\n')
}

/** A stream is "pending" (upcoming) when its date is in the future, OR it's
 *  today and no 'full' recording for today's date has been captured yet.
 *  Matches the same logic StreamsPage uses to tint upcoming rows teal. */
function isPendingStream(folder: StreamFolder, today: string): boolean {
  if (folder.isMissing || folder.meta?.archived) return false
  if (folder.date < today) return false
  if (folder.date > today) return true
  const map = folder.meta?.videoMap
  return !folder.videos.some(v => {
    const name = v.split(/[\\/]/).pop() ?? ''
    if (!name.startsWith(folder.date)) return false
    // Rel-path key, NOT basename — a recording living in a subfolder
    // would otherwise never match and the stream stayed teal "upcoming"
    // after it landed. 'combined' counts: after combine-and-delete the
    // combined file IS the stream's recording.
    const cat = map?.[videoMapKey(folder.folderPath, v)]?.category
    return cat === 'full' || cat === 'combined'
  })
}

/** Group folders by date into the marker map the DatePicker popup uses
 *  for its stream dots (one dot per stream, archived ones ringed). */
function buildDateMarks(folders: StreamFolder[] | undefined): Map<string, DateMark[]> {
  const map = new Map<string, DateMark[]>()
  if (!folders) return map
  for (const f of folders) {
    if (!f.date || f.isMissing) continue
    const arr = map.get(f.date) ?? []
    arr.push({ archived: !!f.meta?.archived })
    map.set(f.date, arr)
  }
  return map
}

/**
 * Streams page — new architecture. Replaces the table-with-modal layout of
 * StreamsPage with a master-detail workspace: list in the main area, all
 * stream-item editing surfaces (metadata, actions, integrations) in a right
 * sidebar that populates when an item is selected.
 *
 * Phase 2 (current): sidebar contents — skip-episode nav at top, read-only
 * metadata display in the middle (scrollable), sticky bottom action area
 * with action-button row + push-button row. Actions are visually present
 * but stubbed (no-op + console log) — wiring lands in a later phase.
 *
 * Earlier: phase 1 — page shell + basic list + ID-based selection +
 * mount-always state persistence.
 */
export function StreamsPage({
  isVisible,
  onSendToPlayer,
  onSendToConverter,
  onSendToCombine,
  pendingSelect,
  onAutoPushCategoryMiss,
  onOpenIntegrations,
  onConvertDump,
}: {
  isVisible: boolean
  onSendToPlayer: (file: string, opts?: { navigate?: boolean }) => void
  onSendToConverter: (files: string[], stream?: { folderPath: string; label: string }) => void
  onSendToCombine: (files: string[], stream?: { folderPath: string; label: string; date?: string }) => void
  /** When the token bumps, select/open this stream's detail sidebar — by
   *  folderPath (converter's "from stream" link) or by exact stream key
   *  (App's auto-push failure modal). */
  pendingSelect?: { folderPath?: string; streamKey?: string; token: number } | null
  /** The unattended ('always') post-stream Twitch push couldn't apply the
   *  category. App surfaces this as an app-level modal — page banners are
   *  unreachable for an unattended push (they render only in the affected
   *  stream's open sidebar and clear on selection). */
  onAutoPushCategoryMiss?: (info: { streamKey: string; title: string; game: string }) => void
  /** Navigate to the Integrations page — the empty-library state points
   *  fresh users there to connect their accounts. */
  onOpenIntegrations?: () => void
  /** Open the dump-to-folders conversion (App holds the modal). The
   *  retirement strip at the top of the page leads there (APP-54). */
  onConvertDump?: () => void
}) {
  const { config, updateConfig } = useStore()
  const { openEditor: openThumbnailEditor, requestThumbnailRerender } = useThumbnailEditor()
  const [folders, setFolders] = useState<StreamFolder[]>([])
  // Empty-library onboarding nudges: the YouTube import prompt can be
  // dismissed permanently ("Start fresh") — localStorage, matching the
  // other UI-only prefs.
  const [importPromptDismissed, setImportPromptDismissed] = useState(() => localStorage.getItem('importPromptDismissed') === 'true')
  const [emptyImportOpen, setEmptyImportOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  // ID-based selection so a refresh of `folders` (e.g. streams:changed) never
  // accidentally drops the user's current selection just because the
  // underlying array reshuffles.
  // Canonical stream identity = folder.relativePath (the date in dump mode,
  // the root-relative folder path in folder mode). NEVER folderPath: in dump
  // mode every stream shares folderPath (the dump dir), which collapsed
  // selection/edits/archive onto the first row.
  const [selectedStreamKey, setSelectedStreamKey] = useState<string | null>(null)
  // Nav subtext (nav redesign Pass C): the open stream's rendered title
  // (or its date when the title renders empty) under the Streams nav
  // item; cleared when nothing is selected. The setter ignores identical
  // values, so keying on `folders` (which changes on every meta write)
  // costs nothing beyond the cheap re-derivation.
  const { setNavSubtext } = usePageActivity()
  useEffect(() => {
    if (!selectedStreamKey) { setNavSubtext('streams', null); return }
    const f = folders.find(x => x.relativePath === selectedStreamKey)
    setNavSubtext('streams', f ? (renderStreamTitle(f, folders).trim() || f.date) : null)
  }, [selectedStreamKey, folders, setNavSubtext])
  // Path-shaped select requests (App's navigateToStream, reschedule + new-
  // stream success) may arrive before the folder exists in state — stash and
  // resolve to the stream key as soon as the row appears. In dump mode a
  // bare folderPath is inherently ambiguous (shared root) and resolves to
  // the first row, same as before.
  const pendingSelectPathRef = useRef<string | null>(null)
  // (foldersRef is declared further down with the relay-lifecycle refs and
  // kept fresh there; the callback below only reads it at call time.)
  const selectByFolderPath = useCallback((folderPath: string) => {
    const f = foldersRef.current.find(x => x.folderPath === folderPath)
    if (f) setSelectedStreamKey(f.relativePath)
    else pendingSelectPathRef.current = folderPath
  }, [])
  useEffect(() => {
    foldersRef.current = folders
    const pending = pendingSelectPathRef.current
    if (!pending) return
    const f = folders.find(x => x.folderPath === pending)
    if (f) { pendingSelectPathRef.current = null; setSelectedStreamKey(f.relativePath) }
  }, [folders])
  // Reconcile a selection whose stream vanished OUTSIDE SM (folder deleted
  // in Explorer, removed by the sync client): without this the sidebar sat
  // full-width showing the dead stream's details. An externally-deleted
  // folder doesn't leave the list — its meta entry keeps it as a red
  // `isMissing` row — so the trigger is the HEALTH TRANSITION: the
  // selected row was healthy on a previous pass and is now missing/absent.
  // Keyed on `folders` only (not the selection) so flows that set a new
  // key just before their reload lands (reschedule, dump→folder
  // conversion) aren't clobbered, and deliberately selecting an
  // already-missing row sticks (it was never healthy while selected).
  const selectedKeyForReconcileRef = useRef<string | null>(null)
  const reconcileStateRef = useRef<{ key: string | null; sawHealthy: boolean }>({ key: null, sawHealthy: false })
  useEffect(() => {
    selectedKeyForReconcileRef.current = selectedStreamKey
    const st = reconcileStateRef.current
    if (st.key !== selectedStreamKey) {
      st.key = selectedStreamKey
      // Snapshot health AT SELECTION TIME. The folders-keyed effect below
      // only samples when the list changes, and selecting a stream doesn't
      // change the list — without this snapshot, a selection made and then
      // externally deleted never registered as "was healthy", so the
      // transition check below never fired.
      const row = selectedStreamKey ? foldersRef.current.find(f => f.relativePath === selectedStreamKey) : undefined
      st.sawHealthy = !!row && !row.isMissing
    }
  })
  useEffect(() => {
    if (loading || folders.length === 0) return
    const key = selectedKeyForReconcileRef.current
    const st = reconcileStateRef.current
    if (st.key !== key || !key) return
    const row = folders.find(f => f.relativePath === key)
    const healthy = !!row && !row.isMissing
    if (healthy) { st.sawHealthy = true; return }
    if (st.sawHealthy) {
      st.sawHealthy = false
      setSelectedStreamKey(null)
    }
  }, [folders, loading])
  // When set, the "pick which videos to send to the converter" modal is open
  // for this folder (shown only for folders with more than one video).
  const [sendConverterFolder, setSendConverterFolder] = useState<StreamFolder | null>(null)
  // External navigation: when App bumps pendingSelect's token (e.g. the
  // converter's "from stream" link), open that folder's detail sidebar.
  const lastSelectTokenRef = useRef(0)
  useEffect(() => {
    if (!pendingSelect || pendingSelect.token === lastSelectTokenRef.current) return
    lastSelectTokenRef.current = pendingSelect.token
    // A link from another page opens one stream's detail. Select mode,
    // left on, stayed on around it, with the list still reading as a
    // selection and a row click toggling rows instead of opening them
    // (STR-47); it ends here, as the toggle's own exit does.
    setSelectMode(false)
    setSelectedPaths(new Set())
    if (pendingSelect.streamKey) setSelectedStreamKey(pendingSelect.streamKey)
    else if (pendingSelect.folderPath) selectByFolderPath(pendingSelect.folderPath)
  }, [pendingSelect]) // eslint-disable-line react-hooks/exhaustive-deps
  // Stream-type color/texture assignments live in electron-store; we load
  // them once on mount. Currently read-only here — the swatch picker UX
  // for editing them stays on the old page until phase 4. The keys are
  // also used as the source-of-truth list of "known" stream types when
  // suggesting in the combobox.
  const [tagColors, setTagColors] = useState<Record<string, string>>({})
  const [tagTextures, setTagTextures] = useState<Record<string, string>>({})
  // Game tag → YT tag template id. Managed in ManageTagsModal's Topics
  // tab; consumed by SidebarDetail's auto-apply effect to seed ytTags
  // when a stream gains its first game and YT tags are still empty.
  const [gameTagsLinks, setGameTagsLinks] = useState<Record<string, string>>({})
  // Template lists for title/description/tag merge-field substitution. Used
  // by the InlineTemplateSelect dropdowns above each editable field in the
  // sidebar. When the user picks a template, its body is run through
  // applyMergeFields with the current stream's meta values and the result
  // overwrites the field. Loaded once on mount; refresh via the templates
  // page if the user edits them while the streams page is open.
  const [ytTitleTemplates, setYtTitleTemplates] = useState<Array<{ id: string; name: string; template: string }>>([])
  const [ytDescTemplates, setYtDescTemplates] = useState<Array<{ id: string; name: string; description: string }>>([])
  const [ytTagTemplates, setYtTagTemplates] = useState<Array<{ id: string; name: string; tags: string[] }>>([])
  const [twitchTagTemplates, setTwitchTagTemplates] = useState<Array<{ id: string; name: string; tags: string[] }>>([])
  // Integration connection state. Push buttons are disabled when offline so
  // we don't fire an IPC that's certain to fail with a confusing auth error.
  const [ytConnected, setYtConnected] = useState(false)
  // Cached YouTube video categories list (region-defaulted to 'US').
  // Fetched once on YT connect — the list rarely changes and a session-
  // long cache avoids reloading per sidebar mount. Only `assignable`
  // entries are kept; the dropdown filters those automatically.
  const [ytCategories, setYtCategories] = useState<{ id: string; title: string; assignable: boolean }[]>([])
  // YouTube API quota state. Sticky in the main process until midnight
  // Pacific Time, mirrored here so the renderer can surface a banner +
  // pause auto-refresh / disable push/pull. Initial value fetched on
  // mount; subsequent changes pushed via `onYouTubeQuotaChanged`.
  const [ytQuota, setYtQuota] = useState<{ exceeded: boolean; resetsAt: string | null }>({ exceeded: false, resetsAt: null })
  useEffect(() => {
    window.api.youtubeGetQuotaState?.().then(setYtQuota).catch(() => {})
    const unsubscribe = window.api.onYouTubeQuotaChanged?.(setYtQuota)
    return () => { unsubscribe?.() }
  }, [])
  // Broadcast picker data — loaded once when YT is connected. Upcoming
  // (scheduled) broadcasts are eager-loaded so the sidebar's picker is
  // instant. VODs (completed) load lazily on first dropdown open since
  // the list can be hundreds of items and we don't want to spend the
  // bandwidth on page mount.
  const [ytBroadcasts, setYtBroadcasts] = useState<LiveBroadcast[]>([])
  const [ytVods, setYtVods] = useState<LiveBroadcast[]>([])
  // The link modal's view of the VOD list (STR-39), mirrored in a ref so
  // the loader below reads the current phase without re-creating itself.
  const [ytVodList, setYtVodList] = useState<VodListState>({ phase: 'idle', checking: false, newIds: [], error: null })
  const ytVodListRef = useRef(ytVodList)
  const patchVodList = useCallback((patch: Partial<VodListState>) => {
    ytVodListRef.current = { ...ytVodListRef.current, ...patch }
    setYtVodList(ytVodListRef.current)
  }, [])
  /** When the channel was last walked in full (from the cache or a walk). */
  const ytVodsFetchedAtRef = useRef<number | null>(null)
  /** Last look for newer videos; one per minute is plenty. */
  const ytVodsDeltaAtRef = useRef(0)
  /** A full walk running behind a cached list: its pages are not shown. */
  const ytVodsBackgroundWalkRef = useRef(false)
  const [ytBroadcastsLoading, setYtBroadcastsLoading] = useState(false)
  // Out-of-sync panel: remote snapshot per linked video id + check state +
  // current thumbnail hash per folder (for the thumbnail-needs-push field).
  const [outOfSyncRemote, setOutOfSyncRemote] = useState<Record<string, LiveBroadcast>>({})
  const [thumbHashById, setThumbHashById] = useState<Record<string, string | null>>({})
  const [outOfSyncLoading, setOutOfSyncLoading] = useState(false)
  const [outOfSyncCheckedAt, setOutOfSyncCheckedAt] = useState<number | null>(null)
  // Last check failure — drives the panel's "check failed" + Retry state
  // instead of the old infinite "Checking YouTube…" spinner.
  const [outOfSyncError, setOutOfSyncError] = useState<string | null>(null)
  // Values we KNOW just landed on YouTube, per video id. YouTube's
  // read-after-write can serve stale snippets for a while after an update
  // (worst through the videos.list batches used for older videos, which
  // aren't in the broadcasts/VOD pools where the push path overlays its own
  // refetch), so for a grace window the out-of-sync check trusts these over
  // whatever the API returns. Without this a bulk push flipped each item
  // into "Changed on YouTube": local meta updated instantly while the cached
  // remote stayed pre-push, and the post-push re-check then read YouTube's
  // stale values and kept the items there until its index caught up.
  const recentPushOverlayRef = useRef(new Map<string, {
    at: number
    title: string
    description: string
    tags: string[]
    categoryId?: string
    privacy?: string
    scheduledStartTime?: string
  }>())
  const applyPushOverlay = useCallback((b: LiveBroadcast): LiveBroadcast => {
    const ov = recentPushOverlayRef.current.get(b.id)
    if (!ov || Date.now() - ov.at > PUSH_OVERLAY_TTL_MS) return b
    const next: LiveBroadcast = {
      ...b,
      snippet: { ...b.snippet, title: ov.title, description: ov.description, tags: [...ov.tags] },
      status: { ...b.status },
    }
    if (ov.categoryId) next.snippet.categoryId = ov.categoryId
    if (ov.privacy) next.status.privacyStatus = ov.privacy
    if (ov.scheduledStartTime) next.snippet.scheduledStartTime = ov.scheduledStartTime
    return next
  }, [])
  const [twConnected, setTwConnected] = useState(false)
  // Cached Twitch channel snapshot — the title / category / tags
  // currently set on the channel. Compared against local stream meta
  // to determine whether the Push to Twitch button has anything to
  // push. Fetched once when Twitch becomes connected and refreshed
  // optimistically after a successful push (so the button immediately
  // reflects the new in-sync state without a roundtrip).
  const [twitchChannel, setTwitchChannel] = useState<{ title: string; gameName: string; tags: string[] } | null>(null)
  // Twitch channel panel state (STR-18). checkedAt stamps every update of
  // the channel snapshot, whether a fetch or a push seeded it, so the panel
  // can say how fresh its picture is.
  const [twitchCheckedAt, setTwitchCheckedAt] = useState<number | null>(null)
  const [twitchChannelLoading, setTwitchChannelLoading] = useState(false)
  const [twitchChannelError, setTwitchChannelError] = useState<string | null>(null)
  /** setTwitchChannel plus the freshness stamp. Every writer goes through
   *  this (fetches, the sidebar push, the post-stream pushes). */
  const updateTwitchChannel = useCallback((v: React.SetStateAction<{ title: string; gameName: string; tags: string[] } | null>) => {
    setTwitchChannel(v)
    setTwitchCheckedAt(Date.now())
  }, [])
  /** Re-read the channel from Twitch. Errors show in the panel; the
   *  previous snapshot stays so a transient failure does not blank it. */
  const refreshTwitchChannel = useCallback(async () => {
    setTwitchChannelLoading(true)
    try {
      const info = await window.api.twitchGetChannel?.()
      if (info) {
        updateTwitchChannel(info)
        setTwitchChannelError(null)
      } else {
        setTwitchChannelError('Twitch returned no channel details.')
      }
    } catch (e: any) {
      setTwitchChannelError(e?.message ?? String(e))
    } finally {
      setTwitchChannelLoading(false)
    }
  }, [updateTwitchChannel])
  // Sidebar feedback banners — an ARRAY now, not a single slot, so a
  // YouTube success message and a Twitch success message from the same
  // "Push to all" can coexist (each platform's handler appends its own
  // banner; both stack vertically in the sidebar until each times out).
  // Banners are tagged with the stream key they were emitted from so a
  // banner from a push that completes after the user switches streams
  // doesn't surface on the new stream — only banners matching the
  // currently-selected stream render.
  // `action`, when supplied, renders a small inline button next to the
  // message that opens an external URL via `window.api.openUrl`. Plain
  // banners auto-dismiss after 4 s; banners with an action stay up for
  // 10 s so the user has time to notice + click. Either kind can be
  // clicked anywhere to dismiss early.
  type BannerShape = {
    id: string
    streamKey: string
    type: 'success' | 'error'
    message: string
    action?: { url: string; label: string }
  }
  const [banners, setBanners] = useState<BannerShape[]>([])
  const showBanner = useCallback((entry: Omit<BannerShape, 'id'>) => {
    const id = `b-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    setBanners(prev => [...prev, { ...entry, id }])
    // Errors don't auto-dismiss: they're rare, actionable, and often several
    // sentences (the 4s fade cut them off mid-read). They stay until clicked
    // away — and still clear automatically on stream switch / sidebar close.
    if (entry.type === 'error') return
    const delay = entry.action ? 10000 : 4000
    // No need to track this timeout for clearing — the filter is a
    // no-op if the entry has already been removed (manual dismiss /
    // stream change). React doesn't warn for setState in a fired
    // setTimeout as long as the component is still mounted.
    setTimeout(() => {
      setBanners(prev => prev.filter(b => b.id !== id))
    }, delay)
  }, [])
  const dismissBanner = useCallback((id: string) => {
    setBanners(prev => prev.filter(b => b.id !== id))
  }, [])
  // Banners belong to the stream they were emitted from — switching
  // streams (or closing the sidebar) drops all banners so the new
  // selection doesn't read a leftover notice from the previous item.
  useEffect(() => { setBanners([]) }, [selectedStreamKey])
  // Reschedule modal target — when set, the modal is rendered. Captures the
  // folder by path (not reference) so the modal survives a folders refresh.
  const [rescheduleTargetKey, setRescheduleTargetKey] = useState<string | null>(null)
  // Captured at click time from the sidebar's date dot — drives the
  // RescheduleModal's pull-mode / conflict-mode behavior. Cleared
  // when the modal closes so a subsequent normal reschedule reverts
  // to edit mode.
  const [rescheduleDateDirection, setRescheduleDateDirection] = useState<'local' | 'remote' | 'both' | 'unknown' | undefined>(undefined)
  // Last folder the reschedule key resolved to, so the modal survives the
  // reload that drops the old key after step one's rename (STR-24).
  const rescheduleTargetSnapshotRef = useRef<{ key: string; folder: StreamFolder } | null>(null)
  const [deleteTargetKey, setDeleteTargetKey] = useState<string | null>(null)
  const deleteTargetSnapshotRef = useRef<StreamFolder | null>(null)
  // After-push rename prompt state. Set when a Twitch push's canonical
  // game name differs from what we sent — surfaces the
  // TwitchCategoryRenamePrompt modal. Gated against
  // `config.twitchSkipCategoryRenamePrompt` at the prop callback level
  // so a suppressed prompt is never even staged here.
  const [categoryRenamePrompt, setCategoryRenamePrompt] = useState<{ sent: string; canonical: string } | null>(null)
  // Video-count-tooltip row click: open that stream's sidebar and flash a
  // focus ring on the clicked file in the media grid. Direct file access
  // deliberately stays behind the sidebar's Open Folder button. The token
  // makes repeat clicks on the same file re-trigger the ring.
  const [fileHighlight, setFileHighlight] = useState<{ path: string; token: number } | null>(null)
  const handleVideoFileClick = useCallback((relativePath: string, filePath: string) => {
    setSelectedStreamKey(relativePath)
    setFileHighlight(prev => ({ path: filePath, token: (prev?.token ?? 0) + 1 }))
  }, [])
  const [newStreamOpen, setNewStreamOpen] = useState(false)
  // Cloud-download prompt for send-to-player when the chosen video is a cloud
  // placeholder. Confirming hands the download to the cloud-ops pin queue
  // and closes the prompt; the file is routed to its destination when the
  // queue reports it landed (effect below), without navigating (STR-19).
  const [cloudDownload, setCloudDownload] = useState<{
    filePath: string
    fileName: string
    action: CloudDownloadDestination
  } | null>(null)
  // Files whose download the user confirmed and that still owe a hand-off.
  const pendingCloudOpensRef = useRef<Map<string, CloudDownloadDestination>>(new Map())
  // When set, the New Stream modal opens in "New episode" mode with this
  // folder as the source. Cleared on close. The path-based key (not the
  // folder object) survives folder-list refreshes without going stale.
  const [newEpisodeSourceKey, setNewEpisodeSourceKey] = useState<string | null>(null)
  // Archive flow state — mirrors StreamsPage. `archiveTargetKeys`
  // is the list of folders waiting for a preset pick. Single-folder
  // archive from the sidebar populates a 1-element array; bulk archive
  // from select mode populates many. After the preset is picked,
  // `pendingArchiveDecision` holds the already-archived-files warning.
  const [archiveTargetKeys, setArchiveTargetKeys] = useState<string[]>([])
  const [pendingArchiveDecision, setPendingArchiveDecision] = useState<{
    preset: ConversionPreset
    selectedFolders: StreamFolder[]
    taggedFiles: string[]
    totalFiles: number
  } | null>(null)
  // List view controls: search query + sort mode. Sort defaults to newest
  // first since that's the most common workflow (today's stream at the top
  // for quick post-stream tasks).
  const [searchQuery, setSearchQuery] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)
  // Search-syntax hint tooltip: shown while the input is hovered OR focused
  // but only until the user starts typing (controlled `open`).
  const [searchHovered, setSearchHovered] = useState(false)
  const [searchFocused, setSearchFocused] = useState(false)
  // Imperative handle to the open stream's files grid, so the keyboard handler
  // can drive its select mode (Ctrl+Shift+A) / select-all (Ctrl+A) when the
  // detail sidebar is open. Null when no sidebar / the stream has no files.
  const filesGridRef = useRef<FilesGridHandle | null>(null)
  const [sortMode, setSortMode] = useState<'date-desc' | 'date-asc' | 'title-asc'>('date-desc')
  // Cache-busting key for thumbnail file:// URLs. Bumped when streams:changed
  // fires so renamed/swapped thumbnail files refetch instead of serving the
  // stale cached image.
  const [thumbsKey, setThumbsKey] = useState(() => Date.now())
  // Per-stream cache-busting keys — bumped by SCOPED streams:changed events
  // so one stream's file change re-fetches only that row's thumbnail
  // instead of flashing every thumbnail on the page (todo #43). A row's
  // effective key is the max of the global key and its own.
  const [streamThumbsKeys, setStreamThumbsKeys] = useState<Record<string, number>>({})
  const thumbsKeyFor = useCallback(
    (f: StreamFolder) => Math.max(thumbsKey, streamThumbsKeys[f.relativePath] ?? 0),
    [thumbsKey, streamThumbsKeys],
  )
  // Cross-stream surfaces (the out-of-sync panel mixes rows from many
  // streams behind a single key prop) take the max of everything — a
  // scoped bump re-busts that small panel rather than leaving one of its
  // rows stale after an in-place thumbnail overwrite.
  const anyStreamThumbsKey = useMemo(
    () => Object.values(streamThumbsKeys).reduce((a, b) => Math.max(a, b), thumbsKey),
    [thumbsKey, streamThumbsKeys],
  )

  // ── Thumbnail resize (drag the handle on the right of any thumbnail cell)
  // The width is persisted to config.listThumbWidth on mouseup. While dragging,
  // a useLayoutEffect compensates for row-height jitter so the dragged thumb
  // doesn't drift away from the cursor as the row reflows.
  const MIN_THUMB_WIDTH = 85
  const MAX_THUMB_WIDTH = 170
  const [thumbWidth, setThumbWidth] = useState(() => config.listThumbWidth ?? MIN_THUMB_WIDTH)
  const dragThumbWidthRef = useRef(thumbWidth)
  useEffect(() => {
    if (typeof config.listThumbWidth !== 'number') return
    if (config.listThumbWidth === thumbWidth) return
    setThumbWidth(config.listThumbWidth)
    dragThumbWidthRef.current = config.listThumbWidth
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.listThumbWidth])
  const listScrollRef = useRef<HTMLDivElement>(null)
  // Auto-scroll the streams list so the currently-selected row stays in
  // view as the user navigates (sidebar prev/next episode buttons,
  // duplicate-to-new-episode, etc). `block: 'nearest'` is a no-op when
  // the row is already visible — it only nudges enough to bring an
  // off-screen row into the scroll container. The data-folder-path
  // marker on each <tr> is the lookup key.
  useEffect(() => {
    if (!selectedStreamKey) return
    const scrollEl = listScrollRef.current
    if (!scrollEl) return
    // Defer one frame so the row exists in the DOM after the selection
    // state change triggers its render.
    const id = requestAnimationFrame(() => {
      const row = scrollEl.querySelector<HTMLElement>(`tr[data-stream-key="${CSS.escape(selectedStreamKey)}"]`)
      if (!row) return
      // The column-header <thead> is sticky inside this same scroll
      // container, so a plain scrollIntoView parks upward-scrolled rows
      // underneath it (most visible on the very first row). scroll-margin
      // is the standards hook scrollIntoView respects for exactly this —
      // set it to the live header height so the row lands below it.
      const header = scrollEl.querySelector('thead')
      row.style.scrollMarginTop = `${header?.getBoundingClientRect().height ?? 0}px`
      row.scrollIntoView({ block: 'nearest', behavior: anim.scrollBehavior })
    })
    return () => cancelAnimationFrame(id)
  }, [selectedStreamKey])
  const dragThumbElRef = useRef<HTMLElement | null>(null)
  const dragStartThumbTopRef = useRef<number>(0)
  useLayoutEffect(() => {
    const thumbEl = dragThumbElRef.current
    const scrollEl = listScrollRef.current
    if (!thumbEl || !scrollEl) return
    const drift = thumbEl.getBoundingClientRect().top - dragStartThumbTopRef.current
    if (Math.abs(drift) > 0.1) scrollEl.scrollTop += drift
  })
  const startThumbResize = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const startX = e.clientX
    const startWidth = dragThumbWidthRef.current
    const thumbEl = (e.currentTarget as HTMLElement).closest('td') as HTMLElement | null
    dragThumbElRef.current = thumbEl
    dragStartThumbTopRef.current = thumbEl?.getBoundingClientRect().top ?? 0
    const onMove = (me: MouseEvent) => {
      const newWidth = Math.round(Math.max(MIN_THUMB_WIDTH, Math.min(MAX_THUMB_WIDTH, startWidth + me.clientX - startX)))
      dragThumbWidthRef.current = newWidth
      setThumbWidth(newWidth)
    }
    const onUp = () => {
      dragThumbElRef.current = null
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      updateConfig({ listThumbWidth: dragThumbWidthRef.current })
      // Swallow the synthetic click that browsers fire after a drag that
      // ends outside the drag handle — prevents an unwanted row-toggle.
      let removed = false
      const detach = () => {
        if (removed) return
        removed = true
        window.removeEventListener('click', swallowClick, true)
      }
      const swallowClick = (ev: MouseEvent) => { ev.stopPropagation(); detach() }
      window.addEventListener('click', swallowClick, true)
      setTimeout(detach, 0)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }, [updateConfig])

  // ── Type / Games filter dropdowns ──────────────────────────────────────
  const [filterTypes, setFilterTypes] = useState<Set<string>>(new Set())
  const [filterGames, setFilterGames] = useState<Set<string>>(new Set())
  const [openFilter, setOpenFilter] = useState<'type' | 'games' | null>(null)
  const [gameFilterSearch, setGameFilterSearch] = useState('')
  const typeFilterAnchorRef = useRef<HTMLDivElement>(null)
  const gameFilterAnchorRef = useRef<HTMLDivElement>(null)
  const [typeFilterMaxHeight, setTypeFilterMaxHeight] = useState(600)
  const [gameFilterMaxHeight, setGameFilterMaxHeight] = useState(600)
  const updateTypeFilterMaxHeight = useCallback(() => {
    if (typeFilterAnchorRef.current) {
      const rect = typeFilterAnchorRef.current.getBoundingClientRect()
      setTypeFilterMaxHeight(window.innerHeight - rect.bottom - 12)
    }
  }, [])
  const updateGameFilterMaxHeight = useCallback(() => {
    if (gameFilterAnchorRef.current) {
      const rect = gameFilterAnchorRef.current.getBoundingClientRect()
      setGameFilterMaxHeight(window.innerHeight - rect.bottom - 12)
    }
  }, [])
  const openTypeFilter = useCallback(() => {
    if (openFilter === 'type') { setOpenFilter(null); return }
    updateTypeFilterMaxHeight()
    setOpenFilter('type')
  }, [openFilter, updateTypeFilterMaxHeight])
  const openGameFilter = useCallback(() => {
    if (openFilter === 'games') { setOpenFilter(null); return }
    setGameFilterSearch('')
    updateGameFilterMaxHeight()
    setOpenFilter('games')
  }, [openFilter, updateGameFilterMaxHeight])
  useEffect(() => {
    if (openFilter !== 'type') return
    window.addEventListener('resize', updateTypeFilterMaxHeight)
    return () => window.removeEventListener('resize', updateTypeFilterMaxHeight)
  }, [openFilter, updateTypeFilterMaxHeight])
  useEffect(() => {
    if (openFilter !== 'games') return
    window.addEventListener('resize', updateGameFilterMaxHeight)
    return () => window.removeEventListener('resize', updateGameFilterMaxHeight)
  }, [openFilter, updateGameFilterMaxHeight])
  const toggleTypeFilter = (t: string) => setFilterTypes(prev => {
    const next = new Set(prev); next.has(t) ? next.delete(t) : next.add(t); return next
  })
  const toggleGameFilter = (g: string) => setFilterGames(prev => {
    const next = new Set(prev); next.has(g) ? next.delete(g) : next.add(g); return next
  })
  // ── Network state ──────────────────────────────────────────────────
  // 'offline' = no usable internet (interface down, or up with no route
  // out — probe-verified). 'yt' = internet reachable but YouTube isn't
  // responding. Set by classifyNetFailure when a YouTube fetch fails,
  // cleared by the next successful one. Drives the page banner and the
  // sidebar's push-button gating.
  const [netProblem, setNetProblem] = useState<null | 'offline' | 'yt'>(() => (navigator.onLine ? null : 'offline'))
  const netProblemRef = useRef(netProblem)
  useEffect(() => { netProblemRef.current = netProblem })
  // Bumping re-arms the badge-status fetch below (fresh retry ladder).
  // Fired by the OS 'online' event and the 60s recovery tick.
  const [netRetryToken, setNetRetryToken] = useState(0)
  const classifyNetFailure = useCallback(async () => {
    if (!navigator.onLine) { setNetProblem('offline'); return }
    const probe = window.api.netCheckInternet
    if (!probe) return
    try {
      const internet = await probe()
      setNetProblem(internet ? 'yt' : 'offline')
    } catch { /* IPC hiccup — leave the current state alone */ }
  }, [])
  // Shared YouTube bootstrap (broadcast pool + categories). Runs on
  // mount once connected, and again after connectivity returns so the
  // pickers don't sit empty until a restart. Debounced so a flapping
  // connection can't spam reads.
  const lastYtBootstrapAtRef = useRef(0)
  const loadYtBootstrap = useCallback(() => {
    const now = Date.now()
    if (now - lastYtBootstrapAtRef.current < 10_000) return
    lastYtBootstrapAtRef.current = now
    setYtBroadcastsLoading(true)
    window.api.youtubeGetBroadcasts()
      .then(setYtBroadcasts)
      .catch(err => { console.warn('Failed to load YouTube broadcasts', err); void classifyNetFailure() })
      .finally(() => setYtBroadcastsLoading(false))
    // Categories list is static enough that one fetch per session is
    // sufficient. Failure is non-fatal — the sidebar just shows an
    // empty dropdown and the push falls back to passthrough.
    window.api.youtubeGetCategories()
      .then(setYtCategories)
      .catch(err => console.warn('Failed to load YouTube categories', err))
  }, [classifyNetFailure])
  const loadYtBootstrapRef = useRef(loadYtBootstrap)
  useEffect(() => { loadYtBootstrapRef.current = loadYtBootstrap })
  // A first-time YouTube connect used to need an app restart before any
  // YT data appeared: everything here bootstraps on mount only. Main now
  // announces a successful OAuth, and flipping ytConnected cascades the
  // dependent status/broadcast effects naturally.
  useEffect(() => {
    return window.api.onYouTubeConnected(() => {
      setYtConnected(true)
      loadYtBootstrapRef.current()
    })
  }, [])
  useEffect(() => {
    return window.api.onYouTubeDisconnected(() => setYtConnected(false))
  }, [])
  // Twitch mirror of the pair above: this page stays mounted while the
  // user reconnects on the Integrations page, so without these events the
  // Push to Twitch button stayed "Twitch not connected" until a restart.
  useEffect(() => {
    const offConnected = window.api.onTwitchConnected(() => {
      setTwConnected(true)
      // Same cache priming as the mount-time status fetch — the push
      // button needs a channel snapshot to compute its in-sync state.
      void refreshTwitchChannel()
    })
    const offDisconnected = window.api.onTwitchDisconnected(() => setTwConnected(false))
    return () => { offConnected(); offDisconnected() }
  }, [refreshTwitchChannel])
  useEffect(() => {
    window.api.getStreamTypeTags().then(setTagColors)
    window.api.getStreamTypeTextures().then(setTagTextures)
    window.api.getGameTagsLinks().then(setGameTagsLinks)
    window.api.youtubeGetStatus().then(s => {
      setYtConnected(s.connected)
      // Eager-load upcoming/scheduled broadcasts so the sidebar's
      // BroadcastPicker has data ready the moment the user opens a
      // future-dated stream. VODs stay lazy — see loadAllVods.
      if (s.connected) loadYtBootstrapRef.current()
    }).catch(() => {})
    window.api.twitchGetStatus?.().then(s => {
      setTwConnected(s.connected)
      // Prime the channel-info cache so the Push to Twitch button
      // can compare against actual Twitch state on first sidebar
      // open. Errors are non-fatal — the button just stays enabled
      // (which is the same behavior we had before the in-sync check).
      if (s.connected) void refreshTwitchChannel()
    }).catch(() => {})
    window.api.getYTTitleTemplates().then(setYtTitleTemplates).catch(() => {})
    window.api.getYTDescriptionTemplates().then(setYtDescTemplates).catch(() => {})
    window.api.getYTTagTemplates().then(setYtTagTemplates).catch(() => {})
    window.api.getTwitchTagTemplates?.().then(setTwitchTagTemplates).catch(() => {})
  }, [refreshTwitchChannel])

  // The link modal's VOD list (STR-39), brought up to date when the modal
  // opens for a past stream. First time in a session: the on-disk copy
  // lists at once (its entries flagged `cached`, good for picking, not
  // for comparing) and one request asks for anything newer; with no copy
  // the channel is walked page by page, the pages landing through
  // onYouTubeVodsPage, and cached at the end. Later opens look for newer
  // videos again, at most once a minute. A copy older than a day is
  // walked again behind the list and patched in place.
  const ensureVods = useCallback(() => {
    const DAY_MS = 24 * 60 * 60 * 1000
    const now = Date.now()
    const runDelta = async () => {
      if (ytVodListRef.current.checking) return
      if (now - ytVodsDeltaAtRef.current < 60_000) return
      ytVodsDeltaAtRef.current = now
      patchVodList({ checking: true, error: null })
      try {
        const r = await window.api.youtubeSyncVods('delta')
        if (r.items.length > 0) {
          setYtVods(prev => {
            const fresh = new Map(r.items.map(v => [v.id, v]))
            return [...r.items, ...prev.filter(v => !fresh.has(v.id))]
          })
        }
        patchVodList({ checking: false, newIds: r.items.map(v => v.id) })
      } catch (err: any) {
        patchVodList({ checking: false, error: err?.message ?? String(err) })
      }
    }
    const runFull = async (background: boolean) => {
      ytVodsBackgroundWalkRef.current = background
      if (!background) patchVodList({ phase: 'loading', error: null })
      try {
        const r = await window.api.youtubeSyncVods('full')
        ytVodsFetchedAtRef.current = r.fetchedAt
        // The walk replaces every cached entry; entries it did not return
        // stay only when they came from somewhere fresh (a pasted URL's
        // video, a lookup by id).
        setYtVods(prev => {
          const fresh = new Map(r.items.map(v => [v.id, v]))
          return [...prev.filter(v => !fresh.has(v.id) && !v.cached), ...fresh.values()]
        })
        patchVodList({ phase: 'ready' })
      } catch (err: any) {
        console.warn('Failed to load YouTube VODs', err)
        patchVodList({ phase: 'ready', error: err?.message ?? String(err) })
      } finally {
        ytVodsBackgroundWalkRef.current = false
      }
    }
    const st = ytVodListRef.current
    if (st.phase === 'idle') {
      patchVodList({ phase: 'loading', error: null })
      window.api.youtubeGetVodCache().then(cache => {
        if (!cache) { void runFull(false); return }
        ytVodsFetchedAtRef.current = cache.fetchedAt
        setYtVods(prev => {
          // One entry per id, whatever the copy on disk holds: a walk
          // that met a video twice wrote both copies (STR-53), and a
          // duplicate in the list multiplies its row on every re-render.
          const have = new Set(prev.map(v => v.id))
          const add: LiveBroadcast[] = []
          for (const v of cache.items) {
            if (have.has(v.id)) continue
            have.add(v.id)
            add.push({ ...v, cached: true })
          }
          return [...prev, ...add]
        })
        patchVodList({ phase: 'ready' })
        void runDelta()
        if (now - cache.fetchedAt > DAY_MS) void runFull(true)
      }).catch(() => { void runFull(false) })
      return
    }
    if (st.phase === 'ready') {
      void runDelta()
      const fetchedAt = ytVodsFetchedAtRef.current
      if (fetchedAt && now - fetchedAt > DAY_MS && !ytVodsBackgroundWalkRef.current) void runFull(true)
    }
  }, [patchVodList])
  // Pages of a first walk land here, appended in the order they come
  // (newest first), so the modal fills in without moving a row already
  // shown. A walk behind a cached list keeps its pages to itself.
  useEffect(() => {
    return window.api.onYouTubeVodsPage(({ items }) => {
      if (ytVodsBackgroundWalkRef.current) return
      setYtVods(prev => {
        const have = new Set(prev.map(v => v.id))
        const add = items.filter(v => !have.has(v.id))
        return add.length > 0 ? [...prev, ...add] : prev
      })
    })
  }, [])

  // Per-video privacy + livestream-vs-VOD status for every linked YT video.
  // Refreshed whenever the set of linked ids changes. Drives the row's
  // status badge in the date column (privacy icon + Radio/Clapperboard
  // distinguishing live broadcasts from regular video uploads).
  const [ytVideoStatusMap, setYtVideoStatusMap] = useState<Record<string, { privacyStatus: string; isLivestream: boolean; uploadStatus?: string; hasEnded?: boolean; missing?: boolean; viewCount?: number; likeCount?: number; dislikeCount?: number }>>({})
  // Stable string key — depending on `folders` directly would re-fire the
  // batch on every loadFolders refresh, even when the linked-id set is
  // unchanged. Costly on large libraries.
  const linkedYtIdsKey = useMemo(() => (
    folders.map(f => f.meta?.ytVideoId).filter(Boolean).sort().join(',')
  ), [folders])
  // Seed the badges from the last-known cache immediately, before any
  // network round-trip, so a launch without internet still shows
  // privacy/kind badges. In-session values win over the cache; live
  // fetches overlay both and re-persist (main side).
  useEffect(() => {
    window.api.youtubeGetVideoStatusCache?.().then(cached => {
      if (!cached || Object.keys(cached).length === 0) return
      setYtVideoStatusMap(prev => ({ ...cached, ...prev }))
    }).catch(() => {})
  }, [])
  // When the per-video status fetch last started, whatever triggered it;
  // the periodic poll below reads it to avoid doubling up.
  const lastStatusFetchAtRef = useRef(0)
  useEffect(() => {
    if (!ytConnected || !linkedYtIdsKey) return
    const allIds = linkedYtIdsKey.split(',')
    // Transient-failure recovery, two shapes, one retry ladder:
    //   • fetch failed outright (null — network still waking up, YT
    //     5xx, quota): retry the full id list, keeping the previous map
    //     so one bad fetch doesn't blank every badge for the session;
    //   • ids flagged `missing`: videos.list lags the broadcasts index
    //     for brand-new broadcasts, so "missing" seconds after Create
    //     broadcast is usually propagation, not deletion — re-check
    //     just those ids.
    // The ladder stops after ~8.5 minutes: a video still missing by
    // then is genuinely gone, and polling it all session would burn
    // quota for nothing. Any link change re-arms the ladder from the
    // top (this effect re-runs on the id-set key).
    const RETRY_LADDER = [15_000, 30_000, 60_000, 120_000, 300_000]
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const attempt = (ids: string[], rung: number) => {
      lastStatusFetchAtRef.current = Date.now()
      window.api.youtubeGetVideoStatuses(ids)
        .then(res => {
          if (cancelled) return
          if (!res) {
            void classifyNetFailure()
            if (rung < RETRY_LADDER.length) timer = setTimeout(() => attempt(ids, rung + 1), RETRY_LADDER[rung])
            return
          }
          // A successful fetch is the definitive "we're back" signal —
          // clear the network banner and, when recovering from an
          // outage, refresh the pools/categories that failed to load
          // during it.
          if (netProblemRef.current) loadYtBootstrapRef.current()
          setNetProblem(null)
          // Merge over the previous map — a subset retry must not blank
          // the other ids' badges — but prune ids that are no longer
          // linked, so a stale 'uploaded' entry can't keep the
          // processing poll below alive for an unlinked video.
          setYtVideoStatusMap(prev => {
            const keep = new Set(allIds)
            const next: typeof prev = {}
            for (const [id, st] of Object.entries(prev)) if (keep.has(id)) next[id] = st
            return { ...next, ...res }
          })
          const stillMissing = ids.filter(id => res[id]?.missing)
          if (stillMissing.length > 0 && rung < RETRY_LADDER.length) {
            timer = setTimeout(() => attempt(stillMissing, rung + 1), RETRY_LADDER[rung])
          }
        })
        .catch(() => {})
    }
    attempt(allIds, 0)
    return () => { cancelled = true; if (timer) clearTimeout(timer) }
  }, [ytConnected, linkedYtIdsKey, netRetryToken, classifyNetFailure])
  // Periodic re-run of that fetch (STR-3) so privacy badges and the view /
  // like counts track YouTube during a session, not just at launch. Slow
  // and presence-aware: 15 min while the user is active, 30 min idle, an
  // hour minimized. The poll hook also fires on mount and on every return
  // to the window, so a five-minute floor since the last fetch (whatever
  // triggered it) keeps launch and alt-tabbing from doubling requests.
  // One quota unit per 50 linked videos per run.
  useAdaptivePoll(() => {
    if (Date.now() - lastStatusFetchAtRef.current < 5 * 60_000) return
    setNetRetryToken(t => t + 1)
  }, {
    activeMs: 15 * 60_000,
    idleMs: 30 * 60_000,
    hiddenMs: 60 * 60_000,
    idleAfterMs: 15 * 60_000,
    enabled: ytConnected && !!linkedYtIdsKey && !ytQuota.exceeded,
  })
  // Recovery paths. The strongest "we're back" signal is a successful
  // YouTube fetch, so poke the status ladder; when no such fetch can
  // run (nothing linked, or YT not connected) fall back to the probe
  // and clear on confirmed internet. Wired to the OS 'online' event
  // (interface came back) and a 60s tick while a problem is showing
  // (covers recoveries the OS can't see: router up with WAN restored,
  // or a YouTube outage ending). The 'offline' event is definitive and
  // flips the banner immediately.
  const netRecoveryPoke = useCallback(() => {
    if (ytConnected && linkedYtIdsKey) { setNetRetryToken(t => t + 1); return }
    const probe = window.api.netCheckInternet
    if (!probe) { if (navigator.onLine) setNetProblem(null); return }
    probe().then(internet => { if (internet) setNetProblem(null) }).catch(() => {})
  }, [ytConnected, linkedYtIdsKey])
  useEffect(() => {
    const onOnline = () => netRecoveryPoke()
    const onOffline = () => setNetProblem('offline')
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [netRecoveryPoke])
  useEffect(() => {
    if (!netProblem) return
    const iv = setInterval(netRecoveryPoke, 60_000)
    return () => clearInterval(iv)
  }, [netProblem, netRecoveryPoke])
  // A linked broadcast or video that YouTube no longer answers for, learned
  // from the open sidebar's own by-id refresh (STR-52). The status fetch
  // alone could not surface a deletion: its missing flag is suppressed for
  // any id still in the pools below, a guard for brand-new broadcasts, and
  // nothing removed a deleted broadcast from the launch-loaded pool during
  // a session. Dropping it here lets the flag through and flips the badge
  // and the footer at once.
  const markLinkedVideoGone = useCallback((id: string) => {
    setYtBroadcasts(prev => prev.some(b => b.id === id) ? prev.filter(b => b.id !== id) : prev)
    setYtVods(prev => prev.some(v => v.id === id) ? prev.filter(v => v.id !== id) : prev)
    setYtVideoStatusMap(prev => prev[id]?.missing ? prev : { ...prev, [id]: { ...(prev[id] ?? { privacyStatus: '', isLivestream: true }), missing: true } })
  }, [])
  // Effective status map for the UI: `missing` flags cross-checked
  // against the loaded broadcast/VOD pools. An id present in either
  // pool is provably alive whatever videos.list says (its index can lag
  // for brand-new broadcasts), so the "video was deleted" treatment is
  // suppressed and the badge borrows the pool's privacy status while
  // the videos index catches up. Costs nothing — both pools are already
  // in memory.
  const effectiveYtVideoStatusMap = useMemo(() => {
    const flagged = Object.entries(ytVideoStatusMap).filter(([, s]) => s.missing)
    if (flagged.length === 0) return ytVideoStatusMap
    const poolIds = new Map<string, LiveBroadcast>()
    for (const b of ytBroadcasts) poolIds.set(b.id, b)
    for (const v of ytVods) poolIds.set(v.id, v)
    let changed = false
    const next = { ...ytVideoStatusMap }
    for (const [id, st] of flagged) {
      const pooled = poolIds.get(id)
      if (!pooled) continue
      next[id] = {
        ...st,
        missing: false,
        // The VOD pool carries regular videos too (STR-53).
        isLivestream: pooled.isLivestream ?? true,
        privacyStatus: st.privacyStatus || pooled.status?.privacyStatus || '',
      }
      changed = true
    }
    return changed ? next : ytVideoStatusMap
  }, [ytVideoStatusMap, ytBroadcasts, ytVods])
  // Ref mirror for mount-once effects (the post-stream Twitch picker)
  // that must read the CURRENT map at fire time without re-subscribing.
  const effectiveYtVideoStatusMapRef = useRef(effectiveYtVideoStatusMap)
  useEffect(() => { effectiveYtVideoStatusMapRef.current = effectiveYtVideoStatusMap })

  // Live-now tracking for upcoming linked broadcasts. 60s poll for
  // baseline freshness; the relay-orchestrator push subscription below
  // flips it to live the moment SM transitions the broadcast (no wait
  // for the next tick).
  const [ytLiveMap, setYtLiveMap] = useState<Record<string, boolean>>({})
  const upcomingLinkedBroadcastKey = useMemo(() => {
    if (!ytConnected) return ''
    const today = todayStr()
    // Only track liveness for streams that could actually be starting soon —
    // today or tomorrow (covers a late-night / just-past-midnight start and
    // back-to-back schedules) — so we never poll YouTube for broadcasts days
    // out. A far-future stream starts getting checked once it enters the window.
    const t = new Date(`${today}T00:00:00`)
    t.setDate(t.getDate() + 1)
    const tomorrow = localDateString(t)
    return folders
      .filter(f => isPendingStream(f, today) && !!f.meta?.ytVideoId && (f.date === today || f.date === tomorrow))
      .map(f => f.meta!.ytVideoId!)
      .sort()
      .join(',')
  }, [ytConnected, folders])
  // Clear the live map when there's nothing imminent to track.
  useEffect(() => { if (!upcomingLinkedBroadcastKey) setYtLiveMap({}) }, [upcomingLinkedBroadcastKey])
  // Adaptive cadence so idle/background tracking doesn't burn quota: 60s while
  // visible + interacting, 15m visible-but-idle, 1h minimized/tray. Re-fires
  // immediately on return or when the tracked-id set changes.
  useAdaptivePoll(() => {
    if (!upcomingLinkedBroadcastKey) return
    const ids = upcomingLinkedBroadcastKey.split(',')
    window.api.youtubeCheckBroadcastsAreLive(ids)
      .then(map => {
        const liveById: Record<string, boolean> = {}
        for (const id of ids) liveById[id] = !!map[id]?.isLive
        setYtLiveMap(prev => ({ ...prev, ...liveById }))
        // Same response carries privacyStatus — these IDs are all
        // liveBroadcasts so isLivestream is implicitly true. Folding it
        // into ytVideoStatusMap saves a round-trip via youtubeGetVideoStatuses.
        setYtVideoStatusMap(prev => {
          const next = { ...prev }
          for (const id of ids) {
            const p = map[id]?.privacyStatus
            // Spread the existing entry so a known uploadStatus (from the
            // linked-ids fetch / processing poll) survives this refresh.
            if (p) next[id] = { ...next[id], privacyStatus: p, isLivestream: true }
          }
          return next
        })
      })
      .catch(() => {})
  }, {
    activeMs: 60_000,
    idleMs: 15 * 60_000,
    hiddenMs: 60 * 60_000,
    idleAfterMs: 15 * 60_000,
    enabled: !!upcomingLinkedBroadcastKey,
    resetKey: upcomingLinkedBroadcastKey,
  })

  // Processing tracker: a just-ended stream's VOD isn't editable in YouTube
  // Studio until upload processing finishes (often minutes, occasionally a
  // day-plus). Poll only the small set still 'uploaded' — an old, settled
  // video is never mid-processing, so this set is naturally just-ended streams
  // — at a slow 10-min cadence, and stop the moment it empties. Initial status
  // is already free from the fetches above; this only flips the row spinner off
  // once processing completes. Quota: ~1 unit per poll while something cooks,
  // zero otherwise.
  const processingYtIdsKey = useMemo(() => (
    Object.entries(ytVideoStatusMap)
      .filter(([, s]) => s.uploadStatus === 'uploaded')
      .map(([id]) => id)
      .sort()
      .join(',')
  ), [ytVideoStatusMap])
  useEffect(() => {
    if (!ytConnected || !processingYtIdsKey) return
    const ids = processingYtIdsKey.split(',')
    const poll = () => window.api.youtubeGetVideoStatuses(ids)
      .then(updates => { if (updates) setYtVideoStatusMap(prev => ({ ...prev, ...updates })) })
      .catch(() => {})
    // No immediate poll — the current status is already fresh from the
    // linked-ids fetch; just re-check every 10 minutes.
    const interval = setInterval(poll, 10 * 60 * 1000)
    return () => clearInterval(interval)
  }, [ytConnected, processingYtIdsKey])
  useEffect(() => {
    const off = window.api.onRelayLifecycle(ev => {
      const id = ev?.broadcastId
      if (!id) return
      if (ev.stage === 'live') {
        setYtLiveMap(prev => prev[id] ? prev : { ...prev, [id]: true })
      } else if (ev.stage === 'completing' || ev.stage === 'completed') {
        setYtLiveMap(prev => (id in prev) ? { ...prev, [id]: false } : prev)
      }
    })
    return off
  }, [])

  // Post-stream Twitch auto-update — fires when the relay reports a
  // broadcast just completed. Picks the next-upcoming stream item and
  // either silently pushes its title/game/tags to Twitch (mode='always'),
  // surfaces the PostStreamTwitchModal via RelayPromptContext
  // (mode='ask'), or skips (mode='never'). Lives on this page because
  // it's the natural owner of the streams data; runs even when the page
  // isn't visible since the listener is attached on mount.
  //
  // Refs keep the listener stable across folder/config changes so we
  // don't re-bind the IPC on every render.
  const { setSuggestion: setPostStreamTwitchSuggestion } = useRelayPrompt()
  const foldersRef = useRef(folders)
  const twConnectedRef = useRef(twConnected)
  const autoUpdateTwitchRef = useRef<'always' | 'ask' | 'never'>(config.autoUpdateTwitchAfterStream ?? 'ask')
  // Pending auto Twitch-update timer (see the delay in the lifecycle effect
  // below). Held in a ref so a new session starting within the window can
  // cancel a now-stale push to the previous "next" broadcast.
  const twitchUpdateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Recorder for post-stream Twitch pushes (auto timer + ask-mode modal).
  // Declared here so the lifecycle listener below can close over it;
  // assigned after `updateMeta` exists (it needs meta writes).
  const recordTwitchPushRef = useRef<(
    streamKey: string,
    payload: { title: string; game?: string; tags: string[] },
    categoryApplied: boolean,
  ) => void>(() => {})
  useEffect(() => { foldersRef.current = folders }, [folders])
  useEffect(() => { twConnectedRef.current = twConnected }, [twConnected])
  useEffect(() => { autoUpdateTwitchRef.current = config.autoUpdateTwitchAfterStream ?? 'ask' }, [config.autoUpdateTwitchAfterStream])
  const onAutoPushCategoryMissRef = useRef(onAutoPushCategoryMiss)
  useEffect(() => { onAutoPushCategoryMissRef.current = onAutoPushCategoryMiss }, [onAutoPushCategoryMiss])
  useEffect(() => {
    // Delay before the auto ('always' mode) post-stream Twitch update fires.
    // Gives Twitch time to officially close the just-ended session before we
    // set the next broadcast's title/category — otherwise 3rd-party services
    // attribute the new info to the previous broadcast. Tunable.
    const TWITCH_AUTO_UPDATE_DELAY_MS = 60_000
    const off = window.api.onRelayLifecycle(async ev => {
      // Stale prompt cleanup — once the next session starts (or errors)
      // the previous "next upcoming" suggestion is no longer relevant.
      if (ev.stage === 'binding' || ev.stage === 'going-live' || ev.stage === 'live' || ev.stage === 'no-broadcast' || ev.stage === 'error') {
        setPostStreamTwitchSuggestion(null)
        // A new session supersedes any pending delayed auto-update aimed at
        // the previous "next" broadcast — cancel it.
        if (twitchUpdateTimerRef.current) { clearTimeout(twitchUpdateTimerRef.current); twitchUpdateTimerRef.current = null }
        return
      }
      if (ev.stage !== 'completed') return
      if (!twConnectedRef.current) return
      const justCompletedId = ev.broadcastId
      const today = todayStr()
      // Resolve a stream's Twitch-pushable payload from its CURRENT meta.
      // Both title fields store raw template bodies — resolve through merge
      // fields before treating them as pushable strings; when title-sync is
      // on the YT-resolved title stands in. Null when there's nothing valid
      // to push (Twitch's PATCH /channels rejects an empty title).
      const buildPayload = (f: StreamFolder) => {
        const fm = f.meta
        if (!fm) return null
        const syncTitle = fm.syncTitle ?? true
        const title = syncTitle
          ? resolveYtTitle(fm, f, foldersRef.current)
          : resolveTwitchTitle(fm, f, foldersRef.current)
        if (!title.trim()) return null
        const game = resolveTwitchGame(fm)
        const { compat: tags } = toTwitchCompatibleTags(fm.twitchTags ?? [])
        return { title, game: game || undefined, tags }
      }
      const candidates = foldersRef.current
        .filter(f => f.meta?.ytVideoId !== justCompletedId)
        .filter(f => isPendingStream(f, today))
        // Linked to something we KNOW is a plain video (imported draft /
        // scheduled upload)? Not an upcoming stream — don't let it win
        // "next stream" and push its title to the Twitch channel.
        .filter(f => {
          const id = f.meta?.ytVideoId
          return !id || effectiveYtVideoStatusMapRef.current[id]?.isLivestream !== false
        })
        .sort((a, b) => a.date.localeCompare(b.date))
      const next = candidates[0]
      if (!next?.meta) return
      const payload = buildPayload(next)
      if (!payload) return
      const mode = autoUpdateTwitchRef.current
      if (mode === 'always') {
        // Delay the push (see TWITCH_AUTO_UPDATE_DELAY_MS) so Twitch finishes
        // closing the just-ended session first. Replace any still-pending
        // timer so the latest completion wins. ('ask' mode is naturally
        // user-paced, so it fires the prompt immediately.)
        const nextKey = next.relativePath
        if (twitchUpdateTimerRef.current) clearTimeout(twitchUpdateTimerRef.current)
        twitchUpdateTimerRef.current = setTimeout(async () => {
          twitchUpdateTimerRef.current = null
          // Re-resolve from CURRENT meta at fire time. Nothing blocks edits
          // during this 60s window ('always' mode shows no modal), so
          // "stream ends → immediately tidy tomorrow's title → the timer
          // pushes the pre-edit values" was a real loss. The completion-time
          // payload stays as the fallback if the stream vanished meanwhile.
          const freshFolder = foldersRef.current.find(f => f.relativePath === nextKey)
          const fresh = (freshFolder && buildPayload(freshFolder)) || payload
          try {
            const result = await window.api.twitchUpdateChannel(fresh.title, fresh.game, fresh.tags)
            const categoryApplied = !fresh.game || result?.categoryApplied !== false
            // Record the push so the in-sync check knows the channel now
            // holds these values (cache seed + last-pushed snapshot).
            recordTwitchPushRef.current(nextKey, fresh, categoryApplied)
            if (!categoryApplied && fresh.game) {
              console.warn(`[auto-update Twitch] no category matches "${fresh.game}" — category left unchanged`)
              onAutoPushCategoryMissRef.current?.({ streamKey: nextKey, title: fresh.title, game: fresh.game })
            }
          } catch (e) {
            console.warn('[auto-update Twitch] push failed:', e)
          }
        }, TWITCH_AUTO_UPDATE_DELAY_MS)
      } else if (mode === 'ask') {
        const nextKey = next.relativePath
        setPostStreamTwitchSuggestion({
          folderPath: next.folderPath,
          displayTitle: payload.title,
          payload,
          // The modal reports back after the payload lands so the push gets
          // recorded (cache + snapshot) like a manual one.
          onPushed: categoryApplied => recordTwitchPushRef.current(nextKey, payload, categoryApplied),
        })
      }
      // mode === 'never' — skip silently.
    })
    return () => {
      off()
      if (twitchUpdateTimerRef.current) { clearTimeout(twitchUpdateTimerRef.current); twitchUpdateTimerRef.current = null }
    }
  }, [setPostStreamTwitchSuggestion])

  // Same-day disambiguation index ("#2", "#3" badge when multiple
  // streams share a date). Sorted by folderName so the order is stable.
  const sameDayIndexMap = useMemo(() => {
    const result = new Map<string, number>()
    const byDate = new Map<string, StreamFolder[]>()
    for (const f of folders) {
      if (!byDate.has(f.date)) byDate.set(f.date, [])
      byDate.get(f.date)!.push(f)
    }
    for (const group of byDate.values()) {
      [...group]
        .sort((a, b) => a.folderName.localeCompare(b.folderName))
        .forEach((f, i) => result.set(f.folderPath, i + 1))
    }
    return result
  }, [folders])

  // The soonest-upcoming stream — used to swap its tooltip copy
  // ("Upcoming — stream hasn't happened yet" vs "Scheduled upcoming
  // stream"). Mirrors StreamsPage exactly.
  const nextUpcomingFolderPath = useMemo(() => {
    const today = todayStr()
    // Items linked to a known plain video (imported draft / scheduled
    // upload) don't count as upcoming streams.
    const upcoming = folders.filter(f => {
      if (!isPendingStream(f, today)) return false
      const id = f.meta?.ytVideoId
      return !id || effectiveYtVideoStatusMap[id]?.isLivestream !== false
    })
    upcoming.sort((a, b) => a.date.localeCompare(b.date))
    return upcoming[0]?.folderPath ?? null
  }, [folders, effectiveYtVideoStatusMap])

  // Claude AI suggestions. Enabled only when an API key is configured;
  // when off, EditableTextField's aiFetcher prop receives `undefined`
  // and the field renders normally without the suggestion plumbing.
  // Fetchers are page-level (not per-folder) since they only need the
  // selected folder's snapshot at call time — useFieldSuggestion calls
  // them on-demand with the live prefix/suffix, so a stale closure on
  // the current folder is fine as long as it captures the meta at
  // request time.
  const claudeEnabled = !!config.claudeApiKey

  // Cross-link refs across every folder — surfaces "another item is
  // already linked to this broadcast" in the picker dropdown.
  const broadcastLinks = useMemo<BroadcastLinkRef[]>(() => {
    const refs: BroadcastLinkRef[] = []
    for (const f of folders) {
      const id = f.meta?.ytVideoId
      if (!id) continue
      const title = renderStreamTitle(f, folders)
      refs.push({ broadcastId: id, folderDate: f.date, folderTitle: title || undefined })
    }
    return refs
  }, [folders])

  // Sidebar collapsed preference lives in electron-store so it survives app
  // restarts. The displayed state is derived: a selection always forces the
  // sidebar open regardless of preference, so the preference only matters
  // when nothing is selected. To collapse while a stream is selected the
  // user has to deselect first (via row re-click or the sidebar's close X).
  const sidebarCollapsedPref = !!config.streamsNewSidebarCollapsed
  const sidebarCollapsed = sidebarCollapsedPref && !selectedStreamKey
  const toggleSidebar = useCallback(() => {
    if (selectedStreamKey) return // not collapsible while a stream is selected
    updateConfig({ streamsNewSidebarCollapsed: !sidebarCollapsedPref })
  }, [selectedStreamKey, sidebarCollapsedPref, updateConfig])

  const streamsDir = config.streamsDir
  const streamMode = config.streamMode || 'folder-per-stream'

  // True when streamsDir lives inside a CFAPI-aware cloud sync root
  // (Synology Drive Client, OneDrive, Dropbox). Offload + Pin-Local
  // buttons are gated on this — same convention StreamsPage uses.
  // Re-probed whenever streamsDir changes (first-run setup picks the
  // library after mount — a one-shot probe left the buttons hidden until
  // restart), passing the dir explicitly so the probe can't race the
  // store write.
  const [cloudSyncActive, setCloudSyncActive] = useState(false)
  useEffect(() => {
    window.api.cloudSyncIsActive(config.streamsDir).then(setCloudSyncActive).catch(() => setCloudSyncActive(false))
  }, [config.streamsDir])
  const { enqueueOffload, enqueueHydrate } = useCloudOps()

  // Library size for the header (STR-2). Recomputed a second after the
  // folder list settles (initial load, reloads, scoped splices) and when
  // the cloud flag flips, since that decides whether on-disk figures are
  // worth reading. Debounced because a splice burst re-renders folders
  // several times and the walk stats every file in the library.
  const [librarySize, setLibrarySize] = useState<LibrarySize | null>(null)
  useEffect(() => {
    if (!config.streamsDir || loading) return
    let cancelled = false
    const timer = setTimeout(() => {
      window.api.getLibrarySize(config.streamsDir, streamMode, cloudSyncActive)
        .then(size => { if (!cancelled) setLibrarySize(size) })
        .catch(() => {})
    }, 1000)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [config.streamsDir, streamMode, cloudSyncActive, loading, folders])

  // Conversion-jobs context — used to detect when an archive is in
  // flight for a given folder so the action button can be disabled (and
  // visibly indicate "already archiving"). Same memo shape StreamsPage
  // uses; the keys are folder relativePath OR date, matching what the
  // `archiveMarkAsArchived` group-completion hook uses for routing.
  const { jobs: conversionJobs } = useConversionJobs()
  // Combined in-use check (converter + open in player/thumbnail) for disabling
  // the stream's Delete button while anything inside it is in use.
  const { streamReason } = useInUse()
  const archivingFolderKeys = useMemo(() => {
    const set = new Set<string>()
    for (const j of conversionJobs) {
      const hook = j.groupCompletionHook
      if (hook?.type !== 'archiveMarkAsArchived') continue
      if (j.status === 'done' || j.status === 'error' || j.status === 'cancelled') continue
      set.add(hook.metaKey ?? hook.date)
    }
    return set
  }, [conversionJobs])
  const isFolderArchiving = useCallback((f: StreamFolder) => (
    archivingFolderKeys.has(f.relativePath) || archivingFolderKeys.has(f.date)
  ), [archivingFolderKeys])

  // Row click selects, or deselects when clicking the already-selected row.
  // Deselect collapses the sidebar back to whatever the user's preference is
  // (rail if collapsed-pref, empty state if expanded-pref).
  const onRowClick = useCallback((streamKey: string) => {
    setSelectedStreamKey(cur => cur === streamKey ? null : streamKey)
  }, [])

  // ── Meta edits against reloads in flight (STR-54) ──────────────────────
  // A reload (the full list or a one-stream fetch) answers with the
  // metadata main read when the request reached it, and only after the
  // thumbnail cloud check, a second or more later. An edit this page makes
  // in that wait is on disk, but the answer does not hold it, and applying
  // the answer as it came wiped the edit from the screen: a link picked a
  // moment earlier showed as unlinked until some later reload. Requests
  // from this window reach main in the order they were sent, and the meta
  // write completes inside its handler, so an answer holds every edit sent
  // before its request and may miss any sent after. Each edit is therefore
  // logged with a running number, each reload notes the number current
  // when it was requested, and the edits numbered after it are laid back
  // over its answer, in order, at the moment the answer is applied.
  const metaEditSeqRef = useRef(0)
  const metaEditLogRef = useRef<Array<{ seq: number; key: string; partial: Partial<StreamMeta> }>>([])
  const listReadStartsRef = useRef<number[]>([])
  /** Call right before a list request is sent; returns its mark. */
  const beginListRead = useCallback((): number => {
    const start = metaEditSeqRef.current
    listReadStartsRef.current.push(start)
    return start
  }, [])
  /** Call once the answer has been applied or dropped. Edits that no
   *  reload still in flight could need leave the log. */
  const endListRead = useCallback((start: number) => {
    const i = listReadStartsRef.current.indexOf(start)
    if (i !== -1) listReadStartsRef.current.splice(i, 1)
    const oldest = listReadStartsRef.current.length > 0 ? Math.min(...listReadStartsRef.current) : Infinity
    metaEditLogRef.current = metaEditLogRef.current.filter(e => e.seq > oldest)
  }, [])
  /** The folder with this page's edits made after `start` laid over it. */
  const withMetaEditsSince = useCallback((folder: StreamFolder, start: number): StreamFolder => {
    let meta: StreamMeta | null = null
    for (const e of metaEditLogRef.current) {
      if (e.seq <= start || e.key !== folder.relativePath) continue
      meta = { ...(meta ?? folder.meta ?? ({} as StreamMeta)), ...e.partial }
    }
    return meta ? { ...folder, meta, hasMeta: true } : folder
  }, [])

  // Partial-merge meta update used by every inline editable field in the
  // sidebar. Keyed by the canonical stream key (relativePath — unique in
  // BOTH modes; folderPath is shared by every dump-mode stream) and always
  // sources the latest folder from state to avoid stale closures —
  // important since this gets called from autosave handlers that may fire
  // after the selected folder has been swapped out.
  //
  // After the disk write succeeds, optimistically merges the partial into
  // the local `folders` state. streams:updateMeta doesn't fire a
  // streams:changed event, so without this the UI would keep showing the
  // pre-edit value on re-selection (and on a refresh from another source
  // we'd already have the right data anyway — the merge is idempotent).
  const updateMeta = useCallback(async (streamKey: string, partial: Partial<StreamMeta>) => {
    const folder = folders.find(f => f.relativePath === streamKey)
    if (!folder) return
    const key = streamMetaKey(folder.folderPath, folder.date, streamsDir)
    // Update in-memory state FIRST so two concurrent calls land in the
    // order they were invoked, not the order their disk writes finish.
    // Otherwise a slower earlier write can stomp a faster later write:
    // e.g., the description field's autosave-on-blur starts its IPC,
    // then the user clicks Pull-from-YouTube which fires its own write;
    // if Pull's IPC resolves first the user sees the pulled values
    // briefly, then the slower blur write completes and reverts them.
    // Logged before the write is sent: a reload already under way read the
    // file before this edit, and its answer must not undo it (STR-54).
    const edit = { seq: ++metaEditSeqRef.current, key: streamKey, partial }
    metaEditLogRef.current.push(edit)
    setFolders(prev => prev.map(f =>
      f.relativePath === streamKey
        ? { ...f, meta: { ...(f.meta ?? {} as StreamMeta), ...partial }, hasMeta: true }
        : f
    ))
    try {
      await window.api.updateStreamMeta(folder.folderPath, partial, key)
    } catch (err) {
      // Not on disk, so no reload's answer should be made to show it.
      metaEditLogRef.current = metaEditLogRef.current.filter(e => e !== edit)
      throw err
    }
  }, [folders, streamsDir])
  // Record a post-stream Twitch push the way the sidebar's manual push
  // records itself: seed the channel cache with what was sent and snapshot
  // twitchLastPushed* into the target stream's meta. Both auto ('always')
  // and modal ('ask') pushes previously PATCHed Twitch and recorded
  // NOTHING, so the in-sync check compared against a stale cache with no
  // snapshot fallback and kept the Push button enabled on a channel that
  // was already correct. Render-phase ref assignment (same pattern as the
  // editors' localRef) keeps the closure's updateMeta fresh.
  recordTwitchPushRef.current = (streamKey, payload, categoryApplied) => {
    updateTwitchChannel(prev => ({
      title: payload.title,
      gameName: categoryApplied && payload.game ? payload.game : (prev?.gameName ?? ''),
      tags: [...payload.tags],
    }))
    void updateMeta(streamKey, {
      twitchLastPushedTitle: payload.title,
      ...(categoryApplied ? { twitchLastPushedGame: payload.game ?? '' } : {}),
      twitchLastPushedTags: [...payload.tags],
    }).catch(() => {})
  }

  // ── Action handlers ──────────────────────────────────────────────────────
  // Simplified vs StreamsPage: no cloud-download confirmation, no multi-video
  // picker. Picks the first 'full' video (or first available) and sends it
  // straight to the target page. Adequate for typical folders; a polish phase
  // can layer the cloud/picker affordances in once we know which actually
  // matter for the new sidebar UX.
  // Prefer a 'full' recording (or a combined output — keystone-equivalent
  // after combine-and-delete) over exported clips/shorts so sending a
  // stream lands on the source recording; fall back to the first given.
  const pickPrimaryFrom = (folder: StreamFolder, videos: string[]): string | null => {
    if (videos.length === 0) return null
    const map = folder.meta?.videoMap
    const firstFull = videos.find(v => {
      const cat = map?.[videoMapKey(folder.folderPath, v)]?.category
      return cat === 'full' || cat === 'combined'
    })
    return firstFull ?? videos[0]
  }
  const pickPrimaryVideo = (folder: StreamFolder): string | null =>
    pickPrimaryFrom(folder, folder.videos)

  // Folder whose hydration check is in flight, so its Send-to-Player button can
  // show a spinner. The checkLocalFiles call below can take a moment for a
  // folder with many offloaded files, and there'd otherwise be no feedback.
  const [sendingPlayerPath, setSendingPlayerPath] = useState<string | null>(null)
  const handleSendToPlayer = useCallback(async (folder: StreamFolder) => {
    if (folder.videos.length === 0) return
    // Only send a file that's actually present on disk. If the whole folder is
    // offloaded to the cloud, prompt to download the first video and hand it to
    // the player once it's local (handled by the cloud-download-done effect).
    setSendingPlayerPath(folder.folderPath)
    try {
      const localFlags = await window.api.checkLocalFiles(folder.videos)
      const localVideos = folder.videos.filter((_, i) => localFlags[i])
      if (localVideos.length === 0) {
        const filePath = folder.videos[0]
        setCloudDownload({ filePath, fileName: filePath.split(/[\\/]/).pop() ?? 'video file', action: 'player' })
        return
      }
      const file = pickPrimaryFrom(folder, localVideos)
      if (file) onSendToPlayer(file)
    } finally {
      // Only clear if another send hasn't taken over in the meantime.
      setSendingPlayerPath(prev => (prev === folder.folderPath ? null : prev))
    }
  }, [onSendToPlayer])
  // Single-file variant for the files grid's per-card Send to Player button.
  // Same cloud gate as the folder-level send above: a placeholder file used
  // to slip through to the player, which silently kicked off the hydration
  // with no feedback beyond the Windows notification.
  const handleSendFileToPlayer = useCallback(async (filePath: string) => {
    const [isLocal] = await window.api.checkLocalFiles([filePath])
    if (!isLocal) {
      setCloudDownload({ filePath, fileName: filePath.split(/[\\/]/).pop() ?? 'video file', action: 'player' })
      return
    }
    onSendToPlayer(filePath)
  }, [onSendToPlayer])
  // Size for the cloud widget row: the owning stream's video map when it has
  // one, else a stat (placeholders report their full size without
  // hydrating). 0 renders as no size rather than a wrong one.
  const cloudSizeFor = useCallback(async (filePath: string): Promise<number> => {
    const owner = folders.find(f => f.videos.includes(filePath))
    const mapped = owner?.meta?.videoMap?.[videoMapKey(owner.folderPath, filePath)]?.size
    if (mapped) return mapped
    const [size] = await window.api.getFileSizes([filePath]).catch(() => [null])
    return size ?? 0
  }, [folders])

  const handleSendToConverter = useCallback((folder: StreamFolder) => {
    // More than one video → let the user pick which file(s) to send. A single
    // video goes straight to the converter as before.
    if (folder.videos.length > 1) { setSendConverterFolder(folder); return }
    const file = pickPrimaryVideo(folder)
    if (file) onSendToConverter([file], { folderPath: folder.folderPath, label: renderStreamTitle(folder, folders) || folder.folderName })
  }, [onSendToConverter, folders])

  // When a confirmed cloud download lands (reported by the pin queue, the
  // same events the cloud widget draws from), route the now-local file to
  // the destination the user chose. The player hand-off is QUIET: the file
  // loads into the always-mounted player without switching pages (STR-19).
  // A failed download drops the hand-off; the cloud modal owns the failure
  // and its retry, and a retried file goes through the grid's normal path.
  useEffect(() => {
    const unsub = window.api.onCloudSyncProgress(ev => {
      if (ev.direction !== 'hydrate' || ev.type !== 'item') return
      const action = pendingCloudOpensRef.current.get(ev.path)
      if (!action) return
      if (ev.status === 'failed') { pendingCloudOpensRef.current.delete(ev.path); return }
      if (ev.status !== 'done' && ev.status !== 'already-local') return
      pendingCloudOpensRef.current.delete(ev.path)
      if (action === 'player') onSendToPlayer(ev.path, { navigate: false })
      else if (action === 'converter') onSendToConverter([ev.path])
      else onSendToCombine([ev.path])
    })
    return unsub
  }, [onSendToPlayer, onSendToConverter, onSendToCombine])

  // Open-in-Explorer is mode-aware: in dump-mode the folder doesn't
  // exclusively belong to one stream, so we reveal the first video file
  // instead of the parent folder (matches StreamsPage behavior).
  const isDumpMode = streamMode === 'dump-folder'
  const handleOpenFolder = useCallback((folder: StreamFolder) => {
    if (isDumpMode && folder.videos.length > 0) window.api.openInExplorer(folder.videos[0])
    else window.api.openInExplorer(folder.folderPath)
  }, [isDumpMode])

  // Offload / Pin-Local — gather every file in the folder (recursively up
  // to 6 levels, matching StreamsPage) and queue the operation on the
  // shared CloudOpsContext. Falls back to `folder.videos` if the file
  // walk fails so the user gets a partial result rather than a no-op.
  const collectFolderFiles = useCallback(async (f: StreamFolder): Promise<{ path: string; size: number }[]> => {
    try {
      if (isDumpMode) {
        // Every stream shares the one folder in dump mode, so a stream's
        // files are the folder's top-level files whose names carry its
        // date, the rule the delete path uses (filesForDate). The recursive
        // listing below is the whole library here: one stream's Offload
        // queued all of it (SYNC-9).
        const entries = await window.api.listFilesRecursive(f.folderPath, 0)
        return entries.filter(e => !e.isDirectory && e.name.includes(f.date)).map(e => ({ path: e.path, size: e.size }))
      }
      const entries = await window.api.listFilesRecursive(f.folderPath, 6)
      return entries.filter(e => !e.isDirectory).map(e => ({ path: e.path, size: e.size }))
    } catch {
      return f.videos.map(v => ({ path: v, size: 0 }))
    }
  }, [isDumpMode])
  const handleOffload = useCallback(async (folder: StreamFolder) => {
    if (!cloudSyncActive) return
    const files = await collectFolderFiles(folder)
    if (files.length > 0) enqueueOffload(files)
  }, [cloudSyncActive, collectFolderFiles, enqueueOffload])
  const handlePinLocal = useCallback(async (folder: StreamFolder) => {
    if (!cloudSyncActive) return
    const files = await collectFolderFiles(folder)
    if (files.length > 0) enqueueHydrate(files)
  }, [cloudSyncActive, collectFolderFiles, enqueueHydrate])

  // ── Archive flow ────────────────────────────────────────────────────────
  // Single-folder archive: open the preset picker. On preset confirm,
  // pre-flight the candidate files against the encoded_by tag (already
  // archived) — if any hit, route to the warning modal so the user can
  // skip them. Otherwise queue jobs directly. Mirrors StreamsPage's
  // startArchive / executeArchive / handleArchiveDecision triple verbatim
  // so behavior is identical across the two pages.
  const fullVideos = (f: StreamFolder): string[] => {
    const map = f.meta?.videoMap
    if (!map) return []
    return f.videos.filter(v => {
      const cat = map[videoMapKey(f.folderPath, v)]?.category
      // Combined outputs are keystone-equivalent — archiving them is as
      // valid as archiving the recordings they replaced.
      return cat === 'full' || cat === 'combined'
    })
  }

  const executeArchive = useCallback(async (
    preset: ConversionPreset,
    selectedFolders: StreamFolder[],
    skipFiles: Set<string>,
  ) => {
    if (!streamsDir) return
    // Bulk-check local vs cloud across every file, then reorder local-
    // first per folder, and folders-with-any-local first overall — same
    // ordering trick StreamsPage uses to keep the converter pipeline
    // responsive instead of front-loading the cloud waits.
    const sessionsRaw = selectedFolders.map(f => ({
      folderPath: f.folderPath,
      date: f.date,
      relativePath: f.relativePath,
      filePaths: fullVideos(f).filter(p => !skipFiles.has(p)),
    })).filter(s => s.filePaths.length > 0)
    const allFiles = sessionsRaw.flatMap(s => s.filePaths)
    if (allFiles.length === 0) return
    const allLocal = await window.api.checkLocalFiles(allFiles)
    let cursor = 0
    const enriched = sessionsRaw.map(s => {
      const flags = allLocal.slice(cursor, cursor + s.filePaths.length)
      cursor += s.filePaths.length
      const pairs = s.filePaths.map((p, i) => ({ p, isLocal: flags[i] }))
      pairs.sort((a, b) => Number(b.isLocal) - Number(a.isLocal))
      return { ...s, filePaths: pairs.map(x => x.p), anyLocal: flags.some(Boolean) }
    })
    enriched.sort((a, b) => Number(b.anyLocal) - Number(a.anyLocal))

    const ext = preset.outputExtension || 'mkv'
    const allJobs: ConversionJob[] = []
    for (const e of enriched) {
      if (e.filePaths.length === 0) continue
      const groupId = uuidv4()
      const groupLabel = `Archive · ${e.date}`
      for (const inputFile of e.filePaths) {
        const sep = inputFile.includes('\\') ? '\\' : '/'
        const dirSepIdx = Math.max(inputFile.lastIndexOf('\\'), inputFile.lastIndexOf('/'))
        const dir = inputFile.slice(0, dirSepIdx)
        const fileName = inputFile.slice(dirSepIdx + 1)
        const baseName = fileName.replace(/\.[^.]+$/, '')
        const tempFile = `${dir}${sep}${baseName}__arc_tmp.${ext}`
        allJobs.push({
          id: uuidv4(),
          inputFile,
          outputFile: tempFile,
          preset,
          status: 'queued',
          progress: 0,
          groupId,
          groupLabel,
          replaceInput: true,
          groupCompletionHook: { type: 'archiveMarkAsArchived', streamsDir, date: e.date, metaKey: e.relativePath },
        })
      }
    }
    if (allJobs.length === 0) return
    await window.api.addQueuedGroup(allJobs)
  }, [streamsDir])

  const startArchive = useCallback(async (preset: ConversionPreset, setAsDefault: boolean) => {
    if (setAsDefault) await updateConfig({ archivePresetId: preset.id })
    if (!streamsDir || archiveTargetKeys.length === 0) { setArchiveTargetKeys([]); return }
    const targets = folders.filter(f => archiveTargetKeys.includes(f.relativePath))
    setArchiveTargetKeys([])
    if (targets.length === 0) return
    const allCandidateFiles = targets.flatMap(f => fullVideos(f))
    if (allCandidateFiles.length === 0) return
    // Probe for `encoded_by` tag — files already archived would lose
    // quality on a re-encode.
    const tagged = await window.api.checkAlreadyArchived(allCandidateFiles)
    if (tagged.length > 0) {
      setPendingArchiveDecision({ preset, selectedFolders: targets, taggedFiles: tagged, totalFiles: allCandidateFiles.length })
      return
    }
    await executeArchive(preset, targets, new Set())
  }, [archiveTargetKeys, folders, streamsDir, updateConfig, executeArchive])

  const handleArchiveDecision = useCallback(async (decision: 'skip' | 'continue') => {
    if (!pendingArchiveDecision) return
    const { preset, selectedFolders, taggedFiles } = pendingArchiveDecision
    setPendingArchiveDecision(null)
    const skipFiles = decision === 'skip' ? new Set(taggedFiles) : new Set<string>()
    await executeArchive(preset, selectedFolders, skipFiles)
  }, [pendingArchiveDecision, executeArchive])

  const handleArchive = useCallback((folder: StreamFolder) => {
    setArchiveTargetKeys([folder.relativePath])
  }, [])

  /** Episodes in this stream's series+season, including the stream itself —
   *  the {total_episodes} merge-field input. Shared by the editor-open path
   *  and the new-episode background re-render. */
  const computeTotalEpisodes = useCallback((folder: StreamFolder, all: StreamFolder[]): number => {
    if (isStandalone(folder.meta)) return 0
    const game = folder.meta?.games?.[0] ?? folder.detectedGames?.[0]
    if (!game) return 0
    const lower = game.toLowerCase()
    const season = folder.meta?.ytSeason ?? '1'
    return all.filter(f =>
      !isStandalone(f.meta) &&
      f.meta?.games?.some(g => g.toLowerCase() === lower) &&
      (f.meta?.ytSeason ?? '1') === season
    ).length
  }, [])

  const handleOpenThumbnails = useCallback((folder: StreamFolder, variantOrdinal?: number) => {
    openThumbnailEditor({
      folderPath: folder.folderPath,
      date: folder.date,
      title: renderStreamTitle(folder, folders),
      meta: folder.meta ?? undefined,
      totalEpisodes: computeTotalEpisodes(folder, folders),
      variantOrdinal,
    })
  }, [folders, openThumbnailEditor, computeTotalEpisodes])

  // Minimal push-to-YouTube. Tries the broadcast endpoint first (upcoming /
  // live), falls back to the video endpoint (completed VODs). Thumbnail
  // upload is best-effort and runs after the metadata commit so a thumbnail
  // failure doesn't roll back the title/description/tag push that already
  // succeeded. The old MetaModal has a much richer push pipeline (dirty
  // detection, broadcast picker integration, push-snapshot tracking) — those
  // will land alongside the inline broadcast picker in a later phase.
  const handlePushToYoutube = useCallback(async (
    folder: StreamFolder,
    customThumbPath?: string | null,
    newScheduledStartTime?: string,
  ) => {
    const meta = folder.meta
    if (!meta?.ytVideoId) {
      showBanner({ streamKey: folder.relativePath, type: 'error', message: 'No linked YouTube broadcast or video. Link one before pushing.' })
      return
    }
    // Preflight the staged schedule: YouTube rejects start times in the
    // past, and the old flow's catch-all turned that rejection into a
    // silent reroute (metadata landed, schedule didn't, success banner
    // lied). Catch it before any API call instead.
    if (newScheduledStartTime) {
      const t = new Date(newScheduledStartTime).getTime()
      if (!isNaN(t) && t <= Date.now()) {
        showBanner({
          streamKey: folder.relativePath,
          type: 'error',
          message: `The staged broadcast time (${new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}) is in the past — YouTube rejects past start times. Fix the date or time, then push again.`,
        })
        return
      }
    }
    // meta.ytTitle is the raw template BODY ("{game} [PART {episode}]")
    // — resolve to the final string before pushing so YouTube receives
    // the rendered title instead of the placeholder tokens.
    const title = resolveYtTitle(meta, folder, folders).trim()
    const description = meta.ytDescription ?? ''
    const tags = meta.ytTags ?? []
    // Effective category: user-set value takes priority; otherwise
    // pass through whatever YouTube already has. `undefined` (vs an
    // empty string) is the "don't touch" signal the IPC interprets to
    // preserve the existing value — we never want to clear a category.
    const categoryId = meta.ytCategoryId || undefined
    const privacy = meta.ytPrivacyStatus
    // Thumbnail to upload: caller's explicit pick (from the picker
    // section in the sidebar) overrides the implicit "use the stream
    // item's preferred thumbnail" fallback. `null` from the caller
    // means "I have nothing valid to upload" — skip the thumbnail
    // step entirely instead of falling back, otherwise the picker's
    // unchecked-but-empty state would silently push the item thumb.
    const thumbToUpload = customThumbPath === undefined ? meta.preferredThumbnail : customThumbPath
    try {
      const snippet: { title: string; description: string; scheduledStartTime?: string } = { title, description }
      if (newScheduledStartTime) snippet.scheduledStartTime = newScheduledStartTime
      // Pick the endpoint up front instead of always trying the broadcast
      // one and catching everything. liveBroadcasts.update only works on
      // non-completed broadcasts (and is the only carrier for schedule
      // changes); videos.update is correct for plain videos and completed
      // VODs. The old catch-all shape burned a doomed 50-unit call on every
      // plain-video push, and worse: ANY broadcast-leg failure (bad
      // schedule, transient 5xx) silently rerouted to videos.update —
      // success banner + snapshots recorded the schedule as pushed while
      // Studio kept the old time, and the next mismatch check read
      // backwards as "Changed on YouTube".
      const isUpcomingBroadcast = ytBroadcasts.some(b => b.id === meta.ytVideoId)
      const useBroadcastEndpoint = isUpcomingBroadcast || !!newScheduledStartTime
      let scheduleApplied = false
      if (useBroadcastEndpoint) {
        try {
          await window.api.youtubeUpdateBroadcast(meta.ytVideoId, snippet, tags, categoryId)
          scheduleApplied = !!newScheduledStartTime
        } catch (broadcastErr: any) {
          const msg = broadcastErr?.message ?? String(broadcastErr)
          // Only the genuine "this id isn't an (upcoming) broadcast" case
          // falls back to the video endpoint — pool staleness, or a
          // completed broadcast that outlived our cache. Everything else
          // (schedule rejected, auth, 5xx) surfaces via the outer catch.
          if (!/not\s*found|liveBroadcastNotFound/i.test(msg)) throw broadcastErr
          await window.api.youtubeUpdateVideo(meta.ytVideoId, title, description, tags, categoryId)
          if (newScheduledStartTime) {
            showBanner({
              streamKey: folder.relativePath,
              type: 'error',
              message: 'Metadata was pushed, but the schedule change was not: the linked video is not an upcoming broadcast, and only broadcasts carry a start time.',
            })
          }
        }
      } else {
        await window.api.youtubeUpdateVideo(meta.ytVideoId, title, description, tags, categoryId)
      }
      // Privacy is a separate Status endpoint, not part of the snippet
      // update. Fire it after the snippet push so a snippet error
      // doesn't strand a privacy change without the rest of the fields
      // (and vice versa — if privacy fails the snippet has already
      // landed). Only call when the user has staged a value; falling
      // through avoids overwriting YouTube's default privacy on every
      // push.
      if (privacy) {
        try {
          await window.api.youtubeUpdateBroadcastStatus(meta.ytVideoId, privacy)
        } catch {
          // No liveBroadcast record — a regular video, or a re-upload that
          // replaced a deleted livestream — so the broadcast status endpoint
          // 404s "Live broadcast not found". Fall back to videos.update,
          // mirroring the snippet fallback above. (Without this the privacy
          // call throws and the thumbnail step below never runs.)
          await window.api.youtubeUpdateVideoStatus(meta.ytVideoId, privacy)
        }
      }
      // The metadata (and any staged privacy) is now on YouTube. Record the
      // pushed values so the out-of-sync check can overlay them over stale
      // API reads for a grace window, and patch the panel's cached remote
      // entry immediately — during a bulk push the panel recomputes after
      // every meta write, and without this each pushed item flipped into
      // "Changed on YouTube" against the pre-push cache until the final
      // re-check.
      const pushedId = meta.ytVideoId
      recentPushOverlayRef.current.set(pushedId, {
        at: Date.now(),
        title,
        description,
        tags: [...tags],
        categoryId,
        privacy,
        scheduledStartTime: scheduleApplied && newScheduledStartTime ? newScheduledStartTime : undefined,
      })
      setOutOfSyncRemote(prev => {
        const cur = prev[pushedId]
        return cur ? { ...prev, [pushedId]: applyPushOverlay(cur) } : prev
      })
      if (thumbToUpload) {
        try { await window.api.youtubeUploadThumbnail(meta.ytVideoId, thumbToUpload) }
        catch (thumbErr: any) {
          showBanner({ streamKey: folder.relativePath, type: 'error', message: `Pushed metadata, but thumbnail upload failed: ${thumbErr?.message ?? String(thumbErr)}` })
          return
        }
        // Record the SHA-1 of the bytes we just pushed so the sidebar's
        // thumbnail-needs-push detection knows the file is now in sync.
        // If the hash IPC fails (file gone, race), skip silently — the
        // next compare will treat it as "needs push" again and the user
        // can re-trigger the push, no data lost.
        try {
          const newHash = await window.api.thumbnailHashFile(thumbToUpload)
          if (newHash) await updateMeta(folder.relativePath, { ytThumbnailPushedHash: newHash })
        } catch {}
      }
      // Refresh the local copy of this broadcast so the sidebar's
      // broadcastMismatch check re-evaluates against what's now on
      // YouTube — without this, a push of e.g. just a rescheduled date
      // succeeds remotely but the cached selectedBroadcast still has
      // the old scheduledStartTime, so the push button stays enabled
      // and looks like nothing happened.
      //
      // Try the /liveBroadcasts resource first — that's the only place
      // `scheduledStartTime` lives. `getVideoById` (which queries
      // /videos) doesn't carry that field and returns nothing useful
      // for an upcoming broadcast. Fall back to the video resource only
      // if the broadcast lookup yields nothing (e.g., the user manually
      // linked a video-id that was never a broadcast).
      try {
        const refreshed = (await window.api.youtubeGetBroadcastById(meta.ytVideoId))
          ?? (await window.api.youtubeGetVideoById(meta.ytVideoId))
        if (refreshed) {
          // YouTube's read-after-write can briefly return stale snippet
          // fields right after a successful update (notably tags + the
          // categoryId, but title/description aren't immune either).
          // Overlay everything we KNOW we just sent so the in-memory
          // cache reflects our intent immediately — without this, the
          // post-push mismatch check sometimes sees the stale value,
          // keeps the Push button enabled, and (worse) a follow-up
          // Pull would pull the stale data back over the user's
          // actual intent. categoryId is only overlaid when we sent
          // one — undefined means "preserve YouTube's existing
          // value," so the refreshed snippet's categoryId is correct.
          refreshed.snippet.title = title
          refreshed.snippet.description = description
          refreshed.snippet.tags = tags
          if (categoryId) refreshed.snippet.categoryId = categoryId
          if (privacy) refreshed.status.privacyStatus = privacy
          // Schedule too — a stale read here would resurrect the OLD
          // start time in the cached broadcast, and the time dot would
          // keep glowing right after a successful schedule push.
          if (scheduleApplied && newScheduledStartTime) {
            refreshed.snippet.scheduledStartTime = newScheduledStartTime
          }
          setYtBroadcasts(prev => prev.some(b => b.id === refreshed.id)
            ? prev.map(b => b.id === refreshed.id ? refreshed : b)
            : prev
          )
          setYtVods(prev => prev.some(v => v.id === refreshed.id)
            ? prev.map(v => v.id === refreshed.id ? refreshed : v)
            : prev
          )
          // Persist a "last sync" snapshot to meta so the direction-aware
          // mismatch dot can tell who edited what next time around: if
          // local diverges from this snapshot, the user edited in SM; if
          // remote diverges, they edited in Studio. Stored verbatim
          // (no normalization) — comparison applies the same trim /
          // whitespace / tag-sort logic as the local-vs-remote check.
          // categoryId is only snapshotted when we actually pushed one;
          // undefined means YouTube's value was preserved untouched, so
          // there's no "we sent this" point to record.
          const snapshot: Partial<StreamMeta> = {
            ytLastPushedTitle: title,
            ytLastPushedDescription: description,
            ytLastPushedTags: tags,
          }
          // Date snapshot tracks the folder.date at push time so the
          // direction-aware mismatch can later distinguish "Studio moved
          // the broadcast" from "the user reschedule'd locally but hasn't
          // pushed yet." Recorded ONLY when no schedule was staged, or the
          // staged one actually landed — recording an unsent schedule as
          // pushed is how the mismatch dots ended up pointing backwards.
          if (!newScheduledStartTime || scheduleApplied) {
            snapshot.ytLastPushedDate = folder.date
          }
          if (categoryId) snapshot.ytLastPushedCategoryId = categoryId
          if (privacy) snapshot.ytLastPushedPrivacy = privacy
          // Time snapshot: only when the schedule change was actually
          // carried by the broadcast endpoint. Omitting preserves whatever
          // was already in the snapshot rather than recording a lie.
          if (scheduleApplied && newScheduledStartTime) {
            const sent = new Date(newScheduledStartTime)
            if (!isNaN(sent.getTime())) {
              snapshot.ytLastPushedScheduledTime = localTimeString(sent)
            }
          }
          await updateMeta(folder.relativePath, snapshot)
        }
      } catch {
        // Refresh failure is non-fatal — the push already succeeded.
        // The next stream reload (manual or via the reload button) will
        // pick up the new server state.
      }
      // Category-specific Studio reminders. Some YouTube categories
      // unlock additional Studio fields that the public Data API can
      // neither read nor write — Gaming's "Game" picker, Education's
      // extra detail fields. Two layers on every push of such a
      // category (STR-14 — the transient banner alone proved
      // miss-able): the tap-able banner for the just-pushed moment,
      // plus a persisted studioFieldReminder task that surfaces in the
      // sidebar after a quiet window until the user marks it Done. A
      // reminder dismissed for this video id never re-arms — the
      // Studio-side field survives re-pushes.
      const reminderFragment = categoryId ? STUDIO_REMINDER_FRAGMENTS[categoryId] : undefined
      if (reminderFragment) {
        const existingRem = meta.studioFieldReminder
        const doneForThisVideo = !!(existingRem && existingRem.videoId === meta.ytVideoId && existingRem.dismissedAt)
        if (meta.ytVideoId && categoryId && !doneForThisVideo) {
          await updateMeta(folder.relativePath, {
            studioFieldReminder: { videoId: meta.ytVideoId, categoryId, pushedAt: Date.now() },
          })
        }
        showBanner({
          streamKey: folder.relativePath,
          type: 'success',
          message: `Pushed to YouTube. Don't forget to set ${reminderFragment} in Studio.`,
          action: {
            url: `https://studio.youtube.com/video/${meta.ytVideoId}/edit`,
            label: 'Open in Studio',
          },
        })
      } else {
        showBanner({ streamKey: folder.relativePath, type: 'success', message: 'Pushed to YouTube.' })
      }
    } catch (err: any) {
      showBanner({ streamKey: folder.relativePath, type: 'error', message: `YouTube push failed: ${err?.message ?? String(err)}` })
    }
  }, [showBanner, setYtBroadcasts, setYtVods, updateMeta, folders, ytBroadcasts, applyPushOverlay])

  // ── Out-of-sync panel (sidebar empty state) ───────────────────────────────
  // Compares every linked stream's local meta against YouTube and surfaces the
  // drift. Reads are cheap (batched videos.list, 1 unit / 50 ids + the already-
  // loaded broadcasts pool), so we re-check whenever the empty state is shown.
  const refreshOutOfSync = useCallback(async () => {
    if (!ytConnected) { setOutOfSyncRemote({}); return }
    // A check while offline is doomed — keep whatever state is showing
    // (the panel renders its own offline notice) and let the recovery
    // path re-fire this once the connection is back.
    if (netProblemRef.current === 'offline') return
    const linkedIds = Array.from(new Set(
      folders.map(f => f.meta?.ytVideoId).filter((id): id is string => !!id)
    ))
    if (linkedIds.length === 0) { setOutOfSyncRemote({}); setOutOfSyncCheckedAt(Date.now()); return }
    setOutOfSyncLoading(true)
    try {
      // Prefer the already-loaded pools (broadcasts carry scheduledStartTime);
      // batch-fetch the rest (past videos / regular uploads) by id.
      const poolById = new Map<string, LiveBroadcast>()
      for (const b of ytBroadcasts) poolById.set(b.id, b)
      for (const v of ytVods) poolById.set(v.id, v)
      const missing = linkedIds.filter(id => !poolById.has(id))
      const fetched = missing.length > 0 ? await window.api.youtubeGetVideosByIds(missing) : []
      const fetchedById = new Map(fetched.map(b => [b.id, b]))
      // Drop expired push overlays, then overlay the surviving ones onto
      // whatever the pools/fetch returned — recently pushed values beat a
      // possibly-stale API read (see recentPushOverlayRef).
      for (const [id, ov] of recentPushOverlayRef.current) {
        if (Date.now() - ov.at > PUSH_OVERLAY_TTL_MS) recentPushOverlayRef.current.delete(id)
      }
      const map: Record<string, LiveBroadcast> = {}
      for (const id of linkedIds) {
        const b = poolById.get(id) ?? fetchedById.get(id)
        if (b) map[id] = applyPushOverlay(b)
      }
      // Hash each linked stream's thumbnail (batched) so the panel can flag
      // "thumbnail changed since last push" — local-only, always a push.
      const linkedFolders = folders.filter(f => f.meta?.ytVideoId && map[f.meta.ytVideoId])
      // Offloaded thumbnails are left out here (the main-side hash also
      // skips placeholders): hashing reads the file, and reading a
      // placeholder downloads it. Their hash reads as unknown, so the
      // panel cannot flag a thumbnail change for them, which is the honest
      // answer while the bytes are not on this PC (STR-23).
      const localStreamThumb = (f: StreamFolder): string | null => {
        const p = resolveStreamThumb(f)
        if (!p) return null
        const i = f.thumbnails.indexOf(p)
        return f.thumbnailLocalFlags?.[i] === false ? null : p
      }
      const thumbPaths = Array.from(new Set(
        linkedFolders.map(localStreamThumb).filter((p): p is string => !!p)
      ))
      const hashByPath = thumbPaths.length > 0 ? await window.api.thumbnailHashFiles(thumbPaths) : {}
      const byFolder: Record<string, string | null> = {}
      for (const f of linkedFolders) {
        const p = resolveStreamThumb(f)
        byFolder[f.folderPath] = p ? (hashByPath[p] ?? null) : null
      }
      setOutOfSyncRemote(map)
      setThumbHashById(byFolder)
      setOutOfSyncCheckedAt(Date.now())
      setOutOfSyncError(null)
    } catch (e: any) {
      console.warn('Out-of-sync check failed', e)
      setOutOfSyncError(e?.message ?? String(e))
      void classifyNetFailure()
    } finally {
      setOutOfSyncLoading(false)
    }
  }, [ytConnected, folders, ytBroadcasts, ytVods, classifyNetFailure, applyPushOverlay])
  // Ref to the latest checker so the auto-trigger doesn't depend on `folders`
  // (which would re-fetch on every optimistic meta write during a bulk resolve).
  const refreshOutOfSyncRef = useRef(refreshOutOfSync)
  useEffect(() => { refreshOutOfSyncRef.current = refreshOutOfSync })

  // Auto-check when the empty state is shown (page visible, no selection) and
  // YT is connected; also re-runs once when the broadcasts/VOD pools finish
  // loading (length transitions), so upcoming-broadcast schedule mismatches
  // are picked up. NOT keyed on `folders` to avoid churn during resolves.
  useEffect(() => {
    if (!isVisible || selectedStreamKey || !ytConnected) return
    // Wait for the folder list to finish loading — running while `folders` is
    // still empty would hit the no-linked-ids path and prematurely mark the
    // panel "checked" (showing the green in-sync state) before the real check.
    if (loading) return
    // Skip doomed checks while offline; the netProblem → null transition
    // re-fires this effect, which is what makes the panel re-check
    // automatically after a reconnect.
    if (netProblem === 'offline') return
    refreshOutOfSyncRef.current()
  }, [isVisible, selectedStreamKey, ytConnected, loading, folders.length, ytBroadcasts.length, ytVods.length, netProblem])

  // Twitch channel panel (STR-18): re-read the channel whenever the empty
  // state comes into view, like the out-of-sync check above, with a
  // one-minute floor so toggling the sidebar does not hammer Twitch.
  // Pushes seed the snapshot directly (updateTwitchChannel), so a push is
  // reflected at once without a round trip.
  const twitchCheckedAtRef = useRef<number | null>(null)
  useEffect(() => { twitchCheckedAtRef.current = twitchCheckedAt }, [twitchCheckedAt])
  useEffect(() => {
    if (!isVisible || selectedStreamKey || !twConnected) return
    if (netProblem === 'offline') return
    const last = twitchCheckedAtRef.current
    if (last !== null && Date.now() - last < 60_000) return
    void refreshTwitchChannel()
  }, [isVisible, selectedStreamKey, twConnected, netProblem, refreshTwitchChannel])

  // The stream item whose effective Twitch details the channel currently
  // shows (first match in list order), for the panel's "Set by" line and
  // the row marker.
  const twitchSourceKey = useMemo(() => {
    if (!twConnected || !twitchChannel) return null
    const match = folders.find(f => f.meta && streamMatchesTwitchChannel(f, folders, twitchChannel))
    return match?.relativePath ?? null
  }, [twConnected, twitchChannel, folders])

  // Eager tag-template propagation. The sidebar's lazy sync only refreshes a
  // bound stream's tags when THAT stream is opened, so editing a template
  // reached its streams one visit at a time — the out-of-sync panel missed
  // every unvisited one, and Re-check couldn't surface them (it refreshes
  // the REMOTE side; the stale side was local meta). Sweep every bound
  // stream whenever the template lists change (and once the folder list
  // loads) and bake drifted tags immediately, then re-run the panel check.
  // Orphaned bindings are deliberately NOT cleared here: the sweep also
  // runs against the initial empty template state, which must never be read
  // as "every template was deleted" — the sidebar's lazy cleanup keeps that
  // job. A binding that resolves is safe to bake: hand-edits clear the
  // binding at edit time, so drift can only come from a template change.
  // The walk also piggybacks a one-time edge-whitespace cleanup of stored
  // title bodies (sanitizeTitleBody).
  const updateMetaRef = useRef(updateMeta)
  useEffect(() => { updateMetaRef.current = updateMeta })
  useEffect(() => {
    if (loading) return
    let cancelled = false
    const run = async () => {
      const ytById = new Map(ytTagTemplates.map(t => [t.id, t] as const))
      const twById = new Map(twitchTagTemplates.map(t => [t.id, t] as const))
      const sameTags = (a: string[], b: string[]) => a.length === b.length && a.every((t, i) => t === b[i])
      let changed = false
      for (const f of foldersRef.current) {
        if (cancelled) return
        const m = f.meta
        if (!m) continue
        const patch: Partial<StreamMeta> = {}
        const yt = m.ytTagsTemplateId ? ytById.get(m.ytTagsTemplateId) : undefined
        if (yt && !sameTags(m.ytTags ?? [], yt.tags)) patch.ytTags = [...yt.tags]
        const tw = m.twitchTagsTemplateId ? twById.get(m.twitchTagsTemplateId) : undefined
        if (tw && !sameTags(m.twitchTags ?? [], tw.tags)) patch.twitchTags = [...tw.tags]
        // Piggybacked cleanup: edge-sanitize stored title bodies written
        // by older builds (the save path sanitizes now, so after one pass
        // this never fires again — see sanitizeTitleBody).
        if (typeof m.ytTitle === 'string' && sanitizeTitleBody(m.ytTitle) !== m.ytTitle) {
          patch.ytTitle = sanitizeTitleBody(m.ytTitle)
        }
        if (typeof m.twitchTitle === 'string' && sanitizeTitleBody(m.twitchTitle) !== m.twitchTitle) {
          patch.twitchTitle = sanitizeTitleBody(m.twitchTitle)
        }
        if (Object.keys(patch).length > 0) {
          changed = true
          await updateMetaRef.current(f.relativePath, patch)
        }
      }
      if (changed && !cancelled) await refreshOutOfSyncRef.current()
    }
    void run()
    return () => { cancelled = true }
  }, [ytTagTemplates, twitchTagTemplates, loading])

  const outOfSyncItems = useMemo<OutOfSyncItem[]>(() => {
    const out: OutOfSyncItem[] = []
    for (const f of folders) {
      const id = f.meta?.ytVideoId
      if (!id) continue
      const remote = outOfSyncRemote[id]
      if (!remote) continue
      const mismatch = computeBroadcastMismatch(f, folders, remote)
      // Thumbnail-needs-push (local-only): current thumbnail bytes differ from
      // what was last pushed (ytThumbnailPushedHash). Surfaces even when no
      // metadata differs.
      const curThumbHash = thumbHashById[f.folderPath]
      const thumbNeedsPush = !!resolveStreamThumb(f) && curThumbHash != null && curThumbHash !== f.meta?.ytThumbnailPushedHash
      if (thumbNeedsPush) mismatch.set('thumbnail', 'local')
      if (mismatch.size === 0) continue
      const kind = classifyMismatch(mismatch)
      if (kind === 'none') continue
      const signature = outOfSyncSignature(f, folders, remote, { current: curThumbHash ?? null, pushed: f.meta?.ytThumbnailPushedHash })
      const ignored = !!f.meta?.ignoreOutOfSyncSig && f.meta.ignoreOutOfSyncSig === signature
      out.push({ folder: f, mismatch, kind, signature, ignored })
    }
    return out
  }, [folders, outOfSyncRemote, thumbHashById])

  const outOfSyncItemsRef = useRef(outOfSyncItems)
  useEffect(() => { outOfSyncItemsRef.current = outOfSyncItems })

  // Keep the selected folder's thumbnail hash live in the out-of-sync map as its
  // thumbnail changes (set-as-thumbnail from the media grid, editor save,
  // delete), so the empty-state panel / row dot reflect it immediately rather
  // than waiting for the next full re-check.
  const selectedResolvedThumb = useMemo(() => {
    if (!selectedStreamKey) return null
    const f = folders.find(ff => ff.relativePath === selectedStreamKey)
    return f ? resolveStreamThumb(f) : null
  }, [selectedStreamKey, folders])
  useEffect(() => {
    if (!selectedStreamKey) return
    const key = selectedStreamKey
    if (!selectedResolvedThumb) {
      setThumbHashById(prev => (prev[key] == null ? prev : { ...prev, [key]: null }))
      return
    }
    let cancelled = false
    window.api.thumbnailHashFile(selectedResolvedThumb)
      .then(h => { if (!cancelled) setThumbHashById(prev => (prev[key] === h ? prev : { ...prev, [key]: h })) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [selectedStreamKey, selectedResolvedThumb, thumbsKey])

  const handleBulkResolve = useCallback(async (kind: 'push' | 'pull', targets: StreamFolder[]) => {
    for (const f of targets) {
      try {
        if (kind === 'push') {
          // Upload the thumbnail only when it's part of this stream's
          // divergence (pass the resolved path); otherwise skip it (null) so we
          // don't burn 50 units re-uploading an unchanged thumbnail.
          const item = outOfSyncItemsRef.current.find(i => i.folder.folderPath === f.folderPath)
          const thumbPath = item?.mismatch.has('thumbnail') ? resolveStreamThumb(f) : null
          await handlePushToYoutube(f, thumbPath)
        } else {
          const id = f.meta?.ytVideoId
          const remote = id ? outOfSyncRemote[id] : undefined
          if (remote) await updateMeta(f.relativePath, buildPullUpdate(remote))
        }
      } catch (e) {
        console.warn('Bulk resolve failed for', f.folderPath, e)
      }
    }
    await refreshOutOfSyncRef.current()
  }, [handlePushToYoutube, updateMeta, outOfSyncRemote])

  // Ignore = snapshot the current divergence fingerprint into meta; the item
  // stays hidden only while that signature still matches (any local/remote
  // change re-surfaces it). Un-ignore clears it.
  const handleIgnoreOutOfSync = useCallback(async (targets: StreamFolder[]) => {
    for (const f of targets) {
      const item = outOfSyncItemsRef.current.find(i => i.folder.folderPath === f.folderPath)
      if (!item) continue
      await updateMeta(f.relativePath, { ignoreOutOfSyncSig: item.signature, ignoreOutOfSyncAt: Date.now() })
    }
    await refreshOutOfSyncRef.current()
  }, [updateMeta])
  const handleUnignoreOutOfSync = useCallback(async (targets: StreamFolder[]) => {
    for (const f of targets) {
      await updateMeta(f.relativePath, { ignoreOutOfSyncSig: undefined, ignoreOutOfSyncAt: undefined })
    }
    await refreshOutOfSyncRef.current()
  }, [updateMeta])

  // Push to Twitch. Honors syncTitle/syncGame: when sync is on (or
  // undefined), the YouTube title/game stand in for the Twitch fields. Tags
  // get sanitised through toTwitchCompatibleTags so anything that violates
  // Twitch's alphanumeric/≤25-char rule is silently dropped (matching the
  // sidebar's validation hint).
  const handlePushToTwitch = useCallback(async (folder: StreamFolder) => {
    const meta = folder.meta
    if (!meta) {
      showBanner({ streamKey: folder.relativePath, type: 'error', message: 'No metadata to push.' })
      throw new Error('No metadata to push.')
    }
    const syncTitle = meta.syncTitle !== false
    // Both title fields store raw template bodies — resolve through
    // merge fields so Twitch receives the rendered string. When sync
    // is on the YT-resolved title stands in; when off the dedicated
    // Twitch body is resolved instead.
    const effectiveTitle = syncTitle ? resolveYtTitle(meta, folder, folders) : resolveTwitchTitle(meta, folder, folders)
    const effectiveGame = resolveTwitchGame(meta)
    const { compat: twitchSendTags } = toTwitchCompatibleTags(meta.twitchTags ?? [])
    try {
      const result = await window.api.twitchUpdateChannel(effectiveTitle, effectiveGame || undefined, twitchSendTags)
      // A category that matches no Twitch category is silently skipped by the
      // API layer (title/tags still update) — say so loudly, or the user only
      // finds out mid-stream that Twitch is still on the old category.
      if (effectiveGame && result?.categoryApplied === false) {
        showBanner({ streamKey: folder.relativePath, type: 'error', message: `Pushed title/tags, but Twitch has no category matching "${effectiveGame}" — the category was left unchanged. Pick a category in the Twitch section (it searches real Twitch categories).` })
      } else {
        showBanner({ streamKey: folder.relativePath, type: 'success', message: 'Pushed to Twitch.' })
      }
      return result
    } catch (err: any) {
      showBanner({ streamKey: folder.relativePath, type: 'error', message: `Twitch push failed: ${err?.message ?? String(err)}` })
      // Re-throw so the sidebar's wrapper handler can skip the
      // post-push refetch + last-pushed snapshot. Without this the
      // snapshot would record values that never made it to Twitch,
      // causing the in-sync check to lie afterwards. The banner is
      // already on screen — callers don't need to surface it again.
      throw err
    }
  }, [showBanner, folders])

  // Request token: a slow listStreams (big library, cold disk) can resolve
  // AFTER a newer one and overwrite fresher data with staler data. Only the
  // latest request's response is applied; superseded ones are discarded.
  const listReqSeqRef = useRef(0)
  // When the latest full reload was requested (performance.now). A change
  // event that arrived before it is already in that reload's scan, so the
  // event's own reload is skipped (STR-55).
  const lastFullListAtRef = useRef(0)
  /** New thumbnail addresses for these streams, so their images load
   *  again. Called for a stream with a thumbnail overwritten in place and
   *  for nothing else (STR-56). */
  const restampStreams = useCallback((keys: string[]) => {
    if (keys.length === 0) return
    const now = Date.now()
    setStreamThumbsKeys(prev => {
      const merged = { ...prev }
      for (const k of keys) merged[k] = now
      return merged
    })
  }, [])
  const loadFolders = useCallback(async (): Promise<StreamFolder[]> => {
    // Returns the freshly-loaded list so same-task callers don't race the
    // state/ref updates (foldersRef syncs on the NEXT render).
    if (!streamsDir) return foldersRef.current
    const seq = ++listReqSeqRef.current
    lastFullListAtRef.current = performance.now()
    setLoading(true)
    let loaded: StreamFolder[] | null = null
    const editMark = beginListRead()
    try {
      const fetched = await window.api.listStreams(streamsDir, streamMode as any)
      // This page's edits made while the scan ran, laid back over its
      // answer in the same task that applies it (STR-54).
      const result = fetched.map(f => withMetaEditsSince(f, editMark))
      if (seq === listReqSeqRef.current) {
        // An entry that says what the page already shows is kept as it is,
        // so nothing under it re-renders, and only a stream with a thumbnail
        // overwritten in place gets new thumbnail addresses (STR-56; see
        // lib/streamListMerge).
        const merged = mergeStreamList(foldersRef.current, result)
        setFolders(merged.list)
        restampStreams(merged.restamp)
        loaded = merged.list
      } else {
        loaded = result
      }
    } catch (err) {
      console.error('Failed to load streams', err)
    } finally {
      endListRead(editMark)
    }
    if (seq === listReqSeqRef.current) setLoading(false)
    return loaded ?? foldersRef.current
  }, [streamsDir, streamMode, beginListRead, endListRead, withMetaEditsSince, restampStreams])

  // Scoped reload: re-fetch just the streams named by a targeted
  // streams:changed event and splice them into state — replace in place,
  // insert new (sorted), remove when main reports the stream gone. The
  // captured sequence token drops the splice if a FULL reload started
  // while we were fetching (its data supersedes ours). A stream whose
  // answer says what the page already shows is left alone, and its
  // thumbnails get new addresses only when one was overwritten in place
  // (STR-56): a reload that found nothing new is not visible.
  const spliceStreams = useCallback(async (keys: string[]) => {
    if (!streamsDir || keys.length === 0) return
    // Beyond a handful of streams, ONE full scan is cheaper than N
    // per-stream fetches — each listOne spawns its own PowerShell
    // hydration check, and a large parallel burst made them all time out.
    if (keys.length > 6) {
      void loadFolders()
      return
    }
    const seq = listReqSeqRef.current
    // Sequential on purpose: bounds concurrent PowerShell spawns from a
    // multi-stream burst, and lets a superseding full reload abort early.
    const results: Array<{ key: string; folder: StreamFolder | null | undefined; editMark: number }> = []
    const endReads = () => { for (const r of results) endListRead(r.editMark) }
    for (const key of keys) {
      // undefined = fetch failed (leave the row as-is); null = stream gone.
      const r: (typeof results)[number] = { key, folder: undefined, editMark: beginListRead() }
      results.push(r)
      r.folder = await window.api.listStreamOne(streamsDir, key).catch(() => undefined)
      if (seq !== listReqSeqRef.current) { endReads(); return }
    }
    // This page's edits made since each fetch was requested, laid back over
    // its answer here, in the task that applies it, so an edit made while
    // a later stream of the burst was still being fetched counts too
    // (STR-54).
    for (const r of results) if (r.folder) r.folder = withMetaEditsSince(r.folder, r.editMark)
    endReads()
    const restamp: string[] = []
    for (const { key, folder } of results) {
      if (!folder) continue
      const old = foldersRef.current.find(f => f.relativePath === key)
      if (old && !sameStreamFolder(old, folder) && thumbnailOverwritten(old, folder)) restamp.push(key)
    }
    setFolders(prev => {
      const next = [...prev]
      let changed = false
      for (const { key, folder } of results) {
        if (folder === undefined) continue
        const idx = next.findIndex(f => f.relativePath === key)
        if (folder === null) {
          if (idx !== -1) { next.splice(idx, 1); changed = true }
        } else if (idx !== -1) {
          // An answer that says what the page already shows changes nothing.
          if (sameStreamFolder(next[idx], folder)) continue
          next[idx] = folder
          changed = true
        } else {
          next.push(folder)
          changed = true
        }
      }
      if (!changed) return prev
      // Same ordering as main's streams:list: date desc, same-day by
      // -N suffix desc.
      next.sort((a, b) => b.date.localeCompare(a.date) || streamFolderIndex(b.folderName) - streamFolderIndex(a.folderName))
      return next
    })
    restampStreams(restamp)
  }, [streamsDir, loadFolders, beginListRead, endListRead, withMetaEditsSince, restampStreams])

  // _meta.json health — pushed by main whenever the metadata store enters or
  // leaves a failed-read state (locked or corrupt). While failed, main also
  // refuses all meta writes, so the banner explains why edits don't stick.
  const [metaHealth, setMetaHealth] = useState<{ ok: boolean; kind?: 'locked' | 'corrupt'; detail?: string; note?: { kind: 'restored'; from: string; at: string } }>({ ok: true })
  useEffect(() => {
    let alive = true
    window.api.getMetaHealth().then(h => { if (alive) setMetaHealth(h) }).catch(() => {})
    const off = window.api.onMetaHealth(h => setMetaHealth(h))
    return () => { alive = false; off() }
  }, [])
  // While the store is failed, retry gently: each loadFolders re-reads
  // _meta.json in main, and the first success flips health back to ok (the
  // banner promises "clears automatically", so something has to actually
  // re-read once the lock releases).
  useEffect(() => {
    if (metaHealth.ok) return
    const t = setInterval(() => { loadFolders().catch(() => {}) }, 5000)
    return () => clearInterval(t)
  }, [metaHealth.ok, loadFolders])

  useEffect(() => {
    if (!streamsDir) return
    loadFolders()
    // Start the main-process chokidar watcher on the streams root —
    // a single recursive watcher (depth 6 in folder-per-stream mode,
    // depth 0 in dump mode) is cheaper than per-folder watchers and
    // matches what the legacy page did. Without this, streams:changed
    // never fires for file-system events (only for explicit
    // webContents.send calls like thumbnail saves), so the per-row
    // video count, thumbnail list, etc. go stale until something else
    // (a reschedule, a thumbnail save, etc.) accidentally pushes the
    // event manually.
    void window.api.watchStreamsDir(streamsDir, streamMode as 'folder-per-stream' | 'dump-folder')
    // Debounced: streams:changed can arrive in a burst (a delete touches several
    // files, saves fire their own, etc.), and each reload is a scan. Coalesce
    // them so one logical change is one reload.
    //
    // Events landing inside the self-delete stand-down (selfDeleteUntilRef)
    // are DEFERRED to the end of the window, not dropped: they're usually
    // the filesystem echoes of our own delete (grid already updated in
    // place), but they can just as well be a converter finishing an encode
    // or an external file landing — dropped ones stayed invisible until an
    // unrelated event. No pass gives thumbnails new addresses by itself any
    // more: the reload does, and only for a thumbnail whose file was
    // overwritten in place (STR-56), so main's `quiet` mark is not read here.
    let timer: ReturnType<typeof setTimeout> | null = null
    // Stream keys accumulated across the burst. null = at least one event
    // was unscoped (structural) → the burst escalates to a full reload.
    // Dump mode never takes the scoped path (keys are folder-mode
    // relativePaths).
    let burstKeys: Set<string> | null = new Set()
    // When the burst's latest event arrived (performance.now).
    let burstLastEventAt = 0
    const off = window.api.onStreamsChanged(info => {
      if (timer) clearTimeout(timer)
      burstLastEventAt = performance.now()
      if (!info?.streamKeys || streamMode === 'dump-folder') burstKeys = null
      else if (burstKeys) for (const k of info.streamKeys) burstKeys.add(k)
      timer = setTimeout(function fire() {
        const waitMs = selfDeleteUntilRef.current - Date.now()
        if (waitMs > 0) {
          timer = setTimeout(fire, waitMs + 100)
          return
        }
        const keys = burstKeys
        burstKeys = new Set()
        // A full reload requested after the burst's last event has scanned
        // everything the burst announced: the page's own reload after New
        // stream, a reschedule or a delete, with main's event for the same
        // change arriving just before it. Fetching again would be the
        // second and third scan of one change (STR-55). That reload also
        // gave new addresses to any thumbnail overwritten in place.
        if (lastFullListAtRef.current > burstLastEventAt) return
        // Every change in the burst mapped to specific streams: splice just
        // those. Otherwise the whole list. Either way a thumbnail loads
        // again only when its own file was overwritten, which the reload
        // reads from the scan's stamps (STR-56).
        if (keys && keys.size > 0) void spliceStreams([...keys])
        else void loadFolders()
      }, 400)
    })
    return () => {
      if (timer) clearTimeout(timer)
      off()
      void window.api.unwatchStreamsDir()
    }
  }, [streamsDir, streamMode, loadFolders, spliceStreams])

  // Timestamp until which this page's streams:changed listener stands down.
  // Set whenever the page itself deletes files: the grid is updated
  // optimistically in place, so the filesystem echoes of our own delete (the
  // chokidar unlink + the refreshVideoMaps follow-up event) must not trigger
  // immediate full reloads — each one is a listStreams + thumbnail
  // classification and a visible flash of every thumbnail on the page.
  // Events during the window are deferred into ONE quiet (no-flash)
  // reconcile at window close, never dropped — see the listener above.
  const selfDeleteUntilRef = useRef(0)

  // Stream delete exit (STR-21). The row starts leaving the moment the
  // user confirms (before the recycle-bin move resolves), the sidebar
  // closes so the row is in view, and the watcher stands down for the
  // delete's own echoes. The folder leaves state when the row's exit
  // animation ends, not after a full reload, which is what made the old
  // row linger for seconds and then pop out. A failed local delete
  // reverses the exit and the row comes back.
  const [leavingKeys, setLeavingKeys] = useState<Set<string>>(new Set())
  const leaveStartTimerRef = useRef<number | null>(null)
  // animDurationMs is derived further down (after the anim hook); mirrored
  // into a ref so this earlier callback can read it at call time.
  const animDurationMsRef = useRef(0)
  const handleDeleteConfirmStart = useCallback((key: string) => {
    selfDeleteUntilRef.current = Date.now() + 5000
    const sidebarWasOpen = selectedStreamKey !== null
    setSelectedStreamKey(null)
    // Let the sidebar finish sliding shut before the row starts its exit:
    // the two animations at once (a page-wide re-render under the slide
    // plus a table re-layout per frame of the collapse) stuttered badly.
    if (leaveStartTimerRef.current) window.clearTimeout(leaveStartTimerRef.current)
    const start = () => { leaveStartTimerRef.current = null; setLeavingKeys(prev => new Set(prev).add(key)) }
    const ms = animDurationMsRef.current
    if (sidebarWasOpen && ms > 0) leaveStartTimerRef.current = window.setTimeout(start, ms + 60)
    else start()
  }, [selectedStreamKey])
  const handleDeleteFailed = useCallback((key: string) => {
    if (leaveStartTimerRef.current) { window.clearTimeout(leaveStartTimerRef.current); leaveStartTimerRef.current = null }
    setLeavingKeys(prev => {
      if (!prev.has(key)) return prev
      const next = new Set(prev); next.delete(key); return next
    })
  }, [])
  const handleLeaveEnd = useCallback((key: string) => {
    setFolders(prev => prev.filter(f => f.relativePath !== key))
    setLeavingKeys(prev => {
      if (!prev.has(key)) return prev
      const next = new Set(prev); next.delete(key); return next
    })
  }, [])

  // SM-initiated file deletion (files grid single/bulk trash): remove the
  // paths from folder state in place — no reload, no flash. The next natural
  // listStreams (page events after the stand-down window) reconciles meta.
  const handleFilesDeleted = useCallback((paths: string[]) => {
    if (paths.length === 0) return
    selfDeleteUntilRef.current = Date.now() + 5000
    const gone = new Set(paths.map(p => p.replace(/\\/g, '/')))
    const has = (p: string): boolean => gone.has(p.replace(/\\/g, '/'))
    // SM-generated thumbnails carry a companion `<name>.json` (the editable
    // canvas data). The grid's single/bulk trash flows only removed the PNG,
    // orphaning the JSON — the variant stayed listed in the editor, and
    // saving it there resurrected the deleted image. Sweep the sidecars here
    // so every grid delete path gets pair handling (the carousel/Lightbox
    // path does its own in handleDeleteThumbnail below).
    for (const p of paths) {
      if (/[_-]sm-thumbnail(?:-\d+)?\.png$/i.test(p)) {
        void window.api.trashFile(p.replace(/\.png$/i, '.json')).catch(() => {})
      }
    }
    // Meta cleanup per affected folder, mirroring what the thumbnail
    // editor's own delete flow maintains:
    //   • deleted the preferred image → clear meta.preferredThumbnail so
    //     the row falls back to the next thumbnail instead of dangling;
    //   • deleted the LAST SM thumbnail → clear the smThumbnail flags,
    //     otherwise the stale smThumbnailTemplate record makes the next
    //     editor open silently re-apply that template instead of asking.
    const goneBasenames = new Set(paths.map(p => p.split(/[\\/]/).pop() ?? ''))
    const smRe = /[_-]sm-thumbnail(?:-\d+)?\.png$/i
    for (const f of foldersRef.current) {
      if (!f.thumbnails.some(has)) continue
      const patch: Partial<StreamMeta> = {}
      const pref = f.meta?.preferredThumbnail
      if (pref && goneBasenames.has(pref)) patch.preferredThumbnail = ''
      const deletedSm = f.thumbnails.some(p => has(p) && smRe.test(p))
      const smLeft = f.thumbnails.some(p => !has(p) && smRe.test(p))
      if (deletedSm && !smLeft && (f.meta?.smThumbnail || f.meta?.smThumbnailTemplate)) {
        patch.smThumbnail = undefined
        patch.smThumbnailTemplate = undefined
      }
      if (Object.keys(patch).length > 0) void updateMeta(f.relativePath, patch)
    }
    setFolders(prev => prev.map(f => {
      if (!f.videos.some(has) && !f.thumbnails.some(has)) return f
      const videos = f.videos.filter(p => !has(p))
      // Keep thumbnailLocalFlags index-aligned with thumbnails.
      const keptThumbs = f.thumbnails.map((p, i) => [p, i] as const).filter(([p]) => !has(p))
      // Prune the deleted files from videoMap too — the row's Film/Scissors
      // counts are category tallies over videoMap, not videos.length, so a
      // stale entry would keep the old counts until the next full reload.
      // videoMap keys are folder-relative forward-slash paths (basename for
      // top-level files), so compute each deleted path's key the same way.
      let meta = f.meta
      if (meta?.videoMap) {
        const dirNorm = f.folderPath.replace(/\\/g, '/').replace(/\/$/, '')
        const relKey = (absPath: string): string => {
          const p = absPath.replace(/\\/g, '/')
          return p.startsWith(dirNorm + '/') ? p.slice(dirNorm.length + 1) : p.split('/').pop() ?? p
        }
        const goneKeys = new Set([...gone].filter(p => p.startsWith(dirNorm + '/')).map(relKey))
        if (Object.keys(meta.videoMap).some(k => goneKeys.has(k))) {
          const videoMap = Object.fromEntries(Object.entries(meta.videoMap).filter(([k]) => !goneKeys.has(k)))
          meta = { ...meta, videoMap }
        }
      }
      return {
        ...f,
        meta,
        videos,
        videoCount: videos.length,
        thumbnails: keptThumbs.map(([p]) => p),
        thumbnailLocalFlags: f.thumbnailLocalFlags
          ? keptThumbs.map(([, i]) => f.thumbnailLocalFlags![i])
          : f.thumbnailLocalFlags,
        thumbnailStamps: f.thumbnailStamps
          ? keptThumbs.map(([, i]) => f.thumbnailStamps![i])
          : f.thumbnailStamps,
      }
    }))
  }, [updateMeta])

  // Trash a single thumbnail file + refresh. If the deleted file was
  // the preferred thumbnail, also clear meta.preferredThumbnail so the
  // row's primary thumb falls back to whatever's next in the list.
  const handleDeleteThumbnail = useCallback(async (folder: StreamFolder, filePath: string) => {
    // Stand the streams:changed listener down for our own delete's echoes
    // (chokidar unlink, the preferredThumbnail meta write's explicit event) —
    // the optimistic update below is the whole UI change; no reload needed.
    selfDeleteUntilRef.current = Date.now() + 5000
    // Optimistically drop the slot from state BEFORE trashing the file, so the
    // carousel removes it in one clean step. Otherwise the deleted path stays
    // in the rendered thumbnails for the duration of the async reload and the
    // <img> flashes as a broken link before disappearing.
    setFolders(prev => prev.map(f => {
      if (f.folderPath !== folder.folderPath) return f
      const idx = f.thumbnails.indexOf(filePath)
      if (idx === -1) return f
      return {
        ...f,
        thumbnails: f.thumbnails.filter((_, i) => i !== idx),
        thumbnailLocalFlags: f.thumbnailLocalFlags?.filter((_, i) => i !== idx),
        thumbnailStamps: f.thumbnailStamps?.filter((_, i) => i !== idx),
      }
    }))
    try {
      await window.api.trashFile(filePath)
      // SM-generated thumbnails carry a companion `<name>.json` holding the
      // editable canvas data. Trashing the PNG alone would orphan the JSON
      // (an editor entry whose image is gone), so remove both together —
      // mirroring the thumbnail editor's own variant delete.
      if (/[_-]sm-thumbnail(?:-\d+)?\.png$/i.test(filePath)) {
        await window.api.trashFile(filePath.replace(/\.png$/i, '.json')).catch(() => {})
      }
    } catch (err) {
      console.error('Failed to trash thumbnail', err)
      await loadFolders()  // restore the optimistically-removed slot
      return
    }
    const basename = filePath.split(/[\\/]/).pop() ?? ''
    const patch: Partial<StreamMeta> = {}
    if (folder.meta?.preferredThumbnail === basename) patch.preferredThumbnail = ''
    // Last SM thumbnail gone → clear the flags (matching the editor's own
    // delete flow), so the next editor open asks for a template instead
    // of silently re-applying the stale smThumbnailTemplate record.
    const smRe = /[_-]sm-thumbnail(?:-\d+)?\.png$/i
    if (smRe.test(filePath) && !folder.thumbnails.some(p => p !== filePath && smRe.test(p))) {
      patch.smThumbnail = undefined
      patch.smThumbnailTemplate = undefined
    }
    if (Object.keys(patch).length > 0) {
      await updateMeta(folder.relativePath, patch)
    }
    // No reload: the optimistic removal above already reflects the delete, and
    // the listener stand-down swallows our own echoes. Surviving slots keep
    // their cached thumb URLs (their files didn't change).
  }, [updateMeta, loadFolders])

  const selectedFolder = selectedStreamKey
    ? folders.find(f => f.relativePath === selectedStreamKey) ?? null
    : null

  // Autocomplete option pools — built from existing folders so users can
  // re-pick games they've used before. Stream-types also seed from the
  // tagColors map so customized types appear even on streams where they
  // haven't been used yet.
  const allGames = useMemo(() => {
    const set = new Set<string>()
    folders.forEach(f => f.meta?.games?.forEach(g => set.add(g)))
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [folders])
  const allStreamTypes = useMemo(() => {
    const set = new Set<string>(Object.keys(tagColors))
    set.add('games')
    set.add('other')
    folders.forEach(f => normalizeStreamTypes(f.meta?.streamType).forEach(t => set.add(t)))
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [folders, tagColors])

  // Visible folders = base folders → text-search → type filter → games
  // filter → sort. Type/games filters mirror the old page's logic
  // (multi-select chips, all-must-match within a facet, missing rows always
  // shown so the user can see broken state).
  const visibleFolders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    // Multi-term search — OR-groups of AND-terms, no parentheses needed:
    // semicolons split alternatives, commas split requirements within one
    // ("rimworld, s2; alters" = (rimworld AND s2) OR alters). Terms match
    // independently anywhere across the fields. Stray/empty separators are
    // ignored; a query of only separators matches everything.
    const searchGroups = q
      ? q.split(';').map(g => g.split(',').map(t => t.trim()).filter(Boolean)).filter(g => g.length > 0)
      : []
    // Resolved display title per folder — used for both search and the
    // title sort so users match/order by what they see, not the raw
    // `{game} … {tagline}` template body stored in meta.
    const titleByPath = new Map(folders.map(f => [f.folderPath, renderStreamTitle(f, folders)]))
    const matches = (f: StreamFolder) => {
      if (searchGroups.length === 0) return true
      const fields = [
        f.date,
        f.folderName,
        titleByPath.get(f.folderPath) ?? '',
        f.meta?.ytTitle ?? '',
        f.meta?.twitchTitle ?? '',
        f.meta?.comments ?? '',
        (f.meta?.games ?? []).join(' '),
        (f.detectedGames ?? []).join(' '),
        normalizeStreamTypes(f.meta?.streamType).join(' '),
      ].join(' ').toLowerCase()
      return searchGroups.some(group => group.every(term => fields.includes(term)))
    }
    const list = folders.filter(f => {
      if (f.isMissing) return true
      if (!matches(f)) return false
      if (filterTypes.size > 0 && !Array.from(filterTypes).every(t => normalizeStreamTypes(f.meta?.streamType).includes(t))) return false
      if (filterGames.size > 0) {
        const fGames = f.meta?.games?.length ? f.meta.games : f.detectedGames
        if (!Array.from(filterGames).every(g => fGames.includes(g))) return false
      }
      return true
    })
    list.sort((a, b) => {
      if (sortMode === 'title-asc') {
        const at = (titleByPath.get(a.folderPath) || a.folderName).toLowerCase()
        const bt = (titleByPath.get(b.folderPath) || b.folderName).toLowerCase()
        return at.localeCompare(bt)
      }
      const cmp = a.date.localeCompare(b.date)
      const tied = cmp === 0 ? a.folderName.localeCompare(b.folderName) : cmp
      return sortMode === 'date-asc' ? tied : -tied
    })
    return list
  }, [folders, searchQuery, sortMode, filterTypes, filterGames])

  // ── Select mode (multi-select + bulk ops) ────────────────────────────
  // Entering select mode closes the sidebar (selection + bulk actions
  // don't need it open) and clears the row-selection state. Exiting
  // clears the multi-select set so re-entering starts fresh.
  const [selectMode, setSelectMode] = useState(false)
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set())
  // In dump-mode folders share a folderPath (the dump dir itself), so
  // the date is the unique row key. Folder-per-stream uses folderPath
  // directly. Same convention StreamsPage uses for `selectionKey`.
  const selectionKey = useCallback((f: StreamFolder) => isDumpMode ? f.date : f.folderPath, [isDumpMode])
  // Missing rows (folder gone on disk) are not selectable: every bulk action
  // skips them, so letting select-all/tag/drag include them made the header's
  // "N selected" count a lie against what the actions would actually touch.
  const selectableVisible = useMemo(() => visibleFolders.filter(f => !f.isMissing), [visibleFolders])
  const toggleSelectMode = useCallback(() => {
    setSelectMode(m => {
      if (m) setSelectedPaths(new Set())
      else setSelectedStreamKey(null)
      return !m
    })
  }, [])
  // Row toggle with shift-range support: plain click toggles the row and
  // moves the anchor; shift-click selects the whole anchor→row span
  // (files-grid and out-of-sync panel behavior, finally on the list too).
  const rowAnchorIndexRef = useRef<number | null>(null)
  const toggleSelectedAt = useCallback((index: number, shiftKey: boolean) => {
    const f = visibleFolders[index]
    if (!f || f.isMissing) return
    const key = selectionKey(f)
    // Capture the anchor BEFORE queueing the update and BEFORE moving the
    // ref — deferred setState updaters run after the reassignment below
    // and would see anchor === index, collapsing the range to a plain
    // toggle (same eager-vs-deferred updater trap as the files grid).
    const anchor = rowAnchorIndexRef.current
    rowAnchorIndexRef.current = index
    setSelectedPaths(prev => {
      const next = new Set(prev)
      if (shiftKey && anchor !== null && anchor !== index) {
        const [lo, hi] = anchor < index ? [anchor, index] : [index, anchor]
        for (let i = lo; i <= hi; i++) {
          const rf = visibleFolders[i]
          if (rf && !rf.isMissing) next.add(selectionKey(rf))
        }
      } else {
        next.has(key) ? next.delete(key) : next.add(key)
      }
      return next
    })
  }, [visibleFolders, selectionKey])
  // Shift/Ctrl-click on a row OUTSIDE select mode: quick entry — enter
  // select mode with that row selected and anchored, so a follow-up
  // shift-click immediately extends a range.
  const enterSelectModeWith = useCallback((index: number) => {
    const f = visibleFolders[index]
    if (!f || f.isMissing) return
    setSelectedStreamKey(null) // entering select mode closes the sidebar
    setSelectMode(true)
    rowAnchorIndexRef.current = index
    setSelectedPaths(new Set([selectionKey(f)]))
  }, [visibleFolders, selectionKey])
  const selectAllVisible = useCallback(() => {
    setSelectedPaths(new Set(selectableVisible.map(selectionKey)))
  }, [selectableVisible, selectionKey])
  const clearSelection = useCallback(() => setSelectedPaths(new Set()), [])
  // Tag-based bulk select (select mode only): plain click on a row's type or
  // game chip adds every visible row carrying that tag; ctrl/cmd-click removes
  // them. Operates over visibleFolders so it honors the active filters/search.
  const selectByTag = useCallback((matches: (f: StreamFolder) => boolean, additive: boolean) => {
    setSelectedPaths(prev => {
      const next = new Set(prev)
      for (const f of visibleFolders) {
        if (f.isMissing || !matches(f)) continue
        if (additive) next.add(selectionKey(f)); else next.delete(selectionKey(f))
      }
      return next
    })
  }, [visibleFolders, selectionKey])
  const handleTagSelect = useCallback((kind: 'type' | 'game', value: string, additive: boolean) => {
    const matches = kind === 'type'
      ? (f: StreamFolder) => normalizeStreamTypes(f.meta?.streamType).includes(value)
      : (f: StreamFolder) => (f.meta?.games ?? []).includes(value)
    selectByTag(matches, additive)
  }, [selectByTag])

  // ── Click-and-drag range selection ───────────────────────────────────
  // Same pattern as StreamsPage: mousedown on a row captures the start
  // index + the current selection snapshot; mouseenter on neighboring
  // rows extends the range and re-applies the diff to the snapshot.
  // A global mouseup ends the drag. `dragMoved` tells the row-click
  // handler to ignore the synthetic click that fires at drag-end so a
  // short drag doesn't accidentally toggle the start row again.
  const isDragging = useRef(false)
  const dragStartIndex = useRef<number | null>(null)
  const dragAction = useRef<'add' | 'remove'>('add')
  const preDragPaths = useRef<Set<string>>(new Set())
  const dragMoved = useRef(false)
  const startDrag = useCallback((index: number) => {
    const f = visibleFolders[index]
    if (!f || f.isMissing) return
    const key = selectionKey(f)
    isDragging.current = true
    dragStartIndex.current = index
    dragAction.current = selectedPaths.has(key) ? 'remove' : 'add'
    preDragPaths.current = new Set(selectedPaths)
    dragMoved.current = false
  }, [visibleFolders, selectionKey, selectedPaths])
  const updateDrag = useCallback((index: number) => {
    if (!isDragging.current || dragStartIndex.current === null) return
    dragMoved.current = true
    const start = Math.min(dragStartIndex.current, index)
    const end = Math.max(dragStartIndex.current, index)
    setSelectedPaths(() => {
      const next = new Set(preDragPaths.current)
      for (let i = start; i <= end; i++) {
        const f = visibleFolders[i]
        if (!f || f.isMissing) continue
        dragAction.current === 'add' ? next.add(selectionKey(f)) : next.delete(selectionKey(f))
      }
      return next
    })
  }, [visibleFolders, selectionKey])
  useEffect(() => {
    const handler = () => {
      if (isDragging.current && dragMoved.current) {
        // A completed drag re-anchors future shift-ranges at its start row.
        rowAnchorIndexRef.current = dragStartIndex.current
      }
      isDragging.current = false
      // Clear the click-swallow latch even when the drag ended off-row
      // (gap, header, outside the table) and no click ever fired — a
      // latched dragMoved silently ate the NEXT legitimate row click.
      // The synthetic click after an on-row drag dispatches before this
      // timeout, so the swallow still works for the normal case.
      if (dragMoved.current) setTimeout(() => { dragMoved.current = false }, 0)
    }
    document.addEventListener('mouseup', handler)
    return () => document.removeEventListener('mouseup', handler)
  }, [])

  // Bulk handlers — fire the same flows as the per-folder versions but
  // sourced from selectedPaths. Each clears the selection after queuing
  // so the user isn't left looking at "still selected" rows.
  const selectedFolderList = useMemo(
    () => selectableVisible.filter(f => selectedPaths.has(selectionKey(f))),
    [selectableVisible, selectedPaths, selectionKey],
  )
  // Ctrl+A is a toggle (select all ↔ clear when complete) — the toolbar
  // shows its shortcut chip on whichever button the key would trigger, so
  // the chip is never wrong. Must mirror the keydown handler's predicate.
  const allVisibleSelected = selectableVisible.length > 0 && selectedFolderList.length === selectableVisible.length
  const clickBulkArchive = useCallback(() => {
    // Already-archived streams are excluded, not re-encoded — archiving
    // is lossy, so a second pass through the preset only costs quality.
    const targets = selectedFolderList.filter(f => !f.meta?.archived)
    if (targets.length === 0) return
    setArchiveTargetKeys(targets.map(f => f.relativePath))
    setSelectedPaths(new Set())
  }, [selectedFolderList])
  const clickBulkOffload = useCallback(async () => {
    if (!cloudSyncActive || selectedFolderList.length === 0) return
    const allFiles: { path: string; size: number }[] = []
    for (const f of selectedFolderList) allFiles.push(...await collectFolderFiles(f))
    if (allFiles.length > 0) enqueueOffload(allFiles)
    setSelectedPaths(new Set())
  }, [cloudSyncActive, selectedFolderList, collectFolderFiles, enqueueOffload])
  const clickBulkPinLocal = useCallback(async () => {
    if (!cloudSyncActive || selectedFolderList.length === 0) return
    const allFiles: { path: string; size: number }[] = []
    for (const f of selectedFolderList) allFiles.push(...await collectFolderFiles(f))
    if (allFiles.length > 0) enqueueHydrate(allFiles)
    setSelectedPaths(new Set())
  }, [cloudSyncActive, selectedFolderList, collectFolderFiles, enqueueHydrate])
  // Bulk send-to-converter — queue every video from each selected stream. No
  // file picker (unlike the single-stream flow): it's a bulk tool, so assume all
  // videos and let the user drop any unwanted ones from the converter queue.
  const clickBulkSendToConverter = useCallback(() => {
    const allVideos = selectedFolderList.flatMap(f => f.videos)
    if (allVideos.length === 0) return
    onSendToConverter(allVideos)
    setSelectedPaths(new Set())
  }, [selectedFolderList, onSendToConverter])
  // Disable bulk archive when the selection contains any folder that's
  // already archiving (would race with the in-flight job) or any folder
  // that's already been archived (nothing to do).
  const selectionContainsArchiving = useMemo(
    () => selectedFolderList.some(isFolderArchiving),
    [selectedFolderList, isFolderArchiving],
  )
  const selectionAllArchived = useMemo(
    () => selectedFolderList.length > 0 && selectedFolderList.every(f => f.meta?.archived),
    [selectedFolderList],
  )

  // Bulk Edit Tags modal. Mirrors StreamsPage exactly — add/remove mode
  // toggle, picks stream types + games (with the "remove" mode only
  // listing tags actually present on the selection so the user can't
  // try to remove a tag none of them has). Inline new-tag creation
  // also picks a color via pickColorForNewTag.
  const [showBulkTag, setShowBulkTag] = useState(false)
  const handleBulkEditTags = useCallback(async (
    mode: 'add' | 'remove',
    editStreamTypes: string[],
    editGames: string[],
    onProgress: (done: number) => void,
  ): Promise<{ failed: number } | void> => {
    const removingTypes = new Set(editStreamTypes)
    const removingGames = new Set(editGames)
    let done = 0
    let failed = 0
    for (const f of selectedFolderList) {
      const existingTypes = normalizeStreamTypes(f.meta?.streamType)
      const existingGames = f.meta?.games ?? []
      const nextTypes = mode === 'add'
        ? Array.from(new Set([...existingTypes, ...editStreamTypes]))
        : existingTypes.filter(t => !removingTypes.has(t))
      const nextGames = mode === 'add'
        ? Array.from(new Set([...existingGames, ...editGames]))
        : existingGames.filter(g => !removingGames.has(g))
      // updateMeta writes via streams:updateMeta which does a partial
      // merge — passing the full new arrays for both keys overwrites
      // them in place without disturbing other meta fields. A single
      // bad write (locked meta file) must not abort the run — the old
      // uncaught rejection left the modal stuck on its progress bar
      // with close as a no-op.
      try {
        await updateMeta(f.relativePath, { streamType: nextTypes, games: nextGames })
      } catch {
        failed++
      }
      onProgress(++done)
    }
    if (failed > 0) return { failed }
    setShowBulkTag(false)
    setSelectedPaths(new Set())
  }, [selectedFolderList, updateMeta])
  // Inline-create a new stream type from the bulk modal — picks a color
  // via pickColorForNewTag and persists to electron-store via
  // setStreamTypeTags. Mirrors StreamsPage.
  const handleNewStreamType = useCallback((tag: string) => {
    setTagColors(prev => {
      const updated = { ...prev, [tag]: pickColorForNewTag(prev) }
      window.api.setStreamTypeTags(updated)
      return updated
    })
  }, [])

  // ── Save-as-template handlers ─────────────────────────────────────────
  // Each appends a new template to the appropriate list, persists via
  // electron-store, and returns the new id so the caller in SidebarDetail
  // can mark it as the active selection. Mirrors StreamsPage's
  // save*AsTemplate functions but takes the field value as an argument
  // (the sidebar holds the field state, not the page).
  const saveYtTitleTemplate = useCallback(async (name: string, value: string): Promise<string> => {
    const tpl = { id: crypto.randomUUID(), name, template: value }
    const next = [...ytTitleTemplates, tpl]
    setYtTitleTemplates(next)
    await window.api.setYTTitleTemplates(next)
    return tpl.id
  }, [ytTitleTemplates])
  const saveYtDescTemplate = useCallback(async (name: string, value: string): Promise<string> => {
    const tpl = { id: crypto.randomUUID(), name, description: value }
    const next = [...ytDescTemplates, tpl]
    setYtDescTemplates(next)
    await window.api.setYTDescriptionTemplates(next)
    return tpl.id
  }, [ytDescTemplates])
  // Upsert by name (case-insensitive). When a template with the same
  // name already exists, its tags are replaced and the existing id is
  // kept so any meta still bound to it picks up the new value.
  const saveYtTagsTemplate = useCallback(async (name: string, tags: string[]): Promise<string> => {
    const lower = name.toLowerCase()
    const existing = ytTagTemplates.find(t => t.name.toLowerCase() === lower)
    const tpl = existing
      ? { ...existing, name, tags }
      : { id: crypto.randomUUID(), name, tags }
    const next = existing
      ? ytTagTemplates.map(t => t.id === existing.id ? tpl : t)
      : [...ytTagTemplates, tpl]
    setYtTagTemplates(next)
    await window.api.setYTTagTemplates(next)
    return tpl.id
  }, [ytTagTemplates])
  // Twitch templates store only the compat subset so reapplying them
  // doesn't silently drop tags that wouldn't push anyway (Twitch's
  // alphanumeric ≤25-char rule).
  const saveTwitchTagsTemplate = useCallback(async (name: string, tags: string[]): Promise<string> => {
    const { compat } = toTwitchCompatibleTags(tags)
    const lower = name.toLowerCase()
    const existing = twitchTagTemplates.find(t => t.name.toLowerCase() === lower)
    const tpl = existing
      ? { ...existing, name, tags: compat }
      : { id: crypto.randomUUID(), name, tags: compat }
    const next = existing
      ? twitchTagTemplates.map(t => t.id === existing.id ? tpl : t)
      : [...twitchTagTemplates, tpl]
    setTwitchTagTemplates(next)
    await window.api.setTwitchTagTemplates(next)
    return tpl.id
  }, [twitchTagTemplates])

  // ── Templates & Manage Tags modals ────────────────────────────────────
  const [showTemplatesModal, setShowTemplatesModal] = useState(false)
  const [showManageTags, setShowManageTags] = useState(false)
  // Wrappers around the page-level setters so the ManageTagsModal can
  // mutate the maps and persist them in one go. Identical to the
  // saveTagColors/saveTagTextures helpers on StreamsPage.
  const saveTagColors = useCallback((updated: Record<string, string>) => {
    setTagColors(updated)
    window.api.setStreamTypeTags(updated)
  }, [])
  const saveTagTextures = useCallback((updated: Record<string, string>) => {
    setTagTextures(updated)
    window.api.setStreamTypeTextures(updated)
  }, [])

  // Viable options — chips that would still produce ≥1 result if added on
  // top of the current filter set. The old page greys-out non-viable chips
  // in the dropdown so users don't pick filter combinations that yield zero.
  const viableTypeOptions = useMemo(() => {
    return new Set(
      allStreamTypes.filter(t => {
        if (filterTypes.has(t)) return true
        const candidate = new Set([...filterTypes, t])
        return folders.some(f => {
          if (f.isMissing) return false
          if (!Array.from(candidate).every(c => normalizeStreamTypes(f.meta?.streamType).includes(c))) return false
          if (filterGames.size > 0) {
            const fGames = f.meta?.games?.length ? f.meta.games : f.detectedGames
            if (!Array.from(filterGames).every(g => fGames.includes(g))) return false
          }
          return true
        })
      })
    )
  }, [allStreamTypes, filterTypes, filterGames, folders])
  const viableGameOptions = useMemo(() => {
    return new Set(
      allGames.filter(g => {
        if (filterGames.has(g)) return true
        const candidate = new Set([...filterGames, g])
        return folders.some(f => {
          if (f.isMissing) return false
          if (filterTypes.size > 0 && !Array.from(filterTypes).every(t => normalizeStreamTypes(f.meta?.streamType).includes(t))) return false
          const fGames = f.meta?.games?.length ? f.meta.games : f.detectedGames
          return Array.from(candidate).every(c => fGames.includes(c))
        })
      })
    )
  }, [allGames, filterGames, filterTypes, folders])
  const searchedGameOptions = useMemo(() => {
    const q = gameFilterSearch.trim().toLowerCase()
    if (!q) return allGames
    return allGames.filter(g => g.toLowerCase().includes(q))
  }, [allGames, gameFilterSearch])

  // Series-episode navigation. Mirrors MetaModal's prev/next-in-series
  // logic: same game (case-insensitive), same season ('1' default), sorted
  // ascending by episode number so "prev" = lower episode, "next" = higher.
  // The display-side sibling lookup (e.g. SeriesEpisodesTooltip) uses
  // reverse-chronological order, but navigation uses episode order so the
  // semantics of prev/next match user expectation.
  // Episode neighbors + full sibling list for the selected stream. The
  // logic lives in lib/seriesNav so the player's Selected Stream block
  // computes the same thing (PLR-27).
  const seriesNav = useMemo(() => seriesNavFor(selectedFolder, folders), [folders, selectedFolder])
  // Stream neighbors for the sidebar header's prev/next stream buttons:
  // the visible list in its on-screen order, exactly what Ctrl+Up/Down
  // does below, so the button and its shortcut chip always agree. Down
  // the list is "previous" (older under the default newest-first sort).
  const streamNav = useMemo(() => {
    const empty = { prev: null as StreamFolder | null, next: null as StreamFolder | null }
    if (!selectedStreamKey) return empty
    const idx = visibleFolders.findIndex(f => f.relativePath === selectedStreamKey)
    if (idx === -1) return empty
    return {
      prev: idx < visibleFolders.length - 1 ? visibleFolders[idx + 1] : null,
      next: idx > 0 ? visibleFolders[idx - 1] : null,
    }
  }, [visibleFolders, selectedStreamKey])

  // ── Streams-page keyboard shortcuts ────────────────────────────────────────
  // Active only while the streams page is visible and no modal is open. Esc is
  // special-cased so it still clears the focused search box; everything else
  // stands down while the user is typing in a field.
  useEffect(() => {
    if (!isVisible) return
    const onKey = (e: KeyboardEvent) => {
      if (isAnyModalOpen()) return
      const mod = e.ctrlKey || e.metaKey

      // Esc — works even with the search box focused (to clear it).
      if (e.key === 'Escape' && !mod) {
        if (document.activeElement === searchInputRef.current) {
          if (searchQuery) setSearchQuery('')
          searchInputRef.current?.blur()
          return
        }
        if (isTypingTarget(e.target)) return
        if (selectMode) { toggleSelectMode(); return }
        if (selectedStreamKey) { setSelectedStreamKey(null); return }
        return
      }

      // Everything below stands down while typing in a field.
      if (isTypingTarget(e.target)) return

      // / → focus the search box
      if (!mod && e.key === '/') { e.preventDefault(); searchInputRef.current?.focus(); searchInputRef.current?.select(); return }

      if (!mod) return
      const k = e.key.toLowerCase()

      // Ctrl+Shift+A → toggle multi-select. When the detail sidebar's files grid
      // is mounted it drives that grid's select mode instead of the stream rows.
      if (e.shiftKey && k === 'a') {
        e.preventDefault()
        if (filesGridRef.current) filesGridRef.current.toggleSelectMode()
        else toggleSelectMode()
        return
      }
      // Ctrl+A → select all / clear. The files grid takes priority when it's in
      // select mode; otherwise the stream rows (when in row select mode).
      if (!e.shiftKey && k === 'a') {
        const grid = filesGridRef.current
        if (grid && grid.isSelectMode()) { e.preventDefault(); grid.selectAllOrClear(); return }
        if (!selectMode) return
        e.preventDefault()
        if (selectableVisible.length > 0 && selectedFolderList.length === selectableVisible.length) clearSelection()
        else selectAllVisible()
        return
      }
      // Ctrl+N → new stream
      if (!e.shiftKey && k === 'n') { e.preventDefault(); setNewStreamOpen(true); return }
      // Ctrl+Shift+N → new episode for the open stream
      if (e.shiftKey && k === 'n') {
        if (selectedStreamKey) { e.preventDefault(); setNewEpisodeSourceKey(selectedStreamKey) }
        return
      }
      // Ctrl+Shift+T → open the thumbnail editor for the open stream
      if (e.shiftKey && k === 't') {
        const f = folders.find(ff => ff.relativePath === selectedStreamKey)
        if (f) { e.preventDefault(); handleOpenThumbnails(f) }
        return
      }
      // Ctrl+↑/↓ → navigate stream items. With nothing selected (or the
      // selection filtered out of view), both arrows select the first item and
      // open the detail sidebar.
      if (!e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        if (visibleFolders.length === 0) return
        e.preventDefault()
        const idx = selectedStreamKey ? visibleFolders.findIndex(f => f.relativePath === selectedStreamKey) : -1
        if (idx === -1) { setSelectedStreamKey(visibleFolders[0].relativePath); return }
        const next = e.key === 'ArrowDown' ? Math.min(visibleFolders.length - 1, idx + 1) : Math.max(0, idx - 1)
        if (next !== idx) setSelectedStreamKey(visibleFolders[next].relativePath)
        return
      }
      // Ctrl+Shift+↑/↓ → navigate episodes within the series, in the list's
      // visual (sort-order) direction so up/down matches what's on screen
      // rather than episode-number order. Hops over non-sibling rows.
      if (e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        if (!selectedStreamKey) return
        const sibKeys = new Set(seriesNav.siblings.map(s => s.relativePath))
        const visibleSiblings = visibleFolders.filter(f => sibKeys.has(f.relativePath))
        const idx = visibleSiblings.findIndex(f => f.relativePath === selectedStreamKey)
        if (idx === -1) return
        const nextIdx = e.key === 'ArrowDown' ? idx + 1 : idx - 1
        if (nextIdx < 0 || nextIdx >= visibleSiblings.length) return
        e.preventDefault()
        setSelectedStreamKey(visibleSiblings[nextIdx].relativePath)
        return
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVisible, searchQuery, selectMode, selectedPaths, visibleFolders, selectedStreamKey, folders, seriesNav, toggleSelectMode, selectAllVisible, clearSelection, handleOpenThumbnails])

  // Width of the visible-when-selected portion of the list (the area
  // NOT covered by the sidebar overlay). Equals the sum of the always-
  // visible columns: thumbnail (user-resizable) + video count (44px) +
  // date (220px). The sidebar's left edge is anchored exactly to this
  // value so the date column's right edge aligns flush with the
  // overlay — keeps the selected-row indicator (border-r on the date
  // <td>) flush with the sidebar and prevents narrower columns past
  // date (Type, etc.) from peeking out between the two.
  //
  // The vertical scrollbar reservation that used to be added here
  // (`+ 8`) is no longer needed: in the overlay layout the list keeps
  // its full width and the scrollbar lives way to the right of the
  // sidebar's left edge, hidden under the overlay.
  const rowWidth = thumbWidth + 44 + 220;

  // Animation config — respects the user's "Disable animations" setting
  // (or OS prefers-reduced-motion) AND the dev-only "Slow animations (5x)"
  // multiplier. Shared by every CSS transition on this page (sidebar
  // slide, list resize, header reflow, detail fade), the fade-out
  // timer below, and the row autoscroll behavior. Tailwind's static
  // `duration-200` classes are dropped from those elements so the
  // dynamic value wins.
  const anim = useAnimationConfig()
  const animDurationMs = anim.duration(200)
  animDurationMsRef.current = animDurationMs
  // Slight buffer past the slide so the renderedFolder clear lands AFTER
  // the opacity transition completes — protects against tearing down
  // content while it's still fading in slow-anim mode.
  const fadeOutHoldMs = anim.duration(230)

  // ─── Sidebar overlay layout ─────────────────────────────────────────
  // The streams list + sidebar are absolutely positioned siblings inside
  // a `relative overflow-hidden` container, rather than a CSS grid with
  // animated column tracks. The reason: when a row is selected, the
  // user wants the list to NOT visually resize — instead the sidebar
  // grows leftward and slides on top of the list's right portion. This
  // keeps container queries on the list constant across the open/close
  // animation, so the "hidden at narrow widths" columns don't pop
  // in/out the moment the animation starts. They're physically rendered
  // (and react normally to window resize via container queries) — they
  // just happen to be covered by the sidebar overlay when one is open.
  //
  // Widths are computed from a CSS variable that tracks the outer
  // container's measured width, so the selected sidebar can exactly
  // fill from `rowWidth` to the right edge regardless of the page's
  // actual horizontal space.
  //
  // - `normalSidebarWidth`: the sidebar's settled width when nothing is
  //   selected (288 expanded, 40 collapsed rail). Depends on the user
  //   pref ONLY — not on selection — so the list never reflows when
  //   the user opens or closes a stream.
  // - `selectedSidebarWidth`: the sidebar's settled width when something
  //   IS selected (fills from rowWidth to the right edge of the page).
  // - `listWidth`: the constant width of the list area, computed from
  //   the pref. Only changes when the user toggles the collapse rail.
  // - `currentSidebarWidth`: what's animating — `selectedSidebarWidth`
  //   when a stream is selected, `normalSidebarWidth` otherwise.
  // ResizeObserver pushes the measured container width into a CSS
  // variable (`--sm-container-width`) on the outer element rather than
  // React state. This was previously a `setState` which caused a full
  // StreamsPage re-render every time the observer fired — and the
  // observer fires repeatedly during any width-changing animation
  // (collapse/expand the app's nav rail, drag the window edge, etc.),
  // which would hitch the nav animation as ~10 re-renders piled up over
  // its 200ms duration. With a CSS variable the browser handles the
  // width recompute natively, no React reconciliation involved.
  const containerObsRef = useRef<ResizeObserver | null>(null)
  const writeContainerWidth = (el: HTMLElement) => {
    el.style.setProperty('--sm-container-width', `${el.offsetWidth}px`)
  }
  const containerRef = useCallback((el: HTMLDivElement | null) => {
    if (containerObsRef.current) {
      containerObsRef.current.disconnect()
      containerObsRef.current = null
    }
    if (!el) return
    writeContainerWidth(el)
    const obs = new ResizeObserver(() => { writeContainerWidth(el) })
    obs.observe(el)
    containerObsRef.current = obs
  }, [])

  const normalSidebarWidth = sidebarCollapsedPref ? 40 : 288
  // Structural widths use CSS calc() — they're correct on first paint
  // without depending on the JS-measured containerWidth. Transitions
  // between `calc(100% - Npx)` and `${M}px` interpolate (both are
  // <length-percentage>), so the open/close/collapse animations work.
  const listWidthCss = `calc(100% - ${normalSidebarWidth}px)`
  const currentSidebarWidthCss = selectedStreamKey
    ? `calc(100% - ${rowWidth}px)`
    : `${normalSidebarWidth}px`
  // The detail layer's width MUST equal the OUTER container's
  // `100% - rowWidth`, but the layer lives inside the aside where CSS
  // `100%` would refer to the aside (which animates open/closed). So
  // we pull the outer width in via the CSS variable set above. Falls
  // back to 0px (Math.max(0, …) equivalent — `0px - Npx` clamps to 0
  // for `width` per CSS spec) for the first frame before the observer
  // has measured. That's fine since the detail layer is opacity:0 and
  // pointer-events:none until a selection happens.
  const selectedSidebarWidthCss = `calc(var(--sm-container-width, 0px) - ${rowWidth}px)`

  // Keep the most-recently-selected folder mounted in the sidebar through
  // the close fade-out. Without this, the SidebarDetail would unmount the
  // instant the user clicks X and there'd be nothing left to fade. The
  // fade timer is the source of truth for "now safe to drop the content";
  // matches the 200ms opacity transition with a small buffer.
  const [renderedFolder, setRenderedFolder] = useState<StreamFolder | null>(selectedFolder)
  const fadeTimerRef = useRef<number | null>(null)
  useEffect(() => {
    if (selectedFolder) {
      setRenderedFolder(selectedFolder)
      if (fadeTimerRef.current !== null) {
        clearTimeout(fadeTimerRef.current)
        fadeTimerRef.current = null
      }
      return
    }
    if (renderedFolder === null) return
    if (fadeTimerRef.current !== null) clearTimeout(fadeTimerRef.current)
    fadeTimerRef.current = window.setTimeout(() => {
      setRenderedFolder(null)
      fadeTimerRef.current = null
    }, fadeOutHoldMs)
    return () => {
      if (fadeTimerRef.current !== null) {
        clearTimeout(fadeTimerRef.current)
        fadeTimerRef.current = null
      }
    }
    // selectedFolder is the trigger; renderedFolder is intentionally read
    // not depended on so the timer only restarts when the SELECTION
    // changes, not when we clear renderedFolder ourselves. fadeOutHoldMs
    // is read live via closure capture each render — including it here
    // would reset the timer when slow-anim toggles mid-close, which is
    // never the intent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFolder])

  // Detail layer fade-in is handled entirely in CSS via `@starting-style`
  // (see `.opacity-mount-from-0` in index.css). The element mounts with
  // its starting style at opacity 0; Chromium then applies the regular
  // `opacity: 1` from the inline style and the existing
  // `transition-opacity` plays the 0→1 fade. Doing this in CSS instead
  // of React state means no re-render fires mid-slide, so the heavy
  // SidebarDetail subtree never reconciles during the animation —
  // killing the halfway hitch the state-based approach produced. Close
  // direction is just an opacity change driven by inline style, which
  // CSS transitions handle as before.

  if (!streamsDir) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4 text-gray-400">
        <p className="text-sm">No streams directory configured. Set one in Settings to get started.</p>
      </div>
    )
  }

  return (
    <div
      ref={containerRef}
      className="relative h-full overflow-hidden"
    >
      {/* Main area: stream list.
          Absolutely positioned at the left, width is `containerWidth -
          normalSidebarWidth`. Does NOT depend on whether anything is
          selected, so the list never visually resizes when the sidebar
          opens/closes — the sidebar simply slides over it. The width
          transition is for the collapse-rail toggle (no-selection
          case only). */}
      <div
        className="@container absolute top-0 left-0 bottom-0 flex flex-col overflow-hidden border-r border-white/5 transition-[width] ease-linear"
        style={{ width: listWidthCss, transitionDuration: `${animDurationMs}ms` }}
      >
        {/* Page header — when a stream is selected the sidebar overlays
            the right portion of the list, so the header shrinks to the
            visible width (`rowWidth`) instead of letting its controls
            hide under the overlay. Width transitions in lockstep with
            the sidebar animation so the search/sort/buttons reflow as
            the overlay slides in.

            Header buttons collapse to icon-only via `labelCollapsed`
            keyed on `selectedStreamKey`. The button's label transition
            fires at t=0 of the selection, matching the slide. Their
            container-query fallback (`@2xl:` on the OUTER list area)
            handles the window-resize case when nothing is selected,
            so the labels still hide naturally on narrow windows.
            (Putting @container on the header itself caused the labels
            to switch mid-slide once the header's animating width
            crossed the breakpoint — visibly late vs. the slide.) */}
        <div
          className="px-6 py-4 border-b border-white/5 shrink-0 flex flex-col gap-3 transition-[width] ease-linear"
          style={{
            width: selectedStreamKey ? `${rowWidth}px` : '100%',
            transitionDuration: `${animDurationMs}ms`,
          }}
        >
          {ytQuota.exceeded && ytQuota.resetsAt && (() => {
            // Format the reset moment in the user's local timezone — a
            // friendly "9:00 AM tomorrow" beats raw ISO. The Date
            // constructor handles ISO → local conversion automatically;
            // `Intl.DateTimeFormat` gives consistent formatting across
            // locales without dragging in a date library.
            const resetDate = new Date(ytQuota.resetsAt)
            const now = new Date()
            const sameDay = resetDate.toDateString() === now.toDateString()
            const timeStr = resetDate.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
            const dayStr = sameDay ? 'today' : 'tomorrow'
            return (
              <div className="flex items-start gap-2 text-[11px] bg-amber-500/10 border border-amber-500/30 text-amber-200 rounded-md px-3 py-2">
                <AlertTriangle size={13} className="shrink-0 mt-0.5" />
                <div className="flex-1">
                  <div className="font-medium">YouTube API quota exceeded</div>
                  <div className="text-amber-200/80 mt-0.5">
                    SM can't communicate with YouTube right now. Push, pull, and broadcast refresh are paused. Quota refreshes at <span className="font-medium">{timeStr} {dayStr}</span> (midnight Pacific Time).
                  </div>
                </div>
              </div>
            )
          })()}
          {netProblem && (
            <div className="flex items-start gap-2 text-[11px] bg-amber-500/10 border border-amber-500/30 text-amber-200 rounded-md px-3 py-2">
              {netProblem === 'offline'
                ? <WifiOff size={13} className="shrink-0 mt-0.5" />
                : <CloudOff size={13} className="shrink-0 mt-0.5" />}
              <div className="flex-1">
                <div className="font-medium">{netProblem === 'offline' ? 'No internet connection' : 'YouTube is not responding'}</div>
                <div className="text-amber-200/80 mt-0.5">
                  {netProblem === 'offline'
                    ? 'YouTube and Twitch data can’t load or update until the connection is restored, so pushes are paused. Local editing is unaffected. SM keeps checking and recovers on its own.'
                    : 'Your internet connection looks fine, so this is likely a YouTube hiccup. YouTube pushes and syncing will fail until it recovers; Twitch is unaffected. SM keeps checking and recovers on its own.'}
                </div>
              </div>
            </div>
          )}
          {!metaHealth.ok && (
            <div className="flex items-start gap-2 text-[11px] bg-red-500/10 border border-red-500/30 text-red-300 rounded-md px-3 py-2">
              <AlertTriangle size={13} className="shrink-0 mt-0.5" />
              <div className="flex-1">
                <div className="font-medium">
                  {metaHealth.kind === 'corrupt' ? 'Stream metadata file is damaged' : "Stream metadata can't be read right now"}
                </div>
                <div className="text-red-300/80 mt-0.5">
                  {metaHealth.kind === 'corrupt'
                    ? 'The metadata file (_meta.json) is not valid JSON and no usable backup was found. Metadata edits are paused so nothing gets overwritten. A copy of the damaged file was preserved in the streams folder as _meta.corrupt-*.json.'
                    : 'The metadata file (_meta.json) appears to be locked by another program (usually a sync client). Metadata edits are paused so nothing gets overwritten. This clears automatically once the file is readable again.'}
                </div>
              </div>
            </div>
          )}
          {metaHealth.ok && metaHealth.note && (
            <div className="flex items-start gap-2 text-[11px] bg-amber-500/10 border border-amber-500/30 text-amber-200 rounded-md px-3 py-2">
              <AlertTriangle size={13} className="shrink-0 mt-0.5" />
              <div className="flex-1">
                <div className="font-medium">Metadata restored from a backup</div>
                <div className="text-amber-200/80 mt-0.5">
                  The metadata file (_meta.json) was damaged, so SM restored the most recent backup{metaHealth.note.at ? ` (taken ${new Date(metaHealth.note.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })})` : ''}. Changes made after that backup may be missing. The damaged file was preserved in the streams folder as _meta.corrupt-*.json.
                </div>
              </div>
              <Tooltip content="Dismiss">
                <button
                  type="button"
                  onClick={() => { setMetaHealth({ ok: true }); void window.api.dismissMetaNote() }}
                  className="shrink-0 p-0.5 rounded text-amber-300/80 hover:text-amber-200 hover:bg-amber-500/15 transition-colors"
                >
                  <X size={13} />
                </button>
              </Tooltip>
            </div>
          )}
          {/* Stays until the library is converted (APP-54). */}
          {isDumpMode && onConvertDump && <DumpRetirementStrip onConvert={onConvertDump} />}
          <div className="flex items-center justify-between gap-3">
            <div>
              <h1 className="text-lg font-semibold flex items-center gap-2">
                Streams
                <Tooltip content={ytConnected
                  ? (ytQuota.exceeded
                    ? 'Reload streams from disk (YouTube refresh skipped — quota exceeded)'
                    : 'Reload streams from disk + refresh YouTube broadcasts, video status, and view counts')
                  : 'Reload streams from disk'}>
                  <button
                    type="button"
                    onClick={async () => {
                      // Local refresh always. YouTube bulk-refresh only
                      // when connected AND quota isn't blown — the
                      // request would just 403 and waste a slot in the
                      // (also exceeded) per-IP budget on top of the
                      // already-exceeded user quota.
                      await loadFolders()
                      if (ytConnected && !ytQuota.exceeded) {
                        // Re-run the per-video status fetch too (privacy,
                        // processing, and the STR-3 statistics): the
                        // token re-arms that effect the same way network
                        // recovery does. One quota unit per 50 videos.
                        setNetRetryToken(t => t + 1)
                        try {
                          const fresh = await window.api.youtubeGetBroadcasts()
                          setYtBroadcasts(fresh)
                        } catch { /* non-fatal — the per-stream auto-refresh and next launch will catch up */ }
                      }
                    }}
                    disabled={loading}
                    className="p-1 rounded text-gray-400 hover:text-gray-300 hover:bg-white/5 transition-colors disabled:opacity-50"
                  >
                    <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                  </button>
                </Tooltip>
              </h1>
              {/* A div, not a p: the library-size tooltip's trigger and
                  content are block elements, which a p may not contain. */}
              <div className="text-xs text-gray-400 mt-0.5">
                {loading
                  ? 'Loading…'
                  : selectMode
                    // Count what bulk actions will actually touch — the raw
                    // set can hold rows hidden by filters or gone missing.
                    ? `${selectedFolderList.length} selected`
                    : searchQuery
                      ? `${visibleFolders.length} of ${folders.length} match`
                      : (
                        <>
                          {folders.length} item{folders.length === 1 ? '' : 's'}
                          {/* Spinner only for the first calculation after
                              launch; later recomputes (offload, pin, add,
                              delete) swap the numbers in place. */}
                          {librarySize
                            ? librarySize.total.count > 0 && <> · <LibrarySizeStat size={librarySize} /></>
                            : folders.length > 0 && (
                              <> · <Tooltip content="Calculating the library size" side="bottom" triggerClassName="inline-flex align-[-1px]"><Loader2 size={11} className="animate-spin text-gray-500" /></Tooltip></>
                            )}
                        </>
                      )}
              </div>
            </div>
            {selectMode ? (
              // Bulk-action toolbar — replaces the New Stream button while in
              // select mode. Bulk actions first, then a divider-grouped
              // selection-management pair, then exit:
              // Edit Tags / Convert / Offload / Pin Local / Archive | Select All / Clear | Stop.
              <div className="flex items-center justify-end gap-1 flex-wrap">
                <Tooltip content="Add or remove stream-type / topic tags across the selection" side="bottom">
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Tags size={14} />}
                    onClick={() => setShowBulkTag(true)}
                    disabled={selectedPaths.size === 0}
                    collapsibleLabel="@2xl:grid-cols-[1fr] @2xl:ms-0"
                    labelCollapsed={selectedStreamKey ? true : undefined}
                  >
                    Edit Tags
                  </Button>
                </Tooltip>
                <Tooltip content="Send every video from the selected streams to the converter" side="bottom">
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Zap size={14} />}
                    onClick={clickBulkSendToConverter}
                    disabled={selectedPaths.size === 0}
                    collapsibleLabel="@2xl:grid-cols-[1fr] @2xl:ms-0"
                    labelCollapsed={selectedStreamKey ? true : undefined}
                  >
                    Convert
                  </Button>
                </Tooltip>
                {cloudSyncActive && (
                  <>
                    <Tooltip content={selectionContainsArchiving ? 'One or more selected streams are being archived' : 'Offload selected streams to cloud'} side="bottom">
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={<Cloud size={14} />}
                        onClick={clickBulkOffload}
                        disabled={selectedPaths.size === 0 || selectionContainsArchiving}
                        collapsibleLabel="@2xl:grid-cols-[1fr] @2xl:ms-0"
                    labelCollapsed={selectedStreamKey ? true : undefined}
                      >
                        Offload
                      </Button>
                    </Tooltip>
                    <Tooltip content={selectionContainsArchiving ? 'One or more selected streams are being archived' : 'Pin selected streams local'} side="bottom">
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={<CloudDownload size={14} />}
                        onClick={clickBulkPinLocal}
                        disabled={selectedPaths.size === 0 || selectionContainsArchiving}
                        collapsibleLabel="@2xl:grid-cols-[1fr] @2xl:ms-0"
                    labelCollapsed={selectedStreamKey ? true : undefined}
                      >
                        Pin Local
                      </Button>
                    </Tooltip>
                  </>
                )}
                <Tooltip
                  content={
                    selectionContainsArchiving ? 'One or more selected streams are already being archived'
                      : selectionAllArchived ? 'All selected streams are already archived'
                      : 'Archive selected streams'
                  }
                  side="bottom"
                >
                  <Button
                    variant="primary"
                    size="sm"
                    icon={<Archive size={14} />}
                    onClick={clickBulkArchive}
                    disabled={selectedPaths.size === 0 || selectionContainsArchiving || selectionAllArchived}
                    collapsibleLabel="@2xl:grid-cols-[1fr] @2xl:ms-0"
                    labelCollapsed={selectedStreamKey ? true : undefined}
                  >
                    Archive
                  </Button>
                </Tooltip>
                {/* Selection-management + exit, grouped in a non-wrapping
                    container so all three wrap to a second row together (still
                    divider-delimited) once the toolbar runs out of width — the
                    bulk actions stay on the first row until labels collapse. */}
                <div className="flex items-center gap-1">
                  <div className="w-px h-5 bg-white/10 mx-1 self-center" />
                  <Tooltip content="Select all visible streams" side="bottom" shortcut={allVisibleSelected ? undefined : 'Ctrl+A'}>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<CheckCheck size={14} />}
                      onClick={selectAllVisible}
                      disabled={selectedPaths.size === visibleFolders.length}
                      collapsibleLabel="@2xl:grid-cols-[1fr] @2xl:ms-0"
                      labelCollapsed={selectedStreamKey ? true : undefined}
                    >
                      Select All
                    </Button>
                  </Tooltip>
                  <Tooltip content="Clear current selection" side="bottom" shortcut={allVisibleSelected ? 'Ctrl+A' : undefined}>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<Square size={14} />}
                      onClick={clearSelection}
                      disabled={selectedPaths.size === 0}
                      collapsibleLabel="@2xl:grid-cols-[1fr] @2xl:ms-0"
                      labelCollapsed={selectedStreamKey ? true : undefined}
                    >
                      Clear
                    </Button>
                  </Tooltip>
                  <div className="w-px h-5 bg-white/10 mx-1 self-center" />
                  <Tooltip content="Exit selection mode" side="bottom" shortcut="Ctrl+Shift+A">
                    <Button variant="ghost" size="sm" icon={<X size={14} />} onClick={toggleSelectMode} collapsibleLabel="@2xl:grid-cols-[1fr] @2xl:ms-0"
                      labelCollapsed={selectedStreamKey ? true : undefined}>
                      Stop
                    </Button>
                  </Tooltip>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-1">
                <Tooltip content="Manage title, description, and tag templates" side="bottom">
                  <Button variant="ghost" size="sm" icon={<SquareDashedText size={14} />} onClick={() => setShowTemplatesModal(true)} collapsibleLabel="@2xl:grid-cols-[1fr] @2xl:ms-0"
                    labelCollapsed={selectedStreamKey ? true : undefined}>
                    Templates
                  </Button>
                </Tooltip>
                <Tooltip content="Manage stream type tags" side="bottom">
                  <Button variant="ghost" size="sm" icon={<Tags size={14} />} onClick={() => setShowManageTags(true)} collapsibleLabel="@2xl:grid-cols-[1fr] @2xl:ms-0"
                    labelCollapsed={selectedStreamKey ? true : undefined}>
                    Manage Tags
                  </Button>
                </Tooltip>
                <Tooltip content="Select multiple streams for bulk actions" side="bottom" shortcut="Ctrl+Shift+A">
                  <Button variant="ghost" size="sm" icon={<ListChecks size={14} />} onClick={toggleSelectMode} collapsibleLabel="@2xl:grid-cols-[1fr] @2xl:ms-0"
                    labelCollapsed={selectedStreamKey ? true : undefined}>
                    Select
                  </Button>
                </Tooltip>
                <Tooltip content="Create a new stream" side="bottom" shortcut="Ctrl+N">
                  <Button variant="primary" size="sm" icon={<Plus size={14} />} onClick={() => setNewStreamOpen(true)} collapsibleLabel="@2xl:grid-cols-[1fr] @2xl:ms-0"
                      labelCollapsed={selectedStreamKey ? true : undefined}>
                    New stream
                  </Button>
                </Tooltip>
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Tooltip
              side="bottom"
              open={(searchHovered || searchFocused) && searchQuery === ''}
              maxWidth="max-w-sm"
              triggerClassName="flex-1"
              content={
                <div className="flex flex-col gap-1">
                  <span className="text-gray-200 font-medium">Search titles, topics, types, dates, and notes</span>
                  <span className="text-gray-300">Comma: every term must match. Semicolon: any group matches.</span>
                  <div className="flex flex-col gap-0.5 text-gray-400">
                    <span><span className="font-mono text-gray-300">topic1, topic2</span> — both must match</span>
                    <span><span className="font-mono text-gray-300">topic1; topic2</span> — either one matches</span>
                    <span><span className="font-mono text-gray-300">topic1, type1; topic2, type2</span> — combine both</span>
                  </div>
                </div>
              }
            >
              <div
                className="relative"
                onMouseEnter={() => setSearchHovered(true)}
                onMouseLeave={() => setSearchHovered(false)}
              >
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setSearchFocused(false)}
                  placeholder="Search title, topics, notes…  /"
                  className="w-full bg-navy-900 border border-white/10 text-gray-200 text-xs rounded-lg pl-3 pr-8 py-1.5 focus:outline-none focus:ring-2 focus:ring-accent-500/40"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-gray-500 hover:text-gray-300 hover:bg-white/5"
                    aria-label="Clear search"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            </Tooltip>
            <Tooltip content="Sort">
            <select
              value={sortMode}
              onChange={e => setSortMode(e.target.value as typeof sortMode)}
              className="select-themed bg-navy-900 border border-white/10 text-gray-200 text-xs rounded-lg pl-2 pr-7 py-1.5 focus:outline-none focus:ring-2 focus:ring-accent-500/40"
            >
              <option value="date-desc">Newest first</option>
              <option value="date-asc">Oldest first</option>
              <option value="title-asc">Title A–Z</option>
            </select>
            </Tooltip>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto" ref={listScrollRef}>
          {loading && folders.length === 0 ? (
            <div className="flex items-center justify-center h-32 text-gray-400 text-sm gap-2">
              <Loader2 size={14} className="animate-spin" /> Loading…
            </div>
          ) : visibleFolders.length === 0 ? (
            searchQuery || filterTypes.size > 0 || filterGames.size > 0 ? (
              <div className="flex items-center justify-center h-32 text-gray-400 text-sm">
                No streams match the current filters.
              </div>
            ) : !ytConnected && !twConnected ? (
              /* Fresh library, nothing connected — the highest-value next
                 step is the Integrations page. (Twitch-only users get the
                 plain empty state below: no accounts to connect, nothing
                 to import.) */
              <div className="flex flex-col items-center justify-center gap-3 py-16 px-6 text-center">
                <p className="text-sm font-semibold text-gray-200">Connect your accounts</p>
                <p className="text-xs text-gray-400 leading-relaxed max-w-md">
                  Connect YouTube and Twitch on the Integrations page to sync your stream details,
                  import your existing videos, and stream through the built-in relay.
                </p>
                <Button variant="primary" size="sm" onClick={() => onOpenIntegrations?.()}>
                  Open Integrations
                </Button>
              </div>
            ) : ytConnected && !importPromptDismissed && streamMode === 'folder-per-stream' ? (
              /* YouTube connected but the library is empty — importing the
                 channel is almost certainly what a new user wants. */
              <div className="flex flex-col items-center justify-center gap-3 py-16 px-6 text-center">
                <p className="text-sm font-semibold text-gray-200">Import videos from YouTube</p>
                <p className="text-xs text-gray-400 leading-relaxed max-w-md">
                  Bring your channel's videos in as stream items — details and thumbnails included.
                  You can also import any time from the YouTube section of the Integrations page.
                </p>
                <div className="flex items-center gap-2">
                  <Button variant="primary" size="sm" onClick={() => setEmptyImportOpen(true)}>
                    Import from YouTube
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => { setImportPromptDismissed(true); localStorage.setItem('importPromptDismissed', 'true') }}
                  >
                    Start fresh
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-center h-32 text-gray-400 text-sm">
                No stream items.
              </div>
            )
          ) : (
            <table className="w-full text-sm border-collapse table-fixed">
              <thead className="sticky top-0 bg-navy-800/80 backdrop-blur-sm z-10 border-b border-white/50">
                <tr className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
                  {selectMode && <th className="pl-3 py-2 w-[36px]" />}
                  <th className="p-0" style={{ width: thumbWidth }}>Thumbnail</th>
                  <th className="p-1 w-[44px]" />
                  <th className="text-left p-1 w-[220px]">Date</th>
                  {/* YouTube statistics column (STR-3); unlabeled like the
                      video-count column, the icons carry the meaning. */}
                  <th className="p-1 w-[52px]" />
                  {/* Extra columns stay rendered regardless of selection — the
                      sidebar overlay covers them visually but they remain in
                      layout so opening/closing the sidebar doesn't trigger a
                      column-pop or stretch the visible columns. Container
                      queries on the list area still control which ones show
                      based on the page's actual width (window resize). */}
                  <>
                      {/* @2xl (672px): the statistics column (STR-3) took
                          the room that let Type survive down to @xl. */}
                      <th className="text-left py-1 pl-3 pr-1 min-w-[120px] hidden @2xl:table-cell">
                        <div ref={typeFilterAnchorRef} className="relative flex items-center gap-1">
                          <span>Type</span>
                          <Tooltip content="Filter by type" side="bottom">
                            <button
                              onClick={openTypeFilter}
                              className={`p-0.5 rounded transition-colors ${filterTypes.size > 0 ? 'text-accent-400' : 'text-gray-400 hover:text-gray-300'}`}
                            >
                              <ListFilter size={12} />
                            </button>
                          </Tooltip>
                          {openFilter === 'type' && (
                            <>
                              <div className="fixed inset-0 z-20" onClick={() => setOpenFilter(null)} />
                              <div className="absolute top-full left-0 mt-1 z-30 bg-navy-700 border border-white/10 rounded-lg shadow-xl overflow-hidden min-w-[160px] overflow-y-auto" style={{ maxHeight: typeFilterMaxHeight }}>
                                {allStreamTypes.length === 0 ? (
                                  <p className="px-3 py-2 text-xs text-gray-400">No types tagged yet</p>
                                ) : (
                                  <>
                                    <button
                                      onClick={() => { setFilterTypes(new Set()); setOpenFilter(null) }}
                                      disabled={filterTypes.size === 0}
                                      className="flex items-center gap-2 w-full px-3 py-1.5 text-left text-xs border-b border-white/5 transition-colors disabled:opacity-30 disabled:cursor-default text-accent-400 hover:text-accent-300 hover:bg-white/5 disabled:hover:bg-transparent disabled:hover:text-accent-400"
                                    >
                                      <X size={11} className="shrink-0" />
                                      Clear filters
                                    </button>
                                    {allStreamTypes.map(t => {
                                      const color = getTagColor(tagColors[t])
                                      const viable = viableTypeOptions.has(t)
                                      return (
                                        <button
                                          key={t}
                                          onClick={() => viable && toggleTypeFilter(t)}
                                          className={`flex items-center gap-2 w-full px-3 py-1 text-left text-xs capitalize transition-colors ${
                                            !viable && !filterTypes.has(t)
                                              ? 'opacity-30 cursor-default'
                                              : filterTypes.has(t)
                                                ? `${color.text} hover:bg-white/5`
                                                : 'text-gray-300 hover:bg-white/5'
                                          }`}
                                        >
                                          <span
                                            className={`w-3.5 h-3.5 rounded border shrink-0 flex items-center justify-center ${filterTypes.has(t) ? `${color.highlight} border-transparent` : 'border-white/20'}`}
                                            style={filterTypes.has(t) ? getTagTextureStyle(tagTextures[t], tagColors[t]) : undefined}
                                          >
                                            {filterTypes.has(t) && <span className={`text-[9px] leading-none ${color.text}`}>✓</span>}
                                          </span>
                                          {t}
                                        </button>
                                      )
                                    })}
                                  </>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      </th>
                      <th className="text-left py-1 pl-3 pr-1 min-w-[120px] hidden @3xl:table-cell">
                        <div ref={gameFilterAnchorRef} className="relative flex items-center gap-1">
                          <span>Topics / Games</span>
                          <Tooltip content="Filter by topic or game" side="bottom">
                            <button
                              onClick={openGameFilter}
                              className={`p-0.5 rounded transition-colors ${filterGames.size > 0 ? 'text-blue-400' : 'text-gray-400 hover:text-gray-300'}`}
                            >
                              <ListFilter size={12} />
                            </button>
                          </Tooltip>
                          {openFilter === 'games' && (
                            <>
                              <div className="fixed inset-0 z-20" onClick={() => setOpenFilter(null)} />
                              <div className="absolute top-full left-0 mt-1 z-30 bg-navy-700 border border-white/10 rounded-lg shadow-xl overflow-hidden min-w-[160px] overflow-y-auto" style={{ maxHeight: gameFilterMaxHeight }}>
                                {allGames.length === 0 ? (
                                  <p className="px-3 py-2 text-xs text-gray-400">No games tagged yet</p>
                                ) : (
                                  <>
                                    <input
                                      autoFocus
                                      value={gameFilterSearch}
                                      onChange={e => setGameFilterSearch(e.target.value)}
                                      onKeyDown={e => { if (e.key === 'Escape') setOpenFilter(null) }}
                                      placeholder="Filter topics…"
                                      className="w-full bg-navy-900 border-b border-white/10 text-gray-200 text-xs px-3 py-2 focus:outline-none placeholder-gray-500 sticky top-0 font-normal"
                                    />
                                    <button
                                      onClick={() => { setFilterGames(new Set()); setOpenFilter(null) }}
                                      disabled={filterGames.size === 0}
                                      className="flex items-center gap-2 w-full px-3 py-1.5 text-left text-xs border-b border-white/5 transition-colors disabled:opacity-30 disabled:cursor-default text-blue-400 hover:text-blue-300 hover:bg-white/5 disabled:hover:bg-transparent disabled:hover:text-blue-400"
                                    >
                                      <X size={11} className="shrink-0" />
                                      Clear filters
                                    </button>
                                    {searchedGameOptions.length === 0 ? (
                                      <p className="px-3 py-2 text-xs text-gray-400 italic font-normal">No matches</p>
                                    ) : searchedGameOptions.map(g => {
                                      const viable = viableGameOptions.has(g)
                                      return (
                                        <button
                                          key={g}
                                          onClick={() => viable && toggleGameFilter(g)}
                                          className={`flex items-center gap-2 w-full px-3 py-1 text-left text-xs transition-colors font-normal ${
                                            !viable && !filterGames.has(g)
                                              ? 'opacity-30 cursor-default'
                                              : filterGames.has(g)
                                                ? 'text-blue-300 hover:bg-white/5'
                                                : 'text-gray-300 hover:bg-white/5'
                                          }`}
                                        >
                                          <span className={`w-3.5 h-3.5 rounded border shrink-0 flex items-center justify-center ${filterGames.has(g) ? 'bg-blue-500 border-blue-500' : 'border-white/20'}`}>
                                            {filterGames.has(g) && <span className="text-white text-[9px] leading-none">✓</span>}
                                          </span>
                                          {g}
                                        </button>
                                      )
                                    })}
                                  </>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      </th>
                      <th className="text-left p-1 min-w-[100px] hidden @5xl:table-cell">Notes</th>
                      {/* @xl: below ~576px of list width the hover actions
                          encroach on the date/title content, so the label and
                          the row buttons hide. The th/td BOXES must stay —
                          the table is width-locked to the full list pane (the
                          sidebar overlays it), so removing a cell makes auto
                          layout redistribute its width into the visible
                          columns and push content under the overlay. */}
                      <th className="text-right p-1 min-w-[160px]"><span className="hidden @xl:inline">Actions</span></th>
                    </>
                </tr>
              </thead>
              <tbody>
                {(() => {
                  const today = todayStr()
                  return visibleFolders.map((f, i) => {
                    const ytId = f.meta?.ytVideoId
                    const status = ytId ? effectiveYtVideoStatusMap[ytId] : undefined
                    const isLiveNow = !!(ytId && ytLiveMap[ytId])
                    // Show the "processing" spinner only once a stream could
                    // actually have a VOD cooking. Livestreams gate on the
                    // broadcast having ENDED (actualEndTime) — an upcoming
                    // broadcast's placeholder also reads 'uploaded', which
                    // put the spinner on today's stream before it started.
                    // Plain uploads keep the date guard (they process right
                    // after upload; there's no "not started yet" state).
                    const isProcessing = status?.uploadStatus === 'uploaded' && !isLiveNow
                      && (status?.isLivestream ? status?.hasEnded === true : f.date <= today)
                    const key = selectionKey(f)
                    return (
                      <StreamListItem
                        // relativePath, NOT folderPath and NOT selectionKey:
                        // dump-mode rows all share folderPath (the dump dir),
                        // and selectionKey derives from the PAGE's current
                        // mode — during the live dump→folder conversion the
                        // mode flips one render before the new scan lands, so
                        // a mode-dependent key re-collides on the stale rows
                        // for that frame. Duplicate keys corrupt React's
                        // child reconciliation in a way only a remount heals
                        // (rows visibly duplicated/omitted, reload-proof).
                        // relativePath is intrinsic to the row (date in dump
                        // scans, folder path in folder scans): unique in any
                        // scan, regardless of what mode the page thinks it's
                        // in.
                        key={f.relativePath}
                        folder={f}
                        folders={folders}
                        selected={f.relativePath === selectedStreamKey}
                        animDurationMs={animDurationMs}
                        compact={false}
                        selectMode={selectMode}
                        multiSelected={selectedPaths.has(key)}
                        index={i}
                        onToggleMultiSelect={toggleSelectedAt}
                        onModifierEnterSelect={enterSelectModeWith}
                        onDragStart={startDrag}
                        onDragEnter={updateDrag}
                        dragMovedRef={dragMoved}
                        cloudSyncActive={cloudSyncActive}
                        // Known plain videos (imported drafts / scheduled
                        // uploads) never read as upcoming streams, whatever
                        // their date says.
                        isPending={isPendingStream(f, today) && status?.isLivestream !== false}
                        isToday={f.date === today}
                        isNextUpcoming={f.folderPath === nextUpcomingFolderPath}
                        isLive={isLiveNow}
                        privacyStatus={status?.privacyStatus ?? null}
                        isLivestream={status?.isLivestream ?? null}
                        stats={status && !status.missing ? { views: status.viewCount, likes: status.likeCount, dislikes: status.dislikeCount } : null}
                        isTwitchSource={f.relativePath === twitchSourceKey}
                        leaving={leavingKeys.has(f.relativePath)}
                        onLeaveEnd={handleLeaveEnd}
                        isProcessing={isProcessing}
                        linkMissing={status?.missing === true}
                        onTagSelect={handleTagSelect}
                        sameDayIndex={sameDayIndexMap.get(f.folderPath)}
                        thumbsKey={thumbsKeyFor(f)}
                        thumbWidth={thumbWidth}
                        tagColors={tagColors}
                        tagTextures={tagTextures}
                        isSendingToPlayer={sendingPlayerPath === f.folderPath}
                        onClick={onRowClick}
                        onSendToPlayer={handleSendToPlayer}
                        onSendToConverter={handleSendToConverter}
                        onOpenThumbnails={handleOpenThumbnails}
                        onThumbResizeStart={startThumbResize}
                        onVideoFileClick={handleVideoFileClick}
                      />
                    )
                  })
                })()}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Sidebar overlay — absolutely positioned on the right, slides
          over the streams list as it grows. Composed of two layers:
            1. No-selection layer (always at `normalSidebarWidth`,
               opacity 1, anchored left). Shows the collapsed rail or
               the empty-state hint depending on the user's pref.
            2. Detail layer (at `selectedSidebarWidth`, opacity fades
               between 0 ↔ 1, anchored left, bg opaque so it covers
               layer 1 when visible). Rendered as long as
               `renderedFolder` is set, which lingers through the
               close fade-out so the user actually sees the detail
               content disappear instead of vanishing instantly.
          The aside itself only animates its `width` — content layers
          stay at their final widths so they don't reflow during the
          slide. */}
      <aside
        className="absolute top-0 right-0 bottom-0 z-30 overflow-hidden bg-navy-800 pe-2 transition-[width] ease-linear"
        style={{ width: currentSidebarWidthCss, transitionDuration: `${animDurationMs}ms` }}
      >
        {/* Always-on left border. Sits above the detail layer (which has
            no explicit z-index) so it stays visible when a stream is
            selected. When no selection, the edge toggle's own indicator
            (z-20) renders on top at the same position with the same
            color — visually identical — and replaces this with the
            accent hover state. */}
        <div className="pointer-events-none absolute inset-y-0 left-0 w-px bg-white/5 z-10" />

        {/* Edge toggle — only present when no stream is selected. The
            sidebar isn't collapsible while a stream is open (the user
            has to deselect first via the X). */}
        {!selectedStreamKey && (
          <Tooltip
            content={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            side="left"
            triggerClassName="group/edge absolute left-0 inset-y-0 w-2 z-20"
          >
            <button
              type="button"
              onClick={toggleSidebar}
              className="absolute inset-0 cursor-col-resize"
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            />
            <div className="pointer-events-none absolute inset-y-0 left-0 w-px bg-white/5 group-hover/edge:w-0.5 group-hover/edge:bg-accent-500 transition-all duration-150" />
          </Tooltip>
        )}

        {/* Layer 1: no-selection content. Anchored left, sized to the
            settled-small width. Stays at opacity 1 always — the detail
            layer above just covers it during the open animation. `isolate`
            keeps the out-of-sync panel's sticky `z-10` header contained to
            this layer so it can't paint above the detail layer (Layer 2). */}
        <div
          className="absolute top-0 left-0 bottom-0 isolate"
          style={{ width: normalSidebarWidth }}
        >
          {sidebarCollapsedPref ? (
            <Tooltip content="Expand sidebar" side="left" triggerClassName="block h-full w-full">
            <button
              type="button"
              onClick={toggleSidebar}
              className="flex flex-col items-center justify-start pt-4 gap-2 h-full w-full text-gray-400 hover:text-gray-200 hover:bg-white/5 transition-colors"
              aria-label="Expand sidebar"
            >
              <ChevronLeft size={16} />
              <span className="[writing-mode:vertical-rl] rotate-180 text-[10px] font-semibold uppercase tracking-wider text-gray-500 mt-2">Calendar</span>
            </button>
            </Tooltip>
          ) : (
            <div className="h-full flex flex-col">
              {/* Fixed-height calendar widget pinned to the top; the out-of-sync
                  panel below fills the remaining height and scrolls. */}
              <div className="h-[345px] shrink-0">
                <SidebarMonthCalendar
                  folders={folders}
                  onSelectStream={(f) => setSelectedStreamKey(f.relativePath)}
                />
              </div>
              {/* Twitch channel panel (STR-18) sits above the YouTube
                  out-of-sync panel: its height is steady, the list
                  below grows and shrinks with what is out of sync. */}
              {twConnected && (
                <div className="shrink-0">
                  <TwitchChannelPanel
                    channel={twitchChannel}
                    checkedAt={twitchCheckedAt}
                    loading={twitchChannelLoading}
                    error={twitchChannelError}
                    offline={netProblem === 'offline'}
                    sourceFolder={twitchSourceKey ? (folders.find(f => f.relativePath === twitchSourceKey) ?? null) : null}
                    folders={folders}
                    onRefresh={() => { void refreshTwitchChannel() }}
                    onOpenStream={(f) => setSelectedStreamKey(f.relativePath)}
                  />
                </div>
              )}
              {ytConnected && folders.some(f => f.meta?.ytVideoId) && (
                <div className="flex-1 min-h-0 overflow-y-auto">
                  <OutOfSyncPanel
                    items={outOfSyncItems}
                    folders={folders}
                    thumbsKey={anyStreamThumbsKey}
                    loading={outOfSyncLoading}
                    checkedAt={outOfSyncCheckedAt}
                    quotaExceeded={ytQuota.exceeded}
                    netProblem={netProblem}
                    error={outOfSyncError}
                    onRefresh={refreshOutOfSync}
                    onOpenStream={(f) => setSelectedStreamKey(f.relativePath)}
                    onResolve={handleBulkResolve}
                    onIgnore={handleIgnoreOutOfSync}
                    onUnignore={handleUnignoreOutOfSync}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Layer 2: detail content. Anchored left at the FINAL selected
            width so the content doesn't reflow as the sidebar grows —
            its right portion is simply clipped by the aside's
            `overflow-hidden` while the sidebar is mid-animation. Stays
            mounted (`renderedFolder`) through the close fade so the
            user sees the content fade out instead of pop. */}
        {renderedFolder && (
          <div
            className={`opacity-mount-from-0 absolute top-0 left-0 bottom-0 bg-navy-800 transition-opacity ease-linear ${selectedStreamKey ? '' : 'opacity-0'}`}
            style={{
              width: selectedSidebarWidthCss,
              // `opacity` is intentionally NOT set inline — inline styles
              // have higher specificity than the `@starting-style` rule
              // and would override its frame-0 opacity:0, killing the
              // fade-in. Opacity is class-driven: default (no class) = 1,
              // `opacity-0` for the close fade-out.
              pointerEvents: selectedStreamKey ? 'auto' : 'none',
              transitionDuration: `${animDurationMs}ms`,
            }}
          >
            <SidebarDetail
              folder={renderedFolder}
              folders={folders}
              prevEpisode={seriesNav.prev}
              nextEpisode={seriesNav.next}
              seriesEpisodes={seriesNav.siblings}
              onPickEpisode={(f) => setSelectedStreamKey(f.relativePath)}
              prevStream={streamNav.prev}
              nextStream={streamNav.next}
              onPickStream={(f) => setSelectedStreamKey(f.relativePath)}
              onClose={() => setSelectedStreamKey(null)}
              onUpdateMeta={partial => updateMeta(renderedFolder.relativePath, partial)}
              onUpdateMetaFor={updateMeta}
              cloudSyncActive={cloudSyncActive}
              allGames={allGames}
              allStreamTypes={allStreamTypes}
              tagColors={tagColors}
              tagTextures={tagTextures}
              onNewStreamType={handleNewStreamType}
              onReschedule={dir => {
                setRescheduleTargetKey(renderedFolder.relativePath)
                setRescheduleDateDirection(dir)
              }}
              onNewEpisode={() => setNewEpisodeSourceKey(renderedFolder.relativePath)}
              onOffload={() => handleOffload(renderedFolder)}
              onPinLocal={() => handlePinLocal(renderedFolder)}
              onArchive={() => handleArchive(renderedFolder)}
              isArchiving={isFolderArchiving(renderedFolder)}
              thumbsKey={thumbsKeyFor(renderedFolder)}
              onDeleteThumbnail={(filePath) => handleDeleteThumbnail(renderedFolder, filePath)}
              ytBroadcasts={ytBroadcasts}
              ytVods={ytVods}
              setYtVods={setYtVods}
              setYtBroadcasts={setYtBroadcasts}
              onLinkedVideoGone={markLinkedVideoGone}
              broadcastLinks={broadcastLinks}
              ytBroadcastsLoading={ytBroadcastsLoading}
              onLoadAllVods={ensureVods}
              ytVodList={ytVodList}
              defaultBroadcastTime={config.defaultBroadcastTime || '19:00'}
              claudeEnabled={claudeEnabled}
              onSendFileToPlayer={handleSendFileToPlayer}
              onSendFileToConverter={(path) => onSendToConverter([path], {
                folderPath: renderedFolder.folderPath,
                label: renderStreamTitle(renderedFolder, folders) || renderedFolder.folderName,
              })}
              onSendFilesToConverter={(paths) => onSendToConverter(paths, {
                folderPath: renderedFolder.folderPath,
                label: renderStreamTitle(renderedFolder, folders) || renderedFolder.folderName,
              })}
              onSendFilesToCombine={(paths) => onSendToCombine(paths, {
                folderPath: renderedFolder.folderPath,
                label: renderStreamTitle(renderedFolder, folders) || renderedFolder.folderName,
                date: renderedFolder.date,
              })}
              allowFileImport={streamMode === 'folder-per-stream'}
              filesGridRef={filesGridRef}
              onFilesDeleted={handleFilesDeleted}
              onOpenFolder={() => handleOpenFolder(renderedFolder)}
              onOpenThumbnails={(variantOrdinal) => handleOpenThumbnails(renderedFolder, variantOrdinal)}
              onDelete={() => setDeleteTargetKey(renderedFolder.relativePath)}
              deleteBlockReason={streamReason(renderedFolder.folderPath, isDumpMode ? [...renderedFolder.videos, ...renderedFolder.thumbnails] : undefined)}
              fileHighlight={fileHighlight}
              linkedVideoMissing={!!renderedFolder.meta?.ytVideoId && effectiveYtVideoStatusMap[renderedFolder.meta.ytVideoId]?.missing === true}
              netProblem={netProblem}
              // linkedIdOverride: a broadcast the sidebar created a moment
              // ago, before the meta write carrying it has reached this
              // render's folder.
              onPushToYoutube={(customThumb, newScheduledStartTime, linkedIdOverride) => handlePushToYoutube(
                linkedIdOverride
                  ? {
                    ...renderedFolder,
                    meta: {
                      ...(renderedFolder.meta ?? { date: renderedFolder.date, streamType: [], games: [], comments: '' }),
                      ytVideoId: linkedIdOverride,
                    },
                  }
                  : renderedFolder,
                customThumb,
                newScheduledStartTime,
              )}
              onPushToTwitch={() => handlePushToTwitch(renderedFolder)}
              // The two callbacks above already return the promise from
              // their inner handler call (no explicit return because the
              // arrow expression is the promise itself). Loading state in
              // SidebarDetail awaits these to drive the spinner.
              ytConnected={ytConnected}
              ytCategories={ytCategories}
              ytQuota={ytQuota}
              twConnected={twConnected}
              twitchChannel={twitchChannel}
              setTwitchChannel={updateTwitchChannel}
              banners={banners.filter(b => b.streamKey === renderedFolder.relativePath)}
              onDismissBanner={dismissBanner}
              onMissingYtCategory={() => showBanner({
                streamKey: renderedFolder.relativePath,
                type: 'error',
                message: 'Pick a YouTube category before pushing — YouTube requires one on every video.',
              })}
              onSuggestCategoryRename={(sent, canonical) => {
                if (config.twitchSkipCategoryRenamePrompt) return
                setCategoryRenamePrompt({ sent, canonical })
              }}
              ytTitleTemplates={ytTitleTemplates}
              ytDescTemplates={ytDescTemplates}
              ytTagTemplates={ytTagTemplates}
              twitchTagTemplates={twitchTagTemplates}
              onSaveYtTitleTemplate={saveYtTitleTemplate}
              onSaveYtDescTemplate={saveYtDescTemplate}
              onSaveYtTagsTemplate={saveYtTagsTemplate}
              onSaveTwitchTagsTemplate={saveTwitchTagsTemplate}
              gameTagsLinks={gameTagsLinks}
            />
          </div>
        )}
      </aside>
      {/* Visibility flag is currently unused (page is unconditionally
          rendered via App's display:none wrapper) but threaded through so
          later phases can do mount-time work conditionally if needed. */}
      {!isVisible && null}

      {rescheduleTargetKey && (() => {
        // Live lookup while the key still resolves; snapshot afterwards.
        // Step one of the modal renames the stream's files and then its
        // folder, and the watcher's events for those renames have the
        // page splice the OLD key out of `folders` about a second later,
        // which used to unmount the modal while step two (the platform
        // pushes) was on screen (STR-24). The snapshot keeps the modal
        // mounted on the pre-rename data until it closes itself; step
        // two only needs the linked broadcast id and the chosen date.
        const live = folders.find(f => f.relativePath === rescheduleTargetKey)
        if (live) rescheduleTargetSnapshotRef.current = { key: rescheduleTargetKey, folder: live }
        const snap = rescheduleTargetSnapshotRef.current
        const target = live ?? (snap && snap.key === rescheduleTargetKey ? snap.folder : undefined)
        if (!target) return null
        const closeReschedule = () => {
          setRescheduleTargetKey(null)
          setRescheduleDateDirection(undefined)
          rescheduleTargetSnapshotRef.current = null
        }
        return (
          <RescheduleModal
            target={target}
            folders={folders}
            ytConnected={ytConnected}
            twConnected={twConnected}
            ytBroadcasts={ytBroadcasts}
            dateDirection={rescheduleDateDirection}
            onClose={closeReschedule}
            onSuccess={async (newFolderPath) => {
              closeReschedule()
              // Refresh the folder list BEFORE re-selecting the renamed folder.
              // The renderedFolder fade timer keys on the *resolved* folder, so
              // selecting the new path first (while folders still holds the old
              // one) leaves selectedFolder undefined for the whole rescan. If
              // that outran the fade-hold timer (a full rescan easily does),
              // renderedFolder cleared and the empty-state calendar flashed
              // through before the new details mounted. Reloading first keeps
              // the old folder resolved until the new one exists.
              const fresh = await loadFolders()
              // The renamed stream's thumbnails get a new address alongside the
              // folder refresh: back-to-back reschedules that swap dates between
              // streams reuse paths, and the renderer could serve cached bytes
              // for a path whose file is now another image. Only that stream is
              // re-stamped; this used to re-stamp the page, which reloaded every
              // thumbnail after each reschedule (STR-55).
              const moved = fresh.find(f => f.folderPath === newFolderPath)
              if (moved) setStreamThumbsKeys(prev => ({ ...prev, [moved.relativePath]: Date.now() }))
              else setThumbsKey(Date.now())
              selectByFolderPath(newFolderPath)
            }}
            onPushYoutube={async (newScheduledStartTime, privacy) => {
              // Find the linked broadcast (might have already shifted
              // in ytBroadcasts since the modal opened — recheck).
              const broadcastId = target.meta?.ytVideoId
              if (!broadcastId) throw new Error('No linked broadcast')
              const bc = ytBroadcasts.find(b => b.id === broadcastId)
              if (!bc) throw new Error('Linked broadcast not in cache')
              // Snippet update first — preserves existing title /
              // description / tags so the user's in-progress edits
              // don't get published. Only scheduledStartTime changes.
              await window.api.youtubeUpdateBroadcast(
                broadcastId,
                {
                  title: bc.snippet.title,
                  description: bc.snippet.description,
                  scheduledStartTime: newScheduledStartTime,
                },
                bc.snippet.tags ?? [],
              )
              // Privacy change is a separate API call. Skipping it
              // when the value didn't change spares a redundant
              // request but is harmless either way.
              if (privacy !== bc.status?.privacyStatus) {
                await window.api.youtubeUpdateBroadcastStatus(broadcastId, privacy)
              }
              // Refresh the cached broadcast so the sidebar's
              // mismatch detection sees the new scheduledStartTime +
              // privacy without waiting for a reload.
              try {
                const refreshed = await window.api.youtubeGetBroadcastById(broadcastId)
                if (refreshed) {
                  setYtBroadcasts(prev => prev.map(b => b.id === refreshed.id ? refreshed : b))
                }
              } catch {
                // Refresh failure is non-fatal — the writes themselves
                // succeeded. Next manual reload will pick up server
                // state.
              }
            }}
            onPushTwitch={() => handlePushToTwitch(target)}
          />
        )
      })()}

      {deleteTargetKey && (() => {
        // The row's exit (STR-21) can drop the folder from state while the
        // modal is still reporting (a YouTube delete after the local one,
        // or animations off), so the modal keeps the last seen snapshot.
        const found = folders.find(f => f.relativePath === deleteTargetKey)
        if (found) deleteTargetSnapshotRef.current = found
        const target = found ?? deleteTargetSnapshotRef.current
        if (!target) return null
        return (
          <DeleteModal
            target={target}
            isDumpMode={isDumpMode}
            cloudSyncActive={cloudSyncActive}
            linkedVideoMissing={!!target.meta?.ytVideoId && effectiveYtVideoStatusMap[target.meta.ytVideoId]?.missing === true}
            onClose={() => setDeleteTargetKey(null)}
            onConfirmStart={() => handleDeleteConfirmStart(target.relativePath)}
            onDeleteFailed={() => handleDeleteFailed(target.relativePath)}
            onSuccess={() => {
              setDeleteTargetKey(null)
              // Reconcile after the row's exit has finished, so a fast
              // recycle-bin move cannot yank the row mid-animation. The
              // folder-mode delete pauses the watcher around the trash, so
              // no streams:changed event ever covers this.
              // Budget: sidebar close, then the two exit phases at double
              // length each.
              window.setTimeout(() => { void loadFolders() }, animDurationMs * 5 + 200)
            }}
          />
        )
      })()}

      {sendConverterFolder && (
        <SendToConverterModal
          isOpen={!!sendConverterFolder}
          folder={sendConverterFolder}
          onClose={() => setSendConverterFolder(null)}
          onSend={paths => {
            onSendToConverter(paths, {
              folderPath: sendConverterFolder.folderPath,
              label: renderStreamTitle(sendConverterFolder, folders) || sendConverterFolder.folderName,
            })
            setSendConverterFolder(null)
          }}
        />
      )}

      {archiveTargetKeys.length > 0 && (
        <PresetPickerModal
          onPick={(preset, setAsDefault) => startArchive(preset, setAsDefault)}
          onClose={() => setArchiveTargetKeys([])}
          isDumpMode={isDumpMode}
          defaultPresetId={config.archivePresetId}
          selectionCount={archiveTargetKeys.length}
        />
      )}

      {showBulkTag && (() => {
        // `presentX` lists only tags actually on the selected folders so
        // the "remove" mode doesn't offer tags none of them has. Computed
        // here at mount time since the modal re-renders on every state
        // change anyway and recomputing is cheap.
        const presentStreamTypes = Array.from(new Set(
          selectedFolderList.flatMap(f => normalizeStreamTypes(f.meta?.streamType))
        )).sort()
        const presentGames = Array.from(new Set(
          selectedFolderList.flatMap(f => f.meta?.games ?? [])
        )).sort()
        return (
          <BulkTagModal
            count={selectedPaths.size}
            allStreamTypes={allStreamTypes}
            allGames={allGames}
            presentStreamTypes={presentStreamTypes}
            presentGames={presentGames}
            tagColors={tagColors}
            onNewStreamType={handleNewStreamType}
            onApply={handleBulkEditTags}
            onClose={() => setShowBulkTag(false)}
          />
        )
      })()}

      {showManageTags && (
        <ManageTagsModal
          tags={allStreamTypes}
          tagColors={tagColors}
          tagTextures={tagTextures}
          games={allGames}
          folders={folders}
          onColorChange={(tag, colorKey) => {
            saveTagColors({ ...tagColors, [tag]: colorKey })
          }}
          onTextureChange={(tag, textureKey) => {
            saveTagTextures({ ...tagTextures, [tag]: textureKey })
          }}
          onAddTag={(name, colorKey, textureKey) => {
            saveTagColors({ ...tagColors, [name]: colorKey })
            saveTagTextures({ ...tagTextures, [name]: textureKey })
          }}
          // Delete a stream type — strips it from every folder's
          // streamType array, then removes it from both tag-attribute
          // maps and reloads. Mirrors StreamsPage's onDeleteTag exactly.
          onDeleteTag={tag => {
            const affected = folders.filter(f =>
              normalizeStreamTypes(f.meta?.streamType).includes(tag)
            )
            Promise.all(
              affected.map(f =>
                window.api.writeStreamMeta(f.folderPath, {
                  ...(f.meta ?? { date: f.date, streamType: [], games: [], comments: '' }),
                  streamType: normalizeStreamTypes(f.meta?.streamType).filter(t => t !== tag),
                }, f.relativePath)
              )
            ).then(() => {
              const updatedColors = { ...tagColors }
              delete updatedColors[tag]
              saveTagColors(updatedColors)
              const updatedTextures = { ...tagTextures }
              delete updatedTextures[tag]
              saveTagTextures(updatedTextures)
              void loadFolders()
            })
          }}
          // Merge several stream types into one — rewrite every folder
          // that has any of the dying tags so they end up with the
          // survivor instead, then drop the dying entries from the
          // color/texture maps.
          onCombineTags={(dying, survivor) => {
            const allDying = new Set(dying)
            const affected = folders.filter(f =>
              normalizeStreamTypes(f.meta?.streamType).some(t => allDying.has(t))
            )
            Promise.all(
              affected.map(f => {
                const types = normalizeStreamTypes(f.meta?.streamType)
                const merged = types.includes(survivor)
                  ? types.filter(t => !allDying.has(t))
                  : [survivor, ...types.filter(t => !allDying.has(t))]
                return window.api.writeStreamMeta(f.folderPath, {
                  ...(f.meta ?? { date: f.date, streamType: [], games: [], comments: '' }),
                  streamType: merged,
                }, f.relativePath)
              })
            ).then(() => {
              const updatedColors = { ...tagColors }
              const updatedTextures = { ...tagTextures }
              for (const d of dying) { delete updatedColors[d]; delete updatedTextures[d] }
              saveTagColors(updatedColors)
              saveTagTextures(updatedTextures)
              void loadFolders()
            })
          }}
          onDeleteGame={game => {
            const affected = folders.filter(f => f.meta?.games?.includes(game))
            Promise.all(
              affected.map(f =>
                window.api.writeStreamMeta(f.folderPath, {
                  ...(f.meta ?? { date: f.date, streamType: [], games: [], comments: '' }),
                  games: (f.meta?.games ?? []).filter(g => g !== game),
                }, f.relativePath)
              )
            ).then(() => {
              if (game in gameTagsLinks) {
                const next = { ...gameTagsLinks }
                delete next[game]
                setGameTagsLinks(next)
                window.api.setGameTagsLinks(next)
              }
              void loadFolders()
            })
          }}
          onCombineGames={(dying, survivor) => {
            const allDying = new Set(dying)
            const affected = folders.filter(f =>
              (f.meta?.games ?? []).some(g => allDying.has(g))
            )
            Promise.all(
              affected.map(f => {
                const gs = f.meta?.games ?? []
                const merged = gs.includes(survivor)
                  ? gs.filter(g => !allDying.has(g))
                  : [survivor, ...gs.filter(g => !allDying.has(g))]
                return window.api.writeStreamMeta(f.folderPath, {
                  ...(f.meta ?? { date: f.date, streamType: [], games: [], comments: '' }),
                  games: merged,
                }, f.relativePath)
              })
            ).then(() => {
              // If any dying game had a link, hand it to the survivor
              // (unless the survivor already has one). Then drop the
              // dying entries.
              const dyingWithLinks = dying.filter(d => gameTagsLinks[d])
              if (dyingWithLinks.length) {
                const next = { ...gameTagsLinks }
                if (!next[survivor] && dyingWithLinks[0]) {
                  next[survivor] = gameTagsLinks[dyingWithLinks[0]]
                }
                for (const d of dying) delete next[d]
                setGameTagsLinks(next)
                window.api.setGameTagsLinks(next)
              }
              void loadFolders()
            })
          }}
          // Global rename of a stream type. Rewrites every folder whose
          // streamType array contains the old name, replacing it
          // positionally so the user's preferred ordering is preserved.
          // Then re-keys the color + texture maps so the chip styling
          // moves with the renamed tag. Mirrors the delete/combine
          // bulk-write pattern above.
          // Awaitable so the modal's row can show its busy spinner for
          // the WHOLE rewrite (meta writes + map re-key + reload) — the
          // old fire-and-forget version let the list render its rogue
          // intermediate states.
          onRenameTag={async (oldName, newName) => {
            const affected = folders.filter(f =>
              normalizeStreamTypes(f.meta?.streamType).includes(oldName)
            )
            await Promise.all(
              affected.map(f =>
                window.api.writeStreamMeta(f.folderPath, {
                  ...(f.meta ?? { date: f.date, streamType: [], games: [], comments: '' }),
                  streamType: normalizeStreamTypes(f.meta?.streamType)
                    .map(t => t === oldName ? newName : t),
                }, f.relativePath)
              )
            )
            if (oldName in tagColors) {
              const updatedColors = { ...tagColors, [newName]: tagColors[oldName] }
              delete updatedColors[oldName]
              saveTagColors(updatedColors)
            }
            if (oldName in tagTextures) {
              const updatedTextures = { ...tagTextures, [newName]: tagTextures[oldName] }
              delete updatedTextures[oldName]
              saveTagTextures(updatedTextures)
            }
            await loadFolders()
          }}
          // Global rename of a topic/game tag. Mirrors the rename
          // performed by the after-push category-rename prompt — touches
          // games[] plus the YouTube + Twitch sync fields and the
          // twitchLastPushed snapshot, so a stream that's been pushed
          // doesn't trip the snapshot's staleness guard after the
          // rename. Strict (case-sensitive) equality so case-only
          // renames don't accidentally rope in unrelated tags.
          onRenameGame={async (oldName, newName) => {
            const affected = folders.filter(f => {
              const m = f.meta
              if (!m) return false
              return (m.games ?? []).includes(oldName)
                || m.ytGameTitle === oldName
                || m.twitchGameName === oldName
                || m.twitchLastPushedGame === oldName
                || m.primaryGame === oldName
            })
            await Promise.all(
              affected.map(f => {
                const m = f.meta
                if (!m) return Promise.resolve()
                const next: StreamMeta = { ...m }
                if (m.games?.includes(oldName)) {
                  next.games = m.games.map(g => g === oldName ? newName : g)
                }
                if (m.ytGameTitle === oldName) next.ytGameTitle = newName
                if (m.twitchGameName === oldName) next.twitchGameName = newName
                if (m.twitchLastPushedGame === oldName) next.twitchLastPushedGame = newName
                if (m.primaryGame === oldName) next.primaryGame = newName
                return window.api.writeStreamMeta(f.folderPath, next, f.relativePath)
              })
            )
            if (oldName in gameTagsLinks) {
              const next = { ...gameTagsLinks, [newName]: gameTagsLinks[oldName] }
              delete next[oldName]
              setGameTagsLinks(next)
              window.api.setGameTagsLinks(next)
            }
            await loadFolders()
          }}
          gameTagsLinks={gameTagsLinks}
          tagTemplates={ytTagTemplates.map(t => ({ id: t.id, name: t.name }))}
          onSetGameTagLink={(game, templateId) => {
            const next = { ...gameTagsLinks }
            if (templateId) next[game] = templateId
            else delete next[game]
            setGameTagsLinks(next)
            window.api.setGameTagsLinks(next)
          }}
          onClose={() => setShowManageTags(false)}
        />
      )}

      <TwitchCategoryRenamePrompt
        isOpen={categoryRenamePrompt !== null}
        sent={categoryRenamePrompt?.sent ?? ''}
        canonical={categoryRenamePrompt?.canonical ?? ''}
        onKeep={() => setCategoryRenamePrompt(null)}
        onDontAskAgain={() => {
          // Persist the suppression + close. Don't perform the rename
          // — "don't ask again" only changes the prompt policy, the
          // current tag stays as the user typed it. They can re-enable
          // via Settings → Streams.
          void updateConfig({ twitchSkipCategoryRenamePrompt: true })
          setCategoryRenamePrompt(null)
        }}
        onConfirm={() => {
          if (!categoryRenamePrompt) return
          const { sent, canonical } = categoryRenamePrompt
          // Global rename: replace every case-insensitive match of the
          // old name with the canonical name across all game-related
          // meta fields on every folder, then re-key tagColors and
          // tagTextures so the chip styling moves with the tag. Mirrors
          // the bulk-write pattern used by onDeleteGame / onCombineGames
          // above. The reach across fields (games / ytGameTitle /
          // twitchGameName / twitchLastPushedGame) handles both
          // syncGame=true (rename traces back through games[]) and
          // syncGame=false (twitchGameName is the source of truth) so a
          // future push doesn't re-trigger the same prompt.
          const oldNorm = sent.trim().toLowerCase()
          const matches = (s: string | undefined) =>
            s !== undefined && s.trim().toLowerCase() === oldNorm
          const affected = folders.filter(f => {
            const m = f.meta
            if (!m) return false
            return (m.games ?? []).some(matches)
              || matches(m.ytGameTitle)
              || matches(m.twitchGameName)
              || matches(m.twitchLastPushedGame)
              || matches(m.primaryGame)
          })
          Promise.all(
            affected.map(f => {
              const m = f.meta
              if (!m) return Promise.resolve()
              const next: StreamMeta = { ...m }
              if (m.games?.some(matches)) {
                // Rename, then MERGE: when the canonical name is already its
                // own tag on this stream ("Deiity" + "Deiity (Under Ice)"),
                // a plain map stores duplicate entries — duplicate chips and
                // duplicate React keys. Keep the first occurrence only.
                const renamed = m.games.map(g => matches(g) ? canonical : g)
                const seen = new Set<string>()
                next.games = renamed.filter(g => {
                  const k = g.trim().toLowerCase()
                  if (seen.has(k)) return false
                  seen.add(k)
                  return true
                })
              }
              if (matches(m.ytGameTitle)) next.ytGameTitle = canonical
              if (matches(m.twitchGameName)) next.twitchGameName = canonical
              if (matches(m.twitchLastPushedGame)) next.twitchLastPushedGame = canonical
              if (matches(m.primaryGame)) next.primaryGame = canonical
              return window.api.writeStreamMeta(f.folderPath, next, f.relativePath)
            })
          ).then(() => {
            // Re-key the per-tag color + texture maps. Find the existing
            // key by case-insensitive match (the user could have typed
            // the tag with different capitalization than is stored).
            // Drop the old key, copy its value to the new key, persist.
            const canonNorm = canonical.trim().toLowerCase()
            setTagColors(prev => {
              const key = Object.keys(prev).find(k => k.trim().toLowerCase() === oldNorm)
              if (!key) return prev
              // Merge case: the canonical tag already has its own styling —
              // it wins; only a genuinely new name inherits the old styling.
              const canonKey = Object.keys(prev).find(k => k.trim().toLowerCase() === canonNorm)
              const updated = { ...prev }
              if (!canonKey) updated[canonical] = prev[key]
              delete updated[key]
              window.api.setStreamTypeTags(updated)
              return updated
            })
            setTagTextures(prev => {
              const key = Object.keys(prev).find(k => k.trim().toLowerCase() === oldNorm)
              if (!key) return prev
              const canonKey = Object.keys(prev).find(k => k.trim().toLowerCase() === canonNorm)
              const updated = { ...prev }
              if (!canonKey) updated[canonical] = prev[key]
              delete updated[key]
              window.api.setStreamTypeTextures(updated)
              return updated
            })
            void loadFolders()
          })
          setCategoryRenamePrompt(null)
        }}
      />

      <TemplatesModal
        isOpen={showTemplatesModal}
        onClose={() => setShowTemplatesModal(false)}
        onSaved={() => {
          // After templates are saved, refresh the in-sidebar template
          // dropdowns so a freshly-created template is immediately
          // selectable without an app restart.
          window.api.getYTTitleTemplates().then(setYtTitleTemplates).catch(() => {})
          window.api.getYTDescriptionTemplates().then(setYtDescTemplates).catch(() => {})
          window.api.getYTTagTemplates().then(setYtTagTemplates).catch(() => {})
          window.api.getTwitchTagTemplates?.().then(setTwitchTagTemplates).catch(() => {})
        }}
        folders={folders}
        onBulkBindYtTags={async (binds) => {
          // Walk each affected folder, writing only the new ytTagsTemplateId
          // (tags are unchanged by definition — they already match the
          // template). Refresh the folder list when done so the sidebar
          // reflects the new bindings if the user has a stream open.
          await Promise.all(binds.map(({ folderPath, templateId }) => {
            const f = folders.find(x => x.folderPath === folderPath)
            const m = f?.meta
            if (!f || !m) return Promise.resolve()
            return window.api.writeStreamMeta(folderPath, { ...m, ytTagsTemplateId: templateId }, f.relativePath)
          }))
          await loadFolders()
        }}
      />

      {pendingArchiveDecision && (
        <Modal
          isOpen
          onClose={() => setPendingArchiveDecision(null)}
          title="Some files have already been archived"
          width="lg"
          footer={
            <>
              <Button variant="ghost" onClick={() => setPendingArchiveDecision(null)}>Cancel</Button>
              <Button variant="ghost" onClick={() => handleArchiveDecision('continue')}>Archive everything anyway</Button>
              <Button variant="primary" onClick={() => handleArchiveDecision('skip')}>Skip already-archived</Button>
            </>
          }
        >
          <div className="space-y-3">
            <p className="text-sm text-gray-300">
              <span className="text-yellow-300 font-medium">{pendingArchiveDecision.taggedFiles.length}</span>
              {' '}of <span className="text-gray-200">{pendingArchiveDecision.totalFiles}</span> selected file
              {pendingArchiveDecision.totalFiles === 1 ? '' : 's'} ha
              {pendingArchiveDecision.taggedFiles.length === 1 ? 's' : 've'}
              {' '}an "Archived Stream" tag in their container metadata, meaning they were encoded by a previous archive run. Re-encoding will lose quality without benefit.
            </p>
            <div className="border border-white/10 rounded-lg overflow-hidden bg-navy-900/40">
              <div className="px-3 py-2 border-b border-white/10 text-[10px] uppercase tracking-wide text-gray-400">
                Already archived
              </div>
              <div className="max-h-[40vh] overflow-y-auto divide-y divide-white/5">
                {pendingArchiveDecision.taggedFiles.map(p => {
                  const name = p.split(/[\\/]/).pop() ?? p
                  return (
                    <Tooltip key={p} content={p} maxWidth="max-w-md" triggerClassName="block min-w-0">
                      <div className="px-3 py-1.5 text-xs text-gray-400 truncate">{name}</div>
                    </Tooltip>
                  )
                })}
              </div>
            </div>
          </div>
        </Modal>
      )}

      {(newStreamOpen || newEpisodeSourceKey) && (() => {
        const source = newEpisodeSourceKey
          ? folders.find(f => f.relativePath === newEpisodeSourceKey) ?? undefined
          : undefined
        return (
          <NewStreamModal
            existingDates={folders.map(f => f.date)}
            onClose={() => { setNewStreamOpen(false); setNewEpisodeSourceKey(null) }}
            onCreated={async (newFolderPath, date) => {
              setNewStreamOpen(false)
              setNewEpisodeSourceKey(null)
              const fresh = await loadFolders()
              // Dump mode: createStreamFolder returns the dump ROOT (every
              // stream shares it), so a path-based select resolves to the
              // FIRST row — the top stream item, not the new one. The
              // canonical dump key is the date.
              if (isDumpMode) setSelectedStreamKey(date)
              else selectByFolderPath(newFolderPath)
              // New EPISODE (has a source): the copied SM thumbnail PNGs
              // still show the SOURCE episode's merge-field values — ask
              // the thumbnail page to re-render them in the background
              // against the new episode's meta (streams todo #13 core).
              if (source) {
                const created = fresh.find(f => isDumpMode ? f.date === date : f.folderPath === newFolderPath)
                if (created) {
                  requestThumbnailRerender({
                    folderPath: created.folderPath,
                    date: created.date,
                    title: renderStreamTitle(created, fresh),
                    meta: created.meta ?? undefined,
                    totalEpisodes: computeTotalEpisodes(created, fresh),
                  })
                }
              }
            }}
            streamsDir={streamsDir!}
            streamMode={streamMode}
            source={source}
            folders={folders}
            ytTagTemplates={ytTagTemplates}
            twitchTagTemplates={twitchTagTemplates}
            ytTitleTemplates={ytTitleTemplates}
          />
        )
      })()}

      {cloudDownload && (
        <CloudDownloadModal
          fileName={cloudDownload.fileName}
          filePath={cloudDownload.filePath}
          destination={cloudDownload.action}
          onConfirm={async () => {
            const { filePath, action } = cloudDownload
            pendingCloudOpensRef.current.set(filePath, action)
            setCloudDownload(null)
            // Through the pin queue: widget progress, retry on failure, and
            // the completion event the hand-off effect listens for. No
            // modal pop (openModal=false); the widget is the feedback.
            enqueueHydrate([{ path: filePath, size: await cloudSizeFor(filePath) }], false)
          }}
          onDismiss={() => setCloudDownload(null)}
        />
      )}

      {/* YouTube import launched from the empty-library prompt. The list
          refreshes via the structural streams:changed events the import's
          folder creation fires — no explicit reload needed on close. */}
      <YouTubeImportModal isOpen={emptyImportOpen} onClose={() => setEmptyImportOpen(false)} />
    </div>
  )
}

// ── Stream list row ─────────────────────────────────────────────────────────

/**
 * StreamListItem — the row design for the streams list. Mirrors the
 * visible columns of the old page's StreamRow (thumbnail, video count,
 * date + status + title, type chips, game chips, notes, hover actions)
 * without the table layout (the new list is ul/li, not a table).
 *
 * The `compact` mode is what kicks in when the right sidebar has a stream
 * selected: tags, notes, and the hover-revealed action buttons are dropped
 * so the row fits the narrower list area without overflow. Title and
 * status indicators stay so the row is still scannable.
 *
 * Status badges (livestream / privacy / pending) require live broadcast
 * data — that lookup ships with the broadcast picker. For now the row
 * just shows the archived flag, a linked-to-YT button when a video id is
 * present, and an unlinked icon when it isn't.
 */
const StreamListItem = memo(function StreamListItem({
  folder, folders, selected, compact, selectMode, multiSelected, index, onToggleMultiSelect, onModifierEnterSelect,
  onDragStart, onDragEnter, dragMovedRef,
  isPending, isToday, isNextUpcoming, isLive, privacyStatus, isLivestream, isProcessing, linkMissing, stats, isTwitchSource,
  leaving, onLeaveEnd,
  sameDayIndex, thumbsKey, thumbWidth, tagColors, tagTextures, cloudSyncActive,
  isSendingToPlayer, onClick, onSendToPlayer, onSendToConverter, onOpenThumbnails, onThumbResizeStart,
  animDurationMs, onTagSelect, onVideoFileClick,
}: {
  folder: StreamFolder
  /** Full folder list — needed to render the title template ({total_episodes}
   *  counts siblings in the same game + season). */
  folders: StreamFolder[]
  selected: boolean
  /** Page-level sidebar transition duration. Drives the delay before
   *  the selected-row indicator appears on open (so it lands after the
   *  sidebar finishes sliding into place rather than racing it). */
  animDurationMs: number
  compact: boolean
  /** When true, rows render a checkbox in the first cell instead of
   *  reacting to a click as sidebar-open. Row click toggles selection. */
  selectMode: boolean
  /** True when this row's selection key is in the multi-select set. */
  multiSelected: boolean
  /** This row's index in the visible list — identifies the row to the
   *  stable, shared selection handlers (drag-select range + shift-click
   *  range anchor), keeping them referentially stable for React.memo. */
  index: number
  /** Toggle this row in/out of the multi-select set (by visible index);
   *  shift extends a range from the last-clicked anchor row. */
  onToggleMultiSelect: (index: number, shiftKey: boolean) => void
  /** Shift/Ctrl-click outside select mode: enter select mode with this
   *  row selected (quick entry for power users). */
  onModifierEnterSelect: (index: number) => void
  /** Click on a video row inside the count tooltip: opens this stream's
   *  sidebar and flashes a focus ring on the file in the media grid. */
  onVideoFileClick: (relativePath: string, filePath: string) => void
  /** Mousedown on the row (selectMode only) starts a drag-select at index. */
  onDragStart: (index: number) => void
  /** Mouseenter on the row (selectMode only) extends the drag range to index. */
  onDragEnter: (index: number) => void
  /** When the drag-select moves to at least one other row, the click
   *  that fires at drag-end on the start row is suppressed via this
   *  ref so it doesn't toggle the start row off. */
  dragMovedRef: React.MutableRefObject<boolean>
  isPending: boolean
  /** True when this pending stream's date is the current day. Today's
   *  upcoming streams render with a blue accent instead of the teal
   *  used for future-dated upcoming streams, so "happening today"
   *  stands out at a glance. */
  isToday: boolean
  /** True when this row is the soonest-upcoming pending stream — just
   *  swaps the unlinked-pending badge tooltip text. */
  isNextUpcoming: boolean
  /** True while the linked broadcast is actively live on YouTube right
   *  now (per the 60s poll + relay-orchestrator push). Flips the
   *  pending-linked badge from teal "scheduled" to green "live now". */
  isLive: boolean
  /** YT API privacy status of the linked video (null while loading or
   *  not linked). Drives the inline privacy icon. */
  privacyStatus: string | null
  /** True if the linked YT id represents a liveBroadcast (Radio icon)
   *  vs a regular video upload (Clapperboard). Null while loading. */
  isLivestream: boolean | null
  /** True while YouTube is still processing the linked video (uploadStatus
   *  'uploaded') — a just-ended stream's VOD isn't editable in Studio yet.
   *  Swaps the badge's kind icon for a spinner. */
  isProcessing: boolean
  /** True when the linked YouTube video no longer exists (queried but absent
   *  from videos.list — deleted on YT). Replaces the privacy badge with a
   *  yellow caution badge. */
  linkMissing: boolean
  /** Public statistics of the linked video (STR-3); null while loading or
   *  not linked. A field YouTube withholds is undefined and is skipped. */
  stats: { views?: number; likes?: number; dislikes?: number } | null
  /** True when the Twitch channel currently shows this stream's title,
   *  category, and tags (STR-18). Adds a Twitch badge to the date row. */
  isTwitchSource: boolean
  /** True from the moment this stream's delete is confirmed (STR-21):
   *  the row plays its exit (red overlay, then collapse) and calls
   *  onLeaveEnd when done. Flips back to false if the delete fails. */
  leaving: boolean
  onLeaveEnd: (relativePath: string) => void
  /** "#2", "#3" suffix when multiple streams share a date. */
  sameDayIndex?: number
  thumbsKey: number
  thumbWidth: number
  tagColors: Record<string, string>
  tagTextures: Record<string, string>
  /** Drives the cloud-status column in the rich count tooltip — when
   *  false the tooltip skips the Cloud/CloudCheck icon entirely. */
  cloudSyncActive: boolean
  /** True while this row's Send-to-Player hydration check is in flight —
   *  spins the button icon and pins the action row open. */
  isSendingToPlayer: boolean
  onClick: (streamKey: string) => void
  onSendToPlayer: (folder: StreamFolder) => void
  onSendToConverter: (folder: StreamFolder) => void
  onOpenThumbnails: (folder: StreamFolder) => void
  onThumbResizeStart: (e: React.MouseEvent) => void
  /** Select-mode tag shortcut — select (additive=true) or deselect every
   *  visible row carrying this type/game tag. */
  onTagSelect: (kind: 'type' | 'game', value: string, additive: boolean) => void
}) {
  // Selected-row indicator timing — drives the accent bar on the date
  // cell. Lags behind `selected` on open (waits for the sidebar to
  // finish sliding so the indicator just pops into place rather than
  // racing the slide) but matches it instantly on close. The close
  // path runs in useLayoutEffect so the className updates before the
  // next paint and the user doesn't see a one-frame stale indicator.
  const [indicatorVisible, setIndicatorVisible] = useState(false)
  useLayoutEffect(() => {
    if (!selected) {
      setIndicatorVisible(false)
      return
    }
    const t = window.setTimeout(() => setIndicatorVisible(true), animDurationMs)
    return () => clearTimeout(t)
  }, [selected, animDurationMs])

  // Delete exit (STR-21): the row leaves the instant the delete is
  // confirmed, in two phases. 'fade': a solid red overlay fades in over
  // the intact row (the tr turns position:relative for the duration so
  // the overlay spans the whole row). 'collapse': the cells are swapped
  // for one full-width red cell whose height animates to zero, since a
  // table row cannot animate its own height while its cells hold content.
  // onLeaveEnd then drops the folder from state. Both phases run for
  // animDurationMs, so the disable and slow animation settings apply; with
  // animations off the row is dropped at once.
  const rowRef = useRef<HTMLTableRowElement>(null)
  const [leavePhase, setLeavePhase] = useState<'idle' | 'fade' | 'collapse'>('idle')
  const [leaveOverlayOn, setLeaveOverlayOn] = useState(false)
  const [collapseHeight, setCollapseHeight] = useState<number | null>(null)
  const onLeaveEndRef = useRef(onLeaveEnd)
  useEffect(() => { onLeaveEndRef.current = onLeaveEnd })
  useEffect(() => {
    if (!leaving) {
      setLeavePhase('idle')
      setLeaveOverlayOn(false)
      setCollapseHeight(null)
      return
    }
    // Overlapping phases at a deliberately slow pace (deleting a whole
    // stream item is a major action with a lot on screen, an agreed
    // exception to the shared timing). The red fades in over FADE_MS; the
    // slide starts once the red is about ninety percent in, because a
    // table cell never renders shorter than its content, so the content
    // must be hidden the instant the row starts shrinking, and at ninety
    // percent it is already unreadable. The red is solid shortly after
    // and the slide runs on under it.
    const D = animDurationMs
    if (D <= 0) { onLeaveEndRef.current(folder.relativePath); return }
    const FADE_MS = D * 1.5
    const SLIDE_MS = D * 2
    const slideStart = FADE_MS * 0.9
    const measured = rowRef.current?.getBoundingClientRect().height ?? 0
    setLeavePhase('fade')
    const raf = requestAnimationFrame(() => setLeaveOverlayOn(true))
    let raf2 = 0
    const t1 = window.setTimeout(() => {
      setLeavePhase('collapse')
      setCollapseHeight(measured)
      // Two frames so the measured height paints before the transition
      // to zero starts.
      raf2 = requestAnimationFrame(() => { raf2 = requestAnimationFrame(() => setCollapseHeight(0)) })
    }, slideStart)
    const t2 = window.setTimeout(() => onLeaveEndRef.current(folder.relativePath), slideStart + SLIDE_MS + 40)
    return () => { cancelAnimationFrame(raf); cancelAnimationFrame(raf2); clearTimeout(t1); clearTimeout(t2) }
  }, [leaving, animDurationMs, folder.relativePath])
  // The tr is position:relative for the whole exit so the overlay (absolute,
  // inset 0) spans every cell and follows the row as it shrinks. Collapse
  // keeps the row's own cells (same classes, same visibility breakpoints)
  // so the table's column layout does not change under the header; a
  // single colSpan cell shifted every column width and made the header
  // row jump. The cells lose their padding and hide their content; the
  // overlay and a transparent height carrier (both data-row-exit, in the
  // statistics cell) stay, and the carrier's animating height becomes the
  // row height.
  const leaveRowCls = leavePhase === 'fade'
    ? 'relative pointer-events-none'
    : leavePhase === 'collapse'
      ? 'relative pointer-events-none [&>td]:!p-0 [&>td>*:not([data-row-exit])]:hidden'
      : ''

  if (folder.isMissing) {
    // Count, date, statistics, then the three wide columns.
    const missingColSpan = compact ? 3 : 6
    return (
      <tr className="border-b border-red-900/30 bg-red-950/10">
        {selectMode && <td className="pl-3 align-middle w-[36px]" />}
        <td className="p-0 align-middle" style={{ width: thumbWidth }}>
          <div className="w-full bg-red-900/20 flex items-center justify-center" style={{ height: thumbWidth * 9 / 16 }}>
            <AlertTriangle size={14} className="text-red-700" />
          </div>
        </td>
        <td colSpan={missingColSpan} className="px-2 py-2 align-middle">
          <div className="flex items-center gap-3">
            <span className="text-sm font-mono text-red-400">{folder.folderName}</span>
            <span className="text-[11px] px-1.5 py-0.5 rounded-full border border-red-300/40 bg-red-500/10 text-red-300">Folder not found on disk</span>
          </div>
        </td>
      </tr>
    )
  }

  const { meta, hasMeta, detectedGames, date, thumbnails, thumbnailLocalFlags, videoCount } = folder
  // Statistics column size tier (STR-3): the thumbnail's 16:9 height is
  // the row height, so 70px of thumbnail means room for the larger tier.
  const statsRoomy = thumbWidth * 9 / 16 >= 70
  const statsIconSize = statsRoomy ? 11 : 10
  const statsLineClass = statsRoomy
    ? 'inline-flex items-center gap-1 text-xs font-mono tabular-nums text-gray-400'
    : 'inline-flex items-center gap-1 h-3 leading-none text-[10px] font-mono tabular-nums text-gray-400'
  // Defensive case-insensitive dedupe: metas written before the rename-merge
  // fix (2026-07-11) can carry duplicate game tags, which render duplicate
  // chips with duplicate React keys. First occurrence wins.
  const rawGames = meta?.games?.length ? meta.games : detectedGames
  const displayGames = rawGames.filter((g, i) =>
    rawGames.findIndex(x => x.trim().toLowerCase() === g.trim().toLowerCase()) === i)
  // Show the stream's "main" (preferred) thumbnail — the one a YT push uploads —
  // not just the first on disk, so setting a different default updates the row.
  const preferredIdx = (() => {
    const pref = meta?.preferredThumbnail
    if (pref) {
      const i = thumbnails.findIndex(p => (p.split(/[\\/]/).pop() ?? '') === pref)
      if (i >= 0) return i
    }
    return 0
  })()
  const firstThumb = thumbnails[preferredIdx]
  const firstThumbLocal = thumbnailLocalFlags?.[preferredIdx] ?? true
  const extraCount = thumbnails.length - 1
  const hasSMThumbnail = thumbnails.some(t => /[_-]sm-thumbnail\./i.test(t))
  const title = renderStreamTitle(folder, folders)

  // Title clamp — lines that fit within the thumbnail's height once you
  // subtract the date row above it. Mirrors the old page formula.
  const titleLines = Math.max(1, Math.floor(((thumbWidth * 9 / 16) - 20) / 15))

  const handleRowClick = (e: React.MouseEvent<HTMLTableRowElement>) => {
    const target = e.target as HTMLElement
    if (target.closest('button, a, input, textarea, select, [role="button"], [data-no-row-toggle]')) return
    // After a real drag-select the browser fires a synthetic click on
    // the start row. Swallow that click so the start row's selection
    // isn't accidentally toggled back off.
    if (dragMovedRef.current) { dragMovedRef.current = false; return }
    // In select mode the row click toggles the multi-select set instead
    // of opening the sidebar — matches the StreamsPage convention so the
    // bulk-action flow doesn't require precise checkbox aim.
    if (selectMode) onToggleMultiSelect(index, e.shiftKey)
    // Shift/Ctrl-click outside select mode = quick entry into it with this
    // row selected — modifier-clicks have no other meaning on a row.
    else if (e.shiftKey || e.ctrlKey || e.metaKey) onModifierEnterSelect(index)
    else onClick(folder.relativePath)
  }

  return (
    <tr
      ref={rowRef}
      data-stream-key={folder.relativePath}
      onClick={handleRowClick}
      onMouseDown={selectMode ? (e) => { if (e.button !== 0) return; e.preventDefault(); onDragStart(index) } : undefined}
      onMouseEnter={selectMode ? () => onDragEnter(index) : undefined}
      style={selectMode ? { userSelect: 'none' } : undefined}
      className={`group transition-colors cursor-pointer ${leaveRowCls} ${
        isPending
          ? (isToday
              ? 'border-b border-blue-900/30 bg-blue-900/15 hover:bg-blue-900/30'
              : 'border-b border-teal-900/30 bg-teal-900/15 hover:bg-teal-900/30')
          : 'border-b border-white/10 hover:bg-white/[0.03]'
      } ${selected ? (
        // Right-edge indicator lives on the date cell below (search for
        // `selected-row-indicator`) so it stays visible when the sidebar
        // overlay covers the row's actual right edge.
        `${isPending
          ? (isToday
              ? 'border-b border-blue-700/40 !bg-blue-700/30 hover:!bg-blue-700/40'
              : 'border-b border-teal-700/40 !bg-teal-700/30 hover:!bg-teal-700/40')
          : '!bg-accent-900/20'}`
      ) : ''} ${selectMode && multiSelected ? (
        isPending
          ? (isToday
              ? '!bg-blue-600/30 hover:!bg-blue-600/40'
              : '!bg-teal-600/30 hover:!bg-teal-600/40')
          : '!bg-accent-600/30 hover:!bg-accent-600/40')
        : ''}`}
    >
      {/* Checkbox column — only renders in select mode. The pl-3 keeps
          the checkbox off the row's left edge but tight enough that the
          thumbnail column doesn't drift right by too much. */}
      {selectMode && (
        <td
          className="pl-3 align-middle w-[36px]"
          onClick={e => { e.stopPropagation(); onToggleMultiSelect(index, e.shiftKey) }}
        >
          <div className={`w-4 h-4 rounded border-2 flex items-center justify-center transition-colors ${
            multiSelected ? 'bg-accent-700 border-accent-700' : 'border-gray-600 hover:border-gray-400'
          }`}>
            {multiSelected && <Check size={10} className="text-white" strokeWidth={3} />}
          </div>
        </td>
      )}
      {/* Thumbnail — also hosts the right-edge drag handle that resizes
          every thumbnail column at once. The data-no-row-toggle marker on
          the handle keeps the click that fires when mouseup lands inside
          the handle (i.e. a short drag) from bubbling up to handleRowClick
          and toggling the selection. */}
      <td className="p-0 align-middle relative" style={{ width: thumbWidth }}>
        <div
          className={`relative overflow-hidden shrink-0`}
          style={{ width: thumbWidth, height: thumbWidth * 9 / 16 }}
        >
          {firstThumb ? (
            <>
              <ThumbImage
                path={firstThumb}
                thumbsKey={thumbsKey}
                isLocal={firstThumbLocal}
                // STR-17: the row composites a pre-scaled cached copy once
                // main has made one, so the hover zoom and the column drag
                // work on a small texture. The full image shows until then.
                small
                className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                draggable={false}
                iconSize={12}
              />
              {extraCount > 0 && (
                <span className="absolute bottom-0.5 right-0.5 bg-black/70 text-white text-[10px] font-medium px-1 rounded leading-4 pointer-events-none">
                  +{extraCount}
                </span>
              )}
              {/* Background re-render failed for THIS thumbnail: it shows
                  outdated merge-field values. Corner badge (the row thumb
                  is too small for the full-text overlay the files grid
                  uses); the tooltip carries the explanation. */}
              {(() => {
                const ord = parseSmThumbnailOrdinal(firstThumb)
                const stale = ord != null ? meta?.smThumbnailStale?.[String(ord)] : undefined
                if (!stale) return null
                return (
                  <Tooltip content="Could not load references — this thumbnail could not be re-rendered and shows outdated content. Open it in the thumbnail editor to fix." triggerClassName="absolute top-0.5 left-0.5 flex">
                    <span className="bg-black/70 rounded p-0.5">
                      <AlertTriangle size={10} className="text-amber-300" />
                    </span>
                  </Tooltip>
                )
              })()}
            </>
          ) : (
            <div className="w-full h-full bg-white/5 flex flex-col items-center justify-center gap-0.5">
              <ImageOff size={14} className="text-gray-400" />
              <span className="text-[9px] text-gray-400 leading-none">none</span>
            </div>
          )}
        </div>
        <div
          className="group/resize absolute top-0 right-0 w-2 h-full cursor-ew-resize z-10"
          data-no-row-toggle
          onMouseDown={onThumbResizeStart}
        >
          <div className="absolute top-0 right-0 w-px h-full bg-accent-500 opacity-0 group-hover/resize:opacity-100 transition-opacity" />
        </div>
      </td>

      {/* Video count — Film icon for full recordings, Scissors for
          clips/shorts (in blue). Wrapped in VideoCountTooltip so hover
          shows the per-file panel (filename · category badge · size ·
          duration · cloud status). Falls back to the plain videos array
          length when videoMap isn't populated yet. */}
      <td className="px-2 py-2 align-middle w-[44px]">
        <VideoCountTooltip videos={folder.videos} videoMap={folder.meta?.videoMap ?? undefined} folderPath={folder.folderPath} cloudSyncActive={cloudSyncActive} onVideoClick={path => onVideoFileClick(folder.relativePath, path)}>
          {(() => {
            const vm = folder.meta?.videoMap
            const fullCount = vm ? Object.values(vm).filter(e => e.category === 'full' || e.category === 'combined').length : videoCount
            const shortClipCount = vm ? Object.values(vm).filter(e => e.category === 'short' || e.category === 'clip').length : 0
            return (
              <div className="flex flex-col items-center gap-0.5 cursor-default">
                <div className="flex items-center gap-1 text-xs font-mono text-gray-400">
                  <Film size={11} className="shrink-0" />
                  <span>{fullCount}</span>
                </div>
                {shortClipCount > 0 && (
                  <div className="flex items-center gap-1 text-xs font-mono text-blue-400">
                    <Scissors size={11} className="shrink-0" />
                    <span>{shortClipCount}</span>
                  </div>
                )}
              </div>
            )
          })()}
        </VideoCountTooltip>
      </td>

      {/* Date + status badges + title clamp.
          selected-row-indicator: the right-edge accent bar that marks
          the selected row lives HERE rather than on the <tr> so it
          sits inside the date column (always visible) instead of at
          the row's actual right edge (covered by the sidebar overlay
          when one is open). Uses an `::after` pseudo-element instead
          of `border-r-2` because `border-collapse:collapse` straddles
          the cell boundary with the border — half on each side — so a
          2px border-r ends up 1px to the LEFT of the cell's right edge
          and 1px PAST it, misaligning with the sidebar's left edge.
          A pseudo-element pinned to `right:0` sits flush. Visibility
          is gated on `indicatorVisible` (lags `selected` on open,
          instant on close) so the bar lands once the sidebar settles
          rather than racing the slide. */}
      <td className={`p-1 align-middle min-w-[220px] ${indicatorVisible ? 'relative after:content-[""] after:absolute after:inset-y-0 after:right-0 after:w-0.5 after:bg-accent-600' : ''}`}>
        <div className="flex items-center justify-between gap-1.5 w-full">
          <div className="inline-flex gap-1 mt-0.5">
            <Tooltip content={friendlyDate(date)} side="top">
              <span className="font-mono text-sm text-gray-200">{date}</span>
            </Tooltip>
            {sameDayIndex && sameDayIndex > 1 && (
              <span className="font-mono text-sm text-accent-400/70 font-semibold">#{sameDayIndex}</span>
            )}
          </div>
          <div className="inline-flex gap-1">
            {/* Twitch source marker (STR-18): the channel currently shows
                this stream's details. Twitch brand tint, same badge
                anatomy as the YouTube badges beside it. */}
            {isTwitchSource && (
              <Tooltip content="Your Twitch channel currently shows this stream’s title, category, and tags">
                <span className="inline-flex items-center p-0.5 rounded bg-twitch-400/10 text-twitch-400 border border-twitch-400/40 shrink-0">
                  <LucideTwitch size={12} />
                </span>
              </Tooltip>
            )}
            {meta?.archived && (
              <Tooltip content="Archived">
                <span className="inline-flex items-center p-0.5 rounded bg-green-900/30 text-green-400 border border-green-400/40 shrink-0">
                  <Archive size={12} />
                </span>
              </Tooltip>
            )}
            {/* Linked, but the YouTube video no longer exists (deleted on
                YT) — a yellow caution badge replaces the privacy/kind badge
                for pending and past alike. */}
            {meta?.ytVideoId && linkMissing && (
              <Tooltip content="Linked YouTube video is no longer available.">
                <span className="inline-flex items-center p-0.5 rounded bg-yellow-900/30 text-yellow-400 border border-yellow-400/40 shrink-0">
                  <AlertTriangle size={12} />
                </span>
              </Tooltip>
            )}
            {/* Pending stream — Live broadcasts go green; scheduled stay teal. */}
            {isPending && !linkMissing && (
              meta?.ytVideoId && (() => {
                const privacyLabel = privacyStatus === 'public' ? 'Public' : privacyStatus === 'unlisted' ? 'Unlisted' : privacyStatus === 'private' ? 'Private' : null
                const liveLabel = isProcessing ? 'Processing on YouTube — not editable yet' : isLive ? 'Live now' : 'Open in YouTube Studio'
                const tooltipText = privacyLabel ? `${liveLabel} · ${privacyLabel}` : liveLabel
                const PrivacyIcon = privacyStatus === 'unlisted' ? LinkIcon : privacyStatus === 'private' ? Lock : privacyStatus === 'public' ? Globe : null
                return (
                  <Tooltip content={tooltipText}>
                    <button
                      type="button"
                      onClick={e => { e.stopPropagation(); window.api.openUrl(`https://studio.youtube.com/video/${meta.ytVideoId}/livestreaming`) }}
                      className={`inline-flex items-center gap-0.5 p-0.5 rounded border transition-colors shrink-0 ${
                        isLive
                          ? 'bg-green-900/30 text-green-400 border-green-400/40 hover:bg-green-900/50 hover:text-green-300'
                          : 'bg-teal-900/30 text-teal-400 border-teal-400/40 hover:bg-teal-900/50 hover:text-teal-300'
                      }`}
                    >
                      {isProcessing ? <Loader2 size={12} className="animate-spin" /> : <Radio size={12} />}
                      {PrivacyIcon && <PrivacyIcon size={12} />}
                    </button>
                  </Tooltip>
                )
              })()
            )}
            {/* Past stream — Radio for livestream replays, Clapperboard
                for regular video uploads. Both go red. */}
            {!isPending && !linkMissing && meta?.ytVideoId && (() => {
              const privacyLabel = privacyStatus === 'public' ? 'Public' : privacyStatus === 'unlisted' ? 'Unlisted' : privacyStatus === 'private' ? 'Private' : null
              const PrivacyIcon = privacyStatus === 'unlisted' ? LinkIcon : privacyStatus === 'private' ? Lock : privacyStatus === 'public' ? Globe : null
              const KindIcon = isLivestream ? Radio : Clapperboard
              const kindLabel = isLivestream ? 'Livestream' : 'Video'
              const editLabel = isProcessing ? 'Processing on YouTube — not editable yet' : 'Edit on YouTube'
              const tooltipText = privacyLabel ? `${editLabel} · ${kindLabel} · ${privacyLabel}` : `${editLabel} · ${kindLabel}`
              return (
                <Tooltip content={tooltipText}>
                  <button
                    type="button"
                    onClick={e => { e.stopPropagation(); window.api.openUrl(`https://studio.youtube.com/video/${meta.ytVideoId}`) }}
                    className="inline-flex items-center gap-0.5 p-0.5 rounded bg-red-900/30 text-red-400 border border-red-400/40 hover:bg-red-900/50 hover:text-red-300 transition-colors shrink-0"
                  >
                    {isProcessing ? <Loader2 size={12} className="animate-spin" /> : <KindIcon size={12} />}
                    {PrivacyIcon && <PrivacyIcon size={12} />}
                  </button>
                </Tooltip>
              )
            })()}
            {!meta?.ytVideoId && (
              <Tooltip content={isPending ? 'Not linked to a YouTube broadcast' : 'Not linked to a YouTube video'}>
                <span className="inline-flex items-center p-0.5 rounded bg-gray-700/30 text-gray-400 border border-gray-400/30 shrink-0">
                  <Unlink2 size={12} />
                </span>
              </Tooltip>
            )}
          </div>
        </div>
        {title && (
          <Tooltip content={title} side="bottom" triggerClassName="block">
            <div
              className="text-[10px] leading-normal text-gray-400 max-w-[204px] overflow-hidden"
              style={{ display: '-webkit-box', WebkitLineClamp: titleLines, WebkitBoxOrient: 'vertical' }}
            >
              {/* displayWrapTitle: same pipe-safe wrapping as the sidebar
                  title — without it a wrapped line can open on a stray
                  space after a "|" (STR-13). */}
              {displayWrapTitle(title)}
            </div>
          </Tooltip>
        )}
      </td>

      {/* YouTube statistics (STR-3): views, likes, dislikes stacked in a
          narrow column like the video count, compact numbers with the
          exact figures in the tooltip. Past linked streams only; an
          upcoming broadcast has nothing to count. Fields YouTube
          withholds are skipped rather than shown as zero. Sits right of
          the date column, so an open sidebar covers it. */}
      <td className={`px-2 align-middle w-[52px] ${statsRoomy ? 'py-2' : 'py-1'}`}>
        {/* Delete exit overlay (STR-21). Absolutely positioned against the
            tr (relative while fading), so it covers every cell of the row;
            this cell is only its host because it is never position:relative
            itself. */}
        {leavePhase !== 'idle' && (
          <div
            data-row-exit
            aria-hidden
            className="pointer-events-none absolute inset-0 z-20 bg-red-500"
            style={{ opacity: leaveOverlayOn ? 1 : 0, transition: `opacity ${animDurationMs * 1.5}ms ease-in` }}
          />
        )}
        {leavePhase === 'collapse' && (
          <div
            data-row-exit
            aria-hidden
            className="block overflow-hidden"
            style={{ height: collapseHeight ?? 0, transition: `height ${animDurationMs * 2}ms ease-in` }}
          />
        )}
        {/* Two size tiers keyed off the thumbnail height (which sets the
            row height): compact at three 12px lines with 2px gaps and 4px
            cell padding, fitting the thumbnail column's 48px minimum so
            the stack never sets the row height; roomy (the video-count
            column's sizes) once the thumbnails are 70px or taller. The
            tier comes from the shared thumbWidth, not a measurement, so
            hundreds of rows cost nothing extra. */}
        {!isPending && meta?.ytVideoId && stats && (stats.views !== undefined || stats.likes !== undefined || stats.dislikes !== undefined) && (
          <Tooltip
            side="top"
            content={[
              stats.views !== undefined ? `${stats.views.toLocaleString()} view${stats.views === 1 ? '' : 's'}` : null,
              stats.likes !== undefined ? `${stats.likes.toLocaleString()} like${stats.likes === 1 ? '' : 's'}` : null,
              stats.dislikes !== undefined ? `${stats.dislikes.toLocaleString()} dislike${stats.dislikes === 1 ? '' : 's'}` : null,
            ].filter(Boolean).join(' · ')}
            triggerClassName="flex flex-col items-start gap-0.5 cursor-default"
          >
            {stats.views !== undefined && (
              <span className={statsLineClass}><Eye size={statsIconSize} className="shrink-0" />{compactCount(stats.views)}</span>
            )}
            {stats.likes !== undefined && (
              <span className={statsLineClass}><ThumbsUp size={statsIconSize} className="shrink-0" />{compactCount(stats.likes)}</span>
            )}
            {stats.dislikes !== undefined && (
              <span className={statsLineClass}><ThumbsDown size={statsIconSize} className="shrink-0" />{compactCount(stats.dislikes)}</span>
            )}
          </Tooltip>
        )}
      </td>

      {/* Columns hidden when sidebar is showing a selected stream (compact). */}
      {!compact && (
        <>
          <td className="px-2 py-2 align-middle hidden @2xl:table-cell">
            {meta ? (
              <div className="flex flex-wrap gap-1">
                {normalizeStreamTypes(meta.streamType).map(t => {
                  const color = getTagColor(tagColors[t])
                  return (
                    <DisplayTagChip
                      key={t}
                      text={t}
                      className={`inline-block text-xs leading-tight px-2 py-0.5 rounded-full border truncate max-w-full ${color.chip}`}
                      style={getTagTextureStyle(tagTextures[t], tagColors[t])}
                      onClick={selectMode ? (e) => onTagSelect('type', t, !(e.ctrlKey || e.metaKey)) : undefined}
                      actionTooltip={selectMode ? `Select all "${t}" · Ctrl-click to deselect` : undefined}
                    />
                  )
                })}
              </div>
            ) : (
              <span className="text-xs text-gray-400">—</span>
            )}
          </td>

          <td className="px-2 py-2 align-middle max-w-[240px] hidden @3xl:table-cell">
            {displayGames.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {displayGames.map(g => (
                  <DisplayTagChip
                    key={g}
                    text={g}
                    className="inline-block text-[10px] leading-tight px-1.5 py-0.5 rounded-full bg-accent-900/20 text-accent-300 border border-accent-300/30 truncate max-w-full"
                    onClick={selectMode ? (e) => onTagSelect('game', g, !(e.ctrlKey || e.metaKey)) : undefined}
                    actionTooltip={selectMode ? `Select all "${g}" · Ctrl-click to deselect` : undefined}
                  />
                ))}
              </div>
            ) : (
              <span className="text-xs text-gray-400">—</span>
            )}
          </td>

          <td className="px-2 py-2 align-middle hidden @5xl:table-cell">
            {meta?.comments ? (
              <ClampedComment text={meta.comments} maxLines={Math.max(2, Math.floor((thumbWidth * 9 / 16) / 12.5))} />
            ) : (
              <span className="text-xs text-gray-400">—</span>
            )}
          </td>

          <td className="px-2 py-2 align-middle">
            <div className={`hidden @xl:flex items-center justify-end transition-opacity ${selectMode ? 'opacity-0 pointer-events-none' : isSendingToPlayer ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
              {!hasMeta && (
                <span className="flex items-center gap-1 text-xs text-yellow-600 mr-1 shrink-0">
                  <AlertTriangle size={11} />
                  No meta
                </span>
              )}
              {/* Force the Send-to-Player tooltip closed (and its hover handlers
                  off) while the check runs: the button going disabled fires a
                  spurious mouseenter on the wrapper, and the send navigates away
                  with the streams page left mounted — an open tooltip would get
                  stuck with no mouseleave to close it. */}
              {videoCount > 0 && (
                <Tooltip content="Send to Player" open={isSendingToPlayer ? false : undefined}>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    icon={isSendingToPlayer ? <Loader2 size={12} className="animate-spin" /> : <Film size={12} />}
                    onClick={() => onSendToPlayer(folder)}
                    disabled={isSendingToPlayer}
                  />
                </Tooltip>
              )}
              {videoCount > 0 && (
                <Tooltip content="Send to Converter">
                  <Button variant="ghost" size="icon-sm" icon={<Zap size={12} />} onClick={() => onSendToConverter(folder)} />
                </Tooltip>
              )}
              <Tooltip content={hasSMThumbnail ? 'Edit Stream Manager Thumbnail' : 'Create Stream Manager Thumbnail'} shortcut="Ctrl+Shift+T">
                <Button variant="ghost" size="icon-sm" icon={<ImageIcon size={12} />} onClick={() => onOpenThumbnails(folder)} />
              </Tooltip>
            </div>
          </td>
        </>
      )}
    </tr>
  )
})

// ── Sidebar empty state: month calendar ─────────────────────────────────────

/** Month-view calendar shown in the sidebar when no stream is selected.
 *  Past streams render as gray dots under the day number; future streams
 *  as accent dots. Clicking a day with streams selects the first one. */
function SidebarMonthCalendar({
  folders,
  onSelectStream,
}: {
  folders: StreamFolder[]
  onSelectStream: (folder: StreamFolder) => void
}) {
  const today = todayStr()
  const now = useMemo(() => new Date(), [])
  const [viewYear, setViewYear] = useState(now.getFullYear())
  const [viewMonth, setViewMonth] = useState(now.getMonth()) // 0-indexed

  // Month picker (opens on month-label click)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerYear, setPickerYear] = useState(now.getFullYear())
  const pickerRef = useRef<HTMLDivElement>(null)

  // User prefs for the calendar — first day of week, week-numbers
  // column, adjacent-month days. Stored alongside other per-user UI
  // prefs in the app config and edited via the gear popover at the
  // bottom of this widget.
  const { config, updateConfig } = useStore()
  const firstDayMondayBased = config.calendarFirstDayOfWeek === 'monday'
  const showWeekNumbers = !!config.calendarShowWeekNumbers
  const showAdjacent = config.calendarShowAdjacentMonthDays !== false
  const [settingsOpen, setSettingsOpen] = useState(false)
  const settingsRef = useRef<HTMLDivElement>(null)

  // Date → folders[] index (a date can host multiple streams)
  const byDate = useMemo(() => {
    const map = new Map<string, StreamFolder[]>()
    for (const f of folders) {
      if (!f.date) continue
      const arr = map.get(f.date) ?? []
      arr.push(f)
      map.set(f.date, arr)
    }
    for (const arr of map.values()) {
      arr.sort((a, b) => a.folderName.localeCompare(b.folderName))
    }
    return map
  }, [folders])

  // Earliest stream date constrains how far back the picker can navigate.
  // Future direction is unbounded — users may have streams scheduled far
  // ahead, and an empty future month is still meaningful to plan into.
  const earliestDate = useMemo(() => {
    let min: string | null = null
    for (const f of folders) {
      if (!f.date) continue
      if (!min || f.date < min) min = f.date
    }
    return min
  }, [folders])
  const earliestY = earliestDate ? parseInt(earliestDate.slice(0, 4), 10) : null
  const earliestM = earliestDate ? parseInt(earliestDate.slice(5, 7), 10) - 1 : null

  // 6-week grid starting on the first-day-of-week column on/before the
  // 1st of the viewed month. `firstDayMondayBased` shifts the start
  // index: Sunday-first uses getDay() directly (0=Sun..6=Sat); Monday-
  // first remaps so Monday=0..Sunday=6 via `(getDay() + 6) % 7`.
  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1)
    const startDow = firstDayMondayBased ? (first.getDay() + 6) % 7 : first.getDay()
    const out: Array<{
      iso: string
      day: number
      inMonth: boolean
      isToday: boolean
      streams: StreamFolder[]
    }> = []
    for (let i = 0; i < 42; i++) {
      const d = new Date(viewYear, viewMonth, 1 - startDow + i)
      const yyyy = d.getFullYear()
      const mm = String(d.getMonth() + 1).padStart(2, '0')
      const dd = String(d.getDate()).padStart(2, '0')
      const iso = `${yyyy}-${mm}-${dd}`
      out.push({
        iso,
        day: d.getDate(),
        inMonth: d.getMonth() === viewMonth,
        isToday: iso === today,
        streams: byDate.get(iso) ?? [],
      })
    }
    return out
  }, [viewYear, viewMonth, byDate, today, firstDayMondayBased])

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  })
  const isCurrentMonth = now.getFullYear() === viewYear && now.getMonth() === viewMonth

  const prevMonthDisabled =
    earliestY !== null && (viewYear < earliestY || (viewYear === earliestY && viewMonth <= earliestM!))

  const prevMonth = () => {
    if (prevMonthDisabled) return
    if (viewMonth === 0) {
      setViewYear(viewYear - 1)
      setViewMonth(11)
    } else {
      setViewMonth(viewMonth - 1)
    }
  }
  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewYear(viewYear + 1)
      setViewMonth(0)
    } else {
      setViewMonth(viewMonth + 1)
    }
  }
  const goToToday = () => {
    const n = new Date()
    setViewYear(n.getFullYear())
    setViewMonth(n.getMonth())
  }

  const openPicker = () => {
    setPickerYear(viewYear)
    setPickerOpen(true)
  }
  const pickMonth = (y: number, m: number) => {
    setViewYear(y)
    setViewMonth(m)
    setPickerOpen(false)
  }
  const isPickerMonthDisabled = (y: number, m: number) => {
    if (earliestY === null) return false
    if (y < earliestY) return true
    if (y === earliestY && m < earliestM!) return true
    return false
  }
  const prevPickerYearDisabled = earliestY !== null && pickerYear <= earliestY

  // Close picker on outside click
  useEffect(() => {
    if (!pickerOpen) return
    const handler = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [pickerOpen])

  // Close settings popover on outside click
  useEffect(() => {
    if (!settingsOpen) return
    const handler = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [settingsOpen])

  // Day-of-week header. Sunday-first is `['S','M','T','W','T','F','S']`;
  // Monday-first rotates by one (`['M','T','W','T','F','S','S']`).
  const DOW = firstDayMondayBased
    ? ['M', 'T', 'W', 'T', 'F', 'S', 'S']
    : ['S', 'M', 'T', 'W', 'T', 'F', 'S']
  const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

  // ISO 8601 week number — the week that contains the year's first
  // Thursday is week 1. Used for the optional week-number column.
  const isoWeekNumber = (iso: string): number => {
    const d = new Date(iso + 'T00:00:00')
    // Shift to nearest Thursday so the year boundary is unambiguous.
    d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7))
    const week1 = new Date(d.getFullYear(), 0, 4)
    week1.setDate(week1.getDate() + 3 - ((week1.getDay() + 6) % 7))
    return 1 + Math.round((d.getTime() - week1.getTime()) / (7 * 24 * 60 * 60 * 1000))
  }

  return (
    <div className="flex h-full flex-col px-3 pt-3 pb-4">
      {/* Month header with nav. Relative so the picker dropdown can anchor
          below the label. */}
      <div className="relative flex items-center justify-between mb-2">
        <button
          type="button"
          onClick={prevMonth}
          disabled={prevMonthDisabled}
          className="p-1 rounded text-gray-400 hover:text-gray-200 hover:bg-white/5 transition-colors disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-gray-400"
          aria-label="Previous month"
        >
          <ChevronLeft size={14} />
        </button>
        <button
          type="button"
          onClick={openPicker}
          className="text-xs font-medium text-gray-200 hover:text-white px-2 py-0.5 rounded hover:bg-white/5 transition-colors"
        >
          {monthLabel}
        </button>
        <button
          type="button"
          onClick={nextMonth}
          className="p-1 rounded text-gray-400 hover:text-gray-200 hover:bg-white/5 transition-colors"
          aria-label="Next month"
        >
          <ChevronRight size={14} />
        </button>

        {pickerOpen && (
          <div
            ref={pickerRef}
            className="absolute top-full left-1/2 -translate-x-1/2 mt-1 z-30 bg-navy-900 border border-white/10 rounded-lg shadow-lg p-2 w-56"
          >
            {/* Year nav */}
            <div className="flex items-center justify-between mb-2">
              <button
                type="button"
                onClick={() => setPickerYear(pickerYear - 1)}
                disabled={prevPickerYearDisabled}
                className="p-1 rounded text-gray-400 hover:text-gray-200 hover:bg-white/5 transition-colors disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-gray-400"
                aria-label="Previous year"
              >
                <ChevronLeft size={14} />
              </button>
              <span className="text-xs font-medium text-gray-200">{pickerYear}</span>
              <button
                type="button"
                onClick={() => setPickerYear(pickerYear + 1)}
                className="p-1 rounded text-gray-400 hover:text-gray-200 hover:bg-white/5 transition-colors"
                aria-label="Next year"
              >
                <ChevronRight size={14} />
              </button>
            </div>
            {/* Month grid */}
            <div className="grid grid-cols-3 gap-1">
              {MONTHS_SHORT.map((m, i) => {
                const disabled = isPickerMonthDisabled(pickerYear, i)
                const isSelected = pickerYear === viewYear && i === viewMonth
                return (
                  <button
                    key={m}
                    type="button"
                    disabled={disabled}
                    onClick={() => pickMonth(pickerYear, i)}
                    className={[
                      'py-1.5 rounded text-xs transition-colors',
                      disabled
                        ? 'text-gray-700 cursor-not-allowed'
                        : isSelected
                          ? 'bg-accent-600/30 text-accent-200 border border-accent-500/40'
                          : 'text-gray-300 hover:bg-white/5',
                    ].join(' ')}
                  >
                    {m}
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* Day-of-week header row. Grid template column count flips
          between 7 (week numbers off) and 8 (week numbers on); the
          leading column when on is an empty header above the wk# col
          so the rest of the day labels stay aligned with their cells. */}
      <div className={`grid ${showWeekNumbers ? 'grid-cols-[auto_repeat(7,minmax(0,1fr))]' : 'grid-cols-7'} gap-0.5 mb-1`}>
        {showWeekNumbers && (
          <div className="text-center text-[10px] uppercase tracking-wider text-gray-600 pr-1">wk</div>
        )}
        {DOW.map((d, i) => (
          <div
            key={i}
            className="text-center text-[10px] uppercase tracking-wider text-gray-500"
          >
            {d}
          </div>
        ))}
      </div>

      {/* Day grid — same column shape as the header, rendered week-by-
          week (7 cells per row) so each row can prefix a wk-number cell
          when enabled. `flex-1 min-h-0 auto-rows-fr` fills the calendar's
          fixed height with six equal rows; the cells fill their rows
          (h-full), so the calendar height is constant regardless of the
          wk# column. */}
      <div
        className={`grid ${showWeekNumbers ? 'grid-cols-[auto_repeat(7,minmax(0,1fr))]' : 'grid-cols-7'} gap-0.5 flex-1 min-h-0 auto-rows-fr`}
      >
        {Array.from({ length: 6 }, (_, weekIdx) => {
          const weekStart = weekIdx * 7
          const weekCells = cells.slice(weekStart, weekStart + 7)
          // Keep every row mounted so the calendar stays a fixed
          // 6-row height regardless of which prefs are on. A row with
          // no in-month days (when adjacent-month rendering is off)
          // still occupies a full grid row whose height is fixed by
          // the parent's `gridAutoRows` setting — the empty spacer
          // divs inside don't need their own sizing.
          const rowHasInMonth = weekCells.some(c => c.inMonth)
          // Week number derived from the first cell of the row. ISO
          // weeks always span Monday→Sunday regardless of the user's
          // first-day-of-week preference, so the number is consistent
          // even when the visible row starts on Sunday. Skip the
          // number only when the row would be visually blank (no
          // in-month days AND adjacent-day rendering is off) — when
          // adjacent days ARE rendered the row has visible content
          // so the week number belongs there too.
          const wkNum = showWeekNumbers && (rowHasInMonth || showAdjacent) ? isoWeekNumber(weekCells[0].iso) : null
          // Fragment needs a key, so use the long-form Fragment. The
          // file imports named hooks from react (no default `React`),
          // so referencing `React.Fragment` here would be undefined —
          // import Fragment by name instead.
          return (
            <Fragment key={weekIdx}>
              {showWeekNumbers && (
                <div className="flex items-center justify-end pr-1 text-[10px] tabular-nums text-gray-600">
                  {wkNum}
                </div>
              )}
              {weekCells.map((c) => {
          // Hide leading/trailing adjacent-month cells if the user
          // turned that off — keep the grid slot so columns stay
          // aligned with the day-of-week header.
          if (!c.inMonth && !showAdjacent) {
            // Empty spacer occupies the grid slot; the row's height comes
            // from the grid's `auto-rows-fr`, so blank and populated rows
            // share the same footprint.
            return <div key={c.iso} />
          }
          const has = c.streams.length > 0
          const isFuture = c.iso > today
          // Match the upcoming-stream badge color from the list rows
          // (bg-teal-900/30 + text-teal-400) so the two surfaces read as
          // the same status at a glance.
          const dotColor = isFuture ? 'bg-teal-400' : 'bg-gray-400'
          const dayNumberClass = c.isToday
            ? 'text-accent-300 font-semibold'
            : !c.inMonth
              ? 'text-gray-600'
              : has
                ? 'text-gray-200'
                : 'text-gray-400'

          const cell = (
            <button
              type="button"
              disabled={!has}
              onClick={() => has && onSelectStream(c.streams[0])}
              // Fill the grid row. The grid is `flex-1 auto-rows-fr` inside the
              // fixed-height calendar, so the six rows divide the available
              // height evenly — no container query needed (it was a source of a
              // Chromium paint glitch when the sibling out-of-sync panel
              // reflowed). Height stays constant since the calendar box is fixed.
              className={[
                'relative w-full h-full flex items-center justify-center rounded transition-colors',
                has ? 'cursor-pointer hover:bg-white/10' : 'cursor-default',
                c.isToday ? 'ring-1 ring-accent-500/50' : '',
              ].join(' ')}
            >
              <span className={`text-xs leading-none ${dayNumberClass}`}>{c.day}</span>
              {has && (
                // One dot per stream on this day. Cap at 4 to keep the
                // row fitting; the tooltip lists exact titles. Archived
                // streams get a 1px green ring (matching the archive
                // badge's icon color from the list rows). Ring is used
                // instead of border so the dot's layout size doesn't
                // change — unringed neighbors stay aligned.
                <span className="absolute bottom-1 left-1/2 -translate-x-1/2 flex items-center gap-0.5">
                  {c.streams.slice(0, 4).map((f) => {
                    const archived = !!f.meta?.archived
                    return (
                      <span
                        key={f.relativePath}
                        className={`w-1.5 h-1.5 rounded-full ${dotColor} ${archived ? 'ring-1 ring-green-400' : ''}`}
                      />
                    )
                  })}
                </span>
              )}
            </button>
          )

          if (!has) {
            return (
              <div key={c.iso} className="flex items-center justify-center">
                {cell}
              </div>
            )
          }

          // Single stream: read-only tooltip (just the title).
          // Multiple streams: interactive tooltip — each row is a button
          // that picks that stream, so the user can choose between
          // them rather than being locked into the default first-click.
          const multi = c.streams.length > 1
          const tooltipContent = multi ? (
            <div className="flex flex-col gap-0.5 -mx-2 -my-1.5 py-1">
              {c.streams.map((f) => {
                const title = renderStreamTitle(f, folders)
                return (
                  <button
                    key={f.relativePath}
                    type="button"
                    onClick={() => onSelectStream(f)}
                    className="text-left text-xs text-gray-100 hover:bg-white/10 rounded px-2 py-1 truncate max-w-[260px] transition-colors"
                  >
                    {title}
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="text-xs text-gray-100 truncate max-w-[240px]">
              {renderStreamTitle(c.streams[0], folders)}
            </div>
          )

          return (
            <Tooltip key={c.iso} content={tooltipContent} side="top" interactive={multi}>
              {cell}
            </Tooltip>
          )
              })}
            </Fragment>
          )
        })}
      </div>

      {/* Footer: centered "Go to today" with the calendar-settings gear
          floated to the right edge. The gear is absolutely positioned
          so its width doesn't push the Button off-center. */}
      <div ref={settingsRef} className="relative mt-3 flex justify-center">
        <Button
          variant="secondary"
          size="sm"
          onClick={goToToday}
          disabled={isCurrentMonth}
        >
          Go to today
        </Button>
        <Tooltip content="Calendar settings" side="left" triggerClassName="absolute right-0 top-1/2 -translate-y-1/2 inline-flex">
          <button
            type="button"
            onClick={() => setSettingsOpen(v => !v)}
            className={`p-1.5 rounded transition-colors ${
              settingsOpen
                ? 'bg-white/10 text-gray-200'
                : 'text-gray-400 hover:text-gray-200 hover:bg-white/5'
            }`}
            aria-label="Calendar settings"
          >
            <SettingsIcon size={14} />
          </button>
        </Tooltip>
        {settingsOpen && (
          // Anchored to both edges of the footer (which is bounded by
          // the calendar widget's px-3 inset, same as the day grid),
          // so the popover's width naturally matches the calendar
          // content width regardless of the sidebar's overall width.
          <div className="absolute top-full left-0 right-0 mt-1.5 z-20 bg-navy-900 border border-white/10 rounded-lg shadow-lg p-2.5 flex flex-col gap-2.5">
            {/* First day of week — two-button segmented control */}
            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-medium uppercase tracking-wider text-gray-400">First day of week</span>
              <div className="flex bg-navy-800 border border-white/5 rounded overflow-hidden">
                {(['sunday', 'monday'] as const).map(opt => {
                  const selected = (config.calendarFirstDayOfWeek || 'sunday') === opt
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => updateConfig({ calendarFirstDayOfWeek: opt })}
                      className={`flex-1 py-1 text-xs capitalize transition-colors ${
                        selected ? 'bg-accent-600/25 text-accent-200' : 'text-gray-400 hover:text-gray-200 hover:bg-white/5'
                      }`}
                    >
                      {opt}
                    </button>
                  )
                })}
              </div>
            </div>
            <Checkbox
              checked={showWeekNumbers}
              onChange={v => updateConfig({ calendarShowWeekNumbers: v })}
              label="Show week numbers"
            />
            <Checkbox
              checked={showAdjacent}
              onChange={v => updateConfig({ calendarShowAdjacentMonthDays: v })}
              label="Show days from adjacent months"
            />
          </div>
        )}
      </div>
    </div>
  )
}

// ── Sidebar detail ──────────────────────────────────────────────────────────

/** Meta fields excluded from the detail-sidebar undo/redo history. These are
 *  system snapshots / non-input actions rather than user field edits: push
 *  state, broadcast link, thumbnail selection, and the retired ytGameTitle
 *  auto-sync. A partial touching ANY of these is treated as a system/bulk
 *  write and isn't recorded — which also drops mixed writes like
 *  Pull-from-YouTube (it carries ytLastPushed* keys) out of the user's undo
 *  timeline, where reverting it would be surprising. */
const META_HISTORY_SKIP = new Set<string>([
  'ytVideoId', 'ytGameTitle', 'ytThumbnailPushedHash', 'studioFieldReminder',
  'ytLastPushedTitle', 'ytLastPushedDescription', 'ytLastPushedTags',
  'ytLastPushedCategoryId', 'ytLastPushedDate', 'ytLastPushedScheduledTime',
  'ytLastPushedPrivacy', 'preferredThumbnail', 'smThumbnail', 'smThumbnailTemplate',
  'videoMap',
])

/** All sidebar content when an item is selected. Extracted so the empty
 *  state stays cleanly separated and the metadata + action layout can
 *  evolve independently. */
function SidebarDetail({
  folder, folders, prevEpisode, nextEpisode, seriesEpisodes, onPickEpisode, prevStream, nextStream, onPickStream, onClose, onUpdateMeta: onUpdateMetaRaw, onUpdateMetaFor, cloudSyncActive,
  allGames, allStreamTypes, tagColors, tagTextures, onNewStreamType, onReschedule, onNewEpisode, onOffload, onPinLocal, onArchive, isArchiving,
  thumbsKey, onDeleteThumbnail,
  ytBroadcasts, ytVods, setYtVods, setYtBroadcasts, onLinkedVideoGone, broadcastLinks, ytBroadcastsLoading, onLoadAllVods, ytVodList, defaultBroadcastTime, claudeEnabled,
  onSendFileToPlayer, onSendFileToConverter, onSendFilesToConverter, onSendFilesToCombine, allowFileImport, filesGridRef, onFilesDeleted, onOpenFolder, onOpenThumbnails, onDelete, deleteBlockReason, fileHighlight, linkedVideoMissing, netProblem,
  onPushToYoutube, onPushToTwitch, ytConnected, ytCategories, ytQuota, twConnected, twitchChannel, setTwitchChannel, banners, onDismissBanner, onMissingYtCategory,
  onSuggestCategoryRename,
  ytTitleTemplates, ytDescTemplates, ytTagTemplates, twitchTagTemplates,
  onSaveYtTitleTemplate, onSaveYtDescTemplate, onSaveYtTagsTemplate, onSaveTwitchTagsTemplate,
  gameTagsLinks,
}: {
  folder: StreamFolder
  folders: StreamFolder[]
  prevEpisode: StreamFolder | null
  nextEpisode: StreamFolder | null
  /** Full sibling list (current stream + every other stream in the
   *  same game + season, sorted by episode number). Drives the
   *  jump-to-episode picker in the sidebar header. */
  seriesEpisodes: StreamFolder[]
  onPickEpisode: (f: StreamFolder) => void
  /** Adjacent streams in the visible list (PLR-27), for the header's
   *  prev/next stream buttons; null at either end. */
  prevStream: StreamFolder | null
  nextStream: StreamFolder | null
  onPickStream: (f: StreamFolder) => void
  onClose: () => void
  onUpdateMeta: (partial: Partial<StreamMeta>) => Promise<void> | void
  /** Targeted meta write for ASYNC handlers, keyed by the canonical stream
   *  key (relativePath). onUpdateMeta resolves its target through a
   *  render-rebound ref, so a write issued after an await lands on whichever
   *  stream is selected when the promise settles — the create-broadcast flow
   *  wrote its new ytVideoId to the wrong stream if the user clicked another
   *  row mid-flight. Handlers that await capture streamKeyRef.current at
   *  entry and write through this instead. */
  onUpdateMetaFor: (streamKey: string, partial: Partial<StreamMeta>) => Promise<void> | void
  cloudSyncActive: boolean
  allGames: string[]
  allStreamTypes: string[]
  tagColors: Record<string, string>
  tagTextures: Record<string, string>
  /** Called when a stream type that isn't in the global tagColors map
   *  is entered inline. Persists the new tag with an auto-picked color
   *  so it's available in the autocomplete pool and the Manage Tags
   *  surface — without this, inline-added types are invisible to those
   *  flows. */
  onNewStreamType: (tag: string) => void
  /** When the date dot is showing a direction at the moment of click,
   *  pass it through so the modal can switch into pull / conflict
   *  mode. Normal-edit case passes undefined. */
  onReschedule: (dateDirection?: 'local' | 'remote' | 'both' | 'unknown') => void
  onNewEpisode: () => void
  onOffload: () => void
  onPinLocal: () => void
  onArchive: () => void
  isArchiving: boolean
  /** Cache-busting key for ThumbImage so renamed/swapped thumbnail
   *  files re-fetch instead of serving the cached image. */
  thumbsKey: number
  /** Trash a single thumbnail file. Clears the preferred-thumbnail
   *  meta key if this was the preferred one, then reloads. */
  onDeleteThumbnail: (filePath: string) => Promise<void> | void
  // ── Broadcast picker plumbing ──
  ytBroadcasts: LiveBroadcast[]
  ytVods: LiveBroadcast[]
  /** Lets the picker section seed an unknown linked-VOD into the page-
   *  level VODs list once we fetch it for display, OR a freshly-pasted
   *  YouTube URL's resolved video. */
  setYtVods: React.Dispatch<React.SetStateAction<LiveBroadcast[]>>
  /** Lets the create-broadcast flow prepend a newly-scheduled broadcast
   *  to the upcoming list so the picker dropdown shows it immediately. */
  setYtBroadcasts: React.Dispatch<React.SetStateAction<LiveBroadcast[]>>
  /** The linked id answered nothing on a by-id lookup: it is gone on
   *  YouTube (STR-52). The page drops it from the pools and marks it. */
  onLinkedVideoGone: (id: string) => void
  broadcastLinks: BroadcastLinkRef[]
  ytBroadcastsLoading: boolean
  /** Brings the VOD list up to date for the link modal (STR-39). */
  onLoadAllVods: () => void
  /** Where that list stands, for the modal's status line. */
  ytVodList: VodListState
  /** Default time-of-day (24h "HH:MM") pre-filled in the create-broadcast
   *  form. From config.defaultBroadcastTime. */
  defaultBroadcastTime: string
  /** True when a Claude API key is configured. Drives whether the
   *  title/description fields wire up Ctrl+Space AI suggestions. */
  claudeEnabled: boolean
  /** Open / send one specific file — used by the files grid's per-file actions. */
  onSendFileToPlayer: (path: string) => void
  onSendFileToConverter: (path: string) => void
  onSendFilesToConverter: (paths: string[]) => void
  onSendFilesToCombine: (paths: string[]) => void
  /** Folder-per-stream only — enables the files grid's import tile/drop. */
  allowFileImport: boolean
  filesGridRef: React.Ref<FilesGridHandle>
  /** Grid files were trashed — parent drops them from folder state in place. */
  onFilesDeleted: (paths: string[]) => void
  onOpenFolder: () => void
  /** Open the thumbnail editor for the current stream. The optional
   *  variantOrdinal lets the carousel's per-image edit buttons open
   *  the specific alternative the user clicked from instead of
   *  always defaulting to the preferred one. */
  onOpenThumbnails: (variantOrdinal?: number) => void
  onDelete: () => void
  /** Why this stream can't be deleted right now (in use), or null. */
  deleteBlockReason: string | null
  /** File to flash in the media grid (tooltip row click). Token re-triggers. */
  fileHighlight: { path: string; token: number } | null
  /** True when the linked YouTube video was queried and no longer exists —
   *  the link section shows a warning + Unlink instead of privacy/time. */
  linkedVideoMissing: boolean
  /** Page-level network problem: 'offline' pauses all pushes, 'yt'
   *  pauses only YouTube pushes (Twitch is unaffected). */
  netProblem: null | 'offline' | 'yt'
  onPushToYoutube: (customThumbPath: string | null, newScheduledStartTime?: string, linkedIdOverride?: string) => Promise<void> | void
  onPushToTwitch: () => Promise<{ categoryApplied: boolean } | void> | void
  ytConnected: boolean
  /** YouTube video categories list (session-cached at the page level
   *  and reused across sidebar opens). Drives the Category dropdown in
   *  the YouTube section and supplies the assignable filter so the user
   *  can't pick a category YouTube would reject. */
  ytCategories: { id: string; title: string; assignable: boolean }[]
  /** YouTube API quota state — drives the soft-block on push/pull and
   *  the auto-refresh pause. Page-level state shared so both the
   *  per-stream effects and the page-level bulk-refresh see the same
   *  truth. */
  ytQuota: { exceeded: boolean; resetsAt: string | null }
  twConnected: boolean
  /** Cached Twitch channel snapshot, fetched once on connect. The
   *  Push to Twitch button compares local meta against this to decide
   *  whether it has anything to push. Null means "not fetched yet" —
   *  treated as "might need push" so we don't lock the user out. */
  twitchChannel: { title: string; gameName: string; tags: string[] } | null
  /** Lets the push handler optimistically update the cache to the
   *  pushed values after a successful update, so the button
   *  immediately disables without a fetch roundtrip. */
  setTwitchChannel: React.Dispatch<React.SetStateAction<{ title: string; gameName: string; tags: string[] } | null>>
  /** Filtered (per-current-folder) banners. Page-level state is the
   *  full array tagged with `folderPath`; the parent filters before
   *  passing so banners emitted from a previous stream don't surface
   *  if a push completes after the user switched. */
  banners: { id: string; streamKey: string; type: 'success' | 'error'; message: string; action?: { url: string; label: string } }[]
  onDismissBanner: (id: string) => void
  /** Fires when the user clicks Push to YouTube but `meta.ytCategoryId`
   *  is empty. The sidebar handles the scroll-into-view + focus on its
   *  own ref; the page hook is for the user-facing banner (which lives
   *  at the page level so its folderPath tagging stays consistent). */
  onMissingYtCategory: () => void
  /** Page-level hook for surfacing the post-push category-rename prompt
   *  modal. The sidebar detects the local-vs-canonical divergence (it
   *  has both values in hand right after the refetch) but the modal is
   *  hosted at page level since the global rename touches every folder
   *  and re-keys tagColors/tagTextures — work the page already owns.
   *  The page also gates the call against the user's "don't ask again"
   *  setting before showing anything. */
  onSuggestCategoryRename: (sent: string, canonical: string) => void
  ytTitleTemplates: Array<{ id: string; name: string; template: string }>
  ytDescTemplates: Array<{ id: string; name: string; description: string }>
  ytTagTemplates: Array<{ id: string; name: string; tags: string[] }>
  twitchTagTemplates: Array<{ id: string; name: string; tags: string[] }>
  /** Page-level save-as-template handlers. Each persists the new
   *  template and returns its id; the sidebar then marks that id as
   *  active so the user's brand-new template is immediately bound. */
  onSaveYtTitleTemplate: (name: string, value: string) => Promise<string>
  onSaveYtDescTemplate: (name: string, value: string) => Promise<string>
  onSaveYtTagsTemplate: (name: string, tags: string[]) => Promise<string>
  onSaveTwitchTagsTemplate: (name: string, tags: string[]) => Promise<string>
  /** Game-tag → YT tag template id map. When the stream gains a primary
   *  game and YT tags are still empty, the linked template's tags are
   *  auto-seeded. Skip-silently semantics: never overwrites non-empty
   *  ytTags. */
  gameTagsLinks: Record<string, string>
}) {
  const meta = folder.meta

  // ── Undo/redo for the sidebar's editable fields ───────────────────────────
  // One linear history shared across every input in the detail sidebar (tags,
  // title, tagline, description, season/episode, category, sync toggles, …).
  // `recordedUpdateMeta` shadows the raw onUpdateMeta prop so every user edit
  // flows through here and snapshots the prior value; system/bulk writes are
  // skipped via META_HISTORY_SKIP, and the template auto-apply effects bypass
  // recording entirely by going through `onUpdateMetaRef` (wired to the raw
  // prop below). Keyboard-only: Ctrl+Z undo, Ctrl+Shift+Z / Ctrl+Y redo.
  const sidebarRootRef = useRef<HTMLDivElement>(null)
  // The sidebar body scrolls; its tag chips reorder by native drag, so a
  // chip dragged near the top or bottom edge scrolls it (style guide, drag
  // in scrollable containers).
  const sidebarScrollRef = useRef<HTMLDivElement>(null)
  useDragAutoScroll(sidebarScrollRef)
  // Read once near the top: the series auto-promotion effect below and the
  // AI-suggestion gating further down both need it, and a const declared
  // after an effect cannot sit in that effect's dependency list.
  const { config: appConfig } = useStore()
  // "Number episodes automatically" (Settings, Streams). Off leaves the
  // episode field empty wherever the app would have filled it; the user
  // numbers by hand. Season carry-over is unaffected. The setting had no
  // reader from the initial commit until 2026-10-06.
  const autoNumberEpisodes = appConfig.checkEpisodeIteration !== false
  const metaRef = useRef(meta)
  useEffect(() => { metaRef.current = meta })
  // Current stream's canonical key (relativePath — unique in both modes;
  // folderPath is shared by every dump-mode stream), always fresh at event
  // time. Async handlers capture this at ENTRY (before their first await)
  // and pass it to onUpdateMetaFor so late-settling writes stay pinned to
  // the stream the user acted on — reading it (or the render-rebound
  // onUpdateMeta) AFTER an await would target whichever stream is selected
  // by then.
  const streamKeyRef = useRef(folder.relativePath)
  useEffect(() => { streamKeyRef.current = folder.relativePath })
  const onUpdateMetaForRef = useRef(onUpdateMetaFor)
  useEffect(() => { onUpdateMetaForRef.current = onUpdateMetaFor })
  // The parent passes a fresh inline onUpdateMeta arrow each render; route
  // through a ref so the wrappers below stay reference-stable (which also
  // keeps every downstream callback that depends on `onUpdateMeta` stable).
  const onUpdateMetaRawRef = useRef(onUpdateMetaRaw)
  useEffect(() => { onUpdateMetaRawRef.current = onUpdateMetaRaw })
  // Studio-task reminder (STR-14): tick one re-render when the armed
  // reminder's quiet window elapses while the sidebar stays open —
  // otherwise the row would only appear on the next unrelated render.
  const [, bumpStudioRemTick] = useState(0)
  useEffect(() => {
    const rem = meta?.studioFieldReminder
    if (!rem || rem.dismissedAt || rem.videoId !== meta?.ytVideoId) return
    const remaining = STUDIO_REMINDER_DELAY_MS - (Date.now() - rem.pushedAt)
    if (remaining <= 0) return
    const t = setTimeout(() => bumpStudioRemTick(n => n + 1), remaining + 250)
    return () => clearTimeout(t)
  }, [meta?.studioFieldReminder, meta?.ytVideoId])
  // Done = per-video-id, forever. Raw write: reminder state is system
  // bookkeeping, not an undoable user edit (also in META_HISTORY_SKIP).
  const dismissStudioReminder = useCallback(() => {
    const rem = metaRef.current?.studioFieldReminder
    if (!rem) return
    onUpdateMetaRawRef.current({ studioFieldReminder: { ...rem, dismissedAt: Date.now() } })
  }, [])
  const metaUndoRef = useRef<{ before: Partial<StreamMeta>; after: Partial<StreamMeta> }[]>([])
  const metaRedoRef = useRef<{ before: Partial<StreamMeta>; after: Partial<StreamMeta> }[]>([])
  // Fresh history per stream — undoing into another stream's edits would be
  // meaningless and the before-snapshots wouldn't match.
  useEffect(() => { metaUndoRef.current = []; metaRedoRef.current = [] }, [folder.folderPath])

  const recordedUpdateMeta = useCallback((partial: Partial<StreamMeta>) => {
    const keys = Object.keys(partial)
    if (keys.length > 0 && !keys.some(k => META_HISTORY_SKIP.has(k))) {
      const m = metaRef.current as unknown as Record<string, unknown> | undefined
      const before: Record<string, unknown> = {}
      for (const k of keys) before[k] = m?.[k]
      metaUndoRef.current.push({ before: before as Partial<StreamMeta>, after: { ...partial } })
      metaRedoRef.current = []
    }
    return onUpdateMetaRawRef.current(partial)
  }, [])
  const onUpdateMeta = recordedUpdateMeta

  const undoMeta = useCallback(() => {
    const entry = metaUndoRef.current.pop()
    if (!entry) return
    metaRedoRef.current.push(entry)
    onUpdateMetaRawRef.current(entry.before)
  }, [])
  const redoMeta = useCallback(() => {
    const entry = metaRedoRef.current.pop()
    if (!entry) return
    metaUndoRef.current.push(entry)
    onUpdateMetaRawRef.current(entry.after)
  }, [])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      const k = e.key.toLowerCase()
      const isUndo = k === 'z' && !e.shiftKey
      const isRedo = k === 'y' || (k === 'z' && e.shiftKey)
      if (!isUndo && !isRedo) return
      // Scope to the sidebar — only act when focus is inside it. This also
      // covers the streams page being hidden behind another page: hiding it
      // (display:none) blurs the focused field, so focus leaves the sidebar
      // and we don't hijack Ctrl+Z on the player/thumbnail pages.
      const root = sidebarRootRef.current
      if (!root || !root.contains(document.activeElement)) return
      // Defer to native text undo/redo while actively editing: a text input
      // with content, or any contenteditable (the title / description chip
      // editors). An *empty* tag input still routes here, so Ctrl+Z right
      // after committing a tag undoes that tag.
      const ae = document.activeElement as HTMLElement | null
      if (ae) {
        if (ae.isContentEditable) return
        if ((ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA') && (ae as HTMLInputElement).value !== '') return
      }
      e.preventDefault()
      if (isUndo) undoMeta()
      else redoMeta()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [undoMeta, redoMeta])

  const title = renderStreamTitle(folder, folders)
  const videoCount = folder.videoCount
  // Ref to the YT Category <select> so the soft-block on push (when
  // the user hasn't picked a category) can scroll it into view and
  // focus it, drawing attention to the missing field.
  const ytCategorySelectRef = useRef<HTMLSelectElement>(null)
  // Convenience destructure — used in the YT push/pull soft-blocks and
  // the auto-refresh skip.
  const quotaExceeded = ytQuota.exceeded

  // Title's template binding lives in meta (`ytTitleTemplateId`) so it
  // survives stream switches and app restarts. Description / tag template
  // selections stay ephemeral for now (the user only asked for title to
  // persist; can lift those later if it turns out to be useful).
  const titleTplId = meta?.ytTitleTemplateId ?? ''
  const twitchTitleTplId = meta?.twitchTitleTemplateId ?? ''
  const tagsTplId = meta?.ytTagsTemplateId ?? ''
  const twitchTagsTplId = meta?.twitchTagsTemplateId ?? ''
  const [descTplId, setDescTplId] = useState('')

  // Auto-fill the {game} field (ytGameTitle) from the *selected* Topic/
  // Game tag (the one with the ring indicator in the chip row). Source
  // of truth is `resolvePrimaryGame`, which prefers `meta.primaryGame`
  // when it's still present in `games[]` and falls back to `games[0]`
  // otherwise — same value the Twitch push uses, so the YT title
  // template's {game} merge field and the Twitch category stay aligned.
  // The "already equal" guard prevents a no-op write churn when the
  // games array reference shifts due to an unrelated meta refresh.
  useEffect(() => {
    const primary = resolvePrimaryGame(meta)
    if (!primary) return
    if (meta?.ytGameTitle === primary) return
    onUpdateMeta({ ytGameTitle: primary })
  }, [meta?.games, meta?.primaryGame, meta?.ytGameTitle, onUpdateMeta])

  // Merge-field substitution values, derived from the current folder's
  // meta. Matches the StreamsPage names exactly so existing user templates
  // ({game}, {season}, {episode}, etc.) keep working as the page switches.
  // `{season_links}` is NOT in this map — it's resolved separately inside
  // applyDescTemplate at template-pick time since it's async (walks all
  // folders and can hit the YouTube API for missing titles).
  const mergeFields = useMemo<Record<string, string>>(
    () => buildYtTitleMergeFields(meta, folder, folders),
    [folder, meta, folders],
  )
  // Stable set + imperative-insert handle for the chip editor + picker
  // below. Set is stable per component instance (the key list is a
  // module-level constant), so a useMemo with empty deps is fine.
  const titleMergeKeySet = useMemo(
    () => new Set<string>(YT_TITLE_KNOWN_KEYS as readonly string[]),
    [],
  )
  // Series-specific keys collapse to '' on standalone streams (see
  // buildYtTitleMergeFields), so chips/picker entries for those keys
  // are flagged or hidden when the stream is standalone. `standalone`
  // is a plain boolean → stable dep across renders.
  const standalone = isStandalone(meta)
  const titleInapplicableKeySet = useMemo(
    () => standalone
      ? new Set<string>(['season', 'episode', 'total_episodes'])
      : new Set<string>(),
    [standalone],
  )
  const titlePickerKeys = useMemo(
    () => standalone
      ? YT_TITLE_MERGE_KEYS.filter(k => k !== 'season' && k !== 'episode' && k !== 'total_episodes')
      : YT_TITLE_MERGE_KEYS,
    [standalone],
  )
  const titleInsertRef = useRef<((text: string) => void) | null>(null)
  // Separate insert handle for the Twitch title's chip editor (shown
  // only when the user unchecks "Same as YouTube title"). Shares the
  // same merge-key + inapplicable sets as the YT title.
  const twitchTitleInsertRef = useRef<((text: string) => void) | null>(null)

  // Description chip editor: same merge keys as the title plus {season_links}
  // (the multi-line prior-episodes list, series-only).
  const descMergeKeySet = useMemo(
    () => new Set<string>([...YT_TITLE_KNOWN_KEYS, 'season_links']),
    [],
  )
  const descInapplicableKeySet = useMemo(
    () => standalone
      ? new Set<string>(['season', 'episode', 'total_episodes', 'season_links'])
      : new Set<string>(),
    [standalone],
  )
  const descPickerKeys = useMemo(
    () => standalone
      ? YT_TITLE_MERGE_KEYS.filter(k => k !== 'season' && k !== 'episode' && k !== 'total_episodes')
      : [...YT_TITLE_MERGE_KEYS, 'season_links'],
    [standalone],
  )
  const descInsertRef = useRef<((text: string) => void) | null>(null)
  // Edit ⇄ preview toggle for the description. Edit shows value-rendering
  // chips and is editable; preview shows the fully-resolved plain text,
  // read-only. Default to edit.
  const [descPreview, setDescPreview] = useState(false)
  // Manual drag-resize height for the description field, lifted here so it
  // persists across the edit⇄preview toggle (both elements apply it). `null`
  // = auto-grow. Reset when switching streams.
  const [descHeight, setDescHeight] = useState<number | null>(null)
  useEffect(() => { setDescHeight(null) }, [folder.folderPath])
  const descPreviewRef = useRef<HTMLDivElement>(null)

  // Hoist onUpdateMeta into a ref so other effects below can call it
  // without re-running every time the parent re-renders (the parent
  // passes an inline arrow each time, so it isn't reference-stable).
  // Wired to the RAW prop, not the recording wrapper: the template
  // auto-apply effects that use this ref shouldn't create undo entries.
  const onUpdateMetaRef = useRef(onUpdateMetaRaw)
  useEffect(() => { onUpdateMetaRef.current = onUpdateMetaRaw })

  // {season_links} is the one async merge field — resolve it once here (walks
  // siblings, can hit the YT API) and reuse it for both the chip display and
  // the baked output. Re-resolves on stream-open + this stream's series-field
  // edits; `folders` is read via closure (excluded from deps) so unrelated meta
  // writes don't trigger constant re-resolves.
  //
  // KEYED to the stream it was resolved for: this component is one persistent
  // instance, so after a stream switch the previous stream's links linger
  // until the new resolve lands — the bake below used to run in that window
  // and write stream A's episode list (or blanks) into stream B's saved
  // description. Consumers treat a key mismatch as "not ready" and the bake
  // stands down.
  const [descSeasonLinks, setDescSeasonLinks] = useState<{ streamKey: string; text: string } | null>(null)
  useEffect(() => {
    if (isStandalone(meta)) { setDescSeasonLinks({ streamKey: folder.relativePath, text: '' }); return }
    let cancelled = false
    computeSeasonLinks(
      folders,
      meta?.ytGameTitle?.trim() || meta?.games?.[0] || folder.detectedGames?.[0] || '',
      meta?.ytSeason || '1',
      folder.date,
    ).then(links => { if (!cancelled) setDescSeasonLinks({ streamKey: folder.relativePath, text: links }) })
      // Resolve failure (quota, offline): leave the stale/absent entry in
      // place — the key mismatch keeps the bake frozen, preserving the
      // last-saved description instead of baking blanks.
      .catch(() => {})
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta?.isSeries, meta?.ytGameTitle, meta?.games, meta?.ytSeason, folder.relativePath, folder.date])
  const seasonLinksText = descSeasonLinks?.streamKey === folder.relativePath ? descSeasonLinks.text : ''

  // Token → resolved-value map for the description chips: the sync title merge
  // fields plus the async-resolved {season_links}. Memoized so the chip editor
  // only rebuilds chips when a value actually changes.
  const descResolvedValues = useMemo(() => {
    const map = new Map<string, string>(Object.entries(mergeFields))
    map.set('season_links', seasonLinksText)
    return map
  }, [mergeFields, seasonLinksText])

  // Editable raw body + its baked output. Baking is synchronous: substitute the
  // pre-resolved {season_links}, then the sync merge fields. The baked value is
  // what's pushed + compared by the out-of-sync check (meta.ytDescription).
  const descBody = meta?.ytDescriptionTemplate ?? meta?.ytDescription ?? ''
  // Links are "ready" when the body doesn't use them, or the resolved set
  // belongs to THIS stream. The disk-write effect below stands down until
  // then — baking with a mismatched set wrote the previous stream's episode
  // links (or blanks, mid-resolve) into this stream's ytDescription.
  const seasonLinksReady = !/\{season_links\}/.test(descBody)
    || descSeasonLinks?.streamKey === folder.relativePath
  const descBaked = useMemo(
    () => applyMergeFields(descBody.replace(/\{season_links\}/g, seasonLinksText), mergeFields),
    [descBody, seasonLinksText, mergeFields],
  )
  // True when the body contains at least one known merge-field token (i.e. a
  // chip). Without any, the preview would be identical to the editor, so the
  // edit⇄preview toggle is hidden.
  const descHasChips = useMemo(() => {
    const re = /\{(\w+)\}/g
    let m: RegExpExecArray | null
    while ((m = re.exec(descBody)) !== null) {
      if (descMergeKeySet.has(m[1])) return true
    }
    return false
  }, [descBody, descMergeKeySet])
  // Write the baked output to meta.ytDescription whenever it diverges — but only
  // once the stream has adopted the template model (ytDescriptionTemplate set).
  // Legacy streams keep their stored resolved text untouched until first edit.
  // `descBody` reads the template (not ytDescription) when present, so the write
  // can't feed back into descBaked — no loop.
  useEffect(() => {
    if (meta?.ytDescriptionTemplate === undefined) return
    if (!seasonLinksReady) return
    if (descBaked !== (meta?.ytDescription ?? '')) onUpdateMetaRef.current({ ytDescription: descBaked })
  }, [descBaked, meta?.ytDescriptionTemplate, meta?.ytDescription, seasonLinksReady])

  // One-shot series auto-detect on first game-add. Only fires for streams
  // explicitly marked `seriesAutoDetectPending: true` at creation (the
  // regular "New stream" path) — existing legacy streams (no flag) are
  // left alone. Once a game tag exists, we look across all other folders
  // for siblings of the same game that are already series (explicit
  // `isSeries: true` OR legacy with a non-empty `ytEpisode` field, which
  // is the strongest signal that the legacy stream was actually being
  // used as a series). Match → bump this stream to series; no match →
  // leave standalone. Either way, clear the pending flag so the effect
  // never re-fires.
  // Derive the season + next episode this stream should inherit if it belongs
  // to an existing series for `primaryGame`. Returns null when no qualifying
  // sibling exists (same game, and either explicitly a series or a legacy
  // stream that was used as one — has an episode number). Season comes from
  // the most-recently-dated sibling (the series being continued); episode is
  // the next number for that game+season strictly before this stream's date.
  const computeSeriesNumbers = useCallback((primaryGame: string): { ytSeason: string; ytEpisode: string } | null => {
    const trimmed = primaryGame.trim()
    if (!trimmed) return null
    // Primary-only match: a stream where this game is a secondary tag is a
    // different series — it must neither promote this stream to series nor
    // feed the episode count.
    const siblings = folders.filter(f =>
      f.folderPath !== folder.folderPath &&
      !f.isMissing &&
      isPrimaryGameOf(f, trimmed) &&
      (f.meta?.isSeries === true || (f.meta?.isSeries === undefined && !!f.meta?.ytEpisode))
    )
    if (siblings.length === 0) return null
    const latest = siblings.reduce((a, b) => (b.date > a.date ? b : a))
    const season = latest.meta?.ytSeason || '1'
    const others = folders.filter(f => f.folderPath !== folder.folderPath)
    const episode = String(detectEpisodeNumber(others, primaryGame, season, folder.date))
    return { ytSeason: season, ytEpisode: episode }
  }, [folders, folder.folderPath, folder.date])

  useEffect(() => {
    if (!meta?.seriesAutoDetectPending) return
    const primary = resolvePrimaryGame(meta) || meta?.games?.[0]
    if (!primary) return
    const nums = computeSeriesNumbers(primary)
    if (!nums) {
      onUpdateMetaRef.current({ isSeries: false, seriesAutoDetectPending: undefined })
      return
    }
    // Match → promote to series and fill season/episode (without clobbering
    // anything the user already typed). Clear the pending flag either way.
    const update: Partial<StreamMeta> = { isSeries: true, seriesAutoDetectPending: undefined }
    if (!meta?.ytSeason) update.ytSeason = nums.ytSeason
    if (!meta?.ytEpisode && autoNumberEpisodes) update.ytEpisode = nums.ytEpisode
    onUpdateMetaRef.current(update)
  }, [meta?.seriesAutoDetectPending, meta?.games, meta?.ytSeason, meta?.ytEpisode, folder.folderPath, folders, computeSeriesNumbers, autoNumberEpisodes])

  // Auto-apply a linked YT tags template when a stream gains its first
  // game tag. Fires when the *primary game* transitions from absent to
  // present and only when `meta.ytTags` is currently empty (skip-silently
  // semantics — manual edits never get clobbered). Tracked per-folder
  // via a ref so switching between streams doesn't re-fire it for
  // a stream that already had its primary at mount.
  const prevPrimaryGameRef = useRef<{ streamKey: string; primary: string } | null>(null)
  useEffect(() => {
    const primary = meta?.games?.[0] ?? ''
    const prev = prevPrimaryGameRef.current
    const prevPrimary = prev?.streamKey === folder.relativePath ? prev.primary : ''
    prevPrimaryGameRef.current = { streamKey: folder.relativePath, primary }
    if (!primary || prevPrimary) return
    if (meta?.ytTags?.length) return
    const linkedId = gameTagsLinks[primary]
    if (!linkedId) return
    const tpl = ytTagTemplates.find(t => t.id === linkedId)
    if (!tpl || !tpl.tags.length) return
    onUpdateMetaRef.current({ ytTags: [...tpl.tags], ytTagsTemplateId: linkedId })
  }, [folder.relativePath, meta?.games, meta?.ytTags, gameTagsLinks, ytTagTemplates])

  // Lazy refresh of bound tag templates. If the bound YT/Twitch tag
  // template has been edited since the last time this stream was
  // touched, sync the local tags to the template's current value. If
  // the template was deleted, clear the orphaned binding. User-edited
  // streams already cleared their binding on chip mutation, so this
  // effect only runs when meta still claims to be template-bound.
  useEffect(() => {
    const id = meta?.ytTagsTemplateId
    if (!id) return
    const tpl = ytTagTemplates.find(t => t.id === id)
    if (!tpl) { onUpdateMetaRef.current({ ytTagsTemplateId: '' }); return }
    const current = meta?.ytTags ?? []
    const same = current.length === tpl.tags.length && current.every((t, i) => t === tpl.tags[i])
    if (!same) onUpdateMetaRef.current({ ytTags: [...tpl.tags] })
  }, [folder.folderPath, meta?.ytTagsTemplateId, meta?.ytTags, ytTagTemplates])

  useEffect(() => {
    const id = meta?.twitchTagsTemplateId
    if (!id) return
    const tpl = twitchTagTemplates.find(t => t.id === id)
    if (!tpl) { onUpdateMetaRef.current({ twitchTagsTemplateId: '' }); return }
    const current = meta?.twitchTags ?? []
    const same = current.length === tpl.tags.length && current.every((t, i) => t === tpl.tags[i])
    if (!same) onUpdateMetaRef.current({ twitchTags: [...tpl.tags] })
  }, [folder.folderPath, meta?.twitchTagsTemplateId, meta?.twitchTags, twitchTagTemplates])

  // Reset the ephemeral (non-persisted) template selections when the
  // user switches streams. Title / tags / twitch-tags selections aren't
  // reset here — they live in meta and naturally track the new folder
  // via the meta?.ytTitleTemplateId / ytTagsTemplateId / twitchTagsTemplateId
  // reads above.
  useEffect(() => {
    setDescTplId('')
  }, [folder.folderPath])

  // Keys ({game}, {season}, …) the title field's current body uses.
  // Driven directly by `meta.ytTitle` (the raw template body) rather
  // than the bound template, so hand-editing a token in or out of the
  // title immediately flips the corresponding row's highlight —
  // matching what's actually rendered, regardless of whether a
  // template is assigned.
  const activeTitleMergeKeys = useMemo<Set<string>>(() => {
    const body = meta?.ytTitle ?? ''
    if (!body) return new Set()
    const keys = new Set<string>()
    for (const m of body.matchAll(/\{(\w+)\}/g)) keys.add(m[1])
    return keys
  }, [meta?.ytTitle])
  // 'tagline' and 'title' both alias to ytCatchyTitle, so either token in
  // the template should highlight the Tagline row.
  const taglineActive = activeTitleMergeKeys.has('tagline') || activeTitleMergeKeys.has('title')

  // ── Save-as-template — per-field "can save" + onSave wrappers ────────
  // Each field exposes the SaveAsTemplateButton when the current value
  // is non-empty AND doesn't match an existing template (exact compare
  // for text, case-folded sorted-set compare for tags). On save, the
  // page-level handler persists and returns the new id; we then mark
  // it as the active selection so the user's just-created template is
  // immediately bound to the field.
  const canSaveTitleTemplate = useMemo(() => {
    const v = (meta?.ytTitle ?? '').trim()
    return v.length > 0 && !ytTitleTemplates.some(t => t.template === meta?.ytTitle)
  }, [meta?.ytTitle, ytTitleTemplates])
  const canSaveTwitchTitleTemplate = useMemo(() => {
    const v = (meta?.twitchTitle ?? '').trim()
    return v.length > 0 && !ytTitleTemplates.some(t => t.template === meta?.twitchTitle)
  }, [meta?.twitchTitle, ytTitleTemplates])
  // Compare the raw template body (`descBody`, the editable source) against
  // saved templates so the Save-as-template affordance reflects the tokens the
  // user sees, not the baked output.
  const canSaveDescTemplate = useMemo(() => {
    const v = descBody.trim()
    return v.length > 0 && !ytDescTemplates.some(t => t.description === descBody)
  }, [descBody, ytDescTemplates])
  const canSaveTagsTemplate = useMemo(() => {
    const tags = meta?.ytTags ?? []
    if (tags.length === 0) return false
    const currentKey = [...tags].sort().join('|').toLowerCase()
    return !ytTagTemplates.some(t => [...t.tags].sort().join('|').toLowerCase() === currentKey)
  }, [meta?.ytTags, ytTagTemplates])
  const canSaveTwitchTagsTemplate = useMemo(() => {
    const { compat } = toTwitchCompatibleTags(meta?.twitchTags ?? [])
    if (compat.length === 0) return false
    const currentKey = [...compat].sort().join('|').toLowerCase()
    return !twitchTagTemplates.some(t => [...t.tags].sort().join('|').toLowerCase() === currentKey)
  }, [meta?.twitchTags, twitchTagTemplates])
  // Suggested template name for tag editors — defaults to the primary
  // game (so series like "Hollow Knight" with `[tag1, tag2]` default to
  // a template named "Hollow Knight"). When a template with that name
  // already exists, the SaveAsTemplateButton's overwrite-confirm step
  // catches it — the suggestion itself is no longer suppressed.
  const suggestedTagTemplateName = useMemo(() => {
    const primary = resolvePrimaryGame(meta) || (meta?.games ?? folder.detectedGames)[0]
    return primary?.trim() || undefined
  }, [meta, folder.detectedGames])
  const suggestedTwitchTagTemplateName = suggestedTagTemplateName
  // Suggest applying a YT tag template whose name matches the primary
  // game tag, when there's no better signal already driving the tags:
  //  - skip when the primary game has an explicit gameTagsLinks entry
  //    (the empty→present effect handles that case)
  //  - skip when the stream is already bound to *any* template (user
  //    has made an explicit choice)
  //  - skip when current ytTags already equal the matched template's
  //    tags (nothing to suggest)
  // Twitch deliberately omitted — channel tags are streamer-wide, not
  // per-game, so basing them on the primary game isn't useful.
  const suggestedYtTagsTemplate = useMemo(() => {
    if (meta?.ytTagsTemplateId) return null
    const primary = (resolvePrimaryGame(meta) || (meta?.games ?? folder.detectedGames)[0])?.trim()
    if (!primary) return null
    if (gameTagsLinks[primary]) return null
    const lower = primary.toLowerCase()
    const match = ytTagTemplates.find(t => t.name.toLowerCase() === lower)
    if (!match) return null
    const current = meta?.ytTags ?? []
    if (current.length === match.tags.length && current.every((t, i) => t === match.tags[i])) return null
    return match
  }, [meta, folder.detectedGames, gameTagsLinks, ytTagTemplates])
  // Detect when this stream's current ytTags exactly match an existing
  // template's tags (case-insensitive set equality) — surfaces a "Bind
  // to 'X' template" link so legacy streams whose tags were typed in
  // before templates existed can opt into the binding without losing
  // any data. Only when:
  //  - not already bound to anything
  //  - has at least one tag
  //  - at least one template's tags exactly match
  // Prefers the template whose name matches the primary game when
  // multiple templates match (deterministic + matches user intent in
  // the common case). Twitch deliberately omitted to match the
  // suggested-template scope.
  const matchingTagTemplate = useMemo(() => {
    if (meta?.ytTagsTemplateId) return null
    const current = meta?.ytTags ?? []
    if (current.length === 0) return null
    const currentKey = current.map(t => t.toLowerCase()).sort().join('|')
    const matches = ytTagTemplates.filter(t => {
      if (t.tags.length !== current.length) return false
      return t.tags.map(x => x.toLowerCase()).sort().join('|') === currentKey
    })
    if (matches.length === 0) return null
    const primary = (resolvePrimaryGame(meta) || (meta?.games ?? folder.detectedGames)[0])?.trim().toLowerCase()
    if (primary) {
      const named = matches.find(t => t.name.toLowerCase() === primary)
      if (named) return named
    }
    return matches[0]
  }, [meta, folder.detectedGames, ytTagTemplates])
  // Wrappers that capture the current field value, persist, and select
  // the newly-saved template. For title, "select" means writing
  // ytTitleTemplateId to meta (persists across sessions). For the
  // others, the ephemeral selectedId in local state is updated.
  const handleSaveTitleTemplate = useCallback(async (name: string) => {
    const targetKey = streamKeyRef.current
    const id = await onSaveYtTitleTemplate(name, meta?.ytTitle ?? '')
    onUpdateMetaForRef.current(targetKey, { ytTitleTemplateId: id })
  }, [onSaveYtTitleTemplate, meta?.ytTitle])
  // Twitch title saves into the SAME Titles template store as the YT
  // title — the group is shared. Binds the new template to the Twitch
  // title only.
  const handleSaveTwitchTitleTemplate = useCallback(async (name: string) => {
    const targetKey = streamKeyRef.current
    const id = await onSaveYtTitleTemplate(name, meta?.twitchTitle ?? '')
    onUpdateMetaForRef.current(targetKey, { twitchTitleTemplateId: id })
  }, [onSaveYtTitleTemplate, meta?.twitchTitle])
  const handleSaveDescTemplate = useCallback(async (name: string) => {
    // Save the raw template body (tokens intact) so the template is reusable,
    // not the baked output for this one stream.
    const id = await onSaveYtDescTemplate(name, meta?.ytDescriptionTemplate ?? meta?.ytDescription ?? '')
    setDescTplId(id)
  }, [onSaveYtDescTemplate, meta?.ytDescriptionTemplate, meta?.ytDescription])
  const handleSaveTagsTemplate = useCallback(async (name: string) => {
    const targetKey = streamKeyRef.current
    const id = await onSaveYtTagsTemplate(name, meta?.ytTags ?? [])
    onUpdateMetaForRef.current(targetKey, { ytTagsTemplateId: id })
  }, [onSaveYtTagsTemplate, meta?.ytTags])
  const handleSaveTwitchTagsTemplate = useCallback(async (name: string) => {
    const targetKey = streamKeyRef.current
    const id = await onSaveTwitchTagsTemplate(name, meta?.twitchTags ?? [])
    onUpdateMetaForRef.current(targetKey, { twitchTagsTemplateId: id })
  }, [onSaveTwitchTagsTemplate, meta?.twitchTags])

  // Pick → write the raw template body into ytTitle verbatim and
  // record the binding. The title field IS the template now; the
  // preview below the field renders mergeFields against this body on
  // every keystroke. Clearing (id === '') leaves the body intact so
  // the user can keep editing what's there as plain text.
  const applyTitleTemplate = (id: string) => {
    if (!id) { onUpdateMeta({ ytTitleTemplateId: '' }); return }
    const tpl = ytTitleTemplates.find(t => t.id === id)
    if (tpl) onUpdateMeta({ ytTitle: tpl.template, ytTitleTemplateId: id })
    else onUpdateMeta({ ytTitleTemplateId: id })
  }
  const applyTwitchTitleTemplate = (id: string) => {
    if (!id) { onUpdateMeta({ twitchTitleTemplateId: '' }); return }
    const tpl = ytTitleTemplates.find(t => t.id === id)
    if (tpl) onUpdateMeta({ twitchTitle: tpl.template, twitchTitleTemplateId: id })
    else onUpdateMeta({ twitchTitleTemplateId: id })
  }
  const applyDescTemplate = (id: string) => {
    setDescTplId(id)
    if (!id) return
    const tpl = ytDescTemplates.find(t => t.id === id)
    if (!tpl) return
    // Store the raw template body (with tokens) as the editable source + bake
    // it into the resolved `ytDescription` using the already-resolved
    // {season_links}. The bake effect keeps ytDescription in sync on later
    // edits (and re-bakes once season_links finishes resolving for a fresh
    // stream).
    const baked = applyMergeFields(tpl.description.replace(/\{season_links\}/g, seasonLinksText), mergeFields)
    onUpdateMeta({ ytDescriptionTemplate: tpl.description, ytDescription: baked })
  }
  const applyTagsTemplate = (id: string) => {
    if (!id) { onUpdateMeta({ ytTagsTemplateId: '' }); return }
    const tpl = ytTagTemplates.find(t => t.id === id)
    if (tpl) onUpdateMeta({ ytTags: tpl.tags, ytTagsTemplateId: id })
    else onUpdateMeta({ ytTagsTemplateId: id })
  }
  const applyTwitchTagsTemplate = (id: string) => {
    if (!id) { onUpdateMeta({ twitchTagsTemplateId: '' }); return }
    const tpl = twitchTagTemplates.find(t => t.id === id)
    if (tpl) onUpdateMeta({ twitchTags: tpl.tags, twitchTagsTemplateId: id })
    else onUpdateMeta({ twitchTagsTemplateId: id })
  }
  const handleTwitchTitleSave = (raw: string) => {
    // Mirror handleTitleSave: edge-sanitize, and hand-editing away from
    // the bound template's body clears the binding.
    const v = sanitizeTitleBody(raw)
    const partial: Partial<StreamMeta> = { twitchTitle: v }
    if (twitchTitleTplId) {
      const tpl = ytTitleTemplates.find(t => t.id === twitchTitleTplId)
      if (tpl && tpl.template !== v) partial.twitchTitleTemplateId = ''
    }
    onUpdateMeta(partial)
  }
  const handleTitleSave = (raw: string) => {
    // The title field stores the raw template body, edge-sanitized (the
    // contenteditable editor can leave a leading newline — see
    // sanitizeTitleBody; interior whitespace is preserved verbatim).
    // Diverging from the bound template's body means the user
    // hand-edited the template for this stream — clear the binding so
    // future template edits don't surprise them with a remote overwrite
    // via lazy-refresh. Both writes go through one updateMeta call so
    // the disk write is atomic.
    const v = sanitizeTitleBody(raw)
    const partial: Partial<StreamMeta> = { ytTitle: v }
    if (titleTplId) {
      const tpl = ytTitleTemplates.find(t => t.id === titleTplId)
      if (tpl && tpl.template !== v) partial.ytTitleTemplateId = ''
    }
    onUpdateMeta(partial)
  }

  // Season change → normalize empty/<1 to '1' (so series association
  // doesn't break against folders whose ytSeason is undefined) AND
  // auto-recount the episode for the new season. Mirrors the old
  // metamodal behavior where editing the season resets the episode
  // counter so the user doesn't end up with E5 of S2 when S2 is empty.
  const handleSeasonSave = (v: string) => {
    const parsed = parseInt(v, 10)
    const normalized = Number.isFinite(parsed) && parsed >= 1 ? String(parsed) : '1'
    const primaryGame = meta?.ytGameTitle?.trim() || meta?.games?.[0] || folder.detectedGames?.[0] || ''
    if (!primaryGame) {
      onUpdateMeta({ ytSeason: normalized })
      return
    }
    const otherFolders = folders.filter(f => f.folderPath !== folder.folderPath)
    const newEpisode = String(detectEpisodeNumber(otherFolders, primaryGame, normalized, folder.date))
    onUpdateMeta({ ytSeason: normalized, ytEpisode: newEpisode })
  }

  // ── AI suggestion fetchers ────────────────────────────────────────────
  // Each fetcher captures the current folder's meta as context so the
  // suggestion call gets stream type / games / current title etc. to
  // ground the prompt. Recomputed when meta changes so subsequent
  // Ctrl+Space requests use up-to-date context. Returns `undefined` (not
  // a noop) when Claude is disabled so EditableTextField knows to skip
  // the whole AI plumbing rather than wire a never-firing fetcher.
  // Previous taglines in the same (game, season) — sent to the
  // tagline Claude prompt so suggestions don't repeat or closely
  // paraphrase taglines the user has already shipped in the series.
  // Standalone streams (no series concept) skip the season match and
  // just key off the primary game. Capped at 20 to keep the prompt
  // bounded for long-running series.
  const previousTaglines = useMemo<string[]>(() => {
    const primary = (resolvePrimaryGame(meta) || meta?.games?.[0] || folder.detectedGames?.[0] || '').trim().toLowerCase()
    if (!primary) return []
    const season = meta?.ytSeason || '1'
    const standalone = isStandalone(meta)
    const seen = new Set<string>()
    const out: string[] = []
    for (const f of folders) {
      if (f.folderPath === folder.folderPath) continue
      const fm = f.meta
      const tagline = fm?.ytCatchyTitle?.trim()
      if (!tagline) continue
      const fPrimary = (resolvePrimaryGame(fm) || fm?.games?.[0] || '').trim().toLowerCase()
      if (fPrimary !== primary) continue
      if (!standalone && (fm?.ytSeason || '1') !== season) continue
      const key = tagline.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      out.push(tagline)
      if (out.length >= 20) break
    }
    return out
  }, [folders, folder.folderPath, folder.detectedGames, meta])
  const buildAiContext = useCallback(() => ({
    date: folder.date,
    streamTypes: normalizeStreamTypes(meta?.streamType),
    games: meta?.games?.length ? meta.games : folder.detectedGames,
    currentTitle: meta?.ytTitle || undefined,
    currentDescription: meta?.ytDescription || undefined,
    currentYtTags: meta?.ytTags?.length ? meta.ytTags : undefined,
    currentTwitchTags: meta?.twitchTags?.length ? meta.twitchTags : undefined,
    previousTaglines: previousTaglines.length ? previousTaglines : undefined,
  }), [folder.date, folder.detectedGames, meta?.streamType, meta?.games, meta?.ytTitle, meta?.ytDescription, meta?.ytTags, meta?.twitchTags, previousTaglines])
  // Rejected-suggestions memory (todo streams #14). Suggestions the user
  // Esc-dismissed are stored per field in meta.aiRejectedSuggestions and
  // sent with each request so the model steers away from repeats. Gated on
  // the "Prevent repeat suggestions" setting (default on); lists are capped
  // oldest-off-first and entries truncated (module consts) so _meta.json
  // and the prompt stay bounded. (appConfig is read near the top of the
  // component.)
  const preventRepeatSuggestions = appConfig.aiPreventRepeatSuggestions !== false
  const rejectedFor = useCallback((field: AiSuggestField): string[] | undefined => {
    if (!preventRepeatSuggestions) return undefined
    const list = meta?.aiRejectedSuggestions?.[field]
    return list?.length ? list : undefined
  }, [preventRepeatSuggestions, meta?.aiRejectedSuggestions])
  const handleAiReject = useCallback((field: AiSuggestField) => (text: string) => {
    if (!preventRepeatSuggestions) return
    const entry = text.trim().slice(0, AI_REJECT_ENTRY_MAX_CHARS)
    if (!entry) return
    const cur = meta?.aiRejectedSuggestions ?? {}
    const list = cur[field] ?? []
    if (list.some(x => x.toLowerCase() === entry.toLowerCase())) return
    const next = [...list, entry].slice(-AI_REJECT_LIST_MAX[field])
    onUpdateMeta({ aiRejectedSuggestions: { ...cur, [field]: next } })
  }, [preventRepeatSuggestions, meta?.aiRejectedSuggestions, onUpdateMeta])
  const aiFetchTitle = useMemo(() => claudeEnabled
    ? (prefix: string, suffix: string) => window.api.claudeGenerate('title', { ...buildAiContext(), rejectedSuggestions: rejectedFor('title'), prefix, suffix })
    : undefined, [claudeEnabled, buildAiContext, rejectedFor])
  // Description fetcher — Ctrl+Space inside the TemplateBodyEditor asks Claude
  // for description text at the caret (full body when the field is empty,
  // mid-field insertion otherwise). `prefix`/`suffix` are the source text on
  // either side of the caret, supplied by the editor.
  const aiFetchDescription = useMemo(() => claudeEnabled
    ? (prefix: string, suffix: string) => window.api.claudeGenerate('description', { ...buildAiContext(), rejectedSuggestions: rejectedFor('description'), prefix, suffix })
    : undefined, [claudeEnabled, buildAiContext, rejectedFor])
  // Tagline fetcher — Ctrl+Space inside the Tagline EditableTextField
  // asks Claude for a catchy 3–8 word phrase grounded in the topic,
  // description, and tags, and explicitly avoiding `previousTaglines`
  // already used in this (game, season) bucket.
  const aiFetchTagline = useMemo(() => claudeEnabled
    ? (prefix: string, suffix: string) => window.api.claudeGenerate('tagline', { ...buildAiContext(), rejectedSuggestions: rejectedFor('tagline'), prefix, suffix })
    : undefined, [claudeEnabled, buildAiContext, rejectedFor])
  // Tag fetchers — `prefix`/`suffix` here come from the chip editor's
  // add-tag input, not the chip list. Claude returns either a single tag
  // or a comma-separated batch; the editor's commit logic already splits
  // on commas so a single Tab + Enter accept can produce multiple chips.
  const aiFetchTags = useMemo(() => claudeEnabled
    ? (prefix: string, suffix: string) => window.api.claudeGenerate('tags', { ...buildAiContext(), rejectedSuggestions: rejectedFor('tags'), prefix, suffix })
    : undefined, [claudeEnabled, buildAiContext, rejectedFor])
  const aiFetchTwitchTags = useMemo(() => claudeEnabled
    ? (prefix: string, suffix: string) => window.api.claudeGenerate('twitch-tags', { ...buildAiContext(), rejectedSuggestions: rejectedFor('twitch-tags'), prefix, suffix })
    : undefined, [claudeEnabled, buildAiContext, rejectedFor])

  // ── Broadcast picker per-folder logic ─────────────────────────────────
  // Past streams use the VOD pool (lazy-loaded on dropdown open); upcoming
  // streams use the eager-loaded scheduled list. The split mirrors the
  // old metamodal: future-date folders are picking from broadcasts the
  // user is going to stream, past-date folders are picking from VODs the
  // user has already streamed.
  const isPastStream = folder.date < todayStr()
  const linkedId = meta?.ytVideoId ?? ''
  const broadcastPool = isPastStream ? ytVods : ytBroadcasts
  // The link modal (STR-39), opened from the footer's Link / Change button.
  const [linkPickerOpen, setLinkPickerOpen] = useState(false)
  /** Videos whose thumbnail failed once this session and were fetched
   *  again for a fresh URL; one lookup each, so a dead one cannot loop. */
  const thumbRetriedRef = useRef(new Set<string>())

  // Defer non-critical on-open YouTube fetches past the sidebar slide so their
  // setYt* updates — which re-render the (unmemoized) streams list — don't land
  // mid-animation. 0 when animations are off, so it's a no-op delay then.
  const anim = useAnimationConfig()
  const deferMs = anim.duration(230)

  // If a stream is linked to a broadcast we haven't loaded into its pool yet,
  // fetch the single record so the picker can show its name (and the privacy /
  // time row can resolve) instead of leaving it "unlinked". Common path: a past
  // stream whose VOD isn't in ytVods until the user opens the dropdown.
  useEffect(() => {
    if (!linkedId) return
    // Known-deleted on YouTube — the lookup can never succeed; the link
    // section shows the missing-video warning instead.
    if (linkedVideoMissing) return
    // A cached copy (STR-39) lists and picks fine; the comparisons below
    // want the fresh record, so it is fetched and takes the copy's place.
    if (broadcastPool.some(b => b.id === linkedId && !b.cached)) return
    let cancelled = false
    const timer = setTimeout(() => {
      // The linked broadcast isn't in its pool, so fetch it and add it. Past
      // streams pull from the VODs endpoint; future streams from the broadcasts
      // endpoint. We can't treat an upcoming-broadcast miss as "deleted on YT":
      // the bulk load that fills ytBroadcasts is small + unpaginated
      // (maxResults 50/10/5) and runs once at page mount, so a broadcast
      // scheduled after that — or simply beyond those caps on a busy channel —
      // is legitimately absent. Without this future branch such a stream shows
      // "unlinked" with the privacy dropdown stuck on "Loading…" until a restart
      // re-runs the bulk load, and the reschedule modal won't offer the YouTube
      // update since it keys off this same pool.
      const lookup = isPastStream
        ? window.api.youtubeGetVideoById(linkedId).then(video => {
            if (cancelled || !video) return
            setYtVods(prev => prev.some(v => v.id === video.id)
              ? prev.map(v => v.id === video.id ? video : v)
              : [video, ...prev])
          })
        : window.api.youtubeGetBroadcastById(linkedId).then(bc => {
            if (cancelled || !bc) return
            setYtBroadcasts(prev => prev.some(b => b.id === bc.id) ? prev : [bc, ...prev])
          })
      lookup.catch(() => {})
    }, deferMs)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [linkedId, linkedVideoMissing, broadcastPool, isPastStream, setYtVods, setYtBroadcasts, deferMs])

  // Auto-refresh the currently-open stream's linked broadcast — once
  // on mount (and whenever the stream changes), then every 5 minutes
  // while the sidebar stays open. Keeps the direction-aware mismatch
  // dots fresh against YouTube state so Studio edits the user makes
  // outside SM become visible within the interval window. Only this
  // one broadcast — no bulk poll — since the user is only looking at
  // one stream at a time. Failure is silent: the dot just stays stale
  // until the next interval / next stream open / the page refresh
  // button.
  useEffect(() => {
    if (!ytConnected || !linkedId) return
    // Don't keep firing requests we know will fail. The main process
    // short-circuits them anyway, but skipping here avoids the
    // error-throw round-trip and the console noise. The effect re-runs
    // when quota state changes (auto-clears at midnight PT), so the
    // interval naturally resumes after reset.
    if (quotaExceeded) return
    let cancelled = false
    const refresh = async () => {
      try {
        const fresh = (await window.api.youtubeGetBroadcastById(linkedId))
          ?? (await window.api.youtubeGetVideoById(linkedId))
        if (cancelled) return
        // Nothing from either lookup is an answer, not a failure (a failed
        // request throws into the catch below): the broadcast or video is
        // gone on YouTube. Say so instead of leaving the stale pool entry
        // alive all session (STR-52).
        if (!fresh) { onLinkedVideoGone(linkedId); return }
        // Upsert into whichever pool the broadcast belongs to. We don't
        // know live vs VOD at the call site, so try both — only one
        // will match an existing id, and the unmatched setter no-ops.
        // Identity-preserving when the fetched data is unchanged: returning
        // prev untouched skips the state update entirely. Without this, the
        // on-open refresh landed a new-array/new-object update right at the
        // sidebar slide's tail on EVERY open (a full page + SidebarDetail
        // re-render for byte-identical data) — a visible animation hitch.
        const upsertIfChanged = (prev: typeof ytBroadcasts): typeof ytBroadcasts => {
          const idx = prev.findIndex(item => item.id === fresh.id)
          if (idx === -1) return prev
          if (JSON.stringify(prev[idx]) === JSON.stringify(fresh)) return prev
          return prev.map(item => item.id === fresh.id ? fresh : item)
        }
        setYtBroadcasts(upsertIfChanged)
        setYtVods(upsertIfChanged)
      } catch {
        // Silent — next interval / open / manual refresh will retry.
      }
    }
    // Initial refresh deferred past the slide; the 5-min interval is unaffected.
    const initialTimer = setTimeout(refresh, deferMs)
    const interval = setInterval(refresh, 5 * 60 * 1000)
    return () => {
      cancelled = true
      clearTimeout(initialTimer)
      clearInterval(interval)
    }
  }, [ytConnected, linkedId, quotaExceeded, setYtBroadcasts, setYtVods, onLinkedVideoGone, deferMs])

  const selectedBroadcast = useMemo(
    () => broadcastPool.find(b => b.id === linkedId && !b.cached) ?? null,
    [broadcastPool, linkedId],
  )

  // Other folders linked to the SAME broadcast — surfaces "shared link"
  // warnings in both the dropdown options AND a banner under the picker
  // when the linked broadcast also belongs to another stream item.
  const otherFolderLinks = useMemo<BroadcastLinkRef[]>(
    () => broadcastLinks.filter(l => l.folderDate !== folder.date),
    [broadcastLinks, folder.date],
  )
  const sharedLinks = useMemo<BroadcastLinkRef[]>(
    () => linkedId ? otherFolderLinks.filter(l => l.broadcastId === linkedId) : [],
    [otherFolderLinks, linkedId],
  )

  // Transient "Copied!" state for the copy-broadcast-URL button.
  // Resets via timeout — see copyBroadcastUrl below.
  // In-use guard for the Lightbox's delete control — the files grid
  // already blocks deleting a file that's open elsewhere (e.g. in the
  // thumbnail editor); the Lightbox applies the same rule.
  const { openReason: lightboxOpenReason } = useOpenItems()
  // Displayed privacy: staged local value first, falls back to YouTube's
  // current status (so existing streams without an explicit override
  // show the remote value as their starting point). Mirrors the same
  // staged-edit pattern as `displayedScheduledTime`.
  const displayedPrivacy = (meta?.ytPrivacyStatus ?? selectedBroadcast?.status?.privacyStatus) as
    | 'public' | 'unlisted' | 'private' | undefined
  // Upcoming-broadcast time picker. Only show the picker when we have a
  // future-dated broadcast (`scheduledStartTime` set + `actualStartTime`
  // absent — past / live broadcasts can't have their schedule edited
  // via the YT API). The displayed value falls back to the broadcast's
  // current scheduledStartTime when the user hasn't overridden it
  // locally, so the input shows YouTube's value as a starting point
  // rather than blank "None".
  const broadcastScheduledTimeHHMM = useMemo(() => {
    const iso = selectedBroadcast?.snippet.scheduledStartTime
    if (!iso) return ''
    const d = new Date(iso)
    if (isNaN(d.getTime())) return ''
    return localTimeString(d)
  }, [selectedBroadcast?.snippet.scheduledStartTime])
  const isUpcomingBroadcast = !!(
    selectedBroadcast?.snippet.scheduledStartTime &&
    !selectedBroadcast.snippet.actualStartTime
  )
  const displayedScheduledTime = meta?.scheduledTime ?? broadcastScheduledTimeHHMM
  // The scheduledStartTime a YouTube push would send RIGHT NOW, or null
  // when a push would leave the broadcast's schedule untouched (local
  // date + time match the remote schedule, or the broadcast can't be
  // rescheduled anymore). New schedule = the item's date + the staged
  // time, falling back to the broadcast's existing time-of-day so a
  // date-only reschedule preserves the original hour. Single source for
  // BOTH the push handler and the staged-time validation below, so the
  // warning can never disagree with what a push actually sends.
  const stagedScheduleForPush = useMemo((): Date | null => {
    if (!selectedBroadcast?.snippet.scheduledStartTime || selectedBroadcast.snippet.actualStartTime) return null
    const existing = new Date(selectedBroadcast.snippet.scheduledStartTime)
    if (isNaN(existing.getTime())) return null
    const remoteLocalDate = localDateString(existing)
    const remoteLocalTime = localTimeString(existing)
    const wantedDate = folder.date
    const wantedTime = meta?.scheduledTime ?? remoteLocalTime
    if (remoteLocalDate === wantedDate && remoteLocalTime === wantedTime) return null
    const [y, mo, d] = wantedDate.split('-').map(n => parseInt(n, 10))
    const [h, mi] = wantedTime.split(':').map(n => parseInt(n, 10))
    return new Date(y, mo - 1, d, h, mi, existing.getSeconds(), existing.getMilliseconds())
  }, [selectedBroadcast, folder.date, meta?.scheduledTime])
  // YouTube rejects past start times on liveBroadcasts.update, so a
  // staged schedule that has already passed can never be pushed. Warn
  // at the field the moment it's staged (and disable the push buttons)
  // instead of letting the user find out from a failed push. Evaluated
  // per render; the push handler's own preflight backstops the case
  // where a staged future time crosses "now" while the sidebar idles.
  const stagedScheduleInPast = !!stagedScheduleForPush && stagedScheduleForPush.getTime() <= Date.now()

  // ── Paste-URL fallback ──────────────────────────────────────────────
  // For VODs that don't appear in the picker (unlisted, from a sub-channel,
  // etc.) the user can paste any YouTube URL or bare 11-char ID and the
  // matching video is fetched + seeded into ytVods + selected. Same
  // parser as the old metamodal so every legal URL shape just works.
  // Full-screen image viewer. null = closed; number = index into
  // folder.thumbnails of the open image. Driven by clicking the active
  // image in the ThumbnailCarousel.
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)

  // ── YouTube thumbnail picker ─────────────────────────────────────────
  // The YT push uploads the stream item's primary thumbnail, period
  // (2026-08-30): the legacy per-push override picker was removed — the
  // files grid (set-as-thumbnail, variants, editor) owns which image is
  // primary, and the picker's transient never-persisted choice was
  // redundant with it.
  // Resolve the stream item's "main" thumbnail the same way the row
  // does: preferredThumbnail basename → matching path → first thumbnail.
  // What gets uploaded when the checkbox is on.
  const resolvedStreamItemThumb = useMemo<string | null>(() => {
    if (folder.thumbnails.length === 0) return null
    const preferredName = meta?.preferredThumbnail
    if (preferredName) {
      const match = folder.thumbnails.find(p => (p.split(/[\\/]/).pop() ?? '') === preferredName)
      if (match) return match
    }
    return folder.thumbnails[0]
  }, [folder.thumbnails, meta?.preferredThumbnail])
  const effectiveYtThumb = resolvedStreamItemThumb

  // STR-10: warn when the primary thumbnail would fail YouTube's upload
  // rules outright (wrong format or over 2 MB = in neither qualifying
  // bucket). Off-aspect/small images stay warning-free: YouTube accepts
  // them, the grid's affordance filter just doesn't recommend them.
  // null = unknown (loading or check failed) — no warning, fail open.
  const [primaryThumbUploadable, setPrimaryThumbUploadable] = useState<boolean | null>(null)
  useEffect(() => {
    let stale = false
    const path = resolvedStreamItemThumb
    if (!path) { setPrimaryThumbUploadable(null); return }
    window.api.youtubeGetQualifyingThumbnails([path])
      .then(q => { if (!stale) setPrimaryThumbUploadable(q.bestFit.includes(path) || q.rest.includes(path)) })
      .catch(() => { if (!stale) setPrimaryThumbUploadable(null) })
    return () => { stale = true }
    // thumbsKey: re-check when the file's bytes change (editor saves).
  }, [resolvedStreamItemThumb, thumbsKey])

  // Thumbnail-change detection for the YT push button. SHA-1 the
  // currently-selected thumbnail's bytes; compare against
  // meta.ytThumbnailPushedHash (set after every successful push). A
  // hash difference → the thumbnail has changed since it was last
  // pushed (or was never pushed) → the button should offer to push
  // even when title/desc/tags are otherwise in sync. Hashing rather
  // than mtime is intentional: cloud-sync clients touch mtimes when
  // mirroring files, so an mtime check would flag every cloud-synced
  // thumbnail as "changed" even when the bytes are identical.
  // Re-runs on `thumbsKey` so the thumbnail-editor save flow refreshes
  // it: the editor writes a new PNG, the streams page bumps thumbsKey,
  // this effect fires, and the button updates without a manual reload.
  // The hash is stored together with the path it was computed FROM: on a
  // stream switch the state still holds the previous stream's hash until
  // the new file finishes hashing, and comparing that stale hash against
  // the new stream's pushed hash flashed a false mismatch indicator.
  // Keying by path makes the derived hash null (= unknown, indicator
  // hidden) whenever it doesn't belong to the current thumbnail.
  const [thumbHashState, setThumbHashState] = useState<{ path: string; hash: string } | null>(null)
  useEffect(() => {
    if (!effectiveYtThumb) { setThumbHashState(null); return }
    let cancelled = false
    window.api.thumbnailHashFile(effectiveYtThumb)
      .then(h => { if (!cancelled) setThumbHashState(h !== null ? { path: effectiveYtThumb, hash: h } : null) })
      .catch(() => { if (!cancelled) setThumbHashState(null) })
    return () => { cancelled = true }
  }, [effectiveYtThumb, thumbsKey])
  const currentThumbnailHash = thumbHashState !== null && thumbHashState.path === effectiveYtThumb
    ? thumbHashState.hash
    : null
  const thumbnailNeedsPush =
    !!effectiveYtThumb &&
    currentThumbnailHash !== null &&
    currentThumbnailHash !== meta?.ytThumbnailPushedHash

  // Per-button push-in-flight state. Drives the spinner icon and
  // disables the button while the network call is outstanding, so the
  // user knows the click registered (banner only appears AFTER the
  // request settles, which can be several seconds for a thumbnail
  // upload).
  const [ytPushing, setYtPushing] = useState(false)
  const [twPushing, setTwPushing] = useState(false)

  const [manualUrl, setManualUrl] = useState('')
  const [manualUrlLoading, setManualUrlLoading] = useState(false)
  const [manualUrlError, setManualUrlError] = useState('')
  const parseYouTubeVideoId = (input: string): string | null => {
    const s = input.trim()
    const watchMatch = s.match(/[?&]v=([a-zA-Z0-9_-]{11})/)
    if (watchMatch) return watchMatch[1]
    const studioMatch = s.match(/studio\.youtube\.com\/video\/([a-zA-Z0-9_-]{11})/)
    if (studioMatch) return studioMatch[1]
    const pathMatch = s.match(/(?:youtu\.be|youtube\.com\/(?:live|shorts))\/([a-zA-Z0-9_-]{11})/)
    if (pathMatch) return pathMatch[1]
    if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s
    return null
  }
  const handleManualUrlChange = async (value: string) => {
    const targetKey = streamKeyRef.current
    setManualUrl(value)
    setManualUrlError('')
    if (!value.trim()) return
    const videoId = parseYouTubeVideoId(value)
    if (!videoId) { setManualUrlError('Could not find a video ID in that URL.'); return }
    setManualUrlLoading(true)
    try {
      const video = await window.api.youtubeGetVideoById(videoId)
      if (!video) { setManualUrlError('Video not found or not accessible.'); return }
      setYtVods(prev => prev.some(v => v.id === video.id) ? prev : [video, ...prev])
      onUpdateMetaForRef.current(targetKey, { ytVideoId: video.id })
      setManualUrl('')
    } catch (err: any) {
      setManualUrlError(err?.message ?? 'Failed to fetch video info.')
    } finally {
      setManualUrlLoading(false)
    }
  }

  // ── Create new broadcast inline ─────────────────────────────────────
  // For future-dated streams that aren't linked yet, schedules a brand-
  // new YouTube broadcast at the stream's date + chosen time. Defaults
  // to 7pm-or-whatever-config-says; clamps to now+5min if the user picks
  // an earlier time on a same-day stream (YouTube rejects past times).
  const [newBroadcastTime, setNewBroadcastTime] = useState(defaultBroadcastTime || '19:00')
  const [newBroadcastPrivacy, setNewBroadcastPrivacy] = useState<'public' | 'unlisted' | 'private'>('public')
  const [creatingBroadcast, setCreatingBroadcast] = useState(false)
  const [createError, setCreateError] = useState('')
  const streamDateInFuture = !isPastStream && (() => {
    const [y, m, d] = folder.date.split('-').map(n => parseInt(n, 10))
    if (!y || !m || !d) return false
    const eod = new Date(y, m - 1, d, 23, 59, 59, 999)
    return eod.getTime() > Date.now()
  })()
  const handleCreateBroadcast = async () => {
    const targetKey = streamKeyRef.current
    setCreatingBroadcast(true)
    setCreateError('')
    try {
      const [hh, mm] = newBroadcastTime.split(':').map(n => parseInt(n, 10))
      const [y, mo, d] = folder.date.split('-').map(n => parseInt(n, 10))
      const target = new Date(y, mo - 1, d, hh, mm, 0, 0).getTime()
      const future = Date.now() + 5 * 60 * 1000
      const scheduledStartTime = new Date(Math.max(target, future)).toISOString()
      const title = renderStreamTitle(folder, folders) || 'Untitled stream'
      const description = meta?.ytDescription || ''
      const tags = meta?.ytTags ?? []
      const created = await window.api.youtubeCreateBroadcast({
        title,
        description,
        scheduledStartTime,
        privacyStatus: newBroadcastPrivacy,
      })
      // Linked the moment it exists, so a failure in the follow-ups below
      // leaves a retry that pushes to this broadcast instead of creating
      // a second one. Targeted: several awaited API calls ran since the
      // click, and writing through onUpdateMeta would link the broadcast
      // to whichever stream is selected NOW, not the one it was made for.
      setYtBroadcasts(prev => [created, ...prev])
      onUpdateMetaForRef.current(targetKey, { ytVideoId: created.id })

      // youtubeCreateBroadcast only sets title/description/scheduled
      // time/privacy. The rest (tags, category, thumbnail, the pushed
      // snapshots the mismatch dots read, the refreshed record) is what
      // the regular push does, so the regular push runs now against the
      // new id, the same as a click on Push to YouTube a moment later.
      // A hand-rolled follow-up here used to skip the category and left
      // the row's thumbnail on YouTube's placeholder.
      try {
        await onPushToYoutube(effectiveYtThumb, undefined, created.id)
      } catch (err: any) {
        // The broadcast itself was created and is linked — only the
        // push failed. Say so; Push to YouTube retries it.
        setCreateError(`The broadcast was created and linked, but pushing its details failed: ${err?.message ?? String(err)}. Push to YouTube again to retry.`)
      }
    } catch (err: any) {
      setCreateError(err?.message ?? 'Failed to create broadcast')
    } finally {
      setCreatingBroadcast(false)
    }
  }

  // ── Broadcast push-mismatch detection ───────────────────────────────
  // True when local meta differs from what's on the linked broadcast
  // (title / description / game / tags). Drives the Push to YouTube
  // button — disabled when there's nothing to push so the user can tell
  // at a glance whether YT is in sync with the sidebar. Trimming +
  // normalizing line endings + folding tags to a sorted lowercase set
  // matches the old metamodal's mismatch logic exactly, so a no-op edit
  // doesn't falsely flag as pending. Dates compare as LOCAL calendar days
  // (lib/localDate), the same form as `folder.date`.

  // Per-field mismatch map — each key is a field id, each value is the
  // direction of the divergence:
  //   'local'   → user changed it in SM (push to sync)
  //   'remote'  → user changed it in YouTube Studio (pull to sync)
  //   'both'    → both sides changed since last sync (conflict)
  //   'unknown' → no `ytLastPushed*` snapshot to compare against
  //               (legacy stream / never sync'd since this feature
  //               shipped) — we can't tell direction, render the
  //               neutral dot.
  // Drives the inline dot indicator on each MetaRow. The
  // `broadcastMismatch` boolean below derives from `.size > 0` and is
  // what the Push/Pull buttons gate on.
  // Per-field local↔YouTube divergence map (see lib/broadcastMismatch). Drives
  // the inline dot on each MetaRow; `broadcastMismatch` below derives from
  // `.size > 0` and gates the Push/Pull buttons. The same fn powers the
  // empty-state Out-of-sync panel so both agree on what "out of sync" means.
  const broadcastMismatches = useMemo(
    () => computeBroadcastMismatch(folder, folders, selectedBroadcast),
    [folder, folders, selectedBroadcast],
  )
  const broadcastMismatch = broadcastMismatches.size > 0

  return (
    <div ref={sidebarRootRef} className="@container flex flex-col h-full overflow-hidden">
      {/* Header — top row: date (left) · episode nav (center) · close X
          (right). Bottom row: full title. The series label "S1 · E3" is
          surfaced as a metadata row below rather than here, since it's
          part of the metadata content and the header is for identity +
          navigation chrome. */}
      <div className="ps-4 pe-2 pt-3 pb-4 border-b border-white/5 shrink-0 flex flex-col gap-2">
        {/* Title row — identity leads the header (sidebar cleanup,
            2026-08-29), with the close button beside it. items-center:
            the close button is taller than a one-line title, and
            items-start left its extra height reading as a gap under the
            text. The title wraps rather than truncates (full title
            always visible, no tooltip needed); displayWrapTitle keeps a
            wrapped line from opening with a stray space or lone pipe. */}
        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0 text-base font-semibold text-gray-100 break-words leading-snug">
            {displayWrapTitle(title)}
          </div>
          {/* Labeled like the player/thumbnail close-session buttons
              (sentence case matches theirs); collapses to icon-only at
              the same sidebar breakpoint as New episode. */}
          <Tooltip content="Close sidebar" side="bottom" triggerClassName="shrink-0">
            <Button
              variant="danger"
              size="sm"
              icon={<X size={14} />}
              onClick={onClose}
              collapsibleLabel="@md:grid-cols-[1fr] @md:ms-0"
            >
              Close sidebar
            </Button>
          </Tooltip>
        </div>
        {/* Date / episode nav / New episode / Archived row. */}
        <div className="relative flex items-center gap-2">
          <Tooltip content={<div>Reschedule stream<DateTooltipCalendar streamDate={folder.date} /></div>} side="bottom">
            <button
              type="button"
              onClick={() => onReschedule(broadcastMismatches.get('date'))}
              className="text-xs text-gray-400 font-mono tabular-nums hover:text-accent-300 hover:bg-white/5 rounded px-1.5 py-0.5 -ml-1.5 transition-colors flex items-center gap-1"
            >
              <span>{folder.date}</span>
              <PencilLine size={9} />
              {/* Direction-aware mismatch dot for the date — same
                  color/tooltip scheme as the MetaRow dots. Sits inside
                  the date button so a click on either still opens the
                  reschedule modal (which becomes the venue for the
                  pull-from-YouTube flow when the dot is 'remote'). */}
              {broadcastMismatches.get('date') && (() => {
                const dir = broadcastMismatches.get('date')!
                const cls = dir === 'local' ? 'bg-blue-400'
                  : dir === 'remote' ? 'bg-orange-400'
                  : dir === 'both' ? 'bg-gradient-to-br from-blue-400 to-orange-400'
                  : 'bg-gray-400'
                const pulseColor = dir === 'local' ? 'rgb(var(--c-blue-400) / 0.7)'
                  : dir === 'remote' ? 'rgb(var(--c-orange-400) / 0.7)'
                  : dir === 'both' ? 'rgb(var(--c-purple-500) / 0.7)'
                  : 'rgb(var(--c-gray-400) / 0.7)'
                return (
                  <span
                    className={`inline-block w-1.5 h-1.5 rounded-full mismatch-dot-pulse ${cls} ml-0.5`}
                    style={{ ['--pulse-color' as any]: pulseColor }}
                  />
                )
              })()}
            </button>
          </Tooltip>
          {/* Stream and episode navigation (PLR-27): the shared
              StreamNavButtons, same buttons and keys as the player's
              Selected Stream block. The stream pair walks the visible
              list (what Ctrl+Up/Down does), the episode pair the series. */}
          <StreamNavButtons
            current={folder}
            folders={folders}
            prevStream={prevStream}
            nextStream={nextStream}
            onPickStream={onPickStream}
            series={{ prev: prevEpisode, next: nextEpisode, siblings: seriesEpisodes }}
            onPickEpisode={onPickEpisode}
            variant="sidebar"
          />
          {/* New episode — series functionality, so it lives with the episode
              navigation (sidebar-reorg phase a; moved up from the footer's
              button pile). OUTSIDE the nav group above: that group is hidden
              for a single-episode series (no prev/next, not standalone), and
              a brand-new series is exactly when this button matters most.
              Heavily used, so it keeps its label whenever the sidebar has
              room (@md against the sidebar root container) and collapses to
              icon-only on very narrow sidebars; blue hover keeps its footer
              identity as the creation verb. */}
          <Tooltip content={isStandalone(meta) ? 'Standalone streams don’t have episodes — enable Series to use this' : 'New episode based on this stream'} side="bottom" shortcut={isStandalone(meta) ? undefined : 'Ctrl+Shift+N'}>
            <button
              type="button"
              onClick={onNewEpisode}
              disabled={isStandalone(meta)}
              className="p-1 rounded flex items-center gap-1 text-xs text-gray-400 hover:text-blue-400 hover:bg-blue-500/10 transition-colors disabled:opacity-30 disabled:cursor-default disabled:hover:bg-transparent disabled:hover:text-gray-400"
            >
              <CopyPlus size={13} />
              <CollapsibleLabel expandClass="@md:grid-cols-[1fr] @md:ms-0" collapsedMarginStart="-ms-1">New episode</CollapsibleLabel>
            </button>
          </Tooltip>
          {/* Archived flag — marks the stream archived (excludes it from the
              "pending" set). In normal flow after the date/nav cluster: it
              used to be absolutely centered in the header row, but at minimum
              window width the left cluster grew into the center and slid
              underneath it. */}
          <Checkbox
            checked={meta?.archived ?? false}
            onChange={(v) => onUpdateMeta({ archived: v })}
            label="Archived"
            color="green"
            size="sm"
            className="shrink-0"
          />
        </div>
      </div>

      {/* Scrollable metadata section. Phase 3a converts the three plain-
          text fields (YouTube title, description, notes) to editable
          inputs with autosave-on-blur. Other fields stay read-only-when-
          present for now; phases 3b/3c add tags, season/episode, twitch,
          and select-style fields (games, stream type). */}
      {/* pr-2 + scrollbar-gutter:stable inset the scrollbar away from the
          window's right edge so the window-resize cursor doesn't win over
          clicks meant for the scrollbar thumb (same fix as the streams
          list's outer wrapper on the old page). */}
      {/* Chromium quirk: padding-bottom on a flex+overflow scroll
          container is clipped from the scrollable area, so `pb-*` on
          this outer wrapper or the inner content div is invisible at
          the end of scroll. The breathing room above the footer is
          enforced via `pb-8` on the Notes section itself (last child).
          Top padding still works fine on the inner content div.

          The inner div is where the section grouping lives:
          gap-8 separates the five top-level sections (Thumbnails,
          Tags, YouTube, Twitch, Notes); each section uses gap-3
          internally so rows within a section keep their original
          breathing room. No labels per the user's preference — the
          extra vertical space alone signals the boundary. */}
      <div ref={sidebarScrollRef} className="flex-1 overflow-y-auto px-5 flex text-xs [scrollbar-gutter:stable]">
        <div className="flex flex-col gap-8 w-full max-w-[80rem] mx-auto pt-4">
            {/* — Files — every file in the folder (videos + thumbnail images).
                Leads the sidebar so past streams open straight onto their
                recordings. In folder-per-stream mode it renders even for an
                EMPTY folder (metadata-only YouTube imports) — the add-files
                tile is the empty state. */}
            {(folder.videos.length > 0 || folder.thumbnails.length > 0 || allowFileImport) && (
              <div className="flex flex-col gap-3">
                <MetaRow label="Files">
                  <StreamFilesGrid
                    folder={folder}
                    metaKey={streamMetaKey(folder.folderPath, folder.date, appConfig.streamsDir)}
                    allowImport={allowFileImport}
                    thumbsKey={thumbsKey}
                    preferredThumbnail={meta?.preferredThumbnail}
                    cloudSyncActive={cloudSyncActive}
                    onSendToPlayer={onSendFileToPlayer}
                    onSendToConverter={onSendFileToConverter}
                    onSendFilesToConverter={onSendFilesToConverter}
                    onSendFilesToCombine={onSendFilesToCombine}
                    ref={filesGridRef}
                    onSetThumbnail={(filePath) => onUpdateMeta({ preferredThumbnail: filePath.split(/[\\/]/).pop() ?? '' })}
                    onDeleteThumbnail={onDeleteThumbnail}
                    onEditThumbnail={onOpenThumbnails}
                    onOpenLightbox={i => setLightboxIndex(i)}
                    onFilesDeleted={onFilesDeleted}
                    highlightFile={fileHighlight}
                    onOpenFolder={onOpenFolder}
                    onOffloadAll={onOffload}
                    onPinAllLocal={onPinLocal}
                  />
                </MetaRow>
              </div>
            )}
            {/* — Tags (SM-level: stream type + topics/games) — Order
                matches the streams list columns (Type, then Games) so
                the eye lands in the same place in both views. */}
            {/* SM-metadata block — Stream Type + Topics/Games share the
                first line (flex-grow, 10rem basis each so the two tag
                combos split the space); the Series segment control sits
                on its own row below. (2026-08-30: it used to wrap in and
                out of the first line via an @[800px] container query,
                but the segment group never sat comfortably beside the
                tag combos at any width, so it got its own row.) */}
            <div className="flex flex-col gap-3">
              <div className="flex gap-3 flex-wrap">
                <div className="flex-1 min-w-0 basis-40">
                  <MetaRow label="Stream type">
                    <TagComboBox
                      values={normalizeStreamTypes(meta?.streamType)}
                      onChange={next => onUpdateMeta({ streamType: next })}
                      allOptions={allStreamTypes}
                      placeholder="e.g. games, other…"
                      emptyLabel="No types"
                      tagColors={tagColors}
                      tagTextures={tagTextures}
                      onNewTag={onNewStreamType}
                      compact
                    />
                  </MetaRow>
                </div>
                <div className="flex-1 min-w-0 basis-40">
                  <MetaRow
                    label="Topics / Games"
                    mergeHint="{topic}"
                    highlighted={activeTitleMergeKeys.has('topic') || activeTitleMergeKeys.has('topics') || activeTitleMergeKeys.has('game') || activeTitleMergeKeys.has('games')}
                    mismatched={broadcastMismatches.get('gameTitle')}
                  >
                    <TagComboBox
                      values={meta?.games ?? []}
                      onChange={next => onUpdateMeta({ games: next })}
                      allOptions={allGames}
                      placeholder="Add topic or game…"
                      emptyLabel="No topics added"
                      compact
                      // Selection drives `meta.primaryGame` — the value
                      // used by both the YT title's {game} merge field and
                      // the Twitch category push. `resolvePrimaryGame`
                      // falls back to games[0] when no explicit primary
                      // exists, so the ring is always on *some* chip when
                      // the list is non-empty.
                      selectedValue={resolvePrimaryGame(meta)}
                      onSelectValue={v => onUpdateMeta({ primaryGame: v })}
                      reorderable
                    />
                  </MetaRow>
                </div>
              </div>
              {/* Series segment control (2026-08-30 polish): one bordered
                  unit — [toggle │ S <season> │ E <episode>] — instead of
                  a floating checkbox over two separate stepper boxes. The
                  whole left half-pill IS the checkbox (no inner square —
                  a check glyph that lights up when on), anchoring the
                  group it governs (the combine-push "wrapping control"
                  pattern, mirrored to this edge); unchecked leaves the
                  number segments visible but disabled so the group never
                  reflows. One shared label line carries both merge chips
                  (MetaRow's classes verbatim — it only supports a single
                  hint). S/E prefixes deliberately mirror the [S4E9]
                  title output format. */}
              <div className="flex flex-col">
                  <span className="text-[10px] uppercase tracking-wide text-gray-400 flex items-center gap-1.5 min-h-[16px]">
                    Series
                    <span className="text-gray-400 font-semibold normal-case">→</span>
                    <span className={`${activeTitleMergeKeys.has('season') ? MERGE_FIELD_CHIP_CLASS : MERGE_FIELD_CHIP_GHOST} normal-case tracking-normal`}>season</span>
                    <span className={`${activeTitleMergeKeys.has('episode') ? MERGE_FIELD_CHIP_CLASS : MERGE_FIELD_CHIP_GHOST} normal-case tracking-normal`}>episode</span>
                  </span>
                  <div className="flex items-stretch w-fit bg-navy-900/70 border border-white/10 rounded-lg overflow-hidden">
                    {/* Shared TogglePill (unified 2026-08-30 — the
                        hand-rolled twin and the Twitch pills could drift).
                        Also clears the auto-detect pending flag — a manual
                        toggle means the user owns the value going forward;
                        without this, clearing then re-adding games[] later
                        could silently flip the user's choice. Enabling
                        Series also fills season/episode from a matching
                        existing series (same logic as the auto-detect), so
                        turning it on by hand isn't left with empty
                        placeholder fields. */}
                    <TogglePill
                      segment
                      checked={meta?.isSeries !== false}
                      tooltip={isStandalone(meta) ? 'Mark as a series episode — enables season/episode numbering' : 'Make this a standalone stream — turns off season/episode numbering'}
                      onChange={v => {
                        if (!v) { onUpdateMeta({ isSeries: false, seriesAutoDetectPending: undefined }); return }
                        const primary = resolvePrimaryGame(meta) || meta?.games?.[0] || ''
                        const nums = primary ? computeSeriesNumbers(primary) : null
                        const update: Partial<StreamMeta> = { isSeries: true, seriesAutoDetectPending: undefined }
                        if (nums) {
                          if (!meta?.ytSeason) update.ytSeason = nums.ytSeason
                          if (!meta?.ytEpisode && autoNumberEpisodes) update.ytEpisode = nums.ytEpisode
                        }
                        onUpdateMeta(update)
                      }}
                    />
                    <div className={`flex items-center ${isStandalone(meta) ? 'opacity-50' : ''}`}>
                      <span className="pl-2 pr-0.5 text-[10px] font-medium text-gray-500 select-none">S</span>
                      <NumberStepperField
                        frameless
                        disabled={isStandalone(meta)}
                        value={meta?.ytSeason ?? ''}
                        placeholder="1"
                        onSave={handleSeasonSave}
                        className="w-12"
                      />
                    </div>
                    <div className={`flex items-center border-l border-white/10 ${isStandalone(meta) ? 'opacity-50' : ''}`}>
                      <span className="pl-2 pr-0.5 text-[10px] font-medium text-gray-500 select-none">E</span>
                      <NumberStepperField
                        frameless
                        disabled={isStandalone(meta)}
                        value={meta?.ytEpisode ?? ''}
                        placeholder="—"
                        onSave={v => onUpdateMeta({ ytEpisode: v })}
                        className="w-12"
                      />
                    </div>
                  </div>
              </div>
            </div>
            {/* — YouTube — */}
            <div className="flex flex-col gap-3">
            {/* YouTube title — pushed below the merge-field params since the
                title is normally derived from them via a template. The
                template selector reads "Assign template" (vs "Apply template"
                on description / tags) because picking one here BINDS the
                template to the stream — future merge-field edits keep
                re-rendering it until the user clears or hand-edits. */}
            <MetaRow
              label="YouTube title"
              attachRight
              mismatched={broadcastMismatches.get('title')}
              right={
                <div className="flex items-center gap-2">
                  {canSaveTitleTemplate && <SaveAsTemplateButton onSave={handleSaveTitleTemplate} />}
                  <InlineTemplateSelect
                    items={ytTitleTemplates}
                    value={titleTplId}
                    onChange={applyTitleTemplate}
                    placeholder="Assign template"
                    icon={<Link2 size={11} />}
                    tabbed
                    tabActive={!!titleTplId}
                  />
                </div>
              }
            >
              <TemplateBodyEditor
                value={meta?.ytTitle ?? ''}
                placeholder="Title for YouTube upload…"
                onSave={handleTitleSave}
                tabAttached
                tabActive={!!titleTplId}
                knownKeys={titleMergeKeySet}
                inapplicableKeys={titleInapplicableKeySet}
                insertRef={titleInsertRef}
                aiFetcher={aiFetchTitle}
                onAiReject={handleAiReject('title')}
              />
              <MergeFieldPicker
                keys={titlePickerKeys}
                onInsert={k => titleInsertRef.current?.(`{${k}}`)}
              />
              {/* Preview + char counter. Preview only shows when the
                  body contains a merge-field token (a static title would
                  just echo itself). The counter always shows and counts
                  the *resolved* title — that's the string that publishes
                  + is what the limit applies to. */}
              {(() => {
                const rendered = applyMergeFields(meta?.ytTitle ?? '', mergeFields)
                return (
                  <>
                    {hasYtTitleMergeFields(meta?.ytTitle ?? '') && (
                      <p className="mt-2 text-xs text-gray-200 leading-snug flex items-baseline gap-1.5">
                        <span className="text-[10px] text-gray-500 uppercase tracking-wide shrink-0">Preview</span>
                        <span>{rendered || <span className="italic text-gray-500">(empty)</span>}</span>
                      </p>
                    )}
                    <TitleCharCounter count={rendered.length} limit={YT_TITLE_CHAR_LIMIT} />
                  </>
                )
              })()}
            </MetaRow>
            {/* Tagline — purely a title-driver, so it lives directly
                below the title field. Label + merge-hint badge format
                mirrors Topics / Games so the merge-fed fields read
                consistently. Highlighted when the bound template's
                body references {tagline} or {title} (both alias to
                ytCatchyTitle). */}
            <MetaRow
              label="Tagline"
              mergeHint="{tagline}"
              highlighted={taglineActive}
            >
              <EditableTextField
                value={meta?.ytCatchyTitle ?? ''}
                placeholder="catchy tagline…"
                onSave={v => onUpdateMeta({ ytCatchyTitle: v })}
                aiFetcher={aiFetchTagline}
                onAiReject={handleAiReject('tagline')}
              />
            </MetaRow>
            {/* YouTube thumbnail — informational only (2026-08-30): the
                push always uploads the stream item's primary thumbnail;
                choosing it lives in the files grid (set-as-thumbnail,
                variants, the editor). The old per-push override picker
                was transient state (deliberately never persisted) that
                the primary-thumbnail workflow made redundant. The files
                grid guards the affordance (STR-10: only best-fit images
                offer it); the warning below covers the leftover case of
                a primary that predates the guard or lost eligibility. */}
            <MetaRow label="YouTube thumbnail" mismatched={!!selectedBroadcast && thumbnailNeedsPush ? 'local' : undefined}>
              {folder.thumbnails.length === 0 ? (
                <p className="text-xs text-gray-400 italic">No images found in this stream folder.</p>
              ) : (
                <div className="flex flex-col gap-0.5 min-w-0">
                  <p className="text-[11px] text-gray-300 font-mono truncate">
                    {resolvedStreamItemThumb?.split(/[\\/]/).pop() ?? '(none)'}
                  </p>
                  <p className="text-[10px] text-gray-400">The stream item thumbnail. Uploads alongside the YouTube push from the footer; change it from the files grid above.</p>
                  {primaryThumbUploadable === false && (
                    <p className="flex items-start gap-1 text-[10px] text-amber-300">
                      <AlertTriangle size={10} className="shrink-0 mt-0.5" />
                      <span>This image doesn't meet YouTube's thumbnail rules (JPG, PNG, GIF, or WebP, 2 MB max), so the upload part of a push will fail. Pick another image in the files grid.</span>
                    </p>
                  )}
                </div>
              )}
            </MetaRow>
            <MetaRow
              label="YouTube description"
              attachRight
              mismatched={broadcastMismatches.get('description')}
              right={
                <div className="flex items-center gap-2">
                  {descHasChips && (
                    <Tooltip content={descPreview ? 'Back to editing' : 'Preview rendered text'} side="top">
                      <button
                        type="button"
                        onClick={() => setDescPreview(p => !p)}
                        className={`p-1 rounded transition-colors ${descPreview ? 'bg-white/10 text-gray-200' : 'text-gray-400 hover:text-gray-200 hover:bg-white/5'}`}
                        aria-label={descPreview ? 'Back to editing' : 'Preview rendered text'}
                      >
                        {descPreview ? <PencilLine size={13} /> : <Eye size={13} />}
                      </button>
                    </Tooltip>
                  )}
                  {canSaveDescTemplate && <SaveAsTemplateButton onSave={handleSaveDescTemplate} />}
                  <InlineTemplateSelect
                    items={ytDescTemplates}
                    value={descTplId}
                    onChange={applyDescTemplate}
                    placeholder="Start with template"
                    labelOverride={descBody.trim() ? 'Overwrite with template' : 'Start with template'}
                    icon={<ListRestart size={11} />}
                    tabbed
                  />
                </div>
              }
            >
              {/* Edit mode: chip editor showing each merge field's resolved
                  value inline (so the body reads like the final description),
                  fully editable. Preview mode: the resolved plain text,
                  read-only. The editable source is the raw body
                  (`ytDescriptionTemplate`); a bake effect resolves it into
                  `meta.ytDescription` (what's pushed + compared). Legacy streams
                  fall back to the already-resolved `ytDescription`. `key`
                  remounts on stream switch so editor state resets. */}
              {descPreview && descHasChips ? (
                // Mirrors the editor's box exactly (same padding, text size,
                // line-height, min-height, border) + the same drag-resize strip
                // and shared `descHeight` so toggling edit⇄preview doesn't shift
                // the layout. A div (not <pre>) inherits the app sans font.
                <div className="w-full flex flex-col">
                  <div
                    ref={descPreviewRef}
                    className="relative z-10 w-full bg-navy-900/70 border border-white/10 rounded-lg rounded-tr-none px-2 py-1 text-xs text-gray-200 leading-relaxed whitespace-pre-wrap overflow-y-auto"
                    style={{ minHeight: 96, height: descHeight ?? undefined }}
                  >
                    {(meta?.ytDescription ?? '') || <span className="italic text-gray-500">Description for YouTube upload…</span>}
                  </div>
                  <div
                    onMouseDown={(e) => {
                      e.preventDefault()
                      const el = descPreviewRef.current
                      if (!el) return
                      const startY = e.clientY
                      const startHeight = el.offsetHeight
                      const onMove = (me: MouseEvent) => setDescHeight(Math.max(40, startHeight + me.clientY - startY))
                      const onUp = () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp) }
                      window.addEventListener('mousemove', onMove)
                      window.addEventListener('mouseup', onUp)
                    }}
                    onDoubleClick={() => setDescHeight(null)}
                    className="group relative z-0 cursor-ns-resize flex items-center justify-center h-4 rounded-b-lg hover:bg-white/5 transition-colors pt-[8px] mt-[-8px]"
                  >
                    <Tooltip content="Drag to resize · double-click to reset" side="bottom">
                      <GripHorizontal size={10} className="text-gray-500 group-hover:text-gray-300" />
                    </Tooltip>
                  </div>
                </div>
              ) : (
                <>
                  <TemplateBodyEditor
                    key={folder.relativePath}
                    value={descBody}
                    placeholder="Description for YouTube upload…"
                    onSave={v => onUpdateMeta({ ytDescriptionTemplate: v })}
                    multiline
                    minHeight={96}
                    height={descHeight}
                    onHeightChange={setDescHeight}
                    tabAttached
                    knownKeys={descMergeKeySet}
                    inapplicableKeys={descInapplicableKeySet}
                    resolvedValues={descResolvedValues}
                    insertRef={descInsertRef}
                    aiFetcher={aiFetchDescription}
                  onAiReject={handleAiReject('description')}
                  />
                  <MergeFieldPicker keys={descPickerKeys} onInsert={k => descInsertRef.current?.(`{${k}}`)} />
                </>
              )}
              {/* Char counter on the resolved length (what actually publishes). */}
              {(() => {
                const rendered = meta?.ytDescription ?? ''
                const over = rendered.length > YT_DESCRIPTION_CHAR_LIMIT
                return (
                  <p className={`mt-1 text-[10px] text-right ${over ? 'text-red-400' : 'text-gray-500'}`}>
                    {rendered.length} / {YT_DESCRIPTION_CHAR_LIMIT}
                  </p>
                )
              })()}
            </MetaRow>
            <MetaRow
              label="YouTube tags"
              attachRight
              mismatched={broadcastMismatches.get('tags')}
              right={
                <div className="flex items-center gap-2">
                  {suggestedYtTagsTemplate && (
                    <UseSuggestedTagsButton
                      template={suggestedYtTagsTemplate}
                      existingCount={meta?.ytTags?.length ?? 0}
                      onApply={() => applyTagsTemplate(suggestedYtTagsTemplate.id)}
                    />
                  )}
                  {matchingTagTemplate && (
                    <Tooltip content={`Mark these tags as coming from the "${matchingTagTemplate.name}" template. Tags stay as-is; future edits to the template will sync into this stream.`} side="top">
                      <button
                        type="button"
                        onClick={() => onUpdateMeta({ ytTagsTemplateId: matchingTagTemplate.id })}
                        className="text-xs text-gray-400 hover:text-gray-200 transition-colors"
                      >
                        Bind to &ldquo;{matchingTagTemplate.name}&rdquo;
                      </button>
                    </Tooltip>
                  )}
                  {canSaveTagsTemplate && (
                    <SaveAsTemplateButton
                      onSave={handleSaveTagsTemplate}
                      suggestedName={suggestedTagTemplateName}
                      existingNames={ytTagTemplates.map(t => t.name)}
                    />
                  )}
                  <InlineTemplateSelect
                    items={ytTagTemplates}
                    value={tagsTplId}
                    onChange={applyTagsTemplate}
                    placeholder="Assign template"
                    icon={<Link2 size={11} />}
                    tabbed
                    tabActive={!!tagsTplId}
                  />
                </div>
              }
            >
              <div className="flex flex-col gap-1">
                <TagChipEditor
                  value={meta?.ytTags ?? []}
                  placeholder="Add tag…"
                  onChange={next => onUpdateMeta(tagsTplId ? { ytTags: next, ytTagsTemplateId: '' } : { ytTags: next })}
                  sortOnBlur
                  tabAttached
                  tabActive={!!tagsTplId}
                  aiFetcher={aiFetchTags}
                  onAiReject={handleAiReject('tags')}
                  footerRight={(() => {
                    const tags = meta?.ytTags ?? []
                    const chars = tags.reduce((n, t) => n + t.length + (/\s/.test(t) ? 2 : 0), 0) + Math.max(0, tags.length - 1)
                    const over = chars > YT_TAG_CHAR_LIMIT
                    const atMax = chars === YT_TAG_CHAR_LIMIT
                    const cls = over ? 'text-red-400' : atMax ? 'text-amber-400' : 'text-gray-400'
                    return (
                      <p className={`text-[10px] tabular-nums ${cls}`}>
                        {tags.length} tags · {chars} / {YT_TAG_CHAR_LIMIT} chars
                      </p>
                    )
                  })()}
                />
              </div>
            </MetaRow>
            {/* YouTube Category. Sits after Tags to mirror Studio's
                field order (Title → Description → Tags → Category).
                Effective value falls back to the broadcast's current
                categoryId so the dropdown shows something sensible
                even before the user explicitly picks one — the push
                handler honors the same fallback so we don't
                accidentally overwrite YouTube's auto-derived value
                with "unset." When the selected category is one that
                has a Studio sub-field the API can't set (currently
                just Gaming → "Game"), the push-success banner adds a
                reminder. */}
            <MetaRow label="YouTube category" mismatched={broadcastMismatches.get('categoryId')}>
              <div className="relative">
                <select
                  ref={ytCategorySelectRef}
                  value={meta?.ytCategoryId ?? ''}
                  onChange={e => onUpdateMeta({ ytCategoryId: e.target.value || undefined })}
                  className="select-themed w-full bg-navy-900 border border-white/10 text-gray-200 text-xs rounded-lg pl-2 pr-7 py-1.5 focus:outline-none focus:ring-2 focus:ring-accent-500/40 disabled:opacity-40 disabled:cursor-not-allowed"
                  disabled={!ytConnected || ytCategories.length === 0}
                >
                  <option value="">— None —</option>
                  {ytCategories.filter(c => c.assignable).map(c => (
                    <option key={c.id} value={c.id}>{c.title}</option>
                  ))}
                </select>
              </div>
            </MetaRow>
            </div>
            {/* — Twitch — */}
            <div className="flex flex-col gap-3">
            {/* Sync flags default to true (undefined → synced), but the
                toggles present the INVERTED reading (2026-08-30): these are
                overrides, so the pill is off by default and turning it ON
                activates the custom input. While off, a disabled read-only
                field shows the inherited value (what Twitch will actually
                receive) with a "Defaults to …" hint beside the pill. */}
            {/* Title and category each get their own full-width row —
                side-by-side columns made toggling the title override
                reflow the whole section when it jumped to full width
                for the editor, so the columns are gone (2026-08-30). */}
            <div>
                <MetaRow
                  label="Twitch title"
                  attachRight
                  // Full YouTube-title parity (that field is the reference):
                  // template tab in the label row, attached flush to the
                  // lockup's top-right corner. attachRight is inert while
                  // the override is off (right is undefined → plain row).
                  right={meta?.syncTitle === false ? (
                    <div className="flex items-center gap-2">
                      {canSaveTwitchTitleTemplate && <SaveAsTemplateButton onSave={handleSaveTwitchTitleTemplate} />}
                      <InlineTemplateSelect
                        items={ytTitleTemplates}
                        value={twitchTitleTplId}
                        onChange={applyTwitchTitleTemplate}
                        placeholder="Assign template"
                        icon={<Link2 size={11} />}
                        tabbed
                        tabActive={!!twitchTitleTplId}
                      />
                    </div>
                  ) : undefined}
                >
                  {(() => {
                    const override = meta?.syncTitle === false
                    const rendered = applyMergeFields((override ? meta?.twitchTitle : meta?.ytTitle) ?? '', mergeFields)
                    // The pill is identical in both branches below — defined
                    // once so the two lockup constructions can't drift.
                    const pill = (
                      <TogglePill
                        segment
                        checked={override}
                        // Enabling seeds the override from what it was
                        // inheriting — template BODY + binding, so the
                        // chips carry over and the user edits from
                        // there (or clears for something new).
                        onChange={v => onUpdateMeta(v
                          ? { syncTitle: false, twitchTitle: meta?.ytTitle ?? '', twitchTitleTemplateId: meta?.ytTitleTemplateId ?? '' }
                          : { syncTitle: true })}
                        tooltip={override ? 'Go back to reusing the YouTube title' : 'Write a custom Twitch title instead of reusing the YouTube title'}
                      />
                    )
                    return (
                      <div className="flex flex-col gap-1">
                        {override ? (
                          /* Override lockup: the pill ATTACHES to a fully
                             normal TemplateBodyEditor (own border, tab
                             attach, focus ring — exact YouTube-title field)
                             via attachLeft, stepper-style: pill host is
                             border-r-0, the editor's left border is the
                             seam. GRID, not flex: the editor renders its
                             AI-hint line as a sibling AFTER itself, and a
                             flex row would stretch the pill to include the
                             hint's height. display:contents flattens the
                             editor+hint fragment into the grid — editor in
                             the first row beside the pill, hint spanning the
                             full second row ([&>p]:col-span-2 from col 1) so
                             it left-aligns with the INSERT/PREVIEW lines
                             below, BELOW the box like the YouTube field. */
                          <div className="grid grid-cols-[auto_minmax(0,1fr)]">
                            <div className={`flex bg-navy-900/70 border border-r-0 rounded-l-lg overflow-hidden ${twitchTitleTplId ? 'border-white/[0.18]' : 'border-white/10'}`}>
                              {pill}
                            </div>
                            <div className="contents [&>p]:col-start-1 [&>p]:col-span-2">
                              <TemplateBodyEditor
                                attachLeft
                                tabAttached
                                tabActive={!!twitchTitleTplId}
                                value={meta?.twitchTitle ?? ''}
                                placeholder="Title for Twitch broadcast…"
                                onSave={handleTwitchTitleSave}
                                knownKeys={titleMergeKeySet}
                                inapplicableKeys={titleInapplicableKeySet}
                                insertRef={twitchTitleInsertRef}
                                aiFetcher={aiFetchTitle}
                                onAiReject={handleAiReject('title')}
                              />
                            </div>
                          </div>
                        ) : (
                          /* Off: simple bordered lockup around the pill and
                             a read-only view of the inherited YouTube title
                             (what the push actually sends). No hint sibling
                             here, so plain flex is safe. */
                          <div className="flex items-stretch bg-navy-900/70 border border-white/10 rounded-lg overflow-hidden">
                            {pill}
                            <div className="flex-1 min-w-0 flex items-center">
                              <div className="w-full px-2 py-1 text-xs text-gray-500 truncate cursor-not-allowed select-none">
                                {rendered || <span className="italic">(no YouTube title yet)</span>}
                              </div>
                            </div>
                          </div>
                        )}
                        {!override && <span className="text-[10px] text-gray-400">Using YouTube title</span>}
                        {override && (
                          <MergeFieldPicker
                            keys={titlePickerKeys}
                            onInsert={k => twitchTitleInsertRef.current?.(`{${k}}`)}
                          />
                        )}
                        {override && hasYtTitleMergeFields(meta?.twitchTitle ?? '') && (
                          <p className="mt-1 text-xs text-gray-200 leading-snug flex items-baseline gap-1.5">
                            <span className="text-[10px] text-gray-500 uppercase tracking-wide shrink-0">Preview</span>
                            <span>{rendered || <span className="italic text-gray-500">(empty)</span>}</span>
                          </p>
                        )}
                        {override && <TitleCharCounter count={rendered.length} limit={TWITCH_TITLE_CHAR_LIMIT} />}
                      </div>
                    )
                  })()}
                </MetaRow>
              </div>
              <div>
                <MetaRow label="Twitch category">
                  {(() => {
                    const override = meta?.syncGame === false
                    return (
                      <div className="flex flex-col gap-1">
                        {/* Lockup: [override pill │ value], series-group
                            construction, spanning its column. Default
                            mode's value slot: with several tags the
                            pinned topic dropdown IS the interactive
                            default (choosing which tag Twitch uses —
                            independent of the title's {topic}), rendered
                            frameless via !important overrides (TopicSelect
                            appends className after its base); with one or
                            none, a read-only view of the resolved tag.
                            Override mode swaps in the free-text field,
                            frameless the same way. */}
                        <div className="flex items-stretch bg-navy-900/70 border border-white/10 rounded-lg overflow-hidden">
                          <TogglePill
                            segment
                            checked={override}
                            // Enabling seeds the override with the resolved
                            // tag it was inheriting — edit from there.
                            onChange={v => onUpdateMeta(v
                              ? { syncGame: false, twitchGameName: resolveTwitchGame(meta) || '' }
                              : { syncGame: true })}
                            tooltip={override ? 'Go back to picking the category from the topic/game tags' : 'Type a custom Twitch category instead of using the topic/game tags'}
                          />
                          <div className="flex-1 min-w-0 flex items-center">
                            {override ? (
                              <EditableTextField
                                value={meta?.twitchGameName ?? ''}
                                placeholder="Twitch category override…"
                                onSave={v => onUpdateMeta({ twitchGameName: v })}
                                className="!bg-transparent !border-0 !rounded-none focus:!bg-white/5"
                              />
                            ) : (meta?.games?.length ?? 0) > 1 ? (
                              <TopicSelect
                                topics={meta!.games}
                                value={resolveTwitchGame(meta)}
                                onChange={v => onUpdateMeta({ twitchGameName: v })}
                                aria-label="Twitch category topic"
                                className="w-full !max-w-none !bg-transparent !border-0 !rounded-none mx-1"
                              />
                            ) : (
                              <div className="w-full px-2 py-1 text-xs text-gray-500 truncate cursor-not-allowed select-none">
                                {resolveTwitchGame(meta) || <span className="italic">(no topic/game tag yet)</span>}
                              </div>
                            )}
                          </div>
                        </div>
                        {!override && <span className="text-[10px] text-gray-400">Using the picked Topic / Game tag</span>}
                      </div>
                    )
                  })()}
                </MetaRow>
              </div>
            <MetaRow
              label="Twitch tags"
              attachRight
              right={
                <div className="flex items-center gap-2">
                  {canSaveTwitchTagsTemplate && (
                    <SaveAsTemplateButton
                      onSave={handleSaveTwitchTagsTemplate}
                      suggestedName={suggestedTwitchTagTemplateName}
                      existingNames={twitchTagTemplates.map(t => t.name)}
                    />
                  )}
                  <InlineTemplateSelect
                    items={twitchTagTemplates}
                    value={twitchTagsTplId}
                    onChange={applyTwitchTagsTemplate}
                    placeholder="Assign template"
                    icon={<Link2 size={11} />}
                    tabbed
                    tabActive={!!twitchTagsTplId}
                  />
                </div>
              }
            >
              <div className="flex flex-col gap-1">
                <TagChipEditor
                  value={meta?.twitchTags ?? []}
                  placeholder="Add tag…"
                  onChange={next => onUpdateMeta(twitchTagsTplId ? { twitchTags: next, twitchTagsTemplateId: '' } : { twitchTags: next })}
                  tabAttached
                  tabActive={!!twitchTagsTplId}
                  aiFetcher={aiFetchTwitchTags}
                  onAiReject={handleAiReject('twitch-tags')}
                  footerRight={(() => {
                    const tags = meta?.twitchTags ?? []
                    const { compat, skipped } = toTwitchCompatibleTags(tags)
                    return (
                      <p className="text-[10px] tabular-nums text-gray-400 text-right">
                        {compat.length} / {TWITCH_TAG_MAX_COUNT} valid
                        {skipped.length > 0 && <span className="text-amber-400 ml-1">· {skipped.length} invalid (alphanumeric only, ≤25 chars)</span>}
                      </p>
                    )
                  })()}
                />
              </div>
            </MetaRow>
            </div>
            {/* — Notes —
                pb-8 lives on THIS section instead of the scroll wrapper.
                Chromium clips padding-bottom from a flex+overflow scroll
                container, so the only way to leave breathing room above
                the footer when scrolled all the way down is to put it on
                the last child. */}
            <div className="flex flex-col gap-3 pb-8">
              <MetaRow label="Notes">
                <EditableTextField
                  key={`notes-${folder.folderPath}`}
                  autoGrow
                  multiline
                  rows={3}
                  value={meta?.comments ?? ''}
                  placeholder="Free-form notes for this stream…"
                  onSave={v => onUpdateMeta({ comments: v })}
                />
              </MetaRow>
            </div>
        </div>
      </div>

      {/* Sticky bottom action area. Top → bottom:
            0. Feedback banners + Studio-task reminder (top of the footer
               so appearing/disappearing rows only change its height here
               instead of shoving the broadcast + push rows around)
            1. Broadcast picker (YouTube linkage + privacy controls)
            2. Push pills (YouTube + Twitch — the publishing climax of the sidebar)
            3. Row-level action buttons (Player/Converter/folder/Archive/Delete)
          Action row sits at the very bottom so destructive verbs
          (Delete, Archive) are last in the visual flow — and the
          broadcast-picker → push-pills publishing path reads
          top-to-bottom uninterrupted. */}
      <div className="shrink-0 border-t border-white/5 bg-navy-700 px-3 py-2 flex flex-col gap-2">
        {/* Banner stack — multiple entries can coexist (e.g. a YouTube
            success and a Twitch success from the same Push-to-all),
            each rendering as its own row. Each banner is a flex row
            (not a <button>) so the optional action link can sit
            alongside the message without nesting interactive elements
            inside a button. Clicking anywhere on the body dismisses
            that one banner; the action button stops propagation to
            open the URL without dismissing first. */}
        {banners.length > 0 && (
          <div className="flex flex-col gap-1.5">
            {banners.map(banner => (
              <Tooltip key={banner.id} content="Dismiss" triggerClassName="block">
              <div
                onClick={() => onDismissBanner(banner.id)}
                className={`flex items-center gap-2 text-left text-[11px] rounded-md px-2.5 py-1.5 border transition-colors cursor-pointer ${
                  banner.type === 'success'
                    ? 'bg-green-500/10 border-green-500/30 text-green-300 hover:bg-green-500/15'
                    : 'bg-red-500/10 border-red-500/30 text-red-300 hover:bg-red-500/15'
                }`}
              >
                <span className="flex-1">{banner.message}</span>
                {banner.action && (
                  <button
                    type="button"
                    onClick={e => { e.stopPropagation(); window.api.openUrl(banner.action!.url) }}
                    className="shrink-0 underline underline-offset-2 hover:no-underline"
                  >
                    {banner.action.label}
                  </button>
                )}
              </div>
              </Tooltip>
            ))}
          </div>
        )}
        {(() => {
          // Persistent Studio-task row (STR-14). The transient post-push
          // banner above proved miss-able, so pushes of categories with a
          // Studio-only field also persist a task into meta; it surfaces
          // here after a quiet window and only "Done" clears it (per
          // video id, forever). The Data API can't READ these fields, so
          // this is honestly worded as a task, never a status claim.
          const rem = meta?.studioFieldReminder
          if (!rem || rem.dismissedAt || rem.videoId !== meta?.ytVideoId) return null
          const fragment = STUDIO_REMINDER_FRAGMENTS[rem.categoryId]
          if (!fragment) return null
          if (Date.now() - rem.pushedAt < STUDIO_REMINDER_DELAY_MS) return null
          return (
            <div className="flex items-center gap-2 text-left text-[11px] rounded-md px-2.5 py-1.5 border bg-amber-500/10 border-amber-500/30 text-amber-300">
              <span className="flex-1">Reminder: set {fragment} for this video in Studio.</span>
              <Tooltip content="Open this video's edit page in YouTube Studio" side="top">
                <button
                  type="button"
                  onClick={() => window.api.openUrl(`https://studio.youtube.com/video/${rem.videoId}/edit`)}
                  className="shrink-0 underline underline-offset-2 hover:no-underline"
                >
                  Open in Studio
                </button>
              </Tooltip>
              <Tooltip content="Mark as done. SM won't remind again for this video." side="top">
                <button
                  type="button"
                  onClick={dismissStudioReminder}
                  className="shrink-0 underline underline-offset-2 hover:no-underline"
                >
                  Done
                </button>
              </Tooltip>
            </div>
          )
        })()}
        {/* Broadcast picker — first CONTROL in the footer (only the
            transient banner/reminder rows sit above) because picking
            a broadcast IS the prerequisite for the YouTube push pill
            directly below it. Only renders when YT is connected. */}
        {ytConnected && (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-wide text-gray-200 flex items-center gap-1.5">
                <LucideYoutube size={11} className="text-red-400/70" />
                {isPastStream ? 'Linked YouTube video' : 'Linked YouTube broadcast'}
              </span>
              <div className="flex items-center gap-2">
                {/* Pull info from YouTube — only when there's actually a
                    mismatch worth pulling. Title and description are
                    overwritten unconditionally (the user reaches for
                    this when they've edited in Studio and want SM in
                    sync); gameTitle and tags are skipped when remote
                    is empty so we don't clobber local values with a
                    "no value" YT default. Date isn't pulled — that
                    requires renaming the folder via the dedicated
                    reschedule flow, so the date click in the header is
                    the right path for it. */}
                {selectedBroadcast && broadcastMismatch && !quotaExceeded && (
                  <Tooltip content={isPastStream
                    ? 'Replace local title / description / game / tags / category with what is on YouTube right now'
                    : 'Replace local title / description / game / tags / category with what is on YouTube right now (does not pull date — use the date in the header to reschedule)'}>
                    <button
                      type="button"
                      onClick={() => {
                        if (!selectedBroadcast) return
                        // Force any focused textarea/input to commit its
                        // autosave-on-blur BEFORE our pull writes meta,
                        // so the two updates land in a deterministic
                        // order (autosave first, pull second). Browser
                        // mousedown fires blur synchronously in most
                        // cases, but Tooltip + portal mounts have
                        // produced flaky timing where the blur event
                        // races our click handler.
                        const active = document.activeElement as HTMLElement | null
                        if (active && (active.tagName === 'TEXTAREA' || active.tagName === 'INPUT')) {
                          active.blur()
                        }
                        // Build the pull patch via the shared helper (same one
                        // the empty-state bulk pull uses) — overwrites local
                        // title/description/game/tags/category/privacy with
                        // YouTube's values and snapshots them as ytLastPushed*
                        // so the direction dots read in-sync. Date is not pulled
                        // (folder rename belongs to the reschedule flow).
                        onUpdateMeta(buildPullUpdate(selectedBroadcast))
                      }}
                      className="text-[10px] text-gray-400 hover:text-gray-200 transition-colors flex items-center gap-1"
                    >
                      <RefreshCw size={11} /> Pull stream details from YouTube
                    </button>
                  </Tooltip>
                )}
                {/* Link / Change and Unlink live on this row, out of the
                    item's box: inside it they covered the title at the
                    sidebar's narrowest width. */}
                <Tooltip content="Picking is disabled while the YouTube quota is exhausted." open={quotaExceeded ? undefined : false}>
                  <button
                    type="button"
                    disabled={quotaExceeded || (!isPastStream && ytBroadcastsLoading)}
                    onClick={() => {
                      if (isPastStream) onLoadAllVods()
                      setLinkPickerOpen(true)
                    }}
                    className="text-[10px] text-gray-400 hover:text-gray-200 transition-colors flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:text-gray-400"
                  >
                    <Link2 size={11} /> {linkedId ? 'Change' : (isPastStream ? 'Link a video' : 'Link a broadcast')}
                  </button>
                </Tooltip>
                {linkedId && (
                  <Tooltip content={isPastStream ? 'Unlink this video' : 'Unlink this broadcast'}>
                    <button
                      type="button"
                      onClick={() => onUpdateMeta({ ytVideoId: '' })}
                      className="text-[10px] text-red-400 hover:text-red-300 transition-colors flex items-center gap-1"
                    >
                      <Unlink size={11} /> Unlink
                    </button>
                  </Tooltip>
                )}
              </div>
            </div>
            {linkedVideoMissing && (
              <div className="flex items-start gap-2 mb-1.5 rounded-lg border border-yellow-400/40 bg-yellow-900/20 px-2.5 py-1.5 text-[11px] text-yellow-400">
                <AlertTriangle size={12} className="shrink-0 mt-0.5" />
                <span>The linked YouTube video is no longer available. It may have been deleted on YouTube. Unlink to clear it.</span>
              </div>
            )}
            {/* The linked video, and the button that opens the link modal
                (STR-39). The drop-up that used to sit here grew upward
                from the footer and reflowed as the list loaded. When the
                pool cannot see the linked id (a quota outage blocked the
                fetch, or only a cached copy is in), the row is drawn from
                local meta so the link does not read as missing;
                selectedBroadcast, which drives the mismatch dots, stays
                null so nothing pretends to be in sync. */}
            <div className={`bg-navy-900 border border-white/10 rounded-lg overflow-hidden ${quotaExceeded ? 'opacity-70' : ''}`}>
              {/* The same row the link modal draws (VideoRow), so the
                  footer shows the thumbnail, date and privacy to confirm
                  the link against. */}
              <VideoRow
                kind={isPastStream ? 'video' : 'broadcast'}
                placeholderTitle="No linked video or broadcast"
                // The one loading sign for the section: the record of a
                // linked video is still on its way.
                loading={!!linkedId && !selectedBroadcast && !linkedVideoMissing}
                links={linkedId ? {
                  watchUrl: `https://youtu.be/${linkedId}`,
                  studioUrl: `https://studio.youtube.com/video/${linkedId}/${isPastStream ? 'edit' : 'livestreaming'}`,
                } : undefined}
                // The thumbnail URL carries the pushed thumbnail's hash,
                // so a new picture is a new URL for the browser's cache;
                // the plain URL went on showing the old picture or
                // YouTube's placeholder until a reload.
                broadcast={selectedBroadcast
                  ? { ...selectedBroadcast, snippet: { ...selectedBroadcast.snippet, thumbnailUrl: bustThumbUrl(selectedBroadcast.snippet.thumbnailUrl, meta?.ytThumbnailPushedHash) } }
                  : (linkedId ? {
                  id: linkedId,
                  snippet: {
                    // The template body resolved, so the cached title
                    // reads as the rendered string, not placeholders;
                    // else the pushed snapshot, else the bare id.
                    title: applyMergeFields(meta?.ytTitle ?? '', mergeFields).trim()
                      || meta?.ytLastPushedTitle?.trim()
                      || `Video ${linkedId}`,
                    description: '',
                    scheduledStartTime: !isPastStream && meta?.scheduledTime
                      ? `${folder.date}T${meta.scheduledTime}:00`
                      : undefined,
                  },
                  status: { lifeCycleStatus: '', privacyStatus: '' },
                } : null)}
              />
              {/* Time + Privacy row for the linked state. Mirrors the
                  unlinked Create-broadcast row so the only difference
                  between the two states' editable controls is the
                  trailing button (Copy URL here vs Create broadcast over
                  there). Time is suppressed for past / live broadcasts —
                  YouTube rejects schedule edits once a broadcast has
                  started or finished. Edits stage in meta; the Push to
                  YouTube button picks them up. */}
              {linkedId && !linkedVideoMissing && (
                // Render as soon as the stream is linked (linkedId is local) and
                // disable until the broadcast/VOD detail resolves, so the field
                // reserves its space instead of popping in and shoving the
                // footer once the async lookup lands. Hidden entirely when the
                // linked video no longer exists — otherwise it sits on
                // "Loading…" forever (the lookup can never resolve).
                <div className="border-t border-white/5">
                <BroadcastTimePrivacyRow
                  flush
                  showTime={isUpcomingBroadcast}
                  date={folder.date}
                  onDateClick={() => onReschedule(broadcastMismatches.get('date'))}
                  dateMismatch={broadcastMismatches.get('date')}
                  time={displayedScheduledTime}
                  onTimeChange={v => onUpdateMeta({ scheduledTime: v || undefined })}
                  timeMismatch={broadcastMismatches.get('scheduledTime')}
                  timeInvalid={stagedScheduleInPast}
                  privacy={displayedPrivacy ?? 'private'}
                  onPrivacyChange={v => onUpdateMeta({ ytPrivacyStatus: v })}
                  privacyMismatch={broadcastMismatches.get('privacy')}
                  disabled={!selectedBroadcast}
                  privacyLoading={!displayedPrivacy}
                />
                </div>
              )}
              {/* An unlinked stream's paste-a-link field, in the strip
                  shape the Broadcast options take (label row, then a
                  30 px field under a hairline), so the box has the same
                  geometry linked or not. It comes before the options a
                  future stream adds below it. */}
              {!linkedId && (
                <div className="border-t border-white/5">
                  <div className="flex flex-col gap-1 min-w-0 pt-1.5">
                    <span className="text-[10px] uppercase tracking-wide text-gray-400 flex items-center gap-1.5 px-2">Link by URL or ID</span>
                    <div className="h-[30px] bg-navy-900/70 border-t border-white/10">
                      <input
                        value={manualUrl}
                        onChange={e => handleManualUrlChange(e.target.value)}
                        placeholder="Paste a YouTube URL or video ID"
                        className="w-full h-full bg-transparent text-gray-200 text-xs px-2 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-red-500/40 placeholder-gray-500"
                      />
                    </div>
                  </div>
                </div>
              )}
              {/* An unlinked future stream: the same lockup holds the
                  time and privacy the broadcast will be created with
                  when Push to YouTube runs; there is no Create button. */}
              {!linkedId && streamDateInFuture && (
                <div className="border-t border-white/5">
                  <BroadcastTimePrivacyRow
                    flush
                    date={folder.date}
                    onDateClick={() => onReschedule(broadcastMismatches.get('date'))}
                    dateMismatch={broadcastMismatches.get('date')}
                    time={newBroadcastTime}
                    onTimeChange={setNewBroadcastTime}
                    privacy={newBroadcastPrivacy}
                    onPrivacyChange={setNewBroadcastPrivacy}
                    disabled={creatingBroadcast}
                  />
                </div>
              )}
            </div>
            {quotaExceeded && !selectedBroadcast && linkedId && (
              <p className="mt-1 text-[10px] text-gray-400 italic">Cached — refresh blocked while YouTube quota is exhausted</p>
            )}
            <LinkVideoModal
              isOpen={linkPickerOpen}
              onClose={() => setLinkPickerOpen(false)}
              kind={isPastStream ? 'video' : 'broadcast'}
              stream={(() => {
                // The primary recording for the best-match scorer: the
                // largest full-length video the scan has classified, else
                // the first video, else nothing.
                const map = folder.meta?.videoMap
                let recording: { path: string; duration?: number } | null = null
                let recordingSize = -1
                for (const v of folder.videos) {
                  const entry = map?.[videoMapKey(folder.folderPath, v)]
                  if (entry?.category !== 'full') continue
                  if (entry.size > recordingSize) { recording = { path: v, duration: entry.duration }; recordingSize = entry.size }
                }
                if (!recording && folder.videos[0]) {
                  recording = { path: folder.videos[0], duration: map?.[videoMapKey(folder.folderPath, folder.videos[0])]?.duration }
                }
                return {
                  title: renderStreamTitle(folder, folders) || folder.folderName,
                  date: folder.date,
                  thumbPath: resolveStreamThumb(folder),
                  thumbsKey,
                  recordingName: recording ? (recording.path.split(/[\\/]/).pop() ?? null) : null,
                  recordingDurationSec: recording?.duration ?? null,
                  tags: meta?.ytTags ?? [],
                }
              })()}
              nav={{
                current: folder,
                folders,
                prevStream,
                nextStream,
                onPickStream,
                series: { prev: prevEpisode, next: nextEpisode, siblings: seriesEpisodes },
                onPickEpisode,
              }}
              items={broadcastPool}
              currentId={linkedId}
              currentThumbBust={meta?.ytThumbnailPushedHash}
              otherFolderLinks={otherFolderLinks}
              state={isPastStream
                ? ytVodList
                : { phase: ytBroadcastsLoading ? 'loading' : 'ready', checking: false, newIds: [], error: null }}
              onPick={id => { onUpdateMeta({ ytVideoId: id }); setLinkPickerOpen(false) }}
              onThumbFailed={id => {
                // Private videos get signed thumbnail URLs that expire (a
                // cached one 404s a day later), so one fresh lookup per
                // video per session replaces the record, picture included.
                if (thumbRetriedRef.current.has(id)) return
                thumbRetriedRef.current.add(id)
                const lookup = isPastStream ? window.api.youtubeGetVideoById(id) : window.api.youtubeGetBroadcastById(id)
                lookup.then(fresh => {
                  if (!fresh) return
                  const replace = (prev: LiveBroadcast[]) => prev.map(v => v.id === fresh.id ? fresh : v)
                  if (isPastStream) setYtVods(replace)
                  else setYtBroadcasts(replace)
                }).catch(() => {})
              }}
            />

            {/* Date mismatch warning — only for upcoming broadcasts.
                Reads the broadcast's scheduled date and compares against
                the stream item's date. Date pull isn't part of the
                "Pull from YouTube" button because changing the SM date
                renames the folder (handled by the dedicated reschedule
                modal). Push covers the other direction. */}
            {(() => {
              if (isPastStream) return null
              if (!selectedBroadcast?.snippet.scheduledStartTime) return null
              if (selectedBroadcast.snippet.actualStartTime) return null
              const remoteLocalDate = localDateFromIso(selectedBroadcast.snippet.scheduledStartTime)
              if (!remoteLocalDate || remoteLocalDate === folder.date) return null
              // Pretty-print the remote date as `Mon DD` to match the
              // header style without having to import a date library.
              const [ry, rm, rd] = remoteLocalDate.split('-').map(n => parseInt(n, 10))
              const remotePretty = new Date(ry, rm - 1, rd).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
              return (
                <p className="flex items-start gap-1.5 text-[10px] text-amber-300 leading-snug">
                  <AlertTriangle size={11} className="shrink-0 mt-0.5" />
                  <span>
                    YouTube has this scheduled for <strong className="text-amber-200">{remotePretty}</strong>. Click the date in the header to reschedule the stream item, or push to update YouTube.
                  </span>
                </p>
              )
            })()}

            {/* What the URL strip in the box is doing or found wrong. */}
            {!linkedId && manualUrlLoading && (
              <p className="text-[10px] text-gray-400 flex items-center gap-1">
                <Loader2 size={10} className="animate-spin shrink-0" />
                Looking up video…
              </p>
            )}
            {!linkedId && manualUrlError && (
              <p className="text-[10px] text-red-400 flex items-center gap-1">
                <AlertTriangle size={10} className="shrink-0" />
                {manualUrlError}
              </p>
            )}
            {/* What the last Push to YouTube said while it was creating
                the broadcast; cleared by the next push. */}
            {createError && (
              <p className="text-[10px] text-red-400 flex items-center gap-1">
                <AlertTriangle size={10} className="shrink-0" />
                {createError}
              </p>
            )}


            {/* Staged-time sanity warning. A start time that has already
                passed can never be pushed (YouTube rejects it), so say
                so at the field the moment it's staged. The Push to
                YouTube button below disables on the same condition. */}
            {stagedScheduleInPast && (
              <p className="text-[10px] text-red-400 flex items-start gap-1">
                <AlertTriangle size={10} className="shrink-0 mt-0.5" />
                <span>This start time has already passed. YouTube rejects past start times, so fix the date or time before pushing.</span>
              </p>
            )}

            {/* Shared-link warning — other stream items also pointing
                at this broadcast. Not a blocker, just a heads-up that
                a push from this item would overwrite their data on YT. */}
            {sharedLinks.length > 0 && (
              <p className="text-[10px] text-amber-300 flex items-start gap-1">
                <AlertTriangle size={10} className="shrink-0 mt-0.5" />
                <span>
                  {sharedLinks.length === 1 ? (
                    <>Also linked from <strong className="text-amber-200">{sharedLinks[0].folderDate}</strong>. Pushing from here will overwrite that item's YouTube data.</>
                  ) : (
                    <><strong className="text-amber-200">{sharedLinks.length} other items</strong> link to this broadcast — pushing will overwrite their YouTube data.</>
                  )}
                </span>
              </p>
            )}
          </div>
        )}

        {/* Push row — two pill buttons, one per platform. */}
        {(() => {
          // Hoisted disabled flags + push handlers so they can be reused
          // by the platform buttons individually AND the "Push to all"
          // button that wraps them. Each handler owns its per-platform
          // loading state so the spinners stay accurate even when
          // triggered together by Push to all.
          // An unlinked future stream has nothing to push to yet, so Push
          // to YouTube creates the broadcast first (handleCreateBroadcast,
          // which also pushes the details); an unlinked past stream has
          // nothing to create.
          const canCreateBroadcast = !meta?.ytVideoId && streamDateInFuture
          const ytDisabled = ytPushing || creatingBroadcast || !ytConnected
            || quotaExceeded
            || netProblem !== null
            || (canCreateBroadcast ? false : (
              !meta?.ytVideoId || !selectedBroadcast
              || stagedScheduleInPast
              || (!broadcastMismatch && !thumbnailNeedsPush)
            ))
          // Effective Twitch values for the in-sync comparison —
          // matches what handlePushToTwitch above would actually send.
          // syncTitle/syncGame default ON when undefined (meta from
          // older streams) so the YT title/game stand in for Twitch.
          const twSyncTitle = meta?.syncTitle !== false
          // Both title fields are raw template bodies now — resolve
          // through merge fields so the comparison matches what
          // handlePushToTwitch actually sends (and what Twitch stores).
          const twEffectiveTitle = twSyncTitle ? resolveYtTitle(meta, folder, folders) : resolveTwitchTitle(meta, folder, folders)
          // Source-of-truth alignment with handlePushToTwitch above.
          const twEffectiveGame = resolveTwitchGame(meta)
          const { compat: twEffectiveTags } = toTwitchCompatibleTags(meta?.twitchTags ?? [])
          // Comparison normalizers. Twitch canonicalizes a few fields:
          //   • Game name — user supplies a search term, the push
          //     resolves it to a game_id, and the channel-info API
          //     returns the platform-canonical name. Case + whitespace
          //     may differ from what's in the local meta, so compare
          //     case- and trim-insensitive.
          //   • Title — case is preserved as supplied, but trim
          //     defensively in case Twitch strips trailing whitespace.
          //   • Tags — order is arbitrary in the response, so sort,
          //     and case-fold for the same reason as game name.
          //   (twNormalize / twTagKey, module scope, shared with the
          //   page-level Twitch source match.)
          //   • Title whitespace — Twitch normalizes it server-side: a
          //     pushed title containing non-breaking spaces (which the
          //     contenteditable title editor can produce) or stray
          //     newlines comes back from the channel API with plain
          //     single spaces. A byte comparison then false-flags the
          //     stream as mismatched forever (todo streams #12, caught
          //     by the instrumentation: local had U+00A0 around the
          //     pipe plus a leading newline; the channel came back
          //     with plain spaces. Collapse every whitespace run
          //     to one space on BOTH sides before comparing. Case
          //     stays significant — Twitch preserves it. (twTitleKey,
          //     module scope.)
          // Per-field sync checks against the live Twitch channel
          // snapshot. The empty-local short-circuits on game + tags
          // mirror the push handler's actual behavior:
          //   • Empty game is passed as `undefined` to the IPC and
          //     dropped from the request body, so Twitch's existing
          //     game is preserved untouched — comparing "" vs
          //     <preserved> would always mismatch even after a
          //     successful push (e.g. for streams with no YT broadcast
          //     linked where ytGameTitle was never filled in).
          //   • Empty tags arrays follow the same logic for safety.
          // Title is always pushed verbatim (even ""), so its
          // comparison keeps case — only whitespace is normalized
          // (twTitleKey above).
          const titleInSync = twitchChannel !== null && twTitleKey(twEffectiveTitle) === twTitleKey(twitchChannel.title)
          const gameInSync = !twEffectiveGame.trim()
            || twNormalize(twEffectiveGame) === twNormalize(twitchChannel?.gameName ?? '')
          const tagsInSync = twEffectiveTags.length === 0
            || twTagKey(twEffectiveTags) === twTagKey(twitchChannel?.tags ?? [])
          const matchesActualTwitch = twitchChannel !== null && titleInSync && gameInSync && tagsInSync
          // Fallback: match the snapshot of what we last pushed (stored
          // in meta on every successful push). Necessary because Twitch
          // fuzzy-matches game names via search → game_id, so a
          // "Black Flag" push can come back as canonical "IV Black
          // Flag" on the channel — the cache comparison fails strictly
          // even though the user just pushed and considers themselves
          // synced. The user's typed name stays untouched here; only
          // the in-sync verdict accommodates the canonicalization.
          // Gated on `twitchLastPushedTitle` being defined so a
          // never-pushed stream that happens to byte-match an empty
          // snapshot doesn't read as in-sync.
          //
          // Staleness guard: the snapshot is only authoritative as long
          // as Twitch's channel still reflects THIS stream's push.
          // Pushing a different stream overwrites the channel's title/
          // game/tags, but the inactive stream's snapshot stays put in
          // its own meta file — without the guard, every previously-
          // pushed stream would read as in-sync forever after, even
          // after their data has been displaced by a newer push. We
          // compare `twitchChannel.title` to the snapshot's title (the
          // cheapest signal: Twitch preserves title verbatim, so a
          // title mismatch is a definitive "Twitch state has moved on"
          // signal) and gate the whole snapshot match on it.
          const hasLastPushedSnapshot = meta?.twitchLastPushedTitle !== undefined
          const snapshotStillReflectsTwitch = twitchChannel !== null
            && twTitleKey(twitchChannel.title) === twTitleKey(meta?.twitchLastPushedTitle ?? '')
          const matchesLastPushed = hasLastPushedSnapshot
            && snapshotStillReflectsTwitch
            && twTitleKey(twEffectiveTitle) === twTitleKey(meta?.twitchLastPushedTitle ?? '')
            && twEffectiveGame.trim() === (meta?.twitchLastPushedGame ?? '').trim()
            && twTagKey(twEffectiveTags) === twTagKey(meta?.twitchLastPushedTags ?? [])
          const twitchInSync = matchesActualTwitch || matchesLastPushed
          // Twitch channel info is one global blob — pushing for a
          // past stream would overwrite whatever's currently set on
          // the channel (for the actual current / next stream) with
          // stale metadata from a stream that already aired. Mirrors
          // the legacy page's behavior which hid the Twitch push
          // option entirely for past streams. Also disable when local
          // meta already matches what's on Twitch (nothing to push).
          const twDisabled = twPushing || !twConnected || isPastStream || twitchInSync
            || netProblem === 'offline'
          const handleYouTubePush = async () => {
            // Soft-block when the user hasn't picked a category. YouTube
            // requires one on every video; sending undefined preserves
            // YouTube's existing value, but that's only meaningful if
            // there IS an existing value to preserve, and the resulting
            // mismatch (local empty ≠ remote set) keeps the Push button
            // stuck. Easier UX is to require the field upfront — scroll
            // the dropdown into view and focus it so the user sees what
            // they need to fill in, and surface a banner explaining why
            // the push didn't proceed.
            if (!meta?.ytCategoryId) {
              ytCategorySelectRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
              ytCategorySelectRef.current?.focus()
              onMissingYtCategory()
              return
            }
            // Nothing linked yet on a future stream: create the broadcast
            // with the staged time and privacy, link it, and push the
            // details, all in this one click.
            if (canCreateBroadcast) {
              await handleCreateBroadcast()
              return
            }
            // Schedule to send (if any) comes from the same derivation
            // that drives the staged-time warning + button disable, so
            // what's pushed is exactly what the UI validated.
            const newScheduled = stagedScheduleForPush?.toISOString()
            setYtPushing(true)
            try { await onPushToYoutube(effectiveYtThumb, newScheduled) }
            finally { setYtPushing(false) }
          }
          const handleTwitchPush = async () => {
            const targetKey = streamKeyRef.current
            setTwPushing(true)
            try {
              // `onPushToTwitch` (parent's handlePushToTwitch) now
              // rethrows on failure — so this `await` either resolves
              // (push succeeded, banner shown) or throws (banner
              // already shown by the parent). On throw we skip both
              // the refetch and the last-pushed snapshot so we don't
              // record values that never actually made it to Twitch.
              const pushResult = await onPushToTwitch()
              // False only when a category was requested and Twitch's search
              // found no match — the category on Twitch did NOT change, so it
              // must be excluded from the cache seed and the last-pushed
              // snapshot below, or the in-sync check would claim the category
              // landed when it didn't (that lie hid a wrong live category
              // through an entire stream).
              const categoryApplied = !pushResult || pushResult.categoryApplied !== false
              // Refetch Twitch's canonical state — but don't blindly trust it.
              // Twitch's read side lags the PATCH we just made (read-after-
              // write), so an immediate GET often still reports the PRE-push
              // title (or returns null), which fails the in-sync guard
              // (snapshotStillReflectsTwitch) below and leaves the Push button
              // enabled even though the push succeeded. The PATCH resolved and
              // Twitch preserves the title verbatim, so seed the cache from what
              // we authoritatively sent, and only adopt the refetch's canonical
              // game/tags once it has caught up (its title matches what we
              // pushed — the fuzzy game-name canonicalization case).
              const refreshed = await window.api.twitchGetChannel?.()
              // Whitespace-insensitive (twTitleKey): Twitch normalizes
              // nbsp/newlines in stored titles, so a byte comparison here
              // wrongly read a caught-up refetch as stale and seeded the
              // cache with the local bytes instead of adopting Twitch's
              // canonical game/tags.
              const refetchCaughtUp = !!refreshed && twTitleKey(refreshed.title) === twTitleKey(twEffectiveTitle)
              setTwitchChannel({
                title: twEffectiveTitle,
                gameName: refetchCaughtUp
                  ? refreshed!.gameName
                  : categoryApplied ? twEffectiveGame : (twitchChannel?.gameName ?? ''),
                tags: refetchCaughtUp ? refreshed!.tags : twEffectiveTags,
              })
              // Persist what we just pushed into meta so the in-sync
              // check stays valid across page reloads even when
              // Twitch's canonical state byte-differs from local
              // (the fuzzy-game-match case: user enters "Assassin's
              // Creed Black Flag", Twitch stores "Assassin's Creed
              // IV Black Flag"). The cache comparison would fail
              // strictly; the last-pushed comparison succeeds because
              // local still matches what we sent. Stored alongside
              // (not replacing) the user's typed values so we don't
              // overwrite their preferred naming.
              await onUpdateMetaForRef.current(targetKey, {
                twitchLastPushedTitle: twEffectiveTitle,
                // Only snapshot the game when it actually landed — otherwise
                // the in-sync check must keep flagging the category mismatch.
                ...(categoryApplied ? { twitchLastPushedGame: twEffectiveGame } : {}),
                twitchLastPushedTags: twEffectiveTags,
              })
              // After-push fuzzy-match detection. Twitch resolves the
              // pushed game name through a search → game_id round-trip,
              // so the canonical name stored on the channel can byte-
              // differ from what we sent (e.g. "Black Flag" → "Assassin's
              // Creed IV Black Flag"). When that happens with both sides
              // non-empty, offer the user the chance to rename their
              // local tag globally to match. The page-level handler
              // gates this against the don't-ask-again preference.
              // Only when the refetch reflects THIS push — a stale read would
              // compare the new local game against Twitch's previous game and
              // could suggest a bogus rename back to the old name.
              const sent = twEffectiveGame.trim()
              const canonical = (refreshed?.gameName ?? '').trim()
              if (categoryApplied && refetchCaughtUp && sent && canonical && twNormalize(sent) !== twNormalize(canonical)) {
                onSuggestCategoryRename(sent, canonical)
              }
            }
            catch { /* push failed; parent already surfaced the error */ }
            finally { setTwPushing(false) }
          }
          const handlePushAll = async () => {
            // Parallel — they hit independent APIs and we don't want
            // a YouTube failure to stop the Twitch push (or vice
            // versa). Each handler owns its own loading + error
            // state, so allSettled here is purely a "wait for both"
            // signal.
            const tasks: Promise<unknown>[] = []
            if (!ytDisabled) tasks.push(handleYouTubePush())
            if (!twDisabled) tasks.push(handleTwitchPush())
            await Promise.allSettled(tasks)
          }
          const allDisabled = ytDisabled && twDisabled
          return (
            // Outer @container so the inner layout can switch between
            // row (wide) and column (narrow) via container queries.
            // The trio sizes to content (no `w-full`), so when the
            // sidebar is wider than the trio's natural width there's
            // empty space to the right; when narrower, items wrap.
            <div className="@container">
              {/*
                Layered design (z-stack, bottom → top):
                  1. Frame layer — `frameBg` (white/10 or white/5)
                     on both halves. Each half rounds only the OUTSIDE
                     corners of the trio. The two halves share the
                     same color and meet flush — no divider — so they
                     read as one connected pill.
                  2. Sidebar-bg overlay — `bg-navy-800` inset 1px on
                     the wrapper half only, with corners matching the
                     frame's rounded sides. It hides the frame layer
                     inside the wrapper so the interior reads as the
                     sidebar's own bg, with a 1px frame ring visible
                     around the perimeter.
                  3. Buttons — the YT + Twitch platform buttons sit
                     above the overlay; the Push-to-all label sits on
                     top of the frame layer.

                Wrap behavior: at <280px the inner flex switches to
                column, and each half's rounded corners swap from
                left/right to top/bottom via explicit per-corner
                classes (avoids the `rounded-t-none` + `rounded-l-lg`
                top-left precedence conflict that left the corner
                un-rounded in row mode).
              */}
              {/* `group` lets the wrapper sibling react to the
                  Push-to-all button's state via `group-has-[…]:`
                  modifiers (CSS `:has()`). `peer-*` doesn't work here
                  because the button is wrapped in a Tooltip's own
                  div, so the button isn't actually a DOM-sibling of
                  the wrapper. With `:has()` on a common ancestor we
                  can target the button by its `.push-all-btn` class
                  no matter how deeply it's nested. */}
              <div className="group flex flex-col @[280px]:flex-row items-stretch w-fit">
                {/* WRAPPER half — frame layer + sidebar-bg overlay +
                    platform buttons. The frame's bg mirrors the
                    Push-to-all button's state via `group-has-[…]:`
                    modifiers reaching down through the Tooltip
                    wrapper to the actual button. The hover and
                    focus selectors include `:not(:disabled)` so
                    pointer / keyboard interactions on a disabled
                    button don't visually "activate" the wrapper —
                    `:hover` still fires on disabled elements in
                    modern browsers, which would otherwise let the
                    hover bg win over the disabled bg. */}
                <div className="relative bg-accent-800 group-has-[.push-all-btn:hover:not(:disabled)]:bg-accent-700 group-has-[.push-all-btn:focus-visible:not(:disabled)]:bg-accent-700 group-has-[.push-all-btn:disabled]:bg-accent-800/50 transition-colors rounded-tl-lg rounded-tr-lg @[280px]:rounded-tr-none @[280px]:rounded-bl-lg">
                  {/* Layer 2: sidebar-bg overlay, 1px inset, all four
                      corners rounded — gives the inner "transparent"
                      area its soft pill shape regardless of which
                      sides of the frame are rounded. */}
                  <div className="absolute inset-px bg-navy-800 rounded-[7px]" />
                  {/* Layer 3: platform buttons. `p-[5px]` (1px more
                      than the previous `p-1`) gives the buttons a
                      touch more breathing room inside the wrapper —
                      makes the trio 2px taller overall. */}
                  <div className="relative z-10 flex items-center gap-1.5 p-[5px]">
                    <Tooltip content={
                      netProblem === 'offline' ? 'No internet connection.'
                        : netProblem === 'yt' ? 'YouTube is not responding right now. It usually recovers on its own, try again shortly.'
                        : !ytConnected ? 'YouTube not connected (Settings → Integrations)'
                        : canCreateBroadcast ? 'Create the broadcast on YouTube with these options and push the details'
                        : !meta?.ytVideoId ? 'No linked video or broadcast — link one first'
                        : !selectedBroadcast ? 'Loading broadcast info…'
                        : quotaExceeded ? 'YouTube API quota exceeded — try again after midnight Pacific Time'
                        : stagedScheduleInPast ? 'The staged broadcast time is in the past. Fix the date or time, then push.'
                        : !broadcastMismatch && !thumbnailNeedsPush ? 'Already in sync with YouTube'
                        : !broadcastMismatch && thumbnailNeedsPush ? 'Push updated thumbnail to YouTube'
                        : 'Push title / description / tags to YouTube'
                    }>
                      <button
                        type="button"
                        onClick={handleYouTubePush}
                        disabled={ytDisabled}
                        className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 hover:border-red-500/40 text-red-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-red-500/10"
                      >
                        {ytPushing || creatingBroadcast ? <Loader2 size={11} className="animate-spin" /> : <LucideYoutube size={11} />}
                        Push to YouTube
                      </button>
                    </Tooltip>
                    <Tooltip content={
                      netProblem === 'offline' ? 'No internet connection.'
                        : !twConnected ? 'Twitch not connected (Settings → Integrations)'
                        : isPastStream ? 'Past stream — VODs can only be edited via your Twitch channel page'
                        : twitchInSync ? 'Twitch channel info already matches this stream'
                        : 'Push title/category/tags to Twitch channel'
                    }>
                      <button
                        type="button"
                        onClick={handleTwitchPush}
                        disabled={twDisabled}
                        // Twitch brand purple (#9146FF — `twitch-500` in
                        // the tailwind config) for the border + text,
                        // transparent bg with a subtle on-hover wash.
                        // Distinct from the YouTube button's red-on-tint
                        // treatment because the app's `accent-*` scale
                        // was rethemed to a cool gray, so the literal
                        // brand purple has to come from `twitch-*`.
                        className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-transparent hover:bg-twitch-500/10 border border-twitch-500/50 hover:border-twitch-500 text-twitch-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                      >
                        {twPushing ? <Loader2 size={11} className="animate-spin" /> : <LucideTwitch size={11} />}
                        Push to Twitch
                      </button>
                    </Tooltip>
                  </div>
                </div>

                {/* PUSH TO ALL — `.push-all-btn` class is the hook
                    that the wrapper's `group-has-[…]:` modifiers
                    above use to mirror this button's state. Styled
                    like the primary Button (accent-800 → accent-700
                    on hover, soft accent-900 shadow). */}
                <Tooltip content={
                  allDisabled && netProblem === 'offline' ? 'No internet connection.'
                    : allDisabled && stagedScheduleInPast ? 'The staged broadcast time is in the past. Fix the date or time, then push.'
                    : allDisabled ? 'Nothing to push on any connected platform'
                    : 'Push to every connected platform with pending changes. Skips platforms that are already in sync or not connected.'
                }>
                  <button
                    type="button"
                    onClick={handlePushAll}
                    disabled={allDisabled}
                    className="push-all-btn flex items-center justify-center px-3 py-1.5 rounded-bl-lg rounded-br-lg @[280px]:rounded-bl-none @[280px]:rounded-tr-lg text-xs font-medium bg-accent-800 hover:bg-accent-700 text-white shadow-lg shadow-accent-900/30 transition-colors focus:outline-none focus:ring-2 focus:ring-accent-500 focus:ring-offset-1 focus:ring-offset-navy-800 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-accent-800 whitespace-nowrap"
                  >
                    Push to all
                  </button>
                </Tooltip>
              </div>
            </div>
          )
        })()}

        {/* Lifecycle row — Archive / Delete, pinned to the bottom of the
            footer so destructive verbs sit at the very end of the visual
            flow. The old three-column send/ops/lifecycle layout emptied
            out over the sidebar reorg: New episode → header (phase a),
            Offload / Pin local / Open folder → files-section header
            (phase b), Player / Converter / Thumbnails → files grid
            per-file buttons + create-thumbnail tile (phase c), and
            whole-stream Combine removed outright in the cleanup pass —
            rarely used, and a combine should be a deliberate file
            SELECTION, which the grid's select mode covers. */}
        <div className="flex items-center justify-center gap-0.5 border-t border-white/15 pt-2">
            {videoCount > 0 && !meta?.archived && (
              <Tooltip content={isArchiving ? 'Already in the converter — archive in progress' : 'Archive'}>
                {/* Permanent icon+label (no CollapsibleLabel): with only
                    these two in the row there's room at any sidebar
                    width, and destructive verbs deserve their names. */}
                <button onClick={onArchive} disabled={isArchiving} className={rowActionClass('green')}>
                  <Archive size={13} />
                  Archive
                </button>
              </Tooltip>
            )}
            <Tooltip content={deleteBlockReason ? "Can't delete: files are currently in use" : 'Delete this stream and all its contents'}>
              <button onClick={onDelete} disabled={!!deleteBlockReason} className={rowActionClass('red')}>
                <Trash2 size={13} />
                Delete
              </button>
            </Tooltip>
        </div>
      </div>

      {/* Full-screen image viewer. Opened by clicking the active image in
          the carousel above. Renders inside the sidebar so it overlays
          the streams page but stays inside the app's titlebar offset
          (Lightbox positions itself fixed inset-x-0 bottom-0 top-10). */}
      {lightboxIndex !== null && folder.thumbnails.length > 0 && (
        <Lightbox
          thumbnails={folder.thumbnails}
          localFlags={folder.thumbnailLocalFlags}
          index={Math.min(lightboxIndex, folder.thumbnails.length - 1)}
          thumbsKey={thumbsKey}
          preferredThumbnail={meta?.preferredThumbnail}
          deleteBlockReason={(() => {
            const cur = folder.thumbnails[Math.min(lightboxIndex, folder.thumbnails.length - 1)]
            const src = cur ? lightboxOpenReason(cur) : null
            return src ? blockReasonText(src) : null
          })()}
          onSetAsThumbnail={(filePath) => {
            const basename = filePath.split(/[\\/]/).pop() ?? ''
            onUpdateMeta({ preferredThumbnail: basename })
          }}
          onDeleteImage={async (filePath) => {
            await onDeleteThumbnail(filePath)
            // After delete, if the list will be empty, close the lightbox;
            // otherwise the index gets clamped on the next render via the
            // Math.min above.
            if (folder.thumbnails.length <= 1) setLightboxIndex(null)
          }}
          onEditThumbnail={() => {
            setLightboxIndex(null)
            onOpenThumbnails()
          }}
          onClose={() => setLightboxIndex(null)}
          onNavigate={(i) => setLightboxIndex(i)}
        />
      )}
    </div>
  )
}

/** Label-above-value metadata row. Stacking vertically means every input
 *  gets the sidebar's full width — important for fields like description /
 *  tag editors where horizontal room matters more than vertical compactness.
 *  The metadata area scrolls, so taller rows are cheap.
 *
 *  `mergeHint` (e.g. `{game}` — braces accepted and stripped) renders as a
 *  muted arrow + the editors' merge-field chip next to the label, marking
 *  which merge token this field feeds; ghost until `highlighted` says the
 *  bound template uses it. `right` renders flush-right on the same line as
 *  the label — used for the template-picker dropdown. */
/** Ghost variant of the editors' merge chip for label hints — same box
 *  as MERGE_FIELD_CHIP_CLASS (so toggling highlight never reflows the
 *  label row), colors dimmed until the bound template actually uses
 *  the key. */
const MERGE_FIELD_CHIP_GHOST = 'inline-flex items-center box-border leading-none text-[10px] text-accent-300/40 bg-accent-950/30 border border-accent-800/40 rounded px-1.5 py-0.5'

function MetaRow({ label, mergeHint, right, attachRight, highlighted, mismatched, children }: { label?: string; mergeHint?: string; right?: React.ReactNode; attachRight?: boolean; highlighted?: boolean; mismatched?: 'local' | 'remote' | 'both' | 'unknown' | undefined; children: React.ReactNode }) {
  // Merge hint renders as label → chip: a muted arrow plus the editors'
  // merge-field chip, replacing the old mono `{key}` text — the chip IS
  // the identity users see in the title editor and Insert rows, so the
  // braces convention is gone from labels. Ghost until the bound
  // template actually uses the key, then the chip lights up in the full
  // editor styling. Identical box in both states, so toggling highlight
  // never reflows the row.
  const hintChip = mergeHint ? (
    <>
      <span className="text-gray-400 font-semibold normal-case">→</span>
      <span className={`${highlighted ? MERGE_FIELD_CHIP_CLASS : MERGE_FIELD_CHIP_GHOST} normal-case tracking-normal`}>{mergeHint.replace(/[{}]/g, '')}</span>
    </>
  ) : null
  const labelCls = 'text-[10px] uppercase tracking-wide text-gray-400 flex items-center gap-1.5'

  // Direction-aware mismatch dot. Color encodes who is "ahead" of the
  // last sync; tooltip explains the practical action:
  //   local  → blue,   "you edited in SM — push to update YouTube"
  //   remote → orange, "YouTube has a newer value — pull to sync"
  //   both   → striped (two-color), "both sides edited — conflict"
  //   unknown→ neutral gray, no direction info available
  // The Push/Pull buttons still operate at the whole-stream level (the
  // dots are diagnostic, not actionable per-field) — but the colors
  // surface direction without forcing the user to remember whether
  // they touched that field.
  const dotConfig: Record<NonNullable<typeof mismatched>, { cls: string; pulseColor: string; tip: string }> = {
    local:   { cls: 'bg-blue-400',     pulseColor: 'rgb(var(--c-blue-400) / 0.7)',  tip: 'You changed this in SM since last sync — push to update YouTube.' },
    remote:  { cls: 'bg-orange-400',   pulseColor: 'rgb(var(--c-orange-400) / 0.7)',  tip: 'YouTube has a newer value than what SM last sync’d — pull to update SM, or push to overwrite YouTube with your local value.' },
    both:    { cls: 'bg-gradient-to-br from-blue-400 to-orange-400', pulseColor: 'rgb(var(--c-purple-500) / 0.7)', tip: 'Both SM and YouTube have changed since the last sync — pulling will overwrite your local edits; pushing will overwrite YouTube’s.' },
    unknown: { cls: 'bg-gray-400',     pulseColor: 'rgb(var(--c-gray-400) / 0.7)', tip: 'Doesn’t match YouTube. Direction unknown — this stream hasn’t been sync’d since the per-field tracker was added.' },
  }
  const mismatchDot = mismatched ? (
    <Tooltip content={dotConfig[mismatched].tip} side="top">
      <span
        className={`inline-block w-1.5 h-1.5 rounded-full mismatch-dot-pulse ${dotConfig[mismatched].cls}`}
        style={{ ['--pulse-color' as any]: dotConfig[mismatched].pulseColor }}
      />
    </Tooltip>
  ) : null

  // When `attachRight`, label + tab share one row (items-end so the tab's
  // bottom edge — and the label's baseline — both sit at the row's
  // bottom, which is exactly the input's top edge below). Gap between
  // header and children is 0 so the tab touches the input. The caller
  // is expected to also style the input with `tabAttached` so its
  // top-right corner doesn't fight the tab.
  if (attachRight && right) {
    return (
      <div className="flex flex-col">
        <div className="flex items-end justify-between gap-2 min-h-[16px]">
          <span className={labelCls}>
            {label}
            {hintChip}
            {mismatchDot}
          </span>
          {right}
        </div>
        <div className="text-gray-200">{children}</div>
      </div>
    )
  }

  // Same shape as the attachRight branch — label sits at the bottom of
  // its 16px row via items-end, with zero gap to the input below so
  // every MetaRow matches the YouTube Title field's spacing exactly.
  return (
    <div className="flex flex-col">
      <div className="flex items-end justify-between gap-2 min-h-[16px]">
        <span className={labelCls}>
          {label}
          {hintChip}
          {mismatchDot}
        </span>
        {right}
      </div>
      <div className="text-gray-200">{children}</div>
    </div>
  )
}

/** Inline text editor with autosave-on-blur and focus-aware external
 *  refresh. Behavior:
 *  - The component owns a `local` working copy distinct from the `value`
 *    prop, so the user can type freely.
 *  - When `value` changes externally (e.g. a streams:changed refresh),
 *    `local` is updated to match ONLY if the field isn't currently focused.
 *    This guarantees an in-flight edit can't be silently clobbered by a
 *    background refresh (the "focus-aware refresh" pattern we agreed on).
 *  - On blur, if `local` differs from the last-saved `value`, onSave is
 *    awaited. On error, `local` reverts to `value` so the UI doesn't
 *    drift from disk.
 *  - Empty string blur calls onSave(''); the parent decides whether '' →
 *    delete the field or store an empty literal. */
function EditableTextField({
  value, onSave, placeholder, multiline, rows = 3, className, autoGrow, tabAttached, tabActive, aiFetcher, onAiReject,
}: {
  value: string
  onSave: (value: string) => Promise<void> | void
  placeholder?: string
  multiline?: boolean
  rows?: number
  className?: string
  /** When true with `multiline`, the textarea resizes itself to fit the
   *  content as the user types or as `value` changes from outside (e.g.
   *  template apply). Manually dragging the resize handle disables
   *  auto-grow for the rest of the component's lifetime — remount (via
   *  `key`) to reset. */
  autoGrow?: boolean
  /** When true, drops the top-right corner rounding so a tab can sit
   *  flush against it. */
  tabAttached?: boolean
  /** Lightens the input's border (focus state still wins) to indicate
   *  that an attached tab is in an "active" state — paired with the
   *  InlineTemplateSelect's `tabActive` flag. */
  tabActive?: boolean
  /** When set, Ctrl+Space inside the input fetches a Claude suggestion
   *  at the cursor position. The suggested text is inserted + selected;
   *  Tab accepts, Esc dismisses, typing replaces. A small hint line
   *  appears below the field so the keystroke is discoverable. Pass
   *  `undefined` to disable (no hint, no key handlers attached). */
  aiFetcher?: (prefix: string, suffix: string) => Promise<string | null>
  /** Called with the suggestion text when the user dismisses it with Esc
   *  (and only Esc) — feeds the rejected-suggestions memory. */
  onAiReject?: (text: string) => void
}) {
  const [local, setLocal] = useState(value)
  const [saving, setSaving] = useState(false)

  // AI suggestion plumbing — declared first so its ref is the canonical
  // textarea/input ref that the auto-grow + focus-aware-refresh effects
  // below read from. Having a separate `useRef` and syncing it via a
  // layout effect caused a mount-order bug: the grow useLayoutEffect ran
  // before the sync effect, so on first mount it saw `null` and bailed
  // out — leaving the textarea at its initial `rows=4` height until a
  // window resize fired the ResizeObserver. Always-called per hooks
  // rule; when no fetcher is provided we use a noop that resolves null
  // so Ctrl+Space is a no-op and the hint line doesn't render.
  const noopFetcher = useCallback((_p: string, _s: string) => Promise.resolve(null), [])
  const sg = useFieldSuggestion(local, setLocal, aiFetcher ?? noopFetcher, onAiReject)
  const aiEnabled = !!aiFetcher
  const ref = sg.ref

  // Auto-grow control. Starts on per mount; a manual drag of the resize
  // handle (detected by ResizeObserver seeing a height we didn't write)
  // flips this to false for the rest of the instance's lifetime.
  const autoGrowEnabledRef = useRef(true)
  // The most recent height we set via auto-grow. The ResizeObserver
  // compares observed heights against this to tell our own writes apart
  // from the user dragging the handle.
  const expectedHeightRef = useRef<number>(0)

  useEffect(() => {
    if (document.activeElement !== ref.current) setLocal(value)
  }, [value])

  // Resize textarea to fit content. No-op if not multiline+autoGrow, or
  // once the user has manually dragged the handle.
  //
  // The `+ borderAdjust` matters because Tailwind defaults to
  // box-sizing:border-box — the height we set includes the border, but
  // `scrollHeight` doesn't. Without the compensation we'd be short by
  // 2×border-width and the browser would show a scrollbar over the last
  // line of content.
  const grow = useCallback(() => {
    if (!autoGrow || !multiline) return
    if (!autoGrowEnabledRef.current) return
    const ta = ref.current as HTMLTextAreaElement | null
    if (!ta) return
    ta.style.height = 'auto'
    const borderAdjust = ta.offsetHeight - ta.clientHeight
    ta.style.height = `${ta.scrollHeight + borderAdjust}px`
    expectedHeightRef.current = ta.offsetHeight
  }, [autoGrow, multiline])

  useLayoutEffect(() => { grow() }, [local, grow])

  // Re-grow whenever the textarea's *width* changes — covers the case
  // where the sidebar mounts during a width transition (e.g. user opens
  // a stream item with the sidebar collapsed). The initial useLayoutEffect
  // fires at the still-narrow width, so the calculated scrollHeight is
  // huge; the observer catches every subsequent intermediate width and
  // recomputes. Guard on width-only so writes from our own grow() (which
  // change height but not width) don't trigger a loop.
  useEffect(() => {
    if (!autoGrow || !multiline) return
    const ta = ref.current as HTMLTextAreaElement | null
    if (!ta) return
    let lastWidth = ta.offsetWidth
    const obs = new ResizeObserver(() => {
      if (ta.offsetWidth === lastWidth) return
      lastWidth = ta.offsetWidth
      grow()
    })
    obs.observe(ta)
    return () => obs.disconnect()
  }, [autoGrow, multiline, grow])

  // Drag-to-resize via the handle strip below the textarea. Replaces the
  // native bottom-right corner — strip spans the full bottom edge so
  // there's a much larger hit target. Flips auto-grow off the moment a
  // drag starts so subsequent content changes don't fight the user's
  // chosen height; remount via key resets it.
  const handleResizeStart = useCallback((e: React.MouseEvent) => {
    if (!multiline) return
    e.preventDefault()
    const ta = ref.current as HTMLTextAreaElement | null
    if (!ta) return
    autoGrowEnabledRef.current = false
    const startY = e.clientY
    const startHeight = ta.offsetHeight
    const onMove = (me: MouseEvent) => {
      const next = Math.max(40, startHeight + me.clientY - startY)
      ta.style.height = `${next}px`
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }, [multiline])

  // Double-click the resize handle to undo a manual drag: re-enable
  // auto-grow and snap the textarea back to its content-fit height
  // (no scrollbar). The mousedown handlers above fire first and
  // disable auto-grow as part of the dblclick sequence — this handler
  // runs after them and wins.
  const handleResizeReset = useCallback(() => {
    if (!multiline) return
    autoGrowEnabledRef.current = true
    grow()
  }, [multiline, grow])

  const handleBlur = async () => {
    if (local === value) return
    setSaving(true)
    try { await onSave(local) }
    catch (err) {
      console.error('Autosave failed', err)
      setLocal(value)
    }
    finally { setSaving(false) }
  }

  const borderCls = tabActive ? 'border-white/[0.18]' : 'border-white/10'
  const cornerCls = tabAttached ? 'rounded-lg rounded-tr-none' : 'rounded-lg'
  const sharedCls = `w-full bg-navy-900/70 border ${borderCls} ${cornerCls} px-2 py-1 text-xs text-gray-200 placeholder-gray-500 focus:outline-none focus:border-accent-500/50 focus:bg-navy-900 transition-colors ${saving ? 'opacity-60' : ''} ${className ?? ''}`

  // Type-cast aliases for the input vs textarea render branches. Both
  // resolve to the same `sg.ref` DOM node — useFieldSuggestion attaches
  // its own onKeyDown/onChange/onBlur which we merge with ours below.
  const inputRef = sg.ref as React.RefObject<HTMLInputElement>
  const textareaRef = sg.ref as React.RefObject<HTMLTextAreaElement>

  const mergedChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    // sg.props.onChange both clears any pending suggestion AND calls our
    // setLocal (passed as the hook's onChange). So no separate setLocal
    // call is needed when AI is enabled.
    sg.props.onChange(e as React.ChangeEvent<HTMLInputElement & HTMLTextAreaElement>)
  }
  const mergedBlur = async () => {
    sg.props.onBlur()       // dismiss any pending suggestion first
    await handleBlur()      // then autosave if dirty
  }
  const aiHint = aiEnabled && (sg.hint || true) ? (
    <p className="flex items-center gap-1 text-[10px] text-gray-400 mt-0.5 min-h-[14px] min-w-0">
      {sg.hint === 'loading' && <><Loader2 size={9} className="animate-spin" />Generating…</>}
      {sg.hint === 'accept' && <>Tab to accept · Esc to dismiss</>}
      {sg.hint === 'error' && (
        <span className="flex items-center gap-1 text-red-400 min-w-0">
          <AlertTriangle size={9} className="shrink-0" /><TruncatedText text={sg.error ?? ''} className="truncate" />
        </span>
      )}
      {!sg.hint && <span>Ctrl+Space for AI suggestion</span>}
    </p>
  ) : null

  return multiline ? (
    <div className="w-full flex flex-col">
      <textarea
        ref={textareaRef}
        value={local}
        onKeyDown={sg.props.onKeyDown}
        onChange={mergedChange}
        onBlur={mergedBlur}
        placeholder={placeholder}
        rows={rows}
        disabled={saving}
        // Native resize is disabled; the custom drag strip below provides
        // the equivalent (with a larger hit target along the full bottom
        // edge). The scrollbar-corner arbitrary selector keeps the
        // bottom-right tile from rendering as a bright Chromium square
        // when content overflows past a user-shrunk height.
        className={`${sharedCls} relative z-10 resize-none leading-snug [&::-webkit-scrollbar-corner]:bg-transparent`}
      />
      <div
        onMouseDown={handleResizeStart}
        onDoubleClick={handleResizeReset}
        className="group relative z-0 cursor-ns-resize flex items-center justify-center h-4 rounded-b-lg hover:bg-white/5 transition-colors pt-[8px] mt-[-8px]"
      >
        <Tooltip content="Drag to resize · double-click to reset" side="bottom">
          <GripHorizontal size={10} className="text-gray-500 group-hover:text-gray-300" />
        </Tooltip>
      </div>
      {aiHint}
    </div>
  ) : (
    <div className="w-full flex flex-col">
      <input
        ref={inputRef}
        type="text"
        value={local}
        onKeyDown={sg.props.onKeyDown}
        onChange={mergedChange}
        onBlur={mergedBlur}
        placeholder={placeholder}
        disabled={saving}
        className={sharedCls}
      />
      {aiHint}
    </div>
  )
}

/**
 * TitleCharCounter — "N / LIMIT chars" line under a title field. Counts
 * the *resolved* title (merge fields substituted) since that's what
 * actually publishes. Color tiers match the tag-field counter: over
 * the limit is red, exactly at the limit is amber, otherwise gray.
 */
function TitleCharCounter({ count, limit }: { count: number; limit: number }) {
  const over = count > limit
  const atMax = count === limit
  const cls = over ? 'text-red-400' : atMax ? 'text-amber-400' : 'text-gray-400'
  return (
    <p className={`mt-1 text-[10px] tabular-nums ${cls}`}>
      {count} / {limit} chars
    </p>
  )
}

/**
 * UseSuggestedTagsButton — inline "Use 'X' tags" link surfaced next to
 * the YT tags field when a tag template's name matches the stream's
 * primary game. Clicking applies the template; when the field already
 * has chips the first click arms an overwrite confirm and the second
 * confirms (mirrors SaveAsTemplateButton's overwrite UX).
 */
function UseSuggestedTagsButton({
  template, existingCount, onApply,
}: {
  template: { id: string; name: string }
  existingCount: number
  onApply: () => void
}) {
  const [armed, setArmed] = useState(false)
  // Disarm when the template suggestion changes (stream switch, primary
  // game change, etc.) so a half-armed state doesn't carry over.
  useEffect(() => { setArmed(false) }, [template.id])

  const needsConfirm = existingCount > 0
  const handleClick = () => {
    if (needsConfirm && !armed) { setArmed(true); return }
    onApply()
    setArmed(false)
  }

  return (
    <Tooltip content={
      armed
        ? `Click again to overwrite ${existingCount} tag${existingCount === 1 ? '' : 's'}`
        : `Apply the "${template.name}" tag template to this stream`
    }>
    <button
      type="button"
      onClick={handleClick}
      className={`text-xs transition-colors ${
        armed ? 'text-amber-400 hover:text-amber-300' : 'text-gray-400 hover:text-gray-200'
      }`}
    >
      {armed
        ? `Overwrite ${existingCount} tag${existingCount === 1 ? '' : 's'}?`
        : `Use "${template.name}" tags`}
    </button>
    </Tooltip>
  )
}

/**
 * InlineTemplateSelect — small "Template…" dropdown rendered as a portal.
 * Same shape as the one in StreamsPage so future consolidation is mechanical.
 *
 * The portal positioning is fixed-coords + right-anchored so the menu hangs
 * from the bottom-right of the trigger, which keeps it inside the sidebar
 * for the typical placement above each editable field.
 */
function InlineTemplateSelect<T extends { id: string; name: string }>({
  items, value, onChange, placeholder = 'Template…', tabbed, tabActive, icon, labelOverride,
}: {
  items: T[]
  value: string
  onChange: (id: string) => void
  placeholder?: string
  /** When true, the trigger renders as a tab attached to the top of an
   *  input below it: solid fill matching the input border color, top
   *  corners rounded, bottom flat. Set by MetaRow's `attachRight` mode. */
  tabbed?: boolean
  /** When `tabbed` + `tabActive`, the tab lightens (and the caller is
   *  expected to lighten the input border to match). Used for the YouTube
   *  title's persistent template binding — visually signals "active". */
  tabActive?: boolean
  /** Small icon rendered on the left of the trigger to signal the
   *  dropdown's behavior — a bind icon for "assign" (bound) selectors, a
   *  restart icon for "apply" (one-time) selectors. */
  icon?: React.ReactNode
  /** Forces the trigger label regardless of selection. Used by apply-mode
   *  selectors (description) which never stay bound, so showing a picked
   *  template name would be misleading — they show "Start with…" /
   *  "Overwrite with…" instead. Also hides the Clear row. */
  labelOverride?: string
}) {
  const [open, setOpen] = useState(false)
  const anchorRef = useRef<HTMLButtonElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const selected = items.find(t => t.id === value)
  const close = () => setOpen(false)

  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      const target = e.target as Node
      if (
        anchorRef.current && !anchorRef.current.contains(target) &&
        dropdownRef.current && !dropdownRef.current.contains(target)
      ) close()
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  const rect = anchorRef.current?.getBoundingClientRect()

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        onClick={() => setOpen(v => !v)}
        className={
          tabbed
            ? `flex items-center gap-1 text-[10px] transition-colors focus:outline-none px-2 pt-0.5 pb-px rounded-t ${
                tabActive
                  ? 'bg-white/[0.18] text-gray-200 hover:bg-white/[0.22]'
                  : 'bg-white/10 text-gray-400 hover:bg-white/15 hover:text-gray-200'
              }`
            : 'flex items-center gap-1 text-[10px] text-gray-400 hover:text-gray-200 transition-colors focus:outline-none'
        }
      >
        {icon && <span className="shrink-0 opacity-80">{icon}</span>}
        <span>{labelOverride ?? (selected ? selected.name : placeholder)}</span>
        <ChevronDown size={9} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && rect && ReactDOM.createPortal(
        <div
          ref={dropdownRef}
          style={{ position: 'fixed', top: rect.bottom + 4, right: window.innerWidth - rect.right, zIndex: 9999, minWidth: 160, width: 'max-content', maxWidth: 320 }}
          className="bg-navy-700 border border-white/10 rounded-lg shadow-xl overflow-hidden max-h-72 overflow-y-auto"
          onMouseDown={e => e.preventDefault()}
        >
          {value && !labelOverride && (
            <button
              className="w-full text-left px-3 py-2 text-xs text-gray-400 hover:bg-white/5 transition-colors border-b border-white/5"
              onClick={() => { onChange(''); close() }}
            >
              — Clear —
            </button>
          )}
          {items.length === 0 && (
            <p className="px-3 py-2 text-xs text-gray-400 italic">No templates</p>
          )}
          {items.map(t => (
            <button
              key={t.id}
              className={`w-full text-left px-3 py-2 text-xs transition-colors ${
                t.id === value ? 'text-accent-300 bg-accent-600/20' : 'text-gray-300 hover:bg-white/5'
              }`}
              onClick={() => { onChange(t.id); close() }}
            >
              {t.name}
            </button>
          ))}
        </div>,
        document.body
      )}
    </>
  )
}

/**
 * NumberStepperField — text input with up/down stepper buttons stacked on
 * the right. Stores as string (the meta fields ytSeason/ytEpisode are
 * strings). Uses the same focus-aware working-copy pattern as
 * EditableTextField so a stepper click while mid-typing doesn't race with
 * the input's blur save.
 *
 * Empty input → first stepper click jumps to `min` (default 1), so the
 * arrows are always a useful no-state-needed entry point.
 */
function NumberStepperField({
  value, onSave, placeholder, min = 1, max, className, frameless, disabled,
}: {
  value: string
  onSave: (value: string) => Promise<void> | void
  placeholder?: string
  min?: number
  max?: number
  className?: string
  /** Strip the field's own border/background/rounding for use inside a
   *  bordered group (the Series segment control) — hairline dividers
   *  between input and steppers replace the box, and focus shows as a
   *  background tint like the other frameless inputs. */
  frameless?: boolean
  /** Static disable (unlike the transient saving state, which must NOT
   *  disable the input — see the comment on the input below). */
  disabled?: boolean
}) {
  const [local, setLocal] = useState(value)
  const [saving, setSaving] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (document.activeElement !== inputRef.current) setLocal(value)
  }, [value])

  const commit = async (next: string) => {
    if (next === value) return
    setSaving(true)
    try { await onSave(next) }
    catch (err) {
      console.error('Stepper save failed', err)
      setLocal(value)
    }
    finally { setSaving(false) }
  }

  const step = (delta: number) => {
    const n = parseInt(local, 10)
    let next: number
    if (!Number.isFinite(n)) next = min
    else next = n + delta
    next = Math.max(min, next)
    if (max !== undefined) next = Math.min(max, next)
    const str = String(next)
    setLocal(str)
    void commit(str)
  }

  const handleBlur = () => {
    if (local === value) return
    void commit(local)
  }

  // Arrow Up/Down nudge the value. Shift gives a 10× step — matches
  // the shared NumberInput primitive's keyboard behavior so every
  // number-ish field in the app responds the same way. The input is
  // type="text" (the underlying meta fields ytSeason/ytEpisode are
  // strings, and the empty state matters), so native number-spinner
  // keys don't apply — we handle it manually.
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      step(e.shiftKey ? 10 : 1)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      step(e.shiftKey ? -10 : -1)
    }
  }

  return (
    <div className={`flex items-stretch ${className ?? ''}`}>
      <input
        ref={inputRef}
        type="text"
        inputMode="numeric"
        value={local}
        onChange={e => setLocal(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
        placeholder={placeholder}
        // Intentionally NOT disabling the input while saving — the
        // browser blurs a focused input the moment `disabled` flips
        // true, which kicks the user out of the field on every arrow-
        // key press (each press triggers a commit). The opacity-60
        // class still signals saving state; any keystrokes the user
        // makes during the in-flight save just update local state and
        // commit on the next blur, so concurrent edits aren't lost.
        disabled={disabled}
        className={frameless
          ? `w-full bg-transparent px-1.5 py-1 text-xs text-gray-200 placeholder-gray-500 text-center focus:outline-none focus:bg-white/5 transition-colors disabled:cursor-not-allowed ${saving ? 'opacity-60' : ''}`
          : `w-full bg-navy-900/70 border border-r-0 border-white/10 rounded-l-lg px-2 py-1 text-xs text-gray-200 placeholder-gray-500 text-center focus:outline-none focus:border-accent-500/50 focus:bg-navy-900 transition-colors disabled:cursor-not-allowed ${saving ? 'opacity-60' : ''}`}
      />
      <div className="flex flex-col">
        <Tooltip content="Increment (Shift = ×10)" side="right" triggerClassName="flex-1 flex min-h-0">
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          onClick={e => step(e.shiftKey ? 10 : 1)}
          className={frameless
            ? 'flex-1 flex items-center justify-center w-4 border-l border-white/10 text-gray-400 hover:text-gray-200 hover:bg-white/5 transition-colors disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-gray-400'
            : 'flex-1 flex items-center justify-center w-4 bg-navy-900/70 border border-l-0 border-b-0 border-white/10 rounded-tr-lg text-gray-400 hover:text-gray-200 hover:bg-white/5 transition-colors disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-gray-400'}
          aria-label="Increment"
        >
          <ChevronUp size={10} strokeWidth={2.5} />
        </button>
        </Tooltip>
        <Tooltip content="Decrement (Shift = ×10)" side="right" triggerClassName="flex-1 flex min-h-0">
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          onClick={e => step(e.shiftKey ? -10 : -1)}
          className={frameless
            ? 'flex-1 flex items-center justify-center w-4 border-l border-t border-white/10 text-gray-400 hover:text-gray-200 hover:bg-white/5 transition-colors disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-gray-400'
            : 'flex-1 flex items-center justify-center w-4 bg-navy-900/70 border border-l-0 border-white/10 rounded-br-lg text-gray-400 hover:text-gray-200 hover:bg-white/5 transition-colors disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-gray-400'}
          aria-label="Decrement"
        >
          <ChevronDown size={10} strokeWidth={2.5} />
        </button>
        </Tooltip>
      </div>
    </div>
  )
}

/**
 * PrivacyDropdown — custom dropdown for YouTube broadcast privacy
 * (Public / Unlisted / Private). Replaces the native `<select>`
 * because native options don't support per-option icons cross-browser.
 * Icon set matches YouTube Studio (Globe / Link / Lock). Height is
 * aligned with the neighboring `Button` variant=primary size=sm
 * (py-1.5 on the trigger) so the create-broadcast row's controls
 * read as a single visual band.
 */
type PrivacyValue = 'public' | 'unlisted' | 'private'
const PRIVACY_OPTIONS: Array<{ value: PrivacyValue; label: string; Icon: typeof Globe }> = [
  { value: 'public',   label: 'Public',   Icon: Globe },
  { value: 'unlisted', label: 'Unlisted', Icon: LinkIcon },
  { value: 'private',  label: 'Private',  Icon: Lock },
]
/** Compact read-only month calendar rendered inside the date buttons'
 *  tooltips (sidebar-reorg phase d). Shows the STREAM's month with the
 *  item's date filled in the accent color and today outlined when it
 *  falls in the same month (the filled style wins when they coincide).
 *  Reference only — the tooltip isn't interactive; clicking the button
 *  opens the reschedule modal. Honors the Sunday/Monday first-day
 *  setting like the sidebar month calendar. */
function DateTooltipCalendar({ streamDate }: { streamDate: string }) {
  const { config } = useStore()
  const firstDayMondayBased = config.calendarFirstDayOfWeek === 'monday'
  const y = parseInt(streamDate.slice(0, 4), 10)
  const m = parseInt(streamDate.slice(5, 7), 10) - 1
  if (!Number.isFinite(y) || !Number.isFinite(m)) return null
  const today = todayStr()
  const first = new Date(y, m, 1)
  const startDow = firstDayMondayBased ? (first.getDay() + 6) % 7 : first.getDay()
  const cells: Array<{ iso: string; day: number; inMonth: boolean }> = []
  for (let i = 0; i < 42; i++) {
    const d = new Date(y, m, 1 - startDow + i)
    const iso = localDateString(d)
    cells.push({ iso, day: d.getDate(), inMonth: d.getMonth() === m })
  }
  // Drop trailing all-out-of-month weeks so short months don't pad to six rows.
  while (cells.length > 7 && cells.slice(-7).every(c => !c.inMonth)) cells.splice(-7)
  const DOW = firstDayMondayBased ? ['M', 'T', 'W', 'T', 'F', 'S', 'S'] : ['S', 'M', 'T', 'W', 'T', 'F', 'S']
  const monthLabel = first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  return (
    <div className="flex flex-col gap-1 pt-1.5 mt-1.5 border-t border-white/10">
      <span className="text-[10px] uppercase tracking-wide text-gray-400 text-center">{monthLabel}</span>
      <div className="grid grid-cols-7 gap-0.5">
        {DOW.map((d, i) => (
          <span key={`h${i}`} className="w-5 h-4 text-[9px] text-gray-500 flex items-center justify-center">{d}</span>
        ))}
        {cells.map(c => (
          <span
            key={c.iso}
            className={`w-5 h-5 rounded text-[10px] tabular-nums flex items-center justify-center ${
              c.iso === streamDate
                ? 'bg-accent-600/60 text-white font-semibold'
                : c.iso === today
                  ? 'border border-accent-400/60 text-accent-200'
                  : c.inMonth ? 'text-gray-300' : 'text-gray-600'
            }`}
          >
            {c.day}
          </span>
        ))}
      </div>
    </div>
  )
}

/**
 * BroadcastTimePrivacyRow — shared row layout for the inline broadcast
 * picker section. Used in both the unlinked state (alongside a Create
 * broadcast button) and the linked state (alongside a Copy URL button).
 * Each field gets a stacked label-above-input shape that mirrors
 * MetaRow's chrome (uppercase tracking + direction-aware dot inline
 * with the label), keeping this row visually consistent with the rest
 * of the sidebar.
 *
 * `showTime` is false for past / live broadcasts where YouTube doesn't
 * accept schedule edits — only the privacy column renders in that case.
 */
function BroadcastTimePrivacyRow({
  date, onDateClick, dateMismatch,
  time, onTimeChange, timeMismatch, timeInvalid, showTime = true,
  privacy, onPrivacyChange, privacyMismatch,
  disabled, privacyLoading,
  trailing, flush = false,
}: {
  /** Stream date as the lockup's FIRST segment — a button opening the
   *  same reschedule modal as the header's date button. Deliberately
   *  never disabled with the rest — the date is SM identity, editable
   *  regardless of push/link state, same as the header. Hidden with
   *  showTime: schedule edits are rejected for past/live. */
  date?: string
  onDateClick?: () => void
  dateMismatch?: 'local' | 'remote' | 'both' | 'unknown'
  time: string
  onTimeChange: (v: string) => void
  timeMismatch?: 'local' | 'remote' | 'both' | 'unknown'
  /** True when the staged date + time sits in the past — tints the
   *  time red to anchor the warning text under the row. */
  timeInvalid?: boolean
  showTime?: boolean
  privacy: PrivacyValue
  onPrivacyChange: (v: PrivacyValue) => void
  privacyMismatch?: 'local' | 'remote' | 'both' | 'unknown'
  disabled?: boolean
  /** True while the real privacy value is still resolving — the
   *  segments wait, dimmed, instead of showing a possibly-wrong value. */
  privacyLoading?: boolean
  /** Controls in the lockup's last segment: Create broadcast for an
   *  unlinked future stream. */
  trailing?: React.ReactNode
  /** Inside the linked item's box: no border or rounding of its own,
   *  the lockup spans the box and the label sits inside its edge. */
  flush?: boolean
}) {
  // Same dot palette + tooltip copy as MetaRow. Kept inline here rather
  // than imported from MetaRow because MetaRow's render shape (label +
  // single child below) doesn't fit a lockup of segments.
  const dotConfig: Record<'local' | 'remote' | 'both' | 'unknown', { cls: string; pulseColor: string; tip: string }> = {
    local:   { cls: 'bg-blue-400',     pulseColor: 'rgb(var(--c-blue-400) / 0.7)',  tip: 'You changed this in SM since last sync — push to update YouTube.' },
    remote:  { cls: 'bg-orange-400',   pulseColor: 'rgb(var(--c-orange-400) / 0.7)',  tip: 'YouTube has a newer value than what SM last sync’d — pull to update SM, or push to overwrite YouTube with the SM value.' },
    both:    { cls: 'bg-gradient-to-br from-blue-400 to-orange-400', pulseColor: 'rgb(var(--c-purple-500) / 0.7)', tip: 'Both SM and YouTube have changed since the last sync — pulling will overwrite your local edits, pushing will overwrite YouTube’s.' },
    unknown: { cls: 'bg-gray-400',     pulseColor: 'rgb(var(--c-gray-400) / 0.7)', tip: 'Doesn’t match YouTube. Direction unknown — this stream hasn’t been sync’d since the per-field tracking was added.' },
  }
  // The dots sit by the label, one per field that differs, each tooltip
  // naming its field; beside the fields they crowded the lockup.
  const renderDot = (field: string, dir?: 'local' | 'remote' | 'both' | 'unknown') => dir
    ? (
      <Tooltip key={field} content={`${field}: ${dotConfig[dir].tip}`} side="top">
        <span
          className={`inline-block w-1.5 h-1.5 rounded-full mismatch-dot-pulse ${dotConfig[dir].cls}`}
          style={{ ['--pulse-color' as any]: dotConfig[dir].pulseColor }}
        />
      </Tooltip>
    )
    : null
  // One lockup for the broadcast's own settings, the Series group's
  // shape: the segments share one border and sit on one 30 px line
  // (text-xs plus py-1.5 plus the border, the other inputs' height).
  // Privacy comes first: a past stream shows it alone, so leading with
  // it keeps it in the same place when the user steps from a past
  // stream to an upcoming one, whose date and time follow it.
  const segment = 'flex items-center gap-1 px-2 border-l border-white/10'
  return (
    <div className={`flex flex-col gap-1 min-w-0 ${flush ? 'pt-1.5' : ''}`}>
      <span className={`text-[10px] uppercase tracking-wide text-gray-400 flex items-center gap-1.5 ${flush ? 'px-2' : ''}`}>
        Broadcast options
        {renderDot('Date', dateMismatch)}
        {renderDot('Time', timeMismatch)}
        {renderDot('Privacy', privacyMismatch)}
      </span>
      <div className={`flex items-stretch max-w-full h-[30px] bg-navy-900/70 overflow-hidden ${
        flush ? 'border-t border-white/10' : 'border border-white/10 rounded-lg'
      }`}>
        {/* The labels need more room beside the date and time than on
            their own, so the lockup with those gives them up sooner. */}
        <PrivacySegments
          value={privacy}
          onChange={onPrivacyChange}
          disabled={disabled}
          loading={privacyLoading}
          expandClass={showTime ? '@[520px]:grid-cols-[1fr] @[520px]:ms-0' : '@[360px]:grid-cols-[1fr] @[360px]:ms-0'}
        />
        {showTime && date && onDateClick && (
          <Tooltip content={<div>Reschedule stream<DateTooltipCalendar streamDate={date} /></div>} side="top" triggerClassName="flex">
            <button
              type="button"
              onClick={onDateClick}
              className={`${segment} whitespace-nowrap text-gray-200 font-mono tabular-nums text-xs hover:text-accent-300 transition-colors`}
            >
              {date}
              <PencilLine size={9} />
            </button>
          </Tooltip>
        )}
        {showTime && (
          <div className={`${segment} ${timeInvalid ? 'text-red-400' : 'text-gray-200'}`}>
            <input
              type="time"
              value={time}
              onChange={e => onTimeChange(e.target.value)}
              disabled={disabled}
              // color-scheme keeps the native clock icon and its picker
              // dark, as the other time inputs do.
              className="bg-transparent text-xs focus:outline-none disabled:opacity-50 [color-scheme:dark]"
            />
          </div>
        )}
        {trailing && <div className="flex items-center gap-0.5 px-1 border-l border-white/10">{trailing}</div>}
      </div>
    </div>
  )
}

/** Privacy as a three-way radio, the Settings page's first-day picker
 *  pattern: nothing drops down to clip against the box this sits in.
 *  The labels slide away to the icons alone where the sidebar is narrow
 *  (CollapsibleLabel, as the icon buttons do); the tooltips keep the
 *  names. While the value loads the segments only wait, dimmed: the
 *  item's thumbnail is the section's one loading sign. */
function PrivacySegments({ value, onChange, disabled, loading, expandClass = '@[360px]:grid-cols-[1fr] @[360px]:ms-0' }: {
  value: PrivacyValue
  onChange: (next: PrivacyValue) => void
  disabled?: boolean
  loading?: boolean
  /** The CollapsibleLabel breakpoint classes for the labels. */
  expandClass?: string
}) {
  return (
    <div className={`flex items-stretch ${disabled || loading ? 'opacity-50' : ''}`} role="radiogroup" aria-label="Privacy">
      {PRIVACY_OPTIONS.map((opt, i) => {
        const selected = opt.value === value && !loading
        const Icon = opt.Icon
        return (
          <Tooltip key={opt.value} content={opt.label} side="top" triggerClassName="flex">
            <button
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={opt.label}
              disabled={disabled || loading}
              onClick={() => onChange(opt.value)}
              className={`flex items-center gap-1 px-2 text-xs transition-colors disabled:cursor-not-allowed ${
                i < PRIVACY_OPTIONS.length - 1 ? 'border-r border-white/10' : ''
              } ${selected ? 'bg-accent-600/25 text-accent-200' : 'text-gray-400 hover:text-gray-200 hover:bg-white/5'}`}
            >
              <Icon size={11} />
              <CollapsibleLabel expandClass={expandClass} collapsedMarginStart="-ms-1">{opt.label}</CollapsibleLabel>
            </button>
          </Tooltip>
        )
      })}
    </div>
  )
}

/**
 * RescheduleModal — minimal version of the StreamsPage reschedule modal.
 *
 * Scope for now: rename the local folder + meta key via the existing
 * `previewReschedule` / `rescheduleStream` IPCs, then notify the parent so
 * the selection and folders list can re-sync. The "also create a YouTube
 * broadcast" follow-up flow on the old page is deferred to phase 4 where
 * inline-integration affordances land for the sidebar as a whole.
 *
 * Preview auto-fetches whenever the date input changes, so the user can see
 * exactly what files will be renamed before clicking Confirm.
 */
function RescheduleModal({
  target,
  folders,
  ytConnected,
  twConnected,
  ytBroadcasts,
  dateDirection,
  onClose,
  onSuccess,
  onPushYoutube,
  onPushTwitch,
}: {
  target: StreamFolder
  folders: StreamFolder[]
  ytConnected: boolean
  twConnected: boolean
  ytBroadcasts: LiveBroadcast[]
  /** Direction of the date mismatch when opened from a date dot that
   *  was already showing. `'remote'` opens the modal in "pull mode":
   *  inputs prefilled from YouTube, disabled, single-step rename only
   *  (no platform push step — we're matching YouTube, nothing to send
   *  back to it). `'both'` opens with the same prefill but inputs
   *  editable + a conflict banner; user can either accept YouTube's
   *  values (no push) or edit and push their own to override. `'local'`
   *  / `'unknown'` / `undefined` is the normal edit flow as before. */
  dateDirection?: 'local' | 'remote' | 'both' | 'unknown'
  onClose: () => void
  onSuccess: (newFolderPath: string) => void
  /** Push the linked YT broadcast's scheduled time + privacy. Title /
   *  description / tags / thumbnail are intentionally untouched so the
   *  user can keep iterating on those without an accidental publish. */
  onPushYoutube: (
    newScheduledStartTime: string,
    privacy: 'public' | 'unlisted' | 'private',
  ) => Promise<void>
  /** Push title / game / tags to the Twitch channel — used when the
   *  rescheduled stream becomes the new "next upcoming". */
  onPushTwitch: () => Promise<{ categoryApplied: boolean } | void>
}) {
  // YouTube-derived date string from the linked broadcast (local
  // calendar, YYYY-MM-DD). Used as the prefill source in pull + conflict
  // modes. Computed eagerly so the initial useState below can seed
  // newDate without a follow-up effect (which would flash the
  // target.date for one render before correcting).
  const ytDateForPull = useMemo(() => {
    const id = target.meta?.ytVideoId
    if (!id) return ''
    const b = ytBroadcasts.find(x => x.id === id)
    const iso = b?.snippet.scheduledStartTime
    return iso ? localDateFromIso(iso) : ''
  }, [target.meta?.ytVideoId, ytBroadcasts])
  const pullMode = dateDirection === 'remote'
  const conflictMode = dateDirection === 'both'
  // YouTube-derived time string (HH:MM) for the pull-mode snapshot
  // write. Mirrors `ytDateForPull`'s extraction logic.
  const ytTimeForPull = useMemo(() => {
    const id = target.meta?.ytVideoId
    if (!id) return ''
    const b = ytBroadcasts.find(x => x.id === id)
    const iso = b?.snippet.scheduledStartTime
    if (!iso) return ''
    const d = new Date(iso)
    if (isNaN(d.getTime())) return ''
    return localTimeString(d)
  }, [target.meta?.ytVideoId, ytBroadcasts])
  const [step, setStep] = useState<'date' | 'platforms'>('date')
  // In pull / conflict modes we seed newDate from YouTube's value so
  // the modal opens already showing the "match YouTube" state — the
  // user just needs to confirm. Falls back to target.date when the
  // YouTube prefill is empty (shouldn't happen for legitimate pull
  // mode but defensively guards against missing broadcast data).
  const [newDate, setNewDate] = useState(
    (pullMode || conflictMode) && ytDateForPull ? ytDateForPull : target.date
  )
  const [preview, setPreview] = useState<{
    folderRename: { from: string; to: string } | null
    folderConflict: boolean
    filesToRename: Array<{ from: string; to: string; collision: boolean }>
    hasCollisions: boolean
  } | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Stream dots for the DatePicker popup, grouped by date from folders.
  const dateMarks = useMemo(() => buildDateMarks(folders), [folders])
  // Saved across the step transition: step 1's IPC returns the new
  // folder path; step 2 hands it off to onSuccess once the user
  // confirms or skips the platform pushes.
  const [newFolderPath, setNewFolderPath] = useState<string | null>(null)
  // Step 2 state
  const [pushYoutube, setPushYoutube] = useState(true)
  const [pushTwitch, setPushTwitch] = useState(true)
  const [pushTime, setPushTime] = useState('19:00')
  const [pushPrivacy, setPushPrivacy] = useState<'public' | 'unlisted' | 'private'>('public')
  const [pushing, setPushing] = useState(false)
  const [pushError, setPushError] = useState<string | null>(null)

  useEffect(() => {
    if (!newDate || newDate === target.date) { setPreview(null); return }
    setPreviewLoading(true)
    let cancelled = false
    window.api.previewReschedule(target.folderPath, target.date, newDate)
      .then(p => { if (!cancelled) setPreview(p) })
      .catch(() => { if (!cancelled) setPreview(null) })
      .finally(() => { if (!cancelled) setPreviewLoading(false) })
    return () => { cancelled = true }
  }, [newDate, target.folderPath, target.date])

  // Linked YouTube broadcast for the target stream, if any. Used to
  // gate the YouTube checkbox and to seed the time/privacy inputs.
  const linkedBroadcast = useMemo(() => {
    const id = target.meta?.ytVideoId
    if (!id) return null
    return ytBroadcasts.find(b => b.id === id) ?? null
  }, [target.meta?.ytVideoId, ytBroadcasts])

  // Initialize time + privacy from the linked broadcast whenever it
  // changes (e.g. switching streams in the sidebar without closing).
  // Only resets when the underlying broadcast id changes, so a user
  // edit to either field isn't clobbered by an unrelated re-render.
  useEffect(() => {
    if (!linkedBroadcast) return
    const iso = linkedBroadcast.snippet.scheduledStartTime
    if (iso) {
      const d = new Date(iso)
      if (!isNaN(d.getTime())) {
        setPushTime(localTimeString(d))
      }
    }
    const p = linkedBroadcast.status?.privacyStatus
    if (p === 'public' || p === 'unlisted' || p === 'private') setPushPrivacy(p)
  }, [linkedBroadcast?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const today = todayStr()
  const newDateIsFuture = !!newDate && newDate >= today
  const canShowYouTube = ytConnected
    && !!linkedBroadcast
    && (linkedBroadcast.status?.lifeCycleStatus === 'ready' || linkedBroadcast.status?.lifeCycleStatus === 'created')
    && newDateIsFuture
  // "Was target the next upcoming stream BEFORE this reschedule?"
  // True iff target's existing date is today/future AND every other
  // future-dated stream is at-or-after target. Ties count target as
  // first (matches the user's preference: SM can't disambiguate
  // same-date streams so it assumes the rescheduled one is next).
  const wasNextUpcoming = !!newDate && target.date >= today && folders.every(f =>
    f.folderPath === target.folderPath || f.date < today || f.date >= target.date
  )
  // "Will target be next upcoming AFTER the reschedule?"
  const willBeNextUpcoming = newDateIsFuture && folders.every(f =>
    f.folderPath === target.folderPath || f.date < today || f.date >= newDate
  )
  const canShowTwitch = twConnected && willBeNextUpcoming && !wasNextUpcoming
  // In pull mode the user is matching YouTube — there's nothing to
  // push back, so skip the platforms step entirely. Twitch's "this is
  // the new next upcoming" push could in theory still apply, but the
  // user opened this flow specifically to sync TO YouTube, not push
  // OUT; bundling Twitch into a "pull" UX would be confusing.
  const showStep2 = !pullMode && (canShowYouTube || canShowTwitch)

  const sameDate = newDate === target.date
  // Pull mode is allowed to confirm even when `sameDate` would
  // normally block (it shouldn't be sameDate if remote diverged, but
  // defensively allow it — the snapshot write still resolves the dot).
  const stepOneDisabled = busy
    || (!pullMode && sameDate)
    || (!sameDate && (!preview || !!preview.folderConflict || !!preview.hasCollisions))

  const confirm = async () => {
    if (stepOneDisabled || !newDate) return
    setBusy(true)
    setError(null)
    try {
      // sameDate skips the rename entirely (only happens in pull mode
      // with a degenerate state) — we still write the snapshot so the
      // dot disappears.
      let finalPath = target.folderPath
      let finalKey = target.relativePath
      if (!sameDate) {
        const result = await window.api.rescheduleStream(target.folderPath, target.date, newDate)
        finalPath = result.newFolderPath
        finalKey = result.newMetaKey
      }
      if (pullMode) {
        // Snapshot writes so the date + time dots both clear after
        // the pull completes. scheduledTime cleared so the local
        // override doesn't immediately re-flag a mismatch against
        // what we just pulled. Written straight through the IPC with
        // the reschedule's canonical meta key: the page's updateMeta
        // resolves through `folders` state, which doesn't contain the
        // renamed stream yet, so routing through it was a silent no-op
        // (the time dot stayed lit right after pulling).
        await window.api.updateStreamMeta(finalPath, {
          scheduledTime: undefined,
          ytLastPushedDate: newDate,
          ...(ytTimeForPull ? { ytLastPushedScheduledTime: ytTimeForPull } : {}),
        }, finalKey)
      }
      if (showStep2) {
        setNewFolderPath(finalPath)
        setStep('platforms')
      } else {
        onSuccess(finalPath)
      }
    } catch (err: any) {
      const msg: string = err?.message ?? String(err)
      if (/EPERM|EBUSY/.test(msg) && /rename/.test(msg)) {
        setError("Couldn't rename the stream folder — your cloud sync client is probably holding it open while uploading. Wait for the sync to finish, or pause it briefly, then try again.")
      } else {
        setError(msg)
      }
    } finally {
      setBusy(false)
    }
  }

  const confirmPushes = async () => {
    if (!newFolderPath || pushing) return
    const wantYT = pushYoutube && canShowYouTube && !!linkedBroadcast
    const wantTW = pushTwitch && canShowTwitch
    if (!wantYT && !wantTW) return
    setPushing(true)
    setPushError(null)
    const errors: string[] = []
    if (wantYT && linkedBroadcast) {
      try {
        const [hh, mm] = pushTime.split(':').map(n => parseInt(n, 10))
        const [y, mo, d] = newDate.split('-').map(n => parseInt(n, 10))
        // Build the new ISO from the user-edited time at the new date.
        // The seconds default to 0; YouTube doesn't need sub-minute
        // precision for scheduledStartTime.
        const newScheduled = new Date(y, mo - 1, d, hh, mm, 0).toISOString()
        await onPushYoutube(newScheduled, pushPrivacy)
      } catch (err: any) {
        errors.push(`YouTube: ${err?.message ?? String(err)}`)
      }
    }
    if (wantTW) {
      try { await onPushTwitch() }
      catch (err: any) { errors.push(`Twitch: ${err?.message ?? String(err)}`) }
    }
    setPushing(false)
    if (errors.length > 0) {
      setPushError(errors.join(' · '))
    } else {
      onSuccess(newFolderPath)
    }
  }

  // Skip = treat as "done" without pushing. The reschedule itself was
  // already committed in step 1.
  const skipPushes = () => {
    if (newFolderPath) onSuccess(newFolderPath)
  }

  const stepTwoDisabled = pushing || (!pushYoutube && !pushTwitch)

  return (
    <Modal
      isOpen
      onClose={() => {
        if (busy || pushing) return
        if (step === 'platforms' && newFolderPath) {
          // Modal-close mid-step-2 is a skip — the reschedule is
          // committed, we just don't push anywhere.
          onSuccess(newFolderPath)
        } else {
          onClose()
        }
      }}
      title={step === 'date' ? 'Reschedule stream' : 'Push to connected platforms?'}
      width="md"
      footer={
        step === 'date' ? (
          <>
            <Button variant="ghost" size="sm" disabled={busy} onClick={onClose}>Cancel</Button>
            <Button variant="primary" size="sm" loading={busy} disabled={stepOneDisabled} onClick={confirm}>
              Confirm reschedule
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" size="sm" disabled={pushing} onClick={skipPushes}>Skip</Button>
            <Button variant="primary" size="sm" loading={pushing} disabled={stepTwoDisabled} onClick={confirmPushes}>
              Confirm pushes
            </Button>
          </>
        )
      }
    >
      {step === 'date' ? (
        <div className="flex flex-col gap-4">
          {/* Pull-mode banner. YouTube already has this date; SM is
              catching up locally. Inputs below are disabled because
              the values are dictated by YouTube — the user is just
              confirming that they want to apply the rename. */}
          {pullMode && (
            <div className="flex items-start gap-2 text-[11px] bg-orange-500/10 border border-orange-500/30 text-orange-200 rounded-md px-2.5 py-1.5">
              <AlertTriangle size={12} className="shrink-0 mt-0.5" />
              <span>
                YouTube has a different scheduled date than this stream item. Pulling renames the local folder + files to match — no push to YouTube needed.
              </span>
            </div>
          )}
          {/* Conflict-mode banner. Both sides moved since last sync.
              The prefilled value is YouTube's, but the input is
              editable so the user can override + push back. */}
          {conflictMode && (
            <div className="flex items-start gap-2 text-[11px] bg-yellow-500/10 border border-yellow-500/30 text-yellow-200 rounded-md px-2.5 py-1.5">
              <AlertTriangle size={12} className="shrink-0 mt-0.5" />
              <span>
                Both this stream item and YouTube have been rescheduled since the last sync. The date below is YouTube's value — keep it to pull, or edit + push to override YouTube with your local date.
              </span>
            </div>
          )}
          {/* No label — the modal title + the combined picker are
              self-explanatory, and a left-anchored label over the
              centered panel read lopsided. */}
          <DatePicker
            inline
            value={newDate}
            onChange={setNewDate}
            disabled={busy || pullMode}
            markedDates={dateMarks}
          />

          {sameDate && !pullMode && (
            <p className="text-xs text-gray-400 italic">Choose a different date to reschedule.</p>
          )}

          {!sameDate && previewLoading && (
            <p className="text-xs text-gray-400 flex items-center gap-1.5">
              <Loader2 size={11} className="animate-spin shrink-0" />
              Checking…
            </p>
          )}

          {/* Informational notice when the new date already has another
              stream. Reschedule can still proceed — the folder gets a
              numeric suffix from nextFolderName — but surfacing it as
              an amber callout (mirroring the NewStreamModal pattern)
              so the user isn't surprised by the `-2` in the rename
              list below. */}
          {!sameDate && !previewLoading && preview && !preview.folderConflict
            && preview.folderRename && preview.folderRename.to !== newDate && (
            <p className="text-xs text-amber-400 flex items-start gap-1.5">
              <AlertTriangle size={11} className="shrink-0 mt-0.5" />
              <span>A stream already exists for {newDate}. This stream will be placed alongside it as <span className="font-mono text-amber-300 whitespace-nowrap">{preview.folderRename.to}</span>.</span>
            </p>
          )}

          {!sameDate && !previewLoading && preview && (
            preview.folderConflict ? (
              <p className="text-xs text-red-400 flex items-start gap-1.5">
                <AlertTriangle size={11} className="shrink-0 mt-0.5" />
                A stream folder already exists for {newDate}. Choose a different date.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                <p className="text-xs text-gray-400">
                  The following will be renamed from <span className="font-mono text-gray-300">{target.date}</span> to <span className="font-mono text-gray-300">{newDate}</span>:
                </p>
                <PathList
                  maxHeight="max-h-48"
                  folder={preview.folderRename ? `${preview.folderRename.from}/` : undefined}
                  folderTo={preview.folderRename ? `${preview.folderRename.to}/` : undefined}
                  empty="No files to rename inside folder."
                  items={preview.filesToRename.map(f => ({
                    key: f.from,
                    label: f.from,
                    to: f.to,
                    tooltip: f.collision ? 'Skipped: a file with that name already exists.' : `${f.from} → ${f.to}`,
                    tone: f.collision ? 'danger' : 'default',
                    icon: f.collision ? <AlertTriangle size={10} className="inline mr-1 mb-0.5" /> : undefined,
                  }))}
                />
                {preview.hasCollisions && (
                  <p className="text-xs text-red-400 flex items-start gap-1.5">
                    <AlertTriangle size={11} className="shrink-0 mt-0.5" />
                    Some target filenames already exist. Resolve those conflicts before rescheduling.
                  </p>
                )}
              </div>
            )
          )}

          {error && (
            <div className="flex items-start gap-2 text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2 leading-relaxed">
              <AlertTriangle size={12} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-xs text-gray-400">
            The stream has been rescheduled to <span className="font-mono text-gray-300">{newDate}</span>. Want to push the update to your connected platforms?
          </p>

          {canShowYouTube && linkedBroadcast && (
            <div className="flex flex-col gap-2 p-3 rounded-lg border border-white/10 bg-navy-900/50">
              <Checkbox
                checked={pushYoutube}
                onChange={setPushYoutube}
                label="Update YouTube broadcast"
              />
              <p className="text-[10px] text-gray-400 pl-6 leading-snug">
                Only the scheduled time and privacy will be sent. Title, description, tags, and thumbnail will be left unchanged — keep iterating on those without an accidental publish.
              </p>
              {pushYoutube && (
                <div className="flex items-center gap-3 pl-6 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <label className="text-[10px] text-gray-400 shrink-0">Time</label>
                    <input
                      type="time"
                      value={pushTime}
                      onChange={e => setPushTime(e.target.value)}
                      disabled={pushing}
                      className="bg-navy-900 border border-white/10 text-gray-200 text-xs rounded-lg px-2 pt-[5px] pb-1 focus:outline-none focus:ring-2 focus:ring-red-500/40 disabled:opacity-50 [color-scheme:dark]"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <label className="text-[10px] text-gray-400 shrink-0">Privacy</label>
                    {/* The same three-way radio the footer's Broadcast
                        options use; @container so its labels show here. */}
                    <div className="@container flex items-stretch h-[30px] bg-navy-900/70 border border-white/10 rounded-lg overflow-hidden">
                      <PrivacySegments value={pushPrivacy} onChange={setPushPrivacy} disabled={pushing} />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {canShowTwitch && (
            <div className="flex flex-col gap-2 p-3 rounded-lg border border-white/10 bg-navy-900/50">
              <Checkbox
                checked={pushTwitch}
                onChange={setPushTwitch}
                label="Update Twitch channel"
              />
              <p className="text-[10px] text-gray-400 pl-6 leading-snug">
                This stream will be next up after the reschedule. Twitch will be set to this stream's title, game, and tags so the channel info matches when you go live.
              </p>
            </div>
          )}

          {pushError && (
            <div className="flex items-start gap-2 text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2 leading-relaxed">
              <AlertTriangle size={12} className="shrink-0 mt-0.5" />
              <span>{pushError}</span>
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}

/**
 * DeleteModal — confirmation + opt-in to also delete the linked YouTube
 * video. Simpler than the StreamsPage version (no TreeView for the folder —
 * just lists the files inside) since the sidebar workflow rarely needs the
 * deep tree affordance for confirmation.
 *
 * Order of operations matters: local delete first (recoverable from the
 * Recycle Bin), then the YT delete. Reversing that risks losing a VOD if
 * the local delete then errors.
 */
function DeleteModal({
  target,
  isDumpMode,
  cloudSyncActive,
  linkedVideoMissing,
  onClose,
  onConfirmStart,
  onDeleteFailed,
  onSuccess,
}: {
  target: StreamFolder
  isDumpMode: boolean
  /** The library sits in a cloud sync root, so some of the stream's files
   *  may be offloaded and the dialog must check before promising an undo. */
  cloudSyncActive: boolean
  /** The linked YT video is known-deleted on YouTube — the "also delete
   *  on YouTube" option is pointless (and fails) so it's suppressed. */
  linkedVideoMissing: boolean
  onClose: () => void
  /** Fired the moment the confirm passes its in-use check, before the
   *  recycle-bin move; the page starts the row's exit here (STR-21). */
  onConfirmStart: () => void
  /** The local delete threw: the page reverses the row's exit. */
  onDeleteFailed: () => void
  onSuccess: () => void
}) {
  const [alsoDeleteYt, setAlsoDeleteYt] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [filesInFolder, setFilesInFolder] = useState<string[] | null>(null)
  // Dump-mode listing failure: the date-scoped file list IS the delete's
  // scope and its in-use check, so without it we must block, not guess.
  const [listFailed, setListFailed] = useState(false)
  const [blockReason, setBlockReason] = useState<string | null>(null)
  const { openReason, folderOpenReason } = useOpenItems()
  const linkedVideoId = target.meta?.ytVideoId
  // `linkedVideoMissing` (prop) is the page's LAST-KNOWN state and can be
  // seconds stale — a video deleted in Studio moments ago still reads as
  // present. Verify the one linked id on open (1 read unit) before
  // offering a YouTube delete that would just 404. 'unknown' (check
  // failed — offline, API error) falls back to offering the option; a
  // doomed attempt surfaces its own error and the close still refreshes.
  const [ytLinkCheck, setYtLinkCheck] = useState<'checking' | 'exists' | 'missing' | 'unknown'>(
    !linkedVideoId ? 'unknown' : linkedVideoMissing ? 'missing' : 'checking'
  )
  useEffect(() => {
    if (!linkedVideoId || linkedVideoMissing) return
    let cancelled = false
    window.api.youtubeGetVideoStatuses([linkedVideoId]).then(res => {
      if (cancelled) return
      if (!res) { setYtLinkCheck('unknown'); return }
      setYtLinkCheck(res[linkedVideoId]?.missing ? 'missing' : 'exists')
    }).catch(() => { if (!cancelled) setYtLinkCheck('unknown') })
    return () => { cancelled = true }
  }, [linkedVideoId, linkedVideoMissing])
  const videoMissing = ytLinkCheck === 'missing'

  // Why this stream can't be deleted right now: any of its files is open in the
  // player / thumbnail editor, or held by a converter job. Dump mode checks the
  // specific date's files (its folder is shared with other streams); folder mode
  // checks the whole folder. Open-items is sync + authoritative; the converter
  // check is an async IPC. Returns the reason text, or null when deletable.
  const computeBlockReason = useCallback(async (): Promise<string | null> => {
    const openSrc: OpenSource | null = isDumpMode
      ? (filesInFolder ? (filesInFolder.map(openReason).find(Boolean) ?? null) : null)
      : folderOpenReason(target.folderPath)
    if (openSrc) return blockReasonText(openSrc)
    try {
      const used = isDumpMode
        ? (filesInFolder ? (await Promise.all(filesInFolder.map(p => window.api.isPathInUseByConverter(p)))).some(Boolean) : false)
        : await window.api.isFolderInUseByConverter(target.folderPath)
      if (used) return blockReasonText('converter')
    } catch { /* leave null; confirm re-checks before the actual delete */ }
    return null
  }, [isDumpMode, filesInFolder, target.folderPath, openReason, folderOpenReason])

  const loadFiles = useCallback(() => {
    setFilesInFolder(null)
    setListFailed(false)
    if (isDumpMode) {
      window.api.listFilesForDate(target.folderPath, target.date)
        .then(setFilesInFolder)
        // A failed listing must NOT read as "no files": the delete is scoped
        // by this list, and the in-use checks run against it. Block + retry.
        .catch(() => { setFilesInFolder([]); setListFailed(true) })
    } else {
      // Walk the entire folder so the user sees thumbnails, project
      // files, exported clips, etc. — not just the source recordings.
      // Depth 6 matches the cloud-ops helper used elsewhere on this
      // page; recordings rarely nest deeper than that. A failed walk is
      // non-blocking here — folder mode deletes the whole folder and its
      // in-use checks are folder-scoped, so the list is display-only.
      window.api.listFilesRecursive(target.folderPath, 6)
        .then(entries => setFilesInFolder(
          entries.filter(e => !e.isDirectory).map(e => e.path)
        ))
        .catch(() => setFilesInFolder(target.videos))
    }
  }, [isDumpMode, target.folderPath, target.date, target.videos])
  useEffect(() => { loadFiles() }, [loadFiles])

  // How many of the listed files are offloaded, so the dialog does not
  // promise an undo it cannot keep (see RecycleBinNote). null = not known
  // yet, and no claim is shown either way. Without a cloud sync root every
  // file is local. The shared hydration cache answers for files seen in the
  // last moments; the rest take one attribute read, the same source the
  // files grid's cloud icons use. A failed read leaves it unknown.
  const [offloadedCount, setOffloadedCount] = useState<number | null>(null)
  useEffect(() => {
    if (filesInFolder === null || listFailed) { setOffloadedCount(null); return }
    if (!cloudSyncActive || filesInFolder.length === 0) { setOffloadedCount(0); return }
    let cancelled = false
    setOffloadedCount(null)
    const flags = getCachedHydration(filesInFolder)
    const unknown = stalePaths(filesInFolder)
    const count = () => filesInFolder.filter(p => flags[p] === false).length
    if (unknown.length === 0) { setOffloadedCount(count()); return }
    window.api.checkLocalFiles(unknown).then(fresh => {
      if (cancelled) return
      const updates: Record<string, boolean> = {}
      unknown.forEach((p, i) => { updates[p] = fresh[i] ?? true; flags[p] = updates[p] })
      rememberHydration(updates)
      setOffloadedCount(count())
    }).catch(() => { /* stays unknown: no undo is promised */ })
    return () => { cancelled = true }
  }, [filesInFolder, listFailed, cloudSyncActive])

  // Keep the disabled state in sync as files open/close or jobs start/finish.
  useEffect(() => {
    let cancelled = false
    computeBlockReason().then(r => { if (!cancelled) setBlockReason(r) })
    return () => { cancelled = true }
  }, [computeBlockReason])

  // Local deletion already happened → any close must refresh the list.
  // Folder-mode deletes pause the watcher around the trash, so no
  // streams:changed event ever fires for them; without this the trashed
  // stream lingers as a ghost row.
  const localDeletedRef = useRef(false)
  const handleClose = () => {
    if (busy) return
    if (localDeletedRef.current) onSuccess()
    else onClose()
  }
  const confirm = async () => {
    // Dump mode: no confirmed file list, no delete — the button is disabled
    // in these states, this is the belt to its suspenders.
    if (isDumpMode && (filesInFolder === null || listFailed)) return
    setBusy(true)
    setError(null)
    // Authoritative re-check: a file may have been opened, or a conversion
    // started, since the modal opened.
    const reason = await computeBlockReason()
    if (reason) {
      setBlockReason(reason)
      setBusy(false)
      setError('Can\'t delete: files are currently in use. Close them (or cancel any conversion) and try again.')
      return
    }
    // Drop any in-flight offscreen thumbnail decodes for this stream's files
    // first — their <video> handles block the recycle-bin move (deleting a
    // stream while a thumbnail was still rendering failed as "in use").
    releaseThumbDecodes(filesInFolder ?? target.videos)
    onConfirmStart()
    try {
      if (isDumpMode) {
        await window.api.deleteStreamFiles(target.folderPath, target.date)
      } else {
        await window.api.deleteStreamFolder(target.folderPath)
      }
    } catch (err: any) {
      onDeleteFailed()
      setBusy(false)
      setError(`Local delete failed: ${err?.message ?? String(err)}`)
      return
    }
    localDeletedRef.current = true
    if (alsoDeleteYt && linkedVideoId && !videoMissing) {
      try {
        await window.api.youtubeDeleteVideo(linkedVideoId)
      } catch (err: any) {
        setBusy(false)
        setError(`Files moved to Recycle Bin, but deleting the YouTube video failed: ${err?.message ?? String(err)}`)
        // The modal stays open so the YT error is visible; the eventual
        // Close routes through onSuccess (handleClose below) so the list
        // still refreshes — the local folder IS gone, and skipping the
        // refresh left a ghost row until a manual reload.
        return
      }
    }
    setBusy(false)
    onSuccess()
  }

  return (
    <Modal
      isOpen
      onClose={handleClose}
      title={isDumpMode ? 'Move files to Recycle Bin?' : 'Move folder to Recycle Bin?'}
      width="sm"
      footer={
        <>
          <Button variant="ghost" size="sm" disabled={busy} onClick={handleClose}>
            {error ? 'Close' : 'Cancel'}
          </Button>
          {!error && (
            <Button
              variant="primary"
              size="sm"
              loading={busy}
              // Dump mode can't safely confirm until the date-scoped list is
              // in: the in-use checks run against it, and confirming during
              // the load skipped them entirely.
              disabled={!!blockReason || (isDumpMode && (filesInFolder === null || listFailed))}
              onClick={confirm}
            >
              {alsoDeleteYt && linkedVideoId && !videoMissing ? 'Move to Recycle Bin & Delete from YouTube' : 'Move to Recycle Bin'}
            </Button>
          )}
        </>
      }
    >
      {blockReason && (
        <div className="mb-3 rounded-lg border border-amber-300/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
          Some of these files are currently in use. Close them (or cancel any conversion) before deleting.
        </div>
      )}
      <p className="text-sm text-gray-300 mb-3">The following will be moved to the Recycle Bin:</p>
      <PathList
        className="mb-3"
        folder={isDumpMode ? undefined : `${target.folderName}/`}
        empty={isDumpMode ? 'No files found for this date.' : '(empty)'}
        items={(filesInFolder ?? []).map(f => {
          // Show paths relative to the folder root so subfolders are
          // visible (e.g. "thumbnails/thumb.png" instead of just
          // "thumb.png"). For dump-mode paths that aren't under the
          // folder root, fall back to the basename.
          let display = f
          if (display.startsWith(target.folderPath)) {
            display = display.slice(target.folderPath.length).replace(/^[\\/]+/, '')
          } else if (!display.includes('/') && !display.includes('\\')) {
            // Already a bare name (e.g. listFilesForDate output)
          } else {
            display = display.split(/[\\/]/).pop() ?? display
          }
          // Normalize to forward slashes for readability.
          display = display.replace(/\\/g, '/')
          return { key: f, label: display, tooltip: f }
        })}
      >
        {filesInFolder === null ? (
          <span className="text-gray-400 italic text-xs">Loading…</span>
        ) : listFailed ? (
          <span className="text-xs text-red-400">
            Couldn't read this stream's file list — deletion is disabled.{' '}
            <button type="button" onClick={loadFiles} className="font-medium text-red-300 hover:text-red-200 transition-colors">
              Retry
            </button>
          </span>
        ) : undefined}
      </PathList>
      {/* Nothing is said about an undo until the files' status is known. An
          empty folder still moves to the Recycle Bin, so it keeps the line. */}
      {offloadedCount !== null && (
        filesInFolder && filesInFolder.length > 0
          ? <RecycleBinNote total={filesInFolder.length} offloaded={offloadedCount} className="mb-3" />
          : <p className="text-xs text-gray-400 mb-3">This action can be undone from the Recycle Bin.</p>
      )}

      {linkedVideoId && videoMissing && (
        <div className="border-t border-white/10 pt-3">
          <p className="text-xs text-gray-400">
            The linked YouTube video (<span className="font-mono">{linkedVideoId}</span>) no longer exists on YouTube, so there is nothing to delete there.
          </p>
        </div>
      )}
      {linkedVideoId && !videoMissing && (
        <div className="border-t border-white/10 pt-3 flex flex-col gap-2">
          <Checkbox
            checked={alsoDeleteYt}
            onChange={setAlsoDeleteYt}
            disabled={busy || ytLinkCheck === 'checking'}
            size="sm"
            label={
              <div>
                <div className="text-sm font-medium text-gray-200">Also delete the linked YouTube video</div>
                <div className="text-xs text-gray-400 font-mono break-all">{linkedVideoId}</div>
              </div>
            }
          />
          {ytLinkCheck === 'checking' && (
            <p className="text-[10px] text-gray-400 flex items-center gap-1">
              <Loader2 size={10} className="animate-spin shrink-0" /> Checking that the linked video still exists on YouTube…
            </p>
          )}
          {alsoDeleteYt && (
            <div className="flex items-start gap-1.5 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300 leading-relaxed">
              <AlertTriangle size={12} className="shrink-0 mt-0.5" />
              <span>YouTube does not have a Recycle Bin — deleting the video here is <strong>permanent</strong> and cannot be undone, even from YouTube Studio.</span>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="mt-3 flex items-start gap-1.5 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300 leading-relaxed">
          <AlertTriangle size={12} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
    </Modal>
  )
}

/**
 * NewStreamModal — date-first new-stream flow.
 *
 * Eager folder creation: the user picks a date, the folder is created
 * immediately (folder-per-stream mode) or the meta key is allocated
 * (dump-folder mode), and the sidebar opens on the new row so all the
 * editable fields are right there. This replaces the metamodal's
 * everything-at-once form; the user fills in title/games/etc. inline as
 * a normal selected stream.
 *
 * Date defaults to today's local date in YYYY-MM-DD form.
 */
function NewStreamModal({
  existingDates,
  onClose,
  onCreated,
  streamsDir,
  streamMode,
  source,
  folders,
  ytTagTemplates,
  twitchTagTemplates,
  ytTitleTemplates,
}: {
  existingDates: string[]
  onClose: () => void
  /** `date` rides along because dump mode's newFolderPath is the shared
   *  dump root — the date IS the canonical stream key there. */
  onCreated: (newFolderPath: string, date: string) => Promise<void> | void
  streamsDir: string
  streamMode: 'folder-per-stream' | 'dump-folder'
  /** When set, the modal acts as "New episode": the new folder inherits
   *  the source's series-relevant meta (games, season, tags, sync flags,
   *  title-template binding) and the episode number auto-increments via
   *  detectEpisodeNumber. The source's folderPath also gets passed to
   *  createStreamFolder as `prevEpisodeFolderPath`, which triggers the
   *  IPC's thumbnail-file copy. */
  source?: StreamFolder
  /** Used only in New Episode mode to compute the next episode number. */
  folders?: StreamFolder[]
  ytTagTemplates: Array<{ id: string; name: string; tags: string[] }>
  twitchTagTemplates: Array<{ id: string; name: string; tags: string[] }>
  /** Titles template store (shared by YT + Twitch title bindings) — used
   *  to FILL inherited title fields, not just carry the binding id. */
  ytTitleTemplates: Array<{ id: string; name: string; template: string }>
}) {
  const isNewEpisode = !!source
  const { config } = useStore()
  // Default YouTube category to seed onto every newly-created stream
  // (both regular New stream + New Episode). YouTube requires a
  // category on every video and the Push to YouTube flow soft-blocks
  // when local categoryId is empty, so pre-filling here means new
  // streams can push without an extra Settings detour. Falls back to
  // empty when the user hasn't set a default — picks happen in the
  // sidebar instead.
  const defaultYtCategoryId = config.defaultYouTubeCategoryId || ''
  // Resolve default tag templates (per platform) once per render.
  // Only applied when the new stream doesn't already inherit tags from
  // a source episode — never overwrites existing values.
  const defaultYtTags = (() => {
    const id = config.defaultYouTubeTagsTemplateId
    if (!id) return null
    return ytTagTemplates.find(t => t.id === id)?.tags ?? null
  })()
  const defaultTwitchTags = (() => {
    const id = config.defaultTwitchTagsTemplateId
    if (!id) return null
    return twitchTagTemplates.find(t => t.id === id)?.tags ?? null
  })()
  const todayStr = (() => {
    const d = new Date()
    const yyyy = d.getFullYear()
    const mm = String(d.getMonth() + 1).padStart(2, '0')
    const dd = String(d.getDate()).padStart(2, '0')
    return `${yyyy}-${mm}-${dd}`
  })()
  const [date, setDate] = useState(todayStr)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dateExists = existingDates.includes(date)
  // Folder mode takes any number of streams per day (main suffixes the
  // folder: 2026-10-15-2); the notice is for the user, who may have
  // created this one already or picked the wrong day. Dump mode keys
  // streams by date, so a second one there would overwrite the first.
  const sameDayBlocked = dateExists && streamMode === 'dump-folder'
  const sameDayFolderName = dateExists && !sameDayBlocked
    ? `${date}-${Math.max(1, ...(folders ?? []).filter(f => f.date === date).map(f => streamFolderIndex(f.folderName))) + 1}`
    : null
  // Stream dots for the DatePicker popup, grouped by date from folders.
  const dateMarks = useMemo(() => buildDateMarks(folders), [folders])

  // Build the inherited meta when the source is set. Built fresh per
  // call so the computed ytEpisode reflects the date the user just
  // picked (the next-available number depends on how many siblings
  // already exist strictly before this date).
  const buildInheritedMeta = (): StreamMeta => {
    // Regular "New stream" path: standalone by default, but armed for
    // a one-time auto-upgrade to series if the user later adds a game
    // tag that matches an existing series (handled by an effect in
    // SidebarDetail). Tracking "armed" via `seriesAutoDetectPending`
    // avoids touching existing legacy streams where isSeries is
    // undefined — those keep behaving as series like they always did.
    const base: StreamMeta = {
      date, streamType: [], games: [], comments: '',
      // Creation stamp — marks the entry as user-created so dump mode's
      // meta-only row synthesis shows it even when nothing else is set
      // (isMeaningfulMeta treats cache stubs as invisible).
      createdAt: Date.now(),
      isSeries: false,
      seriesAutoDetectPending: true,
    }
    if (defaultYtCategoryId) base.ytCategoryId = defaultYtCategoryId
    if (defaultYtTags && defaultYtTags.length) {
      base.ytTags = [...defaultYtTags]
      base.ytTagsTemplateId = config.defaultYouTubeTagsTemplateId
    }
    if (defaultTwitchTags && defaultTwitchTags.length) {
      base.twitchTags = [...defaultTwitchTags]
      base.twitchTagsTemplateId = config.defaultTwitchTagsTemplateId
    }
    if (!source) return base

    const m = source.meta ?? ({} as StreamMeta)
    const games = m.games?.length ? m.games : source.detectedGames
    const streamTypes = normalizeStreamTypes(m.streamType)
    const season = m.ytSeason || '1'
    // Series subject = the source's PRIMARY topic/game (the tag-field
    // selection), not games[0] — on a multi-game source those can differ
    // and the episode count would key to the wrong series.
    const game = resolvePrimaryGame(m) || games?.[0] || m.ytGameTitle?.trim() || ''

    // Compute next episode using detectEpisodeNumber. Exclude the source
    // folder itself from the pool when needed — detectEpisodeNumber
    // already only counts strictly-before by date, so as long as the
    // new date is on/after the source's date this works correctly.
    const allFolders = folders ?? []
    // Automatic numbering is a setting (Streams, "Number episodes
    // automatically"); off, the new episode's field starts empty and the
    // user types the number.
    const autoNumber = config.checkEpisodeIteration !== false
    const ytEpisode = game && autoNumber ? String(detectEpisodeNumber(allFolders, game, season, date)) : ''

    const meta: StreamMeta = {
      date,
      streamType: streamTypes,
      games: games ?? [],
      comments: '',  // notes start fresh per episode
      createdAt: Date.now(),
      ytSeason: season,
      ytEpisode,
      // New Episode mode is always a series — set explicitly so the
      // sidebar Series checkbox shows as on from the first render
      // (rather than depending on the legacy-undefined fallback path).
      isSeries: true,
    }
    // Only attach optional fields when the source actually has them, so
    // we don't write a bunch of '' / undefined keys for nothing.
    // Carry the primary selection forward: without it, a multi-game
    // episode inherits the full games list but its primary silently
    // falls back to games[0], which may not be the series subject.
    if (game && (games ?? []).includes(game)) meta.primaryGame = game
    if (m.ytGameTitle) meta.ytGameTitle = m.ytGameTitle
    if (m.ytTags?.length) {
      meta.ytTags = m.ytTags
      if (m.ytTagsTemplateId) meta.ytTagsTemplateId = m.ytTagsTemplateId
    } else if (defaultYtTags && defaultYtTags.length) {
      meta.ytTags = [...defaultYtTags]
      meta.ytTagsTemplateId = config.defaultYouTubeTagsTemplateId
    }
    // Inherit the title-template BINDINGS and fill the fields from them
    // (streams todo #14: carrying only the id left the dropdown selected
    // over an empty field). Same semantics as a manual pick: the field
    // stores the RAW template body; merge fields render downstream, so
    // {episode}/{date} resolve against the NEW episode, not the source's.
    if (m.ytTitleTemplateId) {
      meta.ytTitleTemplateId = m.ytTitleTemplateId
      const tpl = ytTitleTemplates.find(t => t.id === m.ytTitleTemplateId)
      if (tpl) meta.ytTitle = tpl.template
    }
    if (m.twitchTitleTemplateId) {
      meta.twitchTitleTemplateId = m.twitchTitleTemplateId
      // Twitch titles bind from the same shared Titles store.
      const tpl = ytTitleTemplates.find(t => t.id === m.twitchTitleTemplateId)
      if (tpl) meta.twitchTitle = tpl.template
    }
    if (m.twitchTags?.length) {
      meta.twitchTags = m.twitchTags
      if (m.twitchTagsTemplateId) meta.twitchTagsTemplateId = m.twitchTagsTemplateId
    } else if (defaultTwitchTags && defaultTwitchTags.length) {
      meta.twitchTags = [...defaultTwitchTags]
      meta.twitchTagsTemplateId = config.defaultTwitchTagsTemplateId
    }
    if (m.syncTitle !== undefined) meta.syncTitle = m.syncTitle
    if (m.syncGame !== undefined) meta.syncGame = m.syncGame
    if (m.smThumbnail !== undefined) meta.smThumbnail = m.smThumbnail
    if (m.smThumbnailTemplate) meta.smThumbnailTemplate = m.smThumbnailTemplate
    // Inherit categoryId from the source episode when set; fall back
    // to the global default so new episodes follow the same "always
    // have a category" guarantee as fresh streams.
    if (m.ytCategoryId) meta.ytCategoryId = m.ytCategoryId
    else if (defaultYtCategoryId) meta.ytCategoryId = defaultYtCategoryId
    return meta
  }

  const create = async () => {
    if (!date || busy) return
    setBusy(true)
    setError(null)
    try {
      // Only the PRIMARY thumbnail (the stream item's selected one) carries
      // to the new episode — copying every variant piled unused alternates
      // through a whole season. Resolved here (main doesn't know the
      // preferred-thumbnail selection) and passed by basename.
      const sourceThumb = source ? resolveStreamThumb(source) : null
      const newFolderPath = await window.api.createStreamFolder(
        streamsDir,
        date,
        buildInheritedMeta(),
        source?.folderPath,
        streamMode,
        sourceThumb ? (sourceThumb.split(/[\\/]/).pop() ?? undefined) : undefined,
      )
      await onCreated(newFolderPath, date)
    } catch (err: any) {
      setBusy(false)
      setError(err?.message ?? String(err))
    }
  }

  return (
    <Modal
      isOpen
      onClose={() => { if (!busy) onClose() }}
      title={isNewEpisode ? 'New episode' : 'New stream'}
      width="sm"
      footer={
        <>
          <Button variant="ghost" size="sm" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button variant="primary" size="sm" loading={busy} disabled={!date || sameDayBlocked} onClick={create}>
            Create
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {isNewEpisode && source ? (
          <p className="text-xs text-gray-400">
            Creating a new episode based on <span className="font-mono text-gray-300">{source.date}</span>
            {source.meta?.ytTitle?.trim() && <> — <span className="text-gray-300">{renderStreamTitle(source, folders ?? [source])}</span></>}.
            Games, season, tags, and thumbnail files will be carried over.
          </p>
        ) : (
          <p className="text-xs text-gray-400">
            Pick the stream's date. You'll fill in the title, games, and any other details from the sidebar once it's open.
          </p>
        )}
        {/* No label — the modal title + helper copy already say "pick
            the date", and the combined picker is self-evident. */}
        <DatePicker
          inline
          value={date}
          onChange={setDate}
          disabled={busy}
          markedDates={dateMarks}
        />
        {dateExists && (
          <p className="text-xs text-amber-400 flex items-start gap-1.5">
            <AlertTriangle size={11} className="shrink-0 mt-0.5" />
            {/* One text child after the icon: separate text nodes and the
                folder-name span would each become a flex item. */}
            <span>
              {sameDayBlocked
                ? <>A stream already exists for {date}. A dump folder holds one stream per date: open that one instead, or pick a different date.</>
                : <>A stream already exists for {date}. Check that it is not the one you meant; this one will be created alongside it as <span className="font-mono text-amber-300 whitespace-nowrap">{sameDayFolderName}</span>.</>}
            </span>
          </p>
        )}
        {error && (
          <div className="flex items-start gap-1.5 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300 leading-relaxed">
            <AlertTriangle size={12} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </div>
    </Modal>
  )
}
