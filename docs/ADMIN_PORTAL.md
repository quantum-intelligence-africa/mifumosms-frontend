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

## System Monitoring (Platform > System Monitoring, `/admin/monitoring/<tab>`)
Code in `src/admin/monitoring`: `MonitoringPage.jsx` (asks what the person may open, shows the tab), `ServerTabs.jsx` (Overview, Servers, Services, Storage), `DataTabs.jsx` (Database, API Performance, Live Logs, Errors, Alerts), `parts.jsx` (shared).
- `useLive(path, seconds)` asks now and then every `seconds` while the browser tab is visible, one request at a time, and stops when the page is left. When answers stop coming, `Fresh` says "Not updating" with the time of the shown values and the panels are dimmed. Never show a reading without it.
- Intervals come from the server (`access.intervals`): resources 5 s, services, database and API 10 s, disks 30 s, logs 3 s.
- A missing reading is shown as "—" or as the server's own reason. Do not fill gaps with a default number.
- The menu entry is shown only to people the server says have `monitoring.view` (`needs: 'monitoring'` in `nav.js`). Each tab checks its own permission again and the server checks every request.
- The voice server is asked directly (`/voice/admin/monitoring/`) for its own resources and the timings of the Calls list.
- Server side and settings: `docs/SYSTEM_MONITORING.md` in the backend repository. Release the server (and the voice server) first, then the website; until then the page says monitoring is not available yet.
