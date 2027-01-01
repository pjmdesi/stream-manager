import { ipcRenderer, webUtils } from 'electron'
import { exposeToOwnPage } from './exposeApi'
import type { QuitBlockers } from '../shared/quitQuestion'
import { HOME_FOLDERS_QUESTION } from '../shared/homeFolder'

// Expose a typed API surface to the renderer process
exposeToOwnPage('api', {
  // ── Video ──────────────────────────────────────────────────────────────────
  probeFile: (filePath: string) =>
    ipcRenderer.invoke('video:probe', filePath),

  extractAudioTracks: (filePath: string, trackIndices?: number[]) =>
    ipcRenderer.invoke('video:extractTracks', filePath, trackIndices),

  getCachedAudioTracks: (filePath: string) =>
    ipcRenderer.invoke('video:getCachedTracks', filePath),

  cancelExtractAudioTracks: (trackIndex?: number) =>
    ipcRenderer.invoke('video:cancelExtract', trackIndex),

  cleanupTracks: (paths: string[]) =>
    ipcRenderer.invoke('video:cleanupTracks', paths),

  getWaveform: (filePath: string) =>
    ipcRenderer.invoke('video:getWaveform', filePath),

  clearAudioCache: () =>
    ipcRenderer.invoke('video:clearAudioCache'),

  getAudioCacheSize: () =>
    ipcRenderer.invoke('video:getAudioCacheSize'),

  getCacheDir: () =>
    ipcRenderer.invoke('video:getCacheDir'),

  getHelperCopy: () =>
    ipcRenderer.invoke('video:getHelperCopy'),

  getThumbnailCache: (filePath: string) =>
    ipcRenderer.invoke('video:getThumbnailCache', filePath),

  saveThumbnailFrame: (filePath: string, index: number, dataUrl: string) =>
    ipcRenderer.invoke('video:saveThumbnailFrame', filePath, index, dataUrl),

  finalizeThumbnailCache: (filePath: string, timecodes: number[]) =>
    ipcRenderer.invoke('video:finalizeThumbnailCache', filePath, timecodes),

  getKeystoneThumbnail: (filePath: string) =>
    ipcRenderer.invoke('video:getKeystoneThumbnail', filePath),

  saveKeystoneThumbnail: (filePath: string, dataUrl: string) =>
    ipcRenderer.invoke('video:saveKeystoneThumbnail', filePath, dataUrl),

  onExtractProgress: (
    callback: (data: { trackIndex: number; percent: number }) => void
  ) => {
    const handler = (_event: Electron.IpcRendererEvent, data: any) => callback(data)
    ipcRenderer.on('video:extractProgress', handler)
    return () => ipcRenderer.removeListener('video:extractProgress', handler)
  },

  // ── Files ──────────────────────────────────────────────────────────────────
  openFileDialog: (options?: Electron.OpenDialogOptions & { startIn?: 'downloads' }) =>
    ipcRenderer.invoke('files:openFileDialog', options),

  saveFileDialog: (options?: Electron.SaveDialogOptions) =>
    ipcRenderer.invoke('files:saveFileDialog', options),

  openDirectoryDialog: (options?: { defaultPath?: string }) =>
    ipcRenderer.invoke('files:openDirectoryDialog', options),

  moveFile: (src: string, dest: string) =>
    ipcRenderer.invoke('files:move', src, dest),

  copyFile: (src: string, dest: string) =>
    ipcRenderer.invoke('files:copy', src, dest),

  renameFile: (filePath: string, newName: string) =>
    ipcRenderer.invoke('files:rename', filePath, newName),

  deleteFile: (filePath: string) =>
    ipcRenderer.invoke('files:delete', filePath),

  listFiles: (dir: string) =>
    ipcRenderer.invoke('files:list', dir),

  listFilesRecursive: (dir: string, maxDepth?: number) =>
    ipcRenderer.invoke('files:listRecursive', dir, maxDepth),

  fileExists: (filePath: string) =>
    ipcRenderer.invoke('files:exists', filePath),

  pathKinds: (paths: string[]) =>
    ipcRenderer.invoke('files:pathKinds', paths),

  mkdir: (dirPath: string) =>
    ipcRenderer.invoke('files:mkdir', dirPath),

  openUrl: (url: string) =>
    ipcRenderer.invoke('files:openUrl', url),

  openInExplorer: (filePath: string) =>
    ipcRenderer.invoke('files:openInExplorer', filePath),

  getLogsDir: () =>
    ipcRenderer.invoke('logs:getDir'),
  // The app log (IDEA-6): a page adds its errors and warnings to it, and
  // Settings opens the window that shows it.
  logToMain: (level: 'debug' | 'info' | 'warn' | 'error', text: string) =>
    ipcRenderer.send('log:fromPage', { level, text }),
  openAppLog: () =>
    ipcRenderer.send('log:open'),

  readFile: (filePath: string) =>
    ipcRenderer.invoke('files:readFile', filePath),

  saveScreenshot: (destPath: string, base64Data: string) =>
    ipcRenderer.invoke('files:saveScreenshot', destPath, base64Data),

  trashFile: (filePath: string) =>
    ipcRenderer.invoke('files:trashFile', filePath),

  importFilesIntoFolder: (paths: string[], destDir: string, mode: 'move' | 'copy'): Promise<{ imported: string[]; failed: { path: string; reason: string }[]; skipped: number }> =>
    ipcRenderer.invoke('files:importIntoFolder', paths, destDir, mode),

  getFileSizes: (paths: string[]) =>
    ipcRenderer.invoke('files:getFileSizes', paths),

  getNativeThumbnail: (filePath: string, size?: number) =>
    ipcRenderer.invoke('files:getNativeThumbnail', filePath, size),

  // Pre-scaled row thumbnail (STR-17): the cached small file's URL, or null
  // while it is being generated (onRowThumbReady announces it).
  getRowThumb: (filePath: string) =>
    ipcRenderer.invoke('files:getRowThumb', filePath),
  onRowThumbReady: (callback: (info: { path: string; url: string }) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, info: { path: string; url: string }) => callback(info)
    ipcRenderer.on('files:rowThumbReady', handler)
    return () => ipcRenderer.removeListener('files:rowThumbReady', handler)
  },

  checkLocalFiles: (filePaths: string[]) =>
    ipcRenderer.invoke('files:checkLocalFiles', filePaths),

  startCloudDownload: (filePath: string) =>
    ipcRenderer.invoke('files:startCloudDownload', filePath),

  // Diagnostic for cloud-placeholder detection — call from devtools:
  //   await window.api.debugFileAttrs('D:\\path\\to\\file.jpg')
  debugFileAttrs: (filePath: string): Promise<{ exists: boolean; raw: number; hex: string; flags: Record<string, boolean>; isLocalByMask: boolean }> =>
    ipcRenderer.invoke('files:debugFileAttrs', filePath),

  cancelCloudDownload: (filePath: string) =>
    ipcRenderer.invoke('files:cancelCloudDownload', filePath),

  // ── Cloud sync (offload to NAS / OneDrive / etc.) ──────────────────────────
  cloudSyncIsActive: (dir?: string): Promise<boolean> =>
    ipcRenderer.invoke('cloud-sync:is-active', dir),

  // ── Update check ───────────────────────────────────────────────────────────
  checkForUpdate: (force?: boolean): Promise<{
    current: string
    latest: string | null
    hasUpdate: boolean
    releaseUrl: string | null
    releaseNotes: string | null
  }> => ipcRenderer.invoke('update:check', force ?? false),

  // Non-null only in dev runs from a git checkout — packaged builds have no
  // .git, so the renderer's branch badge is impossible in a release build.
  getGitBranch: (): Promise<string | null> =>
    ipcRenderer.invoke('app:getGitBranch'),

  // Fired at the EXISTING instance when a second dev launch was blocked by
  // the single-instance lock, so it can explain why no new window appeared.
  onSecondInstanceBlocked: (callback: () => void) => {
    const handler = () => callback()
    ipcRenderer.on('app:secondInstanceBlocked', handler)
    return () => ipcRenderer.removeListener('app:secondInstanceBlocked', handler)
  },

  cloudSyncOffload: (paths: string[], batchId: string): Promise<void> =>
    ipcRenderer.invoke('cloud-sync:offload', paths, batchId),

  cloudSyncCancelOffload: (): Promise<void> =>
    ipcRenderer.invoke('cloud-sync:cancel-offload'),

  cloudSyncPin: (paths: string[], batchId: string): Promise<void> =>
    ipcRenderer.invoke('cloud-sync:pin', paths, batchId),

  cloudSyncCancelPin: (): Promise<void> =>
    ipcRenderer.invoke('cloud-sync:cancel-pin'),

  onCloudSyncProgress: (
    callback: (event:
      | { type: 'init'; direction: 'offload' | 'hydrate'; batchId: string; eligible: string[]; skippedProtected: string[] }
      | { type: 'item'; direction: 'offload' | 'hydrate'; batchId: string; path: string; status: 'running' | 'done' | 'already-offline' | 'already-local' | 'failed' | 'cancelled' | 'not-synced' | 'cloud-incomplete'; reason?: string }
      | { type: 'complete'; direction: 'offload' | 'hydrate'; batchId: string; ok: number; failed: number; alreadyOffline?: number; alreadyLocal?: number; cancelled: boolean }
    ) => void
  ) => {
    const handler = (_e: Electron.IpcRendererEvent, data: any) => callback(data)
    ipcRenderer.on('cloud-sync:progress', handler)
    return () => ipcRenderer.removeListener('cloud-sync:progress', handler)
  },

  onCloudDownloadDone: (callback: (filePath: string) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, filePath: string) => callback(filePath)
    ipcRenderer.on('files:cloudDownloadDone', handler)
    return () => ipcRenderer.removeListener('files:cloudDownloadDone', handler)
  },

  listFileNames: (dirPath: string) =>
    ipcRenderer.invoke('files:listNames', dirPath),

  // ── File Watcher ───────────────────────────────────────────────────────────
  startWatcher: (rules: any[]) =>
    ipcRenderer.invoke('watcher:start', rules),

  stopWatcher: () =>
    ipcRenderer.invoke('watcher:stop'),

  onFileMatched: (callback: (event: any) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: any) => callback(data)
    ipcRenderer.on('watcher:fileMatched', handler)
    return () => ipcRenderer.removeListener('watcher:fileMatched', handler)
  },

  cancelWatcherEvent: (eventId: string) =>
    ipcRenderer.invoke('watcher:cancelEvent', eventId),

  // ── Templates ─────────────────────────────────────────────────────────────
  getTemplates: () =>
    ipcRenderer.invoke('templates:getAll'),

  saveTemplate: (template: any) =>
    ipcRenderer.invoke('templates:save', template),

  deleteTemplate: (id: string) =>
    ipcRenderer.invoke('templates:delete', id),

  applyTemplate: (templateId: string, basePath: string, variables: Record<string, string>) =>
    ipcRenderer.invoke('templates:apply', templateId, basePath, variables),

  // ── Themes of the user's own ──────────────────────────────────────────────
  listThemes: () =>
    ipcRenderer.invoke('themes:list'),

  writeTheme: (id: string, text: string, replace: boolean) =>
    ipcRenderer.invoke('themes:write', id, text, replace),

  deleteTheme: (id: string) =>
    ipcRenderer.invoke('themes:delete', id),

  pickThemeImport: () =>
    ipcRenderer.invoke('themes:pickImport'),

  exportTheme: (id: string, suggestedName: string) =>
    ipcRenderer.invoke('themes:export', id, suggestedName),

  // ── Converter ─────────────────────────────────────────────────────────────
  getBuiltinPresets: () =>
    ipcRenderer.invoke('converter:getBuiltinPresets'),

  checkEncoderAvailable: (name: string) =>
    ipcRenderer.invoke('converter:checkEncoderAvailable', name),

  describeEncoder: (ffmpegArgs: string) =>
    ipcRenderer.invoke('converter:describeEncoder', ffmpegArgs),

  checkAlreadyArchived: (paths: string[]): Promise<string[]> =>
    ipcRenderer.invoke('converter:checkAlreadyArchived', paths),

  detectAvailableEncoders: () =>
    ipcRenderer.invoke('converter:detectAvailableEncoders'),

  importPreset: (filePath: string) =>
    ipcRenderer.invoke('converter:importPreset', filePath),

  getImportedPresets: () =>
    ipcRenderer.invoke('converter:getImportedPresets'),

  deleteImportedPreset: (id: string) =>
    ipcRenderer.invoke('converter:deleteImportedPreset', id),

  renameImportedPreset: (id: string, newName: string) =>
    ipcRenderer.invoke('converter:renameImportedPreset', id, newName),

  saveCustomPreset: (preset: any) =>
    ipcRenderer.invoke('converter:saveCustomPreset', preset),

  addToQueue: (job: any) =>
    ipcRenderer.invoke('converter:addToQueue', job),

  addQueuedGroup: (jobs: any[]) =>
    ipcRenderer.invoke('converter:addQueuedGroup', jobs),

  addClipToQueue: (params: any) =>
    ipcRenderer.invoke('converter:addClipToQueue', params),

  cancelJob: (jobId: string) =>
    ipcRenderer.invoke('converter:cancelJob', jobId),

  cancelJobGroup: (groupId: string) =>
    ipcRenderer.invoke('converter:cancelGroup', groupId),

  cancelAllJobs: () =>
    ipcRenderer.invoke('converter:cancelAll'),

  getFfmpegChildren: () =>
    ipcRenderer.invoke('app:ffmpegChildren'),

  startQueuedJob: (jobId: string) =>
    ipcRenderer.invoke('converter:startQueued', jobId),

  pauseJob: (jobId: string) =>
    ipcRenderer.invoke('converter:pauseJob', jobId),

  resumeJob: (jobId: string) =>
    ipcRenderer.invoke('converter:resumeJob', jobId),

  getJobs: () =>
    ipcRenderer.invoke('converter:getJobs'),

  removeJob: (jobId: string) =>
    ipcRenderer.invoke('converter:removeJob', jobId),

  resolveKeptOutput: (jobId: string, action: 'replace' | 'discard') =>
    ipcRenderer.invoke('converter:resolveKeptOutput', jobId, action),

  isPathInUseByConverter: (filePath: string) =>
    ipcRenderer.invoke('converter:isPathInUse', filePath),
  isFolderInUseByConverter: (folderPath: string) =>
    ipcRenderer.invoke('converter:isFolderInUse', folderPath),

  onJobProgress: (callback: (data: { jobId: string; percent: number }) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: any) => callback(data)
    ipcRenderer.on('converter:jobProgress', handler)
    return () => ipcRenderer.removeListener('converter:jobProgress', handler)
  },

  // ── Conversion history (CONV-6) ────────────────────────────
  /** Every job the conversion log holds, newest first. */
  getConversionHistory: () =>
    ipcRenderer.invoke('conversionHistory:list'),
  /** Which of these files are still there. */
  conversionHistoryFilesExist: (paths: string[]): Promise<Record<string, boolean>> =>
    ipcRenderer.invoke('conversionHistory:exists', paths),
  /** A job began or ended, or a kept output was settled. */
  onConversionHistoryChanged: (callback: () => void) => {
    const handler = (): void => callback()
    ipcRenderer.on('conversionHistory:changed', handler)
    return () => ipcRenderer.removeListener('conversionHistory:changed', handler)
  },

  onJobComplete: (callback: (data: { jobId: string; outputPath: string }) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: any) => callback(data)
    ipcRenderer.on('converter:jobComplete', handler)
    return () => ipcRenderer.removeListener('converter:jobComplete', handler)
  },

  onJobError: (callback: (data: { jobId: string; error: string }) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: any) => callback(data)
    ipcRenderer.on('converter:jobError', handler)
    return () => ipcRenderer.removeListener('converter:jobError', handler)
  },

  onJobAdded: (callback: (job: any) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: any) => callback(data)
    ipcRenderer.on('converter:jobAdded', handler)
    return () => ipcRenderer.removeListener('converter:jobAdded', handler)
  },

  onJobUpdated: (callback: (job: any) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: any) => callback(data)
    ipcRenderer.on('converter:jobUpdated', handler)
    return () => ipcRenderer.removeListener('converter:jobUpdated', handler)
  },

  onJobStatus: (callback: (data: { jobId: string; status: string }) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: any) => callback(data)
    ipcRenderer.on('converter:jobStatus', handler)
    return () => ipcRenderer.removeListener('converter:jobStatus', handler)
  },

  // ── Store ─────────────────────────────────────────────────────────────────
  getConfig: () =>
    ipcRenderer.invoke('store:getConfig'),

  setConfig: (config: any) =>
    ipcRenderer.invoke('store:setConfig', config),

  onConfigChanged: (callback: () => void) => {
    const handler = () => callback()
    ipcRenderer.on('config:changed', handler)
    return () => ipcRenderer.removeListener('config:changed', handler)
  },

  getWatchRules: () =>
    ipcRenderer.invoke('store:getWatchRules'),

  setWatchRules: (rules: any[]) =>
    ipcRenderer.invoke('store:setWatchRules', rules),

  // ── Streams ───────────────────────────────────────────────────────────────
  listStreams: (dir: string, mode?: 'folder-per-stream' | 'dump-folder', opts?: { light?: boolean; join?: boolean }) =>
    ipcRenderer.invoke('streams:list', dir, mode, opts),

  /** Scoped single-stream fetch for targeted streams:changed events.
   *  Folder-per-stream mode only; null = stream gone (splice it out). */
  listStreamOne: (dir: string, streamKey: string) =>
    ipcRenderer.invoke('streams:listOne', dir, streamKey),

  streamsGetLinkedYouTubeIds: (): Promise<string[]> =>
    ipcRenderer.invoke('streams:getLinkedYouTubeIds'),

  detectStreamStructure: (dir: string) =>
    ipcRenderer.invoke('streams:detectStructure', dir),

  writeStreamMeta: (folderPath: string, meta: any, metaKey?: string) =>
    ipcRenderer.invoke('streams:writeMeta', folderPath, meta, metaKey),

  updateStreamMeta: (folderPath: string, partial: any, metaKey?: string) =>
    ipcRenderer.invoke('streams:updateMeta', folderPath, partial, metaKey),

  backfillThumbnailHashes: (dir: string, mode?: 'folder-per-stream' | 'dump-folder') =>
    ipcRenderer.invoke('streams:backfillThumbnailHashes', dir, mode),

  saveClipDraft: (folderPath: string, draft: any, metaKey?: string) =>
    ipcRenderer.invoke('clipDraft:save', folderPath, draft, metaKey),

  saveNewClipDraft: (folderPath: string, draft: any, metaKey?: string): Promise<string> =>
    ipcRenderer.invoke('clipDraft:saveNew', folderPath, draft, metaKey),

  deleteClipDraft: (folderPath: string, draftId: string, metaKey?: string) =>
    ipcRenderer.invoke('clipDraft:delete', folderPath, draftId, metaKey),

  saveVideoMarkers: (folderPath: string, videoKey: string, markers: any[], metaKey?: string) =>
    ipcRenderer.invoke('videoMarkers:save', folderPath, videoKey, markers, metaKey),

  backfillVideoFlags: (folderPath: string, videoPaths: string[], metaKey?: string): Promise<Array<{ path: string; archived: boolean; converted: boolean }>> =>
    ipcRenderer.invoke('videoMap:backfillFlags', folderPath, videoPaths, metaKey),

  /** Sets by hand whether a video is a recording ('full') or a plain video
   *  ('video'); answers whether it was written (STR-63). */
  setVideoKind: (folderPath: string, videoPath: string, kind: 'full' | 'video', metaKey?: string): Promise<boolean> =>
    ipcRenderer.invoke('videoMap:setKind', folderPath, videoPath, kind, metaKey),

  clipTagExport: (folderPath: string, outputFilename: string, sourceName: string, clipState: any, draftId?: string | null, metaKey?: string) =>
    ipcRenderer.invoke('clip:tagExport', folderPath, outputFilename, sourceName, clipState, draftId, metaKey),

  createStreamFolder: (parentDir: string, date: string, meta?: any, prevEpisodeFolderPath?: string, mode?: 'folder-per-stream' | 'dump-folder', sourceThumbName?: string) =>
    ipcRenderer.invoke('streams:createFolder', parentDir, date, meta, prevEpisodeFolderPath, mode, sourceThumbName),


  listFilesForDate: (dir: string, date: string) =>
    ipcRenderer.invoke('streams:listFilesForDate', dir, date),

  getLibrarySize: (dir: string, mode?: 'folder-per-stream' | 'dump-folder', cloud?: boolean) =>
    ipcRenderer.invoke('streams:librarySize', dir, mode, cloud),

  deleteStreamFiles: (dir: string, date: string) =>
    ipcRenderer.invoke('streams:deleteStreamFiles', dir, date),

  watchStreamsDir: (dir: string, mode?: 'folder-per-stream' | 'dump-folder') =>
    ipcRenderer.invoke('streams:watchDir', dir, mode),

  unwatchStreamsDir: () =>
    ipcRenderer.invoke('streams:unwatchDir'),

  onStreamsChanged: (callback: (info?: { quiet?: boolean; streamKeys?: string[] }) => void) => {
    // `quiet` marks main's deferred echo fires — reload data, skip the
    // thumbnail cache-bust flash. `streamKeys` scopes the change to
    // specific streams (relativePath keys) — consumers may reload just
    // those; absent = structural change, full reload. Both absent on
    // plain events.
    const handler = (_e: unknown, info?: { quiet?: boolean; streamKeys?: string[] }) => callback(info)
    ipcRenderer.on('streams:changed', handler)
    return () => ipcRenderer.removeListener('streams:changed', handler)
  },

  getMetaHealth: () =>
    ipcRenderer.invoke('streams:getMetaHealth'),

  onMetaHealth: (callback: (health: { ok: boolean; kind?: 'locked' | 'corrupt'; detail?: string; note?: { kind: 'restored'; from: string; at: string } }) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, health: { ok: boolean; kind?: 'locked' | 'corrupt'; detail?: string; note?: { kind: 'restored'; from: string; at: string } }) => callback(health)
    ipcRenderer.on('streams:metaHealth', handler)
    return () => ipcRenderer.removeListener('streams:metaHealth', handler)
  },

  dismissMetaNote: () =>
    ipcRenderer.invoke('streams:dismissMetaNote'),

  previewReschedule: (folderPath: string, oldDate: string, newDate: string) =>
    ipcRenderer.invoke('streams:previewReschedule', folderPath, oldDate, newDate),

  rescheduleStream: (folderPath: string, oldDate: string, newDate: string) =>
    ipcRenderer.invoke('streams:reschedule', folderPath, oldDate, newDate),

  deleteStreamFolder: (folderPath: string) =>
    ipcRenderer.invoke('streams:deleteFolder', folderPath),

  removeStreamOrphans: (streamsDir: string, folderNames: string[]) =>
    ipcRenderer.invoke('streams:removeOrphans', streamsDir, folderNames),

  convertDumpFolder: (dirPath: string) =>
    ipcRenderer.invoke('streams:convertDumpFolder', dirPath),

  undoConvertDumpFolder: (manifest: { moves: { from: string; to: string }[]; createdFolders: string[] }) =>
    ipcRenderer.invoke('streams:undoConvertDumpFolder', manifest),

  // ── Combine ───────────────────────────────────────────────────────────────
  combineFiles: (files: string[], outputPath: string, totalDurationSec: number) =>
    ipcRenderer.invoke('combine:run', files, outputPath, totalDurationSec),

  cancelCombine: () =>
    ipcRenderer.invoke('combine:cancel'),

  pauseCombine: () =>
    ipcRenderer.invoke('combine:pause'),

  resumeCombine: () =>
    ipcRenderer.invoke('combine:resume'),

  onCombineProgress: (callback: (data: { percent: number; outputBytes?: number }) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: any) => callback(data)
    ipcRenderer.on('combine:progress', handler)
    return () => ipcRenderer.removeListener('combine:progress', handler)
  },

  // ── YouTube ───────────────────────────────────────────────────────────────
  youtubeGetStatus: () =>
    ipcRenderer.invoke('youtube:getStatus'),

  youtubeGetQuotaState: () =>
    ipcRenderer.invoke('youtube:getQuotaState'),

  // Dev-only: forcibly mark quota as exceeded so the renderer's outage
  // banner + all gated calls behave as if YouTube returned a quota
  // 403. Returns the resulting state after applying the change.
  youtubeSetForcedQuotaExceeded: (forced: boolean) =>
    ipcRenderer.invoke('youtube:setForcedQuotaExceeded', forced),
  youtubeGetForcedQuotaExceeded: (): Promise<boolean> =>
    ipcRenderer.invoke('youtube:getForcedQuotaExceeded'),

  // Pushed by the main process when quota state changes (mark or
  // auto-clear). Callback receives the same shape as `getQuotaState`.
  onYouTubeQuotaChanged: (cb: (state: { exceeded: boolean; resetsAt: string | null; used: number; limit: number }) => void) => {
    const listener = (_e: unknown, state: { exceeded: boolean; resetsAt: string | null; used: number; limit: number }) => cb(state)
    ipcRenderer.on('youtube:quota-changed', listener)
    return () => { ipcRenderer.removeListener('youtube:quota-changed', listener) }
  },

  youtubeGetChannelId: (): Promise<string> =>
    ipcRenderer.invoke('youtube:getChannelId'),
  youtubeListChannelVideos: () =>
    ipcRenderer.invoke('youtube:listChannelVideos'),
  youtubeDownloadThumbnail: (targetDir: string, url: string): Promise<{ filename: string; hash: string } | null> =>
    ipcRenderer.invoke('youtube:downloadThumbnail', targetDir, url),

  youtubeConnect: () =>
    ipcRenderer.invoke('youtube:connect'),

  // Fired by main right after a successful OAuth exchange, so mounted pages
  // can bootstrap their YouTube data live instead of requiring a restart.
  onYouTubeConnected: (callback: () => void) => {
    const handler = () => callback()
    ipcRenderer.on('youtube:connected', handler)
    return () => ipcRenderer.removeListener('youtube:connected', handler)
  },

  youtubeDisconnect: () =>
    ipcRenderer.invoke('youtube:disconnect'),

  onYouTubeDisconnected: (callback: () => void) => {
    const handler = () => callback()
    ipcRenderer.on('youtube:disconnected', handler)
    return () => ipcRenderer.removeListener('youtube:disconnected', handler)
  },

  youtubeGetVideoStatuses: (videoIds: string[]) =>
    ipcRenderer.invoke('youtube:getVideoStatuses', videoIds),

  youtubeGetVideoStatusCache: () =>
    ipcRenderer.invoke('youtube:getVideoStatusCache'),

  netCheckInternet: () =>
    ipcRenderer.invoke('net:checkInternet'),

  youtubeCheckBroadcastsAreLive: (broadcastIds: string[]) =>
    ipcRenderer.invoke('youtube:checkBroadcastsAreLive', broadcastIds),

  youtubeGetBroadcasts: () =>
    ipcRenderer.invoke('youtube:getBroadcasts'),

  youtubeCreateBroadcast: (params: { title: string; description: string; scheduledStartTime: string; privacyStatus: 'public' | 'unlisted' | 'private' }) =>
    ipcRenderer.invoke('youtube:createBroadcast', params),

  youtubeGetDefaultStreamKey: () =>
    ipcRenderer.invoke('youtube:getDefaultStreamKey'),

  youtubeGetCompletedBroadcasts: () =>
    ipcRenderer.invoke('youtube:getCompletedBroadcasts'),

  // The link picker's VOD list (STR-39): the on-disk copy, a sync that
  // streams pages through `onYouTubeVodsPage` while it runs, and that
  // page event.
  youtubeGetVodCache: () =>
    ipcRenderer.invoke('youtube:getVodCache'),

  youtubeSyncVods: (mode: 'full' | 'delta') =>
    ipcRenderer.invoke('youtube:syncVods', mode),

  onYouTubeVodsPage: (cb: (page: { items: unknown[] }) => void) => {
    const listener = (_e: unknown, page: { items: unknown[] }) => cb(page)
    ipcRenderer.on('youtube:vods-page', listener)
    return () => { ipcRenderer.removeListener('youtube:vods-page', listener) }
  },

  youtubeGetVideoById: (videoId: string) =>
    ipcRenderer.invoke('youtube:getVideoById', videoId),
  youtubeGetVideosByIds: (ids: string[]) =>
    ipcRenderer.invoke('youtube:getVideosByIds', ids),

  youtubeGetBroadcastById: (broadcastId: string) =>
    ipcRenderer.invoke('youtube:getBroadcastById', broadcastId),

  youtubeGetCategories: (regionCode?: string) =>
    ipcRenderer.invoke('youtube:getCategories', regionCode),

  youtubeUpdateVideo: (
    videoId: string,
    title: string,
    description: string,
    tags: string[],
    categoryId?: string,
  ) => ipcRenderer.invoke('youtube:updateVideo', videoId, title, description, tags, categoryId),

  youtubeValidateToken: () =>
    ipcRenderer.invoke('youtube:validateToken'),

  youtubeGetQualifyingThumbnails: (paths: string[]) =>
    ipcRenderer.invoke('youtube:getQualifyingThumbnails', paths),

  youtubeUploadThumbnail: (videoId: string, imagePath: string) =>
    ipcRenderer.invoke('youtube:uploadThumbnail', videoId, imagePath),

  youtubeUpdateBroadcast: (
    broadcastId: string,
    snippet: { title: string; description: string; scheduledStartTime?: string },
    tags: string[],
    categoryId?: string,
  ) => ipcRenderer.invoke('youtube:updateBroadcast', broadcastId, snippet, tags, categoryId),

  youtubeUpdateBroadcastStatus: (
    broadcastId: string,
    privacyStatus: 'public' | 'unlisted' | 'private',
  ) => ipcRenderer.invoke('youtube:updateBroadcastStatus', broadcastId, privacyStatus),
  youtubeUpdateVideoStatus: (
    videoId: string,
    privacyStatus: 'public' | 'unlisted' | 'private',
  ) => ipcRenderer.invoke('youtube:updateVideoStatus', videoId, privacyStatus),

  youtubeDeleteVideo: (videoId: string) =>
    ipcRenderer.invoke('youtube:deleteVideo', videoId),

  // ── YouTube Templates ─────────────────────────────────────────────────────
  getYTTitleTemplates: () => ipcRenderer.invoke('store:getYTTitleTemplates'),
  setYTTitleTemplates: (v: any[]) => ipcRenderer.invoke('store:setYTTitleTemplates', v),
  getYTDescriptionTemplates: () => ipcRenderer.invoke('store:getYTDescriptionTemplates'),
  setYTDescriptionTemplates: (v: any[]) => ipcRenderer.invoke('store:setYTDescriptionTemplates', v),
  getYTTagTemplates: () => ipcRenderer.invoke('store:getYTTagTemplates'),
  setYTTagTemplates: (v: any[]) => ipcRenderer.invoke('store:setYTTagTemplates', v),

  getTwitchTagTemplates: () => ipcRenderer.invoke('store:getTwitchTagTemplates'),
  setTwitchTagTemplates: (v: any[]) => ipcRenderer.invoke('store:setTwitchTagTemplates', v),
  getStreamTypeTags: (): Promise<Record<string, string>> => ipcRenderer.invoke('store:getStreamTypeTags'),
  setStreamTypeTags: (v: Record<string, string>) => ipcRenderer.invoke('store:setStreamTypeTags', v),
  getStreamTypeTextures: (): Promise<Record<string, string>> => ipcRenderer.invoke('store:getStreamTypeTextures'),
  setStreamTypeTextures: (v: Record<string, string>) => ipcRenderer.invoke('store:setStreamTypeTextures', v),
  getGameTagsLinks: (): Promise<Record<string, string>> => ipcRenderer.invoke('store:getGameTagsLinks'),
  setGameTagsLinks: (v: Record<string, string>) => ipcRenderer.invoke('store:setGameTagsLinks', v),

  // ── Twitch ────────────────────────────────────────────────────────────────
  twitchGetStatus: () =>
    ipcRenderer.invoke('twitch:getStatus'),

  twitchConnect: () =>
    ipcRenderer.invoke('twitch:connect'),

  twitchDisconnect: () =>
    ipcRenderer.invoke('twitch:disconnect'),

  // Fired by main after a successful OAuth exchange / a disconnect, so
  // mounted pages track connection state live — same pattern as the
  // onYouTubeConnected/onYouTubeDisconnected pair.
  onTwitchConnected: (callback: () => void) => {
    const handler = () => callback()
    ipcRenderer.on('twitch:connected', handler)
    return () => ipcRenderer.removeListener('twitch:connected', handler)
  },

  onTwitchDisconnected: (callback: () => void) => {
    const handler = () => callback()
    ipcRenderer.on('twitch:disconnected', handler)
    return () => ipcRenderer.removeListener('twitch:disconnected', handler)
  },

  twitchUpdateChannel: (title: string, gameName?: string, tags?: string[]) =>
    ipcRenderer.invoke('twitch:updateChannel', title, gameName, tags),

  twitchGetChannel: () =>
    ipcRenderer.invoke('twitch:getChannel'),

  // ── Video Popup ───────────────────────────────────────────────────────────
  // Sizes, places, and shows the pop-out window. The page opens that window
  // itself and hands it the picture first (lib/popoutWindow.ts); the answer
  // is false when there is no window to show.
  openVideoPopup: (videoWidth: number, videoHeight: number, cropMode?: string, cropX?: number): Promise<boolean> =>
    ipcRenderer.invoke('popup:open', videoWidth, videoHeight, cropMode, cropX),

  closeVideoPopup: () =>
    ipcRenderer.invoke('popup:close'),

  setCropPopup: (videoWidth: number, videoHeight: number, cropMode: string, cropX: number) =>
    ipcRenderer.invoke('popup:setcrop', videoWidth, videoHeight, cropMode, cropX),

  onVideoPopupClosed: (callback: () => void) => {
    const handler = () => callback()
    ipcRenderer.on('popup:closed', handler)
    return () => ipcRenderer.removeListener('popup:closed', handler)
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
  windowIsMaximized: (): Promise<boolean> => ipcRenderer.invoke('window:isMaximized'),
  onMaximizeChange: (cb: (maximized: boolean) => void) => {
    const handler = (_: Electron.IpcRendererEvent, val: boolean) => cb(val)
    ipcRenderer.on('window:maximizeChange', handler)
    return () => ipcRenderer.removeListener('window:maximizeChange', handler)
  },

  // ── Quit confirmation ─────────────────────────────────────────────────────
  onConfirmQuit: (cb: (data: QuitBlockers) => void) => {
    const handler = (_: Electron.IpcRendererEvent, data: QuitBlockers) => cb(data)
    ipcRenderer.on('app:confirmQuit', handler)
    return () => ipcRenderer.removeListener('app:confirmQuit', handler)
  },
  proceedQuit: () => ipcRenderer.send('app:proceedQuit'),
  // Ctrl+W, which the main process takes and hands on: close what the page
  // has open (APP-62, src/renderer/src/lib/escape.ts).
  onCloseOpenKey: (cb: () => void) => {
    const handler = (): void => cb()
    ipcRenderer.on('app:closeOpen', handler)
    return () => ipcRenderer.removeListener('app:closeOpen', handler)
  },
  onZoomChanged: (cb: (data: { percent: number }) => void) => {
    const handler = (_: Electron.IpcRendererEvent, data: { percent: number }) => cb(data)
    ipcRenderer.on('app:zoomChanged', handler)
    return () => ipcRenderer.removeListener('app:zoomChanged', handler)
  },

  // Mirrors the Settings draft's dirty state to main so the window-close
  // guard can warn about discarding it (window X / tray Quit / Alt+F4).
  setSettingsDirty: (dirty: boolean) => ipcRenderer.send('app:settingsDirty', dirty),

  // ── Startup settings ──────────────────────────────────────────────────────
  getStartupSettings: (): Promise<{ startWithWindows: boolean; startMinimized: boolean }> =>
    ipcRenderer.invoke('app:getStartupSettings'),
  /** Registers or clears the Windows login item; the flags themselves are
   *  saved through setConfig like every other setting. */
  setStartupSettings: (startWithWindows: boolean): Promise<void> =>
    ipcRenderer.invoke('app:setStartupSettings', startWithWindows),

  // ── Launcher ──────────────────────────────────────────────────────────────
  getLauncherGroups: () =>
    ipcRenderer.invoke('launcher:getGroups'),
  setLauncherGroups: (groups: any[]) =>
    ipcRenderer.invoke('launcher:setGroups', groups),
  launchGroup: (groupId: string) =>
    ipcRenderer.invoke('launcher:launchGroup', groupId),
  launchApp: (filePath: string) =>
    ipcRenderer.invoke('launcher:launchApp', filePath),
  getFileIcon: (filePath: string, fresh?: boolean) =>
    ipcRenderer.invoke('launcher:getFileIcon', filePath, fresh),
  getFavicon: (pageUrl: string) =>
    ipcRenderer.invoke('launcher:getFavicon', pageUrl),
  resolveShortcut: (filePath: string) =>
    ipcRenderer.invoke('launcher:resolveShortcut', filePath),
  getStartMenuPath: () =>
    ipcRenderer.invoke('launcher:getStartMenuPath'),

  // Fired by main when a TRAY-initiated group launch had failures — main
  // focuses the window and the renderer shows the error modal (rule: no OS
  // notifications; background failures surface in-app).
  onGroupLaunchFailed: (callback: (result: { groupName: string; launched: number; failed: { id: string; name: string; error: string }[] }) => void) => {
    const handler = (_e: unknown, result: { groupName: string; launched: number; failed: { id: string; name: string; error: string }[] }) => callback(result)
    ipcRenderer.on('launcher:groupLaunchFailed', handler)
    return () => ipcRenderer.removeListener('launcher:groupLaunchFailed', handler)
  },

  // ── Dev tools ─────────────────────────────────────────────────────────────
  resetOnboarding: () => ipcRenderer.invoke('store:resetOnboarding'),

  // ── Claude AI ─────────────────────────────────────────────────────────────
  claudeGenerate: (field: string, context: Record<string, unknown>) =>
    ipcRenderer.invoke('claude:generate', { field, context }),
  claudeTestKey: (apiKey: string) =>
    ipcRenderer.invoke('claude:testKey', apiKey),
  claudeListModels: (apiKey: string) =>
    ipcRenderer.invoke('claude:listModels', apiKey),

  // ── Thumbnail Editor ──────────────────────────────────────────────────────
  thumbnailEnsureAssetsDir: (streamsDir: string) =>
    ipcRenderer.invoke('thumbnail:ensureAssetsDir', streamsDir),
  thumbnailListTemplates: (streamsDir: string) =>
    ipcRenderer.invoke('thumbnail:listTemplates', streamsDir),
  thumbnailSaveTemplate: (streamsDir: string, template: any, pngDataUrl?: string) =>
    ipcRenderer.invoke('thumbnail:saveTemplate', streamsDir, template, pngDataUrl),
  thumbnailDeleteTemplate: (streamsDir: string, templateId: string) =>
    ipcRenderer.invoke('thumbnail:deleteTemplate', streamsDir, templateId),
  thumbnailLoadCanvas: (folderPath: string, date: string, ordinal: number = 1) =>
    ipcRenderer.invoke('thumbnail:loadCanvas', folderPath, date, ordinal),
  thumbnailSaveCanvas: (folderPath: string, date: string, canvasFile: any, pngDataUrl: string | null, ordinal: number = 1) =>
    ipcRenderer.invoke('thumbnail:saveCanvas', folderPath, date, canvasFile, pngDataUrl, ordinal),
  /** List the ordinals of every SM-thumbnail variant present in the
   *  stream's folder. `[1]` for a legacy single-thumbnail stream, `[]`
   *  for none, `[1, 2]` for one + first alternative, etc. */
  thumbnailListVariants: (folderPath: string, date: string): Promise<number[]> =>
    ipcRenderer.invoke('thumbnail:listVariants', folderPath, date),
  thumbnailCacheAsset: (streamsDir: string, srcPath: string) =>
    ipcRenderer.invoke('thumbnail:cacheAsset', streamsDir, srcPath),
  thumbnailHashFile: (filePath: string): Promise<string | null> =>
    ipcRenderer.invoke('thumbnail:hashFile', filePath),
  thumbnailHashFiles: (filePaths: string[]): Promise<Record<string, string | null>> =>
    ipcRenderer.invoke('thumbnail:hashFiles', filePaths),
  thumbnailGetRecents: () =>
    ipcRenderer.invoke('thumbnail:getRecents'),
  thumbnailAddRecent: (entry: any) =>
    ipcRenderer.invoke('thumbnail:addRecent', entry),
  thumbnailRemoveRecent: (folderPath: string, date: string) =>
    ipcRenderer.invoke('thumbnail:removeRecent', folderPath, date),
  thumbnailClearRecents: () =>
    ipcRenderer.invoke('thumbnail:clearRecents'),
  playerGetRecents: () =>
    ipcRenderer.invoke('player:getRecents'),
  playerAddRecent: (entry: any) =>
    ipcRenderer.invoke('player:addRecent', entry),
  playerRemoveRecent: (filePath: string | string[]) =>
    ipcRenderer.invoke('player:removeRecent', filePath),
  playerClearRecents: () =>
    ipcRenderer.invoke('player:clearRecents'),
  thumbnailGetLastFont: () =>
    ipcRenderer.invoke('thumbnail:getLastFont'),
  thumbnailSetLastFont: (font: string) =>
    ipcRenderer.invoke('thumbnail:setLastFont', font),

  // Color palette (_palette.json beside _meta.json) + per-machine recent colors
  thumbnailGetPalette: (streamsDir: string) =>
    ipcRenderer.invoke('thumbnail:getPalette', streamsDir),
  thumbnailSetPalette: (streamsDir: string, swatches: { name?: string; color: string }[]) =>
    ipcRenderer.invoke('thumbnail:setPalette', streamsDir, swatches),
  thumbnailExportPalette: (filePath: string, swatches: { name?: string; color: string }[]) =>
    ipcRenderer.invoke('thumbnail:exportPalette', filePath, swatches),
  thumbnailImportPalette: (filePath: string) =>
    ipcRenderer.invoke('thumbnail:importPalette', filePath),
  thumbnailGetColorRecents: () =>
    ipcRenderer.invoke('thumbnail:getColorRecents'),
  thumbnailSetColorRecents: (entries: unknown[]) =>
    ipcRenderer.invoke('thumbnail:setColorRecents', entries),

  // ── Stream Relay ──────────────────────────────────────────────────────────
  // Localhost RTMP relay that forwards OBS/Aitum to YouTube. Subscriptions
  // (onRelayStatus / onRelayStats / etc.) return an unsubscribe function so
  // callers can clean up in React useEffect teardowns.
  streamRelayGetStatus: () =>
    ipcRenderer.invoke('stream-relay:get-status'),
  streamRelayEnable: () =>
    ipcRenderer.invoke('stream-relay:enable'),
  streamRelayDisable: () =>
    ipcRenderer.invoke('stream-relay:disable'),
  streamRelayReapplyConfig: () =>
    ipcRenderer.invoke('stream-relay:reapply-config'),
  streamRelayNetworkAddresses: () =>
    ipcRenderer.invoke('stream-relay:network-addresses'),
  onRelayStatus: (cb: (status: any) => void) => {
    const listener = (_: unknown, payload: any) => cb(payload)
    ipcRenderer.on('stream-relay:status', listener)
    return () => ipcRenderer.removeListener('stream-relay:status', listener)
  },
  onRelayStats: (cb: (stats: any) => void) => {
    const listener = (_: unknown, payload: any) => cb(payload)
    ipcRenderer.on('stream-relay:stats', listener)
    return () => ipcRenderer.removeListener('stream-relay:stats', listener)
  },
  onRelayStreamStarted: (cb: () => void) => {
    const listener = () => cb()
    ipcRenderer.on('stream-relay:stream-started', listener)
    return () => ipcRenderer.removeListener('stream-relay:stream-started', listener)
  },
  onRelayStreamStopped: (cb: (payload: { code: number | null }) => void) => {
    const listener = (_: unknown, payload: any) => cb(payload)
    ipcRenderer.on('stream-relay:stream-stopped', listener)
    return () => ipcRenderer.removeListener('stream-relay:stream-stopped', listener)
  },
  onRelayError: (cb: (msg: string) => void) => {
    const listener = (_: unknown, payload: any) => cb(payload)
    ipcRenderer.on('stream-relay:error', listener)
    return () => ipcRenderer.removeListener('stream-relay:error', listener)
  },
  streamRelayGetUpcomingBroadcasts: (force?: boolean) =>
    ipcRenderer.invoke('stream-relay:get-upcoming-broadcasts', force ?? false),
  streamRelayGetActiveBroadcast: () =>
    ipcRenderer.invoke('stream-relay:get-active-broadcast'),
  streamRelaySetActiveBroadcast: (broadcastId: string | null) =>
    ipcRenderer.invoke('stream-relay:set-active-broadcast', broadcastId),
  onRelayActiveBroadcastChanged: (cb: (result: any) => void) => {
    const listener = (_: unknown, payload: any) => cb(payload)
    ipcRenderer.on('stream-relay:active-changed', listener)
    return () => ipcRenderer.removeListener('stream-relay:active-changed', listener)
  },
  onRelayUpcomingChanged: (cb: (list: any) => void) => {
    const listener = (_: unknown, payload: any) => cb(payload)
    ipcRenderer.on('stream-relay:upcoming-changed', listener)
    return () => ipcRenderer.removeListener('stream-relay:upcoming-changed', listener)
  },
  onRelayLifecycle: (cb: (ev: any) => void) => {
    const listener = (_: unknown, payload: any) => cb(payload)
    ipcRenderer.on('stream-relay:lifecycle', listener)
    return () => ipcRenderer.removeListener('stream-relay:lifecycle', listener)
  },

  // ── File utilities ────────────────────────────────────────────────────────
  // File.prototype.path was removed in Electron 34; use webUtils instead.
  getPathForFile: (file: File): string => webUtils.getPathForFile(file),

  // ── Shown paths ────────────────────────────────────────────────────
  // The user's folder in every spelling, asked once as the page loads, so a
  // path is shown without it from the first draw (lib/displayPath.ts).
  homeFolders: ipcRenderer.sendSync(HOME_FOLDERS_QUESTION) as string[]
})
