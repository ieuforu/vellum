import { useEffect, useRef } from 'react'

import type { CanvasTool, NodeKind } from '#/engine/types'

import {
  CardAddIcon,
  ConnectIcon,
  CursorIcon,
  FitIcon,
  HandIcon,
  ImageIcon,
  PenIcon,
  RedoIcon,
  UndoIcon,
} from './Icons'

import styles from './Studio.module.css'

interface StudioToolbarProps {
  tool: CanvasTool
  zoom: number
  canUndo: boolean
  canRedo: boolean
  onSelectTool: (tool: CanvasTool) => void
  onSpawnNode: (kind: NodeKind) => void
  onPickImages: () => void
  onUndo: () => void
  onRedo: () => void
  onZoomIn: () => void
  onZoomOut: () => void
  onResetZoom: () => void
  onFit: () => void
}

const FOCUSGROUP_PROPS = { focusgroup: 'toolbar wrap' } as Record<string, string>

export function StudioToolbar({
  tool,
  zoom,
  canUndo,
  canRedo,
  onSelectTool,
  onSpawnNode,
  onPickImages,
  onUndo,
  onRedo,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onFit,
}: StudioToolbarProps) {
  const barRef = useRef<HTMLDivElement | null>(null)

  // Install roving-tabindex fallback only when native HTML focusgroup is unavailable
  useEffect(() => {
    const bar = barRef.current
    if (!bar || 'focusGroup' in HTMLElement.prototype) return

    const getItems = () => Array.from(bar.querySelectorAll<HTMLButtonElement>('button'))
    const items = getItems()
    items.forEach((btn, i) => {
      btn.tabIndex = i === 0 ? 0 : -1
    })

    const onFocusIn = (event: FocusEvent) => {
      const target = event.target
      if (!(target instanceof HTMLButtonElement)) return
      const currentItems = getItems()
      if (!currentItems.includes(target)) return
      currentItems.forEach((btn) => {
        btn.tabIndex = btn === target ? 0 : -1
      })
    }

    const onKeyDown = (event: KeyboardEvent) => {
      const currentItems = getItems()
      const idx = currentItems.indexOf(document.activeElement as HTMLButtonElement)
      if (idx === -1) return

      const rtl = getComputedStyle(bar).direction === 'rtl'
      let nextIdx = -1
      if (event.key === 'ArrowRight') {
        nextIdx = (idx + (rtl ? -1 : 1) + currentItems.length) % currentItems.length
      } else if (event.key === 'ArrowLeft') {
        nextIdx = (idx + (rtl ? 1 : -1) + currentItems.length) % currentItems.length
      } else if (event.key === 'Home') {
        nextIdx = 0
      } else if (event.key === 'End') {
        nextIdx = currentItems.length - 1
      }

      if (nextIdx !== -1) {
        event.preventDefault()
        const target = currentItems[nextIdx]
        if (target) {
          currentItems.forEach((btn) => {
            btn.tabIndex = btn === target ? 0 : -1
          })
          target.focus()
        }
      }
    }

    bar.addEventListener('focusin', onFocusIn)
    bar.addEventListener('keydown', onKeyDown)
    return () => {
      bar.removeEventListener('focusin', onFocusIn)
      bar.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  return (
    <div className={styles.toolbarWrap}>
      <div
        ref={barRef}
        role="toolbar"
        aria-label="Canvas tools"
        aria-controls="vellum-stage"
        className={styles.toolbar}
        {...FOCUSGROUP_PROPS}
      >
        <div role="group" aria-label="Interaction mode" className={styles.toolbarGroup}>
          <button
            type="button"
            className={styles.toolBtn}
            aria-label="Select tool (V)"
            aria-pressed={tool === 'select'}
            title="Select & Drag (V)"
            onClick={() => onSelectTool('select')}
          >
            <CursorIcon />
            <span>Select</span>
            <span className={styles.kbd}>V</span>
          </button>

          <button
            type="button"
            className={styles.toolBtn}
            aria-label="Hand pan tool (H)"
            aria-pressed={tool === 'pan'}
            title="Pan Canvas (H or Space)"
            onClick={() => onSelectTool('pan')}
          >
            <HandIcon />
            <span>Pan</span>
            <span className={styles.kbd}>H</span>
          </button>

          <button
            type="button"
            className={styles.toolBtn}
            aria-label="Place new card (N)"
            aria-pressed={tool === 'card'}
            title="Click canvas to place card (N)"
            onClick={() => onSelectTool('card')}
          >
            <CardAddIcon />
            <span>Card</span>
            <span className={styles.kbd}>N</span>
          </button>

          <button
            type="button"
            className={styles.toolBtn}
            aria-label="Connect nodes with Bezier edge (C)"
            aria-pressed={tool === 'connect'}
            title="Drag from node to node to connect (C)"
            onClick={() => onSelectTool('connect')}
          >
            <ConnectIcon />
            <span>Connect</span>
            <span className={styles.kbd}>C</span>
          </button>

          <button
            type="button"
            className={styles.toolBtn}
            aria-label="Freehand GPU ink brush (D)"
            aria-pressed={tool === 'draw'}
            title="Freehand GPU Ink (D)"
            onClick={() => onSelectTool('draw')}
          >
            <PenIcon />
            <span>Draw</span>
            <span className={styles.kbd}>D</span>
          </button>
        </div>

        <span role="separator" aria-orientation="vertical" className={styles.toolbarSeparator} />

        <div role="group" aria-label="Quick insert" className={styles.toolbarGroup}>
          <button
            type="button"
            className={styles.toolBtn}
            title="Import local image (or drag-drop / Cmd+V)"
            onClick={onPickImages}
          >
            <ImageIcon />
            <span>Image</span>
          </button>
          <button
            type="button"
            className={styles.toolBtn}
            title="Insert sticky note"
            onClick={() => onSpawnNode('note')}
          >
            + Note
          </button>
        </div>

        <span role="separator" aria-orientation="vertical" className={styles.toolbarSeparator} />

        <div role="group" aria-label="History" className={styles.toolbarGroup}>
          <button
            type="button"
            className={styles.toolBtn}
            aria-label="Undo (Cmd+Z)"
            aria-disabled={!canUndo}
            title="Undo (⌘Z)"
            onClick={() => {
              if (canUndo) onUndo()
            }}
          >
            <UndoIcon />
          </button>
          <button
            type="button"
            className={styles.toolBtn}
            aria-label="Redo (Cmd+Shift+Z)"
            aria-disabled={!canRedo}
            title="Redo (⌘⇧Z)"
            onClick={() => {
              if (canRedo) onRedo()
            }}
          >
            <RedoIcon />
          </button>
        </div>

        <span role="separator" aria-orientation="vertical" className={styles.toolbarSeparator} />

        <div role="group" aria-label="Viewport zoom" className={styles.toolbarGroup}>
          <button
            type="button"
            className={styles.toolBtn}
            aria-label="Zoom out"
            title="Zoom out (⌘-)"
            onClick={onZoomOut}
          >
            −
          </button>
          <button
            type="button"
            className={styles.toolBtn}
            aria-label="Reset zoom"
            title="Reset viewport (⌘0)"
            onClick={onResetZoom}
          >
            <span className={styles.zoomReadout}>{Math.round(zoom * 100)}%</span>
          </button>
          <button
            type="button"
            className={styles.toolBtn}
            aria-label="Zoom in"
            title="Zoom in (⌘+)"
            onClick={onZoomIn}
          >
            +
          </button>
          <button
            type="button"
            className={styles.toolBtn}
            aria-label="Fit scene or selection (F)"
            title="Fit view (F)"
            onClick={onFit}
          >
            <FitIcon />
          </button>
        </div>
      </div>
    </div>
  )
}
