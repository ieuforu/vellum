import { afterEach, beforeEach, describe, expect, it, rs } from '@rstest/core'

import {
  applySchemeMeta,
  createTheme,
  getStoredScheme,
  themeToCss,
  toggleColorScheme,
} from '#/lib/theme'

const originalMatchMedia = window.matchMedia

beforeEach(() => {
  document.head.innerHTML = '<meta name="color-scheme" content="light dark">'
  localStorage.clear()
})

afterEach(() => {
  document.head.innerHTML = ''
  localStorage.clear()
  window.matchMedia = originalMatchMedia
})

describe('theme utilities', () => {
  it('builds brand token maps and formats CSS blocks', () => {
    const tokens = createTheme({
      brand: 'light-dark(#10b981, #18e299)',
      brandText: 'light-dark(#047857, #34f0aa)',
      radius: '0.625rem',
    })

    expect(tokens).toEqual({
      '--brand': 'light-dark(#10b981, #18e299)',
      '--brand-text': 'light-dark(#047857, #34f0aa)',
      '--radius': '0.625rem',
    })

    expect(themeToCss(tokens)).toBe(
      [
        ':root {',
        '  --brand: light-dark(#10b981, #18e299);',
        '  --brand-text: light-dark(#047857, #34f0aa);',
        '  --radius: 0.625rem;',
        '}',
      ].join('\n'),
    )
  })

  it('updates and resets the color-scheme meta tag via applySchemeMeta', () => {
    applySchemeMeta('dark')
    expect(document.querySelector('meta[name="color-scheme"]')?.getAttribute('content')).toBe(
      'dark',
    )

    applySchemeMeta(null)
    expect(document.querySelector('meta[name="color-scheme"]')?.getAttribute('content')).toBe(
      'light dark',
    )
  })

  it('toggles color scheme against system preference and clears storage when matching system', () => {
    window.matchMedia = rs.fn<typeof window.matchMedia>().mockImplementation(
      (query) =>
        ({
          matches: false,
          media: query,
        }) as unknown as MediaQueryList,
    )

    expect(getStoredScheme()).toBeNull()

    toggleColorScheme()
    expect(getStoredScheme()).toBe('dark')
    expect(document.querySelector('meta[name="color-scheme"]')?.getAttribute('content')).toBe(
      'dark',
    )

    toggleColorScheme()
    expect(getStoredScheme()).toBeNull()
    expect(document.querySelector('meta[name="color-scheme"]')?.getAttribute('content')).toBe(
      'light dark',
    )
  })
})
