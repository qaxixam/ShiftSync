import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import redis from "@/lib/redis";
import { enqueueNotification } from "@/lib/queue";
import { checkRateLimit } from "@/lib/rateLimiter";
import { distanceMeters } from "@/lib/geo";
import { bestEffort, fail, getAuth, readBody, route } from "@/lib/api-helpers";
import { ClockInBody } from "@/lib/validation";
import Attendance from "@/models/Attendance";
import Location from "@/models/Location";
import Shift from "@/models/Shift";

/** You can clock in this long before a shift starts. */
const EARLY_MINUTES = 60;

export const POST = route("clock in", async (req: Request) => {
  const auth = getAuth(req);
  if (!auth) return fail(401, "No token provided");

  // Counted before anything else, so failed attempts use up the 5 a minute too.
  if (!(await checkRateLimit(`rate-limit:clock-in:${auth.userId}`, 5, 60))) return fail(429, "Rate limit exceeded");

  const body = await readBody(req, ClockInBody);
  if (!body.ok) return body.res;
  const { shiftId, latitude, longitude } = body.data;

  await connectDB();
  const shift = await Shift.findOne({ _id: shiftId, companyId: auth.companyId });
  if (!shift) return fail(404, "Shift not found");
  if (shift.assignedTo?.toString() !== auth.userId) return fail(403, "This shift is not assigned to you");
  if (shift.status !== "scheduled") return fail(409, "This shift can't be clocked into");

  const now = Date.now();
  if (now < shift.startTime.getTime() - EARLY_MINUTES * 60_000) {
    return fail(409, `Too early to clock in. You can clock in from ${EARLY_MINUTES} minutes before the shift starts.`);
  }
  if (now > shift.endTime.getTime()) return fail(409, "This shift has already ended");

  const location = await Location.findOne({ _id: shift.locationId, companyId: auth.companyId });
  if (!location) return fail(404, "Location not found");

  const existing = await Attendance.findOne({ employeeId: auth.userId, shiftId }).select("status");
  if (existing) {
    return fail(409, existing.status === "clocked-in" ? "You are already clocked in to this shift" : "You already clocked out of this shift");
  }

  // Geofence: measured from the location's own coordinates, so it needs nothing from Redis.
  const metres = Math.round(distanceMeters({ latitude, longitude }, location));
  if (metres > location.radiusMeters) {
    return fail(403, `You are too far from the shift location to clock in (${metres} m away, the limit is ${location.radiusMeters} m)`);
  }

  let attendance;
  try {
    attendance = await Attendance.create({
      employeeId: auth.userId,
      shiftId,
      companyId: shift.companyId,
      clockInTime: new Date(),
      clockInLocation: { latitude, longitude },
    });
  } catch (err) {
    // The unique (employee, shift) index caught a double tap that raced past the check above.
    if ((err as { code?: number }).code === 11000) return fail(409, "You are already clocked in to this shift");
    throw err;
  }

  // Everything below feeds dashboards. The clock-in itself is already saved, so none of it can fail the request.
  const company = String(shift.companyId);
  const today = new Date().toISOString().split("T")[0];
  await bestEffort("update clock-in stats", async () => {
    await redis.hincrby(`stats:${company}:${today}`, "clockins", 1);
    await redis.pfadd(`active:${company}:${today}`, auth.userId);
    await redis.zincrby(`leaderboard:${company}`, 1, auth.userId);
  });
  await bestEffort("queue clock-in notification", () =>
    enqueueNotification({ type: "clock-in", employeeId: auth.userId, shiftId, time: attendance.clockInTime }),
  );
  await bestEffort("broadcast clock-in", () =>
    redis.publish(
      `attendance:${company}`,
      JSON.stringify({ employeeId: auth.userId, shiftId, status: "clocked-in", time: attendance.clockInTime }),
    ),
  );

  return NextResponse.json({ message: "Clocked in successfully", attendance });
});
