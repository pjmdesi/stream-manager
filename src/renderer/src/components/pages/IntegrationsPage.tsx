import React, { useState, useEffect, useCallback, useRef } from 'react'
import { CheckCircle2, AlertCircle, Loader2, Eye, EyeOff, TrendingUpDown, Copy, Check, WifiOff, ListChecks } from 'lucide-react'
import type { RelayStatus, RelayStats, OrchestratorEvent } from '../../types'
import { Youtube, Twitch, Claude } from '../ui/BrandIcons'
import { Button } from '../ui/Button'
import { Card, CardHeader } from '../ui/Card'
import { Switch } from '../ui/Switch'
import { Input, Select, Textarea, NumberInput } from '../ui/Input'
import { Modal } from '../ui/Modal'
import { Tooltip } from '../ui/Tooltip'
import { SegmentedRadio } from '../ui/SegmentedRadio'
import { useStore } from '../../hooks/useStore'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { isRelayKey, relayListen } from '../../../../shared/relayGate'
import { makeRelayKey } from '../../../../shared/relayKey'
import { quotaColor } from '../../lib/quotaColor'
import { cleanIpcError } from '../../lib/ipcError'
import { YouTubeImportModal } from '../streams/YouTubeImportModal'
import { YouTubeSetupWizard } from '../YouTubeSetupWizard'
import { YouTubeLinkModal } from '../streams/YouTubeLinkModal'


/** HH:MM:SS for the relay duration (drops the hours segment when zero).
 *  Mirrors the sidebar widget's formatter. */
function srFormatDuration(s: number): string {
  if (!Number.isFinite(s) || s < 0) return '0:00'
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = Math.floor(s % 60)
  const mm = String(m).padStart(2, '0')
  const ss = String(sec).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`
}

// ─── Main page ────────────────────────────────────────────────────────────────

// Last-known quota, kept across remounts. The page is switch-mounted, so
// without this the quota line pops in after the async fetch and shifts the
// YouTube card on every visit.
let lastYtQuota: { exceeded: boolean; resetsAt: string | null; used: number; limit: number } | null = null

/** A key or a secret: dots until the eye is clicked. The page decides when
 *  it may show (`requestReveal`). */
function SecretInput({ shown, onToggle, ...props }: { shown: boolean; onToggle: () => void } & Omit<React.ComponentProps<typeof Input>, 'type' | 'suffix'>) {
  return (
    <Input
      type={shown ? 'text' : 'password'}
      className="font-mono"
      suffix={
        <button type="button" onClick={onToggle} aria-label={shown ? 'Hide' : 'Show'} className="text-secondary hover:text-primary transition-colors">
          {shown ? <EyeOff size={13} /> : <Eye size={13} />}
        </button>
      }
      {...props}
    />
  )
}

export function IntegrationsPage({ initialStatus }: {
  /** Last-known per-service status from the nav indicator (App keeps it
   *  fresh continuously). Seeds the connected/valid state synchronously so
   *  a remount doesn't flash the disconnected layout — most visibly the
   *  expanded YouTube setup instructions — before this page's own checks
   *  land. Seed only; the page's checks stay authoritative after mount. */
  initialStatus?: Record<'youtube' | 'twitch' | 'claude', { setUp: boolean; healthy: boolean }>
}) {
  const { config, updateConfig } = useStore()
  // OS-level connectivity — drives the offline banner and blocks
  // ENABLING the relay (never disables an already-running session).
  const online = useOnlineStatus()

  // ── YouTube state ─────────────────────────────────────────────────────────
  // Credential inputs bind directly to config (auto-save on every keystroke).
  // No local mirror state and no Save button needed.
  const [ytConnected, setYtConnected] = useState(initialStatus?.youtube.setUp ?? false)
  const [ytTokenValid, setYtTokenValid] = useState(initialStatus?.youtube.healthy ?? true)
  const [ytTokenError, setYtTokenError] = useState<string | null>(null)
  // Why the last validation failed: 'auth' = Google rejected the token
  // (genuinely expired/revoked), 'network' = the check itself couldn't
  // reach Google — NOT a token problem, so don't say "expired".
  const [ytTokenIssue, setYtTokenIssue] = useState<'auth' | 'network' | null>(null)
  const [ytConnecting, setYtConnecting] = useState(false)
  const [ytError, setYtError] = useState<string | null>(null)
  const [ytQuota, setYtQuota] = useState<{ exceeded: boolean; resetsAt: string | null; used: number; limit: number } | null>(lastYtQuota)
  const [importModalOpen, setImportModalOpen] = useState(false)
  const [linkModalOpen, setLinkModalOpen] = useState(false)

  // ── Stream Relay ──────────────────────────────────────────────────────────
  // Localhost RTMP server that forwards OBS/Aitum to YouTube. Enable flag,
  // port, and outbound key (channel's persistent stream key) live in
  // electron-store. Live status comes from the main-process RelayManager
  // via IPC subscription so the section can show "Listening / Streaming /
  // Error" without needing to re-poll. Validation gates the enable toggle
  // to "outbound key looks like a YouTube stream key" — the canonical
  // format is four dash-separated 4-char blocks (`xxxx-xxxx-xxxx-xxxx`).
  const [srPort, setSrPort] = useState<string>(String(config.streamRelayPort ?? 1935))
  const [srOutboundKey, setSrOutboundKey] = useState<string>(config.streamRelayOutboundKey ?? '')
  const [srFetchingKey, setSrFetchingKey] = useState(false)
  const [srFetchError, setSrFetchError] = useState<string | null>(null)
  // Which copyable row was just copied: 'server', 'key', or a network address.
  const [srCopied, setSrCopied] = useState<string | null>(null)
  // This PC's addresses on its networks, for the row a second PC copies.
  const [srAddresses, setSrAddresses] = useState<string[]>([])
  const [srStatus, setSrStatus] = useState<RelayStatus>({ state: 'idle' })
  const [srStats, setSrStats] = useState<RelayStats | null>(null)
  const [srLifecycle, setSrLifecycle] = useState<OrchestratorEvent | null>(null)
  // "Use custom port" — UI affordance to hide the port field by default.
  // Initialized from current config: if the port differs from the default
  // 1935, the user has clearly customized it and we want the field visible.
  const [srUseCustomPort, setSrUseCustomPort] = useState(() => (config.streamRelayPort ?? 1935) !== 1935)

  // Resync local fields when the saved config changes (e.g. after an external edit).
  useEffect(() => {
    setSrPort(String(config.streamRelayPort ?? 1935))
    setSrOutboundKey(config.streamRelayOutboundKey ?? '')
  }, [config.streamRelayPort, config.streamRelayOutboundKey])

  // Subscribe to live relay status + stats + lifecycle so the card mirrors the
  // sidebar widget (kbps/duration/speed while streaming, lifecycle stage +
  // grace countdown). Cleanup is from the preload subscriber pattern — each
  // `on*` returns its own unsubscribe fn. Stats reset on stream start/stop.
  useEffect(() => {
    window.api.streamRelayGetStatus().then(setSrStatus).catch(() => {})
    const offs = [
      window.api.onRelayStatus(setSrStatus),
      window.api.onRelayStats(setSrStats),
      window.api.onRelayStreamStarted(() => setSrStats(null)),
      window.api.onRelayStreamStopped(() => setSrStats(null)),
      window.api.onRelayLifecycle(setSrLifecycle),
    ]
    return () => { for (const off of offs) off() }
  }, [])

  // Key looks like a YouTube stream key: four 4-char dash-separated blocks.
  // Used to gate the enable toggle; if it doesn't look like a real key, the
  // relay would just fail at YouTube's ingest anyway. Loose match — YouTube
  // has historically used both 4x4 and 5x4 patterns over the years.
  const srOutboundKeyLooksValid = /^[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4,5}(-[a-z0-9]{4,5})?$/i.test(srOutboundKey.trim())

  // Lock configuration fields AND the Enabled checkbox while a stream is
  // actively flowing through the relay — any edit that triggers a ffmpeg
  // rebind (port, outbound key) tears down the live connection, and
  // disabling mid-stream kills the feed with the broadcast still live.
  // Emergency exit if it's ever truly needed: quit SM (ffmpeg dies with it).
  const srIsStreaming = srStatus.state === 'streaming'
  const srFieldsLocked = !ytConnected || srIsStreaming

  const srAutoFillDefaultKey = async () => {
    setSrFetchingKey(true)
    setSrFetchError(null)
    try {
      const res = await window.api.youtubeGetDefaultStreamKey()
      if (!res) {
        setSrFetchError("No stream key found. Make sure your channel has live streaming enabled, then try again.")
        return
      }
      setSrOutboundKey(res.streamName)
      // Persist BOTH the key (what gets pushed into the outbound RTMP URL)
      // and the streamId (what liveBroadcasts.bind needs). Saves the
      // orchestrator a pre-flight lookup at stream start.
      await updateConfig({ streamRelayOutboundKey: res.streamName, streamRelayStreamId: res.streamId })
    } catch (e: unknown) {
      const msg = cleanIpcError(e)
      // YouTube's raw "not enabled for live streaming" leaves the user stuck
      // with no way forward — spell out both escape routes (enable live
      // streaming, or reconnect under the right channel). Manual paste from
      // YT Studio always works as a fallback either way.
      setSrFetchError(
        /not enabled for live streaming/i.test(msg)
          ? `${msg} Enable live streaming for this channel in YouTube Studio — or if you connected the wrong Google account or brand channel, disconnect YouTube above and reconnect, picking the channel you stream on. You can also paste the key manually from YT Studio → Stream → Stream Key.`
          : msg,
      )
    } finally {
      setSrFetchingKey(false)
    }
  }

  const srSavePort = async () => {
    const n = parseInt(srPort, 10)
    if (!Number.isFinite(n) || n < 1 || n > 65535) return
    await updateConfig({ streamRelayPort: n })
    if (config.streamRelayEnabled) {
      // Apply immediately by reapplying the config — bounces the ffmpeg child
      await window.api.streamRelayReapplyConfig()
    }
  }
  // Apply the port 600 ms after it last changed, typed or spun, so the
  // relay visibly restarts on the new port without the user leaving the
  // field (2026-10-07: the save-on-blur made the change look ignored).
  useEffect(() => {
    const n = parseInt(srPort, 10)
    if (!Number.isFinite(n) || n < 1 || n > 65535) return
    if (n === (config.streamRelayPort ?? 1935)) return
    const t = setTimeout(() => { void srSavePort() }, 600)
    return () => clearTimeout(t)
  }, [srPort]) // eslint-disable-line react-hooks/exhaustive-deps

  const srToggleEnabled = async (next: boolean) => {
    if (next) {
      // Enabling means setup succeeded — a leftover Auto-fill error from
      // earlier in the flow would misread as "the relay is broken."
      setSrFetchError(null)
      // Commit the in-progress port + outbound key values + the enabled flag
      // first so (a) the renderer's local config state reflects the toggle
      // immediately, and (b) the child spawns with current edits, not the
      // last-saved values. The renderer is the source of truth for
      // streamRelayEnabled now — the IPC handlers no longer touch the store.
      const portNum = parseInt(srPort, 10)
      await updateConfig({
        streamRelayPort: Number.isFinite(portNum) && portNum > 0 ? portNum : 1935,
        streamRelayOutboundKey: srOutboundKey.trim(),
        streamRelayEnabled: true,
      })
      await window.api.streamRelayEnable()
    } else {
      await updateConfig({ streamRelayEnabled: false })
      await window.api.streamRelayDisable()
    }
  }

  // Switching off "Use custom port" resets the port to 1935 (and reapplies
  // config if the relay is running so the child rebinds). Switching on is
  // just a UI-visibility flip — the user picks a new value via the input.
  const srTogglePortMode = async (custom: boolean) => {
    setSrUseCustomPort(custom)
    if (!custom) {
      setSrPort('1935')
      await updateConfig({ streamRelayPort: 1935 })
      if (config.streamRelayEnabled) {
        await window.api.streamRelayReapplyConfig()
      }
    }
  }

  // Where the relay listens and which key a sender needs, from the saved
  // settings (the same rule the main process applies, `shared/relayGate`).
  const srListen = relayListen({
    allowNetwork: config.streamRelayAllowNetwork,
    networkKey: config.streamRelayNetworkKey,
    localKey: config.streamRelayInboundKey,
  })
  const srNewKey = (): string => makeRelayKey(count => crypto.getRandomValues(new Uint8Array(count)))

  // The relay open to the network (INTG-1). Turning it on makes the key a
  // sender has to carry, the first time; turning it off keeps that key, so
  // a second PC that was set up once works again when it comes back on.
  const srToggleNetwork = async (next: boolean) => {
    if (next) {
      const kept = config.streamRelayNetworkKey ?? ''
      await updateConfig({ streamRelayAllowNetwork: true, streamRelayNetworkKey: isRelayKey(kept) ? kept : srNewKey() })
    } else {
      await updateConfig({ streamRelayAllowNetwork: false })
    }
    if (config.streamRelayEnabled) await window.api.streamRelayReapplyConfig()
  }
  const srReplaceNetworkKey = async () => {
    await updateConfig({ streamRelayNetworkKey: srNewKey() })
    if (config.streamRelayEnabled) await window.api.streamRelayReapplyConfig()
  }
  useEffect(() => {
    if (!config.streamRelayAllowNetwork) return
    window.api.streamRelayNetworkAddresses().then(setSrAddresses).catch(() => {})
  }, [config.streamRelayAllowNetwork])

  const srCopyToClipboard = async (text: string, kind: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setSrCopied(kind)
      setTimeout(() => setSrCopied(null), 1500)
    } catch { /* clipboard refused — ignore */ }
  }

  // ── Twitch state ──────────────────────────────────────────────────────────
  // Credential inputs bind directly to config (auto-save on every keystroke
  // via updateConfig's optimistic-update path) — no local mirror state and
  // no Save button needed.
  const [twConnected, setTwConnected] = useState(initialStatus?.twitch.setUp ?? false)
  const [twConnecting, setTwConnecting] = useState(false)
  const [twError, setTwError] = useState<string | null>(null)

  // ── Claude state ──────────────────────────────────────────────────────────
  // API key binds directly to config (single-line input, no perceptible
  // typing lag). The system-prompt textarea is much longer-form, and
  // saving on every keystroke noticeably lagged typing — it now mirrors
  // into local state and commits on blur. Test-key result is local to
  // this session.
  const [claudeTesting, setClaudeTesting] = useState(false)
  const [claudeTestResult, setClaudeTestResult] = useState<{ valid: boolean; error?: string } | null>(null)
  // Mirror the persisted prompt into local state so typing doesn't
  // hit IPC on every keystroke. Resync when the persisted value
  // changes externally (only happens here via Disconnect, but kept
  // robust in case another writer appears).
  const [claudePromptLocal, setClaudePromptLocal] = useState(config.claudeSystemPrompt ?? '')
  useEffect(() => {
    setClaudePromptLocal(config.claudeSystemPrompt ?? '')
  }, [config.claudeSystemPrompt])
  // Models the connected account has access to (free vs. paid tiers differ),
  // fetched from the Anthropic models API so the dropdown only offers valid
  // choices. Loaded on mount (if a key exists) and after a successful test.
  const [claudeModels, setClaudeModels] = useState<Array<{ id: string; displayName: string }>>([])
  const [claudeModelsLoading, setClaudeModelsLoading] = useState(false)
  const [claudeModelsError, setClaudeModelsError] = useState<string | null>(null)
  const loadClaudeModels = useCallback(async (key: string) => {
    const k = key.trim()
    if (!k) { setClaudeModels([]); setClaudeModelsError(null); return }
    setClaudeModelsLoading(true); setClaudeModelsError(null)
    const res = await window.api.claudeListModels(k)
    if (res.ok) setClaudeModels(res.models)
    else setClaudeModelsError(res.error)
    setClaudeModelsLoading(false)
  }, [])

  // ── YouTube instructions toggle ───────────────────────────────────────────
  const [ytWizardOpen, setYtWizardOpen] = useState(false)

  // ── Secret reveal ─────────────────────────────────────────────────────────
  type RevealField = 'yt-secret' | 'tw-secret' | 'claude-key' | 'sr-key' | 'sr-net-key'
  const ALL_REVEAL_FIELDS: RevealField[] = ['yt-secret', 'tw-secret', 'claude-key', 'sr-key', 'sr-net-key']
  const [revealed, setRevealed] = useState<Set<RevealField>>(new Set())
  // 'all' is the sentinel for the header "Reveal all" action — the
  // confirmation modal is shared with the per-field reveal.
  const [pendingReveal, setPendingReveal] = useState<RevealField | 'all' | null>(null)

  const requestReveal = (field: RevealField) => {
    if (revealed.has(field)) {
      setRevealed(prev => { const s = new Set(prev); s.delete(field); return s })
    } else {
      setPendingReveal(field)
    }
  }
  const allRevealed = ALL_REVEAL_FIELDS.every(f => revealed.has(f))
  const toggleRevealAll = () => {
    // Hiding needs no confirmation; revealing routes through the warning modal.
    if (allRevealed) setRevealed(new Set())
    else setPendingReveal('all')
  }
  const confirmReveal = () => {
    if (pendingReveal === 'all') setRevealed(new Set(ALL_REVEAL_FIELDS))
    else if (pendingReveal) setRevealed(prev => new Set(prev).add(pendingReveal))
    setPendingReveal(null)
  }

  // Reset test result when the user changes the Claude key — otherwise a
  // stale "valid"/"invalid" badge would linger against a different key.
  useEffect(() => {
    setClaudeTestResult(null)
  }, [config.claudeApiKey])

  const checkYtToken = useCallback(() => {
    window.api.youtubeValidateToken().then(r => {
      setYtTokenValid(r.valid)
      setYtTokenIssue(r.valid ? null : (r.reason ?? 'auth'))
      setYtTokenError(r.valid ? null : (r.error ?? 'Token is invalid'))
    }).catch(() => {})
  }, [])
  useEffect(() => {
    window.api.youtubeGetStatus().then((s: { connected: boolean }) => {
      setYtConnected(s.connected)
      if (!s.connected) return
      checkYtToken()
    }).catch(() => {})
    window.api.twitchGetStatus().then((s: { connected: boolean }) => {
      setTwConnected(s.connected)
    }).catch(() => {})
    const key = (config.claudeApiKey ?? '').trim()
    if (key) loadClaudeModels(key)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Re-verify the token when connectivity returns — a validation that
  // failed while offline would otherwise stick as a failure until the
  // app restarts. Transition-guarded so mount doesn't double-validate.
  const onlineWasRef = useRef(online)
  useEffect(() => {
    const was = onlineWasRef.current
    onlineWasRef.current = online
    if (!was && online && ytConnected) checkYtToken()
  }, [online, ytConnected, checkYtToken])

  // A successful OAuth exchange (this page's Connect button or anywhere
  // else) refreshes the card AND the relay section live — the relay status
  // used to stay stale until the page was remounted, so a just-restarted
  // relay still read as down right after reconnecting YouTube.
  useEffect(() => {
    return window.api.onYouTubeConnected(() => {
      setYtConnected(true)
      checkYtToken()
      window.api.streamRelayGetStatus().then(setSrStatus).catch(() => {})
    })
  }, [checkYtToken])

  // Live YouTube quota usage — fetch once, then update on every API call
  // (main pushes 'youtube:quota-changed' as usage accrues / resets at PT midnight).
  useEffect(() => {
    const apply = (q: typeof lastYtQuota) => { lastYtQuota = q; setYtQuota(q) }
    window.api.youtubeGetQuotaState().then(apply).catch(() => {})
    return window.api.onYouTubeQuotaChanged(apply)
  }, [])

  // ── YouTube actions ───────────────────────────────────────────────────────
  // Core connect THROWS so the setup wizard can map Google's error to a
  // specific fix; the card's own button wraps it with the inline error state.
  const connectYtCore = async () => {
    await window.api.youtubeConnect()
    setYtConnected(true)
    setYtTokenValid(true)
    setYtTokenError(null)
    setYtTokenIssue(null)
  }
  const connectYt = async () => {
    setYtConnecting(true); setYtError(null)
    try { await connectYtCore() }
    catch (e: any) { setYtError(e.message) }
    finally { setYtConnecting(false) }
  }
  const disconnectYt = async () => {
    await window.api.youtubeDisconnect()
    setYtConnected(false)
    setYtTokenValid(true)
    setYtTokenError(null)
    setYtTokenIssue(null)
  }

  // ── Claude actions ────────────────────────────────────────────────────────
  const disconnectClaude = async () => {
    await updateConfig({ claudeApiKey: '', claudeSystemPrompt: '', claudeModel: '' })
    setClaudeTestResult(null)
    setClaudeModels([])
    setClaudeModelsError(null)
  }
  const testClaudeKey = async () => {
    const key = (config.claudeApiKey ?? '').trim()
    if (!key) return
    setClaudeTesting(true); setClaudeTestResult(null)
    const result = await window.api.claudeTestKey(key)
    setClaudeTestResult(result)
    setClaudeTesting(false)
    if (result.valid) loadClaudeModels(key)
  }

  // ── Twitch actions ────────────────────────────────────────────────────────
  const connectTw = async () => {
    setTwConnecting(true); setTwError(null)
    try { await window.api.twitchConnect(); setTwConnected(true) }
    catch (e: any) { setTwError(e.message) }
    finally { setTwConnecting(false) }
  }
  const disconnectTw = async () => { await window.api.twitchDisconnect(); setTwConnected(false) }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-3 px-6 py-4 border-b border-line-soft shrink-0">
        <div>
          <h1 className="text-lg font-semibold">Integrations</h1>
          <p className="text-xs text-secondary mt-0.5">Connect and manage your streaming platform accounts.</p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          className="ml-auto"
          onClick={toggleRevealAll}
          icon={allRevealed ? <EyeOff size={13} /> : <Eye size={13} />}
        >
          {allRevealed ? 'Hide all' : 'Reveal all'}
        </Button>
      </div>

      <div className="flex-1 overflow-hidden pr-2">
      <div className="h-full overflow-y-auto">
      <div className="flex flex-col gap-6 p-6 max-w-2xl mx-auto">

        {/* Offline notice — everything on this page needs internet
            (OAuth flows, API calls, the relay's push to YouTube). */}
        {!online && (
          <div className="flex items-start gap-2 text-[11px] bg-caution-500/10 border-caution-500/30 text-caution-200 note-shape px-3 py-2">
            <WifiOff size={13} className="shrink-0 mt-0.5" />
            <div className="flex-1">
              <div className="font-medium">No internet connection</div>
              <div className="text-caution-200/80 mt-0.5">
                Connecting accounts, syncing, and streaming through the relay need internet. This clears on its own once the connection is restored.
              </div>
            </div>
          </div>
        )}

        {/* ── YouTube ─────────────────────────────────────────────────────── */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2 px-1">
            <Youtube size={16} className="text-youtube-400 shrink-0" />
            <span className="text-xs font-semibold text-secondary uppercase tracking-wider">YouTube</span>
            <span className={`ml-auto text-xs font-medium ${
              !online ? 'text-caution-400' :
              ytConnected && ytTokenValid ? 'text-success-400' :
              ytConnected && !ytTokenValid ? 'text-caution-400' :
              'text-secondary'
            }`}>
              {!online ? 'Offline' :
               ytConnected && ytTokenValid ? 'Connected' :
               ytConnected && ytTokenIssue === 'network' ? 'Can’t reach YouTube' :
               ytConnected && !ytTokenValid ? 'Token expired' :
               'Not connected'}
            </span>
          </div>

          {/* Token expired banner — genuine auth failures only. A check
              that failed for network reasons says nothing about the
              token, and the Reconnect flow can't help (or even run)
              without internet. */}
          {online && ytConnected && !ytTokenValid && ytTokenIssue === 'auth' && (
            <div className="flex items-start gap-3 px-4 py-3 note-shape bg-caution-500/10 border-caution-500/30">
              <AlertCircle size={15} className="text-caution-400 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-caution-300">YouTube token expired</p>
                <p className="text-xs text-caution-400/70 mt-0.5">{ytTokenError ?? 'The stored token is no longer valid.'} Reconnect to restore access.</p>
              </div>
              <Button variant="primary" size="sm" onClick={connectYt} disabled={ytConnecting}
                icon={ytConnecting ? <Loader2 size={13} className="animate-spin" /> : <Youtube size={13} />}>
                {ytConnecting ? 'Connecting…' : 'Reconnect'}
              </Button>
            </div>
          )}

          {/* API quota usage (estimated) */}
          {ytConnected && ytQuota && (
            <Card>
              <CardHeader className="flex items-center gap-2">
                <span className="font-heading text-xs font-medium text-secondary">API quota used today</span>
                <span
                  className="ml-auto text-xs font-mono font-medium tabular-nums"
                  style={{ color: quotaColor(ytQuota.used / ytQuota.limit) }}
                >
                  {ytQuota.used.toLocaleString()} / {ytQuota.limit.toLocaleString()}
                </span>
              </CardHeader>
              <div className="px-4 py-3 flex flex-col gap-2">
                <div className="h-1.5 rounded-full bg-fill-soft overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.min(100, (ytQuota.used / ytQuota.limit) * 100)}%`,
                      backgroundColor: quotaColor(ytQuota.used / ytQuota.limit),
                    }}
                  />
                </div>
                <p className="text-[11px] text-secondary leading-relaxed">
                  Estimated YouTube Data API units used today against the default 10,000-unit daily
                  limit. Reads cost ~1 unit, writes ~50. This is an estimate and resets at midnight
                  Pacific Time.
                </p>
              </div>
            </Card>
          )}

          {/* Import from YouTube — requires folder-per-stream mode (dump mode has
              no per-stream folders to organize recordings into). */}
          {ytConnected && ytTokenValid && (
            <div className="bg-card border-line-soft card-shape px-4 py-3 flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <p className="font-heading text-xs font-medium text-label">Import from YouTube</p>
                <p className="text-[11px] text-secondary mt-0.5">
                  {config.streamMode === 'dump-folder'
                    ? 'Unavailable in dump-folder mode — switch to folder-per-stream so each import gets its own folder for recordings.'
                    : 'Create new stream items from your videos, or link videos to existing streams. Details + thumbnail only, not the video files.'}
                </p>
              </div>
              <Button size="sm" variant="ghost" disabled={config.streamMode === 'dump-folder'} onClick={() => setLinkModalOpen(true)}>Link existing…</Button>
              <Button size="sm" variant="ghost" disabled={config.streamMode === 'dump-folder'} onClick={() => setImportModalOpen(true)}>Import new…</Button>
            </div>
          )}
          <YouTubeImportModal isOpen={importModalOpen} onClose={() => setImportModalOpen(false)} />
          <YouTubeLinkModal isOpen={linkModalOpen} onClose={() => setLinkModalOpen(false)} />

          {/* YT Credentials */}
          <Card>
            <CardHeader>
              <span className="font-heading text-xs font-medium text-secondary">Google API Credentials</span>
            </CardHeader>
            <div className="px-4 py-4 flex flex-col gap-4">
              <div className="flex flex-col gap-2.5 text-xs text-secondary leading-relaxed">
                <p>
                  SM connects to YouTube with OAuth credentials you create yourself in the{' '}
                  <button onClick={() => window.api.openUrl('https://console.cloud.google.com')} className="text-accent-400 hover:text-accent-300 hover:underline transition-colors">Google Cloud Console</button>:
                  you get your own private API allowance, and the credentials are stored on this PC only,
                  never shared with anyone.
                </p>
                <div>
                  <Tooltip triggerClassName="flex w-fit" content={ytConnected ? 'Reopen the step-by-step connection guide' : 'Step-by-step guide with links and checks for every part of the Google setup'}>
                    <Button
                      size="sm"
                      variant={ytConnected ? 'secondary' : 'primary'}
                      icon={<ListChecks size={13} />}
                      onClick={() => setYtWizardOpen(true)}
                    >
                      {ytConnected ? 'Open the setup guide' : 'Set up with the guided walkthrough'}
                    </Button>
                  </Tooltip>
                </div>
              </div>
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-secondary">Client ID</label>
                  <Input
                    value={config.youtubeClientId ?? ''}
                    onChange={e => updateConfig({ youtubeClientId: e.target.value })}
                    placeholder="…apps.googleusercontent.com"
                    className="font-mono"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-secondary">Client Secret</label>
                  <SecretInput
                    shown={revealed.has('yt-secret')}
                    onToggle={() => requestReveal('yt-secret')}
                    value={config.youtubeClientSecret ?? ''}
                    onChange={e => updateConfig({ youtubeClientSecret: e.target.value })}
                    placeholder="GOCSPX-…"
                  />
                </div>
              </div>
              <div className="flex items-center gap-3">
                {!ytConnected
                  ? <Button variant="primary" size="sm" onClick={connectYt} disabled={!config.youtubeClientId || !config.youtubeClientSecret || ytConnecting}
                      icon={ytConnecting ? <Loader2 size={13} className="animate-spin" /> : <Youtube size={13} />}>
                      {ytConnecting ? 'Connecting…' : 'Connect to YouTube'}
                    </Button>
                  : <Button variant="danger" size="sm" onClick={disconnectYt}>Disconnect</Button>
                }
              </div>
              {ytConnecting && (
                <p className="text-xs text-caution-400/80 flex items-center gap-1.5">
                  <AlertCircle size={12} />
                  A Google sign-in page has opened in your browser — complete the sign-in there to continue.
                </p>
              )}
              {ytError && <p className="text-xs text-danger-400 flex items-center gap-1.5"><AlertCircle size={12} />{ytError}</p>}
            </div>
          </Card>

          <YouTubeSetupWizard
            isOpen={ytWizardOpen}
            onClose={() => setYtWizardOpen(false)}
            clientId={config.youtubeClientId ?? ''}
            clientSecret={config.youtubeClientSecret ?? ''}
            connected={ytConnected && ytTokenValid}
            onCredentials={(id, secret) => updateConfig({ youtubeClientId: id, youtubeClientSecret: secret })}
            onConnect={connectYtCore}
          />

          {/* ── Stream Relay ─────────────────────────────────────────────────
              Sub-card under YouTube because the relay is YouTube-specific.
              Gated by YouTube connection — the Enable toggle disables when
              not connected so users can't turn the feature on before the
              channel default key can be auto-fetched. */}
          <Card>
            {/* Card header: title on the left, live status + Enabled checkbox on the right */}
            <CardHeader className="flex items-center gap-3">
              {/* Matches the relay nav widget's identity icon (TrendingUpDown,
                  18px there) — deliberately larger than sibling header icons
                  so the section is recognizable as the widget's home. */}
              <TrendingUpDown size={16} className="text-accent-400 shrink-0" />
              <span className="font-heading text-xs font-medium text-secondary">Stream Relay</span>
              {/* Status pill always renders so the user has a clear "Off"
                  affordance when the feature is disabled. When enabled, the
                  pill tracks the manager's live state. */}
              <span className={`text-[11px] font-medium ${
                !config.streamRelayEnabled ? 'text-secondary' :
                srStatus.state === 'streaming' ? 'text-success-400' :
                srStatus.state === 'listening' ? 'text-primary' :
                srStatus.state === 'starting' || srStatus.state === 'restarting' ? 'text-caution-400' :
                srStatus.state === 'error' ? 'text-danger-400' :
                'text-secondary'
              }`}>
                {!config.streamRelayEnabled ? '○ Off' :
                 srStatus.state === 'streaming' ? '● Streaming' :
                 srStatus.state === 'listening' ? '● Listening' :
                 srStatus.state === 'starting' ? '● Starting…' :
                 srStatus.state === 'restarting' ? '● Restarting…' :
                 srStatus.state === 'error' ? '● Error' :
                 '○ Off'}
              </span>
              <div className="ml-auto">
                <Tooltip
                  content={srIsStreaming
                    ? 'Streaming through the relay right now. Stop your encoder first.'
                    : !online && !config.streamRelayEnabled
                      ? 'No internet connection.'
                      : "Fill in your channel's default stream key below first — Auto-fill it or paste it from YT Studio."}
                  open={
                    srIsStreaming ||
                    (!config.streamRelayEnabled && (!online || (ytConnected && !srOutboundKeyLooksValid)))
                      ? undefined : false
                  }
                >
                  <Switch
                    size="sm"
                    checked={config.streamRelayEnabled}
                    onChange={srToggleEnabled}
                    // Offline blocks ENABLING only — turning the relay
                    // off (or an already-enabled one) stays available,
                    // and a running session is never touched.
                    disabled={!ytConnected || srIsStreaming || (!config.streamRelayEnabled && (!srOutboundKeyLooksValid || !online))}
                    label="Enabled"
                  />
                </Tooltip>
              </div>
            </CardHeader>
            {/* Live activity strip — mirrors the sidebar widget so the user
                gets the same lifecycle stage + stats while the setup page is
                open during their first stream. Only renders when enabled and
                there's something transitional/streaming to show. */}
            {config.streamRelayEnabled && (() => {
              const lc = srLifecycle
              const streaming = srStatus.state === 'streaming'
              const transitional = lc && (lc.stage === 'binding' || lc.stage === 'waiting-for-ingest' || lc.stage === 'going-live')
              const lifecycleMsg =
                lc?.stage === 'binding' ? `Connecting broadcast${lc.broadcastTitle ? `: ${lc.broadcastTitle}` : '…'}` :
                lc?.stage === 'waiting-for-ingest' ? 'Waiting for YouTube to receive stream…' :
                lc?.stage === 'going-live' ? `Going live${lc.broadcastTitle ? ` as ${lc.broadcastTitle}` : '…'}` :
                lc?.stage === 'grace' ? `Finalizing in ${lc.graceRemainingSec ?? 30}s…` :
                lc?.stage === 'completing' ? 'Finalizing broadcast…' :
                (lc?.stage === 'no-broadcast' && streaming) ? 'Streaming without a bound broadcast (YouTube will auto-create one).' :
                null
              const errorMsg = lc?.stage === 'error' ? lc.error
                : (srStatus.state === 'error' ? srStatus.error : undefined)
              const showStats = streaming && srStats && !transitional
              if (!lifecycleMsg && !showStats && !errorMsg) return null
              return (
                <div className="px-4 py-2 border-b border-line-soft flex flex-wrap items-center gap-x-3 gap-y-1">
                  {lifecycleMsg && (
                    <span className={`text-[11px] tabular-nums ${lc?.stage === 'no-broadcast' ? 'text-secondary' : 'text-caution-400'}`}>
                      {lifecycleMsg}
                    </span>
                  )}
                  {showStats && (
                    <span className="flex items-center gap-2 text-[11px] text-secondary tabular-nums">
                      <span>{Math.round(srStats!.kbps)} kbps</span>
                      <span>·</span>
                      <span>{srFormatDuration(srStats!.durationSec)}</span>
                      {srStats!.speed < 0.97 && <span className="text-caution-400">· {srStats!.speed.toFixed(2)}x</span>}
                    </span>
                  )}
                  {errorMsg && <span className="text-[11px] text-danger-400 leading-tight">{errorMsg}</span>}
                </div>
              )
            })()}
            <div className="px-4 py-4 flex flex-col gap-4">
              <p className="text-xs text-secondary leading-relaxed">
                Routes your stream to YouTube with the option to automatically connect to the next scheduled
                broadcast in Stream Manager.
              </p>

              {/* Disconnected gate */}
              {!ytConnected && (
                <div className="flex items-start gap-2 px-3 py-2 note-shape bg-caution-500/10 border-caution-500/30 text-xs text-caution-300">
                  <AlertCircle size={12} className="shrink-0 mt-0.5" />
                  <span>Connect YouTube above to set up Stream Relay.</span>
                </div>
              )}

              {/* Streaming-software config display — bold copyable text rows.
                  The whole row is clickable; the icon sits next to the text
                  rather than at the far right edge so it's clear what the
                  click target encompasses. */}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-medium text-secondary">In your streaming software (OBS, etc.), configure a custom output:</span>
                <div className="flex flex-col gap-0.5">
                  <Tooltip content="Click to copy" triggerClassName="self-start">
                  <button
                    onClick={() => srCopyToClipboard(`rtmp://localhost:${srPort || 1935}/sm`, 'server')}
                    className="group flex items-center gap-3 px-2 py-1 btn-shape hover-layer transition-colors text-left"
                  >
                    <span className="text-xs text-secondary w-20 shrink-0">Server URL</span>
                    <code className="font-mono text-xs font-semibold text-primary">
                      rtmp://localhost:{srPort || 1935}/sm
                    </code>
                    {srCopied === 'server'
                      ? <Check size={12} className="text-success-400 shrink-0" />
                      : <Copy size={12} className="text-secondary group-hover:text-primary transition-colors shrink-0" />}
                  </button>
                  </Tooltip>
                  {/* The same server, as a second PC has to name it: this
                      PC's address on the network. Only while the relay is
                      open to the network. */}
                  {srListen.requireKey && srAddresses.map(address => (
                    <Tooltip key={address} content="Click to copy" triggerClassName="self-start">
                    <button
                      onClick={() => srCopyToClipboard(`rtmp://${address}:${srPort || 1935}/sm`, `net-${address}`)}
                      className="group flex items-center gap-3 px-2 py-1 btn-shape hover-layer transition-colors text-left"
                    >
                      <span className="text-xs text-secondary w-20 shrink-0">Second PC</span>
                      <code className="font-mono text-xs font-semibold text-primary">
                        rtmp://{address}:{srPort || 1935}/sm
                      </code>
                      {srCopied === `net-${address}`
                        ? <Check size={12} className="text-success-400 shrink-0" />
                        : <Copy size={12} className="text-secondary group-hover:text-primary transition-colors shrink-0" />}
                    </button>
                    </Tooltip>
                  ))}
                  {/* The key of a relay on this PC is the same word for
                      everyone and is shown. The key of a relay that is open
                      to the network keeps other devices out: dots until it
                      is revealed, and the click copies the key itself. */}
                  <div className="flex items-center gap-1 self-start">
                    <Tooltip content="Click to copy">
                    <button
                      onClick={() => srCopyToClipboard(srListen.key, 'key')}
                      className="group flex items-center gap-3 px-2 py-1 btn-shape hover-layer transition-colors text-left"
                    >
                      <span className="text-xs text-secondary w-20 shrink-0">Stream Key</span>
                      <code className="font-mono text-xs font-semibold text-primary">
                        {srListen.requireKey && !revealed.has('sr-net-key') ? '••••••••••••••••' : srListen.key}
                      </code>
                      {srCopied === 'key'
                        ? <Check size={12} className="text-success-400 shrink-0" />
                        : <Copy size={12} className="text-secondary group-hover:text-primary transition-colors shrink-0" />}
                    </button>
                    </Tooltip>
                    {srListen.requireKey && (
                      <>
                        <Tooltip content={revealed.has('sr-net-key') ? 'Hide the key' : 'Show the key'}>
                          <button
                            type="button"
                            onClick={() => requestReveal('sr-net-key')}
                            aria-label={revealed.has('sr-net-key') ? 'Hide the key' : 'Show the key'}
                            className="p-1.5 btn-shape hover-layer text-secondary hover:text-primary transition-colors"
                          >
                            {revealed.has('sr-net-key') ? <EyeOff size={13} /> : <Eye size={13} />}
                          </button>
                        </Tooltip>
                        <Tooltip content="Replace the key. The old one stops working.">
                          <Button variant="secondary" size="sm" onClick={srReplaceNetworkKey} disabled={srFieldsLocked}>
                            New key
                          </Button>
                        </Tooltip>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Streaming-lock notice */}
              {srIsStreaming && (
                <div className="flex items-start gap-2 px-3 py-2 note-shape bg-info-500/10 border-info-500/30 text-xs text-info-300">
                  <AlertCircle size={12} className="shrink-0 mt-0.5" />
                  <span>A stream is currently flowing through the relay — config fields are locked. Stop streaming to make changes.</span>
                </div>
              )}

              {/* Custom port — placed AFTER the streaming-software section so
                  if the user toggles a custom port, the URL preview above
                  is the next thing they look at for confirmation. */}
              <div className="flex flex-col gap-1.5">
                <Switch
                  size="sm"
                  checked={srUseCustomPort}
                  onChange={srTogglePortMode}
                  disabled={srFieldsLocked}
                  label="Use custom port"
                />
                {srUseCustomPort && (
                  <div className="flex flex-col gap-1 pl-6">
                    {/* NumberInput (app-wide number-field convention). The
                        value applies shortly after it stops changing (the
                        debounce effect by srSavePort): committing per
                        keystroke or spinner click would rebind the ffmpeg
                        child on every digit, and committing only when focus
                        left the field read as nothing happening. */}
                    <NumberInput
                      value={parseInt(srPort, 10) || 1935}
                      onChange={v => setSrPort(String(v))}
                      min={1}
                      max={65535}
                      disabled={srFieldsLocked}
                      disableShiftStep
                      size="lg"
                      className="w-28"
                      aria-label="Relay RTMP port"
                    />
                    <p className="text-xs text-secondary">RTMP's default is 1935. Change only if it conflicts with something else on your machine.</p>
                  </div>
                )}
              </div>

              {/* The relay open to the network (INTG-1), for streaming
                  software on a second PC. Off, the relay listens on this PC
                  only. On, it listens on every interface and refuses a
                  sender that does not carry the key above. */}
              <div className="flex flex-col gap-1.5">
                <Switch
                  size="sm"
                  checked={!!config.streamRelayAllowNetwork}
                  onChange={srToggleNetwork}
                  disabled={srFieldsLocked}
                  label="Allow a stream from another device on my network"
                />
                <p className="text-xs text-secondary pl-6">When off, the relay only takes a stream originating from this PC. When on, it can also accept a stream from another device on your network, such as a second PC.</p>
                {config.streamRelayAllowNetwork && (
                  <div className="flex items-start gap-2 px-3 py-2 note-shape bg-caution-500/10 border-caution-500/30 text-xs text-caution-300">
                    <AlertCircle size={12} className="shrink-0 mt-0.5" />
                    <span>Any device on your network can reach the relay now. It only takes a stream that carries the Stream Key above, so keep that key to yourself. Every sender needs it, your streaming software on this PC included. Windows Firewall may ask about ffmpeg: allow it for your network.</span>
                  </div>
                )}
              </div>

              {/* Outbound key (YouTube channel default) */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-secondary">YouTube channel default stream key</label>
                <div className="flex items-center gap-2">
                    <SecretInput
                      shown={revealed.has('sr-key')}
                      onToggle={() => requestReveal('sr-key')}
                      value={srOutboundKey}
                      onChange={e => {
                        setSrOutboundKey(e.target.value)
                        // A fetch error is about a PAST Auto-fill attempt —
                        // once the user starts entering the key themselves,
                        // it's stale and just reads as a lingering failure.
                        if (srFetchError) setSrFetchError(null)
                      }}
                      onBlur={() => {
                        const trimmed = srOutboundKey.trim()
                        // If the user pasted/edited the key, the cached streamId
                        // probably no longer matches. Clear it so the
                        // orchestrator does a fresh lookup on next stream-start.
                        const cleared = trimmed !== (config.streamRelayOutboundKey ?? '')
                        updateConfig(
                          cleared
                            ? { streamRelayOutboundKey: trimmed, streamRelayStreamId: '' }
                            : { streamRelayOutboundKey: trimmed },
                        )
                      }}
                      placeholder="xxxx-xxxx-xxxx-xxxx"
                      disabled={srFieldsLocked}
                      wrapperClassName="flex-1 min-w-0"
                    />
                  <Tooltip content="Fetch your channel's default ingestion key from YouTube and fill the field for you.">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={srAutoFillDefaultKey}
                      disabled={srFieldsLocked || srFetchingKey}
                      icon={srFetchingKey ? <Loader2 size={13} className="animate-spin" /> : undefined}
                    >
                      {srFetchingKey ? 'Fetching…' : 'Auto-fill'}
                    </Button>
                  </Tooltip>
                </div>
                <p className="text-xs text-secondary">
                  The persistent key for your channel's default ingestion stream. Click Auto-fill to grab it from YouTube,
                  or paste it manually from YT Studio → Stream → Stream Key.
                </p>
                {srOutboundKey && !srOutboundKeyLooksValid && (
                  <p className="text-xs text-caution-400 flex items-center gap-1.5 mt-0.5"><AlertCircle size={11} />Doesn't look like a YouTube key</p>
                )}
                {srFetchError && (
                  <p className="text-xs text-danger-400 flex items-start gap-1.5 mt-0.5">
                    <AlertCircle size={11} className="shrink-0 mt-0.5" />
                    <span>{srFetchError}</span>
                  </p>
                )}
              </div>

              {/* A sender the key check turned away. Without this line a
                  second PC with a mistyped key only sees its own software
                  fail to connect. */}
              {config.streamRelayEnabled && srListen.requireKey && srStatus.refusedAt && (
                <div className="flex items-start gap-2 px-3 py-2 note-shape bg-caution-500/10 border-caution-500/30 text-xs text-caution-300">
                  <AlertCircle size={12} className="shrink-0 mt-0.5" />
                  <span>A stream without this relay's Stream Key was refused at {new Date(srStatus.refusedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}. If it was yours, copy the Stream Key above into your streaming software.</span>
                </div>
              )}

              {/* Live error from manager */}
              {srStatus.state === 'error' && srStatus.error && (
                <div className="flex items-start gap-2 px-3 py-2 note-shape bg-danger-500/10 border-danger-500/30 text-xs text-danger-300">
                  <AlertCircle size={12} className="shrink-0 mt-0.5" />
                  <span>{srStatus.error}</span>
                </div>
              )}
            </div>
          </Card>

        </div>

        {/* ── Twitch ───────────────────────────────────────────────────────── */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2 px-1">
            <Twitch size={16} className="text-twitch-400 shrink-0" />
            <span className="text-xs font-semibold text-secondary uppercase tracking-wider">Twitch</span>
            <span className={`ml-auto text-xs font-medium ${
              !online ? 'text-caution-400' : twConnected ? 'text-success-400' : 'text-secondary'
            }`}>
              {!online ? 'Offline' : twConnected ? 'Connected' : 'Not connected'}
            </span>
          </div>

          {/* Twitch Credentials */}
          <Card>
            <CardHeader>
              <span className="font-heading text-xs font-medium text-secondary">Twitch API Credentials</span>
            </CardHeader>
            <div className="px-4 py-4 flex flex-col gap-4">
              <p className="text-xs text-secondary leading-relaxed">
                Create an application at{' '}
                <button onClick={() => window.api.openUrl('https://dev.twitch.tv/console')}
                  className="font-mono text-accent-400 hover:text-accent-300 hover:underline transition-colors">
                  dev.twitch.tv/console
                </button>
                {' '}using <strong className="text-label">Confidential</strong> as the Client Type,
                and add the following as a redirect URL:{' '}
                <span className="font-mono text-secondary select-all">http://localhost:42814/oauth2callback</span>
                {' '}Stored locally only.
              </p>
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-secondary">Client ID</label>
                  <Input
                    value={config.twitchClientId ?? ''}
                    onChange={e => updateConfig({ twitchClientId: e.target.value })}
                    placeholder="Twitch Client ID"
                    className="font-mono"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-secondary">Client Secret</label>
                  <SecretInput
                    shown={revealed.has('tw-secret')}
                    onToggle={() => requestReveal('tw-secret')}
                    value={config.twitchClientSecret ?? ''}
                    onChange={e => updateConfig({ twitchClientSecret: e.target.value })}
                    placeholder="Twitch Client Secret"
                  />
                </div>
              </div>
              <div className="flex items-center gap-3">
                {!twConnected
                  ? <Button variant="primary" size="sm" onClick={connectTw} disabled={!config.twitchClientId || !config.twitchClientSecret || twConnecting}
                      icon={twConnecting ? <Loader2 size={13} className="animate-spin" /> : <Twitch size={13} />}>
                      {twConnecting ? 'Connecting…' : 'Connect to Twitch'}
                    </Button>
                  : <Button variant="danger" size="sm" onClick={disconnectTw}>Disconnect</Button>
                }
              </div>
              {twConnecting && (
                <p className="text-xs text-caution-400/80 flex items-center gap-1.5">
                  <AlertCircle size={12} />
                  A Twitch sign-in page has opened in your browser — complete the sign-in there to continue.
                </p>
              )}
              {twError && <p className="text-xs text-danger-400 flex items-center gap-1.5"><AlertCircle size={12} />{twError}</p>}

              {/* Post-stream Twitch behavior — divider keeps it visually
                  grouped with the connection block above. Disabled when
                  Twitch isn't connected, but the option is visible so
                  users discover it exists. Tri-state: Always silently
                  pushes, Ask shows the post-stream modal, Never skips
                  entirely. Mirrors the buttons shown inside the modal. */}
              <div className="pt-3 border-t border-line-soft flex flex-col gap-2">
                <div>
                  <div className="text-sm font-medium text-primary">After a stream ends, push the next stream's Twitch details</div>
                  <div className="text-xs text-secondary">When a SM-orchestrated stream completes, the next-upcoming stream item's title, game, and tags can be pushed to your Twitch channel.</div>
                </div>
                <SegmentedRadio
                  aria-label="After a stream ends"
                  size="sm"
                  fit
                  disabled={!twConnected}
                  value={config.autoUpdateTwitchAfterStream ?? 'ask'}
                  onChange={value => updateConfig({ autoUpdateTwitchAfterStream: value })}
                  options={[
                    { value: 'always', label: 'Always', tooltip: 'Push silently after every stream' },
                    { value: 'ask', label: 'Ask', tooltip: 'Show a confirmation modal each time' },
                    { value: 'never', label: 'Never', tooltip: "Don't push, don't ask" },
                  ]}
                />
              </div>
            </div>
          </Card>
        </div>

        {/* ── Claude AI ───────────────────────────────────────────────────── */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2 px-1">
            <Claude size={16} className="text-claude-500 shrink-0" />
            <span className="text-xs font-semibold text-secondary uppercase tracking-wider">Claude AI</span>
            <span className={`ml-auto text-xs font-medium ${
              !online ? 'text-caution-400' : config.claudeApiKey ? 'text-success-400' : 'text-secondary'
            }`}>
              {!online ? 'Offline' : config.claudeApiKey ? 'Connected' : 'Not connected'}
            </span>
          </div>

          <Card>
            <CardHeader>
              <span className="font-heading text-xs font-medium text-secondary">Claude API</span>
            </CardHeader>
            <div className="px-4 py-4 flex flex-col gap-4">
              <p className="text-xs text-secondary leading-relaxed">
                Connect your Anthropic API key to enable AI-generated suggestions for stream titles, descriptions, and tags.
                Get a key at <button onClick={() => window.api.openUrl('https://console.anthropic.com')} className="text-accent-400 font-mono hover:text-accent-300 hover:underline transition-colors">console.anthropic.com</button>. Stored locally only.
              </p>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-secondary">API Key</label>
                <SecretInput
                  shown={revealed.has('claude-key')}
                  onToggle={() => requestReveal('claude-key')}
                  value={config.claudeApiKey ?? ''}
                  onChange={e => updateConfig({ claudeApiKey: e.target.value })}
                  placeholder="sk-ant-…"
                />
              </div>
              {(config.claudeApiKey ?? '').trim() && (
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-secondary">Model</label>
                    <Select
                      value={config.claudeModel ?? ''}
                      onChange={e => updateConfig({ claudeModel: e.target.value })}
                      aria-label="Model"
                    >
                      <option value="">Default (Claude Sonnet 4.6)</option>
                      {/* Stored model that isn't in the fetched list (not loaded
                          yet, or access changed) — keep it selectable so the
                          dropdown reflects the saved value. */}
                      {(config.claudeModel ?? '').trim() && !claudeModels.some(m => m.id === config.claudeModel) && (
                        <option value={config.claudeModel}>{config.claudeModel}</option>
                      )}
                      {claudeModels.map(m => (
                        <option key={m.id} value={m.id}>{m.displayName}</option>
                      ))}
                    </Select>
                  <p className="text-xs text-secondary flex items-center gap-1.5">
                    {claudeModelsLoading
                      ? <><Loader2 size={11} className="animate-spin" /> Loading available models…</>
                      : claudeModelsError
                        ? <span className="text-caution-400">Couldn’t load model list ({claudeModelsError}). Showing your saved choice — test the connection to retry.</span>
                        : <>Only models your account can access are listed. Larger models give better suggestions, especially tags; smaller ones are cheaper and faster.</>}
                  </p>
                </div>
              )}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-secondary">
                  Preferences / System Prompt
                  <span className="text-secondary font-normal ml-1">(optional)</span>
                </label>
                <Textarea
                  value={claudePromptLocal}
                  onChange={e => setClaudePromptLocal(e.target.value)}
                  onBlur={() => {
                    if (claudePromptLocal !== (config.claudeSystemPrompt ?? '')) {
                      updateConfig({ claudeSystemPrompt: claudePromptLocal })
                    }
                  }}
                  rows={4}
                  placeholder="e.g. I stream horror games. Keep titles under 60 characters. Always include the episode number. My channel tagline is …"
                />
                <p className="text-xs text-secondary">Tell Claude about your channel, content style, or any preferences for how suggestions should be worded.</p>
              </div>
              <div className="flex items-center gap-3 flex-wrap">
                <Button variant="secondary" size="sm" onClick={testClaudeKey}
                  disabled={!(config.claudeApiKey ?? '').trim() || claudeTesting}
                  icon={claudeTesting ? <Loader2 size={13} className="animate-spin" /> : undefined}>
                  {claudeTesting ? 'Testing…' : 'Test connection'}
                </Button>
                {config.claudeApiKey && (
                  <Button variant="danger" size="sm" onClick={disconnectClaude}>Disconnect</Button>
                )}
                {claudeTestResult && (
                  claudeTestResult.valid
                    ? <span className="flex items-center gap-1.5 text-xs text-success-400"><CheckCircle2 size={13} /> Connected</span>
                    : <span className="flex items-center gap-1.5 text-xs text-danger-400"><AlertCircle size={13} /> {claudeTestResult.error ?? 'Invalid key'}</span>
                )}
              </div>
            </div>
          </Card>
        </div>

      </div>
      </div>
      </div>

      {/* Reveal warning */}
      <Modal
        isOpen={pendingReveal !== null}
        onClose={() => setPendingReveal(null)}
        title={pendingReveal === 'all' ? 'Reveal all sensitive values?' : 'Reveal sensitive value?'}
        width="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPendingReveal(null)}>Cancel</Button>
            <Button variant="primary" onClick={confirmReveal}>{pendingReveal === 'all' ? 'Reveal all' : 'Reveal'}</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="text-sm text-label leading-relaxed">
            {pendingReveal === 'all'
              ? 'These values are sensitive and should be kept private.'
              : 'This value is sensitive and should be kept private.'}
          </p>
          {/* The points are the warning itself, so they take the strength of
              the sentence above them. */}
          <ul className="flex flex-col gap-1.5 text-xs text-label leading-relaxed list-disc list-outside ps-4 marker:text-muted">
            <li>{pendingReveal === 'all' ? 'Never share these with anyone.' : 'Never share this with anyone.'}</li>
            <li>Make sure you are not currently streaming or recording your screen.</li>
            <li>{pendingReveal === 'all' ? 'Hide the fields when you are done.' : 'Hide the field when you are done.'}</li>
          </ul>
        </div>
      </Modal>

    </div>
  )
}
