import { Clock, Database } from 'lucide-react'
import { SimulatedBadge } from './SimulatedBadge'
import { cn, formatLastUpdated } from './tokens'

type DataSourceFooterProps = {
  sourceLabel: string
  updatedAt?: string | Date | null
  simulated?: boolean
  methodologyNote?: string
  locale?: 'bn' | 'en'
  className?: string
}

export function DataSourceFooter({
  sourceLabel,
  updatedAt,
  simulated = false,
  methodologyNote,
  locale = 'bn',
  className,
}: DataSourceFooterProps) {
  const sourcePrefix = locale === 'bn' ? 'উৎস:' : 'Source:'
  const updatedPrefix = locale === 'bn' ? 'সর্বশেষ হালনাগাদ:' : 'Last updated:'

  return (
    <footer className={cn('sh-source-footer', className)}>
      <div className="sh-source-meta">
        <Database size={13} aria-hidden="true" />
        <span>
          {sourcePrefix} <strong>{sourceLabel}</strong>
        </span>
        {simulated && <SimulatedBadge variant="pill" />}
      </div>
      <div className="sh-source-meta">
        <Clock size={13} aria-hidden="true" />
        <span>
          {updatedPrefix} {formatLastUpdated(updatedAt, locale)}
        </span>
      </div>
      {methodologyNote && <p className="sh-source-note">{methodologyNote}</p>}
    </footer>
  )
}
