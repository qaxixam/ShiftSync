# ShiftSync

Shift scheduling and attendance for teams that work on site. Managers build the roster, staff claim open
shifts and clock in at the shift's location, and everyone sees who is on site as it happens.

One Next.js app holds both the interface and the API, so there is a single thing to run and deploy.

- **Roles:** admin (owns the company), manager (builds the roster), employee (works the shifts).
  What each can do is in [Roles](#roles).
- **Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, TanStack Query, Zod,
  MongoDB (Mongoose), Redis (ioredis), `jose` for tokens, Vitest for tests.

> **Read this first if you use an AI coding agent or are new to this Next.js version:** `AGENTS.md` says this
> Next.js has breaking changes from older versions. The docs that match the installed version are in
> `node_modules/next/dist/docs/`, so check there before assuming how an API behaves.

## Quick start

You need Node 20.9 or newer, a MongoDB database and a Redis database.

```bash
npm install
cp .env.example .env.local     # then fill in the three values (see below)
npm run seed                   # optional: a demo company with people, shifts and punches
npm run dev                    # http://localhost:3000
```

### Environment variables

| Variable | Needed | What it is |
|---|---|---|
| `MONGODB_URI` | yes | MongoDB connection string |
| `REDIS_URL` | yes | Redis connection string. Used for the shift-list cache, live punches, the leaderboard and daily counts, rate limits, and the notification queue |
| `JWT_SECRET` | yes | Signs login tokens. Use a long random value (32+ characters) and keep it out of git |
| `NEXT_PUBLIC_API_URL` | no | Leave empty while the UI and API share one app (the default). Set a full origin only if the API is hosted elsewhere |

The server refuses to start, and says which one, if a required variable is missing (`instrumentation.ts`).

### Demo data

`npm run seed` creates a separate company, **Harbor & Pine Cafés (Demo)**: 1 admin, 1 manager, 5 employees,
2 locations, about two weeks of shifts around today, and matching punches. It never touches another company.

- `npm run seed -- --reset` deletes only the demo company's data and rebuilds it. Do this when the dates
  have drifted (the data is created relative to the day you run it).
- `npm run seed -- --reset --lat 24.86 --lng 67.0` puts the locations where you are, so clock-in works from
  your desk. The default coordinates are a placeholder.
- Logins are `maya@harborpine.example` (admin), `sam@…` (manager) and `amira@…`, `dev@…`, `noor@…`, `lena@…`,
  `tomas@…` (employees). They all share one password, written as `DEMO_PASSWORD` in `scripts/seed.ts`.
- The script refuses to run when `NODE_ENV` is `production`. Never put demo accounts on a live system.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build, and run it |
| `npm run check` | Type check, lint, tests and a production build in one go. Run this before pushing |
| `npm test` | Tests once (`npm run test:watch` re-runs as you edit) |
| `npm run test:coverage` | Same tests, plus a coverage report. Fails below the floor set in `vitest.config.ts` |
| `npm run test:api` | 73 end-to-end API checks against a running server and a real database (see [Testing](#testing)) |
| `npm run typecheck`, `npm run lint` | Just those |
| `npm run seed` | Demo data (see above) |
| `npm run worker` | Takes notifications off the Redis queue. Today it logs them; sending email or SMS goes at the marked place in `worker.ts` |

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

## How it fits together

```
app/
  (auth)/            sign in and register pages
  (app)/             everything after sign-in: today, roster, open-shifts, attendance, team, locations
  api/               the API routes (see API_CONTRACT.md)
components/          shared interface pieces (buttons, fields, the side drawer, error panel, clock-in control)
lib/
  api/               client.ts (one place every call goes through), schemas.ts (Zod), hooks.ts (TanStack Query), types.ts
  auth.ts            token signing and the session cookie
  api-helpers.ts     what every route shares: error shape, body checking, who-is-calling
  validation.ts      request checks for the API
  forms.ts           form checking with inline errors
models/              Mongoose models (company, user, location, shift, attendance)
proxy.ts             runs before every request: login check, cross-site protection, redirects
instrumentation.ts   startup check for environment variables, and server error logging
worker.ts            notification queue consumer
scripts/seed.ts      demo data
tests/               Vitest tests
```

**Sign-in.** Login sets a `shiftsync_token` cookie that is `HttpOnly` (page scripts cannot read it),
`SameSite=Lax`, and `Secure` in production. The browser never handles the token itself: on load the app asks
`GET /api/auth/me` who is signed in. `proxy.ts` verifies the cookie on every request, redirects signed-out
visitors to `/login`, and passes the caller's identity to the API routes as headers it overwrites itself, so a
client cannot forge them. Scripts and other clients can send `Authorization: Bearer <token>` instead.

**Cross-site requests.** Writes to the API whose `Origin` is another site get a 403.

**Data in the interface.** Server data goes through TanStack Query hooks (`lib/api/hooks.ts`), and every reply
is checked against a Zod schema before it reaches the screen, so a server that answers in an unexpected shape
produces a clear error instead of a broken page. Claiming and releasing a shift update the screen first and
roll back if the server refuses. The roster's week and the attendance range live in the URL, so a link
or a refresh shows the same view.

**Live punches.** `GET /api/attendance/live` streams clock-ins and clock-outs (server-sent events). The Today
page combines the day's stored punches (`GET /api/attendance`) with that stream.

**Clock-in rules (enforced on the server).** The shift must be yours and scheduled; you can clock in from one
hour before it starts until it ends; once per shift; and you must be within the location's radius (distance is
measured from the location's coordinates). Five attempts a minute. Clocking out completes the shift.

## Testing

**Unit tests** (`npm test`, about 136): date and distance helpers, every request and response check, the proxy's
login, redirect and cross-site rules, token handling, the API client's error handling, the URL-state hook,
and the sign-in form. They need no database. Coverage is about 64% overall and about 98% for `proxy.ts`
(the security rules); `npm run test:coverage` holds those from slipping.

**API checks** (`npm run test:api`, 73): `tests/api/run.ts` drives a running server over HTTP against real MongoDB and
Redis. It covers sign-in and cookies, roles, header spoofing, cross-site writes, input validation, two companies
staying apart, two people claiming one shift at once, the clock-in rules, and the live stream.

To run it: `npm run seed`, then `npm run build && npm start`, then `npm run test:api` in another
terminal. It creates a few shifts and one temporary company and removes them when it ends. Because it writes,
it **refuses to run against a non-local database** unless you set `API_TEST_ALLOW_REMOTE=1` on purpose.

## Deploying

1. Set `MONGODB_URI`, `REDIS_URL` and `JWT_SECRET` in the host's environment.
2. `npm run build`, then `npm start` (or your platform's Next.js preset).
3. Serve it over HTTPS. The session cookie is `Secure` in production, so sign-in will not stick over plain HTTP.
4. Behind a reverse proxy, forward `Host` or `X-Forwarded-Host` and `X-Forwarded-For`; the cross-site check and
   the login rate limit read them. Do not buffer `/api/attendance/live` (it sends `X-Accel-Buffering: no` for nginx).
5. Point uptime checks at `GET /api/health` (`200 {"status":"ok"}` when MongoDB and Redis answer, otherwise 503).
6. Run `npm run worker` as its own process if you want notifications handled.

## Known limits

Things that are real and not done yet, so nobody assumes otherwise:

- **No full Content-Security-Policy.** Other security headers are set (`next.config.ts`), but a script policy
  needs a per-request nonce, which is a larger change.
- **Role changes take up to 7 days to reach API checks.** The role is read from the token; only `/api/auth/me`
  asks the database. There is no way to change a role, remove a person, or reset a password yet.
- **Shifts cannot be edited, cancelled or deleted**, and a manager cannot assign an existing open shift to
  someone. A shift is created for a person (or as open) and then claimed or released.
- **No error-tracking service** is wired in; errors go to the server log with a reference code the error
  screen shows. `app/(app)/error.tsx` and `instrumentation.ts` are where to add one.
- **No browser-driven end-to-end tests** (clicking through the screens) and no component tests beyond the sign-in
  form and the error panel. The API checks cover the logic, not the screens.
- **There is no CI/CD pipeline yet.** Nothing checks a push automatically and nothing deploys by itself; `npm run check`
  and `npm run test:api` are run by hand.
- **The notification worker is not deployed anywhere**; it needs a machine that stays running.
- **"Over 8 h" is a display flag, not overtime.** The API has no overtime rule.
- **Daily counts use UTC dates.** "Active today" and the attendance chart follow the server's UTC day.
- **The interface renders in the browser after sign-in.** Pages are client components behind a session check,
  so Next's "instant navigation" development warning appears for them. Moving the session read to the server
  would remove it.

## Design

The interface is built around a paper time card on a dark green desk: navy ink for "in", red ink for what
needs a manager. `design-directions/` holds the earlier mockups that led there; they are not part of the app.
