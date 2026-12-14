import type { BenchmarkBackendResult, BenchmarkState, PresetId, RendererBackend } from './types'

const STAGE_DURATION_MS = 2400
const WARMUP_MS = 260

export interface BenchmarkPose {
  x: number
  y: number
  zoom: number
}

/**
 * Deterministic multi-backend benchmark runner.
 * Flies the camera along an identical pan+zoom sweep across WebGPU, Canvas 2D, and DOM
 * and aggregates real frame timings (Avg FPS, 1% Low FPS, CPU ms, GPU ms, Draw Calls).
 */
export class BenchmarkRunner {
  private status: 'idle' | 'running' | 'done' = 'idle'
  private preset: PresetId = 'stress-100k'
  private stages: RendererBackend[] = []
  private stageIndex = 0
  private stageStartTs = 0
  private results: BenchmarkBackendResult[] = []

  // Per-stage accumulators
  private frameDeltas: number[] = []
  private cpuSum = 0
  private gpuSum = 0
  private gpuSamples = 0
  private drawCallsSum = 0
  private domCappedAt: number | null = null

  get isRunning(): boolean {
    return this.status === 'running'
  }

  get activeBackend(): RendererBackend | null {
    if (this.status !== 'running') return null
    return this.stages[this.stageIndex] ?? null
  }

  start(preset: PresetId, webgpuSupported: boolean, nowMs: number): RendererBackend {
    this.preset = preset
    this.stages = webgpuSupported ? ['webgpu', 'canvas2d', 'dom'] : ['canvas2d', 'dom']
    this.stageIndex = 0
    this.stageStartTs = nowMs
    this.results = []
    this.status = 'running'
    this.resetStageMetrics()
    return this.stages[0]!
  }

  cancel(): void {
    this.status = 'idle'
    this.stageIndex = 0
    this.resetStageMetrics()
  }

  dismiss(): void {
    this.status = 'idle'
  }

  /**
   * Deterministic flight path designed to stress viewport culling, zoom LOD,
   * and large visible card counts identically across every renderer backend.
   */
  getCameraPose(nowMs: number): BenchmarkPose {
    const t = Math.max(0, Math.min(1, (nowMs - this.stageStartTs) / STAGE_DURATION_MS))
    const angle = t * Math.PI * 2
    if (this.preset === 'stress-100k') {
      return {
        x: Math.sin(angle) * 3400,
        y: Math.cos(angle * 0.5) * 1600,
        zoom: 0.16 + 0.14 * (0.5 - 0.5 * Math.cos(angle)),
      }
    }
    return {
      x: Math.sin(angle) * 2600,
      y: Math.cos(angle * 0.5) * 1300,
      zoom: 0.28 + 0.24 * (0.5 - 0.5 * Math.cos(angle)),
    }
  }

  /**
   * Records a rendered frame and advances to the next backend when stage duration elapses.
   * Returns `{ switchedTo, finished }` when state transitions occur.
   */
  recordFrame(
    nowMs: number,
    frameDeltaMs: number,
    cpuMs: number,
    gpuMs: number | null,
    drawCalls: number,
    domCappedAt: number | null,
  ): { switchedTo: RendererBackend | null; finished: boolean } {
    if (this.status !== 'running') {
      return { switchedTo: null, finished: false }
    }

    const elapsed = nowMs - this.stageStartTs
    if (elapsed >= WARMUP_MS) {
      this.frameDeltas.push(Math.max(1, frameDeltaMs))
      this.cpuSum += cpuMs
      if (gpuMs !== null) {
        this.gpuSum += gpuMs
        this.gpuSamples++
      }
      this.drawCallsSum += drawCalls
      if (domCappedAt !== null) {
        this.domCappedAt = domCappedAt
      }
    }

    if (elapsed >= STAGE_DURATION_MS) {
      this.finalizeCurrentStage()
      this.stageIndex++
      if (this.stageIndex >= this.stages.length) {
        this.status = 'done'
        return { switchedTo: null, finished: true }
      }
      this.stageStartTs = nowMs
      this.resetStageMetrics()
      return { switchedTo: this.stages[this.stageIndex]!, finished: false }
    }

    return { switchedTo: null, finished: false }
  }

  getSnapshot(nowMs: number): BenchmarkState {
    let progress = 0
    if (this.status === 'done') {
      progress = 1
    } else if (this.status === 'running' && this.stages.length > 0) {
      const stageFrac = Math.max(0, Math.min(1, (nowMs - this.stageStartTs) / STAGE_DURATION_MS))
      progress = (this.stageIndex + stageFrac) / this.stages.length
    }

    return {
      status: this.status,
      preset: this.preset,
      activeBackend: this.activeBackend,
      progress,
      stageIndex: this.stageIndex,
      stageCount: this.stages.length,
      results: this.results.slice(),
    }
  }

  private resetStageMetrics(): void {
    this.frameDeltas = []
    this.cpuSum = 0
    this.gpuSum = 0
    this.gpuSamples = 0
    this.drawCallsSum = 0
    this.domCappedAt = null
  }

  private finalizeCurrentStage(): void {
    const backend = this.stages[this.stageIndex]
    if (!backend) return

    const n = Math.max(1, this.frameDeltas.length)
    const totalMs = this.frameDeltas.reduce((acc, v) => acc + v, 0)
    const avgFrameMs = totalMs / n
    const avgFps = Math.round(1000 / Math.max(1, avgFrameMs))

    const sorted = this.frameDeltas.slice().sort((a, b) => a - b)
    const p99Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))
    const p99Ms = sorted[p99Idx] ?? avgFrameMs
    const low1PctFps = Math.round(1000 / Math.max(1, p99Ms))

    this.results.push({
      backend,
      avgFps,
      low1PctFps,
      avgFrameMs: Number(avgFrameMs.toFixed(1)),
      avgCpuMs: Number((this.cpuSum / n).toFixed(2)),
      avgGpuMs: this.gpuSamples > 0 ? Number((this.gpuSum / this.gpuSamples).toFixed(2)) : null,
      avgDrawCalls: Math.round(this.drawCallsSum / n),
      frames: this.frameDeltas.length,
      domCappedAt: this.domCappedAt,
    })
  }
}

export function formatBenchmarkMarkdown(state: BenchmarkState): string {
  const header = `### Vellum Canvas Benchmark (\`${state.preset}\`)\n\n| Backend | Avg FPS | 1% Low | Frame ms | CPU ms | GPU ms | Draw Calls |\n|---|---:|---:|---:|---:|---:|---:|`
  const rows = state.results.map((r) => {
    const name =
      r.backend === 'webgpu'
        ? '**WebGPU**'
        : r.backend === 'canvas2d'
          ? 'Canvas 2D'
          : `DOM${r.domCappedAt ? ` (cap ${r.domCappedAt})` : ''}`
    return `| ${name} | ${r.avgFps} | ${r.low1PctFps} | ${r.avgFrameMs} | ${r.avgCpuMs} | ${r.avgGpuMs ?? '—'} | ${r.avgDrawCalls} |`
  })
  return `${header}\n${rows.join('\n')}`
}
