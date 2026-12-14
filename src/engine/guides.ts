import type { Rect, SnapGuide } from './types'

export interface SnapResult {
  dx: number
  dy: number
  guides: SnapGuide[]
}

/**
 * Computes Figma-like magnetic snap adjustments and alignment guides against nearby candidate nodes.
 */
export function computeSmartGuides(
  dragBounds: Rect,
  candidates: readonly number[],
  selectedSet: ReadonlySet<number>,
  xs: Float32Array,
  ys: Float32Array,
  ws: Float32Array,
  hs: Float32Array,
  thresholdWorld: number,
): SnapResult {
  const dragLeft = dragBounds.minX
  const dragRight = dragBounds.maxX
  const dragCenterX = (dragLeft + dragRight) * 0.5
  const dragTop = dragBounds.minY
  const dragBottom = dragBounds.maxY
  const dragCenterY = (dragTop + dragBottom) * 0.5

  let bestDx = thresholdWorld + 1
  let snapXCoord = 0
  let snapXFrom = dragTop
  let snapXTo = dragBottom
  let foundX = false

  let bestDy = thresholdWorld + 1
  let snapYCoord = 0
  let snapYFrom = dragLeft
  let snapYTo = dragRight
  let foundY = false

  const dragXs = [dragLeft, dragCenterX, dragRight]
  const dragYs = [dragTop, dragCenterY, dragBottom]

  const limit = Math.min(candidates.length, 320)
  for (let i = 0; i < limit; i++) {
    const idx = candidates[i]!
    if (selectedSet.has(idx)) continue

    const nx = xs[idx]!
    const ny = ys[idx]!
    const nw = ws[idx]!
    const nh = hs[idx]!
    const nRight = nx + nw
    const nBottom = ny + nh
    const nCenterX = nx + nw * 0.5
    const nCenterY = ny + nh * 0.5

    const candXs = [nx, nCenterX, nRight]
    for (let a = 0; a < 3; a++) {
      for (let b = 0; b < 3; b++) {
        const diff = candXs[b]! - dragXs[a]!
        const abs = Math.abs(diff)
        if (abs <= thresholdWorld && abs < Math.abs(bestDx)) {
          bestDx = diff
          snapXCoord = candXs[b]!
          snapXFrom = Math.min(dragTop, ny) - 18
          snapXTo = Math.max(dragBottom, nBottom) + 18
          foundX = true
        }
      }
    }

    const candYs = [ny, nCenterY, nBottom]
    for (let a = 0; a < 3; a++) {
      for (let b = 0; b < 3; b++) {
        const diff = candYs[b]! - dragYs[a]!
        const abs = Math.abs(diff)
        if (abs <= thresholdWorld && abs < Math.abs(bestDy)) {
          bestDy = diff
          snapYCoord = candYs[b]!
          snapYFrom = Math.min(dragLeft, nx) - 18
          snapYTo = Math.max(dragRight, nRight) + 18
          foundY = true
        }
      }
    }
  }

  const guides: SnapGuide[] = []
  if (foundX) {
    guides.push({
      orientation: 'v',
      coord: snapXCoord,
      from: snapXFrom,
      to: snapXTo,
    })
  }
  if (foundY) {
    guides.push({
      orientation: 'h',
      coord: snapYCoord,
      from: snapYFrom,
      to: snapYTo,
    })
  }

  return {
    dx: foundX ? bestDx : 0,
    dy: foundY ? bestDy : 0,
    guides,
  }
}
