import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/mongodb";
import { fail, getAuth, route } from "@/lib/api-helpers";
import Attendance from "@/models/Attendance";

const MAX_RANGE_DAYS = 31;
const MAX_RECORDS = 500;

const Range = z
  .object({ from: z.coerce.date("from must be a date"), to: z.coerce.date("to must be a date") })
  .refine((r) => r.to > r.from, { message: "to must be after from" })
  .refine((r) => r.to.getTime() - r.from.getTime() <= MAX_RANGE_DAYS * 864e5, {
    message: `The range can be at most ${MAX_RANGE_DAYS} days`,
  });

/**
 * Clock-in and clock-out records for the caller's company between ?from= and ?to= (ISO times), newest first.
 * The live stream only tells you what happens from now on; this fills in what happened earlier in the day.
 */
export const GET = route("list attendance", async (req: Request) => {
  const auth = getAuth(req);
  if (!auth) return fail(401, "No token provided");

  const params = new URL(req.url).searchParams;
  const range = Range.safeParse({ from: params.get("from"), to: params.get("to") });
  if (!range.success) return fail(400, range.error.issues.map((i) => i.message).join("; "));

  await connectDB();
  const attendance = await Attendance.find({
    companyId: auth.companyId,
    clockInTime: { $gte: range.data.from, $lt: range.data.to },
  })
    .select("employeeId shiftId status clockInTime clockOutTime")
    .sort({ clockInTime: -1 })
    .limit(MAX_RECORDS);

  return NextResponse.json({ attendance });
});
