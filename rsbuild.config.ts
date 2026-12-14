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
    title: 'Vellum — WebGPU Infinite Canvas Engine',
    meta: {
      'color-scheme': 'light dark',
      description:
        'Zero-dependency WebGPU 2D infinite canvas engine with instanced SDF cards, analytic shadows, cubic Bezier edges, R-Tree spatial indexing, and Hybrid DOM editing.',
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
