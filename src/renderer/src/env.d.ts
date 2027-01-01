/// <reference types="vite/client" />

import type {
  VideoInfo,
  ConversionPreset,
  ConversionJob,
  FolderTemplate,
  WatchRule,
  WatchEvent,
  AppConfig,
  FileInfo,
  StreamMeta,
  StreamFolder,
  YouTubeImportVideo,
  DetectedStructure,
  ClipDraft,
  VideoMarker,
  YTTitleTemplate,
  YTDescriptionTemplate,
  YTTagTemplate,
  TwitchTagTemplate,
  LiveBroadcast,
  LauncherGroup,
  RelayStatus,
  RelayStats,
  ActivePickResult,
  OrchestratorEvent,
  PlayerRecentEntry,
  PaletteSwatch,
  StoredRecentSwatch,
  LibrarySize,
} from './types'
import type { QuitBlockers } from '../../shared/quitQuestion'

declare global {
  interface Window {
    api: {
      // ── Video ────────────────────────────────────────────────────────────────
      probeFile(filePath: string): Promise<VideoInfo>
      extractAudioTracks(filePath: string, trackIndices?: number[]): Promise<string[]>
      getCachedAudioTracks(filePath: string): Promise<string[] | null>
      cancelExtractAudioTracks(trackIndex?: number): Promise<void>
      cleanupTracks(paths: string[]): Promise<void>
      getWaveform(filePath: string): Promise<Uint8Array>
      clearAudioCache(): Promise<{ failed: string[]; remaining: number }>
      getAudioCacheSize(): Promise<number>
      getCacheDir(): Promise<string>
      /** The copy of ffmpeg and ffprobe the Windows portable build keeps in
       *  its data folder; null in a build that keeps none. `error` set =
       *  the copy is not in use and the bundled files run instead. */
      getHelperCopy(): Promise<{ dir: string; size: number; error?: string } | null>
      getThumbnailCache(filePath: string): Promise<{ timecodes: number[]; frameUrls: string[] } | null>
      saveThumbnailFrame(filePath: string, index: number, dataUrl: string): Promise<void>
      finalizeThumbnailCache(filePath: string, timecodes: number[]): Promise<void>
      getKeystoneThumbnail(filePath: string): Promise<string | null>
      saveKeystoneThumbnail(filePath: string, dataUrl: string): Promise<void>
      onExtractProgress(cb: (data: { trackIndex: number; percent: number }) => void): () => void

      // ── Files ────────────────────────────────────────────────────────────────
      /** File picker. Opens at `defaultPath` when given; otherwise the streams
       *  root, then Videos. `startIn: 'downloads'` for files the user just
       *  downloaded (credential JSON, presets, palettes). */
      openFileDialog(options?: Electron.OpenDialogOptions & { startIn?: 'downloads' }): Promise<string[]>
      saveFileDialog(options?: Electron.SaveDialogOptions): Promise<string | null>
      /** Folder picker. `defaultPath` wins when it exists; otherwise the
       *  streams root, then the Videos folder (main decides). */
      openDirectoryDialog(options?: { defaultPath?: string }): Promise<string | null>
      moveFile(src: string, dest: string): Promise<void>
      copyFile(src: string, dest: string): Promise<void>
      renameFile(filePath: string, newName: string): Promise<string>
      deleteFile(filePath: string): Promise<void>
      listFiles(dir: string): Promise<FileInfo[]>
      listFilesRecursive(dir: string, maxDepth?: number): Promise<FileInfo[]>
      listFileNames(dirPath: string): Promise<{ name: string; isDirectory: boolean }[]>
      fileExists(filePath: string): Promise<boolean>
      getConversionHistory(): Promise<import('../../shared/conversionHistory').HistoryEntry[]>
      conversionHistoryFilesExist(paths: string[]): Promise<Record<string, boolean>>
      onConversionHistoryChanged(callback: () => void): () => void
      /** 'dir' for a folder, 'file' for anything else that exists. */
      pathKinds(paths: string[]): Promise<Array<'file' | 'dir' | 'missing'>>
      mkdir(dirPath: string): Promise<void>
      openUrl(url: string): Promise<void>
      openInExplorer(filePath: string): Promise<void>
      getLogsDir(): Promise<string>
      /** Adds a line of this page to the app log (IDEA-6). */
      logToMain(level: 'debug' | 'info' | 'warn' | 'error', text: string): void
      /** Opens the window that shows the app log. */
      openAppLog(): void
      readFile(filePath: string): Promise<string>
      saveScreenshot(destPath: string, base64Data: string): Promise<string>
      trashFile(filePath: string): Promise<void>
      importFilesIntoFolder(paths: string[], destDir: string, mode: 'move' | 'copy'): Promise<{ imported: string[]; failed: { path: string; reason: string }[]; skipped: number }>
      getFileSizes(paths: string[]): Promise<(number | null)[]>
      getNativeThumbnail(filePath: string, size?: number): Promise<string | null>
      getRowThumb(filePath: string): Promise<string | null>
      onRowThumbReady(cb: (info: { path: string; url: string }) => void): () => void
      checkLocalFiles(filePaths: string[]): Promise<boolean[]>
      startCloudDownload(filePath: string): Promise<void>
      debugFileAttrs(filePath: string): Promise<{
        exists: boolean
        raw: number
        hex: string
        flags: Record<string, boolean>
        isLocalByMask: boolean
      }>
      cancelCloudDownload(filePath: string): Promise<void>
      onCloudDownloadDone(cb: (filePath: string) => void): () => void

      // ── Cloud sync (offload) ─────────────────────────────────────────────────
      cloudSyncIsActive(dir?: string): Promise<boolean>
      checkForUpdate(force?: boolean): Promise<{
        current: string
        latest: string | null
        hasUpdate: boolean
        releaseUrl: string | null
        releaseNotes: string | null
      }>
      getGitBranch(): Promise<string | null>
      onSecondInstanceBlocked(cb: () => void): () => void
      cloudSyncOffload(paths: string[], batchId: string): Promise<void>
      cloudSyncCancelOffload(): Promise<void>
      cloudSyncPin(paths: string[], batchId: string): Promise<void>
      cloudSyncCancelPin(): Promise<void>
      onCloudSyncProgress(cb: (event:
        | { type: 'init'; direction: 'offload' | 'hydrate'; batchId: string; eligible: string[]; skippedProtected: string[]; external?: { source: 'converter'; files: { path: string; size: number }[] } }
        | { type: 'item'; direction: 'offload' | 'hydrate'; batchId: string; path: string; status: 'running' | 'done' | 'already-offline' | 'already-local' | 'failed' | 'cancelled' | 'not-synced' | 'cloud-incomplete'; reason?: string }
        | { type: 'complete'; direction: 'offload' | 'hydrate'; batchId: string; ok: number; failed: number; alreadyOffline?: number; alreadyLocal?: number; cancelled: boolean }
      ) => void): () => void

      // ── File Watcher ─────────────────────────────────────────────────────────
      startWatcher(rules: WatchRule[]): Promise<void>
      stopWatcher(): Promise<void>
      onFileMatched(cb: (event: WatchEvent) => void): () => void
      cancelWatcherEvent(eventId: string): Promise<boolean>

      // ── Templates ────────────────────────────────────────────────────────────
      getTemplates(): Promise<FolderTemplate[]>
      saveTemplate(template: FolderTemplate): Promise<void>
      deleteTemplate(id: string): Promise<void>
      applyTemplate(templateId: string, basePath: string, variables: Record<string, string>): Promise<void>

      // ── Themes of the user's own (src/main/ipc/themes.ts) ────────────────────
      /** Every theme file in the themes folder, as text. `unreadable` names
       *  the files that could not be read. */
      listThemes(): Promise<{ dir: string; themes: { id: string; text: string }[]; unreadable: string[] }>
      /** `replace` says whether the theme is expected to exist already. */
      writeTheme(id: string, text: string, replace: boolean): Promise<{ ok: true } | { ok: false; error: string }>
      /** Moves the theme's file to the Recycle Bin. */
      deleteTheme(id: string): Promise<{ ok: true } | { ok: false; error: string }>
      pickThemeImport(): Promise<{ canceled: true } | { canceled: false; fileName: string; text: string } | { canceled: false; fileName: string; error: string }>
      exportTheme(id: string, suggestedName: string): Promise<{ canceled: true } | { canceled: false; path: string } | { canceled: false; error: string }>

      // ── Converter ────────────────────────────────────────────────────────────
      getBuiltinPresets(): Promise<ConversionPreset[]>
      checkEncoderAvailable(name: string): Promise<boolean>
      /** The video encoder these preset arguments resolve to on this machine
       *  after the hardware swap, and whether that swap happened. */
      describeEncoder(ffmpegArgs: string): Promise<{ encoder: string | null; hardware: boolean; args: string }>
      checkAlreadyArchived(paths: string[]): Promise<string[]>
      /** Probe LOCAL files among `videoPaths` for the archive marker and
       *  record the verdict on their videoMap entries. Returns one verdict
       *  per probed path (placeholders and failed probes are omitted). */
      backfillVideoFlags(folderPath: string, videoPaths: string[], metaKey?: string): Promise<Array<{ path: string; archived: boolean; converted: boolean }>>
      setVideoKind(folderPath: string, videoPath: string, kind: 'full' | 'video', metaKey?: string): Promise<boolean>
      detectAvailableEncoders(): Promise<string[]>
      importPreset(filePath: string): Promise<ConversionPreset>
      getImportedPresets(): Promise<ConversionPreset[]>
      deleteImportedPreset(id: string): Promise<void>
      renameImportedPreset(id: string, newName: string): Promise<void>
      saveCustomPreset(preset: ConversionPreset): Promise<string>
      addToQueue(job: ConversionJob): Promise<string>
      addQueuedGroup(jobs: ConversionJob[]): Promise<string[]>
      addClipToQueue(params: {
        job: ConversionJob
        clipRegions: Array<{ id: string; inPoint: number; outPoint: number; cropX?: number; cropY?: number; cropScale?: number }>
        cropAspect: 'off' | 'original' | '16:9' | '1:1' | '9:16'
        videoWidth: number
        videoHeight: number
        cropX: number
        bleepRegions: Array<{ id: string; start: number; end: number }>
        bleepVolume: number
        audioTrackIndices?: number[]
        audioTrackVolumes?: Record<number, number>
      }): Promise<string>
      /** Resolves to the path the partial output was kept under (partials
       *  kept by setting, and the encoder had written something), else null. */
      cancelJob(jobId: string): Promise<string | null>
      cancelJobGroup(groupId: string): Promise<void>
      /** Cancels every unfinished job except one mid archive-swap. Resolves to how many it cancelled. */
      cancelAllJobs(): Promise<number>
      /** Diagnostic: the ffmpeg children the main process has registered, by purpose and one by one. */
      getFfmpegChildren(): Promise<{
        counts: Partial<Record<string, number>>
        children: Array<{ pid: number; purpose: string; owner: string; ageMs: number }>
      }>
      pauseJob(jobId: string): Promise<void>
      resumeJob(jobId: string): Promise<void>
      startQueuedJob(jobId: string): Promise<void>
      getJobs(): Promise<ConversionJob[]>
      removeJob(jobId: string): Promise<void>
      /** Settle an archive output kept because it was no smaller than its original: swap it in, or discard it (CONV-15). */
      resolveKeptOutput(jobId: string, action: 'replace' | 'discard'): Promise<void>
      isPathInUseByConverter(filePath: string): Promise<boolean>
      isFolderInUseByConverter(folderPath: string): Promise<boolean>
      onJobProgress(cb: (data: { jobId: string; percent: number; outputBytes?: number; status?: string }) => void): () => void
      onJobComplete(cb: (data: { jobId: string; outputPath: string; outputSize?: number }) => void): () => void
      onJobError(cb: (data: { jobId: string; error: string }) => void): () => void
      onJobAdded(cb: (job: ConversionJob) => void): () => void
      /** Main pushed a changed job record (a kept archive output, its resolution, the final size); merge it over the row. */
      onJobUpdated(cb: (job: ConversionJob) => void): () => void
      onJobStatus(cb: (data: { jobId: string; status: ConversionJob['status']; autoStart?: boolean }) => void): () => void

      // ── Store ────────────────────────────────────────────────────────────────
      getConfig(): Promise<AppConfig>
      setConfig(config: Partial<AppConfig>): Promise<void>
      onConfigChanged(cb: () => void): () => void
      getWatchRules(): Promise<WatchRule[]>
      setWatchRules(rules: WatchRule[]): Promise<void>
      getStreamTypeTags(): Promise<Record<string, string>>
      setStreamTypeTags(v: Record<string, string>): Promise<void>
      getStreamTypeTextures(): Promise<Record<string, string>>
      setStreamTypeTextures(v: Record<string, string>): Promise<void>
      getGameTagsLinks(): Promise<Record<string, string>>
      setGameTagsLinks(v: Record<string, string>): Promise<void>

      // ── Streams ──────────────────────────────────────────────────────────────
      /** The library scan. `light` is the listing and stored metadata alone,
       *  without the thumbnail cloud check (thumbnailLocalFlags stays unset),
       *  the videoMap prune or the probe: for callers that draw no row
       *  thumbnails from it. `join` takes a full scan already running when
       *  there is one, for a caller that holds no edits of its own; without
       *  it a full scan never started before the request (STR-55). */
      listStreams(dir: string, mode?: 'folder-per-stream' | 'dump-folder', opts?: { light?: boolean; join?: boolean }): Promise<StreamFolder[]>
      /** Scoped single-stream fetch for targeted streams:changed events.
       *  Folder-per-stream mode only; null = stream gone (splice it out). */
      listStreamOne(dir: string, streamKey: string): Promise<StreamFolder | null>
      detectStreamStructure(dir: string): Promise<DetectedStructure>
      writeStreamMeta(folderPath: string, meta: StreamMeta, metaKey?: string): Promise<void>
      updateStreamMeta(folderPath: string, partial: Partial<StreamMeta>, metaKey?: string): Promise<void>
      backfillThumbnailHashes(dir: string, mode?: 'folder-per-stream' | 'dump-folder'): Promise<{ updated: number; skippedNoThumb: number }>
      saveClipDraft(folderPath: string, draft: ClipDraft, metaKey?: string): Promise<void>
      /** Saves a draft that has no number yet; the main process picks the
       *  next free one in the stream and returns the id it gave. */
      saveNewClipDraft(folderPath: string, draft: Omit<ClipDraft, 'id'>, metaKey?: string): Promise<string>
      deleteClipDraft(folderPath: string, draftId: string, metaKey?: string): Promise<void>
      saveVideoMarkers(folderPath: string, videoKey: string, markers: VideoMarker[], metaKey?: string): Promise<void>
      clipTagExport(folderPath: string, outputFilename: string, sourceName: string, clipState: unknown, draftId?: string | null, metaKey?: string): Promise<void>
      createStreamFolder(parentDir: string, date: string, meta?: StreamMeta, prevEpisodeFolderPath?: string, mode?: 'folder-per-stream' | 'dump-folder', sourceThumbName?: string): Promise<string>

      listFilesForDate(dir: string, date: string): Promise<string[]>
      getLibrarySize(dir: string, mode?: 'folder-per-stream' | 'dump-folder', cloud?: boolean): Promise<LibrarySize>
      deleteStreamFiles(dir: string, date: string): Promise<void>
      watchStreamsDir(dir: string, mode?: 'folder-per-stream' | 'dump-folder'): Promise<void>
      unwatchStreamsDir(): Promise<void>
      onStreamsChanged(cb: (info?: { quiet?: boolean; streamKeys?: string[] }) => void): () => void
      getMetaHealth(): Promise<{ ok: boolean; kind?: 'locked' | 'corrupt'; detail?: string; note?: { kind: 'restored'; from: string; at: string } }>
      onMetaHealth(cb: (health: { ok: boolean; kind?: 'locked' | 'corrupt'; detail?: string; note?: { kind: 'restored'; from: string; at: string } }) => void): () => void
      dismissMetaNote(): Promise<void>
      previewReschedule(folderPath: string, oldDate: string, newDate: string): Promise<{
        isDump: boolean
        folderConflict: boolean
        folderRename: { from: string; to: string } | null
        filesToRename: { from: string; to: string; collision: boolean }[]
        hasCollisions: boolean
      }>
      rescheduleStream(folderPath: string, oldDate: string, newDate: string): Promise<{ newFolderPath: string; newMetaKey: string; renamedCount: number; skippedCount: number }>
      deleteStreamFolder(folderPath: string): Promise<void>
      removeStreamOrphans(streamsDir: string, folderNames: string[]): Promise<void>
      convertDumpFolder(dirPath: string): Promise<{ moved: number; skipped: number; manifest: { moves: { from: string; to: string }[]; createdFolders: string[] } }>
      undoConvertDumpFolder(manifest: { moves: { from: string; to: string }[]; createdFolders: string[] }): Promise<void>

      // ── Combine ──────────────────────────────────────────────────────────────
      combineFiles(files: string[], outputPath: string, totalDurationSec: number): Promise<void>
      cancelCombine(): Promise<void>
      pauseCombine(): Promise<void>
      resumeCombine(): Promise<void>
      onCombineProgress(cb: (data: { percent: number; outputBytes?: number }) => void): () => void

      // ── YouTube ──────────────────────────────────────────────────────────────
      youtubeGetStatus(): Promise<{ connected: boolean; channelName?: string }>
      youtubeGetQuotaState(): Promise<{ exceeded: boolean; resetsAt: string | null; used: number; limit: number }>
      onYouTubeQuotaChanged(cb: (state: { exceeded: boolean; resetsAt: string | null; used: number; limit: number }) => void): () => void
      youtubeSetForcedQuotaExceeded(forced: boolean): Promise<{ exceeded: boolean; resetsAt: string | null; used: number; limit: number }>
      youtubeGetForcedQuotaExceeded(): Promise<boolean>
      youtubeGetChannelId(): Promise<string>
      youtubeListChannelVideos(): Promise<YouTubeImportVideo[]>
      youtubeDownloadThumbnail(targetDir: string, url: string): Promise<{ filename: string; hash: string } | null>
      streamsGetLinkedYouTubeIds(): Promise<string[]>
      youtubeConnect(): Promise<void>
      onYouTubeConnected(cb: () => void): () => void
      onYouTubeDisconnected(cb: () => void): () => void
      youtubeDisconnect(): Promise<void>
      youtubeGetVideoStatuses(videoIds: string[]): Promise<Record<string, { privacyStatus: string; isLivestream: boolean; uploadStatus: string; hasEnded?: boolean; missing?: boolean; viewCount?: number; likeCount?: number; dislikeCount?: number }> | null>
      youtubeGetVideoStatusCache(): Promise<Record<string, { privacyStatus: string; isLivestream: boolean; uploadStatus: string; hasEnded?: boolean; viewCount?: number; likeCount?: number; dislikeCount?: number }>>
      netCheckInternet(): Promise<boolean>
      youtubeCheckBroadcastsAreLive(broadcastIds: string[]): Promise<Record<string, { isLive: boolean; privacyStatus: string | null }>>
      youtubeGetBroadcasts(): Promise<LiveBroadcast[]>
      youtubeCreateBroadcast(params: { title: string; description: string; scheduledStartTime: string; privacyStatus: 'public' | 'unlisted' | 'private' }): Promise<LiveBroadcast>
      youtubeGetDefaultStreamKey(): Promise<{ streamId: string; streamName: string; ingestionAddress: string } | null>
      youtubeGetCompletedBroadcasts(): Promise<LiveBroadcast[]>
      youtubeGetVodCache(): Promise<{ items: LiveBroadcast[]; fetchedAt: number } | null>
      youtubeSyncVods(mode: 'full' | 'delta'): Promise<{ items: LiveBroadcast[]; fetchedAt: number }>
      onYouTubeVodsPage(cb: (page: { items: LiveBroadcast[] }) => void): () => void
      youtubeGetVideoById(videoId: string): Promise<LiveBroadcast | null>
      youtubeGetVideosByIds(ids: string[]): Promise<LiveBroadcast[]>
      youtubeGetBroadcastById(broadcastId: string): Promise<LiveBroadcast | null>
      youtubeGetCategories(regionCode?: string): Promise<{ id: string; title: string; assignable: boolean }[]>
      youtubeUpdateVideo(videoId: string, title: string, description: string, tags: string[], categoryId?: string): Promise<void>
      youtubeValidateToken(): Promise<{ valid: boolean; error?: string; reason?: 'auth' | 'network' }>
      youtubeGetQualifyingThumbnails(paths: string[]): Promise<{ bestFit: string[]; rest: string[] }>
      youtubeUploadThumbnail(videoId: string, imagePath: string): Promise<void>
      youtubeUpdateBroadcast(broadcastId: string, snippet: { title: string; description: string; scheduledStartTime?: string }, tags: string[], categoryId?: string): Promise<void>
      youtubeUpdateBroadcastStatus(broadcastId: string, privacyStatus: 'public' | 'unlisted' | 'private'): Promise<void>
      youtubeUpdateVideoStatus(videoId: string, privacyStatus: 'public' | 'unlisted' | 'private'): Promise<void>
      youtubeDeleteVideo(videoId: string): Promise<void>
      getYTTitleTemplates(): Promise<YTTitleTemplate[]>
      setYTTitleTemplates(v: YTTitleTemplate[]): Promise<void>
      getYTDescriptionTemplates(): Promise<YTDescriptionTemplate[]>
      setYTDescriptionTemplates(v: YTDescriptionTemplate[]): Promise<void>
      getYTTagTemplates(): Promise<YTTagTemplate[]>
      setYTTagTemplates(v: YTTagTemplate[]): Promise<void>

      getTwitchTagTemplates(): Promise<TwitchTagTemplate[]>
      setTwitchTagTemplates(v: TwitchTagTemplate[]): Promise<void>

      // ── Twitch ───────────────────────────────────────────────────────────────
      twitchGetStatus(): Promise<{ connected: boolean; channelName?: string }>
      twitchConnect(): Promise<void>
      twitchDisconnect(): Promise<void>
      onTwitchConnected(cb: () => void): () => void
      onTwitchDisconnected(cb: () => void): () => void
      twitchUpdateChannel(title: string, gameName?: string, tags?: string[]): Promise<{ categoryApplied: boolean }>
      twitchGetChannel(): Promise<{ title: string; gameName: string; tags: string[] } | null>

      // ── Video Popup ───────────────────────────────────────────────────────────
      openVideoPopup(videoWidth: number, videoHeight: number, cropMode?: string, cropX?: number): Promise<boolean>
      closeVideoPopup(): Promise<void>
      setCropPopup(videoWidth: number, videoHeight: number, cropMode: string, cropX: number): Promise<void>
      onVideoPopupClosed(cb: () => void): () => void

      // ── Claude AI ────────────────────────────────────────────────────────────
      claudeGenerate(field: string, context: Record<string, unknown>): Promise<string | null>
      claudeTestKey(apiKey: string): Promise<{ valid: boolean; error?: string }>
      claudeListModels(apiKey: string): Promise<{ ok: true; models: Array<{ id: string; displayName: string }> } | { ok: false; error: string }>

      // ── Thumbnail Editor ─────────────────────────────────────────────────────
      thumbnailEnsureAssetsDir(streamsDir: string): Promise<void>
      thumbnailListTemplates(streamsDir: string): Promise<ThumbnailTemplate[]>
      thumbnailSaveTemplate(streamsDir: string, template: ThumbnailTemplate, pngDataUrl?: string): Promise<ThumbnailTemplate>
      thumbnailDeleteTemplate(streamsDir: string, templateId: string): Promise<void>
      thumbnailLoadCanvas(folderPath: string, date: string, ordinal?: number): Promise<ThumbnailCanvasFile | null>
      thumbnailSaveCanvas(folderPath: string, date: string, canvasFile: ThumbnailCanvasFile, pngDataUrl: string | null, ordinal?: number): Promise<void>
      thumbnailListVariants(folderPath: string, date: string): Promise<number[]>
      thumbnailCacheAsset(streamsDir: string, srcPath: string): Promise<string>
      thumbnailHashFile(filePath: string): Promise<string | null>
      thumbnailHashFiles(filePaths: string[]): Promise<Record<string, string | null>>
      thumbnailGetRecents(): Promise<ThumbnailRecentEntry[]>
      thumbnailAddRecent(entry: ThumbnailRecentEntry): Promise<ThumbnailRecentEntry[]>
      thumbnailRemoveRecent(folderPath: string, date: string): Promise<ThumbnailRecentEntry[]>
      thumbnailClearRecents(): Promise<ThumbnailRecentEntry[]>
      playerGetRecents(): Promise<PlayerRecentEntry[]>
      playerAddRecent(entry: PlayerRecentEntry): Promise<PlayerRecentEntry[]>
      playerRemoveRecent(filePath: string | string[]): Promise<PlayerRecentEntry[]>
      playerClearRecents(): Promise<PlayerRecentEntry[]>
      thumbnailGetLastFont(): Promise<string>
      thumbnailSetLastFont(font: string): Promise<void>
      thumbnailGetPalette(streamsDir: string): Promise<PaletteSwatch[] | null>
      thumbnailSetPalette(streamsDir: string, swatches: PaletteSwatch[]): Promise<void>
      thumbnailExportPalette(filePath: string, swatches: PaletteSwatch[]): Promise<void>
      thumbnailImportPalette(filePath: string): Promise<PaletteSwatch[]>
      thumbnailGetColorRecents(): Promise<StoredRecentSwatch[]>
      thumbnailSetColorRecents(entries: StoredRecentSwatch[]): Promise<StoredRecentSwatch[]>

      // ── Stream Relay ─────────────────────────────────────────────────────────
      streamRelayGetStatus(): Promise<RelayStatus>
      streamRelayEnable(): Promise<RelayStatus>
      streamRelayDisable(): Promise<RelayStatus>
      streamRelayReapplyConfig(): Promise<RelayStatus>
      /** This PC's IPv4 addresses on its networks, for a second PC. */
      streamRelayNetworkAddresses(): Promise<string[]>
      onRelayStatus(cb: (status: RelayStatus) => void): () => void
      onRelayStats(cb: (stats: RelayStats) => void): () => void
      onRelayStreamStarted(cb: () => void): () => void
      onRelayStreamStopped(cb: (payload: { code: number | null }) => void): () => void
      onRelayError(cb: (msg: string) => void): () => void
      streamRelayGetUpcomingBroadcasts(force?: boolean): Promise<LiveBroadcast[]>
      streamRelayGetActiveBroadcast(): Promise<ActivePickResult>
      streamRelaySetActiveBroadcast(broadcastId: string | null): Promise<ActivePickResult>
      onRelayActiveBroadcastChanged(cb: (result: ActivePickResult) => void): () => void
      onRelayUpcomingChanged(cb: (list: LiveBroadcast[]) => void): () => void
      onRelayLifecycle(cb: (ev: OrchestratorEvent) => void): () => void

      // ── File utilities ───────────────────────────────────────────────────────
      getPathForFile(file: File): string
      /** The user's folder in every spelling Windows prints it in. For
       *  `lib/displayPath.ts` alone: a page shows a path through that. */
      homeFolders: string[]

      // ── Window Controls ──────────────────────────────────────────────────────
      windowMinimize(): void
      windowMaximize(): void
      windowClose(): void
      setWindowBorderColor(color: string): void
      setWindowBackgroundColor(color: string): void
      windowMinimizeToTray(): void
      editRedo(): void
      windowIsMaximized(): Promise<boolean>
      onMaximizeChange(cb: (maximized: boolean) => void): () => void
      onConfirmQuit(cb: (data: QuitBlockers) => void): () => void
      onZoomChanged(cb: (data: { percent: number }) => void): () => void
      proceedQuit(): void
      onCloseOpenKey(cb: () => void): () => void
      setSettingsDirty(dirty: boolean): void
      getStartupSettings(): Promise<{ startWithWindows: boolean; startMinimized: boolean }>
      setStartupSettings(startWithWindows: boolean): Promise<void>
      resetOnboarding(): Promise<void>

      // ── Launcher ─────────────────────────────────────────────────────────────
      getLauncherGroups(): Promise<LauncherGroup[]>
      setLauncherGroups(groups: LauncherGroup[]): Promise<void>
      launchGroup(groupId: string): Promise<{ launched: number; failed: { id: string; name: string; error: string }[] }>
      launchApp(filePath: string): Promise<{ launched: boolean; error?: string }>
      getFileIcon(filePath: string, fresh?: boolean): Promise<string | null>
      getFavicon(pageUrl: string): Promise<string | null>
      resolveShortcut(filePath: string): Promise<string>
      getStartMenuPath(): Promise<string>
      onGroupLaunchFailed(cb: (result: { groupName: string; launched: number; failed: { id: string; name: string; error: string }[] }) => void): () => void
    }
  }
}
