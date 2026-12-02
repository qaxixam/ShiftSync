/**
 * End-to-end API checks against a RUNNING server (npm start, or npm run dev) and real MongoDB + Redis.
 * About 70 checks: sign-in and cookies, roles, header spoofing, cross-site writes, input validation,
 * two companies staying apart, two people claiming at once, the clock-in rules, and the live stream.
 *
 *   npm run seed            demo data must exist first (the checks sign in as the demo people)
 *   npm run build && npm start        in another terminal, then:
 *   npm run test:api
 *
 * It creates a few shifts and one temporary company, and deletes them again when it finishes.
 * Because it writes to the database, it refuses to run against anything but a local or CI database
 * unless you set API_TEST_ALLOW_REMOTE=1 on purpose.
 */
// This script talks to the API from the outside, like any client, and reads whatever JSON comes back.
// Typing every reply would only repeat lib/api/schemas.ts, so `any` is allowed in this one file.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { config } from "dotenv";
config({ path: ".env.local" });
import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import Redis from "ioredis";

const BASE = process.env.BASE ?? "http://localhost:3000";
const mongoUri = process.env.MONGODB_URI ?? "";
const redisUrl = process.env.REDIS_URL ?? "";

const isLocal = /localhost|127\.0\.0\.1/.test(mongoUri) && /localhost|127\.0\.0\.1/.test(redisUrl);
if (!isLocal && !process.env.CI && process.env.API_TEST_ALLOW_REMOTE !== "1") {
  console.error(
    "Refusing to run: MONGODB_URI or REDIS_URL is not local, and these checks write test data.\n" +
      "Point them at a throwaway database, or set API_TEST_ALLOW_REMOTE=1 if you really mean this one.",
  );
  process.exit(1);
}

const DEMO_PASSWORD = fs
  .readFileSync(path.resolve(process.cwd(), "scripts/seed.ts"), "utf8")
  .match(/DEMO_PASSWORD = "([^"]+)"/)![1];

// Every call comes from this made-up address, so the rate-limit counters this run uses are its own
// and can be removed exactly, without touching anyone else's.
const TEST_IP = "203.0.113." + (1 + Math.floor(Math.random() * 250));

let pass = 0;
let fail = 0;
const t = (name: string, ok: boolean, extra = "") => {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "   <- " + extra}`);
};

type R = { status: number; body: any; headers: Headers };
async function call(
  method: string,
  p: string,
  opts: { cookie?: string; bearer?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<R> {
  const h: Record<string, string> = { "x-forwarded-for": TEST_IP, ...(opts.headers ?? {}) };
  if (opts.body !== undefined) h["Content-Type"] = "application/json";
  if (opts.cookie) h["Cookie"] = opts.cookie;
  if (opts.bearer) h["Authorization"] = "Bearer " + opts.bearer;
  const res = await fetch(BASE + p, {
    method,
    headers: h,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    redirect: "manual",
  });
  let body: any = null;
  try {
    body = await res.json();
  } catch {}
  return { status: res.status, body, headers: res.headers };
}
const cookieOf = (r: R) => (r.headers.get("set-cookie") ?? "").split(";")[0];
async function login(handle: string) {
  const r = await call("POST", "/api/auth/login", { body: { email: `${handle}@harborpine.example`, password: DEMO_PASSWORD } });
  return { r, cookie: cookieOf(r), token: r.body?.token as string };
}

const createdShifts: string[] = [];
const touchedUserIds: string[] = [];
let tempCompanyEmail = "";

async function main() {
  console.log(`Checking ${BASE}\n== sign in, cookie, /me`);
  const maya = await login("maya");
  t("login 200", maya.r.status === 200, `${maya.r.status} ${JSON.stringify(maya.r.body)} (is the demo data seeded?)`);
  if (maya.r.status !== 200) throw new Error("Cannot sign in as the demo admin. Run `npm run seed` first.");
  const sc = maya.r.headers.get("set-cookie") ?? "";
  t("cookie is HttpOnly", /httponly/i.test(sc), sc);
  t("cookie is SameSite=Lax", /samesite=lax/i.test(sc), sc);
  t("login body has user _id and role", !!maya.r.body.user?._id && maya.r.body.user.role === "admin");
  const me = await call("GET", "/api/auth/me", { cookie: maya.cookie });
  t("/me with cookie", me.status === 200 && me.body.user.email === "maya@harborpine.example", JSON.stringify(me.body));
  t("/me without anything is 401", (await call("GET", "/api/auth/me")).status === 401);
  const bearer = await call("GET", "/api/shifts", { bearer: maya.token });
  t("Bearer header still works for scripts", bearer.status === 200 && Array.isArray(bearer.body.shifts));
  const bad = await call("GET", "/api/shifts", { cookie: "shiftsync_token=not.a.jwt" });
  t("forged cookie -> 401 Invalid token", bad.status === 401 && bad.body.error === "Invalid token", JSON.stringify(bad.body));
  const page = await call("GET", "/roster", { cookie: maya.cookie });
  t("signed-in page is served", page.status === 200, String(page.status));
  const pageBad = await fetch(BASE + "/roster", { headers: { Cookie: "shiftsync_token=forged" }, redirect: "manual" });
  t("forged cookie on a page redirects to /login", pageBad.status === 307 && (pageBad.headers.get("location") ?? "").endsWith("/login"));
  const loginPage = await fetch(BASE + "/login", { headers: { Cookie: maya.cookie }, redirect: "manual" });
  t("signed-in visitor leaves /login for /today", loginPage.status === 307 && (loginPage.headers.get("location") ?? "").endsWith("/today"));
  const health = await call("GET", "/api/health");
  t("health reports ok", health.status === 200 && health.body.status === "ok", JSON.stringify(health.body));

  console.log("== login hardening");
  t("wrong password 401", (await call("POST", "/api/auth/login", { body: { email: "maya@harborpine.example", password: "wrong-password" } })).status === 401);
  const unknown = await call("POST", "/api/auth/login", { body: { email: "nobody@harborpine.example", password: "whatever12" } });
  t("unknown email gives the same message", unknown.status === 401 && unknown.body.error === "Invalid email or password");
  t("login with bad JSON -> 400", (await fetch(BASE + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": TEST_IP }, body: "{oops" })).status === 400);
  t("login missing password -> 400", (await call("POST", "/api/auth/login", { body: { email: "a@b.co" } })).status === 400);
  const upper = await call("POST", "/api/auth/login", { body: { email: "MAYA@HarborPine.example", password: DEMO_PASSWORD } });
  t("email is case-insensitive", upper.status === 200, String(upper.status));

  console.log("== roles and header spoofing");
  const amira = await login("amira");
  const dev = await login("dev");
  const spoof = { "x-user-role": "admin", "x-user-id": maya.r.body.user._id };
  t("employee cannot list the team", (await call("GET", "/api/employees", { cookie: amira.cookie })).status === 403);
  t(
    "spoofed x-user-role is ignored",
    (await call("POST", "/api/employees", { cookie: amira.cookie, headers: spoof, body: { name: "X", email: "x@x.co", password: "longenough", newRole: "employee" } })).status === 403,
  );
  t("employee cannot add a location", (await call("POST", "/api/locations", { cookie: amira.cookie, body: { name: "X", latitude: 1, longitude: 1 } })).status === 403);
  t("employee cannot create a shift", (await call("POST", "/api/shifts", { cookie: amira.cookie, body: {} })).status === 403);

  console.log("== CSRF");
  const evil = await call("POST", "/api/auth/logout", { cookie: maya.cookie, headers: { Origin: "https://evil.example" } });
  t("cross-site write is blocked", evil.status === 403, String(evil.status));
  const same = await call("POST", "/api/shifts", { cookie: maya.cookie, headers: { Origin: BASE }, body: {} });
  t("same-site write reaches the route (400 validation, not 403)", same.status === 400, String(same.status));

  console.log("== input validation");
  const locs = (await call("GET", "/api/locations", { cookie: maya.cookie })).body.locations as any[];
  const harbor = locs.find((l) => l.name === "Harbor St");
  const amiraId = amira.r.body.user._id as string;
  const devId = dev.r.body.user._id as string;
  touchedUserIds.push(amiraId, devId);
  const msg = (r: R) => String(r.body?.error);
  t("location: latitude 95 -> 400", (await call("POST", "/api/locations", { cookie: maya.cookie, body: { name: "X", latitude: 95, longitude: 1 } })).status === 400);
  t("location: radius 5 -> 400", (await call("POST", "/api/locations", { cookie: maya.cookie, body: { name: "X", latitude: 1, longitude: 1, radiusMeters: 5 } })).status === 400);
  t("person: short password -> 400", (await call("POST", "/api/employees", { cookie: maya.cookie, body: { name: "X", email: "x@x.co", password: "short", newRole: "employee" } })).status === 400);
  t("person: role admin refused -> 400", (await call("POST", "/api/employees", { cookie: maya.cookie, body: { name: "X", email: "x@x.co", password: "longenough", newRole: "admin" } })).status === 400);
  const dup = await call("POST", "/api/employees", { cookie: maya.cookie, body: { name: "Dup", email: "AMIRA@harborpine.example", password: "longenough", newRole: "employee" } });
  t("person: duplicate email (any case) -> 409", dup.status === 409, `${dup.status} ${msg(dup)}`);
  const soon = Date.now() + 3 * 36e5;
  const iso = (ms: number) => new Date(ms).toISOString();
  const endBefore = await call("POST", "/api/shifts", { cookie: maya.cookie, body: { locationId: harbor._id, assignedTo: amiraId, startTime: iso(soon), endTime: iso(soon - 36e5) } });
  t("shift: end before start -> 400", endBefore.status === 400 && /endTime/.test(msg(endBefore)), msg(endBefore));
  t("shift: longer than 24 h -> 400", (await call("POST", "/api/shifts", { cookie: maya.cookie, body: { locationId: harbor._id, assignedTo: amiraId, startTime: iso(soon), endTime: iso(soon + 30 * 36e5) } })).status === 400);
  t("shift: bad location id -> 400", (await call("POST", "/api/shifts", { cookie: maya.cookie, body: { locationId: "nope", assignedTo: amiraId, startTime: iso(soon), endTime: iso(soon + 36e5) } })).status === 400);
  const ghost = "0123456789abcdef01234567";
  t("shift: unknown location -> 400", msg(await call("POST", "/api/shifts", { cookie: maya.cookie, body: { locationId: ghost, assignedTo: amiraId, startTime: iso(soon), endTime: iso(soon + 36e5) } })) === "Unknown location");
  t("shift: unknown person -> 400", msg(await call("POST", "/api/shifts", { cookie: maya.cookie, body: { locationId: harbor._id, assignedTo: ghost, startTime: iso(soon), endTime: iso(soon + 36e5) } })) === "Unknown person");
  t("claim: malformed id -> 400", (await call("POST", "/api/shifts/not-an-id/claim", { cookie: amira.cookie })).status === 400);
  t("claim: unknown id -> 409", (await call("POST", `/api/shifts/${ghost}/claim`, { cookie: amira.cookie })).status === 409);
  t("analytics: junk days falls back to 7", (await call("GET", "/api/analytics?days=banana", { cookie: maya.cookie })).body.analytics?.length === 7);
  t("analytics: days=500 is capped to the default", (await call("GET", "/api/analytics?days=500", { cookie: maya.cookie })).body.analytics?.length === 7);
  t("active-employees: bad date -> 400", (await call("GET", "/api/analytics/active-employees?date=yesterday", { cookie: maya.cookie })).status === 400);
  const nowIso = encodeURIComponent(new Date().toISOString());
  t("attendance list: bad range -> 400", (await call("GET", `/api/attendance?from=${nowIso}&to=${encodeURIComponent(iso(Date.now() - 1000))}`, { cookie: maya.cookie })).status === 400);

  console.log("== open shift created without a person, claim, release");
  const openMk = await call("POST", "/api/shifts", { cookie: maya.cookie, body: { locationId: harbor._id, startTime: iso(soon + 24 * 36e5), endTime: iso(soon + 25 * 36e5) } });
  const openId = openMk.body?.shift?._id as string;
  createdShifts.push(openId);
  t("shift without assignedTo is created as open", openMk.status === 200 && openMk.body.shift.status === "open", JSON.stringify(openMk.body));
  const [c1, c2] = await Promise.all([call("POST", `/api/shifts/${openId}/claim`, { cookie: amira.cookie }), call("POST", `/api/shifts/${openId}/claim`, { cookie: dev.cookie })]);
  const wins = [c1, c2].filter((r) => r.status === 200).length;
  const losses = [c1, c2].filter((r) => r.status === 409).length;
  t("two simultaneous claims: exactly one wins", wins === 1 && losses === 1, `${c1.status}/${c2.status}`);
  const winner = c1.status === 200 ? amira : dev;
  const loser = winner === amira ? dev : amira;
  t("loser cannot release the winner's shift -> 403", (await call("PATCH", `/api/shifts/${openId}/open`, { cookie: loser.cookie })).status === 403);
  t("winner releases it", (await call("PATCH", `/api/shifts/${openId}/open`, { cookie: winner.cookie })).status === 200);
  t("releasing twice -> 409", (await call("PATCH", `/api/shifts/${openId}/open`, { cookie: winner.cookie })).status === 409);

  console.log("== clock in / out rules");
  const mk = async (who: string, startOffsetMin: number, durationMin: number) => {
    const r = await call("POST", "/api/shifts", {
      cookie: maya.cookie,
      body: { locationId: harbor._id, assignedTo: who, startTime: iso(Date.now() + startOffsetMin * 60000), endTime: iso(Date.now() + (startOffsetMin + durationMin) * 60000) },
    });
    const id = r.body?.shift?._id as string;
    if (id) createdShifts.push(id);
    return id;
  };
  const here = { latitude: harbor.latitude, longitude: harbor.longitude };
  const nowShift = await mk(amiraId, -30, 240);
  const futureShift = await mk(devId, 180, 120);
  const pastShift = await mk(devId, -300, 60);
  const far = await call("POST", "/api/attendance/clock-in", { cookie: amira.cookie, body: { shiftId: nowShift, latitude: harbor.latitude + 0.05, longitude: harbor.longitude } });
  t("too far -> 403 with the distance", far.status === 403 && /m away/.test(msg(far)), msg(far));
  t("someone else's shift -> 403", (await call("POST", "/api/attendance/clock-in", { cookie: dev.cookie, body: { shiftId: nowShift, ...here } })).status === 403);
  const early = await call("POST", "/api/attendance/clock-in", { cookie: dev.cookie, body: { shiftId: futureShift, ...here } });
  t("3 hours early -> 409", early.status === 409 && /early/i.test(msg(early)), msg(early));
  const ended = await call("POST", "/api/attendance/clock-in", { cookie: dev.cookie, body: { shiftId: pastShift, ...here } });
  t("shift already ended -> 409", ended.status === 409 && /ended/.test(msg(ended)), msg(ended));
  t("bad coordinates -> 400", (await call("POST", "/api/attendance/clock-in", { cookie: amira.cookie, body: { shiftId: nowShift, latitude: "x", longitude: 1 } })).status === 400);

  // Live stream: connect first, then clock in, and expect the event to arrive.
  const ctl = new AbortController();
  const sse = await fetch(BASE + "/api/attendance/live", { headers: { Cookie: maya.cookie }, signal: ctl.signal });
  t("live stream opens as text/event-stream", sse.status === 200 && (sse.headers.get("content-type") ?? "").includes("text/event-stream"));
  const reader = sse.body!.getReader();
  const dec = new TextDecoder();
  let seen = "";
  const pump = (async () => {
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return;
        seen += dec.decode(value);
      }
    } catch {}
  })();
  await new Promise((r) => setTimeout(r, 800));
  const ok = await call("POST", "/api/attendance/clock-in", { cookie: amira.cookie, body: { shiftId: nowShift, ...here } });
  t("clock in at the location -> 200", ok.status === 200, `${ok.status} ${msg(ok)}`);
  await new Promise((r) => setTimeout(r, 1500));
  t("stream sent a ': connected' comment", seen.includes(": connected"));
  t("stream delivered the clock-in as a data: frame", /data: \{[^\n]*"status":"clocked-in"/.test(seen), seen.slice(0, 200));
  const stored = await call("GET", `/api/attendance?from=${encodeURIComponent(iso(Date.now() - 36e5))}&to=${encodeURIComponent(iso(Date.now() + 36e5))}`, { cookie: maya.cookie });
  t("the punch is also in the stored attendance list", stored.status === 200 && stored.body.attendance.some((a: any) => a.shiftId === nowShift && a.status === "clocked-in"), JSON.stringify(stored.body).slice(0, 160));
  const again = await call("POST", "/api/attendance/clock-in", { cookie: amira.cookie, body: { shiftId: nowShift, ...here } });
  t("clocking in twice -> 409", again.status === 409 && /already clocked in/.test(msg(again)), msg(again));
  const out = await call("POST", "/api/attendance/clock-out", { cookie: amira.cookie, body: { shiftId: nowShift } });
  t("clock out -> 200", out.status === 200, `${out.status} ${msg(out)}`);
  await new Promise((r) => setTimeout(r, 800));
  t("stream delivered the clock-out", /"status":"clocked-out"/.test(seen));
  ctl.abort();
  await pump;
  t("clocking out twice -> 404", (await call("POST", "/api/attendance/clock-out", { cookie: amira.cookie, body: { shiftId: nowShift } })).status === 404);
  const after = (await call("GET", "/api/shifts", { cookie: maya.cookie })).body.shifts.find((s: any) => s._id === nowShift);
  t("clocking out completed the shift", after?.status === "completed", after?.status);
  t("completed shift cannot be clocked into again -> 409", (await call("POST", "/api/attendance/clock-in", { cookie: amira.cookie, body: { shiftId: nowShift, ...here } })).status === 409);
  const lb = await call("GET", "/api/leaderboard", { cookie: maya.cookie });
  t("leaderboard returns named people", Array.isArray(lb.body.leaderboard) && lb.body.leaderboard.every((e: any) => e.user === null || typeof e.user.name === "string"));

  console.log("== rate limit on clock-in (5 a minute)");
  const codes: number[] = [];
  for (let i = 0; i < 7; i++) codes.push((await call("POST", "/api/attendance/clock-in", { cookie: dev.cookie, body: { shiftId: futureShift, ...here } })).status);
  t("the sixth attempt in a minute gets 429", codes.includes(429), codes.join(","));

  console.log("== two companies stay apart");
  tempCompanyEmail = `isolation-${Date.now()}@isolation-test.example`;
  const reg = await call("POST", "/api/auth/register", { body: { name: "Iso Tester", email: tempCompanyEmail, password: "isolation-pass-1", companyName: "ISOLATION TEST (safe to delete)" } });
  t("register creates a company and signs in", reg.status === 200 && /httponly/i.test(reg.headers.get("set-cookie") ?? ""), `${reg.status} ${msg(reg)}`);
  const other = cookieOf(reg);
  if (reg.body?.user?._id) touchedUserIds.push(reg.body.user._id);
  const otherShifts = await call("GET", "/api/shifts", { cookie: other });
  t("other company sees none of our shifts", otherShifts.status === 200 && otherShifts.body.shifts.length === 0, String(otherShifts.body?.shifts?.length));
  t("other company sees none of our locations", (await call("GET", "/api/locations", { cookie: other })).body.locations.length === 0);
  const theirEmployees = await call("GET", "/api/employees", { cookie: other });
  t("other company's team is only itself", theirEmployees.body.employees.length === 1, String(theirEmployees.body?.employees?.length));
  const aOpen = (await call("GET", "/api/shifts", { cookie: maya.cookie })).body.shifts.find((s: any) => s.status === "open" && new Date(s.endTime) > new Date());
  if (aOpen) t("other company cannot claim our open shift -> 409", (await call("POST", `/api/shifts/${aOpen._id}/claim`, { cookie: other })).status === 409);
  t("other company cannot release our shift -> 404", (await call("PATCH", `/api/shifts/${nowShift}/open`, { cookie: other })).status === 404);
  t("other company cannot clock into our shift -> 404", (await call("POST", "/api/attendance/clock-in", { cookie: other, body: { shiftId: futureShift, ...here } })).status === 404);
  t(
    "other company cannot use our location -> 400",
    msg(await call("POST", "/api/shifts", { cookie: other, body: { locationId: harbor._id, assignedTo: reg.body.user._id, startTime: iso(soon), endTime: iso(soon + 36e5) } })) === "Unknown location",
  );
  t("other company cannot assign our person -> 400", (await call("POST", "/api/shifts", { cookie: other, body: { locationId: ghost, assignedTo: amiraId, startTime: iso(soon), endTime: iso(soon + 36e5) } })).status === 400);
  t("duplicate sign-up email -> 409", (await call("POST", "/api/auth/register", { body: { name: "Iso", email: tempCompanyEmail.toUpperCase(), password: "isolation-pass-1", companyName: "X" } })).status === 409);

  console.log("== sign out");
  const lo = await call("POST", "/api/auth/logout", { cookie: maya.cookie });
  t("logout clears the cookie", lo.status === 200 && /max-age=0|expires=/i.test(lo.headers.get("set-cookie") ?? ""), lo.headers.get("set-cookie") ?? "");
}

/** Removes exactly what this run created: its shifts and attendance, the temporary company, and its own rate-limit counters. */
async function cleanup() {
  console.log("== cleanup of test data");
  await mongoose.connect(mongoUri);
  const redis = new Redis(redisUrl);
  const db = mongoose.connection.db!;
  const ids = createdShifts.filter(Boolean).map((s) => new mongoose.Types.ObjectId(s));

  const att = await db.collection("attendances").deleteMany({ shiftId: { $in: ids } });
  const sh = await db.collection("shifts").deleteMany({ _id: { $in: ids } });
  let removedCompany = 0;
  const user = await db.collection("users").findOne({ email: tempCompanyEmail });
  if (user) {
    await db.collection("users").deleteMany({ companyId: user.companyId });
    await db.collection("shifts").deleteMany({ companyId: user.companyId });
    await db.collection("companies").deleteOne({ _id: user.companyId });
    removedCompany = 1;
  }

  const keys = [
    ...(await redis.keys(`rate-limit:login:${TEST_IP}:*`)),
    `rate-limit:register:${TEST_IP}`,
    ...touchedUserIds.map((u) => `rate-limit:clock-in:${u}`),
  ];
  if (keys.length) await redis.del(...keys);

  // The test punches nudged the demo company's counters; `npm run seed -- --reset` rebuilds them.
  console.log(`removed ${sh.deletedCount} test shifts, ${att.deletedCount} test attendance records, ${removedCompany} temporary company`);
  redis.disconnect();
  await mongoose.disconnect();
}

main()
  .catch((e) => {
    fail++;
    console.log("TEST RUN STOPPED:", e instanceof Error ? e.message : e);
  })
  .finally(async () => {
    try {
      await cleanup();
    } catch (e) {
      console.log("cleanup failed:", e);
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  });
