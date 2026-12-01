import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import redis from "@/lib/redis";
import { fail, getAuth, route } from "@/lib/api-helpers";
import User from "@/models/User";

// Top 10 people in the caller's company by number of clock-ins, highest first.
export const GET = route("leaderboard", async (req: Request) => {
  const auth = getAuth(req);
  if (!auth) return fail(401, "No token provided");

  // Redis answers [id, score, id, score, ...]
  const raw = await redis.zrevrange(`leaderboard:${auth.companyId}`, 0, 9, "WITHSCORES");
  const ranked: { id: string; score: number }[] = [];
  for (let i = 0; i < raw.length; i += 2) ranked.push({ id: raw[i], score: Number(raw[i + 1]) });
  if (ranked.length === 0) return NextResponse.json({ leaderboard: [] });

  // One query for all ten people, not one query each. The company filter keeps other companies' users out.
  await connectDB();
  const users = await User.find({ _id: { $in: ranked.map((r) => r.id) }, companyId: auth.companyId }).select("name email");
  const byId = new Map(users.map((u) => [u._id.toString(), u]));

  return NextResponse.json({ leaderboard: ranked.map((r) => ({ user: byId.get(r.id) ?? null, score: r.score })) });
});
