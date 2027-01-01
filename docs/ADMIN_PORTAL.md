# The admin portal (/admin)

`senda-dashboard.jsx` signs staff in and hands over to `src/admin/Shell.jsx`. Everything else is under `src/admin`.

| File | What it holds |
| --- | --- |
| `nav.js` | The menu: groups, entries, and the tabs that share one entry. A page that is not listed here cannot be opened. |
| `pages.js` | How each page is fetched. A page is its own file and is only loaded when opened. |
| `api.js` | `adminFetch`, `voiceAdminFetch`, `saveFile` (exports), `saveBlob`, `openBlob`. Reads are shared while they run and dropped when the page is left. Nothing is stored in the browser except the sign-in. |
| `core.jsx` | Shared parts: `PageHead`, `StatTiles`, `SidePanel`, `Facts`, `SortHead`, `PagerFooter`, `Badge`, `ErrorState`, `LoadingState`, `usePagedList`, `useUrlFilters`. Use these before writing new ones. |
| `admin.css` | The whole look. Colours are variables at the top. |
| `shared/` | Parts used by a few pages: payments (`money.jsx`), the sender ID drawer, the small charts. |

## Adding a page
1. Make `src/admin/pages/Name.jsx` with a default export.
2. Add it to `pages.js` and `nav.js`.
3. For a list: `usePagedList` with `useUrlFilters`, a `senda-table cards` table (it turns into cards on a phone) and `PagerFooter`.

## Rules
- Amounts: `fmtTzs` gives "TZS 1,000". Times: `fmtDate`, always East Africa Time.
- A link to one item goes through the address: `/admin/senderids?request=<id>`, `/admin/senderidpayments?payment=<id>`, `?status=pending`.
- No staff action can mark a payment as paid. "Verify payment" asks the payment gateway and records its answer; the amount must match. A paid fee never approves a sender ID.
- Every change of money is written to the activity log (Platform > Audit Logs).

## Server addresses added for this portal (`/api/admin/v1/`, staff only)
- `sender-id-payments`, `/export`, `/<id>`, `POST /<id>/verify`
- `analytics/transactions/admin` (more filters than before), `analytics/transactions/export`, `analytics/transactions/detail`
- `analytics/dashboard`, `attention`, `system-health`, `audit-log`

No database migration. Release the server first, then the website.
