import { useEffect, useState } from 'react'

import type { PresetId } from '#/engine/types'

import { BentoDotArt, HeroSculptureCanvas, HorizonDotCanvas } from './DotArt'
import {
  CULL_SHADER_SNIPPET,
  FAQ_ITEMS,
  HERO_METRICS,
  SHOWCASE_SLIDES,
  TRACE_EVENTS,
} from './LandingData'

import styles from './Landing.module.css'

interface LandingPageProps {
  onOpenCanvas: (preset?: PresetId) => void
}

const FRAME_BUDGET_ROWS = [
  { id: 'cull', label: 'WGSL Compute Frustum Culling', share: '0.42 ms · 18%' },
  { id: 'dag', label: 'Zero-Copy VRAM Shader Passes', share: '1.04 ms · 44%' },
  { id: 'sdf', label: 'Instanced SDF Cards & Shadows', share: '0.69 ms · 29%' },
  { id: 'cpu', label: 'CPU Uniform & Indirect Submit', share: '0.20 ms · 9%' },
] as const

export function LandingPage({ onOpenCanvas }: LandingPageProps) {
  const [slideId, setSlideId] = useState<PresetId>('shader-lab')
  const [nodeScale, setNodeScale] = useState<number>(64_000)
  const [tick, setTick] = useState<number>(0)

  // Subtle ticking live telemetry counter on the Hero sculpture card
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) return
    const timer = window.setInterval(() => {
      setTick((prev) => (prev + 1) % 9999)
    }, 1100)
    return () => window.clearInterval(timer)
  }, [])

  const activeSlide = SHOWCASE_SLIDES.find((slide) => slide.id === slideId) ?? SHOWCASE_SLIDES[0]!

  const sliderRatio = (nodeScale - 1_000) / (100_000 - 1_000)
  const webgpuCpuMs = (0.14 + sliderRatio * 0.08).toFixed(2)
  const canvas2dFps = Math.max(4, Math.round(115 / (1 + sliderRatio * 18)))
  const liveFrameNo = (21_408_120 + tick).toLocaleString('en-US')
  const frameFrac = String((420 + ((tick * 17) % 520)) % 999).padStart(3, '0')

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
            <span className={styles.brandMark} aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
              <i />
              <i />
              <i />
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
          </a>

          <nav className={styles.nav} aria-label="Primary sections">
            <a href="#engine">Engine</a>
            <a href="#pipeline">Pipeline</a>
            <a href="#preview">Showcase</a>
            <a href="#wgsl">WGSL</a>
            <a href="#faq">FAQ</a>
          </nav>

          <div className={styles.headerActions}>
            <a
              href="https://github.com/ieuforu/vellum"
              target="_blank"
              rel="noreferrer"
              className={styles.navLink}
            >
              GitHub
            </a>
            <a
              href="/canvas?preset=shader-lab"
              className={styles.btnLight}
              onClick={(e) => handleOpenLink(e, 'shader-lab')}
            >
              Open canvas
            </a>
          </div>
        </div>
      </header>

      <main>
        {/* 01. Sculptural Hero */}
        <section className={styles.hero}>
          <div className={`${styles.container} ${styles.heroHeader}`}>
            <h1 className={styles.heroTitle}>
              Your canvas, running at 120fps.
              <span className={styles.heroTitleMuted}>Straight on WebGPU.</span>
            </h1>

            <p className={styles.heroSubtitle}>
              Draw, cull, and chain live WGSL shaders across 100,000 nodes from a zero-dependency
              engine built directly on the browser GPU.
            </p>

            <div className={styles.heroButtons}>
              <a
                href="/canvas?preset=shader-lab"
                className={`${styles.btnLight} ${styles.btnLightLg}`}
                onClick={(e) => handleOpenLink(e, 'shader-lab')}
              >
                Launch Shader Lab
              </a>
              <a
                href="/canvas?preset=stress-100k"
                className={styles.btnDark}
                onClick={(e) => handleOpenLink(e, 'stress-100k')}
              >
                Run 100k Stress Test
              </a>
            </div>
          </div>

          <div className={styles.container}>
            <div className={styles.sculptureStage}>
              <HeroSculptureCanvas className={styles.sculptureCanvas} />

              <div className={styles.heroCard}>
                <div className={styles.heroCardHead}>
                  <span className={styles.heroCardKicker}>WEBGPU SCENE GRAPH</span>
                  <span className={styles.heroCardPill}>120.0 FPS</span>
                </div>
                <div className={styles.heroCardMetric}>
                  100,000
                  <span className={styles.heroCardMetricMuted}>.{frameFrac}</span>
                </div>
                <div className={styles.heroCardRow}>
                  <span>Compute culled</span>
                  <span className={styles.heroCardRowValue}>98.4% · 0.20ms CPU</span>
                </div>
                <div className={styles.heroCardBtns}>
                  <a
                    href="/canvas?preset=shader-lab"
                    className={styles.btnLight}
                    onClick={(e) => handleOpenLink(e, 'shader-lab')}
                  >
                    Shader Lab
                  </a>
                  <a
                    href="/canvas?preset=stress-100k"
                    className={styles.btnDark}
                    onClick={(e) => handleOpenLink(e, 'stress-100k')}
                  >
                    100k X-Ray
                  </a>
                </div>
              </div>
            </div>

            <p className={styles.heroProof}>
              <strong>Zero rendering dependencies · MIT open source.</strong> Driving 107 spatial
              Polaroids in production at selena.ink/moments.
            </p>

            <div className={styles.metricsBar}>
              {HERO_METRICS.map((item) => (
                <div key={item.id} className={styles.metricItem}>
                  <strong className={styles.metricValue}>{item.value}</strong>
                  <span className={styles.metricLabel}>{item.label}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 02. Sculptural 2+3 Bento Grid */}
        <section className={styles.section} id="engine">
          <div className={styles.container}>
            <div className={styles.sectionTop}>
              <div>
                <span className={styles.kicker}>One Engine</span>
                <h2 className={styles.sectionTitle}>
                  Cull, shade, edit and export.
                  <span className={styles.sectionTitleMuted}>On the same GPU frame.</span>
                </h2>
              </div>
              <p className={styles.sectionDesc}>
                Nodes you are not looking at never hit the vertex stage, and nodes you edit stay
                razor crisp at 1600% Retina zoom.
              </p>
            </div>

            <div className={styles.bentoRowTop}>
              {/* Top-Left: 1600% Retina SDF Pillar */}
              <article className={styles.bentoCard}>
                <div className={styles.bentoArtWrap}>
                  <div className={styles.artOverlayTopLeft}>
                    <span className={styles.chip}>WebGPU</span>
                    <span className={`${styles.chip} ${styles.chipMuted}`}>Canvas 2D</span>
                  </div>
                  <BentoDotArt kind="pillar" className={styles.bentoCanvas} />
                  <div className={styles.artBigStat}>
                    <strong>
                      1600<em>%</em>
                    </strong>
                    <span>0.0px blur · Hybrid DOM on double-click</span>
                  </div>
                </div>
                <span className={styles.bentoKicker}>Typography &amp; SDF</span>
                <h3 className={styles.bentoTitle}>Cards that stay sharp at any zoom.</h3>
                <p className={styles.bentoCopy}>
                  Analytic signed-distance card borders and soft shadows render straight in WGSL,
                  while native DOM inputs mount only when you double-click to edit.
                </p>
              </article>

              {/* Top-Right: Compute Frustum with Reticle & Callouts */}
              <article className={styles.bentoCard}>
                <div className={styles.bentoArtWrap}>
                  <div className={styles.artOverlayTopLeft}>
                    <span className={styles.kicker}>GPU COMPUTE CULLING</span>
                  </div>
                  <BentoDotArt kind="frustum" className={styles.bentoCanvas} />
                  <div className={styles.calloutA}>
                    <span className={styles.chip}>98.4% culled</span>
                    <span className={styles.calloutLine} aria-hidden="true" />
                  </div>
                  <div className={styles.calloutB}>
                    <span className={styles.chip}>0 CPU readback</span>
                    <span className={styles.calloutLine} aria-hidden="true" />
                  </div>
                  <div className={styles.reticleBox} aria-hidden="true">
                    <span className={`${styles.reticleCorner} ${styles.rcTL}`} />
                    <span className={`${styles.reticleCorner} ${styles.rcTR}`} />
                    <span className={`${styles.reticleCorner} ${styles.rcBL}`} />
                    <span className={`${styles.reticleCorner} ${styles.rcBR}`} />
                  </div>
                </div>
                <span className={styles.bentoKicker}>Indirect Draw</span>
                <h3 className={styles.bentoTitle}>
                  The GPU rejects off-screen nodes.
                  <br />
                  Nobody waits on JavaScript.
                </h3>
                <p className={styles.bentoCopy}>
                  A 64-thread compute kernel packs visible instances atomically into an indirect
                  draw buffer—holding 0.2ms CPU across 100,000 cards.
                </p>
              </article>
            </div>

            <div className={styles.bentoRowBot}>
              {/* Bottom-Left: Tilted Halftone Shader Card */}
              <article className={styles.bentoCard}>
                <div className={styles.bentoArtWrapSm}>
                  <BentoDotArt kind="card" className={styles.bentoCanvas} />
                  <span className={`${styles.chip} ${styles.cardBadgeFloat}`}>0.24ms · WGSL</span>
                </div>
                <span className={styles.bentoKicker}>Shader Lab</span>
                <h3 className={styles.bentoTitle}>Chain filters in VRAM.</h3>
                <p className={styles.bentoCopy}>
                  Sobel Ink Wash, 31° Halftone, Liquid Glass, 35mm Chromatic Film, and 4×4 Bayer
                  Dither wired live with zero copies.
                </p>
              </article>

              {/* Bottom-Center: Interactive 100k Node Scale Sphere + Slider */}
              <article className={styles.bentoCard}>
                <div className={styles.bentoArtWrapSm}>
                  <BentoDotArt
                    kind="sphere"
                    intensity={sliderRatio}
                    className={styles.bentoCanvas}
                  />
                </div>
                <div className={styles.sliderDock}>
                  <div className={styles.sliderRow}>
                    <span>Nodes in scene</span>
                    <strong>{nodeScale.toLocaleString('en-US')}</strong>
                  </div>
                  <input
                    type="range"
                    min={1_000}
                    max={100_000}
                    step={1_000}
                    value={nodeScale}
                    aria-label="Simulate scene node count"
                    className={styles.sliderInput}
                    onChange={(e) => setNodeScale(Number(e.target.value))}
                  />
                  <div className={styles.sliderReadout}>
                    <span className={styles.sliderBig}>{webgpuCpuMs} ms</span>
                    <span className={styles.sliderCompare}>
                      WebGPU 120fps · 2D ~{canvas2dFps}fps
                    </span>
                  </div>
                </div>
                <span className={styles.bentoKicker}>Benchmark</span>
                <h3 className={styles.bentoTitle}>Stress 100k nodes live.</h3>
                <p className={styles.bentoCopy}>
                  Toggle between WebGPU, Canvas 2D, and DOM on the exact same viewport to watch the
                  frame delta in real time.
                </p>
              </article>

              {/* Bottom-Right: Production Proof Signal Arc */}
              <article className={styles.bentoCard}>
                <div className={styles.bentoArtWrapSm}>
                  <span className={`${styles.chip} ${styles.arcPillTop}`}>107 photos in prod</span>
                  <BentoDotArt kind="arc" className={styles.bentoCanvas} />
                  <span className={`${styles.chip} ${styles.arcPillLeft}`}>WebGPU</span>
                  <span className={`${styles.chip} ${styles.arcPillRight}`}>Canvas 2D</span>
                </div>
                <span className={styles.bentoKicker}>Production</span>
                <h3 className={styles.bentoTitle}>Powers selena.ink/moments.</h3>
                <p className={styles.bentoCopy}>
                  Already shipping in production with a 128-slot texture array, spring stacks, and
                  automatic Canvas 2D fallback.
                </p>
                <a
                  href="https://selena.ink/moments/"
                  target="_blank"
                  rel="noreferrer"
                  className={styles.inlineAction}
                >
                  Open spatial gallery →
                </a>
              </article>
            </div>
          </div>
        </section>

        {/* 03. Transparency & Live Frame Pipeline Checkerboard */}
        <section className={styles.section} id="pipeline">
          <div className={styles.container}>
            <div className={styles.sectionTop}>
              <div>
                <span className={styles.kicker}>Transparency</span>
                <h2 className={styles.sectionTitle}>
                  Know where every millisecond goes.
                  <span className={styles.sectionTitleMuted}>Right now.</span>
                </h2>
              </div>
              <p className={styles.sectionDesc}>
                Three things you can inspect on any frame inside Vellum&apos;s X-Ray HUD—no hidden
                scene-graph overhead.
              </p>
            </div>

            <div className={styles.checker}>
              {/* 01 Left Copy */}
              <div className={styles.checkerCell}>
                <span className={styles.crossTick} aria-hidden="true">
                  +
                </span>
                <span className={styles.kicker}>01 / Frame Budget</span>
                <h3 className={styles.bentoTitle}>Every pass has a measured cost.</h3>
                <p className={styles.bentoCopy}>
                  On Apple Silicon Metal 3, a full 100,000-node frame finishes in 2.35ms on the GPU
                  and 0.20ms on the CPU—leaving over 70% headroom inside a 120Hz budget.
                </p>
                <a
                  href="/canvas?preset=stress-100k"
                  className={styles.inlineAction}
                  onClick={(e) => handleOpenLink(e, 'stress-100k')}
                >
                  Open 100k X-Ray telemetry →
                </a>
              </div>

              {/* 01 Right Segmented Vault Card */}
              <div className={`${styles.checkerCell} ${styles.checkerDotField}`}>
                <span className={styles.crossTick} aria-hidden="true">
                  +
                </span>
                <div className={styles.vaultPanel}>
                  <div className={styles.vaultHead}>
                    <span>120HZ FRAME BUDGET</span>
                    <strong>2.35 ms / 8.33 ms</strong>
                  </div>
                  <div className={styles.segBar} aria-hidden="true">
                    <span />
                    <span />
                    <span />
                    <span />
                  </div>
                  <div className={styles.vaultRows}>
                    {FRAME_BUDGET_ROWS.map((row) => (
                      <div key={row.id} className={styles.vaultRow}>
                        <span>{row.label}</span>
                        <span>{row.share}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* 02 Left Live Hardware Feed */}
              <div className={`${styles.checkerCell} ${styles.checkerDotField}`}>
                <span className={styles.crossTick} aria-hidden="true">
                  +
                </span>
                <div className={styles.feedPanel}>
                  <div className={styles.vaultHead}>
                    <span>LIVE PIPELINE</span>
                    <span>FRAME {liveFrameNo}</span>
                  </div>
                  <div className={styles.feedRows}>
                    {TRACE_EVENTS.map((ev, idx) => (
                      <div key={ev.id} className={styles.feedRow}>
                        <span className={styles.feedTs}>{ev.ts}</span>
                        <span>{ev.stage}</span>
                        <span>{ev.metric}</span>
                        <span>
                          {ev.note}
                          {idx === TRACE_EVENTS.length - 1 ? (
                            <span className={styles.feedCursor} aria-hidden="true" />
                          ) : null}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* 02 Right Copy */}
              <div className={styles.checkerCell}>
                <span className={styles.crossTick} aria-hidden="true">
                  +
                </span>
                <span className={styles.kicker}>02 / Zero React Re-Renders</span>
                <h3 className={styles.bentoTitle}>Every gesture runs outside the UI tree.</h3>
                <p className={styles.bentoCopy}>
                  Pan, wheel zoom, inertia, and dragging stay strictly inside VellumEngine&apos;s
                  requestAnimationFrame loop. React only subscribes to coarse HUD snapshots via
                  useSyncExternalStore.
                </p>
                <a
                  href="/canvas?preset=shader-lab"
                  className={styles.inlineAction}
                  onClick={(e) => handleOpenLink(e, 'shader-lab')}
                >
                  Try Shader Lab live →
                </a>
              </div>

              {/* 03 Full-width Interactive Real Capture Inspector */}
              <div className={`${styles.checkerCell} ${styles.checkerFull}`} id="preview">
                <span className={styles.crossTick} aria-hidden="true">
                  +
                </span>
                <div className={styles.previewHeader}>
                  <div>
                    <span className={styles.kicker}>03 / Real Captures</span>
                    <h3 className={styles.bentoTitle}>Inspect the live workspace.</h3>
                  </div>
                  <div className={styles.previewTabs} role="group" aria-label="Workspace captures">
                    {SHOWCASE_SLIDES.map((slide) => (
                      <button
                        key={slide.id}
                        type="button"
                        className={styles.previewTab}
                        aria-pressed={slide.id === activeSlide.id}
                        onClick={() => setSlideId(slide.id)}
                      >
                        {slide.index} · {slide.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  className={styles.previewFrame}
                  aria-label={`${activeSlide.ctaLabel} in interactive canvas`}
                  onClick={() => onOpenCanvas(activeSlide.id)}
                >
                  <img
                    src={activeSlide.image}
                    alt={activeSlide.alt}
                    width={1600}
                    height={1000}
                    loading="lazy"
                    decoding="async"
                    className={styles.previewImg}
                  />
                </button>

                <div className={styles.previewCaptionRow}>
                  <span>
                    {activeSlide.caption} ({activeSlide.metrics})
                  </span>
                  <a
                    href={`/canvas?preset=${activeSlide.id}`}
                    className={styles.inlineAction}
                    onClick={(e) => handleOpenLink(e, activeSlide.id)}
                  >
                    {activeSlide.ctaLabel} →
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 04. Full-Bleed Dot-Matrix Compute Horizon + Floating WGSL Kernel */}
        <section className={styles.horizonSection} id="wgsl">
          <div className={`${styles.container} ${styles.horizonHero}`}>
            <span className={styles.kicker}>For Builders</span>
            <h2 className={styles.sectionTitle}>
              Read the entire GPU kernel.
              <span className={styles.sectionTitleMuted}>In one screen.</span>
            </h2>
            <p className={styles.heroSubtitle}>
              Engine core stays 100% framework-neutral—no React, no DOM assumptions, just flat
              TypedArrays and raw WGSL shaders.
            </p>
            <div className={styles.heroButtons}>
              <a
                href="/canvas?preset=shader-lab"
                className={`${styles.btnLight} ${styles.btnLightLg}`}
                onClick={(e) => handleOpenLink(e, 'shader-lab')}
              >
                Launch Canvas
              </a>
              <a
                href="https://github.com/ieuforu/vellum"
                target="_blank"
                rel="noreferrer"
                className={styles.btnDark}
              >
                Read source on GitHub
              </a>
            </div>
          </div>

          <div className={styles.horizonStage}>
            <div className={styles.horizonBg}>
              <HorizonDotCanvas className={styles.horizonCanvas} />
            </div>

            <div className={styles.codeCard}>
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
                  <strong>53 lines</strong>
                  <span>Complete GPU frustum kernel</span>
                </div>
                <div className={styles.codeSpec}>
                  <strong>64 threads</strong>
                  <span>Per WebGPU compute workgroup</span>
                </div>
                <div className={styles.codeSpec}>
                  <strong>MIT</strong>
                  <span>Zero external render packages</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 05. Questions */}
        <section className={styles.faqSection} id="faq">
          <div className={`${styles.container} ${styles.faqGrid}`}>
            <div>
              <span className={styles.kicker}>Questions</span>
              <h2 className={styles.sectionTitle}>
                Plain answers.
                <span className={styles.sectionTitleMuted}>No small print.</span>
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
      </main>

      <footer className={`${styles.container} ${styles.footer}`}>
        <span>VELLUM · RAW WEBGPU CANVAS ENGINE · BUILT BY IEUFORU</span>
        <div className={styles.footerLinks}>
          <a href="/canvas?preset=shader-lab" onClick={(e) => handleOpenLink(e, 'shader-lab')}>
            Shader Lab
          </a>
          <a href="/canvas?preset=stress-100k" onClick={(e) => handleOpenLink(e, 'stress-100k')}>
            100k Stress
          </a>
          <a href="https://github.com/ieuforu/vellum" target="_blank" rel="noreferrer">
            GitHub
          </a>
          <a href="https://selena.ink/moments/" target="_blank" rel="noreferrer">
            Moments
          </a>
        </div>
      </footer>
    </div>
  )
}
