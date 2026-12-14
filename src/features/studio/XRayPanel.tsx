import { Switch } from '#/components/ui/switch'
import { getPalette } from '#/engine/palette'
import { FILTER_SHADER_KINDS, SHADER_KIND_CATALOG } from '#/engine/shaderGraph'
import type { AccentId, EngineUiSnapshot, ShaderNodeConfig, ShaderNodeKind } from '#/engine/types'

import { TrashIcon } from './Icons'

import styles from './Studio.module.css'

interface XRayPanelProps {
  snapshot: EngineUiSnapshot
  onToggleGpuCulling: () => void
  onToggleGrid: () => void
  onToggleAnimateEdges: () => void
  onToggleMinimap: () => void
  onSelectAccent: (accent: AccentId) => void
  onSelectInkAccent: (accent: AccentId) => void
  onClearStrokes: () => void
  onDeleteSelected: () => void
  onUpdateShader: (patch: Partial<ShaderNodeConfig>) => void
  onSpawnShader: (kind: ShaderNodeKind) => void
  onDisconnectInput: () => void
  onExportPng: () => void
}

const ACCENT_IDS: readonly AccentId[] = [0, 1, 2, 3, 4]

export function XRayPanel({
  snapshot,
  onToggleGpuCulling,
  onToggleGrid,
  onToggleAnimateEdges,
  onToggleMinimap,
  onSelectAccent,
  onSelectInkAccent,
  onClearStrokes,
  onDeleteSelected,
  onUpdateShader,
  onSpawnShader,
  onDisconnectInput,
  onExportPng,
}: XRayPanelProps) {
  const { telemetry, primarySelected } = snapshot
  const palette = getPalette(snapshot.theme)
  const cullPct =
    telemetry.totalNodes > 0
      ? ((telemetry.culledNodes / telemetry.totalNodes) * 100).toFixed(1)
      : '0.0'

  // Build SVG polyline for frame-time sparkline (max scale 34ms)
  const history = telemetry.frameHistory
  const sparkW = 224
  const sparkH = 42
  const maxMs = 34
  const points =
    history.length > 1
      ? history
          .map((ms, i) => {
            const x = (i / (history.length - 1)) * sparkW
            const y = sparkH - Math.min(1, ms / maxMs) * sparkH
            return `${x.toFixed(1)},${y.toFixed(1)}`
          })
          .join(' ')
      : `0,${sparkH} ${sparkW},${sparkH}`

  const line16ms = sparkH - (16.6 / maxMs) * sparkH
  const line8ms = sparkH - (8.3 / maxMs) * sparkH

  return (
    <aside className={styles.panel} aria-label="Engine X-Ray Telemetry">
      <div className={styles.panelHeader}>
        <span className={styles.panelTitle}>
          {primarySelected?.shader
            ? `WGSL · #${primarySelected.index + 1}`
            : snapshot.xray
              ? 'X-Ray · Live Profiling'
              : 'Engine Telemetry'}
        </span>
        <span className={styles.kvKey}>{telemetry.lodLevel.toUpperCase()}</span>
      </div>

      {primarySelected?.shader ? (
        <>
          <div className={styles.panelHeader}>
            <span className={styles.kvVal}>{primarySelected.title}</span>
            {primarySelected.inputFromNode !== null ? (
              <button
                type="button"
                className={styles.benchMiniBtn}
                onClick={onDisconnectInput}
                title="Disconnect upstream edge"
              >
                Unplug #{primarySelected.inputFromNode + 1}
              </button>
            ) : null}
          </div>

          {primarySelected.shader.kind !== 'image-source' &&
          primarySelected.shader.kind !== 'live-plasma' ? (
            <div className={styles.shaderChipGrid} role="group" aria-label="Shader filter mode">
              {FILTER_SHADER_KINDS.map((kind) => {
                const meta = SHADER_KIND_CATALOG[kind]
                return (
                  <button
                    key={kind}
                    type="button"
                    className={styles.shaderChip}
                    aria-pressed={primarySelected.shader?.kind === kind}
                    onClick={() => onUpdateShader({ kind })}
                  >
                    {meta.shortLabel}
                  </button>
                )
              })}
            </div>
          ) : null}

          {primarySelected.shader.kind !== 'image-source' ? (
            <div className={styles.sliderList}>
              {(() => {
                const meta = SHADER_KIND_CATALOG[primarySelected.shader.kind]
                const sh = primarySelected.shader
                return (
                  <>
                    <label className={styles.sliderRow}>
                      <span className={styles.sliderLabelRow}>
                        <span>{meta.paramLabels[0]}</span>
                        <span>{Math.round(sh.intensity * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={sh.intensity}
                        className={styles.slider}
                        onChange={(e) => onUpdateShader({ intensity: Number(e.target.value) })}
                      />
                    </label>
                    <label className={styles.sliderRow}>
                      <span className={styles.sliderLabelRow}>
                        <span>{meta.paramLabels[1]}</span>
                        <span>{Math.round(sh.scale * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={sh.scale}
                        className={styles.slider}
                        onChange={(e) => onUpdateShader({ scale: Number(e.target.value) })}
                      />
                    </label>
                    <label className={styles.sliderRow}>
                      <span className={styles.sliderLabelRow}>
                        <span>{meta.paramLabels[2]}</span>
                        <span>{Math.round(sh.tone * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={sh.tone}
                        className={styles.slider}
                        onChange={(e) => onUpdateShader({ tone: Number(e.target.value) })}
                      />
                    </label>
                  </>
                )
              })()}
            </div>
          ) : null}

          <div className={styles.shaderActionRow}>
            {primarySelected.shader.kind !== 'output' ? (
              <button
                type="button"
                className={styles.shaderActionSecondary}
                onClick={() => onSpawnShader('ink-wash')}
                title="Append a chained WGSL filter downstream"
              >
                + Chain Filter
              </button>
            ) : null}
            <button
              type="button"
              className={styles.shaderActionBtn}
              onClick={onExportPng}
              title="Read back GPUTexture and download crisp PNG"
            >
              Export PNG
            </button>
          </div>
          <hr className={styles.divider} />
        </>
      ) : null}

      {telemetry.requestedBackend === 'webgpu' && !telemetry.webgpuSupported ? (
        <div className={styles.warningBanner}>
          WebGPU unavailable ({telemetry.webgpuStatus}). Running isomorphic Canvas 2D fallback.
        </div>
      ) : null}

      {telemetry.domCappedAt !== null ? (
        <div className={styles.warningBanner}>
          DOM mode safely capped at {telemetry.domCappedAt.toLocaleString()} nodes (of{' '}
          {telemetry.visibleNodes.toLocaleString()} visible) to prevent browser freeze.
        </div>
      ) : null}

      <div className={styles.metricsGrid}>
        <div className={styles.metricCard}>
          <div className={styles.metricLabel}>Frame Rate</div>
          <div className={styles.metricValue}>{telemetry.fps} fps</div>
          <div className={styles.metricSub}>{telemetry.frameTimeMs.toFixed(1)} ms / frame</div>
        </div>
        <div className={styles.metricCard}>
          <div className={styles.metricLabel}>
            {telemetry.gpuCullingActive ? 'GPU Culled' : 'R-Tree Culled'}
          </div>
          <div className={styles.metricValue}>{cullPct}%</div>
          <div className={styles.metricSub}>
            {telemetry.visibleNodes.toLocaleString()} / {telemetry.totalNodes.toLocaleString()}
          </div>
        </div>
        <div className={styles.metricCard}>
          <div className={styles.metricLabel}>Draw Calls</div>
          <div className={styles.metricValue}>{telemetry.drawCalls}</div>
          <div className={styles.metricSub}>{telemetry.visibleEdges.toLocaleString()} edges</div>
        </div>
        <div className={styles.metricCard}>
          <div className={styles.metricLabel}>CPU / GPU</div>
          <div className={styles.metricValue}>{telemetry.cpuTimeMs.toFixed(1)}ms</div>
          <div className={styles.metricSub}>
            {telemetry.gpuTimeMs !== null
              ? `GPU ${telemetry.gpuTimeMs.toFixed(2)}ms`
              : 'GPU pass N/A'}
          </div>
        </div>
      </div>

      <div className={styles.sparklineWrap}>
        <div className={styles.sparklineHead}>
          <span>FRAME TIME (60F)</span>
          <span>8.3ms / 16.6ms</span>
        </div>
        <svg
          width="100%"
          height={sparkH}
          viewBox={`0 0 ${sparkW} ${sparkH}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <line
            x1="0"
            y1={line16ms}
            x2={sparkW}
            y2={line16ms}
            stroke="currentColor"
            strokeOpacity="0.16"
            strokeDasharray="3 3"
          />
          <line
            x1="0"
            y1={line8ms}
            x2={sparkW}
            y2={line8ms}
            stroke="currentColor"
            strokeOpacity="0.14"
            strokeDasharray="2 3"
          />
          <polyline
            fill="none"
            stroke={
              telemetry.backend === 'webgpu'
                ? '#3b82f6'
                : telemetry.backend === 'canvas2d'
                  ? '#f59e0b'
                  : '#f43f5e'
            }
            strokeWidth="1.6"
            strokeLinejoin="round"
            points={points}
          />
        </svg>
      </div>

      <div className={styles.kvList}>
        <div className={styles.kvRow}>
          <span className={styles.kvKey}>Adapter</span>
          <span className={styles.kvVal} title={telemetry.webgpuStatus}>
            {telemetry.backend === 'webgpu'
              ? telemetry.webgpuStatus
              : telemetry.backend.toUpperCase()}
          </span>
        </div>
        <div className={styles.kvRow}>
          <span className={styles.kvKey}>Culling</span>
          <span className={styles.kvVal}>
            {telemetry.gpuCullingActive
              ? 'WGSL Compute · Indirect'
              : `STR R-Tree d${telemetry.rtreeDepth} · ${telemetry.rtreeVisited}`}
          </span>
        </div>
        <div className={styles.kvRow}>
          <span className={styles.kvKey}>Camera</span>
          <span className={styles.kvVal}>
            ({telemetry.cameraX}, {telemetry.cameraY}) · {Math.round(telemetry.zoom * 100)}%
          </span>
        </div>
      </div>

      <hr className={styles.divider} />

      {telemetry.webgpuSupported ? (
        <div className={styles.switchRow}>
          <span>GPU Compute Culling</span>
          <Switch
            checked={snapshot.gpuCulling}
            onCheckedChange={onToggleGpuCulling}
            aria-label="Toggle GPU Compute Culling"
          />
        </div>
      ) : null}
      <div className={styles.switchRow}>
        <span>Adaptive Dot Grid</span>
        <Switch
          checked={snapshot.showGrid}
          onCheckedChange={onToggleGrid}
          aria-label="Toggle dot grid"
        />
      </div>
      <div className={styles.switchRow}>
        <span>Flowing Bezier Pulses</span>
        <Switch
          checked={snapshot.animateEdges}
          onCheckedChange={onToggleAnimateEdges}
          aria-label="Toggle edge animation"
        />
      </div>
      <div className={styles.switchRow}>
        <span>Viewport Minimap</span>
        <Switch
          checked={snapshot.showMinimap}
          onCheckedChange={onToggleMinimap}
          aria-label="Toggle minimap"
        />
      </div>

      {snapshot.tool === 'draw' || telemetry.totalStrokes > 0 ? (
        <>
          <hr className={styles.divider} />
          <div className={styles.panelHeader}>
            <span className={styles.panelTitle}>
              GPU Ink · {telemetry.totalStrokes}{' '}
              {telemetry.totalStrokes === 1 ? 'stroke' : 'strokes'}
            </span>
            {telemetry.totalStrokes > 0 ? (
              <button
                type="button"
                className={styles.benchMiniBtn}
                onClick={onClearStrokes}
                title="Clear all ink strokes"
              >
                Clear
              </button>
            ) : null}
          </div>
          <div className={styles.kvRow}>
            <span className={styles.kvKey}>Ink Color</span>
            <div className={styles.swatchRow} role="group" aria-label="Ink brush color">
              {ACCENT_IDS.map((id) => (
                <button
                  key={id}
                  type="button"
                  className={styles.swatchBtn}
                  style={{
                    backgroundColor:
                      id === 0
                        ? snapshot.theme === 'light'
                          ? '#171c24'
                          : '#edf2f7'
                        : palette.accentsCss[id],
                  }}
                  aria-label={`Ink color ${id}`}
                  aria-pressed={snapshot.inkAccent === id}
                  onClick={() => onSelectInkAccent(id)}
                />
              ))}
            </div>
          </div>
        </>
      ) : null}

      {primarySelected ? (
        <>
          <hr className={styles.divider} />
          <div className={styles.panelHeader}>
            <span className={styles.panelTitle}>
              {snapshot.selectedCount > 1
                ? `${snapshot.selectedCount} Nodes Selected`
                : `Node #${primarySelected.index + 1} · ${primarySelected.kind}`}
            </span>
            <button
              type="button"
              className={styles.segButton}
              onClick={onDeleteSelected}
              title="Delete selected (Backspace)"
              aria-label="Delete selected nodes"
            >
              <TrashIcon size={13} />
            </button>
          </div>
          <div className={styles.kvList}>
            <div className={styles.kvRow}>
              <span className={styles.kvKey}>Title</span>
              <span className={styles.kvVal}>{primarySelected.title}</span>
            </div>
            <div className={styles.kvRow}>
              <span className={styles.kvKey}>Bounds</span>
              <span className={styles.kvVal}>
                {primarySelected.w}×{primarySelected.h} @ {primarySelected.x},{primarySelected.y}
              </span>
            </div>
          </div>
          <div className={styles.kvRow}>
            <span className={styles.kvKey}>Accent</span>
            <div className={styles.swatchRow} role="group" aria-label="Accent color">
              {ACCENT_IDS.map((id) => (
                <button
                  key={id}
                  type="button"
                  className={styles.swatchBtn}
                  style={{ backgroundColor: palette.accentsCss[id] }}
                  aria-label={`Accent ${id}`}
                  aria-pressed={primarySelected.accent === id}
                  onClick={() => onSelectAccent(id)}
                />
              ))}
            </div>
          </div>
        </>
      ) : null}
    </aside>
  )
}
