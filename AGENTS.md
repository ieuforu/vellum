# AGENTS.md

## Stack

- **Engine Core (`src/engine/**`)**: Zero-dependency TypeScript 7 + native WebGPU (WGSL), flat TypedArray SoA geometry, STR-packed R-Tree, Compute Shader culling (`drawIndirect`), Render-to-Texture Shader DAG, tapered capsule SDF ink, isomorphic Canvas 2D fallback, and DOM comparison backend.
- **Thin UI Shell (`src/features/studio/**`)**: React 19 (React Compiler enabled via `@rsbuild/plugin-react`), Rsbuild 2, Tailwind CSS v4, CSS Modules, and `@base-ui/react` primitives.
- **Quality Gates**: Rstest (`@rstest/core` + `@rstest/adapter-rsbuild`), Oxlint (including `oxlint-ds-plugin.mjs` and strict `src/engine/**` zero-framework boundary), and Oxfmt.

## Architecture (One-Way Flow)

```text
app -> features/studio -> engine + components/ui + lib
```

- `src/engine/**`: 100% framework-neutral. Must never import `react`, `react-dom`, `#/app`, `#/features`, or `#/components` (enforced by Oxlint `no-restricted-imports`).
- `src/features/studio/**`: Thin view projection subscribing to `VellumEngine` via `useSyncExternalStore`. High-frequency pan/zoom/drag runs strictly inside `VellumEngine` + `requestAnimationFrame` with zero React re-renders.
- `src/components/ui/**`: Owned accessible UI primitives built on `@base-ui/react` + `cva`. Do not apply visual restyle utility classes to primitives outside `src/components/ui/` (`ds/no-restyle`).

## Verification

- `pnpm fmt` / `pnpm fmt:check`
- `pnpm lint`
- `pnpm typecheck`
- `pnpm test`
- `pnpm check`
- `pnpm build`
