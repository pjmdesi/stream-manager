/**
 * Stream Relay manager — runs an ffmpeg-based localhost RTMP server in a
 * child process and forwards bytes to YouTube. The child IS the ffmpeg
 * process itself (no Node middleman), giving us native OS-level isolation
 * and crash boundaries while keeping the code in main-process scope.
 *
 * High-level lifecycle:
 *   start()  → spawn ffmpeg with -listen 1
 *   stop()   → SIGTERM the child, no respawn
 *   crash    → respawn with a short delay, up to a small retry budget
 *   stream   → ffmpeg emits progress on stderr; we parse for stats + events
 *
 * What the manager intentionally does NOT do:
 *   - call YouTube API (bind/transition/complete) — that's main-process orchestration
 *   - know which broadcast is active — that's also main-process
 *   - persist its own state — caller owns config, manager owns runtime
 *
 * Caller subscribes to events via the EventEmitter interface.
 */
import { ChildProcess, spawn } from 'child_process'
import { EventEmitter } from 'events'
import os from 'os'
import { requireFfmpegBin } from '../ffmpegService'
import { trackChild } from '../ffmpegChildren'
import { scrubForLog } from '../logScrubber'
import { sentWithWrongKey } from '../../../shared/relayGate'
import { ffmpegLineForLog, isProgressLine, megabytesWritten, takeLines } from '../../../shared/relayLogLines'
import { recordRelayStream } from '../apiLog'
import { relayLog } from './relayLog'

export interface RelayConfig {
  port: number
  /** The address ffmpeg listens on: this PC only, or every interface when
   *  the user has opened the relay to the network (`shared/relayGate`). */
  listenHost: string
  inboundKey: string       // the stream key the sender uses; part of the listen URL
  /** A sender that does not carry `inboundKey` is refused. ffmpeg itself
   *  takes any sender, so this is the manager's own check. Set while the
   *  relay is open to the network. */
  requireKey: boolean
  youtubeBase: string      // 'rtmp://a.rtmp.youtube.com/live2'
  outboundKey: string      // channel's persistent YouTube stream key
}

export type RelayState =
  | 'idle'           // not running
  | 'starting'       // spawn issued, waiting for ffmpeg to be ready
  | 'listening'      // ffmpeg is up, waiting for OBS to connect
  | 'streaming'      // OBS connected, bytes flowing to YouTube
  | 'restarting'     // ffmpeg died, respawning shortly
  | 'error'          // gave up retrying

export interface RelayStatus {
  state: RelayState
  /** Last error message (only meaningful when state === 'error'). */
  error?: string
  /** Wall-clock ms when the current streaming session started. */
  streamStartedAt?: number
  /** Wall-clock ms when a sender was last refused for not carrying the
   *  stream key. Cleared when a stream is taken, and when the relay stops. */
  refusedAt?: number
}

export interface RelayStats {
  /** Throttled to ~1/sec from ffmpeg's progress lines. */
  kbps: number
  durationSec: number
  /** ffmpeg's "speed=X.Xx" — should hover near 1.0 in a healthy stream. */
  speed: number
}

/**
 * Strongly-typed event names. Consumers do `manager.on('stream-started', …)`.
 */
export interface RelayEventMap {
  'status-change': [RelayStatus]
  'stats': [RelayStats]
  'stream-started': []
  'stream-stopped': [{ code: number | null }]
  'error': [string]
}

export class RelayManager extends EventEmitter {
  private config: RelayConfig | null = null
  private child: ChildProcess | null = null
  private status: RelayStatus = { state: 'idle' }
  private streamingNow = false
  private restartAttempts = 0
  private restartWindowStart = 0
  private lastStatsAt = 0
  private respawnTimer: NodeJS.Timeout | null = null
  private intentionalStop = false
  // Latest error-looking ffmpeg stderr line — appended to the
  // crashed-repeatedly message so the root cause (wrong key, port in use)
  // reaches the user instead of only the generic text.
  private lastErrorLine: string | null = null
  // What the current ffmpeg has printed before its stream began: the lines
  // that tell a sender without the key are looked for in all of it, since a
  // line can arrive in two chunks.
  private outputBeforeStream = ''
  // The current ffmpeg was stopped by the key check. Its exit is no crash.
  private refusing = false
  // For the relay log and the network log (INTG-3). The ffmpeg processes
  // and the streams are numbered within a run of the app, so that a line
  // says which one it is about.
  private processNo = 0
  private streamNo = 0
  private streamBeganAt = 0
  // What ffmpeg last said it had written, from its progress lines.
  private megabytesSent = 0
  // Output of the current ffmpeg that has not ended in a line yet.
  private outputPending = ''
  private progressLoggedAt = 0

  /** Start (or restart) the relay with the given config. Idempotent — calling
   *  with the same config while running is a no-op; calling with a different
   *  config does a clean restart. */
  start(config: RelayConfig): void {
    if (this.child && this.config && this.configEquals(this.config, config)) return
    // A pending crash-respawn must not survive a start: its timer would
    // spawn a SECOND ffmpeg moments after this one — the untracked ghost
    // then holds the port with stale config while the tracked child loops
    // on EADDRINUSE.
    if (this.respawnTimer) {
      clearTimeout(this.respawnTimer)
      this.respawnTimer = null
    }
    const changed = this.child !== null
    if (this.child) {
      // Config changed — clean restart
      this.emitSyntheticStopIfStreaming()
      this.intentionalStop = true
      this.child.kill('SIGTERM')
      this.child = null
    }
    this.config = config
    relayLog('relay', `${changed ? 'settings changed, starting again' : 'switched on'}: listening on ${config.listenHost}:${config.port}, ${config.requireKey ? 'open to the network, a sender needs the stream key' : 'for this PC only'}; forwarding to ${config.youtubeBase}`)
    this.intentionalStop = false
    this.restartAttempts = 0
    this.spawn()
  }

  /** Stop the relay. No respawn. Idempotent. */
  stop(): void {
    if (this.config) relayLog('relay', 'switched off')
    this.config = null
    this.intentionalStop = true
    if (this.respawnTimer) {
      clearTimeout(this.respawnTimer)
      this.respawnTimer = null
    }
    if (this.child) {
      this.emitSyntheticStopIfStreaming()
      this.child.kill('SIGTERM')
      // Force-kill if it doesn't exit cleanly
      const c = this.child
      setTimeout(() => { try { c.kill('SIGKILL') } catch { /* already gone */ } }, 3000).unref()
      this.child = null
    }
    this.streamingNow = false
    this.updateStatus({ state: 'idle', error: undefined, streamStartedAt: undefined, refusedAt: undefined })
  }

  /** stop() and start()'s config-change branch null `this.child` before its
   *  exit event arrives, so the exit handler's stale-child guard swallows
   *  the 'stream-stopped' signal — the orchestrator then never completed
   *  the broadcast, no post-stream flow ran, and the session pin stayed
   *  stuck on the dead broadcast. Emit it synthetically whenever a stream
   *  is active at teardown time. (The Integrations checkbox is disabled
   *  while streaming, but this guarantees the state machine can't wedge
   *  from ANY caller — config reapplies included.) */
  private emitSyntheticStopIfStreaming(): void {
    if (!this.streamingNow) return
    this.streamingNow = false
    this.noteStreamEnd(undefined, 'the relay was stopped or started again')
    this.emit('stream-stopped', { code: null })
  }

  /** A stream is over: one line in the relay log, and the end of the
   *  stream in the network log. */
  private noteStreamEnd(code: number | null | undefined, why: string): void {
    const seconds = this.streamBeganAt ? (Date.now() - this.streamBeganAt) / 1000 : 0
    relayLog('relay', `stream ${this.streamNo} ended after ${Math.round(seconds)} s, about ${Math.round(this.megabytesSent)} MB sent (${why})`)
    if (this.config) {
      recordRelayStream({ event: 'end', server: this.config.youtubeBase, stream: this.streamNo, seconds, megabytes: this.megabytesSent, ...(code === undefined ? {} : { ffmpegExit: code }) })
    }
    this.streamBeganAt = 0
  }

  getStatus(): RelayStatus {
    return this.status
  }

  isRunning(): boolean {
    return this.child !== null
  }

  // ─── internals ──────────────────────────────────────────────────────────

  private configEquals(a: RelayConfig, b: RelayConfig): boolean {
    return a.port === b.port
      && a.listenHost === b.listenHost
      && a.inboundKey === b.inboundKey
      && a.requireKey === b.requireKey
      && a.youtubeBase === b.youtubeBase
      && a.outboundKey === b.outboundKey
  }

  private buildArgs(cfg: RelayConfig): string[] {
    // -listen 1 makes ffmpeg a one-shot RTMP server. -c copy forwards bytes
    // with zero re-encode — minimal CPU regardless of inbound bitrate.
    //
    // The listener takes a stream from this PC only unless the user has
    // opened it to the network (INTG-1, 2026-12-29; `cfg.listenHost`). It
    // listened on every network interface for everyone before, so another
    // device on the network could send a stream into it, and what the relay
    // receives goes out under the user's own stream key. Listening on the
    // loopback address also means Windows Firewall has nothing to ask about.
    return [
      '-hide_banner',
      '-loglevel', 'info',
      '-listen', '1',
      '-f', 'flv',
      '-i', `rtmp://${cfg.listenHost}:${cfg.port}/sm/${cfg.inboundKey}`,
      '-c', 'copy',
      '-f', 'flv',
      `${cfg.youtubeBase}/${cfg.outboundKey}`,
    ]
  }

  private spawn(): void {
    if (!this.config) return
    const cfg = this.config

    this.updateStatus({ state: 'starting' })

    const child = spawn(requireFfmpegBin(), this.buildArgs(cfg), {
      stdio: ['ignore', 'pipe', 'pipe'],
      // Detach=false (default) so SIGTERM from main can take it down cleanly
    })

    // Bump priority on Windows so packet forwarding stays prompt even if SM
    // is doing heavy work elsewhere. Best-effort — not fatal if it fails.
    if (child.pid && process.platform === 'win32') {
      try {
        os.setPriority(child.pid, os.constants.priority.PRIORITY_ABOVE_NORMAL)
      } catch { /* ignore */ }
    }

    this.child = child
    this.streamingNow = false
    this.outputBeforeStream = ''
    this.refusing = false
    this.outputPending = ''
    this.progressLoggedAt = 0
    this.processNo++
    relayLog('relay', `ffmpeg ${this.processNo} started${child.pid ? ` (process ${child.pid})` : ''}`)
    // Registered so quit kills it (a relay ffmpeg used to outlive the app
    // and hold the port) and so a replaced child that ignored SIGTERM is
    // swept (ffmpegChildren.ts).
    trackChild(child, 'relay', { id: 'relay', isLive: () => this.child === child })

    // All event handlers gate on `this.child === child` so stale events from
    // a child we've already replaced (e.g. on a port-change restart) don't
    // mutate manager state that now belongs to the new child. Without this,
    // the old child's delayed `exit` would clobber `this.child` and trigger
    // a phantom restart loop while the new child runs fine in the background.
    child.stderr?.on('data', (chunk: Buffer) => {
      if (this.child !== child) return
      const text = chunk.toString()
      this.keepFfmpegOutput(text)
      // The key check comes before anything else acts on the chunk: a sender
      // that is refused must never count as a stream that has started.
      if (cfg.requireKey && !this.streamingNow && this.refuseWithoutKey(child, text)) return
      this.handleStderr(text)
    })
    child.on('error', (err) => {
      if (this.child !== child) return
      // The message alone: the error object also holds the arguments, and
      // the last of them ends in the stream key.
      relayLog('relay', `ffmpeg could not be started: ${err.message}`)
      this.emit('error', `ffmpeg spawn failed: ${err.message}`)
      this.updateStatus({ state: 'error', error: err.message })
    })
    child.on('exit', (code, signal) => {
      if (this.child !== child) return
      this.handleExit(code, signal)
    })

    // ffmpeg in -listen 1 mode prints nothing while idle — it doesn't emit
    // a "now listening" log line. So instead of grepping for a message that
    // never comes, transition to 'listening' after a brief moment to bind
    // the port. If the spawn actually failed (EADDRINUSE etc.) the exit
    // handler fires inside that window and overrides the state.
    setTimeout(() => {
      if (this.child === child && this.status.state === 'starting') {
        this.updateStatus({ state: 'listening' })
      }
    }, 500)
  }

  /** ffmpeg's own lines into the relay log: whole lines, with the progress
   *  lines thinned to one a minute (`shared/relayLogLines`). */
  private keepFfmpegOutput(text: string): void {
    const taken = takeLines(this.outputPending, text)
    this.outputPending = taken.pending
    for (const line of taken.lines) {
      if (isProgressLine(line)) {
        const megabytes = megabytesWritten(line)
        if (megabytes !== null) this.megabytesSent = megabytes
        const now = Date.now()
        if (now - this.progressLoggedAt < 60_000) continue
        this.progressLoggedAt = now
        relayLog('ffmpeg', line.trim())
        continue
      }
      relayLog('ffmpeg', ffmpegLineForLog(line))
    }
  }

  /** The key check of a relay that is open to the network. ffmpeg's
   *  listener takes a sender whatever key it carries and only prints a line
   *  about it, so the manager reads that line and stops ffmpeg at once. The
   *  line comes with the sender's first exchange, well before ffmpeg has
   *  read enough of the stream to connect to YouTube (`shared/relayGate`
   *  has the test). True when the sender was refused. */
  private refuseWithoutKey(child: ChildProcess, text: string): boolean {
    if (this.refusing) return true
    this.outputBeforeStream = (this.outputBeforeStream + text).slice(-8000)
    if (!sentWithWrongKey(this.outputBeforeStream)) return false
    this.refusing = true
    try { child.kill('SIGKILL') } catch { /* already gone */ }
    console.warn('[relay] refused a stream that did not carry the stream key')
    relayLog('relay', 'refused a sender that did not carry the stream key: ffmpeg was stopped before anything went on to YouTube')
    this.updateStatus({ refusedAt: Date.now() })
    return true
  }

  private handleStderr(text: string): void {

    // First sign of actual stream ingestion. ffmpeg prints "Stream mapping:"
    // once it's negotiated codecs with the inbound stream and is ready to mux.
    if (text.includes('Stream mapping:') && !this.streamingNow) {
      this.streamingNow = true
      this.streamNo++
      this.streamBeganAt = Date.now()
      this.megabytesSent = 0
      relayLog('relay', `stream ${this.streamNo} began: a sender connected and ffmpeg is forwarding it`)
      if (this.config) recordRelayStream({ event: 'start', server: this.config.youtubeBase, stream: this.streamNo })
      this.updateStatus({ state: 'streaming', streamStartedAt: Date.now(), refusedAt: undefined })
      this.emit('stream-started')
    }

    // Progress lines look like:
    //   frame=1234 fps=60 q=-1 size=12345kB time=00:02:34.21 bitrate=7500.0kb/s speed=1.0x
    // Throttle to 1/sec so we don't spam IPC.
    const m = text.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)\s+bitrate=(\d+(?:\.\d+)?)kbits\/s.*?speed=([\d.]+)x/)
    if (m && this.streamingNow) {
      const now = Date.now()
      if (now - this.lastStatsAt < 1000) return
      this.lastStatsAt = now
      const durationSec =
        parseInt(m[1], 10) * 3600 +
        parseInt(m[2], 10) * 60 +
        parseFloat(m[3])
      this.emit('stats', {
        kbps: parseFloat(m[4]),
        durationSec,
        speed: parseFloat(m[5]),
      })
    }

    // Surface unexpected error lines for diagnostics. ffmpeg's output is
    // noisy; we only emit the ones that look like real problems.
    if (/Error|error|failed|refused/.test(text) && !/Conversion failed!/.test(text)) {
      // The "Conversion failed!" line is the bookend after an error chain;
      // the actual error came earlier and would already have fired this branch.
      const line = text.trim().split('\n').find(l => /Error|error|failed|refused/.test(l))
      if (line) {
        // Remember the latest meaningful line so the crashed-repeatedly
        // error can say WHY (nothing subscribes to the 'error' event, so
        // without this the user only ever saw the generic message while
        // e.g. YouTube was rejecting a mistyped outbound key).
        // ffmpeg names the address it streams to in its errors, and that
        // address ends in the channel's stream key. This line is shown in
        // the app (the relay's status) and sent to every window, so the
        // key is taken out of it here, as it is out of the app log
        // (IDEA-6). The same line goes into that log.
        const shown = scrubForLog(line.trim())
        this.lastErrorLine = shown
        console.error(`[relay] ffmpeg: ${shown}`)
        this.emit('error', shown)
      }
    }
  }

  private handleExit(code: number | null, _signal: NodeJS.Signals | null): void {
    const wasStreaming = this.streamingNow
    this.streamingNow = false
    this.child = null
    // What ffmpeg printed last without a line end.
    if (this.outputPending.trim()) relayLog('ffmpeg', ffmpegLineForLog(this.outputPending))
    this.outputPending = ''
    relayLog('relay', `ffmpeg ${this.processNo} ended: exit code ${code ?? 'none'}${_signal ? `, signal ${_signal}` : ''}`)

    if (wasStreaming) {
      this.noteStreamEnd(code, 'ffmpeg ended')
      this.emit('stream-stopped', { code })
    }

    if (this.intentionalStop) {
      this.updateStatus({ state: 'idle', streamStartedAt: undefined })
      return
    }
    if (!this.config) {
      this.updateStatus({ state: 'idle', streamStartedAt: undefined })
      return
    }
    // A sender refused by the key check: ffmpeg was stopped on purpose, so
    // this exit does not count toward the crash budget. A device that keeps
    // trying could otherwise push the relay into its error state. The
    // listener is back after a short pause.
    if (this.refusing) {
      this.refusing = false
      relayLog('relay', 'listening again in 1 s (a refused sender does not count as a crash)')
      this.updateStatus({ state: 'restarting' })
      this.respawnTimer = setTimeout(() => {
        this.respawnTimer = null
        this.spawn()
      }, 1000)
      return
    }

    // Restart budget: max 2 restarts within 5 seconds. Beyond that, something
    // is systemically wrong (bad config, port permanently bound, etc.) — stop
    // hammering and surface an error.
    const now = Date.now()
    if (now - this.restartWindowStart > 5000) {
      this.restartWindowStart = now
      this.restartAttempts = 0
    }
    this.restartAttempts++
    if (this.restartAttempts > 2) {
      relayLog('relay', `gave up: ffmpeg ended three times within five seconds${this.lastErrorLine ? `. Its last error: ${this.lastErrorLine}` : ''}`)
      this.updateStatus({
        state: 'error',
        error: `Relay crashed repeatedly within a short window. Disable + re-enable to retry.${
          this.lastErrorLine ? ` Last ffmpeg error: ${this.lastErrorLine}` : ''
        }`,
      })
      return
    }

    this.updateStatus({ state: 'restarting' })
    // Crash during streaming → respawn fast (OBS may still be holding its connection
    // and will retry — we want to be back up before it gives up).
    // Crash while idle → small delay to avoid tight loop on bad config.
    const delay = wasStreaming ? 200 : 1500
    relayLog('relay', `starting ffmpeg again in ${delay} ms (restart ${this.restartAttempts} of 2 within five seconds)`)
    this.respawnTimer = setTimeout(() => {
      this.respawnTimer = null
      this.spawn()
    }, delay)
  }

  private updateStatus(patch: Partial<RelayStatus>): void {
    if (patch.state && patch.state !== this.status.state) relayLog('relay', `state: ${patch.state}`)
    this.status = { ...this.status, ...patch }
    this.emit('status-change', this.status)
  }
}

/** Singleton — there's only ever one relay per app instance, and it owns a
 *  privileged port. Modules that need access import this. */
export const relayManager = new RelayManager()
