import { cva, type VariantProps } from 'class-variance-authority'
import type { ComponentProps } from 'react'

import { cn } from '#/lib/utils'

const badgeVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] leading-4 font-medium tracking-[-0.005em] transition-colors',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-primary text-primary-foreground',
        brand: 'border-transparent bg-brand-soft text-brand-text',
        secondary: 'border-transparent bg-secondary text-secondary-foreground',
        outline: 'border-border bg-card text-muted-foreground',
        success: 'border-transparent bg-success-soft text-success',
        destructive: 'border-transparent bg-destructive-soft text-destructive',
      },
    },
    defaultVariants: {
      variant: 'secondary',
    },
  },
)

const dotVariants = cva('size-1.5 rounded-full', {
  variants: {
    variant: {
      default: 'bg-primary-foreground',
      brand: 'bg-brand',
      secondary: 'bg-muted-foreground',
      outline: 'bg-muted-foreground',
      success: 'bg-success',
      destructive: 'bg-destructive',
    },
  },
  defaultVariants: {
    variant: 'secondary',
  },
})

export interface BadgeProps extends ComponentProps<'span'>, VariantProps<typeof badgeVariants> {
  dot?: boolean
}

export function Badge({
  className,
  variant = 'secondary',
  dot = false,
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    >
      {dot && <span aria-hidden="true" className={dotVariants({ variant })} />}
      {children}
    </span>
  )
}

export { badgeVariants }
