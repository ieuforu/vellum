import type { Point, Rect } from './types'

export const MIN_ZOOM = 0.02
export const MAX_ZOOM = 16

export class Camera2D {
  x = 0
  y = 0
  zoom = 1

  private targetX = 0
  private targetY = 0
  private targetZoom = 1
  private animating = false

  private velX = 0
  private velY = 0
  private viewportWidth = 1280
  private viewportHeight = 800

  setViewport(width: number, height: number): void {
    this.viewportWidth = Math.max(1, width)
    this.viewportHeight = Math.max(1, height)
  }

  get viewportW(): number {
    return this.viewportWidth
  }

  get viewportH(): number {
    return this.viewportHeight
  }

  screenToWorld(sx: number, sy: number, out: Point = { x: 0, y: 0 }): Point {
    out.x = (sx - this.viewportWidth * 0.5) / this.zoom + this.x
    out.y = (sy - this.viewportHeight * 0.5) / this.zoom + this.y
    return out
  }

  worldToScreen(wx: number, wy: number, out: Point = { x: 0, y: 0 }): Point {
    out.x = (wx - this.x) * this.zoom + this.viewportWidth * 0.5
    out.y = (wy - this.y) * this.zoom + this.viewportHeight * 0.5
    return out
  }

  getVisibleWorldBounds(
    out: Rect = { minX: 0, minY: 0, maxX: 0, maxY: 0 },
    padScreenPx = 64,
  ): Rect {
    const halfW = (this.viewportWidth * 0.5 + padScreenPx) / this.zoom
    const halfH = (this.viewportHeight * 0.5 + padScreenPx) / this.zoom
    out.minX = this.x - halfW
    out.maxX = this.x + halfW
    out.minY = this.y - halfH
    out.maxY = this.y + halfH
    return out
  }

  setImmediate(x: number, y: number, zoom: number): void {
    const clampedZoom = clampZoom(zoom)
    this.x = x
    this.y = y
    this.zoom = clampedZoom
    this.targetX = x
    this.targetY = y
    this.targetZoom = clampedZoom
    this.velX = 0
    this.velY = 0
    this.animating = false
  }

  panByScreen(dxScreen: number, dyScreen: number): void {
    this.animating = false
    const dxWorld = -dxScreen / this.zoom
    const dyWorld = -dyScreen / this.zoom
    this.x += dxWorld
    this.y += dyWorld
    this.targetX = this.x
    this.targetY = this.y
  }

  setInertiaVelocity(vxScreenPerSec: number, vyScreenPerSec: number): void {
    const speed = Math.hypot(vxScreenPerSec, vyScreenPerSec)
    if (speed < 40) {
      this.velX = 0
      this.velY = 0
      return
    }
    const maxSpeed = 3600
    const scale = speed > maxSpeed ? maxSpeed / speed : 1
    this.velX = (-vxScreenPerSec * scale) / this.zoom
    this.velY = (-vyScreenPerSec * scale) / this.zoom
  }

  stopMotion(): void {
    this.velX = 0
    this.velY = 0
    this.animating = false
    this.targetX = this.x
    this.targetY = this.y
    this.targetZoom = this.zoom
  }

  zoomAtScreen(screenX: number, screenY: number, factor: number, smooth = false): void {
    const baseZoom = smooth ? this.targetZoom : this.zoom
    const nextZoom = clampZoom(baseZoom * factor)
    const cx = screenX - this.viewportWidth * 0.5
    const cy = screenY - this.viewportHeight * 0.5

    if (smooth) {
      const worldX = cx / this.targetZoom + this.targetX
      const worldY = cy / this.targetZoom + this.targetY
      this.targetZoom = nextZoom
      this.targetX = worldX - cx / nextZoom
      this.targetY = worldY - cy / nextZoom
      this.velX = 0
      this.velY = 0
      this.animating = true
    } else {
      const worldX = cx / this.zoom + this.x
      const worldY = cy / this.zoom + this.y
      this.zoom = nextZoom
      this.x = worldX - cx / nextZoom
      this.y = worldY - cy / nextZoom
      this.targetX = this.x
      this.targetY = this.y
      this.targetZoom = this.zoom
      this.velX = 0
      this.velY = 0
      this.animating = false
    }
  }

  fitBounds(bounds: Rect, paddingPx = 96, animate = true): void {
    const bw = Math.max(1, bounds.maxX - bounds.minX)
    const bh = Math.max(1, bounds.maxY - bounds.minY)
    const availW = Math.max(120, this.viewportWidth - paddingPx * 2)
    const availH = Math.max(120, this.viewportHeight - paddingPx * 2)
    const zoom = clampZoom(Math.min(availW / bw, availH / bh, 1.35))
    const cx = (bounds.minX + bounds.maxX) * 0.5
    const cy = (bounds.minY + bounds.maxY) * 0.5
    if (animate) {
      this.targetX = cx
      this.targetY = cy
      this.targetZoom = zoom
      this.velX = 0
      this.velY = 0
      this.animating = true
    } else {
      this.setImmediate(cx, cy, zoom)
    }
  }

  /** Returns true if camera moved during this tick. */
  step(dtSeconds: number): boolean {
    const dt = Math.min(0.05, Math.max(0.0001, dtSeconds))
    let moved = false

    if (this.animating) {
      const alpha = 1 - Math.exp(-14 * dt)
      const dx = this.targetX - this.x
      const dy = this.targetY - this.y
      const dz = this.targetZoom - this.zoom
      if (
        Math.abs(dx) * this.zoom < 0.25 &&
        Math.abs(dy) * this.zoom < 0.25 &&
        Math.abs(dz) < 0.0004
      ) {
        this.x = this.targetX
        this.y = this.targetY
        this.zoom = this.targetZoom
        this.animating = false
      } else {
        this.x += dx * alpha
        this.y += dy * alpha
        this.zoom += dz * alpha
      }
      moved = true
    } else if (Math.abs(this.velX) > 0.01 || Math.abs(this.velY) > 0.01) {
      this.x += this.velX * dt
      this.y += this.velY * dt
      this.targetX = this.x
      this.targetY = this.y
      const decay = Math.exp(-8.5 * dt)
      this.velX *= decay
      this.velY *= decay
      if (Math.hypot(this.velX, this.velY) * this.zoom < 4) {
        this.velX = 0
        this.velY = 0
      }
      moved = true
    }

    return moved
  }
}

export function clampZoom(z: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z))
}
