import { useId, useMemo, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react'
import type { BulkConfirmResponse, BulkPreviewResponse } from '../../api/types'
import { useBulkConfirmMutation, useBulkPreviewMutation } from '../../api/useApi'
import { useToast } from '../../app/useToast'
import { formatDate, formatNumericDisplay, formatTimestamp, getTodayLocalDate } from '../../i18n/format'
import { AppShell } from '../../layout/AppShell'
import {
  buildSampleBulkCsv,
  formatBytesCompact,
  mapBulkApiErrorKey,
  parseAndValidateBulkCsv,
} from './bulkUploadUtils'
import type { ClientCsvPreviewRow, ClientParsedCsvResult } from './bulkUploadUtils'

function formatTranslationParams(
  params: Record<string, string | number> | undefined,
  language: string,
): Record<string, string | number> {
  if (!params) return {}
  const formatted: Record<string, string | number> = {}
  for (const [key, value] of Object.entries(params)) {
    formatted[key] = typeof value === 'number' ? formatNumericDisplay(value, language) : value
  }
  return formatted
}

export function BulkUpload() {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const language = i18n.language || 'bn'

  const fileInputId = useId()
  const fileHintId = useId()
  const fileErrorId = useId()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const previewLockRef = useRef(false)
  const confirmLockRef = useRef(false)

  const previewMutation = useBulkPreviewMutation()
  const confirmMutation = useBulkConfirmMutation()

  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [isParsingFile, setIsParsingFile] = useState(false)
  const [clientResult, setClientResult] = useState<ClientParsedCsvResult | null>(null)
  const [serverPreview, setServerPreview] = useState<BulkPreviewResponse | null>(null)
  const [confirmResult, setConfirmResult] = useState<BulkConfirmResponse | null>(null)
  const [apiError, setApiError] = useState<{
    key: string
    params?: Record<string, string | number>
  } | null>(null)

  const clientRowsByNumber = useMemo(() => {
    const map = new Map<number, ClientCsvPreviewRow>()
    if (clientResult && clientResult.ok) {
      for (const row of clientResult.rows) {
        map.set(row.rowNumber, row)
      }
    }
    return map
  }, [clientResult])

  const resetWorkflow = () => {
    setSelectedFile(null)
    setClientResult(null)
    setServerPreview(null)
    setConfirmResult(null)
    setApiError(null)
    previewMutation.reset()
    confirmMutation.reset()
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleDownloadSample = () => {
    const csvContent = `\uFEFF${buildSampleBulkCsv(getTodayLocalDate())}`
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', 'swachchhohat-bulk-sales-sample.csv')
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    toast.info(t('toasts.sampleCsvDownloaded'), { dedupeKey: 'bulk-sample-csv' })
  }

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null
    setServerPreview(null)
    setConfirmResult(null)
    setApiError(null)
    previewMutation.reset()
    confirmMutation.reset()

    if (!file) {
      setSelectedFile(null)
      setClientResult(null)
      return
    }

    setSelectedFile(file)
    setIsParsingFile(true)
    try {
      const parsed = await parseAndValidateBulkCsv(file)
      setClientResult(parsed)
    } finally {
      setIsParsingFile(false)
    }
  }

  const handlePreviewOnServer = async () => {
    if (
      !selectedFile ||
      !clientResult?.ok ||
      isParsingFile ||
      previewLockRef.current ||
      previewMutation.isPending ||
      confirmLockRef.current ||
      confirmMutation.isPending
    ) {
      return
    }

    previewLockRef.current = true
    setApiError(null)
    setConfirmResult(null)
    try {
      const response = await previewMutation.mutateAsync(selectedFile)
      setServerPreview(response)
    } catch (err) {
      setApiError(mapBulkApiErrorKey(err))
    } finally {
      previewLockRef.current = false
    }
  }

  const handleConfirmBatch = async () => {
    if (
      !serverPreview ||
      serverPreview.valid_count === 0 ||
      Boolean(confirmResult) ||
      confirmLockRef.current ||
      confirmMutation.isPending ||
      previewLockRef.current ||
      previewMutation.isPending
    ) {
      return
    }

    confirmLockRef.current = true
    setApiError(null)
    try {
      const result = await confirmMutation.mutateAsync(serverPreview.batch_id)
      setConfirmResult(result)
    } catch (err) {
      setApiError(mapBulkApiErrorKey(err))
    } finally {
      confirmLockRef.current = false
    }
  }

  const isBusy = isParsingFile || previewMutation.isPending || confirmMutation.isPending
  const showingServerPreview = Boolean(serverPreview)

  return (
    <AppShell>
      <main className="container market-main bulk-upload-page">
        <div className="welcome-row">
          <div>
            <span className="eyebrow plain">{t('pages.farmerBulk.eyebrow')}</span>
            <h1>{t('pages.farmerBulk.title')}</h1>
            <p>{t('pages.farmerBulk.subtitle')}</p>
          </div>
          <div className="bulk-header-actions">
            <button
              type="button"
              className="button button-secondary touch-target"
              onClick={handleDownloadSample}
            >
              <Download size={16} aria-hidden="true" />
              {t('pages.farmerBulk.downloadTemplate')}
            </button>
          </div>
        </div>

        <section className="content-card bulk-instructions-card" aria-labelledby="bulk-rules-title">
          <div className="bulk-instructions-head">
            <FileSpreadsheet size={20} aria-hidden="true" />
            <h2 id="bulk-rules-title">{t('pages.farmerBulk.instructionsTitle')}</h2>
          </div>
          <p className="state-description">{t('pages.farmerBulk.instructionsBody')}</p>
          <ul className="bulk-rules-list">
            <li>{t('pages.farmerBulk.requiredColumnsLabel')}</li>
            <li>{t('pages.farmerBulk.optionalColumnLabel')}</li>
            <li>{t('pages.farmerBulk.limitsSummary')}</li>
          </ul>
        </section>

        <section className="content-card bulk-picker-card" aria-labelledby="bulk-picker-title">
          <h2 id="bulk-picker-title">{t('pages.farmerBulk.uploadSectionTitle')}</h2>

          <div className="form-group">
            <label htmlFor={fileInputId} className="bulk-file-label">
              {t('pages.farmerBulk.fileInputLabel')}
            </label>
            <input
              ref={fileInputRef}
              id={fileInputId}
              type="file"
              accept=".csv,text/csv,application/csv"
              aria-describedby={
                clientResult && !clientResult.ok ? `${fileHintId} ${fileErrorId}` : fileHintId
              }
              aria-invalid={Boolean(clientResult && !clientResult.ok)}
              disabled={isBusy}
              onChange={handleFileChange}
              className="bulk-file-input"
            />
            <p id={fileHintId} className="field-hint">
              {t('pages.farmerBulk.fileInputHint')}
            </p>
          </div>

          {selectedFile ? (
            <div className="bulk-selected-file-bar">
              <div className="bulk-selected-file-meta">
                <strong>{t('pages.farmerBulk.selectedFileLabel')}:</strong>{' '}
                <span>{selectedFile.name}</span>{' '}
                <span className="pill-badge">
                  {formatNumericDisplay(formatBytesCompact(selectedFile.size), language)}
                </span>
              </div>
              <button
                type="button"
                className="button button-secondary touch-target"
                onClick={resetWorkflow}
                disabled={isBusy}
              >
                <Trash2 size={15} aria-hidden="true" />
                {t('pages.farmerBulk.clearFile')}
              </button>
            </div>
          ) : null}

          {clientResult && !clientResult.ok ? (
            <div id={fileErrorId} className="notice-banner error-state" role="alert">
              <AlertCircle size={18} aria-hidden="true" />
              <span>
                {t(
                  clientResult.fatalErrorKey,
                  formatTranslationParams(clientResult.fatalErrorParams, language),
                )}
              </span>
            </div>
          ) : null}

          {apiError ? (
            <div className="notice-banner error-state" role="alert">
              <AlertCircle size={18} aria-hidden="true" />
              <span>{t(apiError.key, formatTranslationParams(apiError.params, language))}</span>
            </div>
          ) : null}

          {isParsingFile ? (
            <div className="notice-banner" role="status" aria-live="polite">
              <RefreshCw size={16} aria-hidden="true" />
              <span>{t('common.loading')}</span>
            </div>
          ) : null}
        </section>

        {confirmResult ? (
          <section className="content-card bulk-success-card" role="status" aria-live="polite">
            <div className="state-header bulk-success-header">
              <CheckCircle2 size={24} aria-hidden="true" />
              <h2>{t('pages.farmerBulk.confirmSuccessTitle')}</h2>
            </div>
            <p className="state-description">
              {t('pages.farmerBulk.confirmSuccessBody', {
                count: formatNumericDisplay(confirmResult.created_count, language),
                invalid: formatNumericDisplay(confirmResult.invalid_count, language),
              })}
            </p>
            <div className="bulk-actions-row">
              <Link to="/farmer/lots" className="button button-primary touch-target">
                {t('pages.farmerBulk.viewMyLots')}
              </Link>
              <button
                type="button"
                className="button button-secondary touch-target"
                onClick={resetWorkflow}
              >
                {t('pages.farmerBulk.uploadAnother')}
              </button>
            </div>
          </section>
        ) : null}

        {clientResult?.ok && !showingServerPreview && !confirmResult ? (
          <section className="content-card bulk-preview-card" aria-labelledby="client-preview-heading">
            <div className="bulk-preview-header">
              <div>
                <h2 id="client-preview-heading">{t('pages.farmerBulk.clientPreviewTitle')}</h2>
                <p className="state-description">{t('pages.farmerBulk.reuploadPrompt')}</p>
              </div>
              <button
                type="button"
                className="button button-primary touch-target"
                disabled={isBusy}
                aria-busy={previewMutation.isPending}
                onClick={handlePreviewOnServer}
              >
                <Upload size={16} aria-hidden="true" />
                {previewMutation.isPending
                  ? t('pages.farmerBulk.previewingOnServer')
                  : t('pages.farmerBulk.previewOnServer')}
              </button>
            </div>

            <div className="bulk-summary-grid">
              <div className="bulk-summary-stat">
                <span>{t('pages.farmerBulk.summaryTotalRows')}</span>
                <strong>{formatNumericDisplay(clientResult.rows.length, language)}</strong>
              </div>
              <div className="bulk-summary-stat bulk-stat-valid">
                <span>{t('pages.farmerBulk.summaryValidRows')}</span>
                <strong>{formatNumericDisplay(clientResult.validCount, language)}</strong>
              </div>
              <div className="bulk-summary-stat bulk-stat-invalid">
                <span>{t('pages.farmerBulk.summaryInvalidRows')}</span>
                <strong>{formatNumericDisplay(clientResult.invalidCount, language)}</strong>
              </div>
            </div>

            <div className="table-scroll lots-table-desktop" aria-label={t('pages.farmerBulk.clientPreviewTitle')}>
              <table className="lots-table">
                <thead>
                  <tr>
                    <th scope="col">{t('pages.farmerBulk.colRowNumber')}</th>
                    <th scope="col">{t('pages.farmerBulk.colStatus')}</th>
                    <th scope="col">{t('pages.farmerBulk.colBuyer')}</th>
                    <th scope="col">{t('pages.farmerBulk.colCrop')}</th>
                    <th scope="col">{t('pages.farmerBulk.colQuantity')}</th>
                    <th scope="col">{t('pages.farmerBulk.colPrice')}</th>
                    <th scope="col">{t('pages.farmerBulk.colLocation')}</th>
                    <th scope="col">{t('pages.farmerBulk.colDate')}</th>
                    <th scope="col">{t('pages.farmerBulk.colIssues')}</th>
                  </tr>
                </thead>
                <tbody>
                  {clientResult.rows.map((row) => (
                    <tr key={row.rowNumber}>
                      <td>{formatNumericDisplay(row.rowNumber, language)}</td>
                      <td>
                        <span
                          className={`pill-badge lot-status-badge ${
                            row.valid ? 'status-confirmed' : 'status-rejected'
                          }`}
                        >
                          {row.valid ? (
                            <CheckCircle2 size={14} aria-hidden="true" />
                          ) : (
                            <AlertTriangle size={14} aria-hidden="true" />
                          )}
                          <span>
                            {row.valid
                              ? t('pages.farmerBulk.clientPrecheckValid')
                              : t('pages.farmerBulk.clientPrecheckInvalid')}
                          </span>
                        </span>
                      </td>
                      <td>{row.buyerPhone || '—'}</td>
                      <td>{row.crop || '—'}</td>
                      <td>{row.quantityKg ? formatNumericDisplay(row.quantityKg, language) : '—'}</td>
                      <td>{row.pricePerKg ? formatNumericDisplay(row.pricePerKg, language) : '—'}</td>
                      <td>
                        {row.district || row.upazila
                          ? `${row.district || '—'}, ${row.upazila || '—'}`
                          : '—'}
                      </td>
                      <td>{row.saleDate ? (formatDate(row.saleDate, language) ?? row.saleDate) : '—'}</td>
                      <td>
                        {row.errors.length > 0 ? (
                          <ul className="bulk-cell-error-list">
                            {row.errors.map((errorItem, errorIndex) => (
                              <li key={`${row.rowNumber}-${errorIndex}`}>
                                {t(errorItem.key, formatTranslationParams(errorItem.params, language))}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="lots-cards-mobile" aria-label={t('pages.farmerBulk.clientPreviewTitle')}>
              {clientResult.rows.map((row) => (
                <li key={row.rowNumber} className="lot-mobile-card">
                  <div className="lot-mobile-top">
                    <div>
                      <strong>
                        {t('pages.farmerBulk.colRowNumber')}{' '}
                        {formatNumericDisplay(row.rowNumber, language)}
                      </strong>
                      <span className="lot-mobile-id">{row.buyerPhone || '—'}</span>
                    </div>
                    <span
                      className={`pill-badge lot-status-badge ${
                        row.valid ? 'status-confirmed' : 'status-rejected'
                      }`}
                    >
                      {row.valid ? (
                        <CheckCircle2 size={14} aria-hidden="true" />
                      ) : (
                        <AlertTriangle size={14} aria-hidden="true" />
                      )}
                      <span>
                        {row.valid
                          ? t('pages.farmerBulk.clientPrecheckValid')
                          : t('pages.farmerBulk.clientPrecheckInvalid')}
                      </span>
                    </span>
                  </div>
                  <dl className="lot-mobile-meta">
                    <div>
                      <dt>{t('pages.farmerBulk.colCrop')}</dt>
                      <dd>{row.crop || '—'}</dd>
                    </div>
                    <div>
                      <dt>{t('pages.farmerBulk.colQuantity')}</dt>
                      <dd>{row.quantityKg ? formatNumericDisplay(row.quantityKg, language) : '—'}</dd>
                    </div>
                    <div>
                      <dt>{t('pages.farmerBulk.colPrice')}</dt>
                      <dd>{row.pricePerKg ? formatNumericDisplay(row.pricePerKg, language) : '—'}</dd>
                    </div>
                    <div>
                      <dt>{t('pages.farmerBulk.colDate')}</dt>
                      <dd>{row.saleDate ? (formatDate(row.saleDate, language) ?? row.saleDate) : '—'}</dd>
                    </div>
                  </dl>
                  {row.errors.length > 0 ? (
                    <ul className="bulk-cell-error-list">
                      {row.errors.map((errorItem, errorIndex) => (
                        <li key={`${row.rowNumber}-m-${errorIndex}`}>
                          {t(errorItem.key, formatTranslationParams(errorItem.params, language))}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {serverPreview && !confirmResult ? (
          <section className="content-card bulk-preview-card" aria-labelledby="server-preview-heading">
            <div className="bulk-preview-header">
              <div>
                <h2 id="server-preview-heading">{t('pages.farmerBulk.serverPreviewTitle')}</h2>
                <p className="state-description">
                  {t('pages.farmerBulk.batchExpiresLabel')}:{' '}
                  {formatTimestamp(serverPreview.expires_at, language)}
                </p>
              </div>
              <div className="bulk-actions-row">
                <button
                  type="button"
                  className="button button-secondary touch-target"
                  disabled={isBusy}
                  onClick={resetWorkflow}
                >
                  {t('pages.farmerBulk.clearFile')}
                </button>
                <button
                  type="button"
                  className="button button-primary touch-target"
                  disabled={serverPreview.valid_count === 0 || isBusy}
                  aria-busy={confirmMutation.isPending}
                  onClick={handleConfirmBatch}
                >
                  <CheckCircle2 size={16} aria-hidden="true" />
                  {confirmMutation.isPending
                    ? t('pages.farmerBulk.confirmingRows')
                    : t('pages.farmerBulk.confirmValidRows', {
                        count: formatNumericDisplay(serverPreview.valid_count, language),
                      })}
                </button>
              </div>
            </div>

            <div className="bulk-summary-grid">
              <div className="bulk-summary-stat">
                <span>{t('pages.farmerBulk.summaryTotalRows')}</span>
                <strong>{formatNumericDisplay(serverPreview.row_count, language)}</strong>
              </div>
              <div className="bulk-summary-stat bulk-stat-valid">
                <span>{t('pages.farmerBulk.summaryValidRows')}</span>
                <strong>{formatNumericDisplay(serverPreview.valid_count, language)}</strong>
              </div>
              <div className="bulk-summary-stat bulk-stat-invalid">
                <span>{t('pages.farmerBulk.summaryInvalidRows')}</span>
                <strong>{formatNumericDisplay(serverPreview.invalid_count, language)}</strong>
              </div>
            </div>

            {serverPreview.valid_count === 0 ? (
              <div className="notice-banner error-state" role="alert">
                <AlertCircle size={18} aria-hidden="true" />
                <span>{t('pages.farmerBulk.noValidRowsNotice')}</span>
              </div>
            ) : serverPreview.invalid_count > 0 ? (
              <div className="notice-banner bulk-warning-banner" role="status">
                <AlertTriangle size={18} aria-hidden="true" />
                <span>
                  {t('pages.farmerBulk.partialValidNotice', {
                    valid: formatNumericDisplay(serverPreview.valid_count, language),
                    invalid: formatNumericDisplay(serverPreview.invalid_count, language),
                  })}
                </span>
              </div>
            ) : null}

            <div className="table-scroll lots-table-desktop" aria-label={t('pages.farmerBulk.serverPreviewTitle')}>
              <table className="lots-table">
                <thead>
                  <tr>
                    <th scope="col">{t('pages.farmerBulk.colRowNumber')}</th>
                    <th scope="col">{t('pages.farmerBulk.colStatus')}</th>
                    <th scope="col">{t('pages.farmerBulk.colBuyer')}</th>
                    <th scope="col">{t('pages.farmerBulk.colCrop')}</th>
                    <th scope="col">{t('pages.farmerBulk.colQuantity')}</th>
                    <th scope="col">{t('pages.farmerBulk.colPrice')}</th>
                    <th scope="col">{t('pages.farmerBulk.colLocation')}</th>
                    <th scope="col">{t('pages.farmerBulk.colDate')}</th>
                    <th scope="col">{t('pages.farmerBulk.colIssues')}</th>
                  </tr>
                </thead>
                <tbody>
                  {serverPreview.rows.map((row) => {
                    const fallback = clientRowsByNumber.get(row.row_number)
                    const buyerText = row.values?.buyer_name || fallback?.buyerPhone || '—'
                    const cropText = row.values?.crop || fallback?.crop || '—'
                    const qtyText = row.values?.quantity_kg || fallback?.quantityKg || ''
                    const priceText = row.values?.price_per_kg || fallback?.pricePerKg || ''
                    const districtText = row.values?.district || fallback?.district || ''
                    const upazilaText = row.values?.upazila || fallback?.upazila || ''
                    const dateText = row.values?.sale_date || fallback?.saleDate || '—'

                    return (
                      <tr key={row.row_number}>
                        <td>{formatNumericDisplay(row.row_number, language)}</td>
                        <td>
                          <span
                            className={`pill-badge lot-status-badge ${
                              row.valid ? 'status-confirmed' : 'status-rejected'
                            }`}
                          >
                            {row.valid ? (
                              <CheckCircle2 size={14} aria-hidden="true" />
                            ) : (
                              <AlertTriangle size={14} aria-hidden="true" />
                            )}
                            <span>
                              {row.valid
                                ? t('pages.farmerBulk.statusValid')
                                : t('pages.farmerBulk.statusInvalid')}
                            </span>
                          </span>
                        </td>
                        <td>{buyerText}</td>
                        <td>{cropText}</td>
                        <td>{qtyText ? formatNumericDisplay(qtyText, language) : '—'}</td>
                        <td>{priceText ? formatNumericDisplay(priceText, language) : '—'}</td>
                        <td>
                          {districtText || upazilaText
                            ? `${districtText || '—'}, ${upazilaText || '—'}`
                            : '—'}
                        </td>
                        <td>{dateText !== '—' ? (formatDate(dateText, language) ?? dateText) : '—'}</td>
                        <td>
                          {row.errors.length > 0 ? (
                            <ul className="bulk-cell-error-list">
                              {row.errors.map((errMsg, errIdx) => (
                                <li key={`${row.row_number}-srv-${errIdx}`}>{errMsg}</li>
                              ))}
                            </ul>
                          ) : (
                            row.values?.notes || '—'
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <ul className="lots-cards-mobile" aria-label={t('pages.farmerBulk.serverPreviewTitle')}>
              {serverPreview.rows.map((row) => {
                const fallback = clientRowsByNumber.get(row.row_number)
                const buyerText = row.values?.buyer_name || fallback?.buyerPhone || '—'
                const cropText = row.values?.crop || fallback?.crop || '—'
                const qtyText = row.values?.quantity_kg || fallback?.quantityKg || ''
                const priceText = row.values?.price_per_kg || fallback?.pricePerKg || ''
                const dateText = row.values?.sale_date || fallback?.saleDate || '—'

                return (
                  <li key={row.row_number} className="lot-mobile-card">
                    <div className="lot-mobile-top">
                      <div>
                        <strong>
                          {t('pages.farmerBulk.colRowNumber')}{' '}
                          {formatNumericDisplay(row.row_number, language)}
                        </strong>
                        <span className="lot-mobile-id">{buyerText}</span>
                      </div>
                      <span
                        className={`pill-badge lot-status-badge ${
                          row.valid ? 'status-confirmed' : 'status-rejected'
                        }`}
                      >
                        {row.valid ? (
                          <CheckCircle2 size={14} aria-hidden="true" />
                        ) : (
                          <AlertTriangle size={14} aria-hidden="true" />
                        )}
                        <span>
                          {row.valid
                            ? t('pages.farmerBulk.statusValid')
                            : t('pages.farmerBulk.statusInvalid')}
                        </span>
                      </span>
                    </div>
                    <dl className="lot-mobile-meta">
                      <div>
                        <dt>{t('pages.farmerBulk.colCrop')}</dt>
                        <dd>{cropText}</dd>
                      </div>
                      <div>
                        <dt>{t('pages.farmerBulk.colQuantity')}</dt>
                        <dd>{qtyText ? formatNumericDisplay(qtyText, language) : '—'}</dd>
                      </div>
                      <div>
                        <dt>{t('pages.farmerBulk.colPrice')}</dt>
                        <dd>{priceText ? formatNumericDisplay(priceText, language) : '—'}</dd>
                      </div>
                      <div>
                        <dt>{t('pages.farmerBulk.colDate')}</dt>
                        <dd>{dateText !== '—' ? (formatDate(dateText, language) ?? dateText) : '—'}</dd>
                      </div>
                    </dl>
                    {row.errors.length > 0 ? (
                      <ul className="bulk-cell-error-list">
                        {row.errors.map((errMsg, errIdx) => (
                          <li key={`${row.row_number}-srvm-${errIdx}`}>{errMsg}</li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          </section>
        ) : null}
      </main>
    </AppShell>
  )
}
