import { Toast as ToastPrimitive } from '@base-ui/react/toast'
import type { ReactNode } from 'react'

import { cn } from '#/lib/utils'

import { buttonVariants } from './button'

import styles from './toast.module.css'

export type ToastTone = 'default' | 'success' | 'error'

export interface ToastOptions {
  description?: ReactNode
  timeout?: number
  priority?: 'low' | 'high'
  action?: {
    label: string
    onClick: () => void
  }
}

export const toastManager = ToastPrimitive.createToastManager()

function pushToast(title: ReactNode, tone: ToastTone, options: ToastOptions = {}) {
  return toastManager.add({
    title,
    type: tone,
    description: options.description,
    timeout: options.timeout,
    priority: options.priority ?? (tone === 'error' ? 'high' : 'low'),
    actionProps: options.action
      ? {
          children: options.action.label,
          onClick: options.action.onClick,
        }
      : undefined,
  })
}

export const toast = Object.assign(
  (title: ReactNode, options?: ToastOptions) => pushToast(title, 'default', options),
  {
    success: (title: ReactNode, options?: ToastOptions) => pushToast(title, 'success', options),
    error: (title: ReactNode, options?: ToastOptions) => pushToast(title, 'error', options),
    dismiss: (id?: string) => toastManager.close(id),
  },
)

function ToastDot({ type }: { type?: string }) {
  if (type === 'success') {
    return <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-brand" />
  }
  if (type === 'error') {
    return (
      <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-destructive" />
    )
  }
  return (
    <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-muted-foreground" />
  )
}

function ToastList() {
  const { toasts } = ToastPrimitive.useToastManager()

  return (
    <ToastPrimitive.Portal>
      <ToastPrimitive.Viewport data-slot="toast-viewport" className={styles.viewport}>
        {toasts.map((item) => (
          <ToastPrimitive.Root
            key={item.id}
            toast={item}
            data-slot="toast"
            swipeDirection={['right', 'down']}
            className={cn(
              styles.root,
              'rounded-xl border border-border bg-popover p-3.5 text-popover-foreground shadow-overlay',
            )}
          >
            <ToastPrimitive.Content className="flex items-start gap-2.5">
              <ToastDot type={item.type} />
              <div className="min-w-0 flex-1 space-y-0.5 pr-5">
                {item.title && (
                  <ToastPrimitive.Title className="text-[13px] leading-snug font-medium text-foreground">
                    {item.title}
                  </ToastPrimitive.Title>
                )}
                {item.description && (
                  <ToastPrimitive.Description className="text-xs leading-relaxed text-muted-foreground">
                    {item.description}
                  </ToastPrimitive.Description>
                )}
                {item.actionProps && (
                  <div className="pt-2">
                    <ToastPrimitive.Action
                      className={buttonVariants({ variant: 'outline', size: 'sm' })}
                    />
                  </div>
                )}
              </div>
              <ToastPrimitive.Close
                aria-label="Dismiss notification"
                className="absolute top-2.5 right-2.5 inline-flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <svg viewBox="0 0 16 16" fill="none" className="size-3" aria-hidden="true">
                  <path
                    d="M4 4l8 8M12 4l-8 8"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
              </ToastPrimitive.Close>
            </ToastPrimitive.Content>
          </ToastPrimitive.Root>
        ))}
      </ToastPrimitive.Viewport>
    </ToastPrimitive.Portal>
  )
}

export function Toaster({ timeout = 4500, limit = 3 }: { timeout?: number; limit?: number }) {
  return (
    <ToastPrimitive.Provider toastManager={toastManager} timeout={timeout} limit={limit}>
      <ToastList />
    </ToastPrimitive.Provider>
  )
}
