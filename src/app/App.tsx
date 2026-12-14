import { useEffect } from 'react'

import { ErrorBoundary } from '#/components/ui/ErrorBoundary'
import { Toaster } from '#/components/ui/toast'
import { StudioWorkspace } from '#/features/studio/StudioWorkspace'
import { applySchemeMeta, getStoredScheme } from '#/lib/theme'

export function App() {
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'color-scheme' || event.key === null) {
        applySchemeMeta(getStoredScheme())
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  return (
    <ErrorBoundary
      fallback={({ error, reset }) => (
        <div
          style={{
            display: 'grid',
            placeItems: 'center',
            minHeight: '100dvh',
            padding: '24px',
            fontFamily: 'var(--font-mono)',
          }}
        >
          <div style={{ maxWidth: 440, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <strong>Vellum Canvas Error</strong>
            <p style={{ margin: 0, opacity: 0.78, fontSize: 13 }}>{error.message}</p>
            <button
              type="button"
              onClick={reset}
              style={{ alignSelf: 'flex-start', padding: '6px 12px' }}
            >
              Reload Canvas
            </button>
          </div>
        </div>
      )}
    >
      <StudioWorkspace />
      <Toaster />
    </ErrorBoundary>
  )
}
