import type { SceneStore } from './scene'
import type { AccentId, NodeKind, PresetId } from './types'

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function loadPresetIntoScene(scene: SceneStore, preset: PresetId): void {
  if (preset === 'shader-lab') {
    buildShaderLabPreset(scene)
  } else if (preset === 'studio') {
    buildStudioPreset(scene)
  } else if (preset === 'workflow-10k') {
    buildClusterWorkflowPreset(scene, 10_000, 12_000)
  } else {
    buildStressPreset(scene, 100_000, 16_000)
  }
  scene.rebuildSpatialIndex()
}

function buildShaderLabPreset(scene: SceneStore): void {
  scene.reset(32, 32)

  // Three clean stage frames — zero overlapping wires, pure left-to-right DAG
  scene.addNode({
    x: -740,
    y: -390,
    w: 344,
    h: 920,
    kind: 'frame',
    accent: 1,
    title: '01 · LIVE SOURCES',
    subtitle: 'Drop / ⌘V photo onto source card',
    radius: 20,
  })

  scene.addNode({
    x: -310,
    y: -390,
    w: 344,
    h: 920,
    kind: 'frame',
    accent: 3,
    title: '02 · PRIMARY WGSL PASS',
    subtitle: 'Render-to-Texture in VRAM',
    radius: 20,
  })

  scene.addNode({
    x: 120,
    y: -390,
    w: 364,
    h: 920,
    kind: 'frame',
    accent: 2,
    title: '03 · CHAINED OUTPUTS',
    subtitle: 'Multi-pass · Export PNG',
    radius: 20,
  })

  // Column 1: Sources (centered nicely against their fan-out targets)
  const srcPhoto = scene.addNode({
    x: -710,
    y: -170,
    w: 284,
    h: 256,
    kind: 'media',
    accent: 2,
    title: 'Sunset Ridge Sample',
    subtitle: 'Drop / ⌘V any photo here to hot-swap',
    mediaSeed: 1,
    shader: { kind: 'image-source', intensity: 1, scale: 0.5, tone: 0.5 },
  })

  const srcLive = scene.addNode({
    x: -710,
    y: 220,
    w: 284,
    h: 256,
    kind: 'media',
    accent: 3,
    title: 'Live Spectral Field',
    subtitle: '120fps WGSL procedural source',
    mediaSeed: 2,
    shader: { kind: 'live-plasma', intensity: 0.72, scale: 0.52, tone: 0.55 },
  })

  // Column 2: Primary GPU Shader Passes
  const fInk = scene.addNode({
    x: -280,
    y: -305,
    w: 284,
    h: 256,
    kind: 'media',
    accent: 1,
    title: 'Ink Wash · 宣纸水墨',
    subtitle: 'Sobel ink + rice paper diffusion',
    shader: { kind: 'ink-wash', intensity: 0.84, scale: 0.56, tone: 0.52 },
  })

  const fHalftone = scene.addNode({
    x: -280,
    y: -15,
    w: 284,
    h: 256,
    kind: 'media',
    accent: 4,
    title: 'Halftone · 半调印刷',
    subtitle: '31° screen dots · warm paper',
    shader: { kind: 'halftone', intensity: 0.9, scale: 0.48, tone: 0.54 },
  })

  const fGlass = scene.addNode({
    x: -280,
    y: 265,
    w: 284,
    h: 256,
    kind: 'media',
    accent: 3,
    title: 'Liquid Glass · 液态折射',
    subtitle: 'Refractive ripple optics',
    shader: { kind: 'liquid-glass', intensity: 0.78, scale: 0.54, tone: 0.62 },
  })

  // Column 3: Chained Multi-Pass Outputs
  const outFilm = scene.addNode({
    x: 156,
    y: -305,
    w: 294,
    h: 256,
    kind: 'media',
    accent: 2,
    title: 'Chromatic Film · 胶片链',
    subtitle: 'Ink Wash → Prism RGB + 35mm grain',
    shader: { kind: 'chromatic-film', intensity: 0.76, scale: 0.52, tone: 0.58 },
  })

  const outDither = scene.addNode({
    x: 156,
    y: -15,
    w: 294,
    h: 256,
    kind: 'media',
    accent: 0,
    title: 'Bayer Dither · 像素抖动',
    subtitle: 'Halftone / Glass → 4×4 matrix',
    shader: { kind: 'bayer-dither', intensity: 0.92, scale: 0.44, tone: 0.5 },
  })

  const outFinal = scene.addNode({
    x: 156,
    y: 265,
    w: 294,
    h: 256,
    kind: 'media',
    accent: 1,
    title: 'Final Output · 导出成品',
    subtitle: 'Drag output port to rewire · Export PNG',
    shader: { kind: 'output', intensity: 1, scale: 0.5, tone: 0.5 },
  })

  // Clean zero-crossing DAG edges
  scene.addEdge({ from: srcPhoto, to: fInk, accent: 2, animated: true })
  scene.addEdge({ from: srcPhoto, to: fHalftone, accent: 4, animated: true })
  scene.addEdge({ from: srcLive, to: fGlass, accent: 3, animated: true })
  scene.addEdge({ from: fInk, to: outFilm, accent: 1, animated: true })
  scene.addEdge({ from: fGlass, to: outDither, accent: 3, animated: true })
  scene.addEdge({ from: fGlass, to: outFinal, accent: 1, animated: true })
}

function buildStudioPreset(scene: SceneStore): void {
  scene.reset(64, 64)

  // Three clean architectural frames
  scene.addNode({
    x: -760,
    y: -360,
    w: 410,
    h: 720,
    kind: 'frame',
    accent: 1,
    title: '01 · INPUT & SCENE GRAPH',
    subtitle: 'Structure-of-Arrays · Zero GC',
    radius: 22,
  })

  scene.addNode({
    x: -280,
    y: -360,
    w: 610,
    h: 720,
    kind: 'frame',
    accent: 3,
    title: '02 · WEBGPU RENDER PIPELINE',
    subtitle: 'WGSL Instanced SDF + Analytic Shadows',
    radius: 22,
  })

  scene.addNode({
    x: 400,
    y: -360,
    w: 410,
    h: 720,
    kind: 'frame',
    accent: 2,
    title: '03 · HYBRID VIEWPORT',
    subtitle: '120fps GPU + 1% Focused DOM',
    radius: 22,
  })

  // Column 1: Inputs & Multimodal Prompts
  const nSoa = scene.addNode({
    x: -720,
    y: -275,
    w: 330,
    h: 156,
    kind: 'card',
    accent: 1,
    title: 'Flat TypedArray Store',
    subtitle: 'Float32Array · SoA layout',
    body: 'x[], y[], w[], h[], radius[], flags[] packed contiguously. Dragging 10k nodes allocates 0 objects.',
  })

  const nRtree = scene.addNode({
    x: -720,
    y: -85,
    w: 330,
    h: 156,
    kind: 'card',
    accent: 1,
    title: 'STR-Packed R-Tree',
    subtitle: 'O(log N) viewport culling',
    body: 'Bulk-loads 100k rects in ~15ms. Press X to inspect live bounding boxes & culling ratio.',
  })

  const nMediaPrompt = scene.addNode({
    x: -720,
    y: 105,
    w: 330,
    h: 215,
    kind: 'media',
    accent: 4,
    title: 'Generative Canvas Frame',
    subtitle: 'Texture Atlas · 120fps Pan',
    body: 'Procedural shader preview tile rasterized into a dynamic GPU texture atlas with LOD.',
    mediaSeed: 42,
  })

  // Column 2: WebGPU Pipelines
  const nGrid = scene.addNode({
    x: -235,
    y: -275,
    w: 250,
    h: 146,
    kind: 'card',
    accent: 3,
    title: 'Adaptive Dot Grid',
    subtitle: 'Full-screen WGSL pass',
    body: 'Multi-octave dot spacing crossfades cleanly across 0.02× – 16× zoom.',
  })

  const nSdf = scene.addNode({
    x: 45,
    y: -275,
    w: 250,
    h: 146,
    kind: 'card',
    accent: 3,
    title: 'Instanced SDF Cards',
    subtitle: '1 draw call · ∞ sharp',
    body: 'Exact rounded-box SDF with sub-pixel anti-aliasing and crisp hairline strokes.',
  })

  const nShadow = scene.addNode({
    x: -235,
    y: -95,
    w: 250,
    h: 154,
    kind: 'card',
    accent: 3,
    title: 'Analytic Soft Shadow',
    subtitle: 'erf() approximation · no blur pass',
    body: 'Single-pass Gaussian box shadow evaluated directly inside the fragment shader.',
  })

  const nBezier = scene.addNode({
    x: 45,
    y: -95,
    w: 250,
    h: 154,
    kind: 'card',
    accent: 1,
    title: 'GPU Cubic Beziers',
    subtitle: 'Flowing signal pulses',
    body: 'Instanced oriented ribbon segments evaluated analytically with animated flow.',
  })

  const nAtlas = scene.addNode({
    x: -235,
    y: 95,
    w: 250,
    h: 162,
    kind: 'card',
    accent: 2,
    title: 'Dynamic Label Atlas',
    subtitle: 'CJK + Latin + Emoji · LOD',
    body: 'On-demand DPR-aware text atlas with automatic skeleton proxy below 0.35× zoom.',
  })

  const nShaderArt = scene.addNode({
    x: 45,
    y: 95,
    w: 250,
    h: 225,
    kind: 'media',
    accent: 3,
    title: 'Spectral Field Sample',
    subtitle: 'High-contrast preview',
    body: 'Switch Light / Dark theme to test Paper vs Studio rendering.',
    mediaSeed: 137,
  })

  // Column 3: Hybrid Output & Interactive Notes
  const nHybrid = scene.addNode({
    x: 440,
    y: -275,
    w: 330,
    h: 166,
    kind: 'card',
    accent: 2,
    title: '双击任意卡片 · Hybrid DOM 编辑',
    subtitle: 'IME-safe Enter · Zero canvas blur',
    body: '99% stays on GPU. Double-click any card to mount a single focused DOM editor synced to camera transform.',
  })

  const nBench = scene.addNode({
    x: 440,
    y: -75,
    w: 330,
    h: 166,
    kind: 'card',
    accent: 4,
    title: 'Backend Showdown',
    subtitle: 'WebGPU vs Canvas2D vs DOM',
    body: 'Use the top bar to switch to 10k or 100k nodes, then toggle Canvas2D or DOM to feel the frame-time gap.',
  })

  const nNote = scene.addNode({
    x: 440,
    y: 125,
    w: 330,
    h: 195,
    kind: 'note',
    accent: 2,
    title: '快捷操作 · Quick Controls',
    subtitle: 'Figma-grade ergonomics',
    body: '• 滚轮 / 触控板平移，⌘/Ctrl + 滚轮缩放\n• 空格拖拽平移，框选支持 Smart Guides 吸附\n• 按 C 拖线连接，按 X 开启 R-Tree 透视模式',
  })

  // Bonus satellite notes outside frames for natural infinite-canvas exploration
  const nSatA = scene.addNode({
    x: -720,
    y: 420,
    w: 310,
    h: 132,
    kind: 'note',
    accent: 1,
    title: 'Drag me to test Smart Guides',
    subtitle: 'Magnetic edge & center alignment',
    body: 'Move any card near its neighbors to see sub-pixel snap guides lock into place.',
  })

  const nSatB = scene.addNode({
    x: -320,
    y: 420,
    w: 340,
    h: 132,
    kind: 'card',
    accent: 0,
    title: 'Zero-Dependency Engine Core',
    subtitle: 'src/engine/** · Oxlint enforced',
    body: 'Strictly isolated from React. React only renders thin chrome + 1 focused editor.',
  })

  const nSatC = scene.addNode({
    x: 110,
    y: 420,
    w: 340,
    h: 132,
    kind: 'media',
    accent: 1,
    title: 'Try 100,000 Cards →',
    subtitle: 'Top preset switcher · Stress 100k',
    body: 'Watch the R-Tree cull 99.4% of off-screen geometry in < 0.2ms.',
    mediaSeed: 901,
  })

  // Connect the architecture with flowing cubic Beziers
  const edges: [number, number, AccentId][] = [
    [nSoa, nGrid, 1],
    [nSoa, nSdf, 1],
    [nRtree, nSdf, 1],
    [nRtree, nShadow, 3],
    [nRtree, nBezier, 1],
    [nMediaPrompt, nAtlas, 4],
    [nMediaPrompt, nShaderArt, 4],
    [nGrid, nSdf, 3],
    [nSdf, nHybrid, 3],
    [nShadow, nBezier, 3],
    [nBezier, nHybrid, 1],
    [nBezier, nBench, 1],
    [nAtlas, nHybrid, 2],
    [nShaderArt, nBench, 3],
    [nShaderArt, nNote, 2],
    [nSatA, nSatB, 1],
    [nSatB, nSatC, 3],
  ]

  for (const [from, to, accent] of edges) {
    scene.addEdge({ from, to, accent, animated: true })
  }
}

const CLUSTER_TOPICS = [
  'Vision Encoder',
  'Diffusion Sampler',
  'Prompt Router',
  'SDF Compositor',
  'Spatial Index',
  'Memory Cache',
  'Token Streamer',
  'Shader Kernel',
  'Layout Solver',
  'Trace Collector',
]

function buildClusterWorkflowPreset(
  scene: SceneStore,
  totalNodes: number,
  targetEdges: number,
): void {
  scene.reset(totalNodes + 64, targetEdges + 64)
  const rand = mulberry32(20261214)

  const clusters = 50
  const nodesPerCluster = Math.floor(totalNodes / clusters)
  const clusterCols = 10
  const clusterSpacingX = 3200
  const clusterSpacingY = 2500

  const cardW = 216
  const cardH = 112
  const gapX = 270
  const gapY = 160
  const localCols = 10

  for (let c = 0; c < clusters; c++) {
    const cc = c % clusterCols
    const cr = Math.floor(c / clusterCols)
    const originX = (cc - clusterCols * 0.5) * clusterSpacingX
    const originY = (cr - 2.5) * clusterSpacingY
    const clusterAccent = ((c % 4) + 1) as AccentId
    const topic = CLUSTER_TOPICS[c % CLUSTER_TOPICS.length]!

    const baseIndex = scene.nodeCount
    for (let i = 0; i < nodesPerCluster; i++) {
      const col = i % localCols
      const row = Math.floor(i / localCols)
      const jitterX = (rand() - 0.5) * 34
      const jitterY = (rand() - 0.5) * 24
      const kind: NodeKind = i % 19 === 0 ? 'media' : i % 13 === 0 ? 'note' : 'card'
      const accent = rand() < 0.72 ? clusterAccent : (Math.floor(rand() * 5) as AccentId)

      scene.addNode({
        x: originX + col * gapX + jitterX,
        y: originY + row * gapY + jitterY,
        w: cardW,
        h: kind === 'media' ? 132 : cardH,
        kind,
        accent,
        title: `${topic} #${c * nodesPerCluster + i + 1}`,
        subtitle: `Cluster ${c + 1} · Stage ${(col % 5) + 1}`,
        body: `Node ${i + 1} in deterministic WebGPU workflow graph. Double-click to inspect or edit.`,
        mediaSeed: (c * 997 + i * 31) & 0xffff,
      })
    }

    // Intra-cluster DAG edges
    for (let i = 0; i < nodesPerCluster; i++) {
      const col = i % localCols
      const from = baseIndex + i
      if (col < localCols - 1 && scene.edgeCount < targetEdges) {
        scene.addEdge({
          from,
          to: from + 1,
          accent: clusterAccent,
          animated: i % 3 === 0,
        })
      }
      if (
        col < localCols - 1 &&
        i + localCols + 1 < nodesPerCluster &&
        rand() < 0.35 &&
        scene.edgeCount < targetEdges
      ) {
        scene.addEdge({
          from,
          to: from + localCols + 1,
          accent: clusterAccent,
          animated: false,
        })
      }
    }
  }
}

function buildStressPreset(scene: SceneStore, totalNodes: number, targetEdges: number): void {
  scene.reset(totalNodes + 64, targetEdges + 64)
  const rand = mulberry32(998244353)

  // Lay out 100,000 cards in a clean 400 x 250 silicon-grid with subtle sector gaps
  const cols = 400
  const sectorSize = 20
  const cardW = 190
  const cardH = 96
  const stepX = 224
  const stepY = 128
  const sectorGapX = 160
  const sectorGapY = 140

  const totalW = cols * stepX + Math.floor(cols / sectorSize) * sectorGapX
  const rows = Math.ceil(totalNodes / cols)
  const totalH = rows * stepY + Math.floor(rows / sectorSize) * sectorGapY

  for (let i = 0; i < totalNodes; i++) {
    const col = i % cols
    const row = Math.floor(i / cols)
    const sx = Math.floor(col / sectorSize)
    const sy = Math.floor(row / sectorSize)

    const x = col * stepX + sx * sectorGapX - totalW * 0.5
    const y = row * stepY + sy * sectorGapY - totalH * 0.5
    const accent = (((sx + sy) % 4) + 1) as AccentId
    const kind: NodeKind = i % 37 === 0 ? 'media' : i % 29 === 0 ? 'note' : 'card'

    scene.addNode({
      x,
      y,
      w: cardW,
      h: cardH,
      kind,
      accent,
      title: `Cell ${sx}.${sy} · #${i + 1}`,
      subtitle: `R-Tree Leaf · ${cardW}×${cardH}`,
      body: `100k WebGPU stress primitive (${Math.round(x)}, ${Math.round(y)}).`,
      mediaSeed: (i * 131) & 0xffff,
    })
  }

  // Add localized edges inside sectors so zooming in reveals dense wiring without cluttering far zoom
  for (let i = 0; i < totalNodes && scene.edgeCount < targetEdges; i++) {
    const col = i % cols
    if (col % sectorSize === sectorSize - 1) continue
    if (rand() < 0.17 && i + 1 < totalNodes) {
      scene.addEdge({
        from: i,
        to: i + 1,
        accent: (scene.accent[i] ?? 1) as AccentId,
        animated: i % 5 === 0,
      })
    }
  }
}
