import { useEffect, useId, useRef } from 'react'
import type { FormEvent, KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertCircle, AlertTriangle, Info, X } from 'lucide-react'
import { formatNumericDisplay } from '../../i18n/format'
import { MAX_DISPUTE_REASON_LENGTH } from './lotStatus'

export interface DisputeModalProps {
  isOpen: boolean
  reason: string
  onReasonChange: (value: string) => void
  validationError: string
  submitError: string
  isSubmitting: boolean
  onClose: () => void
  onSubmit: () => void
  triggerRef: RefObject<HTMLButtonElement | null>
}

export function DisputeModal({
  isOpen,
  reason,
  onReasonChange,
  validationError,
  submitError,
  isSubmitting,
  onClose,
  onSubmit,
  triggerRef,
}: DisputeModalProps) {
  const { t, i18n } = useTranslation()
  const language = i18n.language || 'bn'

  const titleId = useId()
  const descId = useId()
  const reasonId = useId()
  const errorId = useId()
  const attachmentInfoId = useId()

  const dialogRef = useRef<HTMLDivElement | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const wasOpenRef = useRef(false)

  useEffect(() => {
    if (isOpen) {
      wasOpenRef.current = true
      const prevOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
      textareaRef.current?.focus()
      return () => {
        document.body.style.overflow = prevOverflow
      }
    }
    if (wasOpenRef.current) {
      wasOpenRef.current = false
      triggerRef.current?.focus()
    }
  }, [isOpen, triggerRef])

  if (!isOpen) {
    return null
  }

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

  const describedByIds = [descId, attachmentInfoId, validationError ? errorId : '']
    .filter(Boolean)
    .join(' ')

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
        onKeyDown={handleKeyDown}
      >
        <div className="modal-header">
          <div className="modal-title-row">
            <AlertTriangle size={20} aria-hidden="true" />
            <h2 id={titleId}>{t('pages.farmerLots.dispute.modalTitle')}</h2>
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
          {t('pages.farmerLots.dispute.modalDescription')}
        </p>

        <form className="form-stack dispute-modal-form" onSubmit={handleFormSubmit} noValidate>
          <div className="form-field">
            <label htmlFor={reasonId}>
              <span>{t('pages.farmerLots.dispute.reasonLabel')} *</span>
            </label>
            <textarea
              id={reasonId}
              ref={textareaRef}
              rows={4}
              value={reason}
              onChange={(event) => onReasonChange(event.target.value)}
              placeholder={t('pages.farmerLots.dispute.reasonPlaceholder')}
              required
              aria-required="true"
              aria-invalid={Boolean(validationError)}
              aria-describedby={describedByIds}
              disabled={isSubmitting}
            />
            <small className="dispute-char-count">
              {t('pages.farmerLots.dispute.reasonCount', {
                max: formatNumericDisplay(MAX_DISPUTE_REASON_LENGTH, language),
                count: formatNumericDisplay(reason.trim().length, language),
              })}
            </small>
            {validationError ? (
              <div id={errorId} className="field-error-text dispute-error-inline" role="alert">
                <AlertCircle size={15} aria-hidden="true" />
                <span>{validationError}</span>
              </div>
            ) : null}
          </div>

          <div id={attachmentInfoId} className="dispute-attachment-note">
            <Info size={16} aria-hidden="true" />
            <span>{t('pages.farmerLots.dispute.attachmentsUnavailable')}</span>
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
              {t('pages.farmerLots.dispute.cancelButton')}
            </button>
            <button
              type="submit"
              className="button button-primary touch-target"
              disabled={isSubmitting}
              aria-busy={isSubmitting}
            >
              {isSubmitting
                ? t('pages.farmerLots.dispute.submitting')
                : t('pages.farmerLots.dispute.submitButton')}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default DisputeModal
