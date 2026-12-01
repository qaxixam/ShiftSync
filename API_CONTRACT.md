# ShiftSync API Contract

What each route accepts and returns, derived from the code in `app/api/**/route.ts`, `proxy.ts`, `lib/*`
and `models/*`. Anything the code leaves open is listed in [Section 7](#7-open-questions-and-limits) instead of guessed.
Request checks live in `lib/validation.ts`; the frontend's copy of the response shapes is `lib/api/schemas.ts`.

---

## 1. Conventions

- All routes are under `/api`, in the same Next.js app as the interface. There is no CORS configuration.
- Bodies are JSON. Dates are ISO strings.
- **Every error has one shape:** `{ "error": "plain sentence" }`.

### Authentication (`proxy.ts`)

`proxy.ts` runs before every request.

- **Credential:** a `shiftsync_token` cookie, or an `Authorization: Bearer <token>` header (for scripts and
  other clients). The cookie wins if both are present.
- The cookie is set by login and register: `HttpOnly`, `SameSite=Lax`, `Path=/`, 7 days, and `Secure` in production.
- The token is a JWT (HS256, 7 days) with payload `{ userId, role, companyId }`. A token that is signed with
  another secret, expired, `alg: none`, or missing any of the three fields is rejected.
- After verifying, the proxy writes `x-user-id`, `x-user-role` and `x-company-id` for the route to read. It
  overwrites any such headers the client sent, so they can be trusted.
- **Open routes** (no credential needed): `POST /api/auth/login`, `POST /api/auth/register`,
  `POST /api/auth/logout`, `GET /api/health`. Everything else needs one.

| Case | Status | Body |
|---|---|---|
| No cookie and no Bearer header | 401 | `{ "error": "No token provided" }` |
| Token invalid or expired (the cookie is also cleared) | 401 | `{ "error": "Invalid token" }` |
| A write (`POST`, `PATCH`, …) whose `Origin` header names a different site | 403 | `{ "error": "Cross-site request blocked" }` |

The cross-site check compares `Origin` with `X-Forwarded-Host` (or `Host`). A request with no `Origin`
(curl, server to server) is allowed, and reads (`GET`, `HEAD`, `OPTIONS`) are never blocked by it.

**Pages** are protected by the same proxy: a signed-out visitor to any page is redirected to `/login`
(a forged or expired cookie is dropped on the way), and a signed-in visitor to `/login` or `/register`
is redirected to `/today`.

### Roles

`admin`, `manager`, `employee`. Checked inside each route, from the token. "All roles" means any valid credential.

### Validation errors (400)

A body that fails its checks gets `400` with every problem in one sentence, `field: message` separated by `; `
(for example `endTime: endTime must be after startTime`). A body that is not JSON gets
`{ "error": "The request body must be valid JSON" }`. Ids in the path or body must be valid MongoDB ObjectIds.

### Rate limits (429)

| Where | Limit |
|---|---|
| `POST /api/auth/login` | 10 a minute per client address and email |
| `POST /api/auth/register` | 5 an hour per client address |
| `POST /api/attendance/clock-in` | 5 a minute per user (failed attempts count) |

### Unexpected errors (500)

`{ "error": "Something went wrong" }`. The cause is logged on the server and never sent to the client.
Work that should not undo a finished write (clearing the cache, queueing a notification, broadcasting a
live event, updating the daily counts) is best-effort: if it fails it is logged and the request still succeeds.

---

## 2. Data shapes (`models/*`)

Documents also carry `_id`, `createdAt`, `updatedAt`, `__v`.

| Model | Fields | Indexes |
|---|---|---|
| User | `name`, `email` (unique), `password` (bcrypt hash, never returned), `role`, `companyId` | email unique |
| Company | `name`, `createdBy` | |
| Location | `name`, `companyId`, `latitude`, `longitude`, `radiusMeters` (default 100) | |
| Shift | `companyId`, `locationId`, `assignedTo` (User id or `null`), `startTime`, `endTime`, `status` (`scheduled`, `open`, `claimed`, `completed`, `cancelled`), `createdBy` | `companyId + startTime` |
| Attendance | `employeeId`, `shiftId`, `companyId`, `clockInTime`, `clockOutTime`, `clockInLocation { latitude, longitude }`, `status` (`clocked-in`, `clocked-out`) | `employeeId + shiftId` **unique**; `companyId + clockInTime` |

Emails are stored lower-cased and trimmed; lookups ignore case, so accounts created with capitals still sign in.

---

## 3. Auth routes

### POST `/api/auth/register`
- **Auth:** open. Creates a company and its first user, who is its `admin`, and signs them in.
- **Body:** `{ name, email, password, companyName }`. Password 8 to 128 characters.
- **200:** `{ message, token, user: { _id, name, email, role } }` and the session cookie.
- **Errors:** 400 validation · 409 `An account with this email already exists` (also when two sign-ups race) · 429 · 500.
  If creating the user fails, the empty company is removed.

### POST `/api/auth/login`
- **Auth:** open.
- **Body:** `{ email, password }`.
- **200:** `{ message: "Login successful", token, user: { _id, name, email, role } }` and the session cookie.
  The `token` in the body is for scripts; the browser never reads it.
- **Errors:** 400 validation · 401 `Invalid email or password` (the same sentence for an unknown email and a wrong
  password, and both take the same time) · 429 `Too many sign-in attempts. Wait a minute and try again.` · 500.

### POST `/api/auth/logout`
- **Auth:** open (it only clears the cookie). **200:** `{ message: "Signed out" }`. Safe to call when signed out.

### GET `/api/auth/me`
- **Auth:** all roles. The current user **from the database**, not the token.
- **200:** `{ user: { _id, name, email, role } }`.
- **Errors:** 401 from the proxy, or `This account no longer exists` (the cookie is cleared) · 500.

### GET `/api/health`
- **Auth:** open. Pings MongoDB and Redis.
- **200:** `{ "status": "ok" }` · **503:** `{ "status": "down" }`. Reveals nothing else.

---

## 4. People, locations, shifts

### GET `/api/employees`
- **Auth:** `admin`, `manager`. **200:** `{ employees: [ { _id, name, email, role, createdAt } ] }`, the caller's company, by name.
- **Errors:** 403 `Only admin or manager can list employees` · 500.

### POST `/api/employees`
- **Auth:** `admin`. **Body:** `{ name, email, password, newRole }`; `newRole` is `manager` or `employee`.
- **200:** `{ message: "Employee added", user: { _id, name, email, role } }`.
- **Errors:** 400 validation (including `newRole: admin`) · 403 `Only admin can add employees` · 409 `An account with this email already exists` · 500.

### GET `/api/locations`
- **Auth:** all roles. **200:** `{ locations: [ <Location> ] }`, the caller's company, by name.

### POST `/api/locations`
- **Auth:** `admin`. **Body:** `{ name, latitude, longitude, radiusMeters? }`. Latitude -90 to 90, longitude -180 to 180,
  radius a whole number from 10 to 5000, default 100.
- **200:** `{ message: "Location created", location }`.
- **Errors:** 400 validation · 403 `Only admin can add locations` · 500.

### GET `/api/shifts`
- **Auth:** all roles. Every shift in the caller's company, by start time. No paging or filtering.
- **200:** `{ shifts: [ { …Shift, assignedTo: { _id, name, email } | null } ], fromCache }`. `locationId` is a bare id.
  Cached in Redis for 60 seconds per company (`fromCache: true` on a hit); every route that changes shifts clears it.
  If Redis is down the list is read from MongoDB.

### POST `/api/shifts`
- **Auth:** `admin`, `manager`. **Body:** `{ locationId, assignedTo?, startTime, endTime }`.
  `endTime` must be after `startTime`, and a shift can be at most 24 hours.
- With `assignedTo` the shift is `scheduled`. **Without it (missing or `null`) the shift is created `open`**, so anyone can claim it.
- **200:** `{ message: "Shift created", shift }`.
- **Errors:** 400 validation · 400 `Unknown location` / `Unknown person` (the id is not in the caller's company) · 403
  `Only admin or manager can create shifts` · 500.

### PATCH `/api/shifts/:id/open` (release)
- **Auth:** all roles, but the shift must be yours. No body. Sets `status` to `open`; you stay the assignee until someone claims it.
- **200:** `{ message: "Shift marked as open", shift }`.
- **Errors:** 400 `Invalid shift id` · 404 `Shift not found` (also for another company's shift) · 403 `You can only open your own shift` ·
  409 `Only a scheduled shift can be released` · 500.

### POST `/api/shifts/:id/claim`
- **Auth:** all roles. No body. One atomic step in MongoDB: the shift must be in the caller's company, `open`, and not yet over.
  Sets `assignedTo` to the caller and `status` to `scheduled`. When two people claim at once, exactly one wins.
- **200:** `{ message: "Shift claimed successfully", shift }`. Queues `{ type: "shift-claimed", shiftId, claimedBy, time }`.
- **Errors:** 400 `Invalid shift id` · 409 `This shift is no longer available` (it does not exist, belongs to another company, is not open,
  is over, or someone else just took it) · 500.

---

## 5. Attendance and reporting

### POST `/api/attendance/clock-in`
- **Auth:** all roles. **Body:** `{ shiftId, latitude, longitude }`.
- Checked in this order:

| Check | Error |
|---|---|
| 5 a minute | 429 `Rate limit exceeded` |
| Body valid | 400 |
| Shift exists in your company | 404 `Shift not found` |
| Shift is assigned to you | 403 `This shift is not assigned to you` |
| Shift is `scheduled` | 409 `This shift can't be clocked into` |
| Not more than 60 minutes before the start | 409 `Too early to clock in. …` |
| Shift has not ended | 409 `This shift has already ended` |
| Its location exists | 404 `Location not found` |
| No earlier record for you and this shift | 409 `You are already clocked in to this shift` / `You already clocked out of this shift` |
| Within the location's radius | 403 `You are too far from the shift location to clock in (340 m away, the limit is 150 m)` |

- Distance is measured from the location's own coordinates (haversine). A double tap that races past the check is
  caught by the unique index and also gets 409.
- **200:** `{ message: "Clocked in successfully", attendance }`.
- Updates: `stats:<company>:<UTC day>` clock-in count, the day's unique-people counter, the leaderboard score, queues
  `{ type: "clock-in", … }`, and publishes a live event.

### POST `/api/attendance/clock-out`
- **Auth:** all roles. **Body:** `{ shiftId }`. Closes your open record for that shift (atomically) and **sets the shift `completed`**.
- **200:** `{ message: "Clocked out successfully", attendance }`. Adds the hours to the day's `totalHours` and publishes a live event.
- **Errors:** 400 validation · 404 `No active clock-in found` · 500.

### GET `/api/attendance?from=<ISO>&to=<ISO>`
- **Auth:** all roles. Clock-in records for the caller's company whose `clockInTime` is in `[from, to)`, newest first, at most 500.
  The range must be positive and at most 31 days.
- **200:** `{ attendance: [ { _id, employeeId, shiftId, status, clockInTime, clockOutTime? } ] }`.
- **Errors:** 400 `from must be a date` / `to must be after from` / `The range can be at most 31 days` · 500.

### GET `/api/attendance/live`
- **Auth:** all roles. Server-sent events for the caller's company.
- **Response:** 200, `Content-Type: text/event-stream; charset=utf-8`, `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`.
- **Frames:** `data: {"employeeId","shiftId","status":"clocked-in"|"clocked-out","time"}` followed by a blank line, one per punch.
  A `: connected` comment goes out first, and a `: ping` comment every 25 seconds so idle connections are not cut. Comment lines carry no event.
- Each connection holds its own Redis subscriber, released when the client disconnects.

### GET `/api/leaderboard`
- **Auth:** all roles. **200:** `{ leaderboard: [ { user: { _id, name, email } | null, score } ] }`: top 10 in the company by number of
  clock-ins, highest first. `user` is `null` if the person no longer exists. One database query for all ten.

### GET `/api/analytics?days=N`
- **Auth:** all roles. **200:** `{ analytics: [ { date, clockins, totalHours } ] }`, oldest day first, ending today (UTC), zeros for quiet days.
- `days` is a whole number from 1 to 90; anything else (missing, text, 0, 500) falls back to 7. One Redis round trip for all days.

### GET `/api/analytics/active-employees?date=YYYY-MM-DD`
- **Auth:** all roles. **200:** `{ date, uniqueActiveEmployees }`. Default today (UTC). Approximate (a HyperLogLog count).
- **Errors:** 400 `date must look like 2026-11-17`.

---

## 6. Background work

`worker.ts` (run with `npm run worker`) takes JSON notifications off the Redis list `notifications`, which clock-in and claim fill.
It **logs** them; sending email or SMS is a marked placeholder. A malformed message is logged and skipped, and the worker keeps running.

---

## 7. Open questions and limits

- **A role stays in the token for up to 7 days.** Routes read the role from it; only `/api/auth/me` asks the database. There is no route
  to change a role, remove or deactivate a person, change a password, or reset one.
- **Shifts cannot be edited, cancelled or deleted**, and nothing assigns an existing open shift to a chosen person. The status `claimed`
  and `cancelled` exist in the schema but no route sets them.
- **No overtime concept.** "Over 8 hours" in the interface is a display flag.
- **Daily statistics use UTC dates** (`stats:`, `active:` keys, and the `/api/analytics` days). They are written as clocks happen and are not
  recomputed from attendance records, so they only cover activity since this code started recording them.
- **`token` in the login body.** Kept so scripts and other clients can use a Bearer header. A page script that could read the login
  response could read it too, so keep untrusted script out of the sign-in page.
- **No password rules beyond length 8 to 128**, no breach check, no two-factor.
- **`GET /api/shifts` has no paging.** Fine for a few thousand shifts; add a date range before it gets much larger.
- **Redis outages.** The leaderboard, analytics, active-employees count and live stream need Redis and return 500 without it. Sign-in,
  the shift list, claiming, releasing, clock-in and clock-out keep working: the cache and counter updates are best-effort, and the rate
  limiter lets requests through (and logs) when it cannot reach Redis, so limits are not enforced during an outage.
- **Whether the cross-site check is enough behind unusual proxies** depends on the proxy forwarding `Host` or `X-Forwarded-Host` correctly.
