import { useId, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { AlertCircle, AlertTriangle, ArrowRight, RefreshCw, TrendingUp, Wheat } from 'lucide-react'
import { ApiError } from '../../api/client'
import { getApiErrorMessage } from '../../api/errorMessages'
import type { SaleCreatePayload } from '../../api/types'
import { apiClient, useBuyersQuery, useFairPriceQuery } from '../../api/useApi'
import { useAuth } from '../../app/useAuth'
import { normalizeDigits } from '../../auth/phone'
import { formatNumericDisplay, getTodayLocalDate } from '../../i18n/format'
import { AppShell } from '../../layout/AppShell'

const DEFAULT_SUPPORTED_CROPS = ['onion'] as const

interface SaleEntryProps {
  supportedCrops?: readonly string[]
}

type FieldErrors = Partial<
  Record<'crop' | 'quantity' | 'price' | 'saleDate' | 'buyerId' | 'district' | 'upazila', string>
>

function parsePositiveDecimal(raw: string, maxDecimals: number): string | null {
  const normalized = normalizeDigits(raw).trim()
  if (!normalized) return null
  const pattern = new RegExp(`^(?:\\d+)(?:\\.\\d{1,${maxDecimals}})?$`)
  if (!pattern.test(normalized)) return null
  const numeric = Number(normalized)
  if (!Number.isFinite(numeric) || numeric <= 0) return null
  return normalized
}

export function SaleEntry({ supportedCrops = DEFAULT_SUPPORTED_CROPS }: SaleEntryProps) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user } = useAuth()

  const cropId = useId()
  const quantityId = useId()
  const priceId = useId()
  const dateId = useId()
  const buyerIdAttr = useId()
  const districtId = useId()
  const upazilaId = useId()
  const confirmId = useId()

  const todayLocalDate = useMemo(() => getTodayLocalDate(), [])
  const profileDistrict = user?.district?.trim() ?? ''
  const profileUpazila = user?.upazila?.trim() ?? ''
  const needsLocationInputs = !profileDistrict || !profileUpazila

  const [crop, setCrop] = useState<string>(supportedCrops[0] ?? 'onion')
  const [quantityInput, setQuantityInput] = useState('')
  const [priceInput, setPriceInput] = useState('')
  const [saleDate, setSaleDate] = useState(todayLocalDate)
  const [buyerId, setBuyerId] = useState('')
  const [manualDistrict, setManualDistrict] = useState('')
  const [manualUpazila, setManualUpazila] = useState('')
  const [confirmedSignature, setConfirmedSignature] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [submitError, setSubmitError] = useState('')

  const submittingLockRef = useRef(false)

  const effectiveDistrict = profileDistrict || manualDistrict.trim()
  const effectiveUpazila = profileUpazila || manualUpazila.trim()

  const buyersQuery = useBuyersQuery(Boolean(user))
  const buyers = buyersQuery.data ?? []

  const fairPriceEnabled = Boolean(user && effectiveUpazila)
  const priceQuery = useFairPriceQuery(
    {
      district: effectiveDistrict || undefined,
      upazila: effectiveUpazila,
      crop,
    },
    {
      enabled: fairPriceEnabled,
      dateKey: todayLocalDate,
    },
  )

  const isFairPriceLoading = fairPriceEnabled && priceQuery.isLoading
  const hasValidFairPrice = Boolean(
    priceQuery.isSuccess &&
      priceQuery.data &&
      Number.isFinite(Number(priceQuery.data.minimum)) &&
      Number.isFinite(Number(priceQuery.data.maximum)),
  )

  const parsedPrice = parsePositiveDecimal(priceInput, 2)
  const minPrice = hasValidFairPrice && priceQuery.data ? Number(priceQuery.data.minimum) : null
  const maxPrice = hasValidFairPrice && priceQuery.data ? Number(priceQuery.data.maximum) : null
  const numericEnteredPrice = parsedPrice !== null ? Number(parsedPrice) : null

  const isOutOfRange = Boolean(
    hasValidFairPrice &&
      minPrice !== null &&
      maxPrice !== null &&
      numericEnteredPrice !== null &&
      (numericEnteredPrice < minPrice || numericEnteredPrice > maxPrice),
  )

  const warningSignature =
    isOutOfRange && priceQuery.data && parsedPrice
      ? `${crop}|${parsedPrice}|${priceQuery.data.minimum}|${priceQuery.data.maximum}`
      : null

  const outOfRangeConfirmed = Boolean(warningSignature && confirmedSignature === warningSignature)

  const mutation = useMutation({
    mutationFn: (payload: SaleCreatePayload) => apiClient.createLot(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['transactions'] })
      await queryClient.invalidateQueries({ queryKey: ['lots'] })
      navigate('/farmer/lots', {
        replace: true,
        state: { saleCreatedNotice: t('pages.farmerSale.submitSuccess') },
      })
    },
    onError: (err) => {
      submittingLockRef.current = false
      if (
        err instanceof ApiError &&
        (err.status === 400 || err.status === 401 || err.status === 403 || err.status === 422 || err.status === 429)
      ) {
        setSubmitError(getApiErrorMessage(err, { t }))
        return
      }
      setSubmitError(t('pages.farmerSale.submitError'))
    },
  })

  function validateForm(): SaleCreatePayload | null {
    const errors: FieldErrors = {}

    if (!crop || !supportedCrops.includes(crop)) {
      errors.crop = t('pages.farmerSale.invalidCrop')
    }

    const normalizedQty = parsePositiveDecimal(quantityInput, 3)
    if (!quantityInput.trim()) {
      errors.quantity = t('pages.farmerSale.requiredField')
    } else if (!normalizedQty) {
      errors.quantity = t('pages.farmerSale.invalidQuantity')
    }

    const normalizedPrice = parsePositiveDecimal(priceInput, 2)
    if (!priceInput.trim()) {
      errors.price = t('pages.farmerSale.requiredField')
    } else if (!normalizedPrice) {
      errors.price = t('pages.farmerSale.invalidPrice')
    }

    if (!saleDate || !/^\d{4}-\d{2}-\d{2}$/.test(saleDate)) {
      errors.saleDate = t('pages.farmerSale.requiredField')
    } else if (saleDate > todayLocalDate) {
      errors.saleDate = t('pages.farmerSale.futureDateError')
    }

    if (!buyerId || !buyers.some((b) => b.id === buyerId)) {
      errors.buyerId = t('pages.farmerSale.requiredField')
    }

    if (!effectiveDistrict || effectiveDistrict.length < 2) {
      errors.district = t('pages.farmerSale.requiredField')
    }

    if (!effectiveUpazila || effectiveUpazila.length < 2) {
      errors.upazila = t('pages.farmerSale.requiredField')
    }

    setFieldErrors(errors)
    if (Object.keys(errors).length > 0 || !normalizedQty || !normalizedPrice) {
      return null
    }

    return {
      buyer_id: buyerId,
      crop,
      quantity_kg: normalizedQty,
      price_per_kg: normalizedPrice,
      district: effectiveDistrict,
      upazila: effectiveUpazila,
      sale_date: saleDate,
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submittingLockRef.current || mutation.isPending || isFairPriceLoading) {
      return
    }
    setSubmitError('')

    const payload = validateForm()
    if (!payload) return

    if (isOutOfRange && !outOfRangeConfirmed) {
      return
    }

    submittingLockRef.current = true
    mutation.mutate(payload)
  }

  const language = i18n.language || 'bn'
  const buyersBlocked = Boolean(user && (buyersQuery.isLoading || buyersQuery.isError || buyers.length === 0))
  const submitDisabled =
    mutation.isPending ||
    isFairPriceLoading ||
    buyersBlocked ||
    (isOutOfRange && !outOfRangeConfirmed)

  return (
    <AppShell>
      <main className="container market-main sale-entry-page">
        <header className="fair-price-header">
          <span className="eyebrow plain">{t('pages.farmerSale.eyebrow')}</span>
          <h1>{t('pages.farmerSale.title')}</h1>
          <p className="fair-price-subtitle">{t('pages.farmerSale.subtitle')}</p>
        </header>

        <div className="sale-entry-layout">
          <section className="content-card sale-entry-card">
            <div className="card-title-row">
              <div>
                <h2>{t('pages.farmerSale.title')}</h2>
                <p>{t('pages.farmerSale.subtitle')}</p>
              </div>
              <span className="card-title-icon">
                <Wheat size={19} aria-hidden="true" />
              </span>
            </div>

            <form className="form-stack compact-form sale-entry-form" onSubmit={handleSubmit} noValidate>
              <div className="form-field">
                <label htmlFor={cropId}>
                  {t('pages.farmerPrice.cropLabel')}
                  <select
                    id={cropId}
                    name="crop"
                    value={crop}
                    onChange={(e) => {
                      setCrop(e.target.value)
                      setConfirmedSignature(null)
                      setFieldErrors((prev) => ({ ...prev, crop: undefined }))
                    }}
                    aria-describedby={fieldErrors.crop ? `${cropId}-error` : undefined}
                    aria-invalid={Boolean(fieldErrors.crop)}
                    aria-required="true"
                    required
                  >
                    {supportedCrops.map((cropOption) => (
                      <option key={cropOption} value={cropOption}>
                        {cropOption === 'onion' ? t('pages.farmerPrice.cropOnion') : cropOption}
                      </option>
                    ))}
                  </select>
                </label>
                {fieldErrors.crop ? (
                  <span id={`${cropId}-error`} className="field-error-text" role="alert">
                    {fieldErrors.crop}
                  </span>
                ) : null}
              </div>

              <div className="form-row">
                <div className="form-field">
                  <label htmlFor={quantityId}>
                    {t('pages.farmerSale.quantityKgLabel')}
                    <input
                      id={quantityId}
                      name="quantity_kg"
                      type="text"
                      inputMode="decimal"
                      placeholder={t('pages.farmerSale.quantityPlaceholder')}
                      value={quantityInput}
                      onChange={(e) => {
                        setQuantityInput(e.target.value)
                        setFieldErrors((prev) => ({ ...prev, quantity: undefined }))
                      }}
                      aria-describedby={fieldErrors.quantity ? `${quantityId}-error` : undefined}
                      aria-invalid={Boolean(fieldErrors.quantity)}
                      required
                    />
                  </label>
                  {fieldErrors.quantity ? (
                    <span id={`${quantityId}-error`} className="field-error-text" role="alert">
                      {fieldErrors.quantity}
                    </span>
                  ) : null}
                </div>

                <div className="form-field">
                  <label htmlFor={priceId}>
                    {t('pages.farmerSale.pricePerKgLabel')}
                    <input
                      id={priceId}
                      name="price_per_kg"
                      type="text"
                      inputMode="decimal"
                      placeholder={t('pages.farmerSale.pricePlaceholder')}
                      value={priceInput}
                      onChange={(e) => {
                        setPriceInput(e.target.value)
                        setConfirmedSignature(null)
                        setFieldErrors((prev) => ({ ...prev, price: undefined }))
                      }}
                      aria-describedby={fieldErrors.price ? `${priceId}-error` : undefined}
                      aria-invalid={Boolean(fieldErrors.price)}
                      required
                    />
                  </label>
                  {fieldErrors.price ? (
                    <span id={`${priceId}-error`} className="field-error-text" role="alert">
                      {fieldErrors.price}
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="form-field">
                <label htmlFor={dateId}>
                  {t('pages.farmerSale.saleDateLabel')}
                  <input
                    id={dateId}
                    name="sale_date"
                    type="date"
                    max={todayLocalDate}
                    value={saleDate}
                    onChange={(e) => {
                      setSaleDate(e.target.value)
                      setFieldErrors((prev) => ({ ...prev, saleDate: undefined }))
                    }}
                    aria-describedby={fieldErrors.saleDate ? `${dateId}-error` : undefined}
                    aria-invalid={Boolean(fieldErrors.saleDate)}
                    required
                  />
                </label>
                {fieldErrors.saleDate ? (
                  <span id={`${dateId}-error`} className="field-error-text" role="alert">
                    {fieldErrors.saleDate}
                  </span>
                ) : null}
              </div>

              {needsLocationInputs ? (
                <>
                  <p className="field-hint">{t('pages.farmerSale.locationMissingHint')}</p>
                  <div className="form-row">
                    <div className="form-field">
                      <label htmlFor={districtId}>
                        {t('pages.farmerSale.districtLabel')}
                        <input
                          id={districtId}
                          name="district"
                          type="text"
                          value={profileDistrict || manualDistrict}
                          readOnly={Boolean(profileDistrict)}
                          onChange={(e) => {
                            setManualDistrict(e.target.value)
                            setFieldErrors((prev) => ({ ...prev, district: undefined }))
                          }}
                          aria-describedby={fieldErrors.district ? `${districtId}-error` : undefined}
                          aria-invalid={Boolean(fieldErrors.district)}
                          required
                        />
                      </label>
                      {fieldErrors.district ? (
                        <span id={`${districtId}-error`} className="field-error-text" role="alert">
                          {fieldErrors.district}
                        </span>
                      ) : null}
                    </div>

                    <div className="form-field">
                      <label htmlFor={upazilaId}>
                        {t('pages.farmerSale.upazilaLabel')}
                        <input
                          id={upazilaId}
                          name="upazila"
                          type="text"
                          value={profileUpazila || manualUpazila}
                          readOnly={Boolean(profileUpazila)}
                          onChange={(e) => {
                            setManualUpazila(e.target.value)
                            setConfirmedSignature(null)
                            setFieldErrors((prev) => ({ ...prev, upazila: undefined }))
                          }}
                          aria-describedby={fieldErrors.upazila ? `${upazilaId}-error` : undefined}
                          aria-invalid={Boolean(fieldErrors.upazila)}
                          required
                        />
                      </label>
                      {fieldErrors.upazila ? (
                        <span id={`${upazilaId}-error`} className="field-error-text" role="alert">
                          {fieldErrors.upazila}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </>
              ) : null}

              <div className="form-field">
                <label htmlFor={buyerIdAttr}>
                  {t('pages.farmerSale.buyerLabel')}
                  <select
                    id={buyerIdAttr}
                    name="buyer_id"
                    value={buyerId}
                    disabled={buyersQuery.isLoading || buyersQuery.isError || buyers.length === 0}
                    onChange={(e) => {
                      setBuyerId(e.target.value)
                      setFieldErrors((prev) => ({ ...prev, buyerId: undefined }))
                    }}
                    aria-describedby={fieldErrors.buyerId ? `${buyerIdAttr}-error` : undefined}
                    aria-invalid={Boolean(fieldErrors.buyerId)}
                    required
                  >
                    <option value="" disabled>
                      {buyersQuery.isLoading
                        ? t('pages.farmerSale.buyerLoading')
                        : t('pages.farmerSale.selectBuyer')}
                    </option>
                    {buyers.map((buyer) => (
                      <option key={buyer.id} value={buyer.id}>
                        {buyer.name}
                      </option>
                    ))}
                  </select>
                </label>
                {fieldErrors.buyerId ? (
                  <span id={`${buyerIdAttr}-error`} className="field-error-text" role="alert">
                    {fieldErrors.buyerId}
                  </span>
                ) : null}
              </div>

              {buyersQuery.isError ? (
                <div className="buyer-state-row" role="alert">
                  <span>{t('pages.farmerSale.buyerUnavailable')}</span>
                  <button
                    type="button"
                    className="button button-outline button-small touch-target"
                    onClick={() => void buyersQuery.refetch()}
                  >
                    <RefreshCw size={14} aria-hidden="true" /> {t('pages.farmerPrice.retry')}
                  </button>
                </div>
              ) : !buyersQuery.isLoading && buyers.length === 0 ? (
                <div className="buyer-state-row" role="status">
                  <span>{t('pages.farmerSale.emptyBuyers')}</span>
                </div>
              ) : null}

              {isFairPriceLoading ? (
                <div className="fair-price-summary-box" role="status" aria-busy="true">
                  <span>{t('pages.farmerSale.fairPriceLoading')}</span>
                </div>
              ) : isOutOfRange ? (
                <div className="fair-warning-box" role="alert">
                  <div className="fair-warning-title">
                    <AlertTriangle size={18} aria-hidden="true" />
                    <span>{t('pages.farmerSale.outOfRangeWarning')}</span>
                  </div>
                  <label className="checkbox-row" htmlFor={confirmId}>
                    <input
                      id={confirmId}
                      type="checkbox"
                      checked={outOfRangeConfirmed}
                      onChange={(e) => {
                        setConfirmedSignature(e.target.checked ? warningSignature : null)
                      }}
                    />
                    <span>{t('pages.farmerSale.confirmOutOfRange')}</span>
                  </label>
                </div>
              ) : null}

              {submitError ? (
                <div className="form-error" role="alert">
                  <AlertCircle size={15} aria-hidden="true" /> {submitError}
                </div>
              ) : null}

              <button
                type="submit"
                className="button button-primary button-full touch-target"
                disabled={submitDisabled}
                aria-busy={mutation.isPending}
              >
                {mutation.isPending ? t('pages.farmerSale.submittingSale') : t('pages.farmerSale.submitSale')}{' '}
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </form>
          </section>

          <aside className="content-card sale-entry-card" aria-label={t('pages.farmerSale.fairPriceTodayRange')}>
            <div className="card-title-row">
              <div>
                <h2>{t('pages.farmerSale.fairPriceTodayRange')}</h2>
                <p>{effectiveUpazila || t('pages.farmerPrice.unavailable')}</p>
              </div>
              <span className="card-title-icon">
                <TrendingUp size={19} aria-hidden="true" />
              </span>
            </div>

            {isFairPriceLoading ? (
              <div className="fair-price-summary-box" role="status" aria-busy="true">
                <span>{t('pages.farmerSale.fairPriceLoading')}</span>
              </div>
            ) : hasValidFairPrice && priceQuery.data ? (
              <div className="fair-price-summary-box">
                <strong>
                  ৳ {formatNumericDisplay(priceQuery.data.minimum, language)} –{' '}
                  {formatNumericDisplay(priceQuery.data.maximum, language)} / {t('pages.farmerPrice.perKg')}
                </strong>
                {priceQuery.data.methodology ? (
                  <p className="empty-note">{priceQuery.data.methodology}</p>
                ) : null}
              </div>
            ) : priceQuery.isError || !fairPriceEnabled ? (
              <div className="fair-price-summary-box" role="status">
                <span>{t('pages.farmerSale.fairPriceUnavailable')}</span>
              </div>
            ) : null}
          </aside>
        </div>
      </main>
    </AppShell>
  )
}

export default SaleEntry
