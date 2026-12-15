import type { PresetId } from '#/engine/types'

export interface ShowcaseSlide {
  id: PresetId
  index: string
  label: string
  caption: string
  metrics: string
  image: string
  alt: string
  ctaLabel: string
}

export const SHOWCASE_SLIDES: readonly ShowcaseSlide[] = [
  {
    id: 'shader-lab',
    index: '01',
    label: 'Live WGSL Graph',
    caption:
      'Zero-copy VRAM filter nodes — wire Ink Wash, 31° Halftone, Liquid Glass & Film passes live.',
    metrics: '120 fps · 0.2ms CPU · 6 VRAM passes',
    image: '/previews/shader-lab-dark.webp',
    alt: 'Vellum dark mode Shader Lab showing connected WGSL filter nodes including Ink Wash, Halftone, Liquid Glass, Chromatic Film, and Bayer Dither',
    ctaLabel: 'Open Shader Lab',
  },
  {
    id: 'stress-100k',
    index: '02',
    label: '100k Compute X-Ray',
    caption:
      '100,000 instanced SDF nodes culled directly on the GPU via compute shader & drawIndirect.',
    metrics: '98.4% GPU culled · 4 draw calls · 0.2ms CPU',
    image: '/previews/stress-100k-xray.webp',
    alt: 'Vellum 100,000 node stress test with X-Ray spatial bounds overlay showing 98.4% GPU culling and 0.2ms CPU frame time',
    ctaLabel: 'Run 100k Stress Test',
  },
  {
    id: 'studio',
    index: '03',
    label: 'Paper Light Studio',
    caption:
      'Analytic SDF shadows, 1600% crisp Retina typography, and instant double-click Hybrid DOM editing.',
    metrics: '1600% Retina · Hybrid DOM · Light & Dark',
    image: '/previews/shader-lab-light.webp',
    alt: 'Vellum light paper theme showing live WGSL shader lab and engine telemetry at 120 fps',
    ctaLabel: 'Open Studio Mode',
  },
] as const

export const HERO_METRICS = [
  { id: 'fps', value: '120 fps', label: '100k nodes · Apple Metal 3' },
  { id: 'deps', value: '0 deps', label: 'Raw WebGPU + WGSL engine core' },
  { id: 'culled', value: '98.4%', label: 'Culled on GPU via compute shader' },
  { id: 'cpu', value: '0.2 ms', label: 'CPU frame cost at 100,000 nodes' },
] as const

export interface ShaderFilterSpec {
  id: string
  name: string
  pass: string
  cost: string
  detail: string
  pattern: 'ink' | 'halftone' | 'glass' | 'film' | 'dither'
}

export const SHADER_FILTERS: readonly ShaderFilterSpec[] = [
  {
    id: 'ink',
    name: 'Ink Wash',
    pass: 'SOBEL_DIFFUSION',
    cost: '0.38 ms',
    detail: 'Sobel edge ink detection blended with procedural rice-paper capillary fiber.',
    pattern: 'ink',
  },
  {
    id: 'halftone',
    name: '31° Halftone',
    pass: 'CMYK_SCREEN',
    cost: '0.24 ms',
    detail: 'Rotated 31-degree print screen dots quantized directly in the fragment pass.',
    pattern: 'halftone',
  },
  {
    id: 'glass',
    name: 'Liquid Glass',
    pass: 'REFRACT_OPTICS',
    cost: '0.31 ms',
    detail: 'Normal-mapped refractive ripple lens sampling the upstream VRAM render target.',
    pattern: 'glass',
  },
  {
    id: 'film',
    name: 'Chromatic Film',
    pass: 'PRISM_35MM',
    cost: '0.27 ms',
    detail: 'Chromatic prism RGB channel split layered with deterministic 35mm analog grain.',
    pattern: 'film',
  },
  {
    id: 'dither',
    name: '4×4 Bayer',
    pass: 'ORDERED_DITHER',
    cost: '0.19 ms',
    detail: 'Ordered 4×4 Bayer threshold matrix turning any live input into crisp 1-bit pixel art.',
    pattern: 'dither',
  },
] as const

export const BENCHMARK_BARS = [
  {
    id: 'webgpu',
    engine: 'WebGPU · Compute',
    stat: '0.2ms · 120 fps',
    pct: 98,
    highlight: true,
  },
  {
    id: 'canvas2d',
    engine: 'Canvas 2D · Immediate',
    stat: '~165ms · 6 fps',
    pct: 14,
    highlight: false,
  },
  {
    id: 'dom',
    engine: 'DOM · 100k nodes',
    stat: 'Thrash · < 1 fps',
    pct: 3,
    highlight: false,
  },
] as const

export const TRACE_EVENTS = [
  { id: 't1', ts: '00:00.0', stage: 'UPLOAD', metric: 'SOA_F32 100,000', note: 'ZERO_ALLOC' },
  { id: 't2', ts: '00:00.1', stage: 'COMPUTE', metric: '1,563 WORKGROUPS', note: '64 THREADS' },
  { id: 't3', ts: '00:00.2', stage: 'FRUSTUM', metric: '98.4% CULLED', note: '1,634 LIVE' },
  { id: 't4', ts: '00:00.3', stage: 'INDIRECT', metric: 'ATOMIC_ADD SLOT', note: '0 READBACK' },
  { id: 't5', ts: '00:00.5', stage: 'SHADER', metric: 'INK_WASH -> FILM', note: 'VRAM CHAIN' },
  { id: 't6', ts: '00:01.1', stage: 'DRAW', metric: '4 INDIRECT CALLS', note: 'INSTANCED' },
  { id: 't7', ts: '00:02.3', stage: 'PRESENT', metric: '2.35ms GPU / 0.2ms CPU', note: '120 FPS' },
] as const

export const CULL_SHADER_SNIPPET = `@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let idx = gid.x;
  if (idx >= cu.counts.x) { return; }

  let card = allCards[idx];
  let x1 = card.rect.x + card.rect.z;
  let y1 = card.rect.y + card.rect.w;

  // World-space viewport frustum reject on GPU
  if (x1 < cu.bounds.x || card.rect.x > cu.bounds.z ||
      y1 < cu.bounds.y || card.rect.y > cu.bounds.w) {
    return;
  }

  let slot = atomicAdd(&indirectArgs.instanceCount, 1u);
  visibleCards[slot] = card;
}`

export const FAQ_ITEMS = [
  {
    id: 'why-raw',
    q: 'Why write raw WebGPU instead of using Three.js, PixiJS, or CanvasKit?',
    a: 'A 2D infinite canvas has a completely different hot path than a 3D scene graph. Writing directly against WebGPU + WGSL gives us flat TypedArray Structure-of-Arrays buffers, single-pass GPU compute culling into drawIndirect, analytic SDF rounded cards with zero texture bleed, and a tiny zero-dependency engine core.',
  },
  {
    id: 'how-100k',
    q: 'How does 100,000 nodes hold 120fps without dropping frames?',
    a: 'Geometry lives in a contiguous GPU storage buffer. Every frame, a 64-thread WGSL compute shader rejects off-screen nodes in parallel and atomically packs visible instances into an indirect draw buffer—leaving the CPU at ~0.2ms with zero garbage collection or CPU readback.',
  },
  {
    id: 'fallback',
    q: 'What happens on browsers or devices without WebGPU?',
    a: 'Vellum includes an isomorphic Canvas 2D backend backed by an STR-packed R-Tree spatial index (plus a DOM comparison backend for live A/B benchmarking). If navigator.gpu is unavailable, it degrades cleanly without crashing.',
  },
  {
    id: 'realtime-media',
    q: 'Can I drop my own photos into the Shader Lab and export PNGs?',
    a: 'Yes. Drag any image onto the canvas or press Cmd/Ctrl+V to hot-swap a live source node, rewire the WGSL filter chain in real time, tweak uniforms, and export the final GPU render target straight to PNG.',
  },
] as const
