import { defineConfig } from '@rsbuild/core'
import { pluginReact } from '@rsbuild/plugin-react'
import { pluginTailwindcss } from '@rsbuild/plugin-tailwindcss'

export default defineConfig({
  plugins: [
    pluginReact({
      reactCompiler: true,
    }),
    pluginTailwindcss(),
  ],
  tools: {
    rspack: {
      module: {
        rules: [
          {
            test: /\.wgsl$/,
            type: 'asset/source',
          },
        ],
      },
    },
  },
  html: {
    title: 'Vellum — 100k-Node WebGPU Infinite Canvas & WGSL Shader Engine',
    favicon: './public/favicon.png',
    meta: {
      'color-scheme': 'light dark',
      description:
        'Zero-dependency WebGPU 2D infinite canvas & live WGSL node shader engine. 100,000 nodes at 120fps with GPU compute culling, drawIndirect, analytic SDF shadows, and Hybrid DOM editing.',
      'og:type': 'website',
      'og:url': 'https://vellum.selena.ink/',
      'og:title': 'Vellum — 100,000 nodes at 120fps, written straight to WebGPU',
      'og:description':
        'Zero-dependency WebGPU 2D infinite canvas with GPU compute culling, zero-copy VRAM WGSL shader graphs, and 1600% Retina typography.',
      'og:image': 'https://vellum.selena.ink/og.png',
      'og:image:width': '1200',
      'og:image:height': '630',
      'twitter:card': 'summary_large_image',
      'twitter:title': 'Vellum — 100,000 nodes at 120fps, written straight to WebGPU',
      'twitter:description':
        'Zero-dependency WebGPU 2D infinite canvas & live WGSL node shader engine. Try the Shader Lab or 100k Stress Test in your browser.',
      'twitter:image': 'https://vellum.selena.ink/og.png',
    },
    tags: [
      {
        tag: 'script',
        head: true,
        append: true,
        children:
          'try{var s=localStorage.getItem("color-scheme");if(s==="light"||s==="dark"){document.querySelector(\'meta[name="color-scheme"]\')?.setAttribute("content",s)}}catch{}',
      },
    ],
  },
  server: {
    historyApiFallback: true,
  },
})
