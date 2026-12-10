import type { ReactNode } from 'react'
import { ChevronDown, Info } from 'lucide-react'
import {
  Card,
  CardHeader,
  DataSourceFooter,
  EmptyState,
  ErrorState,
  LoadingState,
  SimulatedBadge,
  cn,
} from '../components'
import type { ChartProvenance } from './types'

type ChartCardProps = {
  title: string
  subtitle?: string
  headerAction?: ReactNode
  provenance: ChartProvenance
  loading?: boolean
  error?: string | null
  isEmpty?: boolean
  emptyTitle?: string
  emptyMessage?: string
  onRetry?: () => void
  legend?: ReactNode
  className?: string
  children: ReactNode
}

export function ChartCard({
  title,
  subtitle,
  headerAction,
  provenance,
  loading = false,
  error = null,
  isEmpty = false,
  emptyTitle = 'চার্টের জন্য পর্যাপ্ত তথ্য নেই',
  emptyMessage,
  onRetry,
  legend,
  className,
  children,
}: ChartCardProps) {
  return (
    <Card className={cn('sh-chart-card', className)}>
      <CardHeader title={title} subtitle={subtitle} action={headerAction} />

      {provenance.simulated && (
        <div style={{ marginBottom: 12 }}>
          <SimulatedBadge variant="banner" />
        </div>
      )}

      {loading ? (
        <LoadingState title="চার্টের তথ্য লোড হচ্ছে…" />
      ) : error ? (
        <ErrorState title="চার্ট লোড করা যায়নি" message={error} onRetry={onRetry} />
      ) : isEmpty ? (
        <EmptyState title={emptyTitle} message={emptyMessage} />
      ) : (
        <>
          <div className="sh-chart-box">{children}</div>
          {legend}
        </>
      )}

      <details className="sh-calc-panel">
        <summary>
          <Info size={14} aria-hidden="true" />
          <span>{provenance.calculationTitle ?? 'এটি কীভাবে হিসাব করা হয়েছে'}</span>
          <ChevronDown size={14} style={{ marginLeft: 'auto' }} aria-hidden="true" />
        </summary>
        <ol className="sh-calc-steps">
          {provenance.calculationSteps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        {provenance.uncertaintyNote && (
          <p className="sh-calc-note">{provenance.uncertaintyNote}</p>
        )}
      </details>

      <DataSourceFooter
        sourceLabel={provenance.sourceLabel}
        updatedAt={provenance.updatedAt}
        simulated={provenance.simulated}
      />
    </Card>
  )
}
