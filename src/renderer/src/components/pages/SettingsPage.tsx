import React, { useEffect, useRef, useState, useCallback } from 'react'
import { FolderOpen, Save, AlertTriangle, Trash2, AlertCircle, Bot, FolderTree, User, HardDrive, Radio, Film, Zap, Palette, MonitorCog, Shuffle, FlaskConical, ArrowRight, ScrollText } from 'lucide-react'
import { Youtube, Twitch, Claude } from '../ui/BrandIcons'
import { useStore } from '../../hooks/useStore'
import { useIsDevBuild } from '../../hooks/useIsDevBuild'
import { THEMES, COMING_THEME_NAMES, applyTheme, resolveThemeId, isBuiltInTheme, useCustomThemes } from '../../themes'
import { setThemeEditorOpen, useThemeEditorOpen } from '../../themes/editor'
import { importTheme, exportCustomTheme, deleteCustomTheme, useUnreadableThemeFiles, useNewerThemeFiles } from '../../themes/custom'
import { formatBytes } from '../../lib/formatBytes'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { Button } from '../ui/Button'
import { Card, CardHeader } from '../ui/Card'
import { Switch } from '../ui/Switch'
import { Input, NumberInput, Select, TimeInput } from '../ui/Input'
import { SegmentedRadio } from '../ui/SegmentedRadio'
import { ValueBar } from '../ui/ValueBar'
import { PathField } from '../ui/PathField'
import { Modal } from '../ui/Modal'
import { RecycleBinNote } from '../ui/RecycleBinNote'
import { Tooltip } from '../ui/Tooltip'
import { shownPath } from '../../lib/displayPath'
import { TruncatedText } from '../ui/TruncatedText'
import { DumpConvertModal } from '../DumpRetirement'
import type { ConversionPreset, Page } from '../../types'
import { isClipExportCompatible } from '../../lib/clipExport'
import { DEFAULT_TRACK_NAME_SLOTS } from '../../lib/trackNames'
import { resetOneTimeNotices } from '../../lib/oneTimeNotices'
import { apiServiceNames } from '../../../../shared/apiLogRecord'

function DirInput({
  label,
  value,
  onChange,
  hint,
}: {
  label: React.ReactNode
  value: string
  onChange: (v: string) => void
  hint?: string
}) {
  const pick = async () => {
    const dir = await window.api.openDirectoryDialog()
    if (dir) onChange(dir)
  }

  return (
    <PathField label={label} hint={hint} value={value} onChange={onChange} onBrowse={() => { void pick() }} placeholder="Select a folder…" />
  )
}

/**
 * ForceQuotaToggle — dev-only switch surfaced inside the Settings
 * form. Stages into `local` like every other setting; the parent's
 * save handler persists the field AND fires the IPC so the main-side
 * `ytQuotaState.forcedExceeded` matches the just-saved config. On app
 * startup the same flag is re-applied from the persisted config.
 */
function ForceQuotaToggle({
  checked, onChange, labelSuffix,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  labelSuffix?: React.ReactNode
}) {
  return (
    <Switch
      checked={checked}
      onChange={onChange}
      label={<div><div className="text-sm font-medium text-primary">Force YouTube quota-exceeded {labelSuffix}</div><div className="text-xs text-secondary">Pretends the YouTube Data API returned a quota 403 for every call. All push/pull, auto-refresh, and relay broadcast lifecycle operations will fail with the same banner + gating as a real outage — useful for exercising the offline-cache fallbacks. Applied on Save; persists across restarts until you toggle it back off.</div></div>}
    />
  )
}

// TODO (cloud sync): if users report perf issues with the parallel
// dehydrate/hydrate workers, expose two settings here:
//   1. Max concurrent files (currently hardcoded at DEHYDRATE_CONCURRENCY /
//      HYDRATE_CONCURRENCY = 4 in src/main/services/cfapi.ts). HDD users may
//      benefit from 1; users on fast NAS could try 6–8.
//   2. Cloud service provider selector (Synology Drive / OneDrive / Dropbox /
//      iCloud / Generic). Lets us tune per-provider quirks — e.g. Synology's
//      0x80070187 sensitivity, OneDrive's API rate limit, attribute-flag
//      heuristics — instead of a one-size-fits-all CFAPI path. Remove this
//      note if we either ship the settings or decide they're not warranted.
/** What the theme switch calls the user's own theme, whichever it is. */
const CUSTOM_CHOICE = 'custom-theme'
/** Where the theme of the user's own that was chosen last is kept, so
 *  that Custom goes back to it. */
const LAST_CUSTOM_THEME_KEY = 'sm.theme.lastCustom'

interface SettingsPageProps {
  /** Called after a save in which the streams root changed AND the new
   *  directory has no _meta.json. The app interprets this as "the user is
   *  pointing at an uninitialized folder" and re-opens the onboarding flow. */
  onOpenOnboarding?: () => void
  /** Reports the page's dirty state to App so the global setPage wrapper
   *  can intercept nav-away clicks. Fires on every isDirty transition. */
  onDirtyChange?: (dirty: boolean) => void
  /** Set by App's setPage wrapper when the user tries to navigate while
   *  there are unsaved changes — the modal below prompts Save / Discard /
   *  Cancel and resolves via onConfirmNav / onCancelNav. */
  pendingNav?: Page | null
  /** Called when the user picks Save or Discard in the prompt. App is
   *  expected to perform the actual page change (bypassing the wrapper). */
  onConfirmNav?: (target: Page) => void
  /** Called when the user picks Cancel. App should clear pendingNav so the
   *  modal closes and the user stays on Settings. */
  onCancelNav?: () => void
  /** Navigate to another page (App's guarded setPage). Used by the
   *  "Manage integrations" link in the Profile section. */
  onNavigate?: (target: Page) => void
}

/** Section metadata for the jump-nav. `keys` are the config keys a
 *  section owns — used to show an "unsaved changes" dot on its nav chip.
 *  `dev` sections only appear in dev builds. */
interface SettingsSectionMeta {
  id: string
  label: string
  icon: React.ReactNode
  keys: (keyof import('../../types').AppConfig)[]
  dev?: boolean
}

const SETTINGS_SECTIONS: SettingsSectionMeta[] = [
  // Each folder setting lives in the section that uses it (the streams
  // root under Streams, the watch folder under Auto-rules); the old
  // Directories section is gone. Cache sits low, just above System: it is
  // maintenance, not something to set up. (2026-09-29)
  { id: 'profile', label: 'Profile', icon: <User size={14} />, keys: ['streamerName'] },
  // Appearance comes second: the theme is one of the first things to look for. (2026-12-12)
  { id: 'appearance', label: 'Appearance', icon: <Palette size={14} />, keys: ['theme', 'disableAnimations', 'calendarFirstDayOfWeek', 'uiZoomPercent'] },
  { id: 'streams', label: 'Streams', icon: <Radio size={14} />, keys: ['streamsDir', 'archivePresetId', 'checkEpisodeIteration', 'defaultBroadcastTime', 'defaultYouTubeCategoryId', 'twitchSkipCategoryRenamePrompt'] },
  { id: 'player', label: 'Video Player', icon: <Film size={14} />, keys: ['clipPresetId', 'defaultBleepVolume', 'skipClipMergeWarning', 'defaultAudioTrackNames'] },
  { id: 'converter', label: 'Converter', icon: <Zap size={14} />, keys: ['maxConcurrentConversions', 'autoDeletePartialOnCancel'] },
  { id: 'autorules', label: 'Auto-rules', icon: <Shuffle size={14} />, keys: ['autoStartWatcher', 'defaultWatchDir'] },
  // Only rendered (nav chip + section body) when a Claude API key is
  // connected via Integrations — see the `sections` filter.
  { id: 'ai', label: 'AI Suggestions', icon: <Bot size={14} />, keys: ['aiPreventRepeatSuggestions'] },
  { id: 'cache', label: 'Cache', icon: <HardDrive size={14} />, keys: ['audioCacheLimit'] },
  { id: 'system', label: 'System', icon: <MonitorCog size={14} />, keys: ['checkForUpdates', 'startWithWindows', 'startMinimized', 'startMinimizedOnlyAtStartup'] },
  { id: 'devtools', label: 'Dev Tools', icon: <FlaskConical size={14} />, keys: ['slowAnimations', 'devForceYouTubeQuotaExceeded'], dev: true },
]

/** A settings section with an icon'd header. Registers its DOM node by
 *  id so the jump-nav can scroll to it + track which one is in view. */
/** One settings section: a card, built like the cards of the Integrations
 *  page, with the section's icon and name in its header. */
function Section({
  id, icon, title, dev = false, registerRef, children,
}: {
  id: string
  icon: React.ReactNode
  title: string
  /** Dev Tools: the header is drawn in the Dev Tools yellow. */
  dev?: boolean
  registerRef: (id: string, el: HTMLElement | null) => void
  children: React.ReactNode
}) {
  return (
    <section
      id={`settings-${id}`}
      ref={el => registerRef(id, el)}
      className="scroll-mt-4"
    >
      <Card>
        <CardHeader className="flex items-center gap-2">
          <span className={`shrink-0 ${dev ? 'text-caution-600' : 'text-accent-400'}`}>{icon}</span>
          <h2 className={`text-xs font-medium ${dev ? 'text-caution-600' : 'text-secondary'}`}>{title}</h2>
        </CardHeader>
        <div className="px-4 py-4 flex flex-col gap-4">
          {children}
        </div>
      </Card>
    </section>
  )
}

export function SettingsPage({ onOpenOnboarding, onDirtyChange, onNavigate, pendingNav, onConfirmNav, onCancelNav }: SettingsPageProps = {}) {
  const { config, updateConfig, loading } = useStore()
  const [local, setLocal] = useState(config)
  // Snapshot the streamsDir as it was when the page mounted (or after the
  // last save). Compared to local.streamsDir on save so we only fire the
  // post-change checks when the user actually changed it.
  const lastSavedStreamsDirRef = useRef(config.streamsDir)
  useEffect(() => { lastSavedStreamsDirRef.current = config.streamsDir }, [config.streamsDir])
  const [saved, setSaved] = useState(false)
  const [allPresets, setAllPresets] = useState<ConversionPreset[]>([])
  const [cacheSize, setCacheSize] = useState<number>(0)
  const [clearingCache, setClearingCache] = useState(false)
  const [ytStatus, setYtStatus] = useState<{ connected: boolean; valid: boolean; reason?: 'auth' | 'network' } | null>(null)
  const [twStatus, setTwStatus] = useState<{ connected: boolean } | null>(null)
  // OS-level connectivity — the status chips below show "Offline"
  // instead of pretending a service is reachable with no internet.
  const online = useOnlineStatus()
  // Convert dump → folder-per-stream modal state
  const [convertModalOpen, setConvertModalOpen] = useState(false)

  // Config the draft was last synced against — the baseline that tells a
  // user-staged edit (draft differs from BASE) apart from a config change
  // that landed underneath the page (config differs from base, draft
  // doesn't). Comparing the draft against the NEW config can't make that
  // distinction.
  const draftBaseRef = useRef(config)
  // Adopt config changes into the draft WITHOUT discarding unsaved edits:
  // clean keys track the incoming values, user-edited keys keep their staged
  // values. The old `setLocal(config)` reset silently wiped the whole draft
  // whenever ANY config write landed while the page sat open (post-stream
  // Twitch modal, startup-page star, tray toggles, relay bookkeeping).
  useEffect(() => {
    if (loading) return
    // Capture the base BEFORE updating the ref: setLocal's functional
    // updater runs during the NEXT render, not synchronously, so reading
    // draftBaseRef inside it would see the already-advanced baseline — every
    // out-of-band config change would then read as a "user edit" and be
    // kept stale (which made the convert-dump-folder flow's streamMode
    // write stick in the draft and re-revert on the next Save).
    const base = draftBaseRef.current
    draftBaseRef.current = config
    setLocal(prev => {
      const merged = { ...config }
      for (const key of Object.keys(prev) as (keyof typeof config)[]) {
        const userEdited = JSON.stringify(prev[key]) !== JSON.stringify(base[key])
        if (userEdited) (merged as Record<string, unknown>)[key as string] = prev[key]
      }
      return merged
    })
  }, [loading, config])

  useEffect(() => {
    Promise.all([window.api.getBuiltinPresets(), window.api.getImportedPresets()])
      .then(([builtin, imported]) => setAllPresets([...builtin, ...imported]))
  }, [])

  const [cacheDir, setCacheDir] = useState<string>('')
  const [logsDir, setLogsDir] = useState<string>('')
  // The copy of ffmpeg and ffprobe the Windows portable build keeps in its
  // data folder (STR-58). Null in a build that keeps none: nothing is shown.
  const [helperCopy, setHelperCopy] = useState<{ dir: string; size: number; error?: string } | null>(null)
  useEffect(() => {
    window.api.getAudioCacheSize().then(setCacheSize)
    window.api.getCacheDir().then(setCacheDir).catch(() => {})
    window.api.getLogsDir().then(setLogsDir).catch(() => {})
    window.api.getHelperCopy().then(setHelperCopy).catch(() => {})
  }, [])

  useEffect(() => {
    window.api.youtubeGetStatus().then(async (s: { connected: boolean }) => {
      if (!s.connected) { setYtStatus({ connected: false, valid: false }); return }
      const v = await window.api.youtubeValidateToken().catch(() => ({ valid: false, reason: 'network' as const }))
      setYtStatus({ connected: true, valid: v.valid, reason: v.valid ? undefined : ((v as { reason?: 'auth' | 'network' }).reason ?? 'auth') })
      // Categories list — only fetchable when YT is connected. Used to
      // populate the "Default YouTube category" dropdown in the
      // Streams section. Failure is non-fatal — dropdown just stays
      // empty + disabled with a hint.
      window.api.youtubeGetCategories()
        .then(setYtCategories)
        .catch(() => {})
    }).catch(() => {})
    window.api.twitchGetStatus?.().then((s: { connected: boolean }) => {
      setTwStatus({ connected: s.connected })
    }).catch(() => {})
  }, [])
  // Re-verify the YouTube token when connectivity returns — a check
  // that failed offline reads 'network' and would stick until remount.
  const onlineWasRef = useRef(online)
  useEffect(() => {
    const was = onlineWasRef.current
    onlineWasRef.current = online
    if (was || !online) return
    window.api.youtubeGetStatus().then(async (s: { connected: boolean }) => {
      if (!s.connected) return
      const v = await window.api.youtubeValidateToken().catch(() => ({ valid: false, reason: 'network' as const }))
      setYtStatus({ connected: true, valid: v.valid, reason: v.valid ? undefined : ((v as { reason?: 'auth' | 'network' }).reason ?? 'auth') })
    }).catch(() => {})
  }, [online])

  const [ytCategories, setYtCategories] = useState<{ id: string; title: string; assignable: boolean }[]>([])

  // Clearing can take a few seconds on a full cache (the button shows a
  // spinner meanwhile) and can leave files behind when another process
  // holds one open; main reports those and the size actually left on
  // disk, and the row says so instead of claiming an empty cache.
  const [cacheError, setCacheError] = useState<string | null>(null)
  const clearCache = async () => {
    setClearingCache(true)
    setCacheError(null)
    try {
      const { failed, remaining } = await window.api.clearAudioCache()
      setCacheSize(remaining)
      if (failed.length > 0) {
        const n = failed.length
        setCacheError(`${n} cached file${n === 1 ? '' : 's'} could not be removed and ${n === 1 ? 'is' : 'are'} still on disk. ${n === 1 ? 'It' : 'They'} may be in use by the player or another program; close it and clear again. First: ${failed[0]}`)
      }
    } catch (err) {
      setCacheError(`Clearing the cache failed: ${err instanceof Error ? err.message : String(err)}`)
      window.api.getAudioCacheSize().then(setCacheSize).catch(() => {})
    } finally {
      setClearingCache(false)
    }
  }

  const isDirty = JSON.stringify(local) !== JSON.stringify(config)

  // Theme preview (APP-14): the window follows the draft's theme, so a choice
  // shows before it is saved. The cleanup puts the stored theme back; it is
  // what ends the preview when the page is left with the draft discarded,
  // because the page unmounts before a reset draft could run the effect.
  const storedThemeRef = useRef(config.theme)
  storedThemeRef.current = config.theme
  // The user's own themes are files that are read after the app starts and
  // change with a save, an import or a delete; the preview follows them.
  const customThemes = useCustomThemes()
  const unreadableThemes = useUnreadableThemeFiles()
  const newerThemes = useNewerThemeFiles()
  useEffect(() => {
    applyTheme(local.theme)
    return () => applyTheme(storedThemeRef.current)
  }, [local.theme, customThemes])

  // Themes of the user's own (APP-14). Custom in the picker stands for one
  // of them, the list under the picker says which, and that list also is
  // what Delete and Export act on.
  const themeEditorOpen = useThemeEditorOpen()
  const chosenThemeId = resolveThemeId(local.theme)
  const onCustomTheme = !isBuiltInTheme(chosenThemeId)
  const [lastCustomTheme, setLastCustomTheme] = useState(() => { try { return localStorage.getItem(LAST_CUSTOM_THEME_KEY) ?? '' } catch { return '' } })
  // While a built-in theme is chosen the list shows the one Custom would
  // go to: the one chosen last, or the first.
  const listedCustomTheme = onCustomTheme ? chosenThemeId : customThemes.some(th => th.id === lastCustomTheme) ? lastCustomTheme : customThemes[0]?.id ?? ''
  useEffect(() => {
    if (!onCustomTheme) return
    setLastCustomTheme(chosenThemeId)
    try { localStorage.setItem(LAST_CUSTOM_THEME_KEY, chosenThemeId) } catch { /* Custom then goes to the first theme */ }
  }, [onCustomTheme, chosenThemeId])
  // A choice is a preview until Save. With the theme editor open it is
  // kept at once, because the editor works on the app's theme: a preview
  // would show one theme while the editor changed another.
  const chooseTheme = (id: string): void => {
    set('theme', id)
    if (themeEditorOpen) void updateConfig({ theme: id })
  }
  const openThemeEditor = (): void => {
    if (resolveThemeId(local.theme) !== resolveThemeId(config.theme)) void updateConfig({ theme: local.theme })
    setThemeEditorOpen(true)
  }
  // What an import, an export or a delete has to say: a failure, or where
  // an exported file went.
  const [themeNote, setThemeNote] = useState<{ failed: boolean; text: string } | null>(null)
  const [themeToDelete, setThemeToDelete] = useState<string | null>(null)
  const importATheme = async (): Promise<void> => {
    setThemeNote(null)
    const result = await importTheme()
    if ('canceled' in result) return
    if (result.ok) chooseTheme(result.id)
    else setThemeNote({ failed: true, text: result.error })
  }
  const exportTheTheme = async (): Promise<void> => {
    setThemeNote(null)
    const result = await exportCustomTheme(chosenThemeId)
    if ('canceled' in result) return
    setThemeNote(result.ok ? { failed: false, text: `Exported to ${shownPath(result.path)}` } : { failed: true, text: `The theme could not be exported: ${result.error}` })
  }
  const deleteTheTheme = async (id: string): Promise<void> => {
    setThemeNote(null)
    const next = themeAfterDelete(id)
    const wasStored = resolveThemeId(config.theme) === id
    const result = await deleteCustomTheme(id)
    if (!result.ok) { setThemeNote({ failed: true, text: `The theme could not be deleted: ${result.error}` }); return }
    set('theme', next)
    if (wasStored) void updateConfig({ theme: next })
  }
  // The deleted theme is the one on screen, so another takes its place: the
  // stored theme if the deleted one was only a preview, else the default.
  const themeAfterDelete = (id: string): string => (resolveThemeId(config.theme) === id ? THEMES[0].id : resolveThemeId(config.theme))
  const themeNameOf = (id: string): string => [...THEMES, ...customThemes].find(th => th.id === id)?.name ?? ''

  // Bubble the dirty state up so App can intercept nav clicks. Single
  // signal (boolean) — App doesn't need the local diff itself.
  useEffect(() => { onDirtyChange?.(isDirty) }, [isDirty, onDirtyChange])

  // True while the nav-prompt's Save action is mid-flight. Disables the
  // modal buttons so the user can't double-click and trigger two saves.
  const [navSaving, setNavSaving] = useState(false)

  const set = (key: keyof typeof config, value: any) => {
    setLocal(prev => ({ ...prev, [key]: value }))
    setSaved(false)
  }

  // One-time thumbnail-hash backfill (Dev Tools).
  const [backfillState, setBackfillState] = useState<'idle' | 'running' | string>('idle')
  const runThumbnailBackfill = async () => {
    if (!local.streamsDir) { setBackfillState('No streams directory configured.'); return }
    setBackfillState('running')
    try {
      const mode = local.streamMode === 'dump-folder' ? 'dump-folder' : 'folder-per-stream'
      const r = await window.api.backfillThumbnailHashes(local.streamsDir, mode)
      setBackfillState(`Stamped ${r.updated} stream${r.updated === 1 ? '' : 's'}` +
        (r.skippedNoThumb > 0 ? ` · ${r.skippedNoThumb} skipped (no thumbnail)` : '') +
        '. Re-check the out-of-sync panel.')
    } catch (err: any) {
      setBackfillState(`Failed: ${err?.message ?? String(err)}`)
    }
  }

  // ── Jump-nav ───────────────────────────────────────────────────────────
  // Dev Tools show on the dev server and in a packaged _DEV build alike (APP-55).
  const isDev = useIsDevBuild()
  const [resetOnboardingError, setResetOnboardingError] = useState<string | null>(null)
  // What the last press of "Reset one-time notices" came to: the button
  // changes nothing on this page, so without a line it looked dead.
  const [resetNoticesState, setResetNoticesState] = useState<'done' | { error: string } | null>(null)
  const aiConnected = !!(config.claudeApiKey ?? '').trim()
  const sections = SETTINGS_SECTIONS.filter(s => (!s.dev || isDev) && (s.id !== 'ai' || aiConnected))
  const scrollRef = useRef<HTMLDivElement>(null)
  const sectionEls = useRef<Map<string, HTMLElement>>(new Map())
  const [activeSection, setActiveSection] = useState<string>(sections[0]?.id ?? '')
  const registerSection = useCallback((id: string, el: HTMLElement | null) => {
    if (el) sectionEls.current.set(id, el)
    else sectionEls.current.delete(id)
  }, [])

  // Active-section tracking: the section whose top is at/above a trigger
  // line near the container top is "active". Runs on scroll of the inner
  // container (not the window). The bottom-of-scroll case forces the last
  // section so a short final section still highlights.
  const computeActive = useCallback(() => {
    const sc = scrollRef.current
    if (!sc) return
    if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 4) {
      setActiveSection(sections[sections.length - 1]?.id ?? '')
      return
    }
    const line = sc.getBoundingClientRect().top + 72
    let current = sections[0]?.id ?? ''
    for (const s of sections) {
      const el = sectionEls.current.get(s.id)
      if (el && el.getBoundingClientRect().top <= line) current = s.id
    }
    setActiveSection(current)
  }, [sections])

  useEffect(() => {
    const sc = scrollRef.current
    if (!sc) return
    computeActive()
    sc.addEventListener('scroll', computeActive, { passive: true })
    return () => sc.removeEventListener('scroll', computeActive)
  }, [computeActive])

  const jumpTo = (id: string) => {
    sectionEls.current.get(id)?.scrollIntoView({ behavior: local.disableAnimations ? 'auto' : 'smooth', block: 'start' })
  }

  // The strip of tabs scrolls sideways in a narrow window, and the active
  // tab changes as the page scrolls: the strip follows, so the active tab is
  // always whole in view. The room kept at either end is the strip's own
  // padding, so the first and the last tab come to rest where they start.
  const navRef = useRef<HTMLElement>(null)
  const smoothTabs = !local.disableAnimations
  const showActiveTab = useCallback(() => {
    const nav = navRef.current
    const tab = nav?.querySelector<HTMLElement>('[aria-current="true"]')
    if (!nav || !tab) return
    const strip = nav.getBoundingClientRect()
    const box = tab.getBoundingClientRect()
    const room = 24
    const by = box.left < strip.left + room ? box.left - strip.left - room
      : box.right > strip.right - room ? box.right - strip.right + room
      : 0
    if (Math.abs(by) >= 1) nav.scrollBy({ left: by, behavior: smoothTabs ? 'smooth' : 'auto' })
  }, [smoothTabs])
  useEffect(() => { showActiveTab() }, [activeSection, showActiveTab])
  useEffect(() => {
    const nav = navRef.current
    if (!nav) return
    const watch = new ResizeObserver(() => showActiveTab())
    watch.observe(nav)
    return () => watch.disconnect()
  }, [showActiveTab])

  // Per-key dirty check — a key is dirty when its staged value differs
  // from what's saved. Drives both the per-field label dots and the
  // section nav-chip dots. Blue matches the "local edit" mismatch dot
  // color used in the streams detail sidebar.
  const keyDirty = (key: keyof typeof config) =>
    JSON.stringify(local[key]) !== JSON.stringify(config[key])
  const sectionDirty = (keys: (keyof typeof config)[]) => keys.some(keyDirty)
  // The dot says what it means on hover (APP-28); the nav chips' dots
  // carry the same line.
  const DIRTY_TIP = 'Changed, not saved yet. Save applies it.'
  const dirtyDot = (key: keyof typeof config) =>
    keyDirty(key)
      ? (
        <Tooltip content={DIRTY_TIP} side="top" triggerClassName="inline-flex align-middle ml-1.5 shrink-0">
          <span className="inline-block w-1.5 h-1.5 status-dot bg-info-dot" />
        </Tooltip>
      )
      : null

  const save = async () => {
    const prevStreamsDir = lastSavedStreamsDirRef.current
    const newStreamsDir = local.streamsDir
    // Write ONLY the keys the user actually edited — the same per-key dirty
    // check that drives the blue dots. Writing the whole ~60-key draft used
    // to make any out-of-band config write (tray toggles, the convert-dump-
    // folder flow, RulesPage autostart, relay bookkeeping) revert on the
    // next Save, because the draft was cloned before that write happened.
    const changed: Partial<typeof config> = {}
    for (const key of Object.keys(local) as (keyof typeof config)[]) {
      if (keyDirty(key)) (changed as Record<string, unknown>)[key as string] = local[key]
    }
    if (Object.keys(changed).length > 0) await updateConfig(changed)
    // Side effects only when their inputs changed: re-running these with
    // clean draft values would stamp stale state over changes made from the
    // tray (OS login item) while the page sat open.
    if ('startWithWindows' in changed) {
      await window.api.setStartupSettings(!!local.startWithWindows)
    }
    // Dev-only: apply the just-persisted force-quota flag to the live
    // runtime in ytQuotaState. The toggle isn't visible in production
    // builds, so this only ever fires from dev.
    if ('devForceYouTubeQuotaExceeded' in changed) {
      await window.api.youtubeSetForcedQuotaExceeded(!!local.devForceYouTubeQuotaExceeded).catch(() => {})
    }
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)

    // If the streams root just changed AND the new location has no
    // _meta.json (uninitialized or a wrong-folder mistake), re-run the
    // onboarding flow so the user reconfigures stream-mode + scaffolds the
    // initial state instead of working against a blank dir. .catch(true)
    // is conservative: on probe error, leave the user alone.
    if (newStreamsDir !== prevStreamsDir) {
      const hasMeta = newStreamsDir
        ? await window.api.fileExists(`${newStreamsDir}/_meta.json`).catch(() => true)
        : false
      if (!hasMeta) onOpenOnboarding?.()
    }
  }

  if (loading) {
    return <div className="flex items-center justify-center h-full text-secondary text-sm">Loading…</div>
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex items-center justify-between px-6 py-4 border-b border-line-soft shrink-0">
        <div>
          <h1 className="text-lg font-semibold">Settings</h1>
          <p className="text-xs text-secondary mt-0.5">Configure default paths and preferences</p>
        </div>
        <Button
          variant={saved ? 'success' : 'primary'}
          size="sm"
          icon={<Save size={14} />}
          onClick={save}
          disabled={!isDirty && !saved}
          className={isDirty ? 'save-attention' : ''}
        >
          {saved ? 'Saved!' : 'Save'}
        </Button>
      </div>

      {/* Jump-nav — always visible below the header. Clicking a chip
          scrolls the content to that section; the active chip tracks the
          section in view; a dot marks sections with unsaved changes. */}
      <nav ref={navRef} className="shrink-0 border-b border-line-soft overflow-x-auto">
        {/* `w-max mx-auto` centers the chips when they fit and falls back
            to left-anchored + horizontal scroll when they don't (narrow
            window), so the first chip is always reachable. */}
        <div className="flex items-center gap-1 w-max mx-auto px-6 py-2">
          {sections.map(s => {
            const active = activeSection === s.id
            const dirty = sectionDirty(s.keys)
            return (
              // The chip's corner dot is too small to hover, so the chip
              // itself explains it, only while the section has unsaved
              // changes (APP-28).
              <Tooltip key={s.id} content="Unsaved changes in this section. Save applies them." side="bottom" open={dirty ? undefined : false}>
                <button
                  type="button"
                  onClick={() => jumpTo(s.id)}
                  aria-current={active ? 'true' : undefined}
                  className={`relative flex items-center gap-1.5 px-2.5 py-1 btn-shape text-xs whitespace-nowrap transition-colors ${
                    active ? 'bg-accent-600/25 text-accent-200' : 'text-secondary hover:text-primary hover-layer'
                  }`}
                >
                  <span className={active ? 'text-accent-300' : (s.dev ? 'text-caution-600' : 'text-muted')}>{s.icon}</span>
                  {s.label}
                  {dirty && <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 status-dot bg-info-dot" />}
                </button>
              </Tooltip>
            )
          })}
        </div>
      </nav>

      <div ref={scrollRef} className="flex-1 overflow-y-auto pr-2">
      <div className="p-6 flex flex-col gap-6 max-w-2xl mx-auto">
        {/* Profile */}
        <Section id="profile" icon={<User size={14} />} title="Profile" registerRef={registerSection}>
          <Input
            label="Streamer Name"
            labelSuffix={dirtyDot('streamerName')}
            value={local.streamerName}
            onChange={e => set('streamerName', e.target.value)}
            placeholder="Your channel name"
            hint="Used to pre-fill your name in stream metadata and integrations"
          />
          {(ytStatus || twStatus || local.claudeApiKey !== undefined) && (
            <div className="flex items-center gap-4 flex-wrap">
              {ytStatus && (
                <span className={`flex items-center gap-1.5 text-xs ${
                  !online ? 'text-caution-400' :
                  ytStatus.connected && ytStatus.valid ? 'text-success-400' :
                  ytStatus.connected && !ytStatus.valid ? 'text-caution-400' :
                  'text-secondary'
                }`}>
                  {online && ytStatus.connected && !ytStatus.valid && ytStatus.reason !== 'network'
                    ? <AlertCircle size={18} />
                    : <Youtube size={18} />
                  }
                  {!online ? 'Offline' :
                   ytStatus.connected && ytStatus.valid ? 'Connected' :
                   ytStatus.connected && ytStatus.reason === 'network' ? 'Can’t reach YouTube' :
                   ytStatus.connected ? 'Token expired' :
                   'Not connected'}
                </span>
              )}
              {twStatus && (
                <span className={`flex items-center gap-1.5 text-xs ${
                  !online ? 'text-caution-400' : twStatus.connected ? 'text-twitch-400' : 'text-secondary'
                }`}>
                  <Twitch size={18} />
                  {!online ? 'Offline' : twStatus.connected ? 'Connected' : 'Not connected'}
                </span>
              )}
              <span className={`flex items-center gap-1.5 text-xs ${
                !online ? 'text-caution-400' : local.claudeApiKey ? 'text-claude-500' : 'text-secondary'
              }`}>
                <Claude size={18} />
                {!online ? 'Offline' : local.claudeApiKey ? 'Connected' : 'Not connected'}
              </span>
              <button
                type="button"
                onClick={() => onNavigate?.('integrations')}
                className="flex items-center gap-1 text-xs text-secondary hover:text-accent-300 transition-colors ml-auto"
              >
                Manage integrations
                <ArrowRight size={12} />
              </button>
            </div>
          )}
        </Section>

        {/* Appearance */}
        <Section id="appearance" icon={<Palette size={14} />} title="Appearance" registerRef={registerSection}>
          <div className="flex flex-col gap-1.5">
            <div>
              <div className="text-sm font-medium text-primary">Theme {dirtyDot('theme')}</div>
              <div className="text-xs text-secondary">The look of the whole app. A choice shows right away as a preview; Save keeps it.</div>
            </div>
            {/* The themes that are planned hold their spot, switched off, so
                the row does not change when one arrives. Custom stands for
                one of the user's own themes, whichever the list under the
                row shows; without such a theme it is switched off. */}
            <SegmentedRadio
              aria-label="Theme"
              size="lg"
              fit
              value={onCustomTheme ? CUSTOM_CHOICE : chosenThemeId}
              onChange={id => chooseTheme(id === CUSTOM_CHOICE ? listedCustomTheme : id)}
              options={[
                ...THEMES.map(theme => ({ value: theme.id, label: theme.name })),
                ...COMING_THEME_NAMES.map(name => ({ value: name, label: name, disabled: true, tooltip: 'Not available yet' })),
                { value: CUSTOM_CHOICE, label: 'Custom', disabled: customThemes.length === 0, tooltip: customThemes.length === 0 ? 'Available once you create or import a custom theme' : undefined },
              ]}
            />
            {/* The user's own themes: which one Custom stands for, with
                Delete and Export for that one, Import for a new one, and the
                way into the theme editor. The list, Delete and Export are
                switched off until Custom is chosen; every control keeps its
                place either way. */}
            <div className="flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <Select
                  aria-label="Custom theme"
                  value={listedCustomTheme}
                  onChange={e => chooseTheme(e.target.value)}
                  options={customThemes.length ? customThemes.map(th => ({ value: th.id, label: th.name })) : [{ value: '', label: 'No custom themes' }]}
                  disabled={!onCustomTheme}
                  className="disabled:opacity-50 disabled:cursor-not-allowed"
                />
              </div>
              <Tooltip content={onCustomTheme ? 'Delete this theme.' : 'Delete a custom theme. Choose Custom first.'} side="top">
                <Button variant="secondary" size="icon-sm" icon={<Trash2 size={13} />} disabled={!onCustomTheme} onClick={() => setThemeToDelete(chosenThemeId)} aria-label="Delete this theme" className="disabled:pointer-events-none" />
              </Tooltip>
              <Tooltip content="Add a theme from a JSON file." side="top">
                <Button variant="secondary" size="sm" onClick={() => { void importATheme() }}>Import</Button>
              </Tooltip>
              <Tooltip content={onCustomTheme ? 'Save a copy of this theme as a JSON file.' : 'Save a copy of a custom theme as a JSON file. Choose Custom first.'} side="top" maxWidth="max-w-[260px]">
                <Button variant="secondary" size="sm" disabled={!onCustomTheme} onClick={() => { void exportTheTheme() }} className="disabled:pointer-events-none">Export</Button>
              </Tooltip>
              <Button variant="primary" size="sm" icon={<Palette size={13} />} onClick={openThemeEditor}>Create/Edit Theme</Button>
            </div>
            {themeNote && <p role={themeNote.failed ? 'alert' : undefined} className={`text-xs break-words ${themeNote.failed ? 'text-danger-400' : 'text-secondary'}`}>{themeNote.text}</p>}
            {unreadableThemes.length > 0 && (
              <p className="text-xs text-caution-400 break-words">
                {unreadableThemes.length === 1 ? 'A file in the themes folder could not be read as a theme and was left out: ' : `${unreadableThemes.length} files in the themes folder could not be read as themes and were left out: `}
                {unreadableThemes.join(', ')}. To add a theme file, use Import.
              </p>
            )}
            {newerThemes.length > 0 && (
              <p className="text-xs text-caution-400 break-words">
                {newerThemes.length === 1 ? 'A theme in the themes folder was made with a newer version of Stream Manager and was left out: ' : `${newerThemes.length} themes in the themes folder were made with a newer version of Stream Manager and were left out: `}
                {newerThemes.join(', ')}. Update the app to use {newerThemes.length === 1 ? 'it' : 'them'}.
              </p>
            )}
          </div>
          {themeToDelete && (
            <Modal
              isOpen
              onClose={() => setThemeToDelete(null)}
              title="Move theme to Recycle Bin?"
              width="sm"
              footer={
                <>
                  <Button variant="ghost" size="sm" onClick={() => setThemeToDelete(null)}>Cancel</Button>
                  <Button variant="primary" size="sm" onClick={() => { const id = themeToDelete; setThemeToDelete(null); void deleteTheTheme(id) }}>Move to Recycle Bin</Button>
                </>
              }
            >
              <p className="text-sm text-label mb-3">
                The theme <span className="text-primary font-medium">{themeNameOf(themeToDelete)}</span> will be moved to the Recycle Bin. The app goes back to {themeNameOf(themeAfterDelete(themeToDelete))}.
              </p>
              <RecycleBinNote total={1} offloaded={0} />
            </Modal>
          )}
          <Switch
            checked={!!local.disableAnimations}
            onChange={v => set('disableAnimations', v)}
            label={<div><div className="text-sm font-medium text-primary">Disable animations {dirtyDot('disableAnimations')}</div><div className="text-xs text-secondary">Turn off motion animations throughout the app. Also applies automatically if your OS has "Reduce motion" enabled.</div></div>}
          />
          <div className="flex flex-col gap-1.5">
            <div>
              <div className="text-sm font-medium text-primary">First day of the week {dirtyDot('calendarFirstDayOfWeek')}</div>
              <div className="text-xs text-secondary">Sets the starting day for every calendar and date picker across the app, including the streams sidebar calendar. The sidebar calendar's own settings stay in sync with this.</div>
            </div>
            <SegmentedRadio
              aria-label="First day of the week"
              size="lg"
              className="w-48"
              value={local.calendarFirstDayOfWeek || 'sunday'}
              onChange={day => set('calendarFirstDayOfWeek', day)}
              options={[{ value: 'sunday', label: 'Sunday' }, { value: 'monday', label: 'Monday' }]}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-label">UI zoom (%) {dirtyDot('uiZoomPercent')}</label>
            <NumberInput
              value={local.uiZoomPercent ?? 100}
              onChange={v => set('uiZoomPercent', v)}
              min={33}
              max={400}
              step={5}
              size="lg"
              className="w-28"
              aria-label="UI zoom percent"
            />
            <p className="text-xs text-secondary">Applies when you save. The Ctrl+= and Ctrl+- shortcuts zoom in steps at any time, and Ctrl+0 resets to 100%.</p>
          </div>
        </Section>

        {/* Streams */}
        <Section id="streams" icon={<Radio size={14} />} title="Streams" registerRef={registerSection}>
          <DirInput
            label={<>Streams Directory {dirtyDot('streamsDir')}</>}
            value={local.streamsDir}
            onChange={v => set('streamsDir', v)}
            hint="Root folder containing your YYYY-MM-DD stream session folders"
          />
          {local.streamMode === 'dump-folder' && local.streamsDir && (
            <div className="flex items-center gap-3 -mt-2 pl-1">
              <Button
                variant="secondary"
                size="sm"
                icon={<FolderTree size={14} />}
                onClick={() => setConvertModalOpen(true)}
              >
                Convert to folder-per-stream
              </Button>
              <span className="text-xs text-caution-200">Dump-folder libraries are being retired: Stream Manager 3.0.0 will need this library converted first.</span>
            </div>
          )}
          {/* The three thumbnail defaults that sat here (use the built-in
              creator by default, default built-in template, default external
              template) were removed 2026-10-05: nothing had read them since
              the streams page was rebuilt, and copying an external template
              file into new streams is no longer something the app does. */}
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-label">Default Archive Preset {dirtyDot('archivePresetId')}</label>
              <Select
                value={local.archivePresetId ?? ''}
                onChange={e => set('archivePresetId', e.target.value)}
              >
                <option value="">— None selected —</option>
                {allPresets.map(p => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </Select>
            {local.archivePresetId && !allPresets.find(p => p.id === local.archivePresetId) && (
              <p className="flex items-center gap-1 text-xs text-caution-500">
                <AlertTriangle size={11} />
                Selected preset not found — it may have been removed or the presets directory hasn't loaded yet.
              </p>
            )}
            <p className="text-xs text-secondary">Converter preset used when archiving stream folders from the Streams page. Compresses MKVs in-place and marks them as archived.</p>
          </div>

          <Switch
            checked={local.checkEpisodeIteration ?? true}
            onChange={v => set('checkEpisodeIteration', v)}
            label={<div><div className="text-sm font-medium text-primary">Number episodes automatically {dirtyDot('checkEpisodeIteration')}</div><div className="text-xs text-secondary">When a stream joins a series, its episode number is filled in as the next one for that topic and season. Turn this off to leave the number empty and enter it yourself; the season still carries over.</div></div>}
          />

          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-label">Default broadcast time {dirtyDot('defaultBroadcastTime')}</label>
            <TimeInput
              size="lg"
              value={local.defaultBroadcastTime || '19:00'}
              onChange={time => set('defaultBroadcastTime', time || '19:00')}
              aria-label="Default broadcast time"
              className="w-fit"
            />
            <p className="text-xs text-secondary">Pre-fills the start time when scheduling a YouTube broadcast — both when creating one from a stream item and when rescheduling. You can still change it per-broadcast.</p>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-label">Default YouTube category {dirtyDot('defaultYouTubeCategoryId')}</label>
              <Select
                value={local.defaultYouTubeCategoryId ?? ''}
                onChange={e => set('defaultYouTubeCategoryId', e.target.value)}
                disabled={!ytStatus?.connected || ytCategories.length === 0}
              >
                <option value="">— None —</option>
                {ytCategories.filter(c => c.assignable).map(c => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </Select>
            <p className="text-xs text-secondary">Pre-fills the YouTube category field on newly-created streams (both "New stream" and "New episode"). YouTube requires a category on every video — picking a default here means the Push to YouTube button won't soft-block on new streams. Existing streams need to have a category picked manually before they can push to YouTube. {!ytStatus?.connected && <span className="text-caution-400">Connect YouTube to populate this list.</span>}</p>
          </div>

          <Switch
            checked={local.twitchSkipCategoryRenamePrompt ?? false}
            onChange={v => set('twitchSkipCategoryRenamePrompt', v)}
            label={<div><div className="text-sm font-medium text-primary">Skip "rename category" prompt after Twitch pushes {dirtyDot('twitchSkipCategoryRenamePrompt')}</div><div className="text-xs text-secondary">Twitch fuzzy-matches the pushed game name through its search → game_id round-trip, so a typed "Black Flag" may come back as "Assassin's Creed IV Black Flag." When this is off and the canonical name differs from what you sent, a modal asks whether to rename your local game tag to match. The modal also has its own "Don't ask again" button that sets this option.</div></div>}
          />
        </Section>

        {/* Video Player */}
        <Section id="player" icon={<Film size={14} />} title="Video Player" registerRef={registerSection}>
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-label">Default Clip Export Preset {dirtyDot('clipPresetId')}</label>
              <Select
                value={local.clipPresetId ?? ''}
                onChange={e => set('clipPresetId', e.target.value)}
              >
                <option value="">— Default (H.264 CRF 18 + AAC 192k) —</option>
                {allPresets.filter(p => isClipExportCompatible(p.ffmpegArgs)).map(p => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </Select>
            {local.clipPresetId && !allPresets.find(p => p.id === local.clipPresetId) && (
              <p className="flex items-center gap-1 text-xs text-caution-500">
                <AlertTriangle size={11} />
                Selected preset not found — it may have been removed.
              </p>
            )}
            {local.clipPresetId && allPresets.find(p => p.id === local.clipPresetId) && !isClipExportCompatible(allPresets.find(p => p.id === local.clipPresetId)!.ffmpegArgs) && (
              <p className="flex items-center gap-1 text-xs text-caution-500">
                <AlertTriangle size={11} />
                Selected preset uses stream copy or is audio-only and can't be used for clip exports. Pick an encoding preset or leave blank.
              </p>
            )}
            <p className="text-xs text-secondary">Converter preset used when exporting clips from the player. Stream-copy and audio-only presets are filtered out — clips always re-encode because of trim/crop/bleep filters.</p>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-label">Default Bleep Volume {dirtyDot('defaultBleepVolume')}</label>
            <div className="w-64">
              <ValueBar label="Volume %" min={0} max={150} step={1} value={Math.round((local.defaultBleepVolume ?? 0.25) * 100)} onChange={v => set('defaultBleepVolume', v / 100)} defaultValue={100} />
            </div>
            <p className="text-xs text-secondary">Starting volume for bleep markers in clip mode. Can be adjusted per-session by dragging the line on a marker.</p>
          </div>

          <Switch
            checked={local.skipClipMergeWarning ?? false}
            onChange={v => set('skipClipMergeWarning', v)}
            label={<div><div className="text-sm font-medium text-primary">Skip multi-track confirmation on entering clip mode {dirtyDot('skipClipMergeWarning')}</div><div className="text-xs text-secondary">Enter clip mode immediately on videos with multiple audio tracks instead of prompting to enable multi-track mode. You can still enable multi-track mode when clip mode is active.</div></div>}
          />

          {/* Default audio track names (PLR-23). Six slots to match OBS's
              track count; blank slots read "Track N". Applied only to
              tracks the recording leaves unnamed (MP4 cannot store names),
              and a per-file rename in the player wins over these. */}
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-label">Default audio track names {dirtyDot('defaultAudioTrackNames')}</label>
            <div className="grid grid-cols-2 gap-2">
              {Array.from({ length: DEFAULT_TRACK_NAME_SLOTS }, (_, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="text-xs text-secondary tabular-nums w-14 shrink-0">Track {i + 1}</span>
                  <Input
                    value={local.defaultAudioTrackNames?.[i] ?? ''}
                    onChange={e => {
                      const next = Array.from({ length: DEFAULT_TRACK_NAME_SLOTS }, (_, j) => local.defaultAudioTrackNames?.[j] ?? '')
                      next[i] = e.target.value
                      // Trim trailing blanks so an untouched tail stays absent.
                      while (next.length > 0 && !next[next.length - 1].trim()) next.pop()
                      set('defaultAudioTrackNames', next)
                    }}
                    placeholder={`Track ${i + 1}`}
                    wrapperClassName="flex-1 min-w-0"
                  />
                </div>
              ))}
            </div>
            <p className="text-xs text-secondary">Used for recordings whose tracks carry no names. MP4 cannot store track names, so OBS's Hybrid MP4 output always arrives unnamed; match this list to the track order in OBS's Audio tab. A name stored in the recording (MKV) wins over these, and any track can be renamed for one file by double-clicking its name in the player.</p>
          </div>
        </Section>

        {/* Converter */}
        <Section id="converter" icon={<Zap size={14} />} title="Converter" registerRef={registerSection}>
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-label">Max simultaneous conversions {dirtyDot('maxConcurrentConversions')}</label>
            {/* NumberInput handles the 1-4 clamp that the old inline
                Math.min/Math.max guard enforced. */}
            <NumberInput
              value={local.maxConcurrentConversions ?? 2}
              onChange={v => set('maxConcurrentConversions', v)}
              min={1}
              max={4}
              step={1}
              disableShiftStep
              size="lg"
              className="w-28"
              aria-label="Max simultaneous conversions"
            />
            <p className="text-xs text-secondary">How many conversions run at once — every start waits for a free slot, including manual starts and clip exports. 2 is usually fastest on a GPU — one encode often leaves the encoder half-idle and a second fills it; higher can hit GPU encoder-session limits, and CPU-only presets don't benefit from running in parallel.</p>
          </div>
          <Switch
            checked={!!local.autoDeletePartialOnCancel}
            onChange={v => set('autoDeletePartialOnCancel', v)}
            label={<div><div className="text-sm font-medium text-primary">Automatically delete partial files on cancel {dirtyDot('autoDeletePartialOnCancel')}</div><div className="text-xs text-secondary">When off, you'll be asked each time a conversion is cancelled.</div></div>}
          />
        </Section>

        {/* Auto-rules */}
        <Section id="autorules" icon={<Shuffle size={14} />} title="Auto-rules" registerRef={registerSection}>
          <DirInput
            label={<>Default Watch Directory {dirtyDot('defaultWatchDir')}</>}
            value={local.defaultWatchDir}
            onChange={v => set('defaultWatchDir', v)}
            hint="Fills in the watch folder when you add a new auto-rule"
          />
          <Switch
            checked={local.autoStartWatcher}
            onChange={v => set('autoStartWatcher', v)}
            label={<div><div className="text-sm font-medium text-primary">Auto-start file watcher on launch {dirtyDot('autoStartWatcher')}</div><div className="text-xs text-secondary">Automatically activate all enabled rules when the app opens.</div></div>}
          />
        </Section>

        {/* AI suggestions — hidden (nav chip included) until an AI service
            is connected through Integrations. */}
        {aiConnected && (
          <Section id="ai" icon={<Bot size={14} />} title="AI Suggestions" registerRef={registerSection}>
            <Switch
              checked={local.aiPreventRepeatSuggestions !== false}
              onChange={v => set('aiPreventRepeatSuggestions', v)}
              label={<div><div className="text-sm font-medium text-primary">Prevent repeat suggestions per stream item {dirtyDot('aiPreventRepeatSuggestions')}</div><div className="text-xs text-secondary">When a suggestion is dismissed with Esc, it’s remembered for that field on that stream item, and future requests tell the AI to avoid suggesting the same thing again.</div></div>}
            />
          </Section>
        )}

        {/* Cache: maintenance, so it sits just above System. The copy says
            what is in it and steers away from clearing it for no reason. */}
        <Section id="cache" icon={<HardDrive size={14} />} title="Cache" registerRef={registerSection}>
          <div className="flex flex-col gap-1.5 text-xs text-secondary leading-relaxed">
            <p>Stream Manager generates and stores files to improve performance and avoid re-running expensive processes:</p>
            <ul className="list-disc list-outside ps-4 marker:text-muted">
              <li>Extracted audio tracks</li>
              <li>Thumbnails</li>
              <li>Waveforms</li>
            </ul>
            <p>After clearing, items repopulate on demand, so the cache will never stay empty.</p>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium text-label">Location</span>
            <div className="flex items-center gap-2 min-w-0">
              <Tooltip content="Open the cache folder in Explorer" triggerClassName="flex min-w-0">
                <button
                  type="button"
                  onClick={() => { if (cacheDir) window.api.openInExplorer(cacheDir) }}
                  className="text-xs font-mono text-secondary hover:text-label transition-colors truncate text-left"
                >
                  {cacheDir ? shownPath(cacheDir) : '…'}
                </button>
              </Tooltip>
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-label">Cache limit {dirtyDot('audioCacheLimit')}</label>
            <div className="flex items-center gap-2">
              {/* NumberInput (app-wide number-field convention): clamps to
                  min and max itself. Its spinner buttons self-document the
                  128 step. The ceiling keeps a typo from reserving a whole
                  drive. */}
              <NumberInput
                value={Math.round((local.audioCacheLimit ?? 1_073_741_824) / (1024 * 1024))}
                onChange={v => set('audioCacheLimit', v * 1024 * 1024)}
                min={512}
                max={32768}
                step={128}
                size="lg"
                className="w-28"
                aria-label="Cache limit in megabytes"
              />
              <span className="text-sm text-secondary">MB</span>
            </div>
            <p className="text-xs text-secondary">Past this size, the least recently used files are removed first.</p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-secondary">Currently using: <span className="font-semibold text-label">{formatBytes(cacheSize)}</span></span>
            <Button
              size="sm"
              icon={<Trash2 size={13} />}
              loading={clearingCache}
              onClick={clearCache}
              disabled={cacheSize === 0}
            >
              {clearingCache ? 'Clearing…' : 'Clear cache'}
            </Button>
          </div>
          {cacheError && (
            <p className="flex items-start gap-1.5 text-xs text-danger-400">
              <AlertTriangle size={12} className="shrink-0 mt-0.5" />
              <span className="break-all">{cacheError}</span>
            </p>
          )}
          {/* Not cache, but the other thing the app keeps on the PC, so it
              is said here: the portable build's copy of its video tools. */}
          {helperCopy && (
            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-label">ffmpeg copy</span>
              <p className="text-xs text-secondary leading-relaxed">
                {helperCopy.error
                  ? 'Stream Manager keeps a copy of ffmpeg and ffprobe in the folder below so that they start quickly.'
                  : `Stream Manager keeps a copy of ffmpeg and ffprobe (${formatBytes(helperCopy.size)}) in the folder below so that they start quickly. It is separate from the cache and is replaced when the app updates.`}
              </p>
              <div className="flex items-center gap-2 min-w-0">
                <Tooltip content="Open the folder in Explorer" triggerClassName="flex min-w-0">
                  <button
                    type="button"
                    onClick={() => window.api.openInExplorer(helperCopy.dir)}
                    className="text-xs font-mono text-secondary hover:text-label transition-colors truncate text-left"
                  >
                    {shownPath(helperCopy.dir)}
                  </button>
                </Tooltip>
              </div>
              {helperCopy.error && (
                <p className="flex items-start gap-1.5 text-xs text-danger-400">
                  <AlertTriangle size={12} className="shrink-0 mt-0.5" />
                  <span className="break-all">The copy could not be used this launch, so ffmpeg runs from the app's temporary folder and may start slowly: {helperCopy.error}</span>
                </p>
              )}
            </div>
          )}
        </Section>

        {/* System */}
        <Section id="system" icon={<MonitorCog size={14} />} title="System" registerRef={registerSection}>
          <Switch
            checked={local.checkForUpdates ?? true}
            onChange={v => set('checkForUpdates', v)}
            label={<div><div className="text-sm font-medium text-primary">Check for app updates {dirtyDot('checkForUpdates')}</div><div className="text-xs text-secondary">On launch and every six hours after, check the GitHub releases page for a newer version of Stream Manager.</div></div>}
          />
          <Switch
            checked={!!local.startWithWindows}
            onChange={v => set('startWithWindows', v)}
            disabled={import.meta.env.DEV}
            label={
              <div>
                <div className="text-sm font-medium text-primary">
                  Start with Windows {dirtyDot('startWithWindows')}
                  {import.meta.env.DEV && <span className="ml-2 text-xs text-caution-600 font-normal">(deployable builds only)</span>}
                </div>
                <div className="text-xs text-secondary">Automatically launch Stream Manager when Windows starts</div>
              </div>
            }
          />
          <Switch
            checked={!!local.startMinimized}
            onChange={v => set('startMinimized', v)}
            disabled={import.meta.env.DEV || !local.startWithWindows}
            label={<div><div className="text-sm font-medium text-primary">Start Minimized {dirtyDot('startMinimized')}</div><div className="text-xs text-secondary">Hide to tray on launch instead of opening the window.</div></div>}
          />
          {/* Sub-option: indented under Start Minimized, disabled (but
              remembered) whenever its parent is off. */}
          <div className="pl-6">
            <Switch
              checked={!!local.startMinimizedOnlyAtStartup}
              onChange={v => set('startMinimizedOnlyAtStartup', v)}
              disabled={import.meta.env.DEV || !local.startWithWindows || !local.startMinimized}
              label={<div><div className="text-sm font-medium text-primary">Only when launched at startup {dirtyDot('startMinimizedOnlyAtStartup')}</div><div className="text-xs text-secondary">Hide to tray only when Windows launched the app at startup. Launching it manually opens the window as usual.</div></div>}
            />
          </div>
          {/* The shared logs folder (APP-20, CONV-4): what is recorded (the
              conversion history, the auto-rules log of RULE-4, the app log,
              the relay log, and the network log of APP-2 and INTG-3), the button that opens the folder, and
              where it is. The app log
              (IDEA-6) has a window of its own, opened from here too. */}
          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium text-primary">Logs</span>
            <p className="text-xs text-secondary">Stream Manager logs the details of all conversion jobs and what its auto-rules did with each file. Both are removed after 1 year. It keeps an app log of what it prints while it runs and a log of what the Stream Relay did, about 2 MB of each. A network log holds everything the app sends and receives, about 20 MB of it: its calls to {apiServiceNames('and')} with what was sent and received (video titles, descriptions, the text sent to Claude), and everything else as an address and a status with no content. Keys, tokens, and the name of your user folder are left out of every log. Nothing in this folder is sent anywhere.</p>
            <div className="flex items-center gap-3 min-w-0">
              <Tooltip content="Open the logs folder in Explorer" side="top">
                <Button
                  size="sm"
                  icon={<FolderOpen size={13} />}
                  onClick={() => { if (logsDir) window.api.openInExplorer(logsDir) }}
                  disabled={!logsDir}
                >
                  Open logs folder
                </Button>
              </Tooltip>
              <Tooltip content="Show what the app has printed, live" shortcut="Ctrl+Shift+`" side="top">
                <Button size="sm" icon={<ScrollText size={13} />} onClick={() => window.api.openAppLog()}>
                  Open app log
                </Button>
              </Tooltip>
              <TruncatedText text={logsDir ? shownPath(logsDir) : '…'} className="truncate text-xs font-mono text-secondary" triggerClassName="flex-1 min-w-0" />
            </div>
          </div>
        </Section>

        {isDev && (
          <Section id="devtools" icon={<FlaskConical size={14} />} title="Dev Tools" dev registerRef={registerSection}>
            <div className="flex flex-col gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={async () => {
                  // A failed call used to end here in silence, with no
                  // reload: the button looked dead.
                  setResetOnboardingError(null)
                  try {
                    await window.api.resetOnboarding()
                  } catch (err) {
                    setResetOnboardingError(err instanceof Error ? err.message : String(err))
                    return
                  }
                  window.location.reload()
                }}
              >
                Reset onboarding
              </Button>
              <p className="text-xs text-secondary">Clears streamsDir and streamerName, then reloads the app to trigger the onboarding flow. Not visible in production builds.</p>
              {resetOnboardingError && (
                <p className="text-xs text-danger-400">Could not reset onboarding: {resetOnboardingError}</p>
              )}
            </div>
            <div className="flex flex-col gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={async () => {
                  // Everything that shows once or can be told not to show
                  // again (APP-55), from the one list in
                  // `lib/oneTimeNotices`. They arm again without a reload.
                  setResetNoticesState(null)
                  try {
                    await resetOneTimeNotices()
                  } catch (err) {
                    setResetNoticesState({ error: err instanceof Error ? err.message : String(err) })
                    return
                  }
                  setResetNoticesState('done')
                }}
              >
                Reset one-time notices
              </Button>
              <p className="text-xs text-secondary">Brings back everything that shows once or can be told not to show again, as a fresh install would see it: the notice before the first archive, the Help nudge, the Player's multi-track prompt, the two Twitch prompts (after a stream ends, and the game tag rename after a push), the YouTube import prompt of an empty library, and the pulse on the theme editor's Elements button. This sets "After a stream ends" on the Integrations page back to Ask.</p>
              {resetNoticesState === 'done' && (
                <p className="text-xs text-success-400">Reset. They show again from now on.</p>
              )}
              {resetNoticesState && resetNoticesState !== 'done' && (
                <p className="text-xs text-danger-400">Could not reset the notices: {resetNoticesState.error}</p>
              )}
            </div>
            <Switch
              checked={!!local.slowAnimations}
              onChange={v => setLocal(prev => ({ ...prev, slowAnimations: v }))}
              label={<div><div className="text-sm font-medium text-primary">Slow down animations (5×) {dirtyDot('slowAnimations')}</div><div className="text-xs text-secondary">Multiplies all motion animation durations by 5 to make transitions easier to inspect.</div></div>}
            />
            <ForceQuotaToggle
              checked={!!local.devForceYouTubeQuotaExceeded}
              onChange={v => set('devForceYouTubeQuotaExceeded', v)}
              labelSuffix={dirtyDot('devForceYouTubeQuotaExceeded')}
            />
            <div className="flex flex-col gap-1">
              <Button variant="ghost" size="sm" disabled={backfillState === 'running'} onClick={runThumbnailBackfill}>
                {backfillState === 'running' ? 'Stamping…' : 'Backfill thumbnail sync snapshots'}
              </Button>
              <p className="text-xs text-secondary">
                One-time: records each <span className="text-label">linked</span> stream's current thumbnail hash as its last-pushed snapshot, so thumbnails that were already up to date on YouTube stop showing as out-of-sync. Only fills in streams that have no snapshot yet — never overwrites a real push. Run this only if you're sure your local thumbnails already match YouTube.
              </p>
              {backfillState !== 'idle' && backfillState !== 'running' && (
                <p className="text-xs text-caution-600">{backfillState}</p>
              )}
            </div>
          </Section>
        )}
      </div>
      </div>

      {/* Convert dump → folder-per-stream: the modal lives in
          DumpRetirement.tsx, shared with the first-launch notice and the
          Streams page strip (APP-54). */}
      <DumpConvertModal isOpen={convertModalOpen} onClose={() => setConvertModalOpen(false)} streamsDir={local.streamsDir} />

      {/* Nav-away unsaved-changes prompt. Surfaces only when App has set
          pendingNav (which it only does when this page is dirty). Three
          exits: Save (commit then navigate), Discard (drop local edits
          then navigate), Cancel (stay). Closing via X behaves as Cancel. */}
      {pendingNav && (
        <Modal
          isOpen
          onClose={() => { if (!navSaving) onCancelNav?.() }}
          title="Unsaved changes"
          width="sm"
          dismissible={!navSaving}
          footer={
            <>
              <Button variant="ghost" size="sm" disabled={navSaving} onClick={() => onCancelNav?.()}>
                Cancel
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={navSaving}
                onClick={() => {
                  // Drop unsaved edits — revert local to whatever's in
                  // config — then proceed with the navigation.
                  setLocal(config)
                  onConfirmNav?.(pendingNav)
                }}
                className="text-danger-400 hover:text-danger-300"
              >
                Discard changes
              </Button>
              <Button
                variant="primary"
                size="sm"
                loading={navSaving}
                onClick={async () => {
                  setNavSaving(true)
                  try {
                    await save()
                    onConfirmNav?.(pendingNav)
                  } catch (err) {
                    console.error('Save before nav failed', err)
                  } finally {
                    setNavSaving(false)
                  }
                }}
              >
                Save & continue
              </Button>
            </>
          }
        >
          <p className="text-sm text-label">
            You have unsaved changes on the Settings page. What would you like to do?
          </p>
        </Modal>
      )}
    </div>
  )
}
