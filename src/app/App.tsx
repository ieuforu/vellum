import { Suspense, lazy, useEffect, useState } from 'react'

import { ErrorBoundary } from '#/components/ui/ErrorBoundary'
import { Toaster } from '#/components/ui/toast'
import type { PresetId } from '#/engine/types'
import { LandingPage } from '#/features/landing/LandingPage'
import { applySchemeMeta, getStoredScheme } from '#/lib/theme'

const StudioWorkspace = lazy(() =>
  import('#/features/studio/StudioWorkspace').then((mod) => ({ default: mod.StudioWorkspace })),
)

const VALID_PRESETS = new Set<PresetId>(['shader-lab', 'studio', 'workflow-10k', 'stress-100k'])

interface RouteState {
  view: 'landing' | 'canvas'
  preset: PresetId | null
}

function readRouteFromLocation(): RouteState {
  if (typeof window === 'undefined') return { view: 'landing', preset: null }
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/'
  const params = new URLSearchParams(window.location.search)
  const rawPreset = params.get('preset')
  const preset =
    rawPreset && VALID_PRESETS.has(rawPreset as PresetId) ? (rawPreset as PresetId) : null
  if (pathname === '/canvas' || pathname === '/app') {
    return { view: 'canvas', preset }
  }
  return { view: 'landing', preset: null }
}

export function App() {
  const [route, setRoute] = useState<RouteState>(readRouteFromLocation)

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'color-scheme' || event.key === null) {
        applySchemeMeta(getStoredScheme())
      }
    }
    const onPopState = () => {
      setRoute(readRouteFromLocation())
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener('popstate', onPopState)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('popstate', onPopState)
    }
  }, [])

  const openCanvas = (preset?: PresetId) => {
    const target = preset ? `/canvas?preset=${encodeURIComponent(preset)}` : '/canvas'
    window.history.pushState(null, '', target)
    window.scrollTo(0, 0)
    setRoute({ view: 'canvas', preset: preset ?? null })
  }

  const goHome = () => {
    window.history.pushState(null, '', '/')
    window.scrollTo(0, 0)
    setRoute({ view: 'landing', preset: null })
  }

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
      {route.view === 'landing' ? (
        <LandingPage onOpenCanvas={openCanvas} />
      ) : (
        <Suspense
          fallback={
            <div
              style={{
                display: 'grid',
                placeItems: 'center',
                minHeight: '100dvh',
                background: '#050506',
                color: '#84848c',
                fontFamily: 'var(--font-mono)',
                fontSize: 12,
                letterSpacing: '0.08em',
              }}
            >
              INITIALIZING WEBGPU ENGINE…
            </div>
          }
        >
          <StudioWorkspace initialPreset={route.preset} onGoHome={goHome} />
        </Suspense>
      )}
      <Toaster />
    </ErrorBoundary>
  )
}
