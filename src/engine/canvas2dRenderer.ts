import { drawCardContentToContext } from './atlas'
import { getNodeColors, getPalette } from './palette'
import { createBuiltInSampleCanvas } from './shaderGraph'
import {
  CODE_TO_NODE_KIND,
  FLAG_EDITING,
  FLAG_HOVERED,
  FLAG_SELECTED,
  type AccentId,
} from './types'
import type { RenderFrameInput, RenderFrameStats } from './webgpuRenderer'

/**
 * Isomorphic Canvas 2D backend sharing the exact same SceneStore, Camera2D, R-Tree,
 * and visual styling. Acts both as a graceful fallback when WebGPU is unavailable
 * and as a live A/B performance comparison backend.
 */
export class Canvas2DRenderer {
  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D
  private readonly sampleCache = new Map<number, HTMLCanvasElement>()

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('Failed to acquire 2D canvas context.')
    }
    this.canvas = canvas
    this.ctx = ctx
  }

  resize(cssWidth: number, cssHeight: number, dpr: number): void {
    const pixelW = Math.max(1, Math.round(cssWidth * dpr))
    const pixelH = Math.max(1, Math.round(cssHeight * dpr))
    if (this.canvas.width !== pixelW || this.canvas.height !== pixelH) {
      this.canvas.width = pixelW
      this.canvas.height = pixelH
    }
  }

  render(input: RenderFrameInput): RenderFrameStats {
    const { scene, camera, theme, visibleCount, visibleIndices, visibleBounds } = input
    const ctx = this.ctx
    const dpr = window.devicePixelRatio || 1
    const vw = camera.viewportW
    const vh = camera.viewportH
    const palette = getPalette(theme)

    ctx.save()
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = palette.bgCss
    ctx.fillRect(0, 0, vw, vh)

    let drawCalls = 1

    // 1. Adaptive dot grid
    if (input.showGrid) {
      this.drawGrid(ctx, camera.x, camera.y, camera.zoom, vw, vh, palette.gridDotCss)
      drawCalls++
    }

    // World transform
    ctx.save()
    ctx.translate(vw * 0.5, vh * 0.5)
    ctx.scale(camera.zoom, camera.zoom)
    ctx.translate(-camera.x, -camera.y)

    const zoom = camera.zoom
    const pxWorld = 1 / Math.max(zoom, 0.001)
    const showText = zoom > 0.28 && visibleCount <= 220

    // 2. Frames
    for (let i = 0; i < visibleCount; i++) {
      const idx = visibleIndices[i]!
      if (scene.kind[idx] !== 1) continue
      this.drawNode(ctx, scene, idx, theme, zoom, pxWorld, showText)
      drawCalls++
    }

    // 3. Cubic Bezier edges
    let visibleEdges = 0
    if (zoom > 0.055 || scene.edgeCount <= 200) {
      ctx.lineCap = 'round'
      for (let e = 0; e < scene.edgeCount; e++) {
        const from = scene.edgeFrom[e]!
        const to = scene.edgeTo[e]!
        const x0 = scene.x[from]! + scene.w[from]!
        const y0 = scene.y[from]! + scene.h[from]! * 0.5
        const x3 = scene.x[to]!
        const y3 = scene.y[to]! + scene.h[to]! * 0.5

        if (
          Math.max(x0, x3) + 120 < visibleBounds.minX ||
          Math.min(x0, x3) - 120 > visibleBounds.maxX ||
          Math.max(y0, y3) + 80 < visibleBounds.minY ||
          Math.min(y0, y3) - 80 > visibleBounds.maxY
        ) {
          continue
        }

        const dx = Math.max(55, Math.abs(x3 - x0) * 0.48)
        const accent = palette.accentsCss[(scene.edgeAccent[e] ?? 1) as AccentId]
        const sel =
          ((scene.flags[from] ?? 0) & FLAG_SELECTED) !== 0 ||
          ((scene.flags[to] ?? 0) & FLAG_SELECTED) !== 0
        ctx.strokeStyle = accent
        ctx.globalAlpha = sel ? 0.92 : 0.45
        ctx.lineWidth = (sel ? 2.4 : 1.6) * pxWorld
        ctx.beginPath()
        ctx.moveTo(x0, y0)
        ctx.bezierCurveTo(x0 + dx, y0, x3 - dx, y3, x3, y3)
        ctx.stroke()

        if (input.animateEdges && scene.edgeAnimated[e] === 1) {
          const t = (input.timeSec * 0.38 + ((e * 0.173) % 1)) % 1
          const mt = 1 - t
          const px =
            mt * mt * mt * x0 +
            3 * mt * mt * t * (x0 + dx) +
            3 * mt * t * t * (x3 - dx) +
            t * t * t * x3
          const py = mt * mt * mt * y0 + 3 * mt * mt * t * y0 + 3 * mt * t * t * y3 + t * t * t * y3
          ctx.fillStyle = '#ffffff'
          ctx.globalAlpha = 0.85
          ctx.beginPath()
          ctx.arc(px, py, 2.8 * pxWorld, 0, Math.PI * 2)
          ctx.fill()
        }
        visibleEdges++
        drawCalls++
      }
      ctx.globalAlpha = 1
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
      ctx.strokeStyle = palette.selectedStrokeCss
      ctx.lineWidth = 2.4 * pxWorld
      ctx.beginPath()
      ctx.moveTo(x0, y0)
      ctx.bezierCurveTo(x0 + dx, y0, x3 - dx, y3, x3, y3)
      ctx.stroke()
      visibleEdges++
      drawCalls++
    }

    // 4. Unselected cards, then selected cards
    for (let i = 0; i < visibleCount; i++) {
      const idx = visibleIndices[i]!
      if (scene.kind[idx] === 1 || ((scene.flags[idx] ?? 0) & FLAG_SELECTED) !== 0) continue
      this.drawNode(ctx, scene, idx, theme, zoom, pxWorld, showText)
      drawCalls++
    }
    for (let i = 0; i < visibleCount; i++) {
      const idx = visibleIndices[i]!
      if (scene.kind[idx] === 1 || ((scene.flags[idx] ?? 0) & FLAG_SELECTED) === 0) continue
      this.drawNode(ctx, scene, idx, theme, zoom, pxWorld, showText)
      drawCalls++
    }

    // 5. Freehand ink strokes
    const drawStroke2d = (stroke: NonNullable<RenderFrameInput['activeStroke']>) => {
      const pts = stroke.points
      if (pts.length < 6) return
      ctx.strokeStyle =
        stroke.accent === 0
          ? theme === 'light'
            ? '#171c24'
            : '#edf2f7'
          : palette.accentsCss[stroke.accent]
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      for (let p = 0; p + 5 < pts.length; p += 3) {
        ctx.lineWidth = Math.max(0.8, pts[p + 2]! + pts[p + 5]!)
        ctx.beginPath()
        ctx.moveTo(pts[p]!, pts[p + 1]!)
        ctx.lineTo(pts[p + 3]!, pts[p + 4]!)
        ctx.stroke()
      }
      drawCalls++
    }
    for (const st of scene.strokes) {
      if (
        st.bounds.maxX < visibleBounds.minX ||
        st.bounds.minX > visibleBounds.maxX ||
        st.bounds.maxY < visibleBounds.minY ||
        st.bounds.minY > visibleBounds.maxY
      ) {
        continue
      }
      drawStroke2d(st)
    }
    if (input.activeStroke) {
      drawStroke2d(input.activeStroke)
    }

    // 6. X-Ray R-Tree debug boxes
    if (input.xray) {
      const boxes = scene.index.collectDebugBoxes(visibleBounds, 550)
      for (const box of boxes) {
        ctx.strokeStyle =
          box.height === 1
            ? 'rgba(36, 230, 158, 0.45)'
            : box.height === 2
              ? 'rgba(82, 173, 255, 0.55)'
              : 'rgba(250, 184, 61, 0.65)'
        ctx.lineWidth = (box.height === 1 ? 1 : 1.5) * pxWorld
        ctx.strokeRect(box.minX, box.minY, box.maxX - box.minX, box.maxY - box.minY)
        drawCalls++
      }
    }

    // 6. Smart Guides
    if (input.guides.length > 0) {
      ctx.strokeStyle = '#fa5c8f'
      ctx.lineWidth = 1.25 * pxWorld
      for (const g of input.guides) {
        ctx.beginPath()
        if (g.orientation === 'v') {
          ctx.moveTo(g.coord, g.from)
          ctx.lineTo(g.coord, g.to)
        } else {
          ctx.moveTo(g.from, g.coord)
          ctx.lineTo(g.to, g.coord)
        }
        ctx.stroke()
        drawCalls++
      }
    }

    // 8. Marquee selection box
    if (input.marquee) {
      const m = input.marquee
      const x = Math.min(m.startX, m.currentX)
      const y = Math.min(m.startY, m.currentY)
      const w = Math.abs(m.currentX - m.startX)
      const h = Math.abs(m.currentY - m.startY)
      ctx.fillStyle = palette.accentsSoftCss[3]
      ctx.strokeStyle = palette.selectedStrokeCss
      ctx.lineWidth = 1.25 * pxWorld
      ctx.fillRect(x, y, w, h)
      ctx.strokeRect(x, y, w, h)
      drawCalls++
    }

    // 9. Resize handles for single selected node
    if (input.resizeTargetIndex !== null && input.resizeTargetIndex < scene.nodeCount) {
      const ri = input.resizeTargetIndex
      const nx = scene.x[ri]!
      const ny = scene.y[ri]!
      const nw = scene.w[ri]!
      const nh = scene.h[ri]!
      const hs = 8 * pxWorld
      const half = hs * 0.5
      const corners: [number, number][] = [
        [nx - half, ny - half],
        [nx + nw - half, ny - half],
        [nx + nw - half, ny + nh - half],
        [nx - half, ny + nh - half],
      ]
      ctx.fillStyle = '#ffffff'
      ctx.strokeStyle = palette.selectedStrokeCss
      ctx.lineWidth = 1.6 * pxWorld
      for (const [hx, hy] of corners) {
        ctx.fillRect(hx, hy, hs, hs)
        ctx.strokeRect(hx, hy, hs, hs)
      }
      drawCalls++
    }

    ctx.restore()
    ctx.restore()

    return { drawCalls, visibleEdges, gpuTimeMs: null }
  }

  private drawGrid(
    ctx: CanvasRenderingContext2D,
    camX: number,
    camY: number,
    zoom: number,
    vw: number,
    vh: number,
    dotCss: string,
  ): void {
    const targetWorld = 28 / Math.max(zoom, 0.001)
    const level = Math.floor(Math.log2(targetWorld) * 0.5)
    const step = 4 ** level * 4
    const minX = camX - vw / (2 * zoom)
    const maxX = camX + vw / (2 * zoom)
    const minY = camY - vh / (2 * zoom)
    const maxY = camY + vh / (2 * zoom)

    const startX = Math.floor(minX / step) * step
    const startY = Math.floor(minY / step) * step

    ctx.fillStyle = dotCss
    let count = 0
    for (let wx = startX; wx <= maxX && count < 4000; wx += step) {
      const sx = (wx - camX) * zoom + vw * 0.5
      for (let wy = startY; wy <= maxY && count < 4000; wy += step) {
        const sy = (wy - camY) * zoom + vh * 0.5
        ctx.fillRect(sx - 1, sy - 1, 2, 2)
        count++
      }
    }
  }

  private drawNode(
    ctx: CanvasRenderingContext2D,
    scene: RenderFrameInput['scene'],
    idx: number,
    theme: RenderFrameInput['theme'],
    zoom: number,
    pxWorld: number,
    showText: boolean,
  ): void {
    const palette = getPalette(theme)
    const x = scene.x[idx]!
    const y = scene.y[idx]!
    const w = scene.w[idx]!
    const h = scene.h[idx]!
    const r = Math.min(scene.radius[idx]!, w * 0.5, h * 0.5)
    const kind = CODE_TO_NODE_KIND[scene.kind[idx] ?? 0] ?? 'card'
    const colors = getNodeColors(palette, kind)
    const flags = scene.flags[idx] ?? 0
    const isSel = (flags & FLAG_SELECTED) !== 0
    const isHov = (flags & FLAG_HOVERED) !== 0
    const isEdit = (flags & FLAG_EDITING) !== 0

    ctx.save()
    if (kind !== 'frame' && zoom > 0.2) {
      ctx.shadowColor = theme === 'dark' ? 'rgba(0,0,0,0.42)' : 'rgba(18,26,36,0.12)'
      ctx.shadowBlur = (isSel ? 22 : 14) * Math.min(1.5, zoom)
      ctx.shadowOffsetY = (isSel ? 8 : 5) * Math.min(1.5, zoom)
    }

    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
    ctx.fillStyle = colors.fillCss
    ctx.fill()
    ctx.shadowColor = 'transparent'

    ctx.strokeStyle = isSel
      ? palette.selectedStrokeCss
      : isHov
        ? palette.hoverStrokeCss
        : colors.strokeCss
    ctx.lineWidth = (isSel ? 1.65 : 1) * pxWorld
    ctx.stroke()

    if (showText && !isEdit) {
      ctx.save()
      ctx.translate(x, y)
      drawCardContentToContext(ctx, scene, idx, w, h, theme)
      const sh = scene.shaders.get(idx)
      if (sh) {
        const px = 12
        const py = 54
        const pw = Math.max(24, w - 24)
        const ph = Math.max(24, h - 66)
        ctx.save()
        ctx.beginPath()
        ctx.roundRect(px, py, pw, ph, 8)
        ctx.clip()
        if (sh.kind === 'image-source') {
          const bmp = scene.images.get(idx)
          if (bmp) {
            ctx.drawImage(bmp, px, py, pw, ph)
          } else {
            const seed = scene.mediaSeed[idx] ?? 1
            let sample = this.sampleCache.get(seed)
            if (!sample) {
              sample = createBuiltInSampleCanvas(seed)
              this.sampleCache.set(seed, sample)
            }
            ctx.drawImage(sample, px, py, pw, ph)
          }
        } else {
          ctx.fillStyle = theme === 'dark' ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.04)'
          ctx.fillRect(px, py, pw, ph)
          ctx.fillStyle = palette.subtitleCss
          ctx.font = '500 10.5px SFMono-Regular, ui-monospace, Menlo, monospace'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText('Enable WebGPU for live WGSL', px + pw * 0.5, py + ph * 0.5)
          ctx.textAlign = 'left'
        }
        ctx.restore()
      }
      ctx.restore()
    } else if (kind !== 'frame' && zoom > 0.08 && !isEdit) {
      // Proxy skeleton bars
      ctx.fillStyle = palette.skeletonCss
      ctx.fillRect(x + w * 0.08, y + h * 0.24, w * 0.58, h * 0.12)
      ctx.fillRect(x + w * 0.08, y + h * 0.48, w * 0.76, h * 0.09)
    }

    ctx.restore()
  }
}
