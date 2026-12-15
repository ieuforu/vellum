import { useState } from 'react'

import type { PresetId } from '#/engine/types'

import { DotMatrixField } from './DotMatrixField'
import {
  BENCHMARK_BARS,
  CULL_SHADER_SNIPPET,
  FAQ_ITEMS,
  HERO_METRICS,
  SHADER_FILTERS,
  SHOWCASE_SLIDES,
  TRACE_EVENTS,
} from './LandingData'

import styles from './Landing.module.css'

interface LandingPageProps {
  onOpenCanvas: (preset?: PresetId) => void
}

export function LandingPage({ onOpenCanvas }: LandingPageProps) {
  const [slideId, setSlideId] = useState<PresetId>('shader-lab')
  const [filterId, setFilterId] = useState<string>('ink')

  const activeSlide = SHOWCASE_SLIDES.find((slide) => slide.id === slideId) ?? SHOWCASE_SLIDES[0]!
  const activeFilter = SHADER_FILTERS.find((item) => item.id === filterId) ?? SHADER_FILTERS[0]!

  const handleOpenLink = (e: React.MouseEvent<HTMLAnchorElement>, preset?: PresetId) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
    e.preventDefault()
    onOpenCanvas(preset)
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={`${styles.container} ${styles.headerInner}`}>
          <a href="/" className={styles.brand}>
            <span className={styles.brandGlyph} aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
              <i />
              <i />
              <i />
              <i />
              <i />
            </span>
            <span>vellum</span>
            <span className={styles.versionPill}>v0.0.1</span>
          </a>

          <nav className={styles.nav} aria-label="Primary sections">
            <a href="#architecture">Architecture</a>
            <a href="#pipeline">Pipeline</a>
            <a href="#faq">FAQ</a>
            <a href="https://selena.ink/moments/" target="_blank" rel="noreferrer">
              Moments Demo ↗
            </a>
          </nav>

          <div className={styles.headerActions}>
            <a
              href="https://github.com/ieuforu/vellum"
              target="_blank"
              rel="noreferrer"
              className={styles.ghostLink}
            >
              GitHub ↗
            </a>
            <a
              href="/canvas?preset=shader-lab"
              className={styles.primaryBtn}
              onClick={(e) => handleOpenLink(e, 'shader-lab')}
            >
              Launch Canvas →
            </a>
          </div>
        </div>
      </header>

      <main>
        {/* Hero with real-time monochrome dot-matrix field + live Vellum showcase */}
        <section className={styles.hero}>
          <div className={styles.heroBackdrop}>
            <DotMatrixField className={styles.dotCanvas} />
          </div>

          <div className={`${styles.container} ${styles.heroContent}`}>
            <span className={styles.eyebrow}>
              <span className={styles.liveDot} aria-hidden="true" />
              Raw WebGPU · WGSL · Zero Render Dependencies
            </span>

            <h1 className={styles.heroTitle}>
              100,000 nodes at 120fps.
              <span className={styles.heroTitleMuted}>Written straight to WebGPU.</span>
            </h1>

            <p className={styles.heroCopy}>
              A zero-dependency 2D infinite canvas and live WGSL node-shader engine. GPU compute
              frustum culling, analytic SDF shadows, 1600% Retina typography, and zero-copy VRAM
              filter chaining — running directly in the browser.
            </p>

            <div className={styles.heroActions}>
              <a
                href="/canvas?preset=shader-lab"
                className={`${styles.primaryBtn} ${styles.primaryBtnLg}`}
                onClick={(e) => handleOpenLink(e, 'shader-lab')}
              >
                Launch Shader Lab →
              </a>
              <a
                href="/canvas?preset=stress-100k"
                className={styles.secondaryBtn}
                onClick={(e) => handleOpenLink(e, 'stress-100k')}
              >
                Run 100k Stress Test
              </a>
            </div>

            <div className={styles.stageWrap}>
              <div className={styles.stageBar}>
                <div className={styles.stageTabs} role="group" aria-label="Canvas mode previews">
                  {SHOWCASE_SLIDES.map((slide) => (
                    <button
                      key={slide.id}
                      type="button"
                      className={styles.stageTab}
                      aria-pressed={slide.id === activeSlide.id}
                      onClick={() => setSlideId(slide.id)}
                    >
                      <span>{slide.index}</span>
                      <span>{slide.label}</span>
                    </button>
                  ))}
                </div>
                <span className={styles.stageTelemetry}>{activeSlide.metrics}</span>
              </div>

              <button
                type="button"
                className={styles.stageViewport}
                aria-label={`${activeSlide.ctaLabel} in interactive canvas`}
                onClick={() => onOpenCanvas(activeSlide.id)}
              >
                <img
                  src={activeSlide.image}
                  alt={activeSlide.alt}
                  width={1600}
                  height={1000}
                  fetchPriority="high"
                  decoding="async"
                  className={styles.stageImg}
                />
              </button>

              <div className={styles.stageFoot}>
                <p className={styles.stageCaption}>{activeSlide.caption}</p>
                <button
                  type="button"
                  className={styles.stageLaunch}
                  onClick={() => onOpenCanvas(activeSlide.id)}
                >
                  {activeSlide.ctaLabel} →
                </button>
              </div>
            </div>
          </div>

          <div className={styles.container}>
            <div className={styles.metricsStrip}>
              {HERO_METRICS.map((item) => (
                <div key={item.id} className={styles.metricCell}>
                  <strong className={styles.metricValue}>{item.value}</strong>
                  <span className={styles.metricLabel}>{item.label}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Architecture Bento Grid */}
        <section className={styles.section} id="architecture">
          <div className={styles.container}>
            <div className={styles.sectionHeader}>
              <div>
                <span className={styles.kicker}>Engine Architecture</span>
                <h2 className={styles.sectionTitle}>
                  Cull, shade, compose.
                  <span className={styles.sectionTitleMuted}>All inside one frame budget.</span>
                </h2>
              </div>
              <p className={styles.sectionLead}>
                Built from scratch in TypeScript and WGSL — no Three.js, no PixiJS, no Skia. Every
                layer is shaped around high-density 2D node canvases.
              </p>
            </div>

            <div className={styles.bentoTop}>
              {/* Card 01: GPU Compute Culling */}
              <article className={styles.card}>
                <div className={styles.visualBox}>
                  <div className={styles.frustumRow}>
                    <span>COMPUTE · 64 THREADS / WG</span>
                    <span className={styles.frustumTag}>98.4% CULLED</span>
                  </div>
                  <svg viewBox="0 0 360 120" className={styles.frustumSvg} aria-hidden="true">
                    {/* World-space culled nodes (dim dots) */}
                    {Array.from({ length: 18 }, (_, col) =>
                      Array.from({ length: 6 }, (_, row) => {
                        const x = 14 + col * 19.5
                        const y = 12 + row * 19
                        const inside = x >= 112 && x <= 248 && y >= 24 && y <= 96
                        return (
                          <rect
                            key={`dot-${col}-${row}`}
                            x={x}
                            y={y}
                            width={inside ? 5 : 3}
                            height={inside ? 5 : 3}
                            rx={inside ? 1 : 0.5}
                            fill={inside ? '#f4f4f2' : 'rgba(255,255,255,0.16)'}
                          />
                        )
                      }),
                    )}
                    {/* Viewport Frustum Box */}
                    <rect
                      x="104"
                      y="18"
                      width="154"
                      height="84"
                      rx="4"
                      fill="rgba(255,255,255,0.03)"
                      stroke="#ff6b35"
                      strokeWidth="1.25"
                      strokeDasharray="4 3"
                    />
                  </svg>
                  <div className={styles.frustumRow}>
                    <span>100,000 SOA INSTANCES</span>
                    <span>→ 4 INDIRECT DRAWS</span>
                  </div>
                </div>
                <span className={styles.cardKicker}>01 · Compute Culling</span>
                <h3 className={styles.cardTitle}>GPU frustum culling into drawIndirect.</h3>
                <p className={styles.cardCopy}>
                  Off-screen nodes never touch the vertex stage. A compute pass filters world-space
                  bounds in parallel and packs visible cards atomically with zero CPU readback.
                </p>
              </article>

              {/* Card 02: Zero-Copy WGSL Shader DAG */}
              <article className={styles.card}>
                <div className={styles.visualBox}>
                  <div className={styles.shaderPills} role="group" aria-label="WGSL filter passes">
                    {SHADER_FILTERS.map((flt) => (
                      <button
                        key={flt.id}
                        type="button"
                        className={styles.shaderPill}
                        aria-pressed={flt.id === activeFilter.id}
                        onClick={() => setFilterId(flt.id)}
                      >
                        {flt.name}
                      </button>
                    ))}
                  </div>

                  <div className={styles.shaderPreview}>
                    <div className={styles.shaderPreviewHead}>
                      <span>PASS · {activeFilter.pass}</span>
                      <span className={styles.shaderCost}>{activeFilter.cost} / frame</span>
                    </div>
                    <p className={styles.shaderDetail}>{activeFilter.detail}</p>
                    <div className={styles.frustumRow}>
                      <span>SOURCE TEX</span>
                      <span>→ {activeFilter.pass}</span>
                      <span>→ VRAM TARGET</span>
                    </div>
                  </div>
                </div>
                <span className={styles.cardKicker}>02 · Live Shader DAG</span>
                <h3 className={styles.cardTitle}>Zero-copy VRAM filter chaining.</h3>
                <p className={styles.cardCopy}>
                  Connect procedural sources or pasted photos through multi-pass WGSL filters—Ink
                  Wash, Halftone, Liquid Glass, Film, and Bayer Dither—with live uniform sliders.
                </p>
              </article>
            </div>

            <div className={styles.bentoBottom}>
              {/* Card 03: Hybrid DOM */}
              <article className={styles.card}>
                <div className={styles.miniVisual}>
                  <div className={styles.zoomSpecimen}>
                    <span className={styles.zoomNumber}>1600%</span>
                    <span className={styles.zoomBadge}>RETINA SDF</span>
                  </div>
                  <div className={styles.zoomMeta}>
                    GPU instanced at rest · Native DOM mounted on double-click
                  </div>
                </div>
                <span className={styles.cardKicker}>03 · Hybrid DOM</span>
                <h3 className={styles.cardTitle}>Crisp at any zoom.</h3>
                <p className={styles.cardCopy}>
                  Analytic signed-distance card frames and dynamic Retina text atlases stay razor
                  sharp while zooming, mounting native inputs only when editing.
                </p>
              </article>

              {/* Card 04: 3-Backend Benchmark */}
              <article className={styles.card}>
                <div className={styles.miniVisual}>
                  {BENCHMARK_BARS.map((bar) => (
                    <div key={bar.id} className={styles.benchRow}>
                      <div className={styles.benchMeta}>
                        <span className={bar.highlight ? styles.benchMetaStrong : undefined}>
                          {bar.engine}
                        </span>
                        <span>{bar.stat}</span>
                      </div>
                      <div className={styles.benchTrack}>
                        <div
                          className={`${styles.benchFill} ${bar.highlight ? styles.benchFillPrimary : ''}`}
                          style={{ width: `${bar.pct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <span className={styles.cardKicker}>04 · Live Benchmark</span>
                <h3 className={styles.cardTitle}>Compare 3 renderers live.</h3>
                <p className={styles.cardCopy}>
                  Switch between WebGPU, Canvas 2D, and DOM on the exact same 100k scene—or run the
                  automated camera flight benchmark right inside the app.
                </p>
              </article>

              {/* Card 05: Production Proof */}
              <article className={styles.card}>
                <div className={styles.miniVisual}>
                  <div className={styles.zoomSpecimen}>
                    <span className={styles.zoomNumber}>107</span>
                    <span className={styles.zoomBadge}>PRODUCTION</span>
                  </div>
                  <div className={styles.zoomMeta}>
                    selena.ink/moments · 128-slot texture_2d_array + spring stacks
                  </div>
                </div>
                <span className={styles.cardKicker}>05 · In Production</span>
                <h3 className={styles.cardTitle}>Powers a real spatial gallery.</h3>
                <p className={styles.cardCopy}>
                  Not just a benchmark toy—the same WebGPU + Canvas 2D fallback architecture drives
                  an interactive 107-photo Polaroid desk in production.
                </p>
                <a
                  href="https://selena.ink/moments/"
                  target="_blank"
                  rel="noreferrer"
                  className={styles.proofLink}
                >
                  Visit selena.ink/moments ↗
                </a>
              </article>
            </div>
          </div>
        </section>

        {/* Checkerboard Frame Pipeline & Real WGSL Source */}
        <section className={styles.section} id="pipeline">
          <div className={styles.container}>
            <div className={styles.sectionHeader}>
              <div>
                <span className={styles.kicker}>Under The Hood</span>
                <h2 className={styles.sectionTitle}>
                  Know where every millisecond goes.
                  <span className={styles.sectionTitleMuted}>Every single frame.</span>
                </h2>
              </div>
              <p className={styles.sectionLead}>
                Zero React re-renders during pan, zoom, or drag. High-frequency camera physics and
                GPU submission live strictly inside a framework-free engine loop.
              </p>
            </div>

            <div className={styles.checkerGrid}>
              <div className={`${styles.checkerCell} ${styles.checkerDots}`}>
                <span className={styles.checkerCross} aria-hidden="true">
                  +
                </span>
                <div className={styles.tracePanel}>
                  <div className={styles.traceHead}>
                    <span>FRAME TELEMETRY</span>
                    <span>METAL-3 · 100K SCENE</span>
                  </div>
                  <div className={styles.traceRows}>
                    {TRACE_EVENTS.map((ev) => (
                      <div key={ev.id} className={styles.traceRow}>
                        <span className={styles.traceTs}>{ev.ts}</span>
                        <span className={styles.traceStage}>{ev.stage}</span>
                        <span>{ev.metric}</span>
                        <span className={styles.traceNote}>{ev.note}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className={styles.checkerCell}>
                <span className={styles.checkerCross} aria-hidden="true">
                  +
                </span>
                <span className={styles.cardKicker}>01 / Compute Pipeline</span>
                <h3 className={styles.cardTitle}>Zero-allocation Structure-of-Arrays.</h3>
                <p className={styles.cardCopy}>
                  Every node coordinate, style flag, and color lives in packed Float32Arrays synced
                  directly to GPU storage buffers. Panning across 100,000 cards dispatches one
                  compute shader and submits a constant draw count—never allocating per frame.
                </p>
                <a
                  href="/canvas?preset=stress-100k"
                  className={styles.proofLink}
                  onClick={(e) => handleOpenLink(e, 'stress-100k')}
                >
                  Inspect live X-Ray telemetry →
                </a>
              </div>

              <div className={styles.checkerCell}>
                <span className={styles.checkerCross} aria-hidden="true">
                  +
                </span>
                <span className={styles.cardKicker}>02 / Real WGSL Source</span>
                <h3 className={styles.cardTitle}>53 lines of compute culling.</h3>
                <p className={styles.cardCopy}>
                  No black-box abstractions. The entire viewport culling kernel fits on one screen
                  and runs natively across Apple Silicon Metal, Vulkan, and D3D12 via browser
                  WebGPU.
                </p>
                <a
                  href="https://github.com/ieuforu/vellum/blob/main/src/engine/shaders/cull.wgsl"
                  target="_blank"
                  rel="noreferrer"
                  className={styles.proofLink}
                >
                  Read cull.wgsl on GitHub ↗
                </a>
              </div>

              <div className={`${styles.checkerCell} ${styles.checkerDots}`}>
                <span className={styles.checkerCross} aria-hidden="true">
                  +
                </span>
                <div className={styles.codePanel}>
                  <div className={styles.codeBar}>
                    <span className={styles.codeDots} aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                    <span>src/engine/shaders/cull.wgsl</span>
                    <span>WGSL</span>
                  </div>
                  <pre className={styles.codePre}>
                    <code>{CULL_SHADER_SNIPPET}</code>
                  </pre>
                  <div className={styles.codeSpecs}>
                    <div className={styles.codeSpec}>
                      <strong>64</strong>
                      <span>Threads / group</span>
                    </div>
                    <div className={styles.codeSpec}>
                      <strong>1 atomic</strong>
                      <span>Per visible card</span>
                    </div>
                    <div className={styles.codeSpec}>
                      <strong>MIT</strong>
                      <span>Open source core</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Engineering FAQ */}
        <section className={styles.section} id="faq">
          <div className={`${styles.container} ${styles.faqGrid}`}>
            <div>
              <span className={styles.kicker}>Questions</span>
              <h2 className={styles.sectionTitle}>
                Plain engineering answers.
                <span className={styles.sectionTitleMuted}>No buzzwords.</span>
              </h2>
            </div>

            <div className={styles.faqList}>
              {FAQ_ITEMS.map((item) => (
                <details key={item.id} className={styles.faqItem}>
                  <summary className={styles.faqSummary}>
                    <span>{item.q}</span>
                    <span className={styles.faqPlus} aria-hidden="true">
                      +
                    </span>
                  </summary>
                  <p className={styles.faqAnswer}>{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Closing CTA */}
        <section className={styles.ctaBand}>
          <div className={styles.container}>
            <h2 className={styles.ctaTitle}>
              Open the canvas.
              <span className={styles.sectionTitleMuted}>Drop a photo or stress 100k nodes.</span>
            </h2>
            <div className={styles.heroActions}>
              <a
                href="/canvas?preset=shader-lab"
                className={`${styles.primaryBtn} ${styles.primaryBtnLg}`}
                onClick={(e) => handleOpenLink(e, 'shader-lab')}
              >
                Launch Shader Lab →
              </a>
              <a
                href="https://github.com/ieuforu/vellum"
                target="_blank"
                rel="noreferrer"
                className={styles.secondaryBtn}
              >
                Star on GitHub ↗
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className={`${styles.container} ${styles.footer}`}>
        <span>VELLUM · MIT LICENSE · BUILT BY IEUFORU</span>
        <div className={styles.footerLinks}>
          <a href="/canvas" onClick={(e) => handleOpenLink(e, 'shader-lab')}>
            Canvas
          </a>
          <a href="https://github.com/ieuforu/vellum" target="_blank" rel="noreferrer">
            GitHub
          </a>
          <a href="https://selena.ink/moments/" target="_blank" rel="noreferrer">
            Moments
          </a>
          <a href="https://selena.ink/" target="_blank" rel="noreferrer">
            selena.ink
          </a>
        </div>
      </footer>
    </div>
  )
}
