import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from './tokens'

type CardProps = HTMLAttributes<HTMLElement> & {
  subtle?: boolean
  children: ReactNode
}

export function Card({ subtle = false, className, children, ...rest }: CardProps) {
  return (
    <section className={cn('sh-card', subtle && 'sh-card-subtle', className)} {...rest}>
      {children}
    </section>
  )
}

type CardHeaderProps = {
  title: ReactNode
  subtitle?: ReactNode
  action?: ReactNode
  className?: string
}

export function CardHeader({ title, subtitle, action, className }: CardHeaderProps) {
  return (
    <div className={cn('sh-card-header', className)}>
      <div>
        <h2 className="sh-card-title">{title}</h2>
        {subtitle && <p className="sh-card-subtitle">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function CardFooter({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return <div className={cn('sh-card-footer', className)}>{children}</div>
}
