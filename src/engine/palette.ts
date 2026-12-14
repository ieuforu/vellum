import type { AccentId, CanvasTheme, NodeKind } from './types'

export type Rgba = readonly [number, number, number, number]

export interface ThemePalette {
  bg: Rgba
  bgCss: string
  gridDot: Rgba
  gridDotCss: string
  cardFill: Rgba
  cardFillCss: string
  cardStroke: Rgba
  cardStrokeCss: string
  frameFill: Rgba
  frameFillCss: string
  frameStroke: Rgba
  frameStrokeCss: string
  noteFill: Rgba
  noteFillCss: string
  noteStroke: Rgba
  noteStrokeCss: string
  mediaFill: Rgba
  mediaFillCss: string
  selectedStroke: Rgba
  selectedStrokeCss: string
  hoverStroke: Rgba
  hoverStrokeCss: string
  titleCss: string
  subtitleCss: string
  bodyCss: string
  skeletonCss: string
  accents: Record<AccentId, Rgba>
  accentsCss: Record<AccentId, string>
  accentsSoftCss: Record<AccentId, string>
}

export const DARK_PALETTE: ThemePalette = {
  bg: [0.043, 0.051, 0.063, 1], // #0b0d10
  bgCss: '#0b0d10',
  gridDot: [0.68, 0.76, 0.84, 0.24],
  gridDotCss: 'rgba(173, 194, 214, 0.24)',
  cardFill: [0.086, 0.1, 0.122, 0.96], // #161a1f
  cardFillCss: '#161a1f',
  cardStroke: [0.88, 0.92, 0.96, 0.075],
  cardStrokeCss: 'rgba(224, 235, 245, 0.08)',
  frameFill: [0.075, 0.09, 0.11, 0.42],
  frameFillCss: 'rgba(19, 23, 28, 0.44)',
  frameStroke: [0.78, 0.84, 0.92, 0.09],
  frameStrokeCss: 'rgba(199, 214, 235, 0.1)',
  noteFill: [0.118, 0.112, 0.086, 0.97],
  noteFillCss: '#1e1c16',
  noteStroke: [0.92, 0.82, 0.56, 0.12],
  noteStrokeCss: 'rgba(235, 209, 143, 0.14)',
  mediaFill: [0.075, 0.088, 0.112, 0.98],
  mediaFillCss: '#13161c',
  selectedStroke: [0.38, 0.65, 0.98, 1],
  selectedStrokeCss: '#60a5fa',
  hoverStroke: [0.82, 0.86, 0.92, 0.26],
  hoverStrokeCss: 'rgba(209, 219, 235, 0.26)',
  titleCss: '#f1f5f9',
  subtitleCss: '#8fa0b2',
  bodyCss: '#bac6d4',
  skeletonCss: 'rgba(186, 198, 212, 0.18)',
  accents: {
    0: [0.58, 0.64, 0.72, 1],
    1: [0.12, 0.88, 0.6, 1], // Mint
    2: [0.98, 0.74, 0.26, 1], // Amber
    3: [0.35, 0.67, 1.0, 1], // Cobalt
    4: [0.98, 0.44, 0.56, 1], // Coral
  },
  accentsCss: {
    0: '#94a3b8',
    1: '#1fe099',
    2: '#fabd42',
    3: '#59abff',
    4: '#fa708f',
  },
  accentsSoftCss: {
    0: 'rgba(148, 163, 184, 0.14)',
    1: 'rgba(31, 224, 153, 0.14)',
    2: 'rgba(250, 189, 66, 0.15)',
    3: 'rgba(89, 171, 255, 0.14)',
    4: 'rgba(250, 112, 143, 0.15)',
  },
}

export const LIGHT_PALETTE: ThemePalette = {
  bg: [0.961, 0.965, 0.957, 1], // warm drafting vellum paper #f5f6f4
  bgCss: '#f5f6f4',
  gridDot: [0.18, 0.23, 0.27, 0.2],
  gridDotCss: 'rgba(46, 59, 69, 0.2)',
  cardFill: [1, 1, 1, 0.98],
  cardFillCss: '#ffffff',
  cardStroke: [0.08, 0.12, 0.16, 0.06],
  cardStrokeCss: 'rgba(20, 31, 41, 0.06)',
  frameFill: [0.925, 0.933, 0.94, 0.58],
  frameFillCss: 'rgba(236, 238, 240, 0.6)',
  frameStroke: [0.12, 0.16, 0.22, 0.075],
  frameStrokeCss: 'rgba(31, 41, 56, 0.08)',
  noteFill: [0.996, 0.982, 0.935, 0.99],
  noteFillCss: '#fefaef',
  noteStroke: [0.62, 0.48, 0.18, 0.11],
  noteStrokeCss: 'rgba(158, 122, 46, 0.12)',
  mediaFill: [0.99, 0.992, 0.996, 0.99],
  mediaFillCss: '#fcfdfe',
  selectedStroke: [0.15, 0.39, 0.92, 1],
  selectedStrokeCss: '#2563eb',
  hoverStroke: [0.15, 0.2, 0.28, 0.18],
  hoverStrokeCss: 'rgba(38, 51, 71, 0.18)',
  titleCss: '#0f172a',
  subtitleCss: '#64748b',
  bodyCss: '#334155',
  skeletonCss: 'rgba(51, 65, 85, 0.16)',
  accents: {
    0: [0.42, 0.48, 0.56, 1],
    1: [0.05, 0.68, 0.47, 1],
    2: [0.85, 0.52, 0.05, 1],
    3: [0.15, 0.48, 0.92, 1],
    4: [0.88, 0.24, 0.42, 1],
  },
  accentsCss: {
    0: '#6b7a8f',
    1: '#0dad78',
    2: '#d9850d',
    3: '#267aeb',
    4: '#e03d6b',
  },
  accentsSoftCss: {
    0: 'rgba(107, 122, 143, 0.12)',
    1: 'rgba(13, 173, 120, 0.12)',
    2: 'rgba(217, 133, 13, 0.13)',
    3: 'rgba(38, 122, 235, 0.12)',
    4: 'rgba(224, 61, 107, 0.12)',
  },
}

export function getPalette(theme: CanvasTheme): ThemePalette {
  return theme === 'light' ? LIGHT_PALETTE : DARK_PALETTE
}

export function getNodeColors(
  palette: ThemePalette,
  kind: NodeKind,
): { fill: Rgba; stroke: Rgba; fillCss: string; strokeCss: string } {
  if (kind === 'frame') {
    return {
      fill: palette.frameFill,
      stroke: palette.frameStroke,
      fillCss: palette.frameFillCss,
      strokeCss: palette.frameStrokeCss,
    }
  }
  if (kind === 'note') {
    return {
      fill: palette.noteFill,
      stroke: palette.noteStroke,
      fillCss: palette.noteFillCss,
      strokeCss: palette.noteStrokeCss,
    }
  }
  if (kind === 'media') {
    return {
      fill: palette.mediaFill,
      stroke: palette.cardStroke,
      fillCss: palette.mediaFillCss,
      strokeCss: palette.cardStrokeCss,
    }
  }
  return {
    fill: palette.cardFill,
    stroke: palette.cardStroke,
    fillCss: palette.cardFillCss,
    strokeCss: palette.cardStrokeCss,
  }
}
