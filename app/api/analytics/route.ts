import { NextResponse } from "next/server";
import redis from "@/lib/redis";
import { fail, getAuth, route } from "@/lib/api-helpers";
import { DaysParam } from "@/lib/validation";

const DEFAULT_DAYS = 7;

// Clock-ins and hours worked per day for the caller's company, oldest day first, ending today (UTC).
export const GET = route("analytics", async (req: Request) => {
  const auth = getAuth(req);
  if (!auth) return fail(401, "No token provided");

  // ?days= must be a whole number from 1 to 90; anything else falls back to 7 rather than failing.
  const parsed = DaysParam.safeParse(new URL(req.url).searchParams.get("days") ?? DEFAULT_DAYS);
  const days = parsed.success ? parsed.data : DEFAULT_DAYS;

  const dates = Array.from({ length: days }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - i);
    return d.toISOString().split("T")[0];
  });

  // One round trip for all the days instead of one per day.
  const pipeline = redis.pipeline();
  dates.forEach((date) => pipeline.hgetall(`stats:${auth.companyId}:${date}`));
  const replies = (await pipeline.exec()) ?? [];

  const analytics = dates
    .map((date, i) => {
      const stats = (replies[i]?.[1] ?? {}) as Record<string, string>;
      return { date, clockins: Number(stats.clockins || 0), totalHours: Number(stats.totalHours || 0) };
    })
    .reverse();

  return NextResponse.json({ analytics });
});
