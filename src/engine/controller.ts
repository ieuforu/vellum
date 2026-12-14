import { BenchmarkRunner } from './benchmark'
import { Camera2D } from './camera'
import { Canvas2DRenderer } from './canvas2dRenderer'
import { DomComparisonRenderer } from './domRenderer'
import { computeSmartGuides } from './guides'
import { getPalette } from './palette'
import { loadPresetIntoScene } from './presets'
import { SceneStore } from './scene'
import { SHADER_KIND_CATALOG } from './shaderGraph'
import {
  CODE_TO_NODE_KIND,
  type AccentId,
  type CanvasTheme,
  type CanvasTool,
  type EditingNodeSnapshot,
  type EngineTelemetry,
  type EngineUiSnapshot,
  type InkStroke,
  type LodLevel,
  type MarqueeRect,
  type NodeKind,
  type PendingConnection,
  type PresetId,
  type Rect,
  type RendererBackend,
  type ResizeHandle,
  type ShaderNodeConfig,
  type ShaderNodeKind,
  type SnapGuide,
} from './types'
import { WebGpuRenderer } from './webgpuRenderer'

type DragMode =
  | { kind: 'none' }
  | {
      kind: 'pan'
      lastX: number
      lastY: number
      vx: number
      vy: number
      lastTime: number
    }
  | {
      kind: 'move'
      startWorldX: number
      startWorldY: number
      indices: number[]
      initialX: number[]
      initialY: number[]
      moved: boolean
    }
  | {
      kind: 'resize'
      index: number
      handle: ResizeHandle
      startWorldX: number
      startWorldY: number
      before: [number, number, number, number]
      aspectRatio: number
      lastContentBumpTs: number
    }
  | { kind: 'marquee'; rect: MarqueeRect }
  | { kind: 'connect'; pending: PendingConnection }
  | {
      kind: 'draw'
      stroke: InkStroke
      lastWorldX: number
      lastWorldY: number
      lastTime: number
      lastRadius: number
    }

const HANDLE_CURSORS: Record<ResizeHandle, string> = {
  nw: 'nwse-resize',
  se: 'nwse-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
}

export class VellumEngine {
  readonly scene = new SceneStore()
  readonly camera = new Camera2D()
  private readonly benchmark = new BenchmarkRunner()

  private host: HTMLElement | null = null
  private webgpuCanvas: HTMLCanvasElement | null = null
  private canvas2dCanvas: HTMLCanvasElement | null = null
  private domLayer: HTMLDivElement | null = null
  private minimapCanvas: HTMLCanvasElement | null = null

  private webgpuRenderer: WebGpuRenderer | null = null
  private canvas2dRenderer: Canvas2DRenderer | null = null
  private domRenderer: DomComparisonRenderer | null = null

  private resizeObserver: ResizeObserver | null = null
  private rafId = 0
  private lastFrameTs = 0
  private startTs = 0
  private lastUiEmitTs = 0
  private lastMinimapTs = 0
  private destroyed = false

  // Interactive & configuration state
  private tool: CanvasTool = 'select'
  private preset: PresetId = 'shader-lab'
  private theme: CanvasTheme = 'dark'
  private requestedBackend: RendererBackend = 'webgpu'
  private activeBackend: RendererBackend = 'canvas2d'
  private webgpuSupported = false
  private webgpuStatus = 'Probing WebGPU adapter…'
  private gpuCulling = true
  private xray = false
  private showMinimap = true
  private showGrid = true
  private animateEdges = true
  private inkAccent: AccentId = 0
  private spacePressed = false
  private hoveredHandle: ResizeHandle | null = null

  private drag: DragMode = { kind: 'none' }
  private activeGuides: SnapGuide[] = []
  private visibleBoundsScratch: Rect = { minX: 0, minY: 0, maxX: 0, maxY: 0 }

  // Telemetry state
  private smoothFps = 60
  private frameHistory: number[] = []
  private lastTelemetry: EngineTelemetry

  private listeners = new Set<() => void>()
  private snapshot: EngineUiSnapshot

  constructor(initialTheme: CanvasTheme = 'dark') {
    this.theme = initialTheme
    loadPresetIntoScene(this.scene, this.preset)
    this.lastTelemetry = this.createEmptyTelemetry()
    this.snapshot = this.buildSnapshot()
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getSnapshot = (): EngineUiSnapshot => {
    return this.snapshot
  }

  mount(host: HTMLElement): () => void {
    this.host = host
    this.destroyed = false
    host.style.position = 'relative'
    host.style.overflow = 'hidden'
    host.style.touchAction = 'none'
    host.style.userSelect = 'none'

    const rect = host.getBoundingClientRect()
    this.camera.setViewport(rect.width || window.innerWidth, rect.height || window.innerHeight)
    this.fitPresetCamera(false)

    this.createSurfaces(host)
    this.bindEvents(host)

    this.resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      const { width, height } = entry.contentRect
      if (width < 2 || height < 2) return
      this.camera.setViewport(width, height)
      const dpr = window.devicePixelRatio || 1
      this.webgpuRenderer?.resize(width, height, dpr)
      this.canvas2dRenderer?.resize(width, height, dpr)
      this.emitUi(true)
    })
    this.resizeObserver.observe(host)

    void this.initWebGpu()

    this.startTs = performance.now()
    this.lastFrameTs = this.startTs
    this.loop(this.startTs)

    return () => {
      this.unmount()
    }
  }

  attachMinimap(canvas: HTMLCanvasElement | null): void {
    this.minimapCanvas = canvas
    if (canvas) {
      this.drawMinimap()
    }
  }

  panToMinimapNormalized(normX: number, normY: number): void {
    if (this.benchmark.isRunning) return
    const b = this.scene.bounds
    const padX = Math.max(200, (b.maxX - b.minX) * 0.08)
    const padY = Math.max(200, (b.maxY - b.minY) * 0.08)
    const wx = b.minX - padX + normX * (b.maxX - b.minX + padX * 2)
    const wy = b.minY - padY + normY * (b.maxY - b.minY + padY * 2)
    this.camera.setImmediate(wx, wy, this.camera.zoom)
    this.emitUi(true)
  }

  setTool(tool: CanvasTool): void {
    if (this.tool === tool) return
    this.tool = tool
    this.hoveredHandle = null
    this.updateCursor()
    this.emitUi(true)
  }

  setInkAccent(accent: AccentId): void {
    if (this.inkAccent === accent) return
    this.inkAccent = accent
    this.emitUi(true)
  }

  clearStrokes(): void {
    if (this.scene.clearStrokes() > 0) {
      this.emitUi(true)
    }
  }

  setTheme(theme: CanvasTheme): void {
    if (this.theme === theme) return
    this.theme = theme
    this.webgpuRenderer?.invalidateAtlas()
    this.emitUi(true)
  }

  setBackend(backend: RendererBackend): void {
    if (this.benchmark.isRunning) return
    this.requestedBackend = backend
    if (backend === 'webgpu' && !this.webgpuSupported) {
      this.activeBackend = 'canvas2d'
    } else {
      this.activeBackend = backend
    }
    this.syncSurfaceVisibility()
    this.emitUi(true)
  }

  toggleGpuCulling(): void {
    this.gpuCulling = !this.gpuCulling
    this.emitUi(true)
  }

  setPreset(preset: PresetId): void {
    if (this.benchmark.isRunning) {
      this.benchmark.cancel()
    }
    this.preset = preset
    this.scene.setEditing(null)
    this.drag = { kind: 'none' }
    this.activeGuides = []
    loadPresetIntoScene(this.scene, preset)
    this.webgpuRenderer?.invalidateAtlas()
    this.fitPresetCamera(true)
    this.emitUi(true)
    this.drawMinimap()
  }

  startBenchmark(): void {
    // Use current large preset if already on 10k/100k; otherwise jump straight to 100k Stress
    const targetPreset: PresetId =
      this.preset === 'studio' || this.preset === 'shader-lab' ? 'stress-100k' : this.preset
    if (this.preset !== targetPreset) {
      this.preset = targetPreset
      loadPresetIntoScene(this.scene, targetPreset)
      this.webgpuRenderer?.invalidateAtlas()
    }
    this.scene.setEditing(null)
    this.scene.clearSelection()
    this.drag = { kind: 'none' }
    this.activeGuides = []

    const firstBackend = this.benchmark.start(targetPreset, this.webgpuSupported, performance.now())
    this.activeBackend = firstBackend
    this.requestedBackend = firstBackend
    this.syncSurfaceVisibility()
    this.emitUi(true)
    this.drawMinimap()
  }

  cancelBenchmark(): void {
    if (!this.benchmark.isRunning) return
    this.benchmark.cancel()
    this.restorePreferredBackend()
    this.fitPresetCamera(true)
    this.emitUi(true)
  }

  dismissBenchmark(): void {
    this.benchmark.dismiss()
    this.emitUi(true)
  }

  toggleXray(): void {
    this.xray = !this.xray
    this.emitUi(true)
  }

  toggleMinimap(): void {
    this.showMinimap = !this.showMinimap
    this.emitUi(true)
  }

  toggleGrid(): void {
    this.showGrid = !this.showGrid
    this.emitUi(true)
  }

  toggleAnimateEdges(): void {
    this.animateEdges = !this.animateEdges
    this.emitUi(true)
  }

  zoomBy(factor: number): void {
    if (this.benchmark.isRunning) return
    this.camera.zoomAtScreen(this.camera.viewportW * 0.5, this.camera.viewportH * 0.5, factor, true)
    this.emitUi(true)
  }

  resetView(): void {
    if (this.benchmark.isRunning) return
    this.fitPresetCamera(true)
    this.emitUi(true)
  }

  fitSelectionOrAll(): void {
    if (this.benchmark.isRunning) return
    const selBounds = this.scene.getSelectionBounds()
    if (selBounds) {
      this.camera.fitBounds(selBounds, 120, true)
    } else {
      this.camera.fitBounds(this.scene.bounds, 96, true)
    }
    this.emitUi(true)
  }

  spawnCardAtCenter(kind: NodeKind = 'card'): void {
    const offset = (this.scene.nodeCount % 6) * 18 - 45
    const w = kind === 'frame' ? 420 : kind === 'media' ? 280 : 270
    const h = kind === 'frame' ? 320 : kind === 'media' ? 190 : 148
    const idx = this.scene.addNode(
      {
        x: this.camera.x - w * 0.5 + offset,
        y: this.camera.y - h * 0.5 + offset,
        w,
        h,
        kind,
        accent: ((this.scene.nodeCount % 4) + 1) as AccentId,
        title:
          kind === 'note'
            ? '新便签 · Sticky Note'
            : kind === 'media'
              ? 'Visual Frame'
              : kind === 'frame'
                ? 'NEW GROUP FRAME'
                : 'Untitled Card',
        subtitle: `Created at (${Math.round(this.camera.x)}, ${Math.round(this.camera.y)})`,
        body: 'Double-click to edit with Hybrid DOM + IME-safe Enter.',
      },
      true,
    )
    this.scene.setSelection([idx])
    this.emitUi(true)
    this.drawMinimap()
  }

  spawnShaderNode(kind: ShaderNodeKind): void {
    const meta = SHADER_KIND_CATALOG[kind]
    const anchor = this.scene.getSingleSelectedIndex()
    const w = 284
    const h = 266
    let x = this.camera.x - w * 0.5
    let y = this.camera.y - h * 0.5

    // If a source/shader node is selected, place neatly to its right and auto-wire it
    const canChainFromAnchor =
      anchor !== null &&
      kind !== 'image-source' &&
      kind !== 'live-plasma' &&
      (this.scene.shaders.has(anchor) || this.scene.images.has(anchor))

    if (canChainFromAnchor && anchor !== null) {
      x = this.scene.x[anchor]! + this.scene.w[anchor]! + 64
      y = this.scene.y[anchor]!
    }

    const accent: AccentId =
      kind === 'ink-wash'
        ? 1
        : kind === 'halftone'
          ? 4
          : kind === 'chromatic-film'
            ? 2
            : kind === 'liquid-glass' || kind === 'live-plasma'
              ? 3
              : 0

    const idx = this.scene.addNode(
      {
        x,
        y,
        w,
        h,
        kind: 'media',
        accent,
        title: meta.label,
        subtitle: meta.subtitle,
        shader: {
          kind,
          intensity: meta.defaultIntensity,
          scale: meta.defaultScale,
          tone: meta.defaultTone,
        },
      },
      true,
    )

    if (canChainFromAnchor && anchor !== null) {
      this.scene.addEdge({ from: anchor, to: idx, accent, animated: true })
    }

    this.scene.setSelection([idx])
    this.emitUi(true)
    this.drawMinimap()
  }

  updateSelectedShader(patch: Partial<ShaderNodeConfig>): void {
    const idx = this.scene.getSingleSelectedIndex()
    if (idx === null) return
    const prev = this.scene.shaders.get(idx)
    if (!prev) return

    if (patch.kind && patch.kind !== prev.kind) {
      const meta = SHADER_KIND_CATALOG[patch.kind]
      this.scene.titles[idx] = meta.label
      this.scene.subtitles[idx] = meta.subtitle
      this.scene.contentVersion[idx] = (this.scene.contentVersion[idx] ?? 0) + 1
      this.scene.updateNodeShader(idx, {
        kind: patch.kind,
        intensity: meta.defaultIntensity,
        scale: meta.defaultScale,
        tone: meta.defaultTone,
      })
    } else {
      this.scene.updateNodeShader(idx, patch)
    }
    this.emitUi(true)
  }

  disconnectSelectedInput(): void {
    const idx = this.scene.getSingleSelectedIndex()
    if (idx === null) return
    if (this.scene.disconnectIncomingEdge(idx)) {
      this.emitUi(true)
    }
  }

  async exportSelectedShaderPng(): Promise<boolean> {
    const idx = this.scene.getSingleSelectedIndex()
    if (idx === null || !this.webgpuRenderer) return false
    const blob = await this.webgpuRenderer.exportShaderNodePng(idx)
    if (!blob) return false
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    const safeName = (this.scene.titles[idx] || `vellum-node-${idx + 1}`)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
    a.href = url
    a.download = `${safeName || 'vellum-export'}.png`
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    return true
  }

  async importImageFiles(
    files: Iterable<File>,
    clientX?: number,
    clientY?: number,
  ): Promise<number> {
    const imageFiles = Array.from(files).filter((f) => f.type.startsWith('image/'))
    if (imageFiles.length === 0) return 0

    let anchorX = this.camera.x
    let anchorY = this.camera.y
    let dropHitNode: number | null = null
    if (clientX !== undefined && clientY !== undefined) {
      const pt = this.getLocalScreenPoint({ clientX, clientY })
      const world = this.camera.screenToWorld(pt.x, pt.y)
      anchorX = world.x
      anchorY = world.y
      dropHitNode = this.scene.hitTest(world.x, world.y)
    }

    // If user drops 1 photo onto an existing image-source shader node, hot-swap its live source!
    if (imageFiles.length === 1 && dropHitNode !== null) {
      const targetShader = this.scene.shaders.get(dropHitNode)
      if (targetShader?.kind === 'image-source') {
        try {
          const file = imageFiles[0]!
          const bitmap = await createImageBitmap(file)
          if (this.destroyed) {
            bitmap.close()
            return 0
          }
          const prevBmp = this.scene.images.get(dropHitNode)
          if (prevBmp) prevBmp.close()
          const prevUrl = this.scene.imageUrls.get(dropHitNode)
          if (prevUrl?.startsWith('blob:')) URL.revokeObjectURL(prevUrl)

          this.scene.images.set(dropHitNode, bitmap)
          this.scene.imageUrls.set(dropHitNode, URL.createObjectURL(file))
          this.scene.titles[dropHitNode] = file.name || 'Custom Image Source'
          this.scene.subtitles[dropHitNode] = `${bitmap.width}×${bitmap.height} · Live GPU Source`
          this.scene.contentVersion[dropHitNode] = (this.scene.contentVersion[dropHitNode] ?? 0) + 1
          this.scene.setSelection([dropHitNode])
          this.emitUi(true)
          return 1
        } catch {
          return 0
        }
      }
    }

    const created: number[] = []
    for (let i = 0; i < imageFiles.length; i++) {
      const file = imageFiles[i]!
      try {
        const bitmap = await createImageBitmap(file)
        if (this.destroyed) {
          bitmap.close()
          return created.length
        }
        const url = URL.createObjectURL(file)
        const inShaderLab = this.scene.shaders.size > 0
        const maxDim = 340
        const aspect = bitmap.width / Math.max(1, bitmap.height)
        const cardW = inShaderLab
          ? 284
          : aspect >= 1
            ? maxDim
            : Math.max(190, Math.round(maxDim * aspect))
        const imgH = Math.round(cardW / Math.max(0.25, aspect))
        const cardH = inShaderLab ? 266 : Math.max(130, Math.min(460, imgH + 34))

        const idx = this.scene.addNode({
          x: anchorX - cardW * 0.5 + i * 32,
          y: anchorY - cardH * 0.5 + i * 28,
          w: cardW,
          h: cardH,
          kind: 'media',
          accent: 3,
          title: file.name || `Image #${this.scene.nodeCount + 1}`,
          subtitle: inShaderLab
            ? `${bitmap.width}×${bitmap.height} · Drag output port to filter`
            : `${bitmap.width}×${bitmap.height}`,
          imageBitmap: bitmap,
          imageUrl: url,
          shader: inShaderLab
            ? { kind: 'image-source', intensity: 1, scale: 0.5, tone: 0.5 }
            : undefined,
        })
        created.push(idx)
      } catch {
        // Ignore undecodable files cleanly
      }
    }

    if (created.length > 0) {
      this.scene.rebuildSpatialIndex()
      this.scene.setSelection(created)
      this.emitUi(true)
      this.drawMinimap()
    }
    return created.length
  }

  setSelectedAccent(accent: AccentId): void {
    this.scene.setSelectedAccent(accent)
    this.emitUi(true)
  }

  deleteSelected(): void {
    if (this.scene.deleteSelected() > 0) {
      this.emitUi(true)
      this.drawMinimap()
    }
  }

  undo(): void {
    if (this.scene.undo()) {
      this.emitUi(true)
      this.drawMinimap()
    }
  }

  redo(): void {
    if (this.scene.redo()) {
      this.emitUi(true)
      this.drawMinimap()
    }
  }

  commitEditing(title: string, body: string): void {
    const idx = this.scene.editingNode
    if (idx === null) return
    this.scene.updateNodeText(idx, title.trim() || 'Untitled', body)
    this.scene.setEditing(null)
    this.emitUi(true)
  }

  cancelEditing(): void {
    if (this.scene.editingNode === null) return
    this.scene.setEditing(null)
    this.emitUi(true)
  }

  private restorePreferredBackend(): void {
    const next: RendererBackend = this.webgpuSupported ? 'webgpu' : 'canvas2d'
    this.activeBackend = next
    this.requestedBackend = next
    this.syncSurfaceVisibility()
  }

  private createSurfaces(host: HTMLElement): void {
    const dpr = window.devicePixelRatio || 1
    const w = this.camera.viewportW
    const h = this.camera.viewportH

    const gpuCanvas = document.createElement('canvas')
    gpuCanvas.style.position = 'absolute'
    gpuCanvas.style.inset = '0'
    gpuCanvas.style.width = '100%'
    gpuCanvas.style.height = '100%'
    gpuCanvas.style.display = 'none'
    gpuCanvas.width = Math.max(1, Math.round(w * dpr))
    gpuCanvas.height = Math.max(1, Math.round(h * dpr))

    const c2dCanvas = document.createElement('canvas')
    c2dCanvas.style.position = 'absolute'
    c2dCanvas.style.inset = '0'
    c2dCanvas.style.width = '100%'
    c2dCanvas.style.height = '100%'
    c2dCanvas.style.display = 'block'
    c2dCanvas.width = Math.max(1, Math.round(w * dpr))
    c2dCanvas.height = Math.max(1, Math.round(h * dpr))

    const domDiv = document.createElement('div')
    domDiv.style.display = 'none'

    host.append(gpuCanvas, c2dCanvas, domDiv)
    this.webgpuCanvas = gpuCanvas
    this.canvas2dCanvas = c2dCanvas
    this.domLayer = domDiv

    this.canvas2dRenderer = new Canvas2DRenderer(c2dCanvas)
    this.domRenderer = new DomComparisonRenderer(domDiv)
    this.syncSurfaceVisibility()
  }

  private async initWebGpu(): Promise<void> {
    if (!this.webgpuCanvas) return
    try {
      const renderer = await WebGpuRenderer.create(this.webgpuCanvas)
      if (this.destroyed) {
        renderer.destroy()
        return
      }
      this.webgpuRenderer = renderer
      this.webgpuSupported = true
      this.webgpuStatus = renderer.adapterLabel
      const dpr = window.devicePixelRatio || 1
      renderer.resize(this.camera.viewportW, this.camera.viewportH, dpr)
      if (this.requestedBackend === 'webgpu' && !this.benchmark.isRunning) {
        this.activeBackend = 'webgpu'
      }
      this.syncSurfaceVisibility()
      this.emitUi(true)
    } catch (err) {
      if (this.destroyed) return
      this.webgpuSupported = false
      this.webgpuStatus = err instanceof Error ? err.message : 'WebGPU unavailable'
      if (this.activeBackend === 'webgpu') {
        this.activeBackend = 'canvas2d'
      }
      this.syncSurfaceVisibility()
      this.emitUi(true)
    }
  }

  private syncSurfaceVisibility(): void {
    if (this.webgpuCanvas) {
      this.webgpuCanvas.style.display = this.activeBackend === 'webgpu' ? 'block' : 'none'
    }
    if (this.canvas2dCanvas) {
      this.canvas2dCanvas.style.display = this.activeBackend === 'canvas2d' ? 'block' : 'none'
    }
    if (this.domLayer) {
      this.domLayer.style.display = this.activeBackend === 'dom' ? 'block' : 'none'
    }
  }

  private fitPresetCamera(animate: boolean): void {
    if (this.preset === 'shader-lab') {
      const bounds = { minX: -780, minY: -410, maxX: 820, maxY: 560 }
      this.camera.fitBounds(bounds, 56, animate)
    } else if (this.preset === 'studio') {
      const bounds = { minX: -820, minY: -410, maxX: 1120, maxY: 640 }
      this.camera.fitBounds(bounds, 72, animate)
    } else if (this.preset === 'workflow-10k') {
      if (animate) {
        this.camera.fitBounds({ minX: -1400, minY: -900, maxX: 1600, maxY: 950 }, 64, true)
      } else {
        this.camera.setImmediate(100, 0, 0.42)
      }
    } else {
      if (animate) {
        this.camera.fitBounds({ minX: -3600, minY: -2200, maxX: 3600, maxY: 2200 }, 40, true)
      } else {
        this.camera.setImmediate(0, 0, 0.22)
      }
    }
  }

  private loop = (ts: number): void => {
    if (this.destroyed) return
    const frameDeltaMs = Math.max(0.1, ts - this.lastFrameTs)
    this.lastFrameTs = ts

    const cpuStart = performance.now()
    let moved = false
    if (this.benchmark.isRunning) {
      const pose = this.benchmark.getCameraPose(ts)
      this.camera.setImmediate(pose.x, pose.y, pose.zoom)
      moved = true
    } else {
      moved = this.camera.step(frameDeltaMs / 1000)
    }

    const visBounds = this.camera.getVisibleWorldBounds(this.visibleBoundsScratch, 80)

    const gpuCullingActive =
      this.activeBackend === 'webgpu' && this.webgpuRenderer !== null && this.gpuCulling
    // Skip CPU R-Tree traversal completely when GPU Compute Culling handles far/mid zoom scenes without text/shader overlays
    const needCpuQuery =
      !gpuCullingActive ||
      this.camera.zoom > 0.24 ||
      this.preset === 'studio' ||
      this.scene.shaders.size > 0
    const cpuVisibleCount = needCpuQuery
      ? this.scene.index.query(
          visBounds,
          this.scene.x,
          this.scene.y,
          this.scene.w,
          this.scene.h,
          this.scene.visibleScratch,
        )
      : 0

    const resizeTargetIndex =
      this.tool === 'select' && this.scene.editingNode === null && !this.benchmark.isRunning
        ? this.scene.getSingleSelectedIndex()
        : null

    const frameInput = {
      scene: this.scene,
      camera: this.camera,
      theme: this.theme,
      timeSec: (ts - this.startTs) / 1000,
      showGrid: this.showGrid,
      animateEdges: this.animateEdges,
      xray: this.xray,
      gpuCulling: gpuCullingActive,
      marquee: this.drag.kind === 'marquee' ? this.drag.rect : null,
      guides: this.activeGuides,
      pendingConnection: this.drag.kind === 'connect' ? this.drag.pending : null,
      activeStroke: this.drag.kind === 'draw' ? this.drag.stroke : null,
      resizeTargetIndex,
      visibleBounds: visBounds,
      visibleCount: cpuVisibleCount,
      visibleIndices: this.scene.visibleScratch,
    }

    let drawCalls = 0
    let visibleEdges = 0
    let gpuTimeMs: number | null = null
    let domCappedAt: number | null = null
    let reportedVisibleNodes = cpuVisibleCount

    if (this.activeBackend === 'webgpu' && this.webgpuRenderer) {
      const stats = this.webgpuRenderer.render(frameInput)
      drawCalls = stats.drawCalls
      visibleEdges = stats.visibleEdges
      gpuTimeMs = stats.gpuTimeMs
      if (
        stats.gpuCullingUsed &&
        stats.gpuVisibleNodes !== null &&
        stats.gpuVisibleNodes !== undefined
      ) {
        reportedVisibleNodes = stats.gpuVisibleNodes
      }
    } else if (this.activeBackend === 'dom' && this.domRenderer) {
      const stats = this.domRenderer.render(frameInput)
      drawCalls = stats.drawCalls
      visibleEdges = stats.visibleEdges
      domCappedAt = stats.cappedAt
    } else if (this.canvas2dRenderer) {
      const stats = this.canvas2dRenderer.render(frameInput)
      drawCalls = stats.drawCalls
      visibleEdges = stats.visibleEdges
    }

    const cpuTimeMs = performance.now() - cpuStart

    if (this.benchmark.isRunning) {
      const step = this.benchmark.recordFrame(
        ts,
        frameDeltaMs,
        cpuTimeMs,
        gpuTimeMs,
        drawCalls,
        domCappedAt,
      )
      if (step.switchedTo) {
        this.activeBackend = step.switchedTo
        this.requestedBackend = step.switchedTo
        this.syncSurfaceVisibility()
        this.emitUi(true)
      } else if (step.finished) {
        this.restorePreferredBackend()
        this.fitPresetCamera(true)
        this.emitUi(true)
      }
    }

    const instFps = 1000 / Math.max(1, frameDeltaMs)
    this.smoothFps = this.smoothFps * 0.9 + Math.min(240, instFps) * 0.1
    this.frameHistory.push(Number(frameDeltaMs.toFixed(2)))
    if (this.frameHistory.length > 60) {
      this.frameHistory.shift()
    }

    const lodLevel: LodLevel =
      this.camera.zoom >= 0.42 ? 'detail' : this.camera.zoom >= 0.18 ? 'compact' : 'proxy'

    this.lastTelemetry = {
      backend: this.activeBackend,
      requestedBackend: this.requestedBackend,
      webgpuSupported: this.webgpuSupported,
      webgpuStatus: this.webgpuStatus,
      gpuCullingActive,
      fps: Math.round(this.smoothFps),
      frameTimeMs: Number(frameDeltaMs.toFixed(1)),
      cpuTimeMs: Number(cpuTimeMs.toFixed(2)),
      gpuTimeMs: gpuTimeMs === null ? null : Number(gpuTimeMs.toFixed(2)),
      totalNodes: this.scene.nodeCount,
      visibleNodes: reportedVisibleNodes,
      culledNodes: Math.max(0, this.scene.nodeCount - reportedVisibleNodes),
      totalEdges: this.scene.edgeCount,
      visibleEdges,
      totalStrokes: this.scene.strokes.length,
      drawCalls,
      zoom: this.camera.zoom,
      cameraX: Math.round(this.camera.x),
      cameraY: Math.round(this.camera.y),
      selectedCount: this.scene.selected.size,
      lodLevel,
      rtreeVisited: needCpuQuery ? this.scene.index.visitedLastQuery : 0,
      rtreeDepth: this.scene.index.depth,
      domCappedAt,
      frameHistory: this.frameHistory.slice(),
    }

    if (this.scene.editingNode !== null && moved) {
      this.emitUi(true)
    } else if (ts - this.lastUiEmitTs >= 100) {
      this.emitUi(false)
      this.lastUiEmitTs = ts
    }

    if (this.showMinimap && ts - this.lastMinimapTs >= 75) {
      this.drawMinimap()
      this.lastMinimapTs = ts
    }

    this.rafId = requestAnimationFrame(this.loop)
  }

  private drawMinimap(): void {
    const canvas = this.minimapCanvas
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = window.devicePixelRatio || 1
    const cssW = canvas.clientWidth || 184
    const cssH = canvas.clientHeight || 116
    const pw = Math.round(cssW * dpr)
    const ph = Math.round(cssH * dpr)
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw
      canvas.height = ph
    }

    const palette = getPalette(this.theme)
    ctx.save()
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, cssW, cssH)

    const b = this.scene.bounds
    const padX = Math.max(200, (b.maxX - b.minX) * 0.08)
    const padY = Math.max(200, (b.maxY - b.minY) * 0.08)
    const minX = b.minX - padX
    const minY = b.minY - padY
    const spanX = Math.max(1, b.maxX - b.minX + padX * 2)
    const spanY = Math.max(1, b.maxY - b.minY + padY * 2)

    const step = Math.max(1, Math.floor(this.scene.nodeCount / 2200))
    for (let i = 0; i < this.scene.nodeCount; i += step) {
      const nx = ((this.scene.x[i]! - minX) / spanX) * cssW
      const ny = ((this.scene.y[i]! - minY) / spanY) * cssH
      const nw = Math.max(1.5, (this.scene.w[i]! / spanX) * cssW)
      const nh = Math.max(1.2, (this.scene.h[i]! / spanY) * cssH)
      ctx.fillStyle =
        this.scene.kind[i] === 1
          ? palette.frameStrokeCss
          : palette.accentsCss[(this.scene.accent[i] ?? 0) as AccentId]
      ctx.globalAlpha = this.scene.kind[i] === 1 ? 0.35 : 0.72
      ctx.fillRect(nx, ny, nw, nh)
    }

    const vb = this.camera.getVisibleWorldBounds({ minX: 0, minY: 0, maxX: 0, maxY: 0 }, 0)
    const vx = ((vb.minX - minX) / spanX) * cssW
    const vy = ((vb.minY - minY) / spanY) * cssH
    const vw = ((vb.maxX - vb.minX) / spanX) * cssW
    const vh = ((vb.maxY - vb.minY) / spanY) * cssH

    ctx.globalAlpha = 1
    ctx.fillStyle = palette.accentsSoftCss[3]
    ctx.strokeStyle = palette.selectedStrokeCss
    ctx.lineWidth = 1.25
    ctx.fillRect(vx, vy, Math.max(6, vw), Math.max(6, vh))
    ctx.strokeRect(vx, vy, Math.max(6, vw), Math.max(6, vh))
    ctx.restore()
  }

  private emitUi(immediate: boolean): void {
    if (immediate) {
      this.lastUiEmitTs = performance.now()
    }
    this.snapshot = this.buildSnapshot()
    for (const listener of this.listeners) {
      listener()
    }
  }

  private buildSnapshot(): EngineUiSnapshot {
    let editingNode: EditingNodeSnapshot | null = null
    const editIdx = this.scene.editingNode
    if (editIdx !== null && editIdx < this.scene.nodeCount) {
      const topLeft = this.camera.worldToScreen(this.scene.x[editIdx]!, this.scene.y[editIdx]!)
      editingNode = {
        index: editIdx,
        title: this.scene.titles[editIdx] ?? '',
        subtitle: this.scene.subtitles[editIdx] ?? '',
        body: this.scene.bodies[editIdx] ?? '',
        kind: CODE_TO_NODE_KIND[this.scene.kind[editIdx] ?? 0] ?? 'card',
        accent: (this.scene.accent[editIdx] ?? 0) as AccentId,
        screenX: topLeft.x,
        screenY: topLeft.y,
        screenW: this.scene.w[editIdx]! * this.camera.zoom,
        screenH: this.scene.h[editIdx]! * this.camera.zoom,
        zoom: this.camera.zoom,
      }
    }

    return {
      tool: this.tool,
      preset: this.preset,
      theme: this.theme,
      backend: this.activeBackend,
      requestedBackend: this.requestedBackend,
      gpuCulling: this.gpuCulling,
      xray: this.xray,
      showMinimap: this.showMinimap,
      showGrid: this.showGrid,
      animateEdges: this.animateEdges,
      inkAccent: this.inkAccent,
      selectedCount: this.scene.selected.size,
      primarySelected: this.scene.getPrimarySelectedSnapshot(),
      editingNode,
      benchmark: this.benchmark.getSnapshot(performance.now()),
      telemetry: this.lastTelemetry,
      canUndo: this.scene.canUndo,
      canRedo: this.scene.canRedo,
    }
  }

  private createEmptyTelemetry(): EngineTelemetry {
    return {
      backend: this.activeBackend,
      requestedBackend: this.requestedBackend,
      webgpuSupported: this.webgpuSupported,
      webgpuStatus: this.webgpuStatus,
      gpuCullingActive: false,
      fps: 60,
      frameTimeMs: 16.6,
      cpuTimeMs: 0.4,
      gpuTimeMs: null,
      totalNodes: this.scene.nodeCount,
      visibleNodes: 0,
      culledNodes: 0,
      totalEdges: this.scene.edgeCount,
      visibleEdges: 0,
      totalStrokes: 0,
      drawCalls: 0,
      zoom: this.camera.zoom,
      cameraX: 0,
      cameraY: 0,
      selectedCount: 0,
      lodLevel: 'detail',
      rtreeVisited: 0,
      rtreeDepth: this.scene.index.depth,
      domCappedAt: null,
      frameHistory: [],
    }
  }

  private hitTestOutputPort(wx: number, wy: number): number | null {
    if (
      this.tool !== 'select' ||
      this.scene.editingNode !== null ||
      this.scene.shaders.size === 0
    ) {
      return null
    }
    const tol = 12 / Math.max(this.camera.zoom, 0.1)
    for (let i = 0; i < this.scene.nodeCount; i++) {
      const cfg = this.scene.shaders.get(i)
      if (!cfg && !this.scene.images.has(i)) continue
      if (cfg?.kind === 'output') continue
      const px = this.scene.x[i]! + this.scene.w[i]!
      const py = this.scene.y[i]! + this.scene.h[i]! * 0.5
      if (Math.hypot(wx - px, wy - py) <= tol) {
        return i
      }
    }
    return null
  }

  private hitTestResizeHandle(
    wx: number,
    wy: number,
  ): { index: number; handle: ResizeHandle } | null {
    if (this.tool !== 'select' || this.scene.editingNode !== null) return null
    const idx = this.scene.getSingleSelectedIndex()
    if (idx === null) return null

    const x0 = this.scene.x[idx]!
    const y0 = this.scene.y[idx]!
    const x1 = x0 + this.scene.w[idx]!
    const y1 = y0 + this.scene.h[idx]!
    const hitTol = 9 / Math.max(this.camera.zoom, 0.05)

    // Corners first (higher priority)
    if (Math.abs(wx - x0) <= hitTol && Math.abs(wy - y0) <= hitTol)
      return { index: idx, handle: 'nw' }
    if (Math.abs(wx - x1) <= hitTol && Math.abs(wy - y0) <= hitTol)
      return { index: idx, handle: 'ne' }
    if (Math.abs(wx - x1) <= hitTol && Math.abs(wy - y1) <= hitTol)
      return { index: idx, handle: 'se' }
    if (Math.abs(wx - x0) <= hitTol && Math.abs(wy - y1) <= hitTol)
      return { index: idx, handle: 'sw' }

    // Edges
    const edgeTol = 6 / Math.max(this.camera.zoom, 0.05)
    if (wx > x0 + hitTol && wx < x1 - hitTol) {
      if (Math.abs(wy - y0) <= edgeTol) return { index: idx, handle: 'n' }
      if (Math.abs(wy - y1) <= edgeTol) return { index: idx, handle: 's' }
    }
    if (wy > y0 + hitTol && wy < y1 - hitTol) {
      if (Math.abs(wx - x0) <= edgeTol) return { index: idx, handle: 'w' }
      if (Math.abs(wx - x1) <= edgeTol) return { index: idx, handle: 'e' }
    }
    return null
  }

  private updateCursor(): void {
    if (!this.host) return
    if (this.drag.kind === 'pan') {
      this.host.style.cursor = 'grabbing'
    } else if (this.drag.kind === 'resize') {
      this.host.style.cursor = HANDLE_CURSORS[this.drag.handle]
    } else if (this.spacePressed || this.tool === 'pan') {
      this.host.style.cursor = 'grab'
    } else if (this.hoveredHandle) {
      this.host.style.cursor = HANDLE_CURSORS[this.hoveredHandle]
    } else if (this.tool === 'card' || this.tool === 'connect' || this.tool === 'draw') {
      this.host.style.cursor = 'crosshair'
    } else if (this.scene.hoveredNode !== null) {
      this.host.style.cursor = 'pointer'
    } else {
      this.host.style.cursor = 'default'
    }
  }

  private bindEvents(host: HTMLElement): void {
    host.addEventListener('wheel', this.onWheel, { passive: false })
    host.addEventListener('pointerdown', this.onPointerDown)
    host.addEventListener('pointermove', this.onPointerMove)
    host.addEventListener('pointerup', this.onPointerUp)
    host.addEventListener('pointercancel', this.onPointerUp)
    host.addEventListener('dblclick', this.onDoubleClick)
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
    window.addEventListener('paste', this.onPaste)
  }

  private unmount(): void {
    this.destroyed = true
    cancelAnimationFrame(this.rafId)
    this.resizeObserver?.disconnect()
    this.resizeObserver = null
    if (this.host) {
      this.host.removeEventListener('wheel', this.onWheel)
      this.host.removeEventListener('pointerdown', this.onPointerDown)
      this.host.removeEventListener('pointermove', this.onPointerMove)
      this.host.removeEventListener('pointerup', this.onPointerUp)
      this.host.removeEventListener('pointercancel', this.onPointerUp)
      this.host.removeEventListener('dblclick', this.onDoubleClick)
      this.host.innerHTML = ''
    }
    window.removeEventListener('keydown', this.onKeyDown)
    window.removeEventListener('keyup', this.onKeyUp)
    window.removeEventListener('paste', this.onPaste)
    this.webgpuRenderer?.destroy()
    this.webgpuRenderer = null
    this.domRenderer?.destroy()
    this.domRenderer = null
    this.canvas2dRenderer = null
    this.webgpuCanvas = null
    this.canvas2dCanvas = null
    this.domLayer = null
    this.host = null
  }

  private getLocalScreenPoint(event: { clientX: number; clientY: number }): {
    x: number
    y: number
  } {
    const rect = this.host?.getBoundingClientRect()
    return {
      x: event.clientX - (rect?.left ?? 0),
      y: event.clientY - (rect?.top ?? 0),
    }
  }

  private onPaste = (event: ClipboardEvent): void => {
    if (this.scene.editingNode !== null) return
    const items = event.clipboardData?.items
    if (!items) return
    const files: File[] = []
    for (const item of items) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const f = item.getAsFile()
        if (f) files.push(f)
      }
    }
    if (files.length > 0) {
      event.preventDefault()
      void this.importImageFiles(files)
    }
  }

  private onWheel = (event: WheelEvent): void => {
    event.preventDefault()
    if (this.benchmark.isRunning) return
    const pt = this.getLocalScreenPoint(event)
    if (event.ctrlKey || event.metaKey) {
      const factor = Math.exp(-event.deltaY * 0.008)
      this.camera.zoomAtScreen(pt.x, pt.y, factor, false)
    } else {
      const scale = event.deltaMode === 1 ? 28 : event.deltaMode === 2 ? 280 : 1
      this.camera.panByScreen(-event.deltaX * scale, -event.deltaY * scale)
    }
    if (this.scene.editingNode !== null) {
      this.emitUi(true)
    }
  }

  private onPointerDown = (event: PointerEvent): void => {
    if (!this.host || this.benchmark.isRunning) return
    if (
      event.target instanceof HTMLElement &&
      event.target.closest('[data-hybrid-editor="true"]')
    ) {
      return
    }

    if (this.scene.editingNode !== null) {
      this.scene.setEditing(null)
      this.emitUi(true)
    }

    const pt = this.getLocalScreenPoint(event)
    const world = this.camera.screenToWorld(pt.x, pt.y)

    // Middle-click, Space+drag, or Hand tool => Pan
    if (event.button === 1 || this.spacePressed || this.tool === 'pan') {
      this.camera.stopMotion()
      this.drag = {
        kind: 'pan',
        lastX: pt.x,
        lastY: pt.y,
        vx: 0,
        vy: 0,
        lastTime: performance.now(),
      }
      this.host.setPointerCapture(event.pointerId)
      this.updateCursor()
      return
    }

    if (event.button !== 0) return

    // Freehand GPU ink drawing tool
    if (this.tool === 'draw') {
      const baseRadius = 2.6 / Math.max(0.35, Math.sqrt(this.camera.zoom))
      const stroke: InkStroke = {
        id: -1,
        points: [world.x, world.y, baseRadius, world.x + 0.01, world.y + 0.01, baseRadius],
        accent: this.inkAccent,
        bounds: {
          minX: world.x - baseRadius,
          minY: world.y - baseRadius,
          maxX: world.x + baseRadius,
          maxY: world.y + baseRadius,
        },
      }
      this.drag = {
        kind: 'draw',
        stroke,
        lastWorldX: world.x,
        lastWorldY: world.y,
        lastTime: performance.now(),
        lastRadius: baseRadius,
      }
      this.host.setPointerCapture(event.pointerId)
      return
    }

    // Card placement tool
    if (this.tool === 'card') {
      const idx = this.scene.addNode(
        {
          x: world.x - 135,
          y: world.y - 72,
          w: 270,
          h: 144,
          kind: 'card',
          accent: ((this.scene.nodeCount % 4) + 1) as AccentId,
          title: `Node #${this.scene.nodeCount + 1}`,
          subtitle: 'Double-click to edit',
          body: 'Instanced SDF card rendered on WebGPU.',
        },
        true,
      )
      this.scene.setSelection([idx])
      this.tool = 'select'
      this.updateCursor()
      this.emitUi(true)
      this.drawMinimap()
      return
    }

    // Direct drag from a shader/image node's right-side output port socket starts a live connection
    const portSource = this.hitTestOutputPort(world.x, world.y)
    if (portSource !== null) {
      this.drag = {
        kind: 'connect',
        pending: {
          fromNode: portSource,
          toWorldX: world.x,
          toWorldY: world.y,
          hoverTargetNode: null,
        },
      }
      this.host.setPointerCapture(event.pointerId)
      return
    }

    // Check resize handles on single selected node first
    const handleHit = this.hitTestResizeHandle(world.x, world.y)
    if (handleHit) {
      const i = handleHit.index
      const bw = this.scene.w[i]!
      const bh = this.scene.h[i]!
      this.drag = {
        kind: 'resize',
        index: i,
        handle: handleHit.handle,
        startWorldX: world.x,
        startWorldY: world.y,
        before: [this.scene.x[i]!, this.scene.y[i]!, bw, bh],
        aspectRatio: bw / Math.max(1, bh),
        lastContentBumpTs: performance.now(),
      }
      this.host.setPointerCapture(event.pointerId)
      this.updateCursor()
      return
    }

    const hit = this.scene.hitTest(world.x, world.y)

    // Connect tool
    if (this.tool === 'connect') {
      if (hit !== null) {
        this.drag = {
          kind: 'connect',
          pending: {
            fromNode: hit,
            toWorldX: world.x,
            toWorldY: world.y,
            hoverTargetNode: null,
          },
        }
        this.host.setPointerCapture(event.pointerId)
      }
      return
    }

    // Select tool
    if (hit !== null) {
      if (event.shiftKey) {
        this.scene.toggleSelect(hit)
      } else if (!this.scene.selected.has(hit)) {
        this.scene.setSelection([hit])
      }

      // Include children of any dragged frame (unless Alt is held to detach frame)
      const moveSet = new Set<number>(this.scene.selected)
      if (!event.altKey) {
        for (const idx of this.scene.selected) {
          if (this.scene.kind[idx] === 1) {
            for (const child of this.scene.collectFrameChildren(idx)) {
              moveSet.add(child)
            }
          }
        }
      }

      const indices = Array.from(moveSet)
      const initialX = indices.map((idx) => this.scene.x[idx]!)
      const initialY = indices.map((idx) => this.scene.y[idx]!)

      this.drag = {
        kind: 'move',
        startWorldX: world.x,
        startWorldY: world.y,
        indices,
        initialX,
        initialY,
        moved: false,
      }
      this.host.setPointerCapture(event.pointerId)
      this.emitUi(true)
    } else {
      if (!event.shiftKey) {
        this.scene.clearSelection()
      }
      this.drag = {
        kind: 'marquee',
        rect: {
          startX: world.x,
          startY: world.y,
          currentX: world.x,
          currentY: world.y,
        },
      }
      this.host.setPointerCapture(event.pointerId)
      this.emitUi(true)
    }
  }

  private onPointerMove = (event: PointerEvent): void => {
    if (this.benchmark.isRunning) return
    const pt = this.getLocalScreenPoint(event)
    const now = performance.now()

    if (this.drag.kind === 'pan') {
      const dx = pt.x - this.drag.lastX
      const dy = pt.y - this.drag.lastY
      const dt = Math.max(0.001, (now - this.drag.lastTime) / 1000)
      this.camera.panByScreen(dx, dy)
      this.drag.vx = this.drag.vx * 0.55 + (dx / dt) * 0.45
      this.drag.vy = this.drag.vy * 0.55 + (dy / dt) * 0.45
      this.drag.lastX = pt.x
      this.drag.lastY = pt.y
      this.drag.lastTime = now
      return
    }

    const world = this.camera.screenToWorld(pt.x, pt.y)

    if (this.drag.kind === 'draw') {
      const distWorld = Math.hypot(world.x - this.drag.lastWorldX, world.y - this.drag.lastWorldY)
      if (distWorld * this.camera.zoom < 1.8) return
      const dtMs = Math.max(1, now - this.drag.lastTime)
      const screenSpeed = (distWorld * this.camera.zoom) / dtMs
      // Velocity-mapped calligraphy width: slower strokes swell gently, fast strokes taper
      const zoomScale = 1 / Math.max(0.35, Math.sqrt(this.camera.zoom))
      const pressure =
        event.pressure > 0 && event.pointerType === 'pen'
          ? event.pressure
          : 1 - Math.min(0.62, screenSpeed * 0.24)
      const targetR = Math.max(0.9, Math.min(6.5, (1.4 + pressure * 2.8) * zoomScale))
      const radius = this.drag.lastRadius * 0.65 + targetR * 0.35

      this.drag.stroke.points.push(world.x, world.y, radius)
      const b = this.drag.stroke.bounds
      if (world.x - radius < b.minX) b.minX = world.x - radius
      if (world.y - radius < b.minY) b.minY = world.y - radius
      if (world.x + radius > b.maxX) b.maxX = world.x + radius
      if (world.y + radius > b.maxY) b.maxY = world.y + radius

      this.drag.lastWorldX = world.x
      this.drag.lastWorldY = world.y
      this.drag.lastTime = now
      this.drag.lastRadius = radius
      return
    }

    if (this.drag.kind === 'resize') {
      const idx = this.drag.index
      const [bx, by, bw, bh] = this.drag.before
      const dx = world.x - this.drag.startWorldX
      const dy = world.y - this.drag.startWorldY
      const minW = this.scene.kind[idx] === 1 ? 220 : 140
      const minH = this.scene.kind[idx] === 1 ? 160 : 88

      let nx = bx
      let ny = by
      let nw = bw
      let nh = bh
      const h = this.drag.handle

      if (h.includes('e')) {
        nw = Math.max(minW, bw + dx)
      }
      if (h.includes('s')) {
        nh = Math.max(minH, bh + dy)
      }
      if (h.includes('w')) {
        nw = Math.max(minW, bw - dx)
        nx = bx + (bw - nw)
      }
      if (h.includes('n')) {
        nh = Math.max(minH, bh - dy)
        ny = by + (bh - nh)
      }

      // Preserve aspect ratio when Shift is held on corner handles
      if (event.shiftKey && h.length === 2) {
        const targetH = Math.max(minH, nw / this.drag.aspectRatio)
        if (h.includes('n')) {
          ny = by + (bh - targetH)
        }
        nh = targetH
      }

      this.scene.x[idx] = nx
      this.scene.y[idx] = ny
      this.scene.w[idx] = nw
      this.scene.h[idx] = nh
      this.scene.markGpuDirty(idx)
      this.scene.index.expandForItem(idx, nx, ny, nw, nh)

      if (now - this.drag.lastContentBumpTs > 65) {
        this.scene.contentVersion[idx] = (this.scene.contentVersion[idx] ?? 0) + 1
        this.drag.lastContentBumpTs = now
      }
      return
    }

    if (this.drag.kind === 'move') {
      const rawDx = world.x - this.drag.startWorldX
      const rawDy = world.y - this.drag.startWorldY
      if (!this.drag.moved && Math.hypot(rawDx, rawDy) * this.camera.zoom < 2.5) {
        return
      }
      this.drag.moved = true

      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      for (let i = 0; i < this.drag.indices.length; i++) {
        const idx = this.drag.indices[i]!
        const nx = this.drag.initialX[i]! + rawDx
        const ny = this.drag.initialY[i]! + rawDy
        if (nx < minX) minX = nx
        if (ny < minY) minY = ny
        if (nx + this.scene.w[idx]! > maxX) maxX = nx + this.scene.w[idx]!
        if (ny + this.scene.h[idx]! > maxY) maxY = ny + this.scene.h[idx]!
      }

      let snapDx = 0
      let snapDy = 0
      if (!event.altKey && this.drag.indices.length <= 24) {
        const nearBounds = this.camera.getVisibleWorldBounds(
          { minX: 0, minY: 0, maxX: 0, maxY: 0 },
          120,
        )
        const candCount = this.scene.index.query(
          nearBounds,
          this.scene.x,
          this.scene.y,
          this.scene.w,
          this.scene.h,
          this.scene.visibleScratch,
        )
        const candidates: number[] = []
        for (let i = 0; i < candCount && candidates.length < 240; i++) {
          candidates.push(this.scene.visibleScratch[i]!)
        }
        const draggedSet = new Set(this.drag.indices)
        const snap = computeSmartGuides(
          { minX, minY, maxX, maxY },
          candidates,
          draggedSet,
          this.scene.x,
          this.scene.y,
          this.scene.w,
          this.scene.h,
          7 / Math.max(0.15, this.camera.zoom),
        )
        snapDx = snap.dx
        snapDy = snap.dy
        this.activeGuides = snap.guides
      } else {
        this.activeGuides = []
      }

      const finalDx = rawDx + snapDx
      const finalDy = rawDy + snapDy

      for (let i = 0; i < this.drag.indices.length; i++) {
        const idx = this.drag.indices[i]!
        const nx = this.drag.initialX[i]! + finalDx
        const ny = this.drag.initialY[i]! + finalDy
        this.scene.x[idx] = nx
        this.scene.y[idx] = ny
        this.scene.markGpuDirty(idx)
        this.scene.index.expandForItem(idx, nx, ny, this.scene.w[idx]!, this.scene.h[idx]!)
      }
      return
    }

    if (this.drag.kind === 'marquee') {
      this.drag.rect.currentX = world.x
      this.drag.rect.currentY = world.y
      const minX = Math.min(this.drag.rect.startX, this.drag.rect.currentX)
      const minY = Math.min(this.drag.rect.startY, this.drag.rect.currentY)
      const maxX = Math.max(this.drag.rect.startX, this.drag.rect.currentX)
      const maxY = Math.max(this.drag.rect.startY, this.drag.rect.currentY)
      const count = this.scene.index.query(
        { minX, minY, maxX, maxY },
        this.scene.x,
        this.scene.y,
        this.scene.w,
        this.scene.h,
        this.scene.visibleScratch,
      )
      const picked: number[] = []
      for (let i = 0; i < count; i++) {
        const idx = this.scene.visibleScratch[i]!
        if (this.scene.kind[idx] === 1) {
          if (
            this.scene.x[idx]! >= minX &&
            this.scene.y[idx]! >= minY &&
            this.scene.x[idx]! + this.scene.w[idx]! <= maxX &&
            this.scene.y[idx]! + this.scene.h[idx]! <= maxY
          ) {
            picked.push(idx)
          }
        } else {
          picked.push(idx)
        }
      }
      this.scene.setSelection(picked)
      return
    }

    if (this.drag.kind === 'connect') {
      this.drag.pending.toWorldX = world.x
      this.drag.pending.toWorldY = world.y
      const target = this.scene.hitTest(world.x, world.y)
      this.drag.pending.hoverTargetNode =
        target !== null && target !== this.drag.pending.fromNode ? target : null
      return
    }

    // Idle hover: check resize handles before node hover
    const hHit = this.hitTestResizeHandle(world.x, world.y)
    const nextHandle = hHit ? hHit.handle : null
    if (nextHandle !== this.hoveredHandle) {
      this.hoveredHandle = nextHandle
      this.updateCursor()
    }

    const hit = nextHandle ? hHit!.index : this.scene.hitTest(world.x, world.y)
    if (this.scene.setHovered(hit)) {
      this.updateCursor()
    }
  }

  private onPointerUp = (event: PointerEvent): void => {
    if (this.host?.hasPointerCapture(event.pointerId)) {
      this.host.releasePointerCapture(event.pointerId)
    }

    if (this.drag.kind === 'pan') {
      if (performance.now() - this.drag.lastTime < 60) {
        this.camera.setInertiaVelocity(this.drag.vx, this.drag.vy)
      }
    } else if (this.drag.kind === 'draw') {
      const smoothed = smoothStrokePoints(this.drag.stroke.points)
      this.scene.addStroke(smoothed, this.drag.stroke.accent)
      this.emitUi(true)
    } else if (this.drag.kind === 'resize') {
      this.scene.commitResize(this.drag.index, this.drag.before)
      this.drawMinimap()
      this.emitUi(true)
    } else if (this.drag.kind === 'move') {
      this.activeGuides = []
      if (this.drag.moved) {
        this.scene.commitMove(this.drag.indices, this.drag.initialX, this.drag.initialY)
        this.drawMinimap()
      }
      this.emitUi(true)
    } else if (this.drag.kind === 'marquee') {
      this.emitUi(true)
    } else if (this.drag.kind === 'connect') {
      const target = this.drag.pending.hoverTargetNode
      if (target !== null) {
        this.scene.addEdge({
          from: this.drag.pending.fromNode,
          to: target,
          animated: true,
        })
        this.emitUi(true)
      }
    }

    this.drag = { kind: 'none' }
    this.updateCursor()
  }

  private onDoubleClick = (event: MouseEvent): void => {
    if (this.benchmark.isRunning) return
    if (
      event.target instanceof HTMLElement &&
      event.target.closest('[data-hybrid-editor="true"]')
    ) {
      return
    }
    const pt = this.getLocalScreenPoint(event)
    const world = this.camera.screenToWorld(pt.x, pt.y)
    const hit = this.scene.hitTest(world.x, world.y)
    if (hit === null) return

    this.scene.setSelection([hit])
    this.scene.setEditing(hit)
    if (this.camera.zoom < 0.75) {
      const cx = this.scene.x[hit]! + this.scene.w[hit]! * 0.5
      const cy = this.scene.y[hit]! + this.scene.h[hit]! * 0.5
      this.camera.setImmediate(cx, cy, 0.95)
    }
    this.emitUi(true)
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (this.scene.editingNode !== null) {
      if (event.key === 'Escape') {
        this.cancelEditing()
      }
      return
    }
    if (
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement ||
      event.target instanceof HTMLSelectElement
    ) {
      return
    }

    if (event.key === 'Escape' && this.benchmark.isRunning) {
      this.cancelBenchmark()
      return
    }

    const mod = event.metaKey || event.ctrlKey
    if (mod && event.key.toLowerCase() === 'z') {
      event.preventDefault()
      if (event.shiftKey) this.redo()
      else this.undo()
      return
    }
    if (mod && (event.key === '=' || event.key === '+')) {
      event.preventDefault()
      this.zoomBy(1.25)
      return
    }
    if (mod && event.key === '-') {
      event.preventDefault()
      this.zoomBy(0.8)
      return
    }
    if (mod && event.key === '0') {
      event.preventDefault()
      this.resetView()
      return
    }

    if (event.code === 'Space' && !this.spacePressed) {
      event.preventDefault()
      this.spacePressed = true
      this.updateCursor()
      return
    }

    switch (event.key.toLowerCase()) {
      case 'v':
        this.setTool('select')
        break
      case 'h':
        this.setTool('pan')
        break
      case 'n':
        this.setTool('card')
        break
      case 'c':
        this.setTool('connect')
        break
      case 'd':
        this.setTool('draw')
        break
      case 'x':
        this.toggleXray()
        break
      case 'g':
        this.toggleGrid()
        break
      case 'm':
        this.toggleMinimap()
        break
      case 'f':
        this.fitSelectionOrAll()
        break
      case 'backspace':
      case 'delete':
        this.deleteSelected()
        break
      case 'escape':
        if (this.tool !== 'select') {
          this.setTool('select')
        } else {
          this.scene.clearSelection()
          this.emitUi(true)
        }
        break
      default:
        break
    }
  }

  private onKeyUp = (event: KeyboardEvent): void => {
    if (event.code === 'Space') {
      this.spacePressed = false
      this.updateCursor()
    }
  }
}

/**
 * Light Chaikin / Laplacian smoothing pass over packed [x, y, r] stroke triples
 * for buttery Apple-Pencil-like ink curves.
 */
function smoothStrokePoints(pts: number[]): number[] {
  const n = Math.floor(pts.length / 3)
  if (n <= 3) return pts.slice()
  const out = pts.slice()
  for (let pass = 0; pass < 2; pass++) {
    const src = out.slice()
    for (let i = 1; i < n - 1; i++) {
      const p = (i - 1) * 3
      const c = i * 3
      const q = (i + 1) * 3
      out[c + 0] = src[p + 0]! * 0.25 + src[c + 0]! * 0.5 + src[q + 0]! * 0.25
      out[c + 1] = src[p + 1]! * 0.25 + src[c + 1]! * 0.5 + src[q + 1]! * 0.25
      out[c + 2] = src[p + 2]! * 0.25 + src[c + 2]! * 0.5 + src[q + 2]! * 0.25
    }
  }
  return out
}
