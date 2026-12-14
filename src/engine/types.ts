export type RendererBackend = 'webgpu' | 'canvas2d' | 'dom'

export type CanvasTheme = 'dark' | 'light'

export type CanvasTool = 'select' | 'pan' | 'card' | 'connect' | 'draw'

export type PresetId = 'shader-lab' | 'studio' | 'workflow-10k' | 'stress-100k'

export type ShaderNodeKind =
  | 'live-plasma'
  | 'image-source'
  | 'ink-wash'
  | 'halftone'
  | 'chromatic-film'
  | 'bayer-dither'
  | 'liquid-glass'
  | 'output'

export interface ShaderNodeConfig {
  kind: ShaderNodeKind
  /** Primary effect intensity (0..1) */
  intensity: number
  /** Frequency / dot size / wave scale (0..1) */
  scale: number
  /** Secondary tonal parameter: contrast / dispersion / paper grain (0..1) */
  tone: number
}

export type NodeKind = 'card' | 'frame' | 'media' | 'note'

export type AccentId = 0 | 1 | 2 | 3 | 4

export type LodLevel = 'detail' | 'compact' | 'proxy'

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'

export interface Point {
  x: number
  y: number
}

export interface Rect {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export interface SnapGuide {
  orientation: 'v' | 'h'
  coord: number
  from: number
  to: number
}

export interface MarqueeRect {
  startX: number
  startY: number
  currentX: number
  currentY: number
}

export interface PendingConnection {
  fromNode: number
  toWorldX: number
  toWorldY: number
  hoverTargetNode: number | null
}

export interface InkStroke {
  id: number
  /** Packed triples: [x0, y0, radius0, x1, y1, radius1, ...] in world units */
  points: number[]
  accent: AccentId
  bounds: Rect
}

export interface BenchmarkBackendResult {
  backend: RendererBackend
  avgFps: number
  low1PctFps: number
  avgFrameMs: number
  avgCpuMs: number
  avgGpuMs: number | null
  avgDrawCalls: number
  frames: number
  domCappedAt: number | null
}

export interface BenchmarkState {
  status: 'idle' | 'running' | 'done'
  preset: PresetId
  activeBackend: RendererBackend | null
  progress: number // 0..1 overall
  stageIndex: number
  stageCount: number
  results: BenchmarkBackendResult[]
}

export interface EditingNodeSnapshot {
  index: number
  title: string
  subtitle: string
  body: string
  kind: NodeKind
  accent: AccentId
  screenX: number
  screenY: number
  screenW: number
  screenH: number
  zoom: number
}

export interface SelectedNodeSnapshot {
  index: number
  title: string
  subtitle: string
  body: string
  kind: NodeKind
  accent: AccentId
  x: number
  y: number
  w: number
  h: number
  radius: number
  hasImage: boolean
  shader: ShaderNodeConfig | null
  inputFromNode: number | null
}

export interface EngineTelemetry {
  backend: RendererBackend
  requestedBackend: RendererBackend
  webgpuSupported: boolean
  webgpuStatus: string
  gpuCullingActive: boolean
  fps: number
  frameTimeMs: number
  cpuTimeMs: number
  gpuTimeMs: number | null
  totalNodes: number
  visibleNodes: number
  culledNodes: number
  totalEdges: number
  visibleEdges: number
  totalStrokes: number
  drawCalls: number
  zoom: number
  cameraX: number
  cameraY: number
  selectedCount: number
  lodLevel: LodLevel
  rtreeVisited: number
  rtreeDepth: number
  domCappedAt: number | null
  frameHistory: readonly number[]
}

export interface EngineUiSnapshot {
  tool: CanvasTool
  preset: PresetId
  theme: CanvasTheme
  backend: RendererBackend
  requestedBackend: RendererBackend
  gpuCulling: boolean
  xray: boolean
  showMinimap: boolean
  showGrid: boolean
  animateEdges: boolean
  inkAccent: AccentId
  selectedCount: number
  primarySelected: SelectedNodeSnapshot | null
  editingNode: EditingNodeSnapshot | null
  benchmark: BenchmarkState
  telemetry: EngineTelemetry
  canUndo: boolean
  canRedo: boolean
}

export const NODE_KIND_TO_CODE: Record<NodeKind, number> = {
  card: 0,
  frame: 1,
  media: 2,
  note: 3,
}

export const CODE_TO_NODE_KIND: readonly NodeKind[] = ['card', 'frame', 'media', 'note']

export const FLAG_SELECTED = 1 << 0
export const FLAG_HOVERED = 1 << 1
export const FLAG_EDITING = 1 << 2
