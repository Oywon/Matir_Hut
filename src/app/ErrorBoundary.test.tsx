import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import { ErrorBoundary } from './ErrorBoundary'

function ThrowOnce({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error('Render crash Bearer secret-token-123 +8801700000001')
  }
  return <div>স্বাভাবিক কন্টেন্ট</div>
}

describe('ErrorBoundary', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('bn')
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('catches rendering errors, displays Bangla fallback, and hides stack trace in production mode', () => {
    render(
      <ErrorBoundary showDetailsInDev={false}>
        <ThrowOnce shouldThrow />
      </ErrorBoundary>,
    )

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('কিছু একটা সমস্যা হয়েছে')
    expect(screen.getByRole('button', { name: /পৃষ্ঠা রিলোড করুন/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /আবার চেষ্টা করুন/ })).toBeInTheDocument()
    expect(screen.queryByTestId('error-boundary-stack')).not.toBeInTheDocument()
  })

  it('displays sanitized stack trace in development mode and strips sensitive tokens/phones', () => {
    render(
      <ErrorBoundary showDetailsInDev>
        <ThrowOnce shouldThrow />
      </ErrorBoundary>,
    )

    const stack = screen.getByTestId('error-boundary-stack')
    expect(stack).toHaveTextContent('Render crash')
    expect(stack).not.toHaveTextContent('secret-token-123')
    expect(stack).not.toHaveTextContent('01700000001')
  })

  it('supports retry recovery and stops retrying after max attempts to prevent infinite loops', async () => {
    const user = userEvent.setup()
    const onReload = vi.fn()
    const { rerender } = render(
      <ErrorBoundary showDetailsInDev={false} onReload={onReload}>
        <ThrowOnce shouldThrow />
      </ErrorBoundary>,
    )

    // Retry once while still throwing -> retryCount = 1
    await user.click(screen.getByRole('button', { name: /আবার চেষ্টা করুন/ }))
    expect(screen.getByRole('alert')).toBeInTheDocument()

    // Retry second time while still throwing -> retryCount = 2 (retry button hidden to prevent loop)
    await user.click(screen.getByRole('button', { name: /আবার চেষ্টা করুন/ }))
    expect(screen.queryByRole('button', { name: /আবার চেষ্টা করুন/ })).not.toBeInTheDocument()
    expect(screen.getByText(/একাধিকবার চেষ্টার পরও/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /পৃষ্ঠা রিলোড করুন/ }))
    expect(onReload).toHaveBeenCalledTimes(1)

    // Clean recovery when child stops throwing before exhausting retries
    rerender(
      <ErrorBoundary key="recovered" showDetailsInDev={false}>
        <ThrowOnce shouldThrow={false} />
      </ErrorBoundary>,
    )
    expect(screen.getByText('স্বাভাবিক কন্টেন্ট')).toBeInTheDocument()
  })

  it('preserves a usable Bangla fallback even if i18n translations throw', () => {
    const tSpy = vi.spyOn(i18n, 't').mockImplementation(() => {
      throw new Error('i18n broken')
    })

    render(
      <ErrorBoundary showDetailsInDev={false}>
        <ThrowOnce shouldThrow />
      </ErrorBoundary>,
    )

    expect(screen.getByRole('heading', { name: 'কিছু একটা সমস্যা হয়েছে' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'পৃষ্ঠা রিলোড করুন' })).toBeInTheDocument()
    tSpy.mockRestore()
  })
})
