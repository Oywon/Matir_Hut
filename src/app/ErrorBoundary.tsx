import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react'
import { sanitizeDiagnosticMessage } from '../api/errorMessages'
import i18n from '../i18n'

const MAX_RETRY_ATTEMPTS = 2

export interface ErrorBoundaryProps {
  children: ReactNode
  showDetailsInDev?: boolean
  onRetry?: () => void
  onReload?: () => void
}

interface ErrorBoundaryState {
  hasError: boolean
  error: Error | null
  componentStack: string
  retryCount: number
}

function safeTranslate(key: string, defaultValue: string): string {
  try {
    if (i18n.isInitialized) {
      const translated = i18n.t(key, { defaultValue })
      return typeof translated === 'string' && translated.trim() ? translated : defaultValue
    }
  } catch {
    // Keep usable Bangla fallback even if translations fail
  }
  return defaultValue
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    error: null,
    componentStack: '',
    retryCount: 0,
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      error,
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    const safeError = sanitizeDiagnosticMessage(error)
    const safeStack = info.componentStack
      ? sanitizeDiagnosticMessage(info.componentStack)
      : ''

    this.setState((prev) => ({
      componentStack: prev.componentStack || safeStack,
    }))

    if (import.meta.env.DEV) {
      console.error('[ErrorBoundary]', safeError, safeStack)
    } else {
      console.error('[ErrorBoundary] Unexpected rendering error:', error.name || 'Error')
    }
  }

  handleRetry = (): void => {
    this.setState((prev) => {
      if (prev.retryCount >= MAX_RETRY_ATTEMPTS) {
        return prev
      }
      return {
        hasError: false,
        error: null,
        componentStack: '',
        retryCount: prev.retryCount + 1,
      }
    })
    this.props.onRetry?.()
  }

  handleReload = (): void => {
    if (this.props.onReload) {
      this.props.onReload()
      return
    }
    if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
      window.location.reload()
    }
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children
    }

    const showDevDetails = this.props.showDetailsInDev ?? import.meta.env.DEV
    const canRetry = this.state.retryCount < MAX_RETRY_ATTEMPTS

    const title = safeTranslate('errorBoundary.title', 'কিছু একটা সমস্যা হয়েছে')
    const description = safeTranslate(
      'errorBoundary.description',
      'অনাকাঙ্ক্ষিত ত্রুটির কারণে এই অংশটি দেখানো যাচ্ছে না। অনুগ্রহ করে পৃষ্ঠাটি রিলোড করুন বা আবার চেষ্টা করুন।',
    )
    const retryLabel = safeTranslate('errorBoundary.retry', 'আবার চেষ্টা করুন')
    const reloadLabel = safeTranslate('errorBoundary.reload', 'পৃষ্ঠা রিলোড করুন')
    const retryExhausted = safeTranslate(
      'errorBoundary.retryExhausted',
      'একাধিকবার চেষ্টার পরও সমস্যা সমাধান হয়নি। অনুগ্রহ করে পৃষ্ঠাটি রিলোড করুন।',
    )
    const devDetailsTitle = safeTranslate(
      'errorBoundary.devDetailsTitle',
      'ডেভেলপমেন্ট ত্রুটির বিবরণ',
    )

    const safeErrorText = this.state.error
      ? sanitizeDiagnosticMessage(this.state.error.stack || this.state.error.message)
      : ''

    return (
      <main className="error-boundary-page" role="alert" aria-live="assertive">
        <section className="content-card error-boundary-card">
          <div className="state-header error-boundary-header">
            <AlertTriangle size={24} aria-hidden="true" />
            <h1>{title}</h1>
          </div>
          <p className="state-description">{canRetry ? description : retryExhausted}</p>

          <div className="fair-price-actions error-boundary-actions">
            {canRetry ? (
              <button
                type="button"
                className="button button-outline touch-target"
                onClick={this.handleRetry}
              >
                <RotateCcw size={16} aria-hidden="true" /> {retryLabel}
              </button>
            ) : null}
            <button
              type="button"
              className="button button-primary touch-target"
              onClick={this.handleReload}
            >
              <RefreshCw size={16} aria-hidden="true" /> {reloadLabel}
            </button>
          </div>

          {showDevDetails && (safeErrorText || this.state.componentStack) ? (
            <details className="error-boundary-details">
              <summary>{devDetailsTitle}</summary>
              <pre data-testid="error-boundary-stack">
                {safeErrorText}
                {this.state.componentStack ? `\n${this.state.componentStack}` : ''}
              </pre>
            </details>
          ) : null}
        </section>
      </main>
    )
  }
}

export default ErrorBoundary
