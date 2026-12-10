import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import { ToastProvider, useToast } from './useToast'

function ToastHarness() {
  const toast = useToast()

  return (
    <div>
      <button type="button" onClick={() => toast.success('বিক্রি সফল হয়েছে')}>
        Show Success
      </button>
      <button type="button" onClick={() => toast.error('সার্ভারে সমস্যা')}>
        Show Error
      </button>
      <button type="button" onClick={() => toast.warning('সেশনের মেয়াদ শেষ')}>
        Show Warning
      </button>
      <button type="button" onClick={() => toast.info('CSV ডাউনলোড হয়েছে')}>
        Show Info
      </button>
    </div>
  )
}

describe('ToastProvider and useToast', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('bn')
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('supports success, error, warning, and info toasts with accessible roles, labels, and dismiss action', () => {
    render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Show Success' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show Warning' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show Info' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show Error' }))

    const statusToasts = screen.getAllByRole('status')
    expect(statusToasts).toHaveLength(3)
    expect(statusToasts[0]).toHaveTextContent('সফল')
    expect(statusToasts[0]).toHaveTextContent('বিক্রি সফল হয়েছে')
    expect(statusToasts[1]).toHaveTextContent('সতর্কতা')
    expect(statusToasts[2]).toHaveTextContent('তথ্য')

    const alertToast = screen.getByRole('alert')
    expect(alertToast).toHaveTextContent('ত্রুটি')
    expect(alertToast).toHaveTextContent('সার্ভারে সমস্যা')

    const dismissButtons = screen.getAllByRole('button', { name: 'বিজ্ঞপ্তি বন্ধ করুন' })
    expect(dismissButtons).toHaveLength(4)

    fireEvent.click(dismissButtons[0])
    expect(screen.getAllByRole('status')).toHaveLength(2)
  })

  it('prevents duplicate toast messages and preserves error toasts longer than success toasts', () => {
    render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Show Success' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show Success' }))
    expect(screen.getAllByRole('status')).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'Show Error' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show Error' }))
    expect(screen.getAllByRole('alert')).toHaveLength(1)

    // After 5s: success auto-dismisses, error remains visible
    act(() => {
      vi.advanceTimersByTime(5100)
    })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toBeInTheDocument()

    // After 10s total: error auto-dismisses cleanly
    act(() => {
      vi.advanceTimersByTime(5100)
    })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
