import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import redis from "@/lib/redis";
import { bestEffort, fail, getAuth, readBody, route, shiftsCacheKey } from "@/lib/api-helpers";
import { ClockOutBody } from "@/lib/validation";
import Attendance from "@/models/Attendance";
import Shift from "@/models/Shift";

export const POST = route("clock out", async (req: Request) => {
  const auth = getAuth(req);
  if (!auth) return fail(401, "No token provided");

  const body = await readBody(req, ClockOutBody);
  if (!body.ok) return body.res;
  const { shiftId } = body.data;

  await connectDB();
  // Only the open record for this person, this shift, this company, changed in one atomic step.
  const attendance = await Attendance.findOneAndUpdate(
    { employeeId: auth.userId, shiftId, companyId: auth.companyId, status: "clocked-in" },
    { clockOutTime: new Date(), status: "clocked-out" },
    { new: true },
  );
  if (!attendance) return fail(404, "No active clock-in found");

  // Clocking out finishes the shift.
  await Shift.updateOne({ _id: shiftId, companyId: auth.companyId }, { status: "completed" });

  const hoursWorked = (attendance.clockOutTime!.getTime() - attendance.clockInTime!.getTime()) / 36e5;
  const day = new Date().toISOString().split("T")[0];
  await bestEffort("update clock-out stats", () =>
    redis.hincrbyfloat(`stats:${auth.companyId}:${day}`, "totalHours", hoursWorked),
  );
  await bestEffort("clear shifts cache", () => redis.del(shiftsCacheKey(auth.companyId)));
  await bestEffort("broadcast clock-out", () =>
    redis.publish(
      `attendance:${auth.companyId}`,
      JSON.stringify({ employeeId: auth.userId, shiftId, status: "clocked-out", time: attendance.clockOutTime }),
    ),
  );

  return NextResponse.json({ message: "Clocked out successfully", attendance });
});
