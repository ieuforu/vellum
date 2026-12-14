import { useState } from 'react'

import { formatBenchmarkMarkdown } from '#/engine/benchmark'
import type { BenchmarkState, RendererBackend } from '#/engine/types'

import styles from './Studio.module.css'

interface BenchmarkOverlayProps {
  benchmark: BenchmarkState
  onCancel: () => void
  onRerun: () => void
  onDismiss: () => void
}

const BACKEND_LABEL: Record<RendererBackend, string> = {
  webgpu: 'WebGPU',
  canvas2d: 'Canvas 2D',
  dom: 'DOM',
}

export function BenchmarkOverlay({
  benchmark,
  onCancel,
  onRerun,
  onDismiss,
}: BenchmarkOverlayProps) {
  const [copied, setCopied] = useState(false)

  if (benchmark.status === 'idle') return null

  if (benchmark.status === 'running') {
    const label = benchmark.activeBackend ? BACKEND_LABEL[benchmark.activeBackend] : ''
    const pct = Math.round(benchmark.progress * 100)
    return (
      <div className={styles.benchBanner} role="status" aria-live="polite">
        <div className={styles.benchBannerTop}>
          <span className={styles.benchBannerTitle}>
            Benchmarking {benchmark.preset} · {label} ({benchmark.stageIndex + 1}/
            {benchmark.stageCount})
          </span>
          <button type="button" className={styles.benchMiniBtn} onClick={onCancel}>
            Stop
          </button>
        </div>
        <div className={styles.benchTrack}>
          <div className={styles.benchFill} style={{ width: `${pct}%` }} />
        </div>
      </div>
    )
  }

  const maxFps = Math.max(1, ...benchmark.results.map((r) => r.avgFps))
  const gpuRes = benchmark.results.find((r) => r.backend === 'webgpu')
  const domRes = benchmark.results.find((r) => r.backend === 'dom')
  const c2dRes = benchmark.results.find((r) => r.backend === 'canvas2d')

  const speedupSummary =
    gpuRes && domRes && domRes.avgFps > 0
      ? `WebGPU ${(gpuRes.avgFps / domRes.avgFps).toFixed(1)}× faster than DOM${
          c2dRes && c2dRes.avgFps > 0
            ? ` · ${(gpuRes.avgFps / c2dRes.avgFps).toFixed(1)}× vs Canvas 2D`
            : ''
        }`
      : null

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatBenchmarkMarkdown(benchmark))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  return (
    <section className={styles.benchModal} aria-label="Benchmark comparison report">
      <div className={styles.benchModalHead}>
        <div>
          <div className={styles.panelTitle}>Renderer Benchmark · {benchmark.preset}</div>
          {speedupSummary ? <div className={styles.benchHeadline}>{speedupSummary}</div> : null}
        </div>
        <button
          type="button"
          className={styles.benchMiniBtn}
          onClick={onDismiss}
          aria-label="Close"
        >
          ✕
        </button>
      </div>

      <div className={styles.benchRows}>
        {benchmark.results.map((row) => {
          const widthPct = Math.max(4, Math.round((row.avgFps / maxFps) * 100))
          const barClass =
            row.backend === 'webgpu'
              ? styles.benchBarGpu
              : row.backend === 'canvas2d'
                ? styles.benchBarC2d
                : styles.benchBarDom
          return (
            <div key={row.backend} className={styles.benchRow}>
              <div className={styles.benchRowTop}>
                <span className={styles.benchRowName}>
                  {BACKEND_LABEL[row.backend]}
                  {row.domCappedAt ? ` (cap ${row.domCappedAt.toLocaleString()})` : ''}
                </span>
                <span className={styles.benchRowFps}>
                  {row.avgFps} fps <span className={styles.kvKey}>(1% low {row.low1PctFps})</span>
                </span>
              </div>
              <div className={styles.benchBarTrack}>
                <div
                  className={`${styles.benchBarFill} ${barClass}`}
                  style={{ width: `${widthPct}%` }}
                />
              </div>
              <div className={styles.benchRowMeta}>
                <span>Frame {row.avgFrameMs}ms</span>
                <span>CPU {row.avgCpuMs}ms</span>
                <span>{row.avgGpuMs !== null ? `GPU ${row.avgGpuMs}ms` : 'GPU N/A'}</span>
                <span>{row.avgDrawCalls} draws</span>
              </div>
            </div>
          )
        })}
      </div>

      <div className={styles.benchActions}>
        <button type="button" className={styles.hybridCancel} onClick={() => void handleCopy()}>
          {copied ? 'Copied Markdown' : 'Copy Markdown'}
        </button>
        <div className={styles.hybridActionBtns}>
          <button type="button" className={styles.hybridCancel} onClick={onDismiss}>
            Close
          </button>
          <button type="button" className={styles.hybridSubmit} onClick={onRerun}>
            Run Again
          </button>
        </div>
      </div>
    </section>
  )
}
