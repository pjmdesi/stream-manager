import { useEffect, useRef, useState } from 'react'
import ReactDOM from 'react-dom'
import { Palette, X, RotateCcw, Copy, Check, ChevronRight } from 'lucide-react'
import { useStore } from '../hooks/useStore'
import { THEMES, resolveThemeId } from '../themes'
import {
  TOKENS, type ThemeToken, type Draft, tokenValue, setToken, resetToken, resetDraft, useDraft, draftSize,
  exportThemeFile, isHex, setThemeEditorOpen, useThemeEditorOpen,
} from '../themes/editor'
import { Button } from './ui/Button'
import { NumberInput } from './ui/Input'
import { Tooltip } from './ui/Tooltip'

// The theme editor (Dev Tools): a floating panel that changes the current
// theme's colors while the app stays usable behind it. Every change lands in
// the theme's draft (themes/editor.ts), which recolors the app at once and
// survives a restart. "Copy theme file" gives the text to paste over the
// theme's file once a draft is worth keeping.

const POS_KEY = 'sm.themeEditor.pos'
const PANEL_W = 340

const SURFACES = TOKENS.filter(t => t.group === 'surfaces')
const TEXT = TOKENS.filter(t => t.group === 'text')
// Ramps in the theme file's order, one row per family.
const FAMILIES: { name: string; tokens: ThemeToken[] }[] = []
for (const t of TOKENS) {
  if (t.group === 'surfaces' || t.group === 'text') continue
  const last = FAMILIES[FAMILIES.length - 1]
  if (last && last.name === t.group) last.tokens.push(t)
  else FAMILIES.push({ name: t.group, tokens: [t] })
}

function loadPos(): { x: number; y: number } {
  try {
    const p: unknown = JSON.parse(localStorage.getItem(POS_KEY) ?? 'null')
    if (p && typeof p === 'object' && typeof (p as { x: unknown }).x === 'number' && typeof (p as { y: unknown }).y === 'number') return p as { x: number; y: number }
  } catch { /* fall through to the default spot */ }
  return { x: Math.max(8, window.innerWidth - PANEL_W - 24), y: 56 }
}

// Keeps the panel's header reachable when the window shrinks.
const clampPos = (p: { x: number; y: number }): { x: number; y: number } => ({
  x: Math.min(Math.max(8 - PANEL_W + 80, p.x), window.innerWidth - 80),
  y: Math.min(Math.max(44, p.y), window.innerHeight - 60),
})

const SWATCH = 'theme-editor-swatch shrink-0 rounded border border-white/20 cursor-pointer'

function HexField({ hex, onCommit }: { hex: string; onCommit: (hex: string) => void }) {
  const [text, setText] = useState(hex)
  // Follow the value when it changes from outside (the color input, a reset).
  useEffect(() => { setText(hex) }, [hex])
  const commit = (): void => {
    const v = text.trim().toLowerCase()
    const full = /^#?[0-9a-f]{6}$/.test(v) ? (v.startsWith('#') ? v : '#' + v) : null
    if (full && isHex(full)) onCommit(full)
    else setText(hex)
  }
  return (
    <input
      value={text}
      onChange={e => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setText(hex); (e.target as HTMLInputElement).blur() } }}
      spellCheck={false}
      aria-label="Hex value"
      className="w-[72px] bg-field border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-gray-200 focus:outline-none focus:ring-1 focus:ring-accent-500/50"
    />
  )
}

function SurfaceRow({ themeId, token, draft }: { themeId: string; token: ThemeToken; draft: Draft }) {
  const v = tokenValue(themeId, token, draft)
  return (
    <div className="flex items-center gap-2 h-7">
      <input
        type="color"
        value={v.hex}
        onChange={e => setToken(themeId, token, { hex: e.target.value })}
        aria-label={`${token.label} color`}
        className={`${SWATCH} w-6 h-6`}
      />
      <span className="flex-1 min-w-0 truncate text-xs text-gray-200">
        {token.label}
        {v.changed && <span className="inline-block w-1.5 h-1.5 rounded-full bg-blue-400 ml-1.5 align-middle" />}
      </span>
      {token.alphaVar && (
        <Tooltip content="Opacity, from 0 to 1" side="top">
          <NumberInput
            value={v.alpha}
            onChange={a => setToken(themeId, token, { alpha: a })}
            min={0}
            max={1}
            step={0.05}
            className="w-[68px]"
            aria-label={`${token.label} opacity`}
          />
        </Tooltip>
      )}
      <HexField hex={v.hex} onCommit={hex => setToken(themeId, token, { hex })} />
      <Tooltip content="Back to the theme's own value" side="left">
        <button
          type="button"
          disabled={!v.changed}
          onClick={() => resetToken(themeId, token)}
          aria-label={`Reset ${token.label}`}
          className="p-1 rounded text-gray-400 hover:text-gray-200 hover:bg-white/5 transition-colors disabled:opacity-25 disabled:hover:text-gray-400 disabled:hover:bg-transparent"
        >
          <RotateCcw size={11} />
        </button>
      </Tooltip>
    </div>
  )
}

function RampRow({ themeId, name, tokens, draft }: { themeId: string; name: string; tokens: ThemeToken[]; draft: Draft }) {
  return (
    <div className="flex items-center gap-2 h-6">
      <span className="w-14 shrink-0 truncate text-[11px] text-gray-400">{name}</span>
      <div className="flex items-center gap-[3px]">
        {tokens.map(token => {
          const v = tokenValue(themeId, token, draft)
          const title = tokens.length > 1 ? `${name}-${token.label}` : name
          return (
            <Tooltip key={token.varName} content={`${title}  ${v.hex}${v.changed ? '  (changed, right-click to reset)' : ''}`} side="top">
              <input
                type="color"
                value={v.hex}
                onChange={e => setToken(themeId, token, { hex: e.target.value })}
                onContextMenu={e => { e.preventDefault(); resetToken(themeId, token) }}
                aria-label={title}
                className={`${SWATCH} w-[18px] h-[18px] ${v.changed ? 'ring-1 ring-blue-400' : ''}`}
              />
            </Tooltip>
          )
        })}
      </div>
    </div>
  )
}

export function ThemeEditorPanel() {
  const open = useThemeEditorOpen()
  const { config, updateConfig } = useStore()
  const themeId = resolveThemeId(config.theme)
  const draft = useDraft(themeId)
  const changes = draftSize(themeId, draft)

  const [pos, setPos] = useState(loadPos)
  const [rampsOpen, setRampsOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  // Reset asks once more before it throws a draft away.
  const [confirmReset, setConfirmReset] = useState(false)
  const drag = useRef<{ dx: number; dy: number } | null>(null)

  useEffect(() => { if (!confirmReset) return; const t = setTimeout(() => setConfirmReset(false), 3000); return () => clearTimeout(t) }, [confirmReset])
  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(false), 1500); return () => clearTimeout(t) }, [copied])
  useEffect(() => {
    if (!open) return
    const onResize = (): void => setPos(p => clampPos(p))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [open])

  if (!open) return null

  const onHeaderDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if ((e.target as HTMLElement).closest('button, select')) return
    drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onHeaderMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (!drag.current) return
    setPos(clampPos({ x: e.clientX - drag.current.dx, y: e.clientY - drag.current.dy }))
  }
  const onHeaderUp = (): void => {
    if (!drag.current) return
    drag.current = null
    try { localStorage.setItem(POS_KEY, JSON.stringify(pos)) } catch { /* the spot is only a convenience */ }
  }

  const copy = async (): Promise<void> => {
    try { await navigator.clipboard.writeText(exportThemeFile(themeId)); setCopied(true) } catch { /* nothing to show: the button stays as it is */ }
  }

  return ReactDOM.createPortal(
    <div
      style={{ position: 'fixed', left: pos.x, top: pos.y, width: PANEL_W, zIndex: 9000 }}
      className="max-h-[80vh] flex flex-col bg-panel border border-white/20 rounded-xl shadow-2xl shadow-black/50 text-gray-200"
    >
      <div
        onPointerDown={onHeaderDown}
        onPointerMove={onHeaderMove}
        onPointerUp={onHeaderUp}
        className="flex items-center gap-2 pl-3 pr-1.5 py-1.5 border-b border-white/10 cursor-move select-none"
      >
        <Palette size={14} className="text-yellow-600 shrink-0" />
        <span className="text-sm font-semibold">Theme editor</span>
        <select
          value={themeId}
          onChange={e => { void updateConfig({ theme: e.target.value }) }}
          aria-label="Theme to edit"
          className="select-themed ml-auto bg-field border border-white/10 text-gray-200 text-xs rounded-lg pl-2 pr-7 py-1 focus:outline-none focus:ring-1 focus:ring-accent-500/50"
        >
          {THEMES.map(t => <option key={t.id} value={t.id} className="bg-field">{t.name}</option>)}
        </select>
        <Tooltip content="Close. The draft stays applied." side="bottom">
          <button
            type="button"
            onClick={() => setThemeEditorOpen(false)}
            aria-label="Close the theme editor"
            className="p-1.5 rounded text-gray-400 hover:text-gray-200 hover:bg-white/5 transition-colors"
          >
            <X size={14} />
          </button>
        </Tooltip>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2 flex flex-col gap-3">
        <section className="flex flex-col gap-0.5">
          <h3 className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 pb-1">Surfaces</h3>
          {SURFACES.map(t => <SurfaceRow key={t.varName} themeId={themeId} token={t} draft={draft} />)}
        </section>
        <section className="flex flex-col gap-0.5">
          <h3 className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 pb-1">Text</h3>
          {TEXT.map(t => <SurfaceRow key={t.varName} themeId={themeId} token={t} draft={draft} />)}
        </section>
        <section className="flex flex-col gap-0.5">
          <button
            type="button"
            onClick={() => setRampsOpen(o => !o)}
            aria-expanded={rampsOpen}
            className="flex items-center gap-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-gray-400 hover:text-gray-200 transition-colors"
          >
            <ChevronRight size={11} className={`transition-transform ${rampsOpen ? 'rotate-90' : ''}`} />
            Color ramps
          </button>
          {rampsOpen && FAMILIES.map(f => <RampRow key={f.name} themeId={themeId} name={f.name} tokens={f.tokens} draft={draft} />)}
        </section>
      </div>

      <div className="flex items-center gap-2 px-3 py-2 border-t border-white/10">
        <Tooltip content="Changes are kept as a draft on your PC, also after a restart, until they are reset" side="top" maxWidth="max-w-[240px]" triggerClassName="flex-1 min-w-0 flex">
          <span className="truncate text-[11px] text-gray-400">
            {changes === 0 ? 'No changes' : `${changes} changed`}
          </span>
        </Tooltip>
        <Button
          variant="ghost"
          size="sm"
          disabled={changes === 0}
          onClick={() => { if (confirmReset) { resetDraft(themeId); setConfirmReset(false) } else setConfirmReset(true) }}
          className={confirmReset ? 'text-red-400 hover:text-red-300' : ''}
        >
          {confirmReset ? 'Discard them?' : 'Reset'}
        </Button>
        <Tooltip content="The theme's file with these changes, to paste over the file in src/renderer/src/themes" side="top" maxWidth="max-w-[260px]">
          <Button variant="secondary" size="sm" icon={copied ? <Check size={12} /> : <Copy size={12} />} onClick={() => { void copy() }}>
            {copied ? 'Copied' : 'Copy theme file'}
          </Button>
        </Tooltip>
      </div>
    </div>,
    document.body,
  )
}
