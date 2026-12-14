import { describe, expect, it } from '@rstest/core'

import { BenchmarkRunner, formatBenchmarkMarkdown } from './benchmark'
import { Camera2D } from './camera'
import { computeSmartGuides } from './guides'
import { loadPresetIntoScene } from './presets'
import { SpatialIndex } from './rtree'
import { SceneStore } from './scene'
import { resolveShaderDag } from './shaderGraph'

describe('Camera2D', () => {
  it('round-trips screen and world coordinates accurately', () => {
    const cam = new Camera2D()
    cam.setViewport(1200, 800)
    cam.setImmediate(150, -80, 2.5)

    const world = cam.screenToWorld(920, 260)
    const screen = cam.worldToScreen(world.x, world.y)
    expect(screen.x).toBeCloseTo(920, 4)
    expect(screen.y).toBeCloseTo(260, 4)
  })

  it('keeps the world point under cursor fixed during anchor zoom', () => {
    const cam = new Camera2D()
    cam.setViewport(1440, 900)
    cam.setImmediate(40, -120, 1)

    const cursorX = 1024
    const cursorY = 310
    const before = cam.screenToWorld(cursorX, cursorY)

    cam.zoomAtScreen(cursorX, cursorY, 2.4, false)
    const after = cam.screenToWorld(cursorX, cursorY)

    expect(after.x).toBeCloseTo(before.x, 4)
    expect(after.y).toBeCloseTo(before.y, 4)
  })
})

describe('SpatialIndex (STR R-Tree)', () => {
  it('indexes 10,000 rectangles and queries exact viewport subsets', () => {
    const n = 10_000
    const xs = new Float32Array(n)
    const ys = new Float32Array(n)
    const ws = new Float32Array(n)
    const hs = new Float32Array(n)

    for (let i = 0; i < n; i++) {
      xs[i] = (i % 100) * 200
      ys[i] = Math.floor(i / 100) * 150
      ws[i] = 160
      hs[i] = 100
    }

    const index = new SpatialIndex()
    index.build(n, xs, ys, ws, hs)
    expect(index.depth).toBeGreaterThanOrEqual(3)

    const out = new Int32Array(n)
    const hitCount = index.query({ minX: 0, minY: 0, maxX: 500, maxY: 350 }, xs, ys, ws, hs, out)

    // Columns 0,1,2 (x=0,200,400) x Rows 0,1,2 (y=0,150,300) = 9 items
    expect(hitCount).toBe(9)
    const boxes = index.collectDebugBoxes({ minX: 0, minY: 0, maxX: 500, maxY: 350 })
    expect(boxes.length).toBeGreaterThan(0)
  })

  it('keeps moved items queryable via O(depth) expandForItem', () => {
    const xs = new Float32Array([0, 500])
    const ys = new Float32Array([0, 500])
    const ws = new Float32Array([100, 100])
    const hs = new Float32Array([100, 100])

    const index = new SpatialIndex()
    index.build(2, xs, ys, ws, hs)

    xs[0] = 2400
    ys[0] = -1800
    index.expandForItem(0, xs[0], ys[0], ws[0]!, hs[0]!)

    const out = new Int32Array(2)
    const found = index.query(
      { minX: 2350, minY: -1850, maxX: 2550, maxY: -1650 },
      xs,
      ys,
      ws,
      hs,
      out,
    )
    expect(found).toBe(1)
    expect(out[0]).toBe(0)
  })
})

describe('SceneStore, Presets, and Smart Guides', () => {
  it('prefers foreground cards over enclosing frames in hitTest', () => {
    const scene = new SceneStore()
    scene.reset(8, 8)
    const frame = scene.addNode({ x: 0, y: 0, w: 500, h: 400, kind: 'frame', title: 'Frame' })
    const card = scene.addNode({ x: 40, y: 40, w: 200, h: 120, kind: 'card', title: 'Card' }, true)

    expect(scene.hitTest(100, 100)).toBe(card)
    expect(scene.hitTest(450, 350)).toBe(frame)
    expect(scene.hitTest(-50, -50)).toBeNull()
  })

  it('supports undo/redo for moves and text updates, and compacts edges on delete', () => {
    const scene = new SceneStore()
    scene.reset(8, 8)
    const a = scene.addNode({ x: 0, y: 0, w: 100, h: 100, title: 'A' })
    const b = scene.addNode({ x: 200, y: 0, w: 100, h: 100, title: 'B' })
    const c = scene.addNode({ x: 400, y: 0, w: 100, h: 100, title: 'C' }, true)
    scene.addEdge({ from: a, to: b })
    scene.addEdge({ from: b, to: c })

    scene.x[a] = 50
    scene.y[a] = 30
    scene.commitMove([a], [0], [0])
    expect(scene.canUndo).toBe(true)

    scene.undo()
    expect(scene.x[a]).toBe(0)
    expect(scene.y[a]).toBe(0)

    scene.redo()
    expect(scene.x[a]).toBe(50)

    scene.updateNodeText(b, 'Renamed B', 'Updated body')
    expect(scene.titles[b]).toBe('Renamed B')
    scene.undo()
    expect(scene.titles[b]).toBe('B')

    scene.setSelection([a])
    expect(scene.deleteSelected()).toBe(1)
    expect(scene.nodeCount).toBe(2)
    // Edge b->c must survive and remap to 0->1
    expect(scene.edgeCount).toBe(1)
    expect(scene.edgeFrom[0]).toBe(0)
    expect(scene.edgeTo[0]).toBe(1)
  })

  it('computes magnetic smart guide alignment within threshold', () => {
    const xs = new Float32Array([100, 104])
    const ys = new Float32Array([0, 200])
    const ws = new Float32Array([200, 200])
    const hs = new Float32Array([100, 100])

    const snap = computeSmartGuides(
      { minX: 104, minY: 200, maxX: 304, maxY: 300 },
      [0, 1],
      new Set([1]),
      xs,
      ys,
      ws,
      hs,
      8,
    )
    expect(snap.dx).toBe(-4)
    expect(snap.guides.some((g) => g.orientation === 'v' && g.coord === 100)).toBe(true)
  })

  it('generates studio, 10k workflow, and 100k stress presets cleanly', () => {
    const scene = new SceneStore()
    loadPresetIntoScene(scene, 'studio')
    expect(scene.nodeCount).toBeGreaterThan(10)
    expect(scene.edgeCount).toBeGreaterThan(10)

    loadPresetIntoScene(scene, 'workflow-10k')
    expect(scene.nodeCount).toBe(10_000)

    loadPresetIntoScene(scene, 'stress-100k')
    expect(scene.nodeCount).toBe(100_000)
    const visible = scene.index.query(
      { minX: -1200, minY: -800, maxX: 1200, maxY: 800 },
      scene.x,
      scene.y,
      scene.w,
      scene.h,
      scene.visibleScratch,
    )
    expect(visible).toBeGreaterThan(0)
    expect(visible).toBeLessThan(1500)
  })

  it('collects enclosed frame children, records resize undo/redo, and manages ink strokes', () => {
    const scene = new SceneStore()
    scene.reset(16, 8)
    const frame = scene.addNode({ x: 0, y: 0, w: 500, h: 400, kind: 'frame', title: 'Group' })
    const inside = scene.addNode({ x: 40, y: 60, w: 180, h: 100, kind: 'card', title: 'Inside' })
    scene.addNode({ x: 700, y: 60, w: 180, h: 100, kind: 'card', title: 'Outside' }, true)

    expect(scene.collectFrameChildren(frame)).toEqual([inside])

    const before: [number, number, number, number] = [40, 60, 180, 100]
    scene.w[inside] = 280
    scene.h[inside] = 160
    scene.commitResize(inside, before)
    expect(scene.w[inside]).toBe(280)
    scene.undo()
    expect(scene.w[inside]).toBe(180)
    scene.redo()
    expect(scene.w[inside]).toBe(280)

    const stroke = scene.addStroke([0, 0, 2, 10, 15, 2.5, 25, 20, 2], 3)
    expect(stroke).not.toBeNull()
    expect(scene.strokes.length).toBe(1)
    scene.undo()
    expect(scene.strokes.length).toBe(0)
    scene.redo()
    expect(scene.strokes.length).toBe(1)
  })
})

describe('BenchmarkRunner', () => {
  it('advances across WebGPU -> Canvas 2D -> DOM and formats Markdown results', () => {
    const runner = new BenchmarkRunner()
    const first = runner.start('stress-100k', true, 0)
    expect(first).toBe('webgpu')
    expect(runner.isRunning).toBe(true)

    // Simulate frames across stage 1 (webgpu)
    for (let t = 300; t <= 2200; t += 16) {
      runner.recordFrame(t, 8.3, 0.3, 1.2, 4, null)
    }
    const trans1 = runner.recordFrame(2500, 8.3, 0.3, 1.2, 4, null)
    expect(trans1.switchedTo).toBe('canvas2d')

    // Stage 2 (canvas2d)
    for (let t = 2800; t <= 4700; t += 40) {
      runner.recordFrame(t, 40, 32, null, 1800, null)
    }
    const trans2 = runner.recordFrame(5000, 40, 32, null, 1800, null)
    expect(trans2.switchedTo).toBe('dom')

    // Stage 3 (dom)
    for (let t = 5300; t <= 7200; t += 70) {
      runner.recordFrame(t, 70, 58, null, 2000, 2000)
    }
    const trans3 = runner.recordFrame(7500, 70, 58, null, 2000, 2000)
    expect(trans3.finished).toBe(true)

    const snap = runner.getSnapshot(7500)
    expect(snap.status).toBe('done')
    expect(snap.results.length).toBe(3)
    expect(snap.results[0]!.avgFps).toBeGreaterThan(snap.results[1]!.avgFps)
    const md = formatBenchmarkMarkdown(snap)
    expect(md).toContain('**WebGPU**')
    expect(md).toContain('Canvas 2D')
    expect(md).toContain('DOM')
  })
})

describe('Shader DAG Solver', () => {
  it('topologically orders chained GPU shader passes and safely breaks cycles', () => {
    const scene = new SceneStore()
    loadPresetIntoScene(scene, 'shader-lab')
    const { order, upstreamMap } = resolveShaderDag(scene)

    expect(order.length).toBeGreaterThanOrEqual(8)
    // Every upstream node must appear before its downstream consumer in topological order
    for (const [nodeIdx, upIdx] of upstreamMap) {
      expect(order.indexOf(upIdx)).toBeLessThan(order.indexOf(nodeIdx))
    }

    // Adding a second edge to a single-input shader node replaces its previous incoming edge
    const firstConsumer = Array.from(upstreamMap.keys())[0]!
    const prevUp = upstreamMap.get(firstConsumer)!
    const altSource = order.find((id) => id !== firstConsumer && id !== prevUp)!
    scene.addEdge({ from: altSource, to: firstConsumer })
    expect(scene.getIncomingEdgeSource(firstConsumer)).toBe(altSource)
  })
})
