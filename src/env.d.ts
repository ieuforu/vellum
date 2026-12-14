/// <reference types="@rsbuild/core/types" />

declare module '*.wgsl' {
  const wgslSource: string
  export default wgslSource
}

declare module '*.svg?react' {
  import type { FunctionComponent, SVGProps } from 'react'
  const ReactComponent: FunctionComponent<SVGProps<SVGSVGElement>>
  export default ReactComponent
}
