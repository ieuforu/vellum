import { useId, useRef, useState } from 'react'

import type { EditingNodeSnapshot } from '#/engine/types'

import styles from './Studio.module.css'

interface HybridNodeEditorProps {
  node: EditingNodeSnapshot
  onCommit: (title: string, body: string) => void
  onCancel: () => void
}

/**
 * 1% Hybrid DOM focused editor mounted precisely over the GPU card's screen rectangle.
 * Implements IME-safe Enter submission (isComposing + keyCode 229 + Safari timestamp window).
 */
export function HybridNodeEditor({ node, onCommit, onCancel }: HybridNodeEditorProps) {
  const [title, setTitle] = useState(node.title)
  const [body, setBody] = useState(node.body)
  const lastCompositionEndAt = useRef<number | null>(null)
  const formRef = useRef<HTMLFormElement | null>(null)
  const titleId = useId()
  const bodyId = useId()

  const isImeConfirming = (event: React.KeyboardEvent): boolean => {
    const native = event.nativeEvent
    if (native.isComposing || native.keyCode === 229) return true
    if (
      lastCompositionEndAt.current !== null &&
      Math.abs(native.timeStamp - lastCompositionEndAt.current) < 50
    ) {
      return true
    }
    return false
  }

  const handleCompositionEnd = (event: React.CompositionEvent) => {
    lastCompositionEndAt.current = event.nativeEvent.timeStamp
  }

  const handleTitleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      onCancel()
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      if (isImeConfirming(event)) return
      formRef.current?.requestSubmit()
    }
  }

  const handleBodyKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      onCancel()
      return
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      if (isImeConfirming(event)) return
      formRef.current?.requestSubmit()
    }
  }

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    onCommit(title, body)
  }

  // Clamp visible editor size while preserving exact top-left world anchor
  const width = Math.max(260, Math.min(460, node.screenW))
  const height = Math.max(176, Math.min(340, node.screenH))
  const left = Math.max(12, Math.min(window.innerWidth - width - 12, node.screenX))
  const top = Math.max(58, Math.min(window.innerHeight - height - 76, node.screenY))

  return (
    <form
      ref={formRef}
      data-hybrid-editor="true"
      className={styles.hybridOverlay}
      style={{ left, top, width, height }}
      onSubmit={handleSubmit}
      aria-label={`Edit card ${node.index + 1}`}
    >
      <div className={styles.hybridHeader}>
        <span>HYBRID DOM · #{node.index + 1}</span>
        <span>IME-SAFE</span>
      </div>

      <label htmlFor={titleId} className={styles.srOnly}>
        Card title
      </label>
      <input
        id={titleId}
        type="text"
        className={styles.hybridTitleInput}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onCompositionEnd={handleCompositionEnd}
        onKeyDown={handleTitleKeyDown}
        placeholder="Card title"
        autoFocus
      />

      {node.kind !== 'frame' ? (
        <>
          <label htmlFor={bodyId} className={styles.srOnly}>
            Card body
          </label>
          <textarea
            id={bodyId}
            className={styles.hybridBodyInput}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onCompositionEnd={handleCompositionEnd}
            onKeyDown={handleBodyKeyDown}
            placeholder="Write notes (Shift+Enter for newline, Enter to commit)…"
          />
        </>
      ) : null}

      <div className={styles.hybridActions}>
        <span>Enter save · Shift+Enter newline</span>
        <div className={styles.hybridActionBtns}>
          <button type="button" className={styles.hybridCancel} onClick={onCancel}>
            Esc
          </button>
          <button type="submit" className={styles.hybridSubmit}>
            Save
          </button>
        </div>
      </div>
    </form>
  )
}
