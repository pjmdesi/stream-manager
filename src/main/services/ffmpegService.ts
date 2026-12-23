import ffmpeg from 'fluent-ffmpeg'
import ffmpegStatic from 'ffmpeg-static'
import ffprobeStatic from 'ffprobe-static'
import { spawn, type ChildProcess } from 'child_process'
import { app } from 'electron'
import path from 'path'
import { unlinkWithRetry } from './unlinkWithRetry'
import { trackChild, UNTIL_EXIT, type ChildOwner } from './ffmpegChildren'
import { resolveHelperPaths } from './helperBinaries'

// In a packaged build ffmpeg-static and ffprobe-static resolve to paths inside
// app.asar/. asarUnpack copies the binaries out to app.asar.unpacked/, but the
// path strings still point at the asar one, and spawning that errors with
// ENOENT since asar contents are not executable.
function fixAsarPath(p: string): string {
  return p.replace(/app\.asar([/\\])/, 'app.asar.unpacked$1')
}

// The bundled files with the asar fix applied, or, in the Windows portable
// build, the copies kept in the data folder (see helperBinaries).
const helpers = resolveHelperPaths({
  ffmpeg: ffmpegStatic ? fixAsarPath(ffmpegStatic) : null,
  ffprobe: fixAsarPath(ffprobeStatic.path),
})

/** Absolute path of the ffmpeg to start, or null when ffmpeg-static
 *  resolved nothing. The one place the path is decided; the combine handler
 *  and the relay manager spawn from this. */
export const ffmpegBin: string | null = helpers.ffmpeg
const ffprobeBin = helpers.ffprobe

/** `ffmpegBin`, or a thrown Error for callers that cannot proceed without it. */
export function requireFfmpegBin(): string {
  if (!ffmpegBin) throw new Error('ffmpeg binary not found')
  return ffmpegBin
}

// Set binary paths
if (ffmpegBin) {
  ffmpeg.setFfmpegPath(ffmpegBin)
}
ffmpeg.setFfprobePath(ffprobeBin)

export interface AudioTrackInfo {
  index: number
  codec: string
  language?: string
  title?: string
  channels: number
  sampleRate?: number
}

export interface VideoInfo {
  path: string
  duration: number
  /** Container start time in seconds (the PTS of the first packet) */
  startTime: number
  width: number
  height: number
  audioTracks: AudioTrackInfo[]
  videoCodec?: string
  fps?: number
  /** Video stream bitrate in bits/sec from ffprobe (may be absent for some containers) */
  videoBitrate?: number
  /** Format-level `comment` container tag, if present. Carries the SM clip
   *  provenance marker on app-exported clips (see clipProvenanceComment). */
  comment?: string
  /** Format-level `encoded_by` container tag, if present. The archive
   *  preset stamps the SM archive marker here (see isArchiveTag). */
  encodedBy?: string
  /** The handler name of the video track, if it has one. OBS writes "OBS
   *  Video Handler" into an mp4, which is one of the signs of a recording
   *  (src/shared/videoKind.ts). mp4 spells the tag `handler_name`,
   *  Matroska `HANDLER_NAME`. */
  handlerName?: string
  /** Chapters embedded in the container (e.g. OBS Hybrid MP4 hotkey
   *  chapters). Times in seconds from video start. Read-only — SM never
   *  writes chapters into files. */
  chapters?: ChapterInfo[]
}

export interface ChapterInfo {
  start: number
  end: number
  title?: string
}

/** Durations for an output check, in seconds: the longest audio or video
 *  stream's (`media`) and the container's (`container`), null where ffprobe
 *  reports none. Data tracks are left out on purpose: the mp4 muxer adds a
 *  timecode track that runs the whole source length even when the media
 *  was cut short, and the container duration follows it. Matroska keeps
 *  duration only at container level, so `media` is null there. */
export function probeMediaDurations(filePath: string): Promise<{ media: number | null; container: number | null }> {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err) { reject(new Error(`FFprobe error: ${err.message}`)); return }
      const positive = (v: unknown): number | null => {
        const n = Number(v)
        return Number.isFinite(n) && n > 0 ? n : null
      }
      let media: number | null = null
      for (const s of metadata.streams) {
        if (s.codec_type !== 'video' && s.codec_type !== 'audio') continue
        const d = positive(s.duration)
        if (d !== null && (media === null || d > media)) media = d
      }
      resolve({ media, container: positive(metadata.format.duration) })
    })
  })
}

export async function probeFile(filePath: string): Promise<VideoInfo> {
  return new Promise((resolve, reject) => {
    // -show_chapters on top of the default streams+format sections —
    // fluent-ffmpeg only populates metadata.chapters when asked.
    ffmpeg.ffprobe(filePath, ['-show_chapters'], (err, metadata) => {
      if (err) {
        reject(new Error(`FFprobe error: ${err.message}`))
        return
      }

      const videoStream = metadata.streams.find(s => s.codec_type === 'video')
      const audioStreams = metadata.streams.filter(s => s.codec_type === 'audio')

      const audioTracks: AudioTrackInfo[] = audioStreams.map((stream, idx) => ({
        index: idx,
        codec: stream.codec_name || 'unknown',
        language: stream.tags?.language,
        title: stream.tags?.title,
        channels: stream.channels || 2,
        sampleRate: stream.sample_rate ? Number(stream.sample_rate) : undefined
      }))

      const fps = videoStream?.r_frame_rate
        ? (() => {
            const parts = videoStream.r_frame_rate.split('/')
            return parts.length === 2 ? parseFloat(parts[0]) / parseFloat(parts[1]) : parseFloat(parts[0])
          })()
        : undefined

      // Prefer the per-stream bitrate; fall back to overall container bitrate
      const rawBitrate = videoStream?.bit_rate ?? metadata.format.bit_rate
      const videoBitrate = rawBitrate ? Number(rawBitrate) : undefined

      const fmtTags = (metadata.format as { tags?: Record<string, string> }).tags

      // Chapter times arrive as strings in ffprobe's JSON; entries that
      // don't parse to a finite start are dropped (untrusted input —
      // range clamping against the duration happens in the player).
      const chapters: ChapterInfo[] = (metadata.chapters ?? [])
        .map((c: { start_time?: string | number; end_time?: string | number; tags?: Record<string, string> }) => ({
          start: Number(c.start_time),
          end: Number(c.end_time),
          title: c.tags?.title ?? c.tags?.TITLE,
        }))
        .filter(c => Number.isFinite(c.start))

      resolve({
        path: filePath,
        duration: metadata.format.duration || 0,
        startTime: metadata.format.start_time ? Number(metadata.format.start_time) : 0,
        width: videoStream?.width || 0,
        height: videoStream?.height || 0,
        audioTracks,
        videoCodec: videoStream?.codec_name,
        fps,
        videoBitrate,
        comment: fmtTags?.comment ?? fmtTags?.COMMENT,
        encodedBy: fmtTags?.encoded_by ?? fmtTags?.ENCODED_BY,
        handlerName: videoStream?.tags?.handler_name ?? videoStream?.tags?.HANDLER_NAME,
        chapters: chapters.length > 0 ? chapters : undefined,
      })
    })
  })
}

/** The archive preset writes `encoded_by="Archived Stream — Stream Manager
 *  vX"`; this is the substring every reader tests for. */
export const ARCHIVE_TAG_MARKER = 'Archived Stream'
export function isArchiveTag(tag: string | undefined | null): boolean {
  return !!tag && tag.includes(ARCHIVE_TAG_MARKER)
}

/** Read the `encoded_by` container tag from a file. Returns the raw string
 *  or undefined if not set / probe fails. Used as a fast pre-flight to
 *  detect files we've already archived (the archive ffmpeg run writes a
 *  marker into this tag). Lighter than `probeFile` since we only need
 *  format-level metadata, not stream details. */
export async function probeArchiveTag(filePath: string): Promise<string | undefined> {
  return new Promise(resolve => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err) { resolve(undefined); return }
      const tags = (metadata.format as { tags?: Record<string, string> }).tags
      resolve(tags?.encoded_by ?? tags?.ENCODED_BY)
    })
  })
}

// ── Clip provenance marker ──────────────────────────────────────────────────
// App-exported clips get a marker written into the file's `comment` container
// tag so a clip's identity survives a move out of its stream folder or loss of
// _meta.json — the same idea as the archive process's `encoded_by` tag, but on
// `comment` so it never collides with the archived marker. The category is
// encoded so 'short' vs 'clip' stays exact (a 16:9 clip and a 9:16 short are
// otherwise only distinguishable by aspect, which the size/aspect classifier
// can get wrong).
const CLIP_PROVENANCE: Record<'clip' | 'short' | 'combined', string> = {
  clip: 'Stream Manager Clip',
  short: 'Stream Manager Short',
  combined: 'Stream Manager Combined',
}

/** Build the `-metadata comment=` value stamped on an exported clip/short
 *  or a combine output. */
export function clipProvenanceComment(category: 'clip' | 'short' | 'combined', version: string): string {
  return `${CLIP_PROVENANCE[category]} — v${version}`
}

/** Read the category back from a file's `comment` tag, or null if the file
 *  carries no SM marker. 'combined' and 'short' are checked before 'clip'
 *  since their markers are distinct strings. */
export function parseClipProvenance(comment: string | undefined | null): 'clip' | 'short' | 'combined' | null {
  if (!comment) return null
  if (comment.includes(CLIP_PROVENANCE.combined)) return 'combined'
  if (comment.includes(CLIP_PROVENANCE.short)) return 'short'
  if (comment.includes(CLIP_PROVENANCE.clip)) return 'clip'
  return null
}

// ── Conversion provenance marker (STR-40) ───────────────────────────────────
// Every other conversion the converter runs is stamped the same way, on the
// `comment` tag: MP4 drops `encoded_by`, the archive's tag (the archive
// presets write MKV, where it survives), and `comment` lives through every
// container the presets write. The version rides along, as on the clip and
// combine stamps.
const CONVERSION_MARKER = 'Stream Manager Conversion'

/** Build the `-metadata comment=` value stamped on a regular conversion. */
export function conversionProvenanceComment(version: string): string {
  return `${CONVERSION_MARKER} — v${version}`
}

/** True when the file's container tags say the app's converter wrote it:
 *  a conversion, a clip or short export, a combine, or an archive. */
export function isConverterOutput(tags: { comment?: string | null; encodedBy?: string | null }): boolean {
  return (!!tags.comment && tags.comment.includes(CONVERSION_MARKER))
    || parseClipProvenance(tags.comment) !== null
    || isArchiveTag(tags.encodedBy)
}

/** Read the two format-level tags the app's markers live in. Undefined
 *  when the probe fails, so a failure never reads as "no tag". */
export async function probeContainerTags(filePath: string): Promise<{ comment?: string; encodedBy?: string } | undefined> {
  return new Promise(resolve => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err) { resolve(undefined); return }
      const tags = (metadata.format as { tags?: Record<string, string> }).tags
      resolve({ comment: tags?.comment ?? tags?.COMMENT, encodedBy: tags?.encoded_by ?? tags?.ENCODED_BY })
    })
  })
}

// Set of per-call cancel handles. Each in-flight extractAudioTracks adds
// its own cancel on entry and removes it on exit, so multiple concurrent
// extractions are safe and cancelExtraction() kills every one of them.
// Previously this was a single ref, which meant a second concurrent call
// silently overwrote the first call's cancel — making parallel
// per-track extractions un-cancellable in aggregate. Each handle carries
// the track indices it covers so a single track can be cancelled on its own.
interface ExtractCanceller { cancel: () => void; indices: number[] }
const _extractCancellers = new Set<ExtractCanceller>()

// trackIndex omitted → cancel every in-flight extraction; otherwise only
// cancel the call(s) covering that specific track.
export function cancelExtraction(trackIndex?: number): void {
  for (const c of [..._extractCancellers]) {
    if (trackIndex == null || c.indices.includes(trackIndex)) c.cancel()
  }
}

export async function extractAudioTracks(
  filePath: string,
  tempDir: string,
  onProgress: (trackIndex: number, percent: number) => void,
  baseNameOverride?: string,
  trackIndices?: number[]
): Promise<string[]> {
  const info = await probeFile(filePath)

  if (info.audioTracks.length === 0) return []

  const baseName = path.basename(filePath, path.extname(filePath))
  const safeBase = baseNameOverride ?? baseName.replace(/[^a-zA-Z0-9_-]/g, '_')
  const indicesToExtract = trackIndices ?? info.audioTracks.map((_, i) => i)

  // Sparse array — unselected slots stay as empty string
  const outputPaths: string[] = new Array(info.audioTracks.length).fill('')
  let cancelled = false
  // currentKill points at the ffmpeg-kill closure for the segment that's
  // CURRENTLY running inside this call. The outer cancel handle (registered
  // in _extractCancellers) closes over it so cancelExtraction() can SIGKILL
  // the active process and flip the loop's `cancelled` flag in one shot.
  let currentKill: (() => void) | null = null
  const ownCancel = () => {
    cancelled = true
    currentKill?.()
  }
  const cancellerHandle: ExtractCanceller = { cancel: ownCancel, indices: indicesToExtract }
  _extractCancellers.add(cancellerHandle)

  try {
    for (const i of indicesToExtract) {
      if (cancelled) throw new Error('cancelled')
      if (i >= info.audioTracks.length) continue
      const outputPath = path.join(tempDir, `${safeBase}_track_${i}.opus`)
      outputPaths[i] = outputPath

      const trackPromise = new Promise<void>((resolve, reject) => {
        const duration = info.duration
        const cmd = ffmpeg(filePath)
          .outputOptions([`-map 0:a:${i}`, '-c:a libopus', '-b:a 192k', '-vn'])
          .output(outputPath)
          .on('start', () => {
            const proc = (cmd as any).ffmpegProc as ChildProcess | undefined
            if (proc) trackChild(proc, 'audio-extract', { id: `audio-extract:${i}`, isLive: () => !cancelled })
            // A cancel that landed before the child existed had nothing to
            // kill (fluent-ffmpeg's kill is a no-op until then); kill now.
            if (cancelled) { try { (cmd as any).kill('SIGKILL') } catch (_) {} }
          })
          .on('progress', (progress) => {
            if (cancelled) { try { (cmd as any).kill('SIGKILL') } catch (_) {}; return }
            if (duration > 0 && progress.timemark) {
              const parts = progress.timemark.split(':')
              const seconds =
                parseFloat(parts[0]) * 3600 +
                parseFloat(parts[1]) * 60 +
                parseFloat(parts[2])
              onProgress(i, Math.min(100, Math.round((seconds / duration) * 100)))
            } else if (progress.percent != null) {
              onProgress(i, Math.round(progress.percent))
            }
          })
          .on('end', () => { onProgress(i, 100); resolve() })
          .on('error', (err) => {
            if (cancelled || err.message.includes('SIGKILL') || err.message.includes('killed')) {
              reject(new Error('cancelled'))
            } else {
              reject(new Error(`Failed to extract track ${i}: ${err.message}`))
            }
          })

        currentKill = () => {
          try { (cmd as any).kill('SIGKILL') } catch (_) {}
        }
        cmd.run()
      })
      try {
        await trackPromise
      } catch (err) {
        // A killed or failed encode leaves a partial .opus in the cache dir
        // that nothing reclaims (only COMPLETED extractions get indexed, and
        // the cache's clear/evict walk only indexed files). The dead process
        // can hold its handle for a beat on Windows — retry briefly.
        void unlinkWithRetry(outputPath)
        throw err
      }
      currentKill = null
    }
  } finally {
    _extractCancellers.delete(cancellerHandle)
  }

  if (cancelled) throw new Error('cancelled')
  return outputPaths
}

// ── GPU acceleration ───────────────────────────────────────────────────────

type GpuVendor = 'nvenc' | 'amf' | 'qsv' | null

let _encodersOutput: string | undefined = undefined
let _gpuVendorCache: GpuVendor | undefined = undefined

function getEncodersOutput(): Promise<string> {
  if (_encodersOutput !== undefined) return Promise.resolve(_encodersOutput)
  return new Promise(resolve => {
    if (!ffmpegBin) { _encodersOutput = ''; resolve(''); return }
    const proc = spawn(ffmpegBin, ['-hide_banner', '-encoders'], {
      stdio: ['ignore', 'pipe', 'ignore']
    })
    trackChild(proc, 'probe', UNTIL_EXIT('encoder-list'))
    let out = ''
    proc.stdout!.on('data', (c: Buffer) => out += c.toString())
    proc.on('close', () => { _encodersOutput = out; resolve(out) })
    proc.on('error', () => { _encodersOutput = ''; resolve('') })
  })
}

export async function checkEncoderAvailable(name: string): Promise<boolean> {
  const out = await getEncodersOutput()
  return out.includes(name)
}

/** Whether an encoder *actually works on this machine* — i.e. the hardware
 *  and runtime libraries it depends on are present. ffmpeg-static is built
 *  with every GPU encoder family compiled in, so checkEncoderAvailable
 *  returns true for all of them regardless of hardware. To know if e.g.
 *  h264_nvenc will actually run, we have to invoke the encoder against a
 *  synthetic test frame and see whether ffmpeg exits 0 or with a "cannot
 *  load nvcuda.dll" / "no AMF runtime" / similar error. */
async function testEncoderRuntime(name: string): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    if (!ffmpegBin) { resolve(false); return }
    // Synthetic single-frame source via lavfi → forced yuv420p (most GPU
    // encoders reject the default yuv444p) → encoder under test → null sink.
    // <1s on success, near-instant fail when the hardware/runtime is missing.
    // SIGKILL fallback in case the process hangs (rare but possible with
    // broken drivers).
    const proc = spawn(ffmpegBin, [
      '-hide_banner', '-loglevel', 'warning',
      // 320×240 chosen to clear every encoder's minimum-dimension check
      // (notably AV1 NVENC requires ≥144×96 in some driver branches and
      // others bump it higher; 320×240 is safely above all of them while
      // still being tiny). ~30 frames so AV1 hardware encoders (which
      // buffer for B-frame lookahead) actually emit packets before the
      // source ends.
      '-f', 'lavfi', '-i', 'color=size=320x240:rate=30:duration=1',
      '-pix_fmt', 'yuv420p',
      '-c:v', name,
      '-f', 'null', '-',
    ], { stdio: ['ignore', 'ignore', 'pipe'] })
    trackChild(proc, 'probe', UNTIL_EXIT(`encoder-test:${name}`))
    let stderrBuf = ''
    proc.stderr?.on('data', (chunk: Buffer) => { stderrBuf += chunk.toString('utf8') })
    let settled = false
    const finish = (ok: boolean, exitCode?: number | null) => {
      if (settled) return
      settled = true
      // Full stderr dump on failure so we can diagnose without truncation.
      if (!ok) {
        const trimmed = stderrBuf.trim() || '(no stderr)'
        console.warn(`[encoder-probe] ${name} failed (exit ${exitCode}):\n  ${trimmed.replace(/\n/g, '\n  ')}`)
      }
      try { proc.kill('SIGKILL') } catch {}
      resolve(ok)
    }
    proc.on('close', code => finish(code === 0, code))
    proc.on('error', () => finish(false))
    setTimeout(() => finish(false), 5000)
  })
}

type GpuMakers = { nvidia: boolean; amd: boolean; intel: boolean }

let _gpuMakersCache: GpuMakers | null = null

/** Query Windows for installed GPU adapters and map each to a vendor flag.
 *  More reliable than runtime encoder probing because some encoders' runtime
 *  init succeeds on the wrong adapter (AMF will sometimes init against an
 *  Intel iGPU when no AMD GPU is present, producing a false positive). WMI
 *  reports the actual hardware. */
async function detectGpuMakersViaWMI(): Promise<GpuMakers> {
  if (_gpuMakersCache) return _gpuMakersCache
  const empty: GpuMakers = { nvidia: false, amd: false, intel: false }
  if (process.platform !== 'win32') {
    _gpuMakersCache = empty
    return empty
  }
  return new Promise<GpuMakers>(resolve => {
    const proc = spawn('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      "(Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name) -join '|'"
    ], { stdio: ['ignore', 'pipe', 'ignore'] })
    let out = ''
    proc.stdout.on('data', c => { out += c.toString('utf8') })
    const finish = () => {
      // Each GPU on its own line. Most names contain a clear vendor token
      // (NVIDIA "GeForce…", AMD "Radeon…", Intel "Intel(R) …"). Patterns are
      // intentionally narrow — a stray "AMD" elsewhere in a description
      // shouldn't flip the AMF flag on. Specifically: AMD requires "Radeon"
      // or "Vega" (every shipping AMD GPU has one of those tokens).
      const adapters = out.split('|').map(s => s.trim()).filter(Boolean)
      const lower = adapters.join(' | ').toLowerCase()
      const result: GpuMakers = {
        nvidia: /nvidia|geforce|quadro|tesla/.test(lower),
        amd:    /radeon|\bvega\b/.test(lower),
        intel:  /intel\(r\)|uhd graphics|iris|\barc /.test(lower),
      }
      console.log(`[gpu-detect] adapters: ${adapters.join(' | ') || '<none>'}`)
      console.log(`[gpu-detect] makers:`, result)
      _gpuMakersCache = result
      resolve(result)
    }
    proc.on('close', finish)
    proc.on('error', () => { _gpuMakersCache = empty; resolve(empty) })
    setTimeout(() => { try { proc.kill() } catch {}; resolve(empty) }, 5000)
  })
}

const GPU_ENCODER_CANDIDATES = [
  'h264_nvenc', 'hevc_nvenc', 'av1_nvenc',
  'h264_qsv',   'hevc_qsv',   'av1_qsv',
  'h264_amf',   'hevc_amf',   'av1_amf',
] as const

let _availableEncodersCache: Set<string> | null = null

/** Returns the set of GPU encoder names that actually work on this machine.
 *  Two-step detection:
 *    1. Query Windows for installed GPU vendors (NVIDIA / AMD / Intel).
 *       Hardware-truthful — encoder names are gated by vendor presence.
 *    2. For AV1 encoders specifically, also runtime-probe — they require
 *       very recent GPU generations (RTX 40 / RX 7000 / Arc) and the
 *       vendor flag alone isn't enough.
 *  CPU encoders aren't probed; they're always assumed available. */
export async function detectAvailableEncoders(): Promise<Set<string>> {
  if (_availableEncodersCache) return _availableEncodersCache
  const compiled = await getEncodersOutput()
  const makers = await detectGpuMakersViaWMI()

  const isCompiled = (n: string) => compiled.includes(n)
  const result = new Set<string>()

  // h264 / h265: vendor present is sufficient — NVENC/QSV/AMF for these
  // codecs has shipped on essentially every supported GPU generation.
  if (makers.nvidia && isCompiled('h264_nvenc')) result.add('h264_nvenc')
  if (makers.nvidia && isCompiled('hevc_nvenc')) result.add('hevc_nvenc')
  if (makers.intel  && isCompiled('h264_qsv'))   result.add('h264_qsv')
  if (makers.intel  && isCompiled('hevc_qsv'))   result.add('hevc_qsv')
  if (makers.amd    && isCompiled('h264_amf'))   result.add('h264_amf')
  if (makers.amd    && isCompiled('hevc_amf'))   result.add('hevc_amf')

  // AV1: probe at runtime in addition to the vendor check, because hardware
  // AV1 needs specific GPU generations (NVIDIA RTX 40+, AMD RX 7000+, Intel
  // Arc+). Probing in parallel keeps the wait minimal.
  const av1Probes: Promise<void>[] = []
  if (makers.nvidia && isCompiled('av1_nvenc')) {
    av1Probes.push(testEncoderRuntime('av1_nvenc').then(ok => { if (ok) result.add('av1_nvenc') }))
  }
  if (makers.intel && isCompiled('av1_qsv')) {
    av1Probes.push(testEncoderRuntime('av1_qsv').then(ok => { if (ok) result.add('av1_qsv') }))
  }
  if (makers.amd && isCompiled('av1_amf')) {
    av1Probes.push(testEncoderRuntime('av1_amf').then(ok => { if (ok) result.add('av1_amf') }))
  }
  await Promise.all(av1Probes)

  _availableEncodersCache = result
  return result
}

async function detectGpuVendor(): Promise<GpuVendor> {
  if (_gpuVendorCache !== undefined) return _gpuVendorCache
  // Real hardware probe — picks the first family that actually works, not
  // just the first one compiled in.
  const available = await detectAvailableEncoders()
  const vendor: GpuVendor =
    available.has('h264_nvenc') ? 'nvenc' :
    available.has('h264_qsv')   ? 'qsv'   :
    available.has('h264_amf')   ? 'amf'   : null
  _gpuVendorCache = vendor
  return vendor
}

// CPU codec → GPU equivalent per vendor
const GPU_CODEC_MAP: Record<string, Partial<Record<'nvenc' | 'amf' | 'qsv', string>>> = {
  libx264:   { nvenc: 'h264_nvenc',  amf: 'h264_amf',  qsv: 'h264_qsv'  },
  libx265:   { nvenc: 'hevc_nvenc',  amf: 'hevc_amf',  qsv: 'hevc_qsv'  },
  libsvtav1: { nvenc: 'av1_nvenc',   amf: 'av1_amf',   qsv: 'av1_qsv'   },
  'libaom-av1': { nvenc: 'av1_nvenc', amf: 'av1_amf',  qsv: 'av1_qsv'   },
}

// AV1 GPU encoders use a different preset naming scheme (p1-p7) — drop any
// numeric SVT-AV1 preset values rather than forwarding them verbatim.
const AV1_GPU_ENCODERS = new Set(['av1_nvenc', 'av1_amf', 'av1_qsv'])

// Presets valid for x264/x265 but meaningless/invalid on GPU encoders
const SOFTWARE_PRESETS = new Set([
  'ultrafast', 'superfast', 'veryfast', 'faster', 'fast',
  'medium', 'slow', 'slower', 'veryslow', 'placebo'
])

/** Translate a software CRF into the hardware encoder's own constant-quality
 *  setting. A CRF is the preset's quality statement; every hardware encoder
 *  rates quality on a scale of its own, and v2.7.0 passed the CRF number
 *  through unchanged as NVENC's `-cq`, which sits far up that scale: the
 *  archive presets then produced near-lossless files at 80 to 120% of the
 *  original size instead of the 20 to 35% the software encoders deliver.
 *
 *  The offsets come from measuring 30 s excerpts of three real recordings
 *  (1440p60 at 13 Mbps, 1080p60 at 7 Mbps and at 3.7 Mbps) against a
 *  lossless reference with VMAF, 2026-10-12 (CONV-19):
 *  - NVENC: HEVC CQ 30 lands where x265 CRF 26 does plus a step of quality
 *    (VMAF 94 to 96 at 38 to 46% of the source; CQ 34 was the exact match
 *    at 22 to 29% and judged too soft on a dark 2D recording); AV1 CQ 36
 *    lands where SVT-AV1 CRF 32 does (VMAF 95 to 96 at 37 to 52%; CQ 40
 *    matched CRF 35 at 26 to 36%). `-rc vbr -b:v 0` makes the CQ the only
 *    target. H.264 CQ 32 sits just above x264 CRF 23 (VMAF 93.6 at 6.1 Mbps
 *    on the 1440p60 excerpt; CQ 30 scored 95.5, CQ 34 92.4).
 *    The archive presets ship at SVT-AV1 CRF 29 and x265 CRF 23, which these
 *    offsets turn into NVENC CQ 33 and CQ 27: one more step up on 2026-10-13,
 *    after a typical 3D game archived at a quarter of its size at CQ 36.
 *  - AMF: `qvbr_quality_level` runs the OTHER way (higher is better). HEVC
 *    level 36 scored VMAF 91 to 93 on a Radeon iGPU, which anchors 62 minus
 *    the CRF; H.264 and AV1 use the same slope anchored to the presets'
 *    CRFs at the time (23 and 32), unmeasured for lack of hardware here.
 *    v2.7.0 sent AMF and QSV the NVENC-only `-cq`, which they ignore, so
 *    those archives were encoded at the encoder's default bitrate target.
 *  - QSV: `-global_quality` with no bitrate selects ICQ, a CRF-like scale.
 *    Unmeasured for lack of an Intel GPU here; the offsets lean to quality
 *    over size.
 *  A quality number is clamped to the encoder's range. */
function hardwareQualityArgs(gpuCodec: string, crf: number): string[] {
  const clamp = (n: number, lo: number, hi: number) => String(Math.min(hi, Math.max(lo, Math.round(n))))
  const family: 'h264' | 'hevc' | 'av1' = gpuCodec.startsWith('av1') ? 'av1' : gpuCodec.startsWith('hevc') ? 'hevc' : 'h264'
  if (gpuCodec.endsWith('_nvenc')) {
    const offset = { h264: 9, hevc: 4, av1: 4 }[family]
    return ['-rc', 'vbr', '-cq', clamp(crf + offset, 0, 51), '-b:v', '0']
  }
  if (gpuCodec.endsWith('_amf')) {
    const base = { h264: 60, hevc: 62, av1: 69 }[family]
    return ['-rc', 'qvbr', '-qvbr_quality_level', clamp(base - crf, 1, 51)]
  }
  if (gpuCodec.endsWith('_qsv')) {
    const offset = { h264: 2, hevc: 2, av1: 0 }[family]
    return ['-global_quality', clamp(crf + offset, 1, 51)]
  }
  return ['-cq', clamp(crf, 0, 51)]
}

function substituteGpuArgs(args: string, vendor: GpuVendor): string {
  if (!vendor) return args

  const tokens = parseArgsString(args)
  const out: string[] = []
  let replacedCodec = false
  let gpuCodecName = ''

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]

    // Swap CPU video codec for GPU equivalent
    if (tok === '-c:v' && i + 1 < tokens.length) {
      const codec = tokens[i + 1]
      const gpuCodec = GPU_CODEC_MAP[codec]?.[vendor]
      if (gpuCodec) {
        out.push('-c:v', gpuCodec)
        i++
        replacedCodec = true
        gpuCodecName = gpuCodec
        continue
      }
    }

    // -crf is a software-encoder option; translate it to the hardware
    // encoder's own constant-quality setting (see hardwareQualityArgs).
    if (tok === '-crf' && replacedCodec && i + 1 < tokens.length) {
      const crf = Number(tokens[i + 1])
      out.push(...hardwareQualityArgs(gpuCodecName, Number.isFinite(crf) ? crf : 23))
      i++
      continue
    }

    // Drop software-only preset values (e.g. ultrafast) or numeric SVT-AV1
    // presets (0-13 scale) when the codec was swapped to an AV1 GPU encoder.
    if (tok === '-preset' && i + 1 < tokens.length) {
      const val = tokens[i + 1]
      const dropNumeric = AV1_GPU_ENCODERS.has(gpuCodecName) && /^\d+$/.test(val)
      if (SOFTWARE_PRESETS.has(val) || dropNumeric) {
        i++
        continue
      }
    }

    // -tune is not supported by GPU encoders
    if (tok === '-tune' && i + 1 < tokens.length) {
      i++
      continue
    }

    out.push(tok)
  }

  return out.join(' ')
}

/** What a preset's video encoder resolves to on this machine, for the
 *  presets UI: the encoder ffmpeg will actually run and whether it is a
 *  hardware swap of the preset's software encoder. */
export async function describeEncoder(ffmpegArgs: string): Promise<{ encoder: string | null; hardware: boolean; args: string }> {
  const resolved = await applyGpuAcceleration(ffmpegArgs)
  const pick = (args: string) => {
    const t = parseArgsString(args)
    const i = t.indexOf('-c:v')
    return i >= 0 && i + 1 < t.length ? t[i + 1] : null
  }
  const before = pick(ffmpegArgs)
  const after = pick(resolved)
  return { encoder: after, hardware: !!after && after !== before, args: resolved }
}

const WIN_NT_TYPE_DEF = `
using System;
using System.Runtime.InteropServices;
public class NtProc {
    [DllImport("ntdll.dll")] public static extern int NtSuspendProcess(IntPtr handle);
    [DllImport("ntdll.dll")] public static extern int NtResumeProcess(IntPtr handle);
}
`

/** Fire-and-forget PowerShell invocation with a hard kill timeout. The old
 *  spawnSync versions blocked the MAIN PROCESS 1-2s per call (PowerShell
 *  startup + Add-Type compile) — "Pause all" stacked that into a
 *  multi-second hard freeze, N jobs deep. Suspend/resume don't need a
 *  result, so async is free. */
function runNtProcCommand(pid: number, fn: 'NtSuspendProcess' | 'NtResumeProcess'): void {
  const proc = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command',
    `Add-Type -TypeDefinition '${WIN_NT_TYPE_DEF.replace(/\n/g, ' ')}'; $p=[System.Diagnostics.Process]::GetProcessById(${pid}); [NtProc]::${fn}($p.Handle)`
  ], { stdio: 'ignore' })
  const t = setTimeout(() => { try { proc.kill() } catch { /* already gone */ } }, 5000)
  proc.on('exit', () => clearTimeout(t))
  proc.on('error', () => clearTimeout(t))
}

/** Exported: the combine runner suspends its own spawned ffmpeg with these
 *  (same mechanism as conversion jobs' pause). */
export function suspendProcess(pid: number): void {
  if (process.platform === 'win32') {
    runNtProcCommand(pid, 'NtSuspendProcess')
  } else {
    process.kill(pid, 'SIGSTOP')
  }
}

export function resumeProcess(pid: number): void {
  if (process.platform === 'win32') {
    runNtProcCommand(pid, 'NtResumeProcess')
  } else {
    process.kill(pid, 'SIGCONT')
  }
}

export async function applyGpuAcceleration(ffmpegArgs: string): Promise<string> {
  // Skip GPU substitution for stream-copy or audio-only jobs
  if (!ffmpegArgs.includes('-c:v') || ffmpegArgs.includes('-c:v copy')) return ffmpegArgs
  const vendor = await detectGpuVendor()
  return substituteGpuArgs(ffmpegArgs, vendor)
}

export function runConversion(
  inputFile: string,
  outputFile: string,
  ffmpegArgs: string,
  duration: number,
  onProgress: (percent: number, outputBytes?: number) => void,
  onComplete: () => void,
  onError: (err: Error) => void,
  owner: ChildOwner,
  inputOptions?: string[]
): { cancel: () => void; pause: () => void; resume: () => void } {
  const args = parseArgsString(ffmpegArgs)
  let command = ffmpeg(inputFile)
  if (inputOptions && inputOptions.length > 0) command = command.inputOptions(inputOptions)
  command = command.outputOptions(args).output(outputFile)
  let ffmpegPid: number | null = null
  // fluent-ffmpeg prepares the spawn asynchronously after run(), and its
  // kill() is a silent no-op until the child exists. A cancel that lands
  // in that window used to be lost: the encoder started a moment later
  // with no job left to stop it (CONV-17). The flag carries the cancel
  // across the window; 'start' acts on it.
  let cancelled = false

  command
    .on('start', () => {
      // ffmpegProc is assigned synchronously, right before 'start' fires.
      const proc = (command as any).ffmpegProc as ChildProcess | undefined
      ffmpegPid = proc?.pid ?? null
      if (proc) trackChild(proc, 'convert', owner)
      if (cancelled) { try { command.kill('SIGKILL') } catch (_) {} }
    })
    .on('progress', (progress) => {
      // Bytes written so far: fluent-ffmpeg reports ffmpeg's `size=` in kB.
      // The converter row turns it into an estimated final size (CONV-15).
      const outputBytes = Number.isFinite(progress.targetSize) ? progress.targetSize * 1024 : undefined
      if (duration > 0 && progress.timemark) {
        const parts = progress.timemark.split(':')
        const seconds = parseFloat(parts[0]) * 3600 + parseFloat(parts[1]) * 60 + parseFloat(parts[2])
        onProgress(Math.min(100, Math.round((seconds / duration) * 1000) / 10), outputBytes)
      } else if (progress.percent != null) {
        onProgress(Math.min(100, Math.round(progress.percent * 10) / 10), outputBytes)
      }
    })
    .on('end', () => {
      if (cancelled) return
      onProgress(100)
      onComplete()
    })
    .on('error', (err) => {
      if (cancelled || err.message.includes('SIGKILL') || err.message.includes('killed')) return
      onError(err)
    })

  command.run()

  return {
    cancel: () => { cancelled = true; try { command.kill('SIGKILL') } catch (_) {} },
    pause:  () => { if (ffmpegPid) suspendProcess(ffmpegPid) },
    resume: () => { if (ffmpegPid) resumeProcess(ffmpegPid) },
  }
}


// Returns raw mono PCM at 200 samples/sec as a Buffer of f32le floats.
// The renderer holds the full buffer and re-buckets dynamically per viewport.
export async function extractWaveformData(filePath: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    if (!ffmpegBin) { reject(new Error('ffmpeg binary not found')); return }

    const chunks: Buffer[] = []

    const proc = spawn(ffmpegBin, [
      '-i', filePath,
      '-map', '0:a:0',
      '-ac', '1',
      '-ar', '200',   // 200 samples/sec — ~5.8 MB for a 2-hour file
      '-f', 'f32le',
      '-vn',
      'pipe:1'
    ], { stdio: ['ignore', 'pipe', 'ignore'] })
    trackChild(proc, 'waveform', UNTIL_EXIT(`waveform:${path.basename(filePath)}`))

    proc.stdout!.on('data', (chunk: Buffer) => chunks.push(chunk))
    proc.on('close', () => resolve(Buffer.concat(chunks)))
    proc.on('error', reject)
  })
}

function parseArgsString(argsStr: string): string[] {
  const result: string[] = []
  const regex = /(?:[^\s"']+|"[^"]*"|'[^']*')+/g
  let match
  while ((match = regex.exec(argsStr)) !== null) {
    result.push(match[0].replace(/^["']|["']$/g, ''))
  }
  return result
}

/**
 * Stream-copies a time range from `inputFile` into a new MKV file.
 *
 * Uses a demuxer seek (`-ss` as input option) and `-c copy` so no decoding
 * occurs — this runs at near I/O speed regardless of where in the file the
 * segment lives.  Original PTS timestamps are preserved, so the output can be
 * used with trim/atrim filters that reference the original absolute timecodes.
 *
 * A 10-second margin is added before `inPoint` to ensure the keyframe that
 * precedes the clip is included in the temp file.
 *
 * Returns `{ promise, kill }` — call `kill()` to abort mid-extraction.
 */
export function extractSegmentToFile(
  inputFile: string,
  outputFile: string,
  inPoint: number,
  outPoint: number,
  owner: ChildOwner
): { promise: Promise<void>; kill: () => void } {
  const margin = 10 // seconds before inPoint to ensure keyframe capture
  const seekTime = Math.max(0, inPoint - margin)
  const duration = (outPoint - inPoint) + margin + 5 // small tail buffer

  let proc: ReturnType<typeof spawn> | null = null
  let killed = false

  const promise = new Promise<void>((resolve, reject) => {
    if (!ffmpegBin) { reject(new Error('ffmpeg binary not found')); return }

    let stderr = ''
    proc = spawn(ffmpegBin, [
      '-ss', seekTime.toFixed(3),
      '-t',  duration.toFixed(3),
      '-i',  inputFile,
      '-map', '0',      // copy ALL streams (default only picks "best" audio)
      // ...except data and attachment streams: OBS's Hybrid MP4 carries a
      // chapter DATA track ("OBS Chapter Handler"), and Matroska only takes
      // audio, video and subtitles, so `-map 0` alone made every clip
      // export from such a recording fail at "Could not write header".
      '-map', '-0:d',
      '-map', '-0:t',
      // No chapter metadata in the intermediates either: with -copyts the
      // source's chapters would ride into the final clip at nonsense
      // offsets. Markers/chapters reach clips deliberately or not at all
      // (PLR-17).
      '-map_chapters', '-1',
      '-c',  'copy',
      '-copyts',        // preserve original PTS so trim= timestamps still match
      '-y',
      outputFile,
    ], { stdio: ['ignore', 'ignore', 'pipe'] })
    trackChild(proc, 'clip-segment', owner)

    proc.stderr!.on('data', (c: Buffer) => {
      stderr += c.toString()
      if (stderr.length > 4000) stderr = stderr.slice(-2000)
    })
    proc.on('close', code => {
      if (killed) { reject(new Error('cancelled')); return }
      if (code === 0) resolve()
      else reject(new Error(`Segment extraction failed (code ${code}): ${stderr.slice(-500)}`))
    })
    proc.on('error', err => { if (!killed) reject(err) })
  })

  return {
    promise,
    kill: () => { killed = true; try { proc?.kill('SIGKILL') } catch (_) {} },
  }
}

/**
 * The newest status line in ffmpeg's stderr: the output time, and the bytes
 * written so far when the line carries them. A line reads
 * "frame= 225 fps=0.0 q=24.0 size=     140kB time=00:00:09.28 bitrate=…"
 * (checked on the bundled 6.1.1; the closing line says "Lsize=", ffmpeg 7
 * prints KiB, and the first lines can say "time=N/A"). Null until a line
 * has a time.
 */
export function latestFfmpegStatus(text: string): { seconds: number; outputBytes?: number } | null {
  const times = [...text.matchAll(/time=(\d{2}):(\d{2}):(\d{2})[.,](\d+)/g)]
  const last = times[times.length - 1]
  if (!last || last.index === undefined) return null
  const seconds = parseInt(last[1]) * 3600 + parseInt(last[2]) * 60 + parseInt(last[3]) + parseInt(last[4]) / 100
  // The size sits earlier on the same line as the time.
  const lineStart = Math.max(text.lastIndexOf('\r', last.index), text.lastIndexOf('\n', last.index)) + 1
  const size = /size=\s*(\d+)\s*(?:kB|KiB)/i.exec(text.slice(lineStart, last.index))
  return { seconds, outputBytes: size ? parseInt(size[1]) * 1024 : undefined }
}

/**
 * Encodes clip regions using `filter_complex` applied to pre-extracted temp
 * segment files.  Call `extractSegmentToFile` for each region first, then
 * pass the resulting paths as `inputFiles`.
 *
 * Because each temp file is only a few seconds long, FFmpeg processes them
 * near-instantly — no slow linear reads through a multi-hour source file.
 */
export function runClipConversion(params: {
  inputFiles: string[]    // one temp file per segment, in order
  outputFile: string
  filterComplex: string
  outputArgs: string[]    // e.g. ['-map','[vout]','-map','[aout]','-c:v','libx264',...]
  totalDuration: number   // sum of all segment durations, for progress calculation
  onProgress: (percent: number, outputBytes?: number) => void
  onComplete: () => void
  onError: (err: Error) => void
  owner: ChildOwner
}): { cancel: () => void; pause: () => void; resume: () => void } {
  const { inputFiles, outputFile, filterComplex, outputArgs, totalDuration, onProgress, onComplete, onError, owner } = params

  if (!ffmpegBin) {
    onError(new Error('ffmpeg binary not found'))
    return { cancel: () => {}, pause: () => {}, resume: () => {} }
  }

  // Build args: -y -i temp0 -i temp1 ... -filter_complex "..." [output args] outputFile
  // -y matches every other conversion path — without it, the natural
  // tweak-and-re-export flow (same clip name) died on ffmpeg's
  // "File exists. Not overwriting" prompt-refusal.
  const args: string[] = ['-y']
  for (const f of inputFiles) args.push('-i', f)
  args.push('-filter_complex', filterComplex)
  args.push(...outputArgs, outputFile)

  let cancelled = false
  let ffmpegPid: number | null = null
  let stderrBuf = ''

  const proc = spawn(ffmpegBin, args, { stdio: ['ignore', 'ignore', 'pipe'] })
  ffmpegPid = proc.pid ?? null
  trackChild(proc, 'clip-export', owner)

  proc.stderr!.on('data', (chunk: Buffer) => {
    stderrBuf += chunk.toString()
    // Read the LATEST status line in the buffer. This used to take the
    // first match, a line up to 8000 characters old, so the percentage
    // stood still and then moved in steps of many seconds. The bytes
    // written come from the same line as the time: the row's size estimate
    // divides one by the other (CONV-32).
    const status = latestFfmpegStatus(stderrBuf)
    if (status && totalDuration > 0) {
      onProgress(Math.min(100, Math.round((status.seconds / totalDuration) * 1000) / 10), status.outputBytes)
    }
    if (stderrBuf.length > 8000) stderrBuf = stderrBuf.slice(-4000)
  })

  proc.on('close', code => {
    if (cancelled) return
    if (code === 0) { onProgress(100); onComplete() }
    else onError(new Error(`ffmpeg exited with code ${code ?? '?'}: ${stderrBuf.slice(-2000)}`))
  })

  proc.on('error', err => { if (!cancelled) onError(err) })

  return {
    cancel:  () => { cancelled = true; try { proc.kill('SIGKILL') } catch (_) {} },
    pause:   () => { if (ffmpegPid) suspendProcess(ffmpegPid) },
    resume:  () => { if (ffmpegPid) resumeProcess(ffmpegPid) },
  }
}

