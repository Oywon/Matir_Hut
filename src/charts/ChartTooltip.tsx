import type { ReactNode } from 'react'

type TooltipRow = {
  label: string
  value: string
  color?: string
}

type ChartTooltipProps = {
  active?: boolean
  title?: string
  rows?: TooltipRow[]
  footer?: ReactNode
}

export function ChartTooltip({ active, title, rows, footer }: ChartTooltipProps) {
  if (!active || !rows?.length) return null

  return (
    <div className="sh-chart-tooltip">
      {title && <p className="sh-chart-tooltip-title">{title}</p>}
      {rows.map((row) => (
        <div className="sh-chart-tooltip-row" key={row.label}>
          <span className="sh-chart-legend-item">
            {row.color && (
              <span className="sh-chart-swatch" style={{ background: row.color }} />
            )}
            <span>{row.label}</span>
          </span>
          <strong>{row.value}</strong>
        </div>
      ))}
      {footer && <div className="sh-calc-note">{footer}</div>}
    </div>
  )
}
