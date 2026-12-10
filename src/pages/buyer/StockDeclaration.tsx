import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Info,
  PackageCheck,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react'
import { ApiError } from '../../api/client'
import type { DeclarationPurpose } from '../../api/types'
import { useBuyerLotQuery, useDeclareStockMutation } from '../../api/useApi'
import { useAuth } from '../../app/useAuth'
import { formatDate, formatNumericDisplay, formatTimestamp, getTodayLocalDate } from '../../i18n/format'
import { AppShell } from '../../layout/AppShell'
import { isValidLotRouteId } from '../farmer/lotStatus'
import { resolveCropLabel, resolvePurposeLabel } from './buyerLotUtils'

const DECLARATION_PURPOSES: readonly DeclarationPurpose[] = [
  'storage',
  'resale',
  'wholesale',
  'processing',
  'other',
]

const MIN_STORAGE_LOCATION_LENGTH = 2
const MAX_STORAGE_LOCATION_LENGTH = 160

interface DeclarationFieldErrors {
  purpose?: string
  storage_location?: string
  expected_release_date?: string
}

function isDeclarationPurpose(value: string): value is DeclarationPurpose {
  return (DECLARATION_PURPOSES as readonly string[]).includes(value)
}

export function StockDeclaration() {
  const { t, i18n } = useTranslation()
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()

  const trimmedId = id?.trim()
  const isValidId = isValidLotRouteId(trimmedId)

  const lotQuery = useBuyerLotQuery(trimmedId, Boolean(user && isValidId))
  const declareMutation = useDeclareStockMutation()

  const [purpose, setPurpose] = useState<string>('storage')
  const [storageLocation, setStorageLocation] = useState('')
  const [expectedReleaseDate, setExpectedReleaseDate] = useState('')
  const [fieldErrors, setFieldErrors] = useState<DeclarationFieldErrors>({})
  const [submitError, setSubmitError] = useState('')
  const [successNotice, setSuccessNotice] = useState('')

  const submittingLockRef = useRef(false)

  const language = i18n.language || 'bn'
  const todayLocal = getTodayLocalDate()
  const lot = lotQuery.data
  const apiError = lotQuery.error instanceof ApiError ? lotQuery.error : null
  const isNotFound = apiError?.status === 404
  const isBuyerOwnerMismatch = Boolean(lot?.buyer_id && user?.id && lot.buyer_id !== user.id)
  const isUnauthorized =
    apiError?.status === 401 || apiError?.status === 403 || isBuyerOwnerMismatch
  const isDeclared = Boolean(lot?.purpose && lot.purpose.trim())

  function validateForm(): DeclarationFieldErrors {
    const errors: DeclarationFieldErrors = {}
    const today = getTodayLocalDate()
    const trimmedLocation = storageLocation.trim()

    if (!isDeclarationPurpose(purpose)) {
      errors.purpose = t('pages.buyerStockDeclaration.purposeRequired')
    }

    if (!trimmedLocation) {
      errors.storage_location = t('pages.buyerStockDeclaration.storageLocationRequired')
    } else if (trimmedLocation.length < MIN_STORAGE_LOCATION_LENGTH) {
      errors.storage_location = t('pages.buyerStockDeclaration.storageLocationTooShort', {
        min: formatNumericDisplay(MIN_STORAGE_LOCATION_LENGTH, language),
      })
    } else if (trimmedLocation.length > MAX_STORAGE_LOCATION_LENGTH) {
      errors.storage_location = t('pages.buyerStockDeclaration.storageLocationTooLong', {
        max: formatNumericDisplay(MAX_STORAGE_LOCATION_LENGTH, language),
      })
    }

    if (!expectedReleaseDate) {
      errors.expected_release_date = t('pages.buyerStockDeclaration.expectedReleaseDateRequired')
    } else if (!/^\d{4}-\d{2}-\d{2}$/.test(expectedReleaseDate) || expectedReleaseDate < today) {
      errors.expected_release_date = t('pages.buyerStockDeclaration.expectedReleaseDatePast')
    }

    return errors
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!lot || isDeclared || submittingLockRef.current || declareMutation.isPending) {
      return
    }

    setSubmitError('')
    setSuccessNotice('')

    const errors = validateForm()
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }

    if (!isDeclarationPurpose(purpose)) {
      return
    }

    submittingLockRef.current = true
    try {
      await declareMutation.mutateAsync({
        lotId: lot.id,
        payload: {
          purpose,
          storage_location: storageLocation.trim(),
          expected_release_date: expectedReleaseDate,
        },
      })
      setFieldErrors({})
      setSuccessNotice(t('pages.buyerStockDeclaration.successNotice'))
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 409) {
          setSubmitError(t('pages.buyerStockDeclaration.conflictError'))
          void lotQuery.refetch()
        } else if (error.status === 401 || error.status === 403) {
          setSubmitError(t('pages.buyerStockDeclaration.unauthorizedSubmitError'))
        } else if (error.status === 404) {
          setSubmitError(t('pages.buyerStockDeclaration.notFoundSubmitError'))
        } else if (error.status === 422 || error.status === 400) {
          setSubmitError(t('pages.buyerStockDeclaration.validationError'))
        } else if (error.status === 0) {
          setSubmitError(t('pages.buyerStockDeclaration.networkError'))
        } else {
          setSubmitError(t('pages.buyerStockDeclaration.serverError'))
        }
      } else {
        setSubmitError(t('pages.buyerStockDeclaration.networkError'))
      }
    } finally {
      submittingLockRef.current = false
    }
  }

  const trimmedLocationLength = storageLocation.trim().length
  const createdAtDisplay = formatTimestamp(lot?.created_at, language)
  const expectedReleaseDisplay = formatDate(lot?.expected_release_date, language)

  return (
    <AppShell>
      <main className="container market-main stock-declaration-page">
        <div className="welcome-row">
          <div>
            <span className="eyebrow plain">{t('pages.buyerStockDeclaration.eyebrow')}</span>
            <h1>{t('pages.buyerStockDeclaration.title')}</h1>
            <p>{t('pages.buyerStockDeclaration.subtitle')}</p>
          </div>
          <Link to="/buyer/lots" className="button button-outline touch-target">
            <ArrowLeft size={16} aria-hidden="true" /> {t('pages.buyerStockDeclaration.backToLots')}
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
              <h2>{t('pages.buyerStockDeclaration.invalidIdTitle')}</h2>
            </div>
            <p className="state-description">{t('pages.buyerStockDeclaration.invalidIdBody')}</p>
            <div className="fair-price-actions">
              <Link to="/buyer/lots" className="button button-primary touch-target">
                <ArrowLeft size={16} aria-hidden="true" />{' '}
                {t('pages.buyerStockDeclaration.backToLots')}
              </Link>
            </div>
          </section>
        ) : lotQuery.isPending ? (
          <section className="content-card fair-price-skeleton" aria-busy="true" role="status">
            <p className="fair-price-loading-label">{t('pages.buyerStockDeclaration.loading')}</p>
            <div className="skeleton-line skeleton-title" />
            <div className="skeleton-line skeleton-body" />
            <div className="skeleton-line skeleton-body" />
          </section>
        ) : isUnauthorized ? (
          <section className="content-card state-card-vertical error-state" role="alert">
            <div className="state-header">
              <ShieldAlert size={22} aria-hidden="true" />
              <h2>{t('pages.buyerStockDeclaration.unauthorizedTitle')}</h2>
            </div>
            <p className="state-description">{t('pages.buyerStockDeclaration.unauthorizedBody')}</p>
            <div className="fair-price-actions">
              <Link to="/buyer/lots" className="button button-primary touch-target">
                <ArrowLeft size={16} aria-hidden="true" />{' '}
                {t('pages.buyerStockDeclaration.backToLots')}
              </Link>
            </div>
          </section>
        ) : isNotFound ? (
          <section className="content-card state-card-vertical" role="status">
            <div className="state-header">
              <AlertCircle size={22} aria-hidden="true" />
              <h2>{t('pages.buyerStockDeclaration.notFoundTitle')}</h2>
            </div>
            <p className="state-description">{t('pages.buyerStockDeclaration.notFoundBody')}</p>
            <div className="fair-price-actions">
              <Link to="/buyer/lots" className="button button-primary touch-target">
                <ArrowLeft size={16} aria-hidden="true" />{' '}
                {t('pages.buyerStockDeclaration.backToLots')}
              </Link>
            </div>
          </section>
        ) : lotQuery.isError || !lot ? (
          <section className="content-card state-card-vertical error-state" role="alert">
            <div className="state-header">
              <AlertCircle size={22} aria-hidden="true" />
              <h2>{t('common.errorTitle')}</h2>
            </div>
            <p className="state-description">{t('pages.buyerStockDeclaration.errorMessage')}</p>
            <div className="fair-price-actions">
              <button
                type="button"
                className="button button-primary touch-target"
                onClick={() => void lotQuery.refetch()}
              >
                <RefreshCw size={16} aria-hidden="true" /> {t('pages.farmerPrice.retry')}
              </button>
              <Link to="/buyer/lots" className="button button-outline touch-target">
                <ArrowLeft size={16} aria-hidden="true" />{' '}
                {t('pages.buyerStockDeclaration.backToLots')}
              </Link>
            </div>
          </section>
        ) : (
          <>
            <section
              className="content-card lot-detail-card"
              aria-labelledby="stock-declaration-lot-heading"
            >
              <div className="lot-detail-top">
                <div>
                  <span className="eyebrow plain">
                    {t('pages.buyerStockDeclaration.lotSummaryTitle')}
                  </span>
                  <h2 id="stock-declaration-lot-heading" className="lot-detail-id">
                    {lot.id}
                  </h2>
                </div>
                <span
                  className={`pill lot-status-badge ${isDeclared ? 'status-confirmed' : 'status-pending'}`}
                >
                  <PackageCheck size={14} aria-hidden="true" />
                  {isDeclared
                    ? t('pages.buyerStockDeclaration.declaredBadge')
                    : t('pages.buyerStockDeclaration.pendingDeclarationBadge')}
                </span>
              </div>

              <dl className="lot-detail-grid">
                <div className="lot-detail-field">
                  <dt>{t('pages.buyerStockDeclaration.cropLabel')}</dt>
                  <dd>{resolveCropLabel(lot.crop, t)}</dd>
                </div>
                <div className="lot-detail-field">
                  <dt>{t('pages.buyerStockDeclaration.transactionIdLabel')}</dt>
                  <dd>{lot.transaction_id}</dd>
                </div>
                <div className="lot-detail-field">
                  <dt>{t('pages.buyerStockDeclaration.originalQuantityLabel')}</dt>
                  <dd>
                    {formatNumericDisplay(lot.original_quantity_kg, language)}{' '}
                    {t('pages.buyerStockDeclaration.unitKg')}
                  </dd>
                </div>
                <div className="lot-detail-field">
                  <dt>{t('pages.buyerStockDeclaration.remainingQuantityLabel')}</dt>
                  <dd>
                    {formatNumericDisplay(lot.remaining_quantity_kg, language)}{' '}
                    {t('pages.buyerStockDeclaration.unitKg')}
                  </dd>
                </div>
                <div className="lot-detail-field">
                  <dt>{t('pages.buyerStockDeclaration.createdAtLabel')}</dt>
                  <dd>{createdAtDisplay ?? t('pages.buyerStockDeclaration.unavailable')}</dd>
                </div>
              </dl>
            </section>

            {isDeclared ? (
              <section
                className="content-card stock-declared-card"
                aria-labelledby="stock-declared-heading"
              >
                <div className="state-header">
                  <Check size={20} aria-hidden="true" />
                  <h2 id="stock-declared-heading">
                    {t('pages.buyerStockDeclaration.alreadyDeclaredTitle')}
                  </h2>
                </div>
                <p className="stock-declared-note">
                  <Info size={16} aria-hidden="true" />
                  <span>{t('pages.buyerStockDeclaration.alreadyDeclaredBody')}</span>
                </p>
                <dl className="lot-detail-grid">
                  <div className="lot-detail-field">
                    <dt>{t('pages.buyerStockDeclaration.purposeLabel')}</dt>
                    <dd>
                      {lot.purpose
                        ? resolvePurposeLabel(lot.purpose, t)
                        : t('pages.buyerStockDeclaration.unavailable')}
                    </dd>
                  </div>
                  <div className="lot-detail-field">
                    <dt>{t('pages.buyerStockDeclaration.storageLocationLabel')}</dt>
                    <dd>{lot.storage_location || t('pages.buyerStockDeclaration.unavailable')}</dd>
                  </div>
                  <div className="lot-detail-field">
                    <dt>{t('pages.buyerStockDeclaration.expectedReleaseDateLabel')}</dt>
                    <dd>{expectedReleaseDisplay ?? t('pages.buyerStockDeclaration.unavailable')}</dd>
                  </div>
                </dl>
              </section>
            ) : (
              <section
                className="content-card stock-declaration-form-card"
                aria-labelledby="stock-declaration-form-heading"
              >
                <div className="stock-form-header">
                  <h2 id="stock-declaration-form-heading">
                    {t('pages.buyerStockDeclaration.formTitle')}
                  </h2>
                  <p>{t('pages.buyerStockDeclaration.formSubtitle')}</p>
                </div>

                {submitError ? (
                  <div className="stock-submit-error error-state" role="alert">
                    <AlertCircle size={18} aria-hidden="true" />
                    <span>{submitError}</span>
                  </div>
                ) : null}

                <form className="stock-declaration-form" onSubmit={handleSubmit} noValidate>
                  <div className="form-field">
                    <label htmlFor="declaration-purpose" data-required="true">
                      {t('pages.buyerStockDeclaration.purposeLabel')}
                    </label>
                    <select
                      id="declaration-purpose"
                      className="touch-target"
                      value={purpose}
                      onChange={(event) => {
                        setPurpose(event.target.value)
                        if (fieldErrors.purpose) {
                          setFieldErrors((prev) => ({ ...prev, purpose: undefined }))
                        }
                      }}
                      aria-required="true"
                      aria-invalid={Boolean(fieldErrors.purpose)}
                      aria-describedby={fieldErrors.purpose ? 'declaration-purpose-error' : undefined}
                      disabled={declareMutation.isPending}
                    >
                      {DECLARATION_PURPOSES.map((option) => (
                        <option key={option} value={option}>
                          {t(`pages.buyerStockDeclaration.purposes.${option}`)}
                        </option>
                      ))}
                    </select>
                    {fieldErrors.purpose ? (
                      <p id="declaration-purpose-error" className="field-error" role="alert">
                        {fieldErrors.purpose}
                      </p>
                    ) : null}
                  </div>

                  <div className="form-field">
                    <label htmlFor="declaration-storage-location" data-required="true">
                      {t('pages.buyerStockDeclaration.storageLocationLabel')}
                    </label>
                    <input
                      id="declaration-storage-location"
                      type="text"
                      className="touch-target"
                      value={storageLocation}
                      placeholder={t('pages.buyerStockDeclaration.storageLocationPlaceholder')}
                      onChange={(event) => {
                        setStorageLocation(event.target.value)
                        if (fieldErrors.storage_location) {
                          setFieldErrors((prev) => ({ ...prev, storage_location: undefined }))
                        }
                      }}
                      aria-required="true"
                      aria-invalid={Boolean(fieldErrors.storage_location)}
                      aria-describedby={
                        fieldErrors.storage_location
                          ? 'declaration-location-hint declaration-location-error'
                          : 'declaration-location-hint'
                      }
                      disabled={declareMutation.isPending}
                    />
                    <span id="declaration-location-hint" className="field-hint">
                      {t('pages.buyerStockDeclaration.storageLocationHint', {
                        min: formatNumericDisplay(MIN_STORAGE_LOCATION_LENGTH, language),
                        max: formatNumericDisplay(MAX_STORAGE_LOCATION_LENGTH, language),
                        count: formatNumericDisplay(trimmedLocationLength, language),
                      })}
                    </span>
                    {fieldErrors.storage_location ? (
                      <p id="declaration-location-error" className="field-error" role="alert">
                        {fieldErrors.storage_location}
                      </p>
                    ) : null}
                  </div>

                  <div className="form-field">
                    <label htmlFor="declaration-release-date" data-required="true">
                      {t('pages.buyerStockDeclaration.expectedReleaseDateLabel')}
                    </label>
                    <input
                      id="declaration-release-date"
                      type="date"
                      className="touch-target"
                      min={todayLocal}
                      value={expectedReleaseDate}
                      onChange={(event) => {
                        setExpectedReleaseDate(event.target.value)
                        if (fieldErrors.expected_release_date) {
                          setFieldErrors((prev) => ({ ...prev, expected_release_date: undefined }))
                        }
                      }}
                      aria-required="true"
                      aria-invalid={Boolean(fieldErrors.expected_release_date)}
                      aria-describedby={
                        fieldErrors.expected_release_date
                          ? 'declaration-date-hint declaration-date-error'
                          : 'declaration-date-hint'
                      }
                      disabled={declareMutation.isPending}
                    />
                    <span id="declaration-date-hint" className="field-hint">
                      {t('pages.buyerStockDeclaration.expectedReleaseDateHint')}
                    </span>
                    {fieldErrors.expected_release_date ? (
                      <p id="declaration-date-error" className="field-error" role="alert">
                        {fieldErrors.expected_release_date}
                      </p>
                    ) : null}
                  </div>

                  <div className="stock-form-actions">
                    <button
                      type="submit"
                      className="button button-primary touch-target"
                      disabled={declareMutation.isPending}
                      aria-busy={declareMutation.isPending}
                    >
                      {declareMutation.isPending
                        ? t('pages.buyerStockDeclaration.submitting')
                        : t('pages.buyerStockDeclaration.submitButton')}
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
