# ShiftSync

Shift scheduling and attendance for teams that work on site. Managers build the roster, staff claim open
shifts and clock in at the shift's location, and everyone sees who is on site as it happens.

**Live:** https://shift-sync-drab.vercel.app

One Next.js app holds both the interface and the API, so there is a single thing to run and deploy.

**Contents:** [Stack](#stack) · [Quick start](#quick-start) · [Roles](#roles) ·
[How it works](#how-it-works) · [Folder structure](#folder-structure) · [Data](#data) · [API](#api) ·
[Scripts](#scripts) · [Testing](#testing) · [CI/CD](#cicd) · [Known limits](#known-limits)

> If you use an AI coding agent or are new to this Next.js version, read `AGENTS.md` first. The docs that match
> the installed version are in `node_modules/next/dist/docs/`.

## Stack

| Tool | What it does here |
|---|---|
| Next.js 16 (App Router), React 19, TypeScript | Pages and API in one project |
| Tailwind CSS 4 | Styling |
| TanStack Query | Loads server data in the browser, caches and refreshes it |
| Zod | Checks the shape of requests and replies |
| MongoDB (Mongoose) | Permanent data: companies, people, locations, shifts, attendance |
| Redis (ioredis) | Fast temporary data: cache, counters, rate limits, live events, queue |
| jose, bcryptjs | Login tokens and password hashing |
| Vitest, Testing Library | Tests |
| GitHub Actions, Vercel | Checks and deployment |

## Quick start

You need Node 20.9 or newer (CI uses 22), a MongoDB database and a Redis database.

```bash
npm install
cp .env.example .env.local     # then fill in the values
npm run seed                   # optional: demo company with people, shifts and punches
npm run dev                    # http://localhost:3000
```

| Variable | Needed | What it is |
|---|---|---|
| `MONGODB_URI` | yes | MongoDB connection string |
| `REDIS_URL` | yes | Redis connection string |
| `JWT_SECRET` | yes | Signs login tokens. Long random value (32+ characters), never in git |
| `NEXT_PUBLIC_API_URL` | no | Leave empty while UI and API share one app |

The server refuses to start, and names the variable, if a required one is missing (`instrumentation.ts`).

### Demo data

`npm run seed` creates a separate company, **Harbor & Pine Cafés (Demo)**: 1 admin, 1 manager, 5 employees,
2 locations, about two weeks of shifts around today, and matching punches. It never touches another company.

- `npm run seed -- --reset` deletes only the demo company's data and rebuilds it.
- `npm run seed -- --reset --lat 24.86 --lng 67.0` puts the locations where you are, so clock-in works from your desk.
- Logins are `maya@harborpine.example` (admin), `sam@…` (manager) and `amira@…`, `dev@…`, `noor@…`, `lena@…`,
  `tomas@…` (employees). The shared password is `DEMO_PASSWORD` in `scripts/seed.ts`.
- The script refuses to run when `NODE_ENV` is `production`. Never put demo accounts on a live system.

## Roles

| | Admin | Manager | Employee |
|---|:-:|:-:|:-:|
| See roster, today, locations, leaderboard, live punches | ✅ | ✅ | ✅ |
| Claim an open shift, release your own, clock in and out | ✅ | ✅ | ✅ |
| Create a shift | ✅ | ✅ | |
| See the team list | ✅ | ✅ | |
| Add a person, add a location | ✅ | | |

Roles are enforced by the API. The interface only hides buttons you cannot use.
The first person to register a company is its admin.

## How it works

### The path of one request

```
Browser
  │  page or /api/... request, with the session cookie
  ▼
proxy.ts            blocks cross-site writes, checks the token, adds x-user-id / x-user-role / x-company-id
  ▼
app/api/.../route.ts   reads who is calling, checks role and body (Zod), does the work
  ▼
MongoDB (permanent)  and  Redis (temporary)
  ▼
JSON reply → lib/api/client.ts checks its shape → TanStack Query → the screen updates
```

### Signing in

1. The form on `/login` posts email and password to `POST /api/auth/login`.
2. The route limits attempts (10 a minute per address and email), finds the user and compares the password hash.
3. It signs a 7-day token and sets it as the `shiftsync_token` cookie: `HttpOnly` (page scripts cannot read it),
   `SameSite=Lax`, `Secure` in production.
4. On every later request `proxy.ts` verifies that token. Signed-out visitors are sent to `/login`.
5. The browser never handles the token. On load the app asks `GET /api/auth/me` who is signed in.

Scripts and other clients can send `Authorization: Bearer <token>` instead.

### Shifts

- A manager or admin creates a shift. With a person it is `scheduled`; without one it is `open`.
- **Claim:** one atomic "only if still open" update, so when two people click at once exactly one wins and the
  other gets `409`.
- **Release:** the owner marks their shift `open` again.
- Clocking out sets the shift to `completed`.

### Clock in and out

The server checks, in order: five attempts a minute; the shift exists in your company, is yours and is
`scheduled`; the time is between one hour before the start and the end; you have not already punched; and you are
inside the location's radius. A unique database index stops a double tap from creating two records.

After saving, it updates daily counters and the leaderboard, adds a notification to the queue and publishes a
live event. Those extras are "best effort": if one fails it is logged and the clock-in still succeeds.

### Live updates

`GET /api/attendance/live` is a server-sent events stream. A clock-in publishes to a Redis channel for that
company, the stream forwards it, and the Today page shows it. It sends a heartbeat every 25 seconds and the
browser reconnects after 5 seconds if it drops.

### Keeping companies apart

Every record carries a `companyId`, and every query filters by the `companyId` from the verified token, never
from the request body.

## Folder structure

```
shiftsync/
├── app/                      pages and API (Next.js App Router)
│   ├── layout.tsx            outer HTML shell and fonts
│   ├── providers.tsx         TanStack Query and sign-in state for the whole app
│   ├── globals.css           design tokens and styles
│   ├── page.tsx              the "/" address
│   ├── error.tsx, global-error.tsx, not-found.tsx    error screens
│   ├── (auth)/               signed-out pages
│   │   ├── auth-form.tsx     the shared sign-in / register form
│   │   ├── login/            /login
│   │   └── register/         /register
│   ├── (app)/                signed-in pages
│   │   ├── layout.tsx        navigation around every page
│   │   ├── loading.tsx, error.tsx
│   │   ├── today/            your shifts today, clock in/out, who is on site (timecard.tsx)
│   │   ├── roster/           the week's shifts, plus drawers to create and view a shift
│   │   ├── open-shifts/      shifts anyone can claim
│   │   ├── attendance/       punch history and daily totals
│   │   ├── team/             people (admin and manager)
│   │   └── locations/        work sites and their radius
│   └── api/                  one folder per endpoint, each with route.ts
│       ├── auth/             register, login, logout, me
│       ├── shifts/           list, create, [id]/claim, [id]/open
│       ├── attendance/       list, clock-in, clock-out, live
│       ├── employees/, locations/, leaderboard/
│       ├── analytics/        daily counts, active-employees
│       └── health/           is the app, database and Redis working?
├── components/
│   ├── ui.tsx                buttons, fields and other small pieces
│   ├── sheet.tsx             the side drawer
│   ├── punch-controls.tsx    clock-in / clock-out control
│   └── error-panel.tsx       shared error message
├── lib/                      shared logic
│   ├── auth.ts               sign and verify tokens, cookie settings
│   ├── auth-context.tsx      who is signed in, on the browser side
│   ├── api-helpers.ts        error shape, body checking, caller identity, error wrapper
│   ├── validation.ts         Zod rules for API requests
│   ├── forms.ts              form checks with inline messages
│   ├── mongodb.ts, redis.ts  one shared connection each
│   ├── rateLimiter.ts        counts attempts in Redis
│   ├── queue.ts              puts a notification on the queue
│   ├── geo.ts, time.ts       distance and date helpers
│   ├── use-search-param.ts   keeps view state in the URL
│   ├── use-live-attendance.ts  listens to the live stream
│   ├── use-clocked-shifts.ts   remembers on this device which shifts are punched in
│   └── api/
│       ├── client.ts         the one function every browser request goes through
│       ├── schemas.ts        Zod shapes of the replies
│       ├── hooks.ts          one hook per read or action
│       └── types.ts          TypeScript types
├── models/                   database shapes: Company, User, Location, Shift, Attendance
├── tests/                    unit tests, and tests/api/run.ts for end-to-end API checks
├── scripts/seed.ts           demo data
├── proxy.ts                  runs before every request
├── instrumentation.ts        startup check and server error logging
├── worker.ts                 reads the notification queue (a separate process)
├── next.config.ts            security headers and Next settings
├── vitest.config.ts          test settings and coverage floor
├── vercel.json               stops Vercel deploying main by itself
├── Dockerfile, .dockerignore  packages worker.ts as a container image
├── .github/                  CI, security and Dependabot settings
├── docs/CICD.md              the pipeline explained file by file
├── API_CONTRACT.md           every endpoint, request and reply
└── design-directions/        earlier design mockups, not part of the app
```

Folders in brackets, like `(app)`, group pages without appearing in the address.

## Data

### MongoDB

| Model | Main fields |
|---|---|
| Company | name, createdBy |
| User | name, email (unique), password (hash), role, companyId |
| Location | name, latitude, longitude, radiusMeters, companyId |
| Shift | locationId, assignedTo, startTime, endTime, status, companyId, createdBy |
| Attendance | employeeId, shiftId, clockInTime, clockOutTime, clockInLocation, status, companyId |

### Redis

| Key | Used for |
|---|---|
| `shifts:<companyId>` | Shift list cached for 60 seconds, cleared when shifts change |
| `stats:<companyId>:<date>` | Clock-ins and hours per day |
| `active:<companyId>:<date>` | Approximate count of different people who clocked in |
| `leaderboard:<companyId>` | Ranking by number of clock-ins |
| `rate-limit:...` | Attempt counters. If Redis is down, requests are allowed |
| `attendance:<companyId>` | Channel for live events |
| `notifications` | Queue that `worker.ts` reads |

## API

All replies are JSON; errors are `{ "error": "sentence" }`. Details are in `API_CONTRACT.md`.

| Method and path | Does |
|---|---|
| `POST /api/auth/register` · `login` · `logout`, `GET /api/auth/me` | Accounts and session |
| `GET, POST /api/shifts` | List, create |
| `POST /api/shifts/:id/claim`, `PATCH /api/shifts/:id/open` | Claim, release |
| `GET /api/attendance?from=&to=` | Punches in a range of up to 31 days |
| `POST /api/attendance/clock-in` · `clock-out`, `GET /api/attendance/live` | Punch, live stream |
| `GET, POST /api/employees`, `/api/locations` | People and sites |
| `GET /api/leaderboard`, `/api/analytics`, `/api/analytics/active-employees` | Numbers |
| `GET /api/health` | `200 {"status":"ok"}`, or `503` if MongoDB or Redis fails |

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build`, `npm start` | Production build, and run it |
| `npm run check` | Type check, lint, tests and build. Run before pushing |
| `npm run typecheck`, `npm run lint` | Just those |
| `npm test`, `npm run test:watch` | Unit tests once, or on every save |
| `npm run test:coverage` | Tests with a coverage report; fails below the floor |
| `npm run test:api` | End-to-end API checks against a running server |
| `npm run seed` | Demo data |
| `npm run worker` | Processes the notification queue. Today it only logs messages |

## Testing

**Unit tests** (`npm test`) cover date and distance helpers, request and reply checks, the proxy's login,
redirect and cross-site rules, tokens, the API client, the URL-state hook and the sign-in form. They need no database.

**API checks** (`npm run test:api`) drive a running server over HTTP against real MongoDB and Redis: sign-in,
roles, header spoofing, cross-site writes, validation, company separation, two people claiming one shift,
clock-in rules and the live stream. Run `npm run seed`, then `npm run build && npm start`, then the command in
another terminal. Because it writes data it **refuses a non-local database** unless `API_TEST_ALLOW_REMOTE=1`.

## CI/CD

```
branch → push → pull request → checks pass → merge → checks again → deploy → health check
```

`main` only changes through a pull request with passing checks. After a merge, GitHub Actions deploys to Vercel
and then calls `/api/health`. It also publishes the worker as `ghcr.io/qaxixam/shiftsync-worker`, tagged `latest`
and with the commit hash. Full explanation in [`docs/CICD.md`](docs/CICD.md). A step-by-step story with pictures and
common errors (Roman Urdu): [`docs/ShiftSync-CICD-Guide.pdf`](docs/ShiftSync-CICD-Guide.pdf).

To run the worker yourself:

```bash
docker build -t shiftsync-worker .
docker run --rm --env-file .env.local shiftsync-worker
```

Hosting it elsewhere: set the three variables, serve over HTTPS (the cookie is `Secure`), forward `Host` and
`X-Forwarded-For` through any reverse proxy, and do not buffer `/api/attendance/live`.

## Known limits

- No full Content-Security-Policy; other security headers are set in `next.config.ts`.
- Role changes take up to 7 days to reach API checks, and there is no way yet to change a role, remove a person
  or reset a password.
- Shifts cannot be edited, cancelled or deleted, and an open shift cannot be assigned by a manager.
- No error-tracking service; errors go to the server log with a reference code.
- No browser-driven end-to-end tests.
- The notification worker runs on one AWS EC2 server from the published image. A new image is not rolled out to
  it automatically, and it only logs messages.
- On Vercel the live stream is cut when the function time limit is reached, and the browser reconnects.
  Events in that gap are not replayed by the stream.
- A failed post-deploy health check marks the run red but does not roll back by itself.
- "Over 8 h" is a display flag, not an overtime rule.
- Daily counts use UTC dates.
- Pages render in the browser after sign-in.
