import { NextResponse } from "next/server";
import redis from "@/lib/redis";
import { fail, getAuth, route } from "@/lib/api-helpers";
import { DayParam } from "@/lib/validation";

// How many different people clocked in on a day (default today, UTC). Approximate: it is a HyperLogLog count.
export const GET = route("active employees", async (req: Request) => {
  const auth = getAuth(req);
  if (!auth) return fail(401, "No token provided");

  const dateParam = new URL(req.url).searchParams.get("date");
  const date = dateParam ?? new Date().toISOString().split("T")[0];
  if (dateParam !== null && !DayParam.safeParse(dateParam).success) return fail(400, "date must look like 2026-11-17");

  const count = await redis.pfcount(`active:${auth.companyId}:${date}`);
  return NextResponse.json({ date, uniqueActiveEmployees: count });
});
