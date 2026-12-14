import { getNodeColors, getPalette } from './palette'
import { CODE_TO_NODE_KIND, FLAG_EDITING, FLAG_SELECTED } from './types'
import type { RenderFrameInput, RenderFrameStats } from './webgpuRenderer'

export const DOM_COMPARISON_CAP = 2000

/**
 * Intentionally standard DOM-node canvas backend (like traditional DOM flow editors)
 * capped safely at DOM_COMPARISON_CAP nodes so users can directly feel DOM layout/paint
 * pressure versus WebGPU instanced rendering on the exact same scene.
 */
export class DomComparisonRenderer {
  private readonly root: HTMLDivElement
  private readonly worldLayer: HTMLDivElement
  private readonly edgeSvg: SVGSVGElement
  private readonly nodePool = new Map<number, HTMLDivElement>()
  private lastTheme: string | null = null

  constructor(container: HTMLDivElement) {
    this.root = container
    this.root.style.position = 'absolute'
    this.root.style.inset = '0'
    this.root.style.overflow = 'hidden'
    this.root.style.pointerEvents = 'none'

    this.worldLayer = document.createElement('div')
    this.worldLayer.style.position = 'absolute'
    this.worldLayer.style.left = '0'
    this.worldLayer.style.top = '0'
    this.worldLayer.style.transformOrigin = '0 0'
    this.worldLayer.style.willChange = 'transform'

    this.edgeSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    this.edgeSvg.style.position = 'absolute'
    this.edgeSvg.style.inset = '0'
    this.edgeSvg.style.width = '100%'
    this.edgeSvg.style.height = '100%'
    this.edgeSvg.style.overflow = 'visible'

    this.root.append(this.edgeSvg, this.worldLayer)
  }

  render(input: RenderFrameInput): RenderFrameStats & { cappedAt: number | null } {
    const { scene, camera, theme, visibleCount, visibleIndices } = input
    const palette = getPalette(theme)

    if (this.lastTheme !== theme) {
      this.root.style.backgroundColor = palette.bgCss
      this.lastTheme = theme
      for (const el of this.nodePool.values()) {
        el.dataset.ver = ''
      }
    }

    const tx = camera.viewportW * 0.5 - camera.x * camera.zoom
    const ty = camera.viewportH * 0.5 - camera.y * camera.zoom
    this.worldLayer.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${camera.zoom})`

    const renderCount = Math.min(visibleCount, DOM_COMPARISON_CAP)
    const activeIds = new Set<number>()
    const showDetails = camera.zoom > 0.3 && renderCount <= 260

    for (let i = 0; i < renderCount; i++) {
      const idx = visibleIndices[i]!
      activeIds.add(idx)
      let el = this.nodePool.get(idx)
      if (!el) {
        el = document.createElement('div')
        el.style.position = 'absolute'
        el.style.boxSizing = 'border-box'
        el.style.overflow = 'hidden'
        this.worldLayer.appendChild(el)
        this.nodePool.set(idx, el)
      }

      const kind = CODE_TO_NODE_KIND[scene.kind[idx] ?? 0] ?? 'card'
      const colors = getNodeColors(palette, kind)
      const flags = scene.flags[idx] ?? 0
      const isSel = (flags & FLAG_SELECTED) !== 0
      const isEdit = (flags & FLAG_EDITING) !== 0

      el.style.transform = `translate3d(${scene.x[idx]!}px, ${scene.y[idx]!}px, 0)`
      el.style.width = `${scene.w[idx]!}px`
      el.style.height = `${scene.h[idx]!}px`
      el.style.borderRadius = `${scene.radius[idx]!}px`
      el.style.background = colors.fillCss
      el.style.border = `${isSel ? 2 : 1}px solid ${isSel ? palette.selectedStrokeCss : colors.strokeCss}`
      el.style.boxShadow =
        kind === 'frame'
          ? 'none'
          : theme === 'dark'
            ? '0 10px 26px rgba(0,0,0,0.42)'
            : '0 6px 18px rgba(15,23,42,0.1)'
      el.style.zIndex = kind === 'frame' ? '1' : isSel ? '20' : '10'
      el.style.visibility = isEdit ? 'hidden' : 'visible'

      const versionKey = `${scene.contentVersion[idx] ?? 0}:${showDetails ? 1 : 0}:${theme}`
      if (el.dataset.ver !== versionKey) {
        el.dataset.ver = versionKey
        el.textContent = ''
        if (showDetails) {
          const uploadedUrl = scene.imageUrls.get(idx)
          if (uploadedUrl) {
            const img = document.createElement('img')
            img.src = uploadedUrl
            img.alt = scene.titles[idx] ?? 'Uploaded image'
            img.style.width = '100%'
            img.style.height = 'calc(100% - 30px)'
            img.style.objectFit = 'cover'
            img.style.display = 'block'

            const cap = document.createElement('div')
            cap.textContent = scene.titles[idx] ?? ''
            cap.style.padding = '6px 12px'
            cap.style.fontSize = '11.5px'
            cap.style.fontWeight = '550'
            cap.style.color = palette.titleCss
            cap.style.whiteSpace = 'nowrap'
            cap.style.overflow = 'hidden'
            cap.style.textOverflow = 'ellipsis'
            el.append(img, cap)
          } else {
            const content = document.createElement('div')
            content.style.padding = kind === 'frame' ? '14px 18px' : '14px 16px'
            content.style.fontFamily = 'Inter, system-ui, sans-serif'

            const titleEl = document.createElement('div')
            titleEl.textContent = scene.titles[idx] ?? ''
            titleEl.style.color = palette.titleCss
            titleEl.style.fontWeight = '600'
            titleEl.style.fontSize = kind === 'frame' ? '13px' : '14px'
            titleEl.style.whiteSpace = 'nowrap'
            titleEl.style.overflow = 'hidden'
            titleEl.style.textOverflow = 'ellipsis'

            content.appendChild(titleEl)

            const sub = scene.subtitles[idx]
            if (sub) {
              const subEl = document.createElement('div')
              subEl.textContent = sub
              subEl.style.color = palette.subtitleCss
              subEl.style.fontSize = '11px'
              subEl.style.fontFamily = 'ui-monospace, Menlo, monospace'
              subEl.style.marginTop = '3px'
              content.appendChild(subEl)
            }

            const body = scene.bodies[idx]
            if (body && kind !== 'frame') {
              const bodyEl = document.createElement('div')
              bodyEl.textContent = body
              bodyEl.style.color = palette.bodyCss
              bodyEl.style.fontSize = '11.5px'
              bodyEl.style.marginTop = '8px'
              bodyEl.style.lineHeight = '1.45'
              content.appendChild(bodyEl)
            }

            el.append(content)
          }
        }
      }
    }

    for (const [id, el] of this.nodePool) {
      if (!activeIds.has(id)) {
        el.remove()
        this.nodePool.delete(id)
      }
    }

    // Render up to 300 visible SVG cubic Bezier edges
    let visibleEdges = 0
    const pathParts: string[] = []
    if (camera.zoom > 0.08) {
      const b = input.visibleBounds
      for (let e = 0; e < scene.edgeCount && visibleEdges < 320; e++) {
        const from = scene.edgeFrom[e]!
        const to = scene.edgeTo[e]!
        const wx0 = scene.x[from]! + scene.w[from]!
        const wy0 = scene.y[from]! + scene.h[from]! * 0.5
        const wx3 = scene.x[to]!
        const wy3 = scene.y[to]! + scene.h[to]! * 0.5
        if (
          Math.max(wx0, wx3) + 100 < b.minX ||
          Math.min(wx0, wx3) - 100 > b.maxX ||
          Math.max(wy0, wy3) + 80 < b.minY ||
          Math.min(wy0, wy3) - 80 > b.maxY
        ) {
          continue
        }
        const dx = Math.max(55, Math.abs(wx3 - wx0) * 0.48)
        const sx0 = (wx0 - camera.x) * camera.zoom + camera.viewportW * 0.5
        const sy0 = (wy0 - camera.y) * camera.zoom + camera.viewportH * 0.5
        const sx1 = (wx0 + dx - camera.x) * camera.zoom + camera.viewportW * 0.5
        const sy1 = sy0
        const sx2 = (wx3 - dx - camera.x) * camera.zoom + camera.viewportW * 0.5
        const sy2 = (wy3 - camera.y) * camera.zoom + camera.viewportH * 0.5
        const sx3 = (wx3 - camera.x) * camera.zoom + camera.viewportW * 0.5
        const sy3 = sy2
        pathParts.push(
          `M${sx0.toFixed(1)},${sy0.toFixed(1)} C${sx1.toFixed(1)},${sy1.toFixed(1)} ${sx2.toFixed(1)},${sy2.toFixed(1)} ${sx3.toFixed(1)},${sy3.toFixed(1)}`,
        )
        visibleEdges++
      }
    }

    this.edgeSvg.innerHTML = ''
    if (pathParts.length > 0) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
      path.setAttribute('d', pathParts.join(' '))
      path.setAttribute('fill', 'none')
      path.setAttribute('stroke', palette.accentsCss[1])
      path.setAttribute('stroke-opacity', '0.5')
      path.setAttribute('stroke-width', '1.6')
      this.edgeSvg.appendChild(path)
    }

    return {
      drawCalls: renderCount + (visibleEdges > 0 ? 1 : 0),
      visibleEdges,
      gpuTimeMs: null,
      cappedAt: visibleCount > DOM_COMPARISON_CAP ? DOM_COMPARISON_CAP : null,
    }
  }

  destroy(): void {
    this.nodePool.clear()
    this.root.innerHTML = ''
  }
}
