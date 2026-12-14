import { DynamicCardAtlas } from './atlas'
import type { Camera2D } from './camera'
import { GpuShaderGraphRunner } from './gpuShaderGraph'
import { getNodeColors, getPalette } from './palette'
import type { SceneStore } from './scene'
import atlasWgsl from './shaders/atlas.wgsl'
import cardWgsl from './shaders/card.wgsl'
import cullWgsl from './shaders/cull.wgsl'
import edgeWgsl from './shaders/edge.wgsl'
import gridWgsl from './shaders/grid.wgsl'
import inkWgsl from './shaders/ink.wgsl'
import overlayWgsl from './shaders/overlay.wgsl'
import {
  CODE_TO_NODE_KIND,
  FLAG_EDITING,
  FLAG_SELECTED,
  type AccentId,
  type CanvasTheme,
  type InkStroke,
  type MarqueeRect,
  type PendingConnection,
  type Rect,
  type SnapGuide,
} from './types'

export interface RenderFrameInput {
  scene: SceneStore
  camera: Camera2D
  theme: CanvasTheme
  timeSec: number
  showGrid: boolean
  animateEdges: boolean
  xray: boolean
  gpuCulling: boolean
  marquee: MarqueeRect | null
  guides: readonly SnapGuide[]
  pendingConnection: PendingConnection | null
  activeStroke: InkStroke | null
  resizeTargetIndex: number | null
  visibleBounds: Rect
  visibleCount: number
  visibleIndices: Int32Array
}

export interface RenderFrameStats {
  drawCalls: number
  visibleEdges: number
  gpuTimeMs: number | null
  gpuCullingUsed?: boolean
  gpuVisibleNodes?: number | null
}

const CAMERA_UNIFORM_BYTES = 64
const CULL_UNIFORM_BYTES = 32
const CARD_FLOATS = 20 // 80 bytes
const EDGE_FLOATS = 16 // 64 bytes
const ATLAS_FLOATS = 12 // 48 bytes
const INK_FLOATS = 12 // 48 bytes
const OVERLAY_FLOATS = 12 // 48 bytes
const EDGE_SEGMENTS = 20

const STANDARD_BLEND: GPUBlendState = {
  color: {
    srcFactor: 'src-alpha',
    dstFactor: 'one-minus-src-alpha',
    operation: 'add',
  },
  alpha: {
    srcFactor: 'one',
    dstFactor: 'one-minus-src-alpha',
    operation: 'add',
  },
}

const INDIRECT_RESET = new Uint32Array([6, 0, 0, 0])

export class WebGpuRenderer {
  readonly adapterLabel: string
  private readonly device: GPUDevice
  private readonly context: GPUCanvasContext
  private readonly format: GPUTextureFormat
  private readonly canvas: HTMLCanvasElement
  private readonly atlas: DynamicCardAtlas
  private readonly shaderGraph: GpuShaderGraphRunner

  private readonly uniformBuffer: GPUBuffer
  private readonly uniformData = new Float32Array(CAMERA_UNIFORM_BYTES / 4)

  private readonly gridPipeline: GPURenderPipeline
  private readonly cardPipeline: GPURenderPipeline
  private readonly edgePipeline: GPURenderPipeline
  private readonly atlasPipeline: GPURenderPipeline
  private readonly inkPipeline: GPURenderPipeline
  private readonly overlayPipeline: GPURenderPipeline
  private readonly cullPipeline: GPUComputePipeline

  private readonly gridBindGroup: GPUBindGroup
  private readonly atlasSampler: GPUSampler

  // CPU-culled dynamic card buffer (also used for background frames when GPU culling is on)
  private cardCapacity = 1024
  private cardCpu = new Float32Array(1024 * CARD_FLOATS)
  private cardBuffer: GPUBuffer
  private cardBindGroup: GPUBindGroup

  // GPU-Driven Compute Culling + Indirect Draw buffers
  private readonly cullUniformBuffer: GPUBuffer
  private readonly cullUniformF32 = new Float32Array(8)
  private readonly cullUniformU32 = new Uint32Array(this.cullUniformF32.buffer)
  private readonly indirectDrawBuffer: GPUBuffer
  private readonly indirectReadBuffer: GPUBuffer
  private indirectReadPending = false
  private lastGpuVisibleCount: number | null = null
  private allCardsCapacity = 1024
  private allCardsCpu = new Float32Array(1024 * CARD_FLOATS)
  private allCardsBuffer: GPUBuffer
  private gpuVisibleCardsBuffer: GPUBuffer
  private cullBindGroup: GPUBindGroup
  private gpuCulledCardBindGroup: GPUBindGroup
  private syncedFullVersion = -1
  private syncedTheme: CanvasTheme | null = null
  private singleCardScratch = new Float32Array(CARD_FLOATS)

  private edgeCapacity = 1024
  private edgeCpu = new Float32Array(1024 * EDGE_FLOATS)
  private edgeBuffer: GPUBuffer
  private edgeBindGroup: GPUBindGroup

  private atlasCapacity = 256
  private atlasCpu = new Float32Array(256 * ATLAS_FLOATS)
  private atlasBuffer: GPUBuffer
  private atlasBindGroup: GPUBindGroup

  private inkCapacity = 1024
  private inkCpu = new Float32Array(1024 * INK_FLOATS)
  private inkBuffer: GPUBuffer
  private inkBindGroup: GPUBindGroup

  private overlayCapacity = 1024
  private overlayCpu = new Float32Array(1024 * OVERLAY_FLOATS)
  private overlayBuffer: GPUBuffer
  private overlayBindGroup: GPUBindGroup

  // Optional hardware timestamp query for true GPU pass timing
  private readonly hasTimestampQuery: boolean
  private readonly querySet: GPUQuerySet | null
  private readonly queryResolveBuffer: GPUBuffer | null
  private readonly queryReadBuffer: GPUBuffer | null
  private queryPending = false
  private lastGpuTimeMs: number | null = null

  private destroyed = false

  static async create(canvas: HTMLCanvasElement): Promise<WebGpuRenderer> {
    if (typeof navigator === 'undefined' || !navigator.gpu) {
      throw new Error('WebGPU API (navigator.gpu) is unavailable in this browser.')
    }
    const adapter = await navigator.gpu.requestAdapter({
      powerPreference: 'high-performance',
    })
    if (!adapter) {
      throw new Error('No compatible WebGPU adapter found.')
    }

    const canTimestamp = adapter.features.has('timestamp-query')
    const device = await adapter.requestDevice({
      requiredFeatures: canTimestamp ? ['timestamp-query'] : [],
    })

    const context = canvas.getContext('webgpu')
    if (!context) {
      device.destroy()
      throw new Error('Failed to acquire WebGPU canvas context.')
    }

    const format = navigator.gpu.getPreferredCanvasFormat()
    context.configure({
      device,
      format,
      alphaMode: 'opaque',
    })

    const info = adapter.info
    const label =
      info && (info.device || info.description || info.vendor)
        ? [info.vendor, info.architecture, info.device || info.description]
            .filter(Boolean)
            .join(' · ')
        : 'Hardware WebGPU'

    return new WebGpuRenderer(canvas, device, context, format, canTimestamp, label)
  }

  private constructor(
    canvas: HTMLCanvasElement,
    device: GPUDevice,
    context: GPUCanvasContext,
    format: GPUTextureFormat,
    hasTimestampQuery: boolean,
    adapterLabel: string,
  ) {
    this.canvas = canvas
    this.device = device
    this.context = context
    this.format = format
    this.hasTimestampQuery = hasTimestampQuery
    this.adapterLabel = adapterLabel
    this.atlas = new DynamicCardAtlas(device)

    this.uniformBuffer = device.createBuffer({
      label: 'vellum-camera-uniform',
      size: CAMERA_UNIFORM_BYTES,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })

    this.shaderGraph = new GpuShaderGraphRunner(device, format, this.uniformBuffer)

    this.cullUniformBuffer = device.createBuffer({
      label: 'vellum-cull-uniform',
      size: CULL_UNIFORM_BYTES,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })

    this.indirectDrawBuffer = device.createBuffer({
      label: 'vellum-indirect-draw-args',
      size: 16,
      usage:
        GPUBufferUsage.STORAGE |
        GPUBufferUsage.INDIRECT |
        GPUBufferUsage.COPY_DST |
        GPUBufferUsage.COPY_SRC,
    })

    this.indirectReadBuffer = device.createBuffer({
      label: 'vellum-indirect-readback',
      size: 4,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    })

    this.atlasSampler = device.createSampler({
      label: 'vellum-atlas-sampler',
      magFilter: 'linear',
      minFilter: 'linear',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
    })

    this.gridPipeline = this.createPipeline('grid', gridWgsl, false)
    this.cardPipeline = this.createPipeline('card', cardWgsl, true)
    this.edgePipeline = this.createPipeline('edge', edgeWgsl, true)
    this.atlasPipeline = this.createPipeline('atlas', atlasWgsl, true)
    this.inkPipeline = this.createPipeline('ink', inkWgsl, true)
    this.overlayPipeline = this.createPipeline('overlay', overlayWgsl, true)

    const cullModule = device.createShaderModule({ label: 'vellum-cull', code: cullWgsl })
    this.cullPipeline = device.createComputePipeline({
      label: 'vellum-cull-pipeline',
      layout: 'auto',
      compute: { module: cullModule, entryPoint: 'cs_main' },
    })

    this.gridBindGroup = device.createBindGroup({
      layout: this.gridPipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: this.uniformBuffer } }],
    })

    this.cardBuffer = this.createStorageBuffer('cards', this.cardCapacity * CARD_FLOATS * 4)
    this.cardBindGroup = this.makeStorageBindGroup(this.cardPipeline, this.cardBuffer)

    this.allCardsBuffer = this.createStorageBuffer(
      'all-cards',
      this.allCardsCapacity * CARD_FLOATS * 4,
    )
    this.gpuVisibleCardsBuffer = this.createStorageBuffer(
      'gpu-visible-cards',
      this.allCardsCapacity * CARD_FLOATS * 4,
    )
    this.cullBindGroup = this.makeCullBindGroup()
    this.gpuCulledCardBindGroup = this.makeStorageBindGroup(
      this.cardPipeline,
      this.gpuVisibleCardsBuffer,
    )

    this.edgeBuffer = this.createStorageBuffer('edges', this.edgeCapacity * EDGE_FLOATS * 4)
    this.edgeBindGroup = this.makeStorageBindGroup(this.edgePipeline, this.edgeBuffer)

    this.atlasBuffer = this.createStorageBuffer('atlas', this.atlasCapacity * ATLAS_FLOATS * 4)
    this.atlasBindGroup = this.makeAtlasBindGroup(this.atlasBuffer)

    this.inkBuffer = this.createStorageBuffer('ink', this.inkCapacity * INK_FLOATS * 4)
    this.inkBindGroup = this.makeStorageBindGroup(this.inkPipeline, this.inkBuffer)

    this.overlayBuffer = this.createStorageBuffer(
      'overlay',
      this.overlayCapacity * OVERLAY_FLOATS * 4,
    )
    this.overlayBindGroup = this.makeStorageBindGroup(this.overlayPipeline, this.overlayBuffer)

    if (hasTimestampQuery) {
      this.querySet = device.createQuerySet({ type: 'timestamp', count: 2 })
      this.queryResolveBuffer = device.createBuffer({
        size: 16,
        usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
      })
      this.queryReadBuffer = device.createBuffer({
        size: 16,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      })
    } else {
      this.querySet = null
      this.queryResolveBuffer = null
      this.queryReadBuffer = null
    }
  }

  private createPipeline(label: string, code: string, blend: boolean): GPURenderPipeline {
    const module = this.device.createShaderModule({ label: `vellum-${label}`, code })
    return this.device.createRenderPipeline({
      label: `vellum-${label}-pipeline`,
      layout: 'auto',
      vertex: { module, entryPoint: 'vs_main' },
      fragment: {
        module,
        entryPoint: 'fs_main',
        targets: [
          {
            format: this.format,
            blend: blend ? STANDARD_BLEND : undefined,
          },
        ],
      },
      primitive: { topology: 'triangle-list' },
    })
  }

  private createStorageBuffer(label: string, byteSize: number): GPUBuffer {
    return this.device.createBuffer({
      label: `vellum-${label}-storage`,
      size: Math.max(256, byteSize),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    })
  }

  private makeStorageBindGroup(pipeline: GPURenderPipeline, buffer: GPUBuffer): GPUBindGroup {
    return this.device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniformBuffer } },
        { binding: 1, resource: { buffer } },
      ],
    })
  }

  private makeCullBindGroup(): GPUBindGroup {
    return this.device.createBindGroup({
      layout: this.cullPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.cullUniformBuffer } },
        { binding: 1, resource: { buffer: this.allCardsBuffer } },
        { binding: 2, resource: { buffer: this.gpuVisibleCardsBuffer } },
        { binding: 3, resource: { buffer: this.indirectDrawBuffer } },
      ],
    })
  }

  private makeAtlasBindGroup(buffer: GPUBuffer): GPUBindGroup {
    return this.device.createBindGroup({
      layout: this.atlasPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniformBuffer } },
        { binding: 1, resource: { buffer } },
        { binding: 2, resource: this.atlasSampler },
        { binding: 3, resource: this.atlas.texture.createView() },
      ],
    })
  }

  private ensureAllCardsCapacity(required: number): void {
    if (required <= this.allCardsCapacity) return
    let next = this.allCardsCapacity
    while (next < required) next *= 2
    this.allCardsCapacity = next
    this.allCardsCpu = new Float32Array(next * CARD_FLOATS)
    this.allCardsBuffer.destroy()
    this.gpuVisibleCardsBuffer.destroy()
    this.allCardsBuffer = this.createStorageBuffer('all-cards', next * CARD_FLOATS * 4)
    this.gpuVisibleCardsBuffer = this.createStorageBuffer(
      'gpu-visible-cards',
      next * CARD_FLOATS * 4,
    )
    this.cullBindGroup = this.makeCullBindGroup()
    this.gpuCulledCardBindGroup = this.makeStorageBindGroup(
      this.cardPipeline,
      this.gpuVisibleCardsBuffer,
    )
  }

  private ensureCardCapacity(required: number): void {
    if (required <= this.cardCapacity) return
    let next = this.cardCapacity
    while (next < required) next *= 2
    this.cardCapacity = next
    this.cardCpu = new Float32Array(next * CARD_FLOATS)
    this.cardBuffer.destroy()
    this.cardBuffer = this.createStorageBuffer('cards', next * CARD_FLOATS * 4)
    this.cardBindGroup = this.makeStorageBindGroup(this.cardPipeline, this.cardBuffer)
  }

  private ensureEdgeCapacity(required: number): void {
    if (required <= this.edgeCapacity) return
    let next = this.edgeCapacity
    while (next < required) next *= 2
    this.edgeCapacity = next
    this.edgeCpu = new Float32Array(next * EDGE_FLOATS)
    this.edgeBuffer.destroy()
    this.edgeBuffer = this.createStorageBuffer('edges', next * EDGE_FLOATS * 4)
    this.edgeBindGroup = this.makeStorageBindGroup(this.edgePipeline, this.edgeBuffer)
  }

  private ensureAtlasCapacity(required: number): void {
    if (required <= this.atlasCapacity) return
    let next = this.atlasCapacity
    while (next < required) next *= 2
    this.atlasCapacity = next
    this.atlasCpu = new Float32Array(next * ATLAS_FLOATS)
    this.atlasBuffer.destroy()
    this.atlasBuffer = this.createStorageBuffer('atlas', next * ATLAS_FLOATS * 4)
    this.atlasBindGroup = this.makeAtlasBindGroup(this.atlasBuffer)
  }

  private ensureInkCapacity(required: number): void {
    if (required <= this.inkCapacity) return
    let next = this.inkCapacity
    while (next < required) next *= 2
    this.inkCapacity = next
    this.inkCpu = new Float32Array(next * INK_FLOATS)
    this.inkBuffer.destroy()
    this.inkBuffer = this.createStorageBuffer('ink', next * INK_FLOATS * 4)
    this.inkBindGroup = this.makeStorageBindGroup(this.inkPipeline, this.inkBuffer)
  }

  private ensureOverlayCapacity(required: number): void {
    if (required <= this.overlayCapacity) return
    let next = this.overlayCapacity
    while (next < required) next *= 2
    this.overlayCapacity = next
    this.overlayCpu = new Float32Array(next * OVERLAY_FLOATS)
    this.overlayBuffer.destroy()
    this.overlayBuffer = this.createStorageBuffer('overlay', next * OVERLAY_FLOATS * 4)
    this.overlayBindGroup = this.makeStorageBindGroup(this.overlayPipeline, this.overlayBuffer)
  }

  invalidateAtlas(): void {
    this.atlas.invalidateAll()
  }

  exportShaderNodePng(nodeIdx: number): Promise<Blob | null> {
    return this.shaderGraph.exportNodeToPngBlob(nodeIdx)
  }

  resize(cssWidth: number, cssHeight: number, dpr: number): void {
    const pixelW = Math.max(1, Math.round(cssWidth * dpr))
    const pixelH = Math.max(1, Math.round(cssHeight * dpr))
    if (this.canvas.width !== pixelW || this.canvas.height !== pixelH) {
      this.canvas.width = pixelW
      this.canvas.height = pixelH
    }
  }

  private syncAllCardsToGpu(scene: SceneStore, theme: CanvasTheme): void {
    const palette = getPalette(theme)
    const count = scene.nodeCount
    if (count === 0) return

    const needsFull =
      this.syncedFullVersion !== scene.gpuFullSyncVersion || this.syncedTheme !== theme

    if (needsFull) {
      this.ensureAllCardsCapacity(count)
      for (let i = 0; i < count; i++) {
        writeCardInstance(this.allCardsCpu, i, scene, i, palette)
      }
      this.device.queue.writeBuffer(
        this.allCardsBuffer,
        0,
        this.allCardsCpu.buffer,
        0,
        count * CARD_FLOATS * 4,
      )
      this.syncedFullVersion = scene.gpuFullSyncVersion
      this.syncedTheme = theme
      scene.dirtyGpuIndices.clear()
      return
    }

    if (scene.dirtyGpuIndices.size > 0) {
      for (const idx of scene.dirtyGpuIndices) {
        if (idx < 0 || idx >= count) continue
        writeCardInstance(this.singleCardScratch, 0, scene, idx, palette)
        this.device.queue.writeBuffer(
          this.allCardsBuffer,
          idx * CARD_FLOATS * 4,
          this.singleCardScratch.buffer,
          0,
          CARD_FLOATS * 4,
        )
      }
      scene.dirtyGpuIndices.clear()
    }
  }

  render(input: RenderFrameInput): RenderFrameStats {
    if (this.destroyed) {
      return { drawCalls: 0, visibleEdges: 0, gpuTimeMs: null }
    }

    const { scene, camera, theme, visibleCount, visibleIndices, visibleBounds } = input
    const palette = getPalette(theme)
    const dpr = window.devicePixelRatio || 1
    const useGpuCulling = input.gpuCulling && scene.nodeCount > 0

    // 1. Update camera uniform buffer
    const u = this.uniformData
    u[0] = camera.x
    u[1] = camera.y
    u[2] = camera.zoom
    u[3] = dpr
    u[4] = camera.viewportW
    u[5] = camera.viewportH
    u[6] = input.timeSec
    u[7] = theme === 'light' ? 1 : 0
    u[8] = palette.bg[0]
    u[9] = palette.bg[1]
    u[10] = palette.bg[2]
    u[11] = palette.bg[3]
    u[12] = palette.gridDot[0]
    u[13] = palette.gridDot[1]
    u[14] = palette.gridDot[2]
    u[15] = input.showGrid ? 1 : 0
    this.device.queue.writeBuffer(this.uniformBuffer, 0, u)

    // 2. Prepare card buffers (either GPU-Driven Compute Culling or CPU R-Tree culling)
    let cardWrite = 0
    let frameCount = 0

    if (useGpuCulling) {
      this.syncAllCardsToGpu(scene, theme)
      // Write cull viewport bounds + node count
      this.cullUniformF32[0] = visibleBounds.minX
      this.cullUniformF32[1] = visibleBounds.minY
      this.cullUniformF32[2] = visibleBounds.maxX
      this.cullUniformF32[3] = visibleBounds.maxY
      this.cullUniformU32[4] = scene.nodeCount
      this.cullUniformU32[5] = 0
      this.cullUniformU32[6] = 0
      this.cullUniformU32[7] = 0
      this.device.queue.writeBuffer(this.cullUniformBuffer, 0, this.cullUniformF32)
      this.device.queue.writeBuffer(this.indirectDrawBuffer, 0, INDIRECT_RESET)

      // Background frames (typically 0..5) drawn before edges
      this.ensureCardCapacity(Math.max(1, visibleCount))
      for (let i = 0; i < visibleCount; i++) {
        const idx = visibleIndices[i]!
        if (scene.kind[idx] !== 1) continue
        writeCardInstance(this.cardCpu, cardWrite++, scene, idx, palette)
        frameCount++
      }
      if (frameCount > 0) {
        this.device.queue.writeBuffer(
          this.cardBuffer,
          0,
          this.cardCpu.buffer,
          0,
          frameCount * CARD_FLOATS * 4,
        )
      }
    } else {
      this.ensureCardCapacity(Math.max(1, visibleCount))
      const cardData = this.cardCpu
      for (let i = 0; i < visibleCount; i++) {
        const idx = visibleIndices[i]!
        if (scene.kind[idx] !== 1) continue
        writeCardInstance(cardData, cardWrite++, scene, idx, palette)
        frameCount++
      }
      for (let i = 0; i < visibleCount; i++) {
        const idx = visibleIndices[i]!
        if (scene.kind[idx] === 1) continue
        if (((scene.flags[idx] ?? 0) & FLAG_SELECTED) !== 0) continue
        writeCardInstance(cardData, cardWrite++, scene, idx, palette)
      }
      for (let i = 0; i < visibleCount; i++) {
        const idx = visibleIndices[i]!
        if (scene.kind[idx] === 1) continue
        if (((scene.flags[idx] ?? 0) & FLAG_SELECTED) === 0) continue
        writeCardInstance(cardData, cardWrite++, scene, idx, palette)
      }
      if (cardWrite > 0) {
        this.device.queue.writeBuffer(
          this.cardBuffer,
          0,
          cardData.buffer,
          0,
          cardWrite * CARD_FLOATS * 4,
        )
      }
    }

    // 3. Pack visible edges
    const maxEdges = scene.edgeCount + (input.pendingConnection ? 1 : 0)
    this.ensureEdgeCapacity(Math.max(1, maxEdges))
    const edgeData = this.edgeCpu
    let edgeWrite = 0
    const bMinX = visibleBounds.minX
    const bMinY = visibleBounds.minY
    const bMaxX = visibleBounds.maxX
    const bMaxY = visibleBounds.maxY

    const renderEdges = camera.zoom > 0.055 || scene.edgeCount <= 200
    if (renderEdges) {
      const baseWidth = Math.max(1.25, Math.min(2.6, 1.85 * Math.sqrt(Math.max(0.25, camera.zoom))))
      for (let e = 0; e < scene.edgeCount; e++) {
        const from = scene.edgeFrom[e]!
        const to = scene.edgeTo[e]!
        const x0 = scene.x[from]! + scene.w[from]!
        const y0 = scene.y[from]! + scene.h[from]! * 0.5
        const x3 = scene.x[to]!
        const y3 = scene.y[to]! + scene.h[to]! * 0.5

        if (
          Math.max(x0, x3) + 120 < bMinX ||
          Math.min(x0, x3) - 120 > bMaxX ||
          Math.max(y0, y3) + 80 < bMinY ||
          Math.min(y0, y3) - 80 > bMaxY
        ) {
          continue
        }

        const dx = Math.max(55, Math.abs(x3 - x0) * 0.48)
        const accentId = (scene.edgeAccent[e] ?? 1) as AccentId
        const col = palette.accents[accentId]
        const selectedEdge =
          ((scene.flags[from] ?? 0) & FLAG_SELECTED) !== 0 ||
          ((scene.flags[to] ?? 0) & FLAG_SELECTED) !== 0
        const base = edgeWrite * EDGE_FLOATS
        edgeData[base + 0] = x0
        edgeData[base + 1] = y0
        edgeData[base + 2] = x0 + dx
        edgeData[base + 3] = y0
        edgeData[base + 4] = x3 - dx
        edgeData[base + 5] = y3
        edgeData[base + 6] = x3
        edgeData[base + 7] = y3
        edgeData[base + 8] = col[0]
        edgeData[base + 9] = col[1]
        edgeData[base + 10] = col[2]
        edgeData[base + 11] = selectedEdge ? 0.92 : theme === 'light' ? 0.52 : 0.48
        edgeData[base + 12] = selectedEdge ? baseWidth * 1.45 : baseWidth
        edgeData[base + 13] = input.animateEdges && scene.edgeAnimated[e] === 1 ? 1 : 0
        edgeData[base + 14] = (e * 0.173) % 1
        edgeData[base + 15] = selectedEdge ? 1 : 0
        edgeWrite++
      }
    }

    if (input.pendingConnection) {
      const pc = input.pendingConnection
      const x0 = scene.x[pc.fromNode]! + scene.w[pc.fromNode]!
      const y0 = scene.y[pc.fromNode]! + scene.h[pc.fromNode]! * 0.5
      let x3 = pc.toWorldX
      let y3 = pc.toWorldY
      if (pc.hoverTargetNode !== null) {
        x3 = scene.x[pc.hoverTargetNode]!
        y3 = scene.y[pc.hoverTargetNode]! + scene.h[pc.hoverTargetNode]! * 0.5
      }
      const dx = Math.max(55, Math.abs(x3 - x0) * 0.48)
      const col = palette.selectedStroke
      const base = edgeWrite * EDGE_FLOATS
      edgeData[base + 0] = x0
      edgeData[base + 1] = y0
      edgeData[base + 2] = x0 + dx
      edgeData[base + 3] = y0
      edgeData[base + 4] = x3 - dx
      edgeData[base + 5] = y3
      edgeData[base + 6] = x3
      edgeData[base + 7] = y3
      edgeData[base + 8] = col[0]
      edgeData[base + 9] = col[1]
      edgeData[base + 10] = col[2]
      edgeData[base + 11] = 0.95
      edgeData[base + 12] = 2.6
      edgeData[base + 13] = 1
      edgeData[base + 14] = 0
      edgeData[base + 15] = 1
      edgeWrite++
    }

    if (edgeWrite > 0) {
      this.device.queue.writeBuffer(
        this.edgeBuffer,
        0,
        edgeData.buffer,
        0,
        edgeWrite * EDGE_FLOATS * 4,
      )
    }

    // 4. Dynamic Retina Label & Image Texture Atlas quads
    this.atlas.beginFrame(visibleCount)
    let atlasWrite = 0
    const textOpacity = Math.max(0, Math.min(1, (camera.zoom - 0.24) / 0.18))
    if (textOpacity > 0.02 && visibleCount <= 260) {
      this.ensureAtlasCapacity(Math.max(1, visibleCount))
      const aData = this.atlasCpu
      const writeAtlasPass = (pass: 'frame' | 'normal' | 'selected') => {
        for (let i = 0; i < visibleCount; i++) {
          const idx = visibleIndices[i]!
          if (((scene.flags[idx] ?? 0) & FLAG_EDITING) !== 0) continue
          const isFrame = scene.kind[idx] === 1
          const isSel = ((scene.flags[idx] ?? 0) & FLAG_SELECTED) !== 0
          if (pass === 'frame' && !isFrame) continue
          if (pass === 'normal' && (isFrame || isSel)) continue
          if (pass === 'selected' && (isFrame || !isSel)) continue

          const placed = this.atlas.getPlacement(scene, idx, theme, camera.zoom, dpr, visibleBounds)
          if (!placed) continue
          const base = atlasWrite * ATLAS_FLOATS
          aData[base + 0] = placed.worldX
          aData[base + 1] = placed.worldY
          aData[base + 2] = placed.worldW
          aData[base + 3] = placed.worldH
          aData[base + 4] = placed.u0
          aData[base + 5] = placed.v0
          aData[base + 6] = placed.u1
          aData[base + 7] = placed.v1
          aData[base + 8] = textOpacity
          aData[base + 9] = 0
          aData[base + 10] = 0
          aData[base + 11] = 0
          atlasWrite++
        }
      }
      writeAtlasPass('frame')
      writeAtlasPass('normal')
      writeAtlasPass('selected')

      if (atlasWrite > 0) {
        this.device.queue.writeBuffer(
          this.atlasBuffer,
          0,
          aData.buffer,
          0,
          atlasWrite * ATLAS_FLOATS * 4,
        )
      }
    }

    // 5. Freehand Ink Strokes (tapered capsule SDF segments)
    let inkWrite = 0
    const totalStrokeCandidates = scene.strokes.length + (input.activeStroke ? 1 : 0)
    if (totalStrokeCandidates > 0) {
      let estSegments = 0
      for (let s = 0; s < scene.strokes.length; s++) {
        const st = scene.strokes[s]!
        if (
          st.bounds.maxX < bMinX ||
          st.bounds.minX > bMaxX ||
          st.bounds.maxY < bMinY ||
          st.bounds.minY > bMaxY
        ) {
          continue
        }
        estSegments += Math.max(0, st.points.length / 3 - 1)
      }
      if (input.activeStroke) {
        estSegments += Math.max(0, input.activeStroke.points.length / 3 - 1)
      }

      if (estSegments > 0) {
        this.ensureInkCapacity(estSegments)
        const packStroke = (stroke: InkStroke) => {
          const pts = stroke.points
          const col =
            stroke.accent === 0
              ? theme === 'light'
                ? ([0.09, 0.11, 0.14, 0.94] as const)
                : ([0.93, 0.95, 0.98, 0.94] as const)
              : palette.accents[stroke.accent]
          for (let p = 0; p + 5 < pts.length; p += 3) {
            const base = inkWrite * INK_FLOATS
            this.inkCpu[base + 0] = pts[p]!
            this.inkCpu[base + 1] = pts[p + 1]!
            this.inkCpu[base + 2] = pts[p + 3]!
            this.inkCpu[base + 3] = pts[p + 4]!
            this.inkCpu[base + 4] = pts[p + 2]!
            this.inkCpu[base + 5] = pts[p + 5]!
            this.inkCpu[base + 6] = 0.95
            this.inkCpu[base + 7] = 0
            this.inkCpu[base + 8] = col[0]
            this.inkCpu[base + 9] = col[1]
            this.inkCpu[base + 10] = col[2]
            this.inkCpu[base + 11] = col[3]
            inkWrite++
          }
        }

        for (let s = 0; s < scene.strokes.length; s++) {
          const st = scene.strokes[s]!
          if (
            st.bounds.maxX < bMinX ||
            st.bounds.minX > bMaxX ||
            st.bounds.maxY < bMinY ||
            st.bounds.minY > bMaxY
          ) {
            continue
          }
          packStroke(st)
        }
        if (input.activeStroke) {
          packStroke(input.activeStroke)
        }
        if (inkWrite > 0) {
          this.device.queue.writeBuffer(
            this.inkBuffer,
            0,
            this.inkCpu.buffer,
            0,
            inkWrite * INK_FLOATS * 4,
          )
        }
      }
    }

    // 6. Overlays: X-Ray R-Tree bounding boxes + Smart Guides + Marquee + Port Dots + Resize Handles
    let overlayWrite = 0
    const debugBoxes = input.xray ? scene.index.collectDebugBoxes(visibleBounds, 550) : []
    const portNodes: number[] = []
    if (scene.shaders.size > 0 && camera.zoom >= 0.25) {
      for (let i = 0; i < visibleCount; i++) {
        const idx = visibleIndices[i]!
        if (scene.shaders.has(idx) || scene.images.has(idx)) {
          portNodes.push(idx)
        }
      }
    }
    const handleBoxCount = input.resizeTargetIndex !== null ? 8 : 0
    const neededOverlays =
      debugBoxes.length +
      input.guides.length +
      (input.marquee ? 1 : 0) +
      portNodes.length * 4 +
      handleBoxCount
    if (neededOverlays > 0) {
      this.ensureOverlayCapacity(neededOverlays)
      const oData = this.overlayCpu

      // Draw crisp input/output port sockets on live shader & image nodes
      if (portNodes.length > 0) {
        const ps = 7.5 / Math.max(camera.zoom, 0.2)
        const halfP = ps * 0.5
        for (let i = 0; i < portNodes.length; i++) {
          const idx = portNodes[i]!
          const cfg = scene.shaders.get(idx)
          const hasIn =
            cfg !== undefined && cfg.kind !== 'image-source' && cfg.kind !== 'live-plasma'
          const hasOut = cfg === undefined || cfg.kind !== 'output'
          const cy = scene.y[idx]! + scene.h[idx]! * 0.5
          const col = palette.accents[(scene.accent[idx] ?? 1) as AccentId]

          const drawPort = (px: number, py: number) => {
            const b1 = overlayWrite * OVERLAY_FLOATS
            oData[b1 + 0] = px - halfP
            oData[b1 + 1] = py - halfP
            oData[b1 + 2] = ps
            oData[b1 + 3] = ps
            oData[b1 + 4] = theme === 'light' ? 1 : 0.12
            oData[b1 + 5] = theme === 'light' ? 1 : 0.14
            oData[b1 + 6] = theme === 'light' ? 1 : 0.18
            oData[b1 + 7] = 0
            oData[b1 + 8] = 1
            oData[b1 + 9] = 1
            oData[b1 + 10] = 0
            oData[b1 + 11] = 0
            overlayWrite++

            const b2 = overlayWrite * OVERLAY_FLOATS
            oData[b2 + 0] = px - halfP
            oData[b2 + 1] = py - halfP
            oData[b2 + 2] = ps
            oData[b2 + 3] = ps
            oData[b2 + 4] = col[0]
            oData[b2 + 5] = col[1]
            oData[b2 + 6] = col[2]
            oData[b2 + 7] = 0.92
            oData[b2 + 8] = 1.6
            oData[b2 + 9] = 0
            oData[b2 + 10] = 0
            oData[b2 + 11] = 0
            overlayWrite++
          }

          if (hasIn) drawPort(scene.x[idx]!, cy)
          if (hasOut) drawPort(scene.x[idx]! + scene.w[idx]!, cy)
        }
      }

      for (let i = 0; i < debugBoxes.length; i++) {
        const box = debugBoxes[i]!
        const base = overlayWrite * OVERLAY_FLOATS
        oData[base + 0] = box.minX
        oData[base + 1] = box.minY
        oData[base + 2] = box.maxX - box.minX
        oData[base + 3] = box.maxY - box.minY
        if (box.height === 1) {
          oData[base + 4] = 0.14
          oData[base + 5] = 0.85
          oData[base + 6] = 0.58
          oData[base + 7] = 0.4
        } else if (box.height === 2) {
          oData[base + 4] = 0.28
          oData[base + 5] = 0.62
          oData[base + 6] = 0.98
          oData[base + 7] = 0.52
        } else {
          oData[base + 4] = 0.96
          oData[base + 5] = 0.68
          oData[base + 6] = 0.22
          oData[base + 7] = 0.62
        }
        oData[base + 8] = box.height === 1 ? 1.0 : 1.5
        oData[base + 9] = box.height === 1 ? 0.025 : 0.012
        oData[base + 10] = 0
        oData[base + 11] = 0
        overlayWrite++
      }

      for (let i = 0; i < input.guides.length; i++) {
        const g = input.guides[i]!
        const base = overlayWrite * OVERLAY_FLOATS
        if (g.orientation === 'v') {
          oData[base + 0] = g.coord
          oData[base + 1] = g.from
          oData[base + 2] = g.coord
          oData[base + 3] = g.to
        } else {
          oData[base + 0] = g.from
          oData[base + 1] = g.coord
          oData[base + 2] = g.to
          oData[base + 3] = g.coord
        }
        oData[base + 4] = 0.96
        oData[base + 5] = 0.32
        oData[base + 6] = 0.52
        oData[base + 7] = 0.92
        oData[base + 8] = 1.25
        oData[base + 9] = 0
        oData[base + 10] = 0
        oData[base + 11] = 1
        overlayWrite++
      }

      if (input.marquee) {
        const m = input.marquee
        const minX = Math.min(m.startX, m.currentX)
        const minY = Math.min(m.startY, m.currentY)
        const w = Math.abs(m.currentX - m.startX)
        const h = Math.abs(m.currentY - m.startY)
        const sel = palette.selectedStroke
        const base = overlayWrite * OVERLAY_FLOATS
        oData[base + 0] = minX
        oData[base + 1] = minY
        oData[base + 2] = Math.max(0.5, w)
        oData[base + 3] = Math.max(0.5, h)
        oData[base + 4] = sel[0]
        oData[base + 5] = sel[1]
        oData[base + 6] = sel[2]
        oData[base + 7] = 0.85
        oData[base + 8] = 1.2
        oData[base + 9] = 0.08
        oData[base + 10] = 0
        oData[base + 11] = 0
        overlayWrite++
      }

      // Crisp corner resize handles for single selected node
      if (input.resizeTargetIndex !== null && input.resizeTargetIndex < scene.nodeCount) {
        const ri = input.resizeTargetIndex
        const nx = scene.x[ri]!
        const ny = scene.y[ri]!
        const nw = scene.w[ri]!
        const nh = scene.h[ri]!
        const hs = 8 / Math.max(camera.zoom, 0.05)
        const half = hs * 0.5
        const corners: [number, number][] = [
          [nx - half, ny - half],
          [nx + nw - half, ny - half],
          [nx + nw - half, ny + nh - half],
          [nx - half, ny + nh - half],
        ]
        const sel = palette.selectedStroke
        for (const [hx, hy] of corners) {
          // Solid white fill
          const b1 = overlayWrite * OVERLAY_FLOATS
          oData[b1 + 0] = hx
          oData[b1 + 1] = hy
          oData[b1 + 2] = hs
          oData[b1 + 3] = hs
          oData[b1 + 4] = 1
          oData[b1 + 5] = 1
          oData[b1 + 6] = 1
          oData[b1 + 7] = 0
          oData[b1 + 8] = 1
          oData[b1 + 9] = 1
          oData[b1 + 10] = 0
          oData[b1 + 11] = 0
          overlayWrite++
          // Quiet cobalt crisp border
          const b2 = overlayWrite * OVERLAY_FLOATS
          oData[b2 + 0] = hx
          oData[b2 + 1] = hy
          oData[b2 + 2] = hs
          oData[b2 + 3] = hs
          oData[b2 + 4] = sel[0]
          oData[b2 + 5] = sel[1]
          oData[b2 + 6] = sel[2]
          oData[b2 + 7] = 0.95
          oData[b2 + 8] = 1.6
          oData[b2 + 9] = 0
          oData[b2 + 10] = 0
          oData[b2 + 11] = 0
          overlayWrite++
        }
      }

      if (overlayWrite > 0) {
        this.device.queue.writeBuffer(
          this.overlayBuffer,
          0,
          oData.buffer,
          0,
          overlayWrite * OVERLAY_FLOATS * 4,
        )
      }
    }

    // 7. Encode Offscreen Shader DAG + Compute Pass (optional GPU-Driven culling) + Main Render Pass
    const encoder = this.device.createCommandEncoder({ label: 'vellum-frame' })
    let drawCalls = this.shaderGraph.encodeOffscreenPasses(encoder, scene, input.timeSec)

    if (useGpuCulling) {
      const cPass = encoder.beginComputePass({ label: 'vellum-gpu-cull' })
      cPass.setPipeline(this.cullPipeline)
      cPass.setBindGroup(0, this.cullBindGroup)
      cPass.dispatchWorkgroups(Math.ceil(scene.nodeCount / 64))
      cPass.end()
    }

    const textureView = this.context.getCurrentTexture().createView()
    const useTimestamp = this.hasTimestampQuery && this.querySet !== null && !this.queryPending

    const passDesc: GPURenderPassDescriptor = {
      colorAttachments: [
        {
          view: textureView,
          clearValue: {
            r: palette.bg[0],
            g: palette.bg[1],
            b: palette.bg[2],
            a: 1,
          },
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
      timestampWrites: useTimestamp
        ? {
            querySet: this.querySet!,
            beginningOfPassWriteIndex: 0,
            endOfPassWriteIndex: 1,
          }
        : undefined,
    }

    const pass = encoder.beginRenderPass(passDesc)

    // Draw 1: Fullscreen adaptive dot grid
    pass.setPipeline(this.gridPipeline)
    pass.setBindGroup(0, this.gridBindGroup)
    pass.draw(3, 1, 0, 0)
    drawCalls++

    // Draw 2: Frame backgrounds (underneath edges!)
    if (frameCount > 0) {
      pass.setPipeline(this.cardPipeline)
      pass.setBindGroup(0, this.cardBindGroup)
      pass.draw(6, frameCount, 0, 0)
      drawCalls++
    }

    // Draw 3: Flowing cubic Bezier edges
    if (edgeWrite > 0) {
      pass.setPipeline(this.edgePipeline)
      pass.setBindGroup(0, this.edgeBindGroup)
      pass.draw(EDGE_SEGMENTS * 6, edgeWrite, 0, 0)
      drawCalls++
    }

    // Draw 4: Instanced SDF cards + analytic shadows (either GPU drawIndirect or CPU culled)
    if (useGpuCulling) {
      pass.setPipeline(this.cardPipeline)
      pass.setBindGroup(0, this.gpuCulledCardBindGroup)
      pass.drawIndirect(this.indirectDrawBuffer, 0)
      drawCalls++
    } else {
      const nonFrameCards = cardWrite - frameCount
      if (nonFrameCards > 0) {
        pass.setPipeline(this.cardPipeline)
        pass.setBindGroup(0, this.cardBindGroup)
        pass.draw(6, nonFrameCards, 0, frameCount)
        drawCalls++
      }
    }

    // Draw 5: Crisp Retina text & image atlas overlay
    if (atlasWrite > 0) {
      pass.setPipeline(this.atlasPipeline)
      pass.setBindGroup(0, this.atlasBindGroup)
      pass.draw(6, atlasWrite, 0, 0)
      drawCalls++
    }

    // Draw 5b: Live GPU Shader Node Texture Previews (Render-to-Texture direct VRAM sample)
    drawCalls += this.shaderGraph.encodeCanvasPreviews(
      pass,
      scene,
      camera,
      visibleCount,
      visibleIndices,
    )

    // Draw 6: Freehand vector ink strokes (Uneven Capsule SDF)
    if (inkWrite > 0) {
      pass.setPipeline(this.inkPipeline)
      pass.setBindGroup(0, this.inkBindGroup)
      pass.draw(6, inkWrite, 0, 0)
      drawCalls++
    }

    // Draw 7: Overlays (X-Ray R-Tree + Smart Guides + Marquee + Resize Handles)
    if (overlayWrite > 0) {
      pass.setPipeline(this.overlayPipeline)
      pass.setBindGroup(0, this.overlayBindGroup)
      pass.draw(6, overlayWrite, 0, 0)
      drawCalls++
    }

    pass.end()

    if (useTimestamp && this.querySet && this.queryResolveBuffer && this.queryReadBuffer) {
      encoder.resolveQuerySet(this.querySet, 0, 2, this.queryResolveBuffer, 0)
      encoder.copyBufferToBuffer(this.queryResolveBuffer, 0, this.queryReadBuffer, 0, 16)
    }

    const doIndirectRead = useGpuCulling && !this.indirectReadPending
    if (doIndirectRead) {
      encoder.copyBufferToBuffer(this.indirectDrawBuffer, 4, this.indirectReadBuffer, 0, 4)
    }

    this.device.queue.submit([encoder.finish()])

    if (useTimestamp && this.queryReadBuffer) {
      this.queryPending = true
      const readBuf = this.queryReadBuffer
      void readBuf
        .mapAsync(GPUMapMode.READ)
        .then(() => {
          if (this.destroyed) return
          const times = new BigUint64Array(readBuf.getMappedRange())
          const deltaNs = Number(times[1]! - times[0]!)
          if (deltaNs >= 0 && deltaNs < 500_000_000) {
            this.lastGpuTimeMs = deltaNs / 1_000_000
          }
          readBuf.unmap()
          this.queryPending = false
        })
        .catch(() => {
          this.queryPending = false
        })
    }

    if (doIndirectRead) {
      this.indirectReadPending = true
      const readBuf = this.indirectReadBuffer
      void readBuf
        .mapAsync(GPUMapMode.READ)
        .then(() => {
          if (this.destroyed) return
          const counts = new Uint32Array(readBuf.getMappedRange())
          this.lastGpuVisibleCount = (counts[0] ?? 0) + frameCount
          readBuf.unmap()
          this.indirectReadPending = false
        })
        .catch(() => {
          this.indirectReadPending = false
        })
    }

    return {
      drawCalls,
      visibleEdges: edgeWrite,
      gpuTimeMs: this.lastGpuTimeMs,
      gpuCullingUsed: useGpuCulling,
      gpuVisibleNodes: useGpuCulling ? this.lastGpuVisibleCount : null,
    }
  }

  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    this.atlas.destroy()
    this.shaderGraph.destroy()
    this.uniformBuffer.destroy()
    this.cullUniformBuffer.destroy()
    this.indirectDrawBuffer.destroy()
    this.indirectReadBuffer.destroy()
    this.cardBuffer.destroy()
    this.allCardsBuffer.destroy()
    this.gpuVisibleCardsBuffer.destroy()
    this.edgeBuffer.destroy()
    this.atlasBuffer.destroy()
    this.inkBuffer.destroy()
    this.overlayBuffer.destroy()
    this.querySet?.destroy()
    this.queryResolveBuffer?.destroy()
    this.queryReadBuffer?.destroy()
    this.device.destroy()
  }
}

function writeCardInstance(
  out: Float32Array,
  slot: number,
  scene: SceneStore,
  idx: number,
  palette: ReturnType<typeof getPalette>,
): void {
  const kindCode = scene.kind[idx] ?? 0
  const kind = CODE_TO_NODE_KIND[kindCode] ?? 'card'
  const accentId = (scene.accent[idx] ?? 0) as AccentId
  const colors = getNodeColors(palette, kind)
  const accentRgba = palette.accents[accentId]

  const base = slot * CARD_FLOATS
  out[base + 0] = scene.x[idx]!
  out[base + 1] = scene.y[idx]!
  out[base + 2] = scene.w[idx]!
  out[base + 3] = scene.h[idx]!

  out[base + 4] = scene.radius[idx]!
  out[base + 5] = kindCode
  out[base + 6] = accentId
  out[base + 7] = scene.flags[idx] ?? 0

  out[base + 8] = colors.fill[0]
  out[base + 9] = colors.fill[1]
  out[base + 10] = colors.fill[2]
  out[base + 11] = colors.fill[3]

  out[base + 12] = colors.stroke[0]
  out[base + 13] = colors.stroke[1]
  out[base + 14] = colors.stroke[2]
  out[base + 15] = colors.stroke[3]

  out[base + 16] = accentRgba[0]
  out[base + 17] = accentRgba[1]
  out[base + 18] = accentRgba[2]
  out[base + 19] = kind === 'media' ? 0.45 : 0.25
}
