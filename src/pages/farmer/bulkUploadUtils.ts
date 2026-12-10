import Papa from 'papaparse'
import { ApiError } from '../../api/client'
import { normalizeDigits } from '../../auth/phone'
import { getTodayLocalDate } from '../../i18n/format'

export const BULK_MAX_FILE_BYTES = 2_000_000
export const BULK_MAX_ROWS = 500

export const REQUIRED_BULK_COLUMNS = [
  'buyer_phone',
  'crop',
  'quantity_kg',
  'price_per_kg',
  'district',
  'upazila',
  'sale_date',
] as const

export const OPTIONAL_BULK_COLUMNS = ['notes'] as const

const CSV_MIME_TYPES = new Set([
  'text/csv',
  'application/csv',
  'application/vnd.ms-excel',
])

export interface ClientRowError {
  key: string
  params?: Record<string, string | number>
}

export interface ClientCsvPreviewRow {
  rowNumber: number
  buyerPhone: string
  crop: string
  quantityKg: string
  pricePerKg: string
  district: string
  upazila: string
  saleDate: string
  notes: string
  valid: boolean
  errors: ClientRowError[]
}

export type ClientParsedCsvResult =
  | {
      ok: false
      fatalErrorKey: string
      fatalErrorParams?: Record<string, string | number>
    }
  | {
      ok: true
      fileName: string
      fileSizeBytes: number
      headers: string[]
      rows: ClientCsvPreviewRow[]
      validCount: number
      invalidCount: number
    }

export function isCsvFile(file: File): boolean {
  const lowerName = file.name.toLowerCase()
  if (lowerName.endsWith('.csv')) {
    return true
  }
  return Boolean(file.type && CSV_MIME_TYPES.has(file.type.toLowerCase()))
}

export function isValidIsoCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false
  }
  const [yStr, mStr, dStr] = value.split('-')
  const year = Number(yStr)
  const month = Number(mStr)
  const day = Number(dStr)
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false
  }
  const parsed = new Date(Date.UTC(year, month - 1, day))
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  )
}

async function readFileAsUtf8Text(file: File): Promise<string> {
  if (typeof file.arrayBuffer === 'function') {
    const buffer = await file.arrayBuffer()
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^\uFEFF/, '')
  }
  if (typeof file.text === 'function') {
    return (await file.text()).replace(/^\uFEFF/, '')
  }
  return (await new Response(file).text()).replace(/^\uFEFF/, '')
}

export async function parseAndValidateBulkCsv(file: File): Promise<ClientParsedCsvResult> {
  if (!isCsvFile(file)) {
    return { ok: false, fatalErrorKey: 'pages.farmerBulk.invalidFileType' }
  }
  if (file.size === 0) {
    return { ok: false, fatalErrorKey: 'pages.farmerBulk.emptyFile' }
  }
  if (file.size > BULK_MAX_FILE_BYTES) {
    return { ok: false, fatalErrorKey: 'pages.farmerBulk.fileTooLarge' }
  }

  let text: string
  try {
    text = await readFileAsUtf8Text(file)
  } catch {
    return { ok: false, fatalErrorKey: 'pages.farmerBulk.invalidUtf8' }
  }

  if (!text.trim()) {
    return { ok: false, fatalErrorKey: 'pages.farmerBulk.missingHeader' }
  }

  const parsed = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: false,
    transformHeader: (header) => header.trim().toLowerCase(),
  })

  if (parsed.errors.some((error) => error.type === 'Quotes' || error.type === 'Delimiter')) {
    return { ok: false, fatalErrorKey: 'pages.farmerBulk.malformedCsv' }
  }

  const headers = (parsed.meta.fields ?? []).map((header) => header.trim().toLowerCase()).filter(Boolean)
  if (headers.length === 0) {
    return { ok: false, fatalErrorKey: 'pages.farmerBulk.missingHeader' }
  }

  const missingColumns = REQUIRED_BULK_COLUMNS.filter((column) => !headers.includes(column))
  if (missingColumns.length > 0) {
    return {
      ok: false,
      fatalErrorKey: 'pages.farmerBulk.missingColumns',
      fatalErrorParams: { columns: missingColumns.join(', ') },
    }
  }

  const rows: ClientCsvPreviewRow[] = []
  const seenKeys = new Set<string>()

  for (let index = 0; index < parsed.data.length; index += 1) {
    const rawRow = parsed.data[index]
    const hasNonEmptyCell = Object.values(rawRow).some(
      (value) => typeof value === 'string' && value.trim().length > 0,
    )
    if (!hasNonEmptyCell) {
      continue
    }
    if (rows.length >= BULK_MAX_ROWS) {
      return {
        ok: false,
        fatalErrorKey: 'pages.farmerBulk.tooManyRows',
        fatalErrorParams: { max: BULK_MAX_ROWS },
      }
    }

    const rowNumber = index + 2
    const buyerPhone = normalizeDigits(rawRow.buyer_phone ?? '').trim()
    const crop = (rawRow.crop ?? '').trim()
    const quantityKg = normalizeDigits(rawRow.quantity_kg ?? '').trim()
    const pricePerKg = normalizeDigits(rawRow.price_per_kg ?? '').trim()
    const district = (rawRow.district ?? '').trim()
    const upazila = (rawRow.upazila ?? '').trim()
    const saleDate = normalizeDigits(rawRow.sale_date ?? '').trim()
    const notes = (rawRow.notes ?? '').trim()

    const errors: ClientRowError[] = []

    if (!buyerPhone) {
      errors.push({ key: 'pages.farmerBulk.rowErrors.buyerPhoneRequired' })
    }
    if (crop.length < 2 || crop.length > 80) {
      errors.push({ key: 'pages.farmerBulk.rowErrors.cropLength' })
    }
    const quantityNum = Number(quantityKg)
    if (!/^\d+(?:\.\d{1,3})?$/.test(quantityKg) || !Number.isFinite(quantityNum) || quantityNum <= 0) {
      errors.push({ key: 'pages.farmerBulk.rowErrors.quantityInvalid' })
    }
    const priceNum = Number(pricePerKg)
    if (!/^\d+(?:\.\d{1,2})?$/.test(pricePerKg) || !Number.isFinite(priceNum) || priceNum <= 0) {
      errors.push({ key: 'pages.farmerBulk.rowErrors.priceInvalid' })
    }
    if (district.length < 2 || district.length > 80) {
      errors.push({ key: 'pages.farmerBulk.rowErrors.districtLength' })
    }
    if (upazila.length < 2 || upazila.length > 80) {
      errors.push({ key: 'pages.farmerBulk.rowErrors.upazilaLength' })
    }
    if (!isValidIsoCalendarDate(saleDate)) {
      errors.push({ key: 'pages.farmerBulk.rowErrors.saleDateInvalid' })
    }
    if (notes.length > 2000) {
      errors.push({ key: 'pages.farmerBulk.rowErrors.notesTooLong' })
    }

    if (errors.length === 0) {
      const dedupeKey = [
        buyerPhone,
        crop.toLowerCase(),
        quantityNum.toString(),
        priceNum.toString(),
        district.toLowerCase(),
        upazila.toLowerCase(),
        saleDate,
      ].join('|')
      if (seenKeys.has(dedupeKey)) {
        errors.push({ key: 'pages.farmerBulk.rowErrors.duplicateRow' })
      } else {
        seenKeys.add(dedupeKey)
      }
    }

    rows.push({
      rowNumber,
      buyerPhone,
      crop,
      quantityKg,
      pricePerKg,
      district,
      upazila,
      saleDate,
      notes,
      valid: errors.length === 0,
      errors,
    })
  }

  if (rows.length === 0) {
    return { ok: false, fatalErrorKey: 'pages.farmerBulk.noDataRows' }
  }

  const validCount = rows.filter((row) => row.valid).length
  return {
    ok: true,
    fileName: file.name,
    fileSizeBytes: file.size,
    headers,
    rows,
    validCount,
    invalidCount: rows.length - validCount,
  }
}

export function buildSampleBulkCsv(dateString = getTodayLocalDate()): string {
  return [
    'buyer_phone,crop,quantity_kg,price_per_kg,district,upazila,sale_date,notes',
    `+8801700000002,onion,120.5,45.00,Faridpur,Faridpur Sadar,${dateString},Morning bulk lot`,
    `+8801700000002,onion,85.0,44.50,Faridpur,Madhukhali,${dateString},Grade A sack`,
  ].join('\n')
}

export function formatBytesCompact(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`
  }
  if (bytes < 1_000_000) {
    return `${(bytes / 1024).toFixed(1)} KB`
  }
  return `${(bytes / 1_000_000).toFixed(2)} MB`
}

export function mapBulkApiErrorKey(err: unknown): {
  key: string
  params?: Record<string, string | number>
} {
  if (err instanceof ApiError) {
    if (err.isNetworkError) {
      return { key: 'pages.farmerBulk.networkError' }
    }
    if (err.status === 401 || err.status === 403) {
      return { key: 'pages.farmerBulk.unauthorizedError' }
    }
    if (err.status === 404) {
      return { key: 'pages.farmerBulk.batchNotFoundError' }
    }
    if (err.status === 409) {
      return { key: 'pages.farmerBulk.batchConflictError' }
    }
    if (err.status === 410) {
      return { key: 'pages.farmerBulk.batchExpiredError' }
    }
    if (err.status === 413) {
      const detail = typeof err.detail === 'string' ? err.detail.toLowerCase() : ''
      if (detail.includes('500')) {
        return { key: 'pages.farmerBulk.tooManyRows', params: { max: BULK_MAX_ROWS } }
      }
      return { key: 'pages.farmerBulk.fileTooLarge' }
    }
    if (err.status === 422) {
      const detail = typeof err.detail === 'string' ? err.detail.toLowerCase() : ''
      if (detail.includes('missing required columns')) {
        const cols = typeof err.detail === 'string' ? err.detail.split(':').slice(1).join(':').trim() : ''
        return {
          key: 'pages.farmerBulk.missingColumns',
          params: { columns: cols || REQUIRED_BULK_COLUMNS.join(', ') },
        }
      }
      if (detail.includes('utf-8')) {
        return { key: 'pages.farmerBulk.invalidUtf8' }
      }
      if (detail.includes('no non-empty data rows')) {
        return { key: 'pages.farmerBulk.noDataRows' }
      }
      return { key: 'pages.farmerBulk.validationError' }
    }
  }
  return { key: 'pages.farmerBulk.serverError' }
}
