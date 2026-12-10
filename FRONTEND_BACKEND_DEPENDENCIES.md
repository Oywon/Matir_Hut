# Frontend–Backend Integration Dependencies

## Phase 7.1 — Buyer Stock Declaration (`/buyer/lots/:id/declare-stock`)

### Verified Backend Contracts (`backend/app/api.py`, `backend/app/schemas.py`, `backend/app/models.py`)

| Capability | Endpoint | Auth / Role | Request Schema | Response / Status Codes | Frontend Usage |
| --- | --- | --- | --- | --- | --- |
| List buyer's inventory lots | `GET /api/v1/inventory/lots` | Bearer token (`buyer`) | Query: none | `200 OK`: `InventoryLot[]` ordered by `created_at DESC`, filtered to `InventoryLot.buyer_id == current_user.id`; `401`/`403` for unauthenticated or non-buyer callers | `apiClient.getLots` / `apiClient.getLot(lotId)` via `useBuyerLotQuery` (`src/api/useApi.ts`) |
| Declare stock purpose & storage | `POST /api/v1/inventory/lots/{lot_id}/declaration` | Bearer token (`buyer`) | JSON (`DeclarationCreate`): `{ purpose: 'storage' \| 'resale' \| 'wholesale' \| 'processing' \| 'other', storage_location: string (2..160 chars), expected_release_date: 'YYYY-MM-DD' (>= today) }` | `200 OK`: updated `InventoryLot` (emits `inventory_declared` audit event); `403` (wrong role or lot belongs to another buyer); `404` (lot not found); `409` (declaration already exists when `lot.purpose !== null`); `422` (past `expected_release_date` or schema violation) | `apiClient.declareStock(lotId, payload)` via `useDeclareStockMutation` in `src/pages/buyer/StockDeclaration.tsx` |

### Observed Contract Gaps & Frontend Safeguards

1. **No single-lot `GET /api/v1/inventory/lots/{lot_id}` endpoint**
   - **Observed backend state:** `backend/app/api.py` exposes `GET /api/v1/inventory/lots` (collection filtered by `buyer_id`) and `POST /api/v1/inventory/lots/{lot_id}/declaration`, but no `GET /api/v1/inventory/lots/{lot_id}` route.
   - **Frontend workaround:** `apiClient.getLot(lotId)` calls `GET /api/v1/inventory/lots` and locates `lot.id === lotId` client-side, throwing `ApiError('Lot not found', { status: 404 })` when absent.
   - **Impact:** If a buyer navigates directly to `/buyer/lots/:id/declare-stock` for a lot owned by a different buyer, `GET /inventory/lots` omits the foreign lot, so the page shows a `404` Not Found state instead of `403` Forbidden; meanwhile direct submission to `POST /inventory/lots/{lot_id}/declaration` enforces `403` server-side (`"This lot belongs to another buyer"`), and `StockDeclaration.tsx` also includes a belt-and-suspenders client check if `lot.buyer_id !== user.id`.
   - **Backend follow-up (optional, low priority):** Adding `GET /api/v1/inventory/lots/{lot_id}` with explicit owner verification (`403` for foreign buyer, `404` when absent) would allow direct single-record fetch without downloading the full buyer lot list.

2. **Immutable initial declaration (`409 Conflict` when `purpose !== null`)**
   - **Observed backend behavior:** `POST /api/v1/inventory/lots/{lot_id}/declaration` rejects re-submission once `lot.purpose` is non-null with `409` (`"A declaration already exists; corrections must be recorded as new audit events"`).
   - **Frontend handling:** `StockDeclaration.tsx` renders an informative read-only declaration view whenever `lot.purpose` is already set, and on concurrent `409` responses alerts the user in Bangla/English and refetches the latest lot state.

---

## Phase 7.2 — Buyer Stock Release (`/buyer/lots/:id/release`)

### Verified Backend Contracts (`backend/app/api.py`, `backend/app/schemas.py`, `backend/app/models.py`)

| Capability | Endpoint | Auth / Role | Request Schema | Response / Status Codes | Frontend Usage |
| --- | --- | --- | --- | --- | --- |
| Retrieve current lot & remaining stock | `GET /api/v1/inventory/lots` | Bearer token (`buyer`) | Query: none | `200 OK`: `InventoryLot[]` (`remaining_quantity_kg`, `original_quantity_kg`, `purpose`, etc.), filtered to `InventoryLot.buyer_id == current_user.id` | `apiClient.getLot(lotId)` via `useBuyerLotQuery` (`src/api/useApi.ts`) |
| Record stock release movement | `POST /api/v1/inventory/lots/{lot_id}/movements` | Bearer token (`buyer`) | JSON (`MovementCreate`): `{ movement_type: 'release' \| 'loss', quantity_kg: Decimal (gt 0, max_digits 12, decimal_places 3), note?: string \| null (max 1000 chars) }` | `200 OK`: `{ movement: StockMovement, remaining_quantity_kg: Decimal }` (emits `stock_release` audit event); `403` (wrong role or foreign buyer); `404` (lot not found); `409` (undeclared lot `"Declare the lot before recording movements"`, or concurrent stock insufficient); `422` (exceeds remaining inventory or schema violation) | `apiClient.recordRelease(lotId, payload)` via `useRecordReleaseMutation` in `src/pages/buyer/Release.tsx` |

### Observed Contract Gaps & Frontend Safeguards

1. **Missing `actual_release_date` / `release_date` field & date validation on `POST /api/v1/inventory/lots/{lot_id}/movements`**
   - **Observed backend state:** `MovementCreate` (`backend/app/schemas.py`) only defines `movement_type`, `quantity_kg`, and `note`, and `StockMovement` (`backend/app/models.py`) only stores `created_at` (set automatically server-side via `datetime.utcnow`). No custom `release_date` or `actual_release_date` field or backend date validation rule exists.
   - **Frontend handling:** `Release.tsx` intentionally does **not** invent or send an uncontracted date property in the POST payload. The "Actual release date" (`প্রকৃত ছাড়ের তারিখ`) field is displayed read-only showing the current date as automatic server timestamp behavior with an explicit notice stating custom release-date input is unavailable until supported by the backend.
   - **Backend follow-up (optional, if backdated dispatch dates are required):** Add optional/validated `release_date: date | None` (with business bounds, e.g., not in future / not before `lot.created_at`) to `MovementCreate` and `StockMovement`.

2. **No single-lot `GET /api/v1/inventory/lots/{lot_id}` endpoint (shared with Phase 7.1)**
   - **Observed backend state:** Still relies on `GET /api/v1/inventory/lots` collection lookup client-side; `POST /api/v1/inventory/lots/{lot_id}/movements` independently enforces `403` ownership, atomic `SELECT ... FOR UPDATE`, and conditional `UPDATE ... WHERE remaining_quantity_kg >= payload.quantity_kg` concurrency protection on the server.

---

## Phase 7.3 — Buyer Lots & Navigation (`/buyer/lots`)

### Verified Backend Contracts (`backend/app/api.py`, `backend/app/schemas.py`, `backend/app/models.py`)

| Capability | Endpoint | Auth / Role | Scope & Verified Fields | Frontend Usage |
| --- | --- | --- | --- | --- |
| List buyer inventory lots | `GET /api/v1/inventory/lots` | Bearer token (`buyer`) | Filtered to `InventoryLot.buyer_id == current_user.id`; exposes `id`, `transaction_id`, `buyer_id`, `crop`, `original_quantity_kg`, `remaining_quantity_kg`, `purpose`, `storage_location`, `expected_release_date`, `created_at` | `useLotsQuery` in `src/pages/buyer/Lots.tsx` |
| Opportunistic sale lookup (optional enrichment) | `GET /api/v1/transactions` | Bearer token (`buyer`) | Filtered to `SaleTransaction.buyer_id == current_user.id`; provides `id`, `sale_date`, `status` matched by `lot.transaction_id` | `useTransactionsQuery` in `src/pages/buyer/Lots.tsx` |

### Verified Lifecycle State Derivation (`deriveBuyerLotLifecycle`)

- **Declaration pending (`lot.purpose === null`):** `POST /inventory/lots/{lot_id}/declaration` is permitted; `POST /inventory/lots/{lot_id}/movements` rejects with `409`. Frontend exposes **only** `Declare Stock` -> `/buyer/lots/:id/declare-stock`.
- **Declared with positive stock (`lot.purpose !== null && remaining_quantity_kg > 0`):** Re-declaration is rejected with `409`; `POST /inventory/lots/{lot_id}/movements` is permitted. Shows `ready_for_release` when `remaining_quantity_kg === original_quantity_kg`, or `partially_released` when `0 < remaining_quantity_kg < original_quantity_kg`, and exposes **only** `Record Release` -> `/buyer/lots/:id/release`.
- **Fully released (`lot.purpose !== null && remaining_quantity_kg === 0`):** Displays `fully_released` (`সম্পূর্ণ ছাড়কৃত`) and hides both `Declare Stock` and `Record Release`.

### Observed Contract Gaps & Frontend Safeguards

1. **Missing `farmer_name` on `InventoryLot` and `SaleResponse` (`backend/app/schemas.py`)**
   - **Observed backend state:** `InventoryLot` does not include `farmer_name`, and `SaleResponse` serializes `farmer_id`, `buyer_id`, `crop`, `quantity_kg`, `price_per_kg`, `district`, `upazila`, `sale_date`, `status`, and `created_at` without `farmer_name`. (No phone numbers are exposed.)
   - **Frontend handling:** Displays `transaction.farmer_name` only when returned by the backend (or mock fixtures); otherwise displays a localized unavailable fallback (`তথ্য পাওয়া যায়নি` / `Unavailable`) without inventing fake names.

2. **No dedicated buyer lot details route (`/buyer/lots/:id`) or single-lot `GET /api/v1/inventory/lots/{lot_id}`**
   - **Observed state:** Buyer routes in `src/App.tsx` cover `/buyer/pending`, `/buyer/lots`, `/buyer/lots/:id/declare-stock`, `/buyer/lots/:id/release`, and `/buyer/appeals`. No `/buyer/lots/:id` details route exists.
   - **Frontend handling:** Per Phase 7.3 rules, no dead/fake "View details" button is rendered when no valid buyer details route exists; an explicit note informs the user instead.

---

## Phase 8.1 — Buyer Appeals (`/buyer/appeals`)

### Verified Backend Contracts (`backend/app/api.py`, `backend/app/schemas.py`, `backend/app/models.py`)

| Capability | Endpoint | Auth / Role | Scope & Verified Fields | Frontend Usage |
| --- | --- | --- | --- | --- |
| Retrieve buyer notifications | `GET /api/v1/notifications` | Any authenticated user (filtered to `Notification.user_id == user.id`) | Returns `NotificationItem[]`: `{ id, user_id, title, message, read_at, created_at }` (newest 100) | `apiClient.getNotifications` / `apiClient.getAlerts('notifications')` in `src/pages/buyer/Appeals.tsx` & `AppealModal.tsx` |
| Mark notification as read | `POST /api/v1/notifications/{notification_id}/read` | Notification owner only (`404` otherwise) | Returns `{ id, read_at }` | `apiClient.markNotificationRead` in `src/pages/buyer/Appeals.tsx` |
| Submit appeal on a resolved moderation case | `POST /api/v1/moderation/cases/{case_id}/appeal` | Transaction participant (`user.id in {farmer_id, buyer_id}`), case `status == 'resolved'`, single appeal per case | Payload (`AppealCreate`): `{ reason: string (10..4000 chars) }` (`201 Created`: `CaseAppeal`); `403` non-participant, `404` case not found, `409` unresolved/duplicate appeal | `apiClient.postAppeal` via `usePostAppealMutation` in `src/pages/buyer/Appeals.tsx` |

### Missing Backend Dependencies Blocking Full End-to-End Buyer Appeals

1. **Buyer-accessible Appeals List API (`GET /appeals` or buyer-scoped moderation cases)**
   - **Feature Name:** Buyer Appeals List
   - **Missing API or Capability:** No GET endpoint returns appeals submitted by the authenticated buyer. (`GET /api/v1/moderation/cases` is restricted to `moderator` and `admin` roles via `require_roles("moderator", "admin")` and returns `403` for `buyer`.)
   - **Required Purpose:** Allow buyers on `/buyer/appeals` to retrieve their submitted appeals, status (`pending`, `upheld`, `rejected`), submission timestamp, and moderator `decision_reason`.
   - **Expected Request Information:** Authenticated `GET` with bearer token scoped by server to `CaseAppeal.appellant_id == current_user.id` (no query params required).
   - **Expected Response Information:** Array of `Appeal` records (`id`, `case_id`, `appellant_id`, `reason`, `status`, `decision_reason`, `reviewed_at`, `created_at`).
   - **Authorization Requirements:** `buyer` (or participant) scoped strictly to own appeals (`appellant_id == current_user.id`).
   - **Current Frontend Limitation:** `/buyer/appeals` displays an explicit unavailable notice (`appealsUnavailableTitle`) explaining historical appeals cannot yet be fetched from the backend, and only renders appeals returned by confirmed `201` submissions during the active session.
   - **Backend Developer Action Required:** Add a buyer/participant-scoped `GET /appeals` (or `/moderation/appeals/me`) endpoint filtered strictly by `current_user.id`.

2. **Structured `case_id` / Appealable Case Reference on Buyer-Accessible Alerts**
   - **Feature Name:** New Appeal Alert Selector & Submission Linkage
   - **Missing API or Capability:** `GET /api/v1/moderation/radar` rejects buyers with `403`, `GET /api/v1/moderation/cases` rejects buyers with `403`, and `GET /api/v1/notifications` returns text-only `NotificationItem` records without a structured `case_id` or `moderation_case_id` field.
   - **Required Purpose:** Enable the modal Alert Selector to link a buyer-authorized alert directly to its appealable `case_id` required by `POST /api/v1/moderation/cases/{case_id}/appeal`.
   - **Expected Request Information:** Authenticated buyer `GET /notifications` or buyer-scoped `GET /moderation/cases/my`.
   - **Expected Response Information:** Include structured `case_id` / `moderation_case_id` (and case status/eligibility) on case-related alerts addressed strictly to `user_id == current_user.id`.
   - **Authorization Requirements:** Must return only alerts/cases where `current_user.id` is a verified participant.
   - **Current Frontend Limitation:** `AppealModal.tsx` calls `apiClient.getAlerts('notifications')` cleanly, and intentionally blocks submission with a Bangla notice whenever a notification lacks a structured `case_id`, rather than guessing IDs or calling `POST /moderation/cases/{notification.id}/appeal`.
   - **Backend Developer Action Required:** Expose structured `case_id` and case status on participant-scoped alerts/cases.

3. **Appeal Attachment Support**
   - **Feature Name:** Optional Appeal Attachment
   - **Missing API or Capability:** Confirmed contract `AppealCreate` accepts JSON `{ reason }` only; `POST /moderation/cases/{case_id}/evidence-files` only accepts uploads while `case.status in {"open", "reviewing"}` (before resolution), whereas appeals require `case.status == "resolved"`.
   - **Backend Developer Action Required:** Keep read-only notice on appeal submission unless post-resolution appeal attachments are added.

---

## Phase 8.2 — Bulk CSV Upload (`/farmer/bulk`)

### Verified Backend Contracts (`POST /api/v1/lots/bulk/preview` & `POST /api/v1/lots/bulk/confirm`)

- **Frontend Status:** Implemented in `src/pages/farmer/BulkUpload.tsx` and `src/pages/farmer/bulkUploadUtils.ts` at route `/farmer/bulk`.
- **Backend Contract Verified:** Both endpoints exist in `backend/app/api.py`:
  - `POST /lots/bulk/preview` requires role `farmer`, multipart `file` (`<= 2 MB`, UTF-8 CSV, required headers `buyer_phone, crop, quantity_kg, price_per_kg, district, upazila, sale_date`, optional `notes`, max `500` non-empty rows), returning `{ batch_id, expires_at, row_count, valid_count, invalid_count, rows }`.
  - `POST /lots/bulk/confirm` requires role `farmer` and `{ batch_id }`, creating pending sale transactions for valid rows and returning `{ batch_id, created_count, invalid_count, transaction_ids, status: "pending_buyer_confirmation" }`.
- **Role Note:** Because bulk lot preview/confirm in the backend creates farmer sale records (`require_roles("farmer")`), the page is scoped exclusively to `/farmer/bulk` under `allowedRoles={['farmer']}` rather than buyer routes. If buyer bulk upload is added later, a dedicated backend buyer bulk endpoint must be implemented first.
