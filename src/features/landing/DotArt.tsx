import { useEffect, useRef } from 'react'

// Real 4x4 ordered Bayer matrix (same quantization math as Vellum's WGSL Bayer Dither pass)
const BAYER_4X4 = [
  [0, 8 / 16, 2 / 16, 10 / 16],
  [12 / 16, 4 / 16, 14 / 16, 6 / 16],
  [3 / 16, 11 / 16, 1 / 16, 9 / 16],
  [15 / 16, 7 / 16, 13 / 16, 5 / 16],
] as const

function bayerThreshold(col: number, row: number): number {
  return BAYER_4X4[row & 3]![col & 3]!
}

function clamp(v: number, lo = 0, hi = 1): number {
  return Math.max(lo, Math.min(hi, v))
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

interface CanvasArtProps {
  className?: string
}

/**
 * Hero Sculptural Dot-Matrix Artwork:
 * Monumental 3D isometric layered WebGPU canvas planes + floating halftone celestial orb
 * quantized through a crisp 4x4 Bayer matrix onto pure #000 obsidian.
 */
export function HeroSculptureCanvas({ className }: CanvasArtProps) {
  const ref = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let w = 0
    let h = 0
    let raf = 0
    let visible = true
    let ptrX = 0
    let ptrY = 0
    let curX = 0
    let curY = 0

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      w = Math.max(1, Math.floor(rect.width))
      h = Math.max(1, Math.floor(rect.height))
      const nextW = Math.floor(w * dpr)
      const nextH = Math.floor(h * dpr)
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW
        canvas.height = nextH
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    // Signed distance to a rounded rectangle in 2D
    const sdBox = (px: number, py: number, bx: number, by: number, r: number): number => {
      const qx = Math.abs(px) - bx + r
      const qy = Math.abs(py) - by + r
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r
    }

    const draw = (timeMs: number) => {
      const t = reducedMotion ? 1.2 : timeMs * 0.00055
      curX += (ptrX - curX) * 0.05
      curY += (ptrY - curY) * 0.05

      ctx.clearRect(0, 0, w, h)

      const cell = w < 640 ? 6 : 7
      const cols = Math.ceil(w / cell)
      const rows = Math.ceil(h / cell)
      const cx = w * 0.5
      const cy = h * 0.48
      const scale = Math.min(w * 0.88, 920)

      // Celestial halftone shader sphere in upper-right
      const orbX = cx + scale * 0.34 + curX * 14
      const orbY = h * 0.22 + curY * 8
      const orbR = Math.max(30, scale * 0.056)

      // 3 stacked isometric WebGPU render layers (Compute / Shader DAG / Composite)
      const layers = [
        { yOff: -scale * 0.095, bw: 0.33, bh: 0.145, lift: Math.sin(t) * 4, boost: 1.0 },
        { yOff: scale * 0.025, bw: 0.38, bh: 0.155, lift: Math.sin(t + 1.1) * 3, boost: 0.72 },
        { yOff: scale * 0.145, bw: 0.43, bh: 0.165, lift: Math.sin(t + 2.2) * 2.5, boost: 0.46 },
      ]

      const cosA = Math.cos(0.46 + curX * 0.04)
      const sinA = Math.sin(0.46 + curX * 0.04)
      const tiltY = 0.44 + curY * 0.025

      for (let r = 0; r < rows; r++) {
        const y = r * cell + cell * 0.5
        const fadeBottom = smoothstep(h * 0.99, h * 0.72, y)
        const fadeTop = smoothstep(0, h * 0.08, y)
        const vFade = fadeBottom * fadeTop
        if (vFade <= 0.02) continue

        for (let c = 0; c < cols; c++) {
          const x = c * cell + cell * 0.5
          const hFade = smoothstep(0, w * 0.12, x) * smoothstep(w, w * 0.88, x)
          if (hFade <= 0.02) continue

          let lum = 0

          // 1. Celestial halftone sphere (rim-lit from top-left)
          const odx = x - orbX
          const ody = y - orbY
          const od = Math.hypot(odx, ody)
          if (od < orbR * 1.9) {
            if (od <= orbR) {
              const nz = Math.sqrt(Math.max(0, 1 - (od / orbR) ** 2))
              const nx = odx / orbR
              const ny = ody / orbR
              const shade = clamp(nx * -0.45 + ny * -0.5 + nz * 0.85, 0.15, 1)
              lum = Math.max(lum, shade * 1.05)
            } else {
              const halo = Math.exp(-(((od - orbR) / (orbR * 0.48)) ** 2)) * 0.28
              lum = Math.max(lum, halo)
            }
          }

          // 2. Sculpted 3-tier isometric WebGPU architecture monoliths
          for (let li = 0; li < layers.length; li++) {
            const L = layers[li]!
            const px = (x - cx) / scale
            const py = (y - (cy + L.yOff + L.lift)) / (scale * tiltY)

            // Inverse isometric rotate
            const ux = px * cosA + py * sinA
            const uy = -px * sinA + py * cosA

            const d = sdBox(ux, uy, L.bw, L.bh, 0.022)

            if (d < 0.03) {
              // Crisp bright bevel edge on each floating plane
              const edge = Math.exp(-Math.abs(d) * 95) * 1.15
              // Interior node-grid cells & directional lighting
              if (d <= 0) {
                const cellX = Math.abs(((((ux * 18) % 1) + 1) % 1) - 0.5)
                const cellY = Math.abs(((((uy * 18) % 1) + 1) % 1) - 0.5)
                const gridLine = cellX > 0.43 || cellY > 0.43 ? 0.34 : 0.0
                // Flowing diagonal GPU compute wave across the top plane
                const wave = 0.5 + 0.5 * Math.sin(ux * 12 - uy * 9 - t * 2.4 + li * 1.3)
                const directional = clamp(0.65 - ux * 1.1 - uy * 1.3, 0.12, 0.95)
                // Bright node islands inside top layer
                const nodeA = sdBox(ux + 0.14, uy + 0.02, 0.085, 0.055, 0.01)
                const nodeB = sdBox(ux - 0.11, uy - 0.03, 0.095, 0.06, 0.01)
                const nodeHighlight =
                  li === 0 && (Math.abs(nodeA) < 0.012 || Math.abs(nodeB) < 0.012)
                    ? 0.95
                    : li === 0 && (nodeA < 0 || nodeB < 0)
                      ? 0.42
                      : 0

                const surf = (directional * 0.48 + gridLine + wave * 0.22 + nodeHighlight) * L.boost
                lum = Math.max(lum, edge * L.boost, surf)
              } else {
                // Soft downward rim / column drop between tiers
                lum = Math.max(lum, edge * L.boost * 0.75)
              }
            }

            // Vertical structural data pillars connecting the 3 GPU planes
            if (li < 2) {
              const nextL = layers[li + 1]!
              const yTop = cy + L.yOff + L.lift + scale * 0.02
              const yBot = cy + nextL.yOff + nextL.lift
              if (y >= yTop && y <= yBot) {
                for (const pxOff of [-0.26, -0.09, 0.09, 0.26]) {
                  const pillarX = cx + pxOff * scale
                  const pd = Math.abs(x - pillarX)
                  if (pd < cell * 1.3) {
                    const pulse = 0.45 + 0.55 * Math.sin(y * 0.045 - t * 3.2 + pxOff * 8)
                    lum = Math.max(lum, (1 - pd / (cell * 1.3)) * 0.52 * pulse)
                  }
                }
              }
            }
          }

          // 3. Subtle ambient starfield scatter on outer flanks
          const ambientHash = Math.sin(c * 12.9898 + r * 78.233) * 43758.5453
          const frac = ambientHash - Math.floor(ambientHash)
          if (lum < 0.05 && frac > 0.992) {
            lum = 0.26
          }

          const finalLum = lum * vFade * hFade
          if (finalLum < 0.04) continue

          // True 4x4 Bayer quantization into crisp pixel squares
          const threshold = bayerThreshold(c, r)
          if (finalLum > threshold * 0.85) {
            const dotSize =
              finalLum > 0.82 ? cell * 0.68 : finalLum > 0.52 ? cell * 0.54 : cell * 0.38
            const alpha = clamp(0.28 + finalLum * 0.78, 0.25, 0.98)
            ctx.fillStyle = `rgba(246, 246, 244, ${alpha.toFixed(2)})`
            ctx.fillRect(
              Math.round(x - dotSize * 0.5),
              Math.round(y - dotSize * 0.5),
              Math.max(1.5, dotSize),
              Math.max(1.5, dotSize),
            )
          }
        }
      }
    }

    const loop = (now: number) => {
      if (!visible) return
      draw(now)
      if (!reducedMotion) raf = window.requestAnimationFrame(loop)
    }

    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      if (rect.width <= 0) return
      ptrX = ((e.clientX - rect.left) / rect.width - 0.5) * 2
      ptrY = ((e.clientY - rect.top) / rect.height - 0.5) * 2
    }

    let resizeRaf = 0
    const ro = new ResizeObserver(() => {
      window.cancelAnimationFrame(resizeRaf)
      resizeRaf = window.requestAnimationFrame(() => {
        resize()
        draw(performance.now())
      })
    })
    ro.observe(canvas)

    const io = new IntersectionObserver(
      (entries) => {
        const next = Boolean(entries[0]?.isIntersecting)
        if (next === visible) return
        visible = next
        if (visible && !reducedMotion) raf = window.requestAnimationFrame(loop)
        else window.cancelAnimationFrame(raf)
      },
      { threshold: 0.02 },
    )
    io.observe(canvas)

    resize()
    if (!reducedMotion) {
      window.addEventListener('pointermove', onMove, { passive: true })
      raf = window.requestAnimationFrame(loop)
    } else {
      draw(0)
    }

    return () => {
      window.cancelAnimationFrame(raf)
      window.cancelAnimationFrame(resizeRaf)
      window.removeEventListener('pointermove', onMove)
      ro.disconnect()
      io.disconnect()
    }
  }, [])

  return <canvas ref={ref} className={className} aria-hidden="true" />
}

interface BentoDotArtProps {
  kind: 'pillar' | 'frustum' | 'card' | 'sphere' | 'arc'
  /** Interactive factor 0..1 (used by the interactive 100k node sphere slider) */
  intensity?: number
  className?: string
}

/**
 * Bespoke monochrome Bayer dot-matrix micro-sculptures for the 5 Bento cards.
 * Drawn once per resize / intensity change — zero idle CPU cost.
 */
export function BentoDotArt({ kind, intensity = 0.65, className }: BentoDotArtProps) {
  const ref = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const draw = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const w = Math.max(1, Math.floor(rect.width))
      const h = Math.max(1, Math.floor(rect.height))
      const nextW = Math.floor(w * dpr)
      const nextH = Math.floor(h * dpr)
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW
        canvas.height = nextH
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)

      const cell = 5
      const cols = Math.ceil(w / cell)
      const rows = Math.ceil(h / cell)

      for (let r = 0; r < rows; r++) {
        const y = r * cell + cell * 0.5
        const ny = y / h
        for (let c = 0; c < cols; c++) {
          const x = c * cell + cell * 0.5
          const nx = x / w
          let lum = 0

          if (kind === 'pillar') {
            // Sculpted fluted architectural monolith (representing 1600% Retina SDF stack)
            const px = (nx - 0.67) * 2.3
            const py = (ny - 0.5) * 2.0
            const inCap = Math.abs(px) < 0.54 && py > -0.82 && py < -0.58
            const inShaft = Math.abs(px) < 0.4 && py >= -0.58 && py < 0.88
            if (inCap) {
              const rim = 1 - Math.abs(py + 0.7) / 0.14
              lum = clamp(0.45 + rim * 0.55 - px * 0.35, 0, 1)
            } else if (inShaft) {
              const cyl = Math.sqrt(Math.max(0, 1 - (px / 0.42) ** 2))
              const flutes = 0.5 + 0.5 * Math.cos(px * 26)
              const vFade = smoothstep(0.92, 0.25, py)
              lum = clamp((cyl * 0.68 + flutes * 0.32) * vFade, 0, 1)
            }
          } else if (kind === 'frustum') {
            // Sculpted 3D compute frustum pyramid + visible node cluster aligned to .reticleBox (left: 62%, top: 50%)
            const px = (nx - 0.62) * 2.1
            const py = (ny - 0.5) * 2.0
            const dist = Math.hypot(px * 1.05, py * 0.95)
            // Outer culled particle scatter
            const hash = Math.sin(c * 17.3 + r * 31.7) * 9183.1
            const rnd = hash - Math.floor(hash)
            const inViewport = Math.abs(px) < 0.42 && Math.abs(py) < 0.4
            if (inViewport) {
              // Bright scanned node matrix inside viewport frustum
              const wave = 0.5 + 0.5 * Math.cos(dist * 9)
              const scanline = Math.exp(-Math.abs(py + 0.04) * 18) * 0.55
              lum = clamp(0.42 + wave * 0.45 + scanline, 0, 1)
            } else if (dist < 0.96) {
              // Fading frustum rays & culled outer nodes
              lum = rnd > 0.72 ? clamp((1 - dist) * 0.55, 0, 0.42) : 0
            }
          } else if (kind === 'card') {
            // Tilted 3D halftone shader card floating in space
            const cosT = Math.cos(-0.2)
            const sinT = Math.sin(-0.2)
            const dx = nx - 0.48
            const dy = ny - 0.52
            const ux = dx * cosT - dy * sinT
            const uy = dx * sinT + dy * cosT
            if (Math.abs(ux) < 0.34 && Math.abs(uy) < 0.27) {
              const border = Math.abs(ux) > 0.31 || Math.abs(uy) > 0.24 ? 0.65 : 0
              // Halftone mountain + sun inside the tilted card
              const sun = Math.hypot(ux - 0.13, uy + 0.08) < 0.085 ? 0.98 : 0
              const ridge = uy > 0.02 + Math.sin(ux * 16) * 0.06 ? 0.48 : 0.12
              const grad = clamp(0.24 - uy * 0.8, 0.05, 0.35)
              lum = Math.max(border, sun, ridge + grad)
            }
          } else if (kind === 'sphere') {
            // Interactive GPU compute sphere whose dot density responds to the 100k slider!
            const px = (nx - 0.5) * (w / Math.min(w, h)) * 2.05
            const py = (ny - 0.5) * (h / Math.min(w, h)) * 2.05
            const d = Math.hypot(px, py)
            const radius = 0.68 + intensity * 0.22
            if (d <= radius) {
              const nz = Math.sqrt(Math.max(0, 1 - (d / radius) ** 2))
              const lat = 0.5 + 0.5 * Math.cos(py * (10 + intensity * 12))
              const lon = 0.5 + 0.5 * Math.cos(px * (10 + intensity * 12))
              const rim = (1 - nz) * 0.65 + nz * 0.45
              lum = clamp((rim * 0.65 + lat * lon * 0.55) * (0.45 + intensity * 0.6), 0, 1)
            } else if (d < radius * 1.25) {
              lum = Math.exp(-(((d - radius) / 0.12) ** 2)) * 0.24 * (0.5 + intensity * 0.5)
            }
          } else if (kind === 'arc') {
            // 3D dot-matrix hemisphere + Bezier signal arc connecting WebGPU & Canvas 2D
            const px = (nx - 0.5) * 2.1
            const py = (ny - 0.78) * 2.35
            const d = Math.hypot(px, py)
            if (d < 0.88 && py < 0.38) {
              const dome = Math.sqrt(Math.max(0, 1 - (d / 0.88) ** 2))
              const meridians = 0.5 + 0.5 * Math.cos(px * 18) * Math.cos(py * 18)
              lum = clamp(dome * 0.54 + meridians * 0.3, 0, 0.84)
            }
            // Bright parabolic signal arc leaping clearly over the dome
            const arcY = -0.82 + px * px * 1.15
            const arcDist = Math.abs(py - arcY)
            if (Math.abs(px) < 0.76 && arcDist < 0.075) {
              lum = Math.max(lum, (1 - arcDist / 0.075) * 1.05)
            }
          }

          if (lum < 0.05) continue
          const thresh = bayerThreshold(c, r)
          if (lum > thresh * 0.88) {
            const sz = lum > 0.75 ? cell * 0.64 : lum > 0.45 ? cell * 0.48 : cell * 0.34
            const alpha = clamp(0.24 + lum * 0.78, 0.2, 0.96)
            ctx.fillStyle = `rgba(244, 244, 242, ${alpha.toFixed(2)})`
            ctx.fillRect(
              Math.round(x - sz * 0.5),
              Math.round(y - sz * 0.5),
              Math.max(1.4, sz),
              Math.max(1.4, sz),
            )
          }
        }
      }
    }

    let resizeRaf = 0
    const ro = new ResizeObserver(() => {
      window.cancelAnimationFrame(resizeRaf)
      resizeRaf = window.requestAnimationFrame(draw)
    })
    ro.observe(canvas)
    draw()
    return () => {
      window.cancelAnimationFrame(resizeRaf)
      ro.disconnect()
    }
  }, [kind, intensity])

  return <canvas ref={ref} className={className} aria-hidden="true" />
}

/**
 * Full-bleed Dot-Matrix Compute Horizon Backdrop for the WGSL SDK section:
 * Repeating rhythmic GPU shader colonnade + radiant halftone moon above the floating code window.
 */
export function HorizonDotCanvas({ className }: CanvasArtProps) {
  const ref = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const draw = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const w = Math.max(1, Math.floor(rect.width))
      const h = Math.max(1, Math.floor(rect.height))
      const nextW = Math.floor(w * dpr)
      const nextH = Math.floor(h * dpr)
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW
        canvas.height = nextH
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)

      const cell = 6
      const cols = Math.ceil(w / cell)
      const rows = Math.ceil(h / cell)
      const moonX = w * 0.84
      const moonY = h * 0.26
      const moonR = Math.min(w * 0.055, 58)

      for (let r = 0; r < rows; r++) {
        const y = r * cell + cell * 0.5
        const ny = y / h
        const vMask = smoothstep(0.02, 0.2, ny) * smoothstep(0.98, 0.66, ny)
        if (vMask <= 0.02) continue

        for (let c = 0; c < cols; c++) {
          const x = c * cell + cell * 0.5
          const nx = x / w
          let lum = 0

          // Radiant halftone sun/moon in upper right
          const md = Math.hypot(x - moonX, y - moonY)
          if (md < moonR * 2.4) {
            if (md <= moonR) {
              lum = Math.max(lum, 0.96)
            } else {
              lum = Math.max(lum, Math.exp(-(((md - moonR) / (moonR * 0.8)) ** 2)) * 0.34)
            }
          }

          // Rhythmic architectural compute colonnade across the horizon
          const beamTop = 0.44 + Math.sin(nx * Math.PI * 2.5) * 0.015
          const beamThick = 0.045
          if (ny >= beamTop && ny <= beamTop + beamThick) {
            lum = Math.max(lum, 0.86)
          } else if (ny > beamTop + beamThick && ny < 0.86) {
            // Repeating vertical fluted compute columns + tall beacon spire on right
            const phase = (((nx * 19) % 1) + 1) % 1
            const inCol = phase > 0.34 && phase < 0.62
            if (inCol) {
              const colCenter = Math.abs(phase - 0.48) / 0.14
              const colShade = Math.sqrt(Math.max(0, 1 - colCenter * colCenter))
              lum = Math.max(lum, colShade * 0.64 * smoothstep(0.88, 0.48, ny))
            }
          }
          // Sculpted vertical tower accent near x = 0.74
          const spireDist = Math.abs(nx - 0.745)
          if (spireDist < 0.022 && ny > 0.22 && ny < 0.82) {
            const taper = smoothstep(0.22, 0.42, ny)
            if (spireDist < 0.022 * taper) {
              lum = Math.max(lum, 0.85 * (1 - spireDist / (0.024 * Math.max(0.1, taper))))
            }
          }

          const finalLum = lum * vMask
          if (finalLum < 0.05) continue
          if (finalLum > bayerThreshold(c, r) * 0.86) {
            const sz = finalLum > 0.75 ? cell * 0.64 : finalLum > 0.45 ? cell * 0.5 : cell * 0.36
            const alpha = clamp(0.26 + finalLum * 0.74, 0.22, 0.96)
            ctx.fillStyle = `rgba(244, 244, 242, ${alpha.toFixed(2)})`
            ctx.fillRect(
              Math.round(x - sz * 0.5),
              Math.round(y - sz * 0.5),
              Math.max(1.5, sz),
              Math.max(1.5, sz),
            )
          }
        }
      }
    }

    let resizeRaf = 0
    const ro = new ResizeObserver(() => {
      window.cancelAnimationFrame(resizeRaf)
      resizeRaf = window.requestAnimationFrame(draw)
    })
    ro.observe(canvas)
    draw()
    return () => {
      window.cancelAnimationFrame(resizeRaf)
      ro.disconnect()
    }
  }, [])

  return <canvas ref={ref} className={className} aria-hidden="true" />
}
