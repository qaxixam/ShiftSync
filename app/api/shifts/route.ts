import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import redis from "@/lib/redis";
import { bestEffort, fail, getAuth, readBody, route, shiftsCacheKey } from "@/lib/api-helpers";
import { CreateShiftBody } from "@/lib/validation";
import Location from "@/models/Location";
import Shift from "@/models/Shift";
import User from "@/models/User";

// Create a shift (admin or manager). With no assignedTo it is created as an open shift anyone can claim.
export const POST = route("create shift", async (req: Request) => {
  const auth = getAuth(req);
  if (!auth) return fail(401, "No token provided");
  if (auth.role !== "admin" && auth.role !== "manager") return fail(403, "Only admin or manager can create shifts");

  const body = await readBody(req, CreateShiftBody);
  if (!body.ok) return body.res;
  const { locationId, assignedTo, startTime, endTime } = body.data;

  await connectDB();
  // Both ids must belong to the caller's own company, never someone else's.
  if (!(await Location.exists({ _id: locationId, companyId: auth.companyId }))) return fail(400, "Unknown location");
  if (assignedTo && !(await User.exists({ _id: assignedTo, companyId: auth.companyId }))) {
    return fail(400, "Unknown person");
  }

  const shift = await Shift.create({
    companyId: auth.companyId,
    locationId,
    assignedTo: assignedTo ?? null,
    startTime,
    endTime,
    status: assignedTo ? "scheduled" : "open",
    createdBy: auth.userId,
  });
  await bestEffort("clear shifts cache", () => redis.del(shiftsCacheKey(auth.companyId)));
  return NextResponse.json({ message: "Shift created", shift });
});

// List every shift in the caller's company (all roles). Cached for 60 seconds.
export const GET = route("list shifts", async (req: Request) => {
  const auth = getAuth(req);
  if (!auth) return fail(401, "No token provided");

  const key = shiftsCacheKey(auth.companyId);
  let cached: string | null = null;
  try {
    cached = await redis.get(key);
  } catch (err) {
    console.error("[api] shifts cache read failed (ignored):", err);
  }
  if (cached) return NextResponse.json({ shifts: JSON.parse(cached), fromCache: true });

  await connectDB();
  const shifts = await Shift.find({ companyId: auth.companyId })
    .sort({ startTime: 1 })
    .populate("assignedTo", "name email");
  await bestEffort("store shifts cache", () => redis.setex(key, 60, JSON.stringify(shifts)));
  return NextResponse.json({ shifts, fromCache: false });
});
