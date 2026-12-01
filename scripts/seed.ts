/**
 * Demo data for ShiftSync. Creates ONE separate company, "Harbor & Pine Cafés (Demo)", with people,
 * locations, shifts and attendance, so the frontend has something to show.
 *
 *   npm run seed                                  create the demo company (stops if it already exists)
 *   npm run seed -- --reset                       delete ONLY the demo company's data, then create it again
 *   npm run seed -- --reset --lat 24.86 --lng 67.0   put the locations where you are, so clock-in works
 *
 * It never touches any other company. Connection strings come from .env.local.
 *
 * Demo logins (every account uses the same password, DEMO_PASSWORD below):
 *   maya@harborpine.example   admin
 *   sam@harborpine.example    manager
 *   amira@harborpine.example, dev@, noor@, lena@, tomas@   employees
 */
import { config } from "dotenv";
config({ path: ".env.local" });

import mongoose from "mongoose";
import Redis from "ioredis";
import bcrypt from "bcryptjs";
import Company from "../models/Company";
import User from "../models/User";
import Location from "../models/Location";
import Shift from "../models/Shift";
import Attendance from "../models/Attendance";

const DEMO_COMPANY = "Harbor & Pine Cafés (Demo)";
const DEMO_PASSWORD = "ShiftSync-Demo-2026";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const value = (name: string, fallback: number) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? Number(args[i + 1]) : fallback;
};
// Default point is only a placeholder. Pass --lat and --lng to test clock-in from where you are.
const LAT = value("lat", 51.5007);
const LNG = value("lng", -0.1246);

// Demo accounts share a password that is written in this file. They must never exist on a live system.
if (process.env.NODE_ENV === "production") {
  console.error("Refusing to seed: NODE_ENV is production. Demo data is for development databases only.");
  process.exit(1);
}

const mongoUri = process.env.MONGODB_URI;
const redisUrl = process.env.REDIS_URL;
if (!mongoUri || !redisUrl) {
  console.error("MONGODB_URI and REDIS_URL must be set in .env.local");
  process.exit(1);
}

const host = (u: string) => {
  try {
    return new URL(u).host;
  } catch {
    return "(unparseable)";
  }
};

/** A moment on a day relative to today, in local time. */
const at = (dayOffset: number, h: number, m = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(h, m, 0, 0);
  return d;
};
const utcDay = (d: Date) => d.toISOString().split("T")[0];

async function wipeDemo(redis: Redis) {
  const company = await Company.findOne({ name: DEMO_COMPANY });
  if (!company) return false;
  const id = company._id.toString();
  const keys = [...(await redis.keys(`stats:${id}:*`)), ...(await redis.keys(`active:${id}:*`)), `leaderboard:${id}`, `shifts:${id}`];
  await redis.del(...keys);
  await Promise.all([
    Attendance.deleteMany({ companyId: company._id }),
    Shift.deleteMany({ companyId: company._id }),
    Location.deleteMany({ companyId: company._id }),
    User.deleteMany({ companyId: company._id }),
  ]);
  await Company.deleteOne({ _id: company._id });
  return true;
}

async function main() {
  console.log(`MongoDB host: ${host(mongoUri!)}`);
  console.log(`Redis host:   ${host(redisUrl!)}`);
  await mongoose.connect(mongoUri!);
  const redis = new Redis(redisUrl!);

  const existing = await Company.findOne({ name: DEMO_COMPANY });
  if (existing && !flag("reset")) {
    console.log(`\nThe demo company already exists. Nothing changed. Use "npm run seed -- --reset" to rebuild it.`);
    return finish(redis);
  }
  if (flag("reset") && (await wipeDemo(redis))) console.log("Removed the old demo company and its data.");

  /* ---------- company and people ---------- */
  const company = await Company.create({ name: DEMO_COMPANY });
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const mk = (name: string, handle: string, role: "admin" | "manager" | "employee") =>
    User.create({ name, email: `${handle}@harborpine.example`, password: hash, role, companyId: company._id });

  const maya = await mk("Maya Ortiz", "maya", "admin");
  const sam = await mk("Sam Okafor", "sam", "manager");
  const amira = await mk("Amira Khan", "amira", "employee");
  const dev = await mk("Dev Patel", "dev", "employee");
  const noor = await mk("Noor Ahmed", "noor", "employee");
  const lena = await mk("Lena Meyer", "lena", "employee");
  const tomas = await mk("Tomás Reyes", "tomas", "employee");
  company.createdBy = maya._id;
  await company.save();

  /* ---------- locations (clock-in distance is measured from these coordinates) ---------- */
  const harbor = await Location.create({ name: "Harbor St", companyId: company._id, latitude: LAT, longitude: LNG, radiusMeters: 150 });
  const pier = await Location.create({ name: "Pier Rd", companyId: company._id, latitude: LAT + 0.004, longitude: LNG + 0.004, radiusMeters: 150 });

  /* ---------- shifts: a week back (completed) to a week ahead (scheduled) ---------- */
  type Plan = { who: typeof amira; loc: typeof harbor; start: Date; end: Date };
  const plans: Plan[] = [];
  for (let off = -7; off <= 6; off++) {
    const wd = ((off % 7) + 7) % 7;
    if (wd !== 3) plans.push({ who: amira, loc: harbor, start: at(off, 7), end: at(off, 15) });
    if (wd !== 5 && wd !== 6) plans.push({ who: dev, loc: harbor, start: at(off, 7), end: at(off, 15) });
    plans.push({ who: noor, loc: pier, start: at(off, 9), end: off === 0 ? at(off, 19, 30) : at(off, 17) });
    if (wd !== 1) plans.push({ who: lena, loc: pier, start: at(off, 11), end: at(off, 19) });
    if ([0, 2, 4, 5].includes(wd)) plans.push({ who: tomas, loc: harbor, start: at(off, 15), end: at(off, 23) });
  }

  const shifts = await Shift.insertMany(
    plans.map((p) => ({
      companyId: company._id,
      locationId: p.loc._id,
      assignedTo: p.who._id,
      startTime: p.start,
      endTime: p.end,
      status: p.end.getTime() < Date.now() ? "completed" : "scheduled",
      createdBy: sam._id,
    })),
  );

  // Open shifts: unassigned, plus one released by Lena (open, still linked to her, as the API does it).
  const openShifts = [
    { loc: pier, start: at(0, 17), end: at(0, 23), by: null },
    { loc: harbor, start: at(1, 7), end: at(1, 15), by: null },
    { loc: harbor, start: at(3, 10), end: at(3, 16), by: null },
    { loc: pier, start: at(2, 11), end: at(2, 19), by: lena._id },
  ];
  await Shift.insertMany(
    openShifts.map((o) => ({
      companyId: company._id,
      locationId: o.loc._id,
      assignedTo: o.by,
      startTime: o.start,
      endTime: o.end,
      status: "open",
      createdBy: sam._id,
    })),
  );

  /* ---------- attendance for shifts that already started, plus the Redis stats the dashboards read ---------- */
  const now = Date.now();
  const stats = new Map<string, { clockins: number; hours: number; people: Set<string> }>();
  const scores = new Map<string, number>();
  let punches = 0;

  for (const s of shifts) {
    const start = s.startTime as Date;
    const end = s.endTime as Date;
    if (start.getTime() > now) continue;
    const isDev = s.assignedTo.toString() === dev._id.toString();
    const late = isDev && utcDay(start) === utcDay(new Date()) ? 14 : (start.getDate() % 3) - 1; // minutes
    const clockIn = new Date(start.getTime() + late * 60_000);
    const finished = end.getTime() < now;
    const clockOut = finished ? new Date(end.getTime() + (start.getDate() % 5) * 60_000) : undefined;
    const loc = s.locationId.toString() === harbor._id.toString() ? harbor : pier;

    await Attendance.create({
      employeeId: s.assignedTo,
      shiftId: s._id,
      companyId: company._id,
      clockInTime: clockIn,
      clockOutTime: clockOut,
      clockInLocation: { latitude: loc.latitude, longitude: loc.longitude },
      status: finished ? "clocked-out" : "clocked-in",
    });
    punches++;

    const day = utcDay(clockIn);
    const row = stats.get(day) ?? { clockins: 0, hours: 0, people: new Set<string>() };
    row.clockins += 1;
    if (clockOut) row.hours += (clockOut.getTime() - clockIn.getTime()) / 36e5;
    row.people.add(s.assignedTo.toString());
    stats.set(day, row);
    scores.set(s.assignedTo.toString(), (scores.get(s.assignedTo.toString()) ?? 0) + 1);
  }

  const cid = company._id.toString();
  const pipe = redis.pipeline();
  stats.forEach((row, day) => {
    pipe.hset(`stats:${cid}:${day}`, "clockins", row.clockins, "totalHours", row.hours.toFixed(2));
    pipe.pfadd(`active:${cid}:${day}`, ...row.people);
  });
  scores.forEach((n, userId) => pipe.zadd(`leaderboard:${cid}`, n, userId));
  pipe.del(`shifts:${cid}`);
  await pipe.exec();

  console.log("\nDemo data created:");
  console.log(`  company:    ${DEMO_COMPANY}`);
  console.log(`  people:     7 (1 admin, 1 manager, 5 employees), emails @harborpine.example`);
  console.log(`  locations:  2 (near ${LAT}, ${LNG}, radius 150 m)`);
  console.log(`  shifts:     ${shifts.length} scheduled or completed, ${openShifts.length} open`);
  console.log(`  attendance: ${punches} records, with analytics and leaderboard filled in Redis`);
  console.log(`  password:   DEMO_PASSWORD in scripts/seed.ts`);
  await finish(redis);
}

async function finish(redis: Redis) {
  redis.disconnect();
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error("Seed failed:", e);
  process.exit(1);
});
