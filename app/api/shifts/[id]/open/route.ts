import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import redis from "@/lib/redis";
import { bestEffort, fail, getAuth, route, shiftsCacheKey } from "@/lib/api-helpers";
import { isObjectId } from "@/lib/validation";
import Shift from "@/models/Shift";

// Release your own scheduled shift so anyone in the company can claim it. You stay the assignee until someone does.
export const PATCH = route("release shift", async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const auth = getAuth(req);
  if (!auth) return fail(401, "No token provided");
  const { id } = await params;
  if (!isObjectId(id)) return fail(400, "Invalid shift id");

  await connectDB();
  const released = await Shift.findOneAndUpdate(
    { _id: id, companyId: auth.companyId, assignedTo: auth.userId, status: "scheduled" },
    { status: "open" },
    { new: true },
  );

  if (!released) {
    // Work out which rule it broke, so the message says what to do.
    const shift = await Shift.findOne({ _id: id, companyId: auth.companyId }).select("assignedTo status");
    if (!shift) return fail(404, "Shift not found");
    if (shift.assignedTo?.toString() !== auth.userId) return fail(403, "You can only open your own shift");
    return fail(409, "Only a scheduled shift can be released");
  }

  await bestEffort("clear shifts cache", () => redis.del(shiftsCacheKey(auth.companyId)));
  return NextResponse.json({ message: "Shift marked as open", shift: released });
});
