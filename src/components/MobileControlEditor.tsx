/**
 * Universal On-Screen Button & HUD Layout Editor — Rapid Taxi World
 *
 * Uses the exact same shared coordinate manager (`customControlsLayout.ts`)
 * as actual gameplay so moving, resizing, changing opacity, or hiding any
 * button here matches live gameplay 1:1 across mobile, tablet, and desktop.
 *
 * Includes:
 *  - 4 mode tabs: On-Foot, Combat & Aim, Vehicle, Global HUD
 *  - Layout Code tab: Export, Copy, Import, Validate, Preview & Apply JSON
 *  - Visibility toggle, Size & Opacity sliders, Reset Button/Tab/All
 *  - Live Apply / Save confirmation with persistent localStorage sync
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  applyCustomControlsLayout,
  cloneCustomLayout,
  type ControlNodePlacement,
  type CustomControlsLayout,
  DEFAULT_SCREEN_REFERENCE,
  exportLayoutCode,
  getControlBaseDimensions,
  getDefaultCustomLayout,
  getDefaultTabLayout,
  type LayoutTabKey,
  MAX_OPACITY,
  MAX_PCT,
  MAX_SCALE,
  MIN_OPACITY,
  MIN_PCT,
  MIN_SCALE,
  resolveControlPlacement,
  syncGlobalHudToModes,
  useViewportSize,
  validateAndImportLayoutCode,
} from '../modules/customControlsLayout'

interface MobileControlEditorProps {
  open: boolean
  layout: CustomControlsLayout
  onSave: (next: CustomControlsLayout) => void
  onClose: () => void
}

type EditorPanelMode = LayoutTabKey | 'layoutCode'

const TAB_LABELS: Array<{ id: EditorPanelMode; label: string }> = [
  { id: 'onFoot', label: 'On-Foot' },
  { id: 'combat', label: 'Combat & Aim' },
  { id: 'vehicle', label: 'Vehicle' },
  { id: 'hud', label: 'Global HUD' },
  { id: 'layoutCode', label: 'Layout Code' },
]

function copyTextSafe(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    return navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => fallbackCopy(text))
  }
  return Promise.resolve(fallbackCopy(text))
}

function fallbackCopy(text: string): boolean {
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.left = '-9999px'
    ta.style.top = '0'
    document.body.appendChild(ta)
    ta.focus()
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}

export function MobileControlEditor({ open, layout, onSave, onClose }: MobileControlEditorProps) {
  const [panel, setPanel] = useState<EditorPanelMode>('onFoot')
  const [lastCanvasTab, setLastCanvasTab] = useState<LayoutTabKey>('onFoot')
  const [draft, setDraft] = useState<CustomControlsLayout>(() => cloneCustomLayout(layout))
  const [previewLayout, setPreviewLayout] = useState<CustomControlsLayout | null>(null)
  const [selectedId, setSelectedId] = useState<string>('joystick')
  const [statusMsg, setStatusMsg] = useState('')
  const [statusTone, setStatusTone] = useState<'info' | 'ok' | 'err'>('info')

  // Layout Code state
  const [importText, setImportText] = useState('')
  const [importError, setImportError] = useState('')
  const [importSummary, setImportSummary] = useState('')
  const [copiedFlag, setCopiedFlag] = useState(false)

  const stageRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{ id: string; pointerId: number } | null>(null)
  const vpSize = useViewportSize()
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({
    w: vpSize.w,
    h: Math.max(300, vpSize.h - 108),
  })

  useEffect(() => {
    if (!open) return
    setDraft(cloneCustomLayout(layout))
    setPreviewLayout(null)
    setImportError('')
    setImportSummary('')
    setCopiedFlag(false)
    setStatusMsg('')
  }, [open, layout])

  useEffect(() => {
    if (!open || panel === 'layoutCode') return
    const measure = () => {
      const el = stageRef.current
      if (!el) return
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) {
        setStageSize({ w: r.width, h: r.height })
      }
    }
    measure()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    if (ro && stageRef.current) ro.observe(stageRef.current)
    window.addEventListener('resize', measure)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [open, panel, vpSize.w, vpSize.h])

  const flashStatus = (msg: string, tone: 'info' | 'ok' | 'err' = 'info', ms = 2200) => {
    setStatusMsg(msg)
    setStatusTone(tone)
    if (ms > 0) {
      window.setTimeout(() => {
        setStatusMsg((cur) => (cur === msg ? '' : cur))
      }, ms)
    }
  }

  const exportedCode = useMemo(
    () => exportLayoutCode(previewLayout ?? draft, DEFAULT_SCREEN_REFERENCE),
    [draft, previewLayout],
  )

  if (!open) return null

  const activeTab: LayoutTabKey = panel === 'layoutCode' ? lastCanvasTab : panel
  const displayLayout = previewLayout ?? draft
  const activeMap = displayLayout[activeTab] as Record<string, ControlNodePlacement>
  const selected = activeMap[selectedId] ?? Object.values(activeMap)[0]
  const isPreviewing = previewLayout !== null

  const commitLayout = (next: CustomControlsLayout, toastText: string) => {
    const applied = applyCustomControlsLayout(next)
    setDraft(cloneCustomLayout(applied))
    setPreviewLayout(null)
    onSave(applied)
    flashStatus(toastText, 'ok', 2600)
  }

  const updateNode = (id: string, patch: Partial<ControlNodePlacement>) => {
    if (isPreviewing) return
    setDraft((prev) => {
      const section = { ...(prev[activeTab] as Record<string, ControlNodePlacement>) }
      if (!section[id]) return prev
      section[id] = { ...section[id], ...patch }
      return {
        ...prev,
        [activeTab]: section,
      }
    })
  }

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isPreviewing) return
    const drag = dragRef.current
    const el = stageRef.current
    if (!drag || !el || drag.pointerId !== e.pointerId) return
    e.preventDefault()
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const xPct = Math.max(MIN_PCT, Math.min(MAX_PCT, ((e.clientX - rect.left) / rect.width) * 100))
    const yPct = Math.max(MIN_PCT, Math.min(MAX_PCT, ((e.clientY - rect.top) / rect.height) * 100))
    updateNode(drag.id, {
      xPct: Math.round(xPct * 10) / 10,
      yPct: Math.round(yPct * 10) / 10,
    })
  }

  const endDrag = () => {
    dragRef.current = null
  }

  const handleResetSingle = () => {
    if (!selected || isPreviewing) return
    const defTab = getDefaultTabLayout(activeTab)
    const defNode = defTab[selected.id]
    if (!defNode) return
    updateNode(selected.id, { ...defNode })
    flashStatus(`Restored ${defNode.label} to default`, 'info', 1800)
  }

  const handleResetTab = () => {
    if (isPreviewing) return
    const defTab = getDefaultTabLayout(activeTab)
    setDraft((prev) => ({
      ...prev,
      [activeTab]: defTab,
    }))
    flashStatus(`Reset ${TAB_LABELS.find((t) => t.id === activeTab)?.label ?? activeTab} layout`, 'info', 1800)
  }

  const handleResetAll = () => {
    setPreviewLayout(null)
    setDraft(getDefaultCustomLayout())
    setImportSummary('')
    setImportError('')
    flashStatus('All 4 layouts reset to defaults (press Apply to save)', 'info', 2400)
  }

  const handleSyncGlobalToModes = () => {
    if (isPreviewing) return
    const synced = syncGlobalHudToModes(draft)
    setDraft(synced)
    flashStatus('Top bar buttons synced to On-Foot, Combat & Vehicle (press Apply to save)', 'ok', 2600)
  }

  const handleApply = () => {
    if (isPreviewing && previewLayout) {
      commitLayout(previewLayout, 'Imported layout applied & saved ✓')
      setImportSummary('Applied imported layout permanently.')
      return
    }
    commitLayout(draft, 'Layout applied & saved permanently ✓')
  }

  const handleCopyCode = async () => {
    const ok = await copyTextSafe(exportedCode)
    if (ok) {
      setCopiedFlag(true)
      flashStatus('Layout Code copied to clipboard ✓', 'ok', 2200)
      window.setTimeout(() => setCopiedFlag(false), 2000)
    } else {
      flashStatus('Copy failed — select text in box and copy manually', 'err', 3000)
    }
  }

  const handlePreviewImport = () => {
    const res = validateAndImportLayoutCode(importText)
    if (!res.ok) {
      setImportError(res.error)
      setImportSummary('')
      setPreviewLayout(null)
      flashStatus(res.error, 'err', 3500)
      return
    }
    setImportError('')
    setImportSummary(res.summary)
    setPreviewLayout(res.layout)
    setPanel(lastCanvasTab)
    flashStatus('Previewing imported layout — press Apply Imported Layout to save', 'info', 4000)
  }

  const handleApplyImportDirect = () => {
    if (previewLayout) {
      commitLayout(previewLayout, 'Imported layout applied & saved ✓')
      setImportSummary('Applied imported layout permanently.')
      setImportError('')
      return
    }
    const res = validateAndImportLayoutCode(importText)
    if (!res.ok) {
      setImportError(res.error)
      setImportSummary('')
      flashStatus(res.error, 'err', 3500)
      return
    }
    setImportError('')
    setImportSummary('Validated, applied & saved permanently.')
    commitLayout(res.layout, 'Imported layout applied & saved ✓')
  }

  const handleCancelPreview = () => {
    setPreviewLayout(null)
    setImportSummary('')
    flashStatus('Preview canceled — current layout kept unchanged', 'info', 2200)
  }

  const switchPanel = (next: EditorPanelMode) => {
    setPanel(next)
    if (next !== 'layoutCode') {
      setLastCanvasTab(next)
      const first = Object.keys(displayLayout[next])[0]
      if (first) setSelectedId(first)
    }
  }

  const isCriticalHudControl = selected?.id === 'pause' || selected?.id === 'settings'

  return (
    <div
      className="fixed inset-0 z-[95] flex flex-col bg-slate-950/92 text-white backdrop-blur-sm"
      style={{ touchAction: 'none' }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-900/95 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-black uppercase tracking-wider text-amber-300">
            HUD Editor
          </span>
          <div className="flex overflow-x-auto rounded-lg border border-white/15 bg-black/45 p-0.5 text-[10px] font-bold">
            {TAB_LABELS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => switchPanel(t.id)}
                className={`whitespace-nowrap rounded-md px-2.5 py-1 transition ${
                  panel === t.id ? 'bg-amber-400 text-slate-950' : 'text-white/75 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {isPreviewing ? (
            <button
              type="button"
              onClick={handleCancelPreview}
              className="rounded-lg border border-amber-300/60 bg-amber-950/80 px-2.5 py-1.5 text-[10px] font-bold text-amber-200 hover:bg-amber-900"
            >
              Cancel Preview
            </button>
          ) : (
            <>
              {panel === 'hud' && (
                <button
                  type="button"
                  onClick={handleSyncGlobalToModes}
                  className="rounded-lg border border-sky-400/45 bg-sky-950/70 px-2 py-1.5 text-[10px] font-bold text-sky-200 hover:bg-sky-900/80"
                >
                  Sync Top Bar
                </button>
              )}
              <button
                type="button"
                onClick={handleResetTab}
                className="rounded-lg border border-white/15 bg-white/10 px-2 py-1.5 text-[10px] font-bold text-white/90 hover:bg-white/20"
              >
                Reset Tab
              </button>
              <button
                type="button"
                onClick={handleResetAll}
                className="rounded-lg border border-rose-400/35 bg-rose-950/60 px-2 py-1.5 text-[10px] font-bold text-rose-200 hover:bg-rose-900/70"
              >
                Reset All
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleApply}
            className="rounded-lg bg-emerald-500 px-3 py-1.5 text-[10px] font-black text-slate-950 shadow hover:bg-emerald-400"
          >
            {isPreviewing ? 'Apply Imported Layout' : 'Apply'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/20 bg-slate-800 px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-slate-700"
          >
            Close
          </button>
        </div>
      </div>

      {/* Preview Mode Banner */}
      {isPreviewing && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-400/40 bg-amber-500/20 px-3 py-1.5 text-[11px] font-bold text-amber-200">
          <span>
            PREVIEWING IMPORTED LAYOUT — Not saved yet. {importSummary}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleApply}
              className="rounded bg-emerald-500 px-2.5 py-0.5 text-[10px] font-black text-slate-950 hover:bg-emerald-400"
            >
              Apply Imported Layout
            </button>
            <button
              type="button"
              onClick={handleCancelPreview}
              className="rounded border border-white/25 bg-black/40 px-2 py-0.5 text-[10px] font-bold text-white"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {/* Main Content: Interactive Canvas OR Layout Code Panel */}
      {panel === 'layoutCode' ? (
        <div
          className="flex-1 overflow-y-auto px-3 py-3 sm:px-6 sm:py-4"
          style={{ touchAction: 'pan-y' }}
        >
          <div className="mx-auto grid max-w-4xl grid-cols-1 gap-4 md:grid-cols-2">
            {/* Export Layout Code */}
            <div className="flex flex-col gap-2.5 rounded-2xl border border-white/15 bg-slate-900/90 p-3.5 shadow-xl">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-black uppercase tracking-wider text-emerald-300">
                    Export Layout Code
                  </h3>
                  <p className="mt-0.5 text-[10px] text-white/65">
                    Includes all 4 modes (On-Foot, Combat, Vehicle, Global HUD) using normalized 0–1 coordinates.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="shrink-0 rounded-lg bg-emerald-500 px-3 py-1.5 text-[11px] font-black text-slate-950 hover:bg-emerald-400 active:scale-95"
                >
                  {copiedFlag ? 'Copied ✓' : 'Copy Code'}
                </button>
              </div>
              <textarea
                readOnly
                value={exportedCode}
                aria-label="Exported HUD layout code"
                onFocus={(e) => e.currentTarget.select()}
                className="h-64 w-full resize-none rounded-xl border border-white/15 bg-black/60 p-2.5 font-mono text-[10px] leading-relaxed text-emerald-100 focus:border-emerald-400 focus:outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-white/60">
                <span>Format: Rapid Taxi World · hud-control-layout v1</span>
                <button
                  type="button"
                  onClick={() => commitLayout(draft, 'Current layout saved permanently ✓')}
                  className="rounded-md border border-white/20 bg-white/10 px-2.5 py-1 font-bold text-white hover:bg-white/20"
                >
                  Save Current Layout
                </button>
              </div>
            </div>

            {/* Import Layout Code */}
            <div className="flex flex-col gap-2.5 rounded-2xl border border-white/15 bg-slate-900/90 p-3.5 shadow-xl">
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
                  Import Layout Code
                </h3>
                <p className="mt-0.5 text-[10px] text-white/65">
                  Paste a saved layout JSON code below. Strict validation runs first — your active layout is never overwritten until you click Apply.
                </p>
              </div>
              <textarea
                value={importText}
                onChange={(e) => {
                  setImportText(e.target.value)
                  if (importError) setImportError('')
                }}
                placeholder='Paste Rapid Taxi World JSON layout code here...'
                aria-label="Import HUD layout code"
                spellCheck={false}
                className="h-64 w-full resize-none rounded-xl border border-white/15 bg-black/60 p-2.5 font-mono text-[10px] leading-relaxed text-amber-50 placeholder:text-white/30 focus:border-amber-400 focus:outline-none"
              />
              {importError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-400/50 bg-rose-950/75 px-2.5 py-1.5 text-[10.5px] font-bold text-rose-200"
                >
                  {importError}
                </div>
              )}
              {importSummary && !importError && (
                <div className="rounded-lg border border-emerald-400/40 bg-emerald-950/60 px-2.5 py-1.5 text-[10.5px] font-bold text-emerald-200">
                  {importSummary}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handlePreviewImport}
                  className="rounded-lg border border-amber-300/60 bg-amber-500/20 px-3 py-1.5 text-[11px] font-black text-amber-200 hover:bg-amber-500/35"
                >
                  Preview Imported Layout
                </button>
                <button
                  type="button"
                  onClick={handleApplyImportDirect}
                  className="rounded-lg bg-emerald-500 px-3 py-1.5 text-[11px] font-black text-slate-950 hover:bg-emerald-400"
                >
                  Apply Imported Layout
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportText('')
                    setImportError('')
                    setImportSummary('')
                    setPreviewLayout(null)
                  }}
                  className="rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-[10px] font-bold text-white/80 hover:bg-white/20"
                >
                  Clear
                </button>
              </div>
            </div>
          </div>

          {statusMsg && (
            <div className="mx-auto mt-3 max-w-4xl text-center">
              <span
                className={`inline-block rounded-full border px-3 py-1 text-[10.5px] font-bold ${
                  statusTone === 'ok'
                    ? 'border-emerald-400/50 bg-emerald-950/80 text-emerald-200'
                    : statusTone === 'err'
                      ? 'border-rose-400/50 bg-rose-950/80 text-rose-200'
                      : 'border-white/15 bg-slate-900/90 text-white/85'
                }`}
              >
                {statusMsg}
              </span>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Live 1:1 Preview & Drag Canvas */}
          <div
            ref={stageRef}
            onPointerMove={handleStagePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            className="relative flex-1 overflow-hidden bg-[radial-gradient(circle_at_center,rgba(56,189,248,0.08),transparent_72%)]"
          >
            <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.05)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.05)_1px,transparent_1px)] bg-[size:10%_10%]" />
            <div className="pointer-events-none absolute inset-x-0 top-2.5 z-30 flex items-center justify-center px-2">
              <span
                className={`rounded-full border px-3 py-0.5 text-[9.5px] font-bold uppercase tracking-wider backdrop-blur-sm ${
                  statusTone === 'ok' && statusMsg
                    ? 'border-emerald-400/60 bg-emerald-950/85 text-emerald-200'
                    : statusTone === 'err' && statusMsg
                      ? 'border-rose-400/60 bg-rose-950/85 text-rose-200'
                      : 'border-white/10 bg-slate-950/75 text-white/70'
                }`}
              >
                {statusMsg ||
                  (isPreviewing
                    ? 'Imported layout preview · Click Apply to save or Discard to cancel'
                    : `Drag any control · Exact ${Math.round(vpSize.w)}×${Math.round(vpSize.h)} live sync`)}
              </span>
            </div>

            {Object.values(activeMap).map((node) => {
              const spec = getControlBaseDimensions(node.id, vpSize.w, vpSize.h)
              const resolved = resolveControlPlacement(node, stageSize.w, stageSize.h, {
                baseW: spec.w,
                baseH: spec.h,
                positioning: 'absolute',
              })
              const isSel = selected?.id === node.id
              const isHidden = node.visible === false
              return (
                <button
                  key={node.id}
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    setSelectedId(node.id)
                    if (!isPreviewing) {
                      dragRef.current = { id: node.id, pointerId: e.pointerId }
                      try {
                        e.currentTarget.setPointerCapture(e.pointerId)
                      } catch {
                        /* ignore */
                      }
                    }
                  }}
                  style={{
                    ...resolved.style,
                    width: `${resolved.width}px`,
                    height: `${resolved.height}px`,
                    opacity: isHidden ? Math.min(0.28, resolved.opacity) : resolved.opacity,
                  }}
                  className={`flex select-none items-center justify-center border-2 text-[9px] font-black uppercase tracking-tight text-white shadow-xl ${
                    isPreviewing ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
                  } ${spec.round ? 'rounded-full' : 'rounded-xl'} ${
                    isHidden ? 'border-dashed border-white/40 bg-slate-900/40 line-through' : spec.accent
                  } ${isSel ? 'z-20 ring-2 ring-amber-300 ring-offset-2 ring-offset-slate-950' : 'z-10'}`}
                >
                  <span className="pointer-events-none px-1 text-center leading-tight">
                    {node.label}
                  </span>
                </button>
              )
            })}
          </div>

          {/* Selected Control Tuning Bar */}
          {selected ? (
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-white/10 bg-slate-900/95 px-3.5 py-2.5 text-[11px]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-amber-400/20 px-2 py-0.5 font-black uppercase text-amber-300">
                  {selected.label}
                </span>
                <span className="font-mono text-[10px] text-white/65">
                  X {Math.round(selected.xPct)}% · Y {Math.round(selected.yPct)}%
                </span>
                {!isPreviewing && (
                  <>
                    <button
                      type="button"
                      onClick={() => updateNode(selected.id, { visible: selected.visible === false })}
                      className={`rounded border px-2 py-0.5 text-[9.5px] font-bold ${
                        selected.visible === false
                          ? 'border-rose-400/50 bg-rose-950/70 text-rose-200'
                          : 'border-emerald-400/50 bg-emerald-950/60 text-emerald-200'
                      }`}
                    >
                      {selected.visible === false ? 'Hidden' : 'Visible'}
                    </button>
                    {isCriticalHudControl && selected.visible === false && (
                      <span className="text-[9.5px] font-semibold text-amber-300">
                        (Keyboard Esc still opens menu)
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={handleResetSingle}
                      className="rounded border border-white/15 bg-white/10 px-2 py-0.5 text-[9.5px] font-bold text-white/90 hover:bg-white/20"
                    >
                      Reset Button
                    </button>
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2">
                  <span className="font-semibold text-white/75">Size</span>
                  <input
                    type="range"
                    min={MIN_SCALE}
                    max={MAX_SCALE}
                    step={0.05}
                    disabled={isPreviewing}
                    value={selected.scale}
                    onChange={(e) => updateNode(selected.id, { scale: Number(e.target.value) })}
                    className="w-24 accent-amber-400 disabled:opacity-45"
                  />
                  <span className="w-9 font-mono text-[10px] text-white/80">
                    {Math.round(selected.scale * 100)}%
                  </span>
                </label>
                <label className="flex items-center gap-2">
                  <span className="font-semibold text-white/75">Opacity</span>
                  <input
                    type="range"
                    min={MIN_OPACITY}
                    max={MAX_OPACITY}
                    step={0.05}
                    disabled={isPreviewing}
                    value={selected.opacity}
                    onChange={(e) => updateNode(selected.id, { opacity: Number(e.target.value) })}
                    className="w-24 accent-sky-400 disabled:opacity-45"
                  />
                  <span className="w-9 font-mono text-[10px] text-white/80">
                    {Math.round(selected.opacity * 100)}%
                  </span>
                </label>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}
