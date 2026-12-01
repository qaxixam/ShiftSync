import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import redis from "@/lib/redis";
import { enqueueNotification } from "@/lib/queue";
import { bestEffort, fail, getAuth, route, shiftsCacheKey } from "@/lib/api-helpers";
import { isObjectId } from "@/lib/validation";
import Shift from "@/models/Shift";

// Claim an open shift. The update is a single atomic "only if still open" step in MongoDB,
// so when two people claim at once exactly one wins and the other gets a clear 409.
export const POST = route("claim shift", async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const auth = getAuth(req);
  if (!auth) return fail(401, "No token provided");
  const { id } = await params;
  if (!isObjectId(id)) return fail(400, "Invalid shift id");

  await connectDB();
  const shift = await Shift.findOneAndUpdate(
    { _id: id, companyId: auth.companyId, status: "open", endTime: { $gt: new Date() } },
    { assignedTo: auth.userId, status: "scheduled" },
    { new: true },
  );
  if (!shift) return fail(409, "This shift is no longer available");

  await bestEffort("queue claim notification", () =>
    enqueueNotification({ type: "shift-claimed", shiftId: id, claimedBy: auth.userId, time: new Date() }),
  );
  await bestEffort("clear shifts cache", () => redis.del(shiftsCacheKey(auth.companyId)));
  return NextResponse.json({ message: "Shift claimed successfully", shift });
});
