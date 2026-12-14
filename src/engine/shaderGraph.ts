import type { SceneStore } from './scene'
import type { ShaderNodeKind } from './types'

export const SHADER_KIND_TO_CODE: Record<ShaderNodeKind, number> = {
  'live-plasma': 0,
  'ink-wash': 1,
  halftone: 2,
  'chromatic-film': 3,
  'bayer-dither': 4,
  'liquid-glass': 5,
  output: 6,
  'image-source': 7,
}

export interface ShaderKindMeta {
  kind: ShaderNodeKind
  label: string
  shortLabel: string
  subtitle: string
  defaultIntensity: number
  defaultScale: number
  defaultTone: number
  paramLabels: readonly [string, string, string]
}

export const SHADER_KIND_CATALOG: Record<ShaderNodeKind, ShaderKindMeta> = {
  'live-plasma': {
    kind: 'live-plasma',
    label: 'Live Field',
    shortLabel: 'Live Field',
    subtitle: 'WGSL procedural signal',
    defaultIntensity: 0.72,
    defaultScale: 0.52,
    defaultTone: 0.55,
    paramLabels: ['Flow Speed', 'Wave Scale', 'Palette Shift'],
  },
  'image-source': {
    kind: 'image-source',
    label: 'Image Source',
    shortLabel: 'Image',
    subtitle: 'Drop or ⌘V any photo',
    defaultIntensity: 1,
    defaultScale: 0.5,
    defaultTone: 0.5,
    paramLabels: ['Exposure', 'Zoom', 'Saturation'],
  },
  'ink-wash': {
    kind: 'ink-wash',
    label: 'Ink Wash · 宣纸水墨',
    shortLabel: 'Ink Wash',
    subtitle: 'Sobel ink + rice paper fBm',
    defaultIntensity: 0.82,
    defaultScale: 0.56,
    defaultTone: 0.48,
    paramLabels: ['Ink Density', 'Edge Stroke', 'Paper Wash'],
  },
  halftone: {
    kind: 'halftone',
    label: 'Halftone · 半调印刷',
    shortLabel: 'Halftone',
    subtitle: 'Rotated screen dots',
    defaultIntensity: 0.88,
    defaultScale: 0.46,
    defaultTone: 0.52,
    paramLabels: ['Dot Mix', 'Screen Pitch', 'Contrast'],
  },
  'chromatic-film': {
    kind: 'chromatic-film',
    label: 'Chromatic Film · 胶片',
    shortLabel: 'Film',
    subtitle: 'RGB prism + grain + curve',
    defaultIntensity: 0.78,
    defaultScale: 0.55,
    defaultTone: 0.62,
    paramLabels: ['Aberration', 'Film Grain', 'Warmth'],
  },
  'bayer-dither': {
    kind: 'bayer-dither',
    label: 'Bayer Dither · 像素抖动',
    shortLabel: 'Dither',
    subtitle: '4×4 ordered matrix',
    defaultIntensity: 0.9,
    defaultScale: 0.42,
    defaultTone: 0.5,
    paramLabels: ['Dither Mix', 'Pixel Size', 'Threshold'],
  },
  'liquid-glass': {
    kind: 'liquid-glass',
    label: 'Liquid Glass · 液态折射',
    shortLabel: 'Glass',
    subtitle: 'Refractive ripple optics',
    defaultIntensity: 0.75,
    defaultScale: 0.54,
    defaultTone: 0.6,
    paramLabels: ['Refraction', 'Ripple Freq', 'Specular'],
  },
  output: {
    kind: 'output',
    label: 'Final Output',
    shortLabel: 'Output',
    subtitle: 'Live composite · Export PNG',
    defaultIntensity: 1,
    defaultScale: 0.5,
    defaultTone: 0.5,
    paramLabels: ['Exposure', 'Sharpness', 'Vignette'],
  },
}

export const FILTER_SHADER_KINDS: readonly ShaderNodeKind[] = [
  'ink-wash',
  'halftone',
  'chromatic-film',
  'bayer-dither',
  'liquid-glass',
  'output',
]

/**
 * Topologically sorts shader nodes in the scene so every upstream Render-to-Texture pass
 * finishes before downstream filters sample it. Safely breaks cycles by ignoring back-edges.
 */
export function resolveShaderDag(scene: SceneStore): {
  order: number[]
  upstreamMap: Map<number, number>
} {
  const upstreamMap = new Map<number, number>()
  const shaderIndices: number[] = []
  for (const idx of scene.shaders.keys()) {
    if (idx >= 0 && idx < scene.nodeCount) {
      shaderIndices.push(idx)
    }
  }
  if (shaderIndices.length === 0) {
    return { order: [], upstreamMap }
  }

  // Last added edge into a shader node wins as its primary texture input
  for (let e = 0; e < scene.edgeCount; e++) {
    const from = scene.edgeFrom[e]!
    const to = scene.edgeTo[e]!
    if (scene.shaders.has(to) && (scene.shaders.has(from) || scene.images.has(from))) {
      upstreamMap.set(to, from)
    }
  }

  const visited = new Set<number>()
  const visiting = new Set<number>()
  const order: number[] = []

  const dfs = (idx: number) => {
    if (visited.has(idx) || visiting.has(idx)) return
    visiting.add(idx)
    const up = upstreamMap.get(idx)
    if (up !== undefined && scene.shaders.has(up)) {
      if (visiting.has(up)) {
        // Cycle detected: ignore cyclic edge
        upstreamMap.delete(idx)
      } else {
        dfs(up)
      }
    }
    visiting.delete(idx)
    visited.add(idx)
    order.push(idx)
  }

  for (const idx of shaderIndices) {
    dfs(idx)
  }

  return { order, upstreamMap }
}

/**
 * Synthesizes a high-contrast architectural landscape sample canvas (768x512)
 * so Shader Lab filters (Ink Wash, Halftone, Film, Dither, Liquid Glass) look
 * dramatic immediately on load before the user even drops their own photos.
 */
export function createBuiltInSampleCanvas(seed = 1): HTMLCanvasElement {
  const w = 768
  const h = 512
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas

  if (seed === 1) {
    // Warm architectural sunset + misty mountains + geometric monolith & sun disc
    const sky = ctx.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, '#131d33')
    sky.addColorStop(0.38, '#2d4468')
    sky.addColorStop(0.68, '#d7845a')
    sky.addColorStop(1, '#f4d4a7')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, w, h)

    // Luminous sun disc
    const sunGrad = ctx.createRadialGradient(545, 168, 12, 545, 168, 130)
    sunGrad.addColorStop(0, '#fff7df')
    sunGrad.addColorStop(0.35, '#ffd088')
    sunGrad.addColorStop(1, 'rgba(255, 166, 94, 0)')
    ctx.fillStyle = sunGrad
    ctx.fillRect(380, 20, 320, 300)

    ctx.fillStyle = '#fff5dc'
    ctx.beginPath()
    ctx.arc(545, 168, 52, 0, Math.PI * 2)
    ctx.fill()

    // Layered misty mountain ridges (great edges for Ink Wash & Halftone!)
    const drawRidge = (baseY: number, amp: number, freq: number, phase: number, color: string) => {
      ctx.beginPath()
      ctx.moveTo(0, h)
      for (let x = 0; x <= w; x += 6) {
        const y =
          baseY -
          Math.sin(x * freq + phase) * amp -
          Math.cos(x * freq * 2.3 + phase * 1.4) * (amp * 0.42) -
          Math.sin(x * freq * 5.1) * (amp * 0.14)
        ctx.lineTo(x, y)
      }
      ctx.lineTo(w, h)
      ctx.closePath()
      ctx.fillStyle = color
      ctx.fill()
    }

    drawRidge(300, 62, 0.0085, 0.7, '#3c4c6b')
    drawRidge(355, 74, 0.011, 2.3, '#26324a')
    drawRidge(418, 52, 0.014, 4.1, '#161e2e')

    // Crisp architectural pavilion / torii silhouette for sharp geometric edges
    ctx.fillStyle = '#0d121c'
    ctx.fillRect(156, 255, 18, 175)
    ctx.fillRect(306, 255, 18, 175)
    ctx.fillRect(126, 246, 228, 16)
    ctx.fillRect(142, 276, 196, 11)
    // Water reflection shimmer
    const water = ctx.createLinearGradient(0, 420, 0, h)
    water.addColorStop(0, 'rgba(13, 18, 28, 0.92)')
    water.addColorStop(1, 'rgba(34, 48, 72, 0.96)')
    ctx.fillStyle = water
    ctx.fillRect(0, 424, w, h - 424)

    ctx.fillStyle = 'rgba(255, 224, 168, 0.45)'
    for (let i = 0; i < 9; i++) {
      const rw = 120 - i * 10
      ctx.fillRect(545 - rw * 0.5 + Math.sin(i * 1.7) * 8, 434 + i * 8, rw, 3)
    }
  } else {
    // High-contrast studio botanical / geometric sphere still-life
    const bg = ctx.createLinearGradient(0, 0, w, h)
    bg.addColorStop(0, '#f3efe6')
    bg.addColorStop(1, '#d9e3ec')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, w, h)

    ctx.fillStyle = '#182436'
    ctx.beginPath()
    ctx.arc(285, 265, 138, 0, Math.PI * 2)
    ctx.fill()

    const sphere = ctx.createRadialGradient(240, 210, 14, 285, 265, 142)
    sphere.addColorStop(0, '#ffffff')
    sphere.addColorStop(0.32, '#6ba4f8')
    sphere.addColorStop(0.75, '#1e3a6e')
    sphere.addColorStop(1, '#0c162b')
    ctx.fillStyle = sphere
    ctx.beginPath()
    ctx.arc(285, 265, 138, 0, Math.PI * 2)
    ctx.fill()

    // Vermilion accent ring & geometric bars
    ctx.strokeStyle = '#e04f3e'
    ctx.lineWidth = 14
    ctx.beginPath()
    ctx.arc(495, 210, 88, 0, Math.PI * 2)
    ctx.stroke()

    ctx.fillStyle = '#141820'
    ctx.fillRect(420, 340, 230, 24)
    ctx.fillRect(450, 382, 168, 12)
  }

  return canvas
}
