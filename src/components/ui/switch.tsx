import { Switch as SwitchPrimitive } from '@base-ui/react/switch'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '#/lib/utils'

const switchTrackVariants = cva(
  'group/switch inline-flex shrink-0 cursor-pointer items-center rounded-full border border-input bg-muted p-0.5 shadow-input transition-[background-color,border-color] select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-checked:border-brand data-checked:bg-brand data-disabled:cursor-not-allowed data-disabled:opacity-45',
  {
    variants: {
      size: {
        sm: 'min-h-5 min-w-8.5',
        default: 'min-h-5.5 min-w-9.5',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  },
)

const switchThumbVariants = cva(
  'pointer-events-none block rounded-full bg-white shadow-xs ring-1 ring-black/6 transition-transform duration-150 data-checked:bg-brand-foreground data-checked:ring-transparent motion-reduce:transition-none',
  {
    variants: {
      size: {
        sm: 'size-3.5 translate-x-0 data-checked:translate-x-3.5',
        default: 'size-4 translate-x-0 data-checked:translate-x-4',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  },
)

export interface SwitchProps
  extends SwitchPrimitive.Root.Props, VariantProps<typeof switchTrackVariants> {}

export function Switch({ className, size = 'default', ...props }: SwitchProps) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={
        typeof className === 'function'
          ? (state) => cn(switchTrackVariants({ size }), className(state))
          : cn(switchTrackVariants({ size }), className)
      }
      {...props}
    >
      <SwitchPrimitive.Thumb data-slot="switch-thumb" className={switchThumbVariants({ size })} />
    </SwitchPrimitive.Root>
  )
}
