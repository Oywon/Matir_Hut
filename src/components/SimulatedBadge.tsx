import { FlaskConical } from 'lucide-react'
import { cn } from './tokens'

type SimulatedBadgeProps = {
  variant?: 'pill' | 'banner'
  message?: string
  className?: string
}

const DEFAULT_BANNER_MESSAGE =
  'এই পাইলট পরিবেশে প্রদর্শিত তথ্য সিমুলেটেড; এটি বাস্তব বাজারদর বা ব্যক্তিগত রেকর্ড নয়।'

export function SimulatedBadge({
  variant = 'pill',
  message = DEFAULT_BANNER_MESSAGE,
  className,
}: SimulatedBadgeProps) {
  if (variant === 'banner') {
    return (
      <div className={cn('sh-sim-banner', className)} role="note">
        <span className="sh-sim-pill">
          <FlaskConical size={12} aria-hidden="true" />
          SIMULATED · সিমুলেটেড
        </span>
        <span>{message}</span>
      </div>
    )
  }

  return (
    <span className={cn('sh-sim-pill', className)} title="Simulated pilot data">
      <FlaskConical size={12} aria-hidden="true" />
      সিমুলেটেড
    </span>
  )
}
