import { useEffect, useId, useRef } from 'react'
import type { FormEvent, KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertCircle, Info, Paperclip, RefreshCw, Scale, X } from 'lucide-react'
import type { Alert } from '../../api/types'
import { formatDate, formatNumericDisplay } from '../../i18n/format'
import { extractAlertCaseId, getAlertIdentifier, MAX_APPEAL_REASON_LENGTH } from './appealUtils'

function formatAlertOptionLabel(alert: Alert, language: string): string {
  if (alert.kind === 'notification') {
    const date = formatDate(alert.created_at, language)
    return date ? `${alert.title} (${date})` : alert.title
  }
  return `${alert.type} · ${alert.entity_id}`
}

export interface AppealModalProps {
  isOpen: boolean
  alerts: Alert[]
  isLoadingAlerts: boolean
  isAlertsError: boolean
  onRetryAlerts: () => void
  selectedAlertId: string
  onSelectAlert: (alertId: string) => void
  reason: string
  onReasonChange: (value: string) => void
  validationError: string
  submitError: string
  isSubmitting: boolean
  onClose: () => void
  onSubmit: () => void
  triggerRef: RefObject<HTMLButtonElement | null>
}

export function AppealModal({
  isOpen,
  alerts,
  isLoadingAlerts,
  isAlertsError,
  onRetryAlerts,
  selectedAlertId,
  onSelectAlert,
  reason,
  onReasonChange,
  validationError,
  submitError,
  isSubmitting,
  onClose,
  onSubmit,
  triggerRef,
}: AppealModalProps) {
  const { t, i18n } = useTranslation()
  const language = i18n.language || 'bn'

  const titleId = useId()
  const descId = useId()
  const alertSelectId = useId()
  const reasonId = useId()
  const errorId = useId()

  const dialogRef = useRef<HTMLDivElement | null>(null)
  const firstFocusRef = useRef<HTMLSelectElement | null>(null)
  const wasOpenRef = useRef(false)

  useEffect(() => {
    if (isOpen) {
      wasOpenRef.current = true
      const prevOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
      if (!isLoadingAlerts && alerts.length > 0) {
        firstFocusRef.current?.focus()
      } else {
        dialogRef.current?.focus()
      }
      return () => {
        document.body.style.overflow = prevOverflow
      }
    }
    if (wasOpenRef.current) {
      wasOpenRef.current = false
      triggerRef.current?.focus()
    }
  }, [isOpen, isLoadingAlerts, alerts.length, triggerRef])

  if (!isOpen) {
    return null
  }

  const selectedAlert = alerts.find((item) => getAlertIdentifier(item) === selectedAlertId)
  const resolvedCaseId = extractAlertCaseId(selectedAlert)
  const hasAlerts = alerts.length > 0
  const canSubmitForSelected = Boolean(selectedAlert && resolvedCaseId)

  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      if (!isSubmitting) {
        event.preventDefault()
        onClose()
      }
      return
    }

    if (event.key === 'Tab' && dialogRef.current) {
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), select:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      )
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement
      const inside = active ? dialogRef.current.contains(active) && active !== dialogRef.current : false
      if (!inside) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
        return
      }
      if (event.shiftKey && active === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSubmit()
  }

  const describedByIds = [descId, validationError ? errorId : ''].filter(Boolean).join(' ')

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) {
          onClose()
        }
      }}
    >
      <div
        ref={dialogRef}
        className="modal-card content-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={describedByIds}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        <div className="modal-header">
          <div className="modal-title-row appeal-modal-title-row">
            <Scale size={20} aria-hidden="true" />
            <h2 id={titleId}>{t('pages.buyerAppeals.modalTitle')}</h2>
          </div>
          <button
            type="button"
            className="modal-close-btn touch-target"
            onClick={() => {
              if (!isSubmitting) onClose()
            }}
            disabled={isSubmitting}
            aria-label={t('common.dismiss')}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <p id={descId} className="modal-description">
          {t('pages.buyerAppeals.modalDescription')}
        </p>

        <form className="form-stack dispute-modal-form" onSubmit={handleFormSubmit} noValidate>
          <div className="form-field">
            <label htmlFor={alertSelectId}>
              <span>{t('pages.buyerAppeals.alertSelectLabel')} *</span>
            </label>

            {isLoadingAlerts ? (
              <p className="field-hint" role="status" aria-busy="true">
                {t('pages.buyerAppeals.alertsLoading')}
              </p>
            ) : isAlertsError ? (
              <div className="buyer-state-row" role="alert">
                <span>{t('pages.buyerAppeals.alertsError')}</span>
                <button
                  type="button"
                  className="button button-outline button-small touch-target"
                  onClick={onRetryAlerts}
                >
                  <RefreshCw size={14} aria-hidden="true" /> {t('pages.buyerAppeals.alertsRetry')}
                </button>
              </div>
            ) : !hasAlerts ? (
              <p className="dispute-attachment-note" role="status">
                <Info size={16} aria-hidden="true" />
                <span>{t('pages.buyerAppeals.alertsEmpty')}</span>
              </p>
            ) : null}

            <select
              id={alertSelectId}
              ref={firstFocusRef}
              className="touch-target"
              value={selectedAlertId}
              onChange={(event) => onSelectAlert(event.target.value)}
              disabled={isSubmitting || isLoadingAlerts || !hasAlerts}
              aria-required="true"
            >
              <option value="">{t('pages.buyerAppeals.alertSelectPlaceholder')}</option>
              {alerts.map((alert) => {
                const value = getAlertIdentifier(alert)
                return (
                  <option key={value} value={value}>
                    {formatAlertOptionLabel(alert, language)}
                  </option>
                )
              })}
            </select>

            {selectedAlert && !resolvedCaseId ? (
              <div className="dispute-attachment-note" role="note">
                <Info size={16} aria-hidden="true" />
                <span>{t('pages.buyerAppeals.alertMissingCaseId')}</span>
              </div>
            ) : null}
          </div>

          <div className="form-field">
            <label htmlFor={reasonId}>
              <span>{t('pages.buyerAppeals.reasonLabel')} *</span>
            </label>
            <textarea
              id={reasonId}
              rows={4}
              value={reason}
              onChange={(event) => onReasonChange(event.target.value)}
              placeholder={t('pages.buyerAppeals.reasonPlaceholder')}
              required
              aria-required="true"
              aria-invalid={Boolean(validationError)}
              aria-describedby={describedByIds}
              disabled={isSubmitting}
            />
            <small className="dispute-char-count">
              {t('pages.buyerAppeals.reasonCount', {
                max: formatNumericDisplay(MAX_APPEAL_REASON_LENGTH, language),
                count: formatNumericDisplay(reason.trim().length, language),
              })}{' '}
              · {t('pages.buyerAppeals.reasonBackendHint')}
            </small>
            {validationError ? (
              <div id={errorId} className="field-error-text dispute-error-inline" role="alert">
                <AlertCircle size={15} aria-hidden="true" />
                <span>{validationError}</span>
              </div>
            ) : null}
          </div>

          <div className="dispute-attachment-note" role="note">
            <Paperclip size={16} aria-hidden="true" />
            <span>{t('pages.buyerAppeals.attachmentUnavailable')}</span>
          </div>

          {submitError ? (
            <div className="error-state dispute-submit-error" role="alert">
              <AlertCircle size={17} aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          ) : null}

          <div className="modal-actions">
            <button
              type="button"
              className="button button-outline touch-target"
              onClick={onClose}
              disabled={isSubmitting}
            >
              {t('pages.buyerAppeals.cancelButton')}
            </button>
            <button
              type="submit"
              className="button button-primary touch-target"
              disabled={isSubmitting || (Boolean(selectedAlert) && !canSubmitForSelected)}
              aria-busy={isSubmitting}
            >
              {isSubmitting
                ? t('pages.buyerAppeals.submittingButton')
                : t('pages.buyerAppeals.submitButton')}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default AppealModal
