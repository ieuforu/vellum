import { Component, type ErrorInfo, type ReactNode } from 'react'

export interface ErrorBoundaryFallbackProps {
  error: Error
  reset: () => void
}

export interface ErrorBoundaryProps {
  /** Automatically clears a caught error whenever this identity changes (e.g. route or entity ID). */
  resetKey?: string | number
  onError?: (error: Error, info: ErrorInfo) => void
  fallback: (props: ErrorBoundaryFallbackProps) => ReactNode
  children: ReactNode
}

interface ErrorBoundaryState {
  error: Error | null
  capturedResetKey: string | number | undefined
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    error: null,
    capturedResetKey: this.props.resetKey,
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { error }
  }

  static getDerivedStateFromProps(
    props: ErrorBoundaryProps,
    state: ErrorBoundaryState,
  ): ErrorBoundaryState | null {
    if (props.resetKey !== state.capturedResetKey) {
      return {
        error: null,
        capturedResetKey: props.resetKey,
      }
    }
    return null
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    this.props.onError?.(error, info)
  }

  reset = () => {
    this.setState({ error: null, capturedResetKey: this.props.resetKey })
  }

  render() {
    if (this.state.error) {
      return this.props.fallback({ error: this.state.error, reset: this.reset })
    }
    return this.props.children
  }
}
