import { SpatialIndex } from './rtree'
import {
  CODE_TO_NODE_KIND,
  FLAG_EDITING,
  FLAG_HOVERED,
  FLAG_SELECTED,
  NODE_KIND_TO_CODE,
  type AccentId,
  type InkStroke,
  type NodeKind,
  type Rect,
  type SelectedNodeSnapshot,
  type ShaderNodeConfig,
} from './types'

export interface NodeInit {
  x: number
  y: number
  w: number
  h: number
  radius?: number
  kind?: NodeKind
  accent?: AccentId
  title: string
  subtitle?: string
  body?: string
  mediaSeed?: number
  imageBitmap?: ImageBitmap
  imageUrl?: string
  shader?: ShaderNodeConfig
}

export interface EdgeInit {
  from: number
  to: number
  accent?: AccentId
  animated?: boolean
}

interface MoveCommand {
  type: 'move'
  indices: number[]
  beforeX: number[]
  beforeY: number[]
  afterX: number[]
  afterY: number[]
}

interface ResizeCommand {
  type: 'resize'
  index: number
  before: [number, number, number, number]
  after: [number, number, number, number]
}

interface TextCommand {
  type: 'text'
  index: number
  beforeTitle: string
  beforeBody: string
  afterTitle: string
  afterBody: string
}

interface AccentCommand {
  type: 'accent'
  indices: number[]
  beforeAccent: number[]
  afterAccent: number
}

interface StrokeAddCommand {
  type: 'stroke-add'
  stroke: InkStroke
}

type HistoryCommand = MoveCommand | ResizeCommand | TextCommand | AccentCommand | StrokeAddCommand

const INITIAL_NODE_CAP = 256
const INITIAL_EDGE_CAP = 256
const MAX_HISTORY = 64

export class SceneStore {
  nodeCount = 0
  edgeCount = 0

  private nodeCapacity = INITIAL_NODE_CAP
  private edgeCapacity = INITIAL_EDGE_CAP

  // Structure-of-Arrays (SoA) hot geometry buffers — zero GC during pan/zoom/drag
  x = new Float32Array(INITIAL_NODE_CAP)
  y = new Float32Array(INITIAL_NODE_CAP)
  w = new Float32Array(INITIAL_NODE_CAP)
  h = new Float32Array(INITIAL_NODE_CAP)
  radius = new Float32Array(INITIAL_NODE_CAP)
  kind = new Uint8Array(INITIAL_NODE_CAP)
  accent = new Uint8Array(INITIAL_NODE_CAP)
  flags = new Uint8Array(INITIAL_NODE_CAP)
  mediaSeed = new Uint16Array(INITIAL_NODE_CAP)
  contentVersion = new Uint32Array(INITIAL_NODE_CAP)

  // Cold metadata for labels, uploaded images, GPU shader nodes & Hybrid DOM editing
  titles: string[] = []
  subtitles: string[] = []
  bodies: string[] = []
  images = new Map<number, ImageBitmap>()
  imageUrls = new Map<number, string>()
  shaders = new Map<number, ShaderNodeConfig>()

  // Freehand ink strokes rendered via Uneven Capsule SDF in WebGPU
  strokes: InkStroke[] = []
  private nextStrokeId = 1

  // Edge SoA buffers
  edgeFrom = new Int32Array(INITIAL_EDGE_CAP)
  edgeTo = new Int32Array(INITIAL_EDGE_CAP)
  edgeAccent = new Uint8Array(INITIAL_EDGE_CAP)
  edgeAnimated = new Uint8Array(INITIAL_EDGE_CAP)

  readonly index = new SpatialIndex()

  readonly selected = new Set<number>()
  hoveredNode: number | null = null
  editingNode: number | null = null

  // Cached scene bounding box for fit-to-screen & minimap
  bounds: Rect = { minX: -500, minY: -350, maxX: 500, maxY: 350 }

  // Reusable visibility scratch buffer (grows with nodeCount)
  visibleScratch = new Int32Array(INITIAL_NODE_CAP)

  private undoStack: HistoryCommand[] = []
  private redoStack: HistoryCommand[] = []

  /** Incremented whenever GPU-resident full scene buffer needs re-upload */
  gpuFullSyncVersion = 1
  /** Incremented whenever individual node visual/transform state changes */
  geometryVersion = 1
  /** Tracks specific indices dirtied during interactive drag/resize for O(k) GPU sync */
  dirtyGpuIndices = new Set<number>()

  get canUndo(): boolean {
    return this.undoStack.length > 0
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0
  }

  reset(nodeReserve: number, edgeReserve: number): void {
    this.releaseImages()

    const capN = Math.max(INITIAL_NODE_CAP, nextPow2(nodeReserve))
    const capE = Math.max(INITIAL_EDGE_CAP, nextPow2(edgeReserve))

    if (capN !== this.nodeCapacity) {
      this.nodeCapacity = capN
      this.x = new Float32Array(capN)
      this.y = new Float32Array(capN)
      this.w = new Float32Array(capN)
      this.h = new Float32Array(capN)
      this.radius = new Float32Array(capN)
      this.kind = new Uint8Array(capN)
      this.accent = new Uint8Array(capN)
      this.flags = new Uint8Array(capN)
      this.mediaSeed = new Uint16Array(capN)
      this.contentVersion = new Uint32Array(capN)
      this.visibleScratch = new Int32Array(capN)
    } else {
      this.flags.fill(0)
      this.contentVersion.fill(0)
    }

    if (capE !== this.edgeCapacity) {
      this.edgeCapacity = capE
      this.edgeFrom = new Int32Array(capE)
      this.edgeTo = new Int32Array(capE)
      this.edgeAccent = new Uint8Array(capE)
      this.edgeAnimated = new Uint8Array(capE)
    }

    this.nodeCount = 0
    this.edgeCount = 0
    this.titles = []
    this.subtitles = []
    this.bodies = []
    this.shaders.clear()
    this.strokes = []
    this.selected.clear()
    this.hoveredNode = null
    this.editingNode = null
    this.undoStack = []
    this.redoStack = []
    this.dirtyGpuIndices.clear()
    this.geometryVersion++
    this.gpuFullSyncVersion++
  }

  releaseImages(): void {
    for (const bmp of this.images.values()) {
      bmp.close()
    }
    this.images.clear()
    for (const url of this.imageUrls.values()) {
      if (url.startsWith('blob:')) {
        URL.revokeObjectURL(url)
      }
    }
    this.imageUrls.clear()
  }

  private ensureNodeCapacity(required: number): void {
    if (required <= this.nodeCapacity) return
    const nextCap = nextPow2(required)
    this.x = growFloat32(this.x, nextCap)
    this.y = growFloat32(this.y, nextCap)
    this.w = growFloat32(this.w, nextCap)
    this.h = growFloat32(this.h, nextCap)
    this.radius = growFloat32(this.radius, nextCap)
    this.kind = growUint8(this.kind, nextCap)
    this.accent = growUint8(this.accent, nextCap)
    this.flags = growUint8(this.flags, nextCap)
    this.mediaSeed = growUint16(this.mediaSeed, nextCap)
    this.contentVersion = growUint32(this.contentVersion, nextCap)
    this.visibleScratch = new Int32Array(nextCap)
    this.nodeCapacity = nextCap
  }

  private ensureEdgeCapacity(required: number): void {
    if (required <= this.edgeCapacity) return
    const nextCap = nextPow2(required)
    this.edgeFrom = growInt32(this.edgeFrom, nextCap)
    this.edgeTo = growInt32(this.edgeTo, nextCap)
    this.edgeAccent = growUint8(this.edgeAccent, nextCap)
    this.edgeAnimated = growUint8(this.edgeAnimated, nextCap)
    this.edgeCapacity = nextCap
  }

  markGpuDirty(index: number): void {
    this.dirtyGpuIndices.add(index)
  }

  addNode(init: NodeInit, rebuildIndex = false): number {
    const idx = this.nodeCount
    this.ensureNodeCapacity(idx + 1)

    const kind = init.kind ?? 'card'
    this.x[idx] = init.x
    this.y[idx] = init.y
    this.w[idx] = init.w
    this.h[idx] = init.h
    this.radius[idx] = init.radius ?? (kind === 'frame' ? 18 : kind === 'note' ? 12 : 14)
    this.kind[idx] = NODE_KIND_TO_CODE[kind]
    this.accent[idx] = init.accent ?? 1
    this.flags[idx] = 0
    this.mediaSeed[idx] = init.mediaSeed ?? (idx * 2654435761) & 0xffff
    this.contentVersion[idx] = 1

    this.titles[idx] = init.title
    this.subtitles[idx] = init.subtitle ?? ''
    this.bodies[idx] = init.body ?? ''
    if (init.imageBitmap) {
      this.images.set(idx, init.imageBitmap)
    }
    if (init.imageUrl) {
      this.imageUrls.set(idx, init.imageUrl)
    }
    if (init.shader) {
      this.shaders.set(idx, { ...init.shader })
    }
    this.nodeCount = idx + 1
    this.geometryVersion++
    this.gpuFullSyncVersion++

    if (rebuildIndex) {
      this.rebuildSpatialIndex()
    }
    return idx
  }

  addEdge(init: EdgeInit): number {
    if (init.from === init.to) return -1
    if (init.from < 0 || init.to < 0 || init.from >= this.nodeCount || init.to >= this.nodeCount) {
      return -1
    }
    // Single-input shader nodes automatically replace their previous incoming edge
    if (this.shaders.has(init.to)) {
      this.disconnectIncomingEdge(init.to)
    }
    const idx = this.edgeCount
    this.ensureEdgeCapacity(idx + 1)
    this.edgeFrom[idx] = init.from
    this.edgeTo[idx] = init.to
    this.edgeAccent[idx] = init.accent ?? this.accent[init.from] ?? 1
    this.edgeAnimated[idx] = init.animated === false ? 0 : 1
    this.edgeCount = idx + 1
    this.geometryVersion++
    return idx
  }

  disconnectIncomingEdge(targetNode: number): boolean {
    let write = 0
    let removed = false
    for (let e = 0; e < this.edgeCount; e++) {
      if (this.edgeTo[e] === targetNode) {
        removed = true
        continue
      }
      if (write !== e) {
        this.edgeFrom[write] = this.edgeFrom[e]!
        this.edgeTo[write] = this.edgeTo[e]!
        this.edgeAccent[write] = this.edgeAccent[e]!
        this.edgeAnimated[write] = this.edgeAnimated[e]!
      }
      write++
    }
    if (removed) {
      this.edgeCount = write
      this.geometryVersion++
    }
    return removed
  }

  getIncomingEdgeSource(targetNode: number): number | null {
    for (let e = this.edgeCount - 1; e >= 0; e--) {
      if (this.edgeTo[e] === targetNode) {
        return this.edgeFrom[e]!
      }
    }
    return null
  }

  updateNodeShader(index: number, patch: Partial<ShaderNodeConfig>): void {
    const prev = this.shaders.get(index)
    if (!prev) return
    this.shaders.set(index, { ...prev, ...patch })
    this.geometryVersion++
  }

  addStroke(points: number[], accent: AccentId): InkStroke | null {
    if (points.length < 6) return null
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (let i = 0; i < points.length; i += 3) {
      const px = points[i]!
      const py = points[i + 1]!
      const r = points[i + 2]!
      if (px - r < minX) minX = px - r
      if (py - r < minY) minY = py - r
      if (px + r > maxX) maxX = px + r
      if (py + r > maxY) maxY = py + r
    }
    const stroke: InkStroke = {
      id: this.nextStrokeId++,
      points,
      accent,
      bounds: { minX, minY, maxX, maxY },
    }
    this.strokes.push(stroke)
    this.pushHistory({ type: 'stroke-add', stroke })
    this.geometryVersion++
    return stroke
  }

  clearStrokes(): number {
    const count = this.strokes.length
    if (count === 0) return 0
    this.strokes = []
    this.geometryVersion++
    return count
  }

  rebuildSpatialIndex(): void {
    this.index.build(this.nodeCount, this.x, this.y, this.w, this.h)
    this.recomputeBounds()
  }

  recomputeBounds(): void {
    if (this.nodeCount === 0) {
      this.bounds = { minX: -500, minY: -350, maxX: 500, maxY: 350 }
      return
    }
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (let i = 0; i < this.nodeCount; i++) {
      const x0 = this.x[i]!
      const y0 = this.y[i]!
      const x1 = x0 + this.w[i]!
      const y1 = y0 + this.h[i]!
      if (x0 < minX) minX = x0
      if (y0 < minY) minY = y0
      if (x1 > maxX) maxX = x1
      if (y1 > maxY) maxY = y1
    }
    this.bounds = { minX, minY, maxX, maxY }
  }

  /**
   * Returns all non-frame children whose centers lie inside the given frame node.
   */
  collectFrameChildren(frameIdx: number): number[] {
    if (this.kind[frameIdx] !== 1) return []
    const fx0 = this.x[frameIdx]!
    const fy0 = this.y[frameIdx]!
    const fx1 = fx0 + this.w[frameIdx]!
    const fy1 = fy0 + this.h[frameIdx]!

    const count = this.index.query(
      { minX: fx0, minY: fy0, maxX: fx1, maxY: fy1 },
      this.x,
      this.y,
      this.w,
      this.h,
      this.visibleScratch,
    )
    const children: number[] = []
    for (let i = 0; i < count; i++) {
      const idx = this.visibleScratch[i]!
      if (idx === frameIdx || this.kind[idx] === 1) continue
      const cx = this.x[idx]! + this.w[idx]! * 0.5
      const cy = this.y[idx]! + this.h[idx]! * 0.5
      if (cx >= fx0 && cx <= fx1 && cy >= fy0 && cy <= fy1) {
        children.push(idx)
      }
    }
    return children
  }

  /**
   * Returns top-most hit node at world coordinates (cards/media/notes beat frames).
   */
  hitTest(wx: number, wy: number): number | null {
    const queryRect: Rect = { minX: wx, minY: wy, maxX: wx, maxY: wy }
    const count = this.index.query(queryRect, this.x, this.y, this.w, this.h, this.visibleScratch)
    if (count === 0) return null

    let bestCard = -1
    let bestFrame = -1
    for (let i = 0; i < count; i++) {
      const idx = this.visibleScratch[i]!
      const x0 = this.x[idx]!
      const y0 = this.y[idx]!
      if (wx < x0 || wx > x0 + this.w[idx]! || wy < y0 || wy > y0 + this.h[idx]!) continue
      if (this.kind[idx] === 1) {
        if (idx > bestFrame) bestFrame = idx
      } else if (idx > bestCard) {
        bestCard = idx
      }
    }
    if (bestCard !== -1) return bestCard
    return bestFrame !== -1 ? bestFrame : null
  }

  clearSelection(): void {
    for (const idx of this.selected) {
      this.flags[idx] = (this.flags[idx] ?? 0) & ~FLAG_SELECTED
      this.dirtyGpuIndices.add(idx)
    }
    this.selected.clear()
  }

  setSelection(indices: Iterable<number>): void {
    this.clearSelection()
    for (const idx of indices) {
      if (idx >= 0 && idx < this.nodeCount) {
        this.selected.add(idx)
        this.flags[idx] = (this.flags[idx] ?? 0) | FLAG_SELECTED
        this.dirtyGpuIndices.add(idx)
      }
    }
  }

  toggleSelect(index: number): void {
    if (index < 0 || index >= this.nodeCount) return
    if (this.selected.has(index)) {
      this.selected.delete(index)
      this.flags[index] = (this.flags[index] ?? 0) & ~FLAG_SELECTED
    } else {
      this.selected.add(index)
      this.flags[index] = (this.flags[index] ?? 0) | FLAG_SELECTED
    }
    this.dirtyGpuIndices.add(index)
  }

  setHovered(index: number | null): boolean {
    if (this.hoveredNode === index) return false
    if (this.hoveredNode !== null && this.hoveredNode < this.nodeCount) {
      this.flags[this.hoveredNode] = (this.flags[this.hoveredNode] ?? 0) & ~FLAG_HOVERED
      this.dirtyGpuIndices.add(this.hoveredNode)
    }
    this.hoveredNode = index
    if (index !== null && index < this.nodeCount) {
      this.flags[index] = (this.flags[index] ?? 0) | FLAG_HOVERED
      this.dirtyGpuIndices.add(index)
    }
    return true
  }

  setEditing(index: number | null): void {
    if (this.editingNode !== null && this.editingNode < this.nodeCount) {
      this.flags[this.editingNode] = (this.flags[this.editingNode] ?? 0) & ~FLAG_EDITING
      this.dirtyGpuIndices.add(this.editingNode)
    }
    this.editingNode = index
    if (index !== null && index < this.nodeCount) {
      this.flags[index] = (this.flags[index] ?? 0) | FLAG_EDITING
      this.dirtyGpuIndices.add(index)
    }
  }

  getSingleSelectedIndex(): number | null {
    if (this.selected.size !== 1) return null
    for (const idx of this.selected) return idx
    return null
  }

  getSelectionBounds(): Rect | null {
    if (this.selected.size === 0) return null
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const idx of this.selected) {
      const x0 = this.x[idx]!
      const y0 = this.y[idx]!
      const x1 = x0 + this.w[idx]!
      const y1 = y0 + this.h[idx]!
      if (x0 < minX) minX = x0
      if (y0 < minY) minY = y0
      if (x1 > maxX) maxX = x1
      if (y1 > maxY) maxY = y1
    }
    return { minX, minY, maxX, maxY }
  }

  getPrimarySelectedSnapshot(): SelectedNodeSnapshot | null {
    if (this.selected.size === 0) return null
    let first = -1
    for (const idx of this.selected) {
      first = idx
      break
    }
    if (first < 0 || first >= this.nodeCount) return null
    return {
      index: first,
      title: this.titles[first] ?? '',
      subtitle: this.subtitles[first] ?? '',
      body: this.bodies[first] ?? '',
      kind: CODE_TO_NODE_KIND[this.kind[first] ?? 0] ?? 'card',
      accent: (this.accent[first] ?? 0) as AccentId,
      x: Math.round(this.x[first]!),
      y: Math.round(this.y[first]!),
      w: Math.round(this.w[first]!),
      h: Math.round(this.h[first]!),
      radius: Math.round(this.radius[first]!),
      hasImage: this.images.has(first),
      shader: this.shaders.get(first) ? { ...this.shaders.get(first)! } : null,
      inputFromNode: this.getIncomingEdgeSource(first),
    }
  }

  commitMove(indices: number[], beforeX: number[], beforeY: number[]): void {
    let moved = false
    const afterX: number[] = []
    const afterY: number[] = []
    for (let i = 0; i < indices.length; i++) {
      const idx = indices[i]!
      const ax = this.x[idx]!
      const ay = this.y[idx]!
      afterX.push(ax)
      afterY.push(ay)
      if (Math.abs(ax - beforeX[i]!) > 0.01 || Math.abs(ay - beforeY[i]!) > 0.01) {
        moved = true
      }
    }
    if (!moved) return
    this.pushHistory({ type: 'move', indices, beforeX, beforeY, afterX, afterY })
    this.rebuildSpatialIndex()
  }

  commitResize(index: number, before: [number, number, number, number]): void {
    const after: [number, number, number, number] = [
      this.x[index]!,
      this.y[index]!,
      this.w[index]!,
      this.h[index]!,
    ]
    if (
      Math.abs(after[0] - before[0]) < 0.25 &&
      Math.abs(after[1] - before[1]) < 0.25 &&
      Math.abs(after[2] - before[2]) < 0.25 &&
      Math.abs(after[3] - before[3]) < 0.25
    ) {
      return
    }
    this.contentVersion[index] = (this.contentVersion[index] ?? 0) + 1
    this.dirtyGpuIndices.add(index)
    this.pushHistory({ type: 'resize', index, before, after })
    this.rebuildSpatialIndex()
  }

  updateNodeText(index: number, title: string, body: string): void {
    if (index < 0 || index >= this.nodeCount) return
    const prevTitle = this.titles[index] ?? ''
    const prevBody = this.bodies[index] ?? ''
    if (prevTitle === title && prevBody === body) return
    this.titles[index] = title
    this.bodies[index] = body
    this.contentVersion[index] = (this.contentVersion[index] ?? 0) + 1
    this.pushHistory({
      type: 'text',
      index,
      beforeTitle: prevTitle,
      beforeBody: prevBody,
      afterTitle: title,
      afterBody: body,
    })
  }

  setSelectedAccent(accent: AccentId): void {
    if (this.selected.size === 0) return
    const indices = Array.from(this.selected)
    const beforeAccent = indices.map((idx) => this.accent[idx] ?? 0)
    for (const idx of indices) {
      this.accent[idx] = accent
      this.contentVersion[idx] = (this.contentVersion[idx] ?? 0) + 1
      this.dirtyGpuIndices.add(idx)
    }
    this.pushHistory({ type: 'accent', indices, beforeAccent, afterAccent: accent })
    this.geometryVersion++
  }

  deleteSelected(): number {
    if (this.selected.size === 0) return 0
    const removed = new Set(this.selected)
    const oldCount = this.nodeCount
    const remap = new Int32Array(oldCount).fill(-1)

    const nextImages = new Map<number, ImageBitmap>()
    const nextUrls = new Map<number, string>()
    const nextShaders = new Map<number, ShaderNodeConfig>()

    let write = 0
    for (let read = 0; read < oldCount; read++) {
      if (removed.has(read)) {
        const bmp = this.images.get(read)
        if (bmp) bmp.close()
        const url = this.imageUrls.get(read)
        if (url?.startsWith('blob:')) URL.revokeObjectURL(url)
        continue
      }
      remap[read] = write
      if (write !== read) {
        this.x[write] = this.x[read]!
        this.y[write] = this.y[read]!
        this.w[write] = this.w[read]!
        this.h[write] = this.h[read]!
        this.radius[write] = this.radius[read]!
        this.kind[write] = this.kind[read]!
        this.accent[write] = this.accent[read]!
        this.mediaSeed[write] = this.mediaSeed[read]!
        this.contentVersion[write] = (this.contentVersion[read] ?? 0) + 1
        this.titles[write] = this.titles[read] ?? ''
        this.subtitles[write] = this.subtitles[read] ?? ''
        this.bodies[write] = this.bodies[read] ?? ''
      }
      const bmp = this.images.get(read)
      if (bmp) nextImages.set(write, bmp)
      const url = this.imageUrls.get(read)
      if (url) nextUrls.set(write, url)
      const sh = this.shaders.get(read)
      if (sh) nextShaders.set(write, sh)
      this.flags[write] = 0
      write++
    }
    this.images = nextImages
    this.imageUrls = nextUrls
    this.shaders = nextShaders
    this.titles.length = write
    this.subtitles.length = write
    this.bodies.length = write
    this.nodeCount = write

    // Compact edges referencing kept nodes
    let edgeWrite = 0
    for (let e = 0; e < this.edgeCount; e++) {
      const nf = remap[this.edgeFrom[e]!] ?? -1
      const nt = remap[this.edgeTo[e]!] ?? -1
      if (nf === -1 || nt === -1) continue
      this.edgeFrom[edgeWrite] = nf
      this.edgeTo[edgeWrite] = nt
      this.edgeAccent[edgeWrite] = this.edgeAccent[e]!
      this.edgeAnimated[edgeWrite] = this.edgeAnimated[e]!
      edgeWrite++
    }
    this.edgeCount = edgeWrite

    this.selected.clear()
    this.hoveredNode = null
    this.editingNode = null
    this.undoStack = []
    this.redoStack = []
    this.dirtyGpuIndices.clear()
    this.geometryVersion++
    this.gpuFullSyncVersion++
    this.rebuildSpatialIndex()
    return removed.size
  }

  undo(): boolean {
    const cmd = this.undoStack.pop()
    if (!cmd) return false
    if (cmd.type === 'move') {
      for (let i = 0; i < cmd.indices.length; i++) {
        const idx = cmd.indices[i]!
        this.x[idx] = cmd.beforeX[i]!
        this.y[idx] = cmd.beforeY[i]!
        this.dirtyGpuIndices.add(idx)
      }
      this.rebuildSpatialIndex()
    } else if (cmd.type === 'resize') {
      this.x[cmd.index] = cmd.before[0]
      this.y[cmd.index] = cmd.before[1]
      this.w[cmd.index] = cmd.before[2]
      this.h[cmd.index] = cmd.before[3]
      this.contentVersion[cmd.index] = (this.contentVersion[cmd.index] ?? 0) + 1
      this.dirtyGpuIndices.add(cmd.index)
      this.rebuildSpatialIndex()
    } else if (cmd.type === 'text') {
      this.titles[cmd.index] = cmd.beforeTitle
      this.bodies[cmd.index] = cmd.beforeBody
      this.contentVersion[cmd.index] = (this.contentVersion[cmd.index] ?? 0) + 1
    } else if (cmd.type === 'accent') {
      for (let i = 0; i < cmd.indices.length; i++) {
        const idx = cmd.indices[i]!
        this.accent[idx] = cmd.beforeAccent[i]!
        this.contentVersion[idx] = (this.contentVersion[idx] ?? 0) + 1
        this.dirtyGpuIndices.add(idx)
      }
    } else if (cmd.type === 'stroke-add') {
      const i = this.strokes.findIndex((s) => s.id === cmd.stroke.id)
      if (i !== -1) this.strokes.splice(i, 1)
    }
    this.redoStack.push(cmd)
    this.geometryVersion++
    return true
  }

  redo(): boolean {
    const cmd = this.redoStack.pop()
    if (!cmd) return false
    if (cmd.type === 'move') {
      for (let i = 0; i < cmd.indices.length; i++) {
        const idx = cmd.indices[i]!
        this.x[idx] = cmd.afterX[i]!
        this.y[idx] = cmd.afterY[i]!
        this.dirtyGpuIndices.add(idx)
      }
      this.rebuildSpatialIndex()
    } else if (cmd.type === 'resize') {
      this.x[cmd.index] = cmd.after[0]
      this.y[cmd.index] = cmd.after[1]
      this.w[cmd.index] = cmd.after[2]
      this.h[cmd.index] = cmd.after[3]
      this.contentVersion[cmd.index] = (this.contentVersion[cmd.index] ?? 0) + 1
      this.dirtyGpuIndices.add(cmd.index)
      this.rebuildSpatialIndex()
    } else if (cmd.type === 'text') {
      this.titles[cmd.index] = cmd.afterTitle
      this.bodies[cmd.index] = cmd.afterBody
      this.contentVersion[cmd.index] = (this.contentVersion[cmd.index] ?? 0) + 1
    } else if (cmd.type === 'accent') {
      for (let i = 0; i < cmd.indices.length; i++) {
        const idx = cmd.indices[i]!
        this.accent[idx] = cmd.afterAccent
        this.contentVersion[idx] = (this.contentVersion[idx] ?? 0) + 1
        this.dirtyGpuIndices.add(idx)
      }
    } else if (cmd.type === 'stroke-add') {
      this.strokes.push(cmd.stroke)
    }
    this.undoStack.push(cmd)
    this.geometryVersion++
    return true
  }

  private pushHistory(cmd: HistoryCommand): void {
    this.undoStack.push(cmd)
    if (this.undoStack.length > MAX_HISTORY) {
      this.undoStack.shift()
    }
    this.redoStack = []
  }
}

function nextPow2(n: number): number {
  let p = 1
  while (p < n) p <<= 1
  return p
}

function growFloat32(arr: Float32Array, nextCap: number): Float32Array<ArrayBuffer> {
  const next = new Float32Array(nextCap)
  next.set(arr)
  return next
}

function growInt32(arr: Int32Array, nextCap: number): Int32Array<ArrayBuffer> {
  const next = new Int32Array(nextCap)
  next.set(arr)
  return next
}

function growUint8(arr: Uint8Array, nextCap: number): Uint8Array<ArrayBuffer> {
  const next = new Uint8Array(nextCap)
  next.set(arr)
  return next
}

function growUint16(arr: Uint16Array, nextCap: number): Uint16Array<ArrayBuffer> {
  const next = new Uint16Array(nextCap)
  next.set(arr)
  return next
}

function growUint32(arr: Uint32Array, nextCap: number): Uint32Array<ArrayBuffer> {
  const next = new Uint32Array(nextCap)
  next.set(arr)
  return next
}
