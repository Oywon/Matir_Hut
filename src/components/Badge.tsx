import type { ReactNode } from 'react'
import { LOT_STATUS_META, type BadgeTone, type LotStatus, cn } from './tokens'

const TONE_CLASS: Record<BadgeTone, string> = {
  neutral: 'sh-badge-neutral',
  info: 'sh-badge-info',
  green: 'sh-tone-green',
  yellow: 'sh-tone-yellow',
  orange: 'sh-tone-orange',
  red: 'sh-tone-red',
}

type BadgeProps = {
  tone?: BadgeTone
  className?: string
  children: ReactNode
}

export function Badge({ tone = 'neutral', className, children }: BadgeProps) {
  return <span className={cn('sh-badge', TONE_CLASS[tone], className)}>{children}</span>
}

export function StatusBadge({
  status,
  className,
}: {
  status: string
  className?: string
}) {
  const known = LOT_STATUS_META[status as LotStatus]
  return (
    <Badge tone={known?.tone ?? 'neutral'} className={className}>
      {known?.labelBn ?? status}
    </Badge>
  )
}
