import { ipcRenderer, webUtils } from 'electron'
import { exposeToOwnPage } from './exposeApi'
import { homeFolders, invoke, off, on } from './door'
import type { QuitBlockers } from '../shared/quitQuestion'

// Expose a typed API surface to the renderer process
exposeToOwnPage('api', {
  // ── Video ──────────────────────────────────────────────────────────────────
  probeFile: (filePath: string) =>
    invoke('video:probe', filePath),

  extractAudioTracks: (filePath: string, trackIndices?: number[]) =>
    invoke('video:extractTracks', filePath, trackIndices),

  getCachedAudioTracks: (filePath: string) =>
    invoke('video:getCachedTracks', filePath),

  cancelExtractAudioTracks: (trackIndex?: number) =>
    invoke('video:cancelExtract', trackIndex),

  cleanupTracks: (paths: string[]) =>
    invoke('video:cleanupTracks', paths),

  getWaveform: (filePath: string) =>
    invoke('video:getWaveform', filePath),

  clearAudioCache: () =>
    invoke('video:clearAudioCache'),

  getAudioCacheSize: () =>
    invoke('video:getAudioCacheSize'),

  getCacheDir: () =>
    invoke('video:getCacheDir'),

  getHelperCopy: () =>
    invoke('video:getHelperCopy'),

  getThumbnailCache: (filePath: string) =>
    invoke('video:getThumbnailCache', filePath),

  saveThumbnailFrame: (filePath: string, index: number, dataUrl: string) =>
    invoke('video:saveThumbnailFrame', filePath, index, dataUrl),

  finalizeThumbnailCache: (filePath: string, timecodes: number[]) =>
    invoke('video:finalizeThumbnailCache', filePath, timecodes),

  getKeystoneThumbnail: (filePath: string) =>
    invoke('video:getKeystoneThumbnail', filePath),

  saveKeystoneThumbnail: (filePath: string, dataUrl: string) =>
    invoke('video:saveKeystoneThumbnail', filePath, dataUrl),

  onExtractProgress: (
    callback: (data: { trackIndex: number; percent: number }) => void
  ) => {
    const handler = (_event: Electron.IpcRendererEvent, data: any) => callback(data)
    on('video:extractProgress', handler)
    return () => off('video:extractProgress', handler)
  },

  // ── Files ──────────────────────────────────────────────────────────────────
  openFileDialog: (options?: Electron.OpenDialogOptions & { startIn?: 'downloads' }) =>
    invoke('files:openFileDialog', options),

  saveFileDialog: (options?: Electron.SaveDialogOptions) =>
    invoke('files:saveFileDialog', options),

  openDirectoryDialog: (options?: { defaultPath?: string }) =>
    invoke('files:openDirectoryDialog', options),

  moveFile: (src: string, dest: string) =>
    invoke('files:move', src, dest),

  copyFile: (src: string, dest: string) =>
    invoke('files:copy', src, dest),

  renameFile: (filePath: string, newName: string) =>
    invoke('files:rename', filePath, newName),

  deleteFile: (filePath: string) =>
    invoke('files:delete', filePath),

  listFiles: (dir: string) =>
    invoke('files:list', dir),

  listFilesRecursive: (dir: string, maxDepth?: number) =>
    invoke('files:listRecursive', dir, maxDepth),

  fileExists: (filePath: string) =>
    invoke('files:exists', filePath),

  pathKinds: (paths: string[]) =>
    invoke('files:pathKinds', paths),

  mkdir: (dirPath: string) =>
    invoke('files:mkdir', dirPath),

  openUrl: (url: string) =>
    invoke('files:openUrl', url),

  openInExplorer: (filePath: string) =>
    invoke('files:openInExplorer', filePath),

  getLogsDir: () =>
    invoke('logs:getDir'),
  // The app log (IDEA-6): a page adds its errors and warnings to it, and
  // Settings opens the window that shows it.
  logToMain: (level: 'debug' | 'info' | 'warn' | 'error', text: string) =>
    ipcRenderer.send('log:fromPage', { level, text }),
  openAppLog: () =>
    ipcRenderer.send('log:open'),

  readFile: (filePath: string) =>
    invoke('files:readFile', filePath),

  saveScreenshot: (destPath: string, base64Data: string) =>
    invoke('files:saveScreenshot', destPath, base64Data),

  trashFile: (filePath: string) =>
    invoke('files:trashFile', filePath),

  importFilesIntoFolder: (paths: string[], destDir: string, mode: 'move' | 'copy'): Promise<{ imported: string[]; failed: { path: string; reason: string }[]; skipped: number }> =>
    invoke('files:importIntoFolder', paths, destDir, mode),

  getFileSizes: (paths: string[]) =>
    invoke('files:getFileSizes', paths),

  getNativeThumbnail: (filePath: string, size?: number) =>
    invoke('files:getNativeThumbnail', filePath, size),

  // Pre-scaled row thumbnail (STR-17): the cached small file's URL, or null
  // while it is being generated (onRowThumbReady announces it).
  getRowThumb: (filePath: string) =>
    invoke('files:getRowThumb', filePath),
  onRowThumbReady: (callback: (info: { path: string; url: string }) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, info: { path: string; url: string }) => callback(info)
    on('files:rowThumbReady', handler)
    return () => off('files:rowThumbReady', handler)
  },

  checkLocalFiles: (filePaths: string[]) =>
    invoke('files:checkLocalFiles', filePaths),

  startCloudDownload: (filePath: string) =>
    invoke('files:startCloudDownload', filePath),

  // Diagnostic for cloud-placeholder detection — call from devtools:
  //   await window.api.debugFileAttrs('D:\\path\\to\\file.jpg')
  debugFileAttrs: (filePath: string): Promise<{ exists: boolean; raw: number; hex: string; flags: Record<string, boolean>; isLocalByMask: boolean }> =>
    invoke('files:debugFileAttrs', filePath),

  cancelCloudDownload: (filePath: string) =>
    invoke('files:cancelCloudDownload', filePath),

  // ── Cloud sync (offload to NAS / OneDrive / etc.) ──────────────────────────
  cloudSyncIsActive: (dir?: string): Promise<boolean> =>
    invoke('cloud-sync:is-active', dir),

  // ── Update check ───────────────────────────────────────────────────────────
  checkForUpdate: (force?: boolean): Promise<{
    current: string
    latest: string | null
    hasUpdate: boolean
    releaseUrl: string | null
    releaseNotes: string | null
  }> => invoke('update:check', force ?? false),

  // Non-null only in dev runs from a git checkout — packaged builds have no
  // .git, so the renderer's branch badge is impossible in a release build.
  getGitBranch: (): Promise<string | null> =>
    invoke('app:getGitBranch'),

  // Fired at the EXISTING instance when a second dev launch was blocked by
  // the single-instance lock, so it can explain why no new window appeared.
  onSecondInstanceBlocked: (callback: () => void) => {
    const handler = () => callback()
    on('app:secondInstanceBlocked', handler)
    return () => off('app:secondInstanceBlocked', handler)
  },

  cloudSyncOffload: (paths: string[], batchId: string): Promise<void> =>
    invoke('cloud-sync:offload', paths, batchId),

  cloudSyncCancelOffload: (): Promise<void> =>
    invoke('cloud-sync:cancel-offload'),

  cloudSyncPin: (paths: string[], batchId: string): Promise<void> =>
    invoke('cloud-sync:pin', paths, batchId),

  cloudSyncCancelPin: (): Promise<void> =>
    invoke('cloud-sync:cancel-pin'),

  onCloudSyncProgress: (
    callback: (event:
      | { type: 'init'; direction: 'offload' | 'hydrate'; batchId: string; eligible: string[]; skippedProtected: string[] }
      | { type: 'item'; direction: 'offload' | 'hydrate'; batchId: string; path: string; status: 'running' | 'done' | 'already-offline' | 'already-local' | 'failed' | 'cancelled' | 'not-synced' | 'cloud-incomplete'; reason?: string }
      | { type: 'complete'; direction: 'offload' | 'hydrate'; batchId: string; ok: number; failed: number; alreadyOffline?: number; alreadyLocal?: number; cancelled: boolean }
    ) => void
  ) => {
    const handler = (_e: Electron.IpcRendererEvent, data: any) => callback(data)
    on('cloud-sync:progress', handler)
    return () => off('cloud-sync:progress', handler)
  },

  onCloudDownloadDone: (callback: (filePath: string) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, filePath: string) => callback(filePath)
    on('files:cloudDownloadDone', handler)
    return () => off('files:cloudDownloadDone', handler)
  },

  listFileNames: (dirPath: string) =>
    invoke('files:listNames', dirPath),

  // ── File Watcher ───────────────────────────────────────────────────────────
  startWatcher: (rules: any[]) =>
    invoke('watcher:start', rules),

  stopWatcher: () =>
    invoke('watcher:stop'),

  onFileMatched: (callback: (event: any) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: any) => callback(data)
    on('watcher:fileMatched', handler)
    return () => off('watcher:fileMatched', handler)
  },

  cancelWatcherEvent: (eventId: string) =>
    invoke('watcher:cancelEvent', eventId),

  // ── Templates ─────────────────────────────────────────────────────────────
  getTemplates: () =>
    invoke('templates:getAll'),

  saveTemplate: (template: any) =>
    invoke('templates:save', template),

  deleteTemplate: (id: string) =>
    invoke('templates:delete', id),

  applyTemplate: (templateId: string, basePath: string, variables: Record<string, string>) =>
    invoke('templates:apply', templateId, basePath, variables),

  // ── Themes of the user's own ──────────────────────────────────────────────
  listThemes: () =>
    invoke('themes:list'),

  writeTheme: (id: string, text: string, replace: boolean) =>
    invoke('themes:write', id, text, replace),

  deleteTheme: (id: string) =>
    invoke('themes:delete', id),

  pickThemeImport: () =>
    invoke('themes:pickImport'),

  exportTheme: (id: string, suggestedName: string) =>
    invoke('themes:export', id, suggestedName),

  // ── Converter ─────────────────────────────────────────────────────────────
  getBuiltinPresets: () =>
    invoke('converter:getBuiltinPresets'),

  checkEncoderAvailable: (name: string) =>
    invoke('converter:checkEncoderAvailable', name),

  describeEncoder: (ffmpegArgs: string) =>
    invoke('converter:describeEncoder', ffmpegArgs),

  checkAlreadyArchived: (paths: string[]): Promise<string[]> =>
    invoke('converter:checkAlreadyArchived', paths),

  detectAvailableEncoders: () =>
    invoke('converter:detectAvailableEncoders'),

  importPreset: (filePath: string) =>
    invoke('converter:importPreset', filePath),

  getImportedPresets: () =>
    invoke('converter:getImportedPresets'),

  deleteImportedPreset: (id: string) =>
    invoke('converter:deleteImportedPreset', id),

  renameImportedPreset: (id: string, newName: string) =>
    invoke('converter:renameImportedPreset', id, newName),

  saveCustomPreset: (preset: any) =>
    invoke('converter:saveCustomPreset', preset),

  addToQueue: (job: any) =>
    invoke('converter:addToQueue', job),

  addQueuedGroup: (jobs: any[]) =>
    invoke('converter:addQueuedGroup', jobs),

  addClipToQueue: (params: any) =>
    invoke('converter:addClipToQueue', params),

  cancelJob: (jobId: string) =>
    invoke('converter:cancelJob', jobId),

  cancelJobGroup: (groupId: string) =>
    invoke('converter:cancelGroup', groupId),

  cancelAllJobs: () =>
    invoke('converter:cancelAll'),

  getFfmpegChildren: () =>
    invoke('app:ffmpegChildren'),

  startQueuedJob: (jobId: string) =>
    invoke('converter:startQueued', jobId),

  pauseJob: (jobId: string) =>
    invoke('converter:pauseJob', jobId),

  resumeJob: (jobId: string) =>
    invoke('converter:resumeJob', jobId),

  getJobs: () =>
    invoke('converter:getJobs'),

  removeJob: (jobId: string) =>
    invoke('converter:removeJob', jobId),

  resolveKeptOutput: (jobId: string, action: 'replace' | 'discard') =>
    invoke('converter:resolveKeptOutput', jobId, action),

  isPathInUseByConverter: (filePath: string) =>
    invoke('converter:isPathInUse', filePath),
  isFolderInUseByConverter: (folderPath: string) =>
    invoke('converter:isFolderInUse', folderPath),

  onJobProgress: (callback: (data: { jobId: string; percent: number }) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: any) => callback(data)
    on('converter:jobProgress', handler)
    return () => off('converter:jobProgress', handler)
  },

  // ── Conversion history (CONV-6) ────────────────────────────
  /** Every job the conversion log holds, newest first. */
  getConversionHistory: () =>
    invoke('conversionHistory:list'),
  /** Which of these files are still there. */
  conversionHistoryFilesExist: (paths: string[]): Promise<Record<string, boolean>> =>
    invoke('conversionHistory:exists', paths),
  /** A job began or ended, or a kept output was settled. */
  onConversionHistoryChanged: (callback: () => void) => {
    const handler = (): void => callback()
    on('conversionHistory:changed', handler)
    return () => off('conversionHistory:changed', handler)
  },

  onJobComplete: (callback: (data: { jobId: string; outputPath: string }) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: any) => callback(data)
    on('converter:jobComplete', handler)
    return () => off('converter:jobComplete', handler)
  },

  onJobError: (callback: (data: { jobId: string; error: string }) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: any) => callback(data)
    on('converter:jobError', handler)
    return () => off('converter:jobError', handler)
  },

  onJobAdded: (callback: (job: any) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: any) => callback(data)
    on('converter:jobAdded', handler)
    return () => off('converter:jobAdded', handler)
  },

  onJobUpdated: (callback: (job: any) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: any) => callback(data)
    on('converter:jobUpdated', handler)
    return () => off('converter:jobUpdated', handler)
  },

  onJobStatus: (callback: (data: { jobId: string; status: string }) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: any) => callback(data)
    on('converter:jobStatus', handler)
    return () => off('converter:jobStatus', handler)
  },

  // ── Store ─────────────────────────────────────────────────────────────────
  getConfig: () =>
    invoke('store:getConfig'),

  setConfig: (config: any) =>
    invoke('store:setConfig', config),

  onConfigChanged: (callback: () => void) => {
    const handler = () => callback()
    on('config:changed', handler)
    return () => off('config:changed', handler)
  },

  getWatchRules: () =>
    invoke('store:getWatchRules'),

  setWatchRules: (rules: any[]) =>
    invoke('store:setWatchRules', rules),

  // ── Streams ───────────────────────────────────────────────────────────────
  listStreams: (dir: string, mode?: 'folder-per-stream' | 'dump-folder', opts?: { light?: boolean; join?: boolean }) =>
    invoke('streams:list', dir, mode, opts),

  /** Scoped single-stream fetch for targeted streams:changed events.
   *  Folder-per-stream mode only; null = stream gone (splice it out). */
  listStreamOne: (dir: string, streamKey: string) =>
    invoke('streams:listOne', dir, streamKey),

  streamsGetLinkedYouTubeIds: (): Promise<string[]> =>
    invoke('streams:getLinkedYouTubeIds'),

  detectStreamStructure: (dir: string) =>
    invoke('streams:detectStructure', dir),

  writeStreamMeta: (folderPath: string, meta: any, metaKey?: string) =>
    invoke('streams:writeMeta', folderPath, meta, metaKey),

  updateStreamMeta: (folderPath: string, partial: any, metaKey?: string) =>
    invoke('streams:updateMeta', folderPath, partial, metaKey),

  backfillThumbnailHashes: (dir: string, mode?: 'folder-per-stream' | 'dump-folder') =>
    invoke('streams:backfillThumbnailHashes', dir, mode),

  saveClipDraft: (folderPath: string, draft: any, metaKey?: string) =>
    invoke('clipDraft:save', folderPath, draft, metaKey),

  saveNewClipDraft: (folderPath: string, draft: any, metaKey?: string): Promise<string> =>
    invoke('clipDraft:saveNew', folderPath, draft, metaKey),

  deleteClipDraft: (folderPath: string, draftId: string, metaKey?: string) =>
    invoke('clipDraft:delete', folderPath, draftId, metaKey),

  saveVideoMarkers: (folderPath: string, videoKey: string, markers: any[], metaKey?: string) =>
    invoke('videoMarkers:save', folderPath, videoKey, markers, metaKey),

  backfillVideoFlags: (folderPath: string, videoPaths: string[], metaKey?: string): Promise<Array<{ path: string; archived: boolean; converted: boolean }>> =>
    invoke('videoMap:backfillFlags', folderPath, videoPaths, metaKey),

  /** Sets by hand whether a video is a recording ('full') or a plain video
   *  ('video'); answers whether it was written (STR-63). */
  setVideoKind: (folderPath: string, videoPath: string, kind: 'full' | 'video', metaKey?: string): Promise<boolean> =>
    invoke('videoMap:setKind', folderPath, videoPath, kind, metaKey),

  clipTagExport: (folderPath: string, outputFilename: string, sourceName: string, clipState: any, draftId?: string | null, metaKey?: string) =>
    invoke('clip:tagExport', folderPath, outputFilename, sourceName, clipState, draftId, metaKey),

  createStreamFolder: (parentDir: string, date: string, meta?: any, prevEpisodeFolderPath?: string, mode?: 'folder-per-stream' | 'dump-folder', sourceThumbName?: string) =>
    invoke('streams:createFolder', parentDir, date, meta, prevEpisodeFolderPath, mode, sourceThumbName),


  listFilesForDate: (dir: string, date: string) =>
    invoke('streams:listFilesForDate', dir, date),

  getLibrarySize: (dir: string, mode?: 'folder-per-stream' | 'dump-folder', cloud?: boolean) =>
    invoke('streams:librarySize', dir, mode, cloud),

  deleteStreamFiles: (dir: string, date: string) =>
    invoke('streams:deleteStreamFiles', dir, date),

  watchStreamsDir: (dir: string, mode?: 'folder-per-stream' | 'dump-folder') =>
    invoke('streams:watchDir', dir, mode),

  unwatchStreamsDir: () =>
    invoke('streams:unwatchDir'),

  onStreamsChanged: (callback: (info?: { quiet?: boolean; streamKeys?: string[] }) => void) => {
    // `quiet` marks main's deferred echo fires — reload data, skip the
    // thumbnail cache-bust flash. `streamKeys` scopes the change to
    // specific streams (relativePath keys) — consumers may reload just
    // those; absent = structural change, full reload. Both absent on
    // plain events.
    const handler = (_e: unknown, info?: { quiet?: boolean; streamKeys?: string[] }) => callback(info)
    on('streams:changed', handler)
    return () => off('streams:changed', handler)
  },

  getMetaHealth: () =>
    invoke('streams:getMetaHealth'),

  onMetaHealth: (callback: (health: { ok: boolean; kind?: 'locked' | 'corrupt'; detail?: string; note?: { kind: 'restored'; from: string; at: string } }) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, health: { ok: boolean; kind?: 'locked' | 'corrupt'; detail?: string; note?: { kind: 'restored'; from: string; at: string } }) => callback(health)
    on('streams:metaHealth', handler)
    return () => off('streams:metaHealth', handler)
  },

  dismissMetaNote: () =>
    invoke('streams:dismissMetaNote'),

  previewReschedule: (folderPath: string, oldDate: string, newDate: string) =>
    invoke('streams:previewReschedule', folderPath, oldDate, newDate),

  rescheduleStream: (folderPath: string, oldDate: string, newDate: string) =>
    invoke('streams:reschedule', folderPath, oldDate, newDate),

  deleteStreamFolder: (folderPath: string) =>
    invoke('streams:deleteFolder', folderPath),

  removeStreamOrphans: (streamsDir: string, folderNames: string[]) =>
    invoke('streams:removeOrphans', streamsDir, folderNames),

  convertDumpFolder: (dirPath: string) =>
    invoke('streams:convertDumpFolder', dirPath),

  undoConvertDumpFolder: (manifest: { moves: { from: string; to: string }[]; createdFolders: string[] }) =>
    invoke('streams:undoConvertDumpFolder', manifest),

  // ── Combine ───────────────────────────────────────────────────────────────
  combineFiles: (files: string[], outputPath: string, totalDurationSec: number) =>
    invoke('combine:run', files, outputPath, totalDurationSec),

  cancelCombine: () =>
    invoke('combine:cancel'),

  pauseCombine: () =>
    invoke('combine:pause'),

  resumeCombine: () =>
    invoke('combine:resume'),

  onCombineProgress: (callback: (data: { percent: number; outputBytes?: number }) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: any) => callback(data)
    on('combine:progress', handler)
    return () => off('combine:progress', handler)
  },

  // ── YouTube ───────────────────────────────────────────────────────────────
  youtubeGetStatus: () =>
    invoke('youtube:getStatus'),

  youtubeGetQuotaState: () =>
    invoke('youtube:getQuotaState'),

  // Dev-only: forcibly mark quota as exceeded so the renderer's outage
  // banner + all gated calls behave as if YouTube returned a quota
  // 403. Returns the resulting state after applying the change.
  youtubeSetForcedQuotaExceeded: (forced: boolean) =>
    invoke('youtube:setForcedQuotaExceeded', forced),
  youtubeGetForcedQuotaExceeded: (): Promise<boolean> =>
    invoke('youtube:getForcedQuotaExceeded'),

  // Pushed by the main process when quota state changes (mark or
  // auto-clear). Callback receives the same shape as `getQuotaState`.
  onYouTubeQuotaChanged: (cb: (state: { exceeded: boolean; resetsAt: string | null; used: number; limit: number }) => void) => {
    const listener = (_e: unknown, state: { exceeded: boolean; resetsAt: string | null; used: number; limit: number }) => cb(state)
    on('youtube:quota-changed', listener)
    return () => { off('youtube:quota-changed', listener) }
  },

  youtubeGetChannelId: (): Promise<string> =>
    invoke('youtube:getChannelId'),
  youtubeListChannelVideos: () =>
    invoke('youtube:listChannelVideos'),
  youtubeDownloadThumbnail: (targetDir: string, url: string): Promise<{ filename: string; hash: string } | null> =>
    invoke('youtube:downloadThumbnail', targetDir, url),

  youtubeConnect: () =>
    invoke('youtube:connect'),

  // Fired by main right after a successful OAuth exchange, so mounted pages
  // can bootstrap their YouTube data live instead of requiring a restart.
  onYouTubeConnected: (callback: () => void) => {
    const handler = () => callback()
    on('youtube:connected', handler)
    return () => off('youtube:connected', handler)
  },

  youtubeDisconnect: () =>
    invoke('youtube:disconnect'),

  onYouTubeDisconnected: (callback: () => void) => {
    const handler = () => callback()
    on('youtube:disconnected', handler)
    return () => off('youtube:disconnected', handler)
  },

  youtubeGetVideoStatuses: (videoIds: string[]) =>
    invoke('youtube:getVideoStatuses', videoIds),

  youtubeGetVideoStatusCache: () =>
    invoke('youtube:getVideoStatusCache'),

  netCheckInternet: () =>
    invoke('net:checkInternet'),

  youtubeCheckBroadcastsAreLive: (broadcastIds: string[]) =>
    invoke('youtube:checkBroadcastsAreLive', broadcastIds),

  youtubeGetBroadcasts: () =>
    invoke('youtube:getBroadcasts'),

  youtubeCreateBroadcast: (params: { title: string; description: string; scheduledStartTime: string; privacyStatus: 'public' | 'unlisted' | 'private' }) =>
    invoke('youtube:createBroadcast', params),

  youtubeGetDefaultStreamKey: () =>
    invoke('youtube:getDefaultStreamKey'),

  youtubeGetCompletedBroadcasts: () =>
    invoke('youtube:getCompletedBroadcasts'),

  // The link picker's VOD list (STR-39): the on-disk copy, a sync that
  // streams pages through `onYouTubeVodsPage` while it runs, and that
  // page event.
  youtubeGetVodCache: () =>
    invoke('youtube:getVodCache'),

  youtubeSyncVods: (mode: 'full' | 'delta') =>
    invoke('youtube:syncVods', mode),

  onYouTubeVodsPage: (cb: (page: { items: unknown[] }) => void) => {
    const listener = (_e: unknown, page: { items: unknown[] }) => cb(page)
    on('youtube:vods-page', listener)
    return () => { off('youtube:vods-page', listener) }
  },

  youtubeGetVideoById: (videoId: string) =>
    invoke('youtube:getVideoById', videoId),
  youtubeGetVideosByIds: (ids: string[]) =>
    invoke('youtube:getVideosByIds', ids),

  youtubeGetBroadcastById: (broadcastId: string) =>
    invoke('youtube:getBroadcastById', broadcastId),

  youtubeGetCategories: (regionCode?: string) =>
    invoke('youtube:getCategories', regionCode),

  youtubeUpdateVideo: (
    videoId: string,
    title: string,
    description: string,
    tags: string[],
    categoryId?: string,
  ) => invoke('youtube:updateVideo', videoId, title, description, tags, categoryId),

  youtubeValidateToken: () =>
    invoke('youtube:validateToken'),

  youtubeGetQualifyingThumbnails: (paths: string[]) =>
    invoke('youtube:getQualifyingThumbnails', paths),

  youtubeUploadThumbnail: (videoId: string, imagePath: string) =>
    invoke('youtube:uploadThumbnail', videoId, imagePath),

  youtubeUpdateBroadcast: (
    broadcastId: string,
    snippet: { title: string; description: string; scheduledStartTime?: string },
    tags: string[],
    categoryId?: string,
  ) => invoke('youtube:updateBroadcast', broadcastId, snippet, tags, categoryId),

  youtubeUpdateBroadcastStatus: (
    broadcastId: string,
    privacyStatus: 'public' | 'unlisted' | 'private',
  ) => invoke('youtube:updateBroadcastStatus', broadcastId, privacyStatus),
  youtubeUpdateVideoStatus: (
    videoId: string,
    privacyStatus: 'public' | 'unlisted' | 'private',
  ) => invoke('youtube:updateVideoStatus', videoId, privacyStatus),

  youtubeDeleteVideo: (videoId: string) =>
    invoke('youtube:deleteVideo', videoId),

  // ── YouTube Templates ─────────────────────────────────────────────────────
  getYTTitleTemplates: () => invoke('store:getYTTitleTemplates'),
  setYTTitleTemplates: (v: any[]) => invoke('store:setYTTitleTemplates', v),
  getYTDescriptionTemplates: () => invoke('store:getYTDescriptionTemplates'),
  setYTDescriptionTemplates: (v: any[]) => invoke('store:setYTDescriptionTemplates', v),
  getYTTagTemplates: () => invoke('store:getYTTagTemplates'),
  setYTTagTemplates: (v: any[]) => invoke('store:setYTTagTemplates', v),

  getTwitchTagTemplates: () => invoke('store:getTwitchTagTemplates'),
  setTwitchTagTemplates: (v: any[]) => invoke('store:setTwitchTagTemplates', v),
  getStreamTypeTags: (): Promise<Record<string, string>> => invoke('store:getStreamTypeTags'),
  setStreamTypeTags: (v: Record<string, string>) => invoke('store:setStreamTypeTags', v),
  getStreamTypeTextures: (): Promise<Record<string, string>> => invoke('store:getStreamTypeTextures'),
  setStreamTypeTextures: (v: Record<string, string>) => invoke('store:setStreamTypeTextures', v),
  getGameTagsLinks: (): Promise<Record<string, string>> => invoke('store:getGameTagsLinks'),
  setGameTagsLinks: (v: Record<string, string>) => invoke('store:setGameTagsLinks', v),

  // ── Twitch ────────────────────────────────────────────────────────────────
  twitchGetStatus: () =>
    invoke('twitch:getStatus'),

  twitchConnect: () =>
    invoke('twitch:connect'),

  twitchDisconnect: () =>
    invoke('twitch:disconnect'),

  // Fired by main after a successful OAuth exchange / a disconnect, so
  // mounted pages track connection state live — same pattern as the
  // onYouTubeConnected/onYouTubeDisconnected pair.
  onTwitchConnected: (callback: () => void) => {
    const handler = () => callback()
    on('twitch:connected', handler)
    return () => off('twitch:connected', handler)
  },

  onTwitchDisconnected: (callback: () => void) => {
    const handler = () => callback()
    on('twitch:disconnected', handler)
    return () => off('twitch:disconnected', handler)
  },

  twitchUpdateChannel: (title: string, gameName?: string, tags?: string[]) =>
    invoke('twitch:updateChannel', title, gameName, tags),

  twitchGetChannel: () =>
    invoke('twitch:getChannel'),

  // ── Video Popup ───────────────────────────────────────────────────────────
  // Sizes, places, and shows the pop-out window. The page opens that window
  // itself and hands it the picture first (lib/popoutWindow.ts); the answer
  // is false when there is no window to show.
  openVideoPopup: (videoWidth: number, videoHeight: number, cropMode?: string, cropX?: number): Promise<boolean> =>
    invoke('popup:open', videoWidth, videoHeight, cropMode, cropX),

  closeVideoPopup: () =>
    invoke('popup:close'),

  setCropPopup: (videoWidth: number, videoHeight: number, cropMode: string, cropX: number) =>
    invoke('popup:setcrop', videoWidth, videoHeight, cropMode, cropX),

  onVideoPopupClosed: (callback: () => void) => {
    const handler = () => callback()
    on('popup:closed', handler)
    return () => off('popup:closed', handler)
  },


  // ── Window Controls ───────────────────────────────────────────────────────
  windowMinimize: () => ipcRenderer.send('window:minimize'),
  windowMaximize: () => ipcRenderer.send('window:maximize'),
  windowClose: () => ipcRenderer.send('window:close'),
  // The color of the border Windows draws around the window ('#rrggbb').
  setWindowBorderColor: (color: string) => ipcRenderer.send('window:borderColor', color),
  // The color of the window's own background, which shows before the page has loaded ('#rrggbb').
  setWindowBackgroundColor: (color: string) => ipcRenderer.send('window:backgroundColor', color),
  windowMinimizeToTray: () => ipcRenderer.send('window:minimizeToTray'),
  // Native redo for the focused editable field (Ctrl/Cmd+Shift+Z parity).
  editRedo: () => ipcRenderer.send('edit:redo'),
  windowIsMaximized: (): Promise<boolean> => invoke('window:isMaximized'),
  onMaximizeChange: (cb: (maximized: boolean) => void) => {
    const handler = (_: Electron.IpcRendererEvent, val: boolean) => cb(val)
    on('window:maximizeChange', handler)
    return () => off('window:maximizeChange', handler)
  },

  // ── Quit confirmation ─────────────────────────────────────────────────────
  onConfirmQuit: (cb: (data: QuitBlockers) => void) => {
    const handler = (_: Electron.IpcRendererEvent, data: QuitBlockers) => cb(data)
    on('app:confirmQuit', handler)
    return () => off('app:confirmQuit', handler)
  },
  proceedQuit: () => ipcRenderer.send('app:proceedQuit'),
  // Ctrl+W, which the main process takes and hands on: close what the page
  // has open (APP-62, src/renderer/src/lib/escape.ts).
  onCloseOpenKey: (cb: () => void) => {
    const handler = (): void => cb()
    on('app:closeOpen', handler)
    return () => off('app:closeOpen', handler)
  },
  onZoomChanged: (cb: (data: { percent: number }) => void) => {
    const handler = (_: Electron.IpcRendererEvent, data: { percent: number }) => cb(data)
    on('app:zoomChanged', handler)
    return () => off('app:zoomChanged', handler)
  },

  // Mirrors the Settings draft's dirty state to main so the window-close
  // guard can warn about discarding it (window X / tray Quit / Alt+F4).
  setSettingsDirty: (dirty: boolean) => ipcRenderer.send('app:settingsDirty', dirty),

  // ── Startup settings ──────────────────────────────────────────────────────
  getStartupSettings: (): Promise<{ startWithWindows: boolean; startMinimized: boolean }> =>
    invoke('app:getStartupSettings'),
  /** Registers or clears the Windows login item; the flags themselves are
   *  saved through setConfig like every other setting. */
  setStartupSettings: (startWithWindows: boolean): Promise<void> =>
    invoke('app:setStartupSettings', startWithWindows),

  // ── Launcher ──────────────────────────────────────────────────────────────
  getLauncherGroups: () =>
    invoke('launcher:getGroups'),
  setLauncherGroups: (groups: any[]) =>
    invoke('launcher:setGroups', groups),
  launchGroup: (groupId: string) =>
    invoke('launcher:launchGroup', groupId),
  launchApp: (filePath: string) =>
    invoke('launcher:launchApp', filePath),
  getFileIcon: (filePath: string, fresh?: boolean) =>
    invoke('launcher:getFileIcon', filePath, fresh),
  getFavicon: (pageUrl: string) =>
    invoke('launcher:getFavicon', pageUrl),
  resolveShortcut: (filePath: string) =>
    invoke('launcher:resolveShortcut', filePath),
  getStartMenuPath: () =>
    invoke('launcher:getStartMenuPath'),

  // Fired by main when a TRAY-initiated group launch had failures — main
  // focuses the window and the renderer shows the error modal (rule: no OS
  // notifications; background failures surface in-app).
  onGroupLaunchFailed: (callback: (result: { groupName: string; launched: number; failed: { id: string; name: string; error: string }[] }) => void) => {
    const handler = (_e: unknown, result: { groupName: string; launched: number; failed: { id: string; name: string; error: string }[] }) => callback(result)
    on('launcher:groupLaunchFailed', handler)
    return () => off('launcher:groupLaunchFailed', handler)
  },

  // ── Dev tools ─────────────────────────────────────────────────────────────
  resetOnboarding: () => invoke('store:resetOnboarding'),

  // ── Claude AI ─────────────────────────────────────────────────────────────
  claudeGenerate: (field: string, context: Record<string, unknown>) =>
    invoke('claude:generate', { field, context }),
  claudeTestKey: (apiKey: string) =>
    invoke('claude:testKey', apiKey),
  claudeListModels: (apiKey: string) =>
    invoke('claude:listModels', apiKey),

  // ── Thumbnail Editor ──────────────────────────────────────────────────────
  thumbnailEnsureAssetsDir: (streamsDir: string) =>
    invoke('thumbnail:ensureAssetsDir', streamsDir),
  thumbnailListTemplates: (streamsDir: string) =>
    invoke('thumbnail:listTemplates', streamsDir),
  thumbnailSaveTemplate: (streamsDir: string, template: any, pngDataUrl?: string) =>
    invoke('thumbnail:saveTemplate', streamsDir, template, pngDataUrl),
  thumbnailDeleteTemplate: (streamsDir: string, templateId: string) =>
    invoke('thumbnail:deleteTemplate', streamsDir, templateId),
  thumbnailLoadCanvas: (folderPath: string, date: string, ordinal: number = 1) =>
    invoke('thumbnail:loadCanvas', folderPath, date, ordinal),
  thumbnailSaveCanvas: (folderPath: string, date: string, canvasFile: any, pngDataUrl: string | null, ordinal: number = 1) =>
    invoke('thumbnail:saveCanvas', folderPath, date, canvasFile, pngDataUrl, ordinal),
  /** List the ordinals of every SM-thumbnail variant present in the
   *  stream's folder. `[1]` for a legacy single-thumbnail stream, `[]`
   *  for none, `[1, 2]` for one + first alternative, etc. */
  thumbnailListVariants: (folderPath: string, date: string): Promise<number[]> =>
    invoke('thumbnail:listVariants', folderPath, date),
  thumbnailCacheAsset: (streamsDir: string, srcPath: string) =>
    invoke('thumbnail:cacheAsset', streamsDir, srcPath),
  thumbnailHashFile: (filePath: string): Promise<string | null> =>
    invoke('thumbnail:hashFile', filePath),
  thumbnailHashFiles: (filePaths: string[]): Promise<Record<string, string | null>> =>
    invoke('thumbnail:hashFiles', filePaths),
  thumbnailGetRecents: () =>
    invoke('thumbnail:getRecents'),
  thumbnailAddRecent: (entry: any) =>
    invoke('thumbnail:addRecent', entry),
  thumbnailRemoveRecent: (folderPath: string, date: string) =>
    invoke('thumbnail:removeRecent', folderPath, date),
  thumbnailClearRecents: () =>
    invoke('thumbnail:clearRecents'),
  playerGetRecents: () =>
    invoke('player:getRecents'),
  playerAddRecent: (entry: any) =>
    invoke('player:addRecent', entry),
  playerRemoveRecent: (filePath: string | string[]) =>
    invoke('player:removeRecent', filePath),
  playerClearRecents: () =>
    invoke('player:clearRecents'),
  thumbnailGetLastFont: () =>
    invoke('thumbnail:getLastFont'),
  thumbnailSetLastFont: (font: string) =>
    invoke('thumbnail:setLastFont', font),

  // Color palette (_palette.json beside _meta.json) + per-machine recent colors
  thumbnailGetPalette: (streamsDir: string) =>
    invoke('thumbnail:getPalette', streamsDir),
  thumbnailSetPalette: (streamsDir: string, swatches: { name?: string; color: string }[]) =>
    invoke('thumbnail:setPalette', streamsDir, swatches),
  thumbnailExportPalette: (filePath: string, swatches: { name?: string; color: string }[]) =>
    invoke('thumbnail:exportPalette', filePath, swatches),
  thumbnailImportPalette: (filePath: string) =>
    invoke('thumbnail:importPalette', filePath),
  thumbnailGetColorRecents: () =>
    invoke('thumbnail:getColorRecents'),
  thumbnailSetColorRecents: (entries: unknown[]) =>
    invoke('thumbnail:setColorRecents', entries),

  // ── Stream Relay ──────────────────────────────────────────────────────────
  // Localhost RTMP relay that forwards OBS/Aitum to YouTube. Subscriptions
  // (onRelayStatus / onRelayStats / etc.) return an unsubscribe function so
  // callers can clean up in React useEffect teardowns.
  streamRelayGetStatus: () =>
    invoke('stream-relay:get-status'),
  streamRelayEnable: () =>
    invoke('stream-relay:enable'),
  streamRelayDisable: () =>
    invoke('stream-relay:disable'),
  streamRelayReapplyConfig: () =>
    invoke('stream-relay:reapply-config'),
  streamRelayNetworkAddresses: () =>
    invoke('stream-relay:network-addresses'),
  onRelayStatus: (cb: (status: any) => void) => {
    const listener = (_: unknown, payload: any) => cb(payload)
    on('stream-relay:status', listener)
    return () => off('stream-relay:status', listener)
  },
  onRelayStats: (cb: (stats: any) => void) => {
    const listener = (_: unknown, payload: any) => cb(payload)
    on('stream-relay:stats', listener)
    return () => off('stream-relay:stats', listener)
  },
  onRelayStreamStarted: (cb: () => void) => {
    const listener = () => cb()
    on('stream-relay:stream-started', listener)
    return () => off('stream-relay:stream-started', listener)
  },
  onRelayStreamStopped: (cb: (payload: { code: number | null }) => void) => {
    const listener = (_: unknown, payload: any) => cb(payload)
    on('stream-relay:stream-stopped', listener)
    return () => off('stream-relay:stream-stopped', listener)
  },
  onRelayError: (cb: (msg: string) => void) => {
    const listener = (_: unknown, payload: any) => cb(payload)
    on('stream-relay:error', listener)
    return () => off('stream-relay:error', listener)
  },
  streamRelayGetUpcomingBroadcasts: (force?: boolean) =>
    invoke('stream-relay:get-upcoming-broadcasts', force ?? false),
  streamRelayGetActiveBroadcast: () =>
    invoke('stream-relay:get-active-broadcast'),
  streamRelaySetActiveBroadcast: (broadcastId: string | null) =>
    invoke('stream-relay:set-active-broadcast', broadcastId),
  onRelayActiveBroadcastChanged: (cb: (result: any) => void) => {
    const listener = (_: unknown, payload: any) => cb(payload)
    on('stream-relay:active-changed', listener)
    return () => off('stream-relay:active-changed', listener)
  },
  onRelayUpcomingChanged: (cb: (list: any) => void) => {
    const listener = (_: unknown, payload: any) => cb(payload)
    on('stream-relay:upcoming-changed', listener)
    return () => off('stream-relay:upcoming-changed', listener)
  },
  onRelayLifecycle: (cb: (ev: any) => void) => {
    const listener = (_: unknown, payload: any) => cb(payload)
    on('stream-relay:lifecycle', listener)
    return () => off('stream-relay:lifecycle', listener)
  },

  // ── File utilities ────────────────────────────────────────────────────────
  // File.prototype.path was removed in Electron 34; use webUtils instead.
  getPathForFile: (file: File): string => webUtils.getPathForFile(file),

  // ── Shown paths ────────────────────────────────────────────────────
  // The user's folder in every spelling, asked once as the page loads, so a
  // path is shown without it from the first draw (lib/shownPath.ts).
  homeFolders
})
