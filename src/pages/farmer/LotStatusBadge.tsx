import { useTranslation } from 'react-i18next'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  Info,
  PackageCheck,
  XCircle,
} from 'lucide-react'
import { isKnownLotStatus } from './lotStatus'

export function LotStatusBadge({ status }: { status: string }) {
  const { t } = useTranslation()
  const normalized = isKnownLotStatus(status) ? status : 'unknown'
  const label = t(`pages.farmerLots.statuses.${normalized}`)

  const icon = (() => {
    switch (normalized) {
      case 'pending':
        return <Clock size={14} aria-hidden="true" />
      case 'confirmed':
        return <CheckCircle2 size={14} aria-hidden="true" />
      case 'released':
        return <PackageCheck size={14} aria-hidden="true" />
      case 'rejected':
        return <XCircle size={14} aria-hidden="true" />
      case 'unconfirmed':
        return <HelpCircle size={14} aria-hidden="true" />
      case 'disputed':
        return <AlertTriangle size={14} aria-hidden="true" />
      default:
        return <Info size={14} aria-hidden="true" />
    }
  })()

  return (
    <span className={`status-pill lot-status-badge status-${normalized}`}>
      {icon}
      <span>{label}</span>
    </span>
  )
}
