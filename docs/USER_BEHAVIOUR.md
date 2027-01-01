# User Behaviour and click heatmap

Records how people use SENDA and shows it in the admin portal (`/admin/userbehaviour`, "SENDA Admin | User Behaviour"). It is a platform tool: customers have no page for it (the old `/behaviour-analytics` address sends them home) and every reading address on the server needs a staff account with `platform.analytics.view` (heatmaps also `platform.analytics.heatmap.view`, files `platform.analytics.export`). Super admins give these on the Access section of the page. Collecting events is open to everyone as before. Everything runs in the existing backend (`analytics` app), database and website.

## Parts

| Part | Where |
|---|---|
| Tracker | `src/lib/behaviourTracker.ts` |
| How an element is described, and found again | `src/lib/behaviour/element.ts`, `match.ts` |
| Names without private text | `src/lib/behaviour/labels.ts`, `uiTexts()` in `vite.config.ts` |
| Completed actions, API timings | `src/lib/behaviour/requests.ts` |
| Preview: cut off from the account | `public/preview/guard.js`, first script in `index.html`, `src/preview/samples.ts` |
| Heatmap screen | `src/components/behaviour/` (`HeatStage` draws, `HeatWorkspace` is the screen) |
| Admin sections | `src/admin/behaviour/UserBehaviour.tsx`, opened by `senda-dashboard.jsx` |
| API | backend `analytics/views_behaviour.py`, `services/behaviour.py`, `services/ingest.py` |

## How a click gets its place

1. On pointer down the tracker finds the control under the pointer and stores an id, its position in the page below the nearest landmark, a signature (tag, role, icons, link), its name, and the click as a fraction of the element's width and height. Pixel position, scroll, screen size, dialog or menu, its opener and the language are stored too.
2. The id is, in order: `data-analytics-id`, a hand-written DOM `id`, the page a link opens, a field's name, or a hash of the position.
3. The heatmap finds the element again with the same code. It must be the only match, with the same signature and the same name. Otherwise the click is counted as unmatched and not drawn.

Give an element that may move a `data-analytics-id`; its clicks then follow it. Put `data-analytics-private` around anything where *which* part was pressed is private (phone keypads): only "the keypad was used" is stored.

## Definitions

- **Rage click**: 3 or more clicks within 900 ms and 40 px. One burst is one rage click; the clicks themselves still count as clicks.
- **Potential dead click**: nothing changed within 1000 ms of clicking a control (no change on the page, request, navigation, focus or scroll), or the thing clicked looks clickable but is not a control. It can still have worked, so it is always called potential.
- **Visitor**: a random id in the browser. **Session**: ends after 30 minutes without activity.
- **Workflow completed**: the server accepted the request. Visits before this version are left out, because completion was not recorded then.
- Times are shown and days are cut in East Africa Time.

Change the limits with `ANALYTICS_RAGE_CLICKS`, `ANALYTICS_RAGE_MS`, `ANALYTICS_RAGE_PX`, `ANALYTICS_DEAD_MS` (see `ANALYTICS_CLICK_RULES` in the backend settings). Browsers pick them up with their next recording.

## Privacy

- Never stored: typed text, passwords, message contents, contact names, phone numbers, which keypad keys were pressed, clicks in `/admin`, full IP addresses (only the network part).
- An element's name is kept only if it is written in SENDA's own source; the build makes the list. Text that comes from data is never in it.
- Addresses lose record ids and private link keys (`/invite/:id`, `/call/:id`).
- No endpoint of this module returns an account, organization, visitor id or IP. The session code in the lists is a one-way code.
- People can opt out in Settings. Detailed rows are removed after 180 days by the existing nightly job.

## The preview

The preview is the real app in a frame with sample data. `guard.js` runs before any other code when the frame's name starts with `senda-preview:` and replaces storage, cookies, `fetch`, XHR, sockets, beacons and history. It also adds a content policy to that frame, so the browser itself refuses every connection, form and frame. Requests that would change something answer "This is a preview. Nothing was changed." Without the guard the app does not start. The frame has no token, so it gives access to nothing. The site's own security headers are unchanged.

When a page needs new sample data, add it to `src/preview/samples.ts`; unknown requests answer 404 and the page shows its empty state.

## API

All answers are `{success, data}`. Staff only, under `/api/analytics/admin/behaviour/`: `overview`, `pages`, `heatmap`, `elements`, `interactions`, `journeys`, `devices`, `insights`, `live`. Organization owners and admins, their organization only, under `/api/analytics/behaviour/`: `pages`, `heatmap`.

Parameters: `range` (`today`, `yesterday`, `7d`, `30d`, `90d`, `custom` with `from` and `to`), `device`, `route`, and for staff `tenant`. Lists take `page` and `page_size`; `elements` takes `search` and `flag`; `interactions` takes `kind`, `flag` and `key`.

The heatmap draws at most the latest 30,000 clicks of a page and says so when there are more. All totals count every click.

`POST /api/analytics/collect/` takes batches (512 KB at most, rate limited, answered before they are stored). A batch is stored once, by its `batch_id`.

## Tests

- Backend: `pytest analytics`
- Website: `npm run build && npm run test:behaviour` clicks through the real app in a browser on phone and desktop and checks that each dot is on the element that was clicked. It contacts no server.

## Known limits

- The phone app sends page views only, so it has no heatmap.
- Clicks recorded before this version have no exact position. They are drawn only if exactly one element fits, otherwise counted as historical.
- Two elements that look and read the same, and have swapped places, cannot be told apart without a `data-analytics-id`.
- Words can only be compared in the language they were recorded in; the heatmap offers to switch.
- A page that looks different for an account (empty lists, other permissions) can leave some clicks unmatched in the preview.

## One tenant at a time

- `?tenant=<id>` in the address narrows every section, the heatmap included. The picker beside the period sets it (`TenantPicker`).
- `/admin/userbehaviour/tenants` lists every tenant; with a tenant chosen it shows that tenant (`src/admin/behaviour/TenantUsage.tsx`).
- Server: `analytics/services/tenant_usage.py`, addresses `admin/behaviour/tenants/` (search, status, feature, sort, `export=csv`) and `admin/behaviour/tenant/?tenant=`. Platform staff only.
- These two count the website and the phone apps together. The other sections are the website only.
- "Access" follows the rules of the customer app (`useServices.ts`, `ProtectedRoute.tsx`). When a rule changes there, change `feature_use()` too.
- SMS, WhatsApp and payments are counted from their own records, so sending through the API is included. Calls come from the voice server.
