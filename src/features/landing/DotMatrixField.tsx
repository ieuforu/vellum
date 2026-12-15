import { useEffect, useRef } from 'react'

interface DotMatrixFieldProps {
  className?: string
}

/**
 * Procedural monochrome dot-matrix spatial wave canvas.
 * Evokes Vellum's WebGPU compute grid & halftone shader aesthetics with zero external assets.
 */
export function DotMatrixField({ className }: DotMatrixFieldProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let width = 0
    let height = 0
    let rafId = 0
    let visible = true
    let pointerX = 0.5
    let pointerY = 0.42
    let smoothX = 0.5
    let smoothY = 0.42

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      width = Math.max(1, Math.floor(rect.width))
      height = Math.max(1, Math.floor(rect.height))
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    const drawFrame = (timeMs: number) => {
      const t = reducedMotion ? 1.8 : timeMs * 0.00055
      smoothX += (pointerX - smoothX) * 0.06
      smoothY += (pointerY - smoothY) * 0.06

      ctx.clearRect(0, 0, width, height)

      const step = width < 640 ? 11 : 12
      const cols = Math.ceil(width / step)
      const rows = Math.ceil(height / step)
      const cx = width * smoothX
      const cy = height * smoothY

      for (let r = 0; r < rows; r++) {
        const y = r * step + step * 0.5
        const ny = y / height
        // Vertical vignette: concentrate dot-matrix energy in the middle band
        const vMask = Math.sin(Math.min(1, Math.max(0, ny)) * Math.PI)
        if (vMask < 0.04) continue

        for (let c = 0; c < cols; c++) {
          const x = c * step + step * 0.5
          const nx = x / width
          const hMask = Math.sin(Math.min(1, Math.max(0, nx)) * Math.PI)

          // Dual interference contour waves + subtle radial compute frustum pulse
          const dx = (x - cx) / Math.max(240, width * 0.42)
          const dy = (y - cy) / Math.max(180, height * 0.48)
          const dist = Math.hypot(dx, dy)

          const waveA = Math.sin(nx * 7.5 - t * 1.4 + Math.cos(ny * 4.2 + t * 0.7))
          const waveB = Math.cos(dist * 5.2 - t * 1.9) * Math.exp(-dist * 0.65)
          const ridge = Math.pow(Math.max(0, 0.52 + waveA * 0.28 + waveB * 0.42), 2.1)

          const energy = ridge * vMask * (0.28 + 0.72 * hMask)
          if (energy < 0.075) continue

          // Quantize into clean crisp pixel squares (dot-matrix halftone style)
          const size = energy > 0.56 ? 3.2 : energy > 0.34 ? 2.4 : 1.6
          const alpha = Math.min(0.88, energy * 0.92)
          ctx.fillStyle = `rgba(244, 244, 242, ${alpha.toFixed(3)})`
          ctx.fillRect(x - size * 0.5, y - size * 0.5, size, size)
        }
      }
    }

    const loop = (now: number) => {
      if (!visible) return
      drawFrame(now)
      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(loop)
      }
    }

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      pointerX = Math.max(0.1, Math.min(0.9, (e.clientX - rect.left) / rect.width))
      pointerY = Math.max(0.1, Math.min(0.9, (e.clientY - rect.top) / rect.height))
    }

    const ro = new ResizeObserver(() => {
      resize()
      drawFrame(performance.now())
    })
    ro.observe(canvas)

    const io = new IntersectionObserver(
      (entries) => {
        const nextVisible = Boolean(entries[0]?.isIntersecting)
        if (nextVisible === visible) return
        visible = nextVisible
        if (visible && !reducedMotion) {
          rafId = window.requestAnimationFrame(loop)
        } else {
          window.cancelAnimationFrame(rafId)
        }
      },
      { threshold: 0.02 },
    )
    io.observe(canvas)

    resize()
    if (!reducedMotion) {
      window.addEventListener('pointermove', onPointerMove, { passive: true })
      rafId = window.requestAnimationFrame(loop)
    } else {
      drawFrame(0)
    }

    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('pointermove', onPointerMove)
      ro.disconnect()
      io.disconnect()
    }
  }, [])

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />
}
