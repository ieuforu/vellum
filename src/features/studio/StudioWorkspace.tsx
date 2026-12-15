import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

import { toast } from '#/components/ui/toast'
import { VellumEngine } from '#/engine/controller'
import type { PresetId, RendererBackend } from '#/engine/types'
import { getResolvedColorScheme, toggleColorScheme } from '#/lib/theme'

import { BenchmarkOverlay } from './BenchmarkCard'
import { HybridNodeEditor } from './HybridNodeEditor'
import { GaugeIcon, SunMoonIcon, XRayIcon } from './Icons'
import { StudioToolbar } from './StudioToolbar'
import { XRayPanel } from './XRayPanel'

import styles from './Studio.module.css'

const PRESET_OPTIONS: readonly { id: PresetId; label: string }[] = [
  { id: 'shader-lab', label: 'Shader Lab' },
  { id: 'studio', label: 'Studio' },
  { id: 'workflow-10k', label: '10k Graph' },
  { id: 'stress-100k', label: '100k Stress' },
]

const BACKEND_OPTIONS: readonly { id: RendererBackend; label: string }[] = [
  { id: 'webgpu', label: 'WebGPU' },
  { id: 'canvas2d', label: 'Canvas 2D' },
  { id: 'dom', label: 'DOM' },
]

// Single engine instance owned outside React component lifecycle
let singletonEngine: VellumEngine | null = null
function getEngine(): VellumEngine {
  if (!singletonEngine) {
    singletonEngine = new VellumEngine(
      typeof window !== 'undefined' ? getResolvedColorScheme() : 'dark',
    )
  }
  return singletonEngine
}

interface StudioWorkspaceProps {
  initialPreset?: PresetId | null
  onGoHome?: () => void
}

export function StudioWorkspace({ initialPreset = null, onGoHome }: StudioWorkspaceProps = {}) {
  const engine = getEngine()
  const snapshot = useSyncExternalStore(engine.subscribe, engine.getSnapshot, engine.getSnapshot)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const minimapRef = useRef<HTMLCanvasElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [panelOpen, setPanelOpen] = useState(true)
  const [dropActive, setDropActive] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')
  const minimapDragging = useRef(false)
  const dragDepth = useRef(0)

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const unmount = engine.mount(stage)
    if (initialPreset && engine.getSnapshot().preset !== initialPreset) {
      engine.setPreset(initialPreset)
    }
    return unmount
  }, [engine, initialPreset])

  useEffect(() => {
    engine.attachMinimap(snapshot.showMinimap ? minimapRef.current : null)
  }, [engine, snapshot.showMinimap])

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const sync = () => engine.setTheme(getResolvedColorScheme())
    media.addEventListener('change', sync)
    window.addEventListener('storage', sync)
    return () => {
      media.removeEventListener('change', sync)
      window.removeEventListener('storage', sync)
    }
  }, [engine])

  const handleToggleTheme = () => {
    const next = toggleColorScheme()
    engine.setTheme(next)
    setStatusMessage(
      next === 'dark' ? 'Switched to Studio dark theme' : 'Switched to Paper light theme',
    )
  }

  const handlePreset = (id: PresetId) => {
    engine.setPreset(id)
    setStatusMessage(`Loaded ${id} preset`)
  }

  const handleBackend = (id: RendererBackend) => {
    if (id === 'webgpu' && !snapshot.telemetry.webgpuSupported) return
    engine.setBackend(id)
    setStatusMessage(`Switched renderer to ${id}`)
  }

  const handleToggleXray = () => {
    const nextOpen = !snapshot.xray
    engine.toggleXray()
    if (nextOpen) setPanelOpen(true)
    setStatusMessage(nextOpen ? 'X-Ray spatial bounds enabled' : 'X-Ray spatial bounds hidden')
  }

  const handleFilesImported = async (files: Iterable<File>, x?: number, y?: number) => {
    const count = await engine.importImageFiles(files, x, y)
    if (count > 0) {
      toast.success(`Placed ${count} image${count > 1 ? 's' : ''} onto WebGPU canvas`)
      setStatusMessage(`Imported ${count} image${count > 1 ? 's' : ''}`)
    }
  }

  const panFromMinimapEvent = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = minimapRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const nx = Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(1, rect.width)))
    const ny = Math.max(0, Math.min(1, (event.clientY - rect.top) / Math.max(1, rect.height)))
    engine.panToMinimapNormalized(nx, ny)
  }

  const dotClass =
    snapshot.backend === 'webgpu'
      ? styles.dotWebgpu
      : snapshot.backend === 'canvas2d'
        ? styles.dotCanvas2d
        : styles.dotDom

  const showPanel = panelOpen || snapshot.xray
  const benchRunning = snapshot.benchmark.status === 'running'

  return (
    <main
      className={styles.workspace}
      data-vellum-studio=""
      onDragEnter={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        dragDepth.current++
        setDropActive(true)
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
      }}
      onDragLeave={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        dragDepth.current = Math.max(0, dragDepth.current - 1)
        if (dragDepth.current === 0) setDropActive(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        dragDepth.current = 0
        setDropActive(false)
        if (e.dataTransfer.files.length > 0) {
          void handleFilesImported(e.dataTransfer.files, e.clientX, e.clientY)
        }
      }}
    >
      {/* Hidden image file picker for toolbar "+ Image" button */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className={styles.srOnly}
        aria-label="Import images"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleFilesImported(e.target.files)
          }
          e.target.value = ''
        }}
      />

      {/* Live region for screen-reader action feedback */}
      <p role="status" className={styles.srOnly}>
        {statusMessage}
      </p>

      {/* Infinite Canvas Stage */}
      <div
        id="vellum-stage"
        ref={stageRef}
        className={styles.stage}
        aria-label="Vellum infinite WebGPU canvas"
      />

      {/* Drag & Drop Image Target Overlay */}
      {dropActive ? (
        <div className={styles.dropOverlay}>
          <div className={styles.dropLabel}>Drop images to place onto GPU canvas</div>
        </div>
      ) : null}

      {/* Automated 3-Backend Benchmark Replay Banner / Report Card */}
      <BenchmarkOverlay
        benchmark={snapshot.benchmark}
        onCancel={() => engine.cancelBenchmark()}
        onRerun={() => engine.startBenchmark()}
        onDismiss={() => engine.dismissBenchmark()}
      />

      {/* 1% Hybrid DOM Focused Card Editor */}
      {snapshot.editingNode ? (
        <HybridNodeEditor
          key={snapshot.editingNode.index}
          node={snapshot.editingNode}
          onCommit={(title, body) => {
            engine.commitEditing(title, body)
            setStatusMessage('Saved card text')
          }}
          onCancel={() => engine.cancelEditing()}
        />
      ) : null}

      {/* Top-Left: Brand + Active Backend + Scene Scale Presets */}
      <header className={styles.hudTopLeft}>
        <div className={styles.glassPill}>
          <a
            href="/"
            className={styles.brand}
            title="Back to Vellum overview"
            onClick={(e) => {
              if (!onGoHome || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                return
              }
              e.preventDefault()
              onGoHome()
            }}
          >
            <span className={styles.brandMark} aria-hidden="true" />
            Vellum
          </a>
          <span className={styles.statusBadge} title={snapshot.telemetry.webgpuStatus}>
            <span className={`${styles.dot} ${dotClass}`} aria-hidden="true" />
            {snapshot.backend === 'webgpu'
              ? 'WebGPU'
              : snapshot.backend === 'canvas2d'
                ? 'Canvas 2D'
                : 'DOM'}
            <span>·</span>
            <span>{snapshot.telemetry.fps}fps</span>
          </span>
        </div>

        <div className={styles.segmented} role="group" aria-label="Scene scale preset">
          {PRESET_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={styles.segButton}
              aria-pressed={snapshot.preset === opt.id}
              onClick={() => handlePreset(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className={styles.segmented}>
          <button
            type="button"
            className={styles.segButton}
            aria-pressed={benchRunning}
            title="Run automated 3-backend benchmark flight (WebGPU vs Canvas 2D vs DOM)"
            onClick={() => (benchRunning ? engine.cancelBenchmark() : engine.startBenchmark())}
          >
            <GaugeIcon />
            <span>{benchRunning ? 'Stop' : 'Bench'}</span>
          </button>
        </div>
      </header>

      {/* Top-Right: Renderer A/B Switcher + X-Ray + Theme */}
      <div className={styles.hudTopRight}>
        <div className={styles.segmented} role="group" aria-label="Renderer backend comparison">
          {BACKEND_OPTIONS.map((opt) => {
            const disabled =
              benchRunning || (opt.id === 'webgpu' && !snapshot.telemetry.webgpuSupported)
            return (
              <button
                key={opt.id}
                type="button"
                className={styles.segButton}
                aria-pressed={snapshot.backend === opt.id}
                aria-disabled={disabled}
                title={
                  opt.id === 'webgpu' && !snapshot.telemetry.webgpuSupported
                    ? `WebGPU unavailable: ${snapshot.telemetry.webgpuStatus}`
                    : `Render scene with ${opt.label}`
                }
                onClick={() => {
                  if (!disabled) handleBackend(opt.id)
                }}
              >
                {opt.label}
              </button>
            )
          })}
        </div>

        <div className={styles.segmented}>
          <button
            type="button"
            className={styles.segButton}
            aria-pressed={snapshot.xray}
            title="Toggle R-Tree spatial X-Ray overlay (X)"
            onClick={handleToggleXray}
          >
            <XRayIcon />
            <span>X-Ray</span>
          </button>

          <button
            type="button"
            className={styles.segButton}
            aria-pressed={showPanel}
            title="Toggle telemetry inspector drawer"
            onClick={() => setPanelOpen((prev) => !prev)}
          >
            Stats
          </button>

          <button
            type="button"
            className={styles.segButton}
            aria-label={
              snapshot.theme === 'dark'
                ? 'Switch to light Paper theme'
                : 'Switch to dark Studio theme'
            }
            title={snapshot.theme === 'dark' ? 'Paper light theme' : 'Studio dark theme'}
            onClick={handleToggleTheme}
          >
            <SunMoonIcon isDark={snapshot.theme === 'dark'} />
          </button>
        </div>
      </div>

      {/* Right X-Ray & Telemetry Inspector Drawer */}
      {showPanel ? (
        <XRayPanel
          snapshot={snapshot}
          onToggleGpuCulling={() => engine.toggleGpuCulling()}
          onToggleGrid={() => engine.toggleGrid()}
          onToggleAnimateEdges={() => engine.toggleAnimateEdges()}
          onToggleMinimap={() => engine.toggleMinimap()}
          onSelectAccent={(accent) => engine.setSelectedAccent(accent)}
          onSelectInkAccent={(accent) => engine.setInkAccent(accent)}
          onClearStrokes={() => engine.clearStrokes()}
          onDeleteSelected={() => engine.deleteSelected()}
          onUpdateShader={(patch) => engine.updateSelectedShader(patch)}
          onSpawnShader={(kind) => engine.spawnShaderNode(kind)}
          onDisconnectInput={() => engine.disconnectSelectedInput()}
          onExportPng={() => {
            void engine.exportSelectedShaderPng().then((ok) => {
              if (ok) toast.success('Exported live GPU texture as PNG')
              else toast.error('Switch to WebGPU backend to export shader texture')
            })
          }}
        />
      ) : null}

      {/* Bottom-Left Interactive Minimap */}
      {snapshot.showMinimap ? (
        <div className={styles.minimapWrap} aria-label="Scene minimap">
          <canvas
            ref={minimapRef}
            className={styles.minimapCanvas}
            onPointerDown={(e) => {
              minimapDragging.current = true
              e.currentTarget.setPointerCapture(e.pointerId)
              panFromMinimapEvent(e)
            }}
            onPointerMove={(e) => {
              if (!minimapDragging.current) return
              panFromMinimapEvent(e)
            }}
            onPointerUp={(e) => {
              minimapDragging.current = false
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId)
              }
            }}
          />
          <div className={styles.minimapFoot}>
            <span>{snapshot.telemetry.totalNodes.toLocaleString()} nodes</span>
            <span>
              {snapshot.telemetry.cameraX}, {snapshot.telemetry.cameraY}
            </span>
          </div>
        </div>
      ) : null}

      {/* Bottom-Center Accessible Floating Toolbar */}
      <StudioToolbar
        tool={snapshot.tool}
        zoom={snapshot.telemetry.zoom}
        canUndo={snapshot.canUndo}
        canRedo={snapshot.canRedo}
        onSelectTool={(tool) => engine.setTool(tool)}
        onSpawnNode={(kind) => engine.spawnCardAtCenter(kind)}
        onPickImages={() => fileInputRef.current?.click()}
        onUndo={() => engine.undo()}
        onRedo={() => engine.redo()}
        onZoomIn={() => engine.zoomBy(1.25)}
        onZoomOut={() => engine.zoomBy(0.8)}
        onResetZoom={() => engine.resetView()}
        onFit={() => engine.fitSelectionOrAll()}
      />
    </main>
  )
}
