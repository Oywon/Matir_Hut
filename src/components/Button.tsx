import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from './tokens'

type ButtonVariant = 'primary' | 'outline' | 'quiet' | 'danger'
type ButtonSize = 'sm' | 'md' | 'lg'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant
  size?: ButtonSize
  fullWidth?: boolean
  loading?: boolean
  children: ReactNode
}

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: 'sh-btn-primary',
  outline: 'sh-btn-outline',
  quiet: 'sh-btn-quiet',
  danger: 'sh-btn-danger',
}

const SIZE_CLASS: Record<ButtonSize, string> = {
  sm: 'sh-btn-sm',
  md: '',
  lg: 'sh-btn-lg',
}

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  loading = false,
  disabled,
  type = 'button',
  className,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        'sh-btn',
        VARIANT_CLASS[variant],
        SIZE_CLASS[size],
        fullWidth && 'sh-btn-full',
        className,
      )}
      {...rest}
    >
      {loading && <Loader2 size={16} className="sh-spin" aria-hidden="true" />}
      {children}
    </button>
  )
}
