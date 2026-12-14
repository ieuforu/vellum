**English** | [简体中文](README.zh-CN.md)

# Vellum

[![CI](https://github.com/ieuforu/vellum/actions/workflows/ci.yml/badge.svg)](https://github.com/ieuforu/vellum/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**Live Demo:** [https://vellum.selena.ink](https://vellum.selena.ink)

> **Zero-dependency WebGPU 2D Infinite Canvas & Live Node Shader Engine** — combining Figma-grade 120fps spatial ergonomics (WGSL compute culling, `drawIndirect`, analytic shadows, 1600% Retina typography, 1% Hybrid DOM editing) with a live Render-to-Texture GPU shader pipeline and an interactive 100k-node WebGPU vs Canvas 2D vs DOM benchmark.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/shader-lab-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/shader-lab-light.png" />
  <img alt="Vellum Shader Lab running on WebGPU" src="./docs/shader-lab-light.png" />
</picture>

## Why Vellum

Modern spatial canvas tools (AI creative boards, workflow editors, design canvases) frequently stall when DOM or Canvas 2D layers accumulate hundreds of cards, images, and Bezier edges. Vellum builds the entire 2D rendering stack directly on **native WebGPU + WGSL** (no Three.js, no PixiJS) with a strict framework-neutral engine boundary (`src/engine/**`, enforced via Oxlint).

### 1. Live GPU Node Shader Lab (`Shader Lab`)

- **Zero-readback Render-to-Texture DAG**: Topologically executes custom WGSL filter passes (`Ink Wash`, `Halftone`, `Chromatic Film`, `Bayer Dither`, `Liquid Glass`, `Output`) completely in VRAM and composites live textures inside canvas cards.
- **Drag-and-Drop / `⌘V` Image Hot-Swap**: Drop any local photo onto the source card (or paste a screenshot) to feed the entire downstream ink/halftone/film chain in real time, then click **Export PNG** to read back the GPU texture.
- **Direct Port Rewiring**: Drag directly from any card's right-side output socket to rewire filters on the fly.

### 2. GPU-Driven 100k-Node Canvas Engine (`10k Graph` / `100k Stress` / `Bench`)

- **WGSL Compute Culling + `drawIndirect`** ([`cull.wgsl`](src/engine/shaders/cull.wgsl)): Keeps all 100,000 cards resident in GPU storage buffers, culls off-screen rects in parallel (`@workgroup_size(64)`), and populates `IndirectDrawArgs` atomically — switchable live against CPU STR-packed R-Tree culling.
- **7 Custom WGSL Shaders**: Adaptive multi-octave dot grid, instanced SDF rounded cards with single-pass `erf()` analytic soft shadows, oriented cubic Bezier ribbons with animated signal pulses, tapered capsule SDF freehand ink, viewport-clipped Retina text atlas, offscreen shader graph passes, and GPU overlays.
- **Live 3-Backend Showdown (`Bench`)**: Runs an identical deterministic camera sweep across **WebGPU**, **Canvas 2D**, and **DOM** on 100,000 nodes, reporting Avg FPS, 1% Low FPS, CPU/GPU ms, Draw Calls, and copyable Markdown.

![100,000 nodes with R-Tree X-Ray overlay on WebGPU](./docs/stress-100k-xray.png)

### 3. Production Canvas Ergonomics (`Studio`)

- **1600% Retina-Sharp Typography**: Dual-mode dynamic GPU texture atlas switches to viewport-clipped 1:1 physical-pixel shelf packing at close zoom so text and dropped photos stay razor-sharp up to `16×`.
- **1% Hybrid DOM Editing**: 99% of the scene stays on GPU; double-click any card to mount a single camera-synced DOM editor with IME-safe `Enter` submission.
- **Spatial Interactions**: 8-way resize handles (`Shift` preserves aspect ratio), dragging a Frame moves enclosed cards together (`Alt` to detach), magnetic Smart Guides, freehand velocity-sensitive GPU ink (`D`), undo/redo, minimap, and Paper Light / Studio Dark themes.

## Architecture

```text
src/
├── engine/                 # 100% framework-neutral TypeScript + WGSL (Oxlint enforced)
│   ├── shaders/            # cull, grid, card, edge, atlas, ink, overlay, shaderNode, preview
│   ├── scene.ts            # Flat TypedArray SoA geometry + undo/redo history
│   ├── rtree.ts            # STR-packed R-Tree + zero-allocation viewport queries
│   ├── atlas.ts            # Dual-mode Retina shelf + bulk LRU dynamic GPU atlas
│   ├── gpuShaderGraph.ts   # Topological Render-to-Texture DAG executor + PNG export
│   ├── webgpuRenderer.ts   # Compute culling + drawIndirect + 7-stage render pass
│   ├── canvas2dRenderer.ts # Isomorphic Canvas 2D fallback & A/B comparison backend
│   ├── domRenderer.ts      # Safely capped DOM comparison backend
│   ├── benchmark.ts        # Deterministic 3-backend camera flight runner
│   └── controller.ts       # Viewport camera, pointer/keyboard state machine, rAF loop
└── features/studio/        # Thin React 19 HUD + single focused Hybrid DOM editor
```

## Quick Start

Requires Node.js 22+ and pnpm.

```bash
pnpm install
pnpm dev
```

## Verification

```bash
pnpm check   # oxfmt --check + oxlint --deny-warnings + tsc --noEmit + rstest
pnpm build   # typecheck + Rsbuild production bundle
```

## Shortcuts

| Shortcut                    | Action                                                  |
| --------------------------- | ------------------------------------------------------- |
| `V` / `H` / `N` / `C` / `D` | Select / Pan / Place Card / Connect Edge / Freehand Ink |
| `Space` + Drag              | Temporary Pan                                           |
| `Scroll` / `⌘+Scroll`       | 2D Pan / Cursor-Anchored Zoom (`0.02×` – `16×`)         |
| `Double-click Card`         | Open 1% Hybrid DOM Editor (IME-safe)                    |
| `Drag & Drop` / `⌘V`        | Place or hot-swap local PNG/JPG/WebP images             |
| `X`                         | Toggle R-Tree Spatial X-Ray Overlay                     |
| `G` / `M` / `F`             | Toggle Grid / Minimap / Fit Selection or Scene          |
| `⌘Z` / `⌘⇧Z`                | Undo / Redo                                             |

## License

[MIT](LICENSE)
