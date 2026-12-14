export type ColorScheme = 'light' | 'dark'

export interface ThemeSeed {
  brand: string
  brandForeground?: string
  brandText?: string
  brandSoft?: string
  radius?: string
}

const SCHEME_KEY = 'color-scheme'

export function createTheme(seed: ThemeSeed): Record<string, string> {
  const vars: Record<string, string> = {
    '--brand': seed.brand,
  }
  if (seed.brandForeground) vars['--brand-foreground'] = seed.brandForeground
  if (seed.brandText) vars['--brand-text'] = seed.brandText
  if (seed.brandSoft) vars['--brand-soft'] = seed.brandSoft
  if (seed.radius) vars['--radius'] = seed.radius
  return vars
}

export function themeToCss(theme: Record<string, string>, selector = ':root'): string {
  const declarations = Object.entries(theme)
    .map(([key, value]) => `  ${key}: ${value};`)
    .join('\n')
  return `${selector} {\n${declarations}\n}`
}

export function getStoredScheme(): ColorScheme | null {
  try {
    const value = localStorage.getItem(SCHEME_KEY)
    return value === 'light' || value === 'dark' ? value : null
  } catch {
    return null
  }
}

export function applySchemeMeta(scheme: ColorScheme | null) {
  const meta = document.querySelector('meta[name="color-scheme"]')
  if (meta) {
    meta.setAttribute('content', scheme ?? 'light dark')
  }
}

export function getResolvedColorScheme(): ColorScheme {
  const stored = getStoredScheme()
  if (stored) return stored
  const meta = document.querySelector('meta[name="color-scheme"]')?.getAttribute('content')
  if (meta === 'light' || meta === 'dark') return meta
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function toggleColorScheme(): ColorScheme {
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches
  const systemScheme: ColorScheme = systemDark ? 'dark' : 'light'
  const currentRendered = getStoredScheme() ?? systemScheme
  const target: ColorScheme = currentRendered === 'dark' ? 'light' : 'dark'
  const nextStored = target === systemScheme ? null : target

  try {
    if (nextStored) {
      localStorage.setItem(SCHEME_KEY, nextStored)
    } else {
      localStorage.removeItem(SCHEME_KEY)
    }
  } catch {
    // Apply to current document even when storage is blocked.
  }

  applySchemeMeta(nextStored)
  return target
}
