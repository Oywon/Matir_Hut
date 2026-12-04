import { useTranslation } from 'react-i18next'
import { Clock } from 'lucide-react'

export function PlaceholderCard({
  title,
  description,
}: {
  title: string
  description: string
}) {
  const { t } = useTranslation()
  return (
    <section className="content-card placeholder-card" aria-label={title}>
      <div className="placeholder-badge">
        <Clock size={14} aria-hidden="true" />
        <span>{t('common.comingSoon')}</span>
      </div>
      <h2>{title}</h2>
      <p className="empty-note">{description}</p>
    </section>
  )
}
