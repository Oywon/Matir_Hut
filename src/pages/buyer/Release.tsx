import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Info,
  PackageCheck,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react'
import { ApiError } from '../../api/client'
import { useBuyerLotQuery, useRecordReleaseMutation } from '../../api/useApi'
import { useAuth } from '../../app/useAuth'
import { formatDate, formatNumericDisplay, getTodayLocalDate } from '../../i18n/format'
import { AppShell } from '../../layout/AppShell'
import { isValidLotRouteId } from '../farmer/lotStatus'
import {
  MAX_MOVEMENT_NOTE_LENGTH,
  parsePositiveDecimalKg,
  resolveCropLabel,
  resolvePurposeLabel,
  toMilliKgBigInt,
} from './buyerLotUtils'

interface ReleaseFieldErrors {
  quantity_kg?: string
  note?: string
}

export function Release() {
  const { t, i18n } = useTranslation()
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()

  const trimmedId = id?.trim()
  const isValidId = isValidLotRouteId(trimmedId)

  const lotQuery = useBuyerLotQuery(trimmedId, Boolean(user && isValidId))
  const releaseMutation = useRecordReleaseMutation()

  const [quantityInput, setQuantityInput] = useState('')
  const [resaleRate, setResaleRate] = useState('')
  const [noteInput, setNoteInput] = useState('')
  const [fieldErrors, setFieldErrors] = useState<ReleaseFieldErrors>({})
  const [submitError, setSubmitError] = useState('')
  const [successNotice, setSuccessNotice] = useState('')

  const submittingLockRef = useRef(false)

  const language = i18n.language || 'bn'
  const todayLocal = getTodayLocalDate()
  const todayFormatted = formatDate(todayLocal, language) ?? todayLocal
  const lot = lotQuery.data
  const apiError = lotQuery.error instanceof ApiError ? lotQuery.error : null
  const isNotFound = apiError?.status === 404
  const isBuyerOwnerMismatch = Boolean(lot?.buyer_id && user?.id && lot.buyer_id !== user.id)
  const isUnauthorized =
    apiError?.status === 401 || apiError?.status === 403 || isBuyerOwnerMismatch

  const isDeclared = Boolean(lot?.purpose && lot.purpose.trim())
  const availableMilliKg = toMilliKgBigInt(lot?.remaining_quantity_kg)
  const hasAvailableStock = availableMilliKg !== null && availableMilliKg > 0n
  const canSubmitRelease = Boolean(lot && isDeclared && hasAvailableStock)

  function validateForm(): {
    errors: ReleaseFieldErrors
    parsedQty: string | null
    trimmedNote: string
  } {
    const errors: ReleaseFieldErrors = {}
    const rawQty = quantityInput.trim()
    const parsedQty = parsePositiveDecimalKg(quantityInput)

    if (!rawQty) {
      errors.quantity_kg = t('pages.buyerRelease.quantityRequired')
    } else if (!parsedQty) {
      errors.quantity_kg = t('pages.buyerRelease.quantityInvalid')
    } else if (availableMilliKg !== null && lot) {
      const requestedMilliKg = toMilliKgBigInt(parsedQty)
      if (requestedMilliKg === null || requestedMilliKg > availableMilliKg) {
        errors.quantity_kg = t('pages.buyerRelease.quantityExceedsAvailable', {
          available: formatNumericDisplay(lot.remaining_quantity_kg, language),
        })
      }
    }

    const trimmedNote = noteInput.trim()
    if (trimmedNote.length > MAX_MOVEMENT_NOTE_LENGTH) {
      errors.note = t('pages.buyerRelease.notesTooLong', {
        max: formatNumericDisplay(MAX_MOVEMENT_NOTE_LENGTH, language),
      })
    }

    return { errors, parsedQty, trimmedNote }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!lot || !canSubmitRelease || submittingLockRef.current || releaseMutation.isPending) {
      return
    }

    setSubmitError('')
    setSuccessNotice('')

    const { errors, parsedQty, trimmedNote } = validateForm()
    if (Object.keys(errors).length > 0 || !parsedQty) {
      setFieldErrors(errors)
      return
    }

    submittingLockRef.current = true
    try {
      const response = await releaseMutation.mutateAsync({
        lotId: lot.id,
        payload: {
          movement_type: 'release', quantity_kg: parsedQty,
          ...(trimmedNote ? {note:trimmedNote} : {}),
          ...(resaleRate ? {resale_per_kg:resaleRate} : {}),
        },
      })
      setFieldErrors({})
      setQuantityInput('')
      setResaleRate('')
      setNoteInput('')
      setSuccessNotice(
        t('pages.buyerRelease.successNotice', {
          released: formatNumericDisplay(parsedQty, language),
          remaining: formatNumericDisplay(response.remaining_quantity_kg, language),
        }),
      )
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 409) {
          const detailText =
            typeof error.detail === 'string'
              ? error.detail
              : typeof error.message === 'string'
                ? error.message
                : ''
          const detailLower = detailText.toLowerCase()
          setSubmitError(
            detailLower.includes('declare')
              ? t('pages.buyerRelease.conflictDeclarationRequiredError')
              : t('pages.buyerRelease.conflictInventoryChangedError'),
          )
          void lotQuery.refetch()
        } else if (error.status === 401 || error.status === 403) {
          setSubmitError(t('pages.buyerRelease.unauthorizedSubmitError'))
        } else if (error.status === 404) {
          setSubmitError(t('pages.buyerRelease.notFoundSubmitError'))
        } else if (error.status === 422 || error.status === 400) {
          setSubmitError(t('pages.buyerRelease.validationError'))
          void lotQuery.refetch()
        } else if (error.status === 0) {
          setSubmitError(t('pages.buyerRelease.networkError'))
        } else {
          setSubmitError(t('pages.buyerRelease.serverError'))
        }
      } else {
        setSubmitError(t('pages.buyerRelease.networkError'))
      }
    } finally {
      submittingLockRef.current = false
    }
  }

  const trimmedNoteLength = noteInput.trim().length
  const expectedReleaseDisplay = formatDate(lot?.expected_release_date, language)

  let statusBadgeClass = 'status-confirmed'
  let statusBadgeText = t('pages.buyerRelease.inStockBadge')
  if (!isDeclared) {
    statusBadgeClass = 'status-pending'
    statusBadgeText = t('pages.buyerRelease.declarationRequiredBadge')
  } else if (!hasAvailableStock) {
    statusBadgeClass = 'status-released'
    statusBadgeText = t('pages.buyerRelease.emptyStockBadge')
  }

  return (
    <AppShell>
      <main className="container market-main stock-release-page">
        <div className="welcome-row">
          <div>
            <span className="eyebrow plain">{t('pages.buyerRelease.eyebrow')}</span>
            <h1>{t('pages.buyerRelease.title')}</h1>
            <p>{t('pages.buyerRelease.subtitle')}</p>
          </div>
          <Link to="/buyer/lots" className="button button-outline touch-target">
            <ArrowLeft size={16} aria-hidden="true" /> {t('pages.buyerRelease.backToLots')}
          </Link>
        </div>

        {successNotice ? (
          <div className="notice-banner" role="status">
            <Check size={17} aria-hidden="true" />
            <span>{successNotice}</span>
            <button
              type="button"
              className="touch-target"
              onClick={() => setSuccessNotice('')}
              aria-label={t('common.dismiss')}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        ) : null}

        {!isValidId ? (
          <section className="content-card state-card-vertical error-state" role="alert">
            <div className="state-header">
              <AlertCircle size={22} aria-hidden="true" />
              <h2>{t('pages.buyerRelease.invalidIdTitle')}</h2>
            </div>
            <p className="state-description">{t('pages.buyerRelease.invalidIdBody')}</p>
            <div className="fair-price-actions">
              <Link to="/buyer/lots" className="button button-primary touch-target">
                <ArrowLeft size={16} aria-hidden="true" /> {t('pages.buyerRelease.backToLots')}
              </Link>
            </div>
          </section>
        ) : lotQuery.isPending ? (
          <section className="content-card fair-price-skeleton" aria-busy="true" role="status">
            <p className="fair-price-loading-label">{t('pages.buyerRelease.loading')}</p>
            <div className="skeleton-line skeleton-title" />
            <div className="skeleton-line skeleton-price" />
            <div className="skeleton-line skeleton-body" />
          </section>
        ) : isUnauthorized ? (
          <section className="content-card state-card-vertical error-state" role="alert">
            <div className="state-header">
              <ShieldAlert size={22} aria-hidden="true" />
              <h2>{t('pages.buyerRelease.unauthorizedTitle')}</h2>
            </div>
            <p className="state-description">{t('pages.buyerRelease.unauthorizedBody')}</p>
            <div className="fair-price-actions">
              <Link to="/buyer/lots" className="button button-primary touch-target">
                <ArrowLeft size={16} aria-hidden="true" /> {t('pages.buyerRelease.backToLots')}
              </Link>
            </div>
          </section>
        ) : isNotFound ? (
          <section className="content-card state-card-vertical" role="status">
            <div className="state-header">
              <AlertCircle size={22} aria-hidden="true" />
              <h2>{t('pages.buyerRelease.notFoundTitle')}</h2>
            </div>
            <p className="state-description">{t('pages.buyerRelease.notFoundBody')}</p>
            <div className="fair-price-actions">
              <Link to="/buyer/lots" className="button button-primary touch-target">
                <ArrowLeft size={16} aria-hidden="true" /> {t('pages.buyerRelease.backToLots')}
              </Link>
            </div>
          </section>
        ) : lotQuery.isError || !lot ? (
          <section className="content-card state-card-vertical error-state" role="alert">
            <div className="state-header">
              <AlertCircle size={22} aria-hidden="true" />
              <h2>{t('common.errorTitle')}</h2>
            </div>
            <p className="state-description">{t('pages.buyerRelease.errorMessage')}</p>
            <div className="fair-price-actions">
              <button
                type="button"
                className="button button-primary touch-target"
                onClick={() => void lotQuery.refetch()}
              >
                <RefreshCw size={16} aria-hidden="true" /> {t('pages.farmerPrice.retry')}
              </button>
              <Link to="/buyer/lots" className="button button-outline touch-target">
                <ArrowLeft size={16} aria-hidden="true" /> {t('pages.buyerRelease.backToLots')}
              </Link>
            </div>
          </section>
        ) : (
          <>
            <section
              className="content-card lot-detail-card"
              aria-labelledby="stock-release-lot-heading"
            >
              <div className="lot-detail-top">
                <div>
                  <span className="eyebrow plain">{t('pages.buyerRelease.lotSummaryTitle')}</span>
                  <h2 id="stock-release-lot-heading" className="lot-detail-id">
                    {lot.id}
                  </h2>
                </div>
                <span className={`pill lot-status-badge ${statusBadgeClass}`}>
                  <PackageCheck size={14} aria-hidden="true" />
                  {statusBadgeText}
                </span>
              </div>

              <div className="release-available-hero" aria-live="polite">
                <span className="release-available-label">
                  {t('pages.buyerRelease.availableHeroLabel')}
                </span>
                <strong className="release-available-value">
                  {availableMilliKg !== null
                    ? `${formatNumericDisplay(lot.remaining_quantity_kg, language)} ${t('pages.buyerRelease.unitKg')}`
                    : t('pages.buyerRelease.unavailable')}
                </strong>
                <span className="release-available-sub">
                  {t('pages.buyerRelease.originalQuantitySummary', {
                    original: formatNumericDisplay(lot.original_quantity_kg, language),
                  })}
                </span>
              </div>

              <dl className="lot-detail-grid">
                <div className="lot-detail-field">
                  <dt>{t('pages.buyerRelease.lotIdLabel')}</dt>
                  <dd>{lot.id}</dd>
                </div>
                <div className="lot-detail-field">
                  <dt>{t('pages.buyerRelease.cropLabel')}</dt>
                  <dd>{resolveCropLabel(lot.crop, t)}</dd>
                </div>
                <div className="lot-detail-field">
                  <dt>{t('pages.buyerRelease.purposeLabel')}</dt>
                  <dd>
                    {lot.purpose
                      ? resolvePurposeLabel(lot.purpose, t)
                      : t('pages.buyerRelease.unavailable')}
                  </dd>
                </div>
                <div className="lot-detail-field">
                  <dt>{t('pages.buyerRelease.storageLocationLabel')}</dt>
                  <dd>{lot.storage_location || t('pages.buyerRelease.unavailable')}</dd>
                </div>
                <div className="lot-detail-field">
                  <dt>{t('pages.buyerRelease.expectedReleaseDateLabel')}</dt>
                  <dd>{expectedReleaseDisplay ?? t('pages.buyerRelease.unavailable')}</dd>
                </div>
              </dl>
            </section>

            {!isDeclared ? (
              <section
                className="content-card state-card-vertical"
                aria-labelledby="release-declaration-required-heading"
              >
                <div className="state-header">
                  <AlertCircle size={22} aria-hidden="true" />
                  <h2 id="release-declaration-required-heading">
                    {t('pages.buyerRelease.declarationRequiredTitle')}
                  </h2>
                </div>
                <p className="state-description">
                  {t('pages.buyerRelease.declarationRequiredBody')}
                </p>
                <div className="fair-price-actions">
                  <Link
                    to={`/buyer/lots/${lot.id}/declare-stock`}
                    className="button button-primary touch-target"
                  >
                    {t('pages.buyerRelease.goToDeclaration')}{' '}
                    <ArrowRight size={16} aria-hidden="true" />
                  </Link>
                </div>
              </section>
            ) : !hasAvailableStock ? (
              <section
                className="content-card state-card-vertical"
                aria-labelledby="release-empty-stock-heading"
              >
                <div className="state-header">
                  <Check size={22} aria-hidden="true" />
                  <h2 id="release-empty-stock-heading">
                    {t('pages.buyerRelease.emptyStockTitle')}
                  </h2>
                </div>
                <p className="state-description">{t('pages.buyerRelease.emptyStockBody')}</p>
                <div className="fair-price-actions">
                  <Link to="/buyer/lots" className="button button-outline touch-target">
                    <ArrowLeft size={16} aria-hidden="true" /> {t('pages.buyerRelease.backToLots')}
                  </Link>
                </div>
              </section>
            ) : (
              <section
                className="content-card stock-release-form-card"
                aria-labelledby="stock-release-form-heading"
              >
                <div className="stock-form-header">
                  <h2 id="stock-release-form-heading">{t('pages.buyerRelease.formTitle')}</h2>
                  <p>{t('pages.buyerRelease.formSubtitle')}</p>
                </div>

                {submitError ? (
                  <div className="stock-submit-error error-state" role="alert">
                    <AlertCircle size={18} aria-hidden="true" />
                    <span>{submitError}</span>
                  </div>
                ) : null}

                <form className="stock-declaration-form" onSubmit={handleSubmit} noValidate>
                  <div className="form-field">
                    <label htmlFor="release-lot-id">
                      {t('pages.buyerRelease.readonlyLotIdLabel')}
                    </label>
                    <input
                      id="release-lot-id"
                      type="text"
                      className="touch-target readonly-field"
                      value={lot.id}
                      readOnly
                      aria-readonly="true"
                    />
                  </div>

                  <div className="form-field">
                    <label htmlFor="release-quantity" data-required="true">
                      {t('pages.buyerRelease.quantityLabel')}
                    </label>
                    <input
                      id="release-quantity"
                      type="text"
                      inputMode="decimal"
                      className="touch-target"
                      value={quantityInput}
                      placeholder={t('pages.buyerRelease.quantityPlaceholder')}
                      onChange={(event) => {
                        setQuantityInput(event.target.value)
                        if (fieldErrors.quantity_kg) {
                          setFieldErrors((prev) => ({ ...prev, quantity_kg: undefined }))
                        }
                      }}
                      aria-required="true"
                      aria-invalid={Boolean(fieldErrors.quantity_kg)}
                      aria-describedby={
                        fieldErrors.quantity_kg
                          ? 'release-quantity-hint release-quantity-error'
                          : 'release-quantity-hint'
                      }
                      disabled={releaseMutation.isPending}
                    />
                    <span id="release-quantity-hint" className="field-hint">
                      {t('pages.buyerRelease.quantityHint', {
                        available: formatNumericDisplay(lot.remaining_quantity_kg, language),
                      })}
                    </span>
                    {fieldErrors.quantity_kg ? (
                      <p id="release-quantity-error" className="field-error" role="alert">
                        {fieldErrors.quantity_kg}
                      </p>
                    ) : null}
                  </div>

                  <div className="form-field">
                    <label htmlFor="release-actual-date">
                      {t('pages.buyerRelease.actualReleaseDateLabel')}
                    </label>
                    <input
                      id="release-actual-date"
                      type="text"
                      className="touch-target readonly-field"
                      value={t('pages.buyerRelease.actualReleaseDateAutoValue', {
                        today: todayFormatted,
                      })}
                      readOnly
                      aria-readonly="true"
                      aria-describedby="release-date-unavailable-note"
                    />
                    <p id="release-date-unavailable-note" className="stock-declared-note">
                      <Info size={16} aria-hidden="true" />
                      <span>{t('pages.buyerRelease.actualReleaseDateUnavailableNote')}</span>
                    </p>
                  </div>

                  <div className="form-field">
                    <label>{language.startsWith('bn') ? 'পুনর্বিক্রয় দর (৳/কেজি, ঐচ্ছিক)' : 'Resale price (BDT/kg, optional)'}
                      <input type="number" min="0.01" step="0.01" value={resaleRate} onChange={e=>setResaleRate(e.target.value)} />
                    </label>
                    <label htmlFor="release-notes">{t('pages.buyerRelease.notesLabel')}</label>
                    <textarea
                      id="release-notes"
                      className="release-notes-textarea"
                      rows={3}
                      value={noteInput}
                      placeholder={t('pages.buyerRelease.notesPlaceholder')}
                      onChange={(event) => {
                        setNoteInput(event.target.value)
                        if (fieldErrors.note) {
                          setFieldErrors((prev) => ({ ...prev, note: undefined }))
                        }
                      }}
                      aria-invalid={Boolean(fieldErrors.note)}
                      aria-describedby={
                        fieldErrors.note
                          ? 'release-notes-hint release-notes-error'
                          : 'release-notes-hint'
                      }
                      disabled={releaseMutation.isPending}
                    />
                    <span id="release-notes-hint" className="field-hint">
                      {t('pages.buyerRelease.notesHint', {
                        max: formatNumericDisplay(MAX_MOVEMENT_NOTE_LENGTH, language),
                        count: formatNumericDisplay(trimmedNoteLength, language),
                      })}
                    </span>
                    {fieldErrors.note ? (
                      <p id="release-notes-error" className="field-error" role="alert">
                        {fieldErrors.note}
                      </p>
                    ) : null}
                  </div>

                  <div className="stock-form-actions">
                    <button
                      type="submit"
                      className="button button-primary touch-target"
                      disabled={releaseMutation.isPending}
                      aria-busy={releaseMutation.isPending}
                    >
                      {releaseMutation.isPending
                        ? t('pages.buyerRelease.submitting')
                        : t('pages.buyerRelease.submitButton')}
                    </button>
                  </div>
                </form>
              </section>
            )}
          </>
        )}
      </main>
    </AppShell>
  )
}
