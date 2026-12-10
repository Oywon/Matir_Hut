import { AlertTriangle, CheckCircle2, Eye, ShieldAlert } from 'lucide-react'
import { ALERT_LEVEL_META, type AlertLevel, cn } from './tokens'

const LEVEL_ICON: Record<AlertLevel, typeof CheckCircle2> = {
  green: CheckCircle2,
  yellow: Eye,
  orange: AlertTriangle,
  red: ShieldAlert,
}

type AlertBadgeProps = {
  level: AlertLevel
  showEnglish?: boolean
  className?: string
}

/**
 * Displays Radar screening status using colour + icon + neutral Bangla label.
 * Never uses accusatory wording; red is reserved for moderator-escalated cases.
 */
export function AlertBadge({ level, showEnglish = false, className }: AlertBadgeProps) {
  const meta = ALERT_LEVEL_META[level]
  const Icon = LEVEL_ICON[level]

  return (
    <span
      className={cn('sh-alert-badge', meta.toneClass, className)}
      aria-label={`${meta.labelBn} (${meta.labelEn})`}
    >
      <Icon size={14} strokeWidth={2.2} aria-hidden="true" />
      <span>{meta.labelBn}</span>
      {showEnglish && <small>({meta.labelEn})</small>}
    </span>
  )
}
