import type { ReactNode } from 'react'
import { AlertCircle, CheckCircle2, Inbox, Loader2, X } from 'lucide-react'
import { Button } from './Button'
import { cn } from './tokens'

type StateBoxProps = {
  icon: ReactNode
  title: string
  message?: string
  action?: ReactNode
  role?: 'status' | 'alert'
  variant?: 'default' | 'error'
  className?: string
}

function StateBox({
  icon,
  title,
  message,
  action,
  role = 'status',
  variant = 'default',
  className,
}: StateBoxProps) {
  return (
    <div
      className={cn('sh-state', variant === 'error' && 'sh-state-error', className)}
      role={role}
    >
      {icon}
      <div className="sh-state-body">
        <strong className="sh-state-title">{title}</strong>
        {message && <p className="sh-state-message">{message}</p>}
      </div>
      {action}
    </div>
  )
}

export function LoadingState({
  title = 'তথ্য লোড হচ্ছে…',
  message,
  className,
}: {
  title?: string
  message?: string
  className?: string
}) {
  return (
    <StateBox
      icon={<Loader2 size={20} className="sh-spin" aria-hidden="true" />}
      title={title}
      message={message}
      role="status"
      className={className}
    />
  )
}

export function EmptyState({
  title = 'এখনো কোনো তথ্য নেই',
  message,
  action,
  className,
}: {
  title?: string
  message?: string
  action?: ReactNode
  className?: string
}) {
  return (
    <StateBox
      icon={<Inbox size={20} aria-hidden="true" />}
      title={title}
      message={message}
      action={action}
      role="status"
      className={className}
    />
  )
}

export function ErrorState({
  title = 'তথ্য লোড করা যায়নি',
  message,
  onRetry,
  retryLabel = 'আবার চেষ্টা করুন',
  className,
}: {
  title?: string
  message?: string
  onRetry?: () => void
  retryLabel?: string
  className?: string
}) {
  return (
    <StateBox
      icon={<AlertCircle size={20} aria-hidden="true" />}
      title={title}
      message={message}
      variant="error"
      role="alert"
      action={
        onRetry ? (
          <Button variant="outline" size="sm" onClick={onRetry}>
            {retryLabel}
          </Button>
        ) : undefined
      }
      className={className}
    />
  )
}

export function NoticeBanner({
  tone = 'success',
  message,
  onDismiss,
  className,
}: {
  tone?: 'success' | 'warning' | 'error'
  message: string
  onDismiss?: () => void
  className?: string
}) {
  const toneClass =
    tone === 'error'
      ? 'sh-tone-red'
      : tone === 'warning'
        ? 'sh-tone-yellow'
        : 'sh-tone-green'

  return (
    <div
      className={cn('sh-notice', toneClass, className)}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      {tone === 'success' ? (
        <CheckCircle2 size={17} aria-hidden="true" />
      ) : (
        <AlertCircle size={17} aria-hidden="true" />
      )}
      <span>{message}</span>
      {onDismiss && (
        <button
          type="button"
          className="sh-notice-dismiss"
          onClick={onDismiss}
          aria-label="বার্তা বন্ধ করুন"
        >
          <X size={15} />
        </button>
      )}
    </div>
  )
}
