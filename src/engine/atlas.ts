import { getPalette } from './palette'
import type { SceneStore } from './scene'
import { CODE_TO_NODE_KIND, type AccentId, type CanvasTheme, type Rect } from './types'

export interface AtlasPlacement {
  /** World-space rectangle covered by this texture region (may be clipped to viewport at high zoom). */
  worldX: number
  worldY: number
  worldW: number
  worldH: number
  u0: number
  v0: number
  u1: number
  v1: number
}

interface CrispEntry {
  nodeIndex: number
  contentVersion: number
  theme: CanvasTheme
  zoom: number
  /** World-space rect baked into the atlas region */
  wx: number
  wy: number
  ww: number
  wh: number
  /** Atlas pixel coordinates */
  ax: number
  ay: number
  aw: number
  ah: number
  placement: AtlasPlacement
  lastUsedFrame: number
}

interface BulkSlot {
  col: number
  row: number
  nodeIndex: number
  contentVersion: number
  theme: CanvasTheme
  lastUsedFrame: number
  u0: number
  v0: number
  u1: number
  v1: number
}

const ATLAS_SIZE = 4096
const MAX_TILE_DIM = 2048
const BULK_TILE_W = 320
const BULK_TILE_H = 160
const BULK_COLS = Math.floor(ATLAS_SIZE / BULK_TILE_W) // 12
const BULK_ROWS = Math.floor(ATLAS_SIZE / BULK_TILE_H) // 25 -> 300 slots
const MAX_CRISP_UPLOADS_PER_FRAME = 6
const MAX_BULK_UPLOADS_PER_FRAME = 14

/**
 * Dual-mode GPU card typography & media atlas backed by a single 4096x4096 WebGPU texture:
 * - Crisp mode (<= 48 visible nodes, any zoom up to 1600%): viewport-clipped 1:1 physical Retina
 *   pixel shelf packing so typography stays razor-sharp even at 16x zoom.
 * - Bulk mode (> 48 visible nodes): 300-slot fixed LRU grid for dense mid-zoom graphs.
 */
export class DynamicCardAtlas {
  readonly texture: GPUTexture
  readonly width = ATLAS_SIZE
  readonly height = ATLAS_SIZE

  private readonly device: GPUDevice
  private readonly scratchCanvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D

  private mode: 'crisp' | 'bulk' = 'crisp'
  private frameCounter = 0
  private uploadsThisFrame = 0

  // Crisp shelf-packing state
  private shelfX = 0
  private shelfY = 0
  private shelfRowH = 0
  private crispEntries = new Map<number, CrispEntry>()

  // Bulk fixed-grid LRU state
  private readonly bulkSlots: BulkSlot[] = []
  private readonly bulkNodeMap = new Map<number, BulkSlot>()

  constructor(device: GPUDevice) {
    this.device = device
    this.texture = device.createTexture({
      label: 'vellum-card-atlas',
      size: [ATLAS_SIZE, ATLAS_SIZE, 1],
      format: 'rgba8unorm',
      usage:
        GPUTextureUsage.TEXTURE_BINDING |
        GPUTextureUsage.COPY_DST |
        GPUTextureUsage.RENDER_ATTACHMENT,
    })

    const canvas = document.createElement('canvas')
    canvas.width = MAX_TILE_DIM
    canvas.height = MAX_TILE_DIM
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('Failed to create 2D scratch context for dynamic card atlas')
    }
    this.scratchCanvas = canvas
    this.ctx = ctx

    const pad = 0.5 / ATLAS_SIZE
    for (let i = 0; i < BULK_COLS * BULK_ROWS; i++) {
      const col = i % BULK_COLS
      const row = Math.floor(i / BULK_COLS)
      this.bulkSlots.push({
        col,
        row,
        nodeIndex: -1,
        contentVersion: 0,
        theme: 'dark',
        lastUsedFrame: -1,
        u0: (col * BULK_TILE_W) / ATLAS_SIZE + pad,
        v0: (row * BULK_TILE_H) / ATLAS_SIZE + pad,
        u1: ((col + 1) * BULK_TILE_W) / ATLAS_SIZE - pad,
        v1: ((row + 1) * BULK_TILE_H) / ATLAS_SIZE - pad,
      })
    }
  }

  beginFrame(visibleCount: number): void {
    this.frameCounter++
    this.uploadsThisFrame = 0
    const nextMode: 'crisp' | 'bulk' = visibleCount <= 48 ? 'crisp' : 'bulk'
    if (nextMode !== this.mode) {
      this.mode = nextMode
      this.resetAllocators()
    }
  }

  invalidateAll(): void {
    this.resetAllocators()
  }

  private resetAllocators(): void {
    this.shelfX = 0
    this.shelfY = 0
    this.shelfRowH = 0
    this.crispEntries.clear()
    this.bulkNodeMap.clear()
    for (const slot of this.bulkSlots) {
      slot.nodeIndex = -1
      slot.contentVersion = 0
      slot.lastUsedFrame = -1
    }
  }

  getPlacement(
    scene: SceneStore,
    nodeIndex: number,
    theme: CanvasTheme,
    zoom: number,
    dpr: number,
    visibleBounds: Rect,
  ): AtlasPlacement | null {
    if (this.mode === 'bulk') {
      return this.getBulkPlacement(scene, nodeIndex, theme)
    }
    return this.getCrispPlacement(scene, nodeIndex, theme, zoom, dpr, visibleBounds)
  }

  private getCrispPlacement(
    scene: SceneStore,
    idx: number,
    theme: CanvasTheme,
    zoom: number,
    dpr: number,
    visibleBounds: Rect,
  ): AtlasPlacement | null {
    const isFrame = scene.kind[idx] === 1
    const cardX = scene.x[idx]!
    const cardY = scene.y[idx]!
    const cardW = Math.max(40, scene.w[idx]!)
    const cardH = isFrame ? Math.min(Math.max(40, scene.h[idx]!), 76) : Math.max(40, scene.h[idx]!)
    const version = scene.contentVersion[idx] ?? 0

    // Required visible slice of this card in world space (tight viewport intersection)
    const reqMinX = Math.max(cardX, visibleBounds.minX)
    const reqMinY = Math.max(cardY, visibleBounds.minY)
    const reqMaxX = Math.min(cardX + cardW, visibleBounds.maxX)
    const reqMaxY = Math.min(cardY + cardH, visibleBounds.maxY)
    if (reqMaxX <= reqMinX || reqMaxY <= reqMinY) return null

    const existing = this.crispEntries.get(idx)
    if (existing && existing.contentVersion === version && existing.theme === theme) {
      const zoomRatio = zoom / existing.zoom
      const coversVisible =
        existing.wx <= reqMinX + 0.5 &&
        existing.wy <= reqMinY + 0.5 &&
        existing.wx + existing.ww >= reqMaxX - 0.5 &&
        existing.wy + existing.wh >= reqMaxY - 0.5

      if (coversVisible && zoomRatio >= 0.78 && zoomRatio <= 1.15) {
        existing.lastUsedFrame = this.frameCounter
        return existing.placement
      }
    }

    if (this.uploadsThisFrame >= MAX_CRISP_UPLOADS_PER_FRAME) {
      return existing ? existing.placement : null
    }

    // Pad slightly in world units so small pans don't trigger immediate re-rasterization
    const padWorld = 48 / Math.max(zoom, 0.25)
    const bakeMinX = Math.max(cardX, reqMinX - padWorld)
    const bakeMinY = Math.max(cardY, reqMinY - padWorld)
    const bakeMaxX = Math.min(cardX + cardW, reqMaxX + padWorld)
    const bakeMaxY = Math.min(cardY + cardH, reqMaxY + padWorld)
    const bakeW = Math.max(1, bakeMaxX - bakeMinX)
    const bakeH = Math.max(1, bakeMaxY - bakeMinY)

    // Compute exact 1:1 Retina physical pixel dimensions, capped safely to MAX_TILE_DIM
    const desiredScale = Math.max(1.25, zoom * dpr)
    const maxScaleX = MAX_TILE_DIM / bakeW
    const maxScaleY = MAX_TILE_DIM / bakeH
    const actualScale = Math.min(desiredScale, maxScaleX, maxScaleY)
    const pw = Math.max(8, Math.min(MAX_TILE_DIM, Math.ceil(bakeW * actualScale)))
    const ph = Math.max(8, Math.min(MAX_TILE_DIM, Math.ceil(bakeH * actualScale)))

    // Reuse existing shelf region if it fits tightly, otherwise allocate a fresh shelf rect
    let ax = 0
    let ay = 0
    if (
      existing &&
      pw <= existing.aw &&
      ph <= existing.ah &&
      pw >= existing.aw * 0.65 &&
      ph >= existing.ah * 0.65
    ) {
      ax = existing.ax
      ay = existing.ay
    } else {
      const alloc = this.allocShelf(pw, ph)
      if (!alloc) {
        // Atlas full: reset shelf and pack fresh for active viewport
        this.shelfX = 0
        this.shelfY = 0
        this.shelfRowH = 0
        this.crispEntries.clear()
        const retry = this.allocShelf(pw, ph)
        if (!retry) return null
        ax = retry.x
        ay = retry.y
      } else {
        ax = alloc.x
        ay = alloc.y
      }
    }

    // Rasterize exact clipped region at full physical Retina pixel resolution
    const ctx = this.ctx
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, pw, ph)

    const scaleX = pw / bakeW
    const scaleY = ph / bakeH
    ctx.setTransform(scaleX, 0, 0, scaleY, (cardX - bakeMinX) * scaleX, (cardY - bakeMinY) * scaleY)

    // Clip to exact card rounded rect so atlas shader needs no secondary clipping
    const radius = scene.radius[idx] ?? 14
    roundRectPath(ctx, 0, 0, cardW, scene.h[idx]!, radius)
    ctx.clip()

    drawCardContentToContext(ctx, scene, idx, cardW, scene.h[idx]!, theme)
    ctx.restore()

    this.device.queue.copyExternalImageToTexture(
      { source: this.scratchCanvas, origin: [0, 0] },
      { texture: this.texture, origin: [ax, ay, 0] },
      [pw, ph],
    )

    const padU = 0.5 / ATLAS_SIZE
    const padV = 0.5 / ATLAS_SIZE
    const placement: AtlasPlacement = {
      worldX: bakeMinX,
      worldY: bakeMinY,
      worldW: bakeW,
      worldH: bakeH,
      u0: ax / ATLAS_SIZE + padU,
      v0: ay / ATLAS_SIZE + padV,
      u1: (ax + pw) / ATLAS_SIZE - padU,
      v1: (ay + ph) / ATLAS_SIZE - padV,
    }

    this.crispEntries.set(idx, {
      nodeIndex: idx,
      contentVersion: version,
      theme,
      zoom,
      wx: bakeMinX,
      wy: bakeMinY,
      ww: bakeW,
      wh: bakeH,
      ax,
      ay,
      aw: Math.max(pw, existing?.aw ?? 0),
      ah: Math.max(ph, existing?.ah ?? 0),
      placement,
      lastUsedFrame: this.frameCounter,
    })
    this.uploadsThisFrame++
    return placement
  }

  private allocShelf(w: number, h: number): { x: number; y: number } | null {
    const gap = 2
    if (this.shelfX + w + gap > ATLAS_SIZE) {
      this.shelfX = 0
      this.shelfY += this.shelfRowH + gap
      this.shelfRowH = 0
    }
    if (this.shelfY + h + gap > ATLAS_SIZE) {
      return null
    }
    const x = this.shelfX
    const y = this.shelfY
    this.shelfX += w + gap
    if (h > this.shelfRowH) this.shelfRowH = h
    return { x, y }
  }

  private getBulkPlacement(
    scene: SceneStore,
    idx: number,
    theme: CanvasTheme,
  ): AtlasPlacement | null {
    const isFrame = scene.kind[idx] === 1
    const cardW = Math.max(40, scene.w[idx]!)
    const cardH = isFrame ? Math.min(Math.max(40, scene.h[idx]!), 76) : Math.max(40, scene.h[idx]!)
    const version = scene.contentVersion[idx] ?? 0

    const existing = this.bulkNodeMap.get(idx)
    if (existing && existing.contentVersion === version && existing.theme === theme) {
      existing.lastUsedFrame = this.frameCounter
      return {
        worldX: scene.x[idx]!,
        worldY: scene.y[idx]!,
        worldW: cardW,
        worldH: cardH,
        u0: existing.u0,
        v0: existing.v0,
        u1: existing.u1,
        v1: existing.v1,
      }
    }

    if (this.uploadsThisFrame >= MAX_BULK_UPLOADS_PER_FRAME) {
      if (!existing) return null
      return {
        worldX: scene.x[idx]!,
        worldY: scene.y[idx]!,
        worldW: cardW,
        worldH: cardH,
        u0: existing.u0,
        v0: existing.v0,
        u1: existing.u1,
        v1: existing.v1,
      }
    }

    const slot = existing ?? this.evictBulkLru()
    if (!slot) return null
    if (slot.nodeIndex !== -1 && slot.nodeIndex !== idx) {
      this.bulkNodeMap.delete(slot.nodeIndex)
    }

    const ctx = this.ctx
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, BULK_TILE_W, BULK_TILE_H)
    ctx.scale(BULK_TILE_W / cardW, BULK_TILE_H / cardH)
    roundRectPath(ctx, 0, 0, cardW, scene.h[idx]!, scene.radius[idx] ?? 14)
    ctx.clip()
    drawCardContentToContext(ctx, scene, idx, cardW, scene.h[idx]!, theme)
    ctx.restore()

    this.device.queue.copyExternalImageToTexture(
      { source: this.scratchCanvas, origin: [0, 0] },
      { texture: this.texture, origin: [slot.col * BULK_TILE_W, slot.row * BULK_TILE_H, 0] },
      [BULK_TILE_W, BULK_TILE_H],
    )

    slot.nodeIndex = idx
    slot.contentVersion = version
    slot.theme = theme
    slot.lastUsedFrame = this.frameCounter
    this.bulkNodeMap.set(idx, slot)
    this.uploadsThisFrame++

    return {
      worldX: scene.x[idx]!,
      worldY: scene.y[idx]!,
      worldW: cardW,
      worldH: cardH,
      u0: slot.u0,
      v0: slot.v0,
      u1: slot.u1,
      v1: slot.v1,
    }
  }

  private evictBulkLru(): BulkSlot | null {
    let oldest: BulkSlot | null = null
    for (let i = 0; i < this.bulkSlots.length; i++) {
      const slot = this.bulkSlots[i]!
      if (slot.nodeIndex === -1) return slot
      if (!oldest || slot.lastUsedFrame < oldest.lastUsedFrame) {
        oldest = slot
      }
    }
    return oldest
  }

  destroy(): void {
    this.texture.destroy()
  }
}

/**
 * Shared crisp typography & procedural artwork renderer used by both the WebGPU
 * DynamicCardAtlas and the Canvas 2D fallback backend so visuals match 1:1.
 */
export function drawCardContentToContext(
  ctx: CanvasRenderingContext2D,
  scene: SceneStore,
  idx: number,
  w: number,
  h: number,
  theme: CanvasTheme,
): void {
  const palette = getPalette(theme)
  const kind = CODE_TO_NODE_KIND[scene.kind[idx] ?? 0] ?? 'card'
  const accentId = (scene.accent[idx] ?? 0) as AccentId
  const accentColor = palette.accentsCss[accentId]
  const accentSoft = palette.accentsSoftCss[accentId]
  const title = scene.titles[idx] ?? ''
  const subtitle = scene.subtitles[idx] ?? ''
  const body = scene.bodies[idx] ?? ''

  if (kind === 'frame') {
    ctx.fillStyle = accentColor
    ctx.beginPath()
    ctx.arc(24, 26, 4, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = palette.titleCss
    ctx.font = '600 13px Inter, -apple-system, BlinkMacSystemFont, sans-serif'
    ctx.textBaseline = 'middle'
    ctx.fillText(title, 38, 26, w - 56)

    if (subtitle) {
      ctx.fillStyle = palette.subtitleCss
      ctx.font = '500 11px SFMono-Regular, ui-monospace, Menlo, monospace'
      ctx.fillText(subtitle, 38, 45, w - 56)
    }
    return
  }

  const padX = 16
  let cursorY = 18

  // Live GPU Shader node: render compact crisp header only; lower viewport is drawn directly from GPUTexture
  const shaderCfg = scene.shaders.get(idx)
  if (shaderCfg) {
    ctx.fillStyle = accentColor
    ctx.beginPath()
    ctx.arc(padX + 4, 21, 3.2, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = palette.titleCss
    ctx.font = '600 13.5px Inter, -apple-system, BlinkMacSystemFont, sans-serif'
    ctx.textBaseline = 'middle'
    ctx.fillText(truncateLine(ctx, title, w - padX * 2 - 44), padX + 14, 21)

    ctx.fillStyle = palette.subtitleCss
    ctx.textAlign = 'right'
    ctx.font = '500 9.5px SFMono-Regular, ui-monospace, Menlo, monospace'
    ctx.fillText(`GPU #${idx + 1}`, w - padX, 21)
    ctx.textAlign = 'left'

    if (subtitle) {
      ctx.fillStyle = palette.subtitleCss
      ctx.font = '500 10.5px SFMono-Regular, ui-monospace, Menlo, monospace'
      ctx.textBaseline = 'top'
      ctx.fillText(truncateLine(ctx, subtitle, w - padX * 2), padX, 34)
    }
    return
  }

  // Uploaded local image card: full-bleed crisp bitmap with restrained caption footer
  const uploadedBitmap = scene.images.get(idx)
  if (uploadedBitmap) {
    const footerH = Math.min(34, h * 0.24)
    const imgH = Math.max(24, h - footerH)
    drawCoverBitmap(ctx, uploadedBitmap, 0, 0, w, imgH)

    ctx.fillStyle = theme === 'dark' ? 'rgba(18, 22, 28, 0.94)' : 'rgba(255, 255, 255, 0.96)'
    ctx.fillRect(0, imgH, w, footerH)

    ctx.fillStyle = palette.titleCss
    ctx.font = '550 11.5px Inter, -apple-system, BlinkMacSystemFont, sans-serif'
    ctx.textBaseline = 'middle'
    ctx.fillText(truncateLine(ctx, title, w - 92), 12, imgH + footerH * 0.5)

    ctx.fillStyle = palette.subtitleCss
    ctx.textAlign = 'right'
    ctx.font = '500 10px SFMono-Regular, ui-monospace, Menlo, monospace'
    ctx.fillText(`${uploadedBitmap.width}×${uploadedBitmap.height}`, w - 12, imgH + footerH * 0.5)
    ctx.textAlign = 'left'
    return
  }

  // Subtle neutral tag badge with small accent indicator dot
  ctx.fillStyle = accentSoft
  roundRectPath(ctx, padX, cursorY - 6, 62, 18, 9)
  ctx.fill()

  ctx.fillStyle = accentColor
  ctx.beginPath()
  ctx.arc(padX + 10, cursorY + 3, 2.8, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = palette.subtitleCss
  ctx.font = '600 9.5px SFMono-Regular, ui-monospace, Menlo, monospace'
  ctx.textBaseline = 'middle'
  ctx.fillText(kind.toUpperCase(), padX + 18, cursorY + 3.5)

  // Node index on top right
  ctx.fillStyle = palette.subtitleCss
  ctx.textAlign = 'right'
  ctx.font = '500 9.5px SFMono-Regular, ui-monospace, Menlo, monospace'
  ctx.fillText(`#${idx + 1}`, w - padX, cursorY + 3.5)
  ctx.textAlign = 'left'

  cursorY += 25

  // Title
  ctx.fillStyle = palette.titleCss
  ctx.font = '600 14.5px Inter, -apple-system, BlinkMacSystemFont, sans-serif'
  ctx.textBaseline = 'top'
  ctx.fillText(truncateLine(ctx, title, w - padX * 2), padX, cursorY)
  cursorY += 21

  // Subtitle
  if (subtitle) {
    ctx.fillStyle = palette.subtitleCss
    ctx.font = '500 11px SFMono-Regular, ui-monospace, Menlo, monospace'
    ctx.fillText(truncateLine(ctx, subtitle, w - padX * 2), padX, cursorY)
    cursorY += 18
  }

  // Procedural generative preview artwork for media cards
  if (kind === 'media' && h >= 130) {
    const artH = Math.max(44, Math.min(82, h - cursorY - 46))
    const artW = w - padX * 2
    drawProceduralMediaArtwork(
      ctx,
      padX,
      cursorY + 2,
      artW,
      artH,
      scene.mediaSeed[idx] ?? idx,
      accentColor,
      theme,
    )
    cursorY += artH + 10
  }

  // Body paragraph (word-aware wrapping for mixed Latin + CJK)
  if (body && cursorY < h - 18) {
    ctx.fillStyle = palette.bodyCss
    ctx.font = '400 11.5px Inter, -apple-system, BlinkMacSystemFont, sans-serif'
    const lineH = 16.5
    const maxLines = Math.max(1, Math.floor((h - cursorY - 10) / lineH))
    const lines = wrapText(ctx, body, w - padX * 2, maxLines)
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i]!, padX, cursorY + i * lineH)
    }
  }
}

function drawCoverBitmap(
  ctx: CanvasRenderingContext2D,
  bitmap: ImageBitmap,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const srcRatio = bitmap.width / Math.max(1, bitmap.height)
  const dstRatio = w / Math.max(1, h)
  let sx = 0
  let sy = 0
  let sw = bitmap.width
  let sh = bitmap.height
  if (srcRatio > dstRatio) {
    sw = bitmap.height * dstRatio
    sx = (bitmap.width - sw) * 0.5
  } else {
    sh = bitmap.width / dstRatio
    sy = (bitmap.height - sh) * 0.5
  }
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, sx, sy, sw, sh, x, y, w, h)
}

function drawProceduralMediaArtwork(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  seed: number,
  accentColor: string,
  theme: CanvasTheme,
): void {
  ctx.save()
  roundRectPath(ctx, x, y, w, h, 8)
  ctx.clip()

  const grad = ctx.createLinearGradient(x, y, x + w, y + h)
  if (theme === 'dark') {
    grad.addColorStop(0, '#0f172a')
    grad.addColorStop(0.55, '#132436')
    grad.addColorStop(1, '#090e16')
  } else {
    grad.addColorStop(0, '#eef2f6')
    grad.addColorStop(0.55, '#f2f6f5')
    grad.addColorStop(1, '#ebeff4')
  }
  ctx.fillStyle = grad
  ctx.fillRect(x, y, w, h)

  const orbX = x + w * (0.25 + ((seed * 37) % 50) / 100)
  const orbY = y + h * (0.3 + ((seed * 73) % 40) / 100)
  const rad = ctx.createRadialGradient(orbX, orbY, 2, orbX, orbY, Math.max(w, h) * 0.65)
  rad.addColorStop(0, accentColor)
  rad.addColorStop(1, 'transparent')
  ctx.globalAlpha = theme === 'dark' ? 0.34 : 0.24
  ctx.fillStyle = rad
  ctx.fillRect(x, y, w, h)

  ctx.globalAlpha = theme === 'dark' ? 0.7 : 0.58
  ctx.strokeStyle = accentColor
  ctx.lineWidth = 1.2
  const freq = 0.025 + (seed % 7) * 0.004
  const phase = (seed % 100) * 0.1
  for (let wave = 0; wave < 4; wave++) {
    ctx.beginPath()
    const baseY = y + h * (0.32 + wave * 0.15)
    for (let px = 0; px <= w; px += 4) {
      const wy =
        baseY +
        Math.sin(px * freq + phase + wave * 0.9) * (6 + wave * 2) +
        Math.cos(px * freq * 0.5 - wave) * 4
      if (px === 0) ctx.moveTo(x + px, wy)
      else ctx.lineTo(x + px, wy)
    }
    ctx.globalAlpha = (theme === 'dark' ? 0.58 : 0.48) - wave * 0.1
    ctx.stroke()
  }

  ctx.restore()
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w * 0.5, h * 0.5)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

function truncateLine(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  let end = text.length
  while (end > 1 && ctx.measureText(`${text.slice(0, end)}…`).width > maxWidth) {
    end--
  }
  return `${text.slice(0, end)}…`
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const result: string[] = []
  const paragraphs = text.split('\n')

  for (const para of paragraphs) {
    if (result.length >= maxLines) break
    const tokens = para.match(/[A-Za-z0-9_./+#:-]+|\s+|./gu) ?? []
    let line = ''

    for (const token of tokens) {
      const next = line + token
      if (ctx.measureText(next).width > maxWidth && line.length > 0) {
        result.push(line.trimEnd())
        line = token.trimStart()
        if (result.length >= maxLines) break
      } else {
        line = next
      }
    }
    if (line && result.length < maxLines) {
      result.push(line.trimEnd())
    }
  }

  if (result.length === maxLines) {
    const last = result[maxLines - 1]
    if (last && ctx.measureText(last).width > maxWidth - 4) {
      result[maxLines - 1] = truncateLine(ctx, last, maxWidth)
    }
  }
  return result
}
